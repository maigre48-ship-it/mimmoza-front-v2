// src/lib/studio/signalMachine.ts
// IMAGES-FILM-1 — lecture du SIGNAL DE VIE de la machine de rendu (rpc `studio_machine_etat`, VIS-60, migration
// 20261127010000) pour la carte de suivi du chat et le rapport de mission. Même lecture que BandeauMachineRendu.tsx
// (non modifié). rpc absente, erreur ou aucune ligne : null (l'état est alors DÉDUIT, et dit comme tel). Aucune écriture.
import { supabase } from '@/lib/supabaseClient';
import type { SignalMachine } from './etatMachineRendu';

export async function lireSignalMachine(): Promise<SignalMachine | null> {
  try {
    const { data, error } = await supabase.rpc('studio_machine_etat');
    if (error) return null;
    const ligne = Array.isArray(data) ? data[0] : data;
    return ligne && typeof ligne.vu_le === 'string' ? (ligne as SignalMachine) : null;
  } catch {
    return null;
  }
}
