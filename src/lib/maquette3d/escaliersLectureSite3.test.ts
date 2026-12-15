// src/lib/maquette3d/escaliersLectureSite3.test.ts — ESCALIERS-RACCORD-1
// Raccord du contrat `escaliers` du paquet importPlans (LECTURE-ESCALIERS-1, branche site lecture-site-3) à la
// maquette 3D, de bout en bout : PlanReconnu RÉEL du paquet (fixtures __fixtures__/lecture-site-3/, DXF synthétiques
// lus par le paquet, voir generer.mjs) → maquetteDepuisPlanReconnu → escaliers placés (volées liées assemblées),
// trémie de l'étage, « Meubler » qui ne pose rien dessus, export maquette-complete relu à l'identique.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { estVoleePaquet, lireEscaliersListe, PREFIXE_VOLEE_PAQUET } from "./escaliersPlan.ts";
import { maquetteDepuisPlanReconnu } from "./depuisPlan.ts";
import { amenagerAutomatiquement } from "./amenagementAuto.ts";
import { CATALOGUE_INTEGRE, estEscalier } from "./catalogue.ts";
import { arriveeEscalier, dansPolygone, lireMaquette, tremieDans, type Maquette, type Pt } from "./modele.ts";
import { maquetteComplete } from "./maquetteComplete.ts";
import { EXTERIEUR_DEFAUT } from "./exterieur.ts";

type Obj = Record<string, unknown>;

const fixture = (nom: string): Obj =>
  JSON.parse(readFileSync(new URL(`./__fixtures__/lecture-site-3/plan-${nom}.json`, import.meta.url), "utf8")) as Obj;
const cadre = (p: readonly Pt[]) => [Math.min(...p.map((q) => q[0])), Math.min(...p.map((q) => q[1])), Math.max(...p.map((q) => q[0])), Math.max(...p.map((q) => q[1]))];
const volees = (plan: Obj): Obj[] => (plan["niveaux"] as Obj[]).flatMap((n) => (Array.isArray(n["escaliers"]) ? (n["escaliers"] as Obj[]) : []));

function convertir(nom: string): { maquette: Maquette; constats: readonly string[] } {
  const r = maquetteDepuisPlanReconnu(fixture(nom), `maison-${nom}.dxf`);
  assert.ok(r.ok, r.ok ? "" : r.erreur);
  return r as { maquette: Maquette; constats: readonly string[] };
}

/** Trémie de l'étage : l'escalier monte jusqu'au plancher du dessus, et ce plancher peut la percer (sol d'une pièce). */
function tremieOuverte(m: Maquette, e: Maquette["escaliers"][number]): boolean {
  const ordre = [...m.niveaux].sort((a, b) => a.niveau - b.niveau);
  const i = ordre.findIndex((n) => n.niveau === e.niveau);
  const haut = ordre[i + 1];
  if (!haut) return false;
  return m.pieces.some((p) => p.niveau === haut.niveau && tremieDans(e.polygone_m, p.polygone_m) !== null);
}

/** « Meubler » : aucun escalier en double, aucun meuble sur l'escalier (son niveau) ni sur sa trémie (niveau du dessus). */
function verifierMeubler(m: Maquette): void {
  const parId = new Map(CATALOGUE_INTEGRE.map((a) => [a.id, a]));
  const a = amenagerAutomatiquement(m, [], CATALOGUE_INTEGRE);
  assert.equal(a.meubles.filter((x) => estEscalier(parId.get(x.catalogue)!)).length, 0, "pas d'escalier proposé en double");
  assert.ok(a.meubles.length > 0, "les pièces sont quand même meublées");
  for (const x of a.meubles) for (const e of m.escaliers) {
    if (x.niveau !== e.niveau && x.niveau !== e.niveau + 1) continue;
    assert.ok(!dansPolygone(x.x, x.y, e.polygone_m), `${x.catalogue} (niveau ${x.niveau}) posé sur l'escalier ou sa trémie`);
  }
}

/** Export maquette-complete (format mimmozia.maquette-3d v1 dans l'instantané), relu à l'identique. */
function verifierExport(m: Maquette): void {
  const c = maquetteComplete({ maquette: m, meubles: [], finitions: {}, exterieur: EXTERIEUR_DEFAUT, cree_le: "2026-12-12T02:00:00.000Z", empreinte_glb: "sha256:" + "0".repeat(64) });
  const relu = lireMaquette(JSON.parse(JSON.stringify(c.maquette)));
  assert.ok(relu.ok);
  if (relu.ok) assert.deepEqual(relu.maquette.escaliers, m.escaliers);
}

describe("contrat lecture-site-3 : forme réelle des volées du paquet", () => {
  it("chaque entrée de niveaux[i].escaliers est une volée mimmoza.plan-reconnu.escalier/1 (départ, montée unitaire, Valeur<number>, emprise)", () => {
    for (const nom of ["droite-r1", "quart-r1", "demi-r1", "etage-seul", "lecture-site-3-test"]) {
      const vs = volees(fixture(nom));
      assert.ok(vs.length > 0, nom);
      for (const v of vs) {
        assert.ok(estVoleePaquet(v), nom);
        assert.ok(String(v["version"]).startsWith(PREFIXE_VOLEE_PAQUET));
        const m = v["montee"] as { x: number; y: number };
        assert.ok(Math.abs(Math.hypot(m.x, m.y) - 1) < 1e-3, "montée unitaire");
        for (const k of ["largeur", "longueur", "marches", "giron"]) assert.equal(typeof (v[k] as Obj)["valeur"], "number", k);
        assert.equal((v["emprise"] as unknown[]).length, 4);
        assert.ok(Array.isArray(v["voleesLiees"]) && Array.isArray(v["superposeeA"]));
        assert.ok(!("niveau" in v), "pas de numéro de niveau : la volée est rangée sous son niveau");
      }
    }
  });
});

describe("PlanReconnu lecture-site-3 → maquette 3D (bout en bout)", () => {
  it("volée droite au RDC, redessinée à l'étage : placée une fois au RDC, trémie de l'étage, rien dessus, export", () => {
    const { maquette: m, constats } = convertir("droite-r1");
    assert.equal(m.escaliers.length, 1, JSON.stringify(m.escaliers));
    const e = m.escaliers[0];
    assert.equal(e.niveau, 0);
    assert.equal(e.forme, "droit");
    assert.deepEqual(e.montee, [0, 1]);
    assert.equal(e.marches, 12);
    assert.deepEqual(cadre(e.polygone_m), [5.55, 1, 6.55, 4]);
    assert.ok(constats.some((c) => /1 escalier dessiné sur deux niveaux/.test(c)), constats.join("\n"));
    assert.ok(tremieOuverte(m, e), "trémie percée dans le sol de l'étage");
    verifierMeubler(m);
    verifierExport(m);
  });

  it("quart tournant (deux volées liées) : UN escalier quart tournant à gauche, emprise des deux volées et du palier", () => {
    const { maquette: m, constats } = convertir("quart-r1");
    assert.equal(m.escaliers.length, 1, JSON.stringify(m.escaliers));
    const e = m.escaliers[0];
    assert.equal(e.niveau, 0);
    assert.equal(e.forme, "quart_tournant");
    assert.equal(e.tournant, "gauche");
    assert.equal(e.largeur_m, 1.1);
    assert.equal(e.marches, 8 + 5 + 1, "girons des deux volées + le palier");
    assert.deepEqual(e.montee, [0, 1]);
    assert.deepEqual(cadre(e.polygone_m), [7.45, 2, 9.8, 5.1]);
    assert.deepEqual(arriveeEscalier(e), [-1, 0], "on arrive par la seconde volée");
    assert.ok(!constats.some((c) => /côté du quart tournant supposé/.test(c)), "côté tranché par la géométrie");
    assert.ok(constats.some((c) => /1 escalier dessiné sur deux niveaux/.test(c)), "la volée revue à l'étage n'est pas doublée");
    // À l'étage, le paquet lit la seconde volée redessinée comme 7 « murs » du calque A-ESCALIER : ignorés.
    assert.ok(constats.some((c) => /7 traits du calque d'escalier lus comme murs : ignorés/.test(c)), constats.join("\n"));
    assert.ok(!m.murs!.some((x) => x.niveau === 1 && dansPolygone((x.a[0] + x.b[0]) / 2, (x.a[1] + x.b[1]) / 2, e.polygone_m)), "aucun mur dans la trémie");
    // Escalier contre le mur est (x = 9,8 = nu du mur) : la trémie est quand même percée dans la chambre.
    assert.ok(tremieOuverte(m, e), "trémie percée malgré le bord sur le nu du mur");
    verifierMeubler(m);
    verifierExport(m);
  });

  it("demi-tournant (deux volées opposées) : UN escalier demi-tournant, palier supposé et dit, ordre des volées dit", () => {
    const { maquette: m, constats } = convertir("demi-r1");
    assert.equal(m.escaliers.length, 1, JSON.stringify(m.escaliers));
    const e = m.escaliers[0];
    assert.equal(e.forme, "demi_tournant");
    assert.equal(e.tournant, "droite");
    assert.equal(e.marches, 7 + 7 + 1);
    assert.deepEqual(cadre(e.polygone_m), [5.65, 2, 7.75, 4.75]);
    assert.deepEqual(arriveeEscalier(e), [0, -1]);
    assert.ok(constats.some((c) => /palier non dessiné/.test(c)), constats.join("\n"));
    assert.ok(constats.some((c) => /ordre des volées supposé/.test(c)), "volées égales : les deux sens sont possibles, c'est dit");
    assert.ok(!constats.some((c) => /ignoré/.test(c)), "plus rejeté comme « forme non prise en charge »");
    assert.ok(tremieOuverte(m, e));
    verifierMeubler(m);
    verifierExport(m);
  });

  it("volée lue seulement sur l'étage : rattachée au RDC (elle en monte)", () => {
    const { maquette: m, constats } = convertir("etage-seul");
    assert.equal(m.escaliers.length, 1);
    assert.equal(m.escaliers[0].niveau, 0);
    assert.deepEqual(cadre(m.escaliers[0].polygone_m), [5.55, 1, 6.55, 4]);
    assert.ok(constats.some((c) => /rattaché au niveau du dessous/.test(c)));
  });

  it("plan du test lecture-site-3 (un seul niveau) : volée droite placée, montée vers un niveau non dessiné", () => {
    const { maquette: m, constats } = convertir("lecture-site-3-test");
    assert.equal(m.escaliers.length, 1);
    assert.deepEqual(cadre(m.escaliers[0].polygone_m), [2, 2, 3.1, 4]);
    assert.equal(m.escaliers[0].marches, 8);
    assert.ok(constats.some((c) => /niveau non dessiné/.test(c)));
  });

  it("superposeeA vaut doublon même si les emprises superposées ne se recouvrent plus (alignement des niveaux)", () => {
    const plan = fixture("droite-r1");
    const etage = (plan["niveaux"] as Obj[])[1];
    const v = (etage["escaliers"] as Obj[])[0];
    const dec = (p: { x: number; y: number }) => ({ x: p.x + 3, y: p.y });
    etage["escaliers"] = [{ ...v, depart: dec(v["depart"] as { x: number; y: number }), emprise: (v["emprise"] as { x: number; y: number }[]).map(dec) }];
    const r = maquetteDepuisPlanReconnu(plan, "x");
    assert.ok(r.ok);
    if (!r.ok) return;
    assert.equal(r.maquette.escaliers.length, 1, "la volée de l'étage, liée par superposeeA, n'est pas un second escalier");
    // Contre-épreuve : sans le lien, c'est un second escalier (qui monte vers un niveau non dessiné).
    etage["escaliers"] = [{ ...(etage["escaliers"] as Obj[])[0], superposeeA: [] }];
    const s = maquetteDepuisPlanReconnu(plan, "x");
    assert.ok(s.ok && s.maquette.escaliers.length === 2);
  });
});

describe("lireEscaliersListe : assemblage des volées du paquet", () => {
  const plan = fixture("quart-r1");
  const [a, b] = ((plan["niveaux"] as Obj[])[0]["escaliers"] as Obj[]);

  it("l'ordre de la liste n'importe pas : la première volée est celle qu'aucune ne précède", () => {
    const r1 = lireEscaliersListe([a, b]);
    const r2 = lireEscaliersListe([b, a]);
    assert.equal(r1.length, 1);
    assert.deepEqual(r1, r2);
    assert.ok(r1[0].ok && r1[0].ids?.join() === "p1v1/escalier-1,p1v1/escalier-2");
  });

  it("volée liée dont la partenaire manque : placée droite, et c'est dit", () => {
    const r = lireEscaliersListe([a]);
    assert.equal(r.length, 1);
    assert.ok(r[0].ok);
    if (r[0].ok) {
      assert.equal(r[0].escalier.forme, "droit");
      assert.ok(r[0].notes.some((n) => /sans sa volée liée/.test(n)));
    }
  });

  it("deux volées dans le même axe (que le paquet étiquette « demi-tournant ») : escalier droit à palier", () => {
    const v1 = { ...a, id: "x/1", forme: { valeur: "demi-tournant", nature: "deduit", source: "t" }, voleesLiees: ["x/2"] };
    const v2 = { ...a, id: "x/2", depart: { x: 9.25, y: 4.6 }, forme: v1.forme, voleesLiees: ["x/1"], emprise: [{ x: 9.8, y: 4.6 }, { x: 9.8, y: 6.6 }, { x: 8.7, y: 6.6 }, { x: 8.7, y: 4.6 }] };
    const r = lireEscaliersListe([v1, v2]);
    assert.equal(r.length, 1);
    assert.ok(r[0].ok);
    if (r[0].ok) {
      assert.equal(r[0].escalier.forme, "droit");
      assert.deepEqual(cadre(r[0].escalier.polygone_m), [8.7, 2, 9.8, 6.6]);
      assert.equal(r[0].escalier.marches, 8 + 8 + 1);
      assert.ok(r[0].notes.some((n) => /palier intermédiaire/.test(n)));
    }
  });

  it("volée « helicoidale » seule : hélice tirée de son emprise ; volée incomplète : écartée avec un motif ; anciennes formes inchangées", () => {
    const h = lireEscaliersListe([{ ...a, voleesLiees: [], forme: { valeur: "helicoidale", nature: "deduit", source: "t" } }]);
    assert.ok(h[0].ok && h[0].escalier.forme === "helicoidal");
    const sans = lireEscaliersListe([{ ...a, voleesLiees: [], montee: undefined, emprise: undefined }]);
    assert.ok(!sans[0].ok);
    const ancien = lireEscaliersListe([{ depart: [2, 1], montee: "haut", largeur: 0.9, longueur: 3.5 }]);
    assert.ok(ancien[0].ok && ancien[0].escalier.forme === "droit" && ancien[0].ids === undefined);
  });
});

describe("trémie contre un mur", () => {
  it("tremieDans : trémie dedans telle quelle ; bord sur le nu du mur → resserrée d'1,5 cm ; à cheval → null", () => {
    const piece: Pt[] = [[5.07, 0.2], [9.8, 0.2], [9.8, 7.8], [5.07, 7.8]];
    assert.deepEqual(tremieDans([[6, 1], [7, 1], [7, 3], [6, 3]], piece), [[6, 1], [7, 1], [7, 3], [6, 3]]);
    const t = tremieDans([[8.7, 2], [9.8, 2], [9.8, 4], [8.7, 4]], piece);
    assert.ok(t && t.every(([x]) => x < 9.8 && x > 8.7));
    assert.equal(tremieDans([[4, 2], [6, 2], [6, 4], [4, 4]], piece), null);
  });
});
