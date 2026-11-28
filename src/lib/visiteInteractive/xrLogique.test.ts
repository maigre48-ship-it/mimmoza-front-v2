// VIS-84 — logique pure du casque VR / mode carton.
// npx tsx --test src/lib/visiteInteractive/xrLogique.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import {
  boutonActif, boutonSous, capInclinaison, cartonPossible, decalagePourRegarder, direction, dispositionMenu, ecartAngulaire,
  messageIndisponible, pastilleVisee, poseMenu, poseXR, suivreFixation, toleranceVisee, verifierCasque, type PastilleXR,
} from "./xrLogique";
import { directionVue } from "../../pages/visite/manifeste";

const proche = (a: number, b: number, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} ≉ ${b}`);

const SOL: PastilleXR = { vers: "cuisine", libelle: "Cuisine", mode: "sol", cap_deg: 90, inclinaison_deg: -28, distance_m: 3 };
const LOIN: PastilleXR = { vers: "chambre", libelle: "Chambre", mode: "sol", cap_deg: 200, inclinaison_deg: -12, distance_m: 7.5 };
const REPERE: PastilleXR = { vers: "etage", libelle: "Étage", mode: "repere", cap_deg: 300, inclinaison_deg: 25, distance_m: 4 };

test("direction() suit exactement la convention de la visionneuse (nord −Z, est +X)", () => {
  for (const [c, i] of [[0, 0], [90, 0], [210, -30], [45, 60]]) {
    const a = direction(c, i);
    const b = directionVue(c, i);
    for (let k = 0; k < 3; k++) proche(a[k], b[k]);
    const r = capInclinaison(a);
    proche(r.cap, c, 1e-6);
    proche(r.inclinaison, i, 1e-6);
  }
  proche(direction(90, 0)[0], 1);
  proche(direction(0, 0)[2], -1);
});

test("pastille au sol posée à sa vraie distance horizontale (stéréo correcte), bornée 1,5–8 m", () => {
  const p = poseXR(SOL);
  proche(Math.hypot(p.position[0], p.position[2]), 3, 1e-9);
  assert.ok(p.position[1] < 0, "sous l'œil");
  proche(Math.hypot(...poseXR({ ...SOL, distance_m: 40 }).position.filter((_, k) => k !== 1) as [number, number]), 8, 1e-9);
  proche(Math.hypot(...poseXR({ ...SOL, distance_m: 0.2 }).position.filter((_, k) => k !== 1) as [number, number]), 1.5, 1e-9);
  // taille angulaire ~ constante : la pastille lointaine est plus grande en mètres
  assert.ok(poseXR(LOIN).rayon > poseXR(SOL).rayon);
  assert.equal(poseXR(REPERE).portee, 3);
});

test("visée : la pastille regardée est retenue, une direction voisine hors tolérance ne l'est pas", () => {
  const tous = [SOL, LOIN, REPERE];
  assert.equal(pastilleVisee(direction(90, -28), tous)?.vers, "cuisine");
  assert.equal(pastilleVisee(direction(91.5, -27), tous)?.vers, "cuisine", "petit tremblement toléré");
  assert.equal(pastilleVisee(direction(110, -28), tous), null);
  assert.equal(pastilleVisee(direction(300, 25), tous)?.vers, "etage");
  assert.equal(pastilleVisee(direction(0, 0), tous), null);
  assert.ok(toleranceVisee(poseXR(SOL)) > 2.5 && toleranceVisee(poseXR(SOL)) < 10);
});

test("visée depuis la MAIN (manette) : le rayon vers la pastille la touche malgré le décalage main / œil", () => {
  const main: [number, number, number] = [0.2, -0.4, -0.2];
  const cible = poseXR(SOL).position;
  const d: [number, number, number] = [cible[0] - main[0], cible[1] - main[1], cible[2] - main[2]];
  assert.equal(pastilleVisee(d, [SOL, LOIN], main)?.vers, "cuisine");
  // le même rayon tiré depuis l'œil ne touche pas forcément : l'origine compte
  assert.equal(pastilleVisee([0, 0, -1], [SOL, LOIN], main), null);
  // une pastille derrière la main est ignorée
  assert.equal(pastilleVisee([-d[0], -d[1], -d[2]], [SOL], main), null);
});

test("menu flottant : pièces sur 3 colonnes puis Jour · Nuit · Masquer · Quitter ; clic UV → bouton", () => {
  const menu = [
    { titre: "Séjour", panoramas: ["sejour-1", "sejour-2"] }, { titre: "Cuisine", panoramas: ["cuisine"] },
    { titre: "Chambre parentale", panoramas: ["ch1"] }, { titre: "Salle de bain", panoramas: ["sdb"] }, { titre: "Vide", panoramas: [] },
  ];
  const d = dispositionMenu("Résidence Les Tilleuls", menu, true);
  assert.deepEqual(d.boutons.map((b) => b.libelle), ["Séjour", "Cuisine", "Chambre parentale", "Salle de bain", "Jour", "Nuit", "Masquer le menu", "Quitter la visite VR"]);
  for (const b of d.boutons) {
    const u = (b.x + b.l / 2) / d.largeur;
    const v = 1 - (b.y + b.h / 2) / d.hauteur;
    assert.equal(boutonSous(d, u, v)?.cle, b.cle);
  }
  assert.equal(boutonSous(d, 0.005, 0.5), null, "marge");
  assert.equal(boutonSous(d, 0.5, 0.99), null, "titre");
  const sans = dispositionMenu("X", menu, false);
  assert.ok(!sans.boutons.some((b) => b.action.type === "ambiance"), "sans nuit : pas de bascule");
  const etat = { panorama: "sejour-2", piecesCourantes: ["sejour-1", "sejour-2"], ambiance: "nuit" as const };
  assert.deepEqual(d.boutons.filter((b) => boutonActif(b, etat)).map((b) => b.libelle), ["Séjour", "Nuit"]);
});

test("menu devant la tête, sous l'horizon ; décalage de lacet pour arriver face au cap initial", () => {
  const p = poseMenu(90);
  assert.ok(p.position[0] > 1 && p.position[1] < 0);
  proche(Math.hypot(...p.position), 1.6, 1e-9);
  proche(decalagePourRegarder(30, 30), 0);
  proche(decalagePourRegarder(350, 10), 20);
  proche(decalagePourRegarder(10, 350), -20);
  assert.ok(Math.abs(decalagePourRegarder(0, 180)) === 180);
});

test("fixation du regard : 1,6 s sur la même cible déclenche UNE fois ; changer de cible remet à zéro", () => {
  let f = { cle: null as string | null, depuis: 0 };
  let r = suivreFixation(f, "pastille-cuisine", 1000);
  assert.equal(r.progression, 0);
  f = r.fixation;
  r = suivreFixation(f, "pastille-cuisine", 1800);
  proche(r.progression, 0.5);
  assert.equal(r.declenche, false);
  r = suivreFixation(r.fixation, "pastille-cuisine", 2700);
  assert.equal(r.declenche, true);
  r = suivreFixation(r.fixation, "pastille-cuisine", 5000);
  assert.equal(r.declenche, false, "pas de second déclenchement sans quitter la cible");
  r = suivreFixation(r.fixation, null, 5100);
  r = suivreFixation(r.fixation, "bouton-nuit", 5200);
  assert.equal(r.progression, 0);
});

test("disponibilité : https exigé, navigateur sans WebXR, casque absent, casque présent ; messages de repli", async () => {
  assert.deepEqual(await verifierCasque({ xr: { isSessionSupported: async () => true } }, false), { etat: "indisponible", raison: "https" });
  assert.deepEqual(await verifierCasque({}, true), { etat: "indisponible", raison: "navigateur" });
  assert.deepEqual(await verifierCasque(undefined, true), { etat: "indisponible", raison: "navigateur" });
  assert.deepEqual(await verifierCasque({ xr: { isSessionSupported: async () => false } }, true), { etat: "indisponible", raison: "casque" });
  assert.deepEqual(await verifierCasque({ xr: { isSessionSupported: async () => { throw new Error("x"); } } }, true), { etat: "indisponible", raison: "erreur" });
  assert.deepEqual(await verifierCasque({ xr: { isSessionSupported: async (m) => m === "immersive-vr" } }, true), { etat: "disponible" });
  assert.match(messageIndisponible("navigateur", true), /Meta Quest.*Carton/);
  assert.match(messageIndisponible("casque", false), /reste disponible/);
  assert.equal(cartonPossible(true, true), true);
  assert.equal(cartonPossible(false, true), false);
  assert.ok(ecartAngulaire([1, 0, 0], [0, 1, 0]) - 90 < 1e-9);
});
