// src/lib/revue/modele.ts
// =============================================================================
// VIS-84 — REVUE CLIENT / COLLABORATIVE des livrables du Studio (visite 360°, images, film).
// Module PUR (testé par modele.test.ts), partagé par le site et par l'outil Edge
// `revue_commentaires` (copilot-chat) : types, validation des ancrages, fils de discussion,
// conversions écran ↔ direction du panorama, liens de relecture.
//
// Un commentaire est ÉPINGLÉ :
//   * visite 360° : une direction (cap, inclinaison) dans un panorama, jour ou nuit ;
//   * image      : un point (x, y entre 0 et 1, origine en haut à gauche) d'une vue livrée ;
//   * film       : un instant (secondes), éventuellement un point de l'image à cet instant.
// Une RÉPONSE n'a pas d'ancrage : elle hérite de celui de son fil.
// =============================================================================

export type Support = "visite360" | "image" | "film";
export type StatutCommentaire = "ouvert" | "traite";

export type Ancrage =
  | { readonly type: "panorama"; readonly panorama: string; readonly cap_deg: number; readonly inclinaison_deg: number; readonly ambiance?: "jour" | "nuit" }
  | { readonly type: "image"; readonly vue: string; readonly x: number; readonly y: number }
  | { readonly type: "film"; readonly temps_s: number; readonly x?: number; readonly y?: number };

/** Ligne de `revue_commentaires` telle que lue (RLS). */
export interface LigneCommentaire {
  readonly id: string;
  readonly job_id: string;
  readonly parent_id: string | null;
  readonly auteur_id: string | null;
  readonly lien_id: string | null;
  readonly auteur_nom: string;
  readonly support: Support;
  readonly ancrage: unknown;
  readonly texte: string;
  readonly statut: StatutCommentaire;
  readonly cree_le: string;
  readonly maj_le?: string | null;
  readonly traite_le?: string | null;
}

export interface Commentaire {
  readonly id: string;
  readonly jobId: string;
  readonly parentId: string | null;
  readonly auteur: string;
  /** Écrit par le propriétaire du projet (compte Mimmoza) ou par un relecteur (lien partagé). */
  readonly role: "proprietaire" | "relecteur";
  readonly lienId: string | null;
  readonly auteurId: string | null;
  readonly support: Support;
  readonly ancrage: Ancrage | null;
  readonly texte: string;
  readonly statut: StatutCommentaire;
  readonly creeLe: string;
  readonly traiteLe: string | null;
}

export interface Fil {
  readonly racine: Commentaire;
  readonly reponses: readonly Commentaire[];
  /** Numéro affiché sur l'épingle (ordre de création des fils, à partir de 1). */
  readonly numero: number;
}

export const LONGUEUR_MAX_TEXTE = 2000;
export const LONGUEUR_MAX_NOM = 80;

const estNombre = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const dans01 = (v: unknown): v is number => estNombre(v) && v >= 0 && v <= 1;
const estTexte = (v: unknown, max = 200): v is string => typeof v === "string" && v.trim().length > 0 && v.length <= max;
const arrondi = (v: number, n = 4) => Math.round(v * 10 ** n) / 10 ** n;

/** Ancrage validé pour un support (même règle que la contrainte SQL `_revue_ancrage_valide`) ; null si refusé. */
export function validerAncrage(support: Support, brut: unknown): Ancrage | null {
  if (typeof brut !== "object" || brut === null || Array.isArray(brut)) return null;
  const a = brut as Record<string, unknown>;
  if (support === "visite360") {
    if (a.type !== "panorama" || !estTexte(a.panorama, 120) || !estNombre(a.cap_deg) || !estNombre(a.inclinaison_deg)) return null;
    if (a.inclinaison_deg < -90 || a.inclinaison_deg > 90) return null;
    const amb = a.ambiance === "nuit" ? "nuit" : a.ambiance === "jour" || a.ambiance === undefined ? "jour" : null;
    if (!amb) return null;
    return { type: "panorama", panorama: a.panorama, cap_deg: arrondi(((a.cap_deg % 360) + 360) % 360, 2), inclinaison_deg: arrondi(a.inclinaison_deg, 2), ambiance: amb };
  }
  if (support === "image") {
    if (a.type !== "image" || !estTexte(a.vue, 80) || !dans01(a.x) || !dans01(a.y)) return null;
    return { type: "image", vue: a.vue, x: arrondi(a.x), y: arrondi(a.y) };
  }
  if (a.type !== "film" || !estNombre(a.temps_s) || a.temps_s < 0 || a.temps_s > 3600) return null;
  if ((a.x === undefined) !== (a.y === undefined)) return null;
  if (a.x !== undefined && (!dans01(a.x) || !dans01(a.y))) return null;
  return { type: "film", temps_s: arrondi(a.temps_s, 2), ...(a.x !== undefined ? { x: arrondi(a.x as number), y: arrondi(a.y as number) } : {}) };
}

/** Texte d'un commentaire : espaces resserrés, 1 à 2000 caractères ; null si vide ou trop long. */
export function nettoyerTexte(t: string): string | null {
  const s = t.replace(/\r\n?/g, "\n").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  return s.length > 0 && s.length <= LONGUEUR_MAX_TEXTE ? s : null;
}

export function nettoyerNom(t: string): string | null {
  const s = t.replace(/\s+/g, " ").trim();
  return s.length > 0 && s.length <= LONGUEUR_MAX_NOM ? s : null;
}

/** Ligne SQL → commentaire (ancrage relu et validé ; une ligne illisible est écartée). */
export function lireCommentaire(l: LigneCommentaire): Commentaire | null {
  if (!l || typeof l.id !== "string" || typeof l.texte !== "string") return null;
  if (!(["visite360", "image", "film"] as const).includes(l.support)) return null;
  const ancrage = l.parent_id ? null : validerAncrage(l.support, l.ancrage);
  if (!l.parent_id && !ancrage) return null;
  return {
    id: l.id, jobId: l.job_id, parentId: l.parent_id, auteur: l.auteur_nom || "Anonyme", role: l.lien_id ? "relecteur" : "proprietaire",
    lienId: l.lien_id, auteurId: l.auteur_id, support: l.support, ancrage, texte: l.texte,
    statut: l.statut === "traite" ? "traite" : "ouvert", creeLe: l.cree_le, traiteLe: l.traite_le ?? null,
  };
}

/** Fils de discussion : racines par ordre de création (numérotées), réponses par ordre chronologique. */
export function construireFils(commentaires: readonly Commentaire[]): Fil[] {
  const tri = [...commentaires].sort((a, b) => a.creeLe.localeCompare(b.creeLe) || a.id.localeCompare(b.id));
  const racines = tri.filter((c) => !c.parentId);
  const ids = new Set(racines.map((r) => r.id));
  return racines.map((racine, i) => ({
    racine, numero: i + 1,
    reponses: tri.filter((c) => c.parentId === racine.id && ids.has(c.parentId)),
  }));
}

export type FiltreStatut = "ouvert" | "traite" | "tous";

export function filtrerFils(fils: readonly Fil[], statut: FiltreStatut, panorama?: string | null): Fil[] {
  return fils.filter((f) => (statut === "tous" || f.racine.statut === statut)
    && (!panorama || (f.racine.ancrage?.type === "panorama" && f.racine.ancrage.panorama === panorama)));
}

export function compter(fils: readonly Fil[]): { ouverts: number; traites: number } {
  return { ouverts: fils.filter((f) => f.racine.statut === "ouvert").length, traites: fils.filter((f) => f.racine.statut === "traite").length };
}

/** 0:05, 1:32, 12:03. */
export function formatTemps(s: number): string {
  const t = Math.max(0, Math.round(s));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
}

const CARDINAUX = ["nord", "nord-est", "est", "sud-est", "sud", "sud-ouest", "ouest", "nord-ouest"];

export function pointCardinal(cap: number): string {
  return CARDINAUX[Math.round((((cap % 360) + 360) % 360) / 45) % 8];
}

/** Où est épinglé le commentaire, en mots (« Séjour, regard vers le sud, au sol », « vue Façade », « film à 0:42 »). */
export function libelleAncrage(a: Ancrage | null, titres: Readonly<Record<string, string>> = {}): string {
  if (!a) return "";
  if (a.type === "panorama") {
    const hauteur = a.inclinaison_deg < -35 ? ", au sol" : a.inclinaison_deg > 35 ? ", au plafond" : "";
    const pc = pointCardinal(a.cap_deg);
    return `${titres[a.panorama] ?? a.panorama}, regard vers ${/^[eo]/.test(pc) ? "l'" : "le "}${pc}${hauteur}${a.ambiance === "nuit" ? " (nuit)" : ""}`;
  }
  if (a.type === "image") return `vue ${titres[a.vue] ?? a.vue}`;
  return `film à ${formatTemps(a.temps_s)}`;
}

/**
 * Direction (cap, inclinaison) visée par un point de l'écran, pour une caméra regardant (cap, inclinaison)
 * avec un champ VERTICAL `champ` (degrés) — inverse de Visionneuse.projeter(). Pur.
 */
export function directionDepuisEcran(x: number, y: number, largeur: number, hauteur: number, cap: number, inclinaison: number, champ: number):
  { cap_deg: number; inclinaison_deg: number } {
  const RAD = Math.PI / 180;
  const t = Math.tan((champ * RAD) / 2);
  const aspect = largeur / Math.max(1, hauteur);
  const nx = ((2 * x) / Math.max(1, largeur) - 1) * t * aspect;
  const ny = (1 - (2 * y) / Math.max(1, hauteur)) * t;
  // Repère caméra : avant f, droite r, haut u (lookAt avec haut = +Y, nord = −Z).
  const c = cap * RAD, e = inclinaison * RAD;
  const f = [Math.sin(c) * Math.cos(e), Math.sin(e), -Math.cos(c) * Math.cos(e)];
  const r = [Math.cos(c), 0, Math.sin(c)];
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const d = [0, 1, 2].map((k) => f[k] + nx * r[k] + ny * u[k]);
  const n = Math.hypot(d[0], d[1], d[2]);
  const capR = ((Math.atan2(d[0], -d[2]) / RAD) + 360) % 360;
  return { cap_deg: arrondi(capR, 2), inclinaison_deg: arrondi(Math.asin(d[1] / n) / RAD, 2) };
}

// ───────── Liens de relecture ─────────

/** Jeton de relecture : 48 caractères hexadécimaux (24 octets aléatoires, généré par `revue_creer_lien`). */
export function jetonValide(j: unknown): j is string {
  return typeof j === "string" && /^[0-9a-f]{48}$/.test(j);
}

/**
 * Mode de revue demandé par l'adresse de la visite : `?revue=<jeton>` (relecteur), `?revue=1` (propriétaire connecté),
 * `?revue=demo` (démonstration locale, visite de démonstration seulement). Rien sinon : la visite publique reste inchangée.
 */
export type ModeRevue = { readonly type: "relecteur"; readonly jeton: string } | { readonly type: "proprietaire" } | { readonly type: "demo" } | null;

export function modeRevue(param: string | null, visiteDemo: boolean): ModeRevue {
  if (!param) return null;
  if (jetonValide(param)) return { type: "relecteur", jeton: param };
  if (param === "1" || param === "proprietaire") return { type: "proprietaire" };
  if (param === "demo" && visiteDemo) return { type: "demo" };
  return null;
}

/** Lien à partager : la visite elle-même (visite 360°) ou la page de revue (images, film). */
export function lienRelecture(origine: string, jeton: string, support: Support, visiteId: string | null): string {
  const o = origine.replace(/\/+$/, "");
  return support === "visite360" && visiteId ? `${o}/visite/${encodeURIComponent(visiteId)}?revue=${jeton}` : `${o}/revue/${jeton}`;
}

export const ROLES_RELECTEUR = [
  { id: "client", libelle: "Client" },
  { id: "architecte", libelle: "Architecte" },
  { id: "autre", libelle: "Autre relecteur" },
] as const;
export type RoleRelecteur = (typeof ROLES_RELECTEUR)[number]["id"];

// ───────── Médias livrés (images, film) ─────────

export interface MediaRevue {
  /** Clé d'ancrage : la vue (images) ou « film ». */
  readonly cle: string;
  readonly libelle: string;
  readonly chemin: string;
  readonly poster?: string | null;
}

/** Fichiers à relire d'un résultat de rendu (`studio_jobs.resultat`) : JPEG des vues livrées, ou le film. Pur. */
export function mediasDuResultat(support: Support, resultat: unknown): MediaRevue[] {
  if (typeof resultat !== "object" || resultat === null) return [];
  const r = resultat as Record<string, unknown>;
  const sur = (c: unknown): c is string => typeof c === "string" && c.length > 0 && c.length < 400 && !c.includes("..") && !c.startsWith("/");
  if (support === "film") {
    return sur(r.video_path) ? [{ cle: "film", libelle: "Film", chemin: r.video_path, poster: sur(r.poster_path) ? r.poster_path : null }] : [];
  }
  if (support === "image" && Array.isArray(r.images)) {
    return r.images.flatMap((i) => {
      if (typeof i !== "object" || i === null) return [];
      const o = i as Record<string, unknown>;
      const chemin = sur(o.jpeg_path) ? o.jpeg_path : sur(o.png_path) ? o.png_path : null;
      if (!chemin || !estTexte(o.vue, 80)) return [];
      return [{ cle: o.vue, libelle: estTexte(o.libelle, 80) ? o.libelle : o.vue, chemin }];
    });
  }
  return [];
}
