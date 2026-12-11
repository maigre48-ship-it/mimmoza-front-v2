// src/spaces/copilot/agent/images/imagesMissionApi.ts
// IMAGES-MISSION-1 — lecture des images (M14) d'une mission à la carte, sous l'identité de l'utilisateur (RLS propriétaire) :
// la ligne M14 de `agent_mission_modules` et le seul sous-objet `etat.mission_file.modules.M14` du point de reprise
// (sélection JSON de PostgREST : jamais tout le point). Aucune écriture. Modèle : film/filmMissionApi.ts.
import { supabase } from '@/lib/supabaseClient';
import { CODE_IMAGES, lireLigneImages, type LigneModuleImages } from './imagesMissionLogique';

export interface DonneesImagesMission {
  readonly ligne: LigneModuleImages | null;
  readonly suivi: unknown;
}

export async function lireImagesMission(missionId: string): Promise<DonneesImagesMission> {
  const [m, p] = await Promise.all([
    supabase.from('agent_mission_modules').select('statut, raison, jetons_rembourses, jetons_debites, prix_jetons')
      .eq('mission_id', missionId).eq('module_code', CODE_IMAGES).maybeSingle(),
    supabase.from('agent_missions').select(`images:etat->mission_file->modules->${CODE_IMAGES}`).eq('id', missionId).maybeSingle(),
  ]);
  if (m.error) throw new Error('L’état des images n’a pas pu être lu. Réessayez dans un instant.');
  const ligne = lireLigneImages(m.data);
  const suivi = !p.error && p.data && typeof p.data === 'object' ? (p.data as { images?: unknown }).images ?? null : null;
  return { ligne, suivi };
}
