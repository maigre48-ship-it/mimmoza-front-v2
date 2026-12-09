// supabase/functions/_shared/mission-file/identite.ts
// =============================================================================
// PARCOURS-INTEGRATION-1 — IDENTITÉ DE MISSION des tranches planifiées (D-PA-4). SÉCURITÉ.
// -----------------------------------------------------------------------------
// Une tranche planifiée (route interne `mission_carte_avancer`, tâche cron) s'exécute SANS jeton utilisateur. Elle
// agit alors au nom du PROPRIÉTAIRE de la mission, et de lui seul :
//   1. Entrée : clé de service (déjà vérifiée par index.ts) ET secret interne dédié `COPILOT_MISSION_FOND_SECRET`
//      (en-tête `x-mimmoza-mission-fond`, comparaison en temps constant). Secret absent ou trop court (< 32
//      caractères) : la route refuse TOUT (jamais d'entrée « ouverte par défaut »).
//   2. Identité : `IdentiteMission` n'est construite QUE depuis une ligne `agent_missions` lue en base par le serveur
//      (`identiteDeMission`) : `userId` = propriétaire de la mission (agent_missions.user_id), jamais un champ de la
//      requête. Elle est REVÉRIFIÉE en base avant chaque tranche (`verifierRattachement` : même id, même propriétaire,
//      type « mission_carte », même clé de mission) : une mission qui change de main ou disparaît n'avance plus.
//   3. Portée : toutes les lectures / écritures faites avec cette identité sont filtrées par `missionId` ET `userId`
//      (point de reprise, conversation, projet, file du moteur) : jamais d'accès à la mission d'un autre utilisateur.
//   4. Outils : seuls les outils des modules ouverts (liste blanche `copilot-chat/agent/mission-fond.ts`) passent, et
//      chacun doit AUSSI être admis en mission (`outilChatAutoriseEnMission`) — défense en profondeur.
// Module PUR (client injecté) : tests hors réseau (identite.test.ts).
// =============================================================================

import { estUuid, type ClientMissionCarte } from '../mission-carte/port-supabase.ts';
import type { MissionDeFond } from './supabase.ts';

export const SECRET_MISSION_FOND = 'COPILOT_MISSION_FOND_SECRET';
export const ENTETE_SECRET_MISSION_FOND = 'x-mimmoza-mission-fond';
export const LONGUEUR_MIN_SECRET = 32;

/** Comparaison en temps constant (longueurs différentes : faux, après un parcours complet). */
export function egalTempsConstant(a: string, b: string): boolean {
  const n = Math.max(a.length, b.length);
  let d = a.length ^ b.length;
  for (let i = 0; i < n; i++) d |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return d === 0;
}

/** Le secret interne reçu est-il le bon ? Faux si le secret n'est pas configuré (ou trop court) : refus par défaut. */
export function secretInterneValide(recu: string | null | undefined, lire: (k: string) => string | undefined): boolean {
  const attendu = (lire(SECRET_MISSION_FOND) ?? '').trim();
  if (attendu.length < LONGUEUR_MIN_SECRET) return false;
  const r = (recu ?? '').trim();
  if (!r) return false;
  return egalTempsConstant(attendu, r);
}

/** Identité d'une tranche planifiée : propriétaire LU EN BASE. Le marqueur empêche d'en fabriquer une à la main. */
export interface IdentiteMission {
  readonly missionId: string;
  readonly userId: string;
  readonly cleMission: string;
  readonly conversationId: string | null;
  readonly projetId: string | null;
  readonly origine: 'base';
}

/** Seul constructeur : depuis une mission lue en base par `missionsDeFond` (client service_role). */
export function identiteDeMission(m: Pick<MissionDeFond, 'id' | 'user_id' | 'conversation_id' | 'projet_id' | 'point'>): IdentiteMission {
  if (!estUuid(m.id) || !estUuid(m.user_id)) throw new Error('IDENTITE_MISSION_INVALIDE');
  if (typeof m.point?.cle_mission !== 'string' || !m.point.cle_mission) throw new Error('IDENTITE_MISSION_INVALIDE');
  return {
    missionId: m.id, userId: m.user_id, cleMission: m.point.cle_mission,
    conversationId: estUuid(m.conversation_id) ? m.conversation_id : null,
    projetId: estUuid(m.projet_id) ? m.projet_id : null,
    origine: 'base',
  };
}

/** Revérifie en base que la mission appartient toujours à ce propriétaire (avant chaque tranche). */
export async function verifierRattachement(db: ClientMissionCarte, id: IdentiteMission): Promise<boolean> {
  if (id.origine !== 'base' || !estUuid(id.missionId) || !estUuid(id.userId)) return false;
  const { data, error } = await db.from('agent_missions').select('id, user_id, type, criteres')
    .eq('id', id.missionId).eq('user_id', id.userId).maybeSingle();
  if (error || !data) return false;
  const l = data as { id?: unknown; user_id?: unknown; type?: unknown; criteres?: { cle_mission?: unknown } | null };
  return l.id === id.missionId && l.user_id === id.userId && l.type === 'mission_carte' && l.criteres?.cle_mission === id.cleMission;
}

/**
 * Contexte du tour d'une tranche planifiée (outils du chat) : même forme que `contexteMission` des missions longues
 * (agent/mission.ts) — `mission_user_id` est l'identité lue en base, seule identité des outils bornés à l'utilisateur.
 */
export function contexteDeMission(id: IdentiteMission): Record<string, unknown> {
  return {
    vertical: 'promoteur', route: '/mimmozia/missions',
    mission_user_id: id.userId,
    ...(id.projetId ? { projet_id: id.projetId } : {}),
    ...(id.conversationId ? { conversation_id: id.conversationId } : {}),
    pageContext: { space: 'promoteur', mode: 'mission' },
  };
}
