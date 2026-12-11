// src/lib/maquette3d/finitions.ts
// =============================================================================
// Finitions de la maquette 3D (sols et murs, pièce par pièce) — module PUR, testé par finitions.test.ts.
//
// Un sol et une teinte (ou un revêtement) de murs peuvent être choisis pour chaque pièce. Les murs sont peints FACE
// PAR FACE : une cloison entre le séjour et une chambre prend la couleur du séjour côté séjour, celle de la chambre
// côté chambre ; les façades restent blanches côté extérieur. Sans choix, la maquette garde ses matières d'origine.
// Les finitions voyagent avec la maquette (maquette-3d.json → « finitions ») et se sauvegardent sur l'appareil.
// =============================================================================

export type DessinSol = "parquet" | "carrelage" | "beton" | "marbre" | "moquette" | "terre_cuite";
export type DessinMur = "peinture" | "brique" | "pierre" | "lambris" | "faience" | "beton";

export interface FinitionSol {
  readonly id: string;
  readonly nom: string;
  readonly famille: "Parquet" | "Carrelage" | "Pierre et béton" | "Moquette";
  readonly dessin: DessinSol;
  /** Teinte appliquée au motif (#rrggbb). */
  readonly teinte: string;
  /** Côté (m) d'un module du motif : lame, carreau, dalle. */
  readonly module_m: number;
  readonly rugosite: number;
}

export interface FinitionMur {
  readonly id: string;
  readonly nom: string;
  readonly famille: "Peinture" | "Revêtement";
  readonly dessin: DessinMur;
  readonly teinte: string;
  readonly module_m: number;
}

export const SOLS: readonly FinitionSol[] = [
  { id: "parquet-chene-clair", nom: "Chêne clair", famille: "Parquet", dessin: "parquet", teinte: "#dcb98f", module_m: 1.2, rugosite: 0.5 },
  { id: "parquet-chene", nom: "Chêne naturel", famille: "Parquet", dessin: "parquet", teinte: "#c08a57", module_m: 1.2, rugosite: 0.5 },
  { id: "parquet-chene-fonce", nom: "Chêne fumé", famille: "Parquet", dessin: "parquet", teinte: "#7b5638", module_m: 1.2, rugosite: 0.45 },
  { id: "parquet-blanchi", nom: "Chêne blanchi", famille: "Parquet", dessin: "parquet", teinte: "#e8dccb", module_m: 1.2, rugosite: 0.55 },
  { id: "parquet-gris", nom: "Chêne gris", famille: "Parquet", dessin: "parquet", teinte: "#a8a199", module_m: 1.2, rugosite: 0.55 },
  { id: "carrelage-beige-60", nom: "Grès beige 60 × 60", famille: "Carrelage", dessin: "carrelage", teinte: "#ddd0bd", module_m: 0.6, rugosite: 0.35 },
  { id: "carrelage-blanc-60", nom: "Grès blanc 60 × 60", famille: "Carrelage", dessin: "carrelage", teinte: "#f1efea", module_m: 0.6, rugosite: 0.3 },
  { id: "carrelage-gris-60", nom: "Grès gris clair 60 × 60", famille: "Carrelage", dessin: "carrelage", teinte: "#c4c2bd", module_m: 0.6, rugosite: 0.35 },
  { id: "carrelage-anthracite-60", nom: "Grès anthracite 60 × 60", famille: "Carrelage", dessin: "carrelage", teinte: "#55565a", module_m: 0.6, rugosite: 0.35 },
  { id: "carrelage-grand-120", nom: "Grand format 120 × 120", famille: "Carrelage", dessin: "carrelage", teinte: "#e4ddd2", module_m: 1.2, rugosite: 0.25 },
  { id: "terre-cuite", nom: "Terre cuite 30 × 30", famille: "Carrelage", dessin: "terre_cuite", teinte: "#c27a55", module_m: 0.3, rugosite: 0.7 },
  { id: "beton-cire", nom: "Béton ciré", famille: "Pierre et béton", dessin: "beton", teinte: "#b9b5ae", module_m: 2.4, rugosite: 0.3 },
  { id: "marbre-blanc", nom: "Marbre blanc", famille: "Pierre et béton", dessin: "marbre", teinte: "#f2f0ec", module_m: 1.2, rugosite: 0.12 },
  { id: "moquette-gris", nom: "Moquette grise", famille: "Moquette", dessin: "moquette", teinte: "#8f8f92", module_m: 0.5, rugosite: 1 },
  { id: "moquette-beige", nom: "Moquette sable", famille: "Moquette", dessin: "moquette", teinte: "#cbb99b", module_m: 0.5, rugosite: 1 },
];

export const MURS: readonly FinitionMur[] = [
  { id: "blanc", nom: "Blanc", famille: "Peinture", dessin: "peinture", teinte: "#f7f6f3", module_m: 1 },
  { id: "blanc-casse", nom: "Blanc cassé", famille: "Peinture", dessin: "peinture", teinte: "#eee7da", module_m: 1 },
  { id: "gris-perle", nom: "Gris perle", famille: "Peinture", dessin: "peinture", teinte: "#d7d7d3", module_m: 1 },
  { id: "greige", nom: "Greige", famille: "Peinture", dessin: "peinture", teinte: "#cdc3b3", module_m: 1 },
  { id: "sauge", nom: "Vert sauge", famille: "Peinture", dessin: "peinture", teinte: "#b2bfa6", module_m: 1 },
  { id: "bleu-brume", nom: "Bleu brume", famille: "Peinture", dessin: "peinture", teinte: "#b5c4d1", module_m: 1 },
  { id: "rose-poudre", nom: "Rose poudré", famille: "Peinture", dessin: "peinture", teinte: "#e2c3ba", module_m: 1 },
  { id: "ocre", nom: "Jaune ocre", famille: "Peinture", dessin: "peinture", teinte: "#d6ad5f", module_m: 1 },
  { id: "terracotta", nom: "Terracotta", famille: "Peinture", dessin: "peinture", teinte: "#c27657", module_m: 1 },
  { id: "vert-foret", nom: "Vert forêt", famille: "Peinture", dessin: "peinture", teinte: "#3f5a47", module_m: 1 },
  { id: "bleu-nuit", nom: "Bleu nuit", famille: "Peinture", dessin: "peinture", teinte: "#2f3c55", module_m: 1 },
  { id: "anthracite", nom: "Anthracite", famille: "Peinture", dessin: "peinture", teinte: "#4a4a4f", module_m: 1 },
  { id: "brique", nom: "Brique", famille: "Revêtement", dessin: "brique", teinte: "#ffffff", module_m: 1.2 },
  { id: "pierre", nom: "Pierre", famille: "Revêtement", dessin: "pierre", teinte: "#ffffff", module_m: 1.6 },
  { id: "lambris-chene", nom: "Lambris chêne", famille: "Revêtement", dessin: "lambris", teinte: "#c79d6e", module_m: 1.2 },
  { id: "faience-blanche", nom: "Faïence blanche", famille: "Revêtement", dessin: "faience", teinte: "#f4f4f1", module_m: 0.6 },
  { id: "faience-verte", nom: "Faïence vert d'eau", famille: "Revêtement", dessin: "faience", teinte: "#a9c9bd", module_m: 0.6 },
  { id: "beton-brut", nom: "Béton brut", famille: "Revêtement", dessin: "beton", teinte: "#b4b0aa", module_m: 2.4 },
];

export interface FinitionPiece {
  readonly sol?: string;
  readonly murs?: string;
}
/** Finitions par identifiant de pièce. */
export type Finitions = Readonly<Record<string, FinitionPiece>>;

const SOL_PAR_ID = new Map(SOLS.map((s) => [s.id, s]));
const MUR_PAR_ID = new Map(MURS.map((m) => [m.id, m]));
export const solParId = (id: string | undefined): FinitionSol | undefined => (id ? SOL_PAR_ID.get(id) : undefined);
export const murParId = (id: string | undefined): FinitionMur | undefined => (id ? MUR_PAR_ID.get(id) : undefined);

export function cleFinitions(visiteId: string): string {
  return `mimmoza.maquette3d.finitions.v1.${visiteId}`;
}

const RE_PIECE = /^[^\u0000-\u001f]{1,120}$/;

/** Lit des finitions (fichier publié ou sauvegarde) : seuls les identifiants connus du catalogue sont gardés. */
export function lireFinitions(brut: unknown): Finitions {
  if (!brut || typeof brut !== "object" || Array.isArray(brut)) return {};
  const out: Record<string, FinitionPiece> = {};
  for (const [piece, v] of Object.entries(brut as Record<string, unknown>)) {
    if (!RE_PIECE.test(piece) || piece === "__proto__" || !v || typeof v !== "object") continue;
    const o = v as Record<string, unknown>;
    const sol = typeof o["sol"] === "string" && SOL_PAR_ID.has(o["sol"]) ? o["sol"] : undefined;
    const murs = typeof o["murs"] === "string" && MUR_PAR_ID.has(o["murs"]) ? o["murs"] : undefined;
    if (sol || murs) out[piece] = { ...(sol ? { sol } : {}), ...(murs ? { murs } : {}) };
  }
  return out;
}

/** Applique un choix (sol ou murs) à une liste de pièces ; `null` rend la finition d'origine. */
export function appliquerFinition(f: Finitions, pieces: readonly string[], cle: keyof FinitionPiece, id: string | null): Finitions {
  const out: Record<string, FinitionPiece> = { ...f };
  for (const p of pieces) {
    const actuel: FinitionPiece = { ...(out[p] ?? {}) };
    if (id) (actuel as Record<string, string>)[cle] = id;
    else delete (actuel as Record<string, string>)[cle];
    if (actuel.sol || actuel.murs) out[p] = actuel;
    else delete out[p];
  }
  return out;
}

/** Familles dans l'ordre d'affichage. */
export function parFamille<T extends { famille: string }>(liste: readonly T[]): [string, T[]][] {
  const m = new Map<string, T[]>();
  for (const x of liste) m.set(x.famille, [...(m.get(x.famille) ?? []), x]);
  return [...m.entries()];
}
