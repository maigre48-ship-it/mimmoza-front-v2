// src/spaces/copilot/utils/finitions-affichage-1-listes.test.ts
// FINITIONS-AFFICHAGE-1, décision n° 54 — listes écrites en dur (.mzag-puces, .mzdoc-points, .mzdoc-liste) avec puces et
// numéros ; sous-listes numérotées « a. b. » dans les deux PDF, comme dans le site. Le HTML du convertisseur ne change pas.
//   node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/utils/finitions-affichage-1-listes.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { buildCopilotResponsePrintHtml, markdownToSafeHtml } from './exportCopilotPdf.ts';

const lire = (chemin: string) => readFileSync(new URL(chemin, import.meta.url), 'utf8');

test('agent.css : ul.mzag-puces à puces, ol.mzag-puces numérotée', () => {
  const css = lire('../agent/agent.css');
  assert.match(css, /\nul\.mzag-puces \{ list-style: disc outside; \}/);
  assert.match(css, /\nol\.mzag-puces \{ list-style: decimal outside;[^}]*\}/);
  assert.match(css, /\.mzag-puces > li \{ display: list-item; \}/);
});

test('document.css : points (ol) numérotés et engagements (ul) à puces de l’ordre de mission', () => {
  const css = lire('../document/document.css');
  assert.match(css, /\nol\.mzdoc-points \{ list-style: decimal outside; \}/);
  assert.match(css, /\nul\.mzdoc-liste \{ list-style: disc outside; \}/);
  assert.match(css, /\.mzdoc-points > li, \.mzdoc-liste > li \{ display: list-item; \}/);
  // Les composants emploient bien ces classes sur ces balises.
  const panneau = lire('../document/PanneauDocument.tsx');
  assert.match(panneau, /<ol className="mzdoc-points">/);
  assert.match(panneau, /<ul className="mzdoc-liste">/);
});

test('PDF d’une réponse : sous-liste numérotée en « a. b. » par la feuille du document, HTML du convertisseur inchangé', () => {
  const texte = '1. Foncier\n   1. parcelle\n   2. règles\n2. Bilan';
  const html = buildCopilotResponsePrintHtml({ response: { role: 'assistant', text: texte }, question: 'Étapes ?' }, { generatedAt: '13 décembre 2026' });
  assert.match(html, /<style>[^<]*ol ol,ul ol\{list-style-type:lower-alpha\}[^<]*<\/style>/);
  assert.ok(html.includes(markdownToSafeHtml(texte)), 'le HTML de la réponse est celui du convertisseur');
  assert.ok(!/list-style-type/.test(markdownToSafeHtml(texte)), 'aucun style de liste ajouté dans les balises');
});

test('PDF de la conversation : même règle dans sa feuille de style', () => {
  const src = lire('./exportCopilotPdf.ts');
  const debut = src.indexOf('<title>Mimmoza — Conversation</title>');
  assert.ok(debut > 0);
  const style = src.slice(debut, src.indexOf('</style>', debut));
  assert.match(style, /ol ol, ul ol \{ list-style-type:lower-alpha; \}/);
});
