// supabase/functions/copilot-chat/agent/mission-m07.ts
// =============================================================================
// MISSION-M07-1 — ouverture de M07 « Conception 3D, plans, IFC et DPGF par le moteur » dans la mission à la carte.
// -----------------------------------------------------------------------------
// INTERRUPTEUR : COPILOT_MISSION_M07=actif (ÉTEINT par défaut). Éteint, `avecMissionM07` rend les dépendances TELLES
// QUELLES (même objet) : M07 reste « bientôt », catalogue, devis et goldens inchangés.
//
// Allumé :
//   · une sélection qui contient M07 est chiffrée dans la grille candidate 2026-12-c-m07 (_shared/billing/grille-m07.ts :
//     M07 disponible, PRIX INCHANGÉ, 49 € HT = 490 jetons) ;
//   · M07 n'est vendu que si le serveur peut l'exécuter : sinon « impossible ici » avec la raison (jamais vendu pour
//     rien, jamais d'échec silencieux) — tâche de fond (COPILOT_MISSION_ASYNC + secret de la route planifiée), exécutant
//     moteur (COPILOT_MISSION_MOTEUR_DOSSIER), cœur de projet v2 (PROJET_CORE_ACCEPTER_V2=1) ;
//   · préalable de M07 (avant tout démarrage) : parcelle identifiée (M01), programme livré (M06), demande `dossier-projet`
//     constructible ; sinon panne DITE, rien de montré → remboursé (règle d'Albé) ;
//   · exécution : exécutant long existant (`_shared/mission-file/dossierMoteur.ts`, PARCOURS-INTEGRATION-1/2) : version
//     de projet SANS bâtiment écrite par le pont, travail déposé dans la file du moteur, état « en attente du moteur »,
//     24 h sans prise en charge → arrêté, remboursé (tranche.ts) ; fin → dossier projet + second bilan + alertes de gabarit.
// =============================================================================

import { CODE_M07 } from '../../_shared/billing/grille-m07.ts';
import { missionM07Active } from '../../_shared/config/interrupteurs-figes.ts';
import type { CodeModule } from '../../_shared/billing/catalogue.ts';
import { PanneModule, type Prealable } from '../../_shared/mission-carte/execution.ts';
import { missionAsyncActive } from '../../_shared/mission-file/fond.ts';
import { moteurDossierActif } from '../../_shared/mission-file/dossierMoteur.ts';
import { SECRET_ACCEPTER_V2, sortiesDepuisLivres } from '../../_shared/mission-file/pontProjet.ts';
import { demandeDossierProjetDepuisMission } from '../../_shared/projet/pontMission.ts';
import type { DependancesMissionCarte } from './mission-carte.ts';
// PARCOURS-INTEGRATION-6 (interrupteur COPILOT_M07_VERSION_ATELIER, éteint : objet `m07` identique à avant).
import { m07VersionAtelierActive } from '../../_shared/mission-file/pontAtelier.ts';
// TOUT-EN-LIGNE-1 : M07 = maquette 3D proposée (interrupteur COPILOT_M07_MAQUETTE, inerte sans COPILOT_MAQUETTE_3D).
import { grilleUniqueActive } from '../../_shared/billing/catalogue.ts';
import { m07MaquetteActive } from './mission-m07-maquette.ts';

export { INTERRUPTEUR_MISSION_M07 } from '../../_shared/billing/grille-m07.ts';
export { missionM07Active } from '../../_shared/config/interrupteurs-figes.ts';

/** Longueur minimale du secret de la route planifiée (même règle que mission-fond.ts). */
const SECRET_FOND = 'COPILOT_MISSION_FOND_SECRET';
const SECRET_FOND_MIN = 32;

/**
 * Raison pour laquelle M07 ne peut PAS s'exécuter sur ce serveur (null : il le peut). Lue dans l'environnement de la
 * fonction ; texte destiné à l'utilisateur (aucun nom de secret).
 */
export function raisonM07Impossible(lire: (k: string) => string | undefined, o: { readonly fond?: boolean } = {}): string | null {
  if (!missionAsyncActive(lire) || o.fond === false) return 'exécution en tâche de fond non ouverte sur ce serveur';
  if ((lire(SECRET_FOND) ?? '').trim().length < SECRET_FOND_MIN) return 'reprise planifiée des missions non configurée sur ce serveur';
  if (!moteurDossierActif(lire)) return 'service moteur (maquette, plans, IFC, DPGF) non branché sur ce serveur';
  if (lire(SECRET_ACCEPTER_V2) !== '1') return 'enregistrement du projet (version sans bâtiment) pas encore ouvert sur ce serveur';
  return null;
}

/**
 * Préalable de M07 : parcelle (M01) et programme (M06) livrés, demande `dossier-projet` constructible. Lève une
 * PanneModule motivée (rien de montré → remboursé) ; sinon rien. Pur (aucune E/S).
 */
export const prealableM07: Prealable = async ({ livres }) => {
  const m01 = livres.get('M01')?.donnees as Record<string, unknown> | undefined;
  if (!m01 || typeof m01.idu !== 'string' || !m01.idu) throw new PanneModule('préalable de M07 : parcelle non identifiée (M01 non livré)');
  const m06 = livres.get('M06')?.donnees as Record<string, unknown> | undefined;
  if (!m06) throw new PanneModule('préalable de M07 : programme (M06) non livré');
  const d = demandeDossierProjetDepuisMission(sortiesDepuisLivres(livres));
  if (!d.ok) throw new PanneModule(`préalable de M07 : dossier projet impossible — ${d.raisons.join(' ; ')}`.slice(0, 400));
  return undefined;
};

/** Préalables ajoutés par l'interrupteur (route planifiée et chat) ; {} éteint. */
export function prealablesM07(lire: (k: string) => string | undefined): Partial<Record<CodeModule, Prealable>> {
  // TOUT-EN-LIGNE-1 : M07 = maquette proposée → pas de préalable du service moteur.
  if (m07MaquetteActive(lire)) return {};
  return missionM07Active(lire) ? { [CODE_M07]: prealableM07 } : {};
}

/**
 * Ajoute l'ouverture de M07 aux dépendances réelles de l'outil `mission_carte` (après `avecMissionDeFond`). Éteint, ou
 * sans mode réel : MÊME objet rendu.
 */
export function avecMissionM07(deps: DependancesMissionCarte, lire: (k: string) => string | undefined): DependancesMissionCarte {
  const reel = deps.reel;
  // TOUT-EN-LIGNE-1 (COPILOT_M07_MAQUETTE + COPILOT_MAQUETTE_3D ; éteints : ligne sans effet) : M07 = maquette proposée.
  if (reel && m07MaquetteActive(lire)) return avecM07Maquette(deps);
  if (!reel || !missionM07Active(lire)) return deps;
  const prealables = reel.prealables;
  return {
    ...deps,
    reel: {
      ...reel,
      m07: {
        raisonImpossible: raisonM07Impossible(lire, { fond: !!reel.fond }),
        // PARCOURS-INTEGRATION-6 : M07 écrit sa maquette comme version de l'Atelier (PONT-M07-ATELIER-1) → le devis de
        // M14 / M15 peut proposer « Maquette produite par M07 (à venir) ». Éteint : clé absente (objet d'avant).
        ...(m07VersionAtelierActive(lire) ? { versionAtelier: true as const } : {}),
      },
      prealables: (v) => ({ ...(prealables ? prealables(v) : {}), [CODE_M07]: prealableM07 }),
    },
  };
}

/**
 * TOUT-EN-LIGNE-1 — M07 « maquette 3D proposée » (interrupteur COPILOT_M07_MAQUETTE, avec COPILOT_MAQUETTE_3D). Remplace le
 * chemin du service moteur. L'exécutant est posé par `executeursReels` (chat, reprise et mission de fond) ; ici, seulement
 * le choix de la grille :
 *   · grille unique 2026-12-h ACTIVE : `m07` posé sans raison d'impossibilité (M07 y est « disponible ») ;
 *   · sinon : `m07` RETIRÉ — M07 est chiffré dans la grille ACTIVE (vendable seulement si elle le dit « disponible », par
 *     exemple après une publication depuis Administration › Tarifs), jamais dans la grille candidate 2026-12-c-m07 que la
 *     base refuse.
 */
export function avecM07Maquette(deps: DependancesMissionCarte): DependancesMissionCarte {
  const reel = deps.reel;
  if (!reel) return deps;
  const { m07: _ancien, ...reste } = reel;
  return { ...deps, reel: { ...reste, ...(grilleUniqueActive() ? { m07: { raisonImpossible: null } } : {}) } };
}
