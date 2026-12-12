import assert from 'node:assert/strict';
import test from 'node:test';
import { buildCopilotResponsePrintHtml, markdownToSafeHtml } from './exportCopilotPdf.ts';

test('produit du HTML structuré sans réintroduire de HTML utilisateur', () => {
  const html = markdownToSafeHtml([
    '## Section',
    '<script>alert(1)</script>',
    '> Avertissement',
    '| Source | Valeur |',
    '| --- | --- |',
    '| IGN | 42 |',
    '[Source sûre](https://example.com/data)',
    '[Lien refusé](javascript:alert(1))',
  ].join('\n'));

  assert.match(html, /<h2/);
  assert.match(html, /<blockquote/);
  assert.match(html, /<table/);
  assert.match(html, /href="https:\/\/example\.com\/data"/);
  assert.match(html, /rel="noopener noreferrer"/);
  assert.doesNotMatch(html, /<script>/);
  assert.doesNotMatch(html, /href="javascript:/);
  assert.match(html, /&lt;script&gt;/);
});

test('le rapport imprimable possède un titre et un pied final non superposé', () => {
  const html = buildCopilotResponsePrintHtml({
    response: { role: 'assistant', text: '## Résultat\n\n| A | B |\n|---|---|\n| 1 | 2 |' },
    question: 'Quelle analyse ?',
  }, { generatedAt: '21 août 2026' });

  assert.match(html, /<title>Rapport Mimmoza — Analyse immobilière<\/title>/);
  assert.match(html, /<footer class="report-end">/);
  assert.match(html, /\.report-end\{position:static/);
  assert.doesNotMatch(html, /position:fixed/);
  assert.doesNotMatch(html, /about:blank/);
});

// ── CHAT-RENDU-1 : italique _…_ (mention commune des modules), code mis de côté, feuilles de style du chat ──
const nu = (html: string) => html.replace(/ style="[^"]*"/g, '');

test('CHAT-RENDU-1 : la mention commune « _Document indicatif…_ » sort en italique, sans tirets bas', () => {
  const html = nu(markdownToSafeHtml('Plafond théorique sous hypothèses, pas un projet dessiné. _Document indicatif, à valider par un professionnel._'));
  assert.equal(html, '<p>Plafond théorique sous hypothèses, pas un projet dessiné. <em>Document indicatif, à valider par un professionnel.</em></p>');
  assert.equal(nu(markdownToSafeHtml('_Document indicatif, à valider par un professionnel._ Les hypothèses marquées [H] sont des valeurs par défaut.')),
    '<p><em>Document indicatif, à valider par un professionnel.</em> Les hypothèses marquées [H] sont des valeurs par défaut.</p>');
  assert.equal(nu(markdownToSafeHtml('« _cité_ », (_note_) : _fin_.')), '<p>« <em>cité</em> », (<em>note</em>) : <em>fin</em>.</p>');
  assert.equal(nu(markdownToSafeHtml('- puce _penchée_\n\n| _a_ | b |\n|---|---|\n| c | _d_ |')),
    '<ul><li>puce <em>penchée</em></li></ul><div class="copilot-markdown-table-wrap"><table><tr><th><em>a</em></th><th>b</th></tr><tr><td>c</td><td><em>d</em></td></tr></table></div>');
});

test('CHAT-RENDU-1 : pas d’italique au milieu d’un mot, d’un identifiant, d’un chemin ou d’une adresse', () => {
  for (const texte of [
    'voir mission_carte_v1 et a_b_c', 'dossier _shared/urbanisme puis _data', 'fichier 200046977_RLP_reglement_20_00_20261103.pdf',
    'https://exemple.fr/_x_/y?a=_b_', 'snake_case_ suivi', '_ pas _ ni _fin _', 'x_ y _z', 'COPILOT_MISSION_CARTE et SURFACE_MOYENNE_LOGEMENT_M2',
  ]) {
    const html = markdownToSafeHtml(texte);
    assert.doesNotMatch(html, /<em>/, texte);
    assert.equal(nu(html), `<p>${texte}</p>`, texte);
  }
  // Un identifiant à l'intérieur d'un passage en italique garde ses tirets bas.
  assert.equal(nu(markdownToSafeHtml('_voir mission_carte_v1 ici_')), '<p><em>voir mission_carte_v1 ici</em></p>');
  // L'italique ne passe pas d'une ligne à l'autre et ne coupe pas un gras.
  assert.doesNotMatch(markdownToSafeHtml('ligne _un\ndeux_ suite'), /<em>/);
  assert.equal(nu(markdownToSafeHtml('_a **b_ c**')), '<p>_a <strong>b_ c</strong></p>');
  assert.equal(nu(markdownToSafeHtml('_**gras penché**_ et **_x_**')), '<p><em><strong>gras penché</strong></em> et <strong><em>x</em></strong></p>');
});

test('CHAT-RENDU-1 : rien n’est mis en forme dans le code ni dans l’adresse d’un lien', () => {
  assert.equal(nu(markdownToSafeHtml('`_code_` et `**a**` et `x_y`')), '<p><code>_code_</code> et <code>**a**</code> et <code>x_y</code></p>');
  const lien = nu(markdownToSafeHtml('[_texte_ du lien](https://exemple.fr/a_b_c/_d_?e=_f_) fin'));
  assert.match(lien, /href="https:\/\/exemple\.fr\/a_b_c\/_d_\?e=_f_"/);
  assert.match(lien, /><em>texte<\/em> du lien<\/a> fin/);
  assert.equal(nu(markdownToSafeHtml('[`code_x` ici](https://exemple.fr)')), '<p><a href="https://exemple.fr" target="_blank" rel="noopener noreferrer"><code>code_x</code> ici</a></p>');
  assert.doesNotMatch(markdownToSafeHtml('`a` [b](https://exemple.fr) `c`'), /[\uE000\uE001]/);
});

test('CHAT-RENDU-1 (sécurité) : l’italique ne réintroduit aucun HTML ni aucun attribut', () => {
  const cas = [
    '_<script>alert(1)</script>_', '_<img src=x onerror=alert(1)>_', '_" onmouseover="alert(1)_', "_' onclick='alert(1)_",
    '_[x](javascript:alert(1))_', '_</em><script>alert(1)</script>_', '`_<b>x</b>_`', '_a_<svg onload=alert(1)>_b_',
    '\uE0000\uE001 _x_ \uE0001\uE001', '_&lt;script&gt;_',
  ];
  for (const texte of cas) {
    const html = markdownToSafeHtml(texte);
    assert.doesNotMatch(html, /<(?!\/?(?:p|em|strong|code|br|a)\b)/i, `${texte} → ${html}`);
    assert.doesNotMatch(html, /<[^>]*\son\w+=/i, `${texte} → ${html}`);
    assert.doesNotMatch(html, /href="javascript:/i, texte);
    assert.doesNotMatch(html, /[\uE000\uE001]/, texte);
  }
  assert.equal(nu(markdownToSafeHtml('_<script>alert(1)</script>_')), '<p><em>&lt;script&gt;alert(1)&lt;/script&gt;</em></p>');
});

test('CHAT-RENDU-1 : feuilles de style du chat — puces et numéros rétablis, titres pas plus petits que le texte, mots non coupés dans les tableaux', async () => {
  const { readFileSync } = await import('node:fs');
  const css = readFileSync(new URL('../components/CopilotMessage.css', import.meta.url), 'utf8');
  assert.match(css, /\.copilot-message-markdown ul \{ list-style: disc outside; \}/);
  assert.match(css, /\.copilot-message-markdown ol \{ list-style: decimal outside; \}/);
  assert.match(css, /\.copilot-message-markdown ul ul[^{]*\{ list-style-type: circle; \}/);
  assert.match(css, /\.copilot-message-markdown ol ol[^{]*\{ list-style-type: lower-alpha; \}/);
  for (const n of [1, 2, 3]) {
    const m = new RegExp(`\\.copilot-message-markdown:not\\(\\.copilot-rapport\\) h${n} \\{ font-size: ([\\d.]+)em !important; \\}`).exec(css);
    assert.ok(m && Number(m[1]) > 1, `h${n} plus grand que le texte courant`);
  }
  assert.match(css, /\.copilot-message-markdown table td \{ overflow-wrap: break-word; \}/);
  const rendu = readFileSync(new URL('../rendu/rendu.css', import.meta.url), 'utf8');
  assert.match(rendu, /\.mzr-texte table th \{ white-space: nowrap; \}/);
  assert.match(rendu, /\.mzr-texte table td \{ min-width: 9\.5em; \}/);
});
