// src/spaces/admin/lib/modificationSolde.test.ts — node --test
// MC-0b : l'écran admin ne modifie un solde que par les trois RPC journalisées,
// avec un motif ; plus aucune écriture directe dans credit_accounts depuis src/.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { messageErreurSolde, preparerModificationSolde } from "./modificationSolde.ts";

const U = "00000000-0000-4000-8000-0000000000b2";

test("attribuer : RPC admin_attribuer_jetons, motif transmis comme description", () => {
  const r = preparerModificationSolde(U, { mode: "attribuer", soldeActuel: 20, valeur: "50", motif: "  Geste commercial " });
  assert.ok(r.ok);
  assert.deepEqual(r.modification, {
    rpc: "admin_attribuer_jetons",
    params: { p_user_id: U, p_amount: 50, p_description: "Geste commercial" },
    soldeApres: 70,
  });
});

test("retirer : RPC admin_retirer_jetons, jamais sous zéro", () => {
  const r = preparerModificationSolde(U, { mode: "retirer", soldeActuel: 70, valeur: "30", motif: "Doublon" });
  assert.ok(r.ok);
  assert.deepEqual(r.modification, { rpc: "admin_retirer_jetons", params: { p_user_id: U, p_amount: 30, p_motif: "Doublon" }, soldeApres: 40 });
  const trop = preparerModificationSolde(U, { mode: "retirer", soldeActuel: 70, valeur: "71", motif: "Doublon" });
  assert.equal(trop.ok, false);
});

test("corriger : RPC admin_corriger_solde avec l'ancien solde lu, le nouveau et le motif", () => {
  const r = preparerModificationSolde(U, { mode: "corriger", soldeActuel: 40, valeur: "100", motif: "Rapprochement manuel" });
  assert.ok(r.ok);
  assert.deepEqual(r.modification, {
    rpc: "admin_corriger_solde",
    params: { p_user_id: U, p_ancien_solde: 40, p_nouveau_solde: 100, p_motif: "Rapprochement manuel" },
    soldeApres: 100,
  });
  assert.equal(preparerModificationSolde(U, { mode: "corriger", soldeActuel: 40, valeur: "0", motif: "Remise à zéro" }).ok, true);
  assert.equal(preparerModificationSolde(U, { mode: "corriger", soldeActuel: 40, valeur: "40", motif: "Rien" }).ok, false);
});

test("saisies refusées : motif absent ou trop court, montants non entiers, négatifs, nuls ou trop grands", () => {
  for (const motif of ["", "  ", "ok"]) {
    assert.equal(preparerModificationSolde(U, { mode: "attribuer", soldeActuel: 0, valeur: "5", motif }).ok, false, motif);
  }
  assert.equal(preparerModificationSolde(U, { mode: "attribuer", soldeActuel: 0, valeur: "5", motif: "x".repeat(501) }).ok, false);
  for (const valeur of ["", "0", "-5", "2.5", "1e3", "abc", "100001"]) {
    assert.equal(preparerModificationSolde(U, { mode: "attribuer", soldeActuel: 0, valeur, motif: "Motif valable" }).ok, false, valeur);
  }
  assert.equal(preparerModificationSolde(U, { mode: "corriger", soldeActuel: 0, valeur: "1000001", motif: "Motif valable" }).ok, false);
  assert.equal(preparerModificationSolde("", { mode: "attribuer", soldeActuel: 0, valeur: "5", motif: "Motif valable" }).ok, false);
});

test("erreurs des RPC traduites", () => {
  assert.match(messageErreurSolde("FORBIDDEN_ADMIN_ONLY"), /réservée aux administrateurs/);
  assert.match(messageErreurSolde("SOLDE_MODIFIE: attendu 40, actuel 41"), /a changé/);
  assert.match(messageErreurSolde("SOLDE_INSUFFISANT: 10 < 30"), /insuffisant/);
  assert.match(messageErreurSolde("MOTIF_OBLIGATOIRE"), /Motif obligatoire/);
  assert.equal(messageErreurSolde("autre"), "autre");
});

const racine = process.cwd();
const sources: string[] = [];
const parcourir = (d: string) => {
  for (const n of readdirSync(d)) {
    if (n === "node_modules" || n.startsWith(".") || n.includes(".bak")) continue;
    const c = join(d, n);
    if (statSync(c).isDirectory()) parcourir(c);
    else if (/\.(ts|tsx)$/.test(n) && !/\.test\.tsx?$/.test(n)) sources.push(c);
  }
};
parcourir(join(racine, "src"));

test("I-6 : le site n'écrit plus jamais directement dans credit_accounts", () => {
  for (const f of sources) {
    assert.doesNotMatch(readFileSync(f, "utf8"), /from\(\s*["']credit_accounts["']\s*\)\s*\.(insert|update|upsert|delete)\(/, f);
  }
});

test("I-7 : plus aucune lecture ni écriture de billing_profiles.token_balance dans src/", () => {
  for (const f of sources) {
    const t = readFileSync(f, "utf8");
    // Le nom ne subsiste que dans les types (champ @deprecated) et des commentaires.
    assert.doesNotMatch(t, /select\(\s*["'][^"']*token_balance/, f);
    assert.doesNotMatch(t, /token_balance\s*:\s*\d/, f);
    assert.doesNotMatch(t, /\bp\.token_balance\b/, f);
  }
});

test("écran Utilisateurs : les trois RPC, motif saisi, plus de solde de secours localStorage", () => {
  const u = readFileSync(join(racine, "src", "spaces", "admin", "pages", "Utilisateurs.tsx"), "utf8");
  assert.match(u, /supabase\.rpc\("admin_attribuer_jetons"/);
  assert.match(u, /supabase\.rpc\("admin_retirer_jetons"/);
  assert.match(u, /supabase\.rpc\("admin_corriger_solde"/);
  assert.match(u, /preparerModificationSolde/);
  assert.doesNotMatch(u, /localStorage/);
  assert.doesNotMatch(u, /"Attribution manuelle admin"/);
});

test("migration MC-0b : RLS et GRANT d'écriture retirés, RPC gardées, retour arrière rangé hors de migrations", () => {
  const sql = readFileSync(join(racine, "supabase", "migrations", "20261201140000_mc0b_solde_unique.sql"), "utf8").replace(/--[^\n]*/g, "");
  assert.match(sql, /drop policy if exists credit_accounts_update_admin on public\.credit_accounts/);
  assert.match(sql, /drop policy if exists credit_accounts_insert_admin on public\.credit_accounts/);
  assert.match(sql, /revoke insert, update, delete, truncate, references, trigger on public\.credit_accounts from authenticated/);
  assert.match(sql, /revoke all on public\.credit_accounts from anon/);
  for (const f of ["admin_attribuer_jetons", "admin_retirer_jetons", "admin_corriger_solde", "_admin_mouvement_jetons"]) {
    assert.match(sql, new RegExp(`create or replace function public\\.${f}\\(`), f);
  }
  assert.equal((sql.match(/perform public\._garde_admin_uniquement\(\)/g) ?? []).length, 4);
  assert.match(sql, /comment on column public\.billing_profiles\.token_balance is\s+'OBSOLÈTE/);
  assert.doesNotMatch(sql, /drop column/i);
  assert.doesNotMatch(sql, /update public\.credit_accounts\s+set current_credits\s*=\s*\d/i);
  const rb = join(racine, "supabase", "migrations_rollback", "20261201140000_mc0b_solde_unique_rollback.sql");
  assert.ok(statSync(rb).isFile());
  assert.deepEqual(readdirSync(join(racine, "supabase", "migrations")).filter((f) => /rollback/i.test(f)), []);
});
