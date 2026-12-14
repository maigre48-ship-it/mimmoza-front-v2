// deno test --no-lock --no-check --node-modules-dir=none -A supabase/functions/copilot-chat/agent/securite-p0-bilan.test.ts
// (sans Deno : node --import ./docs/securite/outils/deno-test-shim.mjs --test supabase/functions/copilot-chat/agent/securite-p0-bilan.test.ts)
// =============================================================================
// SÉCURITÉ P0 — `get_bilan_promoteur` : lecture de `promoteur_studies` avec la clé
// de service et un `study_id` fourni par le modèle ou par le navigateur.
// Aucun accès réseau, aucune base : un faux client reproduit le comportement de
// PostgREST avec la clé de service (RLS court-circuitée : seuls les filtres
// explicites de la requête s'appliquent).
// =============================================================================
import * as na from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lireEtudePromoteurDuProprietaire, utilisateurDeMission, COLONNES_BILAN } from './bilan-promoteur.ts';

const UTILISATEUR_A = '11111111-1111-4111-8111-111111111111';
const UTILISATEUR_B = '22222222-2222-4222-8222-222222222222';
const ETUDE_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ETUDE_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

type Ligne = Record<string, unknown>;

/** Faux client « clé de service » : aucune RLS, seuls les .eq() de la requête filtrent. */
function fauxClientService(lignes: Ligne[]) {
  const journal: Array<{ table: string; filtres: Array<[string, unknown]> }> = [];
  const client = {
    from(table: string) {
      const appel = { table, filtres: [] as Array<[string, unknown]> };
      journal.push(appel);
      const chaine = {
        select() { return chaine; },
        eq(col: string, val: unknown) { appel.filtres.push([col, val]); return chaine; },
        maybeSingle() {
          const r = lignes.filter((l) => appel.filtres.every(([c, v]) => l[c] === v));
          return Promise.resolve({ data: r[0] ?? null, error: null });
        },
      };
      return chaine;
    },
  };
  return { client, journal };
}

const BASE: Ligne[] = [
  { id: ETUDE_A, user_id: UTILISATEUR_A, title: 'Opération de A', bilan: { ca_previsionnel: 1 }, foncier: null, updated_at: 'x' },
  { id: ETUDE_B, user_id: UTILISATEUR_B, title: 'Opération secrète de B', bilan: { ca_previsionnel: 2_000_000, marge_nette: 300_000 }, foncier: { commune_insee: '92064' }, updated_at: 'y' },
];

Deno.test('PREUVE AVANT — la requête d’origine (filtre sur id seul) rend l’étude de B à l’utilisateur A', async () => {
  const { client } = fauxClientService(BASE);
  // Reproduction exacte de l'ancienne requête de toolBilanPromoteur (index.ts, avant correctif).
  const { data } = await client.from('promoteur_studies').select('id, title, bilan, foncier, updated_at')
    .eq('id', ETUDE_B).maybeSingle() as { data: Ligne | null };
  // L'appelant est A ; rien dans la requête ne le dit : la ligne de B sort.
  na.equal(data?.user_id, UTILISATEUR_B);
  na.equal(data?.title, 'Opération secrète de B');
});

Deno.test('APRÈS — A ne peut plus lire l’étude de B (même résultat qu’un identifiant inexistant)', async () => {
  const { client, journal } = fauxClientService(BASE);
  const r = await lireEtudePromoteurDuProprietaire(client, ETUDE_B, UTILISATEUR_A);
  na.equal(r.refus, null);
  na.equal(r.data, null);
  na.deepEqual(journal[0].filtres, [['id', ETUDE_B], ['user_id', UTILISATEUR_A]]);
});

Deno.test('APRÈS — le propriétaire lit toujours son étude, avec les mêmes colonnes qu’avant', async () => {
  const { client } = fauxClientService(BASE);
  const r = await lireEtudePromoteurDuProprietaire(client, ETUDE_A, UTILISATEUR_A);
  na.equal(r.data?.title, 'Opération de A');
  na.equal(COLONNES_BILAN, 'id, title, bilan, foncier, updated_at');
});

Deno.test('APRÈS — sans identité vérifiée, aucune requête n’est faite', async () => {
  const { client, journal } = fauxClientService(BASE);
  for (const u of [null, undefined, '', 'pas-un-uuid']) {
    const r = await lireEtudePromoteurDuProprietaire(client, ETUDE_B, u as string | null);
    na.equal(r.refus, 'identite');
  }
  na.equal(journal.length, 0);
});

Deno.test('APRÈS — un study_id qui n’est pas un UUID est refusé sans requête', async () => {
  const { client, journal } = fauxClientService(BASE);
  const r = await lireEtudePromoteurDuProprietaire(client, "x' or 1=1 --", UTILISATEUR_A);
  na.equal(r.refus, 'identifiant');
  na.equal(journal.length, 0);
});

Deno.test('Mission — l’identité vient de mission_user_id posé par contexteMission (UUID seulement)', () => {
  na.equal(utilisateurDeMission({ mission_user_id: UTILISATEUR_B }), UTILISATEUR_B);
  na.equal(utilisateurDeMission({ mission_user_id: 'admin' }), null);
  na.equal(utilisateurDeMission(null), null);
  na.equal(utilisateurDeMission({}), null);
});

Deno.test('Câblage — index.ts et mission.ts passent une identité vérifiée, jamais ctx.user.id', () => {
  const index = readFileSync(new URL('../index.ts', import.meta.url), 'utf8');
  const mission = readFileSync(new URL('./mission.ts', import.meta.url), 'utf8');
  // Plus aucune lecture directe de promoteur_studies dans index.ts : tout passe par le module borné.
  na.equal(/from\(\s*['"]promoteur_studies['"]\s*\)/.test(index), false);
  na.match(index, /case 'get_bilan_promoteur':\s+return await toolBilanPromoteur\(input, ctx, auth\?\.userId \?\? missionUserId\);/);
  na.match(index, /executeTool: \(n, i, c\) => executeTool\(n, i, c as unknown as MimmozaContext, null, utilisateurDeMission\(c\)\)/);
  // Intégration (registre T1.4) : si executeTool enveloppe l'exécution (REGISTRE.executer → executeToolBrut),
  // l'enveloppe doit recevoir ET transmettre missionUserId ; sinon le 5e argument ci-dessus serait perdu.
  if (/function executeToolBrut\(/.test(index)) {
    na.match(index, /function executeTool\(\s*name: string,[\s\S]{0,500}?missionUserId: string \| null = null,\s*\): Promise<ToolResult> \{\s*return REGISTRE\.executer\(/);
    na.match(index, /\(\) => executeToolBrut\(name, input, ctx, auth, missionUserId\)/);
    na.match(index, /async function executeToolBrut\([\s\S]{0,500}?missionUserId: string \| null = null,/);
  }
  // Le chemin du chat (traiterRequete) appelle executeTool avec 4 arguments : missionUserId reste null.
  // (BIM-17, intégration : la boucle de Mimmo passe `entreeOutil`, l'entrée du modèle complétée par le SERVEUR.)
  na.equal((index.match(/await executeTool\(tu\.name, (?:tu\.input|entreeOutil), ctx, auth\)/g) ?? []).length, 2);
  // Aucun autre appel ne passe un 5e argument (identité de mission) que le moteur de mission.
  // Décision n° 11 (14/12) : route interne « mission de fond » (D-PA-4, clé de service + secret interne, identité lue en base)
  // et bilan avec mixité (MIXITE-LLS-1, même boucle du chat, même ctx / auth, 4 arguments : missionUserId reste null).
  na.match(index, /executer: \(n, i, c, missionUserId\) => executeTool\(n, i, c as unknown as MimmozaContext, null, missionUserId\)/);
  na.match(index, /\(i\) => executeTool\(tu\.name, i, ctx, auth\)/);
  na.equal((index.match(/(?<!function )\bexecuteTool\(/g) ?? []).length, 5, 'appels de executeTool : 2 boucles du chat + bilan avec mixité + depsMoteur + route interne mission de fond');
  na.match(mission, /mission_user_id: m\.user_id,/);
});
