// supabase/functions/_shared/rendu/venteImages.ts
// =============================================================================
// IMAGES-4 (03/12/2026) — VERROU DE VENTE des images de commercialisation (commande-image-v1). Règles PURES.
// -----------------------------------------------------------------------------
// La vente est FERMÉE par défaut. Elle n'est ouverte pour un compte que si :
//   (a) le module vendu (M14 « Perspective photoréaliste ») est « disponible » dans la grille de prix EN VIGUEUR,
//       lue à la même source de vérité que le configurateur de mission et le devis de mission (MC-0 :
//       `_shared/billing/catalogue.ts`, dont la table billing_catalogue est le miroir testé) — aujourd'hui « bientot » ;
//   (b) OU le compte figure dans la liste d'essai explicite (secret RENDU_COMMANDES_ESSAI : uuid séparés par des
//       virgules, des points-virgules ou des espaces ; toute entrée qui n'est pas un uuid est ignorée).
// Ouvrir la vente à tous = passer M14 à « disponible » dans le catalogue (décision de prix d'Albé, procédure MC-0) ;
// aucun interrupteur de plus à oublier. Liste absente, vide ou illisible → personne en essai.
// =============================================================================
import { moduleMission, type StatutOffre } from '../billing/catalogue.ts';
import { CODE_MODULE_IMAGE, estUuid } from './commandeImage.ts';

/** Raison affichée quand la vente est fermée (action « capacites »). Aucun nom interne. */
export const RAISON_VENTE_FERMEE = 'La commande d’images 4K pour la commercialisation sera bientôt disponible.';
/** Message de refus d'un devis ou d'une confirmation quand la vente est fermée. */
export const MESSAGE_VENTE_FERMEE = 'La commande d’images 4K n’est pas encore ouverte : elle sera bientôt disponible. Aucun jeton n’a été réservé.';

export interface VerrouVente {
  /** Comptes autorisés à commander avant l'ouverture (RENDU_COMMANDES_ESSAI, déjà lu par lireComptesEssai). */
  comptesEssai: readonly string[];
  /** Statut du module vendu ; absent : celui du catalogue en vigueur (tests : on le force). */
  statutModule?: StatutOffre | null;
}

export interface EtatVente {
  ouverte: boolean;
  /** Raison française quand la vente est fermée ; null quand elle est ouverte. */
  raison: string | null;
}

/** Statut du module M14 dans la grille de prix en vigueur ; module absent → null (fermé). */
export function statutModuleImage(): StatutOffre | null {
  return moduleMission(CODE_MODULE_IMAGE)?.statutOffre ?? null;
}

/** Lecture du secret RENDU_COMMANDES_ESSAI : uuid seulement, en minuscules, sans doublon. */
export function lireComptesEssai(brut: string | undefined | null): string[] {
  if (typeof brut !== 'string') return [];
  const ids = brut.split(/[\s,;]+/).map((s) => s.trim().replace(/^["']|["']$/g, '')).filter(estUuid).map((s) => s.toLowerCase());
  return [...new Set(ids)];
}

/** La vente est-elle ouverte pour CE compte ? Fermée par défaut. */
export function etatVente(userId: string, v: VerrouVente): EtatVente {
  const statut = v.statutModule === undefined ? statutModuleImage() : v.statutModule;
  if (statut === 'disponible') return { ouverte: true, raison: null };
  const id = typeof userId === 'string' ? userId.toLowerCase() : '';
  if (estUuid(id) && Array.isArray(v.comptesEssai) && v.comptesEssai.some((c) => typeof c === 'string' && c.toLowerCase() === id)) {
    return { ouverte: true, raison: null };
  }
  return { ouverte: false, raison: RAISON_VENTE_FERMEE };
}
