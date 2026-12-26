// src/lib/maquette3d/plansConformes2.test.ts
// PLANS-CONFORMES-2 (19/12/2026) — deux variantes ÉTEINTES de la proposition Mimmoza (planPropose) :
//   · chambre accessible « économe » : logements accessibles désignés (≥ 20 %, au moins un ; rez sans ascenseur), chambre
//     principale de 2,85 × 4,20 m dans ceux-là seulement, largeur des logements inchangée ;
//   · escalier demi-tournant (8 + 8 marches, palier intermédiaire de 1,20 m) dans la cage actuelle ;
// et leur lecture par la 3D / l'IFC / le contrôle PMR M10 (géométrie partagée geometrieDemiTournant).

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  CHAMBRE_ACCESSIBLE_AXE_M, GIRON_ESCALIER_M, LARGEUR_CAGE_M, LARGEUR_DEMI_TOURNANT_M, LARGEUR_VOLEE_M, LONGUEUR_DEMI_TOURNANT_M,
  LONGUEUR_VOLEE_DEMI_M, MAIN_COURANTE_M, MARCHES_ETAGE, MARCHES_VOLEE_1, MARCHES_VOLEE_2, PALIER_INTERMEDIAIRE_M, PROFONDEUR_PLOT_M,
  VARIANTE_CHAMBRE_ACCESSIBLE, VARIANTE_ESCALIER, proposerPlan,
} from "./planPropose.ts";
import { ENTREE_ASCAIN } from "./__fixtures__/convergence-3d/ascain.ts";
import { ENTREE_R4_30 } from "../chiffrage/comparaisonBaremes.ts";
import { geometrieDemiTournant, lireMaquette, type Escalier } from "./modele.ts";
import { maquetteVersFichier } from "./maquetteComplete.ts";
import { ifcDepuisMaquette } from "../maquette3d-bim/ifcMaquette.ts";
import { controlerIfc } from "../maquette3d-bim/ifcControle.ts";
import { quantifierMaquette } from "../maquette3d-bim/quantitatifMaquette.ts";
import { chiffrerMaquette } from "../maquette3d-bim/chiffrageMaquetteBim.ts";
import { chambreAccueilleLitEtCercle, controlerPmr, cotesRectangle } from "../../../supabase/functions/_shared/plans/pmr/controlePmr.ts";

const total = (m: Parameters<typeof quantifierMaquette>[0]) => chiffrerMaquette(quantifierMaquette(m, { meubles: [] }), { departement: "64" }).totalHT;
const statuts = (m: Parameters<typeof controlerPmr>[0]["maquette"]) => Object.fromEntries(controlerPmr({ maquette: m, hauteurEtageM: 2.7 }).points.map((x) => [x.id, x.statut]));

// À VALIDER PAR ALBÉ (PMR-OUVERTURE-1) : la chambre accessible « économe » est ALLUMÉE par défaut (avant : les deux
// variantes éteintes, défaut = « droit » / « aucune ») ; l'escalier reste « droit ». « avant » = option explicite « aucune ».
describe("PLANS-CONFORMES-2 — interrupteurs", () => {
  it("escalier éteint (« droit ») ; chambre accessible allumée (« econome ») : défaut = option explicite « droit » / « econome »", () => {
    assert.equal(VARIANTE_ESCALIER, "droit");
    assert.equal(VARIANTE_CHAMBRE_ACCESSIBLE, "econome");
    const a = proposerPlan(ENTREE_ASCAIN);
    const b = proposerPlan({ ...ENTREE_ASCAIN, variantes: { escalier: "droit", chambre_accessible: "econome" } });
    assert.deepEqual(a, b);
    const z = proposerPlan({ ...ENTREE_ASCAIN, variantes: { chambre_accessible: "aucune" } });
    assert.ok(z.ok);
    if (!z.ok) return;
    assert.ok(z.maquette.pieces.every((p) => !/accessible PMR/.test(p.titre)));
    assert.equal(z.bilan.logements_accessibles, undefined);
    assert.ok(z.logements.every((l) => l.accessible === undefined));
  });
});

describe("PLANS-CONFORMES-2 — chambre accessible, variante économe", () => {
  const avant = proposerPlan({ ...ENTREE_ASCAIN, variantes: { chambre_accessible: "aucune" } });
  const p = proposerPlan({ ...ENTREE_ASCAIN, variantes: { chambre_accessible: "econome" } });
  assert.ok(avant.ok && p.ok);
  if (!avant.ok || !p.ok) return;

  it("Ascain (R+1, sans ascenseur) : 2 logements du rez désignés (20 % de 6, au moins un), un par bâtiment", () => {
    assert.deepEqual(p.bilan.logements_accessibles, ["A01", "B01"]);
    assert.deepEqual(p.logements.filter((l) => l.accessible).map((l) => [l.id, l.niveau]), [["A01", 0], ["B01", 0]]);
    assert.ok(p.constats.some((c) => /^Logements accessibles \(CCH R\.162-4.*du rez-de-chaussée\) : A01, B01 ; chambre principale de 2,85 × 4,20 m au moins/.test(c)));
  });

  it("chambre principale 2,85 × 4,20 m (≥ 2,80 × 4,10) dans les logements désignés ; les autres logements inchangés", () => {
    for (const id of ["A01", "B01"]) {
      const ch1 = p.maquette.pieces.find((x) => x.niveau === 0 && x.titre.startsWith(`Chambre 1 · ${id} (`))!;
      assert.match(ch1.titre, /accessible PMR\)$/);
      const r = cotesRectangle(ch1.polygone_m)!;
      assert.deepEqual([r.l, r.L], [CHAMBRE_ACCESSIBLE_AXE_M - 0.15, 4.2]);
      assert.ok(chambreAccueilleLitEtCercle(r.l, r.L));
    }
    const autres = (q: typeof p) => q.maquette.pieces.filter((x) => !/A01|B01/.test(x.titre)).map((x) => [x.id, x.polygone_m]);
    assert.deepEqual(autres(p), autres(avant));
  });

  it("trame, surfaces et chiffrage inchangés (largeur des logements inchangée) ; M10 : chambre conforme, 0 point non conforme", () => {
    for (const k of ["shab_m2", "emprise_m2", "sdp_approchee_m2", "parties_communes_m2"] as const) assert.equal(p.bilan[k], avant.bilan[k], k);
    assert.deepEqual(p.logements.map((l) => l.surface_m2), avant.logements.map((l) => l.surface_m2));
    assert.deepEqual(p.maquette.dalles, avant.maquette.dalles);
    assert.equal(total(p.maquette), 1599341.19);
    const c = controlerPmr({ maquette: p.maquette, hauteurEtageM: 2.7 });
    const ch = c.points.find((x) => x.id === "chambre")!;
    assert.equal(ch.statut, "conforme");
    assert.match(ch.mesure, /désignés accessibles \(2 pour 2 exigé\(s\) : A01, B01\)/);
    assert.equal(c.compte.non_conforme, 0);
    assert.equal(statuts(avant.maquette).chambre, "non_conforme", "sans désignation, la règle d'avant (tous les logements du rez)");
  });

  it("R+4 (ascenseur exigé) : tous les logements concernés → 6 désignés sur 30 ; chambre conforme, reste l'ascenseur", () => {
    const r = proposerPlan({ ...ENTREE_R4_30, variantes: { chambre_accessible: "econome" } });
    assert.ok(r.ok);
    if (!r.ok) return;
    assert.equal(r.bilan.logements_accessibles?.length, 6);
    const s = statuts(r.maquette);
    assert.equal(s.chambre, "conforme");
    assert.equal(s.ascenseur, "non_conforme");
  });

  it("M10 : moins de logements désignés que le minimum → non conforme", () => {
    const sans = { ...p.maquette, pieces: p.maquette.pieces.map((x) => (/B01/.test(x.titre) ? { ...x, titre: x.titre.replace(", accessible PMR", "") } : x)) };
    const ch = controlerPmr({ maquette: sans, hauteurEtageM: 2.7 }).points.find((x) => x.id === "chambre")!;
    assert.equal(ch.statut, "non_conforme");
    assert.match(ch.mesure, /\(1 pour 2 exigé\(s\) : A01\)/);
  });
});

describe("PLANS-CONFORMES-2 — escalier demi-tournant 8 + 8", () => {
  it("règles : 8 + 8 marches de 16,875 cm, giron 28 cm, palier ≥ largeur de volée, tient dans la cage (2,80 × 11,70 m utiles)", () => {
    assert.equal(MARCHES_VOLEE_1 + MARCHES_VOLEE_2, MARCHES_ETAGE);
    assert.deepEqual([MARCHES_VOLEE_1, MARCHES_VOLEE_2], [8, 8]);
    assert.equal(LONGUEUR_VOLEE_DEMI_M, 2.24);
    assert.ok(PALIER_INTERMEDIAIRE_M >= LARGEUR_VOLEE_M);
    assert.ok(LARGEUR_VOLEE_M - 2 * MAIN_COURANTE_M >= 1 - 1e-9);
    assert.equal(LARGEUR_DEMI_TOURNANT_M, 2.6);
    assert.equal(LONGUEUR_DEMI_TOURNANT_M, 3.44);
    assert.ok(LARGEUR_DEMI_TOURNANT_M <= LARGEUR_CAGE_M - 0.2);
    // Palier d'étage devant l'escalier : jusqu'aux portes palières (≤ 7,45 m de la façade avant) et au-delà.
    assert.ok(PROFONDEUR_PLOT_M - 0.15 - LONGUEUR_DEMI_TOURNANT_M >= 7.45 + 0.9);
  });

  const avant = proposerPlan(ENTREE_ASCAIN);
  const p = proposerPlan({ ...ENTREE_ASCAIN, variantes: { escalier: "demi_tournant" } });
  assert.ok(avant.ok && p.ok);
  if (!avant.ok || !p.ok) return;

  it("Ascain : 3 demi-tournants (un par cage), 2,60 × 3,44 m, palier 1,20 m, 16 marches ; logements inchangés", () => {
    assert.equal(p.maquette.escaliers.length, 3);
    for (const e of p.maquette.escaliers) {
      assert.equal(e.forme, "demi_tournant");
      assert.equal(e.marches, 16);
      assert.equal(e.palier_m, 1.2);
      const r = cotesRectangle(e.polygone_m)!;
      assert.deepEqual([r.l, r.L], [2.6, 3.44]);
      const g = geometrieDemiTournant(e, 2.7);
      assert.ok(g.explicite);
      assert.deepEqual([g.marches1, g.marches2, g.contremarches], [8, 8, 16]);
      assert.ok(Math.abs(g.giron1 - GIRON_ESCALIER_M) < 1e-3 && Math.abs(g.giron2 - GIRON_ESCALIER_M) < 1e-3, "coordonnées arrondies au millimètre");
      assert.equal(g.blocs.at(-1)!.rang, 16);
      assert.equal(g.blocPalier.rang, 8);
    }
    assert.deepEqual(p.logements, avant.logements);
    for (const k of ["shab_m2", "emprise_m2", "parties_communes_m2"] as const) assert.equal(p.bilan[k], avant.bilan[k], k);
    assert.equal(p.bilan.sdp_approchee_m2, 1082, "trémies de 2,60 × 3,44 m au lieu de 1,20 × 4,48 m (1 093 m²)");
    assert.ok(p.constats.some((c) => /Escalier commun : demi-tournant, deux volées de 8 et 8 marches de 16,9 cm .*palier intermédiaire de 1,20 m ; bloc de 2,60 × 3,44 m/.test(c)));
  });

  it("total Ascain HT inchangé (volée chiffrée à l'unité, palier compris)", () => {
    assert.equal(total(p.maquette), 1599341.19);
  });

  it("contrôle M10 : giron lu sur chaque volée (28 cm), hauteur de marche, largeur, palier d'étage de 2,80 m", () => {
    const c = controlerPmr({ maquette: p.maquette, hauteurEtageM: 2.7 });
    const pt = (id: string) => c.points.find((x) => x.id === id)!;
    assert.equal(pt("escalier_giron").statut, "conforme");
    assert.match(pt("escalier_giron").mesure, /≈ 28 cm \(demi-tournant : volées de 2,24 m pour 8 et 8 marches, palier intermédiaire de 1,20 m\)/);
    assert.equal(pt("escalier_contremarche").statut, "conforme");
    assert.equal(pt("escalier_largeur").statut, "conforme");
    assert.equal(pt("circulations_communes").statut, "conforme");
    assert.match(pt("circulations_communes").mesure, /^2,80 m de passage libre/);
  });

  it("IFC : chaque IfcStair demi-tournant = 16 marches de 0,28 m + un palier de 1,20 × 2,60 m ; syntaxe contrôlée", () => {
    const f = ifcDepuisMaquette(p.maquette, { empreinte: "plans-conformes-2", emisLe: "2026-12-19", titre: "Ascain" });
    assert.equal(f.resume.escaliers, 3);
    const lignes = f.texte.split("\n");
    assert.equal(lignes.filter((l) => /IFCRECTANGLEPROFILEDEF\(\.AREA\.,\$,#\d+,0\.28\d*,1\.2\d*\);/.test(l)).length, 3 * 16);
    assert.equal(lignes.filter((l) => /IFCRECTANGLEPROFILEDEF\(\.AREA\.,\$,#\d+,1\.2\d*,2\.6\d*\);/.test(l)).length, 3);
    assert.equal(lignes.filter((l) => /IFCSTAIR\(.*\.HALF_TURN_STAIR\.\);/.test(l)).length, 3);
    assert.ok(!f.resume.constats.some((x) => /emprise seule/.test(x)));
    assert.equal(controlerIfc(f.texte).valide, true);
  });

  it("aller-retour de la maquette (export puis lecture) : palier_m gardé, même contrôle M10", () => {
    const relu = lireMaquette(JSON.parse(JSON.stringify(maquetteVersFichier(p.maquette))));
    assert.ok(relu.ok);
    if (!relu.ok) return;
    assert.deepEqual(relu.maquette.escaliers.map((e) => e.palier_m), [1.2, 1.2, 1.2]);
    assert.deepEqual(statuts(relu.maquette), statuts(p.maquette));
  });

  it("demi-tournant d'un plan importé (sans palier_m) : convention de la 3D d'avant (palier = min(largeur, L ÷ 3), palier compté)", () => {
    const e: Escalier = { niveau: 0, polygone_m: [[0, 0], [4, 0], [4, 2.4], [0, 2.4]], montee: [1, 0], forme: "demi_tournant", tournant: "gauche", largeur_m: 1.1, marches: 17 };
    const g = geometrieDemiTournant(e, 2.7);
    assert.equal(g.explicite, false);
    assert.equal(g.palier, 1.1);
    assert.deepEqual([g.marches1, g.marches2, g.contremarches, g.blocPalier.rang], [8, 8, 17, 9]);
    assert.ok(Math.abs(g.giron1 - 2.9 / 8) < 1e-9);
  });
});
