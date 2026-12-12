// INTÉGRATION 14 — calculer_bilan_marchand, interrupteur COPILOT_BILAN_MARCHAND ALLUMÉ (« actif »). Les goldens et
// registre.json sont ceux du mode ÉTEINT (meta-4, sans régénération) ; chaque différence allumé / éteint est justifiée ici
// (patron de faisabilite-variantes-allume.test.ts). État éteint : integration14-marchand-eteint.test.ts.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/integration14-marchand.test.ts
/* eslint-disable @typescript-eslint/no-explicit-any -- index.ts est importé dynamiquement, sans types (test) */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { CHAT_BILAN_MARCHAND_SCHEMA } from '../_shared/finance/marchand/mod.ts';
import { selectToolNames } from '../_shared/copilot-routing/selector.ts';
import { exporterRegistre } from '../_shared/registre/mod.ts';
import { consigneBilanMarchand, executerOutilBilanMarchand } from './agent/bilan-marchand.ts';
import { progressionDuTour } from './agent/reponse-blocs.ts';
// TESTS-ROUGES-1 : fins de ligne Windows (CRLF, conversion de Git) neutralisées À LA LECTURE ; ce qui est vérifié ne change pas.
const sansCR = (s: string): string => s.replace(/\r\n/g, '\n');

Deno.env.set('COPILOT_BILAN_MARCHAND', 'actif');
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
const PHRASE = consigneBilanMarchand(() => 'actif');

test('ALLUMÉ — outils des 3 modes = golden éteint + calculer_bilan_marchand (juste après calculer_bilan_financier), rien d’autre', () => {
  for (const mode of ['quick', 'advanced', 'report']) {
    const on = charge(index.toolsForMode(mode));
    const off = JSON.parse(sansCR(Deno.readTextFileSync(new URL(`outils-${mode}.json`, eteint))));
    const i = on.findIndex((t: { name: string }) => t.name === 'calculer_bilan_marchand');
    assert.ok(i > 0, mode);
    assert.equal(on[i - 1].name, 'calculer_bilan_financier', mode);
    assert.equal(on[i].input_schema, CHAT_BILAN_MARCHAND_SCHEMA);
    assert.deepEqual(on.filter((_: unknown, k: number) => k !== i), off, mode);
  }
});

test('ALLUMÉ — prompt système = golden éteint + la seule phrase de consigne (règle 4sexvicies)', () => {
  assert.ok(PHRASE.includes('appelle calculer_bilan_marchand plutôt que calculer_bilan_financier'));
  for (const mode of ['quick', 'advanced', 'report']) {
    for (const vertical of ['promoteur', 'generique']) {
      const on = index.buildSystemPrompt({ vertical, route: '/mimmozia' }, mode) + '\n';
      const off = sansCR(Deno.readTextFileSync(new URL(`prompt-systeme-${vertical}-${mode}.txt`, eteint)));
      assert.equal(on.split(PHRASE).length, 2, `${vertical} ${mode}`);
      assert.equal(on.replace(PHRASE, ''), off, `${vertical} ${mode}`);
    }
  }
});

test('ALLUMÉ — registre = registre éteint + une entrée (lecture, finance), version suffixée', () => {
  const on = exporterRegistre(index.REGISTRE) as { version: string; nombre: number; outils: any[] };
  const off = JSON.parse(sansCR(Deno.readTextFileSync(new URL('../_shared/registre/registre.json', import.meta.url))));
  assert.equal(on.version, `${off.version}+calculer_bilan_marchand`);
  assert.equal(on.nombre, off.nombre + 1);
  assert.deepEqual(JSON.parse(JSON.stringify(on.outils.filter((o) => o.id !== 'calculer_bilan_marchand'))), off.outils);
  const d = index.REGISTRE.obtenir('calculer_bilan_marchand');
  assert.equal(d.effet, 'lecture'); assert.equal(d.famille, 'finance');
});

test('ALLUMÉ — aiguillage avant le switch : moteur unique, ok / partial, a_citer joint ; cas R1 du journal MARCHAND-BILAN-1', () => {
  assert.match(source, /if \(name === OUTIL_BILAN_MARCHAND && bilanMarchandActif\(\(k\) => Deno\.env\.get\(k\)\)\) return executerOutilBilanMarchand\(input\)/);
  assert.ok(!source.includes("case 'calculer_bilan_marchand'"), 'aucun case nouveau (complétude du registre éteint inchangée)');
  const r = executerOutilBilanMarchand({
    prix_achat_eur: 200_000, travaux_devis: [{ libelle: 'Rénovation T3', montant_ht_eur: 40_000 }], honoraires_ht_eur: 2_000,
    portage_mensuel_eur: 300, lots: [{ prix_eur: 300_000 }], duree_travaux_mois: 4, duree_commercialisation_mois: 4,
    credit_quotite_pct: 80, credit_taux_annuel_pct: 4.8, credit_frais_dossier_eur: 1_000,
  });
  assert.equal(r.status, 'ok');
  assert.equal((r.data as any).a_citer.marge_nette, '36 717 €');
  assert.equal(executerOutilBilanMarchand({}).status, 'partial');
});

test('ALLUMÉ — routage : une question de marchand de biens garde l’outil ; libellé français dans la progression', () => {
  const dispo = index.toolsForMode('quick').map((t: { name: string }) => t.name);
  const s = selectToolNames('Quelle marge et quel TRI pour mon opération de marchand de biens : achat, travaux et revente ?', dispo);
  assert.ok(s.toolNames.includes('calculer_bilan_marchand'), s.reason);
  const p = progressionDuTour([{ id: 'a', nom: 'calculer_bilan_marchand', statut: 'termine' }]);
  assert.equal((p.blocs[0] as any).etapes[0].libelle, 'Calcul du bilan marchand');
});
