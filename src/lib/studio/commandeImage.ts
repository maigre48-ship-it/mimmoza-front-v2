// src/lib/studio/commandeImage.ts
// IMAGES-1 — commande d'images de commercialisation, liée au client Supabase du site (logique : commandeImageLogique.ts).
import { supabase } from '@/lib/supabaseClient';
import { clientCommandeImage, FONCTION_COMMANDE_IMAGE } from './commandeImageLogique';

import { commandeAReprendre, STATUTS_COMMANDE_EN_COURS } from './commandeImageReprise';
export * from './commandeImageLogique';

/** Le corps JSON d'une réponse d'erreur (402, 409…) est relu : il porte le message à afficher. */
export const commandeImage = clientCommandeImage(async (corps) => {
  const { data, error } = await supabase.functions.invoke(FONCTION_COMMANDE_IMAGE, { body: corps });
  if (!error) return (data ?? {}) as Record<string, unknown>;
  const reponse = (error as { context?: Response }).context;
  if (reponse && typeof reponse.json === 'function') {
    try { return (await reponse.json()) as Record<string, unknown>; } catch { /* corps illisible */ }
  }
  throw error;
});

/**
 * IMAGES-2 — solde en jetons pour le devis (même compteur que « Mon compte » : credit_accounts.current_credits).
 * null quand il est illisible (pas de session, erreur, pas de compte) : rien n'est affirmé, la confirmation tranche
 * (contrairement à fetchBalance, qui renvoie 0 et ferait croire à un solde insuffisant).
 */
export async function lireSoldeJetons(): Promise<number | null> {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return null;
    const { data, error } = await supabase.from('credit_accounts').select('current_credits').eq('user_id', user.id).maybeSingle();
    if (error || !data) return null;
    const n = (data as { current_credits: unknown }).current_credits;
    return typeof n === 'number' && Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}

/**
 * IMAGES-FILM-1 — commande d'images EN COURS de cet aperçu, retrouvée sur le compte (table `rendu_commandes`, lecture
 * du propriétaire par RLS) quand le navigateur n'en a plus la mémoire. null : aucune, ou lecture impossible (la carte
 * garde alors son comportement d'avant). Aucune écriture.
 */
export async function retrouverCommandeImage(sourceId: string): Promise<string | null> {
  try {
    const { data, error } = await supabase.from('rendu_commandes').select('id, source_travail_id, statut, cree_le')
      .eq('source_travail_id', sourceId).in('statut', [...STATUTS_COMMANDE_EN_COURS]).order('cree_le', { ascending: false }).limit(5);
    return error ? null : commandeAReprendre(data, sourceId);
  } catch {
    return null;
  }
}
