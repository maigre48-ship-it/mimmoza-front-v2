// supabase/functions/copilot-chat/agent/commande-module.ts
// =============================================================================
// MISSION-UX-1 (D-MF-2) — bouton « Ajouter ce module » sous un livrable de M07 retiré faute d'achat (logique pure, testée).
// -----------------------------------------------------------------------------
// L'action `commander_module` (contrat de blocs) est émise SEULEMENT par `blocCommanderModule`
// (_shared/mission-file/livrablesM07.ts), donc seulement interrupteur COPILOT_M07_LIVRABLES_ACHETES=actif et module
// « disponible » dans la grille lue. Le clic envoie l'action au chat ; ce module la lit dans le message REÇU (jamais un
// paramètre du modèle) et, comme une demande de document (document-mission.ts), index.ts offre alors `mission_carte`
// seul, IMPOSE l'appel « proposer » au premier tour et pose le module dans le contexte du tour (`mission_carte_commande`).
// L'opération « proposer » coche le module avec ses prérequis (`basculerModule`, règles du configurateur, grille du
// devis) : les PRIX restent ceux du catalogue lu par le configurateur ; l'action n'en porte aucun.
// Interrupteur éteint (COPILOT_M07_LIVRABLES_ACHETES ou COPILOT_MISSION_CARTE), mode sans l'outil : null → rien ne change.
// =============================================================================

import type { GrilleMission } from '../../_shared/billing/catalogue.ts';
import { lireAction, type ModuleImpossible } from '../../_shared/conversation/blocs.ts';
import { basculerModule, estCodeModule } from '../../_shared/mission-carte/configurateur.ts';
import { missionCarteActive } from '../../_shared/config/interrupteurs-figes.ts';
import { m07LivrablesAchetesActif } from '../../_shared/mission-file/livrablesM07.ts';

/** Clé du contexte du tour posée par index.ts (jamais persistée, jamais lue dans l'entrée du modèle). */
export const CLE_COMMANDE_MODULE = 'mission_carte_commande';
/** Nom de l'outil de la mission à la carte (= OUTIL_MISSION_CARTE, testé ; pas d'import : cycle). */
export const OUTIL_COMMANDE_MODULE = 'mission_carte';

export interface CommandeModule {
  /** Code du module à ajouter (catalogue). */
  readonly module: string;
  /** Adresse du terrain portée par le bouton (lue dans M01 de la mission) ; null si absente. */
  readonly adresse: string | null;
}

/** Action « Ajouter ce module » lue dans le message (null sinon, ou si l'action est mal formée). Pure. */
export function commandeModuleDuMessage(texte: string | null | undefined): CommandeModule | null {
  if (typeof texte !== 'string' || !texte.includes('```mimmoza-action')) return null;
  const a = lireAction(texte).action;
  if (!a || a.action !== 'commander_module') return null;
  const m = a.contexte?.module;
  if (!estCodeModule(m)) return null;
  const ad = a.contexte?.adresse;
  return { module: m, adresse: typeof ad === 'string' && ad.trim() ? ad.trim().slice(0, 200) : null };
}

/**
 * Point d'entrée d'index.ts : commande de CE tour. null si l'un des interrupteurs (COPILOT_M07_LIVRABLES_ACHETES,
 * COPILOT_MISSION_CARTE) est éteint ou si l'outil n'est pas offert dans ce mode.
 */
export function commandeModuleDuTour(p: {
  message: string; outilsDisponibles: readonly string[]; lire: (cle: string) => string | undefined;
}): CommandeModule | null {
  if (!m07LivrablesAchetesActif(p.lire) || !missionCarteActive(p.lire) || !p.outilsDisponibles.includes(OUTIL_COMMANDE_MODULE)) return null;
  return commandeModuleDuMessage(p.message);
}

/** Lit la valeur posée dans le contexte du tour (sans confiance). */
export function commandeDuContexte(valeur: unknown): CommandeModule | null {
  if (!valeur || typeof valeur !== 'object' || Array.isArray(valeur)) return null;
  const v = valeur as Record<string, unknown>;
  if (!estCodeModule(v.module)) return null;
  return { module: v.module, adresse: typeof v.adresse === 'string' && v.adresse.trim() ? v.adresse.trim().slice(0, 200) : null };
}

/**
 * Sélection de départ du configurateur : le module demandé et ses prérequis obligatoires, par les règles du
 * configurateur (`basculerModule`) dans la grille du devis. Module non cochable ici (bientôt, retiré, impossible) :
 * sélection vide et raison dans `refus` (rien n'est ajouté d'office).
 */
export function selectionCommandeModule(c: CommandeModule, impossibles: readonly ModuleImpossible[] = [], grille?: GrilleMission): { selection: string[]; refus: string | null } {
  const b = basculerModule([], c.module, true, impossibles, grille);
  return b.refus ? { selection: [], refus: b.refus } : { selection: b.selection, refus: null };
}

/** Consigne du tour (partie variable du prompt : aucun golden concerné). */
export function consigneCommandeModule(c: CommandeModule): string {
  return [
    `# AJOUT DE MODULE DEMANDÉ (bouton « Ajouter ce module », module ${c.module})`,
    'Appelle `mission_carte` avec operation « proposer »' + (c.adresse ? ` et l’adresse « ${c.adresse} »` : ' et l’adresse du terrain donnée plus haut dans la conversation') + '. Le serveur coche lui-même ce module avec ses prérequis.',
    '- Aucun prix ni total de tête : ceux du configurateur seulement. Rien n’est réservé ni débité avant « Valider la mission » puis la confirmation.',
    '- Ensuite, réponds en 2 ou 3 lignes : le module ajouté, le total affiché par le configurateur, et qu’il faut cliquer « Valider la mission ». Ne dis jamais que la mission a démarré.',
  ].join('\n');
}
