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

// ── CHAT-RENDU-2 : sous-listes (3 niveaux), faux italiques *…* et faux gras __…__, listes des panneaux ──────────────
const BALISES_PERMISES = /<(?!\/?(?:p|em|strong|code|br|a|ul|ol|li|h[1-6]|blockquote|hr|div|table|tr|th|td)\b)/i;
const profondeurListes = (html: string) => {
  let d = 0;
  let max = 0;
  for (const m of html.matchAll(/<(\/?)(?:ul|ol)\b/g)) { d += m[1] ? -1 : 1; max = Math.max(max, d); }
  assert.equal(d, 0, 'listes toutes refermées');
  return max;
};

test('CHAT-RENDU-2 : les sous-listes sont gardées (2 et 3 niveaux, puces et numéros mêlés)', () => {
  assert.equal(nu(markdownToSafeHtml('- un\n  - deux\n    - trois\n- quatre')),
    '<ul><li>un<ul><li>deux<ul><li>trois</li></ul></li></ul></li><li>quatre</li></ul>');
  assert.equal(nu(markdownToSafeHtml('1. un\n   - a\n   - b\n2. deux\n   1. x\n   2. y\n3. trois')),
    '<ol><li>un<ul><li>a</li><li>b</li></ul></li><li>deux<ol><li>x</li><li>y</li></ol></li><li>trois</li></ol>');
  // Tabulations (une tabulation = 4 espaces) et retraits de 2, 3 ou 4 espaces.
  assert.equal(nu(markdownToSafeHtml('- a\n\t- b\n\t\t1. c\n- d')), '<ul><li>a<ul><li>b<ol><li>c</li></ol></li></ul></li><li>d</li></ul>');
  assert.equal(nu(markdownToSafeHtml('* a\n    * b\n        * c')), '<ul><li>a<ul><li>b<ul><li>c</li></ul></li></ul></li></ul>');
  // Au-delà de 3 niveaux, les éléments restent au 3e ; le retour à un niveau plus haut est suivi.
  assert.equal(nu(markdownToSafeHtml('- 1\n  - 2\n    - 3\n      - 4\n        - 5\n  - 2 bis\n- 1 bis')),
    '<ul><li>1<ul><li>2<ul><li>3</li><li>4</li><li>5</li></ul></li><li>2 bis</li></ul></li><li>1 bis</li></ul>');
  // Dans une sous-liste, puces puis numéros donnent deux listes dans le même élément ; le numéro de départ est gardé.
  assert.equal(nu(markdownToSafeHtml('- a\n  - b\n  3. c\n  4. d')), '<ul><li>a<ul><li>b</li></ul><ol start="3"><li>c</li><li>d</li></ol></li></ul>');
  // Un seul espace de retrait n'ouvre pas de sous-liste ; une liste entièrement décalée reste une liste simple.
  assert.equal(nu(markdownToSafeHtml('- a\n - b\n- c')), '<ul><li>a</li><li>b</li><li>c</li></ul>');
  assert.equal(nu(markdownToSafeHtml('   - a\n   - b')), '<ul><li>a</li><li>b</li></ul>');
  assert.equal(nu(markdownToSafeHtml('  - a\n- b\n  - c')), '<ul><li>a</li><li>b<ul><li>c</li></ul></li></ul>');
  // Mise en forme dans les éléments, à tous les niveaux.
  assert.equal(nu(markdownToSafeHtml('- **Risques**\n  - _Géorisques_ : `mesuré`\n    - [source](https://exemple.fr)')),
    '<ul><li><strong>Risques</strong><ul><li><em>Géorisques</em> : <code>mesuré</code><ul><li><a href="https://exemple.fr" target="_blank" rel="noopener noreferrer">source</a></li></ul></li></ul></li></ul>');
  // Styles écrits dans les balises : ceux d'avant au 1er niveau, marge verticale réduite pour une sous-liste.
  assert.equal(markdownToSafeHtml('1. un\n   - deux'),
    '<ol style="margin:6px 0 6px 20px;padding:0;"><li style="margin:2px 0;">un<ul style="margin:2px 0 2px 20px;padding:0;"><li style="margin:2px 0;">deux</li></ul></li></ol>');
});

test('CHAT-RENDU-2 (non-régression à l’octet) : sans retrait, le HTML des listes est celui d’avant', async () => {
  // Formes exactes d'avant CHAT-RENDU-2, écrites en clair.
  assert.equal(markdownToSafeHtml('- a\n- b'),
    '<ul style="margin:6px 0 6px 20px;padding:0;"><li style="margin:2px 0;">a</li><li style="margin:2px 0;">b</li></ul>');
  assert.equal(markdownToSafeHtml('3. a\n4. b'),
    '<ol start="3" style="margin:6px 0 6px 20px;padding:0;"><li style="margin:2px 0;">a</li><li style="margin:2px 0;">b</li></ol>');
  // Puces puis numéros à la suite : deux listes ; une ligne vide coupe la liste ; un texte après la liste est un paragraphe.
  assert.equal(nu(markdownToSafeHtml('- a\n* b\n1. c\n2. d\n- e\n\n- f\nsuite')),
    '<ul><li>a</li><li>b</li></ul><ol><li>c</li><li>d</li></ol><ul><li>e</li></ul><ul><li>f</li></ul><p>suite</p>');
  // Échantillon de textes existants du dépôt (tests, sorties figées, modules serveur), tous sans ligne de liste en
  // retrait : l'empreinte du HTML est celle du convertisseur de chat-rendu-1 (6825f44b).
  const { readFileSync } = await import('node:fs');
  const { createHash } = await import('node:crypto');
  const { cas } = JSON.parse(readFileSync(new URL('./__fixtures__/chat-rendu-2-sans-retrait.json', import.meta.url), 'utf8')) as { cas: { texte: string; sha256: string }[] };
  assert.ok(cas.length >= 200, `échantillon de ${cas.length} textes`);
  for (const { texte, sha256 } of cas) {
    assert.doesNotMatch(texte, /^[ \t]+(?:[-*]|\d+\.)\s+/m);
    assert.equal(createHash('sha256').update(markdownToSafeHtml(texte), 'utf8').digest('hex'), sha256, `HTML changé pour : ${texte.slice(0, 80)}`);
  }
});

test('CHAT-RENDU-2 : plus de faux italique avec les étoiles (« 5 * 3 * 2 », termes définis « voie* »)', () => {
  for (const texte of [
    '5 * 3 * 2', '2*3*4 et L*l*h', 'a * b* c', 'x *  y * z', 'un * deux', 'surface = 12 * 8 * 3 m³',
    'En bordure de voie*, le nu extérieur de la façade* de toute construction',
    'voies* bordées de filets de couleur* aux documents graphiques', 'parType.*.*.transactions', 'urbanisme/*.json, georisques/*.json',
    '(X*(1-N(X))*X*(1+X)', 'mot*collé*mot', '**', '****',
  ]) {
    const html = markdownToSafeHtml(texte);
    assert.doesNotMatch(html, /<em>/, texte);
    assert.equal(nu(html), `<p>${texte}</p>`, texte);
  }
  // Une note d'astérisque en bas de ligne ne penche pas la ligne suivante.
  assert.equal(nu(markdownToSafeHtml('Prix : 100 €*\n*hors frais de notaire')), '<p>Prix : 100 €*<br>*hors frais de notaire</p>');
  // L'italique voulu reste lu, seul ou avec du gras.
  assert.equal(nu(markdownToSafeHtml('*italique* et **gras** et ***les deux***')), '<p><em>italique</em> et <strong>gras</strong> et <em><strong>les deux</strong></em></p>');
  assert.equal(nu(markdownToSafeHtml('**Titre :** *note*, (*entre parenthèses*) : «*cité*» et *fin*.')),
    '<p><strong>Titre :</strong> <em>note</em>, (<em>entre parenthèses</em>) : «<em>cité</em>» et <em>fin</em>.</p>');
  assert.equal(nu(markdownToSafeHtml('* *a*\n* **b** *c d*')), '<ul><li><em>a</em></li><li><strong>b</strong> <em>c d</em></li></ul>');
  assert.equal(nu(markdownToSafeHtml('| a * b | c * d |\n|---|---|\n| *x* | 2 * 3 |')),
    '<div class="copilot-markdown-table-wrap"><table><tr><th>a * b</th><th>c * d</th></tr><tr><td><em>x</em></td><td>2 * 3</td></tr></table></div>');
  // Pas d'italique à cheval sur un gras.
  assert.doesNotMatch(markdownToSafeHtml('*a **b* c** d'), /<em>/);
});

test('CHAT-RENDU-2 : plus de faux gras avec les tirets bas (« Relu par : ____ », noms techniques)', () => {
  for (const texte of [
    'Relu par : ____', 'Relu par : ____ le ____', 'Signature : __________ Date : __ / __ / ____', '__ __', '___ et ___',
    'mzr-kpi__valeur mzr-kpi__valeur--moyen', './__fixtures__/essai.ts', 'a__b c__d', 'jeton eyJhbGciOi__x.y__z',
  ]) {
    const html = markdownToSafeHtml(texte);
    assert.doesNotMatch(html, /<strong>|<em>/, texte);
    assert.equal(nu(html), `<p>${texte}</p>`, texte);
  }
  assert.equal(nu(markdownToSafeHtml('Relu par : ____\nDate : ____')), '<p>Relu par : ____<br>Date : ____</p>');
  assert.equal(nu(markdownToSafeHtml('- Relu par : ____\n- Date : ____')), '<ul><li>Relu par : ____</li><li>Date : ____</li></ul>');
  // Le gras voulu reste lu.
  assert.equal(nu(markdownToSafeHtml('__gras__, (__gras__) et ___gras penché___ puis **gras**.')),
    '<p><strong>gras</strong>, (<strong>gras</strong>) et <em><strong>gras penché</strong></em> puis <strong>gras</strong>.</p>');
  assert.equal(nu(markdownToSafeHtml('__Relu par :__ ____')), '<p><strong>Relu par :</strong> ____</p>');
  // Pas de gras d'une ligne à l'autre.
  assert.doesNotMatch(markdownToSafeHtml('__un\ndeux__'), /<strong>/);
});

test('CHAT-RENDU-2 (sécurité) : sous-listes, étoiles et tirets bas ne réintroduisent aucun HTML ni aucun attribut', () => {
  const cas = [
    '- <script>alert(1)</script>\n  - <img src=x onerror=alert(1)>\n    1. "><b onmouseover=alert(1)>x',
    '1. a\n   - </li></ul><script>alert(1)</script>\n   - </ol><svg onload=alert(1)>',
    '- a\n  99999999999999999999999. b" onclick="alert(1)',
    '- a\n  1e3. b\n  0x10. c\n  -5. d',
    '\t- [x](javascript:alert(1))\n\t\t- ![x](javascript:alert(1))\n\t\t\t- [y](data:text/html,<script>alert(1)</script>)',
    '- 0\n  - 1 `<b>` *<i>* __<u>__',
    '*<script>alert(1)</script>*', '*" onmouseover="alert(1)*', '__<img src=x onerror=alert(1)>__', "__' onclick='alert(1)__",
    '*</em><script>alert(1)</script>*', '__</strong><script>alert(1)</script>__', '*[x](javascript:alert(1))*', '___<svg onload=alert(1)>___',
    '- *a\n  - b* <script>', '- __a\n  - b__ <script>',
    `${' '.repeat(40)}- <script>\n${' '.repeat(80)}- <script>\n${' '.repeat(120)}- <script>\n${' '.repeat(4000)}- <script>`,
  ];
  for (const texte of cas) {
    const html = markdownToSafeHtml(texte);
    assert.doesNotMatch(html, BALISES_PERMISES, `${texte} → ${html}`);
    assert.doesNotMatch(html, /<[^>]*\son\w+=/i, `${texte} → ${html}`);
    assert.doesNotMatch(html, /(?:href|src)="(?:javascript|data):/i, texte);
    assert.doesNotMatch(html, /[]/, texte);
    for (const m of html.matchAll(/<(ul|ol|li)\b([^>]*)>/g)) {
      // `start` vient de Number() : des chiffres, ou l'écriture « 1e+23 » d'un nombre trop long (comme avant).
      assert.match(m[2], /^(?: start="[\d.e+]+")? style="margin:[\d px]+;(?:padding:0;)?"$/, `attributs de liste : ${m[0]}`);
    }
    assert.ok(profondeurListes(html) <= 3, `3 niveaux au plus : ${texte}`);
  }
  assert.equal(nu(markdownToSafeHtml('- <b>a</b>\n  - <i>b</i>')), '<ul><li>&lt;b&gt;a&lt;/b&gt;<ul><li>&lt;i&gt;b&lt;/i&gt;</li></ul></li></ul>');
  assert.equal(nu(markdownToSafeHtml('*<script>alert(1)</script>*')), '<p><em>&lt;script&gt;alert(1)&lt;/script&gt;</em></p>');
  // Le numéro de départ n'est jamais autre chose qu'un nombre.
  for (const m of markdownToSafeHtml('- a\n  007. b\n\n12345678901234567890123. c').matchAll(/ start="([^"]*)"/g)) assert.match(m[1], /^[\d.e+]+$/);
  // Texte long ou très imbriqué : temps borné, profondeur bornée (pas de récursion sans fin, pas d'expression explosive).
  const debut = Date.now();
  const escalier = Array.from({ length: 4000 }, (_, k) => `${' '.repeat(2 * (k % 60))}${k % 3 ? '-' : `${k}.`} élément ${k} *a* __b__`).join('\n');
  assert.ok(profondeurListes(markdownToSafeHtml(escalier)) <= 3);
  for (const long of [`*${'a '.repeat(20000)}`, `__${'a '.repeat(20000)}`, '* '.repeat(20000), '_ '.repeat(20000), `${'*a'.repeat(20000)}`, `${'__a'.repeat(20000)}`, `*${'a*'.repeat(20000)}`]) markdownToSafeHtml(long);
  assert.ok(Date.now() - debut < 5000, `conversion en ${Date.now() - debut} ms`);
});

test('CHAT-RENDU-2 : le PDF (même convertisseur) garde les sous-listes et n’a plus les faux italiques', () => {
  const html = buildCopilotResponsePrintHtml({
    response: { role: 'assistant', text: '## Étapes\n\n1. Foncier\n   - parcelle\n   - règles\n2. Bilan : 5 * 3 * 2\n\nRelu par : ____' },
    question: 'Quelles étapes ?',
  }, { generatedAt: '12 décembre 2026' });
  assert.match(nu(html), /<ol><li>Foncier<ul><li>parcelle<\/li><li>règles<\/li><\/ul><\/li><li>Bilan : 5 \* 3 \* 2<\/li><\/ol><p>Relu par : ____<\/p>/);
});

test('CHAT-RENDU-2 : feuilles de style — puces et numéros rétablis dans le panneau de l’agent et dans le panneau de document', async () => {
  const { readFileSync } = await import('node:fs');
  for (const [fichier, classe] of [['../agent/agent.css', 'mzag-lisible'], ['../document/document.css', 'mzdoc-md']] as const) {
    const css = readFileSync(new URL(fichier, import.meta.url), 'utf8');
    assert.match(css, new RegExp(`\\.${classe} ul \\{ list-style: disc outside; \\}`), fichier);
    assert.match(css, new RegExp(`\\.${classe} ol \\{ list-style: decimal outside; \\}`), fichier);
    assert.match(css, new RegExp(`\\.${classe} ul ul[^{]*\\{ list-style-type: circle; \\}`), fichier);
    assert.match(css, new RegExp(`\\.${classe} ol ol[^{]*\\{ list-style-type: lower-alpha; \\}`), fichier);
    assert.match(css, new RegExp(`\\.${classe} li \\{ display: list-item; \\}`), fichier);
  }
  // Téléphone : un lien ou un identifiant long ne sort plus de la page du document.
  assert.match(readFileSync(new URL('../document/document.css', import.meta.url), 'utf8'), /\.mzdoc-md \{ min-width: 0; overflow-wrap: anywhere; \}/);
  const chat = readFileSync(new URL('../components/CopilotMessage.css', import.meta.url), 'utf8');
  assert.match(chat, /\.copilot-message-markdown li > ul, \.copilot-message-markdown li > ol \{ margin: 2px 0 !important; \}/);
});
