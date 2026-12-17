// supabase/functions/_shared/fichiers/xlsxSimple.ts — PLANS-MOTEUR-2 (17/12/2026)
// =============================================================================
// CLASSEUR EXCEL (.xlsx) MINIMAL — module PUR, aucune dépendance, déterministe (même entrée → mêmes octets).
//
// Pourquoi pas exceljs : il s'appuie sur les flux et le système de fichiers de Node (archiver, unzipper) et n'a pas pu
// être essayé sous Deno ici ; un classeur de DPGF n'a besoin que de cellules texte / nombre, de gras, d'un format
// numérique et de largeurs de colonnes. Le fichier est un ZIP « stocké » (sans compression, CRC-32 calculé) des
// parties OOXML strictement nécessaires (Content_Types, rels, workbook, styles, une feuille par onglet).
// Textes en « inlineStr » (pas de table partagée) ; une cellule texte commençant par = + - @ reste du TEXTE (jamais une
// formule : aucune formule n'est écrite).
// =============================================================================

export type Cellule = string | number | null | { readonly v: string | number | null; readonly gras?: boolean; readonly euros?: boolean };

export interface Feuille {
  /** Nom de l'onglet (31 caractères au plus, sans : \ / ? * [ ]). */
  readonly nom: string;
  /** Largeur de chaque colonne, en caractères. */
  readonly largeurs?: readonly number[];
  readonly lignes: readonly (readonly Cellule[])[];
}

const enc = new TextEncoder();

// ── ZIP « stocké » ───────────────────────────────────────────────────────────

const TABLE_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
export function crc32(o: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < o.length; i++) c = TABLE_CRC[(c ^ o[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Archive ZIP sans compression (méthode 0), date fixe 01/01/1980 (déterministe). */
export function zipStocke(fichiers: readonly { readonly nom: string; readonly octets: Uint8Array }[]): Uint8Array {
  const morceaux: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let decalage = 0;
  const DATE = 0x0021, HEURE = 0; // 1980-01-01 00:00
  for (const f of fichiers) {
    const nom = enc.encode(f.nom), crc = crc32(f.octets), n = f.octets.length;
    const local = new Uint8Array(30 + nom.length);
    const v = new DataView(local.buffer);
    v.setUint32(0, 0x04034b50, true); v.setUint16(4, 20, true); v.setUint16(6, 0x0800, true); v.setUint16(8, 0, true);
    v.setUint16(10, HEURE, true); v.setUint16(12, DATE, true); v.setUint32(14, crc, true); v.setUint32(18, n, true); v.setUint32(22, n, true);
    v.setUint16(26, nom.length, true); v.setUint16(28, 0, true); local.set(nom, 30);
    const c = new Uint8Array(46 + nom.length);
    const w = new DataView(c.buffer);
    w.setUint32(0, 0x02014b50, true); w.setUint16(4, 20, true); w.setUint16(6, 20, true); w.setUint16(8, 0x0800, true); w.setUint16(10, 0, true);
    w.setUint16(12, HEURE, true); w.setUint16(14, DATE, true); w.setUint32(16, crc, true); w.setUint32(20, n, true); w.setUint32(24, n, true);
    w.setUint16(28, nom.length, true); w.setUint32(42, decalage, true); c.set(nom, 46);
    morceaux.push(local, f.octets); central.push(c);
    decalage += local.length + n;
  }
  const tailleCentral = central.reduce((s, c) => s + c.length, 0);
  const fin = new Uint8Array(22);
  const e = new DataView(fin.buffer);
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, fichiers.length, true); e.setUint16(10, fichiers.length, true);
  e.setUint32(12, tailleCentral, true); e.setUint32(16, decalage, true);
  const tout = [...morceaux, ...central, fin];
  const r = new Uint8Array(tout.reduce((s, x) => s + x.length, 0));
  let p = 0;
  for (const x of tout) { r.set(x, p); p += x.length; }
  return r;
}

// ── Parties OOXML ────────────────────────────────────────────────────────────

const xml = (s: string): string => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const colonne = (i: number): string => { let s = '', n = i + 1; while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); } return s; };
export const nomOnglet = (n: string): string => (n.replace(/[:\\/?*[\]]/g, ' ').trim() || 'Feuille').slice(0, 31);

// Styles : 0 normal, 1 gras, 2 nombre « # ##0,00 », 3 nombre en gras, 4 texte renvoyé à la ligne.
const STYLES = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
  + '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
  + '<numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.00"/></numFmts>'
  + '<fonts count="2"><font><sz val="10"/><name val="Arial"/></font><font><b/><sz val="10"/><name val="Arial"/></font></fonts>'
  + '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>'
  + '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
  + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
  + '<cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
  + '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>'
  + '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>'
  + '<xf numFmtId="164" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/>'
  + '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf></cellXfs>'
  + '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';

function feuilleXml(f: Feuille): string {
  const cols = f.largeurs?.length
    ? `<cols>${f.largeurs.map((l, i) => `<col min="${i + 1}" max="${i + 1}" width="${Math.max(4, Math.min(120, l))}" customWidth="1"/>`).join('')}</cols>` : '';
  const lignes = f.lignes.map((ligne, r) => {
    const cellules = ligne.map((c0, i) => {
      const c = c0 !== null && typeof c0 === 'object' ? c0 : { v: c0 };
      if (c.v === null || c.v === '') return '';
      const ref = `${colonne(i)}${r + 1}`;
      if (typeof c.v === 'number' && Number.isFinite(c.v)) {
        const s = c.euros ? (c.gras ? 3 : 2) : c.gras ? 1 : 0;
        return `<c r="${ref}"${s ? ` s="${s}"` : ''}><v>${Math.round(c.v * 1000) / 1000}</v></c>`;
      }
      const t = xml(String(c.v)).slice(0, 32_000);
      return `<c r="${ref}" t="inlineStr"${c.gras ? ' s="1"' : ''}><is><t xml:space="preserve">${t}</t></is></c>`;
    }).join('');
    return `<row r="${r + 1}">${cellules}</row>`;
  }).join('');
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
    + `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${cols}<sheetData>${lignes}</sheetData></worksheet>`;
}

/** Classeur → octets .xlsx. Pur, déterministe. */
export function classeurXlsx(feuilles: readonly Feuille[], o: { readonly titre?: string } = {}): Uint8Array {
  if (!feuilles.length) throw new Error('classeur sans feuille');
  const noms = feuilles.map((f, i) => { const n = nomOnglet(f.nom); return feuilles.slice(0, i).some((g) => nomOnglet(g.nom) === n) ? `${n.slice(0, 28)} ${i + 1}` : n; });
  const parties: { nom: string; texte: string }[] = [
    { nom: '[Content_Types].xml', texte: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
      + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
      + '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
      + '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
      + '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>'
      + feuilles.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')
      + '</Types>' },
    { nom: '_rels/.rels', texte: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
      + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
      + '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>' },
    { nom: 'docProps/core.xml', texte: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/">'
      + `<dc:title>${xml(o.titre ?? '')}</dc:title><dc:creator>Mimmoza</dc:creator></cp:coreProperties>` },
    { nom: 'xl/workbook.xml', texte: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>'
      + noms.map((n, i) => `<sheet name="${xml(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') + '</sheets></workbook>' },
    { nom: 'xl/_rels/workbook.xml.rels', texte: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
      + feuilles.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')
      + `<Relationship Id="rId${feuilles.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
    { nom: 'xl/styles.xml', texte: STYLES },
    ...feuilles.map((f, i) => ({ nom: `xl/worksheets/sheet${i + 1}.xml`, texte: feuilleXml(f) })),
  ];
  return zipStocke(parties.map((p) => ({ nom: p.nom, octets: enc.encode(p.texte) })));
}
