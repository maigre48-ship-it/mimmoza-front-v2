// supabase/functions/_shared/registre/routage.ts
// T1.8 — ROUTAGE DES MODÈLES PAR TÂCHE (§ 26, ARCHITECTURE_CIBLE § 5.2), PLAFONNÉ PAR LA FORMULE.
// Décision D-4 NON TRANCHÉE : DÉSACTIVÉ par défaut. Actif seulement avec le secret COPILOT_ROUTAGE=par-tache.
// Sans le secret, le chat garde exactement son modèle actuel (PLAN_POLICY → resolveTier).
//
// Classification DÉTERMINISTE (pas de « LLM routeur » : il coûterait un appel de plus) :
//   · Haiku  : question courte de lecture ou relance, sans pièce jointe ni mot de raisonnement ;
//   · Sonnet : tour d'orchestration standard (défaut) ;
//   · Opus   : seulement si l'utilisateur l'a CHOISI (menu de modèle = confirmation) et que sa formule l'autorise.
// Le plafond est le palier le plus haut de la formule (PLAN_POLICY.tiers) : on peut descendre, jamais monter au-delà.
// Les seuils sont à régler après mesure (usage_couts) et passage du banc (evals/copilot).

import { valeurInterrupteur } from "../config/interrupteurs.ts";
export type Palier = 'haiku' | 'sonnet' | 'opus';
const ORDRE: Record<Palier, number> = { haiku: 0, sonnet: 1, opus: 2 };

export const routageParTacheActif = (lire: (k: string) => string | undefined): boolean => valeurInterrupteur(lire, 'COPILOT_ROUTAGE') === 'par-tache';

/** Mots qui demandent du raisonnement : jamais Haiku. */
const RAISONNEMENT = /\b(compar|variante|recommand|conseill|arbitr|strat[ée]g|optimi|analys|[ée]tud|bilan|faisabilit|r[èe]glement|plu\b|justifi|pourquoi|sc[ée]nario|rapport|dossier|synth[èe]se|calcul|rentab|marge|projet)/i;
/** Lecture simple ou relance courte. */
const LECTURE = /^(quel|quelle|quels|quelles|combien|o[uù]|quand|qui|est-ce|c'est quoi|donne|montre|rappelle|liste|ouvre|merci|ok|oui|non|d'accord|parfait|super)\b/i;

export const SEUIL_COURT = 160;

export interface EntreeRoutage {
  /** Paliers autorisés par la formule (PLAN_POLICY[plan].tiers). */
  paliersFormule: readonly Palier[];
  /** Palier résolu aujourd'hui (resolveTier) : référence journalisée. */
  palierActuel: Palier;
  /** Palier choisi par l'utilisateur dans le menu (pro uniquement, comme aujourd'hui). */
  palierDemande?: Palier;
  texte: string;
  piecesJointes: number;
}
export interface DecisionRoutage { palier: Palier; raison: string; plafond: Palier; palierActuel: Palier }

export function routerModele(e: EntreeRoutage): DecisionRoutage {
  const plafond = e.paliersFormule.reduce<Palier>((m, p) => (ORDRE[p] > ORDRE[m] ? p : m), 'haiku');
  const borner = (p: Palier): Palier => (ORDRE[p] > ORDRE[plafond] ? plafond : p);
  const texte = (e.texte ?? '').trim();
  let choix: Palier;
  let raison: string;
  if (e.palierDemande === 'opus') { choix = 'opus'; raison = 'Opus choisi par l’utilisateur (menu)'; }
  else if (e.piecesJointes > 0) { choix = 'sonnet'; raison = 'pièce jointe'; }
  else if (texte.length > 0 && texte.length <= SEUIL_COURT && !RAISONNEMENT.test(texte) && LECTURE.test(texte)) { choix = 'haiku'; raison = 'lecture ou relance courte'; }
  else { choix = 'sonnet'; raison = 'tour standard'; }
  const palier = borner(choix);
  return { palier, raison: palier === choix ? raison : `${raison} ; plafonné par la formule (${plafond})`, plafond, palierActuel: e.palierActuel };
}
