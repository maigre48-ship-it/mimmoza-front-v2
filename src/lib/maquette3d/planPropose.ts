// src/lib/maquette3d/planPropose.ts
// =============================================================================
// CONVERGENCE-3D-1 (15/12/2026) — « Mimmoza dessine » : sans plan d'architecte, un plan INDICATIF est proposé à partir
// des règles du PLU lues par le chat et du programme, dans le format que depuisPlan.ts sait construire
// (`mimmoza.plan-reconnu/1` : niveaux, murs, ouvertures, pièces, escaliers), posé sur la parcelle. Module PUR.
//
// Méthode (simple et dite) :
//   · niveaux : hauteur maximale ÷ hauteur d'étage de référence (2,70 m, validée par Albé le 15/12/2026), selon le point
//     de mesure (égout, faîtage − 3 m de comble, acrotère − 0,5 m ; point inconnu → lu comme l'égout, le plus
//     restrictif), plafonnés par `niveaux_max` et le gabarit du programme ; combles non chiffrés (ni surface ni logement) ;
//   · plots rectangulaires de 12 m de profondeur : une cage d'escalier (3 m, volée droite) au milieu, desservant deux
//     logements TRAVERSANTS par palier (un de chaque côté) — CONVERGENCE-3D-2 : plus de logements mono-orientés de 6 m
//     de profondeur, dont le couloir le long des chambres prenait 22 m² (27 % du logement) ;
//   · logements découpés par typologie : séjour côté façade avant, cuisine ouverte et salle d'eau au cœur, dégagement de
//     1,20 m le long des chambres (≈ 10 % du logement), chambres côté façade arrière ; surfaces MESURÉES sur le dessin,
//     au nu intérieur des murs (demi-épaisseur de chaque mur déduite) ;
//   · surfaces nommées : surface habitable (SHAB) = pièces des logements hors murs, SANS hall ni palier communs ;
//     parties communes = halls et paliers ; surface de plancher approchée = nu intérieur des façades, trémies déduites ;
//   · pose : rectangle(s) entièrement dans la parcelle, à la distance de recul de TOUTES les limites (le côté voie n'est
//     pas connu ici : le plus grand des reculs s'applique partout) ; orientation selon les côtés de la parcelle ;
//   · emprise au sol ≤ règle ; pleine terre contrôlée sur ce qui reste (voirie et stationnement non dessinés : à déduire) ;
//   · programme trop grand : des logements sont retirés (les plus petits d'abord) et c'est dit.
// Tout est marqué « proposition indicative Mimmoza » : ce n'est ni un plan d'architecte, ni une étude de capacité.
// =============================================================================

import { maquetteDepuisPlanReconnu } from "./depuisPlan.ts";
import { aire, dansPolygone, type DalleMaquette, type Escalier, type Maquette, type Pt } from "./modele.ts";
import { contourDepuisGeoJSON, lireContour, surfacePolygone } from "./parcelle.ts";
import { preparerDistanceSignee } from "./placementParcelle.ts";

export const MENTION_PROPOSITION = "Proposition indicative Mimmoza — ni plan d'architecte ni étude de capacité : à faire vérifier par un professionnel.";
export const ORIGINE_PROPOSITION = "proposition-mimmoza";

/**
 * MENAGE-2 — maquette relue (appareil ou compte) : est-ce une proposition Mimmoza ? Oui si elle porte la mention, si le
 * fichier mémorisé est celui d'une proposition, ou si son titre le dit (« Proposition Mimmoza — Ascain… » : maquettes
 * gardées avant le 15/12/2026, dont la mention avait été perdue). La mention est alors remise. Pure.
 */
export function relirePropositionMimmoza<M extends { readonly titre: string; readonly avertissementsSource?: readonly string[] }>(
  m: M, o: { readonly fichierProposition?: boolean } = {},
): { readonly maquette: M; readonly proposition: boolean } {
  const avecMention = (m.avertissementsSource ?? []).includes(MENTION_PROPOSITION);
  const proposition = avecMention || o.fichierProposition === true || /^Proposition (?:indicative )?Mimmoza\b/i.test(m.titre);
  if (!proposition || avecMention) return { maquette: m, proposition };
  return { maquette: { ...m, avertissementsSource: [MENTION_PROPOSITION, ...(m.avertissementsSource ?? [])] }, proposition };
}

export type Typo = "T1" | "T2" | "T3" | "T4" | "T5";
export const TYPOS: readonly Typo[] = ["T1", "T2", "T3", "T4", "T5"];
/** Surfaces habitables visées par typologie (m²), repères usuels du logement collectif neuf. */
export const SURFACE_CIBLE: Readonly<Record<Typo, number>> = { T1: 30, T2: 45, T3: 65, T4: 82, T5: 100 };
const CHAMBRES: Readonly<Record<Typo, number>> = { T1: 0, T2: 1, T3: 2, T4: 3, T5: 4 };

/**
 * Hauteur d'étage de référence (plancher à plancher) : 2,70 m — hypothèse VALIDÉE PAR ALBÉ le 15/12/2026
 * (CONVERGENCE-3D-2 ; 2,80 m avant). Seule constante de hauteur d'étage du module : niveaux permis, altitudes, escaliers.
 */
export const HAUTEUR_ETAGE_REFERENCE_M = 2.7;
/** Hauteur de comble déduite d'une hauteur mesurée au faîtage. Combles NON chiffrés (validé par Albé le 15/12/2026). */
export const COMBLE_FAITAGE_M = 3;
/** Acrotère déduit d'une hauteur mesurée à l'acrotère. */
export const ACROTERE_M = 0.5;
export const HSP_M = 2.5;
export const PROFONDEUR_PLOT_M = 12;
export const LARGEUR_CAGE_M = 3;
export const ECART_PLOTS_M = 4;
export const RECUL_DEFAUT_M = 3;
/** Part de l'entrée / dégagement dans la surface d'un logement : 8 à 12 % (repère du logement neuf). */
export const PART_DEGAGEMENT_MIN = 0.08;
export const PART_DEGAGEMENT_MAX = 0.12;
const EP_FACADE = 0.3;
const EP_REFEND = 0.2;
const EP_CLOISON = 0.1;
/** Logement traversant (axe façade avant → axe façade arrière = 12 m) : séjour, bande cuisine / salle d'eau, dégagement, chambres. */
const PROF_SEJOUR_M = 4.4;
const PROF_COEUR_M = 2.0;
const PROF_DEGAGEMENT_M = 1.2;
const LARGEUR_SDE_M = 2.4;
/** Studio (T1) : entrée et salle d'eau au fond (3 m), entrée proportionnée à la largeur du logement. */
const PROF_FOND_T1_M = 3;
const LARGEUR_CHAMBRE_TRAVERSANT_M = 2.9;
const SEJOUR_MIN_M = 4;
/**
 * ESCALIER-1 (18/12/2026) — volée droite de la cage, escalier des parties communes (arrêté du 24/12/2015, bâtiments
 * d'habitation collectifs neufs) : hauteur de marche ≤ 17 cm, giron ≥ 28 cm, largeur ≥ 1,00 m entre mains courantes.
 *   · marches = ⌈hauteur d'étage ÷ 0,17⌉ : 16 pour 2,70 m, soit 16,875 cm (15 de 18 cm avant) ;
 *   · giron 0,28 m (0,27 avant) ; Blondel 2h + g = 2 × 16,875 + 28 = 61,75 cm (fourchette usuelle 60–64) ;
 *   · longueur dessinée = marches × giron = 4,48 m (convention du contrôle M10, de la 3D et de l'IFC : une marche par
 *     giron, la dernière au nez du palier) ; elle tient dans la cage (11,70 m de profondeur utile) : cage inchangée ;
 *   · largeur de volée 1,20 m = 1,00 m d'emmarchement entre deux mains courantes de 0,10 m.
 */
export const CONTREMARCHE_MAX_M = 0.17;
export const GIRON_ESCALIER_M = 0.28;
export const LARGEUR_VOLEE_M = 1.2;
export const MAIN_COURANTE_M = 0.1;
export const MARCHES_ETAGE = Math.max(12, Math.ceil(HAUTEUR_ETAGE_REFERENCE_M / CONTREMARCHE_MAX_M - 1e-9));
export const LONGUEUR_VOLEE_M = Math.round(MARCHES_ETAGE * GIRON_ESCALIER_M * 100) / 100;
/** Hauteur de marche (m) et formule de Blondel 2h + g (m) de l'escalier commun proposé. */
export const HAUTEUR_MARCHE_M = HAUTEUR_ETAGE_REFERENCE_M / MARCHES_ETAGE;
export const BLONDEL_M = 2 * HAUTEUR_MARCHE_M + GIRON_ESCALIER_M;
/**
 * PLANS-CONFORMES-2 (19/12/2026) — escalier DEMI-TOURNANT (option A d'ESCALIER-1) : deux volées droites parallèles de
 * ⌈16 ÷ 2⌉ = 8 et 8 marches (même hauteur de marche 16,875 cm, giron 0,28 m : 2,24 m par volée), palier intermédiaire
 * de 1,20 m (= largeur de volée) contre la façade arrière, volées de 1,20 m (1,00 m entre mains courantes) séparées par un
 * jour de 0,20 m : bloc de 2,60 × 3,44 m au fond de la cage (2,80 × 11,70 m utiles), palier d'étage de toute la largeur
 * devant (portes palières dégagées). Cage non agrandie : logements inchangés.
 * ÉTEINT par défaut (`VARIANTE_ESCALIER` = "droit") : la trémie plus large change la surface de plancher approchée.
 */
export type VarianteEscalier = "droit" | "demi_tournant";
export const VARIANTE_ESCALIER: VarianteEscalier = "droit";
export const JOUR_ESCALIER_M = 0.2;
export const PALIER_INTERMEDIAIRE_M = LARGEUR_VOLEE_M;
export const MARCHES_VOLEE_1 = Math.ceil(MARCHES_ETAGE / 2);
export const MARCHES_VOLEE_2 = MARCHES_ETAGE - MARCHES_VOLEE_1;
export const LONGUEUR_VOLEE_DEMI_M = Math.round(Math.max(MARCHES_VOLEE_1, MARCHES_VOLEE_2) * GIRON_ESCALIER_M * 100) / 100;
export const LARGEUR_DEMI_TOURNANT_M = Math.round((2 * LARGEUR_VOLEE_M + JOUR_ESCALIER_M) * 100) / 100;
export const LONGUEUR_DEMI_TOURNANT_M = Math.round((LONGUEUR_VOLEE_DEMI_M + PALIER_INTERMEDIAIRE_M) * 100) / 100;

/**
 * PLANS-CONFORMES-2 — CHAMBRE ACCESSIBLE, variante ÉCONOME : le plan désigne ses logements accessibles (CCH R.162-4 :
 * au moins 20 % et au moins un des logements du rez-de-chaussée, ou de tous si l'ascenseur est exigé — au-delà de R+2) et,
 * dans ceux-là seulement, élargit la chambre principale (côté cage, près de l'entrée) à 3,00 m d'axe en axe, soit
 * 2,85 × 4,20 m au nu intérieur (≥ 2,80 × 4,10 m : lit de 1,40 × 1,90 m, passages et cercle de 1,50 m, arrêté du
 * 24/12/2015 art. 13 et annexe 2). Les autres chambres de ces logements se partagent le reste de la largeur : la largeur
 * du logement, la trame des cages et les façades ne bougent pas (surfaces et chiffrage inchangés).
 * PMR-OUVERTURE-1 (26/12/2026) : ALLUMÉ par défaut (`VARIANTE_CHAMBRE_ACCESSIBLE` = "econome", avant "aucune") pour ouvrir
 * M10 / M19 : titres « accessible PMR » et chambres des logements désignés ; surfaces et chiffrage d'Ascain inchangés.
 */
export type VarianteChambreAccessible = "aucune" | "econome";
export const VARIANTE_CHAMBRE_ACCESSIBLE: VarianteChambreAccessible = "econome";
export const CHAMBRE_ACCESSIBLE_AXE_M = 3;
export const PART_LOGEMENTS_ACCESSIBLES = 0.2;
/** Au-delà de deux étages de logements au-dessus du rez-de-chaussée, l'ascenseur est exigé (CCH R.162-3). */
const ETAGES_SANS_ASCENSEUR_MAX = 2;
/** Deux logements traversants par palier (un de chaque côté de la cage). */
const MAX_PAR_PALIER = 2;

export type PointMesure = "egout" | "faitage" | "acrotere";

export interface ReglesPlanPropose {
  readonly hauteur_max_m?: number | null;
  readonly point_mesure?: PointMesure | null;
  readonly niveaux_max?: number | null;
  /** En % de la surface de la parcelle (40 = 40 %). */
  readonly emprise_sol_max_pct?: number | null;
  readonly recul_voie_m?: number | null;
  readonly recul_limites_m?: number | null;
  readonly pleine_terre_min_pct?: number | null;
  readonly mixite_sociale_pct?: number | null;
}

export interface ProgrammePlanPropose {
  readonly nb_logements?: number | null;
  readonly typologies?: Partial<Record<Typo, number>> | null;
  /** Nombre de niveaux voulu (R+1 = 2). */
  readonly niveaux?: number | null;
  readonly nb_lls?: number | null;
  /**
   * MAQUETTE-PROGRAMME-1 : surface habitable VENDUE du programme (M06), transmise par M07 derrière
   * COPILOT_MAQUETTE_AU_PROGRAMME. Présente : la maquette est dessinée pour elle (mode « au programme »). Absente : dessin d'avant.
   */
  readonly shab_cible_m2?: number | null;
}

export interface EntreePlanPropose {
  /** Parcelle ou assiette : GeoJSON (Feature, Polygon, MultiPolygon en degrés WGS84), ou contour en mètres. */
  readonly parcelle?: unknown;
  readonly contour_m?: readonly Pt[];
  readonly titre?: string;
  readonly regles: ReglesPlanPropose;
  readonly programme: ProgrammePlanPropose;
  /** PLANS-CONFORMES-2 : variantes (par défaut : VARIANTE_ESCALIER, VARIANTE_CHAMBRE_ACCESSIBLE ; PMR-OUVERTURE-1 : chambre « econome » allumée, escalier « droit »). */
  readonly variantes?: { readonly escalier?: VarianteEscalier; readonly chambre_accessible?: VarianteChambreAccessible };
}

export interface LogementPropose {
  readonly id: string;
  readonly typologie: Typo;
  readonly niveau: number;
  readonly plot: number;
  readonly lls: boolean;
  readonly traversant: boolean;
  /** Surface mesurée sur le dessin (pièces, au nu intérieur approché). */
  readonly surface_m2: number;
  /** PLANS-CONFORMES-2 (variante chambre accessible) : logement désigné accessible. Absent sinon. */
  readonly accessible?: true;
}

export interface BilanPlanPropose {
  readonly surface_parcelle_m2: number;
  readonly niveaux: number;
  readonly hauteur_egout_m: number;
  readonly plots: number;
  readonly emprise_m2: number;
  readonly emprise_pct: number;
  readonly emprise_max_pct: number | null;
  readonly libre_pct: number;
  readonly pleine_terre_min_pct: number | null;
  readonly recul_applique_m: number;
  readonly recul_min_mesure_m: number;
  readonly logements_demandes: number;
  readonly logements_places: number;
  readonly lls: number;
  /**
   * Surface habitable (SHAB) : somme des pièces des logements au nu intérieur des murs — entrée, dégagement, cuisine et
   * salle d'eau comprises, SANS hall ni palier communs. C'est le « m² habitables » de la maquette (modele.surfaceHabitable).
   */
  readonly shab_m2: number;
  /** Halls et paliers communs (cage d'escalier), au nu intérieur des murs : hors SHAB. */
  readonly parties_communes_m2: number;
  /** Plateaux sans logement (côté de cage non affecté) : hors SHAB. */
  readonly plateaux_libres_m2: number;
  /** Toutes les pièces dessinées = SHAB + parties communes + plateaux libres. */
  readonly surface_pieces_m2: number;
  /**
   * Surface de plancher APPROCHÉE : nu intérieur des façades de chaque niveau, trémies d'escalier déduites ; murs de
   * refend et cloisons compris ; AVANT les autres déductions du code de l'urbanisme (art. R.111-22, dont 10 % des
   * surfaces de logement desservies par des parties communes intérieures) — indicative.
   */
  readonly sdp_approchee_m2: number;
  /** Hauteur d'étage de référence retenue (m). */
  readonly hauteur_etage_m: number;
  /** PLANS-CONFORMES-2 (variante chambre accessible) : logements désignés accessibles. Absent sinon. */
  readonly logements_accessibles?: readonly string[];
  /**
   * MAQUETTE-PROGRAMME-1 (mode « au programme » seulement ; absent sinon) : SHAB du programme pour les logements placés
   * (m², arrondie) et écart de la maquette en % (signé, 1 décimale).
   */
  readonly shab_programme_m2?: number;
  readonly ecart_programme_pct?: number;
}

export type ResultatPlanPropose =
  | {
    readonly ok: true;
    /** Plan au format mimmoza.plan-reconnu/1 (origine « proposition-mimmoza »). */
    readonly plan: Record<string, unknown>;
    readonly maquette: Maquette;
    readonly logements: readonly LogementPropose[];
    readonly bilan: BilanPlanPropose;
    readonly constats: readonly string[];
    readonly mention: string;
  }
  | { readonly ok: false; readonly erreur: string; readonly constats: readonly string[] };

const fin = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const r2 = (v: number): number => Math.round(v * 100) / 100;
const r3 = (v: number): number => Math.round(v * 1000) / 1000;
const fr = (v: number, d = 1): string => v.toFixed(d).replace(".", ",").replace(/,0+$/, "");

// ───────────────────────── Niveaux ─────────────────────────

/** Niveaux permis par la hauteur (R+1 = 2), et la phrase qui le dit. */
export function niveauxDepuisHauteur(h: number, point: PointMesure | null | undefined): { niveaux: number; phrase: string } {
  const p = point ?? null;
  const utile = p === "faitage" ? h - COMBLE_FAITAGE_M : p === "acrotere" ? h - ACROTERE_M : h;
  const n = Math.max(1, Math.floor((utile + 1e-6) / HAUTEUR_ETAGE_REFERENCE_M));
  const mesure = p === "faitage" ? `au faîtage (${fr(COMBLE_FAITAGE_M)} m de comble déduits, combles non chiffrés)` : p === "acrotere" ? `à l'acrotère (${fr(ACROTERE_M)} m déduit)` : p === "egout" ? "à l'égout" : "point de mesure non précisé : lu comme à l'égout (le plus restrictif)";
  return { niveaux: n, phrase: `${fr(h)} m ${mesure} → ${n} niveau${n > 1 ? "x" : ""} de ${fr(HAUTEUR_ETAGE_REFERENCE_M, 2)} m (${n === 1 ? "RDC" : `R+${n - 1}`}).` };
}

/**
 * Nombre minimal de LLS imposé par une part de mixité sociale : ARRONDI À L'ENTIER SUPÉRIEUR (PLU d'Ascain, art. UC 2 :
 * 60 % de 12 = 7,2 → 8). Tolérance flottante : une part qui tombe juste (60 % de 10 = 6) reste 6, jamais 7.
 */
export function llsMinimumMixite(nbLogements: number, partPct: number): number {
  if (!(nbLogements > 0) || !(partPct > 0)) return 0;
  const exact = (nbLogements * partPct) / 100;
  const proche = Math.round(exact);
  return Math.min(nbLogements, Math.abs(exact - proche) < 1e-9 * Math.max(1, exact) ? proche : Math.ceil(exact));
}

// ───────────────────────── Programme ─────────────────────────

/** Liste des typologies, la plus grande d'abord. Sans détail : 25 % T2, 50 % T3, 25 % T4 (dit). */
export function listeTypologies(p: ProgrammePlanPropose, constats: string[]): Typo[] {
  const t = p.typologies ?? {};
  const detail = TYPOS.flatMap((k) => Array.from({ length: Math.max(0, Math.round(fin(t[k]) ? t[k]! : 0)) }, () => k));
  const n = fin(p.nb_logements) && p.nb_logements > 0 ? Math.round(p.nb_logements) : detail.length;
  if (!n) return [];
  let liste = detail;
  if (detail.length !== n) {
    if (detail.length) constats.push(`Typologies (${detail.length}) et nombre de logements (${n}) ne concordent pas : le nombre de logements est retenu, la répartition complétée en T3.`);
    else constats.push("Typologies non précisées : répartition supposée 25 % T2, 50 % T3, 25 % T4.");
    if (detail.length > n) liste = detail.slice(0, n);
    else if (detail.length) liste = [...detail, ...Array.from({ length: n - detail.length }, () => "T3" as Typo)];
    else {
      const t2 = Math.round(n * 0.25);
      const t4 = Math.round(n * 0.25);
      liste = [...Array<Typo>(t4).fill("T4"), ...Array<Typo>(Math.max(0, n - t2 - t4)).fill("T3"), ...Array<Typo>(t2).fill("T2")];
    }
  }
  return [...liste].sort((a, b) => SURFACE_CIBLE[b] - SURFACE_CIBLE[a]);
}

// ───────────────────────── Géométrie locale ─────────────────────────

interface Slot { typo: Typo; idx: number }

interface PlotPlan {
  wA: number;
  wB: number;
  /** Par niveau : logements du côté A et du côté B. */
  cotes: { A: Slot[]; B: Slot[] }[];
}

/** Largeur d'un logement traversant (12 m de profondeur) : séjour, chambres côte à côte, surface visée. */
const largeurMin = (t: Typo): number => Math.max(SEJOUR_MIN_M + 0.5, LARGEUR_CHAMBRE_TRAVERSANT_M * CHAMBRES[t], SURFACE_CIBLE[t] / PROFONDEUR_PLOT_M);

/** Logement d'un côté de cage (traversant). Largeur nécessaire. */
function largeurCote(slots: readonly Slot[]): number {
  return slots.reduce((m, s) => Math.max(m, largeurMin(s.typo)), 0);
}

/** Répartit les logements (la plus grande typologie d'abord) par niveau, par plot, par côté de cage. */
function repartir(typos: readonly Typo[], niveaux: number): PlotPlan[] {
  const parNiveau: { typo: Typo; idx: number }[][] = Array.from({ length: niveaux }, () => []);
  typos.forEach((typo, idx) => parNiveau[idx % niveaux].push({ typo, idx }));
  const maxNiv = Math.max(...parNiveau.map((l) => l.length));
  const nPlots = Math.max(1, Math.ceil(maxNiv / MAX_PAR_PALIER));
  const plots: PlotPlan[] = Array.from({ length: nPlots }, () => ({ wA: 0, wB: 0, cotes: Array.from({ length: niveaux }, () => ({ A: [], B: [] })) }));
  parNiveau.forEach((liste, niv) => {
    const parPlot: { typo: Typo; idx: number }[][] = Array.from({ length: nPlots }, () => []);
    liste.forEach((l, k) => parPlot[k % nPlots].push(l));
    parPlot.forEach((l, j) => {
      const c = plots[j].cotes[niv];
      // 1 : A traversant ; 2 : A et B traversants (deux logements par palier au plus).
      if (l[0]) c.A.push(l[0]);
      if (l[1]) c.B.push(l[1]);
    });
  });
  for (const p of plots) {
    p.wA = Math.max(SEJOUR_MIN_M + 0.5, ...p.cotes.map((c) => largeurCote(c.A)));
    p.wB = Math.max(SEJOUR_MIN_M + 0.5, ...p.cotes.map((c) => largeurCote(c.B)));
    p.wA = Math.ceil(p.wA * 10) / 10;
    p.wB = Math.ceil(p.wB * 10) / 10;
  }
  return plots;
}

const longueurPlot = (p: PlotPlan): number => p.wA + LARGEUR_CAGE_M + p.wB;

// ───────────────────────── MAQUETTE-PROGRAMME-1 : maquette au programme ─────────────────────────
/**
 * Décision D-BU2-2 d'Albé (28/12/2026) : « la maquette est dessinée pour la surface vendue ». Mode actif SEULEMENT si le
 * programme porte `shab_cible_m2` (M07 le transmet derrière COPILOT_MAQUETTE_AU_PROGRAMME) ; sinon `repartir` d'avant.
 * Cause des +111 m² d'Ascain (855 dessinés pour 744 vendus) corrigée ici :
 *   · largeur d'un logement = la plus grande de son côté de cage sur TOUS les niveaux : un T3 posé sur un T4 avait la
 *     largeur du T4 (B11 : 95,7 m²), un T2 sur un T3 celle du T3 (B12 : 63,1 m²) → les logements sont groupés par
 *     COLONNE (même côté de cage, du RDC au dernier niveau), la plus grande typologie d'abord : les colonnes mêlées sont
 *     réduites au minimum ;
 *   · chambres côte à côte de 2,90 m d'axe : T4 de 8,70 m (95,3 m² pour 82 visés) → 2,50 m d'axe au moins
 *     (LARGEUR_CHAMBRE_PROGRAMME_M, nu ≥ 2,30 × 4,20 m ≈ 9,7 m², [H]) ; chambre accessible inchangée (3,00 m) ;
 *   · surfaces visées 45 / 65 / 82 m² (64,25 m² en moyenne pour 25 / 50 / 25 %) alors que le programme vend 62 m² en
 *     moyenne → cibles ramenées proportionnellement à la SHAB du programme ;
 *   · largeurs : un seul facteur λ appliqué aux largeurs visées, borné par les minimums, cherché par dichotomie pour que
 *     la SHAB dessinée = SHAB du programme (surface d'un logement affine en sa largeur : mesurée sur le dessin).
 * L'écart restant est écrit dans les constats (« maquette : X m² habitables pour Y m² au programme, écart Z % »).
 */
export const LARGEUR_CHAMBRE_PROGRAMME_M = 2.5;
export const TOLERANCE_SHAB_PROGRAMME = 0.03;
const LAMBDA_MAX_PROGRAMME = 1.5;

const surfacesAffines = new Map<Typo, { a: number; b: number }>();
/** Surface (au nu intérieur) d'un logement de largeur w = a + b·w : mesurée sur le dessin à 6 et 7 m (exactement affine). */
function surfaceAffine(t: Typo): { a: number; b: number } {
  const deja = surfacesAffines.get(t);
  if (deja) return deja;
  const s = (w: number): number => {
    const d: Dessin = { murs: [], ouvertures: [], pieces: [] };
    dessinerLogement(d, "x", "x", t, w, PROFONDEUR_PLOT_M, (u, v) => [u, v], "c", "f", "r", "p");
    return d.pieces.reduce((acc, pc) => acc + aire(pc.contour), 0);
  };
  const s6 = s(6), s7 = s(7);
  const r = { a: s6 - 6 * (s7 - s6), b: s7 - s6 };
  surfacesAffines.set(t, r);
  return r;
}
const surfaceLogement = (t: Typo, w: number): number => { const f = surfaceAffine(t); return f.a + f.b * w; };

/** Largeur minimale (axe) d'un logement au programme : séjour, chambres de 2,50 m, chambre accessible de 3,00 m. */
function largeurMinProgramme(t: Typo, accessible: boolean): number {
  const ch = CHAMBRES[t];
  const chambres = !ch ? 0 : accessible && ch >= 2 ? CHAMBRE_ACCESSIBLE_AXE_M + (ch - 1) * LARGEUR_CHAMBRE_PROGRAMME_M : ch * LARGEUR_CHAMBRE_PROGRAMME_M;
  return Math.ceil(Math.max(SEJOUR_MIN_M + 0.5, chambres) * 10 - 1e-9) / 10;
}

/** SHAB visée par typologie : repères SURFACE_CIBLE ramenés à la SHAB du programme (même répartition). */
export function ciblesProgramme(demandes: readonly Typo[], shabCible: number): Record<Typo, number> {
  const somme = demandes.reduce((s, t) => s + SURFACE_CIBLE[t], 0);
  const k = somme > 0 ? shabCible / somme : 1;
  return Object.fromEntries(TYPOS.map((t) => [t, SURFACE_CIBLE[t] * k])) as Record<Typo, number>;
}

/**
 * Logements désignés accessibles (PLANS-CONFORMES-2, variante « économe ») : ≥ 20 % et au moins un des logements
 * concernés (rez-de-chaussée sans ascenseur exigé, tous sinon), répartis d'un bâtiment à l'autre, les studios en dernier.
 */
function designerAccessibles(plots: readonly PlotPlan[], niveauxUtiles: number): Set<number> {
  const accIdx = new Set<number>();
  const tous = niveauxUtiles - 1 > ETAGES_SANS_ASCENSEUR_MAX;
  const concernes: { idx: number; typo: Typo; niv: number; r: number; j: number }[] = [];
  plots.forEach((p, j) => p.cotes.forEach((c, niv) => {
    if (niv >= niveauxUtiles || (!tous && niv > 0)) return;
    [...c.A, ...c.B].forEach((s, r) => concernes.push({ idx: s.idx, typo: s.typo, niv, r, j }));
  }));
  concernes.sort((a, b) => Number(a.typo === "T1") - Number(b.typo === "T1") || a.niv - b.niv || a.r - b.r || a.j - b.j);
  const n = concernes.length ? Math.max(1, Math.ceil(concernes.length * PART_LOGEMENTS_ACCESSIBLES - 1e-9)) : 0;
  for (const c of concernes.slice(0, n)) accIdx.add(c.idx);
  return accIdx;
}

/**
 * Répartition « au programme » : colonnes (côté de cage × niveaux) remplies la plus grande typologie d'abord ; plot j =
 * colonne j (côté A) + colonne 2P−1−j (côté B), longueurs équilibrées ; dans une colonne mêlée, l'ordre des niveaux qui
 * demande la largeur minimale la plus faible (logement accessible au RDC) ; largeurs par dichotomie sur λ. Pur.
 */
function repartirProgramme(typos: readonly Typo[], niveaux: number, cibles: Readonly<Record<Typo, number>>, econome: boolean): PlotPlan[] {
  const maxNiv = Math.ceil(typos.length / niveaux);
  const nPlots = Math.max(1, Math.ceil(maxNiv / MAX_PAR_PALIER));
  const C = 2 * nPlots;
  const cols: Slot[][] = Array.from({ length: C }, () => []);
  typos.forEach((typo, idx) => cols[Math.floor(idx / niveaux)].push({ typo, idx }));
  const construire = (): PlotPlan[] => Array.from({ length: nPlots }, (_, j) => ({
    wA: 0, wB: 0,
    cotes: Array.from({ length: niveaux }, (_, niv) => ({ A: cols[j][niv] ? [cols[j][niv]] : [], B: cols[C - 1 - j][niv] ? [cols[C - 1 - j][niv]] : [] })),
  }));
  const minimums = (acc: ReadonlySet<number>): number[] => cols.map((c) => Math.max(SEJOUR_MIN_M + 0.5, ...c.map((s) => largeurMinProgramme(s.typo, acc.has(s.idx)))));
  const surfaceMin = (): number => {
    const acc = econome ? designerAccessibles(construire(), niveaux) : new Set<number>();
    const m = minimums(acc);
    return cols.reduce((s, c, i) => s + c.reduce((t, x) => t + surfaceLogement(x.typo, m[i]), 0), 0);
  };
  if (econome) {
    for (const c of cols) {
      if (new Set(c.map((s) => s.typo)).size < 2) continue;
      const avant = surfaceMin();
      c.reverse();
      if (!(surfaceMin() < avant - 1e-9)) c.reverse();
    }
  }
  const acc = econome ? designerAccessibles(construire(), niveaux) : new Set<number>();
  const mins = minimums(acc);
  const visee = cols.map((c) => (c.length ? c.reduce((s, x) => { const f = surfaceAffine(x.typo); return s + (cibles[x.typo] - f.a) / f.b; }, 0) / c.length : 0));
  const largeurs = (l: number): number[] => cols.map((_, i) => Math.max(mins[i], l * visee[i]));
  const total = (w: readonly number[]): number => cols.reduce((s, c, i) => s + c.reduce((t, x) => t + surfaceLogement(x.typo, w[i]), 0), 0);
  const objectif = typos.reduce((s, t) => s + cibles[t], 0);
  let lo = 0;
  let hi = LAMBDA_MAX_PROGRAMME;
  if (total(largeurs(lo)) >= objectif) hi = lo;
  else if (total(largeurs(hi)) <= objectif) lo = hi;
  else for (let k = 0; k < 50; k++) { const m = (lo + hi) / 2; if (total(largeurs(m)) < objectif) lo = m; else hi = m; }
  const w = largeurs(hi).map((x, i) => Math.max(mins[i], Math.round(x * 10) / 10));
  const plots = construire();
  plots.forEach((p, j) => { p.wA = w[j]; p.wB = w[C - 1 - j]; });
  return plots;
}

// ───────────────────────── Pose sur la parcelle ─────────────────────────

interface Pose { theta: number; tx: number; ty: number; origines: Pt[]; marge: number }

const rot = (p: Pt, th: number): Pt => [p[0] * Math.cos(th) - p[1] * Math.sin(th), p[0] * Math.sin(th) + p[1] * Math.cos(th)];

/** Rectangles extérieurs (nu extérieur des façades) des plots, dans le repère du groupe, selon une disposition en rangées. */
function dispositions(plots: readonly PlotPlan[]): Pt[][] {
  const res: Pt[][] = [];
  const n = plots.length;
  for (let parRang = n; parRang >= 1; parRang--) {
    const origines: Pt[] = [];
    let x = 0;
    let y = 0;
    plots.forEach((p, j) => {
      if (j > 0 && j % parRang === 0) { x = 0; y += PROFONDEUR_PLOT_M + EP_FACADE + ECART_PLOTS_M; }
      origines.push([x, y]);
      x += longueurPlot(p) + EP_FACADE + ECART_PLOTS_M;
    });
    res.push(origines);
  }
  return res;
}

function coinsExterieurs(o: Pt, p: PlotPlan): Pt[] {
  const h = EP_FACADE / 2;
  const L = longueurPlot(p);
  return [[o[0] - h, o[1] - h], [o[0] + L + h, o[1] - h], [o[0] + L + h, o[1] + PROFONDEUR_PLOT_M + h], [o[0] - h, o[1] + PROFONDEUR_PLOT_M + h]];
}

/**
 * Distance minimale (signée) d'un rectangle posé au contour : échantillons du pourtour + sommets du contour dedans.
 * PLANCHES-CPU-1 : `ds` = distanceSignee préparée sur `contour` (même valeur au bit près).
 */
function marge(rect: readonly Pt[], contour: readonly Pt[], ds: (x: number, y: number) => number): number {
  let m = Infinity;
  for (let i = 0; i < 4; i++) {
    const a = rect[i];
    const b = rect[(i + 1) % 4];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.max(1, Math.ceil(L / 0.75));
    for (let k = 0; k < n; k++) {
      const t = k / n;
      m = Math.min(m, ds(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t));
      if (m < -50) return m;
    }
  }
  // Un sommet de la parcelle dans le rectangle : rentrant (forme en L) — refus.
  for (const q of contour) if (dansPolygone(q[0], q[1], rect)) return -1;
  return m;
}

function chercherPose(plots: readonly PlotPlan[], contour: readonly Pt[], recul: number): Pose | null {
  const angles = new Set<number>();
  contour.forEach((a, i) => {
    const b = contour[(i + 1) % contour.length];
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 3) return;
    const th = Math.atan2(b[1] - a[1], b[0] - a[0]);
    for (const d of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) angles.add(Math.round(((th + d + 4 * Math.PI) % (2 * Math.PI)) * 1000) / 1000);
  });
  for (let k = 0; k < 12; k++) angles.add(Math.round(((k * Math.PI) / 6) * 1000) / 1000);
  const xs = contour.map((p) => p[0]);
  const ys = contour.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  // PLANCHES-CPU-1 : distance au contour préparée une fois (identique au bit près à distanceSignee).
  const ds = preparerDistanceSignee(contour);
  let meilleur: Pose | null = null;
  for (const origines of dispositions(plots)) {
    const rectsLocaux = plots.map((p, j) => coinsExterieurs(origines[j], p));
    const tous = rectsLocaux.flat();
    const cx = (Math.min(...tous.map((p) => p[0])) + Math.max(...tous.map((p) => p[0]))) / 2;
    const cy = (Math.min(...tous.map((p) => p[1])) + Math.max(...tous.map((p) => p[1]))) / 2;
    const centres = rectsLocaux.map((r) => r.map(([x, y]) => [x - cx, y - cy] as Pt));
    for (const th of angles) {
      const tournes = centres.map((r) => r.map((p) => rot(p, th)));
      const coinsX = tournes.flat().map((c) => c[0]), coinsY = tournes.flat().map((c) => c[1]), nCoins = coinsX.length;
      let premier = 0;
      // PLANCHES-CPU-1 (perf, résultat identique) : la même propriété (1-lipschitzienne) dans les DEUX directions. Chaque
      // case garde un MAJORANT de la distance des coins (valeur calculée, minimum partiel, ou voisin + 1 m) ; la case de
      // la colonne suivante, à 1 m, est au plus à ce majorant + 1 : s'il est déjà sous le recul (ou sous la meilleure
      // marge), elle échouerait au même test que ci-dessous, elle est rejetée sans calcul (marge 1e-7 pour les arrondis).
      // Seules des positions REJETÉES sont sautées : celles qui passent sont toutes évaluées, dans le même ordre.
      let haut: number[] = [];
      for (let tx = x0; tx <= x1; tx += 1) {
        // LIVRABLES-UX-1 (perf, résultat identique) : la distance signée au contour est 1-lipschitzienne. Un coin à la
        // distance d < recul l'est encore à moins de d + k après k pas de 1 m : ces positions échoueraient au même test,
        // elles sont sautées sans calcul (≈ 60 s → < 1 s sur l'unité foncière d'Ascain AI0001 + AI0002 du 15/12).
        let sauterJusqua = -Infinity;
        const courant: number[] = [];
        let j = -1;
        for (let ty = y0; ty <= y1; ty += 1) {
          j++;
          const borne = Math.min((haut[j] ?? Infinity) + 1, j > 0 ? courant[j - 1] + 1 : Infinity);
          courant[j] = borne;
          if (ty < sauterJusqua) continue;
          if (borne < recul - 1e-6 - 1e-7 || (meilleur && borne <= meilleur.marge + 1e-6 - 1e-7)) continue;
          // Coins d'abord (rapide), pourtour ensuite.
          // PLANCHES-CPU-1 : en commençant par le coin le plus proche du bord à la position précédente, et en s'arrêtant
          // dès que la position est perdue (sous le recul, ou sous la meilleure marge) : minimum partiel, donc plus
          // grand — le rejet est le même, le saut ci-dessous seulement plus court. Une position qui passe a toujours
          // ses 4 coins par bâtiment évalués : son minimum est exact (le minimum ne dépend pas de l'ordre).
          let coins = Infinity;
          for (let q = 0; q < nCoins; q++) {
            const i = (q + premier) % nCoins;
            const d = ds(coinsX[i] + tx, coinsY[i] + ty);
            coins = Math.min(coins, d);
            if (d < recul - 1e-6 || (meilleur && d <= meilleur.marge + 1e-6)) { premier = i; break; }
          }
          courant[j] = Math.min(borne, coins);
          if (coins < recul - 1e-6) {
            const pas = Math.ceil(recul - 1e-6 - coins - 1e-7) - 1; // k tel que coins + k + 1e-7 < recul - 1e-6
            if (pas >= 1) sauterJusqua = ty + pas + 0.5;
            continue;
          }
          if (meilleur && coins <= meilleur.marge + 1e-6) {
            // Même raisonnement : la meilleure marge ne fait que croître, ces positions resteraient sous elle.
            const pas = Math.ceil(meilleur.marge + 1e-6 - coins - 1e-7);
            if (pas >= 1) sauterJusqua = ty + pas - 0.5;
            continue;
          }
          let mg = Infinity;
          for (const r of tournes) mg = Math.min(mg, marge(r.map(([x, y]) => [x + tx, y + ty] as Pt), contour, ds));
          if (mg < recul - 1e-6) continue;
          if (!meilleur || mg > meilleur.marge + 1e-6) {
            meilleur = { theta: th, tx, ty, marge: mg, origines: origines.map(([x, y]) => [x - cx, y - cy] as Pt) };
          }
        }
        haut = courant;
      }
    }
  }
  // Toutes les dispositions (une rangée, deux…) sont essayées : la plus éloignée des limites est gardée.
  return meilleur;
}

// ───────────────────────── Dessin d'un plot ─────────────────────────

interface Dessin {
  murs: { id: string; a: Pt; b: Pt; ep: number; nature: "facade" | "refend" | "cloison" }[];
  ouvertures: { murId: string; centre: Pt; largeur: number; type: string; enFacade: boolean; allege?: number; hauteur?: number }[];
  pieces: { id: string; nom: string; contour: Pt[]; titre: string }[];
}

/** Rectangle d'une pièce au nu intérieur des murs : chaque bord est retiré de la demi-épaisseur du mur qui le borde. */
const rect = (x0: number, y0: number, x1: number, y1: number, r: { x0: number; x1: number; y0: number; y1: number }): Pt[] => {
  const [a, b] = x0 <= x1 ? [x0 + r.x0, x1 - r.x1] : [x1 + r.x1, x0 - r.x0];
  const [c, d] = y0 <= y1 ? [y0 + r.y0, y1 - r.y1] : [y1 + r.y1, y0 - r.y0];
  return [[a, c], [b, c], [b, d], [a, d]];
};

/**
 * Un logement TRAVERSANT dans son repère (u depuis le mur de cage vers le pignon, v depuis la façade avant vers la façade
 * arrière) : `vers` convertit (u, v) en coordonnées du plot. Rend les cloisons, portes, fenêtres et pièces.
 *
 *   v = 0      ┌──────────────── façade avant ────────────────┐
 *              │ Séjour (baie, fenêtre de pignon)              │
 *   v = J      │ - - - - - - - - - - - - - - -┌───────────────┤
 *              │ Cuisine (ouverte sur le séjour)│ Salle d'eau  │
 *   v = J + C  ├───────────────────────────────┴───────────────┤
 *   cage ▶ porte│ Entrée / dégagement (1,20 m)                 │
 *   v = N      ├──────────┬──────────┬────────────────────────┤
 *              │ Chambre 1│ Chambre 2│ …                       │
 *   v = prof   └──────────┴──── façade arrière ───────────────┘
 *
 * Le dégagement court le long des chambres sur toute la largeur : sa part du logement vaut ≈ 1,2 / 12 = 10 %, quelle que
 * soit la largeur. Studio (T1) : séjour, puis au fond une entrée (largeur ≈ 0,38 × w) et la salle d'eau.
 */
function dessinerLogement(
  d: Dessin, cle: string, titre: string, typo: Typo, w: number, prof: number,
  vers: (u: number, v: number) => Pt, murCage: string, murFacade: string, murFacadeArriere: string, murPignon: string,
  accessible = false,
): void {
  const ch = CHAMBRES[typo];
  const cl = (id: string, a: Pt, b: Pt) => d.murs.push({ id: `${cle}/${id}`, a, b, ep: EP_CLOISON, nature: "cloison" });
  // Demi-épaisseur du mur qui borde la pièce : cage (refend), pignon et façades, cloison sinon.
  const bord = (x: number, borne: number, ep: number): number => (Math.abs(x - borne) < 1e-9 ? ep / 2 : EP_CLOISON / 2);
  const piece = (id: string, nom: string, u0: number, v0: number, u1: number, v1: number) => {
    const r = { x0: bord(u0, 0, EP_REFEND), x1: bord(u1, w, EP_FACADE), y0: bord(v0, 0, EP_FACADE), y1: bord(v1, prof, EP_FACADE) };
    const p = rect(u0, v0, u1, v1, r).map(([u, v]) => vers(u, v));
    d.pieces.push({ id: `${cle}-${id}`, nom, contour: p, titre: `${nom} · ${titre}` });
  };
  const porte = (murId: string, u: number, v: number, l = 0.9) => d.ouvertures.push({ murId, centre: vers(u, v), largeur: l, type: "porte-interieure", enFacade: false });
  const fenetre = (murId: string, u: number, v: number, l: number, baie = false) =>
    d.ouvertures.push({ murId, centre: vers(u, v), largeur: l, type: baie ? "porte-fenetre" : "fenetre", enFacade: true, ...(baie ? {} : { allege: 1, hauteur: 1.25 }) });

  if (!ch) {
    // Studio : séjour sur toute la largeur, au fond l'entrée (porte de cage) et la salle d'eau (petite fenêtre).
    const F = prof - PROF_FOND_T1_M;
    const e = Math.max(1.4, Math.min(w - 1.8, 0.38 * w));
    cl("fond", vers(0, F), vers(w, F));
    cl("sde", vers(e, F), vers(e, prof));
    piece("sejour", "Séjour / cuisine", 0, 0, w, F);
    fenetre(murFacade, w / 2, 0, Math.min(2.4, w - 1), true);
    piece("entree", "Entrée", 0, F, e, prof);
    piece("sde", "Salle d'eau", e, F, w, prof);
    porte(`${cle}/fond`, e / 2, F, 0.8);
    porte(`${cle}/sde`, e, (F + prof) / 2, 0.8);
    porte(murCage, 0, (F + prof) / 2, 0.9);
    fenetre(murFacadeArriere, (e + w) / 2, prof, 0.6);
    return;
  }
  const J = PROF_SEJOUR_M;
  const C = J + PROF_COEUR_M;
  const N = C + PROF_DEGAGEMENT_M;
  const s0 = w - LARGEUR_SDE_M;
  // Séjour (façade avant) et cuisine ouverte : pas de cloison entre eux ; la salle d'eau est fermée.
  piece("sejour", "Séjour", 0, 0, w, J);
  fenetre(murFacade, w / 2, 0, Math.min(2.4, w - 1), true);
  fenetre(murPignon, w, J / 2, 1.2);
  piece("cuisine", "Cuisine", 0, J, s0, C);
  piece("sde", "Salle d'eau", s0, J, w, C);
  cl("sde-haut", vers(s0, J), vers(w, J));
  cl("sde", vers(s0, J), vers(s0, C));
  // Entrée / dégagement : porte de cage, portes de la cuisine, de la salle d'eau et des chambres.
  cl("coeur", vers(0, C), vers(w, C));
  cl("nuit", vers(0, N), vers(w, N));
  piece("degagement", ch > 1 ? "Entrée / dégagement" : "Entrée", 0, C, w, N);
  porte(murCage, 0, (C + N) / 2, 0.9);
  porte(`${cle}/coeur`, Math.max(0.6, Math.min(s0 / 2, s0 - 0.6)), C, 0.9);
  porte(`${cle}/coeur`, s0 + LARGEUR_SDE_M / 2, C, 0.8);
  // Chambres côte à côte, de même largeur ; PLANS-CONFORMES-2 (logement désigné accessible) : la chambre 1 (côté cage)
  // passe à CHAMBRE_ACCESSIBLE_AXE_M, les autres se partagent le reste (largeur du logement inchangée).
  const lc = w / ch;
  const larg = Array.from({ length: ch }, () => lc);
  if (accessible && ch >= 2 && lc < CHAMBRE_ACCESSIBLE_AXE_M) {
    larg[0] = CHAMBRE_ACCESSIBLE_AXE_M;
    for (let k = 1; k < ch; k++) larg[k] = (w - CHAMBRE_ACCESSIBLE_AXE_M) / (ch - 1);
  }
  let u1 = 0;
  for (let k = 0; k < ch; k++) {
    const u0 = u1;
    u1 = k === ch - 1 ? w : u0 + larg[k];
    piece(`ch${k + 1}`, ch > 1 ? `Chambre ${k + 1}` : "Chambre", u0, N, u1, prof);
    if (k < ch - 1) cl(`ch${k + 1}`, vers(u1, N), vers(u1, prof));
    fenetre(murFacadeArriere, (u0 + u1) / 2, prof, 1.2);
    porte(`${cle}/nuit`, Math.min(Math.max((u0 + u1) / 2, u0 + 0.5), u1 - 0.5), N, 0.8);
  }
}

/** Dessin d'un niveau d'un plot, dans le repère du plot (x le long du plot, y en profondeur ; façade avant y = 0). */
function dessinerNiveauPlot(p: PlotPlan, j: number, niv: number, nomsLogements: Map<number, string>, llsIdx: ReadonlySet<number>, accIdx: ReadonlySet<number> = new Set()): Dessin {
  const D = PROFONDEUR_PLOT_M;
  const L = longueurPlot(p);
  const xa = p.wA;
  const xb = p.wA + LARGEUR_CAGE_M;
  const k = `b${j + 1}n${niv}`;
  const d: Dessin = { murs: [], ouvertures: [], pieces: [] };
  const fAv = `${k}/fa-avant`;
  const fAr = `${k}/fa-arriere`;
  const fG = `${k}/fa-gauche`;
  const fD = `${k}/fa-droite`;
  d.murs.push(
    { id: fAv, a: [0, 0], b: [L, 0], ep: EP_FACADE, nature: "facade" },
    { id: fD, a: [L, 0], b: [L, D], ep: EP_FACADE, nature: "facade" },
    { id: fAr, a: [L, D], b: [0, D], ep: EP_FACADE, nature: "facade" },
    { id: fG, a: [0, D], b: [0, 0], ep: EP_FACADE, nature: "facade" },
    { id: `${k}/cage-a`, a: [xa, 0], b: [xa, D], ep: EP_REFEND, nature: "refend" },
    { id: `${k}/cage-b`, a: [xb, 0], b: [xb, D], ep: EP_REFEND, nature: "refend" },
  );
  // Cage : hall (RDC) ou palier, porte d'entrée en façade avant au rez.
  const lettre = String.fromCharCode(65 + j);
  // Partie commune (nommée « … commun ») : hors surface habitable (modele.ts, estPartieCommune).
  const rCage = { x0: EP_REFEND / 2, x1: EP_REFEND / 2, y0: EP_FACADE / 2, y1: EP_FACADE / 2 };
  d.pieces.push({ id: `${k}-cage`, nom: niv === 0 ? "Hall commun" : "Palier commun", contour: rect(xa, 0, xb, D, rCage), titre: `${niv === 0 ? "Hall d'entrée commun" : "Palier commun"} · bâtiment ${lettre}` });
  if (niv === 0) d.ouvertures.push({ murId: fAv, centre: [(xa + xb) / 2, 0], largeur: 1.4, type: "porte", enFacade: true });
  else d.ouvertures.push({ murId: fAv, centre: [(xa + xb) / 2, 0], largeur: 1.2, type: "fenetre", enFacade: true, allege: 1, hauteur: 1.25 });

  const cote = (slots: readonly Slot[], gauche: boolean) => {
    const w = gauche ? p.wA : p.wB;
    const xc = gauche ? xa : xb; // mur de cage
    const sens = gauche ? -1 : 1; // u croît vers le pignon
    const murCage = `${k}/cage-${gauche ? "a" : "b"}`;
    const murPignon = gauche ? fG : fD;
    if (!slots.length) {
      const r = { x0: EP_REFEND / 2, x1: EP_FACADE / 2, y0: EP_FACADE / 2, y1: EP_FACADE / 2 };
      const contour = rect(0, 0, w, D, r).map(([u, v]) => [r3(xc + sens * u), r3(v)] as Pt);
      d.pieces.push({ id: `${k}-${gauche ? "A" : "B"}-libre`, nom: "Plateau libre", contour, titre: `Plateau libre (non affecté) · bâtiment ${lettre}` });
      return;
    }
    for (const s of slots) {
      const nom = nomsLogements.get(s.idx)!;
      const acc = accIdx.has(s.idx);
      const titre = `${nom} (${s.typo}${llsIdx.has(s.idx) ? ", LLS" : ""}${acc ? ", accessible PMR" : ""})`;
      dessinerLogement(d, `${k}/${nom}`, titre, s.typo, w, D, (u, v) => [r3(xc + sens * u), r3(v)], murCage, fAv, fAr, murPignon, acc);
    }
  };
  const c = p.cotes[niv];
  cote(c.A, true);
  cote(c.B, false);
  return d;
}

// ───────────────────────── Entrée publique ─────────────────────────

function contourParcelle(e: EntreePlanPropose): Pt[] | null {
  if (e.contour_m) return lireContour(e.contour_m.map(([x, y]) => [x, y]));
  const g = contourDepuisGeoJSON(e.parcelle);
  return g ? g.contour : null;
}

/** Propose un plan indicatif sur la parcelle. Rien n'est inventé en silence : chaque hypothèse est dans `constats`. */
export function proposerPlan(e: EntreePlanPropose): ResultatPlanPropose {
  const constats: string[] = [];
  const contour = contourParcelle(e);
  if (!contour) return { ok: false, erreur: "parcelle illisible (contour GeoJSON ou en mètres attendu)", constats };
  const surface = Math.abs(surfacePolygone(contour));
  const R = e.regles;
  const P = e.programme;

  // Niveaux.
  let niveaux: number;
  if (fin(R.hauteur_max_m) && R.hauteur_max_m > 0) {
    const n = niveauxDepuisHauteur(R.hauteur_max_m, R.point_mesure);
    niveaux = n.niveaux;
    constats.push(`Hauteur : ${n.phrase}`);
  } else {
    niveaux = fin(P.niveaux) && P.niveaux >= 1 ? Math.round(P.niveaux) : 2;
    constats.push(`Hauteur maximale non lue : ${niveaux} niveau${niveaux > 1 ? "x" : ""} retenu${niveaux > 1 ? "s" : ""} (${fin(P.niveaux) ? "programme" : "hypothèse"}) — à vérifier.`);
  }
  if (fin(R.niveaux_max) && R.niveaux_max >= 1 && R.niveaux_max < niveaux) {
    niveaux = Math.round(R.niveaux_max);
    constats.push(`Nombre de niveaux plafonné par le PLU : ${niveaux}.`);
  }
  if (fin(P.niveaux) && P.niveaux >= 1 && P.niveaux < niveaux) {
    niveaux = Math.round(P.niveaux);
    constats.push(`Gabarit du programme retenu : ${niveaux} niveau${niveaux > 1 ? "x" : ""}.`);
  }

  // Reculs.
  const reculLim = fin(R.recul_limites_m) && R.recul_limites_m >= 0 ? R.recul_limites_m : null;
  const reculVoie = fin(R.recul_voie_m) && R.recul_voie_m >= 0 ? R.recul_voie_m : null;
  let recul = Math.max(reculLim ?? RECUL_DEFAUT_M, reculVoie ?? 0);
  if (reculLim === null) constats.push(`Recul aux limites non lu : ${fr(RECUL_DEFAUT_M)} m supposés.`);
  if (reculVoie !== null && reculLim !== null && reculVoie !== reculLim) constats.push(`Côté voie non identifié sur ce plan : le plus grand recul (${fr(recul)} m) est appliqué à toutes les limites.`);
  else constats.push(`Recul appliqué à toutes les limites : ${fr(recul)} m.`);
  recul = Math.max(0, recul);

  const empMax = fin(R.emprise_sol_max_pct) && R.emprise_sol_max_pct > 0 ? R.emprise_sol_max_pct : null;
  const ptMin = fin(R.pleine_terre_min_pct) && R.pleine_terre_min_pct > 0 ? R.pleine_terre_min_pct : null;
  if (empMax === null) constats.push("Emprise au sol maximale non lue : non contrôlée.");

  const demandes = listeTypologies(P, constats);
  if (!demandes.length) return { ok: false, erreur: "programme vide : nombre de logements ou typologies attendus", constats };

  // MAQUETTE-PROGRAMME-1 : SHAB du programme transmise (COPILOT_MAQUETTE_AU_PROGRAMME) → maquette au programme ; sinon null.
  const shabCible = fin(P.shab_cible_m2) && P.shab_cible_m2 > 0 ? P.shab_cible_m2 : null;
  const cibles = shabCible !== null ? ciblesProgramme(demandes, shabCible) : null;
  const econome = (e.variantes?.chambre_accessible ?? VARIANTE_CHAMBRE_ACCESSIBLE) === "econome";

  // Ajustement : on retire les plus petits logements tant que le programme ne tient pas.
  let typos = [...demandes];
  let plots: PlotPlan[] = [];
  let pose: Pose | null = null;
  let motif = "";
  while (typos.length) {
    plots = cibles ? repartirProgramme(typos, Math.min(niveaux, typos.length), cibles, econome) : repartir(typos, Math.min(niveaux, typos.length));
    const emprise = plots.reduce((s, p) => s + (longueurPlot(p) + EP_FACADE) * (PROFONDEUR_PLOT_M + EP_FACADE), 0);
    const pct = (emprise / surface) * 100;
    if (empMax !== null && pct > empMax + 1e-9) motif = `emprise ${fr(pct)} % > ${fr(empMax)} %`;
    else if (ptMin !== null && 100 - pct < ptMin - 1e-9) motif = `pleine terre possible ${fr(100 - pct)} % < ${fr(ptMin)} %`;
    else {
      pose = chercherPose(plots, contour, recul);
      if (pose) break;
      motif = `le${plots.length > 1 ? "s" : ""} bâtiment${plots.length > 1 ? "s" : ""} ne tien${plots.length > 1 ? "nent" : "t"} pas dans la parcelle avec ${fr(recul)} m de recul`;
    }
    typos = typos.slice(0, -1);
  }
  if (!pose) return { ok: false, erreur: `aucun logement ne tient sur la parcelle (${motif})`, constats };
  const niveauxUtiles = Math.min(niveaux, typos.length);
  if (typos.length < demandes.length) constats.push(`Programme réduit : ${typos.length} logements placés sur ${demandes.length} demandés (${motif} avec un de plus).`);

  // LLS : la part de mixité du PLU est un MINIMUM, arrondi à l'entier supérieur (60 % de 12 = 7,2 → 8) ; un nombre donné
  // par le programme est gardé s'il est au moins égal, relevé sinon (et c'est dit) ; répartis dans la liste.
  const llsDonnes = fin(P.nb_lls) && P.nb_lls >= 0 ? Math.round(P.nb_lls) : null;
  const pctMixite = fin(R.mixite_sociale_pct) && R.mixite_sociale_pct > 0 ? R.mixite_sociale_pct : null;
  const llsPlu = pctMixite !== null ? llsMinimumMixite(typos.length, pctMixite) : 0;
  const nLls = Math.min(typos.length, Math.max(llsDonnes ?? 0, llsPlu));
  if (pctMixite !== null) {
    const calcul = `${fr(pctMixite)} % de ${typos.length} = ${fr((typos.length * pctMixite) / 100, 2).replace(/(,\d)0$/, "$1")}, arrondi à l'entier supérieur : ${llsPlu}`;
    if (llsDonnes !== null && llsDonnes < llsPlu) constats.push(`Mixité sociale : ${llsDonnes} LLS au programme, sous le minimum du PLU (${calcul}) : ${nLls} LLS retenus.`);
    else constats.push(`Mixité sociale : minimum du PLU ${calcul}${llsDonnes !== null && llsDonnes > llsPlu ? ` ; ${llsDonnes} au programme, gardés` : ""}.`);
  }
  const llsIdx = new Set<number>(Array.from({ length: nLls }, (_, i) => Math.floor((i * typos.length) / nLls)));
  if (nLls) constats.push(`${nLls} ${nLls > 1 ? "logements locatifs sociaux (LLS) repérés" : "logement locatif social (LLS) repéré"} sur le plan, répartis dans les bâtiments.`);

  // Noms : bâtiment (lettre) + niveau + rang (« A01 », « A11 »…).
  const noms = new Map<number, string>();
  plots.forEach((p, j) => p.cotes.forEach((c, niv) => {
    [...c.A, ...c.B].forEach((s, r) => noms.set(s.idx, `${String.fromCharCode(65 + j)}${niv}${r + 1}`));
  }));

  // PLANS-CONFORMES-2 — logements accessibles (variante « économe ») : ≥ 20 % et au moins un des logements concernés
  // (rez-de-chaussée sans ascenseur exigé, tous sinon), répartis d'un bâtiment à l'autre (A01, B01, C01, A02…), les
  // studios en dernier (leur « chambre » est une partie de la pièce).
  const varEscalier: VarianteEscalier = e.variantes?.escalier ?? VARIANTE_ESCALIER;
  const varChambre: VarianteChambreAccessible = e.variantes?.chambre_accessible ?? VARIANTE_CHAMBRE_ACCESSIBLE;
  const demi = varEscalier === "demi_tournant";
  const accIdx = varChambre === "econome" ? designerAccessibles(plots, niveauxUtiles) : new Set<number>();

  // Dessin des niveaux, mis en place sur la parcelle.
  const th = pose.theta;
  const place = (o: Pt) => (q: Pt): Pt => { const g = rot([q[0] + o[0], q[1] + o[1]], th); return [r3(g[0] + pose!.tx), r3(g[1] + pose!.ty)]; };
  const niveauxPlan: Record<string, unknown>[] = [];
  const dalles: DalleMaquette[] = [];
  const escaliers: Escalier[] = [];
  const titres = new Map<string, string>();
  const logements: LogementPropose[] = [];
  let communs = 0;
  let libres = 0;
  let sdp = 0;
  for (let niv = 0; niv < niveauxUtiles; niv++) {
    const murs: Record<string, unknown>[] = [];
    const ouvertures: Record<string, unknown>[] = [];
    const pieces: Record<string, unknown>[] = [];
    const escaliersNiv: Record<string, unknown>[] = [];
    plots.forEach((p, j) => {
      const t = place(pose!.origines[j]);
      const d = dessinerNiveauPlot(p, j, niv, noms, llsIdx, accIdx);
      for (const m of d.murs) murs.push({ id: m.id, a: { x: t(m.a)[0], y: t(m.a)[1] }, b: { x: t(m.b)[0], y: t(m.b)[1] }, epaisseur: { valeur: m.ep, nature: "propose", source: MENTION_PROPOSITION }, nature: { valeur: m.nature, nature: "propose", source: "proposition Mimmoza" } });
      for (const o of d.ouvertures) {
        const c = t(o.centre);
        ouvertures.push({
          murId: o.murId, centre: { x: c[0], y: c[1] }, largeur: { valeur: o.largeur, nature: "propose", source: "proposition Mimmoza" },
          type: { valeur: o.type, nature: "propose", source: "proposition Mimmoza" }, enFacade: o.enFacade,
          ...(o.allege !== undefined ? { allege: { valeur: o.allege, nature: "propose", source: "proposition Mimmoza" } } : {}),
          ...(o.hauteur !== undefined ? { hauteur: { valeur: o.hauteur, nature: "propose", source: "proposition Mimmoza" } } : {}),
        });
      }
      for (const pc of d.pieces) {
        const poly = pc.contour.map(t);
        pieces.push({ id: pc.id, nom: { valeur: pc.nom, nature: "propose", source: "proposition Mimmoza" }, surface: { valeur: r2(aire(poly)), nature: "deduit", source: "mesurée sur la proposition" }, contour: poly.map(([x, y]) => ({ x, y })) });
        titres.set(`${niv}-${pc.id}`, pc.titre);
      }
      const L = longueurPlot(p);
      const h = EP_FACADE / 2;
      const coinsDalle: Pt[] = [[-h, -h], [L + h, -h], [L + h, PROFONDEUR_PLOT_M + h], [-h, PROFONDEUR_PLOT_M + h]];
      dalles.push({ niveau: niv, polygone_m: coinsDalle.map(t) });
      // Volée droite dans la cage, contre la façade arrière, qui monte vers l'avant (arrivée sur le palier).
      if (niv < niveauxUtiles - 1 && demi) {
        // PLANS-CONFORMES-2 : demi-tournant au fond de la cage, contre la façade arrière (nu intérieur). Première volée
        // (8 marches) côté bâtiment A de la cage, montant vers la façade arrière ; palier intermédiaire de 1,20 m ; seconde
        // volée (8 marches) côté B, redescendant vers l'avant jusqu'au palier d'étage. Placé directement dans la maquette
        // (tous les niveaux, rez compris) : le format plan-reconnu ne décrit pas un demi-tournant d'un seul tenant.
        const xc = p.wA + LARGEUR_CAGE_M / 2;
        const yFond = PROFONDEUR_PLOT_M - EP_FACADE / 2;
        const lx = LARGEUR_DEMI_TOURNANT_M / 2;
        const coins: Pt[] = [[xc - lx, yFond - LONGUEUR_DEMI_TOURNANT_M], [xc + lx, yFond - LONGUEUR_DEMI_TOURNANT_M], [xc + lx, yFond], [xc - lx, yFond]];
        const montee = rot([0, 1], th);
        escaliers.push({
          niveau: niv, polygone_m: coins.map(t), montee: [r3(montee[0]), r3(montee[1])], forme: "demi_tournant", tournant: "droite",
          largeur_m: LARGEUR_VOLEE_M, marches: MARCHES_ETAGE, palier_m: PALIER_INTERMEDIAIRE_M,
        });
      } else if (niv < niveauxUtiles - 1) {
        const xc = p.wA + LARGEUR_CAGE_M / 2;
        const marches = MARCHES_ETAGE;
        // ESCALIER-1 : 16 marches de 16,875 cm, giron 0,28 m (4,48 m) ; départ contre la façade arrière comme avant,
        // arrivée à 7,27 m de la façade avant (7,70 m avant) : palier d'arrivée de toute la largeur de la cage. Les
        // portes palières (6,55 à 7,45 m) longent désormais la trémie sur 0,18 m, côté passage latéral de 0,80 m.
        const long = LONGUEUR_VOLEE_M;
        const larg = LARGEUR_VOLEE_M;
        const y1 = PROFONDEUR_PLOT_M - 0.25;
        const montee = rot([0, -1], th);
        if (niv === 0) {
          const dep = t([xc, y1]);
          escaliersNiv.push({ id: `b${j + 1}/escalier`, forme: "droit", depart: { x: dep[0], y: dep[1] }, montee: { x: r3(montee[0]), y: r3(montee[1]) }, largeur: larg, longueur: long, marches });
        } else {
          const coins: Pt[] = [[xc - larg / 2, y1], [xc + larg / 2, y1], [xc + larg / 2, y1 - long], [xc - larg / 2, y1 - long]];
          const poly = coins.map(t);
          escaliers.push({ niveau: niv, polygone_m: poly, montee: [r3(montee[0]), r3(montee[1])], forme: "droit", largeur_m: larg, marches });
        }
      }
      // Parties communes, plateaux libres, surface de plancher approchée (nu intérieur des façades, trémie déduite).
      communs += d.pieces.filter((pc) => pc.id === `b${j + 1}n${niv}-cage`).reduce((acc, pc) => acc + aire(pc.contour), 0);
      libres += d.pieces.filter((pc) => pc.id.endsWith("-libre")).reduce((acc, pc) => acc + aire(pc.contour), 0);
      sdp += (L - EP_FACADE) * (PROFONDEUR_PLOT_M - EP_FACADE) - (niv > 0 ? (demi ? LARGEUR_DEMI_TOURNANT_M * LONGUEUR_DEMI_TOURNANT_M : LARGEUR_VOLEE_M * LONGUEUR_VOLEE_M) : 0);
      // Logements (surfaces mesurées).
      const c = p.cotes[niv];
      for (const s of [...c.A, ...c.B]) {
        const nom = noms.get(s.idx)!;
        const surf = d.pieces.filter((pc) => pc.id.startsWith(`b${j + 1}n${niv}/${nom}-`)).reduce((acc, pc) => acc + aire(pc.contour), 0);
        logements.push({ id: nom, typologie: s.typo, niveau: niv, plot: j, lls: llsIdx.has(s.idx), traversant: true, surface_m2: r2(surf), ...(accIdx.has(s.idx) ? { accessible: true as const } : {}) });
      }
    });
    niveauxPlan.push({
      id: `n${niv}`, index: { valeur: niv, nature: "propose", source: "proposition Mimmoza" },
      libelle: niv === 0 ? "Rez-de-chaussée" : `R+${niv}`,
      altitude: { valeur: r2(niv * HAUTEUR_ETAGE_REFERENCE_M), nature: "propose", source: `${fr(HAUTEUR_ETAGE_REFERENCE_M, 2)} m par étage (hauteur de référence validée)` },
      hauteurSousPlafond: { valeur: HSP_M, nature: "propose", source: "proposition Mimmoza" },
      hauteurEtage: { valeur: HAUTEUR_ETAGE_REFERENCE_M, nature: "propose", source: "proposition Mimmoza" },
      contourExterieur: null, murs, ouvertures, pieces, escaliers: escaliersNiv,
    });
  }

  const plan: Record<string, unknown> = {
    version: "mimmoza.plan-reconnu/1", statut: "exploitable", origine: ORIGINE_PROPOSITION, mention: MENTION_PROPOSITION,
    fichier: { nom: "proposition-mimmoza.json", format: "json" }, adresse: null,
    parcelle_m: contour.map(([x, y]) => ({ x, y })), niveaux: niveauxPlan,
  };
  const titre = (e.titre?.trim() || "Proposition indicative Mimmoza").slice(0, 110);
  const conv = maquetteDepuisPlanReconnu(plan, titre);
  if (!conv.ok) return { ok: false, erreur: `plan proposé non constructible : ${conv.erreur}`, constats };
  // Constats de lecture d'un plan dessiné (hauteur « non écrite », superposition) : sans objet pour une proposition.
  const constatsConv = conv.constats.filter((c) => !/non écrite sur le plan|superposés par le centre/.test(c));

  const emprise = dalles.filter((x) => x.niveau === 0).reduce((s, x) => s + aire(x.polygone_m), 0);
  const empPct = (emprise / surface) * 100;
  const shab = logements.reduce((s, l) => s + l.surface_m2, 0);
  // MAQUETTE-PROGRAMME-1 : écart de la maquette au programme (mode « au programme » seulement).
  const auProgramme = cibles ? (() => {
    const cible = typos.reduce((s, t) => s + cibles[t], 0);
    const ecart = Math.round(((shab - cible) / cible) * 1000) / 10;
    const parTypo = TYPOS.filter((t) => logements.some((l) => l.typologie === t)).map((t) => {
      const v = logements.filter((l) => l.typologie === t).map((l) => Math.round(l.surface_m2));
      const [a, b] = [Math.min(...v), Math.max(...v)];
      return `${v.length} ${t} de ${a === b ? fr(a, 0) : `${fr(a, 0)} à ${fr(b, 0)}`} m²`;
    }).join(", ");
    const hors = Math.abs(ecart) > TOLERANCE_SHAB_PROGRAMME * 100 + 1e-9;
    const phrase = `Maquette au programme : ${fr(shab, 0)} m² habitables pour ${fr(cible, 0)} m² au programme, écart ${ecart > 0 ? "+" : ""}${fr(ecart, 1)} % (tolérance ±${fr(TOLERANCE_SHAB_PROGRAMME * 100, 0)} %) ; ${parTypo}.`
      + (hors && ecart > 0 ? ` Écart restant au-delà de la tolérance : les largeurs minimales sont atteintes (séjour ${fr(SEJOUR_MIN_M + 0.5, 2)} m, chambres de ${fr(LARGEUR_CHAMBRE_PROGRAMME_M, 2)} m d'axe, chambre accessible de ${fr(CHAMBRE_ACCESSIBLE_AXE_M, 2)} m) et un logement prend la largeur de sa colonne de niveaux.` : "")
      + (hors && ecart < 0 ? ` Écart restant au-delà de la tolérance : largeurs plafonnées à ${fr(LAMBDA_MAX_PROGRAMME * 100, 0)} % des largeurs visées.` : "");
    return { cible: Math.round(cible), ecart, phrase };
  })() : null;
  const margeMin = pose.marge;
  const m0 = conv.maquette;
  const maquette: Maquette = {
    ...m0,
    titre,
    pieces: m0.pieces.map((p) => ({ ...p, titre: titres.get(p.id) ?? p.titre })),
    escaliers: [...m0.escaliers, ...escaliers],
    dalles,
    parcelle_m: contour,
    avertissementsSource: [MENTION_PROPOSITION],
  };
  constats.push(
    `${plots.length} bâtiment${plots.length > 1 ? "s" : ""} (plot${plots.length > 1 ? "s" : ""} de ${fr(PROFONDEUR_PLOT_M)} m de profondeur, cage d'escalier centrale), ${niveauxUtiles === 1 ? "RDC" : `R+${niveauxUtiles - 1}`}.`,
    `Emprise au sol ${fr(emprise, 0)} m² soit ${fr(empPct)} %${empMax !== null ? ` (maximum ${fr(empMax)} %)` : ""} ; reste ${fr(100 - empPct)} % non bâti${ptMin !== null ? ` pour ${fr(ptMin)} % de pleine terre exigés` : ""} : voirie, stationnement et cheminements ne sont pas dessinés et s'en déduisent.`,
    `Recul : ${fr(margeMin)} m au plus près des limites (${fr(recul)} m exigés).`,
    `${logements.length} logements : surface habitable ${fr(shab, 0)} m² (pièces des logements au nu intérieur des murs, entrées et dégagements compris), hors ${fr(communs, 0)} m² de halls et paliers communs${libres > 0.5 ? ` et ${fr(libres, 0)} m² de plateaux non affectés` : ""} ; surface de plancher approchée ${fr(sdp, 0)} m² (nu intérieur des façades, trémies déduites, avant les autres déductions réglementaires).`,
    `Hypothèses validées par Albé le 15/12/2026 : hauteur d'étage de référence ${fr(HAUTEUR_ETAGE_REFERENCE_M, 2)} m ; combles non chiffrés (ni surface ni logement).`,
    demi
      ? `Escalier commun : demi-tournant, deux volées de ${MARCHES_VOLEE_1} et ${MARCHES_VOLEE_2} marches de ${fr(HAUTEUR_MARCHE_M * 100, 1)} cm (≤ ${fr(CONTREMARCHE_MAX_M * 100, 0)} cm), giron ${fr(GIRON_ESCALIER_M * 100, 0)} cm (≥ 28 cm), ${fr(LARGEUR_VOLEE_M, 2)} m de large chacune (${fr(LARGEUR_VOLEE_M - 2 * MAIN_COURANTE_M, 2)} m entre mains courantes), jour de ${fr(JOUR_ESCALIER_M, 2)} m, palier intermédiaire de ${fr(PALIER_INTERMEDIAIRE_M, 2)} m ; bloc de ${fr(LARGEUR_DEMI_TOURNANT_M, 2)} × ${fr(LONGUEUR_DEMI_TOURNANT_M, 2)} m au fond de la cage, palier d'étage de toute la largeur devant ; Blondel 2h + g = ${fr(BLONDEL_M * 100, 2)} cm.`
      : `Escalier commun : volée droite de ${MARCHES_ETAGE} marches de ${fr(HAUTEUR_MARCHE_M * 100, 1)} cm (≤ ${fr(CONTREMARCHE_MAX_M * 100, 0)} cm), giron ${fr(GIRON_ESCALIER_M * 100, 0)} cm (≥ 28 cm), ${fr(LARGEUR_VOLEE_M, 2)} m de large (${fr(LARGEUR_VOLEE_M - 2 * MAIN_COURANTE_M, 2)} m entre mains courantes) ; Blondel 2h + g = ${fr(BLONDEL_M * 100, 2)} cm.`,
    ...(accIdx.size ? [`Logements accessibles (CCH R.162-4 : au moins 20 % et au moins un des logements ${niveauxUtiles - 1 > ETAGES_SANS_ASCENSEUR_MAX ? "desservis par l'ascenseur exigé" : "du rez-de-chaussée"}) : ${logements.filter((l) => l.accessible).map((l) => l.id).join(", ")} ; chambre principale de ${fr(CHAMBRE_ACCESSIBLE_AXE_M - 0.15, 2)} × ${fr(PROFONDEUR_PLOT_M - PROF_SEJOUR_M - PROF_COEUR_M - PROF_DEGAGEMENT_M - 0.2, 2)} m au moins (lit de 1,40 × 1,90 m, passages et cercle de 1,50 m : arrêté du 24/12/2015, art. 13) ; largeur des logements inchangée.`] : []),
    ...constatsConv,
    "Stationnement, locaux communs, accessibilité PMR détaillée et structure ne sont pas étudiés.",
    MENTION_PROPOSITION,
  );
  // MAQUETTE-PROGRAMME-1 : l'écart au programme en TÊTE des constats (lu par M08 « À savoir », la DPGF et la maquette).
  if (auProgramme) constats.unshift(auProgramme.phrase);
  return {
    ok: true, plan, maquette, logements, constats, mention: MENTION_PROPOSITION,
    bilan: {
      surface_parcelle_m2: Math.round(surface), niveaux: niveauxUtiles, hauteur_egout_m: r2(niveauxUtiles * HAUTEUR_ETAGE_REFERENCE_M), plots: plots.length,
      emprise_m2: Math.round(emprise), emprise_pct: r2(empPct), emprise_max_pct: empMax, libre_pct: r2(100 - empPct), pleine_terre_min_pct: ptMin,
      recul_applique_m: recul, recul_min_mesure_m: r2(margeMin), logements_demandes: demandes.length, logements_places: logements.length,
      lls: nLls, shab_m2: Math.round(shab), parties_communes_m2: Math.round(communs), plateaux_libres_m2: Math.round(libres),
      surface_pieces_m2: Math.round(shab + communs + libres), sdp_approchee_m2: Math.round(sdp), hauteur_etage_m: HAUTEUR_ETAGE_REFERENCE_M,
      ...(accIdx.size ? { logements_accessibles: logements.filter((l) => l.accessible).map((l) => l.id) } : {}),
      ...(auProgramme ? { shab_programme_m2: auProgramme.cible, ecart_programme_pct: auProgramme.ecart } : {}),
    },
  };
}
