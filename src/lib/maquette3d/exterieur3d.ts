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
import { toitureAiles, type ToitureAiles } from "./noues";
import { DALLAGE_TERRASSE_M, type AppentisBas, type RectBas, type ToitBas } from "./toitsNiveaux";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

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

/**
 * Toitures de toutes les ailes du dernier niveau. Un seul cadre (maison rectangulaire) ou toit-terrasse : un toit par
 * cadre, comme avant. Plan à ailes (L, T, U) en pente : UNE toiture continue avec noues et arêtiers (noues.ts) — avant,
 * chaque aile avait son toit et les pignons butaient dans les pans voisins.
 */
export function construireToits(cadres: readonly CadreToit[], r: ReglagesExterieur, M: Materiaux, facade: (o: Orientation) => THREE.Material): THREE.Group[] {
  if (cadres.length < 2 || (r.toit !== "2pans" && r.toit !== "4pans")) return cadres.map((c) => construireToit(c, r, M, facade));
  return [construireToitAiles(toitureAiles(cadres, r), r, M, facade)];
}

/** Toiture continue d'un plan à ailes : pans découpés le long des noues, pignons et rives aux bouts libres, égouts. */
export function construireToitAiles(T: ToitureAiles, r: ReglagesExterieur, M: Materiaux, facade: (o: Orientation) => THREE.Material): THREE.Group {
  const g = new THREE.Group();
  g.position.set(0, T.altitude, 0);
  // Repère local : X = u, Z = −v (rotation du repère commun), Y = hauteur au-dessus du haut des murs.
  g.rotation.y = T.theta;
  const ajouter = (m: THREE.Mesh, mz?: Record<string, unknown>): THREE.Mesh => {
    m.castShadow = m.receiveShadow = true;
    if (mz) m.userData.mz = mz;
    g.add(m);
    return m;
  };
  const ct = Math.cos(T.theta);
  const st = Math.sin(T.theta);
  // Normale (nu, nv) du repère commun → orientation en plan.
  const orientUV = (nu: number, nv: number): Orientation => orientation(nu * ct - nv * st, nu * st + nv * ct);
  const couv = COUVERTURES.find((k) => k.id === r.couverture) ?? COUVERTURES[0];
  const mat = M.exterieur(couv.id, couv.teinte);
  const t = T.t;
  const ep = 0.18;
  const yEgout = -DEBORD_M * t;

  // Pans : chaque morceau convexe en éventail (sens trigonométrique en plan → normale vers le haut).
  const tris: [THREE.Vector3, THREE.Vector3, THREE.Vector3][] = [];
  for (const m of T.morceaux) {
    const p = m.poly.map(([u, v]) => V(u, m.plan.a * u + m.plan.b * v + m.plan.c, -v));
    for (let k = 1; k + 1 < p.length; k++) tris.push([p[0], p[k], p[k + 1]]);
  }
  const geo = pans(tris);
  const toit = ajouter(new THREE.Mesh(geo, mat), { role: "couverture", detail: couv.id });
  toit.position.y = ep;
  const sous = ajouter(new THREE.Mesh(geo, M.teinte("#efe9df", 0, 0.9)), { role: "toiture", detail: "sous_face" });
  sous.position.y = 0.001;

  const rive = M.teinte("#f2efe9", 0, 0.7);
  // Égouts : planches le long des segments restés libres.
  for (const s of T.egouts) {
    const L = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]);
    const m = ajouter(new THREE.Mesh(new THREE.BoxGeometry(L, ep + 0.02, 0.03), rive), { role: "rive", detail: "egout" });
    m.position.set((s.a[0] + s.b[0]) / 2, yEgout + ep / 2, -(s.a[1] + s.b[1]) / 2);
    if (Math.abs(s.b[0] - s.a[0]) < Math.abs(s.b[1] - s.a[1])) m.rotation.y = Math.PI / 2;
  }

  // Pignons et rives de pignon (2 pans) aux bouts libres.
  for (const { aile, cote } of T.pignons) {
    const A = T.ailes[aile];
    const e = A.emprise;
    const D = A.domaine;
    const portee = A.faitageU ? e.v1 - e.v0 : e.u1 - e.u0;
    const yFaitage = (portee / 2) * t;
    const forme = new THREE.Shape([new THREE.Vector2(-portee / 2, 0), new THREE.Vector2(portee / 2, 0), new THREE.Vector2(0, yFaitage)]);
    const geoP = new THREE.ExtrudeGeometry(forme, { depth: 0.2, bevelEnabled: false });
    (geoP.getAttribute("uv") as THREE.BufferAttribute).needsUpdate = true;
    const o = A.faitageU ? orientUV(cote, 0) : orientUV(0, cote);
    const pignon = ajouter(new THREE.Mesh(geoP, facade(o)), { role: "facade", detail: "pignon", face: o });
    const b = portee / 2 + DEBORD_M;
    const Lr = Math.hypot(b, yFaitage - yEgout);
    const angle = Math.atan2(yFaitage - yEgout, b);
    const yr = (yEgout + yFaitage) / 2 + ep / 2;
    if (A.faitageU) {
      // Bout à u = cote · (bout) ; extrusion vers l'intérieur de l'aile.
      const uB = cote > 0 ? e.u1 : e.u0;
      const uR = cote > 0 ? D.u1 : D.u0;
      const zm = -(e.v0 + e.v1) / 2;
      pignon.rotation.y = cote > 0 ? -Math.PI / 2 : Math.PI / 2;
      pignon.position.set(uB, 0, zm);
      for (const sz of [1, -1]) {
        const m = ajouter(new THREE.Mesh(new THREE.BoxGeometry(0.03, ep + 0.02, Lr), rive), { role: "rive", detail: "pignon" });
        m.position.set(uR, yr, zm + (sz * b) / 2);
        m.rotation.x = sz * angle;
      }
    } else {
      // Faîtage le long de v : bout à Z local = −v.
      const zB = -(cote > 0 ? e.v1 : e.v0);
      const zR = -(cote > 0 ? D.v1 : D.v0);
      const um = (e.u0 + e.u1) / 2;
      // Le bout côté v max est vers −Z local : l'extrusion (+Z de la forme) doit partir vers +Z (intérieur).
      pignon.rotation.y = cote > 0 ? 0 : Math.PI;
      pignon.position.set(um, 0, zB);
      for (const sz of [1, -1]) {
        const m = ajouter(new THREE.Mesh(new THREE.BoxGeometry(Lr, ep + 0.02, 0.03), rive), { role: "rive", detail: "pignon" });
        m.position.set(um + (sz * b) / 2, yr, zR);
        m.rotation.z = -sz * angle;
      }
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

// ───────────────────────── Toitures des niveaux en retrait (TOIT-NIVEAUX-1, 11/12/2026) ─────────────────────────

/** Épaisseur du dallage sur plots de la terrasse basse (définie dans toitsNiveaux.ts, qui en déduit le seuil des portes-fenêtres). */
export { DALLAGE_TERRASSE_M };
/** Hauteur du garde-corps d'une terrasse accessible, au-dessus du dallage. */
export const GARDE_CORPS_TERRASSE_M = 1.0;
/** Hauteur de l'acrotère maçonné sous un garde-corps vitré ou à barreaux. */
const ACROTERE_SOUS_GC_M = 0.45;
const DEBORD_APPENTIS_M = 0.35;

/** Planche ou lisse de A à B (repère du groupe), section l × h. */
function poutre(A: THREE.Vector3, B: THREE.Vector3, l: number, h: number, mat: THREE.Material): THREE.Mesh {
  const d = new THREE.Vector3().subVectors(B, A);
  const m = new THREE.Mesh(new THREE.BoxGeometry(d.length(), h, l), mat);
  m.position.copy(A).add(B).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), d.normalize());
  return m;
}

/**
 * Couvertures des parties basses (toitsNiveaux.ts) : toiture-terrasse accessible (dalle + dallage, acrotère et
 * garde-corps sur les bords extérieurs seulement) ou appentis adossé à la façade de l'étage. Un groupe par niveau,
 * repère local X = u, Z = −v (comme construireToitAiles), Y = altitude.
 */
export function construireToitsBas(
  toits: readonly ToitBas[], r: ReglagesExterieur, M: Materiaux, facade: (o: Orientation) => THREE.Material, menuis: THREE.Material,
): THREE.Group[] {
  return toits.map((T) => {
    const g = new THREE.Group();
    g.rotation.y = T.theta;
    g.userData.mz = { niveau: T.niveau };
    const ajouter = (m: THREE.Mesh, mz: Record<string, unknown>): THREE.Mesh => {
      m.castShadow = m.receiveShadow = true;
      m.userData.mz = { ...mz, niveau: T.niveau };
      g.add(m);
      return m;
    };
    const ct = Math.cos(T.theta);
    const st = Math.sin(T.theta);
    const orientUV = (nu: number, nv: number): Orientation => orientation(nu * ct - nv * st, nu * st + nv * ct);
    /** Plan (x, y) → repère local du groupe (u, −v). */
    const versLocal = ([x, y]: Pt): [number, number] => [x * ct + y * st, -(-x * st + y * ct)];
    const dessous = Math.min(T.base, T.sol - 0.2);
    /** Dalle d'un rectangle, de `dessous` à `haut` : UV en mètres (u, v) continues d'un rectangle à l'autre. */
    const dalle = (R: RectBas, haut: number, mats: THREE.Material | THREE.Material[]): THREE.Mesh => {
      const forme = new THREE.Shape([new THREE.Vector2(R.u0, R.v0), new THREE.Vector2(R.u1, R.v0), new THREE.Vector2(R.u1, R.v1), new THREE.Vector2(R.u0, R.v1)]);
      const geo = new THREE.ExtrudeGeometry(forme, { depth: haut - dessous, bevelEnabled: false });
      geo.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(geo, mats);
      m.position.y = dessous;
      return m;
    };

    if (T.appentis) {
      construireAppentis(g, T, T.appentis, r, M, facade, orientUV, ajouter, dalle);
      return g;
    }

    // Terrasse : dalle structurelle jusqu'au plancher du dessus, dallage par-dessus (pas de face commune avec les planchers).
    for (const R of T.rects) ajouter(dalle(R, T.sol + DALLAGE_TERRASSE_M, [M.exterieur("dallage"), M.dalle]), { role: "terrasse_toit", detail: "terrasse_basse" });
    const fini = T.sol + DALLAGE_TERRASSE_M;
    const plein = r.gardeCorps === "plein";
    const hMac = plein ? GARDE_CORPS_TERRASSE_M : ACROTERE_SOUS_GC_M;
    const barreaux: THREE.BufferGeometry[] = [];
    for (const A of T.acroteres) {
      const [ax, az] = versLocal(A.a);
      const [bx, bz] = versLocal(A.b);
      const L = Math.hypot(bx - ax, bz - az);
      if (L < 0.05) continue;
      const rot = -Math.atan2(bz - az, bx - ax);
      const face = orientation(A.dehors[0], A.dehors[1]);
      const mat = facade(face);
      // Acrotère : du plancher du dessus (haut du mur de façade du niveau) au-dessus du dallage.
      const h = fini + hMac - T.sol;
      const a = ajouter(new THREE.Mesh(boiteMetres(L, h, A.ep), [mat, mat, M.arase, M.arase, mat, mat]), { role: "acrotere", face, detail: "terrasse_basse" });
      a.position.set((ax + bx) / 2, T.sol + h / 2, (az + bz) / 2);
      a.rotation.y = rot;
      if (plein) continue;
      // Garde-corps sur l'acrotère : vitrage ou barreaux, lisse haute à 1 m du dallage (menuiseries du bâtiment).
      const y0 = fini + hMac;
      const y1 = fini + GARDE_CORPS_TERRASSE_M;
      const centre = (dy: number): THREE.Vector3 => new THREE.Vector3((ax + bx) / 2, dy, (az + bz) / 2);
      if (r.gardeCorps === "verre") {
        const v = ajouter(new THREE.Mesh(new THREE.BoxGeometry(L - 0.04, y1 - y0, 0.02), M.vitre), { role: "garde_corps", detail: "terrasse_basse" });
        v.position.copy(centre((y0 + y1) / 2));
        v.rotation.y = rot;
        v.castShadow = false;
      } else {
        const n = Math.max(2, Math.round(L / 0.12));
        for (let i = 1; i < n; i++) {
          const b = new THREE.BoxGeometry(0.02, y1 - y0, 0.02);
          const t = -L / 2 + (i * L) / n;
          b.translate(t, 0, 0);
          b.rotateY(rot);
          b.translate((ax + bx) / 2, (y0 + y1) / 2, (az + bz) / 2);
          barreaux.push(b);
        }
      }
      const lisse = ajouter(new THREE.Mesh(new THREE.BoxGeometry(L, 0.05, 0.06), menuis), { role: "garde_corps", detail: "main_courante" });
      lisse.position.copy(centre(y1 + 0.025));
      lisse.rotation.y = rot;
    }
    if (barreaux.length) {
      const geo = mergeGeometries(barreaux, false);
      for (const b of barreaux) b.dispose();
      if (geo) ajouter(new THREE.Mesh(geo, menuis), { role: "garde_corps", detail: "barreaux" });
    }
    return g;
  });
}

/** Appentis : pan unique de l'égout (côté libre opposé, débord compris) au nu de la façade de l'étage ; pignons latéraux. */
function construireAppentis(
  g: THREE.Group, T: ToitBas, A: AppentisBas, r: ReglagesExterieur, M: Materiaux, facade: (o: Orientation) => THREE.Material,
  orientUV: (nu: number, nv: number) => Orientation,
  ajouter: (m: THREE.Mesh, mz: Record<string, unknown>) => THREE.Mesh,
  dalle: (R: RectBas, haut: number, mats: THREE.Material | THREE.Material[]) => THREE.Mesh,
): void {
  const R = A.rect;
  // Dalle de plafond du niveau (cachée sous le pan), jusqu'au plancher du dessus.
  ajouter(dalle(R, T.sol, M.dalle), { role: "toiture", detail: "dalle" });
  const t = Math.tan((A.pente_deg * Math.PI) / 180);
  const surU = A.adosse[0] === "u"; // pente le long de u (mur à u0 ou u1), sinon le long de v
  const versMur = A.adosse.endsWith("1") ? 1 : -1;
  const [a0, a1] = surU ? [R.v0, R.v1] : [R.u0, R.u1];
  const pEgout = surU ? (versMur > 0 ? R.u0 : R.u1) : versMur > 0 ? R.v0 : R.v1;
  const P = (surU ? R.u1 - R.u0 : R.v1 - R.v0) - A.epHaut / 2;
  /** (le long du mur a, distance à l'égout p, hauteur y) → repère local (u, y, −v). */
  const pt = (a: number, p: number, y: number): THREE.Vector3 => {
    const q = pEgout + versMur * p;
    return surU ? V(q, y, -a) : V(a, y, -q);
  };
  const y = (p: number): number => T.sol + p * t;
  const deb = DEBORD_APPENTIS_M;
  const bout = 0.25;
  const e0 = pt(a0 - bout, -deb, y(-deb));
  const e1 = pt(a1 + bout, -deb, y(-deb));
  const h1 = pt(a1 + bout, P, y(P));
  const h0 = pt(a0 - bout, P, y(P));
  // Sens des triangles : normale vers le haut.
  const n = new THREE.Vector3().subVectors(e1, e0).cross(new THREE.Vector3().subVectors(h1, e0));
  const tris: [THREE.Vector3, THREE.Vector3, THREE.Vector3][] = n.y > 0 ? [[e0, e1, h1], [e0, h1, h0]] : [[e0, h1, e1], [e0, h0, h1]];
  const geo = pans(tris);
  const couv = COUVERTURES.find((k) => k.id === r.couverture) ?? COUVERTURES[0];
  const ep = 0.18;
  const toit = ajouter(new THREE.Mesh(geo, M.exterieur(couv.id, couv.teinte)), { role: "couverture", detail: couv.id });
  toit.position.y = ep;
  const sous = ajouter(new THREE.Mesh(geo, M.teinte("#efe9df", 0, 0.9)), { role: "toiture", detail: "sous_face" });
  sous.position.y = 0.001;
  // Pignons : triangles de façade aux deux bouts, du haut des murs (plancher du dessus) au pan, au nu extérieur des
  // murs (dans le plan de la façade, du nu du mur d'égout à celui de l'étage).
  const e2 = A.ep / 2;
  for (const [a, s] of [[a0 - e2, -1], [a1 + e2, 1]] as const) {
    const o = surU ? orientUV(0, s) : orientUV(s, 0);
    const p0 = pt(a, -e2, T.sol);
    const p1 = pt(a, P, T.sol);
    const p2 = pt(a, P, y(P) + ep);
    const p3 = pt(a, -e2, y(-e2) + ep);
    const tri: [THREE.Vector3, THREE.Vector3, THREE.Vector3][] = [[p0, p1, p2], [p0, p2, p3], [p0, p2, p1], [p0, p3, p2]];
    ajouter(new THREE.Mesh(pans(tri), facade(o)), { role: "facade", detail: "pignon", face: o });
  }
  // Rives : égout, rives latérales dans la pente, solin contre la façade de l'étage.
  const rive = M.teinte("#f2efe9", 0, 0.7);
  const dy = new THREE.Vector3(0, ep / 2, 0);
  ajouter(poutre(e0.clone().add(dy), e1.clone().add(dy), 0.03, ep + 0.02, rive), { role: "rive", detail: "egout" });
  ajouter(poutre(e0.clone().add(dy), h0.clone().add(dy), 0.03, ep + 0.02, rive), { role: "rive", detail: "pignon" });
  ajouter(poutre(e1.clone().add(dy), h1.clone().add(dy), 0.03, ep + 0.02, rive), { role: "rive", detail: "pignon" });
  ajouter(poutre(h0.clone().add(new THREE.Vector3(0, ep + 0.03, 0)), h1.clone().add(new THREE.Vector3(0, ep + 0.03, 0)), 0.12, 0.04, M.exterieur("zinc", "#a7abb0")), { role: "rive", detail: "solin" });
}
