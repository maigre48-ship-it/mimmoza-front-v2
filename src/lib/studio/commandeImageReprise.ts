// src/lib/studio/commandeImageReprise.ts
// =============================================================================
// IMAGES-FILM-1 (12/12/2026) — REPRISE D'UNE COMMANDE D'IMAGES INTERROMPUE (règle PURE, sans réseau ni horloge).
//
// Avant ce lot : la carte « Version 4K » (CarteCommandeImage) ne retrouve une commande en cours que par la mémoire du
// NAVIGATEUR (localStorage, clé par aperçu). Autre appareil, autre navigateur ou stockage vidé : la commande en cours
// (jetons RÉSERVÉS) n'est plus montrée, et la carte propose un nouveau devis pour le même aperçu.
// Ici : parmi les commandes du compte (table `rendu_commandes`, lue sous l'identité du propriétaire), la commande EN
// COURS la plus récente de CET aperçu est reprise. Une commande finie (livrée, en échec, annulée) n'est jamais reprise
// ici : « Nouvelle commande » reste possible. Aucune écriture, aucun prix.
// =============================================================================

/** Statuts d'une commande encore en cours (jetons réservés, règlement non fait). */
export const STATUTS_COMMANDE_EN_COURS: readonly string[] = ['reservee', 'soumise'];

const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const estObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Identifiant de la commande à reprendre pour l'aperçu `sourceId`, ou null. `lignes` : lignes de `rendu_commandes`
 * (id, source_travail_id, statut, cree_le) lues sans confiance ; une ligne illisible est ignorée.
 */
export function commandeAReprendre(lignes: unknown, sourceId: string): string | null {
  if (!Array.isArray(lignes) || !RE_UUID.test(sourceId)) return null;
  let retenue: { id: string; cree: number } | null = null;
  for (const l of lignes) {
    if (!estObj(l) || typeof l.id !== 'string' || !RE_UUID.test(l.id)) continue;
    if (l.source_travail_id !== sourceId || typeof l.statut !== 'string' || !STATUTS_COMMANDE_EN_COURS.includes(l.statut)) continue;
    const cree = typeof l.cree_le === 'string' ? Date.parse(l.cree_le) : Number.NaN;
    if (!Number.isFinite(cree)) continue;
    if (!retenue || cree > retenue.cree) retenue = { id: l.id, cree };
  }
  return retenue ? retenue.id : null;
}

export const NOTE_COMMANDE_RETROUVEE = 'Commande en cours retrouvée sur votre compte : elle est reprise ici, sans nouvelle réservation.';
