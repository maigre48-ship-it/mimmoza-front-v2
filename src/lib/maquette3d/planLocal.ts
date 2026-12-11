// src/lib/maquette3d/planLocal.ts
// =============================================================================
// « Plan → visite 3D » : passage du fichier choisi sur l'accueil à la page /maquette-3d, et mémoire LOCALE des
// maquettes obtenues (le plan est lu sur l'appareil, rien n'est envoyé au serveur ni débité en jetons).
// Les 5 dernières maquettes sont gardées sur l'appareil pour qu'un rechargement de page ne les perde pas.
// =============================================================================

import type { Maquette } from "./modele";

export const FORMATS_PLAN_3D = ".pdf,.dxf";
export const TAILLE_MAX_PLAN_3D = 80 * 1024 * 1024;
const PREFIXE = "mimmoza.maquette3d.plan.v1.";
const INDEX = "mimmoza.maquette3d.plans.v1";
const GARDEES = 5;

export function planAccepte(nom: string): boolean {
  return /\.(pdf|dxf)$/i.test(nom);
}

/** Refus lisible avant toute lecture (format, taille), ou null. */
export function refusPlan(f: { name: string; size: number }): string | null {
  if (!planAccepte(f.name)) return "Format non pris en charge : choisissez un plan PDF (vectoriel) ou DXF. Pour une photo ou un scan, déposez-le dans le chat.";
  if (f.size > TAILLE_MAX_PLAN_3D) return "Plan trop lourd pour être lu sur cet appareil (plus de 80 Mo) : déposez-le dans le chat.";
  if (f.size === 0) return "Ce fichier est vide.";
  return null;
}

// Fichier choisi sur l'accueil, repris par /maquette-3d (navigation dans l'application, sans rechargement).
let enAttente: File | null = null;
export function deposerPlanEnAttente(f: File): void {
  enAttente = f;
}
export function prendrePlanEnAttente(): File | null {
  const f = enAttente;
  enAttente = null;
  return f;
}

export interface PlanMemorise {
  readonly id: string;
  readonly fichier: string;
  readonly date: string;
  readonly statut: string;
  readonly constats: readonly string[];
  readonly maquette: Maquette;
}

export function nouvelIdPlan(): string {
  return `p${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`;
}

export function idPlanValide(id: string | undefined): id is string {
  return !!id && /^p[a-z0-9]{4,20}$/.test(id);
}

function lireIndex(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(INDEX) ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/** Mémorise la maquette (les plus anciennes au-delà de 5 sont effacées). Faux si l'appareil refuse (navigation privée, place). */
export function memoriserPlan(p: PlanMemorise): boolean {
  try {
    const index = [p.id, ...lireIndex().filter((x) => x !== p.id)];
    for (const vieux of index.slice(GARDEES)) localStorage.removeItem(PREFIXE + vieux);
    localStorage.setItem(PREFIXE + p.id, JSON.stringify(p));
    localStorage.setItem(INDEX, JSON.stringify(index.slice(0, GARDEES)));
    return true;
  } catch {
    return false;
  }
}

export function relirePlan(id: string): PlanMemorise | null {
  try {
    const brut = localStorage.getItem(PREFIXE + id);
    if (!brut) return null;
    const v = JSON.parse(brut) as PlanMemorise;
    return v && v.id === id && v.maquette && Array.isArray(v.maquette.pieces) ? v : null;
  } catch {
    return null;
  }
}
