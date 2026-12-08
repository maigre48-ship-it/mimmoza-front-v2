// BRANCHEMENTS-CHAT-2 — DPGF → contexte de page du chat (`travauxDpgf`), envoyé par EcranBimCout et copilotClient.
// node --import ./scripts/crochets-tests.mjs --test src/lib/bim/dpgfContexteChat.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { construireDpgf } from './dpgf.ts';
import { travauxDpgfPourChat } from './dpgfContexteChat.ts';
import { chiffrageEssai } from './__fixtures__/chiffrageEssai.ts';

test('DPGF → contexte du chat : lots chiffrés, total des lots, source, aléas, lignes à renseigner', () => {
  const d = construireDpgf(chiffrageEssai());
  const c = travauxDpgfPourChat(d)!;
  assert.deepEqual(c.lots.map((l) => [l.code, l.montantHT]), [['01', 80_000], ['03', 400_000], ['06', 120_000]]);
  assert.equal(c.totalLotsHT, 600_000);
  assert.match(c.source, /^DPGF de la maquette 3D \(chiffrage /);
  assert.equal(c.aleasTaux, d.aleas.taux);
  assert.equal(c.lignesARenseigner, d.lignesARenseigner);
  assert.equal(c.complet, d.complet);
  assert.equal(c.complet, false, 'le lot 17 de l’essai est à renseigner : total partiel');
  assert.equal(travauxDpgfPourChat(null), null);
});

test('écran et client : EcranBimCout pousse travauxDpgf dans le contexte, le retire en partant ; copilotClient l’envoie', () => {
  const ecran = readFileSync(new URL('../../spaces/copilot/studio3d/bim/EcranBimCout.tsx', import.meta.url), 'utf8');
  assert.match(ecran, /setActiveCopilotContext\(\{ travauxDpgf: travauxDpgfPourChat\(dpgf\) \?\? undefined \}\)/);
  assert.match(ecran, /return \(\) => useActiveCopilotContext\.getState\(\)\.setActiveCopilotContext\(\{ travauxDpgf: undefined \}\)/);
  const client = readFileSync(new URL('../../spaces/copilot/lib/copilotClient.ts', import.meta.url), 'utf8');
  assert.match(client, /\.\.\.\(travauxDpgf \? \{ travauxDpgf \} : \{\}\),/);
  const store = readFileSync(new URL('../../spaces/copilot/store/activeCopilotContext.store.ts', import.meta.url), 'utf8');
  assert.match(store, /travauxDpgf\?: TravauxDpgfChat;/);
  assert.match(store, /travauxDpgf: +undefined,/);
});
