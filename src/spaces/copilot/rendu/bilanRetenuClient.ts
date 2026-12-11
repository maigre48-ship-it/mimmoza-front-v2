// src/spaces/copilot/rendu/bilanRetenuClient.ts
// MISSION-UX-1 — lecteur de l'état « Bilan retenu » avec le client Supabase du site (session de l'utilisateur, RLS).
import { supabase } from '@/lib/supabaseClient';
import { relireBilanRetenu, type ClientLectureMission } from './bilanRetenu';

export const lireBilanRetenuSupabase = (cleMission: string): Promise<boolean | null> =>
  relireBilanRetenu(supabase as unknown as ClientLectureMission, cleMission);
