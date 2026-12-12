// src/spaces/copilot/store/repriseSessionGarde.ts
// MISSION-CHAT-3 (confidentialité de la reprise de session) — garde posée UNE fois au démarrage du site, seulement si
// VITE_CHAT_REPRISE_SESSION=actif (voir src/App.tsx) : à chaque état de session (ouverture du site, déconnexion,
// session expirée, connexion d'un autre compte, y compris dans un autre onglet), l'enregistrement local de la reprise
// est retiré s'il n'appartient pas au compte connecté. Sans cette garde, les brouillons d'une personne déconnectée
// restaient dans le stockage du navigateur tant qu'un autre compte n'ouvrait pas MimmozIA.
// La logique (testée) est dans repriseSession.ts : poserGardeReprise / purgerSiEtranger.
import { supabase } from '@/lib/supabaseClient';
import { poserGardeReprise, type AuthReprise, type Stockage } from './repriseSession';

let posee = false;

export function installerGardeRepriseSession(): void {
  if (posee) return;
  posee = true;
  const stockage = (): Stockage | null => { try { return window.localStorage; } catch { return null; } };
  poserGardeReprise(supabase.auth as unknown as AuthReprise, stockage, Date.now);
}
