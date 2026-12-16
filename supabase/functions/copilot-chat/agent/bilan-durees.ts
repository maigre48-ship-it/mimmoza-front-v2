// supabase/functions/copilot-chat/agent/bilan-durees.ts
// =============================================================================
// BILAN-DUREES-1 (12/12/2026) — durées des phases (promesse, permis, purge des recours, travaux, commercialisation),
// calendrier de l'opération et frais financiers expliqués dans `calculer_bilan_financier`, derrière l'interrupteur
// COPILOT_BILAN_DUREES, ÉTEINT par défaut (même patron que COPILOT_BILAN_MARCHAND).
// Éteint (secret absent ou ≠ « actif ») : schéma d'outil CHAT_BILAN_SCHEMA d'avant (même objet), exécution d'avant
// (`case 'calculer_bilan_financier': return calculateChatBilan(input);`) → goldens inchangés.
// CHIFFRAGE-CONTROLE-1 : ce module donne aussi le schéma enrichi des champs du contrôle du coût (COPILOT_CHIFFRAGE_CONTROLE).
// Allumé : schéma + champs duree_*_mois / taux_credit_pct / date_debut_operation ; en mode programme, ventes à partir
// de l'obtention du permis, sortie + `calendrier`, `frais_financiers_detail`, `durees_supposees`.
// =============================================================================
import { valeurInterrupteur } from '../../_shared/config/interrupteurs.ts';
import { CHAMPS_CONTROLE_COUT, CHAT_BILAN_SCHEMA, CHAT_BILAN_SCHEMA_DUREES } from '../../_shared/finance/chatBilan.ts';
import { chiffrageControleActif } from '../../_shared/finance/controleCoutTravaux.ts';

export const INTERRUPTEUR_BILAN_DUREES = 'COPILOT_BILAN_DUREES';

/** SEULE la valeur exacte « actif » allume les durées. */
export function bilanDureesActif(lire: (k: string) => string | undefined): boolean {
  return valeurInterrupteur(lire, INTERRUPTEUR_BILAN_DUREES) === 'actif';
}

/** Schéma de `calculer_bilan_financier` : celui d'avant (même objet) tant que l'interrupteur est éteint. */
export function schemaBilanFinancier(lire: (k: string) => string | undefined): typeof CHAT_BILAN_SCHEMA | typeof CHAT_BILAN_SCHEMA_DUREES {
  return bilanDureesActif(lire) ? CHAT_BILAN_SCHEMA_DUREES : CHAT_BILAN_SCHEMA;
}

/**
 * CHIFFRAGE-CONTROLE-1 — schéma de `calculer_bilan_financier` lu par copilot-chat/index.ts : celui de schemaBilanFinancier
 * (MÊME objet) tant que COPILOT_CHIFFRAGE_CONTROLE est éteint ; allumé → mêmes champs + typologie, niveaux, gamme, zone ABC
 * et places en sous-sol (CHAMPS_CONTROLE_COUT), sur le schéma avec ou sans durées. schemaBilanFinancier n'est pas modifié.
 */
export type SchemaBilanControle = { readonly type: 'object'; readonly properties: typeof CHAT_BILAN_SCHEMA.properties & Partial<typeof CHAT_BILAN_SCHEMA_DUREES.properties> & typeof CHAMPS_CONTROLE_COUT };
export function schemaBilanFinancierAvecControle(lire: (k: string) => string | undefined): typeof CHAT_BILAN_SCHEMA | typeof CHAT_BILAN_SCHEMA_DUREES | SchemaBilanControle {
  const base = schemaBilanFinancier(lire);
  if (!chiffrageControleActif(lire)) return base;
  return { ...base, properties: { ...base.properties, ...CHAMPS_CONTROLE_COUT } };
}
