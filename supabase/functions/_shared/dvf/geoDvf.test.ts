// supabase/functions/_shared/dvf/geoDvf.test.ts
// DVF-IMPORT-1 — parseur et mise en forme geo-dvf (extrait RÉEL d'Ascain 2024 + cas limites construits).
// Sans Deno : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/dvf/geoDvf.test.ts
import * as na from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  cleMemoire, COLONNES_GEO_DVF, decouperLigneCsv, departementDeCommune, departementsDvf, enregistrementsCsv,
  hexVersUuid, indexEnTete, lireCsvGeoDvf, mapperEnregistrement,
} from './geoDvf.ts';
// TESTS-ROUGES-1 : fins de ligne Windows (CRLF, conversion de Git) neutralisées À LA LECTURE ; ce qui est vérifié ne change pas.
const sansCR = (s: string): string => s.replace(/\r\n/g, '\n');

const CSV = sansCR(readFileSync(new URL('./__fixtures__/geo-dvf-64065-2024.csv', import.meta.url), 'utf8'));
const ENTETE = CSV.split('\n')[0];

Deno.test('geoDvf 1 — en-tête réel = 40 colonnes officielles, dans l\'ordre', () => {
  na.deepEqual(ENTETE.split(','), [...COLONNES_GEO_DVF]);
});

Deno.test('geoDvf 2 — découpage CSV : sans guillemets, avec guillemets, guillemet doublé, champ ouvert', () => {
  na.deepEqual(decouperLigneCsv('a,,b').champs, ['a', '', 'b']);
  na.deepEqual(decouperLigneCsv('a,"RUE X, Y",c').champs, ['a', 'RUE X, Y', 'c']);
  na.deepEqual(decouperLigneCsv('"dit ""le"" bois",2').champs, ['dit "le" bois', '2']);
  na.equal(decouperLigneCsv('a,"début').ouverte, true);
  const recs = [...enregistrementsCsv(['x,"ligne', 'suite",y', '', 'z,w\r'])];
  na.equal(recs.length, 2);
  na.deepEqual(recs[0].champs, ['x', 'ligne\nsuite', 'y']);
  na.deepEqual(recs[1].champs, ['z', 'w']);
});

Deno.test('geoDvf 3 — fichier réel : 177 lignes, 0 rejet, valeurs typées', () => {
  const { lignes, rejets } = lireCsvGeoDvf(CSV, 2024);
  na.equal(lignes.length, 177);
  na.deepEqual(rejets, {});
  const l = lignes[0];
  na.equal(l.id_mutation, CSV.split('\n')[1].split(',')[0]);
  na.equal(l.date_mutation, '2024-01-16');
  na.equal(l.type_local, 'Appartement');
  na.equal(l.surface_reelle_bati, 67);
  na.equal(l.longitude, -1.630895);
  na.equal(typeof l.valeur_fonciere, 'number');
  na.equal(new Set(lignes.map((x) => x.cle)).size, 177);
});

Deno.test('geoDvf 4 — rejets motivés et coordonnées incohérentes neutralisées', () => {
  const idx = indexEnTete(ENTETE.split(','));
  const base = CSV.split('\n')[1].split(',');
  const avec = (col: string, v: string) => { const c = [...base]; c[idx[col]] = v; return c; };
  const ctx = { millesime: 2024, cle: hexVersUuid('0'.repeat(32)) };
  na.deepEqual(mapperEnregistrement(avec('id_mutation', ''), idx, ctx), { rejet: 'id_mutation' });
  na.deepEqual(mapperEnregistrement(avec('date_mutation', '16/01/2024'), idx, ctx), { rejet: 'date' });
  na.deepEqual(mapperEnregistrement(avec('code_commune', '6406'), idx, ctx), { rejet: 'commune' });
  const r = mapperEnregistrement(avec('latitude', '999'), idx, ctx);
  na.ok('ligne' in r && r.ligne.latitude === null && r.ligne.longitude === null);
  const corse = mapperEnregistrement(avec('code_commune', '2A004'), idx, ctx);
  na.ok('ligne' in corse);
  na.throws(() => indexEnTete(['a', 'b']), /colonnes manquantes/);
});

Deno.test('geoDvf 5 — départements et clés', () => {
  na.equal(departementDeCommune('97411'), '974');
  na.equal(departementDeCommune('2B033'), '2B');
  na.equal(departementDeCommune('64065'), '64');
  const deps = departementsDvf();
  na.equal(deps.length, 98, '95 numéros − 20 + 2A/2B − 57/67/68 + 5 DOM');
  na.ok(!deps.includes('57') && deps.includes('2A') && deps.includes('976'));
  na.equal(hexVersUuid('0123456789abcdef0123456789ABCDEF'), '01234567-89ab-cdef-0123-456789abcdef');
  na.equal(cleMemoire('x', 1), cleMemoire('x', 1));
  na.notEqual(cleMemoire('x', 1), cleMemoire('x', 2));
});
