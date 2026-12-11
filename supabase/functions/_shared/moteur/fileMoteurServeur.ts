// supabase/functions/_shared/moteur/fileMoteurServeur.ts
// =============================================================================
// PARCOURS-INTEGRATION-1 (D-PA-5) — dépôt d'un travail dans la FILE DU SERVICE MOTEUR par le SERVEUR, sans jeton
// utilisateur, au nom du propriétaire d'une mission de fond (IdentiteMission, lue en base).
// -----------------------------------------------------------------------------
// La RPC `moteur_job_demander` exige `auth.uid()` (JWT de l'utilisateur) : une tranche planifiée n'en a pas. Plutôt
// qu'une nouvelle fonction SQL (migration), cette variante rejoue EXACTEMENT les contrôles de la RPC avec le client
// service_role, mais bornés à l'identité de mission :
//   · le projet appartient au propriétaire de la mission (projects.user_id), la version appartient au projet ;
//   · idempotence : un travail non échoué / non annulé de même clé pour ce propriétaire est rendu tel quel
//     (index unique `moteur_jobs_idempotence_uidx` : une course concurrente lève 23505 → relu, comme la RPC) ;
//   · plafond : 5 travaux en attente ou en cours par propriétaire (même message que la RPC) ;
//   · `user_id` inséré = propriétaire de la mission, jamais une valeur de la requête.
// La LECTURE d'un travail est filtrée par id ET propriétaire. Code PUR (client injecté) : fileMoteurServeur.test.ts.
// =============================================================================

import type { IdentiteMission } from '../mission-file/identite.ts';
import type { PortMoteur, TravailMoteurLu } from './fileMoteur.ts';

type Obj = Record<string, unknown>;
const COLONNES = 'id, operation, statut, progression, etape, erreur, resultat, params, cree_le, projet_id, conversation_id';
const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RE_OPERATION = /^[a-z0-9][a-z0-9-]{1,59}$/;
export const PLAFOND_TRAVAUX_ACTIFS = 5;

// deno-lint-ignore no-explicit-any
type Requete = any; // eslint-disable-line @typescript-eslint/no-explicit-any -- client Supabase non typé
/** Client service_role (sous-ensemble structurel). */
export interface ClientMoteurServeur { from(table: string): Requete }

export class RefusMoteur extends Error {
  constructor(message: string) { super(message); this.name = 'RefusMoteur'; }
}

export interface PortMoteurServeur extends Pick<PortMoteur, 'demander'> {
  /** Un travail de CE propriétaire (null s'il n'existe pas ou appartient à un autre). */
  lire(travailId: string): Promise<TravailMoteurLu | null>;
}

export function portMoteurServeur(db: ClientMoteurServeur, id: IdentiteMission): PortMoteurServeur {
  const uid = id.userId;
  const existant = async (cle: string): Promise<TravailMoteurLu | null> => {
    const r = await db.from('moteur_jobs').select(COLONNES).eq('user_id', uid).eq('cle_idempotence', cle)
      .not('statut', 'in', '(echec,annule)').limit(1);
    if (r.error) throw new Error(r.error.message ?? 'lecture de la file du moteur impossible');
    return Array.isArray(r.data) && r.data.length ? r.data[0] as TravailMoteurLu : null;
  };
  return {
    async demander(a) {
      if (id.origine !== 'base' || !RE_UUID.test(uid)) throw new RefusMoteur('Identité de mission invalide.');
      if (!RE_UUID.test(a.projetId) || !RE_UUID.test(a.versionId)) throw new RefusMoteur('Projet ou version introuvable.');
      if (!RE_OPERATION.test(a.operation)) throw new RefusMoteur('Opération du moteur invalide.');
      if (typeof a.cle !== 'string' || a.cle.length < 8 || a.cle.length > 200) throw new RefusMoteur('Clé d’idempotence invalide.');
      // Contrôles de la RPC moteur_job_demander, bornés au propriétaire de la mission.
      const p = await db.from('projects').select('id').eq('id', a.projetId).eq('user_id', uid).maybeSingle();
      if (p.error || !p.data) throw new RefusMoteur('Projet ou version introuvable.');
      const v = await db.from('projet_versions').select('id').eq('id', a.versionId).eq('projet_id', a.projetId).maybeSingle();
      if (v.error || !v.data) throw new RefusMoteur('Projet ou version introuvable.');
      const deja = await existant(a.cle);
      if (deja) return { deja: true, job: deja };
      const n = await db.from('moteur_jobs').select('id', { count: 'exact', head: true }).eq('user_id', uid).in('statut', ['en_attente', 'en_cours']);
      if (n.error) throw new Error(n.error.message ?? 'lecture de la file du moteur impossible');
      if ((n.count ?? 0) >= PLAFOND_TRAVAUX_ACTIFS) throw new RefusMoteur('Trop de calculs en attente : patientez.');
      const conv = a.conversationId && RE_UUID.test(a.conversationId) ? a.conversationId : null;
      const ins = await db.from('moteur_jobs').insert({
        user_id: uid, projet_id: a.projetId, version_id: a.versionId, conversation_id: conv, operation: a.operation,
        params: a.params ?? {}, livrables: a.livrables ?? {}, cle_idempotence: a.cle,
      }).select(COLONNES).single();
      if (ins.error) {
        if (ins.error.code === '23505') { const r = await existant(a.cle); if (r) return { deja: true, job: r }; }
        throw new Error(ins.error.message ?? 'dépôt dans la file du moteur impossible');
      }
      return { deja: false, job: ins.data as TravailMoteurLu };
    },
    async lire(travailId) {
      if (!RE_UUID.test(travailId)) return null;
      const r = await db.from('moteur_jobs').select(COLONNES).eq('id', travailId).eq('user_id', uid).maybeSingle();
      if (r.error) throw new Error(r.error.message ?? 'lecture du travail du moteur impossible');
      return (r.data ?? null) as TravailMoteurLu | null;
    },
  };
}

export type { Obj as ObjMoteur };
