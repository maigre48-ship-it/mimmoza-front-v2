// supabase/functions/_shared/rendu/fileStudioServeur.ts
// =============================================================================
// FILM-MISSION-1 (L2) — dépôt d'un FILM dans la file du Studio (`studio_jobs`) par le SERVEUR, sans jeton utilisateur,
// au nom du propriétaire d'une mission de fond (IdentiteMission, lue en base). Modèle : moteur/fileMoteurServeur.ts.
// -----------------------------------------------------------------------------
// Le chat dépose avec le JWT de l'utilisateur (RLS + déclencheur qui valide les options). Une tranche planifiée n'a pas
// de JWT : elle dépose avec la clé service_role, que le déclencheur `_studio_jobs_proteger` LAISSE PASSER sans rien
// contrôler (ni options, ni remise à zéro des champs de suivi). Cette variante rejoue donc les contrôles AVANT
// l'insertion, bornés à l'identité de mission :
//   · options validées par `validerOptionsFilmMission` (règles de la base + film FINAL seulement + scénario du devis) ;
//   · source = VERSION ENREGISTRÉE d'une conception DU propriétaire (`agent_conceptions` / `agent_conception_versions`,
//     contrat CONTRAT_CONCEPTION.md lu par le worker : `fiche.conception = { conception_id, n, modele_ref }`, modèle dans
//     le dossier du propriétaire) ;
//   · idempotence : un travail non échoué / non annulé portant la même clé (`fiche.cle_mission`) pour ce propriétaire est
//     rendu tel quel (AUCUNE colonne d'idempotence dans studio_jobs : clé dans la fiche, aucune migration ; index unique
//     proposé dans supabase/migrations_a_decider/, non appliqué) ;
//   · plafond : 2 travaux en attente ou en cours par propriétaire (même règle et même message que le déclencheur
//     `_studio_jobs_plafond`, qui s'applique aussi à service_role) ;
//   · champs de suivi posés explicitement (statut en_attente, progression 0, rien d'autre) ; `user_id` = propriétaire.
// La LECTURE et le RETRAIT (annulation) sont filtrés par id ET propriétaire. Code PUR (client injecté).
// IMAGES-MISSION-1 : même dépôt pour les IMAGES de M14 (`deposerImages`, type `image`) — options validées par
// `validerOptionsImagesMission` (vues du catalogue choisies au devis, définition finale seulement, livraison légendée),
// même maquette (version enregistrée relue chez le propriétaire), même idempotence (clé de mission, type `image`), même
// plafond. Le film (`deposerFilm`) est inchangé.
// Tests : rendu/tests/fileStudioServeur.test.ts, rendu/tests/fileStudioServeurImages.test.ts.
// =============================================================================

import type { ScenarioFilm } from '../../../../src/lib/studio/scenarioFilm.ts';
import type { IdentiteMission } from '../mission-file/identite.ts';
import { validerOptionsFilmMission } from './optionsFilmServeur.ts';
import { validerOptionsImagesMission } from './optionsImagesServeur.ts';

type Obj = Record<string, unknown>;
const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const COLONNES = 'id, user_id, type, statut, progression, etape, erreur, resultat, options, cree_le, maj_le, demarre_le, termine_le';
/** Même plafond que le déclencheur `_studio_jobs_plafond` (migration 20261026). */
export const PLAFOND_TRAVAUX_STUDIO = 2;
export const MESSAGE_PLAFOND_STUDIO = 'Vous avez déjà 2 films ou visites en préparation. Attendez qu’un des deux se termine.';

// deno-lint-ignore no-explicit-any
type Requete = any; // eslint-disable-line @typescript-eslint/no-explicit-any -- client Supabase non typé
/** Client service_role (sous-ensemble structurel). */
export interface ClientStudioServeur { from(table: string): Requete }

export class RefusStudio extends Error {
  constructor(message: string) { super(message); this.name = 'RefusStudio'; }
}

export interface TravailStudioLu {
  readonly id: string;
  readonly user_id?: string;
  readonly type: string;
  readonly statut: 'en_attente' | 'en_cours' | 'termine' | 'echec' | 'annule';
  readonly progression?: number | null;
  readonly etape?: string | null;
  readonly erreur?: string | null;
  readonly resultat?: Readonly<Obj> | null;
  readonly options?: Readonly<Obj> | null;
  readonly maj_le?: string | null;
}

export interface ConceptionFilmee { readonly conception_id: string; readonly n: number; readonly modele_ref: string }

export interface DemandeFilmServeur {
  /** Version enregistrée de la conception à filmer (relue et revérifiée chez le propriétaire). */
  readonly conception: ConceptionFilmee;
  /** Options du film (scénario du devis compris) ; validées ici. */
  readonly options: unknown;
  /** Clé d'idempotence (`mission:<clé de mission>:M15`). */
  readonly cle: string;
  readonly titre?: string | null;
}

/** IMAGES-MISSION-1 — dépôt des vues de M14 (une image = 1 à 6 vues, un seul travail). */
export interface DemandeImagesServeur {
  /** Version enregistrée de la conception à rendre (relue et revérifiée chez le propriétaire). */
  readonly conception: ConceptionFilmee;
  /** Options de l'image (vues choisies au devis) ; validées ici. */
  readonly options: unknown;
  /** Clé d'idempotence (`mission:<clé de mission>:M14`). */
  readonly cle: string;
  readonly titre?: string | null;
}

export interface PortStudioServeur {
  /** Dernière version enregistrée d'une conception DU propriétaire (null : aucune). */
  derniereVersion(conceptionId: string): Promise<ConceptionFilmee | null>;
  /**
   * FILM-PONT-ATELIER-1 : version enregistrée NUMÉRO `n` d'une conception DU propriétaire (null : absente, modèle
   * manquant ou hors de son dossier). Sert au film (M15) quand la version est choisie au devis ; réutilisable par M14.
   */
  versionEnregistree?(conceptionId: string, n: number): Promise<ConceptionFilmee | null>;
  deposerFilm(d: DemandeFilmServeur): Promise<{ deja: boolean; job: TravailStudioLu }>;
  /** IMAGES-MISSION-1 : dépôt des vues de M14 (facultatif dans l'interface : un port de film seul reste valable). */
  deposerImages?(d: DemandeImagesServeur): Promise<{ deja: boolean; job: TravailStudioLu }>;
  /** Un travail de CE propriétaire (null s'il n'existe pas ou appartient à un autre). */
  lire(travailId: string): Promise<TravailStudioLu | null>;
  /** Retire (annule) un travail ACTIF de ce propriétaire ; true s'il a été retiré. Le worker ne reprend jamais un travail annulé. */
  annuler(travailId: string, raison: string): Promise<boolean>;
}

/** Chemin du modèle : dans le dossier du propriétaire, `.json`, sans remontée (mêmes règles que worker/src/conception.ts). */
export function modeleDuProprietaire(ref: unknown, userId: string): ref is string {
  return typeof ref === 'string' && ref.length <= 400 && ref.startsWith(`${userId}/`) && !ref.includes('..') && !ref.includes('\\') && /\.json$/i.test(ref);
}

export function portStudioServeur(db: ClientStudioServeur, id: IdentiteMission): PortStudioServeur {
  const uid = id.userId;
  const identiteValide = () => id.origine === 'base' && RE_UUID.test(uid);
  // IMAGES-MISSION-1 : type en paramètre (« film » par défaut : requête du film inchangée).
  const existant = async (cle: string, type: 'film' | 'image' = 'film'): Promise<TravailStudioLu | null> => {
    const r = await db.from('studio_jobs').select(COLONNES).eq('user_id', uid).eq('type', type).eq('fiche->>cle_mission', cle)
      .not('statut', 'in', '(echec,annule)').limit(1);
    if (r.error) throw new Error(r.error.message ?? 'lecture de la file du Studio impossible');
    return Array.isArray(r.data) && r.data.length ? r.data[0] as TravailStudioLu : null;
  };
  return {
    async derniereVersion(conceptionId) {
      if (!identiteValide() || !RE_UUID.test(conceptionId)) return null;
      const c = await db.from('agent_conceptions').select('id').eq('id', conceptionId).eq('user_id', uid).maybeSingle();
      if (c.error || !c.data) return null;
      const v = await db.from('agent_conception_versions').select('n, modele_ref').eq('user_id', uid).eq('conception_id', conceptionId)
        .order('n', { ascending: false }).limit(1);
      if (v.error || !Array.isArray(v.data) || !v.data.length) return null;
      const l = v.data[0] as { n?: unknown; modele_ref?: unknown };
      const n = Number(l.n);
      return Number.isInteger(n) && n >= 0 && modeleDuProprietaire(l.modele_ref, uid) ? { conception_id: conceptionId, n, modele_ref: l.modele_ref } : null;
    },
    async versionEnregistree(conceptionId, n) {
      if (!identiteValide() || !RE_UUID.test(conceptionId) || !Number.isInteger(n) || n < 1) return null;
      const c = await db.from('agent_conceptions').select('id').eq('id', conceptionId).eq('user_id', uid).maybeSingle();
      if (c.error || !c.data) return null;
      const v = await db.from('agent_conception_versions').select('n, modele_ref').eq('user_id', uid).eq('conception_id', conceptionId).eq('n', n).maybeSingle();
      if (v.error || !v.data) return null;
      const l = v.data as { n?: unknown; modele_ref?: unknown };
      return Number(l.n) === n && modeleDuProprietaire(l.modele_ref, uid) ? { conception_id: conceptionId, n, modele_ref: l.modele_ref } : null;
    },
    async deposerFilm(d) {
      if (!identiteValide()) throw new RefusStudio('Identité de mission invalide.');
      if (typeof d.cle !== 'string' || d.cle.length < 8 || d.cle.length > 200) throw new RefusStudio('Clé d’idempotence invalide.');
      const o = validerOptionsFilmMission(d.options);
      if (!o.ok) throw new RefusStudio(`Options du film refusées : ${o.erreur}.`);
      const c = d.conception;
      if (!c || !RE_UUID.test(c.conception_id) || !Number.isInteger(c.n) || c.n < 0 || !modeleDuProprietaire(c.modele_ref, uid)) throw new RefusStudio('Maquette à filmer introuvable chez le propriétaire.');
      // La version est RELUE chez le propriétaire (jamais une référence venue d'ailleurs).
      const cv = await db.from('agent_conceptions').select('id').eq('id', c.conception_id).eq('user_id', uid).maybeSingle();
      if (cv.error || !cv.data) throw new RefusStudio('Maquette à filmer introuvable chez le propriétaire.');
      const vv = await db.from('agent_conception_versions').select('n, modele_ref').eq('user_id', uid).eq('conception_id', c.conception_id).eq('n', c.n).maybeSingle();
      if (vv.error || !vv.data || (vv.data as { modele_ref?: unknown }).modele_ref !== c.modele_ref) throw new RefusStudio('Maquette à filmer introuvable chez le propriétaire.');
      const deja = await existant(d.cle);
      if (deja) return { deja: true, job: deja };
      const n = await db.from('studio_jobs').select('id', { count: 'exact', head: true }).eq('user_id', uid).in('statut', ['en_attente', 'en_cours']);
      if (n.error) throw new Error(n.error.message ?? 'lecture de la file du Studio impossible');
      if ((n.count ?? 0) >= PLAFOND_TRAVAUX_STUDIO) throw new RefusStudio(MESSAGE_PLAFOND_STUDIO);
      const conv = id.conversationId && RE_UUID.test(id.conversationId) ? id.conversationId : null;
      const scenario: ScenarioFilm = o.valeur.scenario;
      const fiche: Obj = {
        version: 1, conception: { conception_id: c.conception_id, n: c.n, modele_ref: c.modele_ref },
        titre: (d.titre ?? `Film — conception version ${c.n}`).slice(0, 80), conversation_id: conv, origine: 'mission',
        cle_mission: d.cle, scenario_film: scenario,
      };
      const ins = await db.from('studio_jobs').insert({
        user_id: uid, conversation_id: conv, type: 'film', statut: 'en_attente', progression: 0, fiche, options: o.valeur,
      }).select(COLONNES).single();
      if (ins.error) {
        const m = String(ins.error.message ?? '');
        // Index unique proposé (migrations_a_decider/20261210160000) : une course concurrente lève 23505 → relu.
        if (ins.error.code === '23505') { const r = await existant(d.cle); if (r) return { deja: true, job: r }; }
        if (ins.error.code === 'P0001' || /déjà 2 films ou visites|studio_jobs_plafond/.test(m)) throw new RefusStudio(MESSAGE_PLAFOND_STUDIO);
        throw new Error(m || 'dépôt dans la file du Studio impossible');
      }
      return { deja: false, job: ins.data as TravailStudioLu };
    },
    async deposerImages(d) {
      if (!identiteValide()) throw new RefusStudio('Identité de mission invalide.');
      if (typeof d.cle !== 'string' || d.cle.length < 8 || d.cle.length > 200) throw new RefusStudio('Clé d’idempotence invalide.');
      const o = validerOptionsImagesMission(d.options);
      if (!o.ok) throw new RefusStudio(`Options des images refusées : ${o.erreur}.`);
      const c = d.conception;
      const introuvable = 'Maquette à rendre introuvable chez le propriétaire.';
      if (!c || !RE_UUID.test(c.conception_id) || !Number.isInteger(c.n) || c.n < 0 || !modeleDuProprietaire(c.modele_ref, uid)) throw new RefusStudio(introuvable);
      // Même relecture que le film : la version est RELUE chez le propriétaire (jamais une référence venue d'ailleurs).
      const cv = await db.from('agent_conceptions').select('id').eq('id', c.conception_id).eq('user_id', uid).maybeSingle();
      if (cv.error || !cv.data) throw new RefusStudio(introuvable);
      const vv = await db.from('agent_conception_versions').select('n, modele_ref').eq('user_id', uid).eq('conception_id', c.conception_id).eq('n', c.n).maybeSingle();
      if (vv.error || !vv.data || (vv.data as { modele_ref?: unknown }).modele_ref !== c.modele_ref) throw new RefusStudio(introuvable);
      const deja = await existant(d.cle, 'image');
      if (deja) return { deja: true, job: deja };
      const n = await db.from('studio_jobs').select('id', { count: 'exact', head: true }).eq('user_id', uid).in('statut', ['en_attente', 'en_cours']);
      if (n.error) throw new Error(n.error.message ?? 'lecture de la file du Studio impossible');
      if ((n.count ?? 0) >= PLAFOND_TRAVAUX_STUDIO) throw new RefusStudio(MESSAGE_PLAFOND_STUDIO);
      const conv = id.conversationId && RE_UUID.test(id.conversationId) ? id.conversationId : null;
      const fiche: Obj = {
        version: 1, conception: { conception_id: c.conception_id, n: c.n, modele_ref: c.modele_ref },
        titre: (d.titre ?? `Images — conception version ${c.n}`).slice(0, 80), conversation_id: conv, origine: 'mission',
        cle_mission: d.cle,
      };
      const ins = await db.from('studio_jobs').insert({
        user_id: uid, conversation_id: conv, type: 'image', statut: 'en_attente', progression: 0, fiche, options: o.valeur,
      }).select(COLONNES).single();
      if (ins.error) {
        const m = String(ins.error.message ?? '');
        if (ins.error.code === '23505') { const r = await existant(d.cle, 'image'); if (r) return { deja: true, job: r }; }
        if (ins.error.code === 'P0001' || /déjà 2 (films ou visites|rendus)|studio_jobs_plafond/.test(m)) throw new RefusStudio(MESSAGE_PLAFOND_STUDIO);
        throw new Error(m || 'dépôt dans la file du Studio impossible');
      }
      return { deja: false, job: ins.data as TravailStudioLu };
    },
    async lire(travailId) {
      if (!identiteValide() || !RE_UUID.test(travailId)) return null;
      const r = await db.from('studio_jobs').select(COLONNES).eq('id', travailId).eq('user_id', uid).maybeSingle();
      if (r.error) throw new Error(r.error.message ?? 'lecture du travail du Studio impossible');
      return (r.data ?? null) as TravailStudioLu | null;
    },
    async annuler(travailId, raison) {
      if (!identiteValide() || !RE_UUID.test(travailId)) return false;
      const r = await db.from('studio_jobs').update({ statut: 'annule', etape: `Annulé par la mission : ${raison}`.slice(0, 200), termine_le: new Date().toISOString() })
        .eq('id', travailId).eq('user_id', uid).in('statut', ['en_attente', 'en_cours']).select('id');
      return !r.error && Array.isArray(r.data) && r.data.length === 1;
    },
  };
}
