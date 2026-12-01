// evals/copilot/bim17/arret-api.ts
// =============================================================
// ORCH-2 (01/12/2026, soir) — ARRÊT NET du banc sur une erreur d'API qui ne passera pas en réessayant.
//
// Passage réel du 01/12 à 19:10 : à R26d #2, l'API a répondu 400 « Your credit balance is too low… » ; le banc a
// enchaîné les 7 essais restants, puis le passage Sonnet 5.5 a joué ses 46 essais, TOUS en erreur (53 appels inutiles).
// Désormais : crédit épuisé, limite de dépense, clé refusée (401/403) → arrêt au PREMIER essai, résultats écrits,
// code de sortie 3. Une surcharge (429 rate_limit, 529 overloaded) reste réessayée (3 fois), puis compte comme un essai
// en erreur. Même classification que la production (supabase/functions/_shared/copilot-stream/fournisseurIA.ts). Pure.
// =============================================================
import { panneBloquante, panneFournisseurIA } from '../../../supabase/functions/_shared/copilot-stream/fournisseurIA.ts';

/** Erreur qui doit arrêter tout le banc (pas seulement l'essai). */
export class ArretBanc extends Error {
  readonly raison: string;
  constructor(raison: string, detail: string) { super(`${raison} — ${detail}`); this.raison = raison; this.name = 'ArretBanc'; }
}

/**
 * Raison d'arrêter le banc pour une réponse d'API en erreur, ou null (erreur propre à l'essai, ou surcharge à
 * réessayer). `texte` = corps de la réponse. Pure.
 */
export function raisonArretApi(status: number, texte: string): string | null {
  const panne = panneFournisseurIA(`Anthropic API ${status} : ${texte}`);
  if (panne === 'credit_epuise') return 'crédit du compte API épuisé (facturation)';
  if (panne === 'acces_refuse' || status === 401 || status === 403) return 'clé d’API refusée (401/403)';
  if (status === 429 && /billing|credit|quota|spend|usage limit/i.test(texte)) return 'limite de facturation atteinte (429)';
  if (panneBloquante(panne)) return 'fournisseur indisponible';
  return null;
}
