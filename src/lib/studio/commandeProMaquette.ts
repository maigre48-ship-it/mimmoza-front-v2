// src/lib/studio/commandeProMaquette.ts
// =============================================================================
// MAQUETTE-EXPORT (11/12/2026) — « Images & film pro » depuis la maquette 3D de la visite : règles PURES du
// parcours (PanneauImagesFilmPro.tsx), testées par commandeProMaquette.test.ts.
//
//   1. choix des livrables : images extérieures, images intérieures (une seule commande d'images, 6 vues au plus,
//      réservation en jetons par commande-image-v1), film (travail « film » de la file studio_jobs, comme le film
//      de l'Espace 3D : aucun jeton débité aujourd'hui) ;
//   2. estimation en jetons AVANT tout (catalogue MC-0 : M14 par vue avec palier, M15 pour le film) — le devis signé
//      du serveur fait foi pour les images ;
//   3. fiche.maquette_architecte (maquetteArchitecte.ts) et options des travaux (vues, qualite: "finale").
// Imports relatifs avec extension : testé sous node.
// =============================================================================

import { MAX_VUES_PAR_IMAGE, VUES_DISPONIBLES, libelleVue, type VueCatalogue } from './catalogueVues.ts';
import { jetonsDepuisEur, moduleMission, prixModuleHT } from '../../../supabase/functions/_shared/billing/catalogue.ts';
import type { PlacementSite, SiteMaquette } from './maquetteArchitecte.ts';

export type AmbiancePro = 'jour' | 'fin_de_journee' | 'crepuscule';
export const AMBIANCES_PRO: readonly AmbiancePro[] = ['jour', 'fin_de_journee', 'crepuscule'];
export const LIBELLES_AMBIANCE_PRO: Record<AmbiancePro, string> = { jour: 'Jour', fin_de_journee: 'Fin de journée', crepuscule: 'Crépuscule' };

const dispo = (v: readonly VueCatalogue[]): VueCatalogue[] => v.filter((x) => VUES_DISPONIBLES.includes(x));
/** Vues extérieures proposées (catalogue commun, disponibles aujourd'hui). */
export const VUES_EXTERIEURES_PRO: readonly VueCatalogue[] = dispo(['trois_quarts_gauche', 'trois_quarts_droite', 'face', 'angle_rue', 'aerienne', 'entree']);
/** Vues intérieures proposées (aménagement de la maquette : séjour, chambre, vue depuis la baie). */
export const VUES_INTERIEURES_PRO: readonly VueCatalogue[] = dispo(['sejour', 'chambre', 'vue_baie']);

export interface ChoixLivrables {
  readonly exterieur: boolean;
  readonly interieur: boolean;
  readonly film: boolean;
  readonly vuesExterieures: readonly VueCatalogue[];
  readonly vuesInterieures: readonly VueCatalogue[];
  readonly ambiance: AmbiancePro;
}

export const CHOIX_DEPART: ChoixLivrables = {
  exterieur: true, interieur: true, film: false,
  vuesExterieures: dispo(['trois_quarts_gauche', 'angle_rue']),
  vuesInterieures: dispo(['sejour', 'chambre']),
  ambiance: 'jour',
};

/** Vues de LA commande d'images (extérieures puis intérieures, sans doublon, 6 au plus), restreintes à l'exécutant. */
export function vuesCommandees(c: ChoixLivrables, capacites: { vues: readonly string[] } | null = null): VueCatalogue[] {
  const out: VueCatalogue[] = [];
  const prendre = (v: VueCatalogue) => { if (!out.includes(v) && (!capacites || capacites.vues.includes(v))) out.push(v); };
  if (c.exterieur) c.vuesExterieures.filter((v) => VUES_EXTERIEURES_PRO.includes(v)).forEach(prendre);
  if (c.interieur) c.vuesInterieures.filter((v) => VUES_INTERIEURES_PRO.includes(v)).forEach(prendre);
  return out.slice(0, MAX_VUES_PAR_IMAGE);
}

/** Vues choisies mais non commandables (exécutant actif, plafond de 6) : à dire, jamais à taire. */
export function vuesEcartees(c: ChoixLivrables, capacites: { vues: readonly string[] } | null = null): VueCatalogue[] {
  const gardees = vuesCommandees(c, capacites);
  const voulues = [...(c.exterieur ? c.vuesExterieures : []), ...(c.interieur ? c.vuesInterieures : [])];
  return voulues.filter((v, i) => voulues.indexOf(v) === i && !gardees.includes(v));
}

/** Ambiance du film (la file des films connaît « nuit », pas « crépuscule » : fin de journée à la place). */
export const ambianceFilm = (a: AmbiancePro): 'jour' | 'fin_de_journee' => (a === 'jour' ? 'jour' : 'fin_de_journee');

/** Options du travail « film » (valeurs admises par _studio_job_options_valides, branche film). */
export function optionsFilmPro(c: ChoixLivrables): Record<string, unknown> {
  return { duree_s: 60, ambiance: ambianceFilm(c.ambiance), format: '16:9', interieurs: c.interieur, musique: true, qualite: 'finale' };
}

// ───────────── estimation (catalogue MC-0) ─────────────

export interface Estimation {
  readonly jetonsImages: number;
  readonly htImages: number;
  /** Tarif du film au catalogue (module M15) ; le film n'est pas débité aujourd'hui. */
  readonly jetonsFilmCatalogue: number;
  readonly htFilmCatalogue: number;
  readonly lignes: readonly string[];
}

const euros = (v: number): string => `${String(Math.round(v * 100) / 100).replace('.', ',')} € HT`;
const jetons = (n: number): string => `${String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} jeton${n > 1 ? 's' : ''}`;

export function estimer(c: ChoixLivrables, capacites: { vues: readonly string[] } | null = null): Estimation {
  const n = vuesCommandees(c, capacites).length;
  const m14 = moduleMission('M14');
  const m15 = moduleMission('M15');
  const htImages = n > 0 && m14 ? prixModuleHT(m14, n) : 0;
  const htFilm = m15 ? prixModuleHT(m15, 1) : 0;
  const lignes: string[] = [];
  if (n > 0) lignes.push(`${n} image${n > 1 ? 's' : ''} 4K : ${jetons(jetonsDepuisEur(htImages))} (${euros(htImages)}), réservés à la commande ; seules les vues livrées sont débitées.`);
  if (c.film) lignes.push(`Film 60 s : aucun jeton débité aujourd’hui (tarif prévu au catalogue : ${jetons(jetonsDepuisEur(htFilm))}, ${euros(htFilm)}).`);
  return { jetonsImages: jetonsDepuisEur(htImages), htImages, jetonsFilmCatalogue: jetonsDepuisEur(htFilm), htFilmCatalogue: htFilm, lignes };
}

export const libelleVuesPro = (v: readonly VueCatalogue[]): string => v.map((x) => libelleVue(x)).join(', ');

// ───────────── site (adresse, parcelle) ─────────────

const RE_INSEE = /^(\d{5}|2[AB]\d{3})$/;

/**
 * Site transmis au worker (pose de la maison sur la parcelle réelle) : parcelle choisie dans Mimmoza
 * (Promoteur › Foncier) et, si le jardin suit cette parcelle, la rotation qui aligne le plan sur le nord réel.
 * null : aucune parcelle connue (le worker utilise un terrain neutre et le dit).
 */
export function siteDepuis(p: {
  readonly parcelleJardin: { readonly source: 'maquette' | 'mimmoza'; readonly rot_deg: number } | null;
  readonly selection: { readonly focusParcelId: string | null; readonly communeInsee?: string | null; readonly adresse?: string | null } | null;
  /** Placement complet (parcelle.ts › placementPourRendu) : contour placé, dx, dy, rot_deg, centre WGS84. */
  readonly placement?: { readonly polygone_m: readonly (readonly [number, number])[]; readonly dx: number; readonly dy: number; readonly rot_deg: number; readonly centre_wgs84?: readonly [number, number]; readonly surface_m2?: number } | null;
}): SiteMaquette | null {
  const id = p.selection?.focusParcelId?.trim() || null;
  const parcelle = id && /^[0-9A-Za-z_-]{1,40}$/.test(id) ? id : null;
  const inseeBrut = p.selection?.communeInsee?.trim() || (parcelle ? parcelle.slice(0, 5) : '');
  const insee = RE_INSEE.test(inseeBrut) ? inseeBrut : null;
  const adresse = p.selection?.adresse?.trim().slice(0, 200) || null;
  if (!parcelle && !adresse) return null;
  const nord = p.parcelleJardin?.source === 'mimmoza' ? Math.round(p.parcelleJardin.rot_deg * 10) / 10 : null;
  const pl = p.placement;
  const placement: PlacementSite | null = pl && pl.polygone_m.length >= 3 ? {
    polygone_m: pl.polygone_m.map(([x, y]) => [x, y] as [number, number]), dx: pl.dx, dy: pl.dy, rot_deg: pl.rot_deg,
    ...(pl.centre_wgs84 ? { centre_wgs84: [pl.centre_wgs84[0], pl.centre_wgs84[1]] as [number, number] } : {}),
    ...(pl.surface_m2 !== undefined ? { surface_m2: pl.surface_m2 } : {}),
  } : null;
  return {
    ...(adresse ? { adresse } : {}),
    ...(parcelle ? { parcelle } : {}),
    ...(insee ? { insee } : {}),
    ...(nord !== null ? { orientation_nord_deg: nord } : {}),
    ...(placement ? { placement } : {}),
  };
}
