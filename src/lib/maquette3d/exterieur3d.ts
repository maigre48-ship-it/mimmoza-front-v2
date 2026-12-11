// src/lib/maquette3d/exterieur3d.ts
// =============================================================================
// Volumes de l'extérieur : toiture (plate avec acrotère, 2 pans avec pignons, 4 pans)
// et plateau de terrain (pelouse, gravier, dallage). Repère three : X = est, Z = −nord.
// Les toitures sont posées sur le rectangle orienté du niveau le plus haut (cadreToit).
// =============================================================================

import * as THREE from "three";
import { COUVERTURES, orientation, type CadreToit, type Orientation, type ReglagesExterieur } from "./exterieur";
import type { Pt } from "./modele";
import type { Materiaux } from "./materiaux";

const DEBORD_M = 0.45;

/** Géométrie faite de triangles, UV en mètres dans le plan de chaque pan (u le long de l'égout, v dans la pente). */
function pans(tris: readonly (readonly [THREE.Vector3, THREE.Vector3, THREE.Vector3])[]): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  for (const [a, b, c] of tris) {
    const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).normalize();
    // u : horizontale du pan ; v : ligne de plus grande pente (montante).
    let u = new THREE.Vector3(0, 1, 0).cross(n);
    if (u.lengthSq() < 1e-6) u = new THREE.Vector3(1, 0, 0);
    u.normalize();
    const v = new THREE.Vector3().crossVectors(n, u).normalize();
    for (const p of [a, b, c]) {
      pos.push(p.x, p.y, p.z);
      uv.push(p.dot(u), p.dot(v));
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);

function boiteMetres(L: number, h: number, ep: number): THREE.BoxGeometry {
  const g = new THREE.BoxGeometry(L, h, ep);
  const uv = g.getAttribute("uv") as THREE.BufferAttribute;
  const dims: [number, number][] = [[ep, h], [ep, h], [L, ep], [L, ep], [L, h], [L, h]];
  for (let i = 0; i < uv.count; i++) {
    const [du, dv] = dims[Math.floor(i / 4)];
    uv.setXY(i, uv.getX(i) * du, uv.getY(i) * dv);
  }
  return g;
}

/**
 * Toiture posée sur le cadre (altitude = haut des murs du dernier niveau).
 * `facade(o)` donne la matière d'une façade orientée (pignons, acrotères).
 */
export function construireToit(c: CadreToit, r: ReglagesExterieur, M: Materiaux, facade: (o: Orientation) => THREE.Material): THREE.Group {
  const g = new THREE.Group();
  g.position.set(c.cx, c.altitude, -c.cy);
  g.rotation.y = c.theta; // repère local : X le long du grand côté W, Z le long du petit côté D (Z local = −v en plan)
  if (r.toit === "aucun") return g;
  const W = c.W;
  const D = c.D;
  // Export .glb : `mz` = rôle du maillage (contrat Unreal, rolesExport.ts).
  const ajouter = (m: THREE.Mesh, mz?: Record<string, unknown>): THREE.Mesh => {
    m.castShadow = m.receiveShadow = true;
    if (mz) m.userData.mz = mz;
    g.add(m);
    return m;
  };
  // Orientation en plan d'une normale locale (x, z) : X local = (cos θ, sin θ) ; Z local = (sin θ, −cos θ) en plan.
  const orient = (lx: number, lz: number): Orientation => {
    const ct = Math.cos(c.theta);
    const st = Math.sin(c.theta);
    return orientation(lx * ct + lz * st, lx * st - lz * ct);
  };

  if (r.toit === "plat") {
    // Dalle, étanchéité gravillonnée et acrotère de 40 cm sur le nu des façades.
    const ep = 0.15;
    const dalle = ajouter(new THREE.Mesh(boiteMetres(W, 0.25, D), M.dalle), { role: "toiture", detail: "dalle" });
    dalle.position.y = 0.125;
    const gravier = ajouter(new THREE.Mesh(boiteMetres(W - 2 * ep, 0.02, D - 2 * ep), M.exterieur("gravier")), { role: "terrasse_toit", detail: "gravier" });
    gravier.position.y = 0.26;
    const cotes: [number, number, number, number, number, number][] = [
      [W, D / 2 - ep / 2, 0, 0, 0, 1], [W, -(D / 2 - ep / 2), 0, 0, 0, -1],
      [D - 2 * ep, 0, W / 2 - ep / 2, 1, 1, 0], [D - 2 * ep, 0, -(W / 2 - ep / 2), 1, -1, 0],
    ];
    for (const [L, z, x, tourne, nx, nz] of cotes) {
      const mat = facade(orient(nx, nz));
      const a = ajouter(new THREE.Mesh(boiteMetres(L, 0.65, ep), [mat, mat, M.arase, M.arase, mat, mat]), { role: "acrotere", face: orient(nx, nz) });
      a.position.set(x, 0.325, z);
      if (tourne) a.rotation.y = Math.PI / 2;
    }
    return g;
  }

  const couv = COUVERTURES.find((k) => k.id === r.couverture) ?? COUVERTURES[0];
  const mat = M.exterieur(couv.id, couv.teinte);
  const t = Math.tan((r.pente_deg * Math.PI) / 180);
  const ep = 0.18; // épaisseur de la toiture (chevrons + couverture), vue en rive
  // Faîtage le long de X local (grand côté) par défaut ; sinon le long de Z.
  const long = r.faitageLong || r.toit === "4pans";
  const A = long ? W : D; // longueur parallèle au faîtage
  const B = long ? D : W; // portée
  const b = B / 2 + DEBORD_M;
  const a = A / 2 + (r.toit === "2pans" ? 0.25 : DEBORD_M);
  const yEgout = -DEBORD_M * t;
  const yFaitage = (B / 2) * t;
  const P = (x: number, y: number, z: number): THREE.Vector3 => (long ? V(x, y, z) : V(z, y, x));

  const tris: [THREE.Vector3, THREE.Vector3, THREE.Vector3][] = [];
  const quad = (p0: THREE.Vector3, p1: THREE.Vector3, p2: THREE.Vector3, p3: THREE.Vector3): void => {
    tris.push([p0, p1, p2], [p0, p2, p3]);
  };
  if (r.toit === "2pans") {
    for (const s of [1, -1]) {
      const e0 = P(-a, yEgout, s * b);
      const e1 = P(a, yEgout, s * b);
      const f1 = P(a, yFaitage, 0);
      const f0 = P(-a, yFaitage, 0);
      if (s === 1) quad(e0, e1, f1, f0);
      else quad(e1, e0, f0, f1);
    }
    // Pignons : triangles de façade aux deux bouts, extrudés sur 20 cm vers l'intérieur.
    for (const s of [1, -1]) {
      const forme = new THREE.Shape([new THREE.Vector2(-B / 2, 0), new THREE.Vector2(B / 2, 0), new THREE.Vector2(0, yFaitage)]);
      const geo = new THREE.ExtrudeGeometry(forme, { depth: 0.2, bevelEnabled: false });
      const uv = geo.getAttribute("uv") as THREE.BufferAttribute;
      uv.needsUpdate = true; // ExtrudeGeometry : UV déjà en unités de la forme (mètres)
      const m = facade(long ? orient(s, 0) : orient(0, s));
      const pignon = ajouter(new THREE.Mesh(geo, m), { role: "facade", detail: "pignon", face: long ? orient(s, 0) : orient(0, s) });
      // Forme dans le plan (X, Y) ; on la place à x = ±A/2, tournée pour faire face à l'extérieur.
      if (long) {
        pignon.rotation.y = s > 0 ? -Math.PI / 2 : Math.PI / 2;
        pignon.position.set(s * A / 2, 0, 0);
      } else {
        pignon.rotation.y = s > 0 ? Math.PI : 0;
        pignon.position.set(0, 0, s * A / 2);
      }
    }
  } else {
    // 4 pans : arêtiers à 45° en plan (même pente partout) ; pyramide si le bâtiment est carré.
    const rr = Math.max(0, A / 2 - B / 2);
    const f0 = P(-rr, yFaitage, 0);
    const f1 = P(rr, yFaitage, 0);
    const c00 = P(-a, yEgout, -b);
    const c10 = P(a, yEgout, -b);
    const c11 = P(a, yEgout, b);
    const c01 = P(-a, yEgout, b);
    quad(c01, c11, f1, f0);
    quad(c10, c00, f0, f1);
    tris.push([c11, c10, f1], [c00, c01, f0]);
  }
  const geo = pans(long ? tris : tris.map(([p, q, s]) => [p, s, q] as const));
  const toit = ajouter(new THREE.Mesh(geo, mat), { role: "couverture", detail: couv.id });
  toit.position.y = ep;
  // Sous-face et rives : on double la couverture d'un voligeage clair décalé de l'épaisseur.
  const sous = ajouter(new THREE.Mesh(geo, M.teinte("#efe9df", 0, 0.9)), { role: "toiture", detail: "sous_face" });
  sous.position.y = 0.001;
  // Bandeau de rive (égout) : planche autour du débord.
  const rive = M.teinte("#f2efe9", 0, 0.7);
  const bandeau = (L: number, x: number, z: number, rot: number): void => {
    const m = ajouter(new THREE.Mesh(new THREE.BoxGeometry(L, ep + 0.02, 0.03), rive), { role: "rive", detail: "egout" });
    const p = P(x, yEgout + ep / 2, z);
    m.position.copy(p);
    m.rotation.y = long ? rot : rot + Math.PI / 2;
  };
  bandeau(2 * a, 0, b, 0);
  bandeau(2 * a, 0, -b, 0);
  if (r.toit === "4pans") {
    bandeau(2 * b, a, 0, Math.PI / 2);
    bandeau(2 * b, -a, 0, Math.PI / 2);
  } else {
    // Rives de pignon : planches dans la pente, de l'égout au faîtage, aux deux bouts.
    const Lr = Math.hypot(b, yFaitage - yEgout);
    const angle = Math.atan2(yFaitage - yEgout, b);
    for (const sx of [1, -1]) for (const sz of [1, -1]) {
      const m = ajouter(new THREE.Mesh(long ? new THREE.BoxGeometry(0.03, ep + 0.02, Lr) : new THREE.BoxGeometry(Lr, ep + 0.02, 0.03), rive), { role: "rive", detail: "pignon" });
      m.position.copy(P(sx * a, (yEgout + yFaitage) / 2 + ep / 2, (sz * b) / 2));
      // La planche descend vers l'égout côté sz.
      if (long) m.rotation.x = sz * angle;
      else m.rotation.z = -sz * angle;
    }
  }
  return g;
}

/** Plateau de terrain à la forme du contour (parcelle ou rectangle) : dessus pelouse / gravier / dallage, tranches en terre. Dessus à `y`. */
export function construireTerrain(contour: readonly Pt[], r: ReglagesExterieur, M: Materiaux, y: number): THREE.Mesh | null {
  if (r.terrain === "aucun" || contour.length < 3) return null;
  const ep = 0.35;
  const forme = new THREE.Shape(contour.map(([x, yy]) => new THREE.Vector2(x, yy)));
  const geo = new THREE.ExtrudeGeometry(forme, { depth: ep, bevelEnabled: false });
  // Plan (x, y) → scène (X, −Z) ; l'extrusion monte. UV des faces dessus/dessous en mètres (coordonnées du contour).
  geo.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(geo, [M.exterieur(r.terrain), M.terre]);
  m.position.y = y - ep;
  m.receiveShadow = true;
  return m;
}
