// src/lib/studio/commandeImage.ts
// IMAGES-1 — commande d'images de commercialisation, liée au client Supabase du site (logique : commandeImageLogique.ts).
import { supabase } from '@/lib/supabaseClient';
import { clientCommandeImage, FONCTION_COMMANDE_IMAGE } from './commandeImageLogique';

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
