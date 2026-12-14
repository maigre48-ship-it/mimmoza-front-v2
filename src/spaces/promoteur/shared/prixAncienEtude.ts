// src/spaces/promoteur/shared/prixAncienEtude.ts
// =============================================================================
// MARCHE-MELANGES-4 (14/12/2026) — prix de l'ancien relu par le Bilan et la Synthèse promoteur.
//
// AVANT :
//   · Bilan : `prixAncienM2 = study.marche.prix_m2_ancien ?? dvfLS.prix_m2_median` → quand l'étude de marché (allumée,
//     MARCHE-MELANGES-3) enregistrait null (« insuffisant », « par type »), le bilan se rabattait sur la médiane DVF
//     « tous biens » (neuf et ancien, appartements et maisons) : la correction était annulée.
//   · Synthèse : `prixAncienM2 = evaluationDvf.prixMedianDvf ?? study.marche.raw_data.core.dvf.prix_m2_median` → toujours
//     une médiane mêlée, sous l'étiquette « prix ancien ».
// Interrupteur du site VITE_ETUDE_MARCHE_SEGMENTS=actif (le même que MarchePage ; éteint → expressions d'avant, à l'identique) :
//   · prix de l'ancien = le prix du SEGMENT porté par la réponse enregistrée de l'étude de marché (`marche.raw_data`,
//     `specific.marche_immobilier.prix_m2_ancien_statut`), ou rien ; jamais la médiane tous biens ;
//   · un « détail » (statut + texte) décrit ce qui est affiché à la place : « Ancien · maisons : 4 110 €/m² »,
//     « Ancien · appartements : insuffisant (9 ventes DVF) », les deux segments séparés (« par type »), « non disponible » ;
//   · étude enregistrée AVANT le prix par segment (réponse sans statut) : son `prix_m2_ancien` est la médiane tous biens
//     (seule MarchePage l'écrit, et c'était `core.dvf.prix_m2_median`) → non repris, statut « non_segmente ».
// Module PUR (aucun réseau, aucun stockage).
// =============================================================================

import { prixAncienSegmenteDeReponse } from '../etudes/marche/utils/prixAncienMarche';

export type StatutPrixAncienEtude = 'ok' | 'insuffisant' | 'par_type' | 'non_disponible' | 'non_segmente';

/** Ce que la Synthèse affiche pour le prix de l'ancien (présent seulement interrupteur allumé). */
export interface PrixAncienDetail {
  readonly statut: StatutPrixAncienEtude;
  /** Texte affiché, sans point final. */
  readonly texte: string;
  /** Vrai quand aucun prix unique de l'ancien n'est disponible : à saisir si le calcul en a besoin. */
  readonly aSaisir: boolean;
}

export interface PrixAncienResolu {
  /** Valeur de `marche.prixAncienM2` (undefined : aucun prix de l'ancien). */
  readonly prix: number | undefined;
  /** Absent interrupteur éteint (aucune clé ajoutée). */
  readonly detail?: PrixAncienDetail;
}

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : {});
const eur = (x: number) => `${x.toLocaleString('fr-FR')} €/m²`;
const LIB = { Appartement: 'appartements', Maison: 'maisons' } as const;
const ventes = (n: number | null) => (n !== null ? ` (${n} vente${n > 1 ? 's' : ''} DVF)` : '');

/** Prix de l'ancien segmenté d'une étude de marché enregistrée (`study.marche`), interrupteur allumé. Pur. */
export function prixAncienSegmenteEtude(marcheEtude: unknown): PrixAncienResolu & { detail: PrixAncienDetail } {
  const seg = prixAncienSegmenteDeReponse(obj(marcheEtude).raw_data);
  if (!seg) {
    return { prix: undefined, detail: { statut: 'non_segmente', aSaisir: true,
      texte: "Ancien : non disponible (étude de marché enregistrée sans prix de l'ancien par type — à relancer, ou prix à saisir)" } };
  }
  if (seg.statut === 'non_disponible') {
    return { prix: undefined, detail: { statut: 'non_disponible', aSaisir: true, texte: 'Ancien : non disponible (DVF non lu)' } };
  }
  const tx = (t: 'Appartement' | 'Maison') => seg.segments.find((s) => s.typeLocal === t)?.transactions ?? null;
  if (seg.typeLocal) {
    const t = seg.typeLocal;
    if (seg.statut === 'ok' && seg.prix !== null && seg.prix > 0) {
      return { prix: seg.prix, detail: { statut: 'ok', aSaisir: false, texte: `Ancien · ${LIB[t]} : ${eur(seg.prix)}` } };
    }
    return { prix: undefined, detail: { statut: 'insuffisant', aSaisir: true,
      texte: `Ancien · ${LIB[t]} : insuffisant${ventes(tx(t))} — prix de l'ancien à saisir si nécessaire` } };
  }
  // « par type » (type de projet inconnu, mixte, résidence senior) : les deux segments séparés, aucun chiffre unique.
  const parties = seg.segments.map((s) => `${LIB[s.typeLocal]} : ${s.prix !== null ? eur(s.prix) : `insuffisant${ventes(s.transactions)}`}`);
  return { prix: undefined, detail: { statut: 'par_type', aSaisir: true,
    texte: `Ancien par type (type de projet non précisé)${parties.length ? ` — ${parties.join(' ; ')}` : ''}` } };
}

/**
 * Bilan promoteur — `marche.prixAncienM2` du rawInput de la synthèse.
 * Éteint : `study.marche.prix_m2_ancien ?? (médiane DVF du snapshot > 0 ? médiane : undefined) ?? undefined` (d'avant, à l'identique).
 * Allumé : prix du segment ou rien, avec le détail ; plus aucun repli sur la médiane mêlée.
 */
export function prixAncienPourBilan(actif: boolean, marcheEtude: unknown, medianeTousBiensSnapshot: unknown): PrixAncienResolu {
  if (!actif) {
    const m = medianeTousBiensSnapshot as number;
    return { prix: (obj(marcheEtude).prix_m2_ancien as number | undefined) ?? (m > 0 ? m : undefined) ?? undefined };
  }
  return prixAncienSegmenteEtude(marcheEtude);
}

/**
 * Synthèse promoteur — `marche.prixAncienM2` quand les données DVF de l'étude sont fusionnées.
 * Éteint : `prixMedianDvf` de l'Évaluation ?? `prixMedianDvf` de l'étude (d'avant, à l'identique).
 * Allumé : prix du segment ou rien, avec le détail ; jamais une médiane DVF sous l'étiquette « ancien ».
 */
export function prixAncienPourSynthese(
  actif: boolean,
  medianeEvaluation: number | undefined,
  medianeEtude: number | undefined,
  marcheEtude: unknown,
): PrixAncienResolu {
  if (!actif) return { prix: medianeEvaluation ?? medianeEtude };
  return prixAncienSegmenteEtude(marcheEtude);
}
