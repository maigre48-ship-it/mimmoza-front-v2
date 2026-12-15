// CONVERGENCE-3D-1 — « Mimmoza dessine » : plan indicatif sur l'assiette d'Ascain (AI0001 + AI0002, 2 349 m², zone UC,
// 7 m à l'égout → R+1, emprise 40 %, pleine terre 35 %, 12 logements dont 8 LLS : 60 % de 12 = 7,2 → 8, art. UC 2).
// Géométrie SYNTHÉTIQUE de même surface (AI0002 2 283 m² + AI0001 66 m² accolée) : le contour réel du cadastre n'est pas
// dans le dépôt ; la proposition réelle part du GeoJSON de la conception (agent_conceptions.parcelle).
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { proposerPlan, niveauxDepuisHauteur, listeTypologies, MENTION_PROPOSITION, PROFONDEUR_PLOT_M } from "./planPropose.ts";
import { dansPolygone, lireMaquette } from "./modele.ts";
import { distanceSignee } from "./placementParcelle.ts";
import { surfacePolygone } from "./parcelle.ts";
import { amenagerAutomatiquement } from "./amenagementAuto.ts";
import { ASSIETTE_ASCAIN, ENTREE_ASCAIN } from "./__fixtures__/convergence-3d/ascain.ts";
import { CATALOGUE_INTEGRE } from "./catalogue.ts";

describe("Mimmoza dessine — plan proposé (Ascain)", () => {
  const r = proposerPlan(ENTREE_ASCAIN);
  it("produit un plan constructible, marqué proposition indicative", () => {
    assert.ok(r.ok, r.ok ? "" : r.erreur);
    if (!r.ok) return;
    assert.equal(r.plan["version"], "mimmoza.plan-reconnu/1");
    assert.equal(r.plan["origine"], "proposition-mimmoza");
    assert.equal(r.mention, MENTION_PROPOSITION);
    assert.ok(r.constats.includes(MENTION_PROPOSITION));
    assert.ok(r.maquette.avertissementsSource?.includes(MENTION_PROPOSITION));
    assert.equal(r.maquette.source, "plan");
  });
  it("7 m à l'égout → R+1 (2 niveaux), 12 logements, 8 LLS", () => {
    if (!r.ok) return assert.fail();
    assert.equal(r.bilan.niveaux, 2);
    assert.deepEqual(r.maquette.niveaux.map((n) => n.niveau), [0, 1]);
    assert.equal(r.bilan.logements_places, 12);
    assert.equal(r.logements.length, 12);
    assert.equal(r.logements.filter((l) => l.lls).length, 8);
    assert.deepEqual(
      Object.fromEntries(["T2", "T3", "T4"].map((t) => [t, r.logements.filter((l) => l.typologie === t).length])),
      { T2: 3, T3: 6, T4: 3 },
    );
    assert.ok(r.bilan.hauteur_egout_m <= 7);
  });
  it("respecte l'emprise (40 %) et laisse de quoi faire 35 % de pleine terre", () => {
    if (!r.ok) return assert.fail();
    assert.ok(r.bilan.emprise_pct <= 40, `emprise ${r.bilan.emprise_pct}`);
    assert.ok(r.bilan.libre_pct >= 35);
    assert.equal(r.bilan.surface_parcelle_m2, 2349);
  });
  it("chaque bâtiment est dans l'assiette, à 3 m au moins de toutes les limites", () => {
    if (!r.ok) return assert.fail();
    assert.ok((r.maquette.dalles ?? []).length >= 2);
    for (const d of r.maquette.dalles ?? []) {
      for (const p of d.polygone_m) assert.ok(distanceSignee(p, ASSIETTE_ASCAIN) >= 3 - 1e-6, `coin ${p} à ${distanceSignee(p, ASSIETTE_ASCAIN)} m`);
    }
    assert.ok(r.bilan.recul_min_mesure_m >= 3);
    assert.deepEqual(r.maquette.parcelle_m, ASSIETTE_ASCAIN);
  });
  it("logements découpés par typologie : séjour, chambres (T−1), salle d'eau, entrée ; surfaces mesurées plausibles", () => {
    if (!r.ok) return assert.fail();
    for (const l of r.logements) {
      const pieces = r.maquette.pieces.filter((p) => p.niveau === l.niveau && p.titre.includes(`· ${l.id} (`));
      const ch = pieces.filter((p) => /^Chambre/.test(p.titre)).length;
      assert.equal(ch, Number(l.typologie.slice(1)) - 1, `${l.id} ${l.typologie}`);
      assert.ok(pieces.some((p) => /^Séjour/.test(p.titre)));
      assert.ok(pieces.some((p) => /^Salle d'eau/.test(p.titre)));
      assert.ok(pieces.some((p) => /^Entrée/.test(p.titre)));
      assert.ok(l.surface_m2 > 35 && l.surface_m2 < 130, `${l.id} ${l.surface_m2}`);
      if (l.lls) assert.ok(pieces.every((p) => p.titre.includes("LLS")));
    }
  });
  it("une cage d'escalier par plot : volée droite au rez, trémie à l'étage, portes de cage et fenêtres", () => {
    if (!r.ok) return assert.fail();
    assert.equal(r.maquette.escaliers.length, r.bilan.plots);
    assert.ok(r.maquette.escaliers.every((e) => e.niveau === 0));
    assert.ok(r.maquette.ouvertures.filter((o) => o.niveau === 0 && o.type === "porte").length >= 12 + r.bilan.plots);
    assert.ok(r.maquette.ouvertures.filter((o) => o.type === "fenetre" || o.type === "baie").length >= 24);
    // Façades, refends et cloisons sur les deux niveaux.
    for (const n of [0, 1]) {
      const murs = (r.maquette.murs ?? []).filter((m) => m.niveau === n);
      assert.equal(murs.filter((m) => m.nature === "facade").length, 4 * r.bilan.plots);
      assert.ok(murs.some((m) => m.nature === "cloison"));
    }
  });
  it("relue comme un fichier de maquette (planLocal / page /maquette-3d) sans perte des pièces ni des escaliers", () => {
    if (!r.ok) return assert.fail();
    const lu = lireMaquette(JSON.parse(JSON.stringify({ ...r.maquette, format: "mimmozia.maquette-3d", version: 1 })));
    assert.ok(lu.ok);
    if (!lu.ok) return;
    assert.equal(lu.maquette.pieces.length, r.maquette.pieces.length);
    assert.equal(lu.maquette.escaliers.length, r.maquette.escaliers.length);
    assert.equal(lu.maquette.parcelle_m?.length, ASSIETTE_ASCAIN.length);
  });
  it("se meuble : lits dans les chambres, sans meuble hors de la parcelle", () => {
    if (!r.ok) return assert.fail();
    const a = amenagerAutomatiquement(r.maquette, [], CATALOGUE_INTEGRE);
    assert.ok(a.meubles.length > 50, `${a.meubles.length} meubles`);
    assert.ok(a.meubles.every((m) => dansPolygone(m.x, m.y, ASSIETTE_ASCAIN)));
    assert.ok(a.meubles.some((m) => /lit/i.test(m.catalogue)));
  });
});

describe("Mimmoza dessine — règles", () => {
  it("niveaux : égout, faîtage (3 m de comble), acrotère, point inconnu lu comme l'égout", () => {
    assert.equal(niveauxDepuisHauteur(7, "egout").niveaux, 2);
    assert.equal(niveauxDepuisHauteur(9, "egout").niveaux, 3);
    assert.equal(niveauxDepuisHauteur(9, "faitage").niveaux, 2);
    assert.equal(niveauxDepuisHauteur(9, "acrotere").niveaux, 3);
    assert.match(niveauxDepuisHauteur(7, null).phrase, /le plus restrictif/);
  });
  it("typologies absentes : répartition supposée et dite", () => {
    const c: string[] = [];
    const l = listeTypologies({ nb_logements: 8 }, c);
    assert.equal(l.length, 8);
    assert.match(c.join(" "), /supposée/);
  });
  it("mixité sans nombre donné : part arrondie au-dessus", () => {
    const r = proposerPlan({ ...ENTREE_ASCAIN, programme: { nb_logements: 12, typologies: { T2: 3, T3: 6, T4: 3 } } });
    assert.ok(r.ok);
    if (r.ok) assert.equal(r.bilan.lls, 8); // 60 % de 12 = 7,2 → 8
  });
  it("programme trop grand : logements retirés et c'est dit, emprise toujours respectée", () => {
    const r = proposerPlan({ ...ENTREE_ASCAIN, programme: { nb_logements: 40, typologies: { T3: 40 } } });
    assert.ok(r.ok);
    if (!r.ok) return;
    assert.ok(r.bilan.logements_places < 40);
    assert.ok(r.bilan.emprise_pct <= 40);
    assert.match(r.constats.join(" "), /Programme réduit/);
  });
  it("parcelle trop petite : refus motivé", () => {
    const r = proposerPlan({ ...ENTREE_ASCAIN, contour_m: [[0, 0], [14, 0], [14, 14], [0, 14]] });
    assert.equal(r.ok, false);
    if (!r.ok) assert.match(r.erreur, /ne tien/);
  });
  it("GeoJSON en degrés (Polygon) : même surface à 1 % près", () => {
    const lat0 = 43.345;
    const lon0 = -1.62;
    const kx = 111_320 * Math.cos((lat0 * Math.PI) / 180);
    const ky = 110_574;
    const ring = [...ASSIETTE_ASCAIN, ASSIETTE_ASCAIN[0]].map(([x, y]) => [lon0 + x / kx, lat0 + y / ky]);
    const r = proposerPlan({ ...ENTREE_ASCAIN, contour_m: undefined, parcelle: { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [ring] } } });
    assert.ok(r.ok);
    if (r.ok) assert.ok(Math.abs(r.bilan.surface_parcelle_m2 - Math.abs(surfacePolygone(ASSIETTE_ASCAIN))) < 25);
  });
  it("profondeur des plots fixe (12 m)", () => assert.equal(PROFONDEUR_PLOT_M, 12));
});
