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
// FILM-L5-1 (lot L5) — SCÉNARIO CHOISI AU DEVIS : quand M15 est coché, le configurateur propose les scénarios du chat
// (carte « Scénario du film » de la conversation, scénarios envoyés par l'utilisateur, sinon les scénarios standard du
// chat, `proposerScenarios`), un par défaut ; le choix est OBLIGATOIRE et part avec la validation (empreinte « sf1-… ») ;
// le serveur relit le scénario complet par son empreinte et le pose dans la saisie `film_scenario` de la mission.
// Sans source de scénarios branchée (index.ts), M15 reste « impossible ici » avec la même raison qu'avant.
// FILM-PONT-ATELIER-1 (décision D-FM-2) — VERSION DE L'ATELIER 3D CHOISIE AU DEVIS : avec une source de versions branchée
// (`o.versions`, index.ts : `listerVersionsAtelier`, versions enregistrées du projet de la conversation), le configurateur
// propose ces versions (la plus récente par défaut), le choix est OBLIGATOIRE, relu par le serveur et posé dans la saisie
// `film_scenario` (`conception_id`, `version_n`) ; l'exécutant filme CETTE version. Aucune version : M15 « impossible ici »
// (« enregistrez d'abord une version dans l'Atelier 3D »). Sans source de versions : comportement de FILM-L5-1.
// =============================================================================

import { CODE_M15 } from '../../_shared/billing/grille-film.ts';
import { missionM07Active } from '../../_shared/config/interrupteurs-figes.ts';
import type { CodeModule } from '../../_shared/billing/catalogue.ts';
import type { ScenarioFilmDevis } from '../../_shared/conversation/blocs.ts';
import { capacitesDepuisBrief, proposerScenarios } from '../../../../src/lib/studio/filmsChat.ts';
import { empreinteScenario, resumerScenario, validerScenario, type ScenarioFilm } from '../../../../src/lib/studio/scenarioFilm.ts';
import type { Prealable } from '../../_shared/mission-carte/execution.ts';
import { missionAsyncActive } from '../../_shared/mission-file/fond.ts';
import { CLE_SAISIE_FILM, missionFilmActive, prealableFilm } from '../../_shared/mission-file/filmMission.ts';
import type { VersionAtelier } from '../../_shared/mission-file/versionsAtelier.ts';
import { VERSION_N_M07 } from '../../_shared/mission-file/versionM07.ts';
import { raisonM07Impossible } from './mission-m07.ts';
import type { DependancesMissionCarte } from './mission-carte.ts';
// MISSION-IMAGES-1 : M15 depuis la maquette proposée par M07 (interrupteur COPILOT_MISSION_RENDUS_MAQUETTE, éteint).
import { avecExecuteurRendu, raisonRendusMaquetteImpossible, rendusMaquetteMission } from './mission-rendus-maquette.ts';

export { INTERRUPTEUR_MISSION_FILM, missionFilmActive } from '../../_shared/mission-file/filmMission.ts';

/**
 * Lot L5 (FILM-CHAT-1) : le configurateur sait-il faire choisir le scénario AU DEVIS et le transmettre dans les saisies
 * de la mission (`film_scenario`) ? FILM-L5-1 : OUI (configurateur + outil `mission_carte`). Cette constante n'est lue
 * que derrière COPILOT_MISSION_FILM=actif (`avecMissionFilm`, `raisonFilmImpossible`) : éteint, rien ne change.
 * Il faut EN PLUS une source de scénarios branchée (`avecMissionFilm(…, { scenarios })`), sinon M15 reste « impossible ici ».
 */
export const SCENARIO_AU_DEVIS_OUVERT = true;

/** Nombre maximal de scénarios proposés au devis. */
export const SCENARIOS_DEVIS_MAX = 6;

/** Scénarios du chat lus dans la conversation (par index.ts) : dernière carte « Scénario du film », blocs envoyés. */
export interface SourceScenariosFilm {
  readonly carte: { readonly propositions: readonly ScenarioFilm[]; readonly choisi: number | null } | null;
  /** Scénarios envoyés par l'utilisateur (blocs ```mimmoza-scenario```), plus récents d'abord. */
  readonly messages: readonly ScenarioFilm[];
}

/** Un scénario proposé au devis : résumé pour le bloc, scénario complet gardé côté serveur. */
export interface CandidatScenarioFilm {
  readonly devis: ScenarioFilmDevis;
  readonly scenario: ScenarioFilm;
}

/**
 * Scénarios proposés au devis, dans l'ordre : scénario CHOISI sur la carte du chat, autres propositions de la carte,
 * scénarios envoyés par l'utilisateur ; si la conversation n'en a aucun, les scénarios STANDARD du chat
 * (`proposerScenarios` sur un projet type, le code du film automatique de VIS-46). Seuls les scénarios valides SANS
 * correction sont gardés (l'exécutant de M15 refuse un scénario corrigé). Le premier est le scénario par défaut. Pur.
 */
export function candidatsScenarioFilm(src: SourceScenariosFilm | null): CandidatScenarioFilm[] {
  const sortie: CandidatScenarioFilm[] = [];
  const ajouter = (brut: unknown, origine: ScenarioFilmDevis['origine']) => {
    if (sortie.length >= SCENARIOS_DEVIS_MAX) return;
    const v = validerScenario(brut);
    if (!v.ok || v.corrections.length) return;
    const empreinte = empreinteScenario(v.scenario);
    if (sortie.some((c) => c.devis.empreinte === empreinte)) return;
    sortie.push({ devis: { empreinte, titre: v.scenario.titre, resume: resumerScenario(v.scenario), dureeS: v.scenario.duree_s, origine }, scenario: v.scenario });
  };
  const carte = src?.carte ?? null;
  if (carte) {
    if (carte.choisi !== null && carte.propositions[carte.choisi]) ajouter(carte.propositions[carte.choisi], 'carte');
    for (const p of carte.propositions) ajouter(p, 'carte');
  }
  for (const m of src?.messages ?? []) ajouter(m, 'message');
  if (!sortie.length) for (const s of proposerScenarios(capacitesDepuisBrief({}))) ajouter(s, 'standard');
  return sortie;
}

/**
 * Saisie `film_scenario` de la mission pour un scénario choisi (lue par `prealableFilm`). FILM-PONT-ATELIER-1 : avec la
 * version de l'Atelier choisie au devis, `conception_id` + `version_n` (sans elle : saisie d'avant, à l'identique).
 */
export function saisieDuScenario(c: CandidatScenarioFilm, version?: VersionAtelier | typeof VERSION_N_M07 | null): Record<string, unknown> {
  // PARCOURS-INTEGRATION-6 : « Maquette produite par M07 (à venir) » → `version_n: 'm07'`, sans conception (relu à l'exécution).
  if (version === VERSION_N_M07) return { [CLE_SAISIE_FILM]: { empreinte: c.devis.empreinte, scenario: c.scenario, version_n: VERSION_N_M07 } };
  return { [CLE_SAISIE_FILM]: { empreinte: c.devis.empreinte, scenario: c.scenario, ...(version ? { conception_id: version.conceptionId, version_n: version.n } : {}) } };
}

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
export function avecMissionFilm(
  deps: DependancesMissionCarte, lire: (k: string) => string | undefined,
  o: { readonly scenarios?: () => Promise<SourceScenariosFilm | null>; readonly versions?: () => Promise<readonly VersionAtelier[]> } = {},
): DependancesMissionCarte {
  const reel = deps.reel;
  if (!reel || !missionFilmActive(lire)) return deps;
  // MISSION-IMAGES-1 (COPILOT_MISSION_RENDUS_MAQUETTE + M07 maquette proposée ; éteint : ligne sans effet) : M15 = le film de
  // la maquette de M07 (options d'« Images & film pro ») — ni scénario au devis, ni version de l'Atelier, ni tâche de fond.
  if (rendusMaquetteMission(lire)) {
    return { ...deps, reel: { ...avecExecuteurRendu(reel, 'M15', lire), film: { raisonImpossible: raisonRendusMaquetteImpossible(lire), depuisMaquette: true } } };
  }
  const prealables = reel.prealables;
  // FILM-L5-1 : choix au devis ouvert seulement avec une source de scénarios (sinon « impossible ici », raison d'avant).
  const source = SCENARIO_AU_DEVIS_OUVERT ? o.scenarios : undefined;
  return {
    ...deps,
    reel: {
      ...reel,
      film: {
        raisonImpossible: raisonFilmImpossible(lire, { fond: !!reel.fond, scenarioAuDevis: !!source }),
        ...(source ? { scenarios: async () => candidatsScenarioFilm(await source().catch(() => null)) } : {}),
        // FILM-PONT-ATELIER-1 : versions de l'Atelier 3D du projet (erreur de lecture : levée, M15 « impossible ici »).
        ...(o.versions ? { versions: o.versions } : {}),
      },
      prealables: (v) => ({ ...(prealables ? prealables(v) : {}), [CODE_M15]: prealableFilm }),
    },
  };
}
