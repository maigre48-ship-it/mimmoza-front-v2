// src/lib/chiffrage/comparaisonBaremes.ts — BAREMES-UNIQUES-1 (17/12/2026)
// =============================================================================
// COMPARAISON DES BARÈMES DE COÛT DE CONSTRUCTION de Mimmoza sur 4 cas types × 4 zones ABC (module PUR, sans réseau).
// Sert au test de cohérence (baremesCoherence.test.ts) et au tableau du journal BAREMES-UNIQUES-1.md. Aucun écran ne
// l'importe : il ne change aucun montant affiché.
//
// Barèmes comparés, tous en € HT/m² SDP, HORS VRD (lot 01 de la maquette), aménagements extérieurs (lot 18), honoraires,
// aléas, parking, taxes :
//   a. base    : `couts_construction_reference` × `couts_zone_coefficient` × BT01 (ce que sert couts-construction-v1) ;
//   b. site    : constructionCostModel.ts (bâtiment + ascenseur obligatoire ; VRD, honoraires, aléas, parking à 0) ;
//   c. contrôle: BAREME_2026 de controleCoutTravaux.ts (copie de a, SANS indexation BT01) ;
//   d. maquette: quantitatif × grille de référence × coefficient du département (lots 00 à 17 ; 01 et 18 exclus) ;
//   e. moteur  : défaut du moteur de bilan, 1 850 €/m² SDP, sans zone.
// Surfaces : celles de la maquette du cas (SDP et SHAB mesurées, mêmes pour tous les barèmes).
// ⚠️ Tous les ratios sont des hypothèses internes Mimmoza à valider par Albé.
// =============================================================================

import { proposerPlan, type EntreePlanPropose } from "../maquette3d/planPropose.ts";
import { lireMaquette, surfaceHabitable, type Maquette } from "../maquette3d/modele.ts";
import { quantifierMaquette } from "../maquette3d-bim/quantitatifMaquette.ts";
import { chiffrerMaquette } from "../maquette3d-bim/chiffrageMaquetteBim.ts";
import { GRILLE_STUDIO } from "../maquette3d-bim/grilleReferenceStudio.ts";
import { ENTREE_ASCAIN } from "../maquette3d/__fixtures__/convergence-3d/ascain.ts";
import { estimerCoutConstruction, HYPOTHESES_DEFAUT, type Region, type Typologie } from "../../spaces/promoteur/lib/constructionCostModel.ts";
import { COUT_BATIMENT_REF_EUR_M2_SDP } from "../../spaces/promoteur/shared/constructionCostRefs.ts";
import { BAREME_2026, COEFFICIENT_ZONE_2026 } from "../../../supabase/functions/_shared/finance/controleCoutTravaux.ts";
import { ecartPct, LOTS_HORS_BAREME, referenceBareme, type TypologieBareme } from "../../../supabase/functions/_shared/finance/baremeUnique.ts";

/**
 * Indexation BT01 appliquée par couts-construction-v1 : dernière valeur / valeur de calibration du barème. RELEVÉ en base
 * (lecture seule, 17/12/2026) : BT01 2026-09 = 139,1 ; BT01 2026-04 (indice_ref_periode du barème) = 137,5. Instantané :
 * la fonction relit la base à chaque appel.
 */
export const BT01_RELEVE_17_12_2026 = { reference: { periode: "2026-04-01", valeur: 137.5 }, dernier: { periode: "2026-09-01", valeur: 139.1 } } as const;
export const COEF_BT01_RELEVE = BT01_RELEVE_17_12_2026.dernier.valeur / BT01_RELEVE_17_12_2026.reference.valeur;

export type ZoneCas = "A" | "B1" | "B2" | "C";
/**
 * Commune représentative de chaque zone (zone lue dans `zonage_abc`, lecture seule 17/12/2026), son département (pour
 * le coefficient de la maquette) et la région du modèle du site — CORRESPONDANCE SUPPOSÉE (le site ne connaît pas la
 * zone ABC : l'utilisateur choisit une région ; choix fait ici pour la comparaison, à valider).
 */
export const ZONES_CAS: readonly { readonly zone: ZoneCas; readonly commune: string; readonly insee: string; readonly departement: string; readonly regionSite: Region }[] = [
  { zone: "A", commune: "Lyon", insee: "69123", departement: "69", regionSite: "rhone_alpes" },
  { zone: "B1", commune: "Ascain", insee: "64065", departement: "64", regionSite: "national_moyen" },
  { zone: "B2", commune: "Périgueux", insee: "24322", departement: "24", regionSite: "national_moyen" },
  { zone: "C", commune: "Guéret", insee: "23096", departement: "23", regionSite: "zones_detendues" },
];

export type CleCas = "maison" | "bande" | "collectif_r1" | "collectif_r4";

interface DefCas {
  readonly cle: CleCas; readonly libelle: string; readonly typologie: TypologieBareme; readonly typologieSite: Typologie;
  readonly toiture: "plate" | "pente";
}
export const DEFS_CAS: readonly DefCas[] = [
  { cle: "maison", libelle: "Maison individuelle 110 m² SHAB (R+1)", typologie: "maison", typologieSite: "maison_individuelle", toiture: "pente" },
  { cle: "bande", libelle: "3 maisons en bande (3 × 110 m², R+1, mitoyennes)", typologie: "maison", typologieSite: "individuel_groupe", toiture: "pente" },
  { cle: "collectif_r1", libelle: "Collectif R+1, 12 logements (Ascain, maquette proposée)", typologie: "collectif", typologieSite: "collectif", toiture: "plate" },
  { cle: "collectif_r4", libelle: "Collectif R+4, 30 logements (maquette proposée)", typologie: "collectif", typologieSite: "collectif", toiture: "plate" },
];

/** Collectif R+4 de 30 logements : terrain SYNTHÉTIQUE 60 × 40 m (2 400 m²), emprise 60 %, recul 4 m, 5 niveaux. */
export const ENTREE_R4_30: EntreePlanPropose = {
  contour_m: [[0, 0], [60, 0], [60, 40], [0, 40]],
  titre: "Collectif R+4 — 30 logements (terrain synthétique)",
  regles: { emprise_sol_max_pct: 60, recul_limites_m: 4 },
  programme: { nb_logements: 30, typologies: { T2: 8, T3: 14, T4: 8 }, niveaux: 5 },
};

/** Maquette JSON brute (format mimmoza.maquette-3d) réduite en plan par homothétie (×s), décalée de dx, ids préfixés. */
function homothetie(brut: Record<string, unknown>, s: number, dx = 0, prefixe = ""): Record<string, unknown> {
  const c = JSON.parse(JSON.stringify(brut)) as { pieces: { id: string; niveau: number; polygone_m: number[][]; surface_m2?: number }[]; ouvertures: { a: number[]; b: number[] }[]; escaliers?: { polygone_m: number[][] }[]; meubles?: unknown[] };
  const f = (q: number[]) => [q[0] * s + dx, q[1] * s];
  for (const p of c.pieces) { p.polygone_m = p.polygone_m.map(f); if (prefixe) p.id = `${p.niveau}-b/${prefixe}-${p.id}`; delete p.surface_m2; }
  for (const o of c.ouvertures) { o.a = f(o.a); o.b = f(o.b); }
  for (const e of c.escaliers ?? []) e.polygone_m = e.polygone_m.map(f);
  c.meubles = [];
  return c as unknown as Record<string, unknown>;
}

export interface MaquetteCas {
  readonly cle: CleCas; readonly maquette: Maquette; readonly logements: number; readonly niveaux: number;
  readonly sdpM2: number; readonly shabM2: number; readonly regleSurfaces: string;
  /** Cages d'escalier (plots) du collectif : sert seulement à la variante « + ascenseurs » du R+4. */
  readonly cages: number;
}

/**
 * Les 4 maquettes des cas types. Maison : maison de démonstration (public/visite-demo, 160 m², R+1) réduite en plan par
 * homothétie à 110 m² SHAB (APPROXIMATION : ouvertures réduites de même) ; bande : 3 de ces maisons accolées par leurs
 * pignons ; collectifs : maquettes proposées (planPropose) d'Ascain et du terrain synthétique R+4.
 */
export function maquettesCas(demoBrute: Record<string, unknown>): Record<CleCas, MaquetteCas> {
  const lire = (j: unknown): Maquette => { const r = lireMaquette(j); if (!r.ok) throw new Error(`maquette illisible : ${r.erreur}`); return r.maquette; };
  const demo = lire(demoBrute);
  const s = Math.sqrt(110 / surfaceHabitable(demo));
  const xs = demo.pieces.flatMap((p) => p.polygone_m.map((q) => q[0]));
  const largeur = (Math.max(...xs) - Math.min(...xs)) * s;
  const maison = lire(homothetie(demoBrute, s));
  const morceaux = [0, 1, 2].map((i) => homothetie(demoBrute, s, i * largeur, `M${i}`)) as unknown as { pieces: unknown[]; ouvertures: unknown[]; escaliers: unknown[] }[];
  const bande = lire({ ...morceaux[0], pieces: morceaux.flatMap((m) => m.pieces), ouvertures: morceaux.flatMap((m) => m.ouvertures), escaliers: morceaux.flatMap((m) => m.escaliers) });
  const niv = (m: Maquette) => new Set(m.pieces.map((p) => p.niveau)).size;
  const pieces = "maison : pièces jointives dessinées sans épaisseur de mur → SDP prise égale à la SHAB (hypothèse)";
  const prop = (cle: CleCas, e: EntreePlanPropose): MaquetteCas => {
    const r = proposerPlan(e);
    if (!r.ok) throw new Error(r.erreur);
    return { cle, maquette: r.maquette, logements: r.logements.length, niveaux: r.bilan.niveaux, sdpM2: r.bilan.sdp_approchee_m2, shabM2: r.bilan.shab_m2, cages: r.bilan.plots,
      regleSurfaces: "SDP approchée du dessin (nu intérieur des façades, refends, halls et paliers compris, avant déductions R.111-22) ; SHAB = pièces des logements" };
  };
  return {
    maison: { cle: "maison", maquette: maison, logements: 1, niveaux: niv(maison), sdpM2: surfaceHabitable(maison), shabM2: surfaceHabitable(maison), regleSurfaces: pieces, cages: 0 },
    bande: { cle: "bande", maquette: bande, logements: 3, niveaux: niv(bande), sdpM2: surfaceHabitable(bande), shabM2: surfaceHabitable(bande), regleSurfaces: pieces, cages: 0 },
    collectif_r1: prop("collectif_r1", ENTREE_ASCAIN),
    collectif_r4: prop("collectif_r4", ENTREE_R4_30),
  };
}

const r0 = (v: number) => Math.round(v);
const prixGrille = (ouvrage: string): number => { const g = GRILLE_STUDIO.find((x) => x.ouvrage === ouvrage); if (!g) throw new Error(ouvrage); return g.prixHT; };

export interface LigneComparaison {
  readonly cas: CleCas; readonly libelle: string; readonly zone: ZoneCas; readonly commune: string;
  readonly sdpM2: number; readonly shabM2: number; readonly sdpSurShab: number;
  /** € HT/m² SDP, arrondis à l'euro. */
  readonly base: number; readonly baseBas: number; readonly baseHaut: number;
  readonly site: number; readonly controle: number; readonly maquette: number; readonly moteur: number;
  /** Total HT de la maquette (lots 00 à 18 compris), au centime. */
  readonly totalMaquetteHT: number;
  /** Maquette lots 01 et 18 compris (pour mémoire). */
  readonly maquetteAvecVrd: number;
  /** R+4 seulement : maquette + 1 ascenseur par cage au prix de la grille (la maquette proposée ne dessine pas de gaine). */
  readonly maquetteAvecAscenseurs: number | null;
  readonly coefDepartement: number; readonly coefRegionSite: number; readonly typologieMaquette: string;
  /** Écarts au centre de la base (a), en %. */
  readonly ecarts: { readonly site: number; readonly controle: number; readonly maquette: number; readonly moteur: number };
}

/** Tableau complet (4 cas × 4 zones). Pur, déterministe. */
export function comparerBaremes(demoBrute: Record<string, unknown>): LigneComparaison[] {
  const cas = maquettesCas(demoBrute);
  const lignes: LigneComparaison[] = [];
  for (const def of DEFS_CAS) {
    const c = cas[def.cle];
    const q = quantifierMaquette(c.maquette, { meubles: [], logements: c.logements });
    for (const z of ZONES_CAS) {
      const ch = chiffrerMaquette(q, { departement: z.departement });
      const exclus = ch.lots.filter((l) => LOTS_HORS_BAREME.includes(l.code)).reduce((s, l) => s + (l.montantHT ?? 0), 0);
      const ref = referenceBareme({ typologie: def.typologie, niveaux: c.niveaux, zone: z.zone, coefIndexation: COEF_BT01_RELEVE });
      const ctl = referenceBareme({ typologie: def.typologie, niveaux: c.niveaux, zone: z.zone, coefIndexation: 1 });
      const site = estimerCoutConstruction({ ...HYPOTHESES_DEFAUT, typologie: def.typologieSite, gamme: "standard", sdp: c.sdpM2, niveaux: c.niveaux,
        typeToiture: def.toiture, vrdPct: 0, honorairesPct: 0, aleasPct: 0, parkingPlaces: 0, region: z.regionSite });
      const asc = def.cle === "collectif_r4"
        ? c.cages * (prixGrille("ascenseur") + Math.max(0, c.niveaux - 2) * prixGrille("ascenseur-arret-supplementaire")) * ch.coefficientRegional : null;
      const maquette = (ch.totalHT - exclus) / c.sdpM2;
      const base = ref.central_eur_m2_sdp;
      lignes.push({
        cas: def.cle, libelle: def.libelle, zone: z.zone, commune: z.commune, sdpM2: r0(c.sdpM2), shabM2: r0(c.shabM2), sdpSurShab: Math.round((c.sdpM2 / c.shabM2) * 100) / 100,
        base: r0(base), baseBas: r0(ref.bas_eur_m2_sdp), baseHaut: r0(ref.haut_eur_m2_sdp),
        site: r0(site.totalHT / c.sdpM2), controle: r0(ctl.central_eur_m2_sdp), maquette: r0(maquette), moteur: COUT_BATIMENT_REF_EUR_M2_SDP,
        totalMaquetteHT: Math.round(ch.totalHT * 100) / 100, maquetteAvecVrd: r0(ch.totalHT / c.sdpM2), maquetteAvecAscenseurs: asc === null ? null : r0(maquette + asc / c.sdpM2),
        coefDepartement: ch.coefficientRegional, coefRegionSite: site.meta.regionCoef, typologieMaquette: q.typologie.typologie,
        ecarts: { site: ecartPct(site.totalHT / c.sdpM2, base), controle: ecartPct(ctl.central_eur_m2_sdp, base), maquette: ecartPct(maquette, base), moteur: ecartPct(COUT_BATIMENT_REF_EUR_M2_SDP, base) },
      });
    }
  }
  return lignes;
}

/** Contrôle de cohérence : les copies figées de la base doivent rester celles relevées (garde). */
export const LIGNES_BASE_UTILISEES = { maison: BAREME_2026.maison_individuelle.standard, r2: BAREME_2026.collectif_r2.standard, r4: BAREME_2026.collectif_r4.standard, zones: COEFFICIENT_ZONE_2026 } as const;
