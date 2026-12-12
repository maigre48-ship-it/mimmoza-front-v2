// src/spaces/copilot/agent/suiviModules/suiviModulesApi.ts
// MISSION-CHAT-1 (manque 1) — lecture des lignes de modules d'une mission à la carte, sous l'identité de l'utilisateur
// (RLS `agent_mission_modules_select_proprietaire`, migration MC-0). Aucune écriture. Modèle : images/imagesMissionApi.ts.
import { supabase } from '@/lib/supabaseClient';
import { COLONNES_SUIVI_MODULES } from './suiviModulesLogique';

export async function lireModulesMission(missionId: string): Promise<unknown[]> {
  const { data, error } = await supabase.from('agent_mission_modules').select(COLONNES_SUIVI_MODULES)
    .eq('mission_id', missionId).order('ordre', { ascending: true });
  if (error) throw new Error('Le suivi des modules n’a pas pu être lu. Réessayez dans un instant.');
  return Array.isArray(data) ? data : [];
}
