// supabase/functions/copilot-chat/agent/sortie-ecran.ts — BANQUE-CHAT-PREP-1
// Convention : la clé `affichage` d'une sortie d'outil (premier niveau, hors `data`) est réservée à l'ÉCRAN
// (ex. BANQUE-MOTEUR-1 : `affichage.tresorerie_mensuelle` de calculer_bilan_financier, mois au centime). Elle
// n'est jamais transmise au modèle : ni au tour courant, ni dans le rappel des sorties précédentes, ni en mission.
// Aucun outil ne la produit aujourd'hui : sans clé `affichage`, la sortie est rendue TELLE QUELLE (même objet).
// Module pur.

export function sansAffichage<T>(sortie: T): T {
  if (!sortie || typeof sortie !== 'object' || Array.isArray(sortie) || !Object.hasOwn(sortie, 'affichage')) return sortie;
  const { affichage: _ecran, ...pourModele } = sortie as Record<string, unknown>;
  return pourModele as T;
}
