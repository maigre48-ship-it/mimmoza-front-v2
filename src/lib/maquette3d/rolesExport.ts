// src/lib/maquette3d/rolesExport.ts
// =============================================================================
// Export .glb de la maquette (« Images & film pro ») — module PUR, testé par exportGlb.test.ts.
//
// Contrat avec le Studio (import Blender → Unreal) :
//   * chaque objet porte un NOM « mz:<role>:<detail> » et des extras { role, niveau, piece, catalogue, finition,
//     face, detail } : c'est ce qui permet à Unreal de poser le bon matériau ;
//   * chaque matériau s'appelle « modele-<famille>-<rrggbb> » (convention déjà lue par le Studio).
// Ici : les listes de rôles et de familles, le rôle d'un article du catalogue, le rôle d'un morceau de mur
// (tronçon), les noms. Aucune dépendance à three.js : la scène pose ses marques (userData.mz) avec ces fonctions,
// exportGlb.ts les lit.
// =============================================================================

import type { ArticleCatalogue } from "./catalogue.ts";

export const ROLES_EXPORT = [
  "facade", "soubassement", "mur_interieur", "cloison", "sol", "plafond", "dalle",
  "toiture", "couverture", "rive", "acrotere", "terrasse_toit",
  "menuiserie", "vitrage", "volet", "garde_corps", "porte_entree", "porte_interieure", "escalier",
  "meuble", "jardin", "terrain", "allee", "terrasse_bois", "haie", "arbre", "cloture", "piscine",
  // Ajoutés le 11/12 (jardin automatique : garage, portail, voiture) — à reconnaître côté Unreal, sinon « autre ».
  "garage", "portail", "voiture",
  "autre",
] as const;
export type RoleExport = (typeof ROLES_EXPORT)[number];

/** Familles de matériaux lues côté Unreal (extérieur), puis familles intérieures ajoutées par cette mission. */
export const FAMILLES_EXPORT = [
  "enduit", "tuile", "ardoise", "zinc", "brique", "pierre", "beton", "bois", "metal", "vegetal", "verre", "autre",
  "parquet", "carrelage", "peinture", "papier_peint", "tissu", "cuir", "plan_travail", "sanitaire", "textile_sol", "miroir",
] as const;
export type FamilleExport = (typeof FAMILLES_EXPORT)[number];

export type FaceExport = "N" | "S" | "E" | "O";

/** Marque posée par la scène sur un objet (userData.mz). JSON pur : jamais de référence à un objet three. */
export interface MarqueMz {
  readonly role?: RoleExport;
  readonly detail?: string;
  readonly niveau?: number;
  readonly piece?: string;
  /** Pièces bordées par un mur (côté +Z puis −Z du pavé), pour retrouver leurs finitions. */
  readonly pieces?: readonly string[];
  readonly catalogue?: string;
  readonly meuble?: string;
  readonly finition?: string;
  readonly face?: FaceExport;
  /** Objet d'interface (repère, aide) : jamais exporté. */
  readonly interface?: boolean;
}

export const estRole = (v: unknown): v is RoleExport => typeof v === "string" && (ROLES_EXPORT as readonly string[]).includes(v);
export const estFamille = (v: unknown): v is FamilleExport => typeof v === "string" && (FAMILLES_EXPORT as readonly string[]).includes(v);

// ───────────── articles du catalogue ─────────────

const ROLE_FORME: Readonly<Partial<Record<ArticleCatalogue["forme"], RoleExport>>> = {
  escalier_droit: "escalier",
  escalier_quart: "escalier",
  arbre: "arbre", conifere: "arbre", arbuste: "arbre",
  haie: "haie", cloture: "cloture", terrasse_bois: "terrasse_bois",
  dallage_jardin: "allee", allee: "allee", piscine: "piscine",
  salon_jardin: "jardin", transat: "jardin", parasol: "jardin", portique: "jardin",
  garage: "garage", portail: "portail", voiture: "voiture",
};

/** Rôle d'un article posé : meuble, élément de jardin, escalier ; l'architecture (balcon, auvent…) est « autre ». */
export function roleArticle(a: Pick<ArticleCatalogue, "forme" | "categorie">): { role: RoleExport; detail?: string } {
  const r = ROLE_FORME[a.forme];
  if (r) return r === "jardin" || r === "arbre" || r === "allee" ? { role: r, detail: a.forme } : { role: r };
  if (a.categorie === "Architecture") return { role: "autre", detail: a.forme };
  if (a.categorie === "Jardin") return { role: "jardin", detail: a.forme };
  return { role: "meuble" };
}

// ───────────── morceaux de mur (tronçons) ─────────────

/** Ce que la scène sait d'un morceau de tronçon au moment de le créer : sa matière, vue par sa nature. */
export type NatureMatiere = "mur" | "vitre" | "arase" | "plinthe" | "chrome" | "menuiserie" | "autre";
export type RoleForce = "soubassement" | "volet" | "porte_entree" | "porte_interieure" | null;

export interface ContexteTroncon {
  readonly niveau: number;
  readonly type: "plein" | "porte" | "fenetre" | "baie" | "garde_corps";
  /** Épaisseur du mur (m). */
  readonly ep: number;
  /** Orientation du côté « dehors » (mur de façade), sinon null. */
  readonly face: FaceExport | null;
  /** Pièces intérieures de part et d'autre (identifiants). */
  readonly pieces: readonly string[];
  /** Rôle imposé par le bloc en cours (soubassement, volets, porte d'entrée). */
  force: RoleForce;
}

/** Rôle du corps d'un mur : façade (un côté dehors), mur intérieur (≥ 15 cm) ou cloison. */
export function roleMur(c: Pick<ContexteTroncon, "face" | "ep">): RoleExport {
  return c.face ? "facade" : c.ep >= 0.15 ? "mur_interieur" : "cloison";
}

/** Marque d'un morceau de tronçon (pavé de mur, vitrage, châssis, volet, poignée…). */
export function marqueTroncon(c: ContexteTroncon, nature: NatureMatiere): MarqueMz {
  const base = {
    niveau: c.niveau,
    ...(c.face ? { face: c.face } : {}),
    ...(c.pieces.length ? { pieces: [...c.pieces] } : {}),
  };
  let role: RoleExport;
  let detail: string = c.type;
  if (c.type === "garde_corps") {
    role = "garde_corps";
    detail = nature === "vitre" ? "vitrage" : nature === "arase" ? "couvertine" : nature === "menuiserie" ? "metal" : "plein";
  } else if (c.force === "volet") {
    role = "volet";
  } else if (c.force === "porte_entree") {
    role = "porte_entree";
    detail = nature === "chrome" ? "poignee" : "vantail";
  } else if (c.force === "porte_interieure") {
    role = "porte_interieure";
    detail = nature === "chrome" ? "poignee" : "vantail";
  } else if (c.force === "soubassement") {
    role = "soubassement";
  } else if (nature === "vitre") {
    role = "vitrage";
  } else if (nature === "menuiserie") {
    role = c.type === "porte" && c.face ? "porte_entree" : "menuiserie";
    if (role === "porte_entree") detail = "dormant";
  } else if (nature === "plinthe") {
    role = "autre";
    detail = "plinthe";
  } else if (nature === "arase") {
    role = roleMur(c);
    detail = "arase";
  } else {
    role = roleMur(c);
  }
  return { role, detail, ...base };
}

// ───────────── noms ─────────────

const propre = (s: string): string => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9_.-]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 60);

/** Nom d'un nœud : « mz:<role>:<detail> » (detail nettoyé : lettres, chiffres, _ . -). */
export function nomNoeud(role: RoleExport, detail: string): string {
  const d = propre(detail);
  return `mz:${role}:${d || "x"}`;
}

/** Couleur « rrggbb » (minuscules, sans #) d'un texte #rgb / #rrggbb ; null si illisible. */
export function hexTeinte(v: string | null | undefined): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim().replace(/^#/, "").toLowerCase();
  if (/^[0-9a-f]{6}$/.test(s)) return s;
  if (/^[0-9a-f]{3}$/.test(s)) return s.split("").map((c) => c + c).join("");
  return null;
}

/** Nom d'un matériau : « modele-<famille>-<rrggbb> ». */
export function nomMateriau(famille: FamilleExport, hex: string): string {
  return `modele-${famille}-${hexTeinte(hex) ?? "808080"}`;
}

/**
 * Famille par défaut quand la matière n'en porte pas : d'après sa transparence, son métal et le rôle de l'objet.
 * (Toutes les matières de materiaux.ts portent leur famille : ceci ne sert qu'aux modèles .glb du Studio.)
 */
export function familleParDefaut(role: RoleExport, m: { transparent: boolean; opacity: number; metalness: number }): FamilleExport {
  if (m.transparent && m.opacity < 0.6) return "verre";
  if (m.metalness >= 0.5) return "metal";
  switch (role) {
    case "facade": case "soubassement": case "acrotere": return "enduit";
    case "couverture": return "tuile";
    case "terrain": case "haie": case "arbre": return "vegetal";
    case "allee": return "pierre";
    case "terrasse_bois": return "bois";
    case "garage": case "portail": return "enduit";
    case "voiture": return "metal";
    case "dalle": case "terrasse_toit": return "beton";
    case "mur_interieur": case "cloison": case "plafond": return "peinture";
    default: return "autre";
  }
}
