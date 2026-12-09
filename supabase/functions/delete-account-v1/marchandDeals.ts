// supabase/functions/delete-account-v1/marchandDeals.ts — DEALS-BASE-3
// Suppression de compte et table public.marchand_deals (migration À DÉCIDER 20261208180000_deals1_marchand_deals.sql).
//
// 1. Les lignes DU compte (user_id = compte supprimé) partent EN CASCADE avec le compte :
//      user_id uuid not null default auth.uid() references auth.users (id) on delete cascade
//    auth.admin.deleteUser(id) (suppression définitive, shouldSoftDelete = false par défaut) supprime la ligne de
//    auth.users → PostgreSQL supprime ses deals. Rien à faire ici pour elles.
// 2. Reste une trace que la cascade ne couvre PAS : `supprime_par` (sans clé étrangère) garde l'id du compte supprimé
//    sur les deals D'AUTRES comptes qu'il a supprimés logiquement (owner / admin d'une organisation). La contrainte
//    marchand_deals_suppression_ck interdit de le vider tant que supprime_le est posé : on le remplace par l'uuid nul
//    (« compte supprimé »). Le déclencheur garde cette valeur (service_role : auth.uid() nul, supprime_le inchangé).
// 3. Migration pas encore appliquée (table absente) : rien à faire, la suppression de compte continue comme avant.
//
// Aucune dépendance : le client (service_role) est injecté, testable avec un faux client.

export const TABLE_MARCHAND_DEALS = "marchand_deals";
/** Valeur d'anonymisation de supprime_par : uuid nul = « supprimé par un compte qui n'existe plus ». */
export const UUID_COMPTE_SUPPRIME = "00000000-0000-0000-0000-000000000000";

type ErreurPg = { message: string; code?: string } | null;
export type ClientAnonymisation = {
  from(table: string): {
    update(patch: Record<string, unknown>): {
      eq(colonne: string, valeur: unknown): {
        neq(colonne: string, valeur: unknown): {
          select(colonnes: string): PromiseLike<{ data: Array<{ id: string }> | null; error: ErreurPg }>;
        };
      };
    };
  };
};

/** Table absente (migration non appliquée) : PostgREST PGRST205, PostgreSQL 42P01. */
export function tableAbsente(e: ErreurPg): boolean {
  return !!e && (e.code === "PGRST205" || e.code === "42P01");
}

export type ResultatAnonymisation =
  | { ok: true; anonymisees: number; tableAbsente: boolean }
  | { ok: false; erreur: string };

/** À appeler AVANT auth.admin.deleteUser(userId) (les lignes du compte lui-même partent ensuite en cascade). */
export async function anonymiserMarchandDeals(client: ClientAnonymisation, userId: string): Promise<ResultatAnonymisation> {
  const { data, error } = await client
    .from(TABLE_MARCHAND_DEALS)
    .update({ supprime_par: UUID_COMPTE_SUPPRIME })
    .eq("supprime_par", userId)
    .neq("user_id", userId)
    .select("id");
  if (error) {
    if (tableAbsente(error)) return { ok: true, anonymisees: 0, tableAbsente: true };
    return { ok: false, erreur: error.message };
  }
  return { ok: true, anonymisees: data?.length ?? 0, tableAbsente: false };
}
