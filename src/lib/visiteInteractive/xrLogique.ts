// src/lib/visiteInteractive/xrLogique.ts
// =============================================================================
// VIS-84 — Visite 360° au CASQUE (WebXR) et en mode CARTON (Cardboard) : logique PURE
// (aucun three.js, aucun DOM), testée par xrLogique.test.ts.
//   * où poser les pastilles au sol en 3D (vraie distance : relief correct en stéréo) ;
//   * quelle pastille vise un rayon (manette ou regard) ;
//   * disposition du menu flottant (pièces, jour / nuit, masquer, quitter) et bouton visé ;
//   * fixation du regard (carton / casque sans manette) ;
//   * disponibilité de WebXR et message de repli.
// Conventions de la visionneuse (manifeste.ts) : nord = −Z, est = +X, haut = +Y ;
// cap horaire depuis le nord, inclinaison positive vers le haut.
// =============================================================================

export type Vec3 = readonly [number, number, number];

const RAD = Math.PI / 180;

export function direction(capDeg: number, inclinaisonDeg: number): Vec3 {
  const c = capDeg * RAD;
  const e = inclinaisonDeg * RAD;
  return [Math.sin(c) * Math.cos(e), Math.sin(e), -Math.cos(c) * Math.cos(e)];
}

export function capInclinaison(d: Vec3): { cap: number; inclinaison: number } {
  const n = Math.hypot(d[0], d[1], d[2]) || 1;
  const cap = ((Math.atan2(d[0], -d[2]) / RAD) + 360) % 360;
  const inclinaison = Math.asin(Math.max(-1, Math.min(1, d[1] / n))) / RAD;
  return { cap, inclinaison };
}

/** Angle (degrés) entre deux directions. */
export function ecartAngulaire(a: Vec3, b: Vec3): number {
  const na = Math.hypot(a[0], a[1], a[2]) || 1;
  const nb = Math.hypot(b[0], b[1], b[2]) || 1;
  const c = (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (na * nb);
  return Math.acos(Math.max(-1, Math.min(1, c))) / RAD;
}

export interface PastilleXR {
  readonly vers: string;
  readonly libelle: string;
  readonly mode: "sol" | "repere";
  readonly cap_deg: number;
  readonly inclinaison_deg: number;
  readonly distance_m: number;
}

export interface PoseXR {
  /** Position en mètres, l'œil du visiteur à l'origine. */
  readonly position: Vec3;
  /** Rayon visuel de la pastille (m). */
  readonly rayon: number;
  /** Distance œil → pastille (m). */
  readonly portee: number;
}

/**
 * Pose 3D d'une pastille. Au casque, la stéréo donne la profondeur : on pose donc la pastille à sa
 * distance réelle (bornée 1,5–8 m pour rester lisible et ne pas « flotter » trop près).
 * Un repère (changement de niveau) reste à 3 m, à hauteur du regard indiqué.
 */
export function poseXR(h: PastilleXR): PoseXR {
  const d = direction(h.cap_deg, h.inclinaison_deg);
  if (h.mode === "repere") {
    const portee = 3;
    return { position: [d[0] * portee, d[1] * portee, d[2] * portee], rayon: 0.16, portee };
  }
  const horizontale = Math.max(1.5, Math.min(8, Number.isFinite(h.distance_m) && h.distance_m > 0 ? h.distance_m : 3));
  const cosE = Math.max(0.2, Math.cos(h.inclinaison_deg * RAD));
  const portee = horizontale / cosE;
  // Taille angulaire à peu près constante (≈ 6°) : visible au loin, pas envahissante de près.
  const rayon = Math.max(0.12, Math.min(0.7, portee * Math.tan(3 * RAD)));
  return { position: [d[0] * portee, d[1] * portee, d[2] * portee], rayon, portee };
}

/** Tolérance de visée (degrés) : taille angulaire de la pastille + 2,5° de marge (tremblement de la main). */
export function toleranceVisee(p: PoseXR): number {
  return Math.atan(p.rayon / Math.max(0.1, p.portee)) / RAD + 2.5;
}

/**
 * Pastille visée par un rayon (`origine` : main ou œil, `rayon` : direction, dans le repère de la visite,
 * l'œil à l'origine). Retient la pastille la plus proche du rayon dans sa tolérance ; null si aucune.
 * Le rayon d'une manette part de la main : l'écart est mesuré depuis cette origine.
 */
export function pastilleVisee(rayon: Vec3, pastilles: readonly PastilleXR[], origine: Vec3 = [0, 0, 0]): PastilleXR | null {
  const n = Math.hypot(rayon[0], rayon[1], rayon[2]) || 1;
  const d: Vec3 = [rayon[0] / n, rayon[1] / n, rayon[2] / n];
  let meilleure: PastilleXR | null = null;
  let ecartMin = Infinity;
  for (const h of pastilles) {
    const p = poseXR(h);
    const v: Vec3 = [p.position[0] - origine[0], p.position[1] - origine[1], p.position[2] - origine[2]];
    const t = v[0] * d[0] + v[1] * d[1] + v[2] * d[2];
    if (t <= 0.05) continue;
    const dist = Math.hypot(v[0] - t * d[0], v[1] - t * d[1], v[2] - t * d[2]);
    const e = Math.atan(dist / t) / RAD;
    if (e <= toleranceVisee({ ...p, portee: t }) && e < ecartMin) {
      ecartMin = e;
      meilleure = h;
    }
  }
  return meilleure;
}

// ───────── Menu flottant ─────────

export type ActionMenu =
  | { readonly type: "piece"; readonly panorama: string }
  | { readonly type: "ambiance"; readonly ambiance: "jour" | "nuit" }
  | { readonly type: "masquer" }
  | { readonly type: "quitter" };

export interface BoutonMenu {
  readonly cle: string;
  readonly libelle: string;
  readonly action: ActionMenu;
  /** Rectangle en pixels du canevas du menu. */
  readonly x: number;
  readonly y: number;
  readonly l: number;
  readonly h: number;
}

export interface DispositionMenu {
  readonly largeur: number;
  readonly hauteur: number;
  readonly titre: string;
  readonly boutons: readonly BoutonMenu[];
}

export interface EntreeMenuXR {
  readonly titre: string;
  readonly panoramas: readonly string[];
}

export const LARGEUR_MENU_PX = 1024;
const MARGE = 32;
const ECART = 16;
const HAUT_BOUTON = 84;
const HAUT_TITRE = 96;

/**
 * Menu flottant : pièces sur 3 colonnes, puis une rangée « Jour · Nuit · Masquer · Quitter ».
 * Pur : la scène dessine ce plan sur un canevas et teste les clics avec `boutonSous`.
 */
export function dispositionMenu(titre: string, menu: readonly EntreeMenuXR[], nuitPossible: boolean, colonnes = 3): DispositionMenu {
  const l = (LARGEUR_MENU_PX - 2 * MARGE - (colonnes - 1) * ECART) / colonnes;
  const boutons: BoutonMenu[] = [];
  const pieces = menu.filter((m) => m.panoramas.length > 0).slice(0, 18);
  pieces.forEach((m, i) => {
    const c = i % colonnes;
    const r = Math.floor(i / colonnes);
    boutons.push({
      cle: `piece-${i}`, libelle: m.titre, action: { type: "piece", panorama: m.panoramas[0] },
      x: MARGE + c * (l + ECART), y: HAUT_TITRE + r * (HAUT_BOUTON + ECART), l, h: HAUT_BOUTON,
    });
  });
  const rangs = Math.max(1, Math.ceil(pieces.length / colonnes));
  const yBas = HAUT_TITRE + rangs * (HAUT_BOUTON + ECART) + ECART;
  const bas: Array<Pick<BoutonMenu, "cle" | "libelle" | "action">> = [
    ...(nuitPossible
      ? [
          { cle: "jour", libelle: "Jour", action: { type: "ambiance", ambiance: "jour" } as const },
          { cle: "nuit", libelle: "Nuit", action: { type: "ambiance", ambiance: "nuit" } as const },
        ]
      : []),
    { cle: "masquer", libelle: "Masquer le menu", action: { type: "masquer" } },
    { cle: "quitter", libelle: "Quitter la visite VR", action: { type: "quitter" } },
  ];
  const lb = (LARGEUR_MENU_PX - 2 * MARGE - (bas.length - 1) * ECART) / bas.length;
  bas.forEach((b, i) => boutons.push({ ...b, x: MARGE + i * (lb + ECART), y: yBas, l: lb, h: HAUT_BOUTON }));
  return { largeur: LARGEUR_MENU_PX, hauteur: yBas + HAUT_BOUTON + MARGE, titre, boutons };
}

/** Bouton sous un point du menu donné en coordonnées UV (u vers la droite, v vers le HAUT, comme three.js). */
export function boutonSous(d: DispositionMenu, u: number, v: number): BoutonMenu | null {
  const x = u * d.largeur;
  const y = (1 - v) * d.hauteur;
  return d.boutons.find((b) => x >= b.x && x <= b.x + b.l && y >= b.y && y <= b.y + b.h) ?? null;
}

/** Bouton « actif » (fond #dbeafe) : pièce courante, ambiance courante. */
export function boutonActif(b: BoutonMenu, etat: { readonly panorama: string; readonly piecesCourantes: readonly string[]; readonly ambiance: "jour" | "nuit" }): boolean {
  if (b.action.type === "ambiance") return b.action.ambiance === etat.ambiance;
  if (b.action.type === "piece") return etat.piecesCourantes.includes(b.action.panorama);
  return false;
}

/** Orientation du menu : devant le visiteur (cap de la tête), 50° sous l'horizon (on baisse les yeux pour le voir ; les pastilles au sol, entre −15° et −35°, restent dégagées), à 1,6 m. */
export function poseMenu(capTete: number, distance = 1.6, inclinaison = -50): { position: Vec3; cap: number; inclinaison: number } {
  const d = direction(capTete, inclinaison);
  return { position: [d[0] * distance, d[1] * distance, d[2] * distance], cap: capTete, inclinaison };
}

/**
 * Décalage de lacet (degrés) à appliquer à la visite pour que `capVoulu` du plan soit devant le visiteur
 * dont la tête regarde au cap `capTete` (arrivée par le menu des pièces : on ne peut pas tourner sa tête).
 */
export function decalagePourRegarder(capVoulu: number, capTete: number): number {
  return ((((capTete - capVoulu) % 360) + 540) % 360) - 180;
}

// ───────── Fixation du regard ─────────

export interface Fixation {
  readonly cle: string | null;
  readonly depuis: number;
}

export const DUREE_FIXATION_MS = 1600;

/** Met à jour la fixation ; `declenche` vaut vrai une seule fois quand la durée est atteinte. */
export function suivreFixation(f: Fixation, cle: string | null, maintenant: number, dureeMs = DUREE_FIXATION_MS):
  { fixation: Fixation; progression: number; declenche: boolean } {
  if (cle !== f.cle) return { fixation: { cle, depuis: maintenant }, progression: 0, declenche: false };
  if (cle === null || f.depuis < 0) return { fixation: f, progression: 0, declenche: false };
  const progression = Math.min(1, (maintenant - f.depuis) / dureeMs);
  if (progression >= 1) return { fixation: { cle, depuis: -1 }, progression: 1, declenche: true };
  return { fixation: f, progression, declenche: false };
}

// ───────── Disponibilité ─────────

export type RaisonIndisponible = "https" | "navigateur" | "casque" | "erreur";

export type EtatCasque =
  | { readonly etat: "verification" }
  | { readonly etat: "disponible" }
  | { readonly etat: "indisponible"; readonly raison: RaisonIndisponible };

interface NavigateurXR {
  readonly xr?: { isSessionSupported?: (mode: string) => Promise<boolean> };
}

/** Le navigateur sait-il ouvrir une session « immersive-vr » ? (ne demande rien à l'utilisateur) */
export async function verifierCasque(nav: NavigateurXR | undefined, contexteSur: boolean): Promise<EtatCasque> {
  if (!contexteSur) return { etat: "indisponible", raison: "https" };
  if (!nav?.xr?.isSessionSupported) return { etat: "indisponible", raison: "navigateur" };
  try {
    return (await nav.xr.isSessionSupported("immersive-vr")) ? { etat: "disponible" } : { etat: "indisponible", raison: "casque" };
  } catch {
    return { etat: "indisponible", raison: "erreur" };
  }
}

export function messageIndisponible(raison: RaisonIndisponible, cartonPossible: boolean): string {
  const suite = cartonPossible ? " Sur ce téléphone, essayez le mode « Carton »." : " La visite reste disponible à l'écran.";
  switch (raison) {
    case "https": return "Le casque VR demande une page sécurisée (https)." + suite;
    case "navigateur": return "Ce navigateur ne gère pas les casques VR (WebXR). Ouvrez ce lien dans le navigateur du Meta Quest." + suite;
    case "casque": return "Aucun casque VR n'est détecté sur cet appareil." + suite;
    default: return "Le casque VR n'a pas pu être interrogé." + suite;
  }
}

/** Mode carton : téléphone tactile avec capteur d'orientation. */
export function cartonPossible(mobile: boolean, aOrientation: boolean): boolean {
  return mobile && aOrientation;
}
