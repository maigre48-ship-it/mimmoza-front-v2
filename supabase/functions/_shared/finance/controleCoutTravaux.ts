// supabase/functions/_shared/finance/controleCoutTravaux.ts
// =============================================================================
// CHIFFRAGE-CONTROLE-1 (16/12/2026) — CONTRÔLE DU COÛT DES TRAVAUX d'un bilan promoteur : fourchette de référence,
// verdict (sous / bas / dans / au-dessus de la fourchette), ventilation par grands postes, stationnement en sous-sol non
// compté, et marge rejouée au coût central et au haut de la fourchette.
// -----------------------------------------------------------------------------
// INTERRUPTEUR : COPILOT_CHIFFRAGE_CONTROLE=actif (ÉTEINT par défaut ; seule la valeur exacte « actif » allume), lu par
// valeurInterrupteur (secret individuel, sinon la liste COPILOT_INTERRUPTEURS). Éteint : aucune sortie ne change.
//
// Pourquoi : incident du 15/12/2026 — un bilan affichait 38 % de marge, en partie parce que le coût de construction
// (1 850 €/m² SDP, défaut du moteur) n'était ni justifié ni comparé à rien. Ce module ne MODIFIE AUCUN MONTANT du bilan :
// il le LIT, le compare à une fourchette et dit ce que deviendrait la marge si le coût était au milieu ou en haut de la
// fourchette (rejeu du MÊME moteur, fourni par l'appelant). Module PUR (aucun réseau, aucune base, aucune horloge).
//
// ⚠️ TOUS LES RATIOS CI-DESSOUS SONT DES HYPOTHÈSES INTERNES MIMMOZA À VALIDER PAR ALBÉ. Aucun n'est une donnée de marché
// publiée ; aucune source extérieure n'est citée parce qu'il n'y en a pas. Leur origine DANS LE DÉPÔT est dite pour chacun :
//   · fourchettes €/m² SDP par typologie × gamme : COPIE de la table `couts_construction_reference` (millésime 2026, base
//     BT01 avril 2026), lue en lecture seule le 16/12/2026 — c'est le barème que sert `couts-construction-v1`
//     (get_couts_construction). Si la table change, ce tableau doit être recopié (test de garde : valeurs figées) ;
//   · coefficients de zone ABC : COPIE de la table `couts_zone_coefficient` (millésime 2026), même lecture ;
//   · répartition du coût bâtiment (gros œuvre 32 %, clos-couvert 24 %, second œuvre 24 %, lots techniques 20 %) et coût
//     d'une place de stationnement (semi-enterré 18 000 €, sous-sol 25 000 €, sous-sol complexe 38 000 € HT) : repris de
//     src/spaces/promoteur/lib/constructionCostModel.ts (REPARTITION_BATIMENT, COUT_PARKING).
// =============================================================================

import { valeurInterrupteur } from '../config/interrupteurs.ts';
import type { BilanArrondi } from './bilan/programme.ts';

export const INTERRUPTEUR_CHIFFRAGE_CONTROLE = 'COPILOT_CHIFFRAGE_CONTROLE';
/** SEULE la valeur exacte « actif » allume. */
export const chiffrageControleActif = (lire: (k: string) => string | undefined): boolean =>
  valeurInterrupteur(lire, INTERRUPTEUR_CHIFFRAGE_CONTROLE) === 'actif';

export type TypologieControle = 'collectif' | 'individuel_groupe' | 'maison_individuelle';
export type GammeControle = 'economique' | 'standard' | 'premium';
export type ZoneAbc = 'Abis' | 'A' | 'B1' | 'B2' | 'C';
type LigneBareme = 'collectif_r2' | 'collectif_r4' | 'maison_individuelle';

interface Fourchette { readonly bas: number; readonly central: number; readonly haut: number; readonly note: string }

/** HYPOTHÈSE À VALIDER PAR ALBÉ — copie de `couts_construction_reference` (2026), € HT/m² SDP, zone B2, avril 2026. */
export const BAREME_2026: Readonly<Record<LigneBareme, Readonly<Record<GammeControle, Fourchette>>>> = {
  collectif_r2: {
    economique: { bas: 1450, central: 1600, haut: 1800, note: 'petit collectif, structure simple, sans sous-sol' },
    standard: { bas: 1750, central: 1950, haut: 2200, note: 'petit collectif courant, parkings de surface' },
    premium: { bas: 2200, central: 2500, haut: 3000, note: 'prestations soignées, parties communes travaillées' },
  },
  collectif_r4: {
    economique: { bas: 1600, central: 1750, haut: 1950, note: 'ascenseur obligatoire, structure plus lourde' },
    standard: { bas: 1900, central: 2100, haut: 2400, note: 'collectif urbain courant, parking partiellement enterré' },
    premium: { bas: 2400, central: 2700, haut: 3300, note: 'sous-sol complet, prestations haut de gamme' },
  },
  maison_individuelle: {
    economique: { bas: 1100, central: 1250, haut: 1400, note: 'constructeur, plan catalogue, prestations de base' },
    standard: { bas: 1400, central: 1600, haut: 1850, note: 'architecte ou constructeur haut de gamme, RE2020 courante' },
    premium: { bas: 1900, central: 2200, haut: 2800, note: 'sur-mesure, matériaux et équipements haut de gamme' },
  },
};

/** HYPOTHÈSE À VALIDER PAR ALBÉ — copie de `couts_zone_coefficient` (2026). B2 = référence du barème. */
export const COEFFICIENT_ZONE_2026: Readonly<Record<ZoneAbc, number>> = { Abis: 1.3, A: 1.2, B1: 1.1, B2: 1.0, C: 0.95 };
const COEF_ZONE_MIN = 0.95, COEF_ZONE_MAX = 1.3;

/** HYPOTHÈSE À VALIDER PAR ALBÉ — répartition type du coût bâtiment (constructionCostModel.ts, REPARTITION_BATIMENT). */
export const REPARTITION_BATIMENT = [
  { cle: 'gros_oeuvre', libelle: 'Gros œuvre (fondations, structure, maçonnerie)', part: 0.32 },
  { cle: 'clos_couvert', libelle: 'Clos-couvert (façades, menuiseries extérieures, toiture, étanchéité)', part: 0.24 },
  { cle: 'second_oeuvre', libelle: 'Second œuvre (cloisons, sols, peintures, menuiseries intérieures)', part: 0.24 },
  { cle: 'lots_techniques', libelle: 'Lots techniques (plomberie, chauffage-ventilation, électricité, ascenseur)', part: 0.20 },
] as const;

/** HYPOTHÈSE À VALIDER PAR ALBÉ — € HT par place (constructionCostModel.ts, COUT_PARKING : semi-enterré / sous-sol / complexe). */
export const COUT_PLACE_SOUS_SOL = { bas: 18_000, central: 25_000, haut: 38_000 } as const;

/** Postes du bilan qui complètent le bâtiment (clés du moteur unique). */
const POSTES_COMPLEMENT: readonly { readonly cle: string; readonly libelle: string }[] = [
  { cle: 'travaux.vrd', libelle: 'VRD / raccordements' },
  { cle: 'travaux.exterieurs', libelle: 'Aménagements extérieurs' },
  { cle: 'travaux.terrassement', libelle: 'Terrassement' },
  { cle: 'travaux.stationnements', libelle: 'Stationnements' },
  { cle: 'travaux.sousSol', libelle: 'Sous-sol' },
  { cle: 'travaux.ascenseurs', libelle: 'Ascenseurs' },
  { cle: 'travaux.amenagements', libelle: 'Aménagements' },
  { cle: 'travaux.aleas', libelle: 'Aléas travaux' },
  { cle: 'honoraires.moe', libelle: 'Maîtrise d’œuvre / architecte' },
  { cle: 'honoraires.bet', libelle: 'Bureaux d’études techniques' },
  { cle: 'honoraires.do', libelle: 'Assurance dommages-ouvrage' },
];

export const MENTION_CONTROLE = 'Fourchettes : barème interne Mimmoza 2026 (hypothèse d’ordre de grandeur, pas une donnée de marché publiée), valeur avril 2026 non réindexée. Estimation — à valider par un économiste de la construction.';

// ── BAREME-UNIQUE-2 (26/12/2026) : contrôle AU MÊME PÉRIMÈTRE qu'un chiffrage au barème de la maquette ──────────────
// INTERRUPTEUR : COPILOT_BAREME_ALIGNE=actif (ÉTEINT par défaut). Éteint, ou `alignement` absent : contrôle d'avant, à l'identique.
// Allumé, quand le coût vient du chiffrage de la maquette proposée (M12a / M12b) : la fourchette et le coût retenu sont
// ramenés à la MÊME base que le chiffrage — même bâtiment (SDP du bâtiment chiffré, pas celle du programme), même
// géographie (coefficient du chiffrage, pas la zone ABC), même date de valeur (BT01). Rien d'autre n'est touché : les
// fourchettes BAREME_2026 restent celles de la base.
export const INTERRUPTEUR_BAREME_ALIGNE = 'COPILOT_BAREME_ALIGNE';
export const baremeAligneActif = (lire: (k: string) => string | undefined): boolean => valeurInterrupteur(lire, INTERRUPTEUR_BAREME_ALIGNE) === 'actif';
/**
 * Indexation BT01 de la date de calibrage du barème (BT01 2026-04 = 137,5 : `indice_ref_periode` de
 * `couts_construction_reference`) à la date de valeur de la grille de prix (2026-09 = 139,1) — table `indices_construction`,
 * source INSEE BDM série 001710986, relue en lecture seule le 26/12/2026. Deux dates FIXES : le rapport ne bouge pas.
 */
export const BT01_GRILLE_SUR_BAREME = { coef: 139.1 / 137.5, source: 'BT01 2026-09 (139,1, valeur de la grille) / BT01 2026-04 (137,5, calibrage du barème) — INSEE, série 001710986' } as const;
/** Code de l'urbanisme, art. R.111-22, 8° : −10 % des surfaces de plancher d'habitation desservies par des parties communes intérieures. */
export const DEDUCTION_SDP_PARTIES_COMMUNES = 0.10;

/** Bâtiment chiffré (maquette proposée) et base de prix du chiffrage. */
export interface AlignementControle {
  /** SDP APPROCHÉE du bâtiment dessiné et chiffré (nu intérieur, trémies déduites, avant les autres déductions R.111-22). */
  readonly sdpBatimentM2: number;
  /** Coefficient géographique appliqué par le chiffrage (département) et sa source. */
  readonly coefGeographique: number;
  readonly sourceGeographique: string;
  /** Date de valeur du chiffrage (« 2026-09 »). */
  readonly dateValeur: string | null;
  /** BAREME-UNIQUE-3 (absents : ligne d'avant) — programme du bâtiment chiffré, pour le choix de la ligne. */
  readonly logements?: number | null;
  readonly ascenseur?: boolean | null;
  readonly sousSol?: boolean | null;
  /** Stationnement du programme : poste à part (jamais dans le bâtiment comparé). */
  readonly parking?: { readonly places: number; readonly type: TypeParking } | null;
}

export const MENTION_CONTROLE_ALIGNE = 'Fourchettes : barème interne Mimmoza 2026 (hypothèse d’ordre de grandeur, pas une donnée de marché publiée), ramené à la géographie et à la date de valeur du chiffrage. Estimation — à valider par un économiste de la construction.';

// ── BAREME-UNIQUE-3 (28/12/2026) : décisions d'Albé D-BU2-1 et D-BU2-4, AU SEUL contrôle aligné (`alignement` présent,
// donc COPILOT_BAREME_ALIGNE=actif chez l'appelant). Sans `alignement` : rien de ce bloc n'est lu (sortie d'avant).
// Gamme standard seulement (la gamme par défaut) ; économique / premium : lignes de la base, inchangées.
//
// D-BU2-1 — ligne « petit collectif simple » [H] (hypothèse à valider par Albé), € HT/m² SDP, base B2 (×1), avril 2026 :
//   centre = repère PUBLIC : Banque des Territoires, Éclairages n° 33 (2024), logements sociaux en maîtrise d'ouvrage
//   directe, poste « construction » 1 790 €/m² de SURFACE UTILE en 2023 (France entière ; foncier = terrain + VRD,
//   honoraires et taxes à part ; HT/TTC non précisé par la source) ;
//   conversion SU → SDP : SU = SHAB + ½ annexes (arrêté du 9 mai 1995) ; SU/SHAB = 1,05 [H] ; SDP/SHAB = 1,15 [H]
//   (mesuré sur les maquettes Mimmoza après l'art. R.111-22 : Ascain 984 / 855 = 1,151 ; R+4 2 437 / 2 136 = 1,141) ;
//   indexation BT01 moyenne 2023 (130,125 : INSEE, 12 valeurs mensuelles) → avril 2026 (137,5, date du barème) ;
//   1 790 × 1,05 / 1,15 × 137,5 / 130,125 = 1 727 → 1 730 ; bas et haut : MÊME largeur relative que la ligne
//   « collectif R+2 standard » de la base (1 750 / 1 950 et 2 200 / 1 950) [H] → 1 550 – 1 730 – 1 950.
//   Règle de choix (testée) : collectif, gamme standard, au plus 3 niveaux (R+2), nombre de logements CONNU et au plus
//   SEUIL_LOGEMENTS_PETIT_COLLECTIF (20 ≈ taille moyenne d'une opération de l'échantillon d'Éclairages n° 33 :
//   334 500 logements / 16 800 opérations), ascenseur ABSENT (false) et sous-sol ABSENT (false), aucun parking enterré.
//   Une donnée inconnue → ligne « collectif R+2 standard » (collectif courant), comme avant.
// D-BU2-4 — à partir de R+3, la comparaison se fait sur la ligne R+4 standard SANS parking [H] : la ligne de la base
//   (« parking partiellement enterré ») moins la moitié des places [H] en semi-enterré à 18 000 € HT la place
//   (COUT_PLACE_SOUS_SOL.bas, hypothèse Mimmoza ; Cerema / Sareco 2019 : 20 à 40 k€ HT la place en souterrain), une place
//   par logement [H], 66 m² de SU par logement (Éclairages n° 33) × 1,15 / 1,05 = 72,3 m² SDP : 9 000 / 72,3 = 125 €/m².
//   Le stationnement du programme, s'il y en a, est un POSTE À PART (COUT_PLACE_PARKING_ALIGNE), jamais dans le bâtiment comparé.
export const SEUIL_LOGEMENTS_PETIT_COLLECTIF = 20;
export const DERIVATION_PETIT_COLLECTIF = {
  construction_eur_m2_su_2023: 1790, su_sur_shab: 1.05, sdp_sur_shab: 1.15, bt01_moyenne_2023: 130.125, bt01_2026_04: 137.5,
  source: 'Banque des Territoires, Éclairages n° 33 (2024) — construction des logements sociaux en maîtrise d’ouvrage directe, 1 790 €/m² de surface utile en 2023',
} as const;
export const DEDUCTION_PARKING_R4 = {
  part_places_semi_enterrees: 0.5, places_par_logement: 1, cout_place_eur: 18_000, su_par_logement_m2: 66, eur_m2_sdp: 125,
} as const;
type LigneAlignee = 'collectif_petit_simple' | 'collectif_r4_sans_parking';
/** HYPOTHÈSES [H] À VALIDER PAR ALBÉ — € HT/m² SDP, base B2 (×1), avril 2026 ; dérivation ci-dessus (testée). */
export const BAREME_ALIGNE_3: Readonly<Record<LigneAlignee, Fourchette>> = {
  collectif_petit_simple: { bas: 1550, central: 1730, haut: 1950, note: 'petit collectif simple (R+1 / R+2, au plus 20 logements, sans sous-sol ni ascenseur) [H] — centre tiré du coût de construction public des logements sociaux (Banque des Territoires, Éclairages n° 33), converti en m² SDP' },
  collectif_r4_sans_parking: { bas: 1775, central: 1975, haut: 2275, note: 'collectif urbain courant SANS stationnement [H] (ligne R+3 et plus de la base, moins son parking) ; le stationnement est un poste à part' },
};
const LIBELLE_ALIGNEE: Record<LigneAlignee, string> = { collectif_petit_simple: 'petit collectif simple (R+1 / R+2)', collectif_r4_sans_parking: 'collectif R+3 et plus, sans parking' };
export type TypeParking = 'aerien' | 'semi_enterre' | 'sous_sol';
/** € HT par place, POSTE À PART du contrôle aligné. */
export const COUT_PLACE_PARKING_ALIGNE: Readonly<Record<TypeParking, { readonly bas: number; readonly central: number; readonly haut: number; readonly libelle: string; readonly source: string }>> = {
  aerien: { bas: 2000, central: 3500, haut: 5000, libelle: 'en surface', source: 'Cerema / Sareco (Réseau national des aménageurs, 4/07/2019) : 2 à 5 k€ HT la place pour un parc au sol ; centre [H]' },
  semi_enterre: { bas: 18_000, central: 18_000, haut: 25_000, libelle: 'semi-enterré', source: 'hypothèse Mimmoza [H] (semi-enterré 18 000 €, sous-sol 25 000 € HT la place) ; aucun prix public trouvé pour le semi-enterré' },
  sous_sol: { bas: 20_000, central: 25_000, haut: 40_000, libelle: 'en sous-sol', source: 'Cerema / Sareco (Réseau national des aménageurs, 4/07/2019) : 20 à 40 k€ HT la place en souterrain hors très grandes villes ; centre : hypothèse Mimmoza [H]' },
};

/** BAREME-UNIQUE-3 — ligne du contrôle aligné (pure) ; null : ligne de la base, inchangée. */
export function ligneAlignee(typo: TypologieControle, gamme: GammeControle, niveaux: number | null, al: AlignementControle): { ligne: LigneAlignee | null; raison: string } {
  if (typo !== 'collectif' || gamme !== 'standard' || niveaux === null) return { ligne: null, raison: '' };
  if (niveaux >= 4) return { ligne: 'collectif_r4_sans_parking', raison: 'R+3 et plus : ligne sans parking, le stationnement éventuel est un poste à part' };
  const enterre = !!al.parking && al.parking.places > 0 && al.parking.type !== 'aerien';
  const manque = [
    !(fini(al.logements) && al.logements > 0) ? 'nombre de logements non connu' : al.logements > SEUIL_LOGEMENTS_PETIT_COLLECTIF ? `${Math.round(al.logements)} logements (plus de ${SEUIL_LOGEMENTS_PETIT_COLLECTIF})` : null,
    al.ascenseur === true ? 'ascenseur' : al.ascenseur !== false ? 'ascenseur non connu' : null,
    al.sousSol === true || enterre ? 'sous-sol ou parking enterré' : al.sousSol !== false ? 'sous-sol non connu' : null,
  ].filter((x): x is string => !!x);
  return manque.length
    ? { ligne: null, raison: `ligne « collectif R+2 standard » (collectif courant) gardée : ${manque.join(', ')}` }
    : { ligne: 'collectif_petit_simple', raison: `ligne « petit collectif simple » : ${Math.round(al.logements!)} logements, R+${niveaux - 1}, ni sous-sol ni ascenseur (règle : au plus R+2, au plus ${SEUIL_LOGEMENTS_PETIT_COLLECTIF} logements, sans sous-sol ni ascenseur)` };
}

export type VerdictCout = 'sous_fourchette' | 'bas_de_fourchette' | 'dans_fourchette' | 'au_dessus' | 'non_controle';

export interface EntreeControleCout {
  readonly sdpM2: number;
  readonly bilan: BilanArrondi;
  readonly typologie?: TypologieControle | null;
  /** Nombre de niveaux, rez-de-chaussée compris (R+2 = 3). */
  readonly niveaux?: number | null;
  readonly gamme?: GammeControle | null;
  readonly zoneAbc?: string | null;
  readonly placesSousSol?: number | null;
  /** Rejeu du MÊME moteur de bilan avec un autre coût au m² SDP (null : marge non rejouée, ex. DPGF ou montant donné). */
  readonly rejouer?: ((coutEurM2Sdp: number) => { readonly resultat_eur: number; readonly marge_sur_ca_pct: number } | null) | null;
  /**
   * BAREME-UNIQUE-2 (l'appelant ne le passe qu'interrupteur allumé) : contrôle au périmètre du chiffrage. Les €/m² sont
   * alors ceux de la SDP estimée du bâtiment chiffré, et `rejouer` reçoit un coût au m² de CETTE surface.
   */
  readonly alignement?: AlignementControle | null;
}

export interface LigneVentilation {
  readonly cle: string; readonly libelle: string; readonly montant_eur: number; readonly part_pct: number;
  /** 'repartition_type' : part du coût bâtiment selon la répartition type (estimée) ; 'bilan' : poste du bilan tel quel. */
  readonly nature: 'repartition_type' | 'bilan';
}

export interface ControleCoutTravaux {
  readonly verdict: VerdictCout;
  /** Coût bâtiment retenu par le bilan, € HT/m² SDP (hors VRD, extérieurs, aléas, honoraires ; lots 01 et 18 d'une DPGF exclus). */
  readonly cout_retenu_eur_m2_sdp: number;
  readonly base_batiment_eur: number;
  readonly reference: {
    readonly typologie: string; readonly gamme: GammeControle; readonly zone: ZoneAbc | null; readonly coefficient_zone: number | null;
    readonly bas_eur_m2_sdp: number; readonly central_eur_m2_sdp: number; readonly haut_eur_m2_sdp: number;
    readonly note: string; readonly suppositions: readonly string[];
  };
  readonly ventilation: readonly LigneVentilation[];
  /** Coût de construction complet (bâtiment + postes du bilan listés), € HT, et au m² SDP. */
  readonly cout_construction_complet_eur: number;
  readonly cout_construction_complet_eur_m2_sdp: number;
  readonly sous_sol?: {
    readonly places: number; readonly compte_dans_bilan: boolean;
    readonly bas_eur: number; readonly central_eur: number; readonly haut_eur: number; readonly central_eur_m2_sdp: number;
  };
  readonly marge?: {
    readonly actuelle_pct: number;
    readonly au_central?: { readonly cout_eur_m2_sdp: number; readonly resultat_eur: number; readonly marge_sur_ca_pct: number };
    readonly au_haut?: { readonly cout_eur_m2_sdp: number; readonly resultat_eur: number; readonly marge_sur_ca_pct: number };
    readonly avec_sous_sol?: { readonly cout_eur_m2_sdp: number; readonly resultat_eur: number; readonly marge_sur_ca_pct: number };
  };
  readonly mention: string;
  /** BAREME-UNIQUE-2 : présent seulement avec `alignement`. */
  readonly alignement?: {
    readonly sdp_reference_m2: number; readonly sdp_batiment_approchee_m2: number; readonly sdp_bilan_m2: number;
    readonly coefficient_geographique: number; readonly coefficient_indexation: number; readonly cout_sur_sdp_bilan_eur_m2: number;
  };
  /** BAREME-UNIQUE-3 : stationnement chiffré à part (contrôle aligné, programme avec parking). */
  readonly parking_a_part?: {
    readonly places: number; readonly type: TypeParking; readonly compte_dans_bilan: boolean;
    readonly bas_eur: number; readonly central_eur: number; readonly haut_eur: number; readonly central_eur_m2_sdp: number; readonly source: string;
  };
  /** Phrases prêtes à dire, dans l'ordre (la première dit le verdict). */
  readonly phrases: readonly string[];
}

const fini = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const r2 = (v: number) => Math.round(v * 100) / 100;
const fr0 = (v: number): string => `${v < 0 ? '−' : ''}${String(Math.round(Math.abs(v))).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}`;
const eur = (v: number): string => `${fr0(v)} €`;
const pct = (v: number): string => `${v < 0 ? '−' : ''}${(Math.round(Math.abs(v) * 10) / 10).toFixed(1).replace('.', ',')} %`;

/** « A bis », « ABIS », « a_bis » → 'Abis' ; inconnu → null. */
export function normaliserZone(z: string | null | undefined): ZoneAbc | null {
  if (typeof z !== 'string') return null;
  const k = z.trim().toUpperCase().replace(/[\s_-]+/g, '');
  return k === 'ABIS' ? 'Abis' : k === 'A' || k === 'B1' || k === 'B2' || k === 'C' ? k : null;
}

const LIBELLE_LIGNE: Record<LigneBareme, string> = { collectif_r2: 'collectif jusqu’à R+2', collectif_r4: 'collectif R+3 et plus', maison_individuelle: 'maison individuelle' };

/** Fourchette de référence (€ HT/m² SDP) après typologie, niveaux, gamme et zone ; suppositions dites. Pure. */
export function fourchetteReference(t: TypologieControle | null | undefined, niveaux: number | null | undefined, g: GammeControle | null | undefined, zoneBrute: string | null | undefined) {
  const suppositions: string[] = [];
  const gamme: GammeControle = g ?? 'standard';
  if (!g) suppositions.push('gamme standard supposée');
  const typo: TypologieControle = t ?? 'collectif';
  if (!t) suppositions.push('logement collectif supposé');
  const n = fini(niveaux) && niveaux > 0 ? Math.round(niveaux) : null;
  let f: Fourchette, typologie: string;
  if (typo === 'collectif') {
    if (n !== null) { const l: LigneBareme = n <= 3 ? 'collectif_r2' : 'collectif_r4'; f = BAREME_2026[l][gamme]; typologie = LIBELLE_LIGNE[l]; }
    else {
      // Niveaux inconnus : fourchette R+2 à R+4 réunie ; centre PRUDENT = le plus élevé des deux (hypothèse à valider).
      const a = BAREME_2026.collectif_r2[gamme], b = BAREME_2026.collectif_r4[gamme];
      f = { bas: Math.min(a.bas, b.bas), central: Math.max(a.central, b.central), haut: Math.max(a.haut, b.haut), note: 'niveaux non connus : fourchettes R+2 et R+4 réunies' };
      typologie = 'collectif (nombre de niveaux non connu)';
      suppositions.push('nombre de niveaux non connu');
    }
  } else {
    f = BAREME_2026.maison_individuelle[gamme];
    typologie = typo === 'individuel_groupe' ? 'individuel groupé' : LIBELLE_LIGNE.maison_individuelle;
    if (typo === 'individuel_groupe') suppositions.push('barème « maison individuelle » appliqué à l’individuel groupé (pas de ligne propre)');
  }
  const zone = normaliserZone(zoneBrute);
  const coef = zone ? COEFFICIENT_ZONE_2026[zone] : null;
  if (!zone) suppositions.push('zone ABC non connue : fourchette élargie de la zone C à la zone A bis');
  return {
    typologie, gamme, zone, coefficient_zone: coef,
    bas_eur_m2_sdp: r2(f.bas * (coef ?? COEF_ZONE_MIN)),
    central_eur_m2_sdp: r2(f.central * (coef ?? 1)),
    haut_eur_m2_sdp: r2(f.haut * (coef ?? COEF_ZONE_MAX)),
    note: f.note, suppositions,
  };
}

/** Coût bâtiment du bilan : ratio ou montant (travaux.base) et lots de DPGF hors 01 (VRD) et 18 (extérieurs). */
function baseBatiment(b: BilanArrondi): { base: number; vrdLots: number } {
  let base = 0, vrdLots = 0;
  for (const p of b.postes) {
    if (p.cle === 'travaux.base') base += p.montant_eur;
    else if (p.cle.startsWith('travaux.lot.')) { const c = p.cle.slice('travaux.lot.'.length); if (c === '01' || c === '18') vrdLots += p.montant_eur; else base += p.montant_eur; }
  }
  return { base, vrdLots };
}

/** Contrôle du coût des travaux d'un bilan calculé. Pure ; ne modifie aucun montant. */
export function controlerCoutTravaux(e: EntreeControleCout): ControleCoutTravaux {
  const al = e.alignement && fini(e.alignement.sdpBatimentM2) && e.alignement.sdpBatimentM2 > 0 && fini(e.alignement.coefGeographique) && e.alignement.coefGeographique >= 0.8 && e.alignement.coefGeographique <= 1.6 ? e.alignement : null;
  const refB = fourchetteReference(e.typologie ?? null, e.niveaux ?? null, e.gamme ?? null, al ? 'B2' : e.zoneAbc ?? null);
  // BAREME-UNIQUE-3 : aligné seulement — ligne « petit collectif simple » ou « R+4 sans parking » selon le programme.
  const nivA = fini(e.niveaux) && e.niveaux > 0 ? Math.round(e.niveaux) : null;
  const choix = al ? ligneAlignee(e.typologie ?? 'collectif', refB.gamme, nivA, al) : null;
  const ref0 = choix?.ligne ? { ...refB, typologie: LIBELLE_ALIGNEE[choix.ligne], bas_eur_m2_sdp: BAREME_ALIGNE_3[choix.ligne].bas, central_eur_m2_sdp: BAREME_ALIGNE_3[choix.ligne].central, haut_eur_m2_sdp: BAREME_ALIGNE_3[choix.ligne].haut, note: BAREME_ALIGNE_3[choix.ligne].note } : refB;
  // BAREME-UNIQUE-2 : base B2 (×1) × coefficient du chiffrage × BT01 ; zone ABC gardée pour mémoire.
  const kAl = al ? al.coefGeographique * BT01_GRILLE_SUR_BAREME.coef : 1;
  const ref = al ? { ...ref0, zone: normaliserZone(e.zoneAbc), coefficient_zone: al.coefGeographique, bas_eur_m2_sdp: r2(ref0.bas_eur_m2_sdp * kAl), central_eur_m2_sdp: r2(ref0.central_eur_m2_sdp * kAl), haut_eur_m2_sdp: r2(ref0.haut_eur_m2_sdp * kAl) } : ref0;
  const sdpBilan = fini(e.sdpM2) && e.sdpM2 > 0 ? e.sdpM2 : 0;
  const collectifRef = (e.typologie ?? 'collectif') === 'collectif';
  const sdp = al ? r2(al.sdpBatimentM2 * (collectifRef ? 1 - DEDUCTION_SDP_PARTIES_COMMUNES : 1)) : sdpBilan;
  const { base, vrdLots } = baseBatiment(e.bilan);
  const m2 = sdp > 0 ? r2(base / sdp) : 0;
  const verdict: VerdictCout = !(sdp > 0 && base > 0) ? 'non_controle'
    : m2 < ref.bas_eur_m2_sdp ? 'sous_fourchette' : m2 < ref.central_eur_m2_sdp ? 'bas_de_fourchette' : m2 <= ref.haut_eur_m2_sdp ? 'dans_fourchette' : 'au_dessus';

  // Ventilation : bâtiment selon la répartition type (DPGF : déjà ventilée par lot → une ligne), puis postes du bilan.
  const lotsDpgf = e.bilan.postes.some((p) => p.cle.startsWith('travaux.lot.'));
  const lignesBrutes: { cle: string; libelle: string; montant_eur: number; nature: LigneVentilation['nature'] }[] = lotsDpgf
    ? [{ cle: 'batiment_dpgf', libelle: 'Bâtiment (lots de la DPGF, hors VRD et extérieurs)', montant_eur: r2(base), nature: 'bilan' }]
    : REPARTITION_BATIMENT.map((r) => ({ cle: r.cle, libelle: r.libelle, montant_eur: r2(base * r.part), nature: 'repartition_type' as const }));
  if (vrdLots > 0) lignesBrutes.push({ cle: 'vrd_exterieurs_dpgf', libelle: 'VRD et aménagements extérieurs (lots 01 et 18 de la DPGF)', montant_eur: r2(vrdLots), nature: 'bilan' });
  for (const pc of POSTES_COMPLEMENT) {
    const m = e.bilan.postes.filter((p) => p.cle === pc.cle).reduce((t, p) => t + p.montant_eur, 0);
    if (m > 0) lignesBrutes.push({ cle: pc.cle, libelle: pc.libelle, montant_eur: r2(m), nature: 'bilan' });
  }
  const complet = r2(lignesBrutes.reduce((t, l) => t + l.montant_eur, 0));
  const ventilation: LigneVentilation[] = lignesBrutes.map((l) => ({ ...l, part_pct: complet > 0 ? Math.round((l.montant_eur / complet) * 1000) / 10 : 0 }));

  // Stationnement en sous-sol déclaré : compté dans le bilan seulement s'il y a un poste stationnements / sous-sol.
  const places = fini(e.placesSousSol) && e.placesSousSol > 0 ? Math.round(e.placesSousSol) : 0;
  const compte = e.bilan.postes.some((p) => (p.cle === 'travaux.stationnements' || p.cle === 'travaux.sousSol') && p.montant_eur > 0);
  const sousSol = places > 0 ? {
    places, compte_dans_bilan: compte,
    bas_eur: places * COUT_PLACE_SOUS_SOL.bas, central_eur: places * COUT_PLACE_SOUS_SOL.central, haut_eur: places * COUT_PLACE_SOUS_SOL.haut,
    central_eur_m2_sdp: sdp > 0 ? r2((places * COUT_PLACE_SOUS_SOL.central) / sdp) : 0,
  } : undefined;

  // BAREME-UNIQUE-3 : stationnement du programme = poste à part (aligné seulement) ; places en sous-sol déclarées comprises.
  const pk = al ? (al.parking && fini(al.parking.places) && al.parking.places > 0 ? { places: Math.round(al.parking.places), type: al.parking.type } : places > 0 ? { places, type: 'sous_sol' as const } : null) : null;
  const prixPk = pk ? COUT_PLACE_PARKING_ALIGNE[pk.type] : null;
  const parkingAPart = pk && prixPk ? {
    places: pk.places, type: pk.type, compte_dans_bilan: compte,
    bas_eur: pk.places * prixPk.bas, central_eur: pk.places * prixPk.central, haut_eur: pk.places * prixPk.haut,
    central_eur_m2_sdp: sdp > 0 ? r2((pk.places * prixPk.central) / sdp) : 0, source: prixPk.source,
  } : undefined;

  // Marge rejouée par le MÊME moteur (seulement quand l'appelant fournit le rejeu, c.-à-d. coût au ratio).
  let marge: ControleCoutTravaux['marge'];
  if (verdict !== 'non_controle' && e.bilan.ca_ht_eur > 0) {
    const essai = (c: number) => { const r = e.rejouer ? e.rejouer(c) : null; return r && fini(r.resultat_eur) && fini(r.marge_sur_ca_pct) ? { cout_eur_m2_sdp: r2(c), resultat_eur: r.resultat_eur, marge_sur_ca_pct: r.marge_sur_ca_pct } : undefined; };
    const auCentral = m2 < ref.central_eur_m2_sdp ? essai(ref.central_eur_m2_sdp) : undefined;
    const auHaut = m2 < ref.haut_eur_m2_sdp ? essai(ref.haut_eur_m2_sdp) : undefined;
    const avecSousSol = sousSol && !sousSol.compte_dans_bilan ? essai(m2 + sousSol.central_eur_m2_sdp) : undefined;
    marge = { actuelle_pct: e.bilan.marge_sur_ca_pct, ...(auCentral ? { au_central: auCentral } : {}), ...(auHaut ? { au_haut: auHaut } : {}), ...(avecSousSol ? { avec_sous_sol: avecSousSol } : {}) };
  }

  const fourchetteTxt = `${eur(ref.bas_eur_m2_sdp)} – ${eur(ref.haut_eur_m2_sdp)}/m² SDP (centre ${eur(ref.central_eur_m2_sdp)})`;
  const v2 = (x: number) => String(Math.round(x * 10000) / 10000).replace('.', ',');
  const cadre = al ? `${ref.typologie}, gamme ${ref.gamme === 'economique' ? 'économique' : ref.gamme}, coefficient du chiffrage ×${v2(al.coefGeographique)}, BT01 ×${v2(BT01_GRILLE_SUR_BAREME.coef)}`
    : `${ref.typologie}, gamme ${ref.gamme === 'economique' ? 'économique' : ref.gamme}, ${ref.zone ? `zone ${ref.zone === 'Abis' ? 'A bis' : ref.zone} (×${String(ref.coefficient_zone).replace('.', ',')})` : 'zone non connue'}`;
  const phrases: string[] = [];
  if (verdict === 'non_controle') phrases.push('Contrôle du coût des travaux : impossible (surface de plancher ou coût des travaux absents du bilan).');
  else {
    const debut = `Coût bâtiment retenu : ${eur(m2)}/m² SDP HT${al ? ' (SDP estimée du bâtiment chiffré)' : ''}. Fourchette de référence Mimmoza (${cadre}) : ${fourchetteTxt}.`;
    phrases.push(verdict === 'sous_fourchette'
      ? `ATTENTION — coût des travaux SOUS la fourchette de référence. ${debut} La marge affichée est probablement surestimée : justifiez ce coût (devis, chiffrage par corps d’état) ou retenez au moins le centre de la fourchette.`
      : verdict === 'bas_de_fourchette'
        ? `Coût des travaux dans le BAS de la fourchette. ${debut} C’est tenable avec des prestations simples et une conception économe ; à confirmer par un chiffrage.`
        : verdict === 'dans_fourchette' ? `Coût des travaux dans la fourchette de référence. ${debut}`
        : `Coût des travaux AU-DESSUS de la fourchette de référence. ${debut} Vérifiez qu’aucun poste n’est compté deux fois (VRD, sous-sol, honoraires) ou que les prestations le justifient.`);
    if (al) phrases.push(`Contrôle au périmètre du chiffrage (BAREME-UNIQUE-2) : même bâtiment — SDP estimée ${fr0(sdp)} m² (SDP approchée du dessin ${fr0(al.sdpBatimentM2)} m²${collectifRef ? ' − 10 % des surfaces d’habitation desservies par des parties communes intérieures, art. R.111-22 du code de l’urbanisme' : ''}) au lieu des ${fr0(sdpBilan)} m² du programme du bilan (${eur(sdpBilan > 0 ? base / sdpBilan : 0)}/m² sur cette surface) ; même géographie — coefficient du chiffrage ×${v2(al.coefGeographique)} (${al.sourceGeographique}) au lieu de la zone ABC${ref.zone ? ` ${ref.zone === 'Abis' ? 'A bis' : ref.zone} (×${String(COEFFICIENT_ZONE_2026[ref.zone]).replace('.', ',')})` : ''} ; même date — ${BT01_GRILLE_SUR_BAREME.source}.`);
    if (al && sdpBilan > 0 && Math.abs(sdp / sdpBilan - 1) > 0.05) phrases.push(`Le bâtiment chiffré (${fr0(sdp)} m² de SDP estimée) ${sdp > sdpBilan ? 'dépasse' : 'est sous'} le programme du bilan (${fr0(sdpBilan)} m²) de ${pct((sdp / sdpBilan - 1) * 100)} : le coût des travaux du bilan est celui de CE bâtiment, pas du programme vendu.`);
    if (choix?.raison) phrases.push(`Ligne de référence (BAREME-UNIQUE-3) : ${choix.raison}.`);
    if (ref.suppositions.length) phrases.push(`Hypothèses du contrôle : ${ref.suppositions.join(' ; ')}. Précisez-les pour resserrer la fourchette.`);
    phrases.push(`Ce que couvre la fourchette : ${ref.note} ; hors VRD, aménagements extérieurs, aléas et honoraires, que le bilan compte à part. Coût de construction complet du bilan (bâtiment + ces postes) : ${eur(complet)} HT, soit ${eur(sdp > 0 ? complet / sdp : 0)}/m² SDP.`);
    if (marge?.au_central || marge?.au_haut) {
      const parts = [
        marge.au_central ? `au centre de la fourchette (${eur(marge.au_central.cout_eur_m2_sdp)}/m²) : ${pct(marge.au_central.marge_sur_ca_pct)} (résultat ${eur(marge.au_central.resultat_eur)})` : null,
        marge.au_haut ? `en haut de la fourchette (${eur(marge.au_haut.cout_eur_m2_sdp)}/m²) : ${pct(marge.au_haut.marge_sur_ca_pct)} (résultat ${eur(marge.au_haut.resultat_eur)})` : null,
      ].filter(Boolean);
      phrases.push(`Marge actuelle : ${pct(marge.actuelle_pct)} du CA HT. Même bilan, seul le coût des travaux change — ${parts.join(' ; ')}.`);
    }
  }
  if (parkingAPart) {
    const lib = COUT_PLACE_PARKING_ALIGNE[parkingAPart.type].libelle;
    phrases.push(parkingAPart.compte_dans_bilan
      ? `Stationnement : ${parkingAPart.places} place(s) ${lib}, poste à part déjà compté dans le bilan ; la fourchette de référence est sans parking, il n’est pas dans le coût du bâtiment comparé.`
      : `Stationnement : ${parkingAPart.places} place(s) ${lib}, poste à part NON compté dans le bilan : ordre de grandeur ${eur(parkingAPart.central_eur)} HT (fourchette ${eur(parkingAPart.bas_eur)} – ${eur(parkingAPart.haut_eur)} ; ${parkingAPart.source}), soit ${eur(parkingAPart.central_eur_m2_sdp)}/m² SDP en plus du bâtiment. La fourchette de référence est sans parking.`);
  } else if (sousSol) {
    phrases.push(sousSol.compte_dans_bilan
      ? `Stationnement en sous-sol : ${sousSol.places} place(s) déclarée(s), un poste stationnement / sous-sol est compté dans le bilan.`
      : `Stationnement en sous-sol : ${sousSol.places} place(s) déclarée(s) mais AUCUN poste dans le bilan. Ordre de grandeur : ${eur(sousSol.central_eur)} HT (${eur(COUT_PLACE_SOUS_SOL.central)} par place ; fourchette ${eur(sousSol.bas_eur)} – ${eur(sousSol.haut_eur)}), soit ${eur(sousSol.central_eur_m2_sdp)}/m² SDP en plus${marge?.avec_sous_sol ? ` ; marge avec ce sous-sol : ${pct(marge.avec_sous_sol.marge_sur_ca_pct)}` : ''}.`);
    if (!sousSol.compte_dans_bilan && ref.note.includes('enterré')) phrases.push('Le barème de cette typologie suppose déjà un parking partiellement enterré : ne comptez pas deux fois le même sous-sol.');
  }
  phrases.push(al ? MENTION_CONTROLE_ALIGNE : MENTION_CONTROLE);

  return {
    verdict, cout_retenu_eur_m2_sdp: m2, base_batiment_eur: r2(base), reference: ref, ventilation,
    cout_construction_complet_eur: complet, cout_construction_complet_eur_m2_sdp: sdp > 0 ? r2(complet / sdp) : 0,
    ...(sousSol ? { sous_sol: sousSol } : {}), ...(marge ? { marge } : {}), ...(parkingAPart ? { parking_a_part: parkingAPart } : {}), mention: al ? MENTION_CONTROLE_ALIGNE : MENTION_CONTROLE,
    ...(al ? { alignement: { sdp_reference_m2: sdp, sdp_batiment_approchee_m2: al.sdpBatimentM2, sdp_bilan_m2: sdpBilan, coefficient_geographique: al.coefGeographique, coefficient_indexation: r2(BT01_GRILLE_SUR_BAREME.coef * 10000) / 10000, cout_sur_sdp_bilan_eur_m2: sdpBilan > 0 ? r2(base / sdpBilan) : 0 } } : {}),
    phrases,
  };
}
