// supabase/functions/copilot-chat/agent/bilan-promoteur.ts
// =============================================================================
// SÉCURITÉ P0 (30/11/2026) — lecture du bilan promoteur BORNÉE AU PROPRIÉTAIRE.
//
// Avant : `get_bilan_promoteur` lisait `promoteur_studies` avec la clé de service
// (getAdmin(), RLS court-circuitée) en filtrant sur le seul `id`. Cet `id` vient
// du MODÈLE (`input.study_id`) ou du CONTEXTE envoyé par le navigateur
// (`ctx.promoteur_chain.study_id`). Toute personne connaissant (ou faisant
// deviner au modèle) l'identifiant d'une étude d'un autre compte pouvait en lire
// le titre, le bilan et la commune.
//
// Après : la requête porte TOUJOURS `user_id = <identité vérifiée>` :
//   · dans le chat, l'identité vient du JWT vérifié (requireUserId → auth.userId) ;
//   · dans une mission, elle vient de la ligne `agent_missions.user_id` (base),
//     jamais du contexte envoyé par le client.
// Sans identité vérifiée, la lecture est refusée (aucune requête n'est faite).
// =============================================================================

/** Colonnes lues : identiques à l'ancienne requête (rien de plus). */
export const COLONNES_BILAN = 'id, title, bilan, foncier, updated_at';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Sous-ensemble du client supabase-js utilisé ici (facilite les tests). */
export interface ClientLecture {
  from(table: string): {
    select(colonnes: string): {
      eq(colonne: string, valeur: unknown): {
        eq(colonne: string, valeur: unknown): {
          maybeSingle(): PromiseLike<{ data: Record<string, unknown> | null; error: { message: string } | null }>;
        };
      };
    };
  };
}

export type LectureEtude =
  | { refus: 'identite' | 'identifiant'; data: null; error: null }
  | { refus: null; data: Record<string, unknown> | null; error: { message: string } | null };

/**
 * Lit une étude promoteur SI ET SEULEMENT SI elle appartient à `userId`.
 * Une étude d'un autre compte et une étude inexistante donnent le même résultat
 * (`data: null`) : on ne révèle pas l'existence d'un identifiant étranger.
 */
export async function lireEtudePromoteurDuProprietaire(
  // Client supabase-js (clé de service) : typé `unknown` pour ne pas dépendre des génériques de supabase-js.
  client: unknown,
  studyId: string,
  userId: string | null | undefined,
): Promise<LectureEtude> {
  if (typeof userId !== 'string' || !UUID_RE.test(userId)) return { refus: 'identite', data: null, error: null };
  if (!UUID_RE.test(studyId)) return { refus: 'identifiant', data: null, error: null };
  const db = client as ClientLecture;
  const { data, error } = await db
    .from('promoteur_studies')
    .select(COLONNES_BILAN)
    .eq('id', studyId)
    .eq('user_id', userId)
    .maybeSingle();
  return { refus: null, data: data ?? null, error: error ?? null };
}

/**
 * Identité d'un appel d'outil fait par le MOTEUR DE MISSION (auth = null).
 * `mission_user_id` est posé par `contexteMission()` à partir de la ligne
 * `agent_missions` lue en base ; il n'est lu QUE sur ce chemin (depsMoteur),
 * jamais sur celui du chat, où le contexte vient du navigateur.
 */
export function utilisateurDeMission(ctxMission: unknown): string | null {
  const v = (ctxMission as Record<string, unknown> | null)?.mission_user_id;
  return typeof v === 'string' && UUID_RE.test(v) ? v : null;
}
