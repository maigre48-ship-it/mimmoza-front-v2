// src/spaces/copilot/rendu/bilanRetenu.ts
// MISSION-UX-1 — état « Bilan retenu » du second bilan relu DEPUIS LA MISSION (au rechargement de la conversation).
// Le clic « Retenir ce bilan » est enregistré par le serveur (`retenirBilanMoteur`, copilot-chat/agent/mission-fond.ts,
// interrupteur COPILOT_MISSION_ASYNC ; second bilan : COPILOT_MISSION_MOTEUR_DOSSIER / COPILOT_SECOND_BILAN_PRIX_M13) dans
// le PONT de la mission : `agent_missions.etat.mission_pont.bilanRetenu` (pontProjet.ts, jsonb existant). Aucune table,
// aucune migration : la ligne est lue avec la session de l'utilisateur (RLS « agent_missions_select_proprietaire »), par la
// clé de mission portée par le bouton (`contexte.mission` = `criteres.cle_mission`). Rien d'enregistré (interrupteurs
// éteints, clic jamais fait, lecture impossible) : l'affichage d'avant, à l'identique. Module pur.

/** Forme minimale du client Supabase utilisée ici (le vrai client, ou un faux dans les tests). */
export interface ClientLectureMission {
  from(table: 'agent_missions'): {
    select(colonnes: string): {
      eq(colonne: string, valeur: string): {
        eq(colonne: string, valeur: string): {
          limit(n: number): PromiseLike<{ data: unknown; error: unknown }>;
        };
      };
    };
  };
}

/** Colonnes lues : SEULEMENT le choix enregistré et le second bilan courant (jamais le reste de l'état). */
export const COLONNES_BILAN_RETENU = 'bilan:etat->mission_pont->bilanRetenu, second:etat->mission_pont->secondBilan';

/**
 * Le second bilan est-il retenu d'après la ligne lue ? Vrai seulement si `bilanRetenu.source` vaut « dpgf_moteur » ET
 * qu'il désigne le second bilan COURANT (même `travailId` ; un second bilan recalculé depuis n'est pas « retenu »).
 * Sans confiance : toute autre forme → false. Pur.
 */
export function bilanRetenuDeLigne(ligne: unknown): boolean {
  if (!ligne || typeof ligne !== 'object') return false;
  const l = ligne as { bilan?: unknown; second?: unknown };
  const b = l.bilan && typeof l.bilan === 'object' ? l.bilan as { source?: unknown; travailId?: unknown } : null;
  if (!b || b.source !== 'dpgf_moteur') return false;
  const s = l.second && typeof l.second === 'object' ? l.second as { travailId?: unknown } : null;
  if (!s) return false;
  return (b.travailId ?? null) === (s.travailId ?? null);
}

/** Clé de mission valide (comme `retenirBilanDuMessage` côté serveur : 1 à 120 caractères). */
export const cleMissionValide = (cle: unknown): cle is string => typeof cle === 'string' && cle.length > 0 && cle.length <= 120;

/**
 * Relit l'état dans la mission de l'utilisateur. true : retenu ; false : non retenu ; null : lecture impossible
 * (erreur, aucune ligne, clé invalide) — le composant garde alors son état local.
 */
export async function relireBilanRetenu(client: ClientLectureMission, cleMission: string): Promise<boolean | null> {
  if (!cleMissionValide(cleMission)) return null;
  try {
    const r = await client.from('agent_missions').select(COLONNES_BILAN_RETENU)
      .eq('type', 'mission_carte').eq('criteres->>cle_mission', cleMission).limit(1);
    if (r.error || !Array.isArray(r.data) || !r.data.length) return null;
    return bilanRetenuDeLigne(r.data[0]);
  } catch {
    return null;
  }
}
