// src/lib/maquette3d/exportGlb.test.ts
// Export .glb (« Images & film pro ») : rôles, matériaux nommés, extras de la racine, aucun objet d'interface.
// Scène construite avec les VRAIS constructeurs (toiture, terrain, balcon) et les marques de la visionneuse ;
// le .glb est écrit par GLTFExporter puis ROUVERT par GLTFLoader (sans WebGL).
// La scène complète de la visionneuse (WebGL) est vérifiée dans un navigateur : voir RAPPORT (exemples exportés).

import { describe, it, before } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { bilanGlb, ecrireGlb, lireJsonGlb, preparerExport } from "./exportGlb.ts";
import { marqueTroncon, nomMateriau, roleArticle, type ContexteTroncon } from "./rolesExport.ts";
import { construireTerrain, construireToit } from "./exterieur3d.ts";
import { construireMeuble } from "./meubles3d.ts";
import { CATALOGUE_INTEGRE } from "./catalogue.ts";
import { EXTERIEUR_DEFAUT, cadreToit } from "./exterieur.ts";
import { lireMaquette, type Maquette } from "./modele.ts";
import type { Materiaux } from "./materiaux.ts";

// Node n'a pas FileReader (utilisé par GLTFExporter pour assembler le binaire).
before(() => {
  const g = globalThis as unknown as { FileReader?: unknown };
  if (!g.FileReader) {
    g.FileReader = class {
      result: ArrayBuffer | string | null = null;
      onloadend: (() => void) | null = null;
      readAsArrayBuffer(b: Blob) { void b.arrayBuffer().then((r) => { this.result = r; this.onloadend?.(); }); }
      readAsDataURL(b: Blob) { void b.arrayBuffer().then((r) => { this.result = `data:${b.type};base64,${Buffer.from(r).toString("base64")}`; this.onloadend?.(); }); }
    };
  }
});

/** Matières sans canevas, marquées comme materiaux.ts le fait (famille, teinte). */
function fauxMateriaux(): Materiaux {
  const m = (couleur: number, famille: string, p: THREE.MeshStandardMaterialParameters = {}) => {
    const x = new THREE.MeshStandardMaterial({ color: couleur, ...p });
    x.userData.famille = famille;
    return x;
  };
  const fixes = {
    mur: m(0xfafafc, "peinture"), arase: m(0x5c5a66, "beton"), plinthe: m(0xe9e8ee, "peinture"), dalle: m(0xf1f0f4, "beton"),
    vitre: m(0xcfe9ef, "verre", { transparent: true, opacity: 0.22 }), alu: m(0x6e6c78, "metal", { metalness: 0.85 }), chrome: m(0xdddddd, "metal", { metalness: 1 }),
    blanc: m(0xf6f6f8, "peinture"), laque: m(0xf2f1f4, "peinture"), noir: m(0x1c1b21, "metal"), pierre: m(0x2f2d33, "plan_travail"),
    chene: m(0xc9a77f, "bois"), noyer: m(0x7a5a40, "bois"), porcelaine: m(0xffffff, "sanitaire"), eau: m(0x9fd3e0, "autre"),
    ecran: m(0x0b0b10, "autre"), feuille: m(0x4b7d38, "vegetal"), feuille2: m(0x6a9a46, "vegetal"), pot: m(0xd8d2c8, "autre"),
    terre: m(0x3b2a1e, "autre"), lampe: m(0xfff2d6, "autre"), marche: m(0xd8c3a5, "bois"),
  };
  const cache = new Map<string, THREE.MeshStandardMaterial>();
  const une = (cle: string, f: () => THREE.MeshStandardMaterial) => cache.get(cle) ?? (cache.set(cle, f()), cache.get(cle)!);
  return {
    ...fixes,
    sol: (t) => une(`sol${t}`, () => m(0xa97c52, t === "platelage" ? "bois" : t === "parquet" ? "parquet" : "carrelage")),
    tissu: (t) => une(`tissu${String(t)}`, () => m(new THREE.Color(t).getHex(), "tissu")),
    tapis: () => m(0xd9d2c4, "textile_sol"),
    solFinition: (f) => une(`sf${f.id}`, () => { const x = m(new THREE.Color(f.teinte).getHex(), "parquet"); x.userData.finition = f.id; return x; }),
    murFinition: (f) => une(`mf${f.id}`, () => { const x = m(new THREE.Color(f.teinte).getHex(), "peinture"); x.userData.finition = f.id; return x; }),
    facade: (f) => une(`fa${f.id}`, () => { const x = m(new THREE.Color(f.teinte).getHex(), "enduit"); x.userData.finition = f.id; return x; }),
    exterieur: (nom, teinte) => une(`ex${nom}${teinte ?? ""}`, () => {
      const x = m(teinte ? new THREE.Color(teinte).getHex() : 0xffffff, nom === "pelouse" ? "vegetal" : nom === "tuile" || nom === "ardoise" || nom === "zinc" ? nom : "pierre");
      if (nom === "tuile") x.userData.teinte = teinte ?? "#b8613f";
      return x;
    }),
    teinte: (c, metal = 0) => une(`te${c}${metal}`, () => m(new THREE.Color(c).getHex(), metal >= 0.5 ? "metal" : "peinture", { metalness: metal })),
    dispose: () => undefined,
  };
}

const MAQUETTE: Maquette = (() => {
  const r = lireMaquette({
    format: "mimmozia.maquette-3d", version: 1, titre: "Maison test",
    niveaux: [{ niveau: 0, libelle: "RDC", altitude_m: 0, hauteur_m: 2.5 }, { niveau: 1, libelle: "Étage", altitude_m: 2.75, hauteur_m: 2.5 }],
    pieces: [
      { id: "entree", titre: "Entrée", fonction: "entree", niveau: 0, polygone_m: [[0, 0], [4, 0], [4, 4], [0, 4]] },
      { id: "sejour", titre: "Séjour", fonction: "sejour", niveau: 0, polygone_m: [[4, 0], [10, 0], [10, 4], [4, 4]] },
      { id: "chambre", titre: "Chambre", fonction: "chambre", niveau: 1, polygone_m: [[0, 0], [10, 0], [10, 4], [0, 4]] },
    ],
    ouvertures: [{ niveau: 0, type: "porte", a: [1, 0], b: [2, 0] }],
    escaliers: [], meubles: [],
  });
  assert.ok(r.ok);
  return r.maquette;
})();

/** Scène comme la visionneuse la construit : niveaux marqués, toiture, terrain, meubles, plus des objets d'INTERFACE. */
function scene(M: Materiaux) {
  const niveau = new THREE.Group();
  niveau.userData.mz = { niveau: 0 };
  const sol = new THREE.Mesh(new THREE.BoxGeometry(4, 0.2, 4), [M.solFinition({ id: "parquet-chene", nom: "", famille: "Parquet", dessin: "parquet", teinte: "#c08a57", module_m: 1.2, rugosite: 0.5 }), M.dalle]);
  sol.userData.mz = { role: "sol", niveau: 0, piece: "sejour" };
  niveau.add(sol);
  const ctx: ContexteTroncon = { niveau: 0, type: "fenetre", ep: 0.22, face: "S", pieces: ["sejour"], force: null };
  const piece = (mat: THREE.Material, nature: Parameters<typeof marqueTroncon>[1], force: ContexteTroncon["force"] = null) => {
    const x = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 0.2), mat);
    x.userData.mz = marqueTroncon({ ...ctx, force }, nature);
    niveau.add(x);
  };
  piece(M.mur, "mur");
  piece(M.vitre, "vitre");
  piece(M.teinte("#3b3e44", 0.6), "menuiserie");
  piece(M.teinte("#8b8e93", 0.05), "autre", "volet");
  piece(M.facade({ id: "enduit-blanc", nom: "", famille: "Enduit", dessin: "enduit", teinte: "#f3f1ec", module_m: 2 }), "autre", "soubassement");
  const cloison = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 0.1), M.mur);
  cloison.userData.mz = marqueTroncon({ ...ctx, type: "plein", face: null, ep: 0.1, pieces: ["entree", "sejour"] }, "mur");
  niveau.add(cloison);
  // Interface : repère PMR (matière basic), cadre de sélection (lignes), objet masqué.
  niveau.add(new THREE.Mesh(new THREE.CircleGeometry(0.75), new THREE.MeshBasicMaterial({ color: 0x16a34a })));
  niveau.add(new THREE.Box3Helper(new THREE.Box3(new THREE.Vector3(), new THREE.Vector3(1, 1, 1))));
  const masque = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), M.mur);
  masque.visible = false;
  niveau.add(masque);

  const c = cadreToit(MAQUETTE);
  assert.ok(c);
  const toit = new THREE.Group();
  toit.add(construireToit(c, EXTERIEUR_DEFAUT, M, () => M.facade({ id: "enduit-blanc", nom: "", famille: "Enduit", dessin: "enduit", teinte: "#f3f1ec", module_m: 2 })));
  const terrain = construireTerrain([[-5, -5], [15, -5], [15, 10], [-5, 10]], { ...EXTERIEUR_DEFAUT, terrain: "pelouse" }, M, -0.2);
  assert.ok(terrain);
  terrain.userData.mz = { role: "terrain", detail: "pelouse" };

  const meubles = new THREE.Group();
  for (const id of ["canape-3p", "balcon", "arbre", "haie", "piscine"]) {
    const a = CATALOGUE_INTEGRE.find((x) => x.id === id);
    assert.ok(a, id);
    const racine = new THREE.Group();
    racine.userData.mz = { ...roleArticle(a), niveau: 0, catalogue: a.id, meuble: `m-${id}` };
    racine.add(construireMeuble(a, M, { gardeCorps: "verre" }));
    meubles.add(racine);
  }
  return { niveaux: [niveau], toit, terrain, meubles };
}

describe("export .glb de la maquette", () => {
  it("nomme chaque objet par son rôle et chaque matériau « modele-<famille>-<rrggbb> », sans interface, et se rouvre", async () => {
    const M = fauxMateriaux();
    const src = scene(M);
    const nbMatieresAvant = (src.niveaux[0].children[0] as THREE.Mesh).material;
    const { racine, bilan } = preparerExport(src, { maquette: MAQUETTE, finitions: { sejour: { sol: "parquet-chene", murs: "sauge" } }, cree_le: "2026-12-11T08:00:00.000Z", maquette_id: "test" });
    assert.ok(bilan.ecartes >= 3, "repère PMR, cadre de sélection et objet masqué écartés");
    // La scène affichée n'est pas touchée (matières d'origine, sans nom).
    assert.equal((src.niveaux[0].children[0] as THREE.Mesh).material, nbMatieresAvant);
    assert.equal(M.mur.name, "");

    const glb = await ecrireGlb(racine);
    const json = lireJsonGlb(glb);
    const b = bilanGlb(json);
    for (const role of ["sol", "facade", "cloison", "vitrage", "menuiserie", "volet", "soubassement", "couverture", "toiture", "rive", "terrain", "meuble", "garde_corps", "arbre", "haie", "piscine", "autre", "facade"] as const) {
      assert.ok((b.noeudsParRole[role] ?? 0) > 0, `rôle ${role} présent`);
    }
    assert.deepEqual(b.maillagesSansRole, [], "aucun maillage sans rôle");
    assert.deepEqual(b.materiauxNonConformes, [], "tous les matériaux suivent la convention");
    assert.deepEqual(b.vitragesOpaques, [], "vitrages transparents (BLEND)");
    assert.ok(b.materiaux.includes("modele-verre-cfe9ef"));
    assert.ok(b.materiaux.includes("modele-tuile-b8613f"), "teinte affichée de la tuile");
    assert.ok(b.materiaux.includes("modele-vegetal-ffffff") || b.materiaux.some((n) => n.startsWith("modele-vegetal-")));
    assert.ok(!b.extensions.some((e) => /draco|meshopt/i.test(e)), "ni Draco ni meshopt");
    assert.equal(b.racine?.["format"], "mimmozia.maquette-glb");
    assert.equal(b.racine?.["unite"], "m");
    assert.match(String(b.racine?.["repere"]), /x = est, y = haut, z = sud/);
    assert.deepEqual((b.racine?.["niveaux"] as unknown[]).length, 2);
    assert.deepEqual(b.racine?.["porte_entree"], { niveau: 0, position_m: [1.5, 0, 0], orientation: "S", largeur_m: 1 });
    // Extras d'un objet : finition du sol, face de la façade, catalogue du meuble.
    const nd = json.nodes ?? [];
    const sol = nd.find((n) => n.name?.startsWith("mz:sol:"));
    assert.deepEqual(sol?.extras, { role: "sol", niveau: 0, piece: "sejour", finition: "parquet-chene" });
    assert.equal(nd.find((n) => n.name?.startsWith("mz:facade:fenetre"))?.extras?.["face"], "S");
    assert.deepEqual(nd.find((n) => n.name?.startsWith("mz:cloison:"))?.extras?.["pieces"], ["entree", "sejour"]);
    assert.ok(nd.some((n) => n.extras?.["role"] === "garde_corps" && n.extras?.["catalogue"] === "balcon"), "garde-corps du balcon");
    assert.ok(nd.some((n) => n.name === "mz:meuble:canape-3p-m-canape-3p" && n.extras?.["catalogue"] === "canape-3p"));
    assert.ok(nd.every((n) => n.name?.startsWith("mz:") || n.name?.startsWith("grp:")), "chaque nœud est nommé");

    // Réouverture par GLTFLoader : mêmes noms (three retire les « : » de Object3D.name et garde le nom glTF
    // d'origine dans userData.name ; Blender garde le nom tel quel), matériaux nommés, extras de la racine.
    const gltf = await new GLTFLoader().parseAsync(glb, "");
    const noms: string[] = [];
    const mats = new Set<string>();
    gltf.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        // Maillage à plusieurs matériaux : un groupe nommé, un maillage par primitive.
        noms.push(String(m.userData["name"] ?? m.parent?.userData["name"] ?? m.name));
        for (const x of Array.isArray(m.material) ? m.material : [m.material]) mats.add(x.name);
      }
    });
    assert.ok(noms.length > 30);
    assert.ok(noms.every((n) => n.startsWith("mz:")), "noms d'origine relus");
    assert.ok([...mats].every((n) => /^modele-[a-z_]+-[0-9a-f]{6}$/.test(n)), [...mats].join(", "));
    let r: THREE.Object3D | undefined;
    gltf.scene.traverse((o) => { if (o.userData["name"] === "mz:racine") r = o; });
    assert.equal(r?.userData["format"], "mimmozia.maquette-glb");
    assert.ok(!noms.some((n) => /pmr|helper/i.test(n)));
  });

  it("noms de matériaux et rôles des articles", () => {
    assert.equal(nomMateriau("verre", "#CFE9EF"), "modele-verre-cfe9ef");
    assert.equal(nomMateriau("bois", "abc"), "modele-bois-aabbcc");
    assert.deepEqual(roleArticle({ forme: "escalier_droit", categorie: "Escaliers" }), { role: "escalier" });
    assert.deepEqual(roleArticle({ forme: "balcon", categorie: "Architecture" }), { role: "autre", detail: "balcon" });
    assert.deepEqual(roleArticle({ forme: "conifere", categorie: "Jardin" }), { role: "arbre", detail: "conifere" });
    assert.deepEqual(roleArticle({ forme: "lit_double", categorie: "Chambre" }), { role: "meuble" });
  });

  it("rôle des morceaux de mur", () => {
    const c: ContexteTroncon = { niveau: 1, type: "porte", ep: 0.22, face: "E", pieces: ["hall"], force: null };
    assert.equal(marqueTroncon(c, "menuiserie").role, "porte_entree");
    assert.equal(marqueTroncon({ ...c, force: "porte_entree" }, "chrome").detail, "poignee");
    assert.equal(marqueTroncon({ ...c, face: null, ep: 0.2 }, "mur").role, "mur_interieur");
    assert.equal(marqueTroncon({ ...c, type: "garde_corps" }, "vitre").role, "garde_corps");
    assert.equal(marqueTroncon(c, "plinthe").role, "autre");
    assert.deepEqual(marqueTroncon(c, "arase"), { role: "facade", detail: "arase", niveau: 1, face: "E", pieces: ["hall"] });
  });
});
