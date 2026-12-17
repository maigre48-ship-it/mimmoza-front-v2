// supabase/functions/_shared/fichiers/fichiers.test.ts — PLANS-MOTEUR-2 : écrivains purs PDF (planches) et XLSX (DPGF).
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
import assert from 'node:assert/strict';
import test from 'node:test';
import { codeWinAnsi, couleur, enWinAnsi, largeurTexte, lireChemin, pdfDesPlanches } from './pdfPlanches.ts';
import { classeurXlsx, crc32, nomOnglet, zipStocke } from './xlsxSimple.ts';

const latin1 = (o: Uint8Array) => { let s = ''; for (const b of o) s += String.fromCharCode(b); return s; };
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="210mm" height="297mm" viewBox="0 0 210 297"><title>Essai &amp; titre</title>'
  + '<rect x="0" y="0" width="210" height="297" fill="#ffffff"/><polygon points="10,10 50,10 50,40" fill="#faf6ee" stroke="none"/>'
  + '<line x1="10" y1="10" x2="100" y2="10" stroke="#1d1d1d" stroke-width="0.22" stroke-linecap="square"/>'
  + '<path d="M100,100 l2.5,7 l-2.5,-1.8 l-2.5,1.8 z" fill="#1d1d1d"/><path d="M1,1 L2,2 M3,3 L4,4" stroke="#333" stroke-width="0.3"/>'
  + '<g class="cote"><text x="105" y="50" font-size="2.5" text-anchor="middle" font-weight="bold" transform="rotate(-90 105 50)">Séjour 23,3 m² — 1 200 € ±20 % ≥ ✗</text></g>'
  + '<circle cx="1" cy="1" r="1"/></svg>';

test('WinAnsi : accents, ², —, €, ± codés ; hors table → « ? » ou équivalent lisible', () => {
  assert.equal(codeWinAnsi('é'), 0xe9);
  assert.equal(codeWinAnsi('—'), 0x97);
  assert.equal(codeWinAnsi('€'), 0x80);
  assert.equal(codeWinAnsi('²'), 0xb2);
  assert.equal(codeWinAnsi('✗'), null);
  assert.equal(enWinAnsi('≥ ✗ ’'), '>= ? \x92');
  // Helvetica : « 0 » = 556/1000, « i » = 222/1000.
  assert.equal(largeurTexte('0'), 0.556);
  assert.equal(largeurTexte('i'), 0.222);
});

test('couleurs et chemins (vocabulaire fermé de plancheSvg.ts)', () => {
  assert.equal(couleur('#ffffff', null), '1 1 1');
  assert.equal(couleur('none', '#000'), null);
  assert.equal(couleur(undefined, '#000000'), '0 0 0');
  const c = lireChemin('M100,100 l2.5,7 l-2.5,-1.8 z');
  assert.deepEqual(c, [{ points: [[100, 100], [102.5, 107], [100, 105.2]], ferme: true }]);
  assert.equal(lireChemin('M0,0 C1,1 2,2 3,3'), null, 'courbe : hors vocabulaire, jamais inventée');
});

test('PDF : structure valide (en-tête, table xref exacte, pages au format du dessin), texte codé, élément inconnu compté', () => {
  const r = pdfDesPlanches([{ svg: SVG }, { svg: SVG.replace(/210/g, '420').replace(/297/g, '594') }], { titre: 'Plans — essai', bandeau: 'Plans de principe — non contractuels, à reprendre par un architecte' });
  const s = latin1(r.octets);
  assert.equal(r.pages, 2);
  assert.ok(s.startsWith('%PDF-1.4\n'));
  assert.ok(s.endsWith('%%EOF\n'));
  assert.deepEqual(r.ignores, { circle: 2 });
  // Chaque entrée de la table xref pointe exactement sur « n 0 obj ».
  const xref = Number(/startxref\n(\d+)\n/.exec(s)![1]);
  assert.ok(s.slice(xref).startsWith('xref\n'));
  const entrees = s.slice(xref).split('\n').slice(3).filter((l) => / n $/.test(l)).map((l) => Number(l.slice(0, 10)));
  entrees.forEach((d, i) => assert.ok(s.slice(d).startsWith(`${i + 1} 0 obj\n`), `objet ${i + 1}`));
  // Longueur déclarée de chaque flux = octets réels.
  for (const m of s.matchAll(/<< \/Length (\d+) >>\nstream\n/g)) {
    const debut = m.index! + m[0].length;
    assert.equal(s.slice(debut + Number(m[1]), debut + Number(m[1]) + 10), '\nendstream');
  }
  // A4 : 210 × 297 mm = 595,28 × 841,89 pt ; A2 : 1 190,55 × 1 683,78 pt.
  assert.match(s, /\/MediaBox \[0 0 595\.28 841\.89\]/);
  assert.match(s, /\/MediaBox \[0 0 1190\.55 1683\.78\]/);
  // Texte : Helvetica-Bold, codé WinAnsi, rotation −90° SVG → +90° PDF.
  assert.ok(s.includes('(S\xe9jour 23,3 m\xb2 \x97 1 200 \x80 \xb120 % >= ?) Tj'));
  assert.match(s, /\/F2 7\.09 Tf 0 1 -1 0 /);
  assert.ok(s.includes('(Plans de principe \x97 non contractuels, \xe0 reprendre par un architecte) Tj'));
  assert.match(s, /\/Title <FEFF0050006C0061006E007300202014/);
});

test('PDF : déterministe (aucune date) ; refus d’une liste vide ou d’un SVG sans dimensions', () => {
  const a = pdfDesPlanches([{ svg: SVG }], { titre: 't' }), b = pdfDesPlanches([{ svg: SVG }], { titre: 't' });
  assert.deepEqual(a.octets, b.octets);
  assert.throws(() => pdfDesPlanches([], { titre: 't' }), /aucune planche/);
  assert.throws(() => pdfDesPlanches([{ svg: '<svg></svg>' }], { titre: 't' }), /dimensions/);
});

/** Lit les entrées d'une archive ZIP stockée (méthode 0) : nom → texte. */
function lireZip(z: Uint8Array): Map<string, string> {
  const v = new DataView(z.buffer, z.byteOffset, z.byteLength);
  const r = new Map<string, string>();
  let p = 0;
  while (v.getUint32(p, true) === 0x04034b50) {
    assert.equal(v.getUint16(p + 8, true), 0, 'stocké');
    const crc = v.getUint32(p + 14, true), n = v.getUint32(p + 18, true), ln = v.getUint16(p + 26, true);
    const nom = new TextDecoder().decode(z.subarray(p + 30, p + 30 + ln));
    const donnees = z.subarray(p + 30 + ln, p + 30 + ln + n);
    assert.equal(crc32(donnees), crc, `CRC de ${nom}`);
    r.set(nom, new TextDecoder().decode(donnees));
    p += 30 + ln + n;
  }
  assert.equal(v.getUint32(z.length - 22, true), 0x06054b50, 'fin du répertoire central');
  assert.equal(v.getUint16(z.length - 22 + 10, true), r.size);
  return r;
}

test('ZIP : CRC-32 de référence, archive relue, date fixe', () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
  const z = zipStocke([{ nom: 'a.txt', octets: new TextEncoder().encode('bonjour') }, { nom: 'dossier/é.xml', octets: new TextEncoder().encode('<x/>') }]);
  assert.deepEqual([...lireZip(z)], [['a.txt', 'bonjour'], ['dossier/é.xml', '<x/>']]);
});

test('XLSX : parties OOXML, onglets, nombres, gras, euros ; une « formule » reste du texte ; déterministe', () => {
  const o = classeurXlsx([
    { nom: 'DPGF', largeurs: [10, 40], lignes: [[{ v: 'Titre', gras: true }], ['=SOMME(A1)', 12.3456], [null, { v: 1093813.08, euros: true, gras: true }]] },
    { nom: 'Récap: lots/2', lignes: [['a & <b>']] },
  ], { titre: 'DPGF — essai' });
  const z = lireZip(o);
  assert.deepEqual([...z.keys()], ['[Content_Types].xml', '_rels/.rels', 'docProps/core.xml', 'xl/workbook.xml', 'xl/_rels/workbook.xml.rels', 'xl/styles.xml', 'xl/worksheets/sheet1.xml', 'xl/worksheets/sheet2.xml']);
  const f1 = z.get('xl/worksheets/sheet1.xml')!;
  assert.match(f1, /<c r="A1" t="inlineStr" s="1"><is><t xml:space="preserve">Titre<\/t><\/is><\/c>/);
  assert.match(f1, /<c r="A2" t="inlineStr"><is><t xml:space="preserve">=SOMME\(A1\)<\/t><\/is><\/c>/);
  assert.ok(!f1.includes('<f>'), 'aucune formule');
  assert.match(f1, /<c r="B2"><v>12\.346<\/v><\/c>/);
  assert.match(f1, /<c r="B3" s="3"><v>1093813\.08<\/v><\/c>/);
  assert.match(f1, /<col min="2" max="2" width="40" customWidth="1"\/>/);
  assert.match(z.get('xl/workbook.xml')!, /<sheet name="Récap  lots 2" sheetId="2" r:id="rId2"\/>/);
  assert.match(z.get('xl/worksheets/sheet2.xml')!, /a &amp; &lt;b&gt;/);
  assert.equal(nomOnglet('x'.repeat(40)).length, 31);
  assert.deepEqual(classeurXlsx([{ nom: 'A', lignes: [['x']] }]), classeurXlsx([{ nom: 'A', lignes: [['x']] }]));
});
