// src/lib/maquette3d-bim/quantitatifMaquette.ts — MAQUETTE-BIM-1 (11/12/2026), MAQUETTE-BIM-2 (11/12/2026)
// =============================================================================
// QUANTITATIF DE LA MAQUETTE 3D « façon Bayut » (module PUR, sans three.js ni DOM, testé par Vitest).
//
//   quantifierMaquette(maquette, options) → postes : un poste = un ouvrage de DPGF sur un niveau (ou la toiture, le
//   logement, le jardin), avec son lot (contrat src/lib/bim/contratChiffrage.ts), sa quantité MESURÉE sur la maquette
//   (m², ml, unités), la règle de calcul DITE, ses hypothèses, et les objets de la scène qu'il concerne (« cibles »,
//   décrites par la marque userData.mz que la scène pose déjà pour l'export .glb : rôle, niveau, pièce, détail…).
//
// Clés d'ouvrage = identifiants de la grille de référence du Studio (grilleReferenceStudio.ts) : un poste dont aucun
// ouvrage de la grille ne convient garde `ouvrage: null` et sa raison (il sera « non chiffré », jamais à 0).
// Les règles de métré reprennent celles du quantitatif du Studio (BIM-01 : système de façade, faïence, faux plafonds,
// peinture, équipements par logement, toiture) ; les dimensions des ouvertures sont celles que la scène dessine.
// Aucune valeur n'est inventée : ce que la maquette ne montre pas est listé dans `nonQuantifie`.
// MAQUETTE-BIM-2 : chaque poste garde ses ÉLÉMENTS (morceau de mur, ouverture, pièce, meuble… avec sa part de la
// quantité) pour la fiche de l'objet cliqué ; fondations, terrassements, branchements, installation de chantier,
// isolation des combles et terrasse de plain-pied comptés avec les ouvrages et les règles du quantitatif du Studio
// (quantitatif/dessin.ts, site.ts) quand la quantité se déduit de la maquette (emprise, périmètre, surfaces).
// =============================================================================

import {
  aire, centre, dansPolygone, distance, estExterieure, estHumide, estPartieCommune, libelleCourtNiveau, troncons,
  type Maquette, type MeublePlace, type NatureMur, type PieceMaquette, type Pt, type Troncon,
} from "../maquette3d/modele.ts";
import { cadresToit, EXTERIEUR_DEFAUT, FACADES, type Orientation, type ReglagesExterieur } from "../maquette3d/exterieur.ts";
import { solParId, type Finitions } from "../maquette3d/finitions.ts";
import { CATALOGUE_INTEGRE, type ArticleCatalogue } from "../maquette3d/catalogue.ts";
import type { RoleExport } from "../maquette3d/rolesExport.ts";
import type { CodeLot, SourceQuantite, Unite } from "../bim/contratChiffrage.ts";
import { GRILLE_STUDIO } from "./grilleReferenceStudio.ts";

/** Description d'objets de la scène (lue sur userData.mz et ses parents). Tous les champs présents doivent correspondre. */
export interface CibleObjet {
  readonly roles: readonly RoleExport[];
  /** Absent : tout niveau (toiture, jardin : la scène ne leur donne pas de niveau). */
  readonly niveau?: number;
  /** La pièce de l'objet (sol, plafond) ou l'une des pièces qu'il borde (mur, plinthe). */
  readonly pieces?: readonly string[];
  readonly details?: readonly string[];
  readonly saufDetails?: readonly string[];
  readonly faces?: readonly Orientation[];
  /** Vrai : l'objet a un côté dehors (marque `face`) ; faux : intérieur. */
  readonly facade?: boolean;
  readonly meubles?: readonly string[];
  /** 0 = poste principal de l'objet (sa couleur en vue BIM) ; plus grand = poste secondaire, listé dans la fiche. */
  readonly rang: number;
}

/** Un élément de la maquette (morceau de mur, ouverture, pièce, meuble…) et sa part de la quantité d'un poste. */
export interface ElementPoste {
  /** Clé de l'élément, commune à tous les postes qu'il porte (« troncon:<niveau>:<x>,<y> », « piece:<id> »…). */
  readonly cle: string;
  readonly libelle: string;
  /** Part de la quantité du poste, dans son unité (la somme des éléments = quantité du poste). */
  readonly quantite: number;
  readonly niveau: number | null;
  /** Milieu du tronçon de mur dans le plan (m) : la scène pose le groupe du tronçon exactement à ce point. */
  readonly ancre?: Pt;
  readonly piece?: string;
  readonly meuble?: string;
  /** L'élément regroupe N objets identiques de la scène (ex. 2 pignons) : un objet = quantité / N. */
  readonly identiques?: number;
}

export interface PosteMaquette {
  /** `<lot>.<ouvrage ou clé>.<niveau|toit|logement|jardin>`, stable pour une même maquette. */
  readonly id: string;
  readonly lot: CodeLot;
  /** Identifiant d'ouvrage de la grille (clé de prix) ; null : aucun ouvrage de la grille ne convient. */
  readonly ouvrage: string | null;
  readonly designation: string;
  readonly unite: Unite;
  /** null : quantité non mesurable sur la maquette. */
  readonly quantite: number | null;
  readonly sourceQuantite: SourceQuantite;
  readonly regle: string;
  readonly hypotheses: readonly string[];
  readonly niveau: number | null;
  readonly cibles: readonly CibleObjet[];
  /** Pourquoi le poste ne peut pas être chiffré au barème (ouvrage absent de la grille…). */
  readonly raisonNonChiffre: string | null;
  /** Éléments de la maquette qui composent la quantité (fiche de l'objet cliqué). */
  readonly elements: readonly ElementPoste[];
}

export interface QuantitatifMaquette {
  readonly postes: readonly PosteMaquette[];
  readonly maison: boolean;
  /** COLLECTIF-1 : typologie constructive retenue pour le chiffrage (maison / collectif) et sa raison. */
  readonly typologie: TypologieConstructive;
  readonly logements: number;
  /** Emprise (m², pièces intérieures ou dalle du rez-de-chaussée) et périmètre des façades du rez (ml), à l'axe. */
  readonly empriseM2: number;
  readonly perimetreM: number;
  readonly hypotheses: readonly string[];
  /** Ouvrages qu'une opération comporte mais que la maquette ne montre pas : jamais comptés en silence. */
  readonly nonQuantifie: readonly { readonly lot: CodeLot; readonly objet: string; readonly raison: string }[];
}

export interface OptionsQuantitatif {
  readonly exterieur?: ReglagesExterieur | null;
  readonly finitions?: Finitions | null;
  /** Meubles posés (état courant de l'aménagement) ; défaut : ceux de la maquette. */
  readonly meubles?: readonly MeublePlace[] | null;
  readonly catalogue?: readonly ArticleCatalogue[] | null;
  /**
   * LOTS-TECHNIQUES-1 : nombre de logements connu de l'appelant (bilan de la proposition) ; défaut : compté sur la
   * maquette (compterLogements). Sert aux équipements par logement des lots 14 à 16.
   */
  readonly logements?: number | null;
  /**
   * ECART-COLLECTIF-1 : postes du collectif déjà présents dans la grille mais sans règle de métré (portes palières et de
   * hall, boîtes aux lettres, chape isophonique des étages, main courante et signalisation des escaliers communs,
   * garde-corps des baies en étage, ascenseur obligatoire sans gaine). Défaut : QUANTITATIF_COLLECTIF_COMPLET (éteint).
   * Sans effet sur une maison.
   */
  readonly collectifComplet?: boolean | null;
  /**
   * BAREME-UNIQUE-2 : collectif « au périmètre du barème » = collectif complet (ECART-COLLECTIF-1) + façades isolées sur
   * la hauteur d'étage (plancher compris) + garde-corps de trémie mesurés + un placard par chambre. Ouvrages et prix de
   * la grille seulement. Défaut : QUANTITATIF_BAREME_ALIGNE (éteint). Sans effet sur une maison.
   */
  readonly baremeAligne?: boolean | null;
  /**
   * BAREME-UNIQUE-3 (décision D-BU2-3) : volets d'un COLLECTIF quand l'appelant ne donne pas de réglages « Extérieur »
   * (`exterieur` absent : maquette proposée). dossierProposition passe « roulants » avec `baremeAligne`. Absent : défaut
   * des réglages (« aucun »), comme avant. Sans effet sur une maison ni quand `exterieur` est donné (choix de l'utilisateur).
   */
  readonly voletsParDefaut?: ReglagesExterieur["volets"] | null;
}

/**
 * ECART-COLLECTIF-1 (17/12/2026) — INTERRUPTEUR ÉTEINT. Éteint : quantitatif identique au centime (testé). Allumé :
 * postes du collectif ajoutés avec les ouvrages et les prix EXISTANTS de la grille (aucun prix nouveau). À allumer
 * seulement après décision d'Albé (docs/mon-petit-promoteur/ECART-COLLECTIF-1.md).
 */
export const QUANTITATIF_COLLECTIF_COMPLET = false;

/**
 * BAREME-UNIQUE-2 (26/12/2026) — INTERRUPTEUR ÉTEINT (constante du site et de mission-plans-v1 ; côté serveur,
 * mission-plans-v1 passe l'option quand COPILOT_BAREME_ALIGNE=actif). Éteint : quantitatif identique au centime (testé).
 */
export const QUANTITATIF_BAREME_ALIGNE = false;
/** BAREME-UNIQUE-2 : hypothèse dite sur chaque ligne ajoutée. */
/** BAREME-UNIQUE-3 : dit sur chaque volet ajouté par défaut. */
export const HYP_VOLETS_DEFAUT = "volets roulants inclus par défaut (collectif proposé, décision D-BU2-3), modifiables dans les réglages « Extérieur »";
export const HYP_BAREME_ALIGNE = "poste du collectif ajouté par BAREME-UNIQUE-2 (ouvrage et prix de la grille, règle de métré Mimmoza [H] à valider)";

// ───────────────────────── LOTS-TECHNIQUES-1 (17/12/2026) : logements de la maquette ─────────────────────────
// Avant : « une maquette = un logement » (constante 1) : sur la maquette proposée d'Ascain (12 logements), les lots 14 à
// 16 ne comptaient qu'un ensemble chacun (25 k€, 2,3 % du total). Les équipements par logement sont désormais comptés
// pour CHAQUE logement de la maquette, et les parties communes d'un bâtiment à plusieurs logements (colonnes,
// comptage, éclairage) au m² de surface de plancher, avec les ouvrages et les prix de la grille de référence.

export interface LogementMaquette {
  readonly cle: string;
  readonly libelle: string;
  readonly niveau: number;
  readonly pieces: readonly string[];
}

export interface LogementsMaquette {
  readonly nombre: number;
  /** Comment le nombre a été obtenu (dit dans les hypothèses des postes). */
  readonly regle: string;
  /** Logements repérés (vide quand le nombre est imposé ou supposé). */
  readonly liste: readonly LogementMaquette[];
}

/** Repère de logement dans l'identifiant d'une pièce de la maquette proposée : « 0-b1n0/A01-sejour » → « A01 ». */
const RE_ID_LOGEMENT = /\/([A-Za-z0-9]+)-[^/]+$/;

/**
 * Nombre de logements de la maquette. Ordre : nombre imposé par l'appelant ; logements repérés par l'identifiant des
 * pièces (maquette proposée par Mimmoza : « …/A01-sejour ») ; une cuisine = un logement quand il y en a plusieurs ;
 * sinon un seul logement (visite d'un logement, maison).
 */
export function compterLogements(m: Pick<Maquette, "pieces">, impose?: number | null): LogementsMaquette {
  if (typeof impose === "number" && Number.isFinite(impose) && impose >= 1) {
    const n = Math.round(impose);
    return { nombre: n, regle: `${n} logement${n > 1 ? "s" : ""} (nombre donné par le programme de la proposition)`, liste: [] };
  }
  const privees = m.pieces.filter((p) => !estExterieure(p) && !estPartieCommune(p));
  const parCle = new Map<string, { niveau: number; pieces: string[]; titre: string }>();
  for (const p of privees) {
    const k = RE_ID_LOGEMENT.exec(p.id)?.[1];
    if (!k) continue;
    const x = parCle.get(k) ?? { niveau: p.niveau, pieces: [], titre: p.titre };
    x.pieces.push(p.id);
    parCle.set(k, x);
  }
  if (parCle.size >= 2) {
    const liste = [...parCle.entries()].map(([cle, x]) => {
      const suite = x.titre.split(" · ")[1]?.trim();
      return { cle, libelle: `logement ${suite && suite.startsWith(cle) ? suite : cle}`, niveau: x.niveau, pieces: x.pieces };
    });
    return { nombre: liste.length, regle: `${liste.length} logements repérés sur la maquette (pièces regroupées par logement)`, liste };
  }
  const cuisines = privees.filter((p) => RE_CUISINE.test(texteP(p)));
  if (cuisines.length >= 2) {
    return {
      nombre: cuisines.length, regle: `${cuisines.length} logements supposés : une cuisine par logement`,
      liste: cuisines.map((p) => ({ cle: p.id, libelle: `logement de la pièce « ${p.titre} »`, niveau: p.niveau, pieces: [p.id] })),
    };
  }
  return { nombre: 1, regle: "La maquette d’une visite = un logement (équipements comptés par logement).", liste: [] };
}

// ───────────────────────── COLLECTIF-1 (17/12/2026) : maison ou collectif ─────────────────────────
// Avant : « collectif » seulement avec une gaine d'ascenseur ou plus de 3 niveaux. La maquette proposée d'Ascain
// (12 logements superposés, R+1, sans gaine) était chiffrée comme une maison : maçonnerie de blocs, escalier bois,
// branchements de maison, semelles de maison. Décision d'Albé (17/12, 18 h 30) : un programme est chiffré comme un
// COLLECTIF dès qu'il compte au moins 3 logements ET des logements superposés (au moins 2 niveaux portant des
// logements l'un au-dessus de l'autre). Sinon (maison, maisons en bande, visite d'un logement) : règle d'avant.

export interface TypologieConstructive {
  readonly typologie: "maison" | "collectif";
  /** Pourquoi (dite dans les hypothèses du quantitatif). */
  readonly raison: string;
  /** Règle qui a décidé : celle d'avant (gaine, plus de 3 niveaux), celle d'Albé (logements superposés) ou aucune. */
  readonly regle: "gaine-ou-niveaux" | "logements-superposes" | "maison";
  readonly logements: number;
  /** Niveaux portant au moins une pièce d'un logement repéré (vide : logements non repérés sur la maquette). */
  readonly niveauxLogements: readonly number[];
  readonly superposes: boolean;
}

/** Logements superposés à partir de ce nombre de logements (décision d'Albé du 17/12/2026). */
export const LOGEMENTS_MIN_COLLECTIF = 3;
/** Recouvrement en plan (m²) à partir duquel deux pièces de niveaux différents sont « l'une au-dessus de l'autre ». */
const RECOUVREMENT_MIN_M2 = 0.5;

type Boite = readonly [number, number, number, number];
const boite = (poly: readonly Pt[]): Boite => [
  Math.min(...poly.map((p) => p[0])), Math.min(...poly.map((p) => p[1])), Math.max(...poly.map((p) => p[0])), Math.max(...poly.map((p) => p[1])),
];
const recouvrement = (a: Boite, b: Boite): number =>
  Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));

/**
 * Typologie constructive de la maquette (fonction pure) : « collectif » si la maquette a une gaine ou plus de 3
 * niveaux (règle d'avant), ou si elle compte au moins 3 logements (compterLogements, nombre imposé compris) dont deux
 * au moins sont l'un au-dessus de l'autre : une pièce d'un logement recouvre en plan (≥ 0,5 m², rectangles
 * englobants) une pièce d'un AUTRE logement d'un niveau inférieur. Un duplex (un seul logement sur deux niveaux) ou
 * des maisons en bande (logements côte à côte) ne sont pas superposés. Logements non repérés sur la maquette (nombre
 * seulement imposé) : superposition non démontrée → règle d'avant.
 */
export function typologieConstructive(
  m: Pick<Maquette, "pieces" | "niveaux" | "gaines">, logementsImposes?: number | null,
): TypologieConstructive {
  const lg = compterLogements(m, logementsImposes);
  const liste = lg.liste.length ? lg.liste : compterLogements(m).liste;
  const parId = new Map(m.pieces.map((p) => [p.id, p]));
  const morceaux = liste.flatMap((x, i) => x.pieces.flatMap((id) => {
    const p = parId.get(id);
    return p ? [{ logement: i, niveau: p.niveau, b: boite(p.polygone_m) }] : [];
  }));
  const niveauxLogements = [...new Set(morceaux.map((x) => x.niveau))].sort((a, b) => a - b);
  const superposes = morceaux.some((a) => morceaux.some((b) =>
    b.logement !== a.logement && b.niveau > a.niveau && recouvrement(a.b, b.b) >= RECOUVREMENT_MIN_M2));
  const base = { logements: lg.nombre, niveauxLogements, superposes };
  if ((m.gaines ?? []).length || m.niveaux.length > 3) {
    return { ...base, typologie: "collectif", regle: "gaine-ou-niveaux",
      raison: (m.gaines ?? []).length ? "gaine d’ascenseur dessinée sur la maquette" : `${m.niveaux.length} niveaux (au-delà de R+2)` };
  }
  if (lg.nombre >= LOGEMENTS_MIN_COLLECTIF && superposes) {
    return { ...base, typologie: "collectif", regle: "logements-superposes",
      raison: `${lg.nombre} logements dont des logements superposés (niveaux ${niveauxLogements.map(libelleCourtNiveau).join(", ")}) : chiffré comme un collectif (règle Mimmoza : au moins ${LOGEMENTS_MIN_COLLECTIF} logements superposés)` };
  }
  return { ...base, typologie: "maison", regle: "maison",
    raison: lg.nombre >= LOGEMENTS_MIN_COLLECTIF
      ? `${lg.nombre} logements sans logement superposé à un autre${liste.length ? "" : " (logements non repérés sur la maquette)"} : chiffré comme des maisons`
      : `${lg.nombre} logement${lg.nombre > 1 ? "s" : ""} : chiffré comme une maison` };
}

// ───────────────────────── outils ─────────────────────────

const GRILLE = new Map(GRILLE_STUDIO.map((g) => [g.ouvrage, g]));
const r2 = (v: number): number => Math.round(v * 100 + (v >= 0 ? 1e-7 : -1e-7)) / 100;
const fr = (v: number, d = 2): string => String(Math.round(v * 10 ** d) / 10 ** d).replace(".", ",");

export const RE_SALLE_EAU = /bain|douche|salle d.?eau|\bsdb\b|\bsde\b/i;
export const RE_WC = /\bwc\b|toilette/i;
export const RE_CUISINE = /cuisine/i;
const texteP = (p: Pick<PieceMaquette, "fonction" | "titre">): string => `${p.fonction} ${p.titre}`;

function perimetre(poly: readonly Pt[]): number {
  let s = 0;
  for (let i = 0; i < poly.length; i++) s += distance(poly[i], poly[(i + 1) % poly.length]);
  return s;
}

/** Hauteurs (bas, haut) d'une ouverture, comme la scène les dessine (scene.ts, construireTroncon). */
export function hauteursOuverture(t: Pick<Troncon, "type" | "allege" | "hauteur">, H: number): { bas: number; haut: number } {
  if (t.type === "porte") return { bas: 0, haut: Math.min(H - 0.02, Math.max(1.9, t.hauteur ?? 2.1)) };
  const bas = t.type === "fenetre" ? Math.min(1.6, Math.max(0, t.allege ?? 0.9)) : 0;
  const haut = Math.min(H - 0.05, t.hauteur !== undefined ? bas + t.hauteur : 2.15);
  return { bas, haut: Math.max(bas, haut) };
}

/** Orientation du côté dehors d'un mur de façade (normale opposée aux pièces intérieures). */
export function faceDehors(t: Pick<Troncon, "a" | "b">, interieures: readonly PieceMaquette[]): Orientation {
  const L = distance(t.a, t.b) || 1;
  let nx = (t.b[1] - t.a[1]) / L;
  let ny = -(t.b[0] - t.a[0]) / L;
  const mx = (t.a[0] + t.b[0]) / 2;
  const my = (t.a[1] + t.b[1]) / 2;
  if (interieures.some((p) => dansPolygone(mx + nx * 0.3, my + ny * 0.3, p.polygone_m))) { nx = -nx; ny = -ny; }
  return Math.abs(nx) >= Math.abs(ny) ? (nx > 0 ? "E" : "O") : (ny > 0 ? "N" : "S");
}

/** ECART-COLLECTIF-1 : pièces de part et d'autre d'un tronçon (point à 0,30 m de son milieu, de chaque côté). */
export function piecesDesCotes(t: Pick<Troncon, "a" | "b">, pieces: readonly PieceMaquette[]): readonly [PieceMaquette | undefined, PieceMaquette | undefined] {
  const L = distance(t.a, t.b) || 1;
  const nx = -(t.b[1] - t.a[1]) / L;
  const ny = (t.b[0] - t.a[0]) / L;
  const mx = (t.a[0] + t.b[0]) / 2;
  const my = (t.a[1] + t.b[1]) / 2;
  const cote = (s: number) => pieces.find((p) => dansPolygone(mx + s * nx * 0.3, my + s * ny * 0.3, p.polygone_m));
  return [cote(1), cote(-1)];
}

/** Système de façade (règle du Studio, quantitatif/dessin.ts) selon le revêtement choisi dans « Extérieur ». */
export function systemeFacade(dessin: string, maison: boolean): { ouvrage: string; doublage: boolean; regle: string } {
  switch (dessin) {
    case "bardage": return { ouvrage: "ite-bardage", doublage: false, regle: "façade en bardage : isolation par l’extérieur sous bardage" };
    case "brique": return { ouvrage: "parement-brique", doublage: true, regle: "façade en brique : parement, isolation par l’intérieur" };
    case "pierre": return { ouvrage: "parement-pierre", doublage: true, regle: "façade en pierre : parement, isolation par l’intérieur" };
    case "beton": return { ouvrage: "lasure-beton", doublage: true, regle: "béton apparent : lasure, isolation par l’intérieur" };
    default: return maison
      ? { ouvrage: "ravalement-enduit", doublage: true, regle: "maison enduite : enduit monocouche, isolation par l’intérieur (usage courant, règle du Studio)" }
      : { ouvrage: "ite-enduit", doublage: false, regle: "collectif enduit : isolation par l’extérieur sous enduit (usage courant, règle du Studio)" };
  }
}

/** Ouvrage de menuiserie selon la teinte choisie dans « Extérieur » (la maquette ne dit pas la matière : DIT). */
export function ouvrageMenuiserie(id: string): { ouvrage: string; hypothese: string } {
  if (id === "bois") return { ouvrage: "fenetre-bois", hypothese: "menuiseries « Bois » : fenêtres bois supposées" };
  if (id === "blanc") return { ouvrage: "fenetre-pvc", hypothese: "menuiseries « Blanc » : fenêtres PVC supposées" };
  return { ouvrage: "fenetre-alu", hypothese: `menuiseries « ${id} » : fenêtres aluminium supposées` };
}

/** Revêtement de sol d'une pièce : finition choisie, sinon la règle d'affichage de la scène (typeSol). */
export function revetementSol(p: PieceMaquette, finitions: Finitions | null | undefined): { ouvrage: string | null; lot: CodeLot; cle: string; regle: string; raison: string | null } {
  const fin = solParId(finitions?.[p.id]?.sol);
  const choisi = !!fin;
  let dessin: string = fin?.dessin ?? "";
  if (!choisi) {
    const t = texteP(p);
    dessin = RE_SALLE_EAU.test(t) || RE_WC.test(t) || estHumide(p) || /s[ée]jour|salon|entr[ée]e|repas|d[ée]gagement|couloir/i.test(t) ? "carrelage" : "parquet";
  }
  const origine = choisi ? `finition « ${fin!.nom} » choisie` : "revêtement supposé d’après la fonction de la pièce (comme l’affiche la maquette)";
  switch (dessin) {
    case "parquet": return { ouvrage: "parquet-contrecolle", lot: "12", cle: "parquet-contrecolle", regle: origine, raison: null };
    case "carrelage": case "terre_cuite": return { ouvrage: "carrelage-sol", lot: "11", cle: "carrelage-sol", regle: origine, raison: null };
    case "marbre": return { ouvrage: null, lot: "11", cle: "sol-marbre", regle: origine, raison: "sol en marbre : aucun ouvrage de la grille Mimmoza (le carrelage grès n’en donne pas le prix)" };
    case "beton": return { ouvrage: null, lot: "11", cle: "sol-beton", regle: origine, raison: "sol béton (ciré) : aucun ouvrage de la grille Mimmoza" };
    case "moquette": return { ouvrage: null, lot: "12", cle: "sol-moquette", regle: origine, raison: "moquette : aucun ouvrage de la grille Mimmoza" };
    default: return { ouvrage: null, lot: "12", cle: `sol-${dessin || "inconnu"}`, regle: origine, raison: `revêtement « ${dessin} » : aucun ouvrage de la grille Mimmoza` };
  }
}

interface Brouillon {
  id: string; lot: CodeLot; ouvrage: string | null; designation: string; unite: Unite; quantite: number | null;
  sourceQuantite: SourceQuantite; regle: string; hypotheses: string[]; niveau: number | null; cibles: CibleObjet[]; raison: string | null;
  elements: Map<string, { -readonly [K in keyof ElementPoste]: ElementPoste[K] }>;
}

type ElementAjout = Omit<ElementPoste, "quantite" | "niveau">;
const cleP = (p: Pt): string => `${p[0].toFixed(2)},${p[1].toFixed(2)}`;

interface Ajout {
  readonly lot: CodeLot;
  readonly ouvrage: string | null;
  /** Clé du poste quand il n'y a pas d'ouvrage (« sol-marbre », « terrasse-rdc »…). */
  readonly cle?: string;
  readonly designation?: string;
  readonly unite: Unite;
  readonly quantite: number | null;
  readonly source?: SourceQuantite;
  readonly regle: string;
  readonly hypotheses?: readonly string[];
  readonly niveau: number | null;
  readonly portee?: "toit" | "logement" | "jardin";
  readonly cibles?: readonly CibleObjet[];
  readonly raison?: string | null;
  /** Élément de la maquette qui porte cette quantité (absent : « ensemble de la ligne »). */
  readonly element?: ElementAjout;
}

class Accumulateur {
  readonly postes = new Map<string, Brouillon>();
  ajouter(a: Ajout): void {
    const g = a.ouvrage ? GRILLE.get(a.ouvrage) : undefined;
    if (a.ouvrage && g && g.unite !== a.unite) throw new Error(`unité ${a.unite} ≠ grille ${g.unite} pour ${a.ouvrage}`);
    if (a.ouvrage && g && g.lot !== a.lot) throw new Error(`lot ${a.lot} ≠ grille ${g.lot} pour ${a.ouvrage}`);
    const suffixe = a.niveau !== null ? libelleCourtNiveau(a.niveau) : a.portee ?? "ensemble";
    const id = `${a.lot}.${a.ouvrage ?? a.cle ?? "x"}.${suffixe}`;
    const raison = a.raison ?? (a.ouvrage && !g ? `ouvrage « ${a.ouvrage} » absent de la grille Mimmoza` : null);
    let b = this.postes.get(id);
    if (!b) {
      b = {
        id, lot: a.lot, ouvrage: a.ouvrage, designation: a.designation ?? g?.designation ?? a.cle ?? a.ouvrage ?? "ouvrage", unite: a.unite,
        quantite: null, sourceQuantite: a.source ?? "mesure", regle: a.regle, hypotheses: [], niveau: a.niveau, cibles: [], raison, elements: new Map(),
      };
      this.postes.set(id, b);
    }
    if (a.quantite !== null) {
      b.quantite = (b.quantite ?? 0) + a.quantite;
      const el = a.element ?? { cle: "ensemble", libelle: "ensemble de la ligne" };
      const e = b.elements.get(el.cle);
      if (e) e.quantite += a.quantite;
      else b.elements.set(el.cle, { ...el, quantite: a.quantite, niveau: a.niveau });
    }
    if (a.source === "estime") b.sourceQuantite = "estime";
    for (const h of a.hypotheses ?? []) if (!b.hypotheses.includes(h)) b.hypotheses.push(h);
    for (const c of a.cibles ?? []) {
      const k = JSON.stringify(c);
      if (!b.cibles.some((x) => JSON.stringify(x) === k)) b.cibles.push(c);
    }
  }
  /** Ajoute des cibles à un poste existant (même clé que `ajouter`). */
  cibler(a: Omit<Ajout, "quantite"> & { cibles: readonly CibleObjet[] }): void {
    this.ajouter({ ...a, quantite: null });
  }
  fin(): PosteMaquette[] {
    return [...this.postes.values()]
      .map(({ elements, ...b }) => ({
        ...b, quantite: b.quantite === null ? null : r2(b.quantite), raisonNonChiffre: b.raison,
        elements: b.quantite === null ? [] : [...elements.values()].map((e) => ({ ...e, quantite: r2(e.quantite) })).filter((e) => e.quantite > 0),
      }))
      .filter((p) => p.quantite === null || p.quantite > 0 || p.raisonNonChiffre !== null)
      .sort((x, y) => x.lot.localeCompare(y.lot) || (x.niveau ?? 99) - (y.niveau ?? 99) || x.id.localeCompare(y.id));
  }
}

// ───────────────────────── quantitatif ─────────────────────────

export const HYPOTHESES_GENERALES: readonly string[] = [
  "Surfaces mesurées à l’axe des murs (contours des pièces de la maquette) : épaisseurs non déduites.",
  "Hauteur des murs = hauteur du niveau dans la maquette (2,50 m par défaut quand le fichier ne la donne pas).",
  "Ouvertures aux dimensions que dessine la maquette quand le plan ne les donne pas : fenêtre d’allège 0,90 m à 2,15 m, porte 2,10 m, baie du sol à 2,15 m.",
  "Règles de métré reprises du quantitatif du Studio (BIM-01) : système de façade, faïence, faux plafonds, peinture, équipements par logement, toiture.",
];

export function quantifierMaquette(m: Maquette, o: OptionsQuantitatif = {}): QuantitatifMaquette {
  const catalogue = new Map((o.catalogue ?? CATALOGUE_INTEGRE).map((a) => [a.id, a]));
  const meubles = o.meubles ?? m.meubles;
  const acc = new Accumulateur();
  const nonQ: { lot: CodeLot; objet: string; raison: string }[] = [];
  const hyp: string[] = [...HYPOTHESES_GENERALES];

  // COLLECTIF-1 : collectif aussi dès 3 logements superposés (décision d'Albé) ; maison : hypothèse d'avant inchangée.
  const typologie = typologieConstructive(m, o.logements);
  const maison = typologie.typologie === "maison";
  // BAREME-UNIQUE-3 : option absente, maison ou réglages donnés → réglages d'avant (R identique).
  const voletsDefaut = !maison && !o.exterieur && o.voletsParDefaut && o.voletsParDefaut !== EXTERIEUR_DEFAUT.volets ? o.voletsParDefaut : null;
  const R = voletsDefaut ? { ...EXTERIEUR_DEFAUT, volets: voletsDefaut } : o.exterieur ?? EXTERIEUR_DEFAUT;
  hyp.push(maison
    ? "Maison individuelle supposée (pas de gaine d’ascenseur, au plus R+2) : maçonnerie de blocs 20 cm, escalier bois."
    : "Logement collectif supposé : voiles béton armé, escalier béton.");
  if (typologie.regle === "logements-superposes") hyp.push(`Collectif : ${typologie.raison}.`);
  const lg = compterLogements(m, o.logements);
  const logements = lg.nombre;
  hyp.push(lg.regle);
  // ECART-COLLECTIF-1 : éteint (défaut) ou maison → aucun des blocs « complet » ci-dessous ne s'exécute.
  // BAREME-UNIQUE-2 : éteint (défaut) ou maison → `aligne` faux, rien ne change.
  const aligne = !maison && !!(o.baremeAligne ?? QUANTITATIF_BAREME_ALIGNE);
  const complet = !maison && (aligne || (o.collectifComplet ?? QUANTITATIF_COLLECTIF_COMPLET));
  const HYP_COMPLET = "poste du collectif ajouté par ECART-COLLECTIF-1 (ouvrage et prix de la grille, règle de métré Mimmoza à valider)";
  if (complet) hyp.push("Collectif complet (ECART-COLLECTIF-1) : portes palières et de hall, boîtes aux lettres, chape isophonique des étages, main courante et signalisation des escaliers communs, garde-corps des baies en étage, ascenseur obligatoire à partir de R+3.");
  if (voletsDefaut === "roulants") hyp.push("Volets roulants inclus par défaut : un par fenêtre ou baie de façade (modifiable dans les réglages « Extérieur »).");
  if (aligne) hyp.push("Collectif au périmètre du barème (BAREME-UNIQUE-2) : isolation des façades sur la hauteur d’étage (rive de plancher comprise), garde-corps de trémie sur deux côtés de chaque trémie, un placard par chambre.");
  // BAREME-UNIQUE-2 : hauteur d'étage = écart d'altitude au niveau suivant (dernier niveau : même écart que le précédent).
  const altitudes = [...m.niveaux].sort((a, b) => a.niveau - b.niveau);
  const hEtage = (n: number, H: number): number => {
    const i = altitudes.findIndex((x) => x.niveau === n);
    const pas = i >= 0 && i + 1 < altitudes.length ? altitudes[i + 1].altitude_m - altitudes[i].altitude_m : i > 0 ? altitudes[i].altitude_m - altitudes[i - 1].altitude_m : H;
    return pas > H && pas < H + 1 ? pas : H;
  };

  const struct = maison ? "maconnerie-bloc-20" : "voile-beton-ext-20";
  const refend = maison ? "refend-maconne-20" : "voile-beton-refend-18";
  const facadeDefaut = FACADES.find((f) => f.id === R.facade) ?? FACADES[0];
  const parCote = Object.keys(R.facadesParCote).length > 0;
  const menuis = ouvrageMenuiserie(R.menuiserie);
  const gc = R.gardeCorps === "verre"
    ? { lot: "08" as const, ouvrage: "garde-corps-vitre", hyp: "garde-corps vitrés (réglage « Extérieur »)" }
    : R.gardeCorps === "barreaux"
      ? { lot: "08" as const, ouvrage: "garde-corps-metal", hyp: "garde-corps à barreaux métalliques (réglage « Extérieur »)" }
      : { lot: "03" as const, ouvrage: "acrotere-ba", hyp: "garde-corps « plein » compté comme allège béton (règle du Studio)" };
  const niveauMax = Math.max(...m.niveaux.map((n) => n.niveau));
  const niveauBas = Math.min(...m.niveaux.map((n) => n.niveau));
  let empriseBas = 0;
  let perimetreBas = 0;

  for (const niv of m.niveaux) {
    const n = niv.niveau;
    const H = niv.hauteur_m;
    const pieces = m.pieces.filter((p) => p.niveau === n);
    const interieures = pieces.filter((p) => !estExterieure(p));
    const exterieures = pieces.filter((p) => estExterieure(p));

    // ── Murs : explicites (nature donnée) sinon déduits des contours des pièces (façade / cloison / garde-corps).
    const explicites = (m.murs ?? []).filter((x) => x.niveau === n);
    const morceaux: { t: Troncon; nature: NatureMur | "garde_corps" }[] = explicites.length
      ? explicites.flatMap((mur) => troncons({ pieces: [], ouvertures: m.ouvertures, murs: [mur] }, n).map((t) => ({ t, nature: mur.nature })))
      : troncons(m, n).map((t) => ({ t, nature: t.type === "garde_corps" ? "garde_corps" as const : t.exterieur ? "facade" as const : "cloison" as const }));

    for (const { t, nature } of morceaux) {
      const L = distance(t.a, t.b);
      if (L < 0.02) continue;
      // Élément = le tronçon tel que la scène le dessine (un groupe three posé au milieu du segment).
      const ancre: Pt = [(t.a[0] + t.b[0]) / 2, (t.a[1] + t.b[1]) / 2];
      const cleT = `troncon:${n}:${cleP(ancre)}`;
      const el = (libelle: string): ElementAjout => ({ cle: cleT, libelle, ancre });
      if (n === niveauBas && nature === "facade") perimetreBas += L;
      if (nature === "garde_corps") {
        acc.ajouter({ lot: gc.lot, ouvrage: gc.ouvrage, unite: "ml", quantite: L, regle: "longueur des bords libres des balcons et terrasses", hypotheses: [gc.hyp], niveau: n, element: el(`garde-corps de ${fr(L)} ml`),
          cibles: [{ roles: ["garde_corps"], niveau: n, saufDetails: ["escalier", "main_courante", "tremie"], rang: 0 }] });
        continue;
      }
      const ouverture = t.type !== "plein";
      const { bas, haut } = ouverture ? hauteursOuverture(t, H) : { bas: 0, haut: 0 };
      const vide = ouverture ? L * (haut - bas) : 0;
      const net = Math.max(0, L * H - vide);
      const libMur = (quoi: string): string => `${quoi} de ${fr(L)} m × ${fr(H)} m${vide > 0 ? ` − ${t.type === "porte" ? "porte" : t.type === "baie" ? "baie" : "fenêtre"} ${fr(vide)} m²` : ""}`;
      if (nature === "facade") {
        const face = faceDehors(t, interieures);
        const fin = (parCote ? FACADES.find((f) => f.id === R.facadesParCote[face]) : undefined) ?? facadeDefaut;
        const sys = systemeFacade(fin.dessin, maison);
        const elF = el(libMur(`morceau de façade ${face}`));
        acc.ajouter({ lot: "03", ouvrage: struct, unite: "m2", quantite: net, regle: "longueur des murs de façade × hauteur d’étage − ouvertures", hypotheses: [maison ? "maçonnerie de blocs béton 20 cm supposée" : "voile béton armé 20 cm supposé"], niveau: n, element: elF,
          cibles: [{ roles: ["facade", "soubassement"], niveau: n, saufDetails: ["pignon"], rang: 0 }] });
        // BAREME-UNIQUE-2 : l'isolant et l'enduit couvrent aussi la rive du plancher (hauteur d'étage, pas sous plafond).
        const netF = aligne ? Math.max(0, L * hEtage(n, H) - vide) : net;
        acc.ajouter({ lot: "06", ouvrage: sys.ouvrage, unite: "m2", quantite: netF, regle: aligne ? "surface nette des façades sur la hauteur d’étage, rive de plancher comprise (ouvertures déduites)" : "surface nette des façades (ouvertures déduites)", hypotheses: aligne ? [sys.regle, `revêtement « ${fin.nom} »`, HYP_BAREME_ALIGNE] : [sys.regle, `revêtement « ${fin.nom} »`], niveau: n, element: elF,
          cibles: [{ roles: ["facade", "soubassement"], niveau: n, saufDetails: ["pignon"], ...(parCote ? { faces: [face] } : {}), rang: 1 }] });
        if (sys.doublage) acc.ajouter({ lot: "09", ouvrage: "doublage-isolant", unite: "m2", quantite: net, regle: "face intérieure des murs de façade, nette des ouvertures", hypotheses: [sys.regle], niveau: n, element: elF,
          cibles: [{ roles: ["facade"], niveau: n, saufDetails: ["pignon"], rang: 2 }] });
        if (t.type === "fenetre" || t.type === "baie") {
          const quoi = t.type === "fenetre" ? "fenêtre" : "baie";
          acc.ajouter({ lot: "07", ouvrage: menuis.ouvrage, unite: "m2", quantite: L * (haut - bas), regle: "fenêtres et baies de façade : largeur × hauteur en tableau", hypotheses: [menuis.hypothese], niveau: n,
            element: el(`${quoi} ${face} de ${fr(L)} m × ${fr(haut - bas)} m`),
            cibles: [{ roles: ["vitrage", "menuiserie"], niveau: n, details: ["fenetre", "baie"], rang: 0 }] });
          if (t.type === "fenetre") acc.ajouter({ lot: "06", ouvrage: "appui-fenetre", unite: "ml", quantite: L, regle: "largeur des fenêtres", niveau: n, element: el(`appui de la fenêtre ${face} (${fr(L)} m)`),
            cibles: [{ roles: ["vitrage", "menuiserie"], niveau: n, details: ["fenetre"], rang: 1 }] });
          if (R.volets !== "aucun") acc.ajouter({ lot: "07", ouvrage: R.volets === "roulants" ? "volet-roulant" : "volet-battant", unite: "U", quantite: 1,
            regle: R.volets === "roulants" ? "un volet roulant par fenêtre ou baie de façade" : "une paire de volets battants par fenêtre ou baie de façade", ...(voletsDefaut ? { hypotheses: [HYP_VOLETS_DEFAUT] } : {}), niveau: n,
            element: el(`volet de la ${quoi} ${face} (${fr(L)} m)`),
            cibles: [{ roles: ["volet"], niveau: n, rang: 0 }] });
          // ECART-COLLECTIF-1 : baie (porte-fenêtre, du sol) en étage sans balcon ni terrasse devant = garde-corps.
          if (complet && t.type === "baie" && n >= 1 && !piecesDesCotes(t, pieces).some((p) => p && estExterieure(p))) {
            const g = gc.lot === "08" ? gc : { lot: "08" as const, ouvrage: "garde-corps-metal", hyp: "garde-corps « plein » : garde-corps métallique compté devant une baie" };
            acc.ajouter({ lot: g.lot, ouvrage: g.ouvrage, unite: "ml", quantite: L, regle: "largeur des baies (portes-fenêtres) en étage sans balcon devant", hypotheses: [HYP_COMPLET, g.hyp], niveau: n,
              element: el(`garde-corps de la baie ${face} (${fr(L)} m)`), cibles: [{ roles: ["vitrage", "menuiserie"], niveau: n, details: ["baie"], rang: 2 }] });
          }
        } else if (t.type === "porte" && complet && piecesDesCotes(t, pieces).some((p) => p && estPartieCommune(p))) {
          // ECART-COLLECTIF-1 : porte de façade d'un hall commun = porte de hall vitrée avec contrôle d'accès.
          acc.ajouter({ lot: "07", ouvrage: "porte-hall", unite: "U", quantite: 1, regle: "portes de façade donnant sur un hall ou une partie commune", hypotheses: [HYP_COMPLET, "porte de hall aluminium vitrée, contrôle d’accès (interphone) compris"], niveau: n,
            element: el(`porte de hall ${face} (${fr(L)} m)`),
            cibles: [{ roles: ["porte_entree"], niveau: n, rang: 0 }, { roles: ["vitrage", "menuiserie"], niveau: n, details: ["porte"], facade: true, rang: 0 }] });
        } else if (t.type === "porte") {
          acc.ajouter({ lot: "07", ouvrage: "porte-entree", unite: "U", quantite: 1, regle: "portes posées sur une façade", hypotheses: ["toute porte de façade comptée comme porte d’entrée isolante"], niveau: n,
            element: el(`porte de façade ${face} (${fr(L)} m)`),
            cibles: [{ roles: ["porte_entree"], niveau: n, rang: 0 }, { roles: ["vitrage", "menuiserie"], niveau: n, details: ["porte"], facade: true, rang: 0 }] });
        }
      } else {
        const ouv = nature === "refend" ? refend : "cloison-plaque-72";
        const lot: CodeLot = nature === "refend" ? "03" : "09";
        acc.ajouter({ lot, ouvrage: ouv, unite: "m2", quantite: net, regle: nature === "refend" ? "refends : longueur × hauteur d’étage − ouvertures" : "cloisons : longueur × hauteur d’étage − ouvertures",
          element: el(libMur(nature === "refend" ? "morceau de refend" : "morceau de cloison")),
          hypotheses: explicites.length ? [] : ["murs intérieurs déduits des contours des pièces : cloisons de distribution supposées"], niveau: n,
          cibles: nature === "refend"
            ? [{ roles: ["mur_interieur"], niveau: n, rang: 0 }, { roles: ["cloison"], niveau: n, rang: 5 }]
            : [{ roles: ["cloison"], niveau: n, rang: 0 }, { roles: ["mur_interieur"], niveau: n, rang: 5 }] });
        const palier = complet && t.type === "porte" && (() => {
          const [A, B] = piecesDesCotes(t, pieces);
          return !!A && !!B && !estExterieure(A) && !estExterieure(B) && estPartieCommune(A) !== estPartieCommune(B);
        })();
        // ECART-COLLECTIF-1 : porte entre une partie commune et un logement = porte palière (isophonique, EI30 si requis).
        if (palier) acc.ajouter({ lot: "10", ouvrage: "porte-palliere", unite: "U", quantite: 1, regle: "portes entre une partie commune (hall, palier) et un logement", hypotheses: [HYP_COMPLET], niveau: n,
          element: el(`porte palière de ${fr(L)} m`),
          cibles: [{ roles: ["porte_interieure"], niveau: n, rang: 0 }, { roles: ["vitrage", "menuiserie"], niveau: n, details: ["porte"], facade: false, rang: 0 }] });
        else if (t.type === "porte") acc.ajouter({ lot: "10", ouvrage: "porte-interieure", unite: "U", quantite: 1, regle: "portes posées sur un mur intérieur", niveau: n, element: el(`porte intérieure de ${fr(L)} m`),
          cibles: [{ roles: ["porte_interieure"], niveau: n, rang: 0 }, { roles: ["vitrage", "menuiserie"], niveau: n, details: ["porte"], facade: false, rang: 0 }] });
      }
    }

    // ── Planchers : dallage du RDC, dalles des étages (trémies déduites), balcons.
    const ciblesSols = interieures.length ? [{ roles: ["sol"] as RoleExport[], niveau: n, pieces: interieures.map((p) => p.id), rang: 1 }] : [];
    const dallesNiv = (m.dalles ?? []).filter((d) => d.niveau === n);
    // Élément d'un plancher : la pièce (sol cliqué), trémie déduite dans la pièce qui la contient ; dalles explicites :
    // la dalle entière du niveau (la scène la dessine d'un seul tenant).
    const plein = dallesNiv.filter((d) => d.nature !== "balcon");
    const partsPlancher = (trousEsc: readonly (readonly Pt[])[]): { q: number; element: ElementAjout }[] => {
      if (plein.length) {
        const q = plein.reduce((s, d) => s + aire(d.polygone_m) - (d.trous_m ?? []).reduce((u, t) => u + aire(t), 0), 0);
        return [{ q, element: { cle: `dalle:${n}`, libelle: `dalle entière du niveau ${libelleCourtNiveau(n)}` } }];
      }
      const parts = interieures.map((p) => ({ p, q: aire(p.polygone_m) }));
      for (const tr of trousEsc) {
        const [cx, cy] = centre(tr);
        const hote = parts.find((x) => dansPolygone(cx, cy, x.p.polygone_m)) ?? parts[0];
        if (hote) hote.q -= aire(tr);
      }
      return parts.map(({ p, q }) => ({ q: Math.max(0, q), element: { cle: `piece:${p.id}`, libelle: `sous la pièce « ${p.titre} »`, piece: p.id } }));
    };
    if (n === 0 || n < 0) {
      if (n === 0) {
        for (const x of partsPlancher([])) {
          empriseBas += x.q;
          acc.ajouter({ lot: "02", ouvrage: "dallage-terre-plein", unite: "m2", quantite: x.q,
            regle: dallesNiv.length ? "surface de la dalle du rez-de-chaussée" : "surface des pièces du rez-de-chaussée", hypotheses: ["pas de sous-sol : dallage sur terre-plein supposé"], niveau: n,
            cibles: [...ciblesSols, { roles: ["dalle"], niveau: n, rang: 0 }], element: x.element });
        }
      } else nonQ.push({ lot: "02", objet: `planchers du niveau ${libelleCourtNiveau(n)}`, raison: "niveau enterré : structure non décomposée par la couche BIM" });
    } else {
      for (const x of partsPlancher(m.escaliers.filter((e) => e.niveau === n - 1).map((e) => e.polygone_m))) {
        acc.ajouter({ lot: "03", ouvrage: "plancher-dalle-pleine-20", unite: "m2", quantite: x.q, regle: plein.length ? "surface des dalles du niveau, trémies déduites" : "surface des pièces du niveau, trémies d’escalier déduites",
          hypotheses: ["plancher en dalle pleine béton armé 20 cm supposé"], niveau: n, cibles: [...ciblesSols, { roles: ["dalle"], niveau: n, rang: 0 }], element: x.element });
      }
    }
    const balconsDalles = dallesNiv.filter((d) => d.nature === "balcon");
    if (n >= 1) {
      if (balconsDalles.length) acc.ajouter({ lot: "03", ouvrage: "balcon-ba", unite: "m2", quantite: balconsDalles.reduce((s, d) => s + aire(d.polygone_m), 0), regle: "surface des dalles de balcon", niveau: n, cibles: [],
        element: { cle: `balcons:${n}`, libelle: `dalles de balcon du niveau ${libelleCourtNiveau(n)}` } });
      for (const p of exterieures) {
        acc.ajouter({ lot: "03", ouvrage: "balcon-ba", unite: "m2", quantite: balconsDalles.length ? 0 : aire(p.polygone_m), regle: "surface des balcons et terrasses en étage", hypotheses: ["dalle béton armé en console avec rupteurs supposée"], niveau: n,
          cibles: [{ roles: ["sol"], niveau: n, pieces: [p.id], rang: 0 }], element: { cle: `piece:${p.id}`, libelle: `« ${p.titre} »`, piece: p.id } });
      }
    } else {
      // MAQUETTE-BIM-2 : terrasse de plain-pied = ouvrage « cheminement-pave » (pavés ou dalles sur lit de pose), règle du
      // Studio (quantitatif/site.ts : une terrasse dessinée au sol est comptée en cheminement-pave).
      for (const p of exterieures) {
        acc.ajouter({ lot: "18", ouvrage: "cheminement-pave", unite: "m2", quantite: aire(p.polygone_m),
          regle: "surface des terrasses du rez-de-chaussée", niveau: n,
          hypotheses: ["terrasse de plain-pied comptée en dalles ou pavés sur lit de pose (règle du Studio : terrasse dessinée au sol → cheminement-pave) ; revêtement non défini dans la maquette"],
          cibles: [{ roles: ["sol"], niveau: n, pieces: [p.id], rang: 0 }], element: { cle: `piece:${p.id}`, libelle: `« ${p.titre} »`, piece: p.id } });
      }
    }

    // ── Revêtements de sol, pièces humides, peinture.
    for (const p of interieures) {
      const s = aire(p.polygone_m);
      const per = perimetre(p.polygone_m);
      const t = texteP(p);
      const rev = revetementSol(p, o.finitions);
      const elP: ElementAjout = { cle: `piece:${p.id}`, libelle: `pièce « ${p.titre} » (${fr(s)} m²)`, piece: p.id };
      acc.ajouter({ lot: rev.lot, ouvrage: rev.ouvrage, cle: rev.cle, unite: "m2", quantite: s, regle: "surface des pièces (à l’axe des murs)", hypotheses: [rev.regle], niveau: n, raison: rev.raison, element: elP,
        cibles: [{ roles: ["sol"], niveau: n, pieces: [p.id], rang: 0 }, { roles: ["autre"], niveau: n, details: ["plinthe"], pieces: [p.id], rang: 0 }] });
      // ECART-COLLECTIF-1 : plancher d'étage d'un collectif = chape flottante sur sous-couche acoustique sous le revêtement.
      if (complet && n >= 1) acc.ajouter({ lot: "11", ouvrage: "chape-isophonique", unite: "m2", quantite: s, regle: "surface des pièces des étages (chape flottante sous revêtement, isolement acoustique entre logements superposés)",
        hypotheses: [HYP_COMPLET], niveau: n, element: elP, cibles: [{ roles: ["sol"], niveau: n, pieces: [p.id], rang: 5 }] });
      let faience = 0;
      if (RE_SALLE_EAU.test(t)) faience = per * 2.1 * 0.5;
      else if (RE_CUISINE.test(t)) faience = 1.8;
      if (faience > 0) acc.ajouter({ lot: "11", ouvrage: "faience-murale", unite: "m2", quantite: faience, source: "estime",
        regle: "salle d’eau : périmètre × 2,10 m × 50 % (droit de la douche / baignoire) ; cuisine : crédence 3 ml × 0,60 m (règle du Studio)", niveau: n, element: elP,
        cibles: [{ roles: ["sol"], niveau: n, pieces: [p.id], rang: 2 }] });
      if (RE_SALLE_EAU.test(t) || RE_WC.test(t)) acc.ajouter({ lot: "09", ouvrage: "faux-plafond-plaque", unite: "m2", quantite: s, regle: "faux plafond des salles d’eau et WC (passage des réseaux, règle du Studio)", niveau: n, element: elP,
        cibles: [{ roles: ["plafond"], niveau: n, pieces: [p.id], rang: 0 }, { roles: ["sol"], niveau: n, pieces: [p.id], rang: 3 }] });
      if (estHumide(p) || RE_SALLE_EAU.test(t) || RE_WC.test(t)) acc.cibler({ lot: "14", ouvrage: "plomberie-logement", unite: "U", regle: "un ensemble par logement", niveau: null, portee: "logement",
        cibles: [{ roles: ["sol"], niveau: n, pieces: [p.id], rang: 4 }] });
      const qPeinture = s + Math.max(0, per * H - faience);
      if (qPeinture > 0) acc.ajouter({ lot: "13", ouvrage: "peinture-murs-plafonds", unite: "m2", quantite: qPeinture, regle: "pièces : plafond + périmètre × hauteur sous plafond − faïence (ouvertures non déduites, règle du Studio)", niveau: n,
        element: { ...elP, libelle: `pièce « ${p.titre} » : plafond et murs` },
        cibles: [{ roles: ["mur_interieur", "cloison"], niveau: n, rang: 1 }, { roles: ["facade"], niveau: n, saufDetails: ["pignon"], rang: 3 }, { roles: ["plafond"], niveau: n, rang: 1 }] });
    }

    // ── Escaliers (et trémies), gaines.
    for (const e of m.escaliers.filter((x) => x.niveau === n)) {
      // BAREME-UNIQUE-2 : garde-corps de trémie = deux côtés de la boîte de l'escalier dessiné (les deux autres contre la cage) [H].
      const bt = boite(e.polygone_m);
      ajouterEscalier(acc, n, n < niveauMax, maison, null, cleP(centre(e.polygone_m)), aligne && n < niveauMax ? (bt[2] - bt[0]) + (bt[3] - bt[1]) : null);
      // ECART-COLLECTIF-1 : escalier commun (accessibilité) : main courante du second côté sur la longueur rampante de la
      // volée (plus grande dimension en plan de l'escalier dessiné, montée de la hauteur d'étage) ; bande d'éveil et nez
      // de marche contrastés, un ensemble par volée.
      if (complet && n < niveauMax) {
        const [x0, y0, x1, y1] = boite(e.polygone_m);
        const rampant = Math.hypot(Math.max(x1 - x0, y1 - y0), H);
        const elE: ElementAjout = { cle: `escalier:${n}:${cleP(centre(e.polygone_m))}`, libelle: `escalier du niveau ${libelleCourtNiveau(n)}` };
        const cE: CibleObjet[] = [{ roles: ["garde_corps"], niveau: n, details: ["escalier", "main_courante"], rang: 3 }];
        acc.ajouter({ lot: "08", ouvrage: "main-courante-escalier", unite: "ml", quantite: rampant, source: "estime", regle: "une main courante (second côté) par volée : longueur en plan de l’escalier dessiné et hauteur d’étage (rampant)",
          hypotheses: [HYP_COMPLET], niveau: n, element: elE, cibles: cE });
        acc.ajouter({ lot: "08", ouvrage: "signalisation-escalier-pmr", unite: "U", quantite: 1, regle: "un ensemble par volée d’escalier commun", hypotheses: [HYP_COMPLET], niveau: n, element: elE, cibles: cE });
      }
    }
    for (const g of (m.gaines ?? []).filter((x) => x.niveau === n)) {
      acc.ajouter({ lot: "03", ouvrage: "voile-beton-int-18", unite: "m2", quantite: perimetre(g.polygone_m) * H, regle: "parois de gaine : périmètre × hauteur d’étage", hypotheses: ["voile béton 18 cm supposé"], niveau: n,
        element: { cle: `gaine:${n}:${cleP(centre(g.polygone_m))}`, libelle: `parois de la gaine (${fr(perimetre(g.polygone_m))} m de pourtour)` },
        cibles: [{ roles: ["autre"], niveau: n, details: ["gaine", "gaine_reservee"], rang: 0 }] });
    }
  }

  // BAREME-UNIQUE-2 (option allumée seulement) : un placard par chambre [H] (notice descriptive courante d'un promoteur).
  if (aligne) {
    const chambres = m.pieces.filter((p) => p.niveau >= 0 && !estExterieure(p) && /chambre/i.test(`${p.fonction ?? ""} ${p.titre ?? ""}`)).length;
    if (chambres > 0) acc.ajouter({ lot: "10", ouvrage: "placard", unite: "U", quantite: chambres, source: "estime", regle: "un placard par chambre dessinée", hypotheses: [HYP_BAREME_ALIGNE], niveau: null, portee: "logement",
      element: { cle: "operation", libelle: `${chambres} chambre(s) de la maquette` } });
  }
  // ── Ascenseurs : une colonne de gaines = un ascenseur (sauf gaine « réservée »).
  const colonnes = new Map<string, { niveaux: Set<number>; reservee: boolean }>();
  for (const g of m.gaines ?? []) {
    const [cx, cy] = centre(g.polygone_m);
    const k = `${Math.round(cx * 2) / 2}|${Math.round(cy * 2) / 2}`;
    const c = colonnes.get(k) ?? { niveaux: new Set<number>(), reservee: false };
    c.niveaux.add(g.niveau);
    c.reservee = c.reservee || !!g.reservee;
    colonnes.set(k, c);
  }
  // COLLECTIF-1 : ascenseur obligatoire en logement collectif neuf à partir de R+3 ; la maquette n'en dessine pas :
  // signalé, jamais compté en silence ni inventé (aucune gaine, donc aucun nombre d'arrêts mesuré).
  if (!maison && !colonnes.size && niveauMax >= 3 && !complet) nonQ.push({ lot: "17", objet: "ascenseur",
    raison: `collectif R+${niveauMax} : ascenseur obligatoire à partir de R+3, mais aucune gaine dessinée sur la maquette` });
  // ECART-COLLECTIF-1 : même cas, collectif complet : une cage d'escalier (colonne d'escaliers superposés) = un
  // ascenseur desservant tous les niveaux hors sol ; parois de gaine non comptées (gaine non dessinée).
  if (complet && !colonnes.size && niveauMax >= 3) {
    const cages = new Set(m.escaliers.filter((e) => e.niveau >= 0).map((e) => { const [cx, cy] = centre(e.polygone_m); return `${Math.round(cx)}|${Math.round(cy)}`; }));
    const arrets = m.niveaux.filter((x) => x.niveau >= 0).length;
    const nb = Math.max(1, cages.size);
    const hA = [HYP_COMPLET, `${nb} cage${nb > 1 ? "s" : ""} d’escalier : un ascenseur par cage, ${arrets} arrêts`, "gaine non dessinée : parois de gaine non comptées"];
    acc.ajouter({ lot: "17", ouvrage: "ascenseur", unite: "U", quantite: nb, source: "estime", regle: `collectif R+${niveauMax} sans gaine dessinée : ascenseur obligatoire à partir de R+3, un par cage d’escalier`, hypotheses: hA, niveau: null, portee: "logement",
      cibles: [{ roles: ["escalier"], rang: 4 }] });
    if (arrets > 2) acc.ajouter({ lot: "17", ouvrage: "ascenseur-arret-supplementaire", unite: "U", quantite: nb * (arrets - 2), source: "estime", regle: "arrêts au-delà des deux premiers, par ascenseur", hypotheses: hA, niveau: null, portee: "logement",
      cibles: [{ roles: ["escalier"], rang: 5 }] });
    nonQ.push({ lot: "03", objet: "parois des gaines d’ascenseur", raison: "gaines non dessinées sur la maquette (ascenseurs comptés par cage d’escalier)" });
  }
  for (const c of colonnes.values()) {
    if (c.reservee) {
      acc.ajouter({ lot: "17", ouvrage: null, cle: "ascenseur-reserve", designation: "Ascenseur (gaine réservée)", unite: "U", quantite: null, regle: "gaine réservée sans ascenseur posé", niveau: null, portee: "logement",
        raison: "gaine réservée : aucun ascenseur posé dans la maquette", cibles: [{ roles: ["autre"], details: ["gaine_reservee"], rang: 1 }] });
      continue;
    }
    acc.ajouter({ lot: "17", ouvrage: "ascenseur", unite: "U", quantite: 1, regle: "une gaine d’ascenseur (colonne) = un ascenseur", hypotheses: [`${c.niveaux.size} arrêts desservis`], niveau: null, portee: "logement",
      cibles: [{ roles: ["autre"], details: ["gaine"], rang: 1 }] });
    if (c.niveaux.size > 2) acc.ajouter({ lot: "17", ouvrage: "ascenseur-arret-supplementaire", unite: "U", quantite: c.niveaux.size - 2, regle: "arrêts au-delà des deux premiers", niveau: null, portee: "logement",
      cibles: [{ roles: ["autre"], details: ["gaine"], rang: 2 }] });
  }

  // ── Toiture (réglages « Extérieur », posée sur le rectangle du niveau le plus haut, comme la scène).
  const cadres = R.toit === "aucun" ? [] : cadresToit(m);
  if (R.toit === "aucun") nonQ.push({ lot: "04", objet: "toiture", raison: "aucune toiture affichée (réglage « Extérieur ») : couverture et plancher haut non comptés" });
  const haut = m.pieces.filter((p) => p.niveau === niveauMax && !estExterieure(p)).reduce((s, p) => s + aire(p.polygone_m), 0);
  for (const c of cadres) {
    if (R.toit === "plat") {
      const W = c.W, D = c.D, ep = 0.15;
      acc.ajouter({ lot: "03", ouvrage: "plancher-dalle-pleine-20", unite: "m2", quantite: W * D, regle: "dalle de toiture-terrasse = rectangle de la toiture", niveau: null, portee: "toit",
        cibles: [{ roles: ["toiture"], details: ["dalle"], rang: 0 }] });
      acc.ajouter({ lot: "05", ouvrage: "etancheite-terrasse-inaccessible", unite: "m2", quantite: (W - 2 * ep) * (D - 2 * ep), regle: "surface intérieure aux acrotères", niveau: null, portee: "toit",
        cibles: [{ roles: ["terrasse_toit"], rang: 0 }] });
      acc.ajouter({ lot: "03", ouvrage: "acrotere-ba", unite: "ml", quantite: 2 * (W + D), regle: "périmètre de la toiture-terrasse", niveau: null, portee: "toit", cibles: [{ roles: ["acrotere"], rang: 0 }] });
      acc.ajouter({ lot: "05", ouvrage: "etancheite-releves", unite: "ml", quantite: 2 * (W + D - 4 * ep), regle: "périmètre intérieur aux acrotères", niveau: null, portee: "toit", cibles: [{ roles: ["acrotere"], rang: 1 }] });
      continue;
    }
    const pente = (R.pente_deg * Math.PI) / 180;
    const long = R.faitageLong || R.toit === "4pans";
    const A = long ? c.W : c.D;
    const B = long ? c.D : c.W;
    const a = A / 2 + (R.toit === "2pans" ? 0.25 : 0.45);
    const b = B / 2 + 0.45;
    const rampant = (2 * a * 2 * b) / Math.cos(pente);
    const couv = R.couverture === "ardoise" ? "couverture-ardoise" : R.couverture === "zinc" ? "couverture-zinc" : "couverture-tuile";
    const hypT = [`toiture ${R.toit === "2pans" ? "à 2 pans" : "à 4 pans"}, pente ${fr(R.pente_deg, 0)}°, débords de 45 cm (dessin de la maquette)`];
    const elToit: ElementAjout = { cle: "toit", libelle: `toiture entière (${R.toit === "2pans" ? "2 pans" : "4 pans"})` };
    acc.ajouter({ lot: "04", ouvrage: couv, unite: "m2", quantite: rampant, regle: "surface de toiture en rampant (plan débords compris / cos de la pente)", hypotheses: hypT, niveau: null, portee: "toit", element: elToit,
      cibles: [{ roles: ["couverture"], rang: 0 }, { roles: ["rive"], details: ["pignon"], rang: 0 }] });
    acc.ajouter({ lot: "04", ouvrage: "charpente-bois", unite: "m2", quantite: rampant, regle: "surface de toiture en rampant", hypotheses: ["charpente bois supposée"], niveau: null, portee: "toit", element: elToit,
      cibles: [{ roles: ["toiture"], details: ["sous_face"], rang: 0 }, { roles: ["couverture"], rang: 1 }] });
    acc.ajouter({ lot: "04", ouvrage: "zinguerie", unite: "ml", quantite: R.toit === "2pans" ? 2 * 2 * a : 2 * (2 * a + 2 * b), regle: "longueur des égouts (gouttières)", hypotheses: ["descentes d’eaux pluviales non comptées"], niveau: null, portee: "toit",
      cibles: [{ roles: ["rive"], details: ["egout"], rang: 0 }, { roles: ["couverture"], rang: 2 }] });
    acc.ajouter({ lot: "03", ouvrage: "plancher-dalle-pleine-20", unite: "m2", quantite: haut / cadres.length, source: "estime", regle: "plancher haut sous comble = surface des pièces du dernier niveau (règle du Studio)",
      hypotheses: ["plancher haut supposé en dalle béton ; non dessiné par la maquette"], niveau: null, portee: "toit", cibles: [{ roles: ["toiture"], details: ["sous_face"], rang: 1 }] });
    if (R.toit === "2pans") {
      const pignon = B * B * Math.tan(pente) / 2;
      const fin = facadeDefaut;
      const sys = systemeFacade(fin.dessin, maison);
      const elPignons: ElementAjout = { cle: "pignons", libelle: "pignon triangulaire (l’un des deux, identiques)", identiques: 2 };
      acc.ajouter({ lot: "03", ouvrage: struct, unite: "m2", quantite: pignon, regle: "deux pignons triangulaires : portée × hauteur du toit / 2 × 2", hypotheses: ["pignons maçonnés supposés"], niveau: null, portee: "toit", element: elPignons,
        cibles: [{ roles: ["facade"], details: ["pignon"], rang: 0 }] });
      acc.ajouter({ lot: "06", ouvrage: sys.ouvrage, unite: "m2", quantite: pignon, regle: "surface des pignons", hypotheses: [sys.regle], niveau: null, portee: "toit", element: elPignons,
        cibles: [{ roles: ["facade"], details: ["pignon"], rang: 1 }] });
    }
  }
  // MAQUETTE-BIM-2 : isolation des combles = surface du plancher haut (pièces du dernier niveau), règle du Studio
  // (quantitatif/dessin.ts : « aire du plancher haut », combles perdus isolés).
  if (cadres.length && R.toit !== "plat" && haut > 0) acc.ajouter({ lot: "04", ouvrage: "isolation-combles", unite: "m2", quantite: haut, regle: "surface du plancher haut = surface des pièces du dernier niveau (règle du Studio)",
    hypotheses: ["combles perdus isolés sur plancher (combles aménagés non décrits par la maquette)"], niveau: null, portee: "toit",
    element: { cle: "toit", libelle: "plancher haut entier" }, cibles: [{ roles: ["toiture"], details: ["sous_face"], rang: 2 }] });

  // ── Équipements par logement (aucun objet 3D ne les représente, sauf les appareils sanitaires).
  // LOTS-TECHNIQUES-1 : un ensemble pour CHAQUE logement de la maquette (élément = le logement), et, pour un bâtiment
  // de plusieurs logements, les parties communes des lots 14 et 16 au m² de surface de plancher (ouvrages de la grille).
  const plusieurs = logements > 1;
  const base = { unite: "U" as const, source: "estime" as const, niveau: null, portee: "logement" as const };
  const hypN = [lg.regle];
  const parLogement = (a: Omit<Ajout, "quantite" | "element" | "unite" | "niveau" | "portee" | "source">): void => {
    if (!lg.liste.length) { acc.ajouter({ ...base, ...a, quantite: logements }); return; }
    for (const x of lg.liste) acc.ajouter({ ...base, ...a, quantite: 1, element: { cle: `logement:${x.cle}`, libelle: x.libelle } });
  };
  parLogement({ lot: "14", ouvrage: "plomberie-logement", regle: "un ensemble par logement (appareils sanitaires et réseaux compris)", hypotheses: hypN });
  parLogement({ lot: "15", ouvrage: "chauffage-logement", regle: "un ensemble par logement", hypotheses: [...hypN, plusieurs
    ? "plusieurs logements : production collective ou individuelle non définie par la maquette, prix moyen de la grille (part collective comprise, RE 2020)"
    : maison ? "pompe à chaleur air / eau individuelle supposée (RE 2020)" : "production collective supposée (RE 2020)"] });
  parLogement({ lot: "15", ouvrage: "vmc-logement", regle: "un ensemble par logement", hypotheses: [...hypN, "VMC simple flux hygro B supposée"] });
  parLogement({ lot: "16", ouvrage: "electricite-logement", regle: "un ensemble par logement", hypotheses: [...hypN, "NF C 15-100, équipement selon la surface du logement"] });
  const sdpTotale = m.pieces.filter((p) => p.niveau >= 0 && !estExterieure(p)).reduce((s, p) => s + aire(p.polygone_m), 0);
  if (plusieurs && sdpTotale > 0) {
    const commun = { ...base, unite: "m2" as const, quantite: sdpTotale, element: { cle: "operation", libelle: "ensemble du bâtiment" },
      regle: "surface de plancher estimée = surface des pièces de tous les niveaux (prix de la grille rapporté au m² SDP)",
      hypotheses: [`bâtiment de ${logements} logements : parties communes comptées`, "surfaces à l’axe des murs : légèrement supérieures à la SDP réglementaire (nu intérieur des façades)"] };
    acc.ajouter({ ...commun, lot: "14", ouvrage: "plomberie-parties-communes" });
    acc.ajouter({ ...commun, lot: "16", ouvrage: "electricite-parties-communes" });
  }
  // ECART-COLLECTIF-1 : une boîte aux lettres normalisée par logement.
  if (complet) acc.ajouter({ ...base, lot: "08", ouvrage: "boites-aux-lettres", quantite: logements, regle: "une boîte aux lettres normalisée par logement", hypotheses: [HYP_COMPLET, lg.regle],
    element: { cle: "operation", libelle: "ensemble du bâtiment" } });

  // ── Meubles posés : sanitaires, escaliers du catalogue, balcons rapportés, jardin.
  for (const mb of meubles) {
    const a = catalogue.get(mb.catalogue);
    if (!a) continue;
    const c = (rang = 0): CibleObjet[] => [{ roles: ["meuble", "escalier", "arbre", "haie", "cloture", "allee", "terrasse_bois", "piscine", "garage", "portail", "jardin", "autre"], meubles: [mb.id], rang }];
    const elM: ElementAjout = { cle: `meuble:${mb.id}`, libelle: `« ${a.nom} »`, meuble: mb.id };
    const [l, p] = a.dimensions_m;
    switch (a.forme) {
      case "baignoire": case "douche": case "vasque": case "lave_main": case "wc":
        acc.cibler({ lot: "14", ouvrage: "plomberie-logement", unite: "U", regle: "un ensemble par logement (appareils sanitaires et réseaux compris)", niveau: null, portee: "logement", cibles: c() });
        break;
      case "escalier_droit": case "escalier_quart":
        ajouterEscalier(acc, mb.niveau, mb.niveau < niveauMax, maison, mb.id, a.nom);
        break;
      case "arbre": case "conifere":
        acc.ajouter({ lot: "18", ouvrage: "plantation-arbre", unite: "U", quantite: 1, regle: "arbres posés sur le terrain", niveau: null, portee: "jardin", cibles: c(), element: elM });
        break;
      case "cloture": case "portail":
        acc.ajouter({ lot: "08", ouvrage: "cloture-portail", unite: "ml", quantite: l, regle: "longueur des clôtures et portails posés", niveau: null, portee: "jardin", cibles: c(), element: elM });
        break;
      case "dallage_jardin":
        acc.ajouter({ lot: "18", ouvrage: "cheminement-pave", unite: "m2", quantite: l * p, regle: "surface des dallages posés", niveau: null, portee: "jardin", cibles: c(), element: elM });
        break;
      case "balcon":
        if (mb.niveau >= 1) {
          acc.ajouter({ lot: "03", ouvrage: "balcon-ba", unite: "m2", quantite: l * p, regle: "balcons rapportés : largeur × profondeur", niveau: mb.niveau, cibles: c(), element: elM });
          acc.ajouter({ lot: gc.lot, ouvrage: gc.ouvrage, unite: "ml", quantite: l + 2 * p, regle: "balcons rapportés : largeur + 2 retours", hypotheses: [gc.hyp], niveau: mb.niveau, cibles: c(1), element: elM });
        } else {
          acc.ajouter({ lot: "03", ouvrage: null, cle: "balcon-rdc", designation: "Balcon posé au rez-de-chaussée", unite: "U", quantite: 1, regle: "articles posés", niveau: null, portee: "jardin", raison: "balcon au rez-de-chaussée : ouvrage non défini", cibles: c() });
        }
        break;
      case "haie": case "arbuste": case "allee": case "terrasse_bois": case "piscine": case "garage":
      case "auvent": case "marquise": case "brise_soleil": case "pergola": case "perron": case "jardiniere": case "colonne": {
        const lot: CodeLot = a.forme === "garage" || a.forme === "perron" || a.forme === "colonne" ? "03" : a.forme === "auvent" || a.forme === "marquise" || a.forme === "brise_soleil" ? "08" : "18";
        const enMl = a.forme === "haie";
        const enM2 = a.forme === "allee" || a.forme === "terrasse_bois";
        acc.ajouter({ lot, ouvrage: null, cle: a.forme, designation: a.nom.replace(/\s+\d.*$/, ""), unite: enMl ? "ml" : enM2 ? "m2" : "U", quantite: enMl ? l : enM2 ? l * p : 1,
          regle: enMl ? "longueur des articles posés" : enM2 ? "surface des articles posés" : "nombre d’articles posés", niveau: null, portee: "jardin", element: elM,
          raison: `« ${a.nom} » : aucun ouvrage de la grille Mimmoza ne convient`, cibles: c() });
        break;
      }
      default:
        break; // mobilier : hors marché de travaux (rattachement.ts le dit « hors DPGF »)
    }
  }

  // ── Terrain.
  if (R.terrain !== "aucun") acc.ajouter({ lot: "18", ouvrage: null, cle: "terrain", designation: `Terrain (${R.terrain})`, unite: "m2", quantite: null, regle: "plateau de terrain de la maquette", niveau: null, portee: "jardin",
    raison: "surface du terrain non mesurée par la couche BIM (dessin de présentation)", cibles: [{ roles: ["terrain"], rang: 0 }] });

  // ── MAQUETTE-BIM-2 : ouvrages de l'opération sans objet 3D, comptés avec les ouvrages de la grille et les règles du
  //    quantitatif du Studio (quantitatif/dessin.ts et site.ts), quand la quantité se déduit de la maquette.
  ajouterOperation(acc, nonQ, {
    maison, emprise: empriseBas, perimetre: perimetreBas, niveauBas,
    sdp: m.pieces.filter((p) => p.niveau >= 0 && !estExterieure(p)).reduce((s, p) => s + aire(p.polygone_m), 0),
    parcelleM2: R.parcelle && R.parcelle.surface_m2 > 0 ? R.parcelle.surface_m2 : null,
  });
  nonQ.push(complet
    ? { lot: "08", objet: "garde-corps des fenêtres basses en étage", raison: "baies en étage comptées (ECART-COLLECTIF-1) ; fenêtres à allège basse non vérifiées" }
    : { lot: "08", objet: "garde-corps des baies en étage", raison: "non dessinés par la maquette" });

  return { postes: acc.fin(), maison, typologie, logements, hypotheses: hyp, nonQuantifie: nonQ, empriseM2: r2(empriseBas), perimetreM: r2(perimetreBas) };
}

/** Section des semelles filantes (règle du Studio, quantitatif/dessin.ts) : maison 0,50 × 0,35 m ; collectif 0,60 × 0,50 m. */
export const SECTION_SEMELLE: Readonly<Record<"maison" | "collectif", readonly [number, number]>> = { maison: [0.5, 0.35], collectif: [0.6, 0.5] };

function ajouterOperation(
  acc: Accumulateur, nonQ: { lot: CodeLot; objet: string; raison: string }[],
  o: { maison: boolean; emprise: number; perimetre: number; niveauBas: number; sdp: number; parcelleM2: number | null },
): void {
  const base = { niveau: null, portee: "logement" as const, element: { cle: "operation", libelle: "ensemble de l’opération" } };
  if (o.sdp > 0) acc.ajouter({ ...base, lot: "00", ouvrage: "installation-chantier", unite: "m2", quantite: o.sdp, source: "estime",
    regle: "surface de plancher estimée = surface des pièces de tous les niveaux (prix de la grille rapporté au m² SDP, règle du Studio)",
    hypotheses: ["surfaces à l’axe des murs : légèrement supérieures à la SDP réglementaire (nu intérieur des façades)"] });
  else nonQ.push({ lot: "00", objet: "installation de chantier", raison: "aucune pièce intérieure : surface de plancher non déductible" });
  const enterre = o.niveauBas < 0;
  if (enterre || o.emprise <= 0 || o.perimetre <= 0) {
    const raison = enterre ? "niveau enterré : terrassement et fondations d’un sous-sol non décomposés par la couche BIM" : "emprise ou périmètre du rez-de-chaussée non mesurable sur la maquette";
    nonQ.push({ lot: "01", objet: "terrassements et décapage", raison }, { lot: "02", objet: "fondations", raison });
  } else {
    const [lg, h] = SECTION_SEMELLE[o.maison ? "maison" : "collectif"];
    const fouilles = o.emprise * 0.4 + o.perimetre * lg * 0.8;
    const dits = `emprise ${fr(o.emprise)} m², périmètre des façades du rez ${fr(o.perimetre)} ml (à l’axe)`;
    if (o.parcelleM2) acc.ajouter({ ...base, lot: "01", ouvrage: "decapage-terre-vegetale", unite: "m2", quantite: o.parcelleM2, regle: "surface de la parcelle choisie (règle du Studio)" });
    else acc.ajouter({ ...base, lot: "01", ouvrage: "decapage-terre-vegetale", unite: "m2", quantite: o.emprise + o.perimetre * 3 + 36, source: "estime",
      regle: "emprise + bande de 3 m autour du bâtiment, parcelle inconnue (règle du Studio : emprise + périmètre × 3 + 36)", hypotheses: [dits] });
    acc.ajouter({ ...base, lot: "01", ouvrage: "terrassement-pleine-masse", unite: "m3", quantite: fouilles, source: "estime",
      regle: `emprise × 0,40 m + fouilles en rigole (périmètre × ${fr(lg)} × 0,80 m) (règle du Studio)`, hypotheses: [dits] });
    acc.ajouter({ ...base, lot: "01", ouvrage: "evacuation-deblais", unite: "m3", quantite: fouilles, source: "estime", regle: "volume terrassé évacué (règle du Studio)" });
    acc.ajouter({ ...base, lot: "02", ouvrage: "semelle-filante-ba", unite: "m3", quantite: o.perimetre * lg * h, source: "estime",
      regle: `périmètre des façades du rez × section ${fr(lg)} × ${fr(h)} m (règle du Studio)`, hypotheses: ["fondations superficielles supposées (sol non étudié)", "béton de propreté compris", dits] });
  }
  acc.ajouter({ ...base, lot: "01", ouvrage: o.maison ? "branchements-concessionnaires-maison" : "branchements-concessionnaires", unite: "ens", quantite: 1, source: "estime",
    regle: o.maison ? "un ensemble de branchements par maison individuelle (règle du Studio)" : "un ensemble de branchements pour le bâtiment collectif (règle du Studio)",
    ...(o.maison ? {} : { hypotheses: ["hors renforcement de réseau et poste de transformation"] }) });
  nonQ.push({ lot: "01", objet: "réseaux enterrés EU / EP / AEP", raison: "longueur jusqu’en limite de parcelle non déductible de la maquette (le Studio suppose 17 m : hypothèse non reprise ici)" });
}

function ajouterEscalier(acc: Accumulateur, n: number, dessus: boolean, maison: boolean, meuble: string | null, nom: string, gcTremieMl: number | null = null): void {
  const element: ElementAjout = meuble ? { cle: `meuble:${meuble}`, libelle: `« ${nom} »`, meuble } : { cle: `escalier:${n}:${nom}`, libelle: `escalier du niveau ${libelleCourtNiveau(n)}` };
  const cibles: CibleObjet[] = meuble
    ? [{ roles: ["escalier", "meuble", "garde_corps"], meubles: [meuble], rang: 0 }]
    : [
      { roles: ["escalier"], niveau: n, rang: 0 },
      { roles: ["garde_corps"], niveau: n, details: ["escalier", "main_courante"], rang: 0 },
      ...(maison ? [{ roles: ["garde_corps"] as RoleExport[], niveau: n + 1, details: ["tremie"], rang: 0 }] : []),
    ];
  if (maison) acc.ajouter({ lot: "10", ouvrage: "escalier-bois", unite: "U", quantite: 1, regle: "un escalier par niveau desservi (départ)", hypotheses: ["escalier de maison supposé en bois, garde-corps compris (règle du Studio)"], niveau: n, cibles, element });
  else acc.ajouter({ lot: "03", ouvrage: "escalier-ba-volee", unite: "U", quantite: 1, regle: "une volée par niveau desservi (départ)", hypotheses: ["escalier béton armé supposé"], niveau: n, cibles, element });
  // BAREME-UNIQUE-2 (option allumée seulement) : longueur mesurée, garde-corps métallique de la grille.
  if (!maison && !meuble && gcTremieMl !== null) acc.ajouter({ lot: "08", ouvrage: "garde-corps-metal", cle: "garde-corps-tremie", designation: "Garde-corps de trémie d’escalier", unite: "ml", quantite: gcTremieMl, source: "estime",
    regle: "deux côtés de la trémie (longueur et largeur de l’escalier dessiné ; les deux autres côtés contre les murs de la cage)", hypotheses: [HYP_BAREME_ALIGNE, "garde-corps métallique (barreaudage)"], niveau: n + 1,
    element: { ...element, libelle: `garde-corps de la trémie (${fr(gcTremieMl)} ml)` }, cibles: [{ roles: ["garde_corps"], niveau: n + 1, details: ["tremie"], rang: 0 }] });
  else if (!maison && !meuble) acc.ajouter({ lot: "08", ouvrage: null, cle: "garde-corps-tremie", designation: "Garde-corps de trémie d’escalier", unite: "ml", quantite: null, regle: "pourtour des trémies", niveau: n + 1,
    raison: "longueur des garde-corps de trémie non mesurée par la couche BIM", cibles: [{ roles: ["garde_corps"], niveau: n + 1, details: ["tremie"], rang: 0 }] });
  if (dessus) acc.ajouter({ lot: "03", ouvrage: "tremie-dalle", unite: "U", quantite: 1, regle: "une trémie par escalier menant à un étage", niveau: n, cibles: cibles.map((c) => ({ ...c, rang: 1 })),
    element: { ...element, libelle: `trémie au-dessus de l’escalier${meuble ? ` « ${nom} »` : ""}` } });
}
