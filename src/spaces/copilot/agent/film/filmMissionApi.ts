// src/spaces/copilot/agent/film/filmMissionApi.ts
// FILM-L5-1 (lot L6) — lecture du film (M15) d'une mission à la carte, sous l'identité de l'utilisateur (RLS propriétaire) :
// la ligne M15 de `agent_mission_modules` et le seul sous-objet `etat.mission_file.modules.M15` du point de reprise
// (sélection JSON de PostgREST : jamais tout le point, qui peut peser 400 Ko). Aucune écriture.
import { supabase } from '@/lib/supabaseClient';
import { CODE_FILM, lireLigneFilm, type LigneModuleFilm } from './filmMissionLogique';

export interface DonneesFilmMission {
  readonly ligne: LigneModuleFilm | null;
  readonly suivi: unknown;
}

export async function lireFilmMission(missionId: string): Promise<DonneesFilmMission> {
  const [m, p] = await Promise.all([
    supabase.from('agent_mission_modules').select('statut, raison, jetons_rembourses')
      .eq('mission_id', missionId).eq('module_code', CODE_FILM).maybeSingle(),
    supabase.from('agent_missions').select(`film:etat->mission_file->modules->${CODE_FILM}`).eq('id', missionId).maybeSingle(),
  ]);
  if (m.error) throw new Error('L’état du film n’a pas pu être lu. Réessayez dans un instant.');
  const ligne = lireLigneFilm(m.data);
  const suivi = !p.error && p.data && typeof p.data === 'object' ? (p.data as { film?: unknown }).film ?? null : null;
  return { ligne, suivi };
}
