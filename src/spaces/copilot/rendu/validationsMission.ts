// src/spaces/copilot/rendu/validationsMission.ts
// =============================================================================
// MISSION-ECARTS-1 (point 1) — validations de mission à la carte PRÉSENTES DANS LE FIL de la conversation.
// Constat du 18/12 (Ascain) : après rechargement, le configurateur déjà validé se réaffichait avec sa sélection de DÉPART
// (« Total : 1 190 jetons · Pack Faisabilité ») et un bouton « Valider la mission », alors que la validation envoyée
// portait 14 modules et 11 830 jetons. Le configurateur relit désormais SA validation (même `missionId`) dans les messages
// de l'utilisateur : il s'affiche validé, en lecture seule, avec la sélection et le total réellement réservés.
// Pur : lecture du bloc ```mimmoza-action``` par `lireValidation` (le même lecteur que le serveur).
// =============================================================================
import { createContext } from 'react';
import { lireValidation, type ValidationMission } from '@shared/mission-carte/configurateur';

/** Validations du fil, par identifiant de mission (la première validation d'une mission l'emporte). */
export function validationsMissionDuFil(messages: readonly { readonly role: string; readonly text?: string | null }[]): ReadonlyMap<string, ValidationMission> {
  const m = new Map<string, ValidationMission>();
  for (const x of messages) {
    if (x.role !== 'user' || typeof x.text !== 'string' || !x.text.includes('```mimmoza-action')) continue;
    const v = lireValidation(x.text);
    if (v && !m.has(v.missionId)) m.set(v.missionId, v);
  }
  return m;
}

/** Fourni par le fil du chat (CopilotChat) ; vide par défaut (tests, démonstration) : affichage d'avant. */
export const ValidationsMissionDuFil = createContext<ReadonlyMap<string, ValidationMission>>(new Map());
