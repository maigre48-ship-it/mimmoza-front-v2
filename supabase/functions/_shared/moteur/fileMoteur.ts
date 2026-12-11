// supabase/functions/_shared/moteur/fileMoteur.ts
// =============================================================================
// Intégration MPP 3 — branchement du site vers la FILE DU SERVICE MOTEUR (T1.5, Studio services/moteur).
// -----------------------------------------------------------------------------
// Chemin : RPC `moteur_job_demander` (migration 20261201130000_moteur_t15_file.sql, JWT de l'UTILISATEUR, jamais la
// clé de service) → table `moteur_jobs` (RLS : le propriétaire lit ses travaux) → service moteur Node sur le PC
// d'Albé (compte exécutant dédié, droits bornés au bail) → `moteur_jobs.resultat`.
// Suivi HONNÊTE : l'état affiché est celui de la ligne en base, traduit sans rien promettre :
//   en_attente → « en file » (dépend du PC moteur : rien ne démarre tant que le service n'est pas allumé) ;
//   en_cours → « en cours » (progression, étape) ; termine → « terminé » ; echec → « échec » (raison écrite par le
//   moteur) ; annule → « annulé ».
// Code PUR (client injecté) : utilisé par import-plans-v1 (lecture des planches lourdes) et copilot-chat (bloc de suivi).
// La clé d'idempotence est calculée EXACTEMENT comme le service (services/moteur/src/parametres.ts `cleIdempotence`),
// vérifiée par un vecteur commun (fileMoteur.test.ts ⇄ tests/moteur/moteurAnalysePlan.test.ts du Studio).
// =============================================================================

export const OPERATION_ANALYSER_PLAN = 'analyser-plan';
/** PARCOURS-INTEGRATION-1 : tâche « dossier projet » du service moteur (PARCOURS-MOTEUR-1, contrat mimmoza.moteur.dossier-projet v1). */
export const OPERATION_DOSSIER_PROJET = 'dossier-projet';

type Obj = Record<string, unknown>;

/** JSON canonique (clés triées, `undefined` retirés) : copie de `canonique` du service moteur. */
export function canonique(v: unknown): string {
  const n = (x: unknown): unknown => {
    if (Array.isArray(x)) return x.map(n);
    if (x && typeof x === 'object') {
      return Object.fromEntries(Object.keys(x as object).sort().filter((k) => (x as Obj)[k] !== undefined).map((k) => [k, n((x as Obj)[k])]));
    }
    return x;
  };
  return JSON.stringify(n(v));
}

/** Clé d'idempotence M6 du moteur : (outil, opération, version source, paramètres, livrables), SHA-256. */
export async function cleIdempotenceMoteur(versionId: string, operation: string, params: Obj, livrables: Obj = {}): Promise<string> {
  const texte = canonique({ outil: 'moteur', operation, versionId, params, livrables });
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texte));
  return `moteur:${Array.from(new Uint8Array(h), (b) => b.toString(16).padStart(2, '0')).join('')}`;
}

/** Ligne de `moteur_jobs` vue par le propriétaire (colonnes lues). */
export interface TravailMoteurLu {
  readonly id: string;
  readonly operation: string;
  readonly statut: 'en_attente' | 'en_cours' | 'termine' | 'echec' | 'annule';
  readonly progression?: number | null;
  readonly etape?: string | null;
  readonly erreur?: string | null;
  readonly resultat?: Obj | null;
  readonly params?: Obj | null;
  readonly cree_le?: string | null;
  readonly projet_id?: string | null;
  readonly conversation_id?: string | null;
}

export type EtatSuivi = 'en_file' | 'en_cours' | 'termine' | 'echec' | 'annule';
export interface Suivi { readonly etat: EtatSuivi; readonly libelle: string; readonly phrase: string }

export const PHRASE_DEPEND_DU_PC =
  'Le calcul est fait par le service moteur de Mimmoza, installé sur un poste dédié (le « PC moteur ») : il démarre dès que ce poste est allumé et relié ; aucun délai n’est garanti.';

/** Traduction honnête de l'état d'un travail (aucune promesse de délai, aucune donnée inventée). Pure. */
export function suiviTravail(t: Pick<TravailMoteurLu, 'statut' | 'progression' | 'etape' | 'erreur'>): Suivi {
  switch (t.statut) {
    case 'en_attente':
      return { etat: 'en_file', libelle: 'en file', phrase: `En file : rien n’a encore démarré. ${PHRASE_DEPEND_DU_PC}` };
    case 'en_cours': {
      const p = typeof t.progression === 'number' ? ` (${Math.max(0, Math.min(100, Math.round(t.progression)))} %${t.etape ? ` — ${t.etape}` : ''})` : '';
      return { etat: 'en_cours', libelle: 'en cours', phrase: `En cours sur le PC moteur${p}.` };
    }
    case 'termine':
      return { etat: 'termine', libelle: 'terminé', phrase: 'Terminé.' };
    case 'echec':
      return { etat: 'echec', libelle: 'échec', phrase: `Échec : ${String(t.erreur ?? 'raison non transmise par le moteur').slice(0, 600)}` };
    case 'annule':
      return { etat: 'annule', libelle: 'annulé', phrase: 'Annulé.' };
    default:
      return { etat: 'echec', libelle: 'échec', phrase: 'État inconnu du travail : à vérifier.' };
  }
}

/** Accès à la file sous le JWT de l'utilisateur (RLS) ; réalisé par `portMoteurSupabase`, factice dans les tests. */
export interface PortMoteur {
  /** RPC moteur_job_demander ; lève avec le message de la base (migration absente, plafond de 5 travaux…). */
  demander(a: { projetId: string; versionId: string; operation: string; params: Obj; livrables?: Obj; cle: string; conversationId?: string | null }): Promise<{ deja: boolean; job: TravailMoteurLu }>;
  /** Travaux récents de cet utilisateur pour un projet et une opération (les plus récents d'abord). */
  travauxRecents(projetId: string, operation: string, limite?: number): Promise<TravailMoteurLu[]>;
  /** Travaux d'une conversation (les plus récents d'abord). */
  travauxConversation(conversationId: string, limite?: number): Promise<TravailMoteurLu[]>;
}

const COLONNES = 'id, operation, statut, progression, etape, erreur, resultat, params, cree_le, projet_id, conversation_id';

/** Client supabase-js minimal (rpc + from/select/eq/order/limit). */
export interface ClientMoteur {
  rpc(fn: string, args: Obj): PromiseLike<{ data: unknown; error: { message: string } | null }>;
  from(t: string): { select(c: string): RequeteMoteur };
}
interface RequeteMoteur extends PromiseLike<{ data: unknown; error: { message: string } | null }> {
  eq(c: string, v: unknown): RequeteMoteur;
  order(c: string, o: { ascending: boolean }): RequeteMoteur;
  limit(n: number): RequeteMoteur;
}

export function portMoteurSupabase(c: ClientMoteur): PortMoteur {
  return {
    async demander(a) {
      const { data, error } = await c.rpc('moteur_job_demander', {
        p_projet: a.projetId, p_version: a.versionId, p_operation: a.operation, p_params: a.params,
        p_livrables: a.livrables ?? {}, p_cle: a.cle, p_conversation: a.conversationId ?? null,
      });
      if (error) throw new Error(error.message);
      const d = (data ?? {}) as Obj;
      return { deja: d['deja'] === true, job: d['job'] as TravailMoteurLu };
    },
    async travauxRecents(projetId, operation, limite = 20) {
      const { data, error } = await c.from('moteur_jobs').select(COLONNES).eq('projet_id', projetId).eq('operation', operation).order('cree_le', { ascending: false }).limit(limite);
      if (error) throw new Error(error.message);
      return (data ?? []) as TravailMoteurLu[];
    },
    async travauxConversation(conversationId, limite = 8) {
      const { data, error } = await c.from('moteur_jobs').select(COLONNES).eq('conversation_id', conversationId).order('cree_le', { ascending: false }).limit(limite);
      if (error) throw new Error(error.message);
      return (data ?? []) as TravailMoteurLu[];
    },
  };
}

/**
 * M07-FILTRAGE-1 (interrupteur COPILOT_M07_LIVRABLES_ACHETES, lu par index.ts) : intitulé neutre du travail
 * `dossier-projet`, qui ne présente au modèle ni plans, ni IFC, ni DPGF (livrables vendus par M08, M09, M12b).
 */
export const INTITULE_DOSSIER_PROJET_FILTRE = 'dossier projet du moteur (maquette 3D ; plans, IFC et DPGF seulement si leurs modules sont commandés)';
export interface OptionsSuiviMoteur { readonly livrablesAchetes?: boolean }

/** Nom lisible d'un travail pour le chat. */
export function intituleTravail(t: Pick<TravailMoteurLu, 'operation' | 'params'>, o: OptionsSuiviMoteur = {}): string {
  if (t.operation === OPERATION_ANALYSER_PLAN) {
    const pj = Array.isArray(t.params?.['pieces_jointes']) ? (t.params!['pieces_jointes'] as unknown[]).map((c) => String(c).split('/').pop()!.replace(/^\d{8}-\d{6}-/, '')) : [];
    return `lecture du plan ${pj.join(', ') || '(fichier)'}`;
  }
  if (t.operation === OPERATION_DOSSIER_PROJET) return o.livrablesAchetes ? INTITULE_DOSSIER_PROJET_FILTRE : 'dossier projet (maquette, plans, IFC, DPGF)';
  return `calcul « ${t.operation} »`;
}

/**
 * Bloc de contexte du chat : état RÉEL des travaux du moteur de la conversation (lu en base à chaque tour).
 * Vide s'il n'y en a aucun (aucun changement du prompt dans ce cas). Pur.
 */
export function blocSuiviMoteur(travaux: readonly TravailMoteurLu[], o: OptionsSuiviMoteur = {}): string {
  if (!travaux.length) return '';
  const lignes = travaux.slice(0, 8).map((t) => { const s = suiviTravail(t); return `- ${intituleTravail(t, o)} : ${s.libelle.toUpperCase()} — ${s.phrase}`; });
  return [
    '[CALCULS DU SERVICE MOTEUR DE CETTE CONVERSATION — état réel lu en base à ce tour]',
    ...lignes,
    'Dis cet état tel quel si l’utilisateur en parle ou attend un résultat : « en file » (dépend du PC moteur), « en cours », « terminé » ou « échec » avec sa raison. '
      + 'Ne promets aucun délai ; ne présente aucun résultat d’un calcul qui n’est pas « terminé ». Pour un plan terminé, rappelle analyser_plan avec les mêmes chemins pour afficher la lecture.',
  ].join('\n');
}
