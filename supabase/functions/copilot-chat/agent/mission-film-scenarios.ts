// supabase/functions/copilot-chat/agent/mission-film-scenarios.ts
// =============================================================================
// FILM-L5-1 (lot L5) — SOURCE des scénarios du film proposés au devis de mission : les scénarios DU CHAT de la conversation
//   · dernière carte « Scénario du film » (sorties de l'outil studio_proposer_film, revalidées : `derniereCarte`) ;
//   · scénarios envoyés par l'utilisateur (blocs ```mimmoza-scenario``` de ses messages, `lireBlocScenario`).
// Lecture seule (DepotFilms, mêmes requêtes que VIS-46), erreur → aucun scénario de la conversation (les scénarios
// standard du chat prennent alors le relais, `candidatsScenarioFilm`). Branchée par index.ts derrière COPILOT_MISSION_FILM.
// =============================================================================
import { lireBlocScenario } from '../../../../src/lib/studio/filmsChat.ts';
import type { ScenarioFilm } from '../../../../src/lib/studio/scenarioFilm.ts';
import { derniereCarte, type DepotFilms } from './studio-films.ts';
import type { SourceScenariosFilm } from './mission-film.ts';

export async function sourceScenariosFilm(depot: DepotFilms, userId: string | null, conversationId: string | null): Promise<SourceScenariosFilm | null> {
  if (!userId || !conversationId) return null;
  const [sorties, messages] = await Promise.all([
    depot.sortiesFilm(userId, conversationId).catch(() => []),
    depot.scenariosMessages(userId, conversationId).catch(() => []),
  ]);
  const carte = derniereCarte(sorties);
  const envoyes: ScenarioFilm[] = [];
  for (const m of messages) {
    const b = lireBlocScenario(m.texte);
    if (b?.ok) envoyes.push(b.valeur.scenario);
  }
  return { carte: carte ? { propositions: carte.propositions, choisi: carte.choisi } : null, messages: envoyes };
}
