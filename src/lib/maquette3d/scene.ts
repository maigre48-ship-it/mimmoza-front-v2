// src/lib/maquette3d/scene.ts
// =============================================================================
// Visionneuse « maison de poupée » (three.js, déjà présent dans le dépôt) :
//   * maquette sans plafond, on tourne autour et on zoome (OrbitControls) ;
//   * un groupe par NIVEAU : le niveau affiché et ceux du dessous sont visibles,
//     ceux du dessus sont masqués (maison à étages, immeuble) ;
//   * « murs coupés » : murs, cloisons et grands meubles abaissés à ~1 m ;
//   * lumière d'environnement, ombres douces et occlusion ambiante (GTAO),
//     coupée sur téléphone ou à la demande ;
//   * AMÉNAGEMENT : ajouter un article du catalogue, le déplacer au doigt ou à la
//     souris sur le sol (pas de 5 cm), le faire pivoter, le dupliquer, le supprimer ;
//   * EXTÉRIEUR : façades (par orientation), soubassement, menuiseries, volets,
//     garde-corps, toiture (vue d'ensemble, au dernier niveau, murs entiers) et terrain.
// La visionneuse ne connaît ni React ni la page : la page pose ses pastilles HTML
// grâce à `projeter()` et écoute les rappels (sélection, meubles modifiés).
// =============================================================================

import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { GTAOPass } from "three/examples/jsm/postprocessing/GTAOPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import {
  arriveeEscalier, arrondi, cadre, geometrieDemiTournant, cadreMaquette, centre, dansPolygone, emplacementLibre, emprise, estExterieure, estHumide, niveauRez, normaleDehors, normaliserAngle, nouvelIdMeuble, pieceSous, tremieDans, troncons,
  type Maquette, type MeublePlace, type NiveauMaquette, type PieceMaquette, type Pt, type Troncon,
} from "./modele";
import { estArchitecture, estAuSol, estEscalier, estJardin, type ArticleCatalogue } from "./catalogue";
import { adosser } from "./architecture";
import { creerMateriaux, type Materiaux, type TypeSol } from "./materiaux";
import { construireMeuble, type OptionsMeuble } from "./meubles3d";
import { murParId, solParId, type Finitions } from "./finitions";
import { RAYON_PMR_M, type CerclePMR } from "./pmr";
import {
  DIRECTION_VUE_ENSEMBLE, EXTERIEUR_DEFAUT, cadreNiveauxVisibles, cadrageZoneVisible, cadresToit, champVisibleDeg, contourJardin, couleurVolets, distanceApresPanneau, distanceCadrage, emplacementJardin,
  facadeDe, facadeParId, menuiserieParId, orientation, rayonCadrage, reculMaximal, zoneCadree, type Orientation, type ReculPanneau, type ReglagesExterieur,
} from "./exterieur";
import { construireTerrain, construireToits, construireToitsBas } from "./exterieur3d";
import { accesTerrasses, toitsBas } from "./toitsNiveaux";
import { occlusionAmbianteConseillee } from "./grandesMaquettes";
import { contourPlace } from "./parcelle";
// Export .glb (« Images & film pro ») : rôle de chaque maillage, lu par exportGlb.ts (chargé à la demande).
import { marqueTroncon, roleArticle, type ContexteTroncon, type FaceExport, type NatureMatiere, type RoleForce } from "./rolesExport";
import type { ExportGlbMaquette } from "./exportGlb";
import { estDoubleTape, estTape, type Tape } from "./gestesTactiles";

export type VueMaquette = "ensemble" | "plan";

export interface OptionsVisionneuse {
  readonly mobile: boolean;
  /** Adresse d'un fichier du dossier de la visite (modèles .glb du catalogue du Studio). */
  readonly urlFichier: (nom: string) => string;
}

export interface Rappels {
  selection?: (id: string | null) => void;
  /** `fin` : geste terminé (à mémoriser dans l'historique et la sauvegarde). */
  meubles?: (meubles: readonly MeublePlace[], fin: boolean) => void;
  vueLibre?: () => void;
  /** Mode finitions : pièce touchée sur la maquette (clic sur son sol). */
  piece?: (id: string) => void;
  /** Double-tap sur la maquette (téléphone, tablette) : la vue a été recadrée (VISITE-MOBILE-1). */
  recadre?: (vue: VueMaquette) => void;
}

export type { ExportGlbMaquette };

export interface Projection {
  readonly x: number;
  readonly y: number;
  readonly visible: boolean;
  readonly cache: boolean;
}

interface PartieMur {
  readonly m: THREE.Mesh;
  readonly y0: number;
  readonly y1: number;
  /** « corps » suit la coupe ; « arase » se pose sur le haut du mur ; « fixe » ne bouge pas. */
  readonly role: "corps" | "arase" | "fixe";
  readonly porte: boolean;
  /** Hauteur de la géométrie (1 pour le pavé unité, la vraie hauteur pour un mur à UV en mètres). */
  readonly base: number;
  /** Mur : pièce de chaque côté (faces +Z / −Z du mur), pour ses finitions ; null = extérieur. */
  readonly faces?: { readonly plus: string | null; readonly moins: string | null };
}

interface NiveauScene {
  readonly info: NiveauMaquette;
  readonly groupe: THREE.Group;
  readonly parties: PartieMur[];
  readonly solides: THREE.Mesh[];
  readonly sols: { readonly mesh: THREE.Mesh; readonly piece: PieceMaquette }[];
}

interface ObjetMeuble {
  readonly racine: THREE.Group;
  /** Hauteur de l'objet à l'échelle 1, pour l'abaisser avec les murs coupés. */
  hauteur: number;
}

const HAUTEUR_COUPE_M = 1.05;
const PAS_M = 0.05;
const DALLE_M = 0.2;
const COULEUR_FOND = 0xe7e5ed;
const COULEUR_SELECTION = 0x5b3df5;

const unite = new THREE.BoxGeometry(1, 1, 1);

/** Pavé de maçonnerie aux vraies dimensions, UV en mètres sur chaque face (papiers peints, briques, faïence). */
const boitesMur = new Map<string, THREE.BoxGeometry>();
const boitesMurPartagees = new Set<THREE.BufferGeometry>();
function boiteMur(L: number, h: number, ep: number): THREE.BoxGeometry {
  const cle = `${L.toFixed(3)}|${h.toFixed(3)}|${ep.toFixed(3)}`;
  let g = boitesMur.get(cle);
  if (!g) {
    g = new THREE.BoxGeometry(L, h, ep);
    const uv = g.getAttribute("uv") as THREE.BufferAttribute;
    // 4 sommets par face, faces dans l'ordre +X, −X, +Y, −Y, +Z, −Z.
    const dims: [number, number][] = [[ep, h], [ep, h], [L, ep], [L, ep], [L, h], [L, h]];
    for (let i = 0; i < uv.count; i++) {
      const [du, dv] = dims[Math.floor(i / 4)];
      uv.setXY(i, uv.getX(i) * du, uv.getY(i) * dv);
    }
    uv.needsUpdate = true;
    boitesMur.set(cle, g);
    boitesMurPartagees.add(g);
  }
  return g;
}
const versScene = (x: number, y: number, alt = 0): THREE.Vector3 => new THREE.Vector3(x, alt, -y);
/** Les deux coins d'un cadre [xmin, ymin, xmax, ymax]. */
const paires = ([x0, y0, x1, y1]: readonly number[]): Pt[] => [[x0, y0], [x1, y1]];
const adoucir = (t: number): number => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

function typeSol(p: PieceMaquette): TypeSol {
  if (estExterieure(p)) return "platelage";
  if (/bain|douche|salle d.?eau|\bwc\b|toilette/i.test(`${p.fonction} ${p.titre}`)) return "faience";
  if (estHumide(p) || /s[ée]jour|salon|entr[ée]e|repas|d[ée]gagement|couloir/i.test(`${p.fonction} ${p.titre}`)) return "carrelage";
  return "parquet";
}

export class VisionneuseMaquette {
  readonly rappels: Rappels = {};
  private readonly hote: HTMLElement;
  private readonly opts: OptionsVisionneuse;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(36, 1, 0.1, 400);
  private readonly controls: OrbitControls;
  private readonly M: Materiaux;
  private composer: EffectComposer | null = null;
  /** Passe d'occlusion ambiante : coupée sur les grandes maquettes (occlusionAmbianteConseillee). */
  private gtao: GTAOPass | null = null;
  private haute = false;
  private readonly niveaux = new Map<number, NiveauScene>();
  private readonly groupeMeubles = new THREE.Group();
  private readonly objets = new Map<string, ObjetMeuble>();
  /** Vue BIM : meubles masqués (case « Avec meubles » décochée). Les éléments d'architecture, escaliers et ouvrages du jardin restent. */
  private meublesMasques = false;
  private meubles: MeublePlace[] = [];
  private catalogue = new Map<string, ArticleCatalogue>();
  private maquette: Maquette | null = null;
  private courant = 0;
  private facteur = 1;
  private cible = 1;
  /** Largeur (px) couverte à droite par le panneau latéral ouvert, et décalage de l'image appliqué (animé). */
  private couvertDroite = 0;
  private decalageVue = 0;
  /**
   * Feuille du bas (téléphone) : hauteur couverte en bas, en-tête couvrant le haut, et décalage vertical appliqué
   * (animé) — VISITE-MOBILE-1. L'en-tête ne compte qu'avec une feuille ouverte (cadrageZoneVisible).
   */
  private couvertBas = 0;
  private couvertHaut = 0;
  private decalageVueY = 0;
  /** Dernier cadrage d'ensemble : parcelle comprise ou non (recadrage par double-tap, feuille ouverte ou fermée). */
  private dernierTerrain = false;
  /** L'utilisateur a tourné ou zoomé depuis le dernier cadrage automatique (vue()) — VISITE-NUIT-1. */
  private manipulee = false;
  /** Recul fait à l'ouverture d'un panneau latéral, défait à sa fermeture (distanceApresPanneau) — VISITE-NUIT-1. */
  private reculPanneau: ReculPanneau | null = null;
  /** Double-tap : doigts posés sur la toile, appui en cours (un seul doigt) et dernier tap. */
  private readonly doigts = new Set<number>();
  private tapeAppui: Tape | null = null;
  private dernierTape: Tape | null = null;
  private edition = false;
  private selection: string | null = null;
  private readonly cadreSelection = new THREE.Box3Helper(new THREE.Box3(), COULEUR_SELECTION);
  private anim: { p0: THREE.Vector3; t0: THREE.Vector3; p1: THREE.Vector3; t1: THREE.Vector3; debut: number; duree: number } | null = null;
  private raf = 0;
  private readonly ro: ResizeObserver;
  private readonly glb = new Map<string, Promise<THREE.Object3D | null>>();
  private readonly rayon = new THREE.Raycaster();
  private glisse: { id: string; decalage: THREE.Vector3; bouge: boolean } | null = null;
  private appui: { x: number; y: number } | null = null;
  private detruite = false;

  constructor(hote: HTMLElement, opts: OptionsVisionneuse) {
    this.hote = hote;
    this.opts = opts;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, opts.mobile ? 1.5 : 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap; // filtrage doux (radius) ; PCFSoft est déprécié
    // GRANDES-MAQUETTES-1 : la carte d'ombres n'est recalculée que si un objet qui porte ombre a bougé (signatureOmbres) :
    // tourner autour de la maquette ne la change pas. Sur un grand plan, c'est plus de la moitié des appels de dessin.
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.92;
    const toile = this.renderer.domElement;
    toile.className = "m3d-toile";
    toile.setAttribute("aria-label", "Maquette 3D du logement. Glisser pour tourner, molette ou pincement pour zoomer.");
    toile.tabIndex = 0;
    hote.prepend(toile);
    this.M = creerMateriaux(this.renderer, opts.mobile);

    // Fond de studio : même teinte pour le ciel et le sol, le brouillard efface l'horizon.
    const fond = new THREE.Color(COULEUR_FOND);
    this.scene.background = fond;
    this.scene.fog = new THREE.Fog(fond, 40, 90);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    this.scene.environmentIntensity = 0.22;
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0xb8b0a4, 0.35));
    const soleil = new THREE.DirectionalLight(0xfff1de, 2.2);
    soleil.castShadow = true;
    const ombre = opts.mobile ? 2048 : 4096;
    soleil.shadow.mapSize.set(ombre, ombre);
    soleil.shadow.bias = -0.0003;
    soleil.shadow.normalBias = 0.02;
    soleil.shadow.radius = 4;
    this.scene.add(soleil, soleil.target);
    const appoint = new THREE.DirectionalLight(0xdfe6ff, 0.5);
    appoint.position.set(-8, 6, 6);
    this.scene.add(appoint);
    this.soleil = soleil;

    const sol = new THREE.Mesh(new THREE.CircleGeometry(120, 64), new THREE.MeshStandardMaterial({ color: COULEUR_FOND, roughness: 1, envMapIntensity: 0 }));
    sol.rotation.x = -Math.PI / 2;
    sol.position.y = -DALLE_M - 0.01;
    sol.receiveShadow = true;
    this.scene.add(sol);
    this.solStudio = sol;
    this.scene.add(this.groupeMeubles);
    this.cadreSelection.visible = false;
    this.scene.add(this.cadreSelection);

    // Écouteurs d'aménagement AVANT OrbitControls (phase de capture) : on peut ainsi lui retirer le geste.
    toile.addEventListener("pointerdown", this.surAppui, { capture: true });
    window.addEventListener("pointermove", this.surMouvement);
    window.addEventListener("pointerup", this.surRelache);
    window.addEventListener("pointercancel", this.surAnnulationPointeur);
    toile.addEventListener("keydown", this.surTouche);

    this.controls = new OrbitControls(this.camera, toile);
    this.controls.enableDamping = true;
    this.controls.minDistance = 2.5;
    this.controls.maxDistance = 80;
    this.controls.maxPolarAngle = Math.PI * 0.47;
    this.controls.autoRotate = true;
    this.controls.autoRotateSpeed = 0.5;
    // Au doigt (VISITE-MOBILE-1) : un doigt tourne autour, deux doigts zooment (pincement) et déplacent. La toile a
    // touch-action: none : la page ne défile pas pendant la manipulation.
    this.controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
    this.controls.addEventListener("start", () => {
      this.anim = null;
      this.manipulee = true;
      if (this.controls.autoRotate) {
        this.controls.autoRotate = false;
        this.rappels.vueLibre?.();
      }
    });

    try {
      const cible = new THREE.WebGLRenderTarget(1, 1, { samples: 4, type: THREE.HalfFloatType });
      const composer = new EffectComposer(this.renderer, cible);
      composer.addPass(new RenderPass(this.scene, this.camera));
      const gtao = new GTAOPass(this.scene, this.camera, 1, 1);
      gtao.updateGtaoMaterial({ radius: 0.35, distanceExponent: 1.5, thickness: 1, scale: 1.2, samples: 16, distanceFallOff: 1 });
      gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 16 });
      // Les vitrages (transparents) ne doivent pas alimenter l'occlusion : sinon taches noires.
      const g = gtao as unknown as { scene: THREE.Scene; _visibilityCache: Map<THREE.Object3D, boolean>; overrideVisibility: () => void };
      g.overrideVisibility = function () {
        const cache = this._visibilityCache;
        this.scene.traverse((o) => {
          cache.set(o, o.visible);
          const mat = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
          const transparent = Array.isArray(mat) ? mat.some((x) => x.transparent) : !!mat?.transparent;
          if ((o as THREE.Points).isPoints || (o as THREE.Line).isLine || transparent) o.visible = false;
        });
      };
      composer.addPass(gtao);
      this.gtao = gtao;
      composer.addPass(new OutputPass());
      this.composer = composer;
      this.haute = !opts.mobile;
    } catch {
      this.composer = null;
    }

    this.ro = new ResizeObserver(() => this.redimensionner());
    this.ro.observe(hote);
    this.redimensionner();
    this.raf = requestAnimationFrame(this.boucle);
  }

  private readonly soleil: THREE.DirectionalLight;
  /** Sol de studio : centré sous la maquette et agrandi pour un grand plan (cadrerSoleil). */
  private solStudio: THREE.Mesh | null = null;
  /** Signature des objets qui portent ombre à la dernière carte d'ombres calculée. */
  private sigOmbres = "";

  // ───────────── construction ─────────────

  charger(maquette: Maquette, catalogue: readonly ArticleCatalogue[], meubles: readonly MeublePlace[]): void {
    this.maquette = maquette;
    // Grande maquette (> 1 500 m² d'emprise ou > 60 pièces) : pas d'occlusion ambiante GTAO, trop coûteuse.
    if (this.gtao) this.gtao.enabled = occlusionAmbianteConseillee(maquette.pieces);
    this.catalogue = new Map(catalogue.map((a) => [a.id, a]));
    this.meubles = [];
    this.signatureTremies = "";
    for (const n of this.niveaux.values()) this.scene.remove(n.groupe);
    this.niveaux.clear();
    for (const info of maquette.niveaux) this.niveaux.set(info.niveau, this.construireNiveau(maquette, info));
    this.construireExterieur();
    this.cadrerSoleil();

    this.remplacerMeubles(meubles);
    // Départ au rez-de-chaussée, pas au sous-sol (VISITE-NUIT-1).
    this.courant = niveauRez(maquette.niveaux);
    this.afficherNiveaux();
    this.vue("ensemble", false);
  }

  /** Soleil et ombres cadrés sur l'emprise de toute la maquette (terrain compris). */
  private cadrerSoleil(): void {
    const maquette = this.maquette;
    if (!maquette) return;
    const [x0, y0, x1, y1] = this.exterieur.terrain !== "aucun" ? cadre(contourJardin(maquette, this.exterieur)) : cadreMaquette(maquette);
    const c = versScene((x0 + x1) / 2, (y0 + y1) / 2);
    const r = Math.max(6, Math.hypot(x1 - x0, y1 - y0) / 2 + 2);
    const haut = Math.max(...maquette.niveaux.map((n) => n.altitude_m + n.hauteur_m), 3);
    this.soleil.position.set(c.x + r * 0.7, haut + r * 1.4, c.z + r * 0.9);
    this.soleil.target.position.copy(c);
    Object.assign(this.soleil.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 0.5, far: haut + r * 4 });
    this.soleil.shadow.camera.updateProjectionMatrix();
    // Sol de studio sous toute la maquette (un plan de bureaux de 140 m dépassait le disque de 120 m centré sur l'origine).
    if (this.solStudio) {
      this.solStudio.position.x = c.x;
      this.solStudio.position.z = c.z;
      this.solStudio.scale.setScalar(Math.max(1, (r * 1.6) / 120));
    }
  }

  /**
   * Empreinte des objets visibles qui portent ombre (position, échelle, rotation, géométrie) et du soleil : la carte
   * d'ombres n'est recalculée que quand elle change (meuble déplacé, murs coupés, étage changé, maquette reconstruite).
   */
  private signatureOmbres(): string {
    this.scene.updateMatrixWorld();
    let n = 0;
    let h = 0;
    this.scene.traverseVisible((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || !mesh.castShadow) return;
      const e = mesh.matrixWorld.elements;
      n++;
      h += (e[12] * 1.31 + e[13] * 2.17 + e[14] * 3.07 + e[0] * 0.71 + e[5] * 0.53 + e[10] * 0.97 + e[2] * 0.37 + e[8] * 0.29 + e[4] * 0.43) * ((n % 97) + 1)
        + (mesh.geometry.id % 1009) * 0.001;
    });
    const s = this.soleil.position;
    return `${n}:${h}:${s.x}:${s.y}:${s.z}`;
  }

  // ───────────── extérieur : toiture, terrain ─────────────

  private exterieur: ReglagesExterieur = EXTERIEUR_DEFAUT;
  private readonly groupeToit = new THREE.Group();
  private terrain: THREE.Mesh | null = null;
  private toitDemande = false;
  private vueActive: VueMaquette | "piece" = "ensemble";

  /**
   * Altitude du dessus du terrain (et des articles de jardin) : sous le plancher du rez-de-chaussée — pas du sous-sol
   * (VISITE-NUIT-1 : avant, le jardin descendait au niveau −1 et le sous-sol sortait de terre).
   */
  private altitudeJardin(): number {
    const niveaux = this.maquette?.niveaux ?? [];
    const rez = niveaux.find((n) => n.niveau === niveauRez(niveaux));
    return (rez?.altitude_m ?? 0) - DALLE_M + 0.005;
  }

  /** Niveau du rez-de-chaussée (jardin, balcons posés au sol) : le plus bas des niveaux hors sol (niveauRez). */
  private niveauBas(): number {
    return niveauRez(this.maquette?.niveaux ?? []);
  }

  /**
   * Toit-terrasse au plus juste : une dalle gravillonnée par pièce du dernier niveau, un acrotère de 65 cm sur chaque mur
   * de façade de ce niveau. Faux si la maquette n'a pas de pièces au dernier niveau (on reprend alors le rectangle).
   */
  private toitTerrasseExact(m: Maquette): boolean {
    const haut = this.niveauHaut();
    const info = m.niveaux.find((n) => n.niveau === haut);
    const pieces = m.pieces.filter((p) => p.niveau === haut && !estExterieure(p) && p.polygone_m.length >= 3);
    if (!info || !pieces.length) return false;
    const alt = info.altitude_m + info.hauteur_m;
    for (const p of pieces) {
      const forme = new THREE.Shape(p.polygone_m.map(([x, y]) => new THREE.Vector2(x, y)));
      const geo = new THREE.ExtrudeGeometry(forme, { depth: 0.3, bevelEnabled: false });
      geo.rotateX(-Math.PI / 2);
      const dalle = new THREE.Mesh(geo, [this.M.exterieur("gravier"), this.M.dalle]);
      dalle.position.y = alt;
      dalle.castShadow = dalle.receiveShadow = true;
      dalle.userData.mz = { role: "toiture", niveau: haut, detail: "toit_terrasse", piece: p.id };
      this.groupeToit.add(dalle);
    }
    const [cx, cy] = centre(pieces.flatMap((p) => p.polygone_m));
    for (const w of (m.murs ?? []).filter((x) => x.niveau === haut && x.nature === "facade")) {
      const dx = w.b[0] - w.a[0];
      const dy = w.b[1] - w.a[1];
      const L = Math.hypot(dx, dy);
      if (L < 0.05) continue;
      // Normale tournée vers l'extérieur : le côté du mur sans pièce (juste aussi côté cour) ; à défaut, à l'opposé du
      // centre du niveau.
      const mx = (w.a[0] + w.b[0]) / 2;
      const my = (w.a[1] + w.b[1]) / 2;
      const sonde = normaleDehors(m, haut, w.a, w.b, w.epaisseur_m);
      let [nx, ny] = sonde ?? [-dy / L, dx / L];
      if (!sonde && nx * (mx - cx) + ny * (my - cy) < 0) { nx = -nx; ny = -ny; }
      const mat = this.matFacade(orientation(nx, ny));
      const a = new THREE.Mesh(new THREE.BoxGeometry(L + w.epaisseur_m, 0.65, w.epaisseur_m), [mat, mat, this.M.arase, this.M.arase, mat, mat]);
      a.position.set(mx, alt + 0.325, -my);
      a.rotation.y = Math.atan2(dy, dx);
      a.castShadow = a.receiveShadow = true;
      a.userData.mz = { role: "acrotere", face: orientation(nx, ny), niveau: haut };
      this.groupeToit.add(a);
    }
    return true;
  }

  private niveauHaut(): number {
    return Math.max(...(this.maquette?.niveaux ?? []).map((n) => n.niveau), 0);
  }

  private viderGroupe(g: THREE.Object3D): void {
    g.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh && mesh.geometry !== unite && !boitesMurPartagees.has(mesh.geometry)) mesh.geometry.dispose();
    });
  }

  private construireExterieur(): void {
    const m = this.maquette;
    this.scene.remove(this.groupeToit);
    this.viderGroupe(this.groupeToit);
    this.groupeToit.clear();
    if (this.terrain) {
      this.scene.remove(this.terrain);
      this.terrain.geometry.dispose();
      this.terrain = null;
    }
    if (!m) return;
    const R = this.exterieur;
    // Toit-terrasse : posé sur les pièces mêmes du dernier niveau (cours et patios restent ouverts), acrotère sur les
    // façades. Toits en pente : une toiture continue sur les ailes (plan en L, en T, en U : noues et arêtiers, NOUE-TOIT-1) ;
    // un seul rectangle pour une emprise rectangulaire.
    if (R.toit === "plat" && this.toitTerrasseExact(m)) { /* posé */ }
    else if (R.toit !== "aucun") for (const t of construireToits(cadresToit(m), R, this.M, (o) => this.matFacade(o))) this.groupeToit.add(t);
    // Parties basses non couvertes par l'étage du dessus (étage en retrait, R+1 sur une aile, attique) : toiture-terrasse
    // accessible au niveau du plancher du dessus, acrotère et garde-corps sur les bords extérieurs seulement ; appentis
    // adossé à l'étage quand le toit est en pente et la partie basse un simple rectangle peu profond (TOIT-NIVEAUX-1).
    // Avant : une dalle de gravier par pièce dont le CENTRE n'était sous aucune pièce du dessus — pièce à cheval
    // laissée nue, pas d'acrotère, dalle 5 cm au-dessus du plancher de l'étage.
    for (const t of construireToitsBas(toitsBas(m, R), R, this.M, (o) => this.matFacade(o), this.matMenuiserie())) this.groupeToit.add(t);
    this.scene.add(this.groupeToit);
    this.terrain = construireTerrain(contourJardin(m, R), R, this.M, this.altitudeJardin());
    if (this.terrain) this.terrain.userData.mz = { role: "terrain", detail: R.terrain };
    if (this.terrain) this.terrain.visible = this.courant >= 0; // masqué vu d'un sous-sol (afficherNiveaux)
    if (this.terrain) this.scene.add(this.terrain);
    this.dessinerParcelle();
    this.majToit();
  }

  /** Limites de la parcelle : bordure orange au sol et bornes aux sommets (repère, non exporté en .glb). */
  private readonly groupeParcelle = new THREE.Group();

  private dessinerParcelle(): void {
    this.scene.remove(this.groupeParcelle);
    this.viderGroupe(this.groupeParcelle);
    this.groupeParcelle.clear();
    const p = this.exterieur.parcelle;
    if (!p) return;
    const contour = contourPlace(p);
    const y = this.altitudeJardin() + 0.012;
    const bord = this.M.teinte("#e8892b", 0, 0.6);
    const borne = this.M.teinte("#f4f1ea", 0, 0.5);
    const tete = this.M.teinte("#c0392b", 0, 0.5);
    for (let i = 0; i < contour.length; i++) {
      const A = versScene(contour[i][0], contour[i][1]);
      const B = versScene(contour[(i + 1) % contour.length][0], contour[(i + 1) % contour.length][1]);
      const L = A.distanceTo(B);
      if (L < 0.05) continue;
      const m = new THREE.Mesh(unite, bord);
      m.scale.set(L, 0.03, 0.12);
      m.position.set((A.x + B.x) / 2, y, (A.z + B.z) / 2);
      m.rotation.y = -Math.atan2(B.z - A.z, B.x - A.x);
      this.groupeParcelle.add(m);
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.32, 10), borne);
      b.position.set(A.x, y + 0.16, A.z);
      b.castShadow = true;
      this.groupeParcelle.add(b);
      const t = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.05, 10), tete);
      t.position.set(A.x, y + 0.34, A.z);
      this.groupeParcelle.add(t);
    }
    this.scene.add(this.groupeParcelle);
  }

  /** Réglages de l'extérieur : façades, menuiseries, volets, garde-corps, toiture, terrain. Reconstruit la maquette. */
  setExterieur(r: ReglagesExterieur): void {
    this.exterieur = r;
    if (!this.maquette) return;
    this.reconstruireNiveaux();
    this.construireExterieur();
    this.cadrerSoleil();
    // Balcons, éléments d'architecture, garage et portail : redessinés (garde-corps, façades, menuiseries).
    for (const m of this.meubles) {
      const a = this.catalogue.get(m.catalogue);
      const o = this.objets.get(m.id);
      if (a && o && (estArchitecture(a) || estJardin(a))) {
        this.groupeMeubles.remove(o.racine);
        this.objets.delete(m.id);
      }
    }
    const sel = this.selection;
    this.remplacerMeubles(this.meubles);
    if (sel && this.objets.has(sel)) this.selectionner(sel);
  }

  /** Toiture affichée à la demande (vue d'ensemble, dernier niveau, murs entiers). */
  setToitVisible(actif: boolean): void {
    this.toitDemande = actif;
    if (actif && this.vueActive === "piece") this.vue("ensemble");
    // VISITE-NUIT-1 : en vue d'ensemble, un toit qui apparaît (bouton Toiture, panneau Extérieur) peut sortir de l'image
    // (cadrage fait sans lui, puis passage au dernier étage à distance gardée) : la caméra recule s'il ne tient pas, et
    // revient quand il disparaît.
    const avant = this.maquette && this.vueActive === "ensemble" ? this.cadrage(this.dernierTerrain) : null;
    this.majToit();
    const apres = avant ? this.cadrage(this.dernierTerrain) : null;
    if (avant && apres) this.ajusterDistance(avant.d, apres);
  }

  private majToit(): void {
    this.groupeToit.visible = this.toitDemande && this.courant === this.niveauHaut() && this.cible === 1 && this.vueActive === "ensemble";
  }

  private construireNiveau(m: Maquette, info: NiveauMaquette): NiveauScene {
    const groupe = new THREE.Group();
    groupe.position.y = info.altitude_m;
    groupe.userData.mz = { niveau: info.niveau };
    const niv: NiveauScene = { info, groupe, parties: [], solides: [], sols: [] };

    // Trémies : emprise des escaliers du niveau du dessous, découpée dans les sols et la dalle de ce niveau.
    const trous = this.tremies(info.niveau);
    const percer = (forme: THREE.Shape, poly: readonly Pt[]): void => {
      for (const t0 of trous) {
        // Escalier contre un mur : bord de la trémie sur le bord du sol → trémie resserrée d'1,5 cm pour être percée.
        const t = tremieDans(t0, poly);
        if (t) forme.holes.push(new THREE.Path(t.map(([x, y]) => new THREE.Vector2(x, y))));
      }
    };

    // Sols : une dalle extrudée par pièce, texture en mètres réels.
    for (const p of m.pieces.filter((q) => q.niveau === info.niveau)) {
      const forme = new THREE.Shape(p.polygone_m.map(([x, y]) => new THREE.Vector2(x, y)));
      percer(forme, p.polygone_m);
      const geo = new THREE.ExtrudeGeometry(forme, { depth: DALLE_M, bevelEnabled: false });
      geo.rotateX(-Math.PI / 2);
      geo.translate(0, -DALLE_M, 0);
      const dalle = new THREE.Mesh(geo, [this.matSol(p), this.M.dalle]);
      dalle.receiveShadow = true;
      dalle.castShadow = true;
      dalle.userData.piece = p.id;
      dalle.userData.mz = { role: "sol", niveau: info.niveau, piece: p.id, ...(estExterieure(p) ? { detail: "exterieur" } : {}) };
      groupe.add(dalle);
      niv.sols.push({ mesh: dalle, piece: p });
    }

    // Dalle du bâtiment (contour extérieur du plan) sous les sols des pièces : pas de vide sous les murs.
    for (const d of (m.dalles ?? []).filter((x) => x.niveau === info.niveau)) {
      const forme = new THREE.Shape(d.polygone_m.map(([x, y]) => new THREE.Vector2(x, y)));
      percer(forme, d.polygone_m);
      const geo = new THREE.ExtrudeGeometry(forme, { depth: DALLE_M, bevelEnabled: false });
      geo.rotateX(-Math.PI / 2);
      geo.translate(0, -DALLE_M - 0.004, 0);
      const dalle = new THREE.Mesh(geo, this.M.dalle);
      dalle.receiveShadow = dalle.castShadow = true;
      dalle.userData.mz = { role: "dalle", niveau: info.niveau };
      groupe.add(dalle);
    }

    // VISITE-NUIT-1 : une fenêtre de pièce de vie qui donne sur une terrasse basse devient une porte-fenêtre.
    for (const t of troncons(this.avecAccesTerrasses(m), info.niveau)) this.construireTroncon(niv, t);
    this.mzTroncon = null;

    for (const e of m.escaliers.filter((x) => x.niveau === info.niveau)) {
      const dessus = m.niveaux.find((n) => n.niveau === info.niveau + 1);
      const montee = (dessus ? dessus.altitude_m : info.altitude_m + info.hauteur_m + DALLE_M) - info.altitude_m;
      const depart = e.depart_m ?? 0;
      const arrivee = e.arrivee_m ?? montee;
      if (e.forme === "helicoidal" && e.centre_m && e.rayon_m) this.construireHelice(groupe, e.centre_m, e.rayon_m, e.marches, e.montee, depart, arrivee, e.polygone_m, e.rotation);
      else if (e.forme === "quart_tournant" && e.tournant) this.construireQuart(groupe, e.polygone_m, e.montee, e.tournant, e.largeur_m, arrivee - depart, depart, e.marches);
      else if (e.forme === "demi_tournant" && e.tournant && e.palier_m !== undefined) this.construireDemiDessine(groupe, e, arrivee - depart, depart);
      else if (e.forme === "demi_tournant" && e.tournant) this.construireDemi(groupe, e.polygone_m, e.montee, e.tournant, e.largeur_m, arrivee - depart, depart, e.marches);
      else this.construireEscalier(groupe, e.polygone_m, e.montee, arrivee - depart, depart, e.marches);
    }

    // Gaines d'ascenseur : parois béton sur la hauteur de l'étage (vide vertical), dalle percée.
    for (const g of (m.gaines ?? []).filter((x) => x.niveau === info.niveau)) this.construireGaine(niv, g.polygone_m, !!g.reservee);

    // Garde-corps autour des trémies de ce niveau (sauf du côté où l'on arrive de l'escalier).
    for (const t of trous.length ? this.tremiesDetail(info.niveau) : []) this.gardeCorpsTremie(groupe, info.niveau, t.poly, t.montee);

    this.scene.add(groupe);
    return niv;
  }

  private partie(
    niv: NiveauScene, mat: THREE.Material, L: number, y0: number, y1: number, ep: number, role: PartieMur["role"], porte = false, decalage = 0,
    o: { readonly z?: number; readonly uvMetres?: boolean } = {},
  ): THREE.Mesh {
    const h = Math.max(0.001, y1 - y0);
    // Maçonnerie : géométrie aux vraies dimensions (UV en mètres, pour les papiers et revêtements) et une matière par
    // face, pour peindre chaque côté du mur aux couleurs de la pièce qu'il borde (ou de la façade, côté dehors).
    const mur = mat === this.M.mur;
    const metres = mur || !!o.uvMetres;
    const faces = mur ? this.facesTroncon : undefined;
    const m = new THREE.Mesh(metres ? boiteMur(L, h, ep) : unite, mur && faces ? this.matsMur(faces) : mat);
    if (metres) m.scale.set(1, 1, 1);
    else m.scale.set(L, h, ep);
    m.position.set(decalage, (y0 + y1) / 2, o.z ?? 0);
    // Vitres, plinthes et arases (couvertes par l'ombre du mur) ne portent pas d'ombre : autant d'appels de dessin en moins.
    m.castShadow = mat !== this.M.vitre && mat !== this.M.plinthe && mat !== this.M.arase;
    m.receiveShadow = true;
    niv.parties.push({ m, y0, y1, role, porte, base: metres ? h : 1, ...(faces ? { faces } : {}) });
    if (this.mzTroncon) m.userData.mz = marqueTroncon(this.mzTroncon, this.natureMz(mat));
    return m;
  }

  /** Plafond peint (export .glb seulement). */
  private get matPlafond(): THREE.MeshStandardMaterial {
    const m = this.M.teinte("#f7f6f2", 0, 0.95);
    m.side = THREE.DoubleSide;
    m.userData.famille = "peinture";
    m.userData.teinte = "#f7f6f2";
    return m;
  }

  /** Export .glb : tronçon en cours de construction (rôle des morceaux posés par partie()). */
  private mzTroncon: (ContexteTroncon & { readonly menuis: THREE.Material }) | null = null;

  private natureMz(mat: THREE.Material): NatureMatiere {
    const M = this.M;
    return mat === M.vitre ? "vitre" : mat === M.arase ? "arase" : mat === M.plinthe ? "plinthe" : mat === M.chrome ? "chrome"
      : mat === M.mur ? "mur" : mat === this.mzTroncon?.menuis ? "menuiserie" : "autre";
  }

  private forceMz(r: RoleForce): void {
    if (this.mzTroncon) this.mzTroncon.force = r;
  }

  /** Côtés d'un tronçon en cours de construction (pièce de part et d'autre). */
  private facesTroncon: { plus: string | null; moins: string | null } | null = null;

  private matsMur(f: { plus: string | null; moins: string | null }): THREE.Material[] {
    const face = (id: string | null): THREE.Material => {
      if (id?.startsWith("ext:")) return this.matFacade(id.slice(4) as Orientation);
      const fin = id ? murParId(this.finitions[id]?.murs) : undefined;
      return fin ? this.M.murFinition(fin) : this.M.mur;
    };
    // Ordre des faces d'un pavé three.js : +X, −X, +Y, −Y, +Z, −Z. Les bouts d'un mur de façade se voient
    // dans les angles du bâtiment : ils prennent le revêtement de la façade.
    const ext = [f.plus, f.moins].find((x) => x?.startsWith("ext:")) ?? null;
    const bout = ext ? face(ext) : this.M.mur;
    return [bout, bout, this.M.mur, this.M.mur, face(f.plus), face(f.moins)];
  }

  private matFacade(o: Orientation): THREE.Material {
    return this.M.facade(facadeDe(this.exterieur, o));
  }

  private matMenuiserie(): THREE.Material {
    const m = menuiserieParId(this.exterieur.menuiserie);
    return this.M.teinte(m.teinte, m.metal, m.rugosite);
  }

  private matSol(p: PieceMaquette): THREE.Material {
    const fin = solParId(this.finitions[p.id]?.sol);
    return fin ? this.M.solFinition(fin) : this.M.sol(typeSol(p));
  }

  // ───────────── repère PMR ─────────────

  private cercles: { groupe: THREE.Group; niveau: number }[] = [];

  /** Cercles de 1,50 m posés au sol (vert : libre ; orange : pas de place). `null` : retirés. */
  setCerclesPMR(liste: readonly CerclePMR[] | null): void {
    for (const c of this.cercles) {
      this.scene.remove(c.groupe);
      c.groupe.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); }
      });
    }
    this.cercles = [];
    for (const c of liste ?? []) {
      const couleur = c.ok ? 0x16a34a : 0xea580c;
      const groupe = new THREE.Group();
      const alt = this.niveaux.get(c.niveau)?.info.altitude_m ?? 0;
      groupe.position.copy(versScene(c.x, c.y, alt + 0.012));
      groupe.rotation.x = -Math.PI / 2;
      const disque = new THREE.Mesh(new THREE.CircleGeometry(RAYON_PMR_M, 64), new THREE.MeshBasicMaterial({ color: couleur, transparent: true, opacity: 0.16, depthWrite: false }));
      const anneau = new THREE.Mesh(new THREE.RingGeometry(RAYON_PMR_M - 0.035, RAYON_PMR_M, 96), new THREE.MeshBasicMaterial({ color: couleur, transparent: true, opacity: 0.9, depthWrite: false }));
      // Croix de centre : on lit le diamètre d'un coup d'œil.
      const barre = (rot: number): THREE.Mesh => {
        const b = new THREE.Mesh(new THREE.PlaneGeometry(2 * RAYON_PMR_M - 0.08, 0.012), new THREE.MeshBasicMaterial({ color: couleur, transparent: true, opacity: 0.55, depthWrite: false }));
        b.rotation.z = rot;
        return b;
      };
      groupe.add(disque, anneau, barre(0), barre(Math.PI / 2));
      groupe.renderOrder = 2;
      groupe.visible = c.niveau === this.courant;
      this.scene.add(groupe);
      this.cercles.push({ groupe, niveau: c.niveau });
    }
  }

  // ───────────── finitions ─────────────

  private finitions: Finitions = {};
  private modeFinitions = false;

  /** Applique les sols et les murs choisis, pièce par pièce, sans reconstruire la maquette. */
  setFinitions(f: Finitions): void {
    this.finitions = f;
    for (const n of this.niveaux.values()) {
      for (const s of n.sols) s.mesh.material = [this.matSol(s.piece), this.M.dalle];
      for (const p of n.parties) if (p.faces) p.m.material = this.matsMur(p.faces);
    }
  }

  setModeFinitions(actif: boolean): void {
    this.modeFinitions = actif;
    if (actif) this.arreterRotation();
  }

  private pieceSousPointeur(e: PointerEvent): string | null {
    const n = this.niveaux.get(this.courant);
    if (!n) return null;
    this.rayon.setFromCamera(this.pointeur(e), this.camera);
    this.rayon.far = Infinity;
    const coup = this.rayon.intersectObjects(n.sols.map((s) => s.mesh), false)[0];
    return (coup?.object.userData.piece as string | undefined) ?? null;
  }

  private construireTroncon(niv: NiveauScene, t: Troncon): void {
    const A = versScene(t.a[0], t.a[1]);
    const B = versScene(t.b[0], t.b[1]);
    const L = A.distanceTo(B);
    if (L < 0.02) return;
    const g = new THREE.Group();
    g.position.set((A.x + B.x) / 2, 0, (A.z + B.z) / 2);
    g.rotation.y = -Math.atan2(B.z - A.z, B.x - A.x);
    niv.groupe.add(g);
    const H = niv.info.hauteur_m;
    const ep = t.epaisseur ?? (t.exterieur ? 0.22 : 0.11);
    const add = (m: THREE.Mesh): void => { g.add(m); };
    // Pièce de chaque côté : on regarde à 20 cm de chaque parement (face +Z puis −Z du mur, ramenées au plan).
    const phi = g.rotation.y;
    const nx = Math.sin(phi);
    const ny = -Math.cos(phi);
    const mx = (t.a[0] + t.b[0]) / 2;
    const my = (t.a[1] + t.b[1]) / 2;
    const d = ep / 2 + 0.2;
    const cote = (k: 1 | -1): string | null => {
      const p = this.maquette ? pieceSous(this.maquette, niv.info.niveau, mx + k * nx * d, my + k * ny * d) : null;
      if (p && !estExterieure(p)) return p.id;
      // Côté dehors d'un mur de façade : revêtement de la façade de même orientation.
      return t.exterieur ? `ext:${orientation(k * nx, k * ny)}` : null;
    };
    const plus = cote(1);
    const moins = cote(-1);
    // Deux côtés « dehors » (mur isolé) : pas de façade, simple maçonnerie.
    this.facesTroncon = plus?.startsWith("ext:") && moins?.startsWith("ext:") ? { plus: null, moins: null } : { plus, moins };
    /** Côté dehors : +1 (face +Z), −1 (face −Z) ou 0 (mur intérieur). */
    const dehors = this.facesTroncon.plus?.startsWith("ext:") ? 1 : this.facesTroncon.moins?.startsWith("ext:") ? -1 : 0;
    const R = this.exterieur;
    const menuis = this.matMenuiserie();
    const cotes = [this.facesTroncon.plus, this.facesTroncon.moins];
    this.mzTroncon = {
      niveau: niv.info.niveau, type: t.type, ep, menuis, force: null,
      face: (cotes.find((x) => x?.startsWith("ext:"))?.slice(4) as FaceExport | undefined) ?? null,
      pieces: cotes.filter((x): x is string => !!x && !x.startsWith("ext:")),
    };
    // Soubassement au rez-de-chaussée, pas au sous-sol enterré (VISITE-NUIT-1).
    const bas0 = niv.info.niveau === niveauRez(this.maquette?.niveaux ?? [niv.info]);
    const soub = bas0 && dehors ? facadeParId(R.soubassement) : undefined;
    /** Plaque de soubassement côté dehors, du bas de la dalle à `haut` (m). */
    const soubassement = (long: number, haut: number): void => {
      if (!soub) return;
      this.forceMz("soubassement");
      add(this.partie(niv, this.M.facade(soub), long, -DALLE_M, Math.min(haut, 0.5), 0.025, "fixe", false, 0, { z: dehors * (ep / 2 + 0.0125), uvMetres: true }));
      this.forceMz(null);
    };

    if (t.type === "garde_corps") {
      if (R.gardeCorps === "plein") {
        const mat = this.M.facade(facadeDe(R, "S"));
        add(this.partie(niv, mat, L, 0, 1.0, 0.16, "fixe", false, 0, { uvMetres: true }));
        add(this.partie(niv, this.M.arase, L + 0.01, 1.0, 1.04, 0.18, "fixe"));
        return;
      }
      if (R.gardeCorps === "barreaux") {
        add(this.partie(niv, menuis, L, 0.08, 0.12, 0.04, "fixe"));
        const n = Math.max(2, Math.round(L / 0.11));
        for (let i = 0; i <= n; i++) add(this.partie(niv, menuis, 0.02, 0.08, 1.0, 0.02, "fixe", false, -L / 2 + (i * L) / n));
      } else {
        add(this.partie(niv, this.M.vitre, L, 0, 1.0, 0.03, "fixe"));
      }
      add(this.partie(niv, menuis, L, 1.0, 1.05, 0.05, "fixe"));
      const n = Math.max(1, Math.round(L / 1.3));
      for (let i = 0; i <= n; i++) add(this.partie(niv, menuis, 0.04, 0, 1.0, 0.05, "fixe", false, -L / 2 + (i * L) / n));
      return;
    }
    if (t.type === "plein") {
      const corps = this.partie(niv, this.M.mur, L + ep, 0, H, ep, "corps");
      niv.solides.push(corps);
      add(corps);
      add(this.partie(niv, this.M.plinthe, L + ep, 0, 0.08, ep + 0.025, "fixe"));
      soubassement(L + ep, 0.5);
    } else if (t.type === "porte") {
      const hp = Math.min(H - 0.02, Math.max(1.9, t.hauteur ?? 2.1));
      if (H - hp > 0.02) {
        const linteau = this.partie(niv, this.M.mur, L, hp, H, ep, "corps", true);
        niv.solides.push(linteau);
        add(linteau);
      }
      if (dehors) {
        // Porte d'entrée (ou de service) : vantail plein, couleur des menuiseries, dormant et poignée.
        this.forceMz("porte_entree");
        add(this.partie(niv, menuis, L - 0.08, 0, hp - 0.04, 0.05, "corps", false, 0, { z: dehors * (ep / 2 - 0.06) }));
        add(this.partie(niv, menuis, L, hp - 0.05, hp, 0.08, "corps", false, 0, { z: dehors * (ep / 2 - 0.06) }));
        add(this.partie(niv, this.M.chrome, 0.03, 1.0, 1.25, 0.08, "fixe", false, L / 2 - 0.15, { z: dehors * (ep / 2 - 0.06) }));
        this.forceMz(null);
      } else if (this.facesTroncon.plus && this.facesTroncon.moins && L >= 0.6 && L <= 1.2) {
        // Porte intérieure : vantail ouvert à 90°, rabattu contre le mur côté +Z, charnière au bout gauche.
        const lv = L - 0.06;
        this.forceMz("porte_interieure");
        add(this.partie(niv, this.M.teinte("#f4f2ee", 0, 0.5), 0.04, 0, hp - 0.02, lv, "corps", false, -L / 2 + 0.05, { z: ep / 2 + lv / 2 }));
        add(this.partie(niv, this.M.chrome, 0.1, 1.0, 1.03, 0.03, "fixe", false, -L / 2 + 0.05, { z: ep / 2 + lv - 0.08 }));
        this.forceMz(null);
      }
    } else {
      // Porte-fenêtre (« baie ») : seuil éventuel (accès à une terrasse basse, au-dessus du dallage — VISITE-NUIT-1).
      const bas = t.type === "fenetre" ? Math.min(1.6, Math.max(0, t.allege ?? 0.9)) : Math.min(0.2, Math.max(0, t.allege ?? 0));
      const haut = Math.min(H - 0.05, t.hauteur !== undefined ? bas + t.hauteur : 2.15);
      if (bas > 0) {
        const allege = this.partie(niv, this.M.mur, L, 0, bas, ep, "corps");
        niv.solides.push(allege);
        add(allege);
      }
      if (bas > 0) soubassement(L, bas);
      add(this.partie(niv, this.M.vitre, L, bas, haut, 0.03, "corps"));
      add(this.partie(niv, menuis, L, bas, bas + 0.05, 0.06, "fixe"));
      add(this.partie(niv, menuis, L, haut - 0.05, haut, 0.06, "corps"));
      const n = Math.max(1, Math.round(L / 1.3));
      for (let i = 0; i <= n; i++) add(this.partie(niv, menuis, 0.04, bas, haut, 0.06, "corps", false, -L / 2 + (i * L) / n));
      if (dehors && R.volets !== "aucun") {
        const teinte = this.M.teinte(couleurVolets(R.couleurVolets), 0.05, 0.55);
        this.forceMz("volet");
        const z = dehors * (ep / 2 + 0.03);
        if (R.volets === "battants" && L <= 1.9) {
          // Volets battants ouverts, rabattus contre la façade de part et d'autre de la baie.
          const w = L / 2;
          for (const sx of [-1, 1]) {
            add(this.partie(niv, teinte, w, bas, haut, 0.035, "corps", false, sx * (L / 2 + w / 2 + 0.02), { z }));
            for (const yb of [bas + 0.25, haut - 0.3]) add(this.partie(niv, teinte, w - 0.04, yb, yb + 0.06, 0.05, "corps", false, sx * (L / 2 + w / 2 + 0.02), { z }));
          }
        } else {
          // Volet roulant : coffre sous le linteau, coulisses, tablier légèrement descendu.
          add(this.partie(niv, teinte, L + 0.06, haut - 0.02, Math.min(H, haut + 0.2), 0.1, "corps", false, 0, { z: dehors * (ep / 2 + 0.05) }));
          for (const sx of [-1, 1]) add(this.partie(niv, teinte, 0.04, bas, haut, 0.05, "corps", false, sx * (L / 2 - 0.02), { z }));
          add(this.partie(niv, teinte, L - 0.04, haut - 0.02 - (haut - bas) * 0.12, haut - 0.02, 0.02, "corps", false, 0, { z }));
        }
        this.forceMz(null);
      }
      if (H - haut > 0.02) {
        const linteau = this.partie(niv, this.M.mur, L, haut, H, ep, "corps");
        niv.solides.push(linteau);
        add(linteau);
      }
    }
    // Façade d'un niveau surmonté d'un autre : le mur monte jusque sous le plancher du dessus (pas de rainure
    // sombre entre les étages vus de dehors). Masqué quand ce niveau est affiché seul (murs à hauteur d'étage).
    const dessus = this.maquette?.niveaux.filter((n) => n.niveau > niv.info.niveau).sort((a, b) => a.niveau - b.niveau)[0];
    const vide = dessus ? dessus.altitude_m - niv.info.altitude_m - H : 0;
    const bandeau = dehors !== 0 && vide > 0.01;
    if (bandeau) add(this.partie(niv, this.M.mur, L + (t.type === "plein" ? ep : 0), H, H + vide, ep, "corps"));
    add(this.partie(niv, this.M.arase, L + (t.type === "plein" ? ep : 0) + 0.002, H, H + 0.025, bandeau ? ep - 0.006 : ep + 0.002, "arase", t.type === "porte"));
  }

  /** Vrai quand la toiture est affichée (les pastilles des pièces se cachent alors). */
  toitAffiche(): boolean {
    return this.groupeToit.visible && this.groupeToit.children.length > 0;
  }

  /** Escalier hélicoïdal : marches en éventail autour d'un fût, main courante en hélice. */
  private construireHelice(
    groupe: THREE.Group, c: Pt, rayon: number, marches: number | undefined, montee: Pt, depart: number, arrivee: number, poly: readonly Pt[] = [],
    rotation?: "trigo" | "horaire",
  ): void {
    const hauteur = arrivee - depart;
    const n = marches ?? Math.max(8, Math.round(hauteur / 0.18));
    // Pas angulaire : 16 marches par tour, au plus un tour pour la volée.
    const tour = Math.min(2 * Math.PI, n * ((2 * Math.PI) / 16));
    // Milieu angulaire de la volée : centre de son emprise vu du fût ; sens (trigo ou horaire) : celui qui donne
    // une première marche tangente à `montee`.
    const [px, py] = poly.length >= 3 ? centre(poly) : [c[0] + montee[0], c[1] + montee[1]];
    const milieu = Math.atan2(py - c[1], px - c[0]);
    const essai = (sens: 1 | -1): { a0: number; pas: number; score: number } => {
      const pas = (sens * tour) / Math.max(1, n);
      const a0 = milieu - ((n - 1) * pas) / 2;
      const t: Pt = [-Math.sin(a0) * sens, Math.cos(a0) * sens];
      return { a0, pas, score: t[0] * montee[0] + t[1] * montee[1] };
    };
    const trigo = essai(1);
    const horaire = essai(-1);
    const { a0, pas: pasAngle } = rotation ? (rotation === "trigo" ? trigo : horaire) : trigo.score >= horaire.score ? trigo : horaire;
    const fut = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, hauteur + 0.9, 12), this.M.noir);
    const p0 = versScene(c[0], c[1]);
    fut.position.set(p0.x, depart + (hauteur + 0.9) / 2, p0.z);
    fut.userData.mz = { role: "escalier", detail: "fut" };
    groupe.add(fut);
    const larg = 2 * rayon * Math.abs(Math.sin(pasAngle / 2)) * 1.08;
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i < n; i++) {
      const a = a0 + i * pasAngle;
      const h = depart + ((i + 1) * hauteur) / n;
      const mx = c[0] + Math.cos(a) * rayon * 0.52;
      const my = c[1] + Math.sin(a) * rayon * 0.52;
      const pm = versScene(mx, my);
      const marche = new THREE.Mesh(unite, this.M.marche);
      marche.scale.set(rayon - 0.05, 0.05, larg * 0.75);
      marche.position.set(pm.x, h - 0.025, pm.z);
      // Axe X local de la marche le long du rayon (plan : (cos a, sin a) → scène : (cos a, −sin a)).
      marche.rotation.y = a;
      marche.castShadow = marche.receiveShadow = true;
      marche.userData.mz = { role: "escalier", detail: "marche" };
      groupe.add(marche);
      const bord = versScene(c[0] + Math.cos(a) * (rayon - 0.04), c[1] + Math.sin(a) * (rayon - 0.04));
      pts.push(new THREE.Vector3(bord.x, h + 0.9, bord.z));
      if (i % 2 === 0) {
        const barreau = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.9, 6), this.M.noir);
        barreau.position.set(bord.x, h + 0.45, bord.z);
        barreau.userData.mz = { role: "garde_corps", detail: "escalier" };
        groupe.add(barreau);
      }
    }
    if (pts.length >= 2) {
      const main = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), pts.length * 4, 0.025, 6, false), this.M.noir);
      main.castShadow = true;
      main.userData.mz = { role: "garde_corps", detail: "main_courante" };
      groupe.add(main);
    }
  }

  /** Gaine d'ascenseur : parois béton de 15 cm à l'intérieur du contour, sur la hauteur de l'étage (coupées avec les murs). */
  private construireGaine(niv: NiveauScene, poly: readonly Pt[], reservee: boolean): void {
    const H = niv.info.hauteur_m;
    const mat = this.M.teinte(reservee ? "#d9d6cf" : "#bdbab3", 0, 0.9);
    for (let i = 0; i < poly.length; i++) {
      const A = versScene(poly[i][0], poly[i][1]);
      const B = versScene(poly[(i + 1) % poly.length][0], poly[(i + 1) % poly.length][1]);
      const L = A.distanceTo(B);
      if (L < 0.05) continue;
      const g = new THREE.Group();
      g.position.set((A.x + B.x) / 2, 0, (A.z + B.z) / 2);
      g.rotation.y = -Math.atan2(B.z - A.z, B.x - A.x);
      niv.groupe.add(g);
      const m = this.partie(niv, mat, L, 0, H, 0.15, "corps");
      m.userData.mz = { role: "autre", detail: reservee ? "gaine_reservee" : "gaine", niveau: niv.info.niveau };
      g.add(m);
    }
  }

  /** Garde-corps d'1 m autour d'une trémie, à 5 cm du bord ; le côté d'arrivée de l'escalier reste ouvert. */
  private gardeCorpsTremie(groupe: THREE.Group, niveau: number, poly: readonly Pt[], montee: Pt | null): void {
    const [cx, cy] = centre(poly);
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L < 0.2) continue;
      // Normale vers l'extérieur de la trémie.
      let nx = (b[1] - a[1]) / L;
      let ny = -(b[0] - a[0]) / L;
      const mx = (a[0] + b[0]) / 2;
      const my = (a[1] + b[1]) / 2;
      if ((mx - cx) * nx + (my - cy) * ny < 0) { nx = -nx; ny = -ny; }
      // Arrivée de l'escalier : le bord vers lequel il monte.
      if (montee && nx * montee[0] + ny * montee[1] > 0.7) continue;
      // Pas de garde-corps contre un mur (bord à moins de 15 cm d'un mur porteur ou cloison du niveau) : on garde simple.
      const A = versScene(a[0] + nx * 0.05, a[1] + ny * 0.05);
      const B = versScene(b[0] + nx * 0.05, b[1] + ny * 0.05);
      const g = new THREE.Group();
      g.position.set((A.x + B.x) / 2, 0, (A.z + B.z) / 2);
      g.rotation.y = -Math.atan2(B.z - A.z, B.x - A.x);
      const main = new THREE.Mesh(unite, this.M.noir);
      main.scale.set(L, 0.04, 0.05);
      main.position.y = 1.0;
      main.userData.mz = { role: "garde_corps", detail: "tremie", niveau };
      g.add(main);
      const n = Math.max(2, Math.ceil(L / 0.11));
      for (let k = 0; k <= n; k++) {
        const bar = new THREE.Mesh(unite, this.M.noir);
        bar.scale.set(0.018, 0.98, 0.018);
        bar.position.set(-L / 2 + (L * k) / n, 0.49, 0);
        bar.userData.mz = { role: "garde_corps", detail: "tremie", niveau };
        g.add(bar);
      }
      groupe.add(g);
    }
  }

  /**
   * Volée droite : marches dans le repère de la montée (u = montee, v = à sa gauche), sur l'étendue de l'emprise
   * projetée sur ces deux axes — une volée oblique sur le plan reste oblique. Montée alignée sur un axe : rendu inchangé.
   */
  private construireEscalier(groupe: THREE.Group, poly: readonly Pt[], montee: Pt, hauteur: number, base = 0, marches?: number): void {
    const l = Math.hypot(montee[0], montee[1]) || 1;
    const u: Pt = [montee[0] / l, montee[1] / l];
    const v: Pt = [-u[1], u[0]];
    const s = poly.map((p) => p[0] * u[0] + p[1] * u[1]);
    const q = poly.map((p) => p[0] * v[0] + p[1] * v[1]);
    const [s0, s1, q0, q1] = [Math.min(...s), Math.max(...s), Math.min(...q), Math.max(...q)];
    const n = marches ?? Math.max(3, Math.round(hauteur / 0.18));
    this.voleeDroite(groupe, u, s0, s1 - s0, (q0 + q1) / 2, q1 - q0, n, 0, n, hauteur, base);
  }

  /** Marches `k0`…`k0 + nb − 1` (sur `total`) d'une volée de l'axe u, de s0 sur `longueur`, centrée en q (axe gauche(u)). */
  private voleeDroite(groupe: THREE.Group, u: Pt, s0: number, longueur: number, qc: number, largeur: number, nb: number, k0: number, total: number, hauteur: number, base: number): void {
    const v: Pt = [-u[1], u[0]];
    const giron = longueur / Math.max(1, nb);
    const angle = Math.atan2(u[1], u[0]);
    for (let i = 0; i < nb; i++) {
      const h = ((k0 + i + 1) * hauteur) / total;
      const sc = s0 + (i + 0.5) * giron;
      this.blocMarche(groupe, [u[0] * sc + v[0] * qc, u[1] * sc + v[1] * qc], angle, giron, largeur, base + h);
    }
  }

  /** Une marche (dessus à `haut`) et son massif jusqu'au sol, axe X local selon `angle` (plan, sens trigo). */
  private blocMarche(groupe: THREE.Group, c: Pt, angle: number, selonAxe: number, travers: number, haut: number): void {
    const p = versScene(c[0], c[1]);
    const marche = new THREE.Mesh(unite, this.M.marche);
    marche.scale.set(selonAxe, 0.05, travers);
    marche.position.set(p.x, haut - 0.025, p.z);
    // Axe X local (plan : (cos a, sin a) → scène : (cos a, −sin a)) : rotation.y = a.
    marche.rotation.y = angle;
    marche.castShadow = marche.receiveShadow = true;
    marche.userData.mz = { role: "escalier", detail: "marche" };
    groupe.add(marche);
    const contre = new THREE.Mesh(unite, this.M.blanc);
    contre.scale.set(selonAxe, Math.max(0.001, haut - 0.05), travers * 0.98);
    contre.position.set(p.x, (haut - 0.05) / 2, p.z);
    contre.rotation.y = angle;
    contre.receiveShadow = true;
    contre.userData.mz = { role: "escalier", detail: "contremarche" };
    groupe.add(contre);
  }

  /**
   * Quart tournant (plan lu) : première volée selon la montée, le long du côté opposé au virage ; palier d'angle au bout ;
   * seconde volée vers le côté du virage. Emprise projetée sur (u, d) : u = montée, d = côté du virage.
   */
  private construireQuart(
    groupe: THREE.Group, poly: readonly Pt[], montee: Pt, tournant: "gauche" | "droite", largeurVolee: number | undefined,
    hauteur: number, base = 0, marches?: number,
  ): void {
    const l = Math.hypot(montee[0], montee[1]) || 1;
    const u: Pt = [montee[0] / l, montee[1] / l];
    const d: Pt = tournant === "droite" ? [u[1], -u[0]] : [-u[1], u[0]];
    const s = poly.map((p) => p[0] * u[0] + p[1] * u[1]);
    const q = poly.map((p) => p[0] * d[0] + p[1] * d[1]);
    const [s0, s1, q0, q1] = [Math.min(...s), Math.max(...s), Math.min(...q), Math.max(...q)];
    const L = s1 - s0;
    const W = q1 - q0;
    const w = Math.max(0.5, Math.min(largeurVolee ?? 1, L / 2, W / 2));
    const n = marches ?? Math.max(6, Math.round(hauteur / 0.18));
    // Marches réparties sur les deux volées au prorata de leur longueur ; le palier compte pour une marche.
    const l1 = L - w;
    const l2 = W - w;
    const n1 = Math.max(1, Math.min(n - 2, Math.round(((n - 1) * l1) / Math.max(0.01, l1 + l2))));
    const n2 = Math.max(1, n - 1 - n1);
    const total = n1 + 1 + n2;
    // Coordonnées (s, q) → plan.
    const vers = (sv: number, qv: number): Pt => [u[0] * sv + d[0] * qv, u[1] * sv + d[1] * qv];
    const angU = Math.atan2(u[1], u[0]);
    const angD = Math.atan2(d[1], d[0]);
    // Volée 1 : s ∈ [s0, s1 − w], q ∈ [q0, q0 + w].
    const g1 = l1 / n1;
    for (let i = 0; i < n1; i++) this.blocMarche(groupe, vers(s0 + (i + 0.5) * g1, q0 + w / 2), angU, g1, w, base + ((i + 1) * hauteur) / total);
    // Palier d'angle.
    this.blocMarche(groupe, vers(s1 - w / 2, q0 + w / 2), angU, w, w, base + ((n1 + 1) * hauteur) / total);
    // Volée 2 : q ∈ [q0 + w, q1], s ∈ [s1 − w, s1], montée selon d.
    const g2 = l2 / n2;
    for (let j = 0; j < n2; j++) this.blocMarche(groupe, vers(s1 - w / 2, q0 + w + (j + 0.5) * g2), angD, g2, w, base + ((n1 + 2 + j) * hauteur) / total);
  }

  /**
   * Demi-tournant (plan lu) : première volée selon la montée, du côté opposé au virage ; palier sur toute la largeur au
   * bout ; seconde volée en sens inverse, du côté du virage. Emprise projetée sur (u, d) : u = montée, d = côté du virage.
   * Le palier compte pour une marche ; la seconde volée garde le giron de la première (elle peut être plus courte).
   */
  /**
   * PLANS-CONFORMES-2 — demi-tournant dessiné par la proposition Mimmoza (palier_m donné) : marches et palier de
   * geometrieDemiTournant (modele.ts), la même géométrie que l'IFC et le contrôle PMR M10.
   */
  private construireDemiDessine(groupe: THREE.Group, e: Parameters<typeof geometrieDemiTournant>[0], hauteur: number, base: number): void {
    const g = geometrieDemiTournant(e, hauteur);
    const h = hauteur / g.contremarches;
    for (const b of [...g.blocs, g.blocPalier]) this.blocMarche(groupe, b.centre, Math.atan2(b.direction[1], b.direction[0]), b.giron, b.largeur, base + b.rang * h);
  }

  private construireDemi(
    groupe: THREE.Group, poly: readonly Pt[], montee: Pt, tournant: "gauche" | "droite", largeurVolee: number | undefined,
    hauteur: number, base = 0, marches?: number,
  ): void {
    const l = Math.hypot(montee[0], montee[1]) || 1;
    const u: Pt = [montee[0] / l, montee[1] / l];
    const d: Pt = tournant === "droite" ? [u[1], -u[0]] : [-u[1], u[0]];
    const s = poly.map((p) => p[0] * u[0] + p[1] * u[1]);
    const q = poly.map((p) => p[0] * d[0] + p[1] * d[1]);
    const [s0, s1, q0, q1] = [Math.min(...s), Math.max(...s), Math.min(...q), Math.max(...q)];
    const L = s1 - s0;
    const W = q1 - q0;
    const w = Math.max(0.5, Math.min(largeurVolee ?? 1, W / 2));
    // Profondeur du palier : la largeur des volées, sans dépasser le tiers de la longueur de la cage.
    const wp = Math.min(w, L / 3);
    const lv = L - wp;
    const n = marches ?? Math.max(6, Math.round(hauteur / 0.18));
    const n1 = Math.max(1, Math.round((n - 1) / 2));
    const n2 = Math.max(1, n - 1 - n1);
    const total = n1 + 1 + n2;
    const vers = (sv: number, qv: number): Pt => [u[0] * sv + d[0] * qv, u[1] * sv + d[1] * qv];
    const angU = Math.atan2(u[1], u[0]);
    const angR = Math.atan2(-u[1], -u[0]);
    // Volée 1 : s ∈ [s0, s0 + lv], q ∈ [q0, q0 + w].
    const g1 = lv / n1;
    for (let i = 0; i < n1; i++) this.blocMarche(groupe, vers(s0 + (i + 0.5) * g1, q0 + w / 2), angU, g1, w, base + ((i + 1) * hauteur) / total);
    // Palier : s ∈ [s1 − wp, s1], toute la largeur.
    this.blocMarche(groupe, vers(s1 - wp / 2, (q0 + q1) / 2), angU, wp, W, base + ((n1 + 1) * hauteur) / total);
    // Volée 2 : q ∈ [q1 − w, q1], du palier vers s0, même giron que la première (bornée à la cage).
    const g2 = Math.min(g1, lv / n2);
    for (let j = 0; j < n2; j++) this.blocMarche(groupe, vers(s1 - wp - (j + 0.5) * g2, q1 - w / 2), angR, g2, w, base + ((n1 + 2 + j) * hauteur) / total);
  }

  // ───────────── meubles ─────────────

  private estJardinMeuble(m: MeublePlace): boolean {
    const a = this.catalogue.get(m.catalogue);
    return !!a && estJardin(a);
  }

  /** Altitude de pose d'un meuble : plancher de son niveau, ou dessus du terrain pour le jardin. */
  private altitudePose(m: MeublePlace): number {
    return this.estJardinMeuble(m) ? this.altitudeJardin() : this.niveaux.get(m.niveau)?.info.altitude_m ?? 0;
  }

  private poserObjet(m: MeublePlace, o: ObjetMeuble): void {
    const alt = this.altitudePose(m);
    o.racine.position.copy(versScene(m.x, m.y, alt));
    o.racine.rotation.y = THREE.MathUtils.degToRad(m.rotation_deg);
    o.racine.visible = this.meubleVisible(m);
    this.appliquerCoupeMeuble(m, o);
  }

  /** Mobilier (pas un ouvrage) : masqué en vue BIM « sans meubles ». Escaliers, architecture et ouvrages du jardin restent. */
  private estMobilier(m: MeublePlace): boolean {
    const a = this.catalogue.get(m.catalogue);
    if (!a) return true;
    if (estEscalier(a) || estArchitecture(a)) return false;
    if (estJardin(a)) return a.forme === "voiture" || a.forme === "portique";
    return true;
  }

  private meubleVisible(m: MeublePlace): boolean {
    return m.niveau <= this.courant && !(this.meublesMasques && this.estMobilier(m));
  }

  /** Vue BIM : masque ou réaffiche le mobilier (case « Avec meubles »). */
  setMeublesMasques(masques: boolean): void {
    if (this.meublesMasques === masques) return;
    this.meublesMasques = masques;
    for (const m of this.meubles) {
      const o = this.objets.get(m.id);
      if (o) { o.racine.visible = this.meubleVisible(m); this.appliquerCoupeMeuble(m, o); }
    }
    if (this.selection && masques) {
      const m = this.meubles.find((x) => x.id === this.selection);
      if (m && this.estMobilier(m)) this.selectionner(null);
    }
  }

  private creerObjet(m: MeublePlace): ObjetMeuble | null {
    const article = this.catalogue.get(m.catalogue);
    if (!article) return null;
    const racine = new THREE.Group();
    racine.userData.meuble = m.id;
    racine.userData.mz = { ...roleArticle(article), niveau: m.niveau, catalogue: article.id, meuble: m.id };
    const montee = estEscalier(article) ? this.montee(m.niveau) : undefined;
    const apercu = construireMeuble(article, this.M, {
      ...(montee !== undefined ? { montee } : {}),
      ...(estArchitecture(article) || estJardin(article) ? this.optionsArchitecture(article, m.niveau) : {}),
    });
    racine.add(apercu);
    const o: ObjetMeuble = { racine, hauteur: montee ?? article.dimensions_m[2] };
    if (article.glb) {
      void this.chargerGlb(article.glb).then((modele) => {
        if (!modele || this.detruite || this.objets.get(m.id) !== o) return;
        racine.remove(apercu);
        const copie = modele.clone(true);
        racine.add(copie);
        o.hauteur = new THREE.Box3().setFromObject(copie).getSize(new THREE.Vector3()).y || o.hauteur;
        const courant = this.meubles.find((x) => x.id === m.id);
        if (courant) this.appliquerCoupeMeuble(courant, o);
      });
    }
    return o;
  }

  /** Architecture : garde-corps et couleurs de l'extérieur ; descente jusqu'au terrain au rez-de-chaussée. */
  private optionsArchitecture(article: ArticleCatalogue, niveau: number): OptionsMeuble {
    const info = this.maquette?.niveaux.find((n) => n.niveau === niveau);
    const socle = estArchitecture(article) && estAuSol(article) && niveau === this.niveauBas() ? Math.max(0, (info?.altitude_m ?? 0) - this.altitudeJardin()) : 0;
    return { socle, gardeCorps: this.exterieur.gardeCorps, matMenuiserie: this.matMenuiserie(), matPlein: this.M.facade(facadeDe(this.exterieur, "S")) };
  }

  private chargerGlb(nom: string): Promise<THREE.Object3D | null> {
    let p = this.glb.get(nom);
    if (!p) {
      p = new GLTFLoader().loadAsync(this.opts.urlFichier(nom)).then((gltf) => {
        const modele = gltf.scene;
        const boite = new THREE.Box3().setFromObject(modele);
        const taille = boite.getSize(new THREE.Vector3());
        // Modèles exportés en centimètres : ramenés en mètres.
        if (Math.max(taille.x, taille.y, taille.z) > 20) modele.scale.multiplyScalar(0.01);
        const b2 = new THREE.Box3().setFromObject(modele);
        const c = b2.getCenter(new THREE.Vector3());
        modele.position.sub(new THREE.Vector3(c.x, b2.min.y, c.z));
        const enveloppe = new THREE.Group();
        enveloppe.add(modele);
        enveloppe.traverse((o) => {
          if ((o as THREE.Mesh).isMesh) o.castShadow = o.receiveShadow = true;
        });
        return enveloppe as THREE.Object3D;
      }).catch((e: unknown) => {
        console.warn("[maquette 3D] modèle introuvable :", nom, e);
        return null;
      });
      this.glb.set(nom, p);
    }
    return p;
  }

  remplacerMeubles(liste: readonly MeublePlace[]): void {
    const ids = new Set(liste.map((m) => m.id));
    for (const [id, o] of this.objets) {
      if (!ids.has(id)) {
        this.groupeMeubles.remove(o.racine);
        this.objets.delete(id);
      }
    }
    const retenus: MeublePlace[] = [];
    for (const m of liste) {
      let o = this.objets.get(m.id);
      if (!o) {
        const cree = this.creerObjet(m);
        if (!cree) {
          console.warn("[maquette 3D] article inconnu du catalogue :", m.catalogue);
          continue;
        }
        o = cree;
        this.objets.set(m.id, o);
        this.groupeMeubles.add(o.racine);
      }
      this.poserObjet(m, o);
      retenus.push(m);
    }
    this.meubles = retenus;
    if (this.selection && !this.objets.has(this.selection)) this.selectionner(null);
    if (!this.glisse) this.majTremies();
  }

  // ───────────── escaliers et trémies ─────────────

  /** Hauteur à franchir depuis un niveau : jusqu'au plancher du niveau suivant (sinon hauteur + dalle). */
  private montee(niveau: number): number {
    const liste = this.maquette?.niveaux ?? [];
    const ici = liste.find((n) => n.niveau === niveau);
    const dessus = liste.filter((n) => n.niveau > niveau).sort((a, b) => a.niveau - b.niveau)[0];
    if (ici && dessus) return Math.max(1.5, dessus.altitude_m - ici.altitude_m);
    return (ici?.hauteur_m ?? 2.5) + DALLE_M + 0.05;
  }

  /** Emprises (plan) des escaliers qui arrivent à ce niveau : escaliers de la maquette et escaliers posés. */
  private tremies(niveau: number): Pt[][] {
    return this.tremiesDetail(niveau).map((t) => t.poly);
  }

  /**
   * Trémies d'un niveau, avec le sens de montée de l'escalier qui y arrive (null : gaine ou trou sans escalier connu).
   * Trous du modèle (dalles.trous_m du Studio) s'il y en a ; sinon emprise des escaliers du dessous qui montent
   * jusqu'à ce plancher (une volée qui s'arrête à un palier intermédiaire n'ouvre pas le plancher). Plus les gaines
   * d'ascenseur présentes à ce niveau et au niveau du dessous, et les escaliers posés depuis le catalogue.
   */
  private tremiesDetail(niveau: number): { poly: Pt[]; montee: Pt | null }[] {
    if (!this.maquette) return [];
    const mq = this.maquette;
    const dessous = mq.niveaux.filter((n) => n.niveau < niveau).sort((a, b) => b.niveau - a.niveau)[0];
    if (!dessous) return [];
    const ici = mq.niveaux.find((n) => n.niveau === niveau);
    const montee = (ici?.altitude_m ?? dessous.altitude_m + dessous.hauteur_m + DALLE_M) - dessous.altitude_m;
    const escaliersDessous = mq.escaliers.filter((e) => e.niveau === dessous.niveau && (e.arrivee_m === undefined || e.arrivee_m >= montee - 0.3));
    const explicites = (mq.dalles ?? []).filter((d) => d.niveau === niveau).flatMap((d) => d.trous_m ?? []);
    const out: { poly: Pt[]; montee: Pt | null }[] = explicites.length
      ? explicites.map((t) => {
        const [cx, cy] = centre(t);
        const e = escaliersDessous.find((x) => dansPolygone(cx, cy, x.polygone_m) || dansPolygone(...centre(x.polygone_m), t));
        return { poly: [...t], montee: e ? arriveeEscalier(e) : null };
      })
      : escaliersDessous.map((e) => ({ poly: [...e.polygone_m], montee: arriveeEscalier(e) }));
    for (const g of (mq.gaines ?? []).filter((x) => x.niveau === niveau)) {
      if ((mq.gaines ?? []).some((x) => x.niveau === dessous.niveau && Math.hypot(centre(x.polygone_m)[0] - centre(g.polygone_m)[0], centre(x.polygone_m)[1] - centre(g.polygone_m)[1]) < 0.3)) {
        out.push({ poly: [...g.polygone_m], montee: null });
      }
    }
    const trous = out;
    for (const m of this.meubles) {
      const a = this.catalogue.get(m.catalogue);
      if (!a || !estEscalier(a) || m.niveau !== dessous.niveau) continue;
      const [l, p] = a.dimensions_m;
      const r = THREE.MathUtils.degToRad(m.rotation_deg);
      const c = Math.cos(r);
      const s = Math.sin(r);
      // Repère local (x, z) → scène (x', z') → plan (x, y) = (m.x + x', m.y − z').
      // Montée de l'article : de la face (+Z local, départ) vers le dos (−Z) → en plan, direction (−s, c)… soit l'opposé de la face.
      const face: Pt = [s, -c];
      // Quart tournant : on arrive par le côté droit (+X local) ; droit : par le dos.
      const arrivee: Pt = a.forme === "escalier_quart" ? [c, s] : [-face[0], -face[1]];
      trous.push({
        poly: [[-l / 2, -p / 2], [l / 2, -p / 2], [l / 2, p / 2], [-l / 2, p / 2]].map(([x, z]) => [m.x + x * c + z * s, m.y - (-x * s + z * c)] as Pt),
        montee: arrivee,
      });
    }
    return trous;
  }

  private signatureTremies = "";

  /** Reconstruit les niveaux dont la trémie a changé (escalier ajouté, déplacé, pivoté ou retiré). */
  private majTremies(): void {
    if (!this.maquette) return;
    const sig = JSON.stringify(this.maquette.niveaux.map((n) => this.tremies(n.niveau)));
    if (sig === this.signatureTremies) return;
    const premiere = this.signatureTremies === "";
    this.signatureTremies = sig;
    if (premiere && !this.meubles.some((m) => { const a = this.catalogue.get(m.catalogue); return a && estEscalier(a); })) return;
    this.reconstruireNiveaux();
  }

  /** Maquette aux ouvertures effectives : accès aux terrasses basses (accesTerrasses), selon la toiture choisie. */
  private avecAccesTerrasses(m: Maquette): Maquette {
    const R = this.exterieur;
    const cle = `${R.toit}|${R.pente_deg}|${R.partiesBasses}`;
    if (this.accesCache?.m === m && this.accesCache.cle === cle) return this.accesCache.res;
    const { ouvertures, acces } = accesTerrasses(m, toitsBas(m, R));
    const res = acces.length ? { ...m, ouvertures } : m;
    this.accesCache = { m, cle, res };
    return res;
  }

  private accesCache: { m: Maquette; cle: string; res: Maquette } | null = null;

  private reconstruireNiveaux(): void {
    if (!this.maquette) return;
    for (const info of this.maquette.niveaux) {
      const ancien = this.niveaux.get(info.niveau);
      if (ancien) {
        this.scene.remove(ancien.groupe);
        this.viderGroupe(ancien.groupe);
      }
      this.niveaux.set(info.niveau, this.construireNiveau(this.maquette, info));
    }
    this.afficherNiveaux();
  }

  getMeubles(): readonly MeublePlace[] {
    return this.meubles;
  }

  /**
   * Ajoute un article sur le niveau affiché, à la première place libre autour du point
   * demandé (par défaut le centre de la vue), le sélectionne et renvoie la nouvelle liste.
   */
  ajouterArticle(article: ArticleCatalogue, x?: number, y?: number): readonly MeublePlace[] {
    if (estJardin(article) && this.maquette) return this.ajouterAuJardin(article, x, y);
    if (estArchitecture(article) && this.maquette) return this.ajouterArchitecture(article, x, y);
    const t = this.controls.target;
    const [l, p, h] = article.dimensions_m;
    const occupees = this.meubles
      .filter((m) => m.niveau === this.courant)
      .flatMap((m) => {
        const a = this.catalogue.get(m.catalogue);
        return a && a.dimensions_m[2] > 0.05 ? [emprise(m.x, m.y, a.dimensions_m[0], a.dimensions_m[1], m.rotation_deg)] : [];
      });
    const [px, py] = this.maquette && h > 0.05
      ? emplacementLibre(this.maquette.pieces, this.courant, occupees, l, p, x ?? t.x, y ?? -t.z)
      : [x ?? t.x, y ?? -t.z];
    const m: MeublePlace = {
      id: nouvelIdMeuble(), catalogue: article.id, niveau: this.courant,
      x: arrondi(px, PAS_M), y: arrondi(py, PAS_M), rotation_deg: 0,
    };
    if (!this.catalogue.has(article.id)) this.catalogue.set(article.id, article);
    this.remplacerMeubles([...this.meubles, m]);
    this.selectionner(m.id);
    return this.meubles;
  }

  /** Élément d'architecture : contre la façade la plus proche du centre de la vue (balcon : à l'étage). */
  private ajouterArchitecture(article: ArticleCatalogue, x?: number, y?: number): readonly MeublePlace[] {
    const m0 = this.maquette;
    if (!m0) return this.meubles;
    let niveau = this.courant;
    if (article.forme === "balcon" && niveau === this.niveauBas()) {
      const dessus = m0.niveaux.filter((n) => n.niveau > niveau).sort((a, b) => a.niveau - b.niveau)[0];
      if (dessus) niveau = dessus.niveau;
    }
    // Sans point donné : la façade tournée vers la caméra (celle qu'on regarde).
    const cam = this.camera.position;
    const t = this.controls.target;
    const px = x ?? t.x + (cam.x - t.x) * 3;
    const py = y ?? -(t.z + (cam.z - t.z) * 3);
    const prefere = article.forme === "balcon" || article.forme === "brise_soleil" ? ["baie", "fenetre"]
      : article.forme === "auvent" || article.forme === "marquise" || article.forme === "perron" ? ["porte"] : [];
    const pose = adosser(m0, niveau, px, py, article.dimensions_m[1], prefere);
    if (!pose) return this.meubles;
    const nv: MeublePlace = { id: nouvelIdMeuble(), catalogue: article.id, niveau, x: pose.x, y: pose.y, rotation_deg: pose.rotation_deg };
    if (!this.catalogue.has(article.id)) this.catalogue.set(article.id, article);
    if (this.courant !== niveau) this.setNiveau(niveau);
    this.remplacerMeubles([...this.meubles, nv]);
    this.selectionner(nv.id);
    return this.meubles;
  }

  /** Article de jardin : au rez-de-chaussée, hors du bâtiment, sur le terrain (par défaut côté sud). */
  private ajouterAuJardin(article: ArticleCatalogue, x?: number, y?: number): readonly MeublePlace[] {
    const m0 = this.maquette;
    if (!m0) return this.meubles;
    const [l, p] = article.dimensions_m;
    const zone = contourJardin(m0, { ...this.exterieur, jardin_m: Math.max(this.exterieur.jardin_m, 3) });
    const occupes = this.meubles.filter((m) => this.estJardinMeuble(m)).map((m) => {
      const a = this.catalogue.get(m.catalogue);
      const e = emprise(m.x, m.y, a?.dimensions_m[0] ?? 1, a?.dimensions_m[1] ?? 1, m.rotation_deg);
      return { x0: e.x - e.hx, x1: e.x + e.hx, y0: e.y - e.hy, y1: e.y + e.hy };
    });
    const [bx0, by0, bx1] = cadreMaquette(m0);
    const pos = emplacementJardin(m0, zone, occupes, l, p, x ?? (bx0 + bx1) / 2, y ?? by0 - p / 2 - 1) ?? [x ?? (bx0 + bx1) / 2, y ?? by0 - p / 2 - 1];
    const nv: MeublePlace = {
      id: nouvelIdMeuble(), catalogue: article.id, niveau: this.niveauBas(),
      x: arrondi(pos[0], PAS_M), y: arrondi(pos[1], PAS_M), rotation_deg: 0,
    };
    if (!this.catalogue.has(article.id)) this.catalogue.set(article.id, article);
    if (this.courant !== nv.niveau) this.setNiveau(nv.niveau);
    this.remplacerMeubles([...this.meubles, nv]);
    this.selectionner(nv.id);
    return this.meubles;
  }

  /** Modifie le meuble sélectionné : rotation relative, suppression ou duplication. */
  agirSurSelection(action: "pivoter" | "pivoter-fin" | "supprimer" | "dupliquer", degres = 90): readonly MeublePlace[] {
    const id = this.selection;
    if (!id) return this.meubles;
    const m = this.meubles.find((x) => x.id === id);
    if (!m) return this.meubles;
    if (action === "supprimer") {
      this.remplacerMeubles(this.meubles.filter((x) => x.id !== id));
      this.selectionner(null);
    } else if (action === "dupliquer") {
      const copie: MeublePlace = { ...m, id: nouvelIdMeuble(), x: arrondi(m.x + 0.3, PAS_M), y: arrondi(m.y - 0.3, PAS_M) };
      this.remplacerMeubles([...this.meubles, copie]);
      this.selectionner(copie.id);
    } else {
      const pas = action === "pivoter" ? degres : 15;
      this.remplacerMeubles(this.meubles.map((x) => (x.id === id ? { ...x, rotation_deg: normaliserAngle(x.rotation_deg + pas) } : x)));
    }
    return this.meubles;
  }

  selectionner(id: string | null): void {
    this.selection = id;
    this.cadreSelection.visible = !!id;
    this.rappels.selection?.(id);
  }

  /** Vue BIM (src/spaces/visite/bim) : lecture seule de la scène, de la caméra et de la toile. */
  getScene(): THREE.Scene { return this.scene; }
  getCamera(): THREE.Camera { return this.camera; }
  getToile(): HTMLCanvasElement { return this.renderer.domElement; }

  getSelection(): string | null {
    return this.selection;
  }

  setEdition(actif: boolean): void {
    this.edition = actif;
    if (actif) this.arreterRotation();
    if (!actif) this.selectionner(null);
    this.renderer.domElement.classList.toggle("m3d-edition", actif);
  }

  // ───────────── niveaux, coupe, vues ─────────────

  setNiveau(n: number): void {
    if (!this.niveaux.has(n)) return;
    const ancien = this.niveaux.get(this.courant)?.info.altitude_m ?? 0;
    this.courant = n;
    this.afficherNiveaux();
    if (this.selection && this.meubles.find((m) => m.id === this.selection)?.niveau !== n) this.selectionner(null);
    // On garde l'angle de vue et on monte (ou descend) la caméra avec le niveau.
    const dy = (this.niveaux.get(n)?.info.altitude_m ?? 0) - ancien;
    const [x0, y0, x1, y1] = this.maquette ? cadreMaquette(this.maquette, n) : [0, 0, 0, 0];
    const cible = versScene((x0 + x1) / 2, (y0 + y1) / 2, (this.niveaux.get(n)?.info.altitude_m ?? 0) + 0.3);
    this.voler(this.camera.position.clone().add(new THREE.Vector3(cible.x - this.controls.target.x, dy, cible.z - this.controls.target.z)), cible, 900);
    // VISITE-NUIT-1 : en vue d'ensemble, un niveau qui ne tient pas à la distance gardée (étage avec le rez-de-chaussée
    // dessous, sous-sol plus grand que la maison) fait reculer la caméra — jamais avancer, rien après un zoom.
    if (this.vueActive !== "piece") {
      const c = this.cadrage(this.dernierTerrain);
      if (c) this.ajusterDistance(c.d, c, false);
    }
  }

  getNiveau(): number {
    return this.courant;
  }

  private afficherNiveaux(): void {
    // VISITE-NUIT-1 : vu d'un niveau hors sol, les sous-sols (sous le terrain) sont masqués ; vu d'un sous-sol, le terrain
    // et la parcelle, qui le recouvriraient, le sont.
    for (const [num, n] of this.niveaux) n.groupe.visible = num <= this.courant && (this.courant < 0 || num >= 0);
    const sousSol = this.courant < 0;
    if (this.terrain) this.terrain.visible = !sousSol;
    this.groupeParcelle.visible = !sousSol;
    // Fond du studio : descendu sous le sous-sol affiché (sinon il le recouvre).
    if (this.solStudio) {
      const alts = [...this.niveaux.values()].filter((n) => n.info.niveau <= this.courant).map((n) => n.info.altitude_m);
      this.solStudio.position.y = (sousSol && alts.length ? Math.min(0, ...alts) : 0) - DALLE_M - 0.01;
    }
    for (const c of this.cercles) c.groupe.visible = c.niveau === this.courant;
    for (const m of this.meubles) {
      const o = this.objets.get(m.id);
      if (o) o.racine.visible = this.meubleVisible(m);
    }
    this.appliquerCoupe();
    this.majToit();
  }

  setCoupe(actif: boolean): void {
    this.cible = actif ? 0 : 1; // 0 : murs à HAUTEUR_COUPE_M, 1 : pleine hauteur
    this.majToit();
  }

  private limite(n: NiveauScene, f: number): number {
    const H = n.info.hauteur_m;
    const bas = Math.min(HAUTEUR_COUPE_M, H);
    return bas + (H - bas) * f;
  }

  private appliquerCoupe(): void {
    for (const [num, n] of this.niveaux) {
      // Seul le niveau affiché est coupé : ceux du dessous restent entiers sous leur plancher (façade comprise).
      const lim = num === this.courant ? this.limite(n, this.facteur) : Number.POSITIVE_INFINITY;
      for (const p of n.parties) {
        if (p.role === "fixe") continue;
        if (p.role === "arase") {
          p.m.visible = !(p.porte && lim < 2.1);
          p.m.position.y = Math.min(p.y0, lim) + (p.y1 - p.y0) / 2;
          continue;
        }
        const h = Math.min(p.y1, lim) - p.y0;
        p.m.visible = h > 0.01;
        if (h > 0.01) {
          p.m.scale.y = h / p.base;
          p.m.position.y = p.y0 + h / 2;
        }
      }
    }
    for (const m of this.meubles) {
      const o = this.objets.get(m.id);
      if (o) this.appliquerCoupeMeuble(m, o);
    }
  }

  private appliquerCoupeMeuble(m: MeublePlace, o: ObjetMeuble): void {
    if (this.estJardinMeuble(m)) {
      o.racine.scale.y = 1; // les arbres ne sont pas coupés avec les murs
      return;
    }
    const art = this.catalogue.get(m.catalogue);
    if (art && estArchitecture(art)) {
      // Pas d'écrasement : auvents, marquises et brise-soleil disparaissent quand on coupe les murs de leur niveau.
      o.racine.scale.y = 1;
      const haut = art.forme === "auvent" || art.forme === "marquise" || art.forme === "brise_soleil";
      o.racine.visible = m.niveau <= this.courant && !(haut && m.niveau === this.courant && this.facteur < 0.98);
      return;
    }
    const n = this.niveaux.get(m.niveau);
    const lim = n && m.niveau === this.courant ? this.limite(n, this.facteur) : Infinity;
    o.racine.scale.y = o.hauteur > lim ? Math.max(0.05, lim / o.hauteur) : 1;
  }

  setRotationAuto(actif: boolean): void {
    this.controls.autoRotate = actif;
  }

  private arreterRotation(): void {
    if (this.controls.autoRotate) {
      this.controls.autoRotate = false;
      this.rappels.vueLibre?.();
    }
  }

  setHauteQualite(actif: boolean): void {
    this.haute = actif && !!this.composer;
  }

  hauteQualiteDisponible(): boolean {
    return !!this.composer;
  }

  /**
   * Vue d'ensemble ou plan. `terrain` (11/12/2026) : cadre toute la parcelle (ou le jardin) avec le bâtiment, après le
   * choix ou la pose sur la parcelle. Le recul maximal suit la distance de cadrage (grandes emprises, grandes parcelles).
   */
  vue(v: VueMaquette, anime = true, terrain = false): void {
    if (!this.maquette) return;
    const plan = v === "plan";
    this.vueActive = v;
    this.dernierTerrain = terrain;
    this.manipulee = false;
    this.reculPanneau = null;
    this.majToit();
    this.controls.enableRotate = !plan;
    this.controls.maxPolarAngle = plan ? 0.001 : Math.PI * 0.47;
    const cadrage = this.cadrage(terrain);
    if (!cadrage) return;
    const { c, d, alt } = cadrage;
    const [dx, dy, dz] = DIRECTION_VUE_ENSEMBLE;
    const pos = plan
      ? new THREE.Vector3(c.x, alt + d, c.z + 0.001)
      : new THREE.Vector3(c.x + d * dx, alt + d * dy, c.z + d * dz);
    if (plan) this.arreterRotation();
    // Le brouillard n'efface que l'horizon, jamais la maquette (caméra plus loin sur téléphone).
    const brume = this.scene.fog as THREE.Fog;
    brume.near = Math.max(40, d * 1.6);
    brume.far = brume.near + 60;
    if (anime) this.voler(pos, c);
    else {
      this.camera.position.copy(pos);
      this.controls.target.copy(c);
      this.controls.update();
    }
  }

  /**
   * Cible et distance du cadrage d'ensemble, sur la zone VISIBLE : à gauche du panneau latéral (VISITE-RESTES-1), ou
   * entre l'en-tête et la feuille du bas sur téléphone (VISITE-MOBILE-1). Met à jour le recul maximal et la portée.
   */
  private cadrage(terrain: boolean): { c: THREE.Vector3; d: number; alt: number } | null {
    if (!this.maquette) return null;
    const alt = this.niveaux.get(this.courant)?.info.altitude_m ?? 0;
    // VISITE-NUIT-1 : avec les niveaux du dessous encore affichés (terrasse du rez-de-chaussée sous un étage).
    const [x0, y0, x1, y1] = cadre([
      ...paires(zoneCadree(this.maquette, this.exterieur, this.courant, terrain)),
      ...paires(cadreNiveauxVisibles(this.maquette, this.courant)),
    ]);
    const c = versScene((x0 + x1) / 2, (y0 + y1) / 2, alt);
    const zone = this.zoneVisible();
    // VISITE-NUIT-1 : la hauteur visible (toit compris, niveaux du dessous) compte aussi, pas seulement l'emprise au sol.
    const { haut, bas } = this.hauteursVisibles(alt);
    const fov = champVisibleDeg(this.camera.fov, zone.part_hauteur);
    const [cx, cy] = [(x0 + x1) / 2, (y0 + y1) / 2];
    const volume = { emprise: [x0 - cx, y0 - cy, x1 - cx, y1 - cy] as const, haut_m: haut, bas_m: bas };
    const r = rayonCadrage(Math.max(4, Math.hypot(x1 - x0, y1 - y0) / 2), volume, fov, zone.aspect, this.vueActive === "plan" ? "plan" : DIRECTION_VUE_ENSEMBLE);
    const d = distanceCadrage(r, fov, zone.aspect);
    // Grand plan (140 m de long) : recul maximal et portée de la caméra suivent la taille de ce qu'on cadre.
    this.controls.maxDistance = reculMaximal(d);
    const loin = Math.max(400, d * 4);
    if (this.camera.far !== loin) {
      this.camera.far = loin;
      this.camera.updateProjectionMatrix();
    }
    return { c, d, alt };
  }

  /**
   * Hauteurs visibles autour de la cible (altitude `alt` du niveau affiché) : au-dessus, haut des murs du niveau ou, toit
   * affiché, faîtage ; au-dessous, niveaux inférieurs affichés — sans les sous-sols quand on regarde un niveau hors sol
   * (ils sont sous le terrain).
   */
  private hauteursVisibles(alt: number): { haut: number; bas: number } {
    const info = this.niveaux.get(this.courant)?.info;
    let haut = info ? info.hauteur_m : 0;
    if (this.groupeToit.visible && this.groupeToit.children.length) {
      const b = new THREE.Box3().setFromObject(this.groupeToit);
      if (!b.isEmpty()) haut = Math.max(haut, b.max.y - alt);
    }
    const alts = [...this.niveaux.values()]
      .filter((n) => n.info.niveau <= this.courant && (this.courant < 0 || n.info.niveau >= 0))
      .map((n) => n.info.altitude_m);
    const bas = alts.length ? Math.max(0, alt - Math.min(...alts)) : 0;
    return { haut, bas };
  }

  private zoneVisible(): ReturnType<typeof cadrageZoneVisible> {
    return cadrageZoneVisible(this.hote.clientWidth, this.hote.clientHeight, this.couvertDroite, this.couvertBas, this.couvertHaut);
  }

  /** Approche de la pièce : la caméra se place au-dessus, un peu en retrait vers l'extérieur du logement. */
  allerPiece(p: PieceMaquette): void {
    if (!this.maquette) return;
    if (p.niveau !== this.courant) {
      this.courant = p.niveau;
      this.afficherNiveaux();
    }
    this.controls.enableRotate = true;
    this.controls.maxPolarAngle = Math.PI * 0.47;
    this.vueActive = "piece";
    this.majToit();
    const alt = this.niveaux.get(p.niveau)?.info.altitude_m ?? 0;
    const [cx, cy] = centre(p.polygone_m);
    const [x0, y0, x1, y1] = cadreMaquette(this.maquette, p.niveau);
    const ext = new THREE.Vector3(cx - (x0 + x1) / 2, 0, -(cy - (y0 + y1) / 2));
    if (ext.lengthSq() < 0.01) ext.set(0.3, 0, 1);
    ext.normalize();
    const d = Math.max(4.6, Math.sqrt(p.surface_m2) * 1.6);
    const cible = versScene(cx, cy, alt + 0.4);
    this.arreterRotation();
    this.voler(cible.clone().add(ext.multiplyScalar(d * 0.55)).add(new THREE.Vector3(0, d, d * 0.35)), cible);
  }

  /**
   * Panneau latéral ouvert à droite (px couverts, mesurés dans le DOM ; 0 = aucun) : l'image est décalée pour que la
   * cible de la caméra (maison, parcelle) soit au centre de la zone libre. Le décalage glisse en douceur (boucle).
   */
  setCouvertDroite(px: number): void {
    const droite = Number.isFinite(px) ? Math.max(0, px) : 0;
    // Avant le chargement (premier cadrage) : décalage posé d'emblée, sans glissement.
    if (!this.maquette) {
      this.couvertDroite = droite;
      this.poserDecalage();
      return;
    }
    // VISITE-NUIT-1 : en vue d'ensemble ou plan, la caméra recule si la maison ne tient plus à gauche du panneau
    // (tablette), en gardant l'angle choisi ; à la fermeture, ce recul est défait. Maison qui tient déjà : rien ne bouge.
    const recadrer = Math.abs(droite - this.couvertDroite) >= 40 && this.vueActive !== "piece";
    const avant = recadrer ? this.cadrage(this.dernierTerrain) : null;
    this.couvertDroite = droite;
    if (!avant) return;
    const apres = this.cadrage(this.dernierTerrain);
    if (apres) this.ajusterDistance(avant.d, apres);
  }

  /**
   * Cadrage passé de la distance `avant` à `apres` (zone visible ou contenu changés) : recul si la maison ne tient plus,
   * retour à la disparition de la cause (distanceApresPanneau), en gardant l'angle de l'utilisateur. La cible passe au
   * centre du cadrage (celui pour lequel la distance est calculée), sauf si l'utilisateur a déplacé la vue.
   */
  private ajusterDistance(avant: number, cadrage: { c: THREE.Vector3; d: number }, memoriser = true): void {
    const apres = cadrage.d;
    // Vol en cours (bouton qui change de niveau ou recadre en ouvrant le panneau) : c'est sa destination qui est ajustée.
    const p = this.anim ? this.anim.p1 : this.camera.position;
    const t = this.anim ? this.anim.t1 : this.controls.target;
    const dir = p.clone().sub(t);
    const dist = dir.length();
    if (dist < 1e-3) return;
    const r = distanceApresPanneau({ distance: dist, avant, apres, manipulee: this.manipulee, recul: memoriser ? this.reculPanneau : null });
    if (memoriser) this.reculPanneau = r.recul;
    if (Math.abs(r.distance - dist) < 1e-3) return;
    const cible = this.manipulee ? t.clone() : cadrage.c.clone();
    const p1 = cible.clone().add(dir.multiplyScalar(r.distance / dist));
    if (this.anim) { this.anim.p1 = p1; this.anim.t1 = cible; }
    else this.voler(p1, cible, 600);
  }

  /**
   * Feuille du bas ouverte (téléphone, VISITE-MOBILE-1) : `px` couverts en bas (0 = aucune), `hautPx` couverts par
   * l'en-tête. L'image remonte pour que la cible tombe au centre de la bande libre ; en vue d'ensemble ou plan, la
   * caméra recule (ou se rapproche à la fermeture) en gardant son angle, pour que la maison tienne dans la bande.
   */
  setCouvertBas(px: number, hautPx = 0): void {
    const bas = Number.isFinite(px) ? Math.max(0, px) : 0;
    const haut = Number.isFinite(hautPx) ? Math.max(0, hautPx) : 0;
    if (!this.maquette) {
      this.couvertBas = bas;
      this.couvertHaut = haut;
      this.poserDecalage();
      return;
    }
    const recadrer = Math.abs(bas - this.couvertBas) >= 40 && this.vueActive !== "piece";
    const vol = recadrer && !!this.anim;
    const avant = recadrer && !vol ? this.cadrage(this.dernierTerrain) : null;
    this.couvertBas = bas;
    this.couvertHaut = haut;
    // Vol déjà en cours vers la vue d'ensemble (panneau ouvert par un bouton qui recadre) : il est refait sur la bande.
    if (vol && this.vueActive !== "piece") { this.vue(this.vueActive, true, this.dernierTerrain); return; }
    if (!avant) return;
    const apres = this.cadrage(this.dernierTerrain);
    if (!apres) return;
    // Même angle et même zoom relatif (l'utilisateur a pu tourner ou zoomer) : seule la distance suit la bande libre.
    const dir = this.camera.position.clone().sub(this.controls.target);
    if (dir.lengthSq() < 1e-6) dir.set(0.5, 0.62, 0.68);
    const dist = dir.length() * (apres.d / avant.d);
    this.voler(apres.c.clone().add(dir.normalize().multiplyScalar(dist)), apres.c, 600);
  }

  /** Décalages posés d'emblée, sans glissement (avant le chargement, redimensionnement). */
  private poserDecalage(): void {
    const z = this.zoneVisible();
    this.decalageVue = z.decalage_px;
    this.decalageVueY = z.decalage_y_px;
    this.appliquerDecalage();
  }

  /** Applique le décalage d'image courant (setViewOffset), ou le retire. */
  private appliquerDecalage(): void {
    const w = Math.max(1, this.hote.clientWidth);
    const h = Math.max(1, this.hote.clientHeight);
    if (Math.abs(this.decalageVue) < 0.5 && Math.abs(this.decalageVueY) < 0.5) this.camera.clearViewOffset();
    else this.camera.setViewOffset(w, h, this.decalageVue, this.decalageVueY, w, h);
  }

  /** Double-tap : vue d'ensemble (ou plan) recadrée sur la zone visible, comme le bouton « Maquette ». */
  private recadrer(): void {
    const v: VueMaquette = this.vueActive === "plan" ? "plan" : "ensemble";
    this.vue(v, true, this.dernierTerrain);
    this.rappels.recadre?.(v);
  }

  private voler(p1: THREE.Vector3, t1: THREE.Vector3, duree = 1100): void {
    const reduit = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    this.anim = { p0: this.camera.position.clone(), t0: this.controls.target.clone(), p1, t1, debut: performance.now(), duree: reduit ? 1 : duree };
  }

  /** Position écran (px, relatifs à l'hôte) d'un point du plan, et s'il est caché par un mur. */
  projeter(x: number, y: number, niveau: number, hauteur = 1.1, testerMasque = true): Projection {
    const n = this.niveaux.get(niveau);
    const p = versScene(x, y, (n?.info.altitude_m ?? 0) + hauteur);
    const v = p.clone().project(this.camera);
    const w = this.hote.clientWidth;
    const h = this.hote.clientHeight;
    const visible = v.z < 1 && niveau <= this.courant;
    let cache = false;
    if (visible && n && testerMasque) {
      const dist = this.camera.position.distanceTo(p);
      this.rayon.set(this.camera.position, p.clone().sub(this.camera.position).normalize());
      this.rayon.far = dist;
      const coup = this.rayon.intersectObjects(n.solides.filter((s) => s.visible), false)[0];
      cache = !!coup && coup.distance < dist - 0.2;
    }
    return { x: (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * h, visible, cache };
  }

  // ───────────── gestes d'aménagement ─────────────

  private pointeur(e: PointerEvent): THREE.Vector2 {
    const r = this.renderer.domElement.getBoundingClientRect();
    return new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  }

  private meubleSous(e: PointerEvent): string | null {
    this.rayon.setFromCamera(this.pointeur(e), this.camera);
    this.rayon.far = Infinity;
    const candidats = [...this.objets.entries()]
      .filter(([id, o]) => {
        const m = this.meubles.find((x) => x.id === id);
        return o.racine.visible && !!m && (m.niveau === this.courant || this.estJardinMeuble(m));
      })
      .map(([, o]) => o.racine);
    const coup = this.rayon.intersectObjects(candidats, true)[0];
    let o: THREE.Object3D | null = coup?.object ?? null;
    while (o && !o.userData.meuble) o = o.parent;
    return (o?.userData.meuble as string | undefined) ?? null;
  }

  private pointSol(e: PointerEvent, altitude?: number): THREE.Vector3 | null {
    const alt = altitude ?? this.niveaux.get(this.courant)?.info.altitude_m ?? 0;
    this.rayon.setFromCamera(this.pointeur(e), this.camera);
    const plan = new THREE.Plane(new THREE.Vector3(0, 1, 0), -alt);
    return this.rayon.ray.intersectPlane(plan, new THREE.Vector3());
  }

  private readonly surAppui = (e: PointerEvent): void => {
    if (e.pointerType === "touch") {
      this.doigts.add(e.pointerId);
      // Deux doigts : pincement ou déplacement, jamais un tap.
      this.tapeAppui = this.doigts.size === 1 ? { t: e.timeStamp, x: e.clientX, y: e.clientY } : null;
      if (this.doigts.size > 1) this.dernierTape = null;
    }
    if (e.button !== 0) return;
    this.appui = { x: e.clientX, y: e.clientY };
    if (!this.edition) return;
    const id = this.meubleSous(e);
    if (!id) return;
    const o = this.objets.get(id);
    const meuble = this.meubles.find((x) => x.id === id);
    const sol = this.pointSol(e, meuble ? this.altitudePose(meuble) : undefined);
    if (!o || !sol) return;
    this.selectionner(id);
    this.glisse = { id, decalage: o.racine.position.clone().sub(sol), bouge: false };
    this.controls.enabled = false;
    e.stopPropagation();
    e.preventDefault();
    this.renderer.domElement.setPointerCapture?.(e.pointerId);
  };

  private readonly surMouvement = (e: PointerEvent): void => {
    if (!this.glisse) return;
    const m = this.meubles.find((x) => x.id === this.glisse?.id);
    const sol = this.pointSol(e, m ? this.altitudePose(m) : undefined);
    if (!sol || !m) return;
    const p = sol.add(this.glisse.decalage);
    let x = arrondi(p.x, PAS_M);
    let y = arrondi(-p.z, PAS_M);
    let rotation_deg = m.rotation_deg;
    const art = this.catalogue.get(m.catalogue);
    if (art && estArchitecture(art) && this.maquette) {
      // Glissé le long des façades : toujours adossé, face vers l'extérieur.
      const pose = adosser(this.maquette, m.niveau, x, y, art.dimensions_m[1]);
      if (pose) ({ x, y, rotation_deg } = pose);
    }
    if (x === m.x && y === m.y && rotation_deg === m.rotation_deg) return;
    this.glisse.bouge = true;
    this.remplacerMeubles(this.meubles.map((q) => (q.id === m.id ? { ...q, x, y, rotation_deg } : q)));
    this.rappels.meubles?.(this.meubles, false);
  };

  private readonly surAnnulationPointeur = (e: PointerEvent): void => {
    this.doigts.delete(e.pointerId);
    this.tapeAppui = null;
  };

  /** Doigt relevé : un tap, et deux taps rapprochés recadrent la vue (VISITE-MOBILE-1). */
  private suivreTape(e: PointerEvent): void {
    if (e.pointerType !== "touch") return;
    this.doigts.delete(e.pointerId);
    const appui = this.tapeAppui;
    this.tapeAppui = null;
    if (!appui || e.target !== this.renderer.domElement || this.glisse) return;
    const tape = { t: e.timeStamp, x: e.clientX, y: e.clientY };
    if (!estTape(appui, tape)) { this.dernierTape = null; return; }
    if (estDoubleTape(this.dernierTape, tape)) {
      this.dernierTape = null;
      this.recadrer();
    } else this.dernierTape = tape;
  }

  private readonly surRelache = (e: PointerEvent): void => {
    this.suivreTape(e);
    if (this.glisse) {
      const bouge = this.glisse.bouge;
      this.glisse = null;
      this.controls.enabled = true;
      if (bouge) {
        this.majTremies();
        this.rappels.meubles?.(this.meubles, true);
      }
      return;
    }
    const clic = !!this.appui && Math.hypot(e.clientX - this.appui.x, e.clientY - this.appui.y) < 5 && e.target === this.renderer.domElement;
    if (this.edition && clic) this.selectionner(null);
    if (this.modeFinitions && clic) {
      const id = this.pieceSousPointeur(e);
      if (id) this.rappels.piece?.(id);
    }
    this.appui = null;
  };

  private readonly surTouche = (e: KeyboardEvent): void => {
    if (!this.edition || !this.selection) return;
    const pas = e.shiftKey ? 0.25 : PAS_M;
    const m = this.meubles.find((x) => x.id === this.selection);
    if (!m) return;
    let suivant: MeublePlace | null = null;
    if (e.key === "ArrowLeft") suivant = { ...m, x: arrondi(m.x - pas, PAS_M) };
    else if (e.key === "ArrowRight") suivant = { ...m, x: arrondi(m.x + pas, PAS_M) };
    else if (e.key === "ArrowUp") suivant = { ...m, y: arrondi(m.y + pas, PAS_M) };
    else if (e.key === "ArrowDown") suivant = { ...m, y: arrondi(m.y - pas, PAS_M) };
    else if (e.key === "r" || e.key === "R") suivant = { ...m, rotation_deg: normaliserAngle(m.rotation_deg + (e.shiftKey ? -15 : 15)) };
    else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      this.rappels.meubles?.(this.agirSurSelection("supprimer"), true);
      return;
    } else if (e.key === "Escape") {
      this.selectionner(null);
      return;
    }
    if (!suivant) return;
    e.preventDefault();
    const s = suivant;
    this.remplacerMeubles(this.meubles.map((q) => (q.id === s.id ? s : q)));
    this.rappels.meubles?.(this.meubles, true);
  };

  // ───────────── boucle ─────────────

  private redimensionner(): void {
    const w = Math.max(1, this.hote.clientWidth);
    const h = Math.max(1, this.hote.clientHeight);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.poserDecalage();
    if (this.composer) {
      this.composer.setPixelRatio(this.renderer.getPixelRatio());
      this.composer.setSize(w, h);
    }
  }

  private readonly boucle = (t: number): void => {
    if (this.detruite) return;
    if (this.anim) {
      const k = Math.min(1, (t - this.anim.debut) / this.anim.duree);
      const e = adoucir(k);
      this.camera.position.lerpVectors(this.anim.p0, this.anim.p1, e);
      this.controls.target.lerpVectors(this.anim.t0, this.anim.t1, e);
      if (k === 1) this.anim = null;
    }
    const zone = this.zoneVisible();
    const butDecalage = zone.decalage_px;
    const butDecalageY = zone.decalage_y_px;
    if (Math.abs(this.decalageVue - butDecalage) > 0.25 || Math.abs(this.decalageVueY - butDecalageY) > 0.25) {
      this.decalageVue += (butDecalage - this.decalageVue) * 0.15;
      if (Math.abs(this.decalageVue - butDecalage) < 0.5) this.decalageVue = butDecalage;
      this.decalageVueY += (butDecalageY - this.decalageVueY) * 0.15;
      if (Math.abs(this.decalageVueY - butDecalageY) < 0.5) this.decalageVueY = butDecalageY;
      this.appliquerDecalage();
    }
    const but = this.cible;
    if (Math.abs(this.facteur - but) > 0.001) {
      this.facteur += (but - this.facteur) * 0.15;
      if (Math.abs(this.facteur - but) < 0.002) this.facteur = but;
      this.appliquerCoupe();
    }
    if (this.selection) {
      const o = this.objets.get(this.selection);
      if (o) this.cadreSelection.box.setFromObject(o.racine).expandByScalar(0.03);
    }
    this.controls.update();
    const sig = this.signatureOmbres();
    if (sig !== this.sigOmbres) {
      this.sigOmbres = sig;
      this.renderer.shadowMap.needsUpdate = true;
    }
    if (this.haute && this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
    this.raf = requestAnimationFrame(this.boucle);
  };

  // ───────────── export .glb (« Images & film pro ») ─────────────

  /**
   * Maquette entière en .glb pour le rendu Blender → Unreal : tous les niveaux, murs entiers (sans coupe),
   * toiture, terrain, jardin et meubles, SANS interface (pastilles, cercles PMR, cadre de sélection, sol de studio).
   * L'affichage est remis dans son état juste après la copie (une image, invisible pour l'utilisateur).
   */
  async exporterGlb(o: { readonly cree_le?: string; readonly maquette_id?: string | null } = {}): Promise<ExportGlbMaquette> {
    if (!this.maquette) throw new Error("Aucune maquette chargée.");
    const { preparerExport, ecrireGlb } = await import("./exportGlb");
    const courant = this.courant;
    const facteur = this.facteur;
    let copie: ReturnType<typeof preparerExport>;
    try {
      this.courant = this.niveauHaut();
      this.facteur = 1;
      this.afficherNiveaux();
      this.groupeToit.visible = this.groupeToit.children.length > 0;
      // Plafonds (export seulement : la maison de poupée n'en dessine pas) : sous-face peinte de chaque pièce intérieure.
      for (const n of this.niveaux.values()) {
        const g = new THREE.Group();
        g.userData.plafondsExport = true;
        for (const p of this.maquette.pieces.filter((q) => q.niveau === n.info.niveau && !estExterieure(q))) {
          const geo = new THREE.ShapeGeometry(new THREE.Shape(p.polygone_m.map(([x, y]) => new THREE.Vector2(x, y))));
          geo.rotateX(Math.PI / 2); // face vers le bas ; plan (x, y) → scène (x, 0, y) : on retourne z ci-dessous
          geo.scale(1, 1, -1);
          const mesh = new THREE.Mesh(geo, this.matPlafond);
          mesh.position.y = n.info.hauteur_m - 0.002;
          mesh.userData.mz = { role: "plafond", niveau: n.info.niveau, piece: p.id };
          g.add(mesh);
        }
        n.groupe.add(g);
      }
      copie = preparerExport(
        { niveaux: [...this.niveaux.values()].sort((a, b) => a.info.niveau - b.info.niveau).map((n) => n.groupe), toit: this.groupeToit, terrain: this.terrain, meubles: this.groupeMeubles },
        { maquette: this.maquette, finitions: this.finitions, cree_le: o.cree_le ?? new Date().toISOString(), maquette_id: o.maquette_id ?? null },
      );
    } finally {
      for (const n of this.niveaux.values()) {
        for (const g of n.groupe.children.filter((c) => c.userData.plafondsExport)) {
          n.groupe.remove(g);
          g.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.geometry.dispose(); });
        }
      }
      this.courant = courant;
      this.facteur = facteur;
      this.afficherNiveaux();
    }
    return { glb: await ecrireGlb(copie.racine), bilan: copie.bilan };
  }

  detruire(): void {
    this.detruite = true;
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    const toile = this.renderer.domElement;
    toile.removeEventListener("pointerdown", this.surAppui, { capture: true });
    toile.removeEventListener("keydown", this.surTouche);
    window.removeEventListener("pointermove", this.surMouvement);
    window.removeEventListener("pointerup", this.surRelache);
    window.removeEventListener("pointercancel", this.surAnnulationPointeur);
    this.controls.dispose();
    this.composer?.dispose();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && m.geometry !== unite) m.geometry?.dispose();
    });
    this.M.dispose();
    this.renderer.dispose();
    toile.remove();
  }
}

