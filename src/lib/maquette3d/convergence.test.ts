// CONVERGENCE-3D-1 — lecture de la conception du chat vers « Mimmoza dessine », et interrupteur éteint par défaut.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  CONVERGENCE_3D_SITE_ACTIF, entreeDepuisConception, entreeDepuisPreparation, llsDuLibelle, niveauxDeGabarit, pointDeMesure,
  reculDeFormule, reglesDepuisConception, urlMaquettePlan,
} from "./convergence.ts";
import { proposerPlan } from "./planPropose.ts";
import { ASSIETTE_ASCAIN } from "./__fixtures__/convergence-3d/ascain.ts";

// Règles d'Ascain telles que la conception les stocke (RegleConception).
const REGLES_ASCAIN = [
  { cle: "hauteur_max_m", valeur: 7, unite: "m", statut: "confirme", source: "PLUi, art. UC 10", texte: "La hauteur des constructions ne peut excéder 7 m à l'égout du toit et 10 m au faîtage.", mesure_retenue: "égout du toit" },
  { cle: "emprise_sol_max_pct", valeur: 40, unite: "%", statut: "confirme", source: "PLUi, art. UC 9" },
  { cle: "pleine_terre_min_pct", valeur: 35, unite: "%", statut: "confirme", source: "PLUi, art. UC 13" },
  { cle: "recul_limites_formule", valeur: "H/2 minimum 3 m", unite: "", statut: "confirme", source: "PLUi, art. UC 7" },
  { cle: "recul_voie_m", valeur: null, unite: "m", statut: "manquant", source: "—" },
  { cle: "mixite_sociale_pct", valeur: 60, unite: "%", statut: "estime", source: "programme" },
];

const lat0 = 43.345;
const kx = 111_320 * Math.cos((lat0 * Math.PI) / 180);
const GEO_ASCAIN = { type: "Polygon", coordinates: [[...ASSIETTE_ASCAIN, ASSIETTE_ASCAIN[0]].map(([x, y]) => [-1.62 + x / kx, lat0 + y / 110_574])] };

describe("convergence 3D — interrupteur et adresses", () => {
  // TOUT-EN-LIGNE-1 (À VALIDER PAR ALBÉ) : la constante décide (false = comportement d'avant à l'octet ; true = reroutage).
  it("interrupteur du site : une constante booléenne", () => assert.equal(typeof CONVERGENCE_3D_SITE_ACTIF, "boolean"));
  it("adresse de la maquette d'un plan", () => {
    assert.equal(urlMaquettePlan("pabc123"), "/maquette-3d/pabc123");
    assert.equal(urlMaquettePlan("pabc123", "pro"), "/maquette-3d/pabc123?panneau=pro");
  });
});

describe("convergence 3D — lecture des règles", () => {
  it("point de mesure : valeur citée avec son point, mesure par secteur, premier mot", () => {
    assert.equal(pointDeMesure(REGLES_ASCAIN[0] as never), "egout");
    assert.equal(pointDeMesure({ cle: "hauteur_max_m", valeur: 10, texte: "7 m à l'égout et 10 m au faîtage" }), "faitage");
    assert.equal(pointDeMesure({ cle: "hauteur_max_m", valeur: 9, valeurs_par_secteur: [{ egout: 6, faitage: 9 }] }), "faitage");
    assert.equal(pointDeMesure({ cle: "hauteur_max_m", valeur: 12, texte: "mesurée à l'acrotère" }), "acrotere");
    assert.equal(pointDeMesure({ cle: "hauteur_max_m", valeur: 12 }), null);
  });
  it("recul par formule : H/2 avec un minimum", () => {
    assert.equal(reculDeFormule("H/2 minimum 3 m", 7), 3.5);
    assert.equal(reculDeFormule("H/2 min 4 m", 7), 4);
    assert.equal(reculDeFormule("au moins 5 m", null), 5);
    assert.equal(reculDeFormule("voir le règlement", 7), null);
  });
  it("règles d'Ascain : 7 m à l'égout, 40 %, 35 %, recul 3,5 m (H/2), voie inconnue", () => {
    assert.deepEqual(reglesDepuisConception(REGLES_ASCAIN), {
      hauteur_max_m: 7, point_mesure: "egout", niveaux_max: null, emprise_sol_max_pct: 40, recul_voie_m: null,
      recul_limites_m: 3.5, pleine_terre_min_pct: 35, mixite_sociale_pct: 60,
    });
  });
  it("gabarit et LLS lus dans les libellés", () => {
    assert.equal(niveauxDeGabarit("R+1"), 2);
    assert.equal(niveauxDeGabarit("R + 2 + combles"), 3);
    assert.equal(niveauxDeGabarit("RDC"), 1);
    assert.equal(niveauxDeGabarit("plots"), null);
    assert.equal(llsDuLibelle("12 logements dont 7 LLS"), 7);
    assert.equal(llsDuLibelle("40 logements sociaux"), 40);
    assert.equal(llsDuLibelle("12 logements"), null);
  });
});

describe("convergence 3D — de la conception du chat à la maquette (Ascain)", () => {
  it("conception (agent_conceptions) → plan proposé R+1, 12 logements, 8 LLS (libellé « 7 LLS » relevé au minimum du PLU), dans l'assiette", () => {
    const e = entreeDepuisConception({
      idu: "64065000AI0002", commune: "Ascain",
      parcelle: { idu: "64065000AI0002", geometrie: GEO_ASCAIN },
      regles: REGLES_ASCAIN,
      programme: { nb_logements: 12, typologies: { T2: 3, T3: 6, T4: 3 }, gabarit: "R+1", libelle: "12 logements dont 7 LLS" },
    });
    assert.equal(e.titre, "Proposition Mimmoza — Ascain, parcelle 64065000AI0002");
    assert.equal(e.programme.niveaux, 2);
    assert.equal(e.programme.nb_lls, 7);
    const r = proposerPlan(e);
    assert.ok(r.ok, r.ok ? "" : r.erreur);
    if (!r.ok) return;
    assert.equal(r.bilan.niveaux, 2);
    assert.equal(r.bilan.logements_places, 12);
    assert.equal(r.bilan.lls, 8); // CONVERGENCE-3D-2 : 60 % de 12 = 7,2 → 8 (art. UC 2), au-dessus des 7 du libellé
    assert.ok(r.bilan.recul_min_mesure_m >= 3.5);
    assert.ok(r.bilan.emprise_pct <= 40);
  });
  it("3D préparée (studio_preparations) → même proposition (programme « 12 logements dont 7 LLS », typologies supposées)", () => {
    const e = entreeDepuisPreparation({
      idu: "64065000AI0002", commune: "Ascain", geometrie: GEO_ASCAIN, regles: REGLES_ASCAIN, gabaritNiveaux: 2,
      programme: { logements: 12, libelle: "12 logements dont 7 LLS" },
    });
    const r = proposerPlan(e);
    assert.ok(r.ok, r.ok ? "" : r.erreur);
    if (!r.ok) return;
    assert.equal(r.bilan.logements_places, 12);
    assert.equal(r.bilan.lls, 8); // CONVERGENCE-3D-2 : minimum du PLU arrondi à l'entier supérieur
    assert.match(r.constats.join(" "), /Typologies non précisées/);
  });
});
