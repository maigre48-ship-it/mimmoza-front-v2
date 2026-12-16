// src/spaces/copilot/missionAsync1Migration.test.ts
// MISSION-ASYNC-1 (16/12/2026) — gardes de la migration à décider PA-1 (tâche planifiée « mission-carte-avancer »).
// Lecture des fichiers SQL seulement : aucune base, aucun réseau. Lancement : npm test.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const BASE = '../../../supabase/migrations_a_decider/20261209150000_pa1_mission_carte_avancer_cron';
const lire = (suffixe: string) => readFileSync(new URL(`${BASE}${suffixe}`, import.meta.url), 'utf8');
const MIGRATION = lire('.sql');
const ROLLBACK = lire('.rollback.sql');
const VERIF = lire('.verification.sql');

/** SQL sans les commentaires de ligne (les en-têtes citent des noms qui ne doivent pas compter). */
const code = (sql: string) => sql.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n');

test('PA-1 : la migration S’ARRÊTE (raise exception) si pg_cron, pg_net ou Vault manquent', () => {
  const c = code(MIGRATION);
  assert.match(c, /if not \(exists \(select 1 from pg_namespace where nspname = 'cron'\)/);
  assert.match(c, /nspname = 'net'/);
  assert.match(c, /nspname = 'vault'/);
  assert.match(c, /raise exception 'PA-1 : pg_cron, pg_net ou Vault absent/);
});

test('PA-1 : la migration S’ARRÊTE si les secrets Vault manquent (mission_fond_secret : 32 caractères au moins)', () => {
  const c = code(MIGRATION);
  assert.match(c, /name = 'agent_service_role_key'[^\n]*>= 20\) then\s*\n\s*raise exception/);
  assert.match(c, /name = 'mission_fond_secret' and length\(btrim\(coalesce\(decrypted_secret, ''\)\)\) >= 32\) then\s*\n\s*raise exception/);
  // Les gardes passent AVANT la création de la tâche.
  assert.ok(c.indexOf("raise exception 'PA-1 : secret Vault « mission_fond_secret »") < c.indexOf("perform cron.schedule('mission-carte-avancer'"));
});

test('PA-1 : une seule tâche, chaque minute, vers la route interne avec la clé de service ET le secret interne', () => {
  const c = code(MIGRATION);
  assert.equal(c.match(/cron\.schedule\(/g)?.length, 1);
  assert.match(c, /cron\.schedule\('mission-carte-avancer', '\* \* \* \* \*'/);
  assert.match(c, /'\{"interne":"mission_carte_avancer"\}'::jsonb/);
  assert.match(c, /'Authorization', 'Bearer ' \|\| s\.decrypted_secret/);
  assert.match(c, /'x-mimmoza-mission-fond', f\.decrypted_secret/);
  assert.match(c, /https:\/\/fwvrqngbafqdaekbdfnm\.supabase\.co\/functions\/v1\/copilot-chat/);
});

test('PA-1 : aucune fonction, aucun droit, aucune table (SECURITY-DEFINER-1 : rien à ouvrir à authenticated / anon)', () => {
  const c = code(MIGRATION).toLowerCase();
  for (const interdit of ['create function', 'create or replace function', 'security definer', 'grant ', 'revoke ', 'create table', 'alter table', 'authenticated', 'anon']) {
    assert.ok(!c.includes(interdit), `« ${interdit} » ne doit pas figurer dans la migration PA-1`);
  }
});

test('PA-1 : le retour arrière retire la tâche (et seulement elle, la suppression du secret reste commentée)', () => {
  const c = code(ROLLBACK);
  assert.match(c, /cron\.unschedule\('mission-carte-avancer'\)/);
  assert.ok(!/delete from vault\.secrets/.test(c));
  assert.match(ROLLBACK, /-- delete from vault\.secrets where name = 'mission_fond_secret';/);
});

test('PA-1 : la vérification est en LECTURE SEULE et n’affiche aucune valeur de secret', () => {
  const c = code(VERIF).toLowerCase();
  for (const interdit of ['insert ', 'update ', 'delete ', 'cron.schedule', 'cron.unschedule', 'create ', 'drop ', 'alter ', 'grant ']) {
    assert.ok(!c.includes(interdit), `« ${interdit} » ne doit pas figurer dans la vérification`);
  }
  // decrypted_secret n'est lu que dans length(...) : jamais sélectionné tel quel.
  for (const m of c.matchAll(/decrypted_secret(?!s)/g)) {
    const avant = c.slice(Math.max(0, (m.index ?? 0) - 14), m.index);
    assert.match(avant, /length\(btrim\($/, 'decrypted_secret doit rester dans length(btrim(...))');
  }
  assert.match(c, /has_function_privilege\('authenticated', p\.oid, 'execute'\)/);
  assert.match(c, /from net\._http_response/);
});

test('PA-1 : fichiers en UTF-8 sans BOM ni fins de ligne Windows', () => {
  for (const s of [MIGRATION, ROLLBACK, VERIF]) {
    assert.ok(!s.startsWith('﻿'));
    assert.ok(!s.includes('\r'));
    assert.ok(!s.includes('�'));
  }
});
