// supabase/functions/valuation-engine/analyseRapide.ts
// =============================================================================
// ANALYSE-RAPIDE-SERVEUR-1 (18/12/2026) — c'est le SERVEUR qui clôt le ticket d'analyse rapide.
//
// Avant : le navigateur réservait l'analyse (consume_free_quick_analysis / debit_quick_analysis → ticket), appelait
// ce moteur, puis décidait LUI-MÊME du remboursement (refund_quick_analysis) : un compte pouvait se faire rembourser
// une analyse réussie (SECU-AUDIT-2, I3).
// Maintenant (interrupteurs allumés) : le navigateur envoie son ticket dans le corps (`ticketAnalyseRapide`) ; ce
// moteur calcule, puis appelle avec la clé de service public.cloturer_analyse_rapide_serveur(ticket, compte, réussi) :
//   · calcul réussi (200)  → ticket « termine » (plus de remboursement possible) ;
//   · calcul en échec (400 / 500) → remboursement (mêmes règles : 15 min, 10 / 24 h).
// La réponse porte `analyseRapide` : { statut, rembourse, raison }.
//
// Interrupteurs (lireEnv : seule la valeur « actif » allume) :
//   · ANALYSE_RAPIDE_CLOTURE_SERVEUR   : clôture / remboursement par le serveur quand un ticket est fourni par un
//                                        compte connecté. Sans ticket : calcul comme avant.
//   · ANALYSE_RAPIDE_TICKET_OBLIGATOIRE: (implique la clôture) un appel qui n'est pas de la clé de service DOIT
//                                        présenter un ticket « en_cours » de son compte, sinon 401 / 402 — ferme
//                                        l'appel direct du moteur sans payer.
// Éteints : la requête est traitée EXACTEMENT comme avant (aucun appel réseau, réponse identique).
// La clé de service (api-gateway, appels internes) n'est jamais concernée : calcul comme avant.
// =============================================================================

import { valeurInterrupteur, type Lire } from '../_shared/config/interrupteurs.ts';
import { clesService, estAppelService, utilisateurDuJwt } from '../_shared/auth/appelant.ts';

export interface ReponseMoteur { status: number; body: unknown }

export interface DepsAnalyseRapide {
  /** Lecteur d'environnement (Deno.env.get en production). */
  env?: Lire;
  fetch?: typeof fetch;
}

export const INTERRUPTEUR_CLOTURE = 'ANALYSE_RAPIDE_CLOTURE_SERVEUR';
export const INTERRUPTEUR_OBLIGATOIRE = 'ANALYSE_RAPIDE_TICKET_OBLIGATOIRE';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const envDeno: Lire = (k) => {
  const e = (globalThis as { Deno?: { env?: { get(k: string): string | undefined } } }).Deno?.env;
  try { return e?.get(k); } catch { return undefined; }
};

export interface ResultatCloture { statut: string | null; rembourse: boolean; raison: string | null }

/** Appel de public.cloturer_analyse_rapide_serveur avec la clé de service (PostgREST). Jamais d'exception. */
export async function cloturerTicket(
  ticket: string, userId: string, reussi: boolean, deps: DepsAnalyseRapide = {},
): Promise<ResultatCloture> {
  const env = deps.env ?? envDeno;
  const f = deps.fetch ?? fetch;
  const url = (env('SUPABASE_URL') ?? '').replace(/\/+$/, '');
  const cle = clesService(env)[0];
  if (!url || !cle) return { statut: null, rembourse: false, raison: 'CLOTURE_IMPOSSIBLE' };
  try {
    const r = await f(`${url}/rest/v1/rpc/cloturer_analyse_rapide_serveur`, {
      method: 'POST',
      headers: { apikey: cle, Authorization: `Bearer ${cle}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_ticket: ticket, p_user: userId, p_reussi: reussi }),
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) {
      console.warn('[valuation-engine] clôture du ticket d\'analyse rapide refusée :', r.status);
      return { statut: null, rembourse: false, raison: 'CLOTURE_IMPOSSIBLE' };
    }
    const d = await r.json() as { statut?: unknown; rembourse?: unknown; raison?: unknown };
    return {
      statut: typeof d?.statut === 'string' ? d.statut : null,
      rembourse: d?.rembourse === true,
      raison: typeof d?.raison === 'string' ? d.raison : null,
    };
  } catch (e) {
    console.warn('[valuation-engine] clôture du ticket d\'analyse rapide impossible :', String(e));
    return { statut: null, rembourse: false, raison: 'CLOTURE_IMPOSSIBLE' };
  }
}

function avec(body: unknown, analyseRapide: ResultatCloture): Record<string, unknown> {
  const base = body && typeof body === 'object' && !Array.isArray(body) ? body as Record<string, unknown> : { resultat: body };
  return { ...base, analyseRapide };
}

/**
 * Enveloppe du calcul : `calculer` est le traitement historique (validation + moteur, renvoie 200 / 400 / 500).
 * Interrupteurs éteints → `calculer(input)` tel quel.
 */
export async function traiterAnalyseRapide(
  req: Request,
  input: unknown,
  calculer: (input: unknown) => ReponseMoteur,
  deps: DepsAnalyseRapide = {},
): Promise<ReponseMoteur> {
  const env = deps.env ?? envDeno;
  const obligatoire = valeurInterrupteur(env, INTERRUPTEUR_OBLIGATOIRE) === 'actif';
  const cloture = obligatoire || valeurInterrupteur(env, INTERRUPTEUR_CLOTURE) === 'actif';
  if (!cloture) return calculer(input);

  // Clé de service (api-gateway, appels internes) : jamais de ticket, calcul comme avant.
  if (estAppelService(req, env)) return calculer(input);

  const brut = input && typeof input === 'object' ? (input as Record<string, unknown>).ticketAnalyseRapide : undefined;
  const ticket = typeof brut === 'string' && UUID.test(brut) ? brut : null;
  if (!ticket && !obligatoire) return calculer(input);

  const userId = await utilisateurDuJwt(req, { env, fetch: deps.fetch });
  if (!userId) {
    if (obligatoire) return { status: 401, body: { error: 'Connectez-vous pour lancer une analyse.', code: 'NOT_AUTHENTICATED' } };
    return calculer(input);
  }
  if (!ticket) {
    return { status: 402, body: { error: 'Analyse rapide non réservée.', code: 'TICKET_REQUIS' } };
  }

  const r = calculer(input);
  const reussi = r.status === 200;
  const c = await cloturerTicket(ticket, userId, reussi, deps);
  if (!reussi) return { status: r.status, body: avec(r.body, c) };
  // « termine » ET raison nulle : c'est CET appel qui a clos le ticket. Un ticket déjà clos renvoie son ancien statut
  // (« termine » compris) avec raison DEJA_CLOS : il ne doit pas resservir.
  if (c.statut === 'termine' && c.raison === null) return { status: 200, body: avec(r.body, c) };
  if (obligatoire) {
    // Ticket inconnu, déjà clos ou clôture impossible : pas de résultat sans ticket valide.
    // (CLOTURE_IMPOSSIBLE : le ticket reste « en_cours » ; le navigateur peut réessayer avec le même ticket.)
    const status = c.raison === 'CLOTURE_IMPOSSIBLE' ? 503 : 402;
    return { status, body: { error: 'Analyse rapide non réservée ou déjà utilisée.', code: c.raison ?? 'TICKET_INVALIDE', analyseRapide: c } };
  }
  return { status: 200, body: avec(r.body, c) };
}
