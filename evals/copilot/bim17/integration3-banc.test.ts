// evals/copilot/bim17/integration3-banc.test.ts — Intégration MPP 3 : correction ciblée du banc (R26b).
// Banc réel Sonnet 5.5 du 01/12 (17/18) : R26b #2 notée en échec parce que Mimmo a lu le compte rendu des variantes
// par studio_attendre et non par projet_etat. Les deux sources sont équivalentes : « projet_etat|studio_attendre ».
// node --experimental-transform-types --no-warnings --test evals/copilot/bim17/integration3-banc.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { noter } from './notation.ts';

const attendus = { outils: ['projet_etat|studio_attendre'] };
const essai = (noms: string[]) => ({ appels: noms.map((nom) => ({ nom, entree: {}, sortie: {} })), textes: ['ok'] });

test('outils alternatifs « a|b » : l’un ou l’autre suffit, aucun des deux = échec', () => {
  for (const [noms, attendu] of [[['projet_etat'], true], [['studio_attendre'], true], [['studio_catalogue'], false], [[], false]] as const) {
    const n = noter(attendus, ['message'], essai([...noms]), '', () => false);
    const c = n.criteres.find((x) => x.nom.startsWith('outil '))!;
    assert.equal(c.ok, attendu, noms.join(','));
  }
  assert.equal(noter({ outils: ['projet_etat'] }, ['message'], essai(['projet_etat']), '', () => false).criteres[0]!.ok, true, 'outil seul inchangé');
});

test('R26b admet projet_etat OU studio_attendre ; les autres scénarios sont inchangés', () => {
  const src = readFileSync(new URL('./banc-agent.ts', import.meta.url), 'utf8');
  assert.match(src, /id: 'R26b'[\s\S]*?outils: \['projet_etat\|studio_attendre'\]/);
  assert.equal((src.match(/\|studio_attendre'/g) ?? []).length, 1, 'seul R26b est concerné');
});
