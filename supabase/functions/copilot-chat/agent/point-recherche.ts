// supabase/functions/copilot-chat/agent/point-recherche.ts
// =============================================================
// COORDONNEES-1 (production du 14/12/2026) — POINT DE RECHERCHE des outils à rayon.
//
// Constats :
//   1. « Quels commerces et écoles y a-t-il autour du 12 rue de Rivoli, 75004 Paris ? » : l'adresse est résolue
//      (point BAN 48.85560, 2.35995 ; parcelle 75104000AM0008) mais get_equipements_proches reçoit {address, city}
//      sans coordonnées → resolvePointForTool retombe sur le centre de la commune (48.8589, 2.347, Châtelet) :
//      « Centre de commune · Rayon 800 m », distances fausses.
//   2. compute_smartscore à Paris 16e (29 av. Georges Mandel, 75116000DT0032) : toolSmartScore remplit lat/lon avec le
//      même centroïde communal quand la parcelle n'a pas de coordonnées ; smartscore-enriched-v3 préfère lat/lon au
//      parcel_id → score calculé à ~4,7 km de la parcelle.
//
// Règle unique : coordonnées déjà connues (transmises / parcelle ouverte) > centre cadastral de la parcelle demandée >
// point d'adresse BAN de la parcelle résolue dans la conversation (il est DANS la parcelle) > point d'adresse NON
// confirmé de ce tour (voie localisée, adresse sans parcelle ; même commune) > centre de la commune, en DERNIER recours
// et toujours dit (`phrase`). Module PUR : l'appelant fournit les candidats (réseau et état de conversation hors d'ici).
// =============================================================
import { libelleAncrage, memeCommune } from './ancrage-dvf.ts';
import type { PointAdresseNonConfirme } from './parcelle-reference.ts';

export type PrecisionPoint = 'parcelle' | 'point' | 'centre_commune';
export type OriginePointRecherche =
  | 'coordonnees_transmises' | 'parcelle_ouverte' | 'parcelle_cadastre' | 'adresse_dans_parcelle'
  | 'voie_localisee' | 'adresse_sans_parcelle' | 'centre_commune' | 'aucun';

export interface PointRecherche {
  lat: number | null; lon: number | null;
  /** Valeurs historiques (lues par le site : « Parcelle localisée », « Point de recherche », « Centre de commune »). */
  precision: PrecisionPoint;
  origine: OriginePointRecherche;
  /** Phrase à reprendre dans la réponse (d'où les distances sont mesurées). */
  phrase: string;
}

export interface CandidatsPoint {
  /** lat/lng de l'entrée du modèle ou de la parcelle ouverte (comportement d'avant : prioritaires). */
  coordonnees?: { lat?: number | null; lon?: number | null; origine?: 'coordonnees_transmises' | 'parcelle_ouverte' } | null;
  /** Centre cadastral de l'identifiant demandé (déjà résolu par l'appelant), ou null. */
  parcelleCadastre?: { lat: number; lon: number; idu?: string | null } | null;
  /** Parcelle résolue SÛREMENT depuis une adresse (ce tour ou tour précédent), compatible avec l'entrée. */
  parcelleAdresse?: { idu: string; lat: number; lon: number; adresse?: string | null } | null;
  /** Point BAN non confirmé de ce tour (voie, adresse sans parcelle). */
  pointNonConfirme?: PointAdresseNonConfirme | null;
  /** Code INSEE vérifié de la commune visée (contrôle « même commune » du point non confirmé). */
  codeInsee?: string | null;
  /** Centroïde de la commune vérifiée : dernier recours. */
  centreCommune?: { lat?: number | null; lon?: number | null; nom?: string | null } | null;
}

const fini = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Phrase du dernier recours, exacte et à dire. */
export function phraseCentreCommune(nom?: string | null): string {
  return `Recherche centrée sur le centre de la commune${nom ? ` (${nom})` : ''} — ni parcelle ni adresse localisée : `
    + 'les distances sont relatives à ce centre, pas au bien. À dire dans la réponse.';
}

/** Point de recherche retenu et son origine. Pure. */
export function choisirPointRecherche(c: CandidatsPoint): PointRecherche {
  const co = c.coordonnees;
  if (co && fini(co.lat) && fini(co.lon)) {
    const ouverte = co.origine === 'parcelle_ouverte';
    return {
      lat: co.lat, lon: co.lon, precision: 'point', origine: ouverte ? 'parcelle_ouverte' : 'coordonnees_transmises',
      phrase: ouverte ? 'Recherche autour du point de la parcelle ouverte.' : 'Recherche autour des coordonnées transmises.',
    };
  }
  const pc = c.parcelleCadastre;
  if (pc && fini(pc.lat) && fini(pc.lon)) {
    return { lat: pc.lat, lon: pc.lon, precision: 'parcelle', origine: 'parcelle_cadastre',
      phrase: `Recherche centrée sur la parcelle${pc.idu ? ` ${pc.idu}` : ''} (centre cadastral).` };
  }
  const pa = c.parcelleAdresse;
  if (pa && fini(pa.lat) && fini(pa.lon)) {
    const lieu = pa.adresse ? ` « ${pa.adresse} »` : '';
    return { lat: pa.lat, lon: pa.lon, precision: 'parcelle', origine: 'adresse_dans_parcelle',
      phrase: `Recherche centrée sur le point d’adresse${lieu} (Base Adresse Nationale), situé dans la parcelle ${pa.idu} : les distances sont mesurées depuis ce point.` };
  }
  const p = c.pointNonConfirme;
  if (p && fini(p.lat) && fini(p.lon) && memeCommune(p, c.codeInsee)) {
    return { lat: p.lat, lon: p.lon, precision: 'point', origine: p.nature === 'voie' ? 'voie_localisee' : 'adresse_sans_parcelle',
      phrase: libelleAncrage(p) };
  }
  const cc = c.centreCommune;
  if (cc && fini(cc.lat) && fini(cc.lon)) {
    return { lat: cc.lat, lon: cc.lon, precision: 'centre_commune', origine: 'centre_commune', phrase: phraseCentreCommune(cc.nom) };
  }
  return { lat: null, lon: null, precision: 'centre_commune', origine: 'aucun', phrase: 'Aucun point de recherche (ni parcelle, ni adresse, ni commune).' };
}

/**
 * Corps lat/lon envoyé à smartscore-enriched-v3. Le moteur PRÉFÉRAIT lat/lon au parcel_id : un centroïde communal envoyé
 * avec un identifiant de parcelle déplaçait tout le score (Paris 16e → Châtelet, ~4,7 km). Le centre de la commune part
 * désormais MARQUÉ `point_precision: 'centre_commune'` : smartscore-enriched-v3 (COORDONNEES-1) résout alors d'abord le
 * parcel_id et ne garde ce centre qu'en dernier recours. Un moteur non redéployé ignore le champ (comportement d'avant,
 * aucune régression). Pure.
 */
export function corpsPointSmartScore(point: PointRecherche): { lat?: number; lon?: number; point_precision?: 'centre_commune' } {
  if (point.lat == null || point.lon == null) return {};
  return point.precision === 'centre_commune'
    ? { lat: point.lat, lon: point.lon, point_precision: 'centre_commune' }
    : { lat: point.lat, lon: point.lon };
}
