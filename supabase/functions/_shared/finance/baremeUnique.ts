// supabase/functions/_shared/finance/baremeUnique.ts
// =============================================================================
// BAREMES-UNIQUES-1 (17/12/2026) — UNE source de vérité pour le coût de construction AU RATIO (€ HT/m² SDP), et la
// conversion SHAB ↔ SDP dite explicitement. Module PUR (aucun réseau, aucune base, aucune horloge).
//
// Constat (journal docs/mon-petit-promoteur/BAREMES-UNIQUES-1.md) : Mimmoza a cinq barèmes qui divergent —
//   (a) tables `couts_construction_reference` × `couts_zone_coefficient` × BT01 (couts-construction-v1, outil du chat) ;
//   (b) src/spaces/promoteur/lib/constructionCostModel.ts (page Simulation travaux du site) ;
//   (c) BAREME_2026 copié dans controleCoutTravaux.ts (= (a) sans l'indexation BT01) ;
//   (d) la grille de prix unitaires de la maquette (grilleReferenceStudio.ts → quantitatifMaquette → vue BIM, M12) ;
//   (e) le défaut du moteur de bilan, 1 850 €/m² SDP sans zone (bilan/defauts.ts, constructionCostRefs.ts).
// Source de vérité proposée pour le RATIO : (a), dont (c) est la copie figée (une seule copie dans le code : celle de
// controleCoutTravaux.ts, relue ici, jamais recopiée). La grille (d) reste la source des PRIX UNITAIRES ; ce module
// donne le « repère barème » qui place un chiffrage détaillé (maquette, DPGF) dans la fourchette au ratio, sur la
// MÊME base de surface.
//
// INTERRUPTEURS (éteints par défaut ; seule la valeur exacte « actif » allume) :
//   · serveur : COPILOT_BAREME_UNIQUE (valeurInterrupteur : secret individuel, sinon la liste COPILOT_INTERRUPTEURS) ;
//   · site    : VITE_BAREME_UNIQUE.
// Dans ce lot, AUCUN appelant ne les lit encore pour changer un affichage : le repère n'est calculé que si l'appelant
// le demande (option `repereBareme` de dossierDepuisEntree, absente partout). Éteint = sorties identiques (testé).
//
// ⚠️ TOUS LES RATIOS SONT DES HYPOTHÈSES INTERNES MIMMOZA À VALIDER PAR ALBÉ — aucune source extérieure.
// =============================================================================

import { valeurInterrupteur } from '../config/interrupteurs.ts';
import { fourchetteReference, type GammeControle, type ZoneAbc } from './controleCoutTravaux.ts';

export const INTERRUPTEUR_BAREME_UNIQUE = 'COPILOT_BAREME_UNIQUE';
export const INTERRUPTEUR_BAREME_UNIQUE_SITE = 'VITE_BAREME_UNIQUE';
/** Serveur : SEULE la valeur exacte « actif » allume. */
export const baremeUniqueActif = (lire: (k: string) => string | undefined): boolean =>
  valeurInterrupteur(lire, INTERRUPTEUR_BAREME_UNIQUE) === 'actif';
/** Site (import.meta.env) : SEULE la valeur exacte « actif » allume ; hors Vite (tests Node) : éteint. */
export const baremeUniqueSiteActif = (env: Record<string, unknown> | null | undefined): boolean =>
  env?.[INTERRUPTEUR_BAREME_UNIQUE_SITE] === 'actif';

/**
 * PROPOSITION À VALIDER PAR ALBÉ — écart maximal toléré entre deux barèmes sur un même cas type (en % du centre du
 * barème de référence). 10 % ≈ la demi-largeur des fourchettes de `couts_construction_reference` (ex. collectif R+2
 * standard 1 750 – 2 200 autour de 1 950 : −10 % / +13 %) : au-delà, deux barèmes ne disent plus la même chose.
 */
export const SEUIL_ECART_BAREMES_PCT = 10;

export type TypologieBareme = 'maison' | 'collectif';

/**
 * HYPOTHÈSE À VALIDER PAR ALBÉ — SDP / SHAB quand une seule des deux surfaces est connue. Valeurs MESURÉES sur les
 * maquettes de Mimmoza (pas une norme) :
 *   · collectif 1,28 : maquettes proposées (planPropose) d'Ascain 12 logements R+1 (SDP approchée 1 095 m² / SHAB 855 m²
 *     = 1,281) et d'un collectif R+4 de 30 logements (2 715 / 2 136 = 1,271). La SDP approchée y est prise au nu intérieur
 *     des façades, refends, cloisons, halls et paliers compris, AVANT les déductions de l'art. R.111-22 (dont 10 % des
 *     surfaces desservies par des parties communes intérieures) : le ratio réglementaire serait plus bas ;
 *   · maison 1,00 : la maquette d'une maison dessine des pièces jointives (pas d'épaisseur de mur) : SDP et SHAB y sont
 *     confondues. Un ratio réel plus élevé (murs intérieurs) est probable : à fixer par Albé.
 */
export const SDP_SUR_SHAB_HYPOTHESE: Readonly<Record<TypologieBareme, number>> = { maison: 1.0, collectif: 1.28 };

const fini = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const r2 = (v: number) => Math.round(v * 100) / 100;
const r1 = (v: number) => Math.round(v * 10) / 10;
const fr0 = (v: number): string => `${v < 0 ? '−' : ''}${String(Math.round(Math.abs(v))).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}`;
const pctTxt = (v: number): string => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(r1(v)).toFixed(1).replace('.', ',')} %`;
const dec = (v: number, n = 2): string => v.toFixed(n).replace('.', ',');

export interface Surfaces {
  readonly sdp_m2: number;
  readonly shab_m2: number;
  /** SDP / SHAB retenu. */
  readonly ratio_sdp_sur_shab: number;
  /** 'mesure' : les deux surfaces sont connues ; 'hypothese' : l'une est déduite de l'autre par SDP_SUR_SHAB_HYPOTHESE. */
  readonly source: 'mesure' | 'hypothese';
  readonly phrase: string;
}

/** SHAB ↔ SDP : mesurées toutes les deux, sinon l'une déduite de l'autre (dit). null : aucune surface lisible. Pure. */
export function surfacesSdpShab(t: TypologieBareme, e: { readonly sdpM2?: number | null; readonly shabM2?: number | null }): Surfaces | null {
  const sdp = fini(e.sdpM2) && e.sdpM2 > 0 ? e.sdpM2 : null;
  const shab = fini(e.shabM2) && e.shabM2 > 0 ? e.shabM2 : null;
  const k = SDP_SUR_SHAB_HYPOTHESE[t];
  if (sdp !== null && shab !== null) {
    const ratio = r2(sdp / shab);
    return { sdp_m2: sdp, shab_m2: shab, ratio_sdp_sur_shab: ratio, source: 'mesure',
      phrase: `SDP ${fr0(sdp)} m² et SHAB ${fr0(shab)} m² mesurées (SDP / SHAB = ${dec(ratio)}).` };
  }
  if (sdp !== null) return { sdp_m2: sdp, shab_m2: r2(sdp / k), ratio_sdp_sur_shab: k, source: 'hypothese',
    phrase: `SDP ${fr0(sdp)} m² ; SHAB déduite = SDP / ${dec(k)} (hypothèse Mimmoza ${t}, à valider).` };
  if (shab !== null) return { sdp_m2: r2(shab * k), shab_m2: shab, ratio_sdp_sur_shab: k, source: 'hypothese',
    phrase: `SHAB ${fr0(shab)} m² ; SDP déduite = SHAB × ${dec(k)} (hypothèse Mimmoza ${t}, à valider).` };
  return null;
}

export interface ReferenceBareme {
  /** Libellé de la ligne du barème (« collectif jusqu’à R+2 »…). */
  readonly typologie: string;
  readonly gamme: GammeControle;
  readonly zone: ZoneAbc | null;
  readonly coefficient_zone: number | null;
  readonly coefficient_indexation: number;
  readonly bas_eur_m2_sdp: number; readonly central_eur_m2_sdp: number; readonly haut_eur_m2_sdp: number;
  readonly note: string;
  readonly suppositions: readonly string[];
}

/**
 * Fourchette de LA source de vérité au ratio (€ HT/m² SDP) : copie de `couts_construction_reference` × zone ABC, par la
 * MÊME fonction que le contrôle du coût (fourchetteReference), × indexation BT01 si l'appelant la connaît (la base
 * l'applique dans get_couts_construction ; défaut 1 = valeur avril 2026 non réindexée, dit). Pure.
 */
export function referenceBareme(e: {
  readonly typologie: TypologieBareme; readonly niveaux: number | null; readonly gamme?: GammeControle | null;
  readonly zone?: string | null; readonly coefIndexation?: number | null;
}): ReferenceBareme {
  const f = fourchetteReference(e.typologie === 'maison' ? 'maison_individuelle' : 'collectif', e.niveaux, e.gamme ?? null, e.zone ?? null);
  const k = fini(e.coefIndexation) && e.coefIndexation > 0 ? e.coefIndexation : 1;
  const suppositions = [...f.suppositions, ...(k === 1 ? ['valeur avril 2026 non réindexée (BT01)'] : [])];
  return {
    typologie: f.typologie, gamme: f.gamme, zone: f.zone, coefficient_zone: f.coefficient_zone, coefficient_indexation: k,
    bas_eur_m2_sdp: r2(f.bas_eur_m2_sdp * k), central_eur_m2_sdp: r2(f.central_eur_m2_sdp * k), haut_eur_m2_sdp: r2(f.haut_eur_m2_sdp * k),
    note: f.note, suppositions,
  };
}

/** Écart de `valeur` au `reference`, en % de la référence (arrondi au dixième). */
export const ecartPct = (valeur: number, reference: number): number => (reference > 0 ? r1(((valeur - reference) / reference) * 100) : 0);

/** Lots d'une DPGF EXCLUS de la comparaison au ratio (le barème est hors VRD et hors aménagements extérieurs). */
export const LOTS_HORS_BAREME: readonly string[] = ['01', '18'];

export type PositionRepere = 'sous_fourchette' | 'bas_de_fourchette' | 'dans_fourchette' | 'au_dessus';

export interface RepereBareme {
  readonly montant_compare_eur: number;
  readonly lots_exclus_eur: number;
  readonly surfaces: Surfaces;
  readonly cout_eur_m2_sdp: number;
  readonly cout_eur_m2_shab: number;
  readonly reference: ReferenceBareme & { readonly central_eur_m2_shab: number; readonly bas_eur_m2_shab: number; readonly haut_eur_m2_shab: number };
  readonly ecart_au_central_pct: number;
  readonly position: PositionRepere;
  /** Vrai si l'écart au centre dépasse SEUIL_ECART_BAREMES_PCT (dans un sens ou dans l'autre). */
  readonly hors_seuil: boolean;
  readonly phrases: readonly string[];
}

/**
 * Repère barème d'un chiffrage DÉTAILLÉ (maquette, DPGF) : le montant (hors lots 01 et 18, donnés à part) est ramené au
 * m² SDP et au m² SHAB et placé dans la fourchette au ratio. Ne modifie aucun montant. null : surfaces ou montant
 * illisibles. Pure.
 */
export function repereBareme(e: {
  readonly montantHT: number; readonly lotsExclusHT?: number | null;
  readonly sdpM2?: number | null; readonly shabM2?: number | null;
  readonly typologie: TypologieBareme; readonly niveaux: number | null;
  readonly gamme?: GammeControle | null; readonly zone?: string | null; readonly coefIndexation?: number | null;
  /** Ce que le chiffrage détaillé ne compte pas (ex. « lot 17 — ascenseur : … ») : rappelé, jamais chiffré ici. */
  readonly nonChiffres?: readonly string[] | null;
}): RepereBareme | null {
  const exclus = fini(e.lotsExclusHT) && e.lotsExclusHT > 0 ? e.lotsExclusHT : 0;
  const montant = fini(e.montantHT) ? e.montantHT - exclus : NaN;
  const s = surfacesSdpShab(e.typologie, e);
  if (!s || !(montant > 0)) return null;
  const ref = referenceBareme(e);
  const k = s.ratio_sdp_sur_shab;
  const m2sdp = r2(montant / s.sdp_m2), m2shab = r2(montant / s.shab_m2);
  const ecart = ecartPct(m2sdp, ref.central_eur_m2_sdp);
  const position: PositionRepere = m2sdp < ref.bas_eur_m2_sdp ? 'sous_fourchette' : m2sdp < ref.central_eur_m2_sdp ? 'bas_de_fourchette'
    : m2sdp <= ref.haut_eur_m2_sdp ? 'dans_fourchette' : 'au_dessus';
  const cadre = `${ref.typologie}, gamme ${ref.gamme === 'economique' ? 'économique' : ref.gamme}, ${ref.zone ? `zone ${ref.zone === 'Abis' ? 'A bis' : ref.zone}` : 'zone non connue'}`;
  const phrases = [
    `Repère barème : ${fr0(montant)} € HT hors lots ${LOTS_HORS_BAREME.join(' et ')}${exclus > 0 ? ` (${fr0(exclus)} € HT comptés à part)` : ''}, soit ${fr0(m2sdp)} €/m² SDP et ${fr0(m2shab)} €/m² SHAB. ${s.phrase}`,
    `Barème Mimmoza au ratio (${cadre}) : ${fr0(ref.bas_eur_m2_sdp)} – ${fr0(ref.haut_eur_m2_sdp)} €/m² SDP (centre ${fr0(ref.central_eur_m2_sdp)}), soit ${fr0(ref.central_eur_m2_sdp * k)} €/m² SHAB au centre ; écart au centre ${pctTxt(ecart)}${Math.abs(ecart) > SEUIL_ECART_BAREMES_PCT ? ` (au-delà de ±${SEUIL_ECART_BAREMES_PCT} %)` : ''}.`,
    ...(ref.suppositions.length ? [`Hypothèses du repère : ${ref.suppositions.join(' ; ')}.`] : []),
    ...(e.nonChiffres?.length ? [`Non compté dans le chiffrage détaillé (le barème au ratio l'inclut en partie) : ${e.nonChiffres.slice(0, 6).join(' ; ')}${e.nonChiffres.length > 6 ? ' ; …' : ''}.`] : []),
    'Barème interne Mimmoza (hypothèse d’ordre de grandeur, pas une donnée de marché publiée) — estimation, à valider par un économiste de la construction.',
  ];
  return {
    montant_compare_eur: r2(montant), lots_exclus_eur: r2(exclus), surfaces: s, cout_eur_m2_sdp: m2sdp, cout_eur_m2_shab: m2shab,
    reference: { ...ref, bas_eur_m2_shab: r2(ref.bas_eur_m2_sdp * k), central_eur_m2_shab: r2(ref.central_eur_m2_sdp * k), haut_eur_m2_shab: r2(ref.haut_eur_m2_sdp * k) },
    ecart_au_central_pct: ecart, position, hors_seuil: Math.abs(ecart) > SEUIL_ECART_BAREMES_PCT, phrases,
  };
}
