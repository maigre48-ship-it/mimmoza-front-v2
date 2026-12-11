// supabase/functions/_shared/rendu/optionsImagesServeur.ts
// =============================================================================
// IMAGES-MISSION-1 — VALIDATION CÔTÉ CODE des options d'une IMAGE (M14) déposée par le SERVEUR (clé service_role).
// -----------------------------------------------------------------------------
// Même raison que optionsFilmServeur.ts : le déclencheur `_studio_jobs_proteger` laisse passer `service_role` SANS appeler
// `_studio_job_options_valides`. Le contrôle est donc fait ICI, avant toute insertion :
//   · sous-ensemble STRICT de la branche `image` de `_studio_job_options_valides` (20261125120000) et de
//     `validerOptions('image', …)` du site (travauxLogique.ts) — concordance testée ;
//   · PLUS STRICT pour une mission : clés `vues`, `qualite`, `livraison` SEULEMENT (ni photo, ni fond, ni pack, ni
//     ambiance : l'image est le RENDU de la maquette de la mission, ambiance du brief) ; `qualite` OBLIGATOIRE et égale
//     à « finale » (une mission ne commande JAMAIS un aperçu : « livré » = vue en définition finale) ; `vues` OBLIGATOIRES,
//     1 à 6 (MAX_VUES_PAR_IMAGE, la base et le worker), sans doublon, toutes « cochables » au catalogue VIS-03/VIS-04
//     (`vuesDisponibles()` : disponibles ou sous condition, jamais « bientôt ») ; `livraison` = EXACTEMENT
//     `{ active: true, mention: LEGENDE_RENDU }` (même livraison commerciale légendée que commande-image-v1).
// Pur, sans E/S. Tests : rendu/tests/fileStudioServeur.test.ts.
// =============================================================================

import { MAX_VUES_PAR_IMAGE, VUES_CATALOGUE, vuesDisponibles, type VueCatalogue } from '../../../../src/lib/studio/catalogueVues.ts';

type Obj = Record<string, unknown>;
const estObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);

export type ValidationImages<T> = { ok: true; valeur: T } | { ok: false; erreur: string };

/**
 * Légende portée par chaque image livrée. COPIE de `LEGENDE_RENDU` (rendu/commandeImage.ts), pour ne pas embarquer la
 * commande d'images dans la copie déployée de copilot-chat ; concordance testée.
 */
export const LEGENDE_IMAGES_MISSION = 'Rendu du projet — non contractuel';

/** Clés admises pour une image de MISSION (sous-ensemble de la branche `image` de la base). */
export const CLES_IMAGES_MISSION: readonly string[] = ['vues', 'qualite', 'livraison'];

export interface OptionsImagesMission {
  readonly vues: VueCatalogue[];
  readonly qualite: 'finale';
  readonly livraison: { readonly active: true; readonly mention: string };
}

/** Options d'une image de mission pour des vues choisies (ordre du catalogue ; validées par `validerOptionsImagesMission`). */
export function optionsImagesMission(vues: readonly string[]): OptionsImagesMission {
  return { vues: VUES_CATALOGUE.filter((v) => vues.includes(v)), qualite: 'finale', livraison: { active: true, mention: LEGENDE_IMAGES_MISSION } };
}

/** Validation stricte des options d'une image de mission (rend les options normalisées, ordre du catalogue). */
export function validerOptionsImagesMission(o: unknown, dispo: readonly VueCatalogue[] = vuesDisponibles()): ValidationImages<OptionsImagesMission> {
  if (!estObj(o)) return { ok: false, erreur: 'options illisibles' };
  const inconnue = Object.keys(o).find((k) => !CLES_IMAGES_MISSION.includes(k));
  if (inconnue) return { ok: false, erreur: `option « ${inconnue} » non admise pour une image de mission` };
  if (o.qualite !== 'finale') return { ok: false, erreur: 'une mission ne commande que la définition finale (jamais d’aperçu)' };
  const v = o.vues;
  if (!Array.isArray(v) || v.length < 1 || v.length > MAX_VUES_PAR_IMAGE) return { ok: false, erreur: `de 1 à ${MAX_VUES_PAR_IMAGE} vues` };
  if (v.some((x) => typeof x !== 'string' || !(dispo as readonly string[]).includes(x))) return { ok: false, erreur: 'vue inconnue ou pas encore produite (catalogue des vues)' };
  if (new Set(v).size !== v.length) return { ok: false, erreur: 'vue demandée deux fois' };
  const l = o.livraison;
  if (!estObj(l) || Object.keys(l).sort().join(',') !== 'active,mention' || l.active !== true || l.mention !== LEGENDE_IMAGES_MISSION) {
    return { ok: false, erreur: 'livraison : la livraison commerciale légendée « Rendu du projet — non contractuel » est obligatoire' };
  }
  return { ok: true, valeur: optionsImagesMission(v as string[]) };
}
