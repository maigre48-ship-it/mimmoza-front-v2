// src/lib/maquette3d/meubles3d.ts
// =============================================================================
// Meubles de la maquette 3D dessinés en code, d'après la « forme » d'un article
// du catalogue et ses dimensions. Repère local : origine au sol, au centre de
// l'emprise ; largeur sur X, profondeur sur Z ; le DOS est côté −Z, la face
// (assise, pied de lit, façade) côté +Z.
// Les articles du Studio qui ont un modèle .glb le chargent (voir scene.ts) :
// ce dessin sert alors d'aperçu pendant le chargement et de repli.
// =============================================================================

import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { ArticleCatalogue } from "./catalogue";
import type { Materiaux } from "./materiaux";

type Mat = THREE.Material;

const geoCache = new Map<string, THREE.BufferGeometry>();

function boite(w: number, h: number, d: number, r: number): THREE.BufferGeometry {
  const rr = Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001);
  const cle = `${w.toFixed(3)}|${h.toFixed(3)}|${d.toFixed(3)}|${rr.toFixed(3)}`;
  let g = geoCache.get(cle);
  if (!g) {
    g = rr > 0.004 ? new RoundedBoxGeometry(w, h, d, 3, rr) : new THREE.BoxGeometry(w, h, d);
    geoCache.set(cle, g);
  }
  return g;
}

class Dessin {
  readonly groupe = new THREE.Group();
  /** Pavé arrondi : (x, z) = centre en plan, y = base. */
  b(w: number, h: number, d: number, x: number, y: number, z: number, mat: Mat, r = 0.02): THREE.Mesh {
    const m = new THREE.Mesh(boite(w, h, d, r), mat);
    m.position.set(x, y + h / 2, z);
    m.castShadow = m.receiveShadow = true;
    this.groupe.add(m);
    return m;
  }
  c(rh: number, rb: number, h: number, x: number, y: number, z: number, mat: Mat, seg = 20): THREE.Mesh {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rh, rb, h, seg), mat);
    m.position.set(x, y + h / 2, z);
    m.castShadow = m.receiveShadow = true;
    this.groupe.add(m);
    return m;
  }
}

function pieds(d: Dessin, l: number, p: number, h: number, mat: Mat, retrait = 0.06, ep = 0.035): void {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) d.b(ep, h, ep, sx * (l / 2 - retrait), 0, sz * (p / 2 - retrait), mat, 0.006);
}

function chaise(d: Dessin, M: Materiaux, x: number, z: number, face: 1 | -1): void {
  d.b(0.44, 0.06, 0.44, x, 0.43, z, M.tissu(0x2a2a30, 2), 0.02);
  d.b(0.44, 0.48, 0.05, x, 0.48, z - face * 0.2, M.tissu(0x2a2a30, 2), 0.02);
  for (const lx of [-0.18, 0.18]) for (const lz of [-0.18, 0.18]) d.c(0.012, 0.012, 0.43, x + lx, 0, z + lz, M.noir, 6);
}

function plante(d: Dessin, M: Materiaux, h: number): void {
  const s = h / 1.2;
  d.c(0.17 * s, 0.13 * s, 0.38 * s, 0, 0, 0, M.pot, 24);
  d.c(0.15 * s, 0.15 * s, 0.01, 0, 0.37 * s, 0, M.terre);
  const feuille = new THREE.PlaneGeometry(0.12, 0.42);
  feuille.translate(0, 0.21, 0);
  const touffe = new THREE.Group();
  touffe.position.y = 0.36 * s;
  for (let i = 0; i < 26; i++) {
    const f = new THREE.Mesh(feuille, i % 2 ? M.feuille : M.feuille2);
    f.castShadow = true;
    const k = s * (0.8 + ((i * 37) % 80) / 100);
    f.scale.setScalar(k);
    f.rotation.set(((i * 53) % 180) / 100 - 0.9, (i * 2.4) % (Math.PI * 2), ((i * 71) % 180) / 100 - 0.9);
    f.position.y = ((i * 13) % 25) / 100 * s;
    touffe.add(f);
  }
  d.groupe.add(touffe);
}

/** Dessine l'article ; la teinte du catalogue colore le tissu (lits, canapés) ou la laque (rangements). */
export interface OptionsMeuble {
  /** Escalier : hauteur à franchir jusqu'au plancher du niveau supérieur (m). */
  readonly montee?: number;
  /** Architecture au rez-de-chaussée : distance du plancher au terrain (m), pour descendre jusqu'au sol. */
  readonly socle?: number;
  /** Balcons : garde-corps comme ceux de la maquette (réglages de l'extérieur). */
  readonly gardeCorps?: "verre" | "barreaux" | "plein";
  readonly matMenuiserie?: THREE.Material;
  readonly matPlein?: THREE.Material;
}

/** Garde-corps d'1 m sur la longueur L, centré en (x, z), tourné de `rotY` (style des réglages de l'extérieur). */
function gardeCorps(d: Dessin, M: Materiaux, opts: OptionsMeuble, L: number, x: number, z: number, rotY: number): void {
  const g = new Dessin();
  const metal = opts.matMenuiserie ?? M.noir;
  const style = opts.gardeCorps ?? "verre";
  if (style === "plein") {
    g.b(L, 1, 0.12, 0, 0, 0, opts.matPlein ?? M.dalle, 0.004);
    g.b(L + 0.02, 0.04, 0.16, 0, 1, 0, M.arase, 0.004);
  } else {
    if (style === "barreaux") {
      const n = Math.max(2, Math.ceil(L / 0.11));
      for (let i = 0; i <= n; i++) g.b(0.018, 0.9, 0.018, -L / 2 + 0.03 + ((L - 0.06) * i) / n, 0.06, 0, metal, 0.003);
      g.b(L, 0.03, 0.03, 0, 0.06, 0, metal, 0.004);
    } else {
      g.b(L - 0.04, 0.9, 0.015, 0, 0.07, 0, M.vitre, 0.002);
    }
    g.b(L, 0.04, 0.05, 0, 0.98, 0, metal, 0.006);
    for (const sx of [-1, 1]) g.b(0.04, 1.02, 0.04, sx * (L / 2 - 0.02), 0, 0, metal, 0.006);
  }
  g.groupe.position.set(x, 0, z);
  g.groupe.rotation.y = rotY;
  g.groupe.userData.mz = { role: "garde_corps", detail: style }; // export .glb : rôle lu par Unreal
  d.groupe.add(g.groupe);
}

export function construireMeuble(article: ArticleCatalogue, M: Materiaux, opts: OptionsMeuble = {}): THREE.Group {
  const [l, p, h] = article.dimensions_m;
  const d = new Dessin();
  const teinte = article.teinte;
  switch (article.forme) {
    case "lit_double":
    case "lit_simple": {
      d.b(l, 0.3, p, 0, 0, 0, M.chene, 0.02);
      d.b(l - 0.06, 0.22, p - 0.08, 0, 0.3, 0.02, M.tissu(0xf4f1ea), 0.06);
      d.b(l + 0.02, 0.09, p * 0.62, 0, 0.49, p * 0.18, M.tissu(teinte ?? 0x8fb06a), 0.04);
      const n = article.forme === "lit_double" ? 2 : 1;
      for (let i = 0; i < n; i++) d.b(n === 2 ? l * 0.4 : l * 0.7, 0.13, 0.36, n === 2 ? (i ? 1 : -1) * l * 0.23 : 0, 0.52, -p / 2 + 0.3, M.tissu(0xf4f1ea), 0.06);
      d.b(l + 0.1, Math.max(0.8, h), 0.08, 0, 0, -p / 2 - 0.04, M.tissu(0xd9c7a2, 2), 0.03);
      break;
    }
    case "chevet": {
      d.b(l, h, p, 0, 0, 0, M.chene, 0.015);
      d.c(0.07, 0.09, 0.04, 0, h, 0, M.chrome);
      d.c(0.005, 0.005, 0.3, 0, h + 0.04, 0, M.chrome, 6);
      d.c(0.1, 0.14, 0.16, 0, h + 0.3, 0, M.lampe);
      break;
    }
    case "armoire": {
      const mat = teinte ? M.tissu(teinte, 1) : M.laque;
      d.b(l, h, p, 0, 0, 0, mat, 0.01);
      const n = Math.max(2, Math.round(l / 0.5));
      for (let i = 1; i < n; i++) d.b(0.012, h - 0.15, 0.01, -l / 2 + (i * l) / n, 0.08, p / 2 + 0.003, M.arase, 0.002);
      break;
    }
    case "commode": {
      d.b(l, h, p, 0, 0.05, 0, M.noyer, 0.012);
      for (let i = 1; i < 3; i++) d.b(l - 0.04, 0.008, 0.01, 0, 0.05 + (i * h) / 3, p / 2 + 0.003, M.noir, 0.002);
      pieds(d, l, p, 0.05, M.noir, 0.05, 0.03);
      break;
    }
    case "canape":
    case "fauteuil": {
      const tissu = M.tissu(teinte ?? 0x34363d, 4);
      const bras = Math.min(0.22, l * 0.18);
      d.b(l, 0.4, p, 0, 0.06, 0, tissu, 0.08);
      d.b(l, h - 0.06, 0.22, 0, 0.06, -p / 2 + 0.11, tissu, 0.08);
      for (const s of [-1, 1]) d.b(bras, 0.62, p, s * (l / 2 - bras / 2), 0.06, 0, tissu, 0.08);
      const assise = l - 2 * bras;
      const n = Math.max(1, Math.round(assise / 0.72));
      for (let i = 0; i < n; i++) {
        const x = -assise / 2 + (assise / n) * (i + 0.5);
        d.b(assise / n - 0.02, 0.14, p - 0.28, x, 0.46, 0.1, tissu, 0.06);
        if (article.forme === "canape") d.b(0.42, 0.42, 0.14, x, 0.58, -p / 2 + 0.3, M.tissu(0xb8352f, 2), 0.07);
      }
      pieds(d, l, p, 0.06, M.noir, 0.08, 0.04);
      break;
    }
    case "table_basse": {
      d.b(l, 0.05, p, 0, h - 0.05, 0, M.blanc, 0.01);
      pieds(d, l, p, h - 0.05, M.alu, 0.05, 0.03);
      break;
    }
    case "table_repas": {
      d.b(l, 0.04, p, 0, h - 0.04, 0, M.blanc, 0.01);
      pieds(d, l, p, h - 0.04, M.alu, 0.08, 0.04);
      const n = Math.max(1, Math.round(l / 0.7));
      for (let i = 0; i < n; i++) {
        const x = -l / 2 + (l / n) * (i + 0.5);
        // Dossier côté extérieur, assise tournée vers la table.
        chaise(d, M, x, p / 2 + 0.2, -1);
        chaise(d, M, x, -p / 2 - 0.2, 1);
      }
      break;
    }
    case "chaise": {
      chaise(d, M, 0, 0, 1);
      break;
    }
    case "meuble_tv": {
      d.b(l, h, p, 0, 0.05, 0, M.noyer, 0.01);
      pieds(d, l, p, 0.05, M.noir, 0.05, 0.03);
      const ecran = Math.min(1.45, l * 0.75);
      d.b(ecran, ecran * 0.58, 0.04, 0, h + 0.18, -p / 2 + 0.12, M.ecran, 0.01);
      d.b(0.3, 0.18, 0.1, 0, h + 0.05, -p / 2 + 0.12, M.noir, 0.01);
      break;
    }
    case "etagere": {
      for (const s of [-1, 1]) d.b(0.03, h, p, s * (l / 2 - 0.015), 0, 0, M.chene, 0.005);
      for (let i = 0; i <= 4; i++) d.b(l, 0.025, p, 0, (i * (h - 0.025)) / 4, 0, M.chene, 0.005);
      for (let i = 0; i < 4; i++) for (let k = 0; k < 5; k++) {
        const hl = 0.18 + ((i * 7 + k * 3) % 5) * 0.03;
        d.b(0.05, hl, p * 0.7, -l / 2 + 0.12 + k * 0.08 + i * 0.05, 0.025 + (i * (h - 0.025)) / 4, 0, k % 2 ? M.tissu(0x5b6a7d, 1) : M.tissu(0xb8a07a, 1), 0.004);
      }
      break;
    }
    case "cuisine_lineaire": {
      d.b(l, 0.86, p, 0, 0.02, 0, M.laque, 0.01);
      d.b(l + 0.02, 0.04, p + 0.04, 0, 0.88, 0.01, M.pierre, 0.008);
      if (h > 1.6) d.b(l, 0.72, 0.36, 0, 1.5, -p / 2 + 0.18, M.laque, 0.01);
      d.b(0.56, 0.015, 0.48, l / 2 - 0.45, 0.92, 0, M.noir, 0.004);
      d.b(0.5, 0.06, 0.4, -l / 2 + 0.6, 0.87, 0, M.chrome, 0.01);
      d.c(0.012, 0.012, 0.25, -l / 2 + 0.6, 0.92, -p / 2 + 0.08, M.chrome, 8);
      const n = Math.max(2, Math.round(l / 0.6));
      for (let i = 0; i < n; i++) d.b(0.25, 0.012, 0.012, -l / 2 + (l / n) * (i + 0.5), 0.75, p / 2 + 0.01, M.chrome, 0.002);
      break;
    }
    case "refrigerateur": {
      d.b(l, h, p, 0, 0, 0, M.chrome, 0.02);
      d.b(l - 0.02, 0.008, 0.01, 0, h * 0.62, p / 2 + 0.003, M.noir, 0.002);
      break;
    }
    case "ilot": {
      d.b(l, h - 0.04, p, 0, 0.02, 0, M.laque, 0.01);
      d.b(l + 0.04, 0.04, p + 0.04, 0, h - 0.04, 0, M.pierre, 0.008);
      break;
    }
    case "baignoire": {
      d.b(l, h, p, 0, 0, 0, M.porcelaine, 0.06);
      d.b(l - 0.15, 0.05, p - 0.18, 0, h - 0.08, 0, M.eau, 0.02);
      d.c(0.012, 0.012, 0.18, 0, h, -p / 2 + 0.05, M.chrome, 8);
      break;
    }
    case "douche": {
      d.b(l, 0.04, p, 0, 0, 0, M.porcelaine, 0.01);
      d.b(0.012, h, p * 0.7, l / 2 - 0.01, 0.04, p * 0.15, M.vitre, 0.002);
      d.c(0.012, 0.012, h - 0.1, -l / 2 + 0.06, 0.04, -p / 2 + 0.06, M.chrome, 8);
      d.c(0.1, 0.1, 0.02, -l / 2 + 0.16, h - 0.1, -p / 2 + 0.16, M.chrome, 20);
      break;
    }
    case "vasque": {
      d.b(l, 0.5, p, 0, 0.3, 0, M.noyer, 0.015);
      d.b(l + 0.02, 0.04, p + 0.02, 0, 0.8, 0, M.porcelaine, 0.01);
      d.c(0.012, 0.012, 0.2, 0, 0.84, -p / 2 + 0.08, M.chrome, 8);
      d.b(l * 0.8, 0.7, 0.03, 0, Math.max(1.1, h - 0.7), -p / 2 + 0.015, M.chrome, 0.005);
      break;
    }
    case "lave_main": {
      // Lave-mains suspendu : petite vasque à 85 cm, robinet, dos au mur (−Z).
      d.b(l, 0.12, p, 0, h - 0.12, 0, M.porcelaine, 0.03);
      d.b(l - 0.06, 0.02, p - 0.08, 0, h - 0.015, 0.01, M.eau, 0.01);
      d.c(0.01, 0.01, 0.14, 0, h, -p / 2 + 0.04, M.chrome, 8);
      d.b(0.06, h - 0.12, 0.04, 0, 0, -p / 2 + 0.02, M.chrome, 0.01);
      break;
    }
    case "wc": {
      d.b(l * 0.95, 0.42, p * 0.92, 0, 0, p * 0.04, M.porcelaine, 0.08);
      d.b(l, Math.max(0.3, h - 0.4), 0.16, 0, 0.4, -p / 2 + 0.08, M.porcelaine, 0.04);
      break;
    }
    case "bureau": {
      d.b(l, 0.035, p, 0, h - 0.035, 0, M.chene, 0.008);
      pieds(d, l, p, h - 0.035, M.noir, 0.04, 0.035);
      d.b(0.4, 0.5, p - 0.1, l / 2 - 0.25, 0.2, 0, M.blanc, 0.01);
      chaise(d, M, -l * 0.15, p / 2 + 0.15, -1);
      break;
    }
    case "plante": {
      plante(d, M, h);
      break;
    }
    case "tapis": {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(l, p), M.tapis());
      m.rotation.x = -Math.PI / 2;
      m.position.y = 0.008;
      m.receiveShadow = true;
      d.groupe.add(m);
      break;
    }
    case "escalier_droit": {
      // Départ côté +Z (face), arrivée côté −Z (dos) ; marches de 16 à 19 cm, giron réparti sur la longueur.
      const montee = Math.max(1.5, opts.montee ?? h);
      const n = Math.max(8, Math.round(montee / 0.175));
      const giron = p / n;
      const hm = montee / n;
      for (let i = 0; i < n; i++) {
        const z = p / 2 - giron * (i + 0.5);
        d.b(l, (i + 1) * hm - 0.04, giron, 0, 0, z, M.blanc, 0.002);
        d.b(l + 0.02, 0.04, giron + 0.03, 0, (i + 1) * hm - 0.04, z - 0.015, M.chene, 0.006);
      }
      // Main courante côté ouvert (+X), parallèle à la pente, sur poteaux.
      const pente = Math.atan2(montee, p);
      const long = Math.hypot(p, montee);
      const rampe = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, long), M.noir);
      rampe.position.set(l / 2 - 0.03, montee / 2 + 0.9, 0);
      rampe.rotation.x = pente;
      rampe.castShadow = true;
      d.groupe.add(rampe);
      for (const k of [0, 0.5, 1]) {
        const z = p / 2 - k * p;
        const y = k * montee;
        d.b(0.03, 0.9, 0.03, l / 2 - 0.03, y, Math.max(-p / 2 + 0.02, Math.min(p / 2 - 0.02, z)), M.noir, 0.004);
      }
      break;
    }
    case "escalier_quart": {
      // Départ face (+Z) côté gauche (−X), volée vers le fond, palier d'angle, volée vers la droite (+X) : arrivée à droite.
      const montee = Math.max(1.5, opts.montee ?? h);
      const n = Math.max(8, Math.round(montee / 0.175));
      const hm = montee / n;
      const w = Math.min(1.0, Math.min(l, p) / 2);
      const n1 = Math.floor((n - 1) / 2);
      const n2 = n - 1 - n1;
      const g1 = (p - w) / Math.max(1, n1);
      const g2 = (l - w) / Math.max(1, n2);
      const x0 = -l / 2 + w / 2;
      const zf = -p / 2 + w / 2;
      const marche = (cx: number, cz: number, sx: number, sz: number, haut: number): void => {
        d.b(sx, haut - 0.04, sz, cx, 0, cz, M.blanc, 0.002);
        d.b(sx + 0.02, 0.04, sz + 0.02, cx, haut - 0.04, cz, M.chene, 0.006);
      };
      for (let i = 0; i < n1; i++) marche(x0, p / 2 - g1 * (i + 0.5), w, g1, (i + 1) * hm);
      marche(x0, zf, w, w, (n1 + 1) * hm);
      for (let j = 0; j < n2; j++) marche(-l / 2 + w + g2 * (j + 0.5), zf, g2, w, (n1 + 2 + j) * hm);
      // Main courante côté jour (le long des deux volées, côté intérieur du « L »), sur poteaux.
      for (let i = 0; i <= n1; i += Math.max(1, Math.floor(n1 / 2))) d.b(0.03, 0.9, 0.03, -l / 2 + w, (i + 1) * hm, p / 2 - g1 * (i + 0.5), M.noir, 0.004);
      for (let j = 0; j < n2; j += Math.max(1, Math.floor(n2 / 2))) d.b(0.03, 0.9, 0.03, -l / 2 + w + g2 * (j + 0.5), (n1 + 2 + j) * hm, -p / 2 + w, M.noir, 0.004);
      break;
    }
    // ───── Architecture (dos au mur en −Z, face vers +Z) ─────
    case "balcon": {
      // Dalle en porte-à-faux, dessus au niveau du plancher, carrelée ; garde-corps sur trois côtés.
      d.b(l, 0.18, p, 0, -0.18, 0, M.dalle, 0.01);
      const sol = new THREE.Mesh(new THREE.BoxGeometry(l - 0.04, 0.012, p - 0.04), M.sol("carrelage"));
      const uv = sol.geometry.getAttribute("uv") as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * l, uv.getY(i) * p);
      sol.position.y = 0.006;
      sol.receiveShadow = true;
      d.groupe.add(sol);
      gardeCorps(d, M, opts, l, 0, p / 2 - 0.04, 0);
      for (const sx of [-1, 1]) gardeCorps(d, M, opts, p - 0.08, sx * (l / 2 - 0.04), -0.04, Math.PI / 2);
      break;
    }
    case "auvent": {
      // Casquette béton à 2,35 m au-dessus de la porte, deux consoles d'acier.
      d.b(l, 0.12, p, 0, 2.35, 0, M.dalle, 0.01);
      d.b(l + 0.01, 0.03, 0.03, 0, 2.32, p / 2 - 0.02, M.arase, 0.004);
      for (const sx of [-1, 1]) {
        const c = d.b(0.04, 0.04, Math.hypot(p * 0.8, 0.45), sx * (l / 2 - 0.15), 0, 0, opts.matMenuiserie ?? M.noir, 0.004);
        c.rotation.x = Math.atan2(0.45, p * 0.8);
        c.position.set(sx * (l / 2 - 0.15), 2.35 - 0.45 / 2, -p / 2 + (p * 0.8) / 2);
      }
      break;
    }
    case "marquise": {
      const metal = opts.matMenuiserie ?? M.noir;
      const pl = d.b(l, 0.02, p, 0, 0, 0, M.vitre, 0.002);
      pl.rotation.x = -0.12;
      pl.position.set(0, 2.42, 0);
      const cadre = d.b(l, 0.05, 0.05, 0, 2.36, p / 2 - 0.03, metal, 0.005);
      cadre.castShadow = true;
      for (const sx of [-1, 1]) {
        const t = d.c(0.008, 0.008, Math.hypot(p, 0.5), sx * (l / 2 - 0.1), 0, 0, metal, 6);
        t.rotation.x = Math.atan2(p, 0.5);
        t.position.set(sx * (l / 2 - 0.1), 2.38 + 0.25, 0);
      }
      break;
    }
    case "brise_soleil": {
      // Lames horizontales en bois au-dessus de la baie, sur deux bras.
      const n = Math.max(3, Math.round(p / 0.1));
      for (let i = 0; i < n; i++) d.b(l, 0.03, 0.07, 0, 2.3, -p / 2 + 0.06 + ((p - 0.1) * i) / (n - 1), M.noyer, 0.006);
      for (const sx of [-1, 1]) d.b(0.04, 0.06, p, sx * (l / 2 - 0.05), 2.33, 0, opts.matMenuiserie ?? M.noir, 0.006);
      break;
    }
    case "jardiniere": {
      const bas = -(opts.socle ?? 0);
      d.b(l, h - bas, p, 0, bas, 0, M.teinte("#3a3c40", 0.2, 0.6), 0.02);
      d.b(l - 0.06, 0.02, p - 0.06, 0, h - 0.04, 0, M.terre, 0.004);
      for (let i = 0; i < Math.max(2, Math.round(l / 0.35)); i++) {
        const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.15, 1), i % 2 ? M.feuille : M.feuille2);
        m.position.set(-l / 2 + 0.18 + i * 0.35, h + 0.06, 0);
        m.scale.set(1, 0.8, 0.9);
        m.castShadow = true;
        d.groupe.add(m);
      }
      break;
    }
    case "pergola": {
      const bas = -(opts.socle ?? 0);
      const hp = h - bas;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) d.b(0.12, hp, 0.12, sx * (l / 2 - 0.06), bas, sz * (p / 2 - 0.06), M.noyer, 0.01);
      for (const sz of [-1, 1]) d.b(l, 0.2, 0.08, 0, h - 0.2, sz * (p / 2 - 0.06), M.noyer, 0.01);
      const n = Math.max(3, Math.round(l / 0.5));
      for (let i = 0; i <= n; i++) d.b(0.05, 0.14, p + 0.2, -l / 2 + 0.05 + ((l - 0.1) * i) / n, h, 0, M.chene, 0.008);
      break;
    }
    case "perron": {
      // Marches d'environ 17 cm du terrain au plancher ; palier de 50 cm contre la porte (au mur, en −Z).
      const haut = Math.max(0.05, opts.socle ?? 0.2);
      const n = Math.max(1, Math.round(haut / 0.17));
      const hm = haut / n;
      const pierre = M.exterieur("dallage", "#e9e4da");
      if (n === 1) {
        d.b(l, haut, p, 0, -haut, 0, pierre, 0.008);
        break;
      }
      const palier = Math.min(0.5, p / 2);
      const giron = (p - palier) / (n - 1);
      // Marche j (1 = la plus basse) : du mur jusqu'à son nez, hauteur j × hm.
      for (let jm = 1; jm < n; jm++) {
        const prof = p - (jm - 1) * giron;
        d.b(l, jm * hm, prof, 0, -haut, -p / 2 + prof / 2, pierre, 0.008);
      }
      d.b(l, haut, palier, 0, -haut, -p / 2 + palier / 2, pierre, 0.008);
      break;
    }
    case "colonne": {
      const bas = -(opts.socle ?? 0);
      d.b(l, 0.08, p, 0, bas, 0, M.dalle, 0.01);
      d.c(l * 0.38, l * 0.42, h - bas - 0.16, 0, bas + 0.08, 0, M.dalle, 24);
      d.b(l, 0.08, p, 0, h - 0.08, 0, M.dalle, 0.01);
      break;
    }
    // ───── Jardin : garage, portail, portique, voiture (face en +Z) ─────
    case "garage": {
      // Annexe maçonnée à toit plat ; porte sectionnelle de 2,4 m sur la face avant (+Z).
      const mur = opts.matPlein ?? M.dalle;
      const ep = 0.2;
      const hm = h - 0.15;
      d.b(l, hm, ep, 0, 0, -p / 2 + ep / 2, mur, 0.004);
      for (const sx of [-1, 1]) d.b(ep, hm, p - 2 * ep, sx * (l / 2 - ep / 2), 0, 0, mur, 0.004);
      const lp = Math.min(2.4, l - 0.6);
      const cote = (l - lp) / 2;
      for (const sx of [-1, 1]) d.b(cote, hm, ep, sx * (l / 2 - cote / 2), 0, p / 2 - ep / 2, mur, 0.004);
      d.b(lp, hm - 2.1, ep, 0, 2.1, p / 2 - ep / 2, mur, 0.004);
      const porte = opts.matMenuiserie ?? M.teinte("#3b3e44", 0.4, 0.5);
      for (let i = 0; i < 5; i++) d.b(lp - 0.02, 0.4, 0.04, 0, 0.02 + i * 0.418, p / 2 - ep / 2, porte, 0.006);
      d.b(l + 0.1, 0.15, p + 0.1, 0, hm, 0, M.dalle, 0.01);
      d.b(l + 0.1, 0.05, p + 0.1, 0, hm + 0.15, 0, M.arase, 0.004);
      // Sol béton intérieur.
      d.b(l - 2 * ep, 0.02, p - 2 * ep, 0, 0, 0, M.teinte("#b9b6b0", 0, 0.9), 0.004);
      break;
    }
    case "portail": {
      // Deux piliers maçonnés et un vantail à barreaudage (couleur des menuiseries).
      const pil = 0.4;
      const metal = opts.matMenuiserie ?? M.teinte("#3b3e44", 0.4, 0.5);
      for (const sx of [-1, 1]) {
        d.b(pil, h, pil, sx * (l / 2 - pil / 2), 0, 0, opts.matPlein ?? M.dalle, 0.01);
        d.b(pil + 0.06, 0.06, pil + 0.06, sx * (l / 2 - pil / 2), h, 0, M.arase, 0.006);
      }
      const lv = l - 2 * pil - 0.04;
      const hv = h - 0.25;
      d.b(lv, 0.05, 0.05, 0, 0.08, 0, metal, 0.006);
      d.b(lv, 0.05, 0.05, 0, hv, 0, metal, 0.006);
      const n = Math.max(3, Math.round(lv / 0.12));
      for (let i = 0; i <= n; i++) d.b(0.025, hv - 0.08, 0.025, -lv / 2 + (lv * i) / n, 0.1, 0, metal, 0.004);
      break;
    }
    case "portique": {
      // Portique en bois : deux chevalets en A, poutre, deux balançoires.
      const bois = M.noyer;
      const ecart = p / 2 - 0.1;
      const lj = Math.hypot(h, ecart);
      const ang = Math.atan2(ecart, h);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const j = d.b(0.09, lj, 0.09, 0, 0, 0, bois, 0.01);
        j.position.set(sx * (l / 2 - 0.1), h / 2, (sz * ecart) / 2);
        j.rotation.x = -sz * ang; // pieds écartés en bas, réunis sous la poutre
      }
      d.b(l, 0.12, 0.12, 0, h - 0.06, 0, bois, 0.01);
      const corde = M.teinte("#d9cfb8", 0, 0.9);
      const siege = M.teinte("#c0392b", 0, 0.6);
      for (const x of [-l / 4, l / 4]) {
        for (const dz of [-0.2, 0.2]) d.c(0.008, 0.008, h - 0.5, x + dz, 0.45, 0, corde, 5);
        d.b(0.5, 0.04, 0.2, x, 0.43, 0, siege, 0.01);
      }
      break;
    }
    case "voiture": {
      // Voiture simplifiée : caisse, habitacle vitré, quatre roues ; longueur selon l (axe X).
      const peinture = M.teinte(teinte ?? "#5f6b78", 0.6, 0.3);
      const vitre = M.teinte("#1e2730", 0.2, 0.1);
      const rr = 0.33;
      d.b(l, 0.62, p, 0, 0.26, 0, peinture, 0.18);
      d.b(l * 0.52, 0.5, p - 0.14, -l * 0.04, 0.86, 0, vitre, 0.12);
      d.b(l * 0.48, 0.06, p - 0.16, -l * 0.04, 1.32, 0, peinture, 0.03);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const r = d.c(rr, rr, 0.24, sx * (l / 2 - 0.75), 0, sz * (p / 2 - 0.1), M.noir, 20);
        r.rotation.x = Math.PI / 2;
        r.position.y = rr;
      }
      for (const sz of [-1, 1]) {
        d.b(0.04, 0.12, 0.3, l / 2 - 0.01, 0.6, sz * (p / 2 - 0.3), M.teinte("#fff6d8", 0, 0.2), 0.02);
        d.b(0.04, 0.1, 0.3, -l / 2 + 0.01, 0.62, sz * (p / 2 - 0.3), M.teinte("#b3261e", 0, 0.3), 0.02);
      }
      break;
    }
    // ───── Jardin ─────
    case "arbre": {
      const tronc = h * 0.38;
      d.c(0.09, 0.14, tronc, 0, 0, 0, M.noyer, 10);
      const r = Math.min(l, p) / 2;
      // Houppier en trois boules décalées, deux verts : silhouette moins « sucette ».
      const boule = (rx: number, y: number, rz: number, rayon: number, mat: Mat): void => {
        const m = new THREE.Mesh(new THREE.IcosahedronGeometry(rayon, 2), mat);
        m.position.set(rx, y, rz);
        m.castShadow = m.receiveShadow = true;
        d.groupe.add(m);
      };
      boule(0, tronc + r * 0.75, 0, r * 0.85, M.feuille);
      boule(r * 0.35, tronc + r * 1.15, -r * 0.2, r * 0.6, M.feuille2);
      boule(-r * 0.3, tronc + r * 1.05, r * 0.25, r * 0.55, M.feuille2);
      break;
    }
    case "conifere": {
      d.c(0.07, 0.1, h * 0.15, 0, 0, 0, M.noyer, 8);
      const r = Math.min(l, p) / 2;
      for (let i = 0; i < 3; i++) {
        const m = new THREE.Mesh(new THREE.ConeGeometry(r * (1 - i * 0.25), h * 0.45, 10), M.feuille);
        m.position.set(0, h * 0.15 + h * 0.22 * (i + 1), 0);
        m.castShadow = m.receiveShadow = true;
        d.groupe.add(m);
      }
      break;
    }
    case "arbuste": {
      const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5, 2), M.feuille2);
      m.scale.set(l, h, p);
      m.position.y = h / 2;
      m.castShadow = m.receiveShadow = true;
      d.groupe.add(m);
      break;
    }
    case "haie": {
      d.b(l, h, p, 0, 0, 0, M.feuille, Math.min(0.2, p / 2 - 0.01));
      break;
    }
    case "cloture": {
      // Clôture à lames horizontales sur poteaux.
      const lames = Math.max(3, Math.round(h / 0.16));
      for (let i = 0; i < lames; i++) d.b(l, h / lames - 0.03, 0.025, 0, i * (h / lames), 0, M.teinte("#3b3e44", 0.4, 0.5), 0.004);
      for (const x of [-l / 2 + 0.04, l / 2 - 0.04]) d.b(0.06, h + 0.05, 0.06, x, 0, 0, M.noir, 0.005);
      break;
    }
    case "terrasse_bois": {
      d.b(l, h - 0.03, p, 0, 0, 0, M.noyer, 0.005);
      const pl = new THREE.Mesh(new THREE.BoxGeometry(l, 0.03, p), M.sol("platelage"));
      const uv = pl.geometry.getAttribute("uv") as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * l, uv.getY(i) * p);
      pl.position.y = h - 0.015;
      pl.castShadow = pl.receiveShadow = true;
      d.groupe.add(pl);
      break;
    }
    case "dallage_jardin":
    case "allee": {
      const geo = new THREE.BoxGeometry(l, h, p);
      const uv = geo.getAttribute("uv") as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * l, uv.getY(i) * p);
      const m = new THREE.Mesh(geo, M.exterieur(article.forme === "allee" ? "gravier" : "dallage"));
      m.position.y = h / 2;
      m.receiveShadow = true;
      d.groupe.add(m);
      break;
    }
    case "piscine": {
      const bord = 0.3;
      const mat = M.exterieur("dallage", "#efeae0");
      d.b(l, h, bord, 0, 0, -p / 2 + bord / 2, mat, 0.01);
      d.b(l, h, bord, 0, 0, p / 2 - bord / 2, mat, 0.01);
      d.b(bord, h, p - 2 * bord, -l / 2 + bord / 2, 0, 0, mat, 0.01);
      d.b(bord, h, p - 2 * bord, l / 2 - bord / 2, 0, 0, mat, 0.01);
      const eau = new THREE.Mesh(new THREE.BoxGeometry(l - 2 * bord, 0.02, p - 2 * bord), M.teinte("#3fa7c9", 0, 0.08));
      eau.position.y = h * 0.5;
      eau.receiveShadow = true;
      d.groupe.add(eau);
      break;
    }
    case "salon_jardin": {
      const r = Math.min(l, p) * 0.22;
      d.c(r, r, 0.03, 0, 0.72, 0, M.teinte("#e9e5dc", 0, 0.4), 32);
      d.c(0.03, 0.03, 0.72, 0, 0, 0, M.noir, 8);
      for (let k = 0; k < 4; k++) {
        const ang = (k * Math.PI) / 2 + Math.PI / 4;
        const x = Math.cos(ang) * r * 1.9;
        const z = Math.sin(ang) * r * 1.9;
        d.b(0.46, 0.06, 0.46, x, 0.42, z, M.teinte("#d9d2c4", 0, 0.8), 0.02);
        for (const lx of [-0.19, 0.19]) for (const lz of [-0.19, 0.19]) d.c(0.012, 0.012, 0.42, x + lx, 0, z + lz, M.noir, 6);
      }
      break;
    }
    case "transat": {
      d.b(l, 0.06, p * 0.65, 0, 0.3, p * 0.15, M.tissu(article.teinte ?? "#e8e2d6", 2), 0.02);
      const dossier = d.b(l, 0.06, p * 0.4, 0, 0.3, -p * 0.3, M.tissu(article.teinte ?? "#e8e2d6", 2), 0.02);
      dossier.rotation.x = 0.7;
      dossier.position.y = 0.45;
      for (const sx of [-1, 1]) for (const z of [-p / 2 + 0.1, p / 2 - 0.1]) d.b(0.03, 0.3, 0.03, sx * (l / 2 - 0.04), 0, z, M.noir, 0.005);
      break;
    }
    case "parasol": {
      d.c(0.25, 0.25, 0.06, 0, 0, 0, M.noir, 16);
      d.c(0.02, 0.02, h, 0, 0.06, 0, M.chene, 8);
      const toile = new THREE.Mesh(new THREE.ConeGeometry(Math.min(l, p) / 2, 0.45, 8, 1, true), M.tissu(article.teinte ?? "#efe9dd", 3));
      (toile.material as THREE.Material).side = THREE.DoubleSide;
      toile.position.y = h - 0.15;
      toile.castShadow = true;
      d.groupe.add(toile);
      break;
    }
    case "lampadaire": {
      d.c(0.15, 0.15, 0.02, 0, 0, 0, M.noir);
      d.c(0.012, 0.012, h - 0.25, 0, 0.02, 0, M.noir, 8);
      d.c(0.12, 0.2, 0.25, 0, h - 0.25, 0, M.lampe, 32);
      break;
    }
  }
  return d.groupe;
}
