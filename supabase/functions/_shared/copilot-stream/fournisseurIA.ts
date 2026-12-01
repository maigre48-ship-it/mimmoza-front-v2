// supabase/functions/_shared/copilot-stream/fournisseurIA.ts
// =============================================================================
// VIS-21 (23/11/2026) — PANNE DU FOURNISSEUR D'IA (Anthropic), distinguée du solde de l'utilisateur.
//
// Cas réel du 23/11 (~09:26 UTC, conversation a7cca310…) : le compte API Anthropic de Mimmoza était à court de crédit
// (« Anthropic API 400 … Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to
// upgrade or purchase credits. »). Le front lisait « credits » dans ce texte et affichait « Vous n'avez plus assez de
// jetons » à un utilisateur qui en avait 1 049 ; la mission lancée ensuite s'est close en ÉCHEC après 3 essais.
//
// Code PUR, partagé par le front (node --test) et les Edge Functions (Deno).
// =============================================================================

// ORCH-2 (01/12/2026, soir) : le banc réel s'est arrêté sur le même « credit balance is too low » (400). Ajouts :
//   · 'acces_refuse' : clé d'API de Mimmoza refusée ou révoquée (« Anthropic API 401 … authentication_error … invalid
//     x-api-key », 403 permission_error). Avant : le front lisait « 401 » et affichait « Votre session a expirée » à un
//     utilisateur connecté, et aucune alerte administrateur n'était journalisée ;
//   · limite de dépense du compte (« You have reached your specified API usage limits ») = crédit épuisé ;
//   · message à l'utilisateur pour ces pannes BLOQUANTES : « … momentanément indisponible : Mimmo ne peut pas répondre
//     pour l'instant, l'équipe Mimmoza est prévenue » (journal client_errors, page admin « Erreurs ») ; jetons non débités.
//     Le début de phrase d'avant est gardé : le front le reconnaît (vis21UneSeuleAction.test.ts, « Mission interrompue : … »).
export type PanneFournisseur = 'credit_epuise' | 'surcharge' | 'acces_refuse';

const RE_CREDIT = /credit balance is too low|plans\s*&\s*billing|purchase credits|reached your specified api usage limits?|api usage limits? (has been |have been )?reached/i;
const RE_ACCES = /anthropic api (401|403)\b|authentication_error|invalid x-api-key|permission_error/i;
const RE_SURCHARGE = /overloaded|anthropic api (429|503|529)|rate_limit_error|\b529\b/i;

/** Erreur du fournisseur d'IA (crédit du compte Mimmoza épuisé, clé refusée, surcharge) ; null : autre erreur. */
export function panneFournisseurIA(brut: unknown): PanneFournisseur | null {
  const e = typeof brut === 'string' ? brut : brut instanceof Error ? brut.message : '';
  if (!e) return null;
  if (RE_CREDIT.test(e)) return 'credit_epuise';
  if (RE_ACCES.test(e)) return 'acces_refuse';
  if (RE_SURCHARGE.test(e)) return 'surcharge';
  return null;
}

/** Panne qui ne passera pas en réessayant (crédit, clé) : arrêt immédiat, alerte admin. La surcharge, elle, passe. */
export function panneBloquante(p: PanneFournisseur | null): boolean {
  return p === 'credit_epuise' || p === 'acces_refuse';
}

/** ORCH-2 : message à l'utilisateur pour une panne BLOQUANTE du fournisseur (crédit épuisé, clé refusée). */
export const MESSAGE_MIMMO_INDISPONIBLE =
  "Le service d'IA de Mimmoza est momentanément indisponible : Mimmo ne peut pas répondre pour l'instant, l'équipe Mimmoza est prévenue. Vos jetons ne sont pas débités. Réessayez plus tard.";
export const MESSAGE_FOURNISSEUR_CREDIT = MESSAGE_MIMMO_INDISPONIBLE;
export const MESSAGE_FOURNISSEUR_SURCHARGE =
  "Le service d'IA est momentanément saturé. Vos jetons ne sont pas débités. Réessayez dans quelques instants.";

/** Message honnête à afficher pour une panne du fournisseur ; null : pas une panne du fournisseur. */
export function messagePanneFournisseur(brut: unknown): string | null {
  const p = panneFournisseurIA(brut);
  return panneBloquante(p) ? MESSAGE_MIMMO_INDISPONIBLE : p === 'surcharge' ? MESSAGE_FOURNISSEUR_SURCHARGE : null;
}

/** Texte de l'alerte administrateur (journal client_errors, code CODE_JOURNAL_FOURNISSEUR). Pure. */
export function alerteAdminFournisseur(p: PanneFournisseur, detail: string): string {
  return p === 'credit_epuise'
    ? `ALERTE ADMIN — crédit du compte API Anthropic épuisé (recharger Plans & Billing) : ${detail}`
    : p === 'acces_refuse'
      ? `ALERTE ADMIN — clé d'API Anthropic refusée (401/403 : vérifier le secret ANTHROPIC_API_KEY) : ${detail}`
      : `fournisseur d'IA saturé : ${detail}`;
}

/** Début de la « question » posée par une mission mise en pause pour panne du fournisseur (reconnue par le front). */
export const PREFIXE_PAUSE_FOURNISSEUR = 'Mission en pause : le service d’IA de Mimmoza est momentanément indisponible';

export function questionPauseFournisseur(p: PanneFournisseur): string {
  return `${PREFIXE_PAUSE_FOURNISSEUR} (${p === 'credit_epuise' ? 'crédit du fournisseur épuisé côté Mimmoza' : p === 'acces_refuse' ? 'accès au fournisseur refusé côté Mimmoza' : 'service saturé'}). `
    + 'Aucun jeton n’est débité pour l’étape interrompue ; votre réserve reste mise de côté. Cliquez « Reprendre » quand le service sera rétabli.';
}

export function estPauseFournisseur(question: unknown): boolean {
  return typeof question === 'string' && question.startsWith(PREFIXE_PAUSE_FOURNISSEUR);
}

/** Réponse envoyée par le bouton « Reprendre » d'une mission en pause (agent_mission_repondre). */
export const REPONSE_REPRENDRE = 'Reprendre la mission';

/** Code du journal (client_errors) — alerte de la page admin « Erreurs ». */
export const CODE_JOURNAL_FOURNISSEUR = 'fournisseur_ia_indisponible';
