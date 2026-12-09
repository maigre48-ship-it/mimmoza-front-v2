// supabase/functions/_shared/mission-file/supabase.ts
// =============================================================================
// PARCOURS-ASYNC-1 — Accès base de la mission de fond (client service_role injecté, typé structurellement).
// -----------------------------------------------------------------------------
// AUCUNE migration de schéma : le point de reprise va dans `agent_missions.etat.mission_file` (jsonb existant), la
// tenue d'une tranche dans `agent_missions.worker` (texte existant).
//
// Coexistence avec le tick des missions longues (`agent-missions-tick`, agent_mission_prendre) : le tick ne prend une
// mission qu'une fois son bail (`bail_jusqu_a`) expiré, et clôt alors une mission à la carte (modules non réglés :
// remboursés s'ils n'ont rien montré). Chaque tranche repose donc le bail à +15 min (BAIL_MISSION_CARTE_MS) : tant
// que la route de fond tourne (chaque minute), le tick ne touche pas la mission ; si la route s'arrête plus de
// 15 minutes, le tick clôt la mission proprement (filet de sécurité existant, aucun débit indu).
// Tenue d'une tranche (une seule à la fois par mission) : `worker` = « mission-file:<porteur>:<fin de tenue en ms> »,
// prise par mise à jour CONDITIONNELLE sur l'ancienne valeur (compare-and-set) ; une tenue expirée (fonction coupée)
// est reprise par la tranche suivante.
// =============================================================================

import { BAIL_MISSION_CARTE_MS, PortFacturationSupabase, TRAVAILLEUR_MISSION_CARTE, estUuid, type ClientMissionCarte } from '../mission-carte/port-supabase.ts';
import { CLE_POINT, lirePoint, type PointMission } from './point.ts';
import type { DepotPoint, EtatTravail } from './tranche.ts';

export const PREFIXE_TENUE = 'mission-file:';
export const TENUE_LIBRE = `${PREFIXE_TENUE}libre:0`;
/** Durée d'une tenue : > durée maximale d'une tranche (≤ 100 s) et < délai d'inactivité de la requête Edge (150 s) + marge. */
export const TENUE_MS = 170_000;

export interface MissionDeFond {
  readonly id: string;
  readonly user_id: string;
  readonly worker: string | null;
  readonly bail_jusqu_a: string | null;
  readonly conversation_id: string | null;
  readonly projet_id: string | null;
  readonly criteres: Record<string, unknown> | null;
  readonly point: PointMission;
}

/** Fin de tenue lue dans `worker` (null : libre ou tenue inconnue). */
export function finDeTenue(worker: string | null, bail: string | null): number | null {
  if (!worker) return null;
  if (worker === TRAVAILLEUR_MISSION_CARTE) {
    // Tenue par le chat (lancement ou reprise après question) : bail posé à +15 min au début de la requête.
    const b = bail ? Date.parse(bail) : Number.NaN;
    return Number.isFinite(b) ? b - BAIL_MISSION_CARTE_MS + TENUE_MS : null;
  }
  if (!worker.startsWith(PREFIXE_TENUE)) return null;
  const fin = Number(worker.slice(worker.lastIndexOf(':') + 1));
  return Number.isFinite(fin) && fin > 0 ? fin : null;
}

/** Missions de fond à faire avancer (en cours, marquées async), les moins récemment touchées d'abord. */
export async function missionsDeFond(db: ClientMissionCarte, limite = 5): Promise<MissionDeFond[]> {
  const { data, error } = await db.from('agent_missions')
    .select('id, user_id, worker, bail_jusqu_a, conversation_id, projet_id, criteres, etat')
    .eq('type', 'mission_carte').eq('statut', 'en_cours').eq(`etat->${CLE_POINT}->>async`, 'true')
    .order('maj_le', { ascending: true }).limit(limite);
  if (error) throw new Error(`lecture des missions de fond : ${error.message ?? 'erreur'}`);
  const out: MissionDeFond[] = [];
  for (const m of (data ?? []) as Array<Record<string, unknown>>) {
    const point = lirePoint(m.etat);
    if (!point || !estUuid(m.id) || !estUuid(m.user_id)) continue;
    out.push({
      id: m.id as string, user_id: m.user_id as string, worker: (m.worker as string | null) ?? null, bail_jusqu_a: (m.bail_jusqu_a as string | null) ?? null,
      conversation_id: estUuid(m.conversation_id) ? m.conversation_id as string : null, projet_id: estUuid(m.projet_id) ? m.projet_id as string : null,
      criteres: (m.criteres as Record<string, unknown> | null) ?? null, point,
    });
  }
  return out;
}

/**
 * Prend la tenue d'une mission (compare-and-set sur l'ancienne valeur de `worker`). Rend le porteur écrit, ou null si
 * une autre tranche la tient encore (ou si la mission n'est plus « en cours »).
 */
export async function prendreTenue(db: ClientMissionCarte, m: Pick<MissionDeFond, 'id' | 'worker' | 'bail_jusqu_a'>, porteur: string, maintenant: number): Promise<string | null> {
  const fin = finDeTenue(m.worker, m.bail_jusqu_a);
  // Libre : rendue, jamais tenue, ou tenue expirée (fonction coupée). Un autre travailleur (tick) n'est jamais dépossédé.
  const libre = m.worker === TENUE_LIBRE || m.worker === null || (fin !== null && fin <= maintenant);
  if (!libre) return null;
  const nouveau = `${PREFIXE_TENUE}${porteur.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 24) || 'tranche'}:${maintenant + TENUE_MS}`;
  let q = db.from('agent_missions').update({ worker: nouveau, bail_jusqu_a: new Date(maintenant + BAIL_MISSION_CARTE_MS).toISOString() })
    .eq('id', m.id).eq('statut', 'en_cours');
  q = m.worker === null ? q.is('worker', null) : q.eq('worker', m.worker);
  const r = await q.select('id');
  if (r.error || !Array.isArray(r.data) || r.data.length !== 1) return null;
  return nouveau;
}

/** Rend la tenue (mission toujours « en cours ») : libre pour la tranche suivante, bail reposé à +15 min. */
export async function rendreTenue(db: ClientMissionCarte, missionId: string, tenue: string, maintenant: number): Promise<void> {
  await db.from('agent_missions').update({ worker: TENUE_LIBRE, bail_jusqu_a: new Date(maintenant + BAIL_MISSION_CARTE_MS).toISOString() })
    .eq('id', missionId).eq('statut', 'en_cours').eq('worker', tenue).select('id');
}

/** Dépôt du point de reprise : lecture-modification-écriture de `etat` (les autres clés, dont la reprise phase 2, sont gardées). */
export function depotPointSupabase(db: ClientMissionCarte, missionId: () => string | null): DepotPoint {
  return {
    async lire() {
      const id = missionId();
      if (!id) return null;
      const { data, error } = await db.from('agent_missions').select('etat').eq('id', id).single();
      if (error) throw new Error(`lecture du point de reprise : ${error.message ?? 'erreur'}`);
      return lirePoint(data?.etat);
    },
    async ecrire(json) {
      const id = missionId();
      if (!id) throw new Error('MISSION_NON_RESERVEE');
      const lu = await db.from('agent_missions').select('etat').eq('id', id).single();
      if (lu.error) throw new Error(`lecture du point de reprise : ${lu.error.message ?? 'erreur'}`);
      const avant = lu.data?.etat && typeof lu.data.etat === 'object' && !Array.isArray(lu.data.etat) ? lu.data.etat as Record<string, unknown> : {};
      const r = await db.from('agent_missions').update({ etat: { ...avant, [CLE_POINT]: JSON.parse(json) } }).eq('id', id).select('id');
      if (r.error || !Array.isArray(r.data) || r.data.length !== 1) throw new Error(`écriture du point de reprise : ${r.error?.message ?? 'mission introuvable'}`);
    },
  };
}

/** Port de facturation rattaché à une mission de fond déjà réservée (lignes relues en base). */
export async function ouvrirPort(db: ClientMissionCarte, m: Pick<MissionDeFond, 'id' | 'user_id' | 'point'>, horloge?: () => number): Promise<PortFacturationSupabase> {
  const port = new PortFacturationSupabase(db, { userId: m.user_id, cleMission: m.point.cle_mission, objectif: '', adresse: m.point.adresse, ...(horloge ? { horloge } : {}) });
  port.missionId = m.id;
  await port.recharger();
  return port;
}

/** Lecture d'un travail de la file du moteur par son identifiant (client service_role : lecture seule). */
export async function lireTravailMoteur(db: ClientMissionCarte, id: string): Promise<EtatTravail | null> {
  const { data, error } = await db.from('moteur_jobs').select('statut, progression, etape, erreur, resultat').eq('id', id).maybeSingle();
  if (error) throw new Error(`lecture du travail du moteur : ${error.message ?? 'erreur'}`);
  return (data ?? null) as EtatTravail | null;
}
