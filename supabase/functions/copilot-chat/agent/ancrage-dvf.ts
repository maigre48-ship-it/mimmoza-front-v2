// supabase/functions/copilot-chat/agent/ancrage-dvf.ts
// =============================================================
// DVF-ANCRAGE-1 (production du 09/12/2026, copilot-chat v367) — « prix au m² des appartements vendus autour du 10 rue
// de Paris à Montreuil (DVF) ». Le n° 10 est inconnu de la Base Adresse Nationale : la VOIE est localisée (48.85615,
// 2.42547, « numéro non confirmé ») et la carte des thèmes s'y centre. Mais get_dvf_comparables ne recevait aucun point
// (pas de parcelle, coordonnées absentes de son schéma) : dvf-comparables-v1 centrait le rayon sur le CENTRE DE LA
// COMMUNE, sans le dire au bon endroit (« distances mesurées depuis le centre de la commune de Montreuil »).
//
// Règle : point vérifié (cadastre, parcelle ouverte) > coordonnées du contexte > point BAN non confirmé DE CE TOUR (voie
// ou adresse sans parcelle, même commune) > centre de la commune (dernier recours, dit comme tel). Le point de voie
// n'invente aucune parcelle : l'étude le DIT (avertissement + distancesMesureesDepuis). Module PUR.
// =============================================================
import { inseeVille, type PointAdresseNonConfirme } from './parcelle-reference.ts';

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : {});

export type OriginePointDvf =
  | 'cadastre' | 'adresse_dans_parcelle' | 'parcelle_ouverte' | 'coordonnees_transmises'
  | 'voie_localisee' | 'adresse_sans_parcelle' | 'centre_commune';

export interface AncrageDvf { lat: number | null; lon: number | null; origine: OriginePointDvf; point: PointAdresseNonConfirme | null }

/** Le point non confirmé est-il dans la commune visée par l'appel DVF ? (sans code commune résolu : oui). */
export function memeCommune(point: PointAdresseNonConfirme, codeInsee: string | null | undefined): boolean {
  if (!codeInsee) return true;
  if (!point.codeInsee) return false;
  return inseeVille(point.codeInsee) === inseeVille(codeInsee);
}

/** Point transmis à dvf-comparables-v1 et son origine. Pure. */
export function ancrageDvf(o: {
  verifie: { lat: number; lon: number; origine: 'cadastre' | 'adresse_dans_parcelle' | 'parcelle_ouverte' } | null;
  contexte: { lat?: number | null; lng?: number | null };
  pointNonConfirme: PointAdresseNonConfirme | null;
  codeInsee: string | null | undefined;
}): AncrageDvf {
  if (o.verifie) return { lat: o.verifie.lat, lon: o.verifie.lon, origine: o.verifie.origine, point: null };
  const { lat, lng } = o.contexte;
  // Coordonnées du contexte (même partielles) : comportement d'avant, transmises telles quelles.
  if (lat != null || lng != null) return { lat: lat ?? null, lon: lng ?? null, origine: lat != null && lng != null ? 'coordonnees_transmises' : 'centre_commune', point: null };
  const p = o.pointNonConfirme;
  if (p && memeCommune(p, o.codeInsee)) {
    return { lat: p.lat, lon: p.lon, origine: p.nature === 'voie' ? 'voie_localisee' : 'adresse_sans_parcelle', point: p };
  }
  return { lat: null, lon: null, origine: 'centre_commune', point: null };
}

/** Phrase exacte du centre du rayon quand il est un point d'adresse non confirmé. */
export function libelleAncrage(p: PointAdresseNonConfirme): string {
  const lieu = p.libelle ? ` « ${p.libelle} »` : '';
  return p.nature === 'voie'
    ? `Rayon centré sur le milieu de la voie${lieu} — ${p.numeroDemande ? `numéro ${p.numeroDemande} non confirmé par la Base Adresse Nationale` : 'numéro non confirmé'}, pas de parcelle : les distances sont mesurées depuis ce point de la rue, pas depuis le bien.`
    : `Rayon centré sur le point d’adresse${lieu} (Base Adresse Nationale) — aucune parcelle cadastrale à ce point : les distances sont mesurées depuis ce point, pas depuis une parcelle.`;
}

/**
 * Sortie brute de dvf-comparables-v1 dont l'étude est centrée sur un point non confirmé : `perimetre.centreOrigine`
 * passe de « point » (dvf-comparables-v1 ne distingue pas) à « voie » / « adresse_sans_parcelle », `perimetre.ancrage`
 * porte la phrase, et l'avertissement est ajouté EN TÊTE. Rien d'autre ne change (chiffres identiques). Pure.
 */
export function annoterEtudeAncrage<T>(brut: T, a: AncrageDvf): T {
  const p = a.point;
  const r = obj(brut), e = obj(r.etude);
  if (!p || !Object.keys(e).length) return brut;
  const perimetre = obj(e.perimetre);
  if (perimetre.centreOrigine !== 'point') return brut; // la fonction n'a pas pris le point : on ne prétend rien.
  const phrase = libelleAncrage(p);
  const avertissements = Array.isArray(e.avertissements) ? e.avertissements : [];
  return {
    ...r,
    etude: {
      ...e,
      perimetre: { ...perimetre, centreOrigine: p.nature, ancrage: { nature: p.nature, libelle: p.libelle, numeroDemande: p.numeroDemande, phrase } },
      avertissements: [phrase, ...avertissements],
    },
  } as T;
}
