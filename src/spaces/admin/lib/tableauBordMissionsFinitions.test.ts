// MISSION-CHAT-3 — finitions du tableau de bord des missions à la carte : valeur du jeton lue dans le catalogue, état
// sans données, comptes sans identifiant, revue de la migration à décider.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { construireTableauBord, eurosJetons, tableauVide } from './tableauBordMissions';

const lire = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8');
const MIG = '../../../../supabase/migrations_a_decider/20261212120000_admin_missions_carte_tableau_bord';
const sansCommentaires = (s: string) => s.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n');

test('valeur du jeton : constante du catalogue, plus aucune valeur en dur dans la page ni dans le calcul', () => {
  const p = lire('../pages/MissionsCarte.tsx');
  assert.match(p, /import \{ JETON_VALEUR_EUR \} from "@\/lib\/billing\/mission";/);
  assert.match(p, /const euros = \(j: number\) => eurosJetons\(j, JETON_VALEUR_EUR\);/);
  assert.doesNotMatch(p, /\b0\.1\b|\* ?0[.,]1|\/ ?10\b/);
  assert.doesNotMatch(lire('./tableauBordMissions.ts'), /\b0\.1\b/);
  assert.match(lire('../../../lib/billing/mission.ts'), /JETON_VALEUR_EUR/);
  assert.equal(eurosJetons(480, 0.1).replace(/\s/g, ' '), '48 € HT');
  assert.equal(eurosJetons(480, 0.12).replace(/\s/g, ' '), '57,6 € HT', 'suit la valeur passée');
  assert.equal(eurosJetons(0, 0.1).replace(/\s/g, ' '), '0 € HT');
});

test('sans mission sur la période : ni tuiles ni tableaux, un seul message', () => {
  assert.equal(tableauVide(construireTableauBord([], [])), true);
  assert.equal(tableauVide(construireTableauBord([{ id: 'a', statut: 'devis', cree_le: null, termine_le: null }], [])), false);
  const p = lire('../pages/MissionsCarte.tsx');
  assert.match(p, /\{tb && !tableauVide\(tb\) && \(\s*<div className="mt-6 grid gap-3 sm:grid-cols-4">/);
  assert.match(p, /\{tb && tableauVide\(tb\) && !erreur && \(/);
  assert.equal((p.match(/Aucune mission à la carte/g) ?? []).length, 1);
});

test('comptes distincts : comptés sur le rang opaque `compte` (ou user_id pour les anciennes réponses)', () => {
  const m = (id: string, plus: Record<string, unknown>) => ({ id, statut: 'terminee', cree_le: null, termine_le: null, ...plus });
  assert.equal(construireTableauBord([m('a', { compte: 1 }), m('b', { compte: 1 }), m('c', { compte: 2 })], []).utilisateurs, 2);
  assert.equal(construireTableauBord([m('a', { user_id: 'u1' }), m('b', { user_id: 'u2' })], []).utilisateurs, 2);
  assert.equal(construireTableauBord([m('a', {}), m('b', { compte: null })], []).utilisateurs, 0);
});

test('migration à décider : lecture seule, garde admin en premier, security definer + search_path fixé, droits fermés', () => {
  const sql = sansCommentaires(lire(`${MIG}.sql`));
  assert.match(sql, /security definer\s+set search_path = public, pg_temp/);
  assert.match(sql, /\bstable\b/);
  const corps = sql.slice(sql.indexOf('begin'), sql.indexOf('$$;'));
  assert.ok(corps.indexOf('is_current_user_admin()') > -1 && corps.indexOf('is_current_user_admin()') < corps.indexOf('select '), 'la garde précède toute lecture');
  assert.match(corps, /raise exception [^;]* using errcode = '42501';/);
  assert.doesNotMatch(sql, /\b(insert|update|delete|truncate|alter|drop|create table|execute format|perform)\b/i);
  assert.match(sql, /revoke all on function public\.admin_missions_carte_tableau_bord\(timestamptz\) from public, anon;/);
  assert.match(sql, /grant execute on function public\.admin_missions_carte_tableau_bord\(timestamptz\) to authenticated;/);
  assert.deepEqual(sql.match(/grant [^;]*;/g), ['grant execute on function public.admin_missions_carte_tableau_bord(timestamptz) to authenticated;'], 'un seul grant');
  assert.doesNotMatch(sql, /to (anon|public)\b/i);
  // Toutes les tables et fonctions sont qualifiées par leur schéma.
  const lectures = corps.match(/\b(from|join) +\(?[a-z_.]*/g) ?? [];
  assert.ok(lectures.length >= 4);
  for (const t of lectures) assert.match(t, /\b(from|join) +(public\.[a-z_]+|\()/, `nom non qualifié : ${t}`);
});

test('migration à décider : aucune donnée personnelle rendue (pas d’identifiant d’utilisateur, pas de texte libre du client)', () => {
  const sql = sansCommentaires(lire(`${MIG}.sql`));
  const cles = [...sql.matchAll(/'([a-z_]+)',\s*[a-z(]/g)].map((x) => x[1]).sort();
  assert.deepEqual(cles, ['compte', 'cree_le', 'depuis', 'id', 'jetons_debites', 'jetons_rembourses', 'mission_id', 'missions', 'module_code', 'modules', 'prix_jetons', 'raison', 'statut', 'statut', 'termine_le'].sort());
  assert.doesNotMatch(sql, /'user_id'|email|objectif|criteres|question_en_attente|rapport|conversation_id|projet_id/);
  assert.match(sql, /dense_rank\(\) over \(order by m\.user_id\) as compte/);
  assert.match(sql, /left\(mm\.raison, 160\)/);
  assert.match(sql, /limit 2000/);
  assert.doesNotMatch(sql, /-infinity/, 'période toujours bornée');
});

test('retour arrière : supprime exactement la fonction créée, rien d’autre', () => {
  const ret = sansCommentaires(lire(`${MIG}_rollback.sql`)).trim();
  assert.equal(ret, 'drop function if exists public.admin_missions_carte_tableau_bord(timestamptz);');
  assert.match(sansCommentaires(lire(`${MIG}.sql`)), /create or replace function public\.admin_missions_carte_tableau_bord\(p_depuis timestamptz default now\(\) - interval '90 days'\)/);
});

test('la page n’appelle pas is_current_user_admin elle-même (liste figée par integration4-securite-anon) ; aucune écriture', () => {
  const p = lire('../pages/MissionsCarte.tsx');
  assert.doesNotMatch(p, /is_current_user_admin/);
  assert.equal((p.match(/supabase\.rpc\(/g) ?? []).length, 1);
  assert.doesNotMatch(p, /\.from\(/);
});
