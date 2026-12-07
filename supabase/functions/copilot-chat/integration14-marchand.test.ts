// INTÉGRATION 14 — branchement de l'outil calculer_bilan_marchand (MARCHAND-BILAN-1 § 7) dans copilot-chat.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/integration14-marchand.test.ts
/* eslint-disable @typescript-eslint/no-explicit-any -- index.ts est importé dynamiquement, sans types (test) */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { CHAT_BILAN_MARCHAND_SCHEMA, executerBilanMarchandTchat } from '../_shared/finance/marchand/mod.ts';
import { selectToolNames } from '../_shared/copilot-routing/selector.ts';
import { META_COPILOT } from '../_shared/registre/meta-copilot.ts';
import { progressionDuTour } from './agent/reponse-blocs.ts';

// index.ts appelle Deno.serve à l'import : neutralisé le temps de l'import (même procédé que registre-golden).
// deno-lint-ignore no-explicit-any
const D = Deno as any;
const servir = D.serve;
D.serve = () => ({ finished: Promise.resolve(), shutdown: async () => {}, ref() {}, unref() {} });
// deno-lint-ignore no-explicit-any
let index: any;
try { index = await import('./index.ts'); } finally { D.serve = servir; }
const source = readFileSync(new URL('./index.ts', import.meta.url), 'utf8');

test('outil déclaré au modèle dans les 3 modes, juste après calculer_bilan_financier, avec le schéma du moteur', () => {
  for (const mode of ['quick', 'advanced', 'report']) {
    const noms = index.toolsForMode(mode).map((t: { name: string }) => t.name);
    const i = noms.indexOf('calculer_bilan_marchand');
    assert.ok(i > 0, mode);
    assert.equal(noms[i - 1], 'calculer_bilan_financier', mode);
  }
  const t = index.TOOLS.find((x: { name: string }) => x.name === 'calculer_bilan_marchand');
  assert.equal(t.input_schema, CHAT_BILAN_MARCHAND_SCHEMA);
  assert.match(t.description, /MARCHAND DE BIENS/);
  assert.ok(META_COPILOT.calculer_bilan_marchand, 'métadonnées du registre');
  assert.equal(index.REGISTRE.obtenir('calculer_bilan_marchand').effet, 'lecture');
});

test('aiguillage : le moteur unique est appelé, statut ok / partial, a_citer joint aux données', () => {
  const debut = source.indexOf("case 'calculer_bilan_marchand': {");
  assert.ok(debut > 0);
  const bloc = source.slice(debut, debut + 400);
  assert.match(bloc, /executerBilanMarchandTchat\(input\)/);
  assert.match(bloc, /status: r\.status === 'ok' \? 'ok' : 'partial'/);
  assert.match(bloc, /a_citer: r\.a_citer/);
  // Cas de référence R1 du journal MARCHAND-BILAN-1 (§ 5), tel que le modèle le transmet.
  const r = executerBilanMarchandTchat({
    prix_achat_eur: 200_000, travaux_devis: [{ libelle: 'Rénovation T3', montant_ht_eur: 40_000 }], honoraires_ht_eur: 2_000,
    portage_mensuel_eur: 300, lots: [{ prix_eur: 300_000 }], duree_travaux_mois: 4, duree_commercialisation_mois: 4,
    credit_quotite_pct: 80, credit_taux_annuel_pct: 4.8, credit_frais_dossier_eur: 1_000,
  });
  assert.equal(r.status, 'ok');
  assert.equal(r.a_citer.marge_nette, '36 717 €');
  assert.equal(executerBilanMarchandTchat({}).status, 'incomplet'); // → 'partial', données demandées, jamais 0
});

test('consigne : le marchand de biens est orienté vers calculer_bilan_marchand ; budget travaux dit HT', () => {
  const prompt = index.buildSystemPrompt({ vertical: 'promoteur', route: '/mimmozia' }, 'quick');
  assert.ok(String(prompt).includes('appelle calculer_bilan_marchand plutôt que calculer_bilan_financier'));
  assert.ok(source.includes('- Budget total HT : '));
  assert.ok(!source.includes('Budget total TTC'));
});

test('routage : une question de marchand de biens garde l’outil ; libellé français dans la progression', () => {
  const dispo = index.toolsForMode('quick').map((t: { name: string }) => t.name);
  const s = selectToolNames('Quelle marge et quel TRI pour mon opération de marchand de biens : achat, travaux et revente ?', dispo);
  assert.ok(s.toolNames.includes('calculer_bilan_marchand'), s.reason);
  const p = progressionDuTour([{ id: 'a', nom: 'calculer_bilan_marchand', statut: 'termine' }]);
  assert.equal((p.blocs[0] as any).etapes[0].libelle, 'Calcul du bilan marchand');
});
