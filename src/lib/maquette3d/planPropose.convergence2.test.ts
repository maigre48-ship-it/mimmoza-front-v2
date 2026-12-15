// CONVERGENCE-3D-2 (15/12/2026) — « Mimmoza dessine » : mixité arrondie à l'entier supérieur (PLU d'Ascain, art. UC 2),
// hauteur d'étage de référence 2,70 m et combles non chiffrés (validés par Albé), surfaces nommées (SHAB / parties
// communes / surface de plancher approchée), entrées et dégagements entre 8 et 12 % de chaque logement.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  HAUTEUR_ETAGE_REFERENCE_M, PART_DEGAGEMENT_MAX, PART_DEGAGEMENT_MIN, llsMinimumMixite, niveauxDepuisHauteur, proposerPlan,
  type EntreePlanPropose, type ResultatPlanPropose,
} from "./planPropose.ts";
import { surfaceHabitable, surfacePartiesCommunes, estPartieCommune } from "./modele.ts";
import { ENTREE_ASCAIN } from "./__fixtures__/convergence-3d/ascain.ts";

type Ok = Extract<ResultatPlanPropose, { ok: true }>;
const ok = (e: EntreePlanPropose): Ok => {
  const r = proposerPlan(e);
  assert.ok(r.ok, r.ok ? "" : r.erreur);
  return r as Ok;
};
const piecesDe = (r: Ok, id: string, niveau: number) => r.maquette.pieces.filter((p) => p.niveau === niveau && p.titre.includes(`· ${id} (`));

describe("CONVERGENCE-3D-2 — mixité sociale arrondie à l'entier supérieur", () => {
  it("60 % de 12 = 7,2 → 8 ; 60 % de 10 = 6 exactement → 6 (tolérance flottante)", () => {
    assert.equal(llsMinimumMixite(12, 60), 8);
    assert.equal(llsMinimumMixite(10, 60), 6);
    assert.equal(llsMinimumMixite(10, 70), 7); // 0,7 × 10 = 7,000000000000001 en flottant
    assert.equal(llsMinimumMixite(100, 7), 7);
    assert.equal(llsMinimumMixite(3, 100 / 3), 1);
    assert.equal(llsMinimumMixite(5, 25), 2);
    assert.equal(llsMinimumMixite(4, 0), 0);
    assert.equal(llsMinimumMixite(0, 60), 0);
    assert.equal(llsMinimumMixite(5, 150), 5);
  });
  it("Ascain : 12 logements dont 8 LLS, même si le programme en annonce 7 (relevés au minimum du PLU, et c'est dit)", () => {
    const r = ok({ ...ENTREE_ASCAIN, programme: { ...ENTREE_ASCAIN.programme, nb_lls: 7 } });
    assert.equal(r.bilan.lls, 8);
    assert.equal(r.logements.filter((l) => l.lls).length, 8);
    assert.match(r.constats.join(" "), /7 LLS au programme, sous le minimum du PLU \(60 % de 12 = 7,2, arrondi à l'entier supérieur : 8\) : 8 LLS retenus/);
  });
  it("sans nombre au programme : 8 ; un programme plus social que le PLU est gardé", () => {
    assert.equal(ok({ ...ENTREE_ASCAIN, programme: { ...ENTREE_ASCAIN.programme, nb_lls: null } }).bilan.lls, 8);
    assert.equal(ok({ ...ENTREE_ASCAIN, programme: { ...ENTREE_ASCAIN.programme, nb_lls: 10 } }).bilan.lls, 10);
  });
});

describe("CONVERGENCE-3D-2 — hypothèses validées par Albé (15/12/2026)", () => {
  it("hauteur d'étage de référence 2,70 m : niveaux, altitudes, hauteur à l'égout", () => {
    assert.equal(HAUTEUR_ETAGE_REFERENCE_M, 2.7);
    assert.equal(niveauxDepuisHauteur(8.1, "egout").niveaux, 3); // 3 × 2,70 = 8,10 (2 niveaux à 2,80 m)
    assert.equal(niveauxDepuisHauteur(5.4, "egout").niveaux, 2);
    assert.match(niveauxDepuisHauteur(7, "egout").phrase, /2 niveaux de 2,70 m/);
    const r = ok(ENTREE_ASCAIN);
    assert.equal(r.bilan.hauteur_etage_m, 2.7);
    assert.equal(r.bilan.hauteur_egout_m, 5.4);
    const niveaux = r.plan["niveaux"] as { altitude: { valeur: number }; hauteurEtage: { valeur: number } }[];
    assert.deepEqual(niveaux.map((n) => n.altitude.valeur), [0, 2.7]);
    assert.ok(niveaux.every((n) => n.hauteurEtage.valeur === 2.7));
  });
  it("combles non chiffrés : dit dans les constats et dans la phrase de hauteur au faîtage", () => {
    assert.match(ok(ENTREE_ASCAIN).constats.join(" "), /combles non chiffrés/);
    assert.match(niveauxDepuisHauteur(10, "faitage").phrase, /combles non chiffrés/);
  });
});

describe("CONVERGENCE-3D-2 — surfaces nommées et cohérentes", () => {
  const r = ok(ENTREE_ASCAIN);
  it("SHAB = pièces des logements ; halls et paliers communs à part ; total des pièces = SHAB + communs", () => {
    const shab = r.logements.reduce((s, l) => s + l.surface_m2, 0);
    assert.equal(r.bilan.shab_m2, Math.round(shab));
    // Le « m² habitables » de la maquette (panneau Pièces) est la SHAB du bilan, plus les halls et paliers.
    assert.ok(Math.abs(surfaceHabitable(r.maquette) - shab) < 0.5, `${surfaceHabitable(r.maquette)} / ${shab}`);
    assert.ok(Math.abs(surfacePartiesCommunes(r.maquette) - r.bilan.parties_communes_m2) < 1);
    const toutes = r.maquette.pieces.reduce((s, p) => s + p.surface_m2, 0);
    assert.ok(Math.abs(toutes - r.bilan.surface_pieces_m2) < 1, `${toutes} / ${r.bilan.surface_pieces_m2}`);
    assert.ok(Math.abs(r.bilan.surface_pieces_m2 - (shab + r.bilan.parties_communes_m2 + r.bilan.plateaux_libres_m2)) <= 1);
    const cages = r.maquette.pieces.filter((p) => /^(Hall d'entrée|Palier) commun · bâtiment/.test(p.titre));
    assert.equal(cages.length, r.bilan.plots * r.bilan.niveaux);
    assert.ok(cages.every((p) => estPartieCommune(p)));
  });
  it("surface de plancher approchée ≥ pièces (murs intérieurs compris), dite dans les constats", () => {
    assert.ok(r.bilan.sdp_approchee_m2 >= r.bilan.surface_pieces_m2);
    assert.match(r.constats.join(" "), /surface habitable \d+ m² .* hors \d+ m² de halls et paliers communs ; surface de plancher approchée \d+ m²/);
  });
  it("un « Hall » de maison ou une « salle commune » restent habitables", () => {
    const p = (titre: string) => ({ titre, fonction: titre.toLowerCase() });
    assert.equal(estPartieCommune(p("Hall")), false);
    assert.equal(estPartieCommune(p("Salle commune")), false);
    assert.equal(estPartieCommune(p("Palier commun · bâtiment A")), true);
    assert.equal(estPartieCommune(p("Plateau libre (non affecté) · bâtiment B")), true);
  });
});

describe("CONVERGENCE-3D-2 — entrée / dégagement entre 8 et 12 % de chaque logement", () => {
  const programmes: [string, EntreePlanPropose][] = [
    ["Ascain (3 T2, 6 T3, 3 T4)", ENTREE_ASCAIN],
    ["T1 à T5", { ...ENTREE_ASCAIN, programme: { nb_logements: 10, typologies: { T1: 2, T2: 2, T3: 2, T4: 2, T5: 2 } } }],
    ["7 logements (plateau libre)", { ...ENTREE_ASCAIN, programme: { nb_logements: 7, typologies: { T2: 2, T3: 3, T4: 2 } } }],
    ["R+2, 9 logements", { ...ENTREE_ASCAIN, regles: { ...ENTREE_ASCAIN.regles, hauteur_max_m: 9 }, programme: { nb_logements: 9 } }],
  ];
  for (const [nom, e] of programmes) {
    it(nom, () => {
      const r = ok(e);
      assert.ok(r.logements.length >= 7);
      for (const l of r.logements) {
        const pieces = piecesDe(r, l.id, l.niveau);
        const entree = pieces.filter((p) => /^Entrée/.test(p.titre)).reduce((s, p) => s + p.surface_m2, 0);
        const part = entree / l.surface_m2;
        assert.ok(part >= PART_DEGAGEMENT_MIN && part <= PART_DEGAGEMENT_MAX, `${l.id} ${l.typologie} : entrée ${entree.toFixed(1)} m² / ${l.surface_m2} m² = ${(part * 100).toFixed(1)} %`);
        assert.ok(l.traversant);
        // Chaque chambre a au moins 9 m² (au nu intérieur).
        for (const c of pieces.filter((p) => /^Chambre/.test(p.titre))) assert.ok(c.surface_m2 >= 9, `${c.titre} ${c.surface_m2}`);
      }
    });
  }
});
