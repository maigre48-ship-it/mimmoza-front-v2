// src/lib/studio/chaineRendus/travailChaine.ts
// =============================================================================
// SITE-CHAINE-1 (03/12/2026) — options d'un travail du site au moment de sa création (`creerTravail`, travaux.ts).
// Interrupteur éteint : options rendues TELLES QUELLES (aucun changement de comportement). Allumé : version des plans
// (donnée, sinon mémorisée pour la conversation), version de la maquette et séquence (si données) ajoutées ; refus
// d'un rendu périmé avant toute insertion ; options de repli SANS ces clés si la base les refuse encore.
// FILM-VISITE-2 : « allumé » = constante du code OU essai local en développement (`chaineRendusOptionsActives`).
// Pur (hors lecture de la mémoire de la conversation).
// =============================================================================
import { avecOptionsChaine, chaineRendusOptionsActives, optionsChaineRendu } from './optionsChaine.ts';
import { versionPlansMemorisee } from './memoireVersionPlans.ts';
import type { TypeTravail } from '../travauxLogique.ts';

export interface DemandeChaine {
  /** Version des plans à transmettre ; undefined : celle mémorisée pour la conversation ; null : aucune. */
  readonly versionPlans?: string | null;
  readonly versionMaquette?: string | null;
  /** Fichier de séquence « mimmoza.sequence-film » (film seulement). */
  readonly sequence?: unknown;
  /** SITE-CHAINE-2 — plan de visite validé « mimmozia.plan-visite-valide » (visite 360° seulement), s'il est connu. */
  readonly planVisite?: unknown;
}

export type OptionsTravailChaine<T> =
  | { readonly ok: true; readonly options: T; readonly repli: T | null; readonly notes: readonly string[] }
  | { readonly ok: false; readonly message: string };

export function optionsDuTravailChaine<T extends object>(
  type: TypeTravail | string, conversationId: string | null | undefined, options: T, demande: DemandeChaine = {}, actif: boolean = chaineRendusOptionsActives(),
): OptionsTravailChaine<T> {
  if (!actif) return { ok: true, options, repli: null, notes: [] };
  const versionPlans = demande.versionPlans !== undefined ? demande.versionPlans : versionPlansMemorisee(conversationId)?.version ?? null;
  const c = optionsChaineRendu({ type, versionPlans, versionMaquette: demande.versionMaquette ?? null, sequence: demande.sequence ?? null, planVisite: demande.planVisite ?? null });
  if (!c.ok) return { ok: false, message: c.message };
  if (Object.keys(c.cles).length === 0) return { ok: true, options, repli: null, notes: c.notes };
  return { ok: true, options: avecOptionsChaine(options, c.cles), repli: options, notes: c.notes };
}
