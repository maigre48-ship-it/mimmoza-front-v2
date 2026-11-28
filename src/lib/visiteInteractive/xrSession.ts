// src/lib/visiteInteractive/xrSession.ts
// =============================================================================
// VIS-84 — Session CASQUE (WebXR « immersive-vr ») : Meta Quest et tout navigateur WebXR.
//   * panorama mono sphérique vu des deux yeux (stéréo-compatible), repère « local » (œil à l'origine) ;
//   * manettes : rayon + modèle 3D (XRControllerModelFactory de three, aucune dépendance ajoutée) ;
//     GÂCHETTE = aller à la pastille visée / presser le bouton du menu ; POIGNÉE = afficher / masquer le menu ;
//   * sans manette (regard seul, « gaze ») : viseur au centre et FIXATION 1,6 s ;
//   * menu flottant des pièces, jour / nuit, quitter ; à la sortie, la page reprend la pièce et l'ambiance.
// Le bouton d'entrée est celui de la page (« Casque VR ») : même logique que VRButton de three
// (isSessionSupported puis requestSession dans le geste de l'utilisateur), avec nos libellés en français.
// =============================================================================

import * as THREE from "three";
import { XRControllerModelFactory } from "three/examples/jsm/webxr/XRControllerModelFactory.js";
import { SceneImmersive, type CibleXR, type OptionsScene } from "./xrScene";
import { capInclinaison, suivreFixation, type Fixation, type Vec3 } from "./xrLogique";
import type { Ambiance } from "./metadonnees";

export interface FinImmersion {
  readonly panorama: string;
  readonly ambiance: Ambiance;
  /** Cap (plan) du regard au moment de la sortie. */
  readonly cap: number;
}

export type OptionsCasque = Omit<OptionsScene, "surQuitter" | "plafondTexture"> & {
  readonly surFin: (fin: FinImmersion) => void;
};

interface XRSystemMin {
  requestSession(mode: string, init?: Record<string, unknown>): Promise<XRSession>;
}

export class SessionCasque {
  private renderer: THREE.WebGLRenderer | null = null;
  private scene: SceneImmersive | null = null;
  private session: XRSession | null = null;
  private readonly camera = new THREE.PerspectiveCamera(70, 1, 0.05, 200);
  private readonly manettes: THREE.XRTargetRaySpace[] = [];
  private readonly rayons: THREE.Line[] = [];
  private fixation: Fixation = { cle: null, depuis: 0 };
  private fini = false;

  private readonly o: OptionsCasque;

  constructor(o: OptionsCasque) {
    this.o = o;
  }

  /** À appeler DANS le geste de l'utilisateur (clic sur « Casque VR »). */
  async demarrer(): Promise<void> {
    const xr = (navigator as unknown as { xr?: XRSystemMin }).xr;
    if (!xr) throw new Error("WebXR indisponible");
    const session = await xr.requestSession("immersive-vr", { optionalFeatures: ["local-floor", "hand-tracking"] });
    this.session = session;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
    this.renderer = renderer;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setPixelRatio(1);
    renderer.xr.enabled = true;
    renderer.xr.setReferenceSpaceType("local");
    renderer.xr.setFramebufferScaleFactor(1.2);
    renderer.domElement.style.display = "none";
    document.body.appendChild(renderer.domElement);
    const max = renderer.capabilities.maxTextureSize;
    const scene = new SceneImmersive({ ...this.o, plafondTexture: Math.min(max, 8192), surQuitter: () => void this.arreter() });
    this.scene = scene;
    scene.scene.add(this.camera);
    this.camera.add(scene.viseur);
    scene.viseur.position.set(0, 0, -1);
    scene.viseur.visible = false;
    this.brancherManettes(renderer, scene);
    session.addEventListener("end", () => this.nettoyer());
    await renderer.xr.setSession(session);
    try {
      await scene.demarrer(0);
    } catch {
      await this.arreter();
      throw new Error("Le panorama n'a pas pu être chargé dans le casque.");
    }
    renderer.setAnimationLoop((t) => this.image(t));
  }

  private brancherManettes(renderer: THREE.WebGLRenderer, scene: SceneImmersive): void {
    const fabrique = new XRControllerModelFactory();
    for (let i = 0; i < 2; i++) {
      const manette = renderer.xr.getController(i);
      const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -1)]);
      const rayon = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0x93c5fd, transparent: true, opacity: 0.85 }));
      rayon.scale.z = 4;
      rayon.visible = false;
      manette.add(rayon);
      manette.addEventListener("connected", (e) => {
        const source = (e as unknown as { data?: XRInputSource }).data;
        // Rayon visible pour une vraie manette ; un « regard » (gaze) passe par le viseur.
        rayon.visible = source?.targetRayMode === "tracked-pointer";
        (manette.userData as { mode?: string }).mode = source?.targetRayMode;
      });
      manette.addEventListener("disconnected", () => { rayon.visible = false; });
      manette.addEventListener("selectstart", () => void this.declencher(manette));
      manette.addEventListener("squeezestart", () => scene.basculerMenu(this.capTete()));
      scene.scene.add(manette);
      const poignee = renderer.xr.getControllerGrip(i);
      poignee.add(fabrique.createControllerModel(poignee));
      scene.scene.add(poignee);
      this.manettes.push(manette);
      this.rayons.push(rayon);
    }
  }

  private capTete(): number {
    const d = new THREE.Vector3();
    this.cameraXR().getWorldDirection(d);
    return capInclinaison([d.x, d.y, d.z] as Vec3).cap;
  }

  private cameraXR(): THREE.Camera {
    return this.renderer?.xr.isPresenting ? this.renderer.xr.getCamera() : this.camera;
  }

  private rayonDe(manette: THREE.Object3D): { o: THREE.Vector3; d: THREE.Vector3 } {
    const o = new THREE.Vector3();
    const q = new THREE.Quaternion();
    manette.getWorldPosition(o);
    manette.getWorldQuaternion(q);
    return { o, d: new THREE.Vector3(0, 0, -1).applyQuaternion(q) };
  }

  /** Cible du regard (centre de la vue). */
  private cibleRegard(s: SceneImmersive): CibleXR | null {
    const cam = this.cameraXR();
    const o = new THREE.Vector3();
    const d = new THREE.Vector3();
    cam.getWorldPosition(o);
    cam.getWorldDirection(d);
    return s.viser(o, d).cible;
  }

  /** Gâchette : la cible du rayon de la manette, sinon celle du REGARD (« regarder puis presser la gâchette »). */
  private async declencher(manette: THREE.Object3D): Promise<void> {
    const s = this.scene;
    if (!s) return;
    const { o, d } = this.rayonDe(manette);
    const cible = (manette.userData as { mode?: string }).mode === "tracked-pointer" ? s.viser(o, d).cible : null;
    const c = cible ?? this.cibleRegard(s);
    if (c) await this.activer(c);
  }

  private async activer(c: CibleXR): Promise<void> {
    try {
      await this.scene?.activer(c, this.capTete());
    } catch {
      /* image indisponible : on reste dans la pièce */
    }
  }

  private image(t: number): void {
    const s = this.scene;
    const r = this.renderer;
    if (!s || !r) return;
    s.animer(t);
    const actives = this.manettes.filter((m) => (m.userData as { mode?: string }).mode === "tracked-pointer");
    let cible: CibleXR | null = null;
    for (const m of actives) {
      const { o, d } = this.rayonDe(m);
      cible = s.viser(o, d).cible;
      if (cible) break;
    }
    const regard = this.cibleRegard(s);
    s.viseur.visible = true;
    s.viseur.material.color.set(regard ? 0x93c5fd : 0xffffff);
    if (actives.length) {
      s.survoler((cible ?? regard)?.cle ?? null);
    } else {
      // Regard seul (pas de manette) : fixation 1,6 s.
      const f = suivreFixation(this.fixation, regard?.cle ?? null, t);
      this.fixation = f.fixation;
      s.survoler(regard?.cle ?? null, f.progression);
      if (f.declenche && regard) void this.activer(regard);
    }
    r.render(s.scene, this.camera);
  }

  async arreter(): Promise<void> {
    try {
      await this.session?.end();
    } catch {
      this.nettoyer();
    }
  }

  private nettoyer(): void {
    if (this.fini) return;
    this.fini = true;
    const s = this.scene;
    const fin: FinImmersion = { panorama: s?.panorama.id ?? this.o.panorama, ambiance: s?.ambiance ?? this.o.ambiance, cap: this.capDeFin() };
    this.renderer?.setAnimationLoop(null);
    s?.detruire();
    this.renderer?.dispose();
    this.renderer?.domElement.remove();
    this.renderer = null;
    this.scene = null;
    this.session = null;
    this.o.surFin(fin);
  }

  private capDeFin(): number {
    const s = this.scene;
    if (!s) return 0;
    const d = new THREE.Vector3();
    this.cameraXR().getWorldDirection(d);
    return s.capDansLaVisite(d);
  }
}
