// src/lib/maquette3d-bim/pauseEtPanneau.test.ts — MAQUETTE-BIM-3 (11/12/2026)
// Défaut 2 : bascule BIM, puis pause (`inactif`, ex. « Images & film pro » ouvert) → matériaux d'origine restaurés à
//   l'identique ET bouton revenu sur « Maquette » (désactivé, infobulle), puis reprise à la fin de la pause.
// Défaut 1 : le panneau BIM commence à droite du sélecteur d'étage (.m3d-niveaux), mesuré ou en repli CSS.
// Sans DOM (pas de jsdom dans le dépôt) : le bouton est rendu par react-dom/server ; la scène est une scène three.js.
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { BoutonBim, PanneauBim } from "../../spaces/visite/bim/CoucheBimMaquette";
import type { VueBim } from "../../spaces/visite/bim/useVueBim";
import { lireMaquette } from "../maquette3d/modele";
import { marqueTroncon } from "../maquette3d/rolesExport";
import { chiffrerMaquette } from "./chiffrageMaquetteBim";
import { affichageVueBim, ECART_PANNEAU_BIM_PX, GAUCHE_PANNEAU_BIM_REPLI_PX, gaucheDuPanneauBim } from "./etatVueBim";
import { COULEURS_LOTS } from "./lotsCouleurs";
import { quantifierMaquette } from "./quantitatifMaquette";
import { marqueObjet, RecolorationBim, type ClasseurBim } from "./recoloration";
import { rattacher } from "./rattachement";

const lu = lireMaquette(JSON.parse(readFileSync(new URL("../../../public/visite-demo/maquette-3d.json", import.meta.url), "utf8")));
if (!lu.ok) throw new Error(lu.erreur);
const q = quantifierMaquette(lu.maquette);
const chiffrage = chiffrerMaquette(q);

const classer: ClasseurBim = (mesh) => {
  const m = marqueObjet(mesh);
  if (!m) return null;
  const r = rattacher(m, q);
  return r.type === "postes" ? { couleur: COULEURS_LOTS[r.postes[0].lot], style: "plein" } : { couleur: "#cfcdd6", style: "hors" };
};

function scene() {
  const s = new THREE.Scene();
  const niv = new THREE.Group();
  niv.userData.mz = { niveau: 0 };
  s.add(niv);
  const enduit = new THREE.MeshStandardMaterial({ color: 0xf3f1ec, name: "modele-enduit" });
  const peinture = new THREE.MeshStandardMaterial({ color: 0xf7f6f2, name: "modele-peinture" });
  const mur = new THREE.Mesh(new THREE.BoxGeometry(6, 2.5, 0.22), [enduit, enduit, enduit, enduit, enduit, peinture]);
  mur.userData.mz = marqueTroncon({ niveau: 0, type: "plein", ep: 0.22, face: "S", pieces: ["sejour"], force: null }, "mur");
  niv.add(mur);
  const parquet = new THREE.MeshStandardMaterial({ color: 0xb08968, name: "modele-parquet" });
  const sol = new THREE.Mesh(new THREE.BoxGeometry(6, 0.2, 5), parquet);
  sol.userData.mz = { role: "sol", niveau: 0, piece: "bureau" };
  niv.add(sol);
  return { s, mur, sol, maillages: [mur, sol] };
}

/** Faux VueBim : ce que lisent BoutonBim et PanneauBim. */
function vue(actif: boolean): VueBim {
  const rien = (): void => {};
  return {
    actif, basculer: rien, activer: rien, disponible: true, quantitatif: q, chiffrage, lotSelectionne: null, choisirLot: rien,
    fiche: null, fermerFiche: rien, dpgfOuverte: false, ouvrirDpgf: rien, dpgf: null,
  };
}
const bouton = (actif: boolean, inactif: boolean): string => renderToStaticMarkup(createElement(BoutonBim, { vue: vue(actif), inactif }));
const misEnAvant = (html: string): string[] => [...html.matchAll(/<span class="bim3d-actif">([^<]+)<\/span>/g)].map((m) => m[1]);

describe("défaut 2 — pause de la vue BIM : bouton et matériaux suivent l'état réel", () => {
  it("bascule → inactif → bouton sur « Maquette » (désactivé, infobulle) et matériaux d'origine ; reprise ensuite", () => {
    const { s, mur, sol, maillages } = scene();
    const origine = new Map(maillages.map((m) => [m, m.material]));
    const tableau = [...(mur.material as THREE.Material[])];
    // Pilote fidèle à l'effet de useVueBim : recolorer tant que affichageVueBim(...).recolorer, sinon restaurer (nettoyage).
    let reco: RecolorationBim | null = null;
    const piloter = (actif: boolean, inactif: boolean): void => {
      const a = affichageVueBim(actif, inactif);
      if (a.recolorer) { reco ??= new RecolorationBim(); reco.appliquer(s, classer); }
      else if (reco) { reco.restaurer(); reco = null; }
    };

    // 1. Vue maquette.
    piloter(false, false);
    let html = bouton(false, false);
    expect(misEnAvant(html)).toEqual(["Maquette"]);
    expect(html).toContain('aria-pressed="false"');
    expect(html).not.toContain("disabled");

    // 2. Bascule en BIM : recoloré, « BIM » mis en avant, bouton enfoncé.
    piloter(true, false);
    expect(mur.material).not.toBe(origine.get(mur));
    expect(`#${((mur.material as THREE.MeshStandardMaterial[])[0]).color.getHexString()}`).toBe(COULEURS_LOTS["03"]);
    html = bouton(true, false);
    expect(misEnAvant(html)).toEqual(["BIM"]);
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain('data-etat-bim="bim"');

    // 3. `inactif` passe à vrai pendant que le BIM est allumé (Images & film pro ouvert).
    piloter(true, true);
    for (const m of maillages) expect(m.material).toBe(origine.get(m));
    (mur.material as THREE.Material[]).forEach((x, i) => expect(x).toBe(tableau[i]));
    expect(sol.material).toBe(origine.get(sol));
    html = bouton(true, true);
    expect(misEnAvant(html)).toEqual(["Maquette"]); // AVANT le correctif : ["BIM"]
    expect(html).toContain('aria-pressed="false"');
    expect(html).toContain("disabled");
    expect(html).toContain('data-etat-bim="pause"');
    expect(html).toMatch(/title="Vue BIM en pause[^"]*vraies matières[^"]*"/);

    // 4. Fin de la pause : la vue BIM demandée revient.
    piloter(true, false);
    expect(mur.material).not.toBe(origine.get(mur));
    expect(misEnAvant(bouton(true, false))).toEqual(["BIM"]);
    piloter(false, false);
    for (const m of maillages) expect(m.material).toBe(origine.get(m));
  });

  it("table d'états : une seule règle pour le bouton et la recoloration", () => {
    expect(affichageVueBim(false, false)).toMatchObject({ etat: "maquette", recolorer: false, appuye: false, desactive: false, misEnAvant: "Maquette" });
    expect(affichageVueBim(true, false)).toMatchObject({ etat: "bim", recolorer: true, appuye: true, desactive: false, misEnAvant: "BIM" });
    expect(affichageVueBim(true, true)).toMatchObject({ etat: "pause", recolorer: false, appuye: false, desactive: true, misEnAvant: "Maquette" });
    expect(affichageVueBim(false, true)).toMatchObject({ etat: "maquette", recolorer: false, appuye: false, desactive: true, misEnAvant: "Maquette" });
    expect(affichageVueBim(false, true).titre).toMatch(/indisponible/);
  });
});

describe("défaut 1 — le panneau BIM ne recouvre pas le sélecteur d'étage", () => {
  it("bord gauche mesuré = bord droit du sélecteur + 12 px (écran large, mobile, conteneur décalé, sans sélecteur)", () => {
    expect(gaucheDuPanneauBim({ left: 12, right: 78, width: 66 }, { left: 0 })).toBe(90); // RDC / R+1 : 78 + 12
    expect(gaucheDuPanneauBim({ left: 12, right: 68, width: 56 }, { left: 0 })).toBe(80); // ≤ 760 px : puces de 46 px
    expect(gaucheDuPanneauBim({ left: 212, right: 278.4, width: 66.4 }, { left: 200 })).toBe(91); // arrondi vers le haut
    expect(gaucheDuPanneauBim(null, { left: 0 })).toBe(ECART_PANNEAU_BIM_PX); // un seul niveau : pas de sélecteur
    expect(gaucheDuPanneauBim({ left: 0, right: 0, width: 0 }, { left: 0 })).toBe(ECART_PANNEAU_BIM_PX); // masqué
    for (const right of [60, 78, 84, 130]) expect(gaucheDuPanneauBim({ left: 12, right, width: right - 12 }, { left: 0 })).toBeGreaterThan(right);
  });

  it("le repli CSS (avant mesure) laisse passer le sélecteur tel que visiteMaquette3D.css le dessine", () => {
    const visite = readFileSync(new URL("../../spaces/visite/visiteMaquette3D.css", import.meta.url), "utf8");
    const bloc = (sel: string): string => visite.match(new RegExp(`\\n${sel.replace(".", "\\.")} \\{([^}]*)\\}`))?.[1] ?? "";
    const px = (txt: string, re: RegExp): number => Number(txt.match(re)?.[1] ?? NaN);
    const niveaux = bloc(".m3d-niveaux");
    const gaucheSel = px(niveaux, /left:\s*(\d+)px/);
    const padH = px(niveaux, /padding:\s*\d+px\s+(\d+)px/);
    const puce = px(bloc(".m3d-puce"), /min-width:\s*(\d+)px/);
    expect([gaucheSel, padH, puce].every(Number.isFinite)).toBe(true);
    const bordDroit = gaucheSel + puce + 2 * padH + 2; // + bordures de 1 px
    expect(bordDroit).toBe(78); // ancien `left: 64px` du panneau → 14 px recouverts (défaut signalé)
    const bim = readFileSync(new URL("../../spaces/visite/bim/coucheBimMaquette.css", import.meta.url), "utf8");
    expect(bim).toMatch(new RegExp(`left: var\\(--bim3d-gauche, ${GAUCHE_PANNEAU_BIM_REPLI_PX}px\\)`));
    expect(GAUCHE_PANNEAU_BIM_REPLI_PX).toBeGreaterThanOrEqual(bordDroit + ECART_PANNEAU_BIM_PX);
    expect(bim).not.toMatch(/\.bim3d-panneau \{[^}]*left: 64px/);
  });

  it("le panneau rendu porte la variable --bim3d-gauche mesurée", () => {
    const html = renderToStaticMarkup(createElement(PanneauBim, { vue: vue(true), gauche: 90 }));
    expect(html).toMatch(/<aside class="bim3d-panneau"[^>]*style="--bim3d-gauche:90px"/);
    expect(renderToStaticMarkup(createElement(PanneauBim, { vue: vue(true) }))).not.toContain("--bim3d-gauche");
  });
});
