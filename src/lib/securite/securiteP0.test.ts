// src/lib/securite/securiteP0.test.ts — node --test (npm test)
// =============================================================================
// SÉCURITÉ P0 (30/11/2026) — garde-fous statiques sur les migrations et le site.
// Rien n'est exécuté en base : on vérifie le TEXTE des migrations (idempotence,
// absence de secret, retour arrière présent) et l'absence d'écriture directe
// dans credit_transactions depuis le navigateur.
// =============================================================================
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join } from "node:path";

const racine = process.cwd();
const MIGRATIONS = join(racine, "supabase", "migrations");
const ROLLBACK = join(racine, "supabase", "migrations_rollback");
const P0 = [
  "20261130230000_securite_p0_credit_transactions",
  "20261130230100_securite_p0_cron_vault",
  "20261130230200_securite_p0_avis_supabase",
  "20261130230300_securite_p0_admin_sans_email",
];
const lire = (f: string) => readFileSync(f, "utf8");
const sansCommentaires = (sql: string) => sql.replace(/--[^\n]*/g, "");

test("chaque migration P0 a son retour arrière, rangé HORS de supabase/migrations", () => {
  for (const m of P0) {
    assert.ok(existsSync(join(MIGRATIONS, `${m}.sql`)), m);
    assert.ok(existsSync(join(ROLLBACK, `${m}_rollback.sql`)), `${m}_rollback`);
  }
  // Un *_rollback.sql dans supabase/migrations serait APPLIQUÉ par `supabase db push`.
  assert.deepEqual(readdirSync(MIGRATIONS).filter((f) => /rollback/i.test(f)), []);
});

test("aucun secret ni adresse e-mail dans les migrations P0, leurs retours arrière et le journal", () => {
  const fichiers = [
    ...P0.map((m) => join(MIGRATIONS, `${m}.sql`)),
    ...P0.map((m) => join(ROLLBACK, `${m}_rollback.sql`)),
    join(racine, "docs", "securite", "SECURITE-P0-journal.md"),
  ].filter(existsSync);
  for (const f of fichiers) {
    const t = lire(f);
    assert.doesNotMatch(t, /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\./, `JWT dans ${f}`);
    assert.doesNotMatch(t, /sb_(secret|publishable)_[A-Za-z0-9_-]{10,}/, `clé dans ${f}`);
    assert.doesNotMatch(t, /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[a-z]{2,}/, `adresse e-mail dans ${f}`);
  }
});

test("idempotence : toute création de politique est précédée de son DROP … IF EXISTS ; fonctions en CREATE OR REPLACE", () => {
  for (const m of P0) {
    for (const f of [join(MIGRATIONS, `${m}.sql`), join(ROLLBACK, `${m}_rollback.sql`)]) {
      const sql = sansCommentaires(lire(f));
      for (const [, nom] of sql.matchAll(/create policy\s+("[^"]+"|\w+)/gi)) {
        assert.match(sql, new RegExp(`drop policy if exists ${nom.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "i"), `${f} : ${nom}`);
      }
      assert.doesNotMatch(sql, /create function/i, `${f} : CREATE FUNCTION sans OR REPLACE`);
      assert.doesNotMatch(sql, /create table (?!if not exists)/i, f);
    }
  }
});

test("faille 2 — credit_transactions : politiques d'écriture supprimées, privilèges retirés, RPC admin gardée", () => {
  const sql = sansCommentaires(lire(join(MIGRATIONS, `${P0[0]}.sql`)));
  assert.match(sql, /drop policy if exists credit_transactions_insert_own\s+on public\.credit_transactions/);
  assert.match(sql, /drop policy if exists credit_transactions_insert_admin on public\.credit_transactions/);
  assert.match(sql, /revoke insert, update, delete, truncate, references, trigger on public\.credit_transactions from authenticated/);
  assert.match(sql, /revoke all on public\.credit_transactions from anon/);
  assert.match(sql, /grant select on public\.credit_transactions to authenticated/);
  assert.match(sql, /perform public\._garde_admin_uniquement\(\)/);
  assert.match(sql, /security definer\s+set search_path = public/);
  assert.match(sql, /revoke all on function public\.admin_attribuer_jetons\(uuid, integer, text\) from public, anon/);
});

test("faille 2 — le site n'écrit plus jamais directement dans credit_transactions", () => {
  const fichiers: string[] = [];
  const parcourir = (d: string) => {
    for (const n of readdirSync(d)) {
      if (n === "node_modules" || n.startsWith(".") || n.includes(".bak")) continue;
      const c = join(d, n);
      if (statSync(c).isDirectory()) parcourir(c);
      else if (/\.(ts|tsx)$/.test(n) && !n.endsWith(".test.ts")) fichiers.push(c);
    }
  };
  parcourir(join(racine, "src"));
  for (const f of fichiers) {
    const t = lire(f);
    assert.doesNotMatch(t, /from\(\s*["']credit_transactions["']\s*\)\s*\.(insert|update|upsert|delete)\(/, f);
  }
  const u = lire(join(racine, "src", "spaces", "admin", "pages", "Utilisateurs.tsx"));
  assert.match(u, /supabase\.rpc\("admin_attribuer_jetons"/);
  assert.doesNotMatch(u, /from\("credit_accounts"\)\s*\.(update|insert)/);
});

test("faille 3 — cron : secret lu dans Vault au moment de l'exécution, plus aucun Authorization dans la commande", () => {
  const sql = lire(join(MIGRATIONS, `${P0[1]}.sql`));
  for (const job of ["refresh_macro_rates_daily", "gtfs-weekly-ingest", "opportunity-watch-daily", "ao-watch-daily"]) assert.ok(sql.includes(`'${job}'`), job);
  assert.match(sql, /from vault\.decrypted_secrets s\s+where s\.name = 'cron_edge_secret'/);
  assert.match(sql, /'x-mimmoza-cron', s\.decrypted_secret/);
  assert.doesNotMatch(sansCommentaires(sql), /Authorization/);
  assert.match(sql, /raise exception 'Secret Vault cron_edge_secret absent/);
});

test("failles 6 et 7 — vues en security_invoker ; politiques à adresse e-mail supprimées", () => {
  const avis = lire(join(MIGRATIONS, `${P0[2]}.sql`));
  assert.match(avis, /alter view public\.%I set \(security_invoker = on\)/);
  assert.equal((avis.match(/'(v_commune_population|market_stock_trend|dvf_mimmoza_24m_estimation|v_market_price_analysis|v_market_dynamic_insights|v_quick_investor_insights|v_main_stations|dvf_2025_s2_typed)'/g) ?? []).length, 8);
  const admin = sansCommentaires(lire(join(MIGRATIONS, `${P0[3]}.sql`)));
  assert.match(admin, /drop policy if exists "admin only" on public\.admin_users/);
  assert.match(admin, /drop policy if exists admin_credit_accounts on public\.credit_accounts/);
  assert.doesNotMatch(admin, /auth\.email\(\)/);
});
