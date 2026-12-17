// src/spaces/banque/interrupteurs.ts
// =============================================================================
// BANQUE-ESPACE-1 (17/12/2026) — interrupteurs de l'espace Banque (/banque).
//
//   VITE_ESPACE_BANQUE        variable du site (Vercel), lue au build. Seule la
//                             valeur « actif » ouvre l'espace ; absente, vide ou
//                             toute autre valeur : /banque affiche « Bientôt
//                             disponible », exactement comme avant ce lot.
//
//   ENRICHISSEMENT_SERVEUR_BANQUE
//                             constante ÉTEINTE. Le bouton « Lancer l'analyse »
//                             appelait banque-operation-enrich-v1, qui écrit dans
//                             banque_dossiers avec la clé de service SANS contrôler
//                             le propriétaire (upsert « merge-duplicates » par id :
//                             un utilisateur connecté peut réécrire ou s'approprier
//                             le dossier d'un autre). Tant que la fonction n'est pas
//                             corrigée, l'espace reste 100 % local (localStorage) :
//                             aucune écriture en base depuis /banque.
// Module PUR (testé par node --test) : aucune dépendance au DOM ni à Supabase.
// =============================================================================

/** Lit l'interrupteur dans un objet d'environnement (import.meta.env au build). */
export function espaceBanqueActif(env: Readonly<Record<string, unknown>> | undefined | null): boolean {
  return env?.VITE_ESPACE_BANQUE === "actif";
}

const envBuild = (import.meta as unknown as { env?: Record<string, unknown> }).env;

/** true seulement si VITE_ESPACE_BANQUE=actif au build du site. */
export const ESPACE_BANQUE_ACTIF: boolean = espaceBanqueActif(envBuild);

/** Éteint : aucun appel à banque-operation-enrich-v1 (voir en-tête). */
export const ENRICHISSEMENT_SERVEUR_BANQUE = false as boolean;

export const MESSAGE_ENRICHISSEMENT_SUSPENDU =
  "Analyse automatique (Géorisques, DVF, marché) momentanément suspendue : la fonction serveur doit d'abord être sécurisée. " +
  "Les saisies du dossier, le score et la note de comité restent disponibles.";
