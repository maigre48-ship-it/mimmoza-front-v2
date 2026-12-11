// src/lib/maquette3d-bim/recoloration.test.ts — MAQUETTE-BIM-1 (11/12/2026)
// Bascule Maquette → BIM → Maquette sur une scène three.js minimale construite comme scene.ts (marques userData.mz
// posées par les mêmes fonctions : marqueTroncon, roleArticle) : matériaux d'origine restaurés À L'IDENTIQUE (Vitest).
import { readFileSync } from "node:fs";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { lireMaquette } from "../maquette3d/modele";
import { marqueTroncon, roleArticle } from "../maquette3d/rolesExport";
import { CATALOGUE_INTEGRE } from "../maquette3d/catalogue";
import { quantifierMaquette } from "./quantitatifMaquette";
import { rattacher } from "./rattachement";
import { COULEURS_LOTS, COULEUR_HORS_DPGF } from "./lotsCouleurs";
import { marqueObjet, objetSous, RecolorationBim, type ClasseurBim } from "./recoloration";

const lu = lireMaquette(JSON.parse(readFileSync(new URL("../../../public/visite-demo/maquette-3d.json", import.meta.url), "utf8")));
if (!lu.ok) throw new Error(lu.erreur);
const maquette = lu.maquette;
const q = quantifierMaquette(maquette);

/** Scène minimale « comme scene.ts » : groupe de niveau (mz { niveau }), murs à 6 matières, sol à 2 matières, vitre, meuble, toit, sol de studio. */
function sceneMinimale() {
  const scene = new THREE.Scene();
  const mur = new THREE.MeshStandardMaterial({ color: 0xf3f1ec, name: "modele-enduit-f3f1ec" });
  const peinture = new THREE.MeshStandardMaterial({ color: 0xf7f6f2, name: "modele-peinture-f7f6f2" });
  const parquet = new THREE.MeshStandardMaterial({ color: 0xb08968, name: "modele-parquet-b08968" });
  const dalle = new THREE.MeshStandardMaterial({ color: 0xcccccc, name: "modele-beton-cccccc" });
  const vitre = new THREE.MeshPhysicalMaterial({ color: 0xdfefff, transparent: true, opacity: 0.25, name: "modele-verre-dfefff" });
  const tissu = new THREE.MeshStandardMaterial({ color: 0x8a7d6b });
  const tuile = new THREE.MeshStandardMaterial({ color: 0xb8613f, side: THREE.DoubleSide });
  const studio = new THREE.MeshStandardMaterial({ color: 0xe7e5ed });

  const niv0 = new THREE.Group();
  niv0.userData.mz = { niveau: 0 };
  scene.add(niv0);
  const ctx = { niveau: 0, type: "plein" as const, ep: 0.22, face: "S" as const, pieces: ["sejour"], force: null };
  const murFacade = new THREE.Mesh(new THREE.BoxGeometry(6, 2.5, 0.22), [mur, mur, mur, mur, mur, peinture]);
  murFacade.position.set(7, 1.25, 0);
  murFacade.userData.mz = marqueTroncon(ctx, "mur");
  niv0.add(murFacade);
  const cloison = new THREE.Mesh(new THREE.BoxGeometry(3, 2.5, 0.11), peinture);
  cloison.userData.mz = marqueTroncon({ ...ctx, face: null, ep: 0.11, pieces: ["wc", "bureau"] }, "mur");
  niv0.add(cloison);
  const verre = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.25, 0.02), vitre);
  verre.userData.mz = marqueTroncon({ ...ctx, type: "fenetre" }, "vitre");
  niv0.add(verre);
  const sol = new THREE.Mesh(new THREE.BoxGeometry(6, 0.2, 5), [parquet, dalle]);
  sol.userData.mz = { role: "sol", niveau: 0, piece: "bureau" };
  niv0.add(sol);

  const canape = CATALOGUE_INTEGRE.find((a) => a.id === "canape-3p")!;
  const racine = new THREE.Group();
  racine.userData.meuble = "demo-2";
  racine.userData.mz = { ...roleArticle(canape), niveau: 0, catalogue: canape.id, meuble: "demo-2" };
  const assise = new THREE.Mesh(new THREE.BoxGeometry(2, 0.4, 0.9), tissu);
  racine.add(assise);
  scene.add(racine);

  const toit = new THREE.Group();
  const couverture = new THREE.Mesh(new THREE.PlaneGeometry(10, 6), tuile);
  couverture.userData.mz = { role: "couverture", detail: "tuile" };
  toit.add(couverture);
  scene.add(toit);

  const solStudio = new THREE.Mesh(new THREE.CircleGeometry(120, 16), studio);
  scene.add(solStudio);
  const repere = new THREE.Mesh(new THREE.SphereGeometry(0.1), studio);
  repere.userData.mz = { role: "autre", interface: true };
  scene.add(repere);

  const maillages = [murFacade, cloison, verre, sol, assise, couverture, solStudio, repere];
  return { scene, maillages, murFacade, cloison, verre, sol, assise, couverture, solStudio, repere, peinture };
}

/** Le même classement que useVueBim (lot principal, mobilier en gris). */
const classer: ClasseurBim = (mesh) => {
  const m = marqueObjet(mesh);
  if (!m) return null;
  const r = rattacher(m, q);
  if (r.type !== "postes") return { couleur: COULEUR_HORS_DPGF, style: "hors" };
  return { couleur: COULEURS_LOTS[r.postes[0].lot], style: "plein" };
};
const couleur = (m: THREE.Material | THREE.Material[]): string => `#${((Array.isArray(m) ? m[0] : m) as THREE.MeshStandardMaterial).color.getHexString()}`;

describe("bascule Maquette ↔ BIM", () => {
  it("recolore par lot, puis restaure les matériaux d'origine à l'identique (mêmes références, tableaux compris)", () => {
    const s = sceneMinimale();
    const avant = new Map(s.maillages.map((m) => [m, m.material]));
    const avantTableaux = new Map(s.maillages.filter((m) => Array.isArray(m.material)).map((m) => [m, [...(m.material as THREE.Material[])]]));
    const reco = new RecolorationBim();
    const n = reco.appliquer(s.scene, classer);
    expect(n).toBe(6); // ni le sol de studio (sans marque) ni le repère d'interface
    expect(couleur(s.murFacade.material)).toBe(COULEURS_LOTS["03"]);
    expect((s.murFacade.material as THREE.Material[]).length).toBe(6);
    expect(couleur(s.cloison.material)).toBe(COULEURS_LOTS["09"]);
    expect(couleur(s.verre.material)).toBe(COULEURS_LOTS["07"]);
    expect((s.verre.material as THREE.Material).transparent).toBe(true); // le vitrage reste transparent
    expect(couleur(s.sol.material)).toBe(COULEURS_LOTS["12"]);
    expect(couleur(s.assise.material)).toBe(COULEUR_HORS_DPGF);
    expect(couleur(s.couverture.material)).toBe(COULEURS_LOTS["04"]);
    expect((s.couverture.material as THREE.Material).side).toBe(THREE.DoubleSide);
    expect(s.solStudio.material).toBe(avant.get(s.solStudio));
    expect(s.repere.material).toBe(avant.get(s.repere));
    // Réappliquer ne change rien (pas de nouveaux matériaux).
    const apres1 = new Map(s.maillages.map((m) => [m, m.material]));
    reco.appliquer(s.scene, classer);
    for (const m of s.maillages) expect(m.material).toBe(apres1.get(m));

    const r = reco.restaurer();
    expect(r).toEqual({ restaures: 6, laisses: 0 });
    for (const m of s.maillages) expect(m.material, m.uuid).toBe(avant.get(m));
    for (const [m, t] of avantTableaux) (m.material as THREE.Material[]).forEach((x, i) => expect(x).toBe(t[i]));
    expect(couleur(s.murFacade.material)).toBe("#f3f1ec");
  });

  it("aller-retour répété : toujours les mêmes références, matériaux BIM libérés", () => {
    const s = sceneMinimale();
    const avant = new Map(s.maillages.map((m) => [m, m.material]));
    const liberes: string[] = [];
    for (let i = 0; i < 3; i++) {
      const reco = new RecolorationBim();
      reco.appliquer(s.scene, classer);
      const bim = (s.cloison.material as THREE.Material);
      bim.addEventListener("dispose", () => liberes.push(bim.name));
      reco.restaurer();
      for (const m of s.maillages) expect(m.material).toBe(avant.get(m));
    }
    expect(liberes.length).toBe(3);
  });

  it("si la scène change un matériau pendant la vue BIM (finitions), c'est le sien qui est gardé", () => {
    const s = sceneMinimale();
    const reco = new RecolorationBim();
    reco.appliquer(s.scene, classer);
    const nouvelle = new THREE.MeshStandardMaterial({ color: 0x123456 });
    s.cloison.material = nouvelle; // setFinitions de la visionneuse
    reco.appliquer(s.scene, classer); // tic suivant : recoloré, nouvel original gardé
    expect(couleur(s.cloison.material)).toBe(COULEURS_LOTS["09"]);
    expect(reco.original(s.cloison)).toBe(nouvelle);
    reco.restaurer();
    expect(s.cloison.material).toBe(nouvelle);
  });

  it("mise en évidence d'un lot : les autres objets sont atténués, puis tout revient", () => {
    const s = sceneMinimale();
    const avant = new Map(s.maillages.map((m) => [m, m.material]));
    const reco = new RecolorationBim();
    const lot = "12";
    reco.appliquer(s.scene, (mesh) => {
      const t = classer(mesh);
      if (!t) return null;
      const m = marqueObjet(mesh)!;
      const r = rattacher(m, q);
      return r.type === "postes" && r.postes.some((p) => p.lot === lot) ? { couleur: COULEURS_LOTS[lot], style: "plein" } : { ...t, style: "attenue" };
    });
    expect(couleur(s.sol.material)).toBe(COULEURS_LOTS["12"]);
    expect((s.murFacade.material as THREE.Material[])[0].transparent).toBe(true);
    reco.restaurer();
    for (const m of s.maillages) expect(m.material).toBe(avant.get(m));
  });

  it("marque héritée du groupe de niveau et objet sous le pointeur", () => {
    const s = sceneMinimale();
    expect(marqueObjet(s.assise)).toMatchObject({ role: "meuble", meuble: "demo-2", niveau: 0 });
    expect(marqueObjet(s.repere)).toBeNull();
    expect(marqueObjet(s.solStudio)).toBeNull();
    const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
    camera.position.set(7, 1.25, 10);
    camera.lookAt(7, 1.25, 0);
    camera.updateMatrixWorld();
    s.scene.updateMatrixWorld(true);
    expect(objetSous(s.scene, camera, { x: 0, y: 0 }, (m) => marqueObjet(m) !== null)).toBe(s.murFacade);
  });
});
