// src/lib/maquette3d/toitsNiveaux.test.ts — TOIT-NIVEAUX-1 (11/12/2026)
// Couverture des parties basses quand l'étage est plus petit que le niveau du dessous : étage en retrait, L dont l'étage
// ne couvre qu'une aile, attique centré ; aucun retrait → rien de nouveau. L'union (toit du dernier niveau + terrasses
// basses) couvre toute l'emprise du RDC, sans recouvrement ; acrotères sur les bords extérieurs seulement.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as THREE from "three";
import { EXTERIEUR_DEFAUT, cadreToit, lireExterieur, type ReglagesExterieur } from "./exterieur.ts";
import { construireToitsBas } from "./exterieur3d.ts";
import { lireMaquette, dansPolygone, type Maquette, type Pt } from "./modele.ts";
import { DALLAGE_TERRASSE_M, MONTEE_MAX_APPENTIS_M, REJINGOT_M, accesTerrasses, estPieceDeVie, etatPartiesBasses, toitsBas, type ToitBas } from "./toitsNiveaux.ts";
import type { Ouverture } from "./modele.ts";
import type { Materiaux } from "./materiaux.ts";
import { maquetteComplete } from "./maquetteComplete.ts";

type P = [number, number];
const rect = (x0: number, y0: number, x1: number, y1: number): P[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
let k = 0;
const piece = (niveau: number, polygone_m: P[], titre = "Séjour") => ({ id: `p${k++}`, titre, fonction: "", niveau, surface_m2: 0, polygone_m });
const N2 = [
  { niveau: 0, libelle: "RDC", altitude_m: 0, hauteur_m: 2.7 },
  { niveau: 1, libelle: "R+1", altitude_m: 2.95, hauteur_m: 2.6 },
];
const plat: ReglagesExterieur = { ...EXTERIEUR_DEFAUT, toit: "plat" };
const deuxPans: ReglagesExterieur = { ...EXTERIEUR_DEFAUT, toit: "2pans", pente_deg: 35 };

function maquette(pieces: ReturnType<typeof piece>[], niveaux = N2, murs?: Maquette["murs"]): Pick<Maquette, "pieces" | "murs" | "dalles" | "niveaux"> {
  return { pieces, niveaux, ...(murs ? { murs } : {}) };
}

const aireRects = (T: ToitBas): number => T.rects.reduce((s, r) => s + (r.u1 - r.u0) * (r.v1 - r.v0), 0);
const dansRect = (T: ToitBas, x: number, y: number): number => T.rects.filter((r) => dansPolygone(x, y, r.poly)).length;

/**
 * Chaque point de l'emprise intérieure du RDC est couvert UNE fois : par l'emprise d'un niveau plus haut qui n'a rien
 * au-dessus (toit du dernier niveau ou terrasse de ce niveau) — on suit la cascade niveau par niveau.
 */
function verifierCouverture(m: Pick<Maquette, "pieces" | "murs" | "dalles" | "niveaux">, toits: readonly ToitBas[]): void {
  const niveaux = [...m.niveaux].sort((a, b) => a.niveau - b.niveau);
  const haut = niveaux[niveaux.length - 1].niveau;
  const dansNiveau = (n: number, x: number, y: number): boolean => m.pieces.some((p) => p.niveau === n && dansPolygone(x, y, p.polygone_m));
  const pts = m.pieces.filter((p) => p.niveau === niveaux[0].niveau).flatMap((p) => p.polygone_m);
  const [x0, x1] = [Math.min(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[0]))];
  const [y0, y1] = [Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[1]))];
  let n = 0;
  for (let x = x0 + 0.13; x < x1; x += 0.37) for (let y = y0 + 0.11; y < y1; y += 0.41) {
    if (!dansNiveau(niveaux[0].niveau, x, y)) continue;
    n++;
    // Couvertures : terrasses basses de chaque niveau + toit du dernier niveau (son emprise).
    let couvertures = toits.reduce((s, T) => s + dansRect(T, x, y), 0);
    if (dansNiveau(haut, x, y)) couvertures++;
    assert.equal(couvertures, 1, `point (${x.toFixed(2)}, ${y.toFixed(2)}) couvert ${couvertures} fois`);
  }
  assert.ok(n > 50);
}

describe("toitsBas — parties basses non couvertes par l'étage", () => {
  it("aucun retrait (maison démo R+1, balcon et terrasse compris) : rien de nouveau", () => {
    const brut = JSON.parse(readFileSync(new URL("../../../public/visite-demo/maquette-3d.json", import.meta.url), "utf8"));
    const r = lireMaquette(brut);
    assert.ok(r.ok);
    if (!r.ok) return;
    for (const reg of [plat, deuxPans, { ...EXTERIEUR_DEFAUT, toit: "4pans" as const }]) assert.deepEqual(toitsBas(r.maquette, reg), []);
    // Et la toiture du dernier niveau est inchangée (repère d'origine : 0°, 10 × 8 m au nu extérieur).
    const c = cadreToit(r.maquette);
    assert.ok(c);
    assert.equal(c!.theta, 0);
    assert.ok(Math.abs(c!.W - 10.22) < 1e-9 && Math.abs(c!.D - 8.22) < 1e-9);
  });

  it("étage identique au RDC, ou plus grand (porte-à-faux) : rien", () => {
    assert.deepEqual(toitsBas(maquette([piece(0, rect(0, 0, 10, 8)), piece(1, rect(0, 0, 10, 8))]), plat), []);
    assert.deepEqual(toitsBas(maquette([piece(0, rect(0, 0, 10, 8)), piece(1, rect(-1, 0, 11, 8))]), plat), []);
    // Écart de 4 cm entre les contours des deux niveaux : soudé, pas de terrasse fantôme.
    assert.deepEqual(toitsBas(maquette([piece(0, rect(0, 0, 10.04, 8)), piece(1, rect(0, 0, 10, 8))]), plat), []);
  });

  it("étage en retrait : terrasse 8 × 12 m au plancher de l'étage, acrotères sur les 3 côtés libres seulement", () => {
    const m = maquette([piece(0, rect(0, 0, 10, 12)), piece(0, rect(10, 0, 20, 12)), piece(1, rect(0, 0, 6, 12)), piece(1, rect(6, 0, 12, 12))]);
    const T = toitsBas(m, plat);
    assert.equal(T.length, 1);
    assert.equal(T[0].niveau, 0);
    assert.equal(T[0].base, 2.7);
    assert.equal(T[0].sol, 2.95);
    assert.equal(T[0].appentis, null);
    assert.ok(Math.abs(aireRects(T[0]) - 96) < 1e-9);
    verifierCouverture(m, T);
    // Acrotères : sud (y = 0) et nord (y = 12) de x = 12 + 0,11 (nu de la façade de l'étage) à 20 + 0,11 ; est (x = 20).
    const A = T[0].acroteres;
    assert.equal(A.length, 3);
    for (const a of A) {
      // Aucun acrotère sur la façade de l'étage (x = 12) : il la traverserait.
      assert.ok(!(Math.abs(a.a[0] - 12) < 0.2 && Math.abs(a.b[0] - 12) < 0.2), "pas d'acrotère contre l'étage");
      assert.equal(a.ep, 0.22);
    }
    const sud = A.find((a) => Math.abs(a.a[1]) < 1e-9 && Math.abs(a.b[1]) < 1e-9);
    assert.ok(sud);
    assert.deepEqual([Math.min(sud!.a[0], sud!.b[0]), Math.max(sud!.a[0], sud!.b[0])].map((v) => +v.toFixed(3)), [12.11, 20.11]);
    assert.deepEqual(sud!.dehors.map((v) => Math.round(v)), [0, -1]);
    const est = A.find((a) => Math.abs(a.a[0] - 20) < 1e-9 && Math.abs(a.b[0] - 20) < 1e-9);
    assert.ok(est);
    // Le long de v (est) : raccourci d'une demi-épaisseur aux deux angles (les bords sud et nord les ferment).
    assert.deepEqual([Math.min(est!.a[1], est!.b[1]), Math.max(est!.a[1], est!.b[1])].map((v) => +v.toFixed(3)), [0.11, 11.89]);
  });

  it("plan en L dont l'étage couvre une aile (murs explicites de 30 cm) : terrasse sur l'autre aile, acrotères sur les murs", () => {
    const c0: P[] = [[0, 0], [18, 0], [18, 7], [7, 7], [7, 15], [0, 15]];
    const c1: P[] = [[0, 0], [7, 0], [7, 15], [0, 15]];
    const murs = [
      ...c0.map((a, i) => ({ niveau: 0, a, b: c0[(i + 1) % c0.length], epaisseur_m: 0.3, nature: "facade" as const })),
      ...c1.map((a, i) => ({ niveau: 1, a, b: c1[(i + 1) % c1.length], epaisseur_m: 0.3, nature: "facade" as const })),
    ];
    const m = maquette([piece(0, rect(0, 0, 7, 7)), piece(0, rect(7, 0, 18, 7)), piece(0, rect(0, 7, 7, 15)), piece(1, rect(0, 0, 7, 7)), piece(1, rect(0, 7, 7, 15))], N2, murs);
    const T = toitsBas(m, plat);
    assert.equal(T.length, 1);
    assert.ok(Math.abs(aireRects(T[0]) - 77) < 1e-9);
    verifierCouverture(m, T);
    assert.equal(T[0].acroteres.length, 3);
    for (const a of T[0].acroteres) assert.equal(a.ep, 0.3);
    // En pente, aile de 7 m de profondeur : pente possible < 12° → terrasse, pas d'appentis.
    assert.equal(toitsBas(m, deuxPans)[0].appentis, null);
  });

  it("attique centré sur R+1 : couronne de terrasses autour de l'attique, rien au RDC", () => {
    const niveaux = [...N2, { niveau: 2, libelle: "Attique", altitude_m: 5.9, hauteur_m: 2.6 }];
    const m = maquette([piece(0, rect(0, 0, 18, 14)), piece(1, rect(0, 0, 18, 14)), piece(2, rect(4, 3, 14, 11))], niveaux);
    const T = toitsBas(m, plat);
    assert.equal(T.length, 1);
    assert.equal(T[0].niveau, 1);
    assert.equal(T[0].sol, 5.9);
    assert.ok(Math.abs(aireRects(T[0]) - (18 * 14 - 10 * 8)) < 1e-9);
    verifierCouverture(m, T);
    // Rectangles sans recouvrement deux à deux.
    for (const a of T[0].rects) for (const b of T[0].rects) {
      if (a === b) continue;
      const chevauche = a.u0 < b.u1 - 1e-9 && b.u0 < a.u1 - 1e-9 && a.v0 < b.v1 - 1e-9 && b.v0 < a.v1 - 1e-9;
      assert.ok(!chevauche);
    }
    // Acrotères : le contour extérieur seulement (4 bords), longueur totale ≈ périmètre.
    const L = T[0].acroteres.reduce((s, a) => s + Math.hypot(a.b[0] - a.a[0], a.b[1] - a.a[1]), 0);
    assert.ok(Math.abs(L - 2 * (18 + 14)) < 0.01, `longueur ${L}`);
    assert.ok(T[0].acroteres.every((a) => [a.a, a.b].every(([x, y]) => x < 0.2 || x > 17.8 || y < 0.2 || y > 13.8)), "rien contre l'attique");
  });

  it("bande de 3 m adossée à l'étage, toit en pente : appentis à pente réduite sous les allèges ; toit plat : terrasse", () => {
    const m = maquette([piece(0, rect(0, 0, 12, 3)), piece(0, rect(0, 3, 12, 10)), piece(1, rect(0, 3, 12, 10))]);
    const [A] = toitsBas(m, deuxPans);
    assert.ok(A.appentis);
    assert.equal(A.appentis!.adosse, "v1");
    assert.equal(A.acroteres.length, 0);
    const P = 3 - 0.11;
    assert.ok(P * Math.tan((A.appentis!.pente_deg * Math.PI) / 180) <= MONTEE_MAX_APPENTIS_M + 1e-9);
    assert.ok(A.appentis!.pente_deg >= 12 && A.appentis!.pente_deg < 35);
    // Pente faible demandée : gardée.
    assert.equal(toitsBas(m, { ...deuxPans, pente_deg: 12.5 })[0].appentis!.pente_deg, 12.5);
    const [B] = toitsBas(m, plat);
    assert.equal(B.appentis, null);
    assert.equal(B.acroteres.length, 3);
    assert.deepEqual(toitsBas(m, { ...plat, toit: "aucun" }), []);
  });

  it("pièce à cheval sous la façade de l'étage : seule la partie qui dépasse est couverte", () => {
    // Avant : la pièce 0..20 dont le centre (10, 6) est sous l'étage 0..12 restait sans toit sur 12..20.
    const m = maquette([piece(0, rect(0, 0, 20, 12)), piece(1, rect(0, 0, 12, 12))]);
    const T = toitsBas(m, plat);
    assert.equal(T.length, 1);
    assert.ok(Math.abs(aireRects(T[0]) - 96) < 1e-9);
    verifierCouverture(m, T);
  });
});

describe("cadreToit — repère de la toiture du dernier niveau", () => {
  it("étage de deux pièces 6 × 12 m : toit dans l'axe (avant : tourné de 27° par la diagonale entre deux pièces)", () => {
    const c = cadreToit(maquette([piece(0, rect(0, 0, 20, 12)), piece(1, rect(0, 0, 6, 12)), piece(1, rect(6, 0, 12, 12))]));
    assert.ok(c);
    assert.ok(Math.abs(Math.sin(c!.theta * 2)) < 1e-9, `angle ${(c!.theta * 180) / Math.PI}°`);
    assert.ok(Math.abs(c!.W - 12.22) < 1e-9 && Math.abs(c!.D - 12.22) < 1e-9);
    assert.ok(Math.abs(c!.cx - 6) < 1e-9 && Math.abs(c!.cy - 6) < 1e-9);
  });
});

describe("construireToitsBas — objets 3D", () => {
  const facade = new THREE.MeshStandardMaterial();
  const M = {
    dalle: new THREE.MeshStandardMaterial(), arase: new THREE.MeshStandardMaterial(), vitre: new THREE.MeshStandardMaterial(),
    exterieur: () => new THREE.MeshStandardMaterial(), teinte: () => new THREE.MeshStandardMaterial(),
  } as unknown as Materiaux;
  const roles = (g: THREE.Object3D): string[] => {
    const out: string[] = [];
    g.traverse((o) => { if ((o as THREE.Mesh).isMesh) out.push(`${o.userData.mz?.role}:${o.userData.mz?.detail ?? ""}`); });
    return out;
  };
  const retrait = maquette([piece(0, rect(0, 0, 20, 12)), piece(1, rect(0, 0, 12, 12))]);

  it("terrasse : dallage au-dessus du plancher de l'étage, acrotères marqués, chaque maillage a son rôle", () => {
    const [g] = construireToitsBas(toitsBas(retrait, plat), { ...plat, gardeCorps: "verre" }, M, () => facade, facade);
    const r = roles(g);
    assert.ok(r.every((x) => !x.startsWith("undefined")), r.join(" "));
    assert.equal(r.filter((x) => x === "acrotere:terrasse_basse").length, 3);
    assert.ok(r.includes("terrasse_toit:terrasse_basse"));
    assert.ok(r.includes("garde_corps:main_courante"));
    g.updateMatrixWorld(true);
    const dalle = g.children.find((o) => o.userData.mz?.role === "terrasse_toit") as THREE.Mesh;
    const b = new THREE.Box3().setFromObject(dalle);
    assert.ok(Math.abs(b.max.y - 2.98) < 1e-6, `dessus du dallage ${b.max.y}`);
    // En plan : x de 12 à 20, z de −12 à 0.
    assert.ok(Math.abs(b.min.x - 12) < 1e-6 && Math.abs(b.max.x - 20) < 1e-6 && Math.abs(b.min.z + 12) < 1e-6 && Math.abs(b.max.z) < 1e-6);
    // Acrotères : aucun ne pénètre dans la façade de l'étage (x < 12,11).
    for (const o of g.children.filter((x) => x.userData.mz?.role === "acrotere")) assert.ok(new THREE.Box3().setFromObject(o).min.x >= 12.11 - 1e-6);
  });

  it("appentis : couverture, pignons, rives ; haut du pan sous l'allège de l'étage", () => {
    const m = maquette([piece(0, rect(0, 0, 12, 3)), piece(0, rect(0, 3, 12, 10)), piece(1, rect(0, 3, 12, 10))]);
    const [g] = construireToitsBas(toitsBas(m, deuxPans), deuxPans, M, () => facade, facade);
    const r = roles(g);
    assert.ok(r.includes("couverture:tuile") && r.filter((x) => x === "facade:pignon").length === 2 && r.includes("rive:egout"));
    g.updateMatrixWorld(true);
    const couv = g.children.find((o) => o.userData.mz?.role === "couverture") as THREE.Mesh;
    const b = new THREE.Box3().setFromObject(couv);
    assert.ok(b.max.y <= 2.95 + MONTEE_MAX_APPENTIS_M + 0.18 + 1e-6, `faîte ${b.max.y}`);
    assert.ok(b.min.z >= -(3 - 0.11) - 1e-6, "le pan s'arrête au nu de la façade de l'étage");
  });
});

describe("réglage « Parties basses » — VISITE-NUIT-1", () => {
  const bande = (): ReturnType<typeof maquette> => maquette([piece(0, rect(0, 0, 12, 3)), piece(0, rect(0, 3, 12, 10)), piece(1, rect(0, 3, 12, 10))]);
  const retrait = (): ReturnType<typeof maquette> => maquette([piece(0, rect(0, 0, 20, 12)), piece(1, rect(0, 0, 12, 12))]);

  it("défaut « automatique » : comportement d'avant (appentis en 2 pans, terrasse en toit plat)", () => {
    assert.equal(EXTERIEUR_DEFAUT.partiesBasses, "auto");
    assert.deepEqual(toitsBas(bande(), deuxPans), toitsBas(bande(), { toit: "2pans", pente_deg: 35 }));
    assert.ok(toitsBas(bande(), deuxPans)[0].appentis);
    assert.equal(toitsBas(bande(), plat)[0].appentis, null);
  });

  it("« toit-terrasse » : terrasse et acrotères même sous un toit en pente", () => {
    const [T] = toitsBas(bande(), { ...deuxPans, partiesBasses: "terrasse" });
    assert.equal(T.appentis, null);
    assert.equal(T.acroteres.length, 3);
    assert.deepEqual(etatPartiesBasses(bande(), { ...deuxPans, partiesBasses: "terrasse" }), { presentes: 1, appentis: 0, refusees: 0 });
  });

  it("« appentis » : appentis même sous un toit-terrasse, là où la forme s'y prête", () => {
    const [T] = toitsBas(bande(), { ...plat, partiesBasses: "appentis" });
    assert.ok(T.appentis);
    assert.equal(T.acroteres.length, 0);
    assert.ok(T.appentis!.pente_deg >= 12);
    assert.deepEqual(etatPartiesBasses(bande(), { ...plat, partiesBasses: "appentis" }), { presentes: 1, appentis: 1, refusees: 0 });
  });

  it("« appentis » impossible (8 m de profondeur, attique au milieu) : terrasse, et partie comptée comme refusée", () => {
    const [T] = toitsBas(retrait(), { ...deuxPans, partiesBasses: "appentis" });
    assert.equal(T.appentis, null);
    assert.equal(T.acroteres.length, 3);
    assert.deepEqual(etatPartiesBasses(retrait(), { ...deuxPans, partiesBasses: "appentis" }), { presentes: 1, appentis: 0, refusees: 1 });
    const N3 = [...N2, { niveau: 2, libelle: "Attique", altitude_m: 5.9, hauteur_m: 2.6 }];
    const attique = maquette([piece(0, rect(0, 0, 18, 14)), piece(1, rect(0, 0, 18, 14)), piece(2, rect(4, 3, 14, 11))], N3);
    assert.equal(etatPartiesBasses(attique, { ...plat, partiesBasses: "appentis" }).refusees, 1);
  });

  it("sans partie basse (démo) : rien à proposer ; toit « aucun » : le choix reste visible", () => {
    const r = lireMaquette(JSON.parse(readFileSync(new URL("../../../public/visite-demo/maquette-3d.json", import.meta.url), "utf8")));
    assert.ok(r.ok);
    assert.equal(etatPartiesBasses(r.maquette, EXTERIEUR_DEFAUT).presentes, 0);
    assert.equal(etatPartiesBasses(bande(), { ...plat, toit: "aucun" }).presentes, 1);
    assert.deepEqual(toitsBas(bande(), { ...plat, toit: "aucun", partiesBasses: "appentis" }), []);
  });

  it("lecture de l'extérieur enregistré : valeur gardée, valeur inconnue ou absente → automatique", () => {
    assert.equal(lireExterieur({ partiesBasses: "appentis" }).partiesBasses, "appentis");
    assert.equal(lireExterieur({ partiesBasses: "terrasse" }).partiesBasses, "terrasse");
    assert.equal(lireExterieur({ partiesBasses: "veranda" }).partiesBasses, "auto");
    assert.equal(lireExterieur({ toit: "plat" }).partiesBasses, "auto");
    assert.equal(lireExterieur(JSON.parse(JSON.stringify({ ...EXTERIEUR_DEFAUT, partiesBasses: "appentis" }))).partiesBasses, "appentis");
  });

  it("export maquette-complete : le réglage voyage avec l'extérieur", () => {
    const r = lireMaquette(JSON.parse(readFileSync(new URL("../../../public/visite-demo/maquette-3d.json", import.meta.url), "utf8")));
    assert.ok(r.ok);
    const c = maquetteComplete({ maquette: r.maquette, meubles: [], finitions: {}, exterieur: { ...EXTERIEUR_DEFAUT, partiesBasses: "terrasse" }, cree_le: "2026-12-12T00:00:00.000Z", empreinte_glb: "sha256:0" });
    assert.equal(lireExterieur(JSON.parse(JSON.stringify(c)).exterieur).partiesBasses, "terrasse");
  });
});

describe("accès aux terrasses basses — VISITE-NUIT-1", () => {
  const fen = (niveau: number, a: P, b: P, extra: Partial<Ouverture> = {}): Ouverture => ({ niveau, type: "fenetre", a, b, allege_m: 0.9, hauteur_m: 1.25, ...extra });
  /** RDC 20 × 12 ; étage 12 × 12 (chambre 0–6, séjour 6–12) : terrasse de 8 × 12 à l'est de l'étage. */
  const base = (ouvertures: Ouverture[], titres: [string, string] = ["Chambre", "Séjour"]) => ({
    ...maquette([piece(0, rect(0, 0, 20, 12)), piece(1, rect(0, 0, 6, 12), titres[0]), piece(1, rect(6, 0, 12, 12), titres[1])]),
    ouvertures,
  });

  it("séjour avec deux fenêtres sur la terrasse : la plus large devient porte-fenêtre, seuil au-dessus du dallage", () => {
    const m = base([fen(1, [12, 2], [12, 3.2]), fen(1, [12, 7], [12, 9]), fen(1, [0, 4], [0, 5.2]), fen(0, [20, 4], [20, 6])]);
    const avant = JSON.stringify(m.ouvertures);
    const r = accesTerrasses(m, toitsBas(m, plat));
    assert.equal(r.acces.length, 1);
    assert.equal(r.acces[0].indice, 1);
    const o = r.ouvertures[1];
    assert.equal(o.type, "baie");
    // Plancher de l'étage à 2,95 m, terrasse finie à 2,95 + 3 cm : seuil à dallage + rejingot.
    assert.ok(Math.abs((o.allege_m ?? 0) - (DALLAGE_TERRASSE_M + REJINGOT_M)) < 1e-9, `seuil ${o.allege_m}`);
    assert.ok((o.hauteur_m ?? 0) >= 2, `passage ${o.hauteur_m}`);
    assert.deepEqual([o.a, o.b], [[12, 7], [12, 9]]);
    // Les autres restent des fenêtres ; la maquette n'est pas modifiée.
    for (const i of [0, 2, 3]) assert.equal(r.ouvertures[i].type, "fenetre");
    assert.equal(JSON.stringify(m.ouvertures), avant);
  });

  it("porte-fenêtre déjà dessinée sur cette façade : choix de l'utilisateur respecté, rien ne change", () => {
    const m = base([fen(1, [12, 2], [12, 3.2]), { niveau: 1, type: "baie", a: [12, 7], b: [12, 8.8] }]);
    const r = accesTerrasses(m, toitsBas(m, plat));
    assert.equal(r.acces.length, 0);
    assert.deepEqual(r.ouvertures, m.ouvertures);
  });

  it("salle de bains sur la terrasse : fenêtre gardée ; chambre : porte-fenêtre", () => {
    const m = base([fen(1, [12, 2], [12, 3]), fen(1, [6, 13], [6, 14])], ["Chambre", "Salle de bains"]);
    assert.equal(accesTerrasses(m, toitsBas(m, plat)).acces.length, 0);
    // L : aile sud 18 × 7 au RDC, étage sur l'aile ouest seulement ; la chambre de l'étage (0–7 × 0–7) a une fenêtre à l'est.
    const l = { ...maquette([piece(0, rect(0, 0, 18, 7)), piece(0, rect(0, 7, 7, 15)), piece(1, rect(0, 0, 7, 7), "Chambre 2"), piece(1, rect(0, 7, 7, 15), "WC")]),
      ouvertures: [fen(1, [7, 2], [7, 3.4]), fen(1, [7, 9], [7, 10])] };
    const r = accesTerrasses(l, toitsBas(l, plat));
    assert.deepEqual(r.acces.map((a) => a.indice), [0]);
  });

  it("appentis (pas de terrasse) ou aucune partie basse : rien ne change", () => {
    const bande = { ...maquette([piece(0, rect(0, 0, 12, 3)), piece(0, rect(0, 3, 12, 10)), piece(1, rect(0, 3, 12, 10))]), ouvertures: [fen(1, [3, 3], [5, 3])] };
    assert.equal(accesTerrasses(bande, toitsBas(bande, deuxPans)).acces.length, 0);
    // Même bande en toit-terrasse : la fenêtre du séjour (« Séjour », façade sud) devient porte-fenêtre.
    assert.equal(accesTerrasses(bande, toitsBas(bande, plat)).acces.length, 1);
    const r = lireMaquette(JSON.parse(readFileSync(new URL("../../../public/visite-demo/maquette-3d.json", import.meta.url), "utf8")));
    assert.ok(r.ok);
    assert.equal(accesTerrasses(r.maquette, toitsBas(r.maquette, plat)).acces.length, 0);
  });

  it("estPieceDeVie : séjour, salon, chambre, bureau oui ; salle de bains, WC, cuisine, cellier, terrasse non", () => {
    for (const t of ["Séjour", "Salon", "Chambre 1", "Bureau", "Salle à manger", "Suite parentale"]) assert.ok(estPieceDeVie({ fonction: "", titre: t }), t);
    for (const t of ["Salle de bains", "WC", "Cuisine", "Cellier", "Terrasse", "Dégagement", "Salle d'eau"]) assert.ok(!estPieceDeVie({ fonction: "", titre: t }), t);
  });
});
