// supabase/functions/copilot-chat/agent/bilan-marchand.ts
// =============================================================================
// INTÉGRATION 14 (décision d'Albé du 07/12/2026) — outil « calculer_bilan_marchand » (MARCHAND-BILAN-1 § 7) derrière
// l'interrupteur COPILOT_BILAN_MARCHAND, ÉTEINT par défaut (même patron que COPILOT_VARIANTES_PROGRAMME).
// Éteint (secret absent ou ≠ « actif ») : aucun outil dans TOOLS, aucune entrée de registre, aucune consigne dans le
// prompt système, aucun aiguillage → ce que voit le modèle est IDENTIQUE aux goldens d'avant (registre meta-4).
// Allumé : l'outil, ses métadonnées (META_INTERRUPTEURS, version de registre suffixée) et la phrase de la règle 4sexvicies.
// =============================================================================
import { valeurInterrupteur } from '../../_shared/config/interrupteurs.ts';
import { CHAT_BILAN_MARCHAND_SCHEMA, executerBilanMarchandTchat } from '../../_shared/finance/marchand/mod.ts';
import type { OutilDef } from './types.ts';

export const INTERRUPTEUR_BILAN_MARCHAND = 'COPILOT_BILAN_MARCHAND';
export const OUTIL_BILAN_MARCHAND = 'calculer_bilan_marchand';
export const SOURCE_BILAN_MARCHAND = 'moteur bilan marchand Mimmoza';

/** SEULE la valeur exacte « actif » allume l'outil. */
export function bilanMarchandActif(lire: (k: string) => string | undefined): boolean {
  return valeurInterrupteur(lire, INTERRUPTEUR_BILAN_MARCHAND) === 'actif';
}

export const OUTIL_BILAN_MARCHAND_DEF: OutilDef = {
  name: OUTIL_BILAN_MARCHAND,
  description: "CALCULE le bilan d'une opération de MARCHAND DE BIENS (achat, frais réduits si engagement de revendre, travaux au barème du simulateur Mimmoza et/ou devis, division, revente, TVA sur marge, marge sur coût de revient ET sur CA, TRI, prix d'achat cible). Ne calcule rien toi-même : cite a_citer ; signale les hypothèses [H] ; demande les données manquantes.",
  input_schema: CHAT_BILAN_MARCHAND_SCHEMA,
  available_in_modes: ['quick', 'advanced', 'report'],
} as unknown as OutilDef;

/** Liste ajoutée à TOOLS (juste après calculer_bilan_financier) : vide si l'interrupteur est éteint. */
export function outilsBilanMarchand(lire: (k: string) => string | undefined): OutilDef[] {
  return bilanMarchandActif(lire) ? [OUTIL_BILAN_MARCHAND_DEF] : [];
}

/** Phrase insérée dans la règle 4sexvicies : chaîne vide si l'interrupteur est éteint (prompt d'avant à l'octet). */
export function consigneBilanMarchand(lire: (k: string) => string | undefined): string {
  return bilanMarchandActif(lire)
    ? "Pour un MARCHAND DE BIENS (achat-revente d'un bien existant, avec ou sans travaux ou division), appelle calculer_bilan_marchand plutôt que calculer_bilan_financier et cite ses résultats a_citer (marge sur coût de revient et sur CA, TVA, TRI, prix d'achat cible) sans les recalculer. "
    : '';
}

/** Exécution : moteur unique du bilan marchand ; le modèle cite a_citer sans recalculer. */
export function executerOutilBilanMarchand(input: Record<string, unknown>) {
  const r = executerBilanMarchandTchat(input);
  return { status: r.status === 'ok' ? 'ok' as const : 'partial' as const, source: SOURCE_BILAN_MARCHAND, data: { ...r.data, a_citer: r.a_citer }, message: r.message };
}
