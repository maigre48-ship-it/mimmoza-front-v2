// src/spaces/promoteur/shared/prixNeufEtude.ts
// =============================================================================
// MARCHE-MELANGES-5 (14/12/2026) — prix de référence du NEUF pour la charge foncière « marché » du Bilan promoteur.
//
// AVANT (BilanPromoteurPage, « ÉV.2 — Charge foncière marché ≈ 15 % du prix de vente de marché ») :
//   marketPriceRef = study.marche.prix_m2_neuf            // toujours null depuis MarchePage (mars 2026)
//                 ?? marcheFromLS.prices.median_eur_m2    // clé locale « synthesis_market_study », plus écrite
//                 ?? core.dvf.prix_m2_moyen (étude)       // MOYENNE DVF « tous biens » (neuf et ancien mêlés)
//                 ?? marcheFromLS.dvf.prix_m2_median      // médiane DVF « tous biens »
// → pour un programme neuf, la charge foncière « marché » et la composante « prix » du score marché du Bilan partaient
//   d'un prix tous biens (à Ascain, extrait réel : moyenne 6 904 €/m² sur 44 ventes, dont 0 VEFA lue).
// Interrupteur du site VITE_ETUDE_MARCHE_SEGMENTS=actif (éteint → expression d'avant, à l'identique) :
//   · référence = médiane du segment NEUF (VEFA) du type du programme, lue dans la réponse ENREGISTRÉE de l'étude de
//     marché (`study.marche.raw_data.core.dvf.segments_dvf`, module _shared/marche/segmentsDvf.ts ; type = celui que
//     la réponse a retenu, `specific.marche_immobilier.prix_m2_ancien_type_local`) ;
//   · segment « insuffisant », type non précisé (« par type »), DVF non lu, étude enregistrée avant les segments :
//     AUCUN repli silencieux — pas de référence, un détail qui le dit, et la saisie proposée (prix de vente du Bilan,
//     pris comme référence seulement si l'utilisateur le choisit ; jamais pour le score « prix », qui reste neutre).
// Module PUR (aucun réseau, aucun stockage) ; aucun import d'exécution (lisible aussi depuis les tests Deno).
// NEUF-ECLN-1 (14/12/2026) : si l'étude enregistrée porte `segments_dvf.neuf_repere_ecln` (sous-interrupteur serveur
// COPILOT_ETUDE_MARCHE_NEUF_ECLN), le détail « insuffisant » reçoit `repereEcln` (repère DÉPARTEMENTAL ECLN, à confirmer
// localement), affiché à côté ; le Bilan ne le prend comme référence que sur choix explicite (bouton, non enregistré),
// jamais pour le score. Sans ce champ : identique.
// =============================================================================

import type { SegmentsDvf, StatSegmentDvf, TypeLogementDvf } from '../../../../supabase/functions/_shared/marche/segmentsDvf.ts';

export type StatutPrixNeufEtude = 'ok' | 'insuffisant' | 'par_type' | 'non_disponible' | 'non_segmente';

export interface PrixNeufDetail {
  readonly statut: StatutPrixNeufEtude;
  /** Texte affiché, sans point final. */
  readonly texte: string;
  /** Vrai quand aucun prix du neuf n'est disponible : référence à saisir. */
  readonly aSaisir: boolean;
  /** NEUF-ECLN-1 : repère départemental ECLN du type (présent seulement si l'étude le porte). */
  readonly repereEcln?: RepereEclnBilan;
}

/** NEUF-ECLN-1 — repère départemental du neuf (SDES, ECLN) : jamais un prix DVF ni un prix de sortie validé. */
export interface RepereEclnBilan {
  /** Prix moyen €/m² TTC publié, ou null (secret, aucune réservation, département absent). */
  readonly prix: number | null;
  /** Texte affiché, sans point final. */
  readonly texte: string;
}

export const LIBELLE_BOUTON_REPERE_ECLN = 'Prendre le repère ECLN comme référence';

/** Repère ECLN du type porté par l'étude (`segments_dvf.neuf_repere_ecln`), ou undefined. Pur. */
function repereEclnDeLEtude(segments: unknown, t: TypeLogementDvf): RepereEclnBilan | undefined {
  const r = obj(obj(obj(obj(segments).neuf_repere_ecln).parType)[t]);
  if (obj(obj(segments).neuf_repere_ecln).nature !== 'repere_departemental_ecln' || r.nature !== 'repere_departemental_ecln') return undefined;
  const d = obj(r.departement);
  const dep = typeof d.code === 'string' ? `${typeof d.libelle === 'string' ? d.libelle : 'département'} (${d.code})` : 'département illisible';
  const prix = typeof r.prix_moyen_eur_m2 === 'number' && r.prix_moyen_eur_m2 > 0 ? r.prix_moyen_eur_m2 : null;
  if (prix === null) {
    return { prix: null, texte: `Repère départemental (ECLN) : aucun pour ${dep}${typeof r.texte === 'string' ? ` — ${r.texte.replace(/\.$/, '')}` : ''}` };
  }
  const res = typeof r.reservations === 'number' ? `, ${r.reservations} réservation${r.reservations > 1 ? 's' : ''}` : '';
  return { prix, texte: `Repère départemental (ECLN) — à confirmer localement : ${eur(prix)} TTC hors parking, moyenne des `
    + `${t === 'Appartement' ? 'appartements neufs réservés' : 'maisons neuves réservées'}, ${dep}`
    + `${typeof r.trimestre === 'string' ? `, ${r.trimestre}` : ''}${res}${r.indicatif === true ? ' (indicatif)' : ''} (SDES) — pas un prix DVF de la commune` };
}

export interface PrixNeufResolu {
  readonly prix: number | undefined;
  readonly detail: PrixNeufDetail;
}

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : {});
const eur = (x: number) => `${x.toLocaleString('fr-FR')} €/m²`;
const LIB: Readonly<Record<TypeLogementDvf, string>> = { Appartement: 'appartements', Maison: 'maisons' };
const STATUTS_SEGMENTES: readonly string[] = ['ok', 'insuffisant', 'par_type', 'non_disponible'];
const ventes = (n: unknown) => (typeof n === 'number' ? ` (${n} vente${n > 1 ? 's' : ''} VEFA DVF)` : '');
const estStat = (s: unknown): s is StatSegmentDvf => typeof obj(s).statut === 'string';

/**
 * Prix du neuf du type du programme, porté par une étude de marché enregistrée (`study.marche`). Pur.
 * « ok » seulement si le segment neuf du type retenu par la réponse a une médiane publiée (≥ seuil de ventes).
 */
export function prixNeufSegmenteEtude(marcheEtude: unknown): PrixNeufResolu {
  const reponse = obj(obj(marcheEtude).raw_data);
  const mi = obj(obj(reponse.specific).marche_immobilier);
  const statutReponse = mi.prix_m2_ancien_statut;
  if (typeof statutReponse !== 'string' || !STATUTS_SEGMENTES.includes(statutReponse)) {
    return { prix: undefined, detail: { statut: 'non_segmente', aSaisir: true,
      texte: "Neuf : non disponible (étude de marché enregistrée sans prix par segment — à relancer, ou prix de référence à saisir)" } };
  }
  const segments = obj(obj(reponse.core).dvf).segments_dvf as SegmentsDvf | undefined;
  const neuf = obj(obj(segments).parType).neuf;
  const app = obj(neuf).Appartement, mai = obj(neuf).Maison;
  if (statutReponse === 'non_disponible' || !estStat(app) || !estStat(mai)) {
    return { prix: undefined, detail: { statut: 'non_disponible', aSaisir: true, texte: 'Neuf : non disponible (DVF non lu)' } };
  }
  const segs: Record<TypeLogementDvf, StatSegmentDvf> = { Appartement: app, Maison: mai };
  const t = mi.prix_m2_ancien_type_local;
  if (t === 'Appartement' || t === 'Maison') {
    const s = segs[t];
    if (s.statut === 'ok' && typeof s.mediane === 'number' && s.mediane > 0) {
      return { prix: s.mediane, detail: { statut: 'ok', aSaisir: false, texte: `Neuf (VEFA) · ${LIB[t]} : ${eur(s.mediane)}${ventes(s.transactions)}` } };
    }
    const repereEcln = repereEclnDeLEtude(segments, t);
    return { prix: undefined, detail: { statut: 'insuffisant', aSaisir: true,
      texte: `Neuf (VEFA) · ${LIB[t]} : insuffisant${ventes(s.transactions)}`, ...(repereEcln ? { repereEcln } : {}) } };
  }
  const partie = (x: TypeLogementDvf) => {
    const s = segs[x];
    return `${LIB[x]} : ${s.statut === 'ok' && typeof s.mediane === 'number' ? eur(s.mediane) : 'insuffisant'}${ventes(s.transactions)}`;
  };
  return { prix: undefined, detail: { statut: 'par_type', aSaisir: true,
    texte: `Neuf (VEFA) par type (type de projet non précisé) — ${partie('Appartement')} ; ${partie('Maison')}` } };
}

/** Source de la référence retenue par le Bilan. */
export type SourceReferenceMarche = 'avant' | 'neuf_segment' | 'prix_vente_choisi' | 'repere_ecln_choisi';

export interface ReferenceMarcheBilan {
  /** Prix de référence du marché (€/m²) pour la charge foncière « marché », ou null. */
  readonly prix: number | null;
  /** Prix utilisable par la composante « prix » du score marché (null : composante neutre). */
  readonly prixPourScore: number | null;
  readonly source: SourceReferenceMarche | null;
  /** Absent interrupteur éteint. */
  readonly detail?: PrixNeufDetail;
}

export interface EntreesReferenceMarche {
  /** `study.marche.prix_m2_neuf`. */
  readonly prixNeufEtude: unknown;
  /** `marcheFromLS.prices.median_eur_m2`. */
  readonly medianePricesLS: unknown;
  /** `readStudyDvf(study).prixMoyen` (core.dvf.prix_m2_moyen). */
  readonly prixMoyenEtude: number | null;
  /** `marcheFromLS.dvf.prix_m2_median`. */
  readonly medianeDvfLS: unknown;
  /** `study.marche` (réponse enregistrée dans `raw_data`). */
  readonly marcheEtude: unknown;
  /** Prix de vente du Bilan (`ass.salePriceEurM2Hab`). */
  readonly prixVente?: number;
  /** Vrai seulement si l'utilisateur a choisi de prendre son prix de vente comme référence. */
  readonly prixVenteCommeReference?: boolean;
  /** NEUF-ECLN-1 : vrai seulement si l'utilisateur a choisi de prendre le repère ECLN comme référence. */
  readonly repereEclnCommeReference?: boolean;
}

/**
 * Bilan promoteur — prix de référence de la charge foncière « marché ».
 * Éteint : `prix_m2_neuf ?? (médiane prices LS ?? null) ?? prixMoyen étude ?? (médiane DVF LS ?? null)` (d'avant, à
 * l'identique ; même valeur pour le score).
 * Allumé : segment neuf du type, sinon rien (+ détail) ; le prix de vente n'est pris que sur choix explicite, et jamais
 * pour le score.
 */
export function referenceMarchePourBilan(actif: boolean, e: EntreesReferenceMarche): ReferenceMarcheBilan {
  if (!actif) {
    const avant = (e.prixNeufEtude as number | null | undefined)
      ?? ((e.medianePricesLS as number | null | undefined) ?? null)
      ?? e.prixMoyenEtude
      ?? ((e.medianeDvfLS as number | null | undefined) ?? null);
    return { prix: avant, prixPourScore: avant, source: 'avant' };
  }
  const neuf = prixNeufSegmenteEtude(e.marcheEtude);
  if (neuf.prix !== undefined) return { prix: neuf.prix, prixPourScore: neuf.prix, source: 'neuf_segment', detail: neuf.detail };
  const pv = Number(e.prixVente);
  if (e.prixVenteCommeReference && Number.isFinite(pv) && pv > 0) {
    return { prix: pv, prixPourScore: null, source: 'prix_vente_choisi', detail: neuf.detail };
  }
  const ecln = neuf.detail.repereEcln?.prix;
  if (e.repereEclnCommeReference && typeof ecln === 'number' && ecln > 0) {
    return { prix: ecln, prixPourScore: null, source: 'repere_ecln_choisi', detail: neuf.detail };
  }
  return { prix: null, prixPourScore: null, source: null, detail: neuf.detail };
}

/** Message du Bilan quand la charge foncière « marché » n'est pas calculée (allumé, aucun prix du neuf). */
export function messageReferenceAbsente(detail: PrixNeufDetail): string {
  const vefa = detail.statut === 'insuffisant' || detail.statut === 'par_type'
    ? ' (les ventes VEFA déclarées sans surface ne sont pas comptées par DVF)' : '';
  return `Charge foncière de marché non calculée — ${detail.texte}${vefa}. Saisissez votre prix de vente du neuf (champ « Prix de vente ») `
    + 'et choisissez de le prendre comme référence, ou relancez l’étude de marché. Aucune médiane DVF « tous biens » n’est utilisée.';
}

/** NEUF-ECLN-1 — texte quand l'utilisateur a choisi le repère ECLN comme référence (jamais pour le score). */
export function texteRepereEclnChoisi(detail: PrixNeufDetail): string {
  const r = detail.repereEcln;
  return `Référence de la charge foncière de marché : repère départemental ECLN${r?.prix ? ` (${eur(r.prix)})` : ''}, choisi par vous faute de prix `
    + `du neuf DVF (${detail.texte}) — à confirmer localement, non utilisé pour le score`;
}
