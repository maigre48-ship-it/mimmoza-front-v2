// supabase/functions/_shared/urbanisme/surfaceTerrain.ts — SURFACE-TERRAIN-1 (28/12/2026)
// =============================================================================
// UNE surface de référence du terrain pour toute la mission : celle sur laquelle M03 applique les règles du PLU
// (enveloppe `surface_terrain_m2` de la synthèse d'urbanisme = contenance cadastrale de la parcelle, ou somme des
// contenances des parcelles de l'unité foncière ; aire du contour seulement si une contenance n'est pas publiée).
// Les pourcentages « du terrain » se calculent sur elle. La surface MESURÉE sur le contour dessiné (plans de principe,
// M07 / M08) n'est indiquée qu'une fois, en note, si elle s'en écarte de plus de 2 % — jamais en mélange.
//
// Interrupteur COPILOT_SURFACE_TERRAIN_UNIQUE (éteint par défaut ; seule la valeur « actif » allume, secret individuel
// ou liste COPILOT_INTERRUPTEURS). Lu par copilot-chat (M19) : éteint, rien n'est transmis et mission-plans-v1 produit
// la sortie d'avant, à l'octet. Module PUR (sauf la lecture de l'interrupteur).
// =============================================================================

import { lireEnv, valeurInterrupteur, type Lire } from '../config/interrupteurs.ts';

export const INTERRUPTEUR_SURFACE_TERRAIN_UNIQUE = 'COPILOT_SURFACE_TERRAIN_UNIQUE';
export const surfaceTerrainUniqueActif = (lire: Lire = lireEnv): boolean => valeurInterrupteur(lire, INTERRUPTEUR_SURFACE_TERRAIN_UNIQUE) === 'actif';

/** Écart (en %) au-delà duquel la surface mesurée sur le plan est signalée en note. */
export const SEUIL_ECART_SURFACE_PCT = 2;

/** Surface de référence transmise par copilot-chat à mission-plans-v1 (champ `permis.surface_terrain`). */
export interface SurfaceReference {
  readonly m2: number;
  /** D'où vient la valeur, telle qu'écrite au client (« somme des contenances cadastrales des 2 parcelles »). */
  readonly source: string;
  /** true : contenance cadastrale (ou somme des contenances) ; false : autre surface retenue par M03. */
  readonly contenance: boolean;
}

const nb = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {});
const pareil = (a: number | null, b: number) => a !== null && Math.abs(a - b) < 0.5;
const m2 = (v: number) => `${String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} m²`;
const fr1 = (v: number) => v.toFixed(1).replace('.', ',').replace(/,0$/, '');

/**
 * Surface de référence de la mission, tirée des données de M03 (`surface_terrain_m2`) et nommée d'après M01 :
 * égale à la somme des contenances de l'unité (M03 l'a appliquée) ou à la contenance de la parcelle → « contenance » ;
 * sinon dite « surface retenue par la synthèse d'urbanisme (M03) ». null : M03 sans surface (rien n'est transmis).
 */
export function surfaceReferenceDeMission(donneesM03: unknown, donneesM01: unknown): SurfaceReference | null {
  const u = obj(donneesM03), m01 = obj(donneesM01);
  const s = nb(u.surface_terrain_m2);
  if (s === null || !(s > 0)) return null;
  const uf = obj(m01.unite_fonciere);
  const n = Array.isArray(uf.parcelles) ? uf.parcelles.length : 0;
  if (n > 1 && obj(u.unite_fonciere).appliquee === true && pareil(nb(uf.surface_totale_m2), s)) {
    return { m2: s, source: `somme des contenances cadastrales des ${n} parcelles`, contenance: true };
  }
  if (n <= 1 && pareil(nb(m01.contenance_m2), s)) return { m2: s, source: 'contenance cadastrale', contenance: true };
  return { m2: s, source: 'surface retenue par la synthèse d’urbanisme (M03)', contenance: false };
}

/** Lecture SANS confiance du champ transmis (mission-plans-v1). null : absent ou illisible → sortie d'avant. */
export function lireSurfaceReference(v: unknown): SurfaceReference | null {
  const o = obj(v);
  const s = nb(o.m2);
  if (s === null || !(s > 0) || s > 10_000_000) return null;
  const source = typeof o.source === 'string' && o.source.trim() ? o.source.trim().replace(/\s+/g, ' ').slice(0, 120) : null;
  if (!source) return null;
  return { m2: s, source, contenance: o.contenance === true };
}

/** Écart relatif (en %) de la surface mesurée à la référence. */
export const ecartSurfacePct = (reference: number, mesuree: number): number => Math.abs(mesuree - reference) / reference * 100;

/** Part (en %) d'une surface dans la surface de référence, au dixième. */
export const pctDuTerrain = (surface: number, reference: number): number => Math.round(surface / reference * 1000) / 10;

/**
 * Note unique « surface mesurée sur le plan : 2 490 m², écart de 6 % avec la contenance cadastrale » — seulement si
 * l'écart dépasse SEUIL_ECART_SURFACE_PCT ; sinon null (rien n'est dit).
 */
export function noteSurfaceMesuree(ref: SurfaceReference, mesuree: number | null): string | null {
  if (mesuree === null || !(mesuree > 0)) return null;
  const e = ecartSurfacePct(ref.m2, mesuree);
  if (!(e > SEUIL_ECART_SURFACE_PCT)) return null;
  return `surface mesurée sur le plan : ${m2(mesuree)}, écart de ${fr1(e)} % avec ${ref.contenance ? 'la contenance cadastrale' : 'la surface de référence'}`;
}
