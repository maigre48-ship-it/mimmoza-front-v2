/* src/spaces/marchand/shared/marchandDealsSync.branchement.ts — DEALS-BASE-2
 *
 * Branche le moteur (marchandDealsSync.ts) sur le vrai navigateur : client Supabase, localStorage, store du snapshot,
 * compte courant, événements « online » / « focus », minuterie de 30 s.
 *
 * Interrupteur VITE_DEALS_EN_BASE ÉTEINT (défaut) : demarrerSynchroDealsSiActive() ne fait RIEN (aucun observateur,
 * aucune protection, aucun abonnement, aucune requête) et synchroDealsDemarree() vaut false → la déconnexion ne
 * change pas.
 */

import { supabase } from "@/lib/supabase";
import { getCurrentUserId } from "@/lib/auth/currentUser";
import { enregistrerProtectionPurge } from "@/lib/storage/userScopedStorage";
import { dealsEnBaseActif } from "./marchandDealsBase";
import {
  creerSynchroDeals,
  EVENEMENT_SYNCHRO,
  type ClientDealsSync,
  type ResultatImportNu,
  type StatutSynchro,
  type SynchroDeals,
} from "./marchandDealsSync";
import {
  appliquerSnapshotMarchandDepuisBase,
  definirObservateurEcritureMarchand,
  readMarchandSnapshot,
} from "./marchandSnapshot.store";

const INTERVALLE_ESSAIS_MS = 30_000;
const INTERVALLE_LECTURE_FOCUS_MS = 60_000;
export const DELAI_ENVOI_AVANT_DECONNEXION_MS = 5_000;

let synchro: SynchroDeals | null = null;
let derniereLecture = 0;

/** Vrai seulement si l'interrupteur est allumé ET la synchronisation lancée. */
export function synchroDealsDemarree(): boolean {
  return synchro !== null;
}

export function statutSynchroDeals(): StatutSynchro | null {
  return synchro ? synchro.statut() : null;
}

export function marquerConflitsDealsVus(): void {
  synchro?.marquerConflitsVus();
}

// DEALS-BASE-3 (D5) : ancienne clé nue « mimmoza.marchand.snapshot.v1 » (deals écrits sans compte dans ce navigateur).
// Rien d'automatique : l'indicateur propose « Importer N deals trouvés sur ce navigateur ? » ; sans synchro (interrupteur
// éteint), ces fonctions ne font rien.

/** Nombre de deals proposés à l'import (null : rien à proposer, ou interrupteur éteint). */
export function propositionImportDealsNavigateur(): { n: number } | null {
  return synchro ? synchro.propositionImportNu() : null;
}

/** « Importer » : copie les deals de la clé nue dans le compte, les envoie en base ; clé nue retirée après confirmation. */
export async function importerDealsNavigateur(): Promise<ResultatImportNu | null> {
  return synchro ? synchro.importerNu() : null;
}

/** « Plus tard » : masque la proposition jusqu'à la prochaine connexion. */
export function masquerImportDealsNavigateur(): void {
  synchro?.masquerImportNu();
}

/** « Ne plus proposer » : pour ce contenu de la clé nue (qui reste dans le navigateur, intacte). */
export function refuserImportDealsNavigateur(): void {
  synchro?.refuserImportNu();
}

/** À appeler une fois au montage de l'application (AppShell). Sans effet si l'interrupteur est éteint. */
export function demarrerSynchroDealsSiActive(): void {
  if (synchro || !dealsEnBaseActif() || typeof window === "undefined") return;

  const s = creerSynchroDeals({
    client: supabase as unknown as ClientDealsSync,
    stockage: window.localStorage,
    lireCache: readMarchandSnapshot,
    appliquerCache: appliquerSnapshotMarchandDepuisBase,
    utilisateurCourant: getCurrentUserId,
    enLigne: () => (typeof navigator === "undefined" ? true : navigator.onLine !== false),
    notifier: (statut) => window.dispatchEvent(new CustomEvent<StatutSynchro>(EVENEMENT_SYNCHRO, { detail: statut })),
  });
  synchro = s;

  definirObservateurEcritureMarchand((avant, apres) => s.noterEcriture(avant, apres));
  enregistrerProtectionPurge((cleBase) => s.cleProtegee(cleBase));

  // Connexion / déconnexion. Les appels Supabase sont différés (setTimeout) : appeler le client DANS le rappel
  // d'onAuthStateChange peut bloquer supabase-js ; le différé laisse aussi AppShell poser l'id courant d'abord.
  supabase.auth.onAuthStateChange((_evenement, session) => {
    const id = session?.user?.id ?? null;
    setTimeout(() => {
      if (id && id !== s.utilisateur()) {
        derniereLecture = Date.now();
        void s.demarrerSession(id);
      } else if (!id && s.utilisateur()) {
        s.arreter(); // la file et le cache restent dans le navigateur : envoyés à la prochaine connexion
      }
    }, 0);
  });

  window.addEventListener("online", () => {
    if (!s.utilisateur()) return;
    derniereLecture = Date.now();
    void s.rafraichir().then(() => s.vider());
  });
  window.addEventListener("offline", () => void s.vider());
  window.addEventListener("focus", () => {
    if (!s.utilisateur() || Date.now() - derniereLecture < INTERVALLE_LECTURE_FOCUS_MS) return;
    derniereLecture = Date.now();
    void s.rafraichir().then(() => s.vider());
  });
  window.setInterval(() => {
    if (s.utilisateur() && s.statut().enAttente > 0) void s.vider();
  }, INTERVALLE_ESSAIS_MS);
}

/**
 * À appeler AVANT supabase.auth.signOut() : envoie la file (5 s au plus). S'il reste des modifications non
 * enregistrées en ligne, demande confirmation. Renvoie false si l'utilisateur préfère rester connecté.
 * Rien n'est purgé : ce qui reste part à la prochaine connexion dans ce navigateur.
 */
export async function viderDealsAvantDeconnexion(): Promise<boolean> {
  if (!synchro) return true;
  const { restant } = await synchro.viderAvantDeconnexion(DELAI_ENVOI_AVANT_DECONNEXION_MS);
  if (restant === 0) return true;
  return window.confirm(
    `${restant} deal(s) modifié(s) ne sont pas encore enregistrés en ligne.\n` +
      "Ils restent dans ce navigateur et partiront à votre prochaine connexion ici.\n\n" +
      "Se déconnecter quand même ?",
  );
}
