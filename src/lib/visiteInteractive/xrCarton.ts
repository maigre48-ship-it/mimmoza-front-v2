// src/lib/visiteInteractive/xrCarton.ts
// =============================================================================
// VIS-84 — Mode CARTON (Cardboard) : le téléphone glissé dans un visiocasque en carton.
//   * écran partagé en deux vues (StereoEffect de three, aucune dépendance ajoutée) ;
//   * on regarde en tournant la tête (capteur d'orientation du téléphone) ;
//   * viseur au centre : FIXER une pastille ou un bouton du menu 1,6 s, ou toucher l'écran
//     (bouton magnétique / gâchette du carton), pour y aller ;
//   * plein écran et paysage si le navigateur l'accepte ; bouton « Quitter » toujours visible.
// Même scène que le casque (xrScene.ts) : menu des pièces, jour / nuit.
// =============================================================================

import * as THREE from "three";
import { StereoEffect } from "three/examples/jsm/effects/StereoEffect.js";
import { SceneImmersive, type CibleXR } from "./xrScene";
import { capInclinaison, suivreFixation, type Fixation, type Vec3 } from "./xrLogique";
import type { FinImmersion, OptionsCasque } from "./xrSession";

/** Orientation du téléphone (alpha, bêta, gamma en degrés, angle de l'écran) → quaternion de la caméra. Même formule que la visionneuse. */
export function quaternionAppareil(alpha: number, beta: number, gamma: number, ecranDeg: number): THREE.Quaternion {
  const euler = new THREE.Euler(beta * Math.PI / 180, alpha * Math.PI / 180, -gamma * Math.PI / 180, "YXZ");
  const q = new THREE.Quaternion().setFromEuler(euler);
  q.multiply(new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5)));
  q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -ecranDeg * Math.PI / 180));
  return q;
}

export class SessionCarton {
  private renderer: THREE.WebGLRenderer | null = null;
  private effet: StereoEffect | null = null;
  private scene: SceneImmersive | null = null;
  private readonly camera = new THREE.PerspectiveCamera(80, 1, 0.05, 200);
  private hote: HTMLDivElement | null = null;
  private animation = 0;
  private fixation: Fixation = { cle: null, depuis: 0 };
  private lacet: number | null = null;
  private orientation: THREE.Quaternion | null = null;
  private ecouteurs: Array<() => void> = [];
  private fini = false;

  private readonly o: OptionsCasque;
  private readonly capDepart: number;

  constructor(o: OptionsCasque, capDepart = 0) {
    this.o = o;
    this.capDepart = capDepart;
  }

  /** À appeler DANS le geste de l'utilisateur (permission du capteur sur iPhone, plein écran). */
  async demarrer(): Promise<void> {
    const DOE = (window as unknown as { DeviceOrientationEvent?: { requestPermission?: () => Promise<string> } }).DeviceOrientationEvent;
    if (typeof DOE?.requestPermission === "function") {
      if ((await DOE.requestPermission().catch(() => "denied")) !== "granted") throw new Error("Le mouvement du téléphone n'est pas autorisé.");
    }
    const hote = document.createElement("div");
    hote.className = "vi-carton";
    hote.setAttribute("role", "application");
    hote.setAttribute("aria-label", "Visite en mode carton : regardez une pastille ou un bouton pour l'activer.");
    Object.assign(hote.style, { position: "fixed", inset: "0", zIndex: "2147483000", background: "#000", touchAction: "none" });
    const quitter = document.createElement("button");
    quitter.type = "button";
    quitter.textContent = "Quitter le mode carton";
    quitter.className = "vi-carton-quitter";
    Object.assign(quitter.style, {
      position: "absolute", top: "10px", left: "50%", transform: "translateX(-50%)", zIndex: "2", height: "40px", padding: "0 16px",
      border: "1px solid #bfdbfe", borderRadius: "999px", background: "#ffffff", color: "#0f172a", font: "600 14px Inter, system-ui, sans-serif",
    });
    quitter.addEventListener("click", (e) => { e.stopPropagation(); void this.arreter(); });
    hote.appendChild(quitter);
    document.body.appendChild(hote);
    this.hote = hote;

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    Object.assign(renderer.domElement.style, { width: "100%", height: "100%", display: "block" });
    hote.appendChild(renderer.domElement);
    this.renderer = renderer;
    const effet = new StereoEffect(renderer);
    effet.setEyeSeparation(0.064);
    this.effet = effet;
    const scene = new SceneImmersive({ ...this.o, plafondTexture: Math.min(renderer.capabilities.maxTextureSize, 4096), surQuitter: () => void this.arreter() });
    this.scene = scene;
    scene.scene.add(this.camera);
    this.camera.add(scene.viseur);
    scene.viseur.position.set(0, 0, -1);
    this.redimensionner();

    const redim = () => this.redimensionner();
    window.addEventListener("resize", redim);
    this.ecouteurs.push(() => window.removeEventListener("resize", redim));
    const orient = (e: DeviceOrientationEvent) => {
      if (e.alpha === null || e.beta === null || e.gamma === null) return;
      const ecran = (screen.orientation?.angle ?? (window as unknown as { orientation?: number }).orientation ?? 0) as number;
      this.orientation = quaternionAppareil(e.alpha, e.beta, e.gamma, ecran);
    };
    window.addEventListener("deviceorientation", orient);
    this.ecouteurs.push(() => window.removeEventListener("deviceorientation", orient));
    // Toucher l'écran (bouton du carton) = activer la cible du viseur.
    const toucher = () => { const c = this.cible(); if (c) void this.activer(c); };
    renderer.domElement.addEventListener("pointerdown", toucher);
    this.ecouteurs.push(() => renderer.domElement.removeEventListener("pointerdown", toucher));
    const echap = (e: KeyboardEvent) => { if (e.key === "Escape") void this.arreter(); };
    window.addEventListener("keydown", echap);
    this.ecouteurs.push(() => window.removeEventListener("keydown", echap));

    try {
      await hote.requestFullscreen?.();
      await (screen.orientation as unknown as { lock?: (o: string) => Promise<void> })?.lock?.("landscape");
    } catch {
      /* plein écran ou paysage refusés : le mode reste utilisable */
    }
    try {
      await scene.demarrer(this.capDepart, this.capDepart);
    } catch {
      await this.arreter();
      throw new Error("Le panorama n'a pas pu être chargé.");
    }
    const boucle = (t: number) => {
      if (this.fini) return;
      this.image(t);
      this.animation = requestAnimationFrame(boucle);
    };
    this.animation = requestAnimationFrame(boucle);
  }

  private redimensionner(): void {
    const w = this.hote?.clientWidth || window.innerWidth;
    const h = this.hote?.clientHeight || window.innerHeight;
    this.effet?.setSize(w, h);
    this.camera.aspect = w / 2 / Math.max(1, h);
    this.camera.updateProjectionMatrix();
  }

  private capTete(): number {
    const d = new THREE.Vector3();
    this.camera.getWorldDirection(d);
    return capInclinaison([d.x, d.y, d.z] as Vec3).cap;
  }

  private cible(): CibleXR | null {
    const s = this.scene;
    if (!s) return null;
    const o = new THREE.Vector3();
    const d = new THREE.Vector3();
    this.camera.getWorldPosition(o);
    this.camera.getWorldDirection(d);
    return s.viser(o, d).cible;
  }

  private async activer(c: CibleXR): Promise<void> {
    try {
      await this.scene?.activer(c, this.capTete());
    } catch {
      /* image indisponible */
    }
  }

  private image(t: number): void {
    const s = this.scene;
    if (!s || !this.effet) return;
    if (this.orientation) {
      // Le nord de l'appareil n'est pas celui du plan : au premier relevé, on aligne le regard sur le cap de départ.
      if (this.lacet === null) {
        const avant = new THREE.Vector3(0, 0, -1).applyQuaternion(this.orientation);
        this.lacet = this.capDepart - capInclinaison([avant.x, avant.y, avant.z]).cap;
      }
      const rot = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (-this.lacet * Math.PI) / 180);
      this.camera.quaternion.copy(rot.multiply(this.orientation));
    } else {
      const d = new THREE.Vector3(Math.sin(this.capDepart * Math.PI / 180), 0, -Math.cos(this.capDepart * Math.PI / 180));
      this.camera.lookAt(d);
    }
    s.animer(t);
    const c = this.cible();
    const f = suivreFixation(this.fixation, c?.cle ?? null, t);
    this.fixation = f.fixation;
    s.survoler(c?.cle ?? null, f.progression);
    s.viseur.material.color.set(c ? 0x93c5fd : 0xffffff);
    if (f.declenche && c) void this.activer(c);
    this.effet.render(s.scene, this.camera);
  }

  async arreter(): Promise<void> {
    if (this.fini) return;
    this.fini = true;
    const s = this.scene;
    const d = new THREE.Vector3();
    this.camera.getWorldDirection(d);
    const fin: FinImmersion = { panorama: s?.panorama.id ?? this.o.panorama, ambiance: s?.ambiance ?? this.o.ambiance, cap: s ? s.capDansLaVisite(d) : this.capDepart };
    cancelAnimationFrame(this.animation);
    for (const f of this.ecouteurs) f();
    this.ecouteurs = [];
    try {
      (screen.orientation as unknown as { unlock?: () => void })?.unlock?.();
      if (document.fullscreenElement) await document.exitFullscreen();
    } catch {
      /* rien */
    }
    s?.detruire();
    this.renderer?.dispose();
    this.hote?.remove();
    this.renderer = null;
    this.scene = null;
    this.o.surFin(fin);
  }
}
