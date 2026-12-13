// src/spaces/copilot/utils/finitions-affichage-1-code.test.ts
// FINITIONS-AFFICHAGE-1, décision n° 55 — blocs de code entre ``` dans le convertisseur du chat et des PDF
// (markdownToSafeHtml) : <pre><code> échappé, aucune coloration, aucun Markdown interprété à l'intérieur ; un texte sans
// ``` donne le même HTML qu'avant (échantillon de chat-rendu-2 : 185 textes sans ```, empreintes de 6825f44b).
//   node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/utils/finitions-affichage-1-code.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { buildCopilotResponsePrintHtml, markdownToSafeHtml } from './exportCopilotPdf.ts';

const nu = (html: string) => html.replace(/ style="[^"]*"/g, '');

test('bloc de code : <pre><code>, contenu tel quel, retraits et lignes vides gardés, texte autour inchangé', () => {
  assert.equal(nu(markdownToSafeHtml('Avant\n```ts\nconst a = 1;\n\n  if (a) b();\n```\nAprès')),
    '<p>Avant</p><pre><code>const a = 1;\n\n  if (a) b();</code></pre><p>Après</p>');
  // Aucune mise en forme dans le bloc : titres, listes, gras, italique, liens, images, tableaux, citations restent du texte.
  const md = '```\n# titre\n- puce\n1. numéro\n**gras** *it* _it_ __g__ `c`\n[l](https://exemple.fr) ![i](https://exemple.fr/a.png)\n| a | b |\n|---|---|\n> cit\n---\n```';
  assert.equal(nu(markdownToSafeHtml(md)),
    '<pre><code># titre\n- puce\n1. numéro\n**gras** *it* _it_ __g__ `c`\n[l](https://exemple.fr) ![i](https://exemple.fr/a.png)\n| a | b |\n|---|---|\n&gt; cit\n---</code></pre>');
  // Le style est fixe : pas de coloration, passage à la ligne des lignes longues, défilement en dernier recours.
  const html = markdownToSafeHtml('```js\nx\n```');
  assert.match(html, /^<pre style="[^"]*white-space:pre-wrap;[^"]*overflow-wrap:anywhere;[^"]*"><code style="[^"]*">x<\/code><\/pre>$/);
  assert.doesNotMatch(html, /class=|language-|<span/);
});

test('clôtures : mot d’information, clôture plus longue, bloc non fermé, retrait, phrase après ``` (pas un bloc)', () => {
  assert.equal(nu(markdownToSafeHtml('```mimmoza-brief\n{"v":1}\n```')), '<pre><code>{&quot;v&quot;:1}</code></pre>');
  assert.equal(nu(markdownToSafeHtml('````\n```\nx\n```\n````\nfin')), '<pre><code>```\nx\n```</code></pre><p>fin</p>');
  assert.equal(nu(markdownToSafeHtml('```\nnon fermé\n# toujours du code')), '<pre><code>non fermé\n# toujours du code</code></pre>');
  assert.equal(nu(markdownToSafeHtml('  ```\n  a\n    b\n c\n  ```')), '<pre><code>a\n  b\nc</code></pre>');
  assert.equal(nu(markdownToSafeHtml('termine par ``` — une seule question\nsuite')), '<p>termine par ``` — une seule question<br>suite</p>');
  // « ```ts js » (deux mots) n'ouvre pas de bloc ; le ``` seul qui suit en ouvre un (vide, non fermé), comme en Markdown courant.
  assert.equal(nu(markdownToSafeHtml('```ts js\nx\n```')), '<p>```ts js<br>x</p><pre><code></code></pre>');
  // Un paragraphe s'arrête avant un bloc ; une liste aussi.
  assert.equal(nu(markdownToSafeHtml('ligne 1\nligne 2\n```\nx\n```')), '<p>ligne 1<br>ligne 2</p><pre><code>x</code></pre>');
  assert.equal(nu(markdownToSafeHtml('- a\n```\nx\n```\n- b')), '<ul><li>a</li></ul><pre><code>x</code></pre><ul><li>b</li></ul>');
  assert.equal(nu(markdownToSafeHtml('```\n```')), '<pre><code></code></pre>');
});

test('non-régression à l’octet : textes sans ``` de l’échantillon chat-rendu-2 (empreintes de 6825f44b)', () => {
  const { cas } = JSON.parse(readFileSync(new URL('./__fixtures__/chat-rendu-2-sans-retrait.json', import.meta.url), 'utf8')) as { cas: { texte: string; sha256: string }[] };
  const sans = cas.filter((c) => !c.texte.includes('```'));
  assert.equal(sans.length, 185);
  for (const { texte, sha256 } of sans) {
    assert.equal(createHash('sha256').update(markdownToSafeHtml(texte), 'utf8').digest('hex'), sha256, texte.slice(0, 80));
  }
  // Accents graves simples ou doubles, sans bloc : inchangés (code en ligne).
  assert.equal(nu(markdownToSafeHtml('a `b` c ``d`` e')), '<p>a <code>b</code> c `<code>d</code>` e</p>');
});

test('sécurité : entrées hostiles dans et autour des blocs de code', () => {
  const cas = [
    '```\n<script>alert(1)</script>\n```',
    '```html\n</code></pre><img src=x onerror=alert(1)>\n```',
    '```"><script>alert(1)</script>\nx\n```',
    '```\n[x](javascript:alert(1))\n![x](data:text/html,<script>alert(1)</script>)\n```',
    '```\n0 marques internes \n```',
    '- a\n  ```\n  <b onclick="alert(1)">\n  ```',
    '> ```\n> <script>\n> ```',
    '```\n' + '<i>'.repeat(20000) + '\n```',
    '```\n'.repeat(5000),
    '`'.repeat(20000),
    '```' + 'a'.repeat(20000) + '\n<svg onload=alert(1)>',
  ];
  const debut = Date.now();
  for (const texte of cas) {
    const html = markdownToSafeHtml(texte);
    assert.doesNotMatch(html, /<(?!\/?(?:p|br|pre|code|ul|ol|li|blockquote|strong|em)\b)[a-z]/i, `${texte.slice(0, 60)} → ${html.slice(0, 200)}`);
    assert.doesNotMatch(html, /<[^>]*\son\w+=/i, texte.slice(0, 60));
    assert.doesNotMatch(html, /(?:href|src)="(?:javascript|data):/i, texte.slice(0, 60));
    assert.doesNotMatch(html, /[]/, texte.slice(0, 60));
    for (const m of html.matchAll(/<(pre|code)\b([^>]*)>/g)) assert.match(m[2], /^ style="[^"<>]*"$/, m[0]);
    // Autant de <pre> ouverts que fermés : le contenu ne peut pas refermer le bloc.
    assert.equal((html.match(/<pre\b/g) ?? []).length, (html.match(/<\/pre>/g) ?? []).length);
  }
  assert.ok(Date.now() - debut < 5000, `conversion en ${Date.now() - debut} ms`);
});

test('PDF d’une réponse : le bloc de code y est rendu de la même façon', () => {
  const html = buildCopilotResponsePrintHtml({ response: { role: 'assistant', text: 'Commande :\n\n```powershell\nnpm run build\n```' }, question: 'Comment ?' }, { generatedAt: '13 décembre 2026' });
  assert.match(nu(html), /<pre><code>npm run build<\/code><\/pre>/);
});
