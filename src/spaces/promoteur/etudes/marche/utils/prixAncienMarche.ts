// src/spaces/promoteur/etudes/marche/utils/prixAncienMarche.ts
// =============================================================================
// MARCHE-MELANGES-3 (13/12/2026) — prix de l'ancien de l'étude de marché promoteur (MarchePage).
//
// AVANT : `prix_m2_ancien` enregistré dans l'étude = `core.dvf.prix_m2_median`, médiane DVF « tous biens » de la
// commune (neuf ET ancien, appartements ET maisons) — une médiane mêlée présentée comme un prix de l'ancien, relue
// par le bilan, la synthèse et sitadelPredictive.
// Interrupteur du site VITE_ETUDE_MARCHE_SEGMENTS=actif (éteint par défaut → comportement d'avant, à l'identique) :
//   · la demande à market-study-promoteur-v1 porte `type_projet` quand le programme de l'étude le connaît
//     (programme enregistré par la Programmation, `mix.typeProjet`) ; sinon rien n'est envoyé (rien n'est deviné) ;
//   · si la réponse porte le prix de l'ancien par segment (`specific.marche_immobilier.prix_m2_ancien_statut`,
//     fonction redéployée et interrupteur serveur COPILOT_ETUDE_MARCHE_SEGMENTS allumé), `prix_m2_ancien` = ce
//     prix (null si « insuffisant », type inconnu ou mixte, DVF non lu) ; sinon, ancien comportement.
// Module PUR (aucun réseau, aucun stockage lu ici).
// =============================================================================

export const INTERRUPTEUR_ETUDE_MARCHE_SEGMENTS = 'VITE_ETUDE_MARCHE_SEGMENTS';

export function etudeMarcheSegmentsActive(env: Record<string, unknown> | undefined): boolean {
  return env?.[INTERRUPTEUR_ETUDE_MARCHE_SEGMENTS] === 'actif';
}

type Json = Record<string, unknown>;
type TypeLocal = 'Appartement' | 'Maison';
const obj = (v: unknown): Json => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : {});
const nombre = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const typeLocal = (t: unknown): TypeLocal | null => (t === 'Appartement' || t === 'Maison' ? t : null);

/**
 * Type de projet déclaré dans le programme ENREGISTRÉ de l'étude (texte brut de `mimmoza.programme.{studyId}`).
 * Null sans programme enregistré, illisible ou sans type : le défaut de l'écran n'est jamais pris pour un choix.
 * La valeur est transmise telle quelle ; market-study la normalise (collectif → appartements, maisons groupées →
 * maisons ; mixte, résidence senior → les deux types séparés).
 */
export function typeProjetDuProgramme(brut: string | null | undefined): string | null {
  if (!brut) return null;
  try {
    const t = obj(obj(JSON.parse(brut)).mix).typeProjet;
    return typeof t === 'string' && t.trim() ? t.trim() : null;
  } catch { return null; }
}

export type StatutPrixAncien = 'ok' | 'insuffisant' | 'par_type' | 'non_disponible';
const STATUTS: readonly string[] = ['ok', 'insuffisant', 'par_type', 'non_disponible'];

export interface PrixAncienSegmenteReponse {
  readonly prix: number | null;
  readonly statut: StatutPrixAncien;
  readonly typeLocal: TypeLocal | null;
  readonly segments: ReadonlyArray<{ readonly typeLocal: TypeLocal; readonly prix: number | null; readonly transactions: number | null }>;
  readonly source: string | null;
}

/** Prix de l'ancien par segment porté par la réponse de market-study, ou null si elle ne le porte pas. */
export function prixAncienSegmenteDeReponse(reponse: unknown): PrixAncienSegmenteReponse | null {
  const mi = obj(obj(obj(reponse).specific).marche_immobilier);
  const statut = mi.prix_m2_ancien_statut;
  if (typeof statut !== 'string' || !STATUTS.includes(statut)) return null;
  const segments = Array.isArray(mi.prix_m2_ancien_segments)
    ? (mi.prix_m2_ancien_segments as unknown[]).flatMap((x) => {
      const s = obj(x); const t = typeLocal(s.type_local);
      return t ? [{ typeLocal: t, prix: s.statut === 'ok' ? nombre(s.mediane) : null, transactions: nombre(s.transactions) }] : [];
    })
    : [];
  return {
    prix: statut === 'ok' ? nombre(mi.prix_m2_ancien) : null,
    statut: statut as StatutPrixAncien,
    typeLocal: typeLocal(mi.prix_m2_ancien_type_local),
    segments,
    source: typeof mi.prix_m2_ancien_source === 'string' ? mi.prix_m2_ancien_source : null,
  };
}

/**
 * `prix_m2_ancien` enregistré dans l'étude. Éteint, ou réponse sans prix segmenté : médiane d'avant (inchangé).
 * Allumé et réponse segmentée : le prix du segment, ou null — jamais la médiane tous biens.
 */
export function prixM2AncienPourEtude(reponse: unknown, actif: boolean): number | null {
  // Expression d'avant (`enriched.core.dvf?.prix_m2_median ?? null`), à l'identique.
  const avant = (obj(obj(obj(reponse).core).dvf).prix_m2_median as number | null | undefined) ?? null;
  if (!actif) return avant;
  const seg = prixAncienSegmenteDeReponse(reponse);
  return seg ? seg.prix : avant;
}

const LIBELLE_TYPE = { Appartement: 'appartements', Maison: 'maisons' } as const;

export interface LignePrixAncien {
  /** « Ancien · appartements », « Ancien · maisons ». */
  readonly libelle: string;
  /** Prix au m² (null : pas de chiffre affiché). */
  readonly prix: number | null;
  /** Mention affichée à la place du chiffre : « insuffisant », « non disponible ». */
  readonly mention: string | null;
}

/** Lignes d'affichage du prix de l'ancien segmenté (aucune ligne sans réponse segmentée). Pur. */
export function lignesPrixAncien(seg: PrixAncienSegmenteReponse | null): LignePrixAncien[] {
  if (!seg) return [];
  if (seg.statut === 'non_disponible') return [{ libelle: 'Ancien', prix: null, mention: 'non disponible' }];
  const ligne = (t: TypeLocal, prix: number | null): LignePrixAncien => ({
    libelle: `Ancien · ${LIBELLE_TYPE[t]}`, prix, mention: prix === null ? 'insuffisant' : null,
  });
  if (seg.typeLocal) return [ligne(seg.typeLocal, seg.statut === 'ok' ? seg.prix : null)];
  return seg.segments.map((s) => ligne(s.typeLocal, s.prix));
}
