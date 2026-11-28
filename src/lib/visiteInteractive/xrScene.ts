// src/lib/visiteInteractive/xrScene.ts
// =============================================================================
// VIS-84 — Scène immersive commune au CASQUE (WebXR) et au mode CARTON :
// sphère du panorama (mono, vue des deux yeux), pastilles au sol en 3D, repères,
// menu flottant des pièces (canevas), bascule jour / nuit, viseur et visée.
// Ne dépend pas de la visionneuse 2D (src/pages/visite/visionneuse.ts) : la visite
// à l'écran reste intacte ; la session immersive charge ses propres textures.
// =============================================================================

import * as THREE from "three";
import { largeurTexture } from "../../pages/visite/manifeste";
import { imagesPour, type Ambiance, type PanoramaInteractif, type VisiteInteractive } from "./metadonnees";
import {
  boutonActif, boutonSous, capInclinaison, decalagePourRegarder, dispositionMenu, pastilleVisee, poseMenu, poseXR,
  type ActionMenu, type BoutonMenu, type DispositionMenu, type Vec3,
} from "./xrLogique";

const RAYON = 60;
const DUREE_FONDU_MS = 450;
const LARGEUR_MENU_M = 1.15;

export type CibleXR =
  | { readonly type: "pastille"; readonly cle: string; readonly vers: string }
  | { readonly type: "bouton"; readonly cle: string; readonly bouton: BoutonMenu };

export interface OptionsScene {
  readonly visite: VisiteInteractive;
  readonly url: (nom: string) => string;
  readonly panorama: string;
  readonly ambiance: Ambiance;
  readonly nuitPossible: boolean;
  /** Plafond de texture (casque : 8192, téléphone : 4096). */
  readonly plafondTexture: number;
  readonly surQuitter: () => void;
}

function sphere(): THREE.SphereGeometry {
  const g = new THREE.SphereGeometry(RAYON, 96, 48);
  g.scale(-1, 1, 1);
  g.rotateY(-Math.PI / 2); // même convention que la visionneuse : centre de l'image au nord (−Z)
  return g;
}

async function texturePanorama(url: string, maxTexture: number, mobile: boolean): Promise<THREE.Texture> {
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.decoding = "async";
  img.src = url;
  await new Promise<void>((ok, ko) => {
    img.onload = () => ok();
    img.onerror = () => ko(new Error(`image introuvable : ${url}`));
  });
  const voulu = largeurTexture(img.naturalWidth, maxTexture, mobile);
  let source: HTMLImageElement | HTMLCanvasElement = img;
  if (img.naturalWidth > voulu) {
    const c = document.createElement("canvas");
    c.width = voulu;
    c.height = Math.round(voulu / 2);
    const ctx = c.getContext("2d");
    if (ctx) {
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, 0, 0, c.width, c.height);
      source = c;
    }
  }
  const t = source instanceof HTMLCanvasElement ? new THREE.CanvasTexture(source) : new THREE.Texture(source);
  t.colorSpace = THREE.SRGBColorSpace;
  t.minFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  t.wrapS = THREE.RepeatWrapping;
  t.needsUpdate = true;
  return t;
}

/** Texture d'une étiquette (libellé de pastille) : texte sombre sur verre clair, très lisible. */
function etiquette(texte: string): { texture: THREE.CanvasTexture; ratio: number } {
  const c = document.createElement("canvas");
  const ctx = c.getContext("2d")!;
  ctx.font = "600 44px Inter, system-ui, sans-serif";
  const l = Math.ceil(ctx.measureText(texte).width) + 56;
  c.width = Math.min(1024, l);
  c.height = 80;
  ctx.fillStyle = "rgba(255,255,255,0.94)";
  arrondi(ctx, 0, 0, c.width, c.height, 40);
  ctx.fill();
  ctx.font = "600 44px Inter, system-ui, sans-serif";
  ctx.fillStyle = "#0f172a";
  ctx.textBaseline = "middle";
  ctx.textAlign = "center";
  ctx.fillText(texte, c.width / 2, c.height / 2 + 2, c.width - 40);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return { texture: t, ratio: c.width / c.height };
}

function arrondi(ctx: CanvasRenderingContext2D, x: number, y: number, l: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + l, y, x + l, y + h, r);
  ctx.arcTo(x + l, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + l, y, r);
  ctx.closePath();
}

interface Pastille {
  readonly vers: string;
  readonly groupe: THREE.Group;
  readonly anneau: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  readonly etiquette: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
}

export class SceneImmersive {
  readonly scene = new THREE.Scene();
  /** Repère de la visite (lacet décalé à l'arrivée par le menu : on ne tourne pas la tête du visiteur). */
  readonly visite = new THREE.Group();
  private readonly geometrie = sphere();
  private courant: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial> | null = null;
  private entrant: { mesh: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>; debut: number } | null = null;
  private pastilles: Pastille[] = [];
  private readonly menu: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly canevasMenu = document.createElement("canvas");
  private readonly textureMenu: THREE.CanvasTexture;
  private disposition: DispositionMenu;
  private survol: string | null = null;
  private progression = 0;
  private progressionDessinee = 0;
  private occupe = false;
  readonly viseur: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  panorama: PanoramaInteractif;
  ambiance: Ambiance;
  menuVisible = true;
  private readonly parId: Map<string, PanoramaInteractif>;
  private readonly raycaster = new THREE.Raycaster();
  private detruit = false;

  private readonly o: OptionsScene;

  constructor(o: OptionsScene) {
    this.o = o;
    this.parId = new Map(o.visite.panoramas.map((p) => [p.id, p]));
    this.panorama = this.parId.get(o.panorama) ?? o.visite.panoramas[0];
    this.ambiance = o.ambiance;
    this.scene.background = new THREE.Color(0x0b0d10);
    this.scene.add(this.visite);
    this.disposition = dispositionMenu(o.visite.titre, o.visite.menu, o.nuitPossible);
    this.canevasMenu.width = this.disposition.largeur;
    this.canevasMenu.height = this.disposition.hauteur;
    this.textureMenu = new THREE.CanvasTexture(this.canevasMenu);
    this.textureMenu.colorSpace = THREE.SRGBColorSpace;
    const hauteurM = LARGEUR_MENU_M * (this.disposition.hauteur / this.disposition.largeur);
    this.menu = new THREE.Mesh(
      new THREE.PlaneGeometry(LARGEUR_MENU_M, hauteurM),
      new THREE.MeshBasicMaterial({ map: this.textureMenu, transparent: true, depthTest: false }),
    );
    this.menu.renderOrder = 10;
    this.scene.add(this.menu);
    this.viseur = new THREE.Mesh(
      new THREE.RingGeometry(0.012, 0.02, 32),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthTest: false }),
    );
    this.viseur.renderOrder = 20;
    this.dessinerMenu();
    this.recentrerMenu(this.panorama.cap_initial_deg);
  }

  /** Premier affichage : panorama courant, la tête du visiteur regardant `capTete` au cap initial voulu. */
  async demarrer(capTete: number, capVoulu = this.panorama.cap_initial_deg): Promise<void> {
    this.visite.rotation.y = -(decalagePourRegarder(capVoulu, capTete) * Math.PI) / 180;
    await this.charger(false);
    this.poserPastilles();
    this.recentrerMenu(capTete);
  }

  private urlImage(p: PanoramaInteractif, a: Ambiance): string {
    return this.o.url(imagesPour(p, a).images.image);
  }

  private async charger(fondu: boolean): Promise<void> {
    const t = await texturePanorama(this.urlImage(this.panorama, this.ambiance), this.o.plafondTexture, this.o.plafondTexture <= 4096);
    if (this.detruit) { t.dispose(); return; }
    const m = new THREE.Mesh(this.geometrie, new THREE.MeshBasicMaterial({ map: t, transparent: fondu, opacity: fondu ? 0 : 1, depthWrite: false }));
    this.visite.add(m);
    if (!fondu || !this.courant) this.remplacer(m);
    else this.entrant = { mesh: m, debut: performance.now() };
  }

  private remplacer(m: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>): void {
    const ancien = this.courant;
    m.material.opacity = 1;
    m.material.transparent = false;
    m.renderOrder = 0;
    this.courant = m;
    if (ancien && ancien !== m) {
      this.visite.remove(ancien);
      ancien.material.map?.dispose();
      ancien.material.dispose();
    }
  }

  private poserPastilles(): void {
    for (const p of this.pastilles) {
      this.visite.remove(p.groupe);
      p.anneau.geometry.dispose();
      p.anneau.material.dispose();
      p.etiquette.material.map?.dispose();
      p.etiquette.material.dispose();
      p.etiquette.geometry.dispose();
    }
    this.pastilles = this.panorama.hotspots.map((h) => {
      const pose = poseXR(h);
      const groupe = new THREE.Group();
      groupe.position.set(pose.position[0], pose.position[1], pose.position[2]);
      const anneau = new THREE.Mesh(
        new THREE.RingGeometry(pose.rayon * 0.62, pose.rayon, 48),
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.92, side: THREE.DoubleSide, depthTest: false }),
      );
      anneau.renderOrder = 5;
      groupe.add(anneau);
      const { texture, ratio } = etiquette(h.libelle);
      const hauteur = Math.max(0.1, pose.portee * Math.tan((2.4 * Math.PI) / 180)); // ≈ 2,4° : lisible au casque comme au carton
      const plaque = new THREE.Mesh(new THREE.PlaneGeometry(hauteur * ratio, hauteur), new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthTest: false }));
      plaque.renderOrder = 6;
      plaque.position.y = pose.rayon * 0.9 + hauteur * 0.7;
      groupe.add(plaque);
      this.visite.add(groupe);
      // Orientations calculées une fois la pastille dans la scène (lookAt travaille en coordonnées du monde ; l'œil est à l'origine).
      if (h.mode === "sol") anneau.rotation.x = -Math.PI / 2; // à plat sur le sol
      else anneau.lookAt(0, 0, 0);
      plaque.lookAt(0, 0, 0);
      return { vers: h.vers, groupe, anneau, etiquette: plaque };
    });
  }

  /** Menu devant le visiteur, sous l'horizon. */
  recentrerMenu(capTete: number): void {
    const p = poseMenu(capTete);
    this.menu.position.set(p.position[0], p.position[1], p.position[2]);
    this.menu.lookAt(0, 0, 0);
    this.menu.visible = this.menuVisible;
  }

  basculerMenu(capTete: number): void {
    this.menuVisible = !this.menuVisible;
    this.recentrerMenu(capTete);
  }

  private dessinerMenu(): void {
    const ctx = this.canevasMenu.getContext("2d");
    if (!ctx) return;
    const d = this.disposition;
    ctx.clearRect(0, 0, d.largeur, d.hauteur);
    ctx.fillStyle = "rgba(255,255,255,0.93)";
    arrondi(ctx, 0, 0, d.largeur, d.hauteur, 36);
    ctx.fill();
    ctx.fillStyle = "#475569";
    ctx.font = "600 26px Inter, system-ui, sans-serif";
    ctx.textBaseline = "alphabetic";
    ctx.textAlign = "left";
    ctx.fillText("VISITE 360° · CASQUE", 32, 44);
    ctx.fillStyle = "#0f172a";
    ctx.font = "600 34px Georgia, 'Times New Roman', serif";
    ctx.fillText(`${d.titre} — ${this.panorama.titre}`.slice(0, 60), 32, 82);
    const piecesCourantes = this.o.visite.menu.find((m) => m.panoramas.includes(this.panorama.id))?.panoramas ?? [];
    for (const b of d.boutons) {
      const actif = boutonActif(b, { panorama: this.panorama.id, piecesCourantes, ambiance: this.ambiance });
      const survole = this.survol === `bouton-${b.cle}`;
      ctx.fillStyle = actif ? "#dbeafe" : survole ? "#f1f5f9" : "#ffffff";
      arrondi(ctx, b.x, b.y, b.l, b.h, 18);
      ctx.fill();
      ctx.lineWidth = survole ? 5 : 2;
      ctx.strokeStyle = actif || survole ? "#93c5fd" : "rgba(15,23,42,0.14)";
      ctx.stroke();
      if (survole && this.progression > 0) {
        ctx.fillStyle = "rgba(30,58,138,0.18)";
        arrondi(ctx, b.x, b.y, b.l * this.progression, b.h, 18);
        ctx.fill();
      }
      ctx.fillStyle = actif ? "#1e3a8a" : "#0f172a";
      ctx.font = "600 30px Inter, system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(b.libelle, b.x + b.l / 2, b.y + b.h / 2 + 1, b.l - 24);
    }
    this.progressionDessinee = this.progression;
    this.textureMenu.needsUpdate = true;
  }

  /** Cible d'un rayon (monde) : bouton du menu d'abord, puis pastille. */
  viser(origine: THREE.Vector3, dir: THREE.Vector3): { cible: CibleXR | null; point: THREE.Vector3 | null } {
    if (this.menu.visible) {
      this.raycaster.set(origine, dir);
      const [hit] = this.raycaster.intersectObject(this.menu, false);
      if (hit?.uv) {
        const b = boutonSous(this.disposition, hit.uv.x, hit.uv.y);
        return { cible: b ? { type: "bouton", cle: `bouton-${b.cle}`, bouton: b } : null, point: hit.point };
      }
    }
    // Repère de la visite : on annule le lacet appliqué au groupe.
    const inv = this.visite.quaternion.clone().invert();
    const o = origine.clone().applyQuaternion(inv);
    const d = dir.clone().applyQuaternion(inv);
    const h = pastilleVisee([d.x, d.y, d.z], this.panorama.hotspots, [o.x, o.y, o.z]);
    if (!h) return { cible: null, point: null };
    const p = this.pastilles.find((x) => x.vers === h.vers);
    return { cible: { type: "pastille", cle: `pastille-${h.vers}`, vers: h.vers }, point: p ? p.groupe.getWorldPosition(new THREE.Vector3()) : null };
  }

  /** Mise en évidence de la cible survolée (et progression de la fixation du regard, 0–1). */
  survoler(cle: string | null, progression = 0): void {
    const ancienne = this.survol;
    this.survol = cle;
    this.progression = progression;
    for (const p of this.pastilles) {
      const ici = cle === `pastille-${p.vers}`;
      p.anneau.material.color.set(ici ? 0x93c5fd : 0xffffff);
      const s = ici ? 1.18 + progression * 0.25 : 1;
      p.anneau.scale.set(s, s, s);
    }
    const menuConcerne = !!(ancienne?.startsWith("bouton-") || cle?.startsWith("bouton-"));
    if (menuConcerne && (ancienne !== cle || Math.abs(progression - this.progressionDessinee) > 0.04)) this.dessinerMenu();
  }

  /** Exécute la cible (gâchette, toucher ou fixation). `capTete` : cap actuel du regard. */
  async activer(c: CibleXR, capTete: number): Promise<void> {
    if (c.type === "pastille") {
      const h = this.panorama.hotspots.find((x) => x.vers === c.vers);
      await this.aller(c.vers, h ? null : capTete);
      return;
    }
    await this.action(c.bouton.action, capTete);
  }

  async action(a: ActionMenu, capTete: number): Promise<void> {
    if (a.type === "quitter") return this.o.surQuitter();
    if (a.type === "masquer") return this.basculerMenu(capTete);
    if (a.type === "ambiance") return this.changerAmbiance(a.ambiance);
    return this.aller(a.panorama, capTete);
  }

  /**
   * Déplacement. Par une pastille : on garde l'orientation (les panoramas partagent le nord du plan).
   * Par le menu (`capTete` donné) : la visite tourne pour que le cap initial de la pièce soit devant le visiteur.
   */
  async aller(id: string, capTete: number | null): Promise<void> {
    const cible = this.parId.get(id);
    if (!cible || this.occupe || cible.id === this.panorama.id) return;
    this.occupe = true;
    try {
      const ancienne = this.panorama;
      this.panorama = cible;
      try {
        await this.charger(true);
      } catch (e) {
        this.panorama = ancienne;
        throw e;
      }
      if (capTete !== null) this.visite.rotation.y = -(decalagePourRegarder(cible.cap_initial_deg, capTete) * Math.PI) / 180;
      this.poserPastilles();
      this.dessinerMenu();
      if (capTete !== null) this.recentrerMenu(capTete);
    } finally {
      this.occupe = false;
    }
  }

  async changerAmbiance(a: Ambiance): Promise<void> {
    if (a === this.ambiance || this.occupe) return;
    this.occupe = true;
    const ancienne = this.ambiance;
    this.ambiance = a;
    try {
      await this.charger(true);
    } catch {
      this.ambiance = ancienne;
    } finally {
      this.dessinerMenu();
      this.occupe = false;
    }
  }

  /** À chaque image : fondu enchaîné. */
  animer(t: number): void {
    if (!this.entrant) return;
    const k = Math.min(1, (t - this.entrant.debut) / DUREE_FONDU_MS);
    this.entrant.mesh.material.opacity = k;
    this.entrant.mesh.renderOrder = 1;
    if (k >= 1) {
      const m = this.entrant.mesh;
      this.entrant = null;
      this.remplacer(m);
    }
  }

  /** Cap (plan) correspondant à une direction du monde (pour revenir à l'écran au bon endroit). */
  capDansLaVisite(dirMonde: THREE.Vector3): number {
    const d = dirMonde.clone().applyQuaternion(this.visite.quaternion.clone().invert());
    return capInclinaison([d.x, d.y, d.z] as Vec3).cap;
  }

  detruire(): void {
    this.detruit = true;
    for (const o of [...this.visite.children]) {
      const m = o as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
      if (m.isMesh) {
        m.material?.map?.dispose();
        m.material?.dispose();
      }
    }
    for (const p of this.pastilles) {
      p.anneau.geometry.dispose();
      p.etiquette.geometry.dispose();
      p.etiquette.material.map?.dispose();
    }
    this.geometrie.dispose();
    this.menu.geometry.dispose();
    this.menu.material.dispose();
    this.textureMenu.dispose();
    this.viseur.geometry.dispose();
    this.viseur.material.dispose();
  }
}
