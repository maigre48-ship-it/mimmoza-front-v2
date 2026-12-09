// supabase/functions/delete-account-v1/marchandDeals.test.ts — DEALS-BASE-3 : suppression de compte et marchand_deals.
// Lancement (Node, depuis la racine du dépôt) :
//   node --test supabase/functions/delete-account-v1/marchandDeals.test.ts
// ou (Deno) : deno test --allow-read supabase/functions/delete-account-v1/marchandDeals.test.ts
// Aucune requête réelle : faux client, et lecture du SQL de la migration À DÉCIDER.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { anonymiserMarchandDeals, UUID_COMPTE_SUPPRIME, type ClientAnonymisation } from "./marchandDeals.ts";

const ici = new URL("./", import.meta.url);
const SQL = readFileSync(new URL("../../migrations_a_decider/20261208180000_deals1_marchand_deals.sql", ici), "utf8");
const INDEX = readFileSync(new URL("./index.ts", ici), "utf8");

const U = "aaaaaaaa-0000-4000-8000-00000000000a"; // compte supprimé
const V = "bbbbbbbb-0000-4000-8000-00000000000b"; // autre compte (son organisation partage des deals avec U)

type Ligne = { id: string; user_id: string; supprime_le: string | null; supprime_par: string | null };

/** Faux PostgREST (service_role) : update … eq … neq … select ; contrainte marchand_deals_suppression_ck vérifiée. */
function faux(lignes: Ligne[], erreur: { message: string; code?: string } | null = null) {
  const appels: string[] = [];
  const client: ClientAnonymisation = {
    from(t) {
      assert.equal(t, "marchand_deals");
      return {
        update(patch) {
          return {
            eq(c1, v1) {
              return {
                neq(c2, v2) {
                  return {
                    select() {
                      appels.push(`update ${JSON.stringify(patch)} where ${c1} = ${v1} and ${c2} <> ${v2}`);
                      if (erreur) return Promise.resolve({ data: null, error: erreur });
                      const cibles = lignes.filter((l) => (l as Record<string, unknown>)[c1] === v1 && (l as Record<string, unknown>)[c2] !== v2);
                      for (const l of cibles) {
                        Object.assign(l, patch);
                        assert.equal(l.supprime_le === null, l.supprime_par === null, "marchand_deals_suppression_ck");
                      }
                      return Promise.resolve({ data: cibles.map((l) => ({ id: l.id })), error: null });
                    },
                  };
                },
              };
            },
          };
        },
      };
    },
  };
  return { client, appels };
}

/** auth.admin.deleteUser (suppression définitive) : la clé étrangère user_id … on delete cascade supprime ses lignes. */
function supprimerCompteEnCascade(lignes: Ligne[], uid: string): Ligne[] {
  return lignes.filter((l) => l.user_id !== uid);
}

test("migration (lecture du SQL) : les deals du compte partent EN CASCADE ; supprime_par n'a pas de clé étrangère", () => {
  const sql = SQL.replace(/--[^\n]*/g, "");
  assert.match(sql, /user_id\s+uuid\s+not null\s+default auth\.uid\(\)\s+references auth\.users \(id\) on delete cascade/);
  assert.equal((sql.match(/references auth\.users/g) ?? []).length, 1, "une seule référence à auth.users : user_id");
  assert.match(sql, /supprime_par\s+uuid null,/);
  assert.match(sql, /organisation_id\s+uuid null references public\.organisations \(id\) on delete set null/);
  assert.match(sql, /constraint marchand_deals_suppression_ck check \(\(supprime_le is null\) = \(supprime_par is null\)\)/);
  assert.match(sql, /grant select, insert, update, delete on table public\.marchand_deals to service_role/);
  // Déclencheur : un UPDATE par service_role (auth.uid() nul) d'une ligne DÉJÀ supprimée garde le supprime_par donné.
  assert.match(sql, /if new\.supprime_le is not null and old\.supprime_le is null then\s+new\.supprime_par := coalesce\(auth\.uid\(\), new\.supprime_par, old\.user_id\);\s+elsif new\.supprime_le is null then\s+new\.supprime_par := null;\s+end if;/);
});

test("anonymisation : supprime_par du compte supprimé remplacé par l'uuid nul sur les deals d'AUTRES comptes seulement", async () => {
  const lignes: Ligne[] = [
    { id: "1", user_id: U, supprime_le: null, supprime_par: null },                 // deal de U : cascade
    { id: "2", user_id: U, supprime_le: "2026-12-01", supprime_par: U },            // deal de U supprimé par U : cascade
    { id: "3", user_id: V, supprime_le: "2026-12-02", supprime_par: U },            // deal de V supprimé par U (admin org)
    { id: "4", user_id: V, supprime_le: "2026-12-03", supprime_par: V },            // deal de V supprimé par V
    { id: "5", user_id: V, supprime_le: null, supprime_par: null },                 // deal de V vivant
  ];
  const { client, appels } = faux(lignes);
  const r = await anonymiserMarchandDeals(client, U);
  assert.deepEqual(r, { ok: true, anonymisees: 1, tableAbsente: false });
  assert.deepEqual(appels, [`update {"supprime_par":"${UUID_COMPTE_SUPPRIME}"} where supprime_par = ${U} and user_id <> ${U}`]);
  assert.equal(lignes[2].supprime_par, UUID_COMPTE_SUPPRIME);
  assert.equal(lignes[2].supprime_le, "2026-12-02", "le deal reste supprimé (logiquement)");
  assert.equal(lignes[3].supprime_par, V);
  // Puis suppression du compte : cascade. Plus AUCUNE trace de U dans la table.
  const restantes = supprimerCompteEnCascade(lignes, U);
  assert.deepEqual(restantes.map((l) => l.id), ["3", "4", "5"]);
  assert.equal(restantes.some((l) => l.user_id === U || l.supprime_par === U), false);
});

test("anonymisation : table absente (migration non appliquée) → rien à faire, la suppression de compte continue ; autre erreur → arrêt", async () => {
  assert.deepEqual(
    await anonymiserMarchandDeals(faux([], { message: "Could not find the table 'public.marchand_deals' in the schema cache", code: "PGRST205" }).client, U),
    { ok: true, anonymisees: 0, tableAbsente: true },
  );
  assert.deepEqual(await anonymiserMarchandDeals(faux([], { message: "relation does not exist", code: "42P01" }).client, U), { ok: true, anonymisees: 0, tableAbsente: true });
  assert.deepEqual(await anonymiserMarchandDeals(faux([], { message: "boom", code: "XX000" }).client, U), { ok: false, erreur: "boom" });
});

test("delete-account-v1/index.ts : anonymisation APRÈS les tables listées et AVANT auth.admin.deleteUser ; échec → 500 sans supprimer le compte", () => {
  const iBoucle = INDEX.indexOf("for (const target of DELETE_TARGETS)");
  const iAnon = INDEX.indexOf("await anonymiserMarchandDeals(");
  const iSuppr = INDEX.indexOf("adminClient.auth.admin.deleteUser(");
  assert.ok(iBoucle > 0 && iAnon > iBoucle && iSuppr > iAnon);
  assert.match(INDEX.slice(iAnon, iSuppr), /if \(!anonymisation\.ok\) \{\s+return jsonResponse\(\s+\{\s+error: "delete_user_data_failed",\s+table: "marchand_deals",\s+\},\s+500,\s+\);/);
  // Volontairement PAS dans DELETE_TARGETS : avant la migration, la table absente ferait échouer toute suppression de
  // compte ; la cascade suffit pour les lignes du compte.
  assert.equal(/table: "marchand_deals", column/.test(INDEX), false);
});
