// FACTURE-SOURCE-1 — contraste du bouton « Confirmer et lancer » du configurateur de mission (WCAG AA ≥ 4,5:1).
// Dans le fil, une règle large de MimmozIAPage.css impose sa couleur de texte (bleu nuit, !important) à tous les
// descendants des messages : le bouton principal devenait bleu nuit sur bleu. La règle du configurateur doit être plus
// spécifique, en !important, et le blanc sur l'accent doit passer AA.
// Lancement : node --experimental-transform-types --no-warnings --test src/spaces/copilot/rendu/configurateurContraste.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ICI = dirname(fileURLToPath(import.meta.url));
const css = readFileSync(join(ICI, 'composants', 'configurateur.css'), 'utf8');
const page = readFileSync(join(ICI, '..', 'MimmozIAPage.css'), 'utf8');
const jetons = readFileSync(join(ICI, '..', 'theme', 'mpp-tokens.css'), 'utf8');

const lum = (hex: string) => {
  const v = hex.replace('#', '').match(/../g)!.map((x) => parseInt(x, 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
};
const contraste = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
/** Spécificité (classes seulement, ce que ces sélecteurs utilisent) : nombre de `.` et de `[`. */
const specificite = (sel: string) => (sel.match(/\.[a-z]/gi) ?? []).length + (sel.match(/\[/g) ?? []).length;

test('le bouton principal du configurateur reste blanc dans le fil (sélecteur plus spécifique, !important)', () => {
  const regle = css.match(/^(\.mzr-config [^{}\n]*\.mzr-bouton--principal[^{}\n]*)\{([^}]*)\}/m);
  assert.ok(regle, 'règle du bouton principal présente dans configurateur.css');
  assert.match(regle![2], /color:\s*var\(--mzr-sur-accent,\s*#fff\)\s*!important/);
  const large = page.match(/\.mzia-chat-content \.copilot-chat__messages \*/);
  assert.ok(large, 'la règle large du fil existe toujours (sinon ce correctif peut être retiré)');
  for (const sel of regle![1].split(',').map((s) => s.trim())) {
    assert.ok(specificite(sel) > specificite('.mzia-chat-content .copilot-chat__messages *'), `${sel} doit l’emporter`);
  }
});

test('WCAG AA : blanc sur l’accent ≥ 4,5:1 ; le défaut corrigé (bleu nuit sur l’accent) était sous 3:1', () => {
  const bleu = jetons.match(/--mpp-bleu:\s*(#[0-9a-f]{6})/i)![1];
  const nuit = page.match(/\.copilot-chat__disclaimer \{ color: (#[0-9a-f]{6}) !important; \}/i)![1];
  assert.ok(contraste('#ffffff', bleu) >= 4.5, `blanc / ${bleu} = ${contraste('#ffffff', bleu).toFixed(2)}`);
  assert.ok(contraste(nuit, bleu) < 3, `avant : ${nuit} / ${bleu} = ${contraste(nuit, bleu).toFixed(2)}`);
});
