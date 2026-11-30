// src/spaces/copilot/studio3d/visionneuseIfc/moteur3d.ts
//
// BIM-05 — Scène three.js de la visionneuse, RENDUE À LA DEMANDE (aucune boucle
// d'animation : une image n'est dessinée qu'après un geste, un changement de filtre ou
// un redimensionnement). Quelques grands maillages (un par couleur, voir geometrie.ts),
// un surlignage pour la sélection, un plan de coupe horizontal, un trait de mesure.
// `detruire()` libère TOUT (géométries, matériaux, rendu, écouteurs).

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { elementDeLaFace, indicesVisibles, plagesVisibles, type Bornes, type Groupe, type Morceau, type Plage, type Point3 } from './geometrie.ts';
import type { LegendeCapture } from './outilsVue.ts';

export interface Toucher { readonly id: number | null; readonly point: Point3 | null }

export interface Moteur3d {
  poserGroupes(groupes: readonly Groupe[], visible: (id: number) => boolean): void;
  poserVisibilite(visible: (id: number) => boolean): void;
  poserSelection(morceaux: readonly Morceau[]): void;
  /** Hauteur de coupe (m, repère de la scène) ou null. */
  poserCoupe(y: number | null): void;
  poserMesure(points: readonly Point3[]): void;
  /** BIM-10 : boîte de coupe (6 plans, repère de la scène) ou null. */
  poserBoite(b: Bornes | null): void;
  /** BIM-10 : distance caméra → cible (seuil d'accrochage de la mesure). */
  distanceCible(): number;
  cadrer(b: Bornes | null): void;
  toucher(clientX: number, clientY: number): Toucher;
  /** PNG de la vue ; avec `legende` : bandeau blanc en bas (lots, couleurs, montants). */
  capture(legende?: LegendeCapture | null): string;
  detruire(): void;
}

const VIOLET = 0x6a4fe0;

export function creerMoteur3d(hote: HTMLElement): Moteur3d | null {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: false });
  } catch {
    return null;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);
  hote.appendChild(renderer.domElement);
  renderer.domElement.style.display = 'block';

  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0xd8d4e8, 1.6));
  const soleil = new THREE.DirectionalLight(0xffffff, 1.4);
  soleil.position.set(0.6, 1, 0.4);
  scene.add(soleil);
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 5000);
  camera.position.set(30, 25, 30);
  const controles = new OrbitControls(camera, renderer.domElement);
  controles.enableDamping = false; // l'amortissement exigerait une boucle continue
  controles.screenSpacePanning = true;

  let attente = 0;
  const rendre = () => { attente = 0; renderer.render(scene, camera); };
  const demander = () => { if (!attente) attente = window.requestAnimationFrame(rendre); };
  controles.addEventListener('change', demander);

  const redimensionner = () => {
    const l = Math.max(hote.clientWidth, 1), h = Math.max(hote.clientHeight, 1);
    renderer.setSize(l, h, false);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    camera.aspect = l / h;
    camera.updateProjectionMatrix();
    demander();
  };
  const observateur = new ResizeObserver(redimensionner);
  observateur.observe(hote);
  redimensionner();

  interface MaillageGroupe { mesh: THREE.Mesh; groupe: Groupe; plages: Plage[] }
  let maillages: MaillageGroupe[] = [];
  let selection: THREE.Mesh | null = null;
  let mesure: THREE.Group | null = null;
  let coupe: THREE.Plane | null = null;
  let boite: THREE.Plane[] = [];
  const appliquerPlans = () => { renderer.clippingPlanes = [...(coupe ? [coupe] : []), ...boite]; };
  const dansLesPlans = (p: THREE.Vector3) => [...(coupe ? [coupe] : []), ...boite].every((pl) => pl.distanceToPoint(p) >= -1e-6);

  const viderGroupes = () => {
    for (const m of maillages) {
      scene.remove(m.mesh);
      m.mesh.geometry.dispose();
      (m.mesh.material as THREE.Material).dispose();
    }
    maillages = [];
  };
  const viderSelection = () => {
    if (!selection) return;
    scene.remove(selection);
    selection.geometry.dispose();
    (selection.material as THREE.Material).dispose();
    selection = null;
  };
  const viderMesure = () => {
    if (!mesure) return;
    scene.remove(mesure);
    mesure.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      if (m.material) (m.material as THREE.Material).dispose();
    });
    mesure = null;
  };

  const raycaster = new THREE.Raycaster();

  return {
    poserGroupes(groupes, visible) {
      viderGroupes();
      for (const g of groupes) {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(g.positions, 3));
        geo.setAttribute('normal', new THREE.BufferAttribute(g.normales, 3));
        geo.setIndex(new THREE.BufferAttribute(indicesVisibles(g, visible), 1));
        geo.computeBoundingSphere();
        const transparent = g.couleur[3] < 0.99;
        const mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, transparent, opacity: g.couleur[3], depthWrite: !transparent,
          polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
        mat.color.setRGB(g.couleur[0], g.couleur[1], g.couleur[2], THREE.SRGBColorSpace);
        const mesh = new THREE.Mesh(geo, mat);
        if (transparent) mesh.renderOrder = 1;
        scene.add(mesh);
        maillages.push({ mesh, groupe: g, plages: plagesVisibles(g, visible) });
      }
      demander();
    },
    poserVisibilite(visible) {
      for (const m of maillages) {
        m.mesh.geometry.setIndex(new THREE.BufferAttribute(indicesVisibles(m.groupe, visible), 1));
        m.plages = plagesVisibles(m.groupe, visible);
      }
      demander();
    },
    poserSelection(morceaux) {
      viderSelection();
      if (morceaux.length === 0) { demander(); return; }
      let nv = 0, ni = 0;
      for (const m of morceaux) { nv += m.positions.length; ni += m.indices.length; }
      const p = new Float32Array(nv), n = new Float32Array(nv), ix = new Uint32Array(ni);
      let ov = 0, oi = 0;
      for (const m of morceaux) {
        p.set(m.positions, ov); n.set(m.normales, ov);
        for (let k = 0; k < m.indices.length; k += 1) ix[oi + k] = m.indices[k]! + ov / 3;
        ov += m.positions.length; oi += m.indices.length;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(p, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(n, 3));
      geo.setIndex(new THREE.BufferAttribute(ix, 1));
      const mat = new THREE.MeshLambertMaterial({ color: VIOLET, emissive: 0x2a1a7a, side: THREE.DoubleSide, transparent: true, opacity: 0.85,
        polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
      selection = new THREE.Mesh(geo, mat);
      selection.renderOrder = 2;
      scene.add(selection);
      demander();
    },
    poserCoupe(y) {
      coupe = y === null ? null : new THREE.Plane(new THREE.Vector3(0, -1, 0), y);
      appliquerPlans();
      demander();
    },
    poserBoite(b) {
      boite = b ? [
        new THREE.Plane(new THREE.Vector3(1, 0, 0), -b.min[0]), new THREE.Plane(new THREE.Vector3(-1, 0, 0), b.max[0]),
        new THREE.Plane(new THREE.Vector3(0, 1, 0), -b.min[1]), new THREE.Plane(new THREE.Vector3(0, -1, 0), b.max[1]),
        new THREE.Plane(new THREE.Vector3(0, 0, 1), -b.min[2]), new THREE.Plane(new THREE.Vector3(0, 0, -1), b.max[2]),
      ] : [];
      appliquerPlans();
      demander();
    },
    distanceCible() { return camera.position.distanceTo(controles.target); },
    poserMesure(points) {
      viderMesure();
      if (points.length === 0) { demander(); return; }
      mesure = new THREE.Group();
      const rayon = Math.max(0.05, camera.position.distanceTo(controles.target) / 250);
      for (const pt of points) {
        const s = new THREE.Mesh(new THREE.SphereGeometry(rayon, 12, 8), new THREE.MeshBasicMaterial({ color: VIOLET, depthTest: false }));
        s.position.set(pt[0], pt[1], pt[2]);
        s.renderOrder = 5;
        mesure.add(s);
      }
      if (points.length >= 2) {
        const geo = new THREE.BufferGeometry().setFromPoints(points.map((q) => new THREE.Vector3(q[0], q[1], q[2])));
        const l = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: VIOLET, depthTest: false }));
        l.renderOrder = 5;
        mesure.add(l);
      }
      scene.add(mesure);
      demander();
    },
    cadrer(b) {
      if (!b) { demander(); return; }
      const c = new THREE.Vector3((b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2);
      const r = Math.max(1, Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]) / 2);
      const d = r / Math.sin((camera.fov * Math.PI) / 360) * 1.05;
      const dir = new THREE.Vector3(1, 0.75, 1.15).normalize();
      camera.position.copy(c).addScaledVector(dir, d);
      camera.near = Math.max(0.01, d / 500);
      camera.far = d * 20 + r * 4;
      camera.updateProjectionMatrix();
      controles.target.copy(c);
      controles.update();
      demander();
    },
    toucher(x, y) {
      const rect = renderer.domElement.getBoundingClientRect();
      const ndc = new THREE.Vector2(((x - rect.left) / rect.width) * 2 - 1, -((y - rect.top) / rect.height) * 2 + 1);
      raycaster.setFromCamera(ndc, camera);
      const touches = raycaster.intersectObjects(maillages.map((m) => m.mesh), false)
        .filter((t) => dansLesPlans(t.point));
      const t = touches[0];
      if (!t || t.faceIndex === undefined || t.faceIndex === null) return { id: null, point: null };
      const mg = maillages.find((m) => m.mesh === t.object);
      return { id: mg ? elementDeLaFace(mg.plages, t.faceIndex) : null, point: [t.point.x, t.point.y, t.point.z] };
    },
    capture(legende) {
      renderer.render(scene, camera); // même tâche que la lecture : le tampon est encore plein
      const src = renderer.domElement;
      if (!legende || typeof document === 'undefined') return src.toDataURL('image/png');
      const echelle = Math.max(1, src.width / 1200);
      const lh = Math.round(20 * echelle), marge = Math.round(14 * echelle);
      const hLeg = marge * 2 + lh * (1 + legende.lignes.length + (legende.pied ? 1 : 0));
      const c = document.createElement('canvas');
      c.width = src.width; c.height = src.height + hLeg;
      const g = c.getContext('2d');
      if (!g) return src.toDataURL('image/png');
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height);
      g.drawImage(src, 0, 0);
      g.textBaseline = 'middle';
      let y = src.height + marge + lh / 2;
      g.fillStyle = '#1f1a3a'; g.font = `600 ${Math.round(14 * echelle)}px system-ui, sans-serif`; g.fillText(legende.titre, marge, y);
      g.font = `${Math.round(13 * echelle)}px system-ui, sans-serif`;
      for (const l of legende.lignes) {
        y += lh;
        g.fillStyle = `rgb(${Math.round(l.couleur[0] * 255)},${Math.round(l.couleur[1] * 255)},${Math.round(l.couleur[2] * 255)})`;
        g.fillRect(marge, y - lh * 0.3, lh * 0.6, lh * 0.6);
        g.fillStyle = '#2b2b33'; g.fillText(l.texte, marge + lh, y);
      }
      if (legende.pied) { y += lh; g.fillStyle = '#5b5670'; g.fillText(legende.pied, marge, y); }
      return c.toDataURL('image/png');
    },
    detruire() {
      if (attente) window.cancelAnimationFrame(attente);
      observateur.disconnect();
      controles.removeEventListener('change', demander);
      controles.dispose();
      viderGroupes();
      viderSelection();
      viderMesure();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
