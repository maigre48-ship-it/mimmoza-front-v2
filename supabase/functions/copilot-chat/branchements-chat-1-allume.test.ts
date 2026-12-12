// BRANCHEMENTS-CHAT-1 — chaîne des rendus, interrupteur COPILOT_CHAINE_RENDUS ALLUMÉ (« actif »). Les goldens et
// registre.json sont ceux du mode ÉTEINT (sans régénération) ; chaque différence allumé / éteint est justifiée ici
// (patron d'integration14-marchand.test.ts). État éteint : branchements-chat-1-eteint.test.ts.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/branchements-chat-1-allume.test.ts
/* eslint-disable @typescript-eslint/no-explicit-any -- index.ts est importé dynamiquement, sans types (test) */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { exporterRegistre } from '../_shared/registre/mod.ts';
import { consigneChaineRendus, OUTIL_ETAT_CHAINE_DEF } from './agent/chaine-rendus.ts';
import { OUTIL_STUDIO_COMMANDER_DEF, OUTIL_STUDIO_COMMANDER_HORS_CHAINE_DEF } from './agent/studio-commandes.ts';
import { progressionDuTour } from './agent/reponse-blocs.ts';
// TESTS-ROUGES-1 : fins de ligne Windows (CRLF, conversion de Git) neutralisées À LA LECTURE ; ce qui est vérifié ne change pas.
const sansCR = (s: string): string => s.replace(/\r\n/g, '\n');

Deno.env.set('COPILOT_CHAINE_RENDUS', 'actif');
// deno-lint-ignore no-explicit-any
const D = Deno as any;
const servir = D.serve;
D.serve = () => ({ finished: Promise.resolve(), shutdown: async () => {}, ref() {}, unref() {} });
// deno-lint-ignore no-explicit-any
let index: any;
try { index = await import('./index.ts'); } finally { D.serve = servir; }
const eteint = new URL('./__golden__/', import.meta.url);
const source = sansCR(readFileSync(new URL('./index.ts', import.meta.url), 'utf8'));
const charge = (outils: any[]) => outils.map((t) => ({ name: t.name, description: t.description, input_schema: t.input_schema }));
const PHRASE = consigneChaineRendus(() => 'actif');

test('ALLUMÉ — outils des 3 modes = golden éteint + studio_etat_chaine (après comparer_trois_programmes, avant commander_image et mission_carte : ici, éteints, donc en fin de liste) ; studio_commander avec « montrer-plan-visite » (BRANCHEMENTS-CHAT-2) ; rien d’autre', () => {
  for (const mode of ['quick', 'advanced', 'report']) {
    const on = charge(index.toolsForMode(mode));
    const off = JSON.parse(sansCR(Deno.readTextFileSync(new URL(`outils-${mode}.json`, eteint))));
    assert.equal(on.length, off.length + 1, mode);
    assert.equal(on[on.length - 1].name, 'studio_etat_chaine', mode);
    assert.equal(on[on.length - 1].input_schema, OUTIL_ETAT_CHAINE_DEF.input_schema);
    // BRANCHEMENTS-CHAT-2 : le golden porte la déclaration d'avant (sans « montrer-plan-visite ») ; allumé, la complète.
    const k = off.findIndex((t: { name: string }) => t.name === 'studio_commander');
    assert.ok(k >= 0, mode);
    assert.deepEqual(off[k], JSON.parse(JSON.stringify(charge([OUTIL_STUDIO_COMMANDER_HORS_CHAINE_DEF])[0])), mode);
    const attendu = off.map((t: unknown, i: number) => (i === k ? JSON.parse(JSON.stringify(charge([OUTIL_STUDIO_COMMANDER_DEF])[0])) : t));
    assert.deepEqual(JSON.parse(JSON.stringify(on.slice(0, -1))), attendu, mode);
    assert.ok(on[k].input_schema.properties.commande.enum.includes('montrer-plan-visite'));
  }
});

test('ALLUMÉ — prompt système = golden éteint + la seule phrase de consigne (règle 4sexvicies)', () => {
  assert.ok(PHRASE.includes('calculer_bilan_financier') && PHRASE.includes('studio_etat_chaine'));
  for (const mode of ['quick', 'advanced', 'report']) {
    for (const vertical of ['promoteur', 'generique']) {
      const on = index.buildSystemPrompt({ vertical, route: '/mimmozia' }, mode) + '\n';
      const off = sansCR(Deno.readTextFileSync(new URL(`prompt-systeme-${vertical}-${mode}.txt`, eteint)));
      assert.equal(on.split(PHRASE).length, 2, `${vertical} ${mode}`);
      assert.equal(on.replace(PHRASE, ''), off, `${vertical} ${mode}`);
    }
  }
});

test('ALLUMÉ — registre = registre éteint + une entrée (lecture, sans débit), version suffixée', () => {
  const on = exporterRegistre(index.REGISTRE) as { version: string; nombre: number; outils: any[] };
  const off = JSON.parse(sansCR(Deno.readTextFileSync(new URL('../_shared/registre/registre.json', import.meta.url))));
  assert.equal(on.version, `${off.version}+studio_etat_chaine`);
  assert.equal(on.nombre, off.nombre + 1);
  assert.deepEqual(JSON.parse(JSON.stringify(on.outils.filter((o) => o.id !== 'studio_etat_chaine'))), off.outils);
  const d = index.REGISTRE.obtenir('studio_etat_chaine');
  assert.equal(d.effet, 'lecture'); assert.equal(d.famille, 'rendu');
  assert.equal(d.cout.jetonsMimmoza, 0, 'aucun débit');
});

test('ALLUMÉ — aiguillage avant le switch (aucun case nouveau) ; DPGF lue dans le CONTEXTE ; envStudio porte l’interrupteur', () => {
  assert.match(source, /if \(chaineRendusActif\(\(k\) => Deno\.env\.get\(k\)\)\) \{\n    const dpgf = travauxDpgfDuContexte\(\(ctx as unknown as Record<string, unknown>\)\.travauxDpgf\);/);
  assert.match(source, /if \(name === 'calculer_bilan_financier' && dpgf && input\.sdp_m2 !== undefined && input\.sdp_m2 !== null\) return calculateChatBilan\(input, complementDpgf\(dpgf\)\)/);
  assert.ok(!source.includes("case 'studio_etat_chaine'"), 'aucun case nouveau (complétude du registre éteint inchangée)');
  assert.match(source, /\.\.\.outilsVariantesProgramme\(\(k\) => Deno\.env\.get\(k\)\),\n(  \/\/.*\n)+  \.\.\.outilsChaineRendus\(\(k\) => Deno\.env\.get\(k\)\),\n/);
  assert.match(source, /\.\.\.\(chaineRendusActif\(\(k\) => Deno\.env\.get\(k\)\) \? \{ chaineRendus: true \} : \{\}\),/);
  assert.equal((source.match(/case 'calculer_bilan_financier': return calculateChatBilan\(input\);/g) ?? []).length, 1, 'chemin éteint inchangé');
});

test('ALLUMÉ — libellé français dans la progression', () => {
  const p = progressionDuTour([{ id: 'a', nom: 'studio_etat_chaine', statut: 'termine' }]);
  assert.equal((p.blocs[0] as any).etapes[0].libelle, 'Lecture de la chaîne des rendus');
});
