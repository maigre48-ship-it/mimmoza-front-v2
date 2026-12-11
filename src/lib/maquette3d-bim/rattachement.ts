// src/lib/maquette3d-bim/rattachement.ts — MAQUETTE-BIM-1 (11/12/2026)
// =============================================================================
// Objet de la scène → postes du quantitatif (module PUR, sans three.js : il lit la marque userData.mz déjà posée par
// la scène pour l'export .glb — rolesExport.ts — complétée par le niveau de ses parents).
//   rattacher(marque, quantitatif) → postes de l'objet, le principal d'abord (sa couleur en vue BIM),
//   ou « hors DPGF » (mobilier), ou « aucun ».
// =============================================================================

import type { RoleExport } from "../maquette3d/rolesExport";
import type { CibleObjet, PosteMaquette, QuantitatifMaquette } from "./quantitatifMaquette";

/** Marque d'un objet (userData.mz et niveau hérité des parents). Champs inconnus ignorés. */
export interface MarqueObjet {
  readonly role?: string;
  readonly detail?: string;
  readonly niveau?: number;
  readonly piece?: string;
  readonly pieces?: readonly string[];
  readonly face?: string;
  readonly meuble?: string;
  readonly catalogue?: string;
  readonly interface?: boolean;
}

export type Rattachement =
  | { readonly type: "postes"; readonly postes: readonly PosteMaquette[] }
  | { readonly type: "hors-dpgf"; readonly raison: string }
  | { readonly type: "aucun" };

const HORS_DPGF: ReadonlySet<string> = new Set(["meuble", "voiture", "jardin"]);

export const LIBELLES_ROLES: Readonly<Partial<Record<RoleExport, string>>> = {
  facade: "Mur de façade", soubassement: "Soubassement", mur_interieur: "Mur intérieur", cloison: "Cloison", sol: "Sol", plafond: "Plafond",
  dalle: "Dalle", toiture: "Toiture", couverture: "Couverture", rive: "Rive de toit", acrotere: "Acrotère", terrasse_toit: "Toiture-terrasse",
  menuiserie: "Menuiserie", vitrage: "Vitrage", volet: "Volet", garde_corps: "Garde-corps", porte_entree: "Porte d’entrée",
  porte_interieure: "Porte intérieure", escalier: "Escalier", meuble: "Meuble", jardin: "Mobilier de jardin", terrain: "Terrain", allee: "Allée",
  terrasse_bois: "Terrasse bois", haie: "Haie", arbre: "Arbre", cloture: "Clôture", piscine: "Piscine", garage: "Garage", portail: "Portail",
  voiture: "Voiture", autre: "Élément",
};

export function correspond(c: CibleObjet, m: MarqueObjet): boolean {
  if (!m.role || !(c.roles as readonly string[]).includes(m.role)) return false;
  if (c.niveau !== undefined && m.niveau !== c.niveau) return false;
  if (c.meubles && (!m.meuble || !c.meubles.includes(m.meuble))) return false;
  if (!c.meubles && m.meuble) return false; // un meuble ne répond qu'aux cibles qui le nomment
  if (c.details && (!m.detail || !c.details.includes(m.detail))) return false;
  if (c.saufDetails && m.detail && c.saufDetails.includes(m.detail)) return false;
  if (c.faces && (!m.face || !(c.faces as readonly string[]).includes(m.face))) return false;
  if (c.facade === true && !m.face) return false;
  if (c.facade === false && m.face) return false;
  if (c.pieces) {
    const siennes = [...(m.piece ? [m.piece] : []), ...(m.pieces ?? [])];
    if (!siennes.some((p) => c.pieces!.includes(p))) return false;
  }
  return true;
}

/** Index des postes par rôle ciblé (à calculer une fois par quantitatif). */
export function indexerPostes(q: QuantitatifMaquette): ReadonlyMap<string, readonly { poste: PosteMaquette; cible: CibleObjet }[]> {
  const idx = new Map<string, { poste: PosteMaquette; cible: CibleObjet }[]>();
  for (const poste of q.postes) {
    for (const cible of poste.cibles) {
      for (const r of cible.roles) {
        const l = idx.get(r) ?? [];
        l.push({ poste, cible });
        idx.set(r, l);
      }
    }
  }
  return idx;
}

export function rattacher(m: MarqueObjet | null, q: QuantitatifMaquette, index = indexerPostes(q)): Rattachement {
  if (!m || m.interface || !m.role) return { type: "aucun" };
  const rangs = new Map<PosteMaquette, number>();
  for (const { poste, cible } of index.get(m.role) ?? []) {
    if (!correspond(cible, m)) continue;
    const r = rangs.get(poste);
    if (r === undefined || cible.rang < r) rangs.set(poste, cible.rang);
  }
  if (rangs.size) {
    const postes = [...rangs.entries()].sort((a, b) => a[1] - b[1] || a[0].lot.localeCompare(b[0].lot) || a[0].id.localeCompare(b[0].id)).map(([p]) => p);
    return { type: "postes", postes };
  }
  if (HORS_DPGF.has(m.role) || m.meuble) return { type: "hors-dpgf", raison: "Mobilier et équipement non immobilier : hors marché de travaux, non chiffré." };
  return { type: "aucun" };
}

/** Titre lisible d'un objet : « Mur de façade · R+1 · face S ». */
export function titreObjet(m: MarqueObjet, libelleNiveau: (n: number) => string, titrePiece?: (id: string) => string | undefined): string {
  const morceaux = [LIBELLES_ROLES[m.role as RoleExport] ?? "Élément"];
  if (m.niveau !== undefined) morceaux.push(libelleNiveau(m.niveau));
  const piece = m.piece ? titrePiece?.(m.piece) : undefined;
  if (piece) morceaux.push(piece);
  if (m.face) morceaux.push(`face ${m.face}`);
  return morceaux.join(" · ");
}
