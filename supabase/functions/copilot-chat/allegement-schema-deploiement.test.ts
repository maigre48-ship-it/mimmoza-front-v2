// supabase/functions/copilot-chat/allegement-schema-deploiement.test.ts
// Allègement de copilot-chat, piste 3 (décision du 14/12) : la COPIE de déploiement retire les annotations
// (title, description, $comment) de project-graph.v2.schema.json. Le schéma reste accepté par le validateur et donne
// EXACTEMENT les mêmes erreurs que le schéma source, sur des documents valides et invalides.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs \
//        --test supabase/functions/copilot-chat/allegement-schema-deploiement.test.ts
import { assert, assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { readFileSync } from 'node:fs';
// @ts-ignore module .mjs sans types
import { ANNOTATIONS_SCHEMA, EST_SCHEMA_JSON, sansAnnotationsSchema } from '../../../scripts/preparer-deploiement.mjs';
import { JsonSchemaValidator, assertSupportedKeywords } from '../_shared/projet/projectGraph/jsonSchema.ts';

const CHEMIN = 'supabase/functions/_shared/projet/projectGraph/project-graph.v2.schema.json';
const SOURCE = JSON.parse(readFileSync(new URL('../_shared/projet/projectGraph/project-graph.v2.schema.json', import.meta.url), 'utf8'));
const COPIE = sansAnnotationsSchema(SOURCE) as Record<string, unknown>;

type Obj = Record<string, unknown>;
/** Noms de toutes les propriétés déclarées (properties / definitions), à toute profondeur. */
function nomsDeclares(n: unknown, acc: string[] = [], chemin = '#'): string[] {
  if (!n || typeof n !== 'object') return acc;
  if (Array.isArray(n)) { n.forEach((x, i) => nomsDeclares(x, acc, `${chemin}/${i}`)); return acc; }
  for (const [k, v] of Object.entries(n as Obj)) {
    if ((k === 'properties' || k === 'definitions') && v && typeof v === 'object') for (const nom of Object.keys(v as Obj)) acc.push(`${chemin}/${k}/${nom}`);
    if (k !== 'const' && k !== 'enum') nomsDeclares(v, acc, `${chemin}/${k}`);
  }
  return acc;
}
function annotationsRestantes(n: unknown, acc: string[] = [], chemin = '#', enMap = false): string[] {
  if (!n || typeof n !== 'object') return acc;
  if (Array.isArray(n)) { n.forEach((x, i) => annotationsRestantes(x, acc, `${chemin}/${i}`)); return acc; }
  for (const [k, v] of Object.entries(n as Obj)) {
    if (!enMap && ANNOTATIONS_SCHEMA.has(k) && typeof v === 'string') acc.push(`${chemin}/${k}`);
    if (k === 'const' || k === 'enum') continue;
    annotationsRestantes(v, acc, `${chemin}/${k}`, !enMap && (k === 'properties' || k === 'definitions'));
  }
  return acc;
}

Deno.test('piste 3 · seul le schéma JSON est concerné ; annotations retirées, propriétés déclarées toutes gardées', () => {
  assert(EST_SCHEMA_JSON.test(CHEMIN));
  assert(!EST_SCHEMA_JSON.test('supabase/functions/copilot-chat/catalogueCommandesStudio.json'));
  assert(annotationsRestantes(SOURCE).length > 50, 'le schéma source porte des annotations');
  assertEquals(annotationsRestantes(COPIE), []);
  assertEquals(nomsDeclares(COPIE), nomsDeclares(SOURCE));
  assertSupportedKeywords(COPIE);
  const gain = JSON.stringify(SOURCE).length - JSON.stringify(COPIE).length;
  assert(gain > 5000, `gain ${gain} octets`);
  // Idempotent, et la source n'est pas modifiée.
  assertEquals(sansAnnotationsSchema(COPIE), COPIE);
  assertEquals(JSON.parse(readFileSync(new URL('../_shared/projet/projectGraph/project-graph.v2.schema.json', import.meta.url), 'utf8')), SOURCE);
});

Deno.test('piste 3 · même verdict et mêmes erreurs du validateur, schéma source contre schéma allégé', () => {
  const avant = new JsonSchemaValidator(SOURCE), apres = new JsonSchemaValidator(COPIE);
  const P = '11111111-1111-4111-8111-111111111111', T = '2026-12-01T00:00:00Z';
  const ext = { origin: 'user-input' };
  const m = (v: number) => ({ state: 'known', value: v, unit: 'm', provenance: ext });
  const valide = () => ({
    format: 'mimmozia.project-graph', schemaVersion: '2.0',
    project: { id: P, name: 'Résidence des Tilleuls', createdAt: T, owner: 'SCCV', location: { communeInsee: '64065' } },
    revision: { number: 1, previousNumber: null, createdAt: T, label: 'esquisse' },
    buildings: [{ id: 'bld_A', rev: 1, scenarioId: 'scn_1', name: 'Bâtiment A', origin: 'generated', authorityRefId: null, naturalKey: 'bat:uid-A',
      model: { kind: 'architectural-project', key: 'uid-A' }, footprint: { state: 'unknown', reason: 'modèle détaillé' },
      levelsAboveGround: { state: 'known', value: 1, unit: 'level', provenance: ext }, height: m(3) }],
    levels: [{ id: 'lvl_0', rev: 1, buildingId: 'bld_A', index: 0, naturalKey: 'bat:uid-A/niv:0', name: 'RDC', elevation: m(0), height: m(3) }],
    scenarios: [{ id: 'scn_1', rev: 1, name: 'Studio', status: 'candidate', parcelIds: [], ruleSetIds: [] }],
    idMap: { levels: { 'bat:uid-A/niv:0': 'lvl_0' }, units: {}, rooms: {} },
  } as Obj);
  const cas: unknown[] = [valide(), {}, null, 'x', { ...valide(), planning: [] }, { ...valide(), schemaVersion: 2 },
    { ...valide(), project: { id: 'pas-un-uuid' } }, { ...valide(), levels: [{ id: 'rom_a1' }] }, { ...valide(), buildings: 'non' }];
  assertEquals(avant.validate(cas[0]), [], 'le document de référence est valide');
  for (const doc of cas) assertEquals(apres.validate(doc), avant.validate(doc), JSON.stringify(doc).slice(0, 80));
});
