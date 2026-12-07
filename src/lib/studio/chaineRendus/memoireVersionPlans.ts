// src/lib/studio/chaineRendus/memoireVersionPlans.ts
// =============================================================================
// SITE-CHAINE-1 (03/12/2026) — mémoire légère (aucune dépendance) de la version des plans connue par conversation.
// Alimentée par le pont du Studio (compte rendu d'un dossier de plans reçu) et par l'écran qui relit les traces de la
// conversation ; lue au moment de créer un travail de rendu. Équivalent site de `versionPlansCourante.ts` du Studio.
// =============================================================================
import type { VersionPlansConnue } from './optionsChaine.ts';

const memoire = new Map<string, VersionPlansConnue>();

export function noterVersionPlans(conversationId: string | null | undefined, v: VersionPlansConnue): void {
  if (!conversationId || !v.dossierProduit) return;
  memoire.set(conversationId, v);
}

export function versionPlansMemorisee(conversationId: string | null | undefined): VersionPlansConnue | null {
  return conversationId ? memoire.get(conversationId) ?? null : null;
}

export function oublierVersionsPlans(): void { memoire.clear(); }
