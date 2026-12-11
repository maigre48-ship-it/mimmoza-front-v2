// src/lib/maquette3d/escaliersPlan.test.ts
// Escaliers d'un plan lu → maquette 3D : lecture tolérante (noms de champs variés, Valeur<T> du paquet), trois formes
// (droit, quart tournant, hélicoïdal), valeurs invalides écartées, placement sur le bon niveau sans doublon, et
// « Meubler » qui ne propose plus d'escalier ni ne pose de meuble sur l'escalier ou sa trémie.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { lireDirection, lireEscalierPlan, memeEmprise } from "./escaliersPlan.ts";
import { maquetteDepuisPlanReconnu } from "./depuisPlan.ts";
import { amenagerAutomatiquement } from "./amenagementAuto.ts";
import { CATALOGUE_INTEGRE, estEscalier } from "./catalogue.ts";
import { arriveeEscalier, dansPolygone, FORMAT_MAQUETTE, lireMaquette, type Pt } from "./modele.ts";
import { maquetteVersFichier } from "./maquetteComplete.ts";

const proche = (a: number, b: number, tol = 1e-3) => Math.abs(a - b) <= tol;
const cadre = (p: readonly Pt[]) => [Math.min(...p.map((q) => q[0])), Math.min(...p.map((q) => q[1])), Math.max(...p.map((q) => q[0])), Math.max(...p.map((q) => q[1]))];
const aireSignee = (p: readonly Pt[]) => p.reduce((s, [x1, y1], i) => { const [x2, y2] = p[(i + 1) % p.length]; return s + x1 * y2 - x2 * y1; }, 0) / 2;
const lu = (valeur: unknown) => ({ valeur, nature: "lu", source: "test" });

describe("escalier du plan : lecture tolérante", () => {
  it("volée droite au format du paquet (départ au milieu du bord de départ, montée, largeur, longueur, marches)", () => {
    const r = lireEscalierPlan({ id: "v1/escalier-1", depart: { x: 2, y: 1 }, montee: { x: 0, y: 1 }, largeur: 0.9, longueur: 3.5, marches: 14, sens: { statut: "lu", source: "flèche" } });
    assert.ok(r.ok, r.ok ? "" : r.motif);
    if (!r.ok) return;
    const e = r.escalier;
    assert.equal(e.forme, "droit");
    assert.deepEqual(e.montee, [0, 1]);
    assert.equal(e.marches, 14);
    assert.deepEqual(cadre(e.polygone_m), [1.55, 1, 2.45, 4.5]);
    assert.ok(aireSignee(e.polygone_m) > 0, "emprise dans le sens trigonométrique");
    assert.equal(r.notes.length, 0);
  });

  it("accepte des noms de champs variés, les Valeur<T>, les nombres écrits « 3,5 » et les directions en mots ou en degrés", () => {
    const a = lireEscalierPlan({ origine: [2, 1], direction: "haut", largeur_m: lu(0.9), longueur_m: "3,5", nb_marches: lu(14) });
    const b = lireEscalierPlan({ debut: lu({ x: 2, y: 1 }), angle_deg: 90, emmarchement: 0.9, reculement: 3.5, nombre_marches: 14 });
    const c = lireEscalierPlan({ depart_m: [2, 1], arrivee_point: [2, 4.5], largeur: 0.9, marches: Array.from({ length: 14 }, () => ({})) });
    for (const r of [a, b, c]) {
      assert.ok(r.ok, r.ok ? "" : r.motif);
      if (!r.ok) continue;
      assert.deepEqual(r.escalier.montee, [0, 1]);
      assert.deepEqual(cadre(r.escalier.polygone_m), [1.55, 1, 2.45, 4.5]);
      assert.equal(r.escalier.marches, 14);
    }
    assert.deepEqual(lireDirection("ouest"), [-1, 0]);
    assert.deepEqual(lireDirection({ x: 3, y: 0 }), [1, 0]);
    assert.deepEqual(lireDirection(180), [-1, 0]);
    assert.equal(lireDirection({ statut: "a-confirmer" }), null, "le `sens` du paquet (statut) n'est pas une direction");
  });

  it("déduit le sens de montée d'une emprise et d'un départ ; suppose (et dit) une largeur ou une longueur manquante", () => {
    const r = lireEscalierPlan({ emprise: [[0, 0], [4, 0], [4, 1], [0, 1]], depart: [4, 0.5] });
    assert.ok(r.ok);
    if (r.ok) {
      assert.deepEqual(r.escalier.montee, [-1, 0], "du départ vers le centre de l'emprise, selon son grand côté");
      assert.ok(r.notes.some((n) => /déduit/.test(n)));
    }
    const s = lireEscalierPlan({ depart: [0, 0], montee: [1, 0], marches: 12 });
    assert.ok(s.ok);
    if (s.ok) {
      assert.deepEqual(cadre(s.escalier.polygone_m), [0, -0.45, 3, 0.45]);
      assert.ok(s.notes.some((n) => /largeur non lue/.test(n)) && s.notes.some((n) => /longueur non lue/.test(n)));
    }
    const t = lireEscalierPlan({ depart: [0, 0], montee: [1, 0], largeur: 0.9, longueur: 3, sens: { statut: "a-confirmer" } });
    assert.ok(t.ok && t.notes.some((n) => /sens de montée supposé/.test(n)));
  });

  it("quart tournant : emprise, côté du virage, largeur de volée et direction d'arrivée", () => {
    const r = lireEscalierPlan({ type: "quart_tournant_droite", depart: { x: 0, y: 0 }, montee: { x: 0, y: 1 }, largeur: 0.9, longueur: 2.8, largeur_totale: 2.2, marches: 15 });
    assert.ok(r.ok, r.ok ? "" : r.motif);
    if (!r.ok) return;
    const e = r.escalier;
    assert.equal(e.forme, "quart_tournant");
    assert.equal(e.tournant, "droite");
    assert.equal(e.largeur_m, 0.9);
    // Première volée sur [−0,45 ; 0,45] en x, emprise étendue vers la droite (+x) sur 2,2 m.
    assert.deepEqual(cadre(e.polygone_m), [-0.45, 0, 1.75, 2.8]);
    assert.deepEqual(arriveeEscalier({ niveau: 0, ...e }), [1, 0], "on arrive vers la droite (+x)");
    const g = lireEscalierPlan({ forme: "Quart tournant", virage: "gauche", depart: [0, 0], montee: [1, 0], largeur: 1, longueur: 3 });
    assert.ok(g.ok);
    if (g.ok) {
      assert.equal(g.escalier.tournant, "gauche");
      assert.deepEqual(arriveeEscalier({ niveau: 0, ...g.escalier }), [0, 1]);
      assert.ok(g.notes.some((n) => /seconde volée non mesurée/.test(n)));
    }
  });

  it("hélicoïdal : centre, rayon (ou diamètre), sens de rotation", () => {
    const r = lireEscalierPlan({ forme: "hélicoïdal", centre: { x: 5, y: 5 }, diametre: lu(1.6), marches: 13, sens_rotation: "horaire" });
    assert.ok(r.ok, r.ok ? "" : r.motif);
    if (!r.ok) return;
    const e = r.escalier;
    assert.equal(e.forme, "helicoidal");
    assert.deepEqual(e.centre_m, [5, 5]);
    assert.equal(e.rayon_m, 0.8);
    assert.equal(e.rotation, "horaire");
    assert.deepEqual(cadre(e.polygone_m), [4.2, 4.2, 5.8, 5.8]);
    // Sans le mot « forme » : un centre et un rayon suffisent ; sens déduit du départ et de la montée.
    const s = lireEscalierPlan({ centre_m: [0, 0], rayon_m: 0.9, depart: [0.9, 0], montee: [0, 1] });
    assert.ok(s.ok && s.escalier.forme === "helicoidal" && s.escalier.rotation === "trigo");
  });

  it("écarte proprement ce qui est invalide", () => {
    const motif = (b: unknown) => { const r = lireEscalierPlan(b); return r.ok ? "" : r.motif; };
    assert.match(motif(null), /illisible/);
    assert.match(motif({ montee: [0, 1], largeur: 0.9, longueur: 3 }), /sans départ/);
    assert.match(motif({ depart: [0, 0], largeur: 0.9, longueur: 3 }), /sens de montée inconnu/);
    assert.match(motif({ depart: [0, 0], montee: [0, 0], largeur: 0.9, longueur: 3 }), /sens de montée inconnu/);
    assert.match(motif({ depart: [0, 0], montee: [0, 1], largeur: 90, longueur: 350 }), /hors d'échelle/, "centimètres : jamais devinés");
    assert.match(motif({ depart: [0, 0], montee: [0, 1], largeur: 0.9 }), /sans longueur/);
    assert.match(motif({ forme: "demi-tournant", depart: [0, 0], montee: [0, 1], largeur: 0.9, longueur: 3 }), /non prise en charge/);
    assert.match(motif({ forme: "helicoidal", rayon: 0.8 }), /sans centre/);
    assert.match(motif({ forme: "helicoidal", centre: [0, 0], rayon: 8 }), /rayon hors d'échelle/);
    // Un champ facultatif invalide est seulement ignoré.
    const r = lireEscalierPlan({ depart: [0, 0], montee: [0, 1], largeur: 0.9, longueur: 3, marches: 500 });
    assert.ok(r.ok && r.escalier.marches === undefined && r.notes.some((n) => /marches ignoré/.test(n)));
  });

  it("volée qui descend : même emprise, montée inversée ; quart tournant : virage de l'autre côté", () => {
    const r = lireEscalierPlan({ depart: [0, 0], montee: [0, 1], largeur: 1, longueur: 3, descend: true });
    assert.ok(r.ok && r.descend);
    if (r.ok) assert.deepEqual(r.escalier.montee, [0, -1]);
    const q = lireEscalierPlan({ forme: "quart_tournant", tournant: "gauche", depart: [0, 0], montee: [0, 1], largeur: 1, longueur: 3, largeur_totale: 2.5, sens: "descente" });
    assert.ok(q.ok && q.descend);
    if (q.ok) {
      assert.deepEqual(q.escalier.montee, [1, 0], "on part du bout de la seconde volée");
      assert.equal(q.escalier.tournant, "droite");
      assert.deepEqual(arriveeEscalier({ niveau: 0, ...q.escalier }), [0, -1]);
    }
  });

  it("recouvrement d'emprises", () => {
    assert.ok(memeEmprise([[0, 0], [1, 0], [1, 3], [0, 3]], [[0.1, 0.2], [1.1, 0.2], [1.1, 3.2], [0.1, 3.2]]));
    assert.ok(!memeEmprise([[0, 0], [1, 0], [1, 3], [0, 3]], [[2, 0], [3, 0], [3, 3], [2, 3]]));
  });
});

// ───────────── plan R+1 complet ─────────────

/** PlanReconnu minimal : maison 10 × 8 m, deux pièces par niveau ; `ox` : origine propre de la page du niveau. */
function niveau(index: number, libelle: string, ox: number, noms: [string, string], escaliers?: unknown[]): Record<string, unknown> {
  const R = (x0: number, y0: number, x1: number, y1: number) => [{ x: x0 + ox, y: y0 }, { x: x1 + ox, y: y0 }, { x: x1 + ox, y: y1 }, { x: x0 + ox, y: y1 }];
  const mur = (id: string, a: [number, number], b: [number, number], ep: number, nature: string) => ({ id, a: { x: a[0] + ox, y: a[1] }, b: { x: b[0] + ox, y: b[1] }, epaisseur: lu(ep), nature: lu(nature) });
  return {
    index: lu(index), libelle,
    altitude: { valeur: index * 2.8, nature: "suppose" }, hauteurSousPlafond: lu(2.5), hauteurEtage: lu(2.8),
    contourExterieur: R(0, 0, 10, 8),
    murs: [
      mur("s", [0, 0], [10, 0], 0.2, "facade"), mur("e", [10, 0], [10, 8], 0.2, "facade"),
      mur("n", [10, 8], [0, 8], 0.2, "facade"), mur("o", [0, 8], [0, 0], 0.2, "facade"), mur("c", [6, 0], [6, 8], 0.1, "cloison"),
    ],
    ouvertures: [],
    pieces: [
      { id: "p1", nom: lu(noms[0]), surface: lu(46), contour: R(0.1, 0.1, 5.95, 7.9) },
      { id: "p2", nom: lu(noms[1]), surface: lu(29.6), contour: R(6.05, 0.1, 9.9, 7.9) },
    ],
    ...(escaliers ? { escaliers } : {}),
  };
}

const DROIT = { id: "v0/escalier-1", depart: { x: 1, y: 0.5 }, montee: { x: 0, y: 1 }, largeur: 0.9, longueur: 3.5, marches: 14, sens: { statut: "lu" } };
const QUART = { forme: "quart tournant", tournant: "droite", origine: [7, 0.5], direction: "haut", largeur_m: 0.9, longueur_m: 2.8, largeur_totale: 2.2, nb_marches: 15 };
const HELICE = { niveau: 0, type: "hélicoïdal", centre_m: [4, 6], rayon_m: lu(0.8), sens_rotation: "trigo", marches: 13 };

function planR1(): Record<string, unknown> {
  return {
    version: "mimmoza.plan-reconnu/1", statut: "exploitable",
    niveaux: [
      niveau(0, "Rez-de-chaussée", 0, ["SEJOUR", "CUISINE"], [DROIT, QUART, { depart: [0, 0], montee: [0, 1], largeur: 90, longueur: 350 }, "n'importe quoi"]),
      // Étage dessiné sur une page à une autre origine (x + 100) : la volée droite y figure aussi (arrivée).
      niveau(1, "Étage", 100, ["CHAMBRE 1", "CHAMBRE 2"], [{ ...DROIT, depart: { x: 101, y: 0.5 } }]),
    ],
    // Liste racine (avec le numéro de niveau du plan) : l'hélice.
    escaliers: [HELICE, { niveau: 7, depart: [1, 1], montee: [1, 0], largeur: 1, longueur: 3 }],
  };
}

describe("plan R+1 → maquette 3D avec ses escaliers", () => {
  it("place la volée droite, le quart tournant et l'hélice sur le rez-de-chaussée, une seule fois chacun", () => {
    const r = maquetteDepuisPlanReconnu(planR1(), "maison.pdf");
    assert.ok(r.ok, r.ok ? "" : r.erreur);
    if (!r.ok) return;
    const esc = r.maquette.escaliers;
    assert.equal(esc.length, 3, JSON.stringify(esc));
    assert.ok(esc.every((e) => e.niveau === 0));
    assert.deepEqual(esc.map((e) => e.forme).sort(), ["droit", "helicoidal", "quart_tournant"]);
    const droit = esc.find((e) => e.forme === "droit")!;
    assert.deepEqual(cadre(droit.polygone_m), [0.55, 0.5, 1.45, 4]);
    const helice = esc.find((e) => e.forme === "helicoidal")!;
    assert.deepEqual(helice.centre_m, [4, 6]);
    assert.ok(r.constats.some((c) => /3 escaliers du plan placés/.test(c)), r.constats.join("\n"));
    assert.ok(r.constats.some((c) => /1 escalier dessiné sur deux niveaux/.test(c)), "la volée vue de l'étage n'est pas doublée");
    assert.ok(r.constats.some((c) => /3 escaliers du plan ignorés/.test(c) && /hors d'échelle/.test(c) && /niveau 7 absent/.test(c)), r.constats.join("\n"));
  });

  it("« Meubler » ne propose plus d'escalier et ne pose rien sur l'escalier ni sur sa trémie", () => {
    const r = maquetteDepuisPlanReconnu(planR1(), "maison.pdf");
    assert.ok(r.ok);
    if (!r.ok) return;
    const m = r.maquette;
    const parId = new Map(CATALOGUE_INTEGRE.map((a) => [a.id, a]));
    const a = amenagerAutomatiquement(m, [], CATALOGUE_INTEGRE);
    assert.equal(a.meubles.filter((x) => estEscalier(parId.get(x.catalogue)!)).length, 0, "pas d'escalier proposé en double");
    assert.ok(!a.notes.some((n) => /escalier/i.test(n)), a.notes.join("\n"));
    assert.ok(a.meubles.length > 0, "les pièces sont quand même meublées");
    for (const x of a.meubles) for (const e of m.escaliers) {
      assert.ok(!dansPolygone(x.x, x.y, e.polygone_m), `${x.catalogue} (niveau ${x.niveau}) posé sur l'escalier ou sa trémie`);
    }
  });

  it("un escalier lu seulement sur l'étage est rattaché au rez-de-chaussée ; une descente aussi", () => {
    const p = planR1();
    const niveaux = p["niveaux"] as Record<string, unknown>[];
    niveaux[0] = niveau(0, "Rez-de-chaussée", 0, ["SEJOUR", "CUISINE"]);
    niveaux[1] = niveau(1, "Étage", 100, ["CHAMBRE 1", "CHAMBRE 2"], [{ ...DROIT, depart: { x: 101, y: 0.5 } }]);
    delete p["escaliers"];
    const r = maquetteDepuisPlanReconnu(p, "x");
    assert.ok(r.ok && r.maquette.escaliers.length === 1 && r.maquette.escaliers[0].niveau === 0);
    if (r.ok) {
      assert.deepEqual(cadre(r.maquette.escaliers[0].polygone_m), [0.55, 0.5, 1.45, 4], "superposé dans le repère du rez-de-chaussée");
      assert.ok(r.constats.some((c) => /rattaché au niveau du dessous/.test(c)));
    }
    niveaux[1] = niveau(1, "Étage", 100, ["CHAMBRE 1", "CHAMBRE 2"], [{ depart: { x: 101, y: 4 }, montee: "bas", sens: "descend", largeur: 0.9, longueur: 3.5 }]);
    const d = maquetteDepuisPlanReconnu(p, "x");
    assert.ok(d.ok && d.maquette.escaliers.length === 1);
    if (d.ok) {
      assert.equal(d.maquette.escaliers[0].niveau, 0);
      assert.deepEqual(d.maquette.escaliers[0].montee, [0, 1], "monte depuis le rez-de-chaussée");
    }
  });

  it("sans escalier dans le plan : comme avant (aucun escalier, aucun constat d'escalier)", () => {
    const p = planR1();
    for (const n of p["niveaux"] as Record<string, unknown>[]) delete n["escaliers"];
    delete p["escaliers"];
    const r = maquetteDepuisPlanReconnu(p, "x");
    assert.ok(r.ok && r.maquette.escaliers.length === 0 && !r.constats.some((c) => /escalier/i.test(c)));
  });

  it("les escaliers du plan survivent à la relecture (appareil, serveur) et à l'export de la maquette complète", () => {
    const r = maquetteDepuisPlanReconnu(planR1(), "maison.pdf");
    assert.ok(r.ok);
    if (!r.ok) return;
    const relu = lireMaquette({ ...r.maquette, format: FORMAT_MAQUETTE, version: 1 });
    assert.ok(relu.ok);
    if (relu.ok) assert.deepEqual(relu.maquette.escaliers, r.maquette.escaliers);
    const fichier = lireMaquette(maquetteVersFichier(r.maquette));
    assert.ok(fichier.ok);
    if (fichier.ok) assert.deepEqual(fichier.maquette.escaliers, r.maquette.escaliers);
  });
});
