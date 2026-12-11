// src/lib/maquette3d-bim/recoloration.ts — MAQUETTE-BIM-1 (11/12/2026)
// =============================================================================
// Recoloration « BIM » d'une scène three.js SANS toucher à scene.ts (testé par Vitest, sans WebGL ni DOM) :
//   · RecolorationBim.appliquer(racine, classer) : chaque maillage classé reçoit un matériau de la couleur de son lot ;
//     le matériau d'origine (objet ou tableau, référence exacte) est gardé ;
//   · RecolorationBim.restaurer() : remet la référence exacte d'origine — sauf si la scène a elle-même changé le
//     matériau entre-temps (finitions, extérieur) : on laisse alors le sien ;
//   · un appel répété réapplique (objets reconstruits par la scène, lot mis en évidence, objet choisi) ;
//   · marqueObjet / objetSous : marque userData.mz d'un objet (niveau hérité des parents) et objet sous le pointeur.
// Les matériaux « BIM » sont créés ici, partagés par couleur et style, et libérés à la restauration.
// =============================================================================

import * as THREE from "three";
import type { MarqueObjet } from "./rattachement";
import { COULEUR_ATTENUEE, COULEUR_HORS_DPGF, couleurNombre } from "./lotsCouleurs";

/** plein : couleur du lot ; verre : idem, transparent ; attenue : autre lot que celui mis en évidence ; selection : objet choisi. */
export type StyleBim = "plein" | "attenue" | "selection" | "hors";
export interface TeinteBim {
  readonly couleur: string;
  readonly style: StyleBim;
}
export type ClasseurBim = (mesh: THREE.Mesh) => TeinteBim | null;

type Mat = THREE.Material | THREE.Material[];
interface Suivi { original: Mat; bim: Mat; cle: string }

const estMesh = (o: THREE.Object3D): o is THREE.Mesh => (o as THREE.Mesh).isMesh === true;
const premier = (m: Mat): THREE.Material | undefined => (Array.isArray(m) ? m[0] : m);

function estVerre(m: Mat): boolean {
  const x = premier(m);
  return !!x && x.transparent && x.opacity < 0.9;
}

export class RecolorationBim {
  private readonly suivis = new Map<THREE.Mesh, Suivi>();
  private readonly cache = new Map<string, THREE.Material>();

  get nombre(): number {
    return this.suivis.size;
  }

  /** Matériau d'origine gardé pour ce maillage (tests, diagnostic). */
  original(mesh: THREE.Mesh): Mat | undefined {
    return this.suivis.get(mesh)?.original;
  }

  private materiau(t: TeinteBim, verre: boolean, side: THREE.Side): THREE.Material {
    const couleur = t.style === "attenue" ? COULEUR_ATTENUEE : t.style === "hors" ? COULEUR_HORS_DPGF : t.couleur;
    const cle = `${couleur}|${t.style}|${verre ? "v" : "o"}|${side}`;
    let m = this.cache.get(cle);
    if (!m) {
      const c = couleurNombre(couleur);
      const s = new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, metalness: 0, side });
      if (t.style === "selection") { s.emissive = new THREE.Color(c); s.emissiveIntensity = 0.45; }
      if (t.style === "attenue") { s.transparent = true; s.opacity = 0.35; s.depthWrite = false; }
      else if (verre) { s.transparent = true; s.opacity = 0.5; s.depthWrite = false; }
      s.name = `bim-${t.style}-${couleur.replace("#", "")}`;
      s.userData.bim = true;
      m = s;
      this.cache.set(cle, m);
    }
    return m;
  }

  /** Recolore la scène ; renvoie le nombre de maillages en couleur BIM. */
  appliquer(racine: THREE.Object3D, classer: ClasseurBim): number {
    const vus = new Set<THREE.Mesh>();
    racine.traverse((o) => {
      if (!estMesh(o)) return;
      const suivi = this.suivis.get(o);
      // La scène a remplacé le matériau pendant la vue BIM : c'est le nouveau qui sera restauré.
      if (suivi && o.material !== suivi.bim) { suivi.original = o.material; }
      const t = classer(o);
      if (!t) {
        if (suivi) { if (o.material === suivi.bim) o.material = suivi.original; this.suivis.delete(o); }
        return;
      }
      const original = suivi ? suivi.original : o.material;
      const side = premier(original)?.side ?? THREE.FrontSide;
      const m = this.materiau(t, estVerre(original), side);
      const cle = `${m.uuid}|${Array.isArray(original) ? original.length : 1}`;
      if (suivi && o.material === suivi.bim && suivi.cle === cle) { vus.add(o); return; }
      const bim: Mat = Array.isArray(original) ? original.map(() => m) : m;
      o.material = bim;
      this.suivis.set(o, { original, bim, cle });
      vus.add(o);
    });
    // Maillages retirés de la scène (reconstruction) : on les oublie (leurs matériaux appartiennent à la scène).
    for (const mesh of [...this.suivis.keys()]) if (!vus.has(mesh) && !estDans(mesh, racine)) this.suivis.delete(mesh);
    return vus.size;
  }

  /** Remet les matériaux d'origine (références exactes) et libère les matériaux BIM. */
  restaurer(): { restaures: number; laisses: number } {
    let restaures = 0, laisses = 0;
    for (const [mesh, s] of this.suivis) {
      if (mesh.material === s.bim) { mesh.material = s.original; restaures++; }
      else laisses++;
    }
    this.suivis.clear();
    for (const m of this.cache.values()) m.dispose();
    this.cache.clear();
    return { restaures, laisses };
  }
}

function estDans(o: THREE.Object3D, racine: THREE.Object3D): boolean {
  for (let p: THREE.Object3D | null = o; p; p = p.parent) if (p === racine) return true;
  return false;
}

/** Marque d'un objet : premier userData.mz qui porte un rôle (en remontant), niveau hérité du premier parent qui en a un. */
export function marqueObjet(o: THREE.Object3D): MarqueObjet | null {
  let marque: Record<string, unknown> | null = null;
  let niveau: number | undefined;
  for (let p: THREE.Object3D | null = o; p; p = p.parent) {
    const mz = p.userData?.mz as Record<string, unknown> | undefined;
    if (!mz || typeof mz !== "object") continue;
    if (mz.interface === true) return null;
    if (!marque && typeof mz.role === "string") marque = mz;
    if (niveau === undefined && typeof mz.niveau === "number") niveau = mz.niveau;
  }
  if (!marque) return null;
  return { ...(marque as MarqueObjet), ...(niveau !== undefined ? { niveau } : {}) };
}

function visible(o: THREE.Object3D): boolean {
  for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible) return false;
  return true;
}

/** Premier maillage visible et accepté sous le point `ndc` (coordonnées normalisées −1…1). */
export function objetSous(racine: THREE.Object3D, camera: THREE.Camera, ndc: { x: number; y: number }, accepter: (m: THREE.Mesh) => boolean): THREE.Mesh | null {
  const r = new THREE.Raycaster();
  r.setFromCamera(new THREE.Vector2(ndc.x, ndc.y), camera);
  for (const h of r.intersectObject(racine, true)) {
    const o = h.object;
    if (estMesh(o) && visible(o) && accepter(o)) return o;
  }
  return null;
}

/**
 * MAQUETTE-BIM-2 — Ancre d'un objet dans le plan de la maquette (m) : position de son ancêtre posé directement dans le
 * groupe de niveau (celui qui porte `userData.mz.niveau` sans rôle). La scène pose chaque tronçon de mur dans un groupe
 * placé au MILIEU du segment (scene.ts, construireTroncon : versScene(x, y) = (x, alt, −y)) : l'ancre retrouve donc le
 * tronçon cliqué (mur, fenêtre, volet, porte, garde-corps). null : objet hors groupe de niveau (toiture, jardin).
 */
export function ancreObjet(o: THREE.Object3D): [number, number] | null {
  for (let p: THREE.Object3D | null = o; p && p.parent; p = p.parent) {
    const mz = p.parent.userData?.mz as Record<string, unknown> | undefined;
    if (mz && typeof mz === "object" && typeof mz.niveau === "number" && typeof mz.role !== "string") {
      return p === o && estMesh(o) ? null : [p.position.x, -p.position.z];
    }
  }
  return null;
}
