// supabase/functions/copilot-chat/agent/mission-film.ts
// =============================================================================
// FILM-MISSION-1 (L3) — ouverture de M15 « Film 60 s » dans la mission à la carte (modèle : mission-m07.ts).
// -----------------------------------------------------------------------------
// INTERRUPTEUR : COPILOT_MISSION_FILM=actif (ÉTEINT par défaut). Éteint, `avecMissionFilm` rend les dépendances TELLES
// QUELLES (même objet) : M15 reste « bientôt », catalogue, devis, goldens et missions identiques (eteint-avant.json).
//
// Allumé :
//   · une sélection qui contient M15 est chiffrée dans la grille candidate 2026-12-f (_shared/billing/grille-film.ts :
//     M07 et M15 disponibles, PRIX INCHANGÉS : M15 = 1 490 € HT = 14 900 jetons) ;
//   · M15 n'est vendu que si le serveur peut le faire : sinon « impossible ici » AVEC la raison (jamais vendu pour rien)
//     — tâche de fond + secret de la route, M07 ouvert et exécutable (le film filme la maquette), et choix du scénario
//     au devis (lot L5 du plan FILM-CHAT-1, PAS fait ici : tant qu'il manque, M15 reste « impossible ici ») ;
//   · préalable de M15 (avant tout démarrage) : scénario du devis lisible et inchangé (`prealableFilm`) ;
//   · exécution : exécutant long `_shared/mission-file/filmMission.ts` (dépôt serveur dans studio_jobs, 7 jours au plus,
//     débit unique au MP4 final, l'aperçu ne compte jamais).
// =============================================================================

import { CODE_M15 } from '../../_shared/billing/grille-film.ts';
import { missionM07Active } from '../../_shared/billing/grille-m07.ts';
import type { CodeModule } from '../../_shared/billing/catalogue.ts';
import type { Prealable } from '../../_shared/mission-carte/execution.ts';
import { missionAsyncActive } from '../../_shared/mission-file/fond.ts';
import { missionFilmActive, prealableFilm } from '../../_shared/mission-file/filmMission.ts';
import { raisonM07Impossible } from './mission-m07.ts';
import type { DependancesMissionCarte } from './mission-carte.ts';

export { INTERRUPTEUR_MISSION_FILM, missionFilmActive } from '../../_shared/mission-file/filmMission.ts';

/**
 * Lot L5 (FILM-CHAT-1) : le configurateur sait-il faire choisir le scénario AU DEVIS et le transmettre dans les saisies
 * de la mission (`film_scenario`) ? Pas encore : M15 reste « impossible ici » dans le chat (l'exécutant, les délais et
 * le remboursement sont prêts et testés). Passer à true AVEC le lot L5, jamais seul.
 */
export const SCENARIO_AU_DEVIS_OUVERT = false;

const SECRET_FOND = 'COPILOT_MISSION_FOND_SECRET';
const SECRET_FOND_MIN = 32;

/** Raison pour laquelle M15 ne peut PAS être vendu ici (null : il le peut). Texte destiné à l'utilisateur (aucun secret nommé). */
export function raisonFilmImpossible(lire: (k: string) => string | undefined, o: { readonly fond?: boolean; readonly scenarioAuDevis?: boolean } = {}): string | null {
  if (!missionAsyncActive(lire) || o.fond === false) return 'exécution en tâche de fond non ouverte sur ce serveur';
  if ((lire(SECRET_FOND) ?? '').trim().length < SECRET_FOND_MIN) return 'reprise planifiée des missions non configurée sur ce serveur';
  if (!missionM07Active(lire)) return 'maquette 3D (M07), que le film filme, pas encore ouverte sur ce serveur';
  const m07 = raisonM07Impossible(lire, o.fond === undefined ? {} : { fond: o.fond });
  if (m07) return `maquette 3D (M07) impossible ici : ${m07}`;
  if (!(o.scenarioAuDevis ?? SCENARIO_AU_DEVIS_OUVERT)) return 'choix du scénario du film au devis pas encore ouvert';
  return null;
}

/** Préalables ajoutés par l'interrupteur (route planifiée et chat) ; {} éteint. */
export function prealablesFilm(lire: (k: string) => string | undefined): Partial<Record<CodeModule, Prealable>> {
  return missionFilmActive(lire) ? { [CODE_M15]: prealableFilm } : {};
}

/**
 * Ajoute l'ouverture de M15 aux dépendances réelles de l'outil `mission_carte` (après `avecMissionM07`). Éteint, ou
 * sans mode réel : MÊME objet rendu.
 */
export function avecMissionFilm(deps: DependancesMissionCarte, lire: (k: string) => string | undefined): DependancesMissionCarte {
  const reel = deps.reel;
  if (!reel || !missionFilmActive(lire)) return deps;
  const prealables = reel.prealables;
  return {
    ...deps,
    reel: {
      ...reel,
      film: { raisonImpossible: raisonFilmImpossible(lire, { fond: !!reel.fond }) },
      prealables: (v) => ({ ...(prealables ? prealables(v) : {}), [CODE_M15]: prealableFilm }),
    },
  };
}
