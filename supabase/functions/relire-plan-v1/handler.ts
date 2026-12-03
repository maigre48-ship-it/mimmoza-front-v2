// supabase/functions/relire-plan-v1/handler.ts
// =============================================================================
// relire-plan-v1 — RELECTURE VISUELLE d'un plan importé par Sonnet (RELECTURE-PLANS-1, décision d'Albé du 03/12/2026).
// -----------------------------------------------------------------------------
// Logique sans Deno ni réseau : `traiterRelecture` reçoit l'appelant VÉRIFIÉ (index.ts) et ses ports INJECTÉS
// (réservation, règlement et remboursement des jetons ; appel à Anthropic). Les tests simulent tout.
//
//   POST { image_png_base64, plan, page?, conversation_id? }
//   → 200 { ok: true, relecture, cout: { jetons, jetons_reserves, eur_ht, jetons_entree, jetons_sortie, modele } }
//   → 400 requete_invalide · 402 solde_insuffisant · 413 trop_couteux · 502 relecture_impossible (rien débité)
//
// Facturation (même mécanisme que le chat, RPC copilot_reserve/settle/refund_credits, service_role côté index.ts) :
//   1. plafond calculé AVANT l'appel (entrée estimée au plus haut + sortie maximale) ; au-delà de 20 jetons : refus ;
//   2. RÉSERVATION du plafond (la RPC refuse si le solde ne le couvre pas : le solde ne devient jamais négatif) ;
//   3. appel à Sonnet ; échec réseau, réponse sans sortie exploitable → REMBOURSEMENT intégral (rien n'a été vu) ;
//   4. sinon RÈGLEMENT au coût RÉEL (jetons du champ usage, même formule que le chat) ; la différence est rendue.
// Aucune correction n'est appliquée ici : la réponse porte des PROPOSITIONS que l'utilisateur valide sur le site.
// =============================================================================
import {
  construireDemande, debitRelecture, extraireSortieOutil, messageSoldeInsuffisant, plafondRelecture, usageReel,
  validerEntreeRelecture, validerReponse, type RelectureValidee,
} from '../_shared/plans/relecture.ts';
import { eurDepuisJetons } from '../_shared/billing/catalogue.ts';

export const CORS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ResultatReservation =
  | { ok: true; reservationId: string; solde: number | null }
  | { ok: false; code: 'solde_insuffisant'; solde: number | null }
  | { ok: false; code: 'erreur'; message: string };

export interface DependancesRelecture {
  /** Compte vérifié par index.ts (JWT d'un utilisateur connecté ; jamais anon). */
  readonly userId: string;
  /** Modèle Sonnet appelé (COPILOT_MODEL_SONNET, sinon celui du chat). */
  readonly modele: string;
  reserver(p: { montant: number; raison: string; conversationId: string | null }): Promise<ResultatReservation>;
  regler(p: { reservationId: string; montant: number; metadata: Record<string, unknown> }): Promise<void>;
  rembourser(p: { reservationId: string; raison: string }): Promise<void>;
  /** POST https://api.anthropic.com/v1/messages ; lève en cas d'échec réseau. */
  appelerAnthropic(corps: Record<string, unknown>): Promise<{ status: number; json: unknown }>;
  /** La conversation appartient-elle à l'appelant (RLS) ? Absente : la conversation n'est pas rattachée. */
  conversationDeLAppelant?(id: string): Promise<boolean>;
}

function json(corps: unknown, statut = 200): Response {
  return new Response(JSON.stringify(corps), { status: statut, headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8' } });
}
const refus = (statut: number, code: string, message: string, extra: Record<string, unknown> = {}) => json({ ok: false, code, message, ...extra }, statut);

export interface ReponseRelecture {
  ok: true;
  relecture: RelectureValidee;
  cout: { jetons: number; jetons_reserves: number; eur_ht: number; jetons_entree: number | null; jetons_sortie: number | null; modele: string };
}

/** Traite POST /relire-plan-v1. Ne lève pas : toute erreur devient une réponse JSON. */
export async function traiterRelecture(req: Request, d: DependancesRelecture): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return refus(405, 'methode', 'POST attendu.');
  let corps: unknown;
  try { corps = await req.json(); } catch { return refus(400, 'requete_invalide', 'Corps JSON illisible.'); }
  const v = validerEntreeRelecture(corps);
  if (!v.ok) return refus(400, 'requete_invalide', v.message);
  const entree = v.entree;
  if (entree.plan.pieces.length === 0) return refus(400, 'requete_invalide', 'Aucune pièce lue sur ce niveau : rien à relire.');

  // Conversation : rattachée à la réservation seulement si elle appartient à l'appelant.
  const conv = (corps as Record<string, unknown>)['conversation_id'];
  let conversationId: string | null = null;
  if (typeof conv === 'string' && RE_UUID.test(conv) && d.conversationDeLAppelant) {
    conversationId = (await d.conversationDeLAppelant(conv).catch(() => false)) ? conv : null;
  }

  // 1. Plafond AVANT l'appel.
  const plafond = plafondRelecture(entree, d.modele);
  if (plafond.depasse) return refus(413, 'trop_couteux', `Cette page dépasserait le plafond d’une relecture (${plafond.jetons} jetons) : réduisez l’image.`);

  // 2. Réservation (le solde ne devient jamais négatif : la RPC refuse si le solde ne couvre pas le plafond).
  const res = await d.reserver({ montant: plafond.jetons, raison: 'Relecture d’un plan', conversationId }).catch((e) => ({ ok: false as const, code: 'erreur' as const, message: e instanceof Error ? e.message : String(e) }));
  if (!res.ok) {
    if (res.code === 'solde_insuffisant') return refus(402, 'solde_insuffisant', messageSoldeInsuffisant(plafond.jetons, res.solde), { jetons_requis: plafond.jetons });
    console.error('[relire-plan-v1] réservation échouée', res.message);
    return refus(500, 'erreur_interne', 'La relecture n’a pas pu être lancée. Aucun jeton n’a été débité.');
  }
  const reservationId = res.reservationId;
  const rendre = async (raison: string) => { await d.rembourser({ reservationId, raison }).catch((e) => console.error('[relire-plan-v1] remboursement échoué', e instanceof Error ? e.message : String(e))); };

  // 3. Appel à Sonnet.
  let reponse: { status: number; json: unknown };
  try {
    reponse = await d.appelerAnthropic(construireDemande(entree, d.modele));
  } catch (e) {
    console.error('[relire-plan-v1] appel au modèle échoué', e instanceof Error ? e.message : String(e));
    await rendre('Relecture de plan impossible (réseau)');
    return refus(502, 'relecture_impossible', 'La relecture n’a pas abouti. Aucun jeton n’a été débité.');
  }
  if (reponse.status < 200 || reponse.status >= 300) {
    console.error('[relire-plan-v1] statut du modèle', reponse.status);
    await rendre(`Relecture de plan impossible (statut ${reponse.status})`);
    return refus(502, 'relecture_impossible', 'La relecture n’a pas abouti. Aucun jeton n’a été débité.');
  }
  const valide = validerReponse(extraireSortieOutil(reponse.json), entree.plan);
  if (!valide.ok) {
    console.error('[relire-plan-v1] réponse inexploitable', valide.erreur);
    await rendre('Relecture de plan inexploitable');
    return refus(502, 'relecture_impossible', 'La relecture n’a pas donné de résultat exploitable. Aucun jeton n’a été débité.');
  }

  // 4. Règlement au coût réel (sans usage lisible : le plafond réservé, jamais plus).
  const usage = usageReel(reponse.json);
  const jetons = usage ? Math.min(plafond.jetons, debitRelecture(d.modele, usage.entree, usage.sortie)) : plafond.jetons;
  await d.regler({
    reservationId, montant: jetons,
    metadata: { source: 'relire-plan-v1', model: d.modele, inputTokens: usage?.entree ?? null, outputTokens: usage?.sortie ?? null, debit: jetons, plafond: plafond.jetons, page: entree.page, niveau: entree.plan.niveau.id },
  }).catch((e) => console.error('[relire-plan-v1] règlement échoué', e instanceof Error ? e.message : String(e)));

  const corpsReponse: ReponseRelecture = {
    ok: true,
    relecture: valide.relecture,
    cout: { jetons, jetons_reserves: plafond.jetons, eur_ht: eurDepuisJetons(jetons), jetons_entree: usage?.entree ?? null, jetons_sortie: usage?.sortie ?? null, modele: d.modele },
  };
  return json(corpsReponse);
}
