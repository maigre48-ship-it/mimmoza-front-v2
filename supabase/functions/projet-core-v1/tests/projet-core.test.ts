// Tests Deno de projet-core-v1 avec un faux client en mémoire (données synthétiques).
// Deno :  deno test --no-lock --no-check -A supabase/functions/projet-core-v1/tests/projet-core.test.ts
// Node :  node --import ./docs/securite/outils/deno-test-shim.mjs --test supabase/functions/projet-core-v1/tests/projet-core.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { traiterRequete, segments } from '../handler.ts';
import { fauxClient, nouvelleBase, type BaseFactice, type Journal } from './faux-client.ts';
import { empreinteGraphe, type Obj } from '../../_shared/projet/graphe.ts';

const A = 'aaaaaaaa-0000-4000-8000-000000000001';
const B = 'bbbbbbbb-0000-4000-8000-000000000002';
const URL_BASE = 'http://localhost:54321/functions/v1/projet-core-v1';
const HORLOGE = () => new Date('2026-12-01T10:00:00Z');

function appel(base: BaseFactice, user: string, methode: string, chemin: string, corps?: unknown, journal?: Journal, accepterV2 = false) {
  const req = new Request(URL_BASE + chemin, {
    method: methode,
    headers: { 'Content-Type': 'application/json' },
    body: corps === undefined ? undefined : typeof corps === 'string' ? corps : JSON.stringify(corps),
  });
  return traiterRequete(req, { db: fauxClient(base, user, journal), userId: user, maintenant: HORLOGE, validation: { accepterV2 } })
    .then(async (r) => ({ statut: r.status, corps: await r.json().catch(() => null) as Obj }));
}

async function projetAvecV1(base: BaseFactice, user = A): Promise<string> {
  const r = await appel(base, user, 'POST', '/projets', { nom: 'Opération synthétique', communeInsee: '92064', parcellesIdu: ['920640000A0001'] });
  assert.equal(r.statut, 201, JSON.stringify(r.corps));
  return String((r.corps['projet'] as Obj)['id']);
}

async function graphe(base: BaseFactice, id: string, n: number): Promise<Obj> {
  const r = await appel(base, A, 'GET', `/projets/${id}/versions/${n}`);
  assert.equal(r.statut, 200, JSON.stringify(r.corps));
  return (r.corps['version'] as Obj)['graphe'] as Obj;
}

function suivante(g: Obj, revParent: number, ajouts: Obj = {}): Obj {
  return { ...g, ...ajouts, revision: { number: revParent + 1, previousNumber: revParent, createdAt: '2026-12-01T10:05:00Z' } };
}

Deno.test('créer un projet : version 1 minimale, version courante posée, empreinte = SHA-256 canonique', async () => {
  const base = nouvelleBase();
  const r = await appel(base, A, 'POST', '/projets', { nom: 'Opération synthétique' });
  assert.equal(r.statut, 201);
  const p = r.corps['projet'] as Obj;
  const v = r.corps['version'] as Obj;
  assert.equal(v['n'], 1);
  assert.equal(v['revision'], 1);
  assert.equal(v['branche'], 'principale');
  assert.equal(v['invariants'], 'non_verifies');
  assert.equal(p['version_courante_id'], v['id']);
  const g = await graphe(base, String(p['id']), 1);
  assert.equal((g['project'] as Obj)['id'], p['id']);
  assert.equal(v['empreinte'], await empreinteGraphe(g));
  assert.equal(base.projects[0]['user_id'], A);
});

Deno.test('créer un projet avec un graphe fourni : id repris du graphe ; graphe invalide refusé AVANT toute écriture', async () => {
  const base = nouvelleBase();
  const id = '22222222-2222-4222-8222-222222222222';
  const g = { format: 'mimmozia.project-graph', schemaVersion: '1.0', project: { id, name: 'Importé', createdAt: '2026-11-01T00:00:00Z' },
    revision: { number: 1, previousNumber: null, createdAt: '2026-11-01T00:00:00Z' }, buildings: [] };
  const ok = await appel(base, A, 'POST', '/projets', { nom: 'Importé', graphe: g, origine: 'import' });
  assert.equal(ok.statut, 201);
  assert.equal((ok.corps['projet'] as Obj)['id'], id);
  const ko = await appel(base, A, 'POST', '/projets', { nom: 'Cassé', graphe: { ...g, project: { ...g.project, id: '33333333-3333-4333-8333-333333333333' }, format: 'x' } });
  assert.equal(ko.statut, 422);
  assert.equal(ko.corps['code'], 'graphe_refuse');
  assert.equal(base.projects.length, 1, 'aucun projet créé pour un graphe refusé');
});

Deno.test('isolation : B ne lit pas, ne liste pas, n\'écrit pas dans le projet de A (404 identique à « inexistant »)', async () => {
  const base = nouvelleBase();
  const id = await projetAvecV1(base);
  const g = await graphe(base, id, 1);
  for (const [m, c, corps] of [
    ['GET', `/projets/${id}`, undefined], ['GET', `/projets/${id}/versions`, undefined], ['GET', `/projets/${id}/versions/1`, undefined],
    ['POST', `/projets/${id}/versions`, { parentN: 1, graphe: suivante(g, 1) }], ['POST', `/projets/${id}/restaurer`, { n: 1 }],
    ['POST', `/projets/${id}/variantes`, { depuisN: 1, branche: 'banque' }],
  ] as [string, string, unknown][]) {
    const r = await appel(base, B, m, c, corps);
    assert.equal(r.statut, 404, `${m} ${c}`);
    assert.equal(r.corps['code'], 'introuvable');
  }
  const vId = String(base.projet_versions[0]['id']);
  assert.equal((await appel(base, B, 'POST', `/versions/${vId}/jalon`, { libelle: 'intrus' })).statut, 404);
  assert.equal(base.projet_versions.length, 1);
  assert.equal(base.projet_jalons.length, 0);
});

Deno.test('créer une version : identité contrôlée, puis verrou optimiste (seconde proposition sur le même parent refusée)', async () => {
  const base = nouvelleBase();
  const id = await projetAvecV1(base);
  const g1 = await graphe(base, id, 1);
  const mauvaisNumero = await appel(base, A, 'POST', `/projets/${id}/versions`, { parentN: 1, graphe: { ...g1, revision: { number: 3, previousNumber: 2, createdAt: '2026-12-01T10:05:00Z' } } });
  assert.equal(mauvaisNumero.statut, 422);
  const autreProjet = await appel(base, A, 'POST', `/projets/${id}/versions`, { parentN: 1, graphe: suivante({ ...g1, project: { ...(g1['project'] as Obj), id: '44444444-4444-4444-8444-444444444444' } }, 1) });
  assert.equal(autreProjet.statut, 422);
  const v2 = await appel(base, A, 'POST', `/projets/${id}/versions`, { parentN: 1, graphe: suivante(g1, 1, { buildings: [{ id: 'bld_a' }] }), libelle: 'Ajout bâtiment A', origine: 'chat' });
  assert.equal(v2.statut, 201, JSON.stringify(v2.corps));
  assert.equal((v2.corps['version'] as Obj)['n'], 2);
  const course = await appel(base, A, 'POST', `/projets/${id}/versions`, { parentN: 1, graphe: suivante(g1, 1, { buildings: [{ id: 'bld_z' }] }) });
  assert.equal(course.statut, 409);
  assert.equal(course.corps['code'], 'conflit_version');
  assert.equal((course.corps['details'] as Obj)['teteN'], 2);
});

Deno.test('course réelle : deux propositions simultanées sur le même parent → une seule acceptée (trigger 40001 → 409)', async () => {
  const base = nouvelleBase();
  const id = await projetAvecV1(base);
  const g1 = await graphe(base, id, 1);
  const [x, y] = await Promise.all([
    appel(base, A, 'POST', `/projets/${id}/versions`, { parentN: 1, graphe: suivante(g1, 1, { buildings: [{ id: 'bld_x' }] }) }),
    appel(base, A, 'POST', `/projets/${id}/versions`, { parentN: 1, graphe: suivante(g1, 1, { buildings: [{ id: 'bld_y' }] }) }),
  ]);
  assert.deepEqual([x.statut, y.statut].sort(), [201, 409]);
  assert.equal(base.projet_versions.length, 2);
});

Deno.test('scénario d\'acceptation T1.3 : un projet, deux versions, retour à la version 1 par une version 3 identique', async () => {
  const base = nouvelleBase();
  const id = await projetAvecV1(base);
  const g1 = await graphe(base, id, 1);
  const v1 = base.projet_versions[0];
  assert.equal((await appel(base, A, 'POST', `/projets/${id}/versions`, { parentN: 1, graphe: suivante(g1, 1, { buildings: [{ id: 'bld_a' }] }) })).statut, 201);
  const r = await appel(base, A, 'POST', `/projets/${id}/restaurer`, { n: 1 });
  assert.equal(r.statut, 201, JSON.stringify(r.corps));
  const v3 = r.corps['version'] as Obj;
  assert.equal(v3['n'], 3);
  assert.equal(v3['revision'], 3);
  assert.equal(v3['restaureDepuisId'], v1['id']);
  assert.equal(r.corps['contenuIdentique'], true);
  assert.equal(v3['empreinteContenu'], v1['empreinte_contenu']);
  const g3 = await graphe(base, id, 3);
  assert.deepEqual(g3['revision'], { number: 3, previousNumber: 2, createdAt: '2026-12-01T10:00:00.000Z', note: 'Restauration de la version 1', removedIds: ['bld_a'] });
  assert.equal(base.projet_versions.length, 3, 'rien n\'a été écrasé');
  const lu = await appel(base, A, 'GET', `/projets/${id}`);
  assert.equal(((lu.corps['versionCourante'] as Obj)['n']), 3);
});

Deno.test('variante : nouvelle branche depuis une version, sans toucher la version courante ; doublon refusé', async () => {
  const base = nouvelleBase();
  const id = await projetAvecV1(base);
  const g1 = await graphe(base, id, 1);
  await appel(base, A, 'POST', `/projets/${id}/versions`, { parentN: 1, graphe: suivante(g1, 1) });
  const r = await appel(base, A, 'POST', `/projets/${id}/variantes`, { depuisN: 1, branche: 'banque', libelle: 'Variante présentée à la banque' });
  assert.equal(r.statut, 201, JSON.stringify(r.corps));
  const v = r.corps['version'] as Obj;
  assert.deepEqual([v['n'], v['revision'], v['branche']], [3, 2, 'banque']);
  assert.equal((await appel(base, A, 'POST', `/projets/${id}/variantes`, { depuisN: 2, branche: 'banque' })).statut, 409);
  assert.equal((await appel(base, A, 'POST', `/projets/${id}/variantes`, { depuisN: 1, branche: 'principale' })).statut, 400);
  assert.equal((await appel(base, A, 'POST', `/projets/${id}/variantes`, { depuisN: 1, branche: 'Avec Espace' })).statut, 400);
  const p = (await appel(base, A, 'GET', `/projets/${id}`)).corps['versionCourante'] as Obj;
  assert.equal(p['n'], 2, 'la variante ne change pas la version courante');
  // Une version sur la variante part de SA tête.
  const gv = await graphe(base, id, 3);
  const suite = await appel(base, A, 'POST', `/projets/${id}/versions`, { parentN: 3, graphe: suivante(gv, 2) });
  assert.equal(suite.statut, 201, JSON.stringify(suite.corps));
  assert.equal((suite.corps['version'] as Obj)['branche'], 'banque');
});

Deno.test('jalon : posé sur une version, listé avec les versions ; type et libellé contrôlés', async () => {
  const base = nouvelleBase();
  const id = await projetAvecV1(base);
  const vId = String(base.projet_versions[0]['id']);
  const r = await appel(base, A, 'POST', `/versions/${vId}/jalon`, { type: 'presentation', libelle: 'Présentée à la banque le 01/12' });
  assert.equal(r.statut, 201, JSON.stringify(r.corps));
  assert.equal((await appel(base, A, 'POST', `/versions/${vId}/jalon`, { type: 'autre', libelle: 'x' })).statut, 400);
  assert.equal((await appel(base, A, 'POST', `/versions/${vId}/jalon`, {})).statut, 400);
  const l = await appel(base, A, 'GET', `/projets/${id}/versions`);
  assert.equal((l.corps['versions'] as Obj[]).length, 1);
  assert.equal(((l.corps['versions'] as Obj[])[0])['graphe'], undefined, 'la liste ne transporte pas les documents');
  assert.equal((l.corps['jalons'] as Obj[])[0]['libelle'], 'Présentée à la banque le 01/12');
});

Deno.test('document de plus de 1 Mo : rangé dans le stockage du propriétaire puis relu', async () => {
  const base = nouvelleBase();
  const journal: Journal = { appels: [] };
  const id = await projetAvecV1(base);
  const g1 = await graphe(base, id, 1);
  const gros = suivante(g1, 1, { extensions: { bourrage: 'x'.repeat(1_100_000) } });
  const r = await appel(base, A, 'POST', `/projets/${id}/versions`, { parentN: 1, graphe: gros }, journal);
  assert.equal(r.statut, 201, JSON.stringify(r.corps));
  const ligne = base.projet_versions[1];
  assert.equal(ligne['graphe'], null);
  assert.match(String(ligne['graphe_ref']), new RegExp(`^${A}/${id}/graphes/v2-[0-9a-f]{8}\\.json$`));
  assert.ok(journal.appels.some((x) => x.startsWith('upload projet-core/')));
  const relu = await graphe(base, id, 2);
  assert.equal(((relu['extensions'] as Obj)['bourrage'] as string).length, 1_100_000);
});

Deno.test('modeleRef : seulement sous <user>/<projet>/modeles/', async () => {
  const base = nouvelleBase();
  const id = await projetAvecV1(base);
  const g1 = await graphe(base, id, 1);
  const ko = await appel(base, A, 'POST', `/projets/${id}/versions`, { parentN: 1, graphe: suivante(g1, 1), modeleRef: `${B}/${id}/modeles/x.glb` });
  assert.equal(ko.statut, 400);
  const ok = await appel(base, A, 'POST', `/projets/${id}/versions`, { parentN: 1, graphe: suivante(g1, 1), modeleRef: `${A}/${id}/modeles/batiment-v2.glb` });
  assert.equal(ok.statut, 201);
  assert.equal((ok.corps['version'] as Obj)['modeleRef'], `${A}/${id}/modeles/batiment-v2.glb`);
});

Deno.test('ProjectGraph v2 : refusé tant que l\'option n\'est pas active, accepté ensuite (schemaVersion additive)', async () => {
  const base = nouvelleBase();
  const id = await projetAvecV1(base);
  const g1 = await graphe(base, id, 1);
  const v2 = suivante({ ...g1, schemaVersion: '2.0', levels: [], units: [] }, 1);
  const refus = await appel(base, A, 'POST', `/projets/${id}/versions`, { parentN: 1, graphe: v2 });
  assert.equal(refus.statut, 422);
  assert.match(JSON.stringify(refus.corps['details']), /v2/);
  const ok = await appel(base, A, 'POST', `/projets/${id}/versions`, { parentN: 1, graphe: v2 }, undefined, true);
  assert.equal(ok.statut, 201, JSON.stringify(ok.corps));
  assert.equal((ok.corps['version'] as Obj)['schemaVersion'], '2.0');
});

Deno.test('requêtes invalides et routage', async () => {
  const base = nouvelleBase();
  assert.equal((await appel(base, A, 'POST', '/projets', '{pas du json')).statut, 400);
  assert.equal((await appel(base, A, 'POST', '/projets', {})).statut, 400);
  assert.equal((await appel(base, A, 'POST', '/projets', { nom: 'x', communeInsee: '9206' })).statut, 400);
  assert.equal((await appel(base, A, 'POST', '/projets', { nom: 'x', latitude: 48.8 })).statut, 400);
  assert.equal((await appel(base, A, 'GET', '/projets/pas-un-uuid')).statut, 404);
  assert.equal((await appel(base, A, 'DELETE', '/projets/x')).statut, 404);
  const id = await projetAvecV1(base);
  assert.equal((await appel(base, A, 'POST', `/projets/${id}/versions`, { graphe: {} })).statut, 400, 'parentN obligatoire quand le projet a des versions');
  assert.equal((await appel(base, A, 'GET', `/projets/${id}/versions/99`)).statut, 404);
  const opt = await traiterRequete(new Request(URL_BASE + '/projets', { method: 'OPTIONS' }), { db: fauxClient(base, A), userId: A });
  assert.equal(opt.status, 200);
  assert.deepEqual(segments('https://x.supabase.co/functions/v1/projet-core-v1/projets/abc/versions'), ['projets', 'abc', 'versions']);
});

Deno.test('sécurité statique : la fonction ne lit jamais la clé service_role et exige un jeton Bearer', () => {
  const index = readFileSync(new URL('../index.ts', import.meta.url), 'utf8');
  const handler = readFileSync(new URL('../handler.ts', import.meta.url), 'utf8');
  const depot = readFileSync(new URL('../../_shared/projet/depot.ts', import.meta.url), 'utf8');
  for (const [nom, src] of [['index.ts', index], ['handler.ts', handler], ['depot.ts', depot]]) {
    assert.doesNotMatch(src.replace(/^\s*\/\/.*$/gm, ''), /SERVICE_ROLE|service_role|serviceRole/, nom);
  }
  assert.match(index, /auth\.getUser\(\)/);
  assert.match(index, /Bearer/);
});
