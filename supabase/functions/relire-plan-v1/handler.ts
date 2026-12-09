// supabase/functions/relire-plan-v1/handler.ts
// =============================================================================
// relire-plan-v1 — RELECTURE VISUELLE d'un plan importé par Sonnet (RELECTURE-PLANS-1, décision d'Albé du 03/12/2026).
// -----------------------------------------------------------------------------
// Logique sans Deno ni réseau : `traiterRelecture` reçoit l'appelant VÉRIFIÉ (index.ts) et ses ports INJECTÉS
// (réservation, règlement et remboursement des jetons ; appel à Anthropic). Les tests simulent tout.
//
//   POST { image_png_base64, plan, page?, conversation_id?, piece_jointe?, appel_id? }
//   → 200 { ok: true, relecture, cout: { jetons, jetons_reserves, eur_ht, jetons_entree, jetons_sortie, modele } }
//   → 400 requete_invalide · 402 solde_insuffisant · 413 trop_couteux · 502 relecture_impossible (rien débité)
//
// Facturation (même mécanisme que le chat, RPC copilot_reserve/settle/refund_credits, service_role côté index.ts) :
//   1. plafond calculé AVANT l'appel (entrée estimée au plus haut + sortie maximale) ; au-delà de 20 jetons : refus ;
//   2. RÉSERVATION du plafond (la RPC refuse si le solde ne le couvre pas : le solde ne devient jamais négatif) ;
//   3. appel à Sonnet ; échec réseau, réponse sans sortie exploitable → REMBOURSEMENT intégral (rien n'a été vu) ;
//   4. sinon RÈGLEMENT au coût RÉEL (jetons du champ usage, même formule que le chat) ; la différence est rendue.
// Aucune correction n'est appliquée ici : la réponse porte des PROPOSITIONS que l'utilisateur valide sur le site.
// RELECTURE-PLANS-2 — MÉMOIRE DU SERVEUR (table plan_relectures, migration 20261203100000, port `memoire` facultatif) :
//   · entrée facultative { piece_jointe (dossier de l'appelant), appel_id } ;
//   · AVANT toute réservation : même pièce jointe + même page + même résumé (empreinteRelecture) déjà relus par cet
//     utilisateur → la relecture mémorisée est rendue (deja_relue: true, debit_jetons: 0) : la même page n'est jamais
//     refacturée ;
//   · après règlement : la relecture (propositions, coût, modèle, date) est enregistrée ; décisions de l'utilisateur et
//     écriture dans le projet sont ajoutées ensuite par le site (RLS : propriétaire seulement).
//   · table absente (migration non appliquée) ou erreur : la relecture marche comme avant, `memoire: null` ; le site
//     garde sa mémoire locale.
// LECTURE-PLANS-16 (relecture v2) :
//   · contrôles élargis dans le MÊME appel (type de feuille, niveaux, cotes, ouvertures douteuses), validés par le code ;
//     `contexte` facultatif (niveaux de la carte, format), hors empreinte ;
//   · MODE TUILES { mode: 'tuiles', tuiles, grille, lot, plan, page, contexte } (_shared/plans/relectureTuiles.ts) :
//     DÉSACTIVÉ par défaut (décision d'Albé du 09/12 : « on fait ce qui coûte le moins ») ; refus 403 `tuiles_desactivees`
//     sans `tuilesActives` (index.ts : RELECTURE_TUILES_ACTIVE=1). Même facturation (plafond, réservation, règlement,
//     remboursement), même mémoire (empreinte du lot).
// =============================================================================
import {
  construireDemande, debitRelecture, empreinteRelecture, extraireSortieOutil, lireAppelId, messageSoldeInsuffisant, plafondRelecture, usageReel,
  validerEntreeRelecture, validerReponse, VERSION_RELECTURE, type RelectureValidee,
} from '../_shared/plans/relecture.ts';
import { eurDepuisJetons } from '../_shared/billing/catalogue.ts';
import {
  construireDemandeTuiles, empreinteTuiles, plafondTuiles, validerEntreeTuiles, validerReponseTuiles, type EntreeRelectureTuiles,
} from '../_shared/plans/relectureTuiles.ts';
import type { PlanResume } from '../_shared/plans/relecture.ts';
import { validerCheminPieceJointe } from '../_shared/documents/piecesJointes.ts';

export const CORS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** En-tête PNG 400 × 400 (signature + IHDR) : sert seulement à valider le résumé du plan d'un appel par tuiles. */
const PNG_CONTROLE = 'iVBORw0KGgoAAAANSUhEUgAAAZAAAAGQCAIAAAAP3aGbAAAAAA==';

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
  /** RELECTURE-PLANS-2 : mémoire du serveur (table plan_relectures) ; absente ou en erreur : pas de mémoire. */
  readonly memoire?: MemoireRelectures | null;
  /** LECTURE-PLANS-16 : relecture par tuiles autorisée (RELECTURE_TUILES_ACTIVE=1) ; absente : refusée. */
  readonly tuilesActives?: boolean;
}

/** LECTURE-PLANS-16 : ce qui diffère entre page entière et lot de tuiles ; le reste du parcours est commun. */
interface Preparation {
  readonly plan: PlanResume;
  readonly page: number | null;
  empreinte(): Promise<string>;
  plafond(modele: string): { jetons: number; depasse: boolean };
  demande(modele: string): Record<string, unknown>;
  valider(sortie: unknown): { ok: true; relecture: RelectureValidee } | { ok: false; erreur: string };
}

/** Ligne mémorisée (colonnes de plan_relectures utiles à la réponse). */
export interface LigneRelecture {
  readonly id: string; readonly page: number; readonly relecture: unknown; readonly decisions: unknown; readonly application: unknown;
  readonly cout_jetons: number; readonly cout_jetons_reserves: number; readonly cout_eur_ht: number | string; readonly modele: string; readonly cree_le: string;
}
export interface NouvelleRelecture {
  readonly pieceJointe: string; readonly page: number; readonly niveauId: string; readonly empreinte: string;
  readonly conversationId: string | null; readonly appelId: string | null; readonly relecture: RelectureValidee;
  readonly coutJetons: number; readonly coutJetonsReserves: number; readonly coutEurHT: number;
  readonly jetonsEntree: number | null; readonly jetonsSortie: number | null; readonly modele: string;
}
export interface MemoireRelectures {
  /** Relecture déjà faite par l'appelant (même pièce jointe, page et empreinte) ; null si aucune. Lève si la table manque. */
  chercher(c: { pieceJointe: string; page: number; empreinte: string }): Promise<LigneRelecture | null>;
  /** Enregistre une relecture réglée ; rend la ligne créée (id, cree_le). Lève si la table manque. */
  enregistrer(r: NouvelleRelecture): Promise<{ id: string; cree_le: string }>;
}

function json(corps: unknown, statut = 200): Response {
  return new Response(JSON.stringify(corps), { status: statut, headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8' } });
}
const refus = (statut: number, code: string, message: string, extra: Record<string, unknown> = {}) => json({ ok: false, code, message, ...extra }, statut);

export interface ReponseRelecture {
  ok: true;
  relecture: RelectureValidee;
  /** Coût de LA relecture (pour une relecture retrouvée : celui payé la première fois). */
  cout: { jetons: number; jetons_reserves: number; eur_ht: number; jetons_entree: number | null; jetons_sortie: number | null; modele: string };
  /** RELECTURE-PLANS-2 : jetons débités par CET appel (0 pour une relecture retrouvée dans la mémoire). */
  debit_jetons: number;
  deja_relue: boolean;
  /** Ligne de la mémoire du serveur ; null si la mémoire est indisponible (table absente) ou non demandée. */
  memoire: { id: string; cree_le: string; decisions: unknown; application: unknown } | null;
}

/** Traite POST /relire-plan-v1. Ne lève pas : toute erreur devient une réponse JSON. */
export async function traiterRelecture(req: Request, d: DependancesRelecture): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return refus(405, 'methode', 'POST attendu.');
  let corps: unknown;
  try { corps = await req.json(); } catch { return refus(400, 'requete_invalide', 'Corps JSON illisible.'); }
  let prep: Preparation;
  if (corps && typeof corps === 'object' && (corps as Record<string, unknown>)['mode'] === 'tuiles') {
    if (!d.tuilesActives) return refus(403, 'tuiles_desactivees', 'La relecture par tuiles n’est pas activée. Aucun jeton n’a été débité.');
    const t = validerEntreeTuiles(corps, (c) => {
      // Résumé et page validés par la règle de la page entière (image factice de contrôle : seul le plan est lu ici).
      const x = c as Record<string, unknown>;
      const v0 = validerEntreeRelecture({ image_png_base64: PNG_CONTROLE, plan: x['plan'], page: x['page'] });
      return v0.ok ? { ok: true, plan: v0.entree.plan, page: v0.entree.page } : v0;
    });
    if (!t.ok) return refus(400, 'requete_invalide', t.message);
    const et: EntreeRelectureTuiles = t.entree;
    prep = {
      plan: et.plan, page: et.page, empreinte: () => empreinteTuiles(et), plafond: (m) => plafondTuiles(et, m),
      demande: (m) => construireDemandeTuiles(et, m), valider: (s) => validerReponseTuiles(s, et),
    };
  } else {
    const v = validerEntreeRelecture(corps);
    if (!v.ok) return refus(400, 'requete_invalide', v.message);
    const ep = v.entree;
    prep = {
      plan: ep.plan, page: ep.page, empreinte: () => empreinteRelecture(ep), plafond: (m) => plafondRelecture(ep, m),
      demande: (m) => construireDemande(ep, m), valider: (s) => validerReponse(s, ep.plan, ep.contexte ?? null),
    };
  }
  const entree = { plan: prep.plan, page: prep.page };
  if (entree.plan.pieces.length === 0) return refus(400, 'requete_invalide', 'Aucune pièce lue sur ce niveau : rien à relire.');
  // RELECTURE-PLANS-2 : pièce jointe relue (dossier de l'appelant) et appel de lecture, pour la mémoire du serveur.
  const c0 = corps as Record<string, unknown>;
  let pieceJointe: string | null = null;
  if (c0['piece_jointe'] !== undefined && c0['piece_jointe'] !== null) {
    const pj = validerCheminPieceJointe(c0['piece_jointe'], d.userId);
    if (!pj.ok) return refus(400, 'requete_invalide', `piece_jointe : ${pj.erreur}`);
    pieceJointe = pj.chemin;
  }
  const appelId = lireAppelId(c0['appel_id']);
  const avecMemoire = Boolean(d.memoire && pieceJointe && entree.page !== null);
  const empreinte = avecMemoire ? await prep.empreinte() : null;
  if (avecMemoire) {
    let deja: LigneRelecture | null = null;
    try { deja = await d.memoire!.chercher({ pieceJointe: pieceJointe!, page: entree.page!, empreinte: empreinte! }); }
    catch (e) { console.warn('[relire-plan-v1] mémoire indisponible (lecture)', e instanceof Error ? e.message : String(e)); }
    const rel = deja && deja.relecture && typeof deja.relecture === 'object' && (deja.relecture as Record<string, unknown>)['version'] === VERSION_RELECTURE ? deja.relecture as RelectureValidee : null;
    if (deja && rel) {
      const eur = typeof deja.cout_eur_ht === 'string' ? Number(deja.cout_eur_ht) : deja.cout_eur_ht;
      const rep: ReponseRelecture = {
        ok: true, relecture: rel,
        cout: { jetons: deja.cout_jetons, jetons_reserves: deja.cout_jetons_reserves, eur_ht: Number.isFinite(eur) ? eur : eurDepuisJetons(deja.cout_jetons), jetons_entree: null, jetons_sortie: null, modele: deja.modele },
        debit_jetons: 0, deja_relue: true,
        memoire: { id: deja.id, cree_le: deja.cree_le, decisions: deja.decisions ?? {}, application: deja.application ?? null },
      };
      return json(rep);
    }
  }

  // Conversation : rattachée à la réservation seulement si elle appartient à l'appelant.
  const conv = (corps as Record<string, unknown>)['conversation_id'];
  let conversationId: string | null = null;
  if (typeof conv === 'string' && RE_UUID.test(conv) && d.conversationDeLAppelant) {
    conversationId = (await d.conversationDeLAppelant(conv).catch(() => false)) ? conv : null;
  }

  // 1. Plafond AVANT l'appel.
  const plafond = prep.plafond(d.modele);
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
    reponse = await d.appelerAnthropic(prep.demande(d.modele));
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
  const valide = prep.valider(extraireSortieOutil(reponse.json));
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

  // 5. RELECTURE-PLANS-2 : mémoire du serveur (la relecture est rendue même si l'enregistrement échoue).
  let memoire: ReponseRelecture['memoire'] = null;
  if (avecMemoire) {
    try {
      const l = await d.memoire!.enregistrer({
        pieceJointe: pieceJointe!, page: entree.page!, niveauId: entree.plan.niveau.id, empreinte: empreinte!, conversationId, appelId,
        relecture: valide.relecture, coutJetons: jetons, coutJetonsReserves: plafond.jetons, coutEurHT: eurDepuisJetons(jetons),
        jetonsEntree: usage?.entree ?? null, jetonsSortie: usage?.sortie ?? null, modele: d.modele,
      });
      memoire = { id: l.id, cree_le: l.cree_le, decisions: {}, application: null };
    } catch (e) { console.warn('[relire-plan-v1] mémoire indisponible (écriture)', e instanceof Error ? e.message : String(e)); }
  }

  const corpsReponse: ReponseRelecture = {
    ok: true,
    relecture: valide.relecture,
    cout: { jetons, jetons_reserves: plafond.jetons, eur_ht: eurDepuisJetons(jetons), jetons_entree: usage?.entree ?? null, jetons_sortie: usage?.sortie ?? null, modele: d.modele },
    debit_jetons: jetons, deja_relue: false, memoire,
  };
  return json(corpsReponse);
}
