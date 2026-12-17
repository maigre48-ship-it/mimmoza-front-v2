// supabase/functions/_shared/banque/dossierProprietaire.ts
// =============================================================================
// BANQUE-SERVEUR-SECU-1 (17-18/12/2026) — accès à une ligne de `banque_dossiers` RÉSERVÉ À SON PROPRIÉTAIRE,
// pour les fonctions qui y lisent / écrivent avec la clé de service (la RLS ne les protège donc pas) :
// banque-operation-enrich-v1, risks-refresh-v1, banque-smartscore-v1, banque-market-v1.
//
// AVANT (constaté en production le 17/12) :
//   · banque-operation-enrich-v1 : POST … `Prefer: resolution=merge-duplicates` sur l'id fourni, en posant
//     user_id = appelant → tout compte connecté qui connaît l'id d'un dossier le réécrit ET se l'approprie ;
//   · les trois autres : select / update par id, sans aucun contrôle du propriétaire.
//
// APRÈS (règles appliquées par les quatre fonctions) :
//   · l'identité vient du JWT vérifié auprès de GoTrue (_shared/auth/appelant.ts), JAMAIS du corps ;
//   · ligne existante dont user_id = appelant → lecture / écriture permises, et chaque écriture est en plus
//     filtrée par `user_id = appelant` (aucune réécriture possible d'une ligne d'autrui, même en cas de course) ;
//   · ligne existante d'un autre compte OU SANS propriétaire (user_id null) → 403, rien n'est lu ni écrit ;
//   · ligne absente → seule banque-operation-enrich-v1 la crée (INSERT simple, user_id = appelant) ; un conflit
//     d'id (créée entre-temps par un autre) est relu et refusé s'il n'appartient pas à l'appelant ;
//   · appel serveur (clé de service, si la fonction l'accepte) → accès par id, comme avant.
//
// Module sans import réseau : il se teste sous Node (deno-node.mjs) avec une fausse base.
// =============================================================================
import type { Appelant } from '../auth/appelant.ts';

export type LigneDossier = Record<string, unknown> & { id: string; user_id?: string | null };

/** Ce dont les fonctions ont besoin sur `banque_dossiers` (implémenté par depotSupabase, ou une fausse base en test). */
export interface DepotDossiers {
  /** Une ligne par id (`user_id` toujours lu en plus des colonnes demandées) ; null si absente. */
  lire(id: string, colonnes: string): Promise<{ ligne: LigneDossier | null; erreur?: unknown }>;
  /** UPDATE … WHERE id = ? [AND user_id = proprietaire] ; renvoie la ligne touchée (null = aucune). */
  modifier(id: string, proprietaire: string | null, patch: Record<string, unknown>): Promise<{ ligne: { id: string } | null; erreur?: unknown }>;
  /** INSERT simple (jamais d'upsert) ; conflit = l'id existe déjà. */
  creer(ligne: LigneDossier): Promise<{ ok: boolean; conflit?: boolean; erreur?: unknown }>;
}

export type AccesDossier =
  | { statut: 'ok'; ligne: LigneDossier; /** filtre d'écriture : l'appelant, ou null pour un appel serveur */ proprietaire: string | null }
  | { statut: 'absent'; erreur?: unknown }
  | { statut: 'refuse' }
  | { statut: 'erreur'; erreur: unknown };

/** Vrai si l'appelant peut lire / écrire cette ligne : appel serveur, ou compte propriétaire (user_id non nul). */
export function estProprietaire(appelant: Appelant, ligne: Pick<LigneDossier, 'user_id'>): boolean {
  if (appelant.type === 'service') return true;
  if (appelant.type !== 'utilisateur') return false;
  const p = typeof ligne.user_id === 'string' ? ligne.user_id : '';
  return p !== '' && p === appelant.userId;
}

/** Filtre `user_id` à poser sur les écritures : l'appelant connecté ; null pour un appel serveur. */
export function filtreProprietaire(appelant: Appelant): string | null {
  return appelant.type === 'utilisateur' ? appelant.userId : null;
}

/** Lit la ligne et décide : ok (propriétaire), absent, refusé (autre compte ou sans propriétaire), erreur de lecture. */
export async function ouvrirDossier(depot: DepotDossiers, appelant: Appelant, id: string, colonnes: string): Promise<AccesDossier> {
  const { ligne, erreur } = await depot.lire(id, colonnes);
  if (!ligne) return erreur && !estAbsence(erreur) ? { statut: 'erreur', erreur } : { statut: 'absent', erreur };
  if (!estProprietaire(appelant, ligne)) return { statut: 'refuse' };
  return { statut: 'ok', ligne, proprietaire: filtreProprietaire(appelant) };
}

/** PGRST116 = « 0 ligne » (lecture .single()) : c'est une absence, pas une panne. */
function estAbsence(e: unknown): boolean {
  return Boolean(e && typeof e === 'object' && (e as { code?: unknown }).code === 'PGRST116');
}

/** Réponse 403 homogène (aucun détail sur le propriétaire). */
export function reponseInterdit(entetes: Record<string, string> = {}): Response {
  return new Response(JSON.stringify({ success: false, error: 'FORBIDDEN' }), {
    status: 403,
    headers: { ...entetes, 'Content-Type': 'application/json' },
  });
}

// ── Implémentation sur un client supabase-js (clé de service), typé au plus juste pour rester sans import ──
// deno-lint-ignore no-explicit-any
type ClientSupabase = { from(table: string): any };

function avecUserId(colonnes: string): string {
  const c = colonnes.trim();
  if (c === '*' || /(^|,)\s*user_id\s*(,|$)/.test(c)) return c;
  return `${c}, user_id`;
}

export function depotSupabase(client: ClientSupabase): DepotDossiers {
  return {
    async lire(id, colonnes) {
      const { data, error } = await client.from('banque_dossiers').select(avecUserId(colonnes)).eq('id', id).maybeSingle();
      return { ligne: (data as LigneDossier | null) ?? null, erreur: error ?? undefined };
    },
    async modifier(id, proprietaire, patch) {
      let q = client.from('banque_dossiers').update(patch).eq('id', id);
      if (proprietaire !== null) q = q.eq('user_id', proprietaire);
      const { data, error } = await q.select('id').maybeSingle();
      return { ligne: (data as { id: string } | null) ?? null, erreur: error ?? undefined };
    },
    async creer(ligne) {
      const { error } = await client.from('banque_dossiers').insert(ligne);
      if (!error) return { ok: true };
      const code = (error as { code?: unknown }).code;
      return { ok: false, conflit: code === '23505', erreur: error };
    },
  };
}
