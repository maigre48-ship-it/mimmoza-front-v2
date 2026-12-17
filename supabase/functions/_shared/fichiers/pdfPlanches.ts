// supabase/functions/_shared/fichiers/pdfPlanches.ts — PLANS-MOTEUR-2 (17/12/2026)
// =============================================================================
// PLANCHES SVG → PDF VECTORIEL (module PUR, aucune dépendance, aucun réseau, aucune horloge ; même entrée → mêmes octets).
//
// Pourquoi un petit écrivain plutôt que jspdf : la planche est un SVG que NOUS produisons (src/lib/maquette3d-bim/
// plancheSvg.ts) avec un vocabulaire fermé — rect, polygon, line, path (M / L / l / Z), text (ancre, gras, rotation),
// g, title. Le traduire en opérateurs PDF tient en quelques centaines de lignes, sans paquet npm à charger dans une
// fonction Edge (jspdf n'a pas pu être essayé sous Deno ici, et il embarque html2canvas / canvg / dompurify en
// dépendances facultatives), testable sous Node, déterministe.
//
//   · une page par planche, au format EXACT du dessin (mm → points) : l'échelle 1/100 ou 1/500 est conservée à
//     l'impression à 100 % ;
//   · polices standard Helvetica / Helvetica-Bold (aucune police embarquée), codage WinAnsi (accents français, « ² »,
//     « — », « € », « ± ») ; un caractère hors WinAnsi devient « ? » (jamais une erreur) ;
//   · largeur du texte : métriques Helvetica (AFM) pour placer les textes centrés ou alignés à droite ; le gras est
//     estimé (+6 %) ;
//   · bandeau facultatif répété en haut de chaque page (mention « non contractuel »).
// Un élément SVG hors de ce vocabulaire est IGNORÉ et compté (`ignores`) : jamais inventé.
// =============================================================================

export interface PageSvg {
  readonly svg: string;
  /** Titre de la page (signet non créé ; sert au titre du document si c'est la première). */
  readonly titre?: string;
}

export interface OptionsPdf {
  /** Titre du document (métadonnées). */
  readonly titre: string;
  /** Texte répété en haut à gauche de chaque page (mention). */
  readonly bandeau?: string | null;
  /** Auteur / producteur (métadonnées). */
  readonly producteur?: string;
}

export interface ResultatPdf {
  readonly octets: Uint8Array;
  readonly pages: number;
  /** Éléments SVG non traduits (hors vocabulaire), par nom. */
  readonly ignores: Readonly<Record<string, number>>;
}

const PT_PAR_MM = 72 / 25.4;

// ── Codage WinAnsi et métriques Helvetica ────────────────────────────────────

const SPECIAUX: Readonly<Record<string, number>> = {
  '€': 0x80, '‚': 0x82, 'ƒ': 0x83, '„': 0x84, '…': 0x85, '†': 0x86, '‡': 0x87, 'ˆ': 0x88, '‰': 0x89, 'Š': 0x8a, '‹': 0x8b,
  'Œ': 0x8c, 'Ž': 0x8e, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97, '˜': 0x98, '™': 0x99,
  'š': 0x9a, '›': 0x9b, 'œ': 0x9c, 'ž': 0x9e, 'Ÿ': 0x9f,
};
/** Remplacements lisibles de caractères hors WinAnsi fréquents dans nos textes. */
const REMPLACEMENTS: Readonly<Record<string, string>> = { '≥': '>=', '≤': '<=', '→': '->', '←': '<-', '\u202f': ' ', '\u2009': ' ', '\u2011': '-', '\u2212': '-', '✓': 'v' };

/** Code WinAnsi d'un caractère ; null s'il n'y figure pas. */
export function codeWinAnsi(c: string): number | null {
  const u = c.codePointAt(0)!;
  if (u >= 0x20 && u <= 0x7e) return u;
  if (u >= 0xa0 && u <= 0xff) return u;
  return SPECIAUX[c] ?? null;
}

/** Texte → octets WinAnsi (un caractère par octet, sous forme de chaîne « binaire »). */
export function enWinAnsi(t: string): string {
  let s = '';
  for (const ch of t) {
    const r = REMPLACEMENTS[ch];
    if (r !== undefined) { s += r; continue; }
    const c = codeWinAnsi(ch);
    s += String.fromCharCode(c ?? 0x3f);
  }
  return s;
}

// Helvetica (AFM Adobe) : 0x20 à 0x7E.
const L_ASCII = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556,
  278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667,
  611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833,
  556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
];
// 0x80 à 0x9F (WinAnsi) ; 0 = non défini.
const L_80 = [556, 0, 222, 556, 333, 1000, 556, 556, 333, 1000, 667, 333, 1000, 0, 611, 0, 0, 222, 222, 333, 333, 350, 556, 1000, 333, 1000, 500, 333, 944, 0, 500, 667];
// 0xA0 à 0xFF.
const L_A0 = [
  278, 333, 556, 556, 556, 556, 260, 556, 333, 737, 370, 556, 584, 333, 737, 333, 400, 584, 333, 333, 333, 556, 537, 278, 333, 333,
  365, 556, 834, 834, 834, 611, 667, 667, 667, 667, 667, 667, 1000, 722, 667, 667, 667, 667, 278, 278, 278, 278, 722, 722, 778, 778,
  778, 778, 778, 584, 778, 722, 722, 722, 722, 667, 667, 611, 556, 556, 556, 556, 556, 556, 889, 500, 556, 556, 556, 556, 278, 278,
  278, 278, 556, 556, 556, 556, 556, 556, 556, 584, 611, 556, 556, 556, 556, 500, 556, 500,
];

/** Largeur d'un texte déjà codé WinAnsi, en unités de la taille de police (1 = taille). */
export function largeurTexte(winAnsi: string, gras = false): number {
  let w = 0;
  for (let i = 0; i < winAnsi.length; i++) {
    const c = winAnsi.charCodeAt(i);
    w += c >= 0x20 && c <= 0x7e ? L_ASCII[c - 0x20] : c >= 0xa0 ? L_A0[c - 0xa0] : c >= 0x80 ? (L_80[c - 0x80] || 556) : 556;
  }
  return (w / 1000) * (gras ? 1.06 : 1);
}

// ── Lecture du SVG (vocabulaire fermé) ───────────────────────────────────────

type Attrs = Record<string, string>;
const ENTITES: Readonly<Record<string, string>> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const desechapper = (s: string): string => s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, e: string) =>
  e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ENTITES[e.toLowerCase()]);
function attributs(s: string): Attrs {
  const a: Attrs = {};
  for (const m of s.matchAll(/([\w:-]+)\s*=\s*"([^"]*)"/g)) a[m[1]] = desechapper(m[2]);
  return a;
}
const num = (v: string | undefined, defaut = 0): number => { const n = v === undefined ? NaN : parseFloat(v); return Number.isFinite(n) ? n : defaut; };
const f2 = (v: number): string => { const r = Math.round(v * 100) / 100; return String(Object.is(r, -0) ? 0 : r); };
const f3 = (v: number): string => { const r = Math.round(v * 1000) / 1000; return String(Object.is(r, -0) ? 0 : r); };

/** Couleur SVG (#rgb, #rrggbb, none) → composantes PDF ; null = pas de peinture. */
export function couleur(v: string | undefined, defaut: string | null): string | null {
  const c = (v ?? defaut ?? 'none').trim().toLowerCase();
  if (c === 'none' || c === 'transparent') return null;
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(c);
  const hex = m ? (m[1].length === 3 ? m[1].split('').map((x) => x + x).join('') : m[1]) : c === 'white' ? 'ffffff' : '000000';
  return [0, 2, 4].map((i) => f3(parseInt(hex.slice(i, i + 2), 16) / 255)).join(' ');
}

/** Points d'un attribut `points` (« x,y x,y … »). */
const lirePoints = (s: string): [number, number][] => {
  const n = s.trim().split(/[\s,]+/).map(Number);
  const r: [number, number][] = [];
  for (let i = 0; i + 1 < n.length; i += 2) if (Number.isFinite(n[i]) && Number.isFinite(n[i + 1])) r.push([n[i], n[i + 1]]);
  return r;
};

/** Sous-chemins d'un attribut `d` limité à M, m, L, l, H, h, V, v, Z, z. null : commande hors vocabulaire. */
export function lireChemin(d: string): { points: [number, number][]; ferme: boolean }[] | null {
  const jetons = d.match(/[a-zA-Z]|-?\d*\.?\d+(?:e[-+]?\d+)?/g) ?? [];
  const sous: { points: [number, number][]; ferme: boolean }[] = [];
  let cmd = '', x = 0, y = 0, i = 0, depart: [number, number] = [0, 0];
  const lire = () => Number(jetons[i++]);
  while (i < jetons.length) {
    if (/[a-zA-Z]/.test(jetons[i])) cmd = jetons[i++];
    switch (cmd) {
      case 'M': case 'm': {
        const a = lire(), b = lire();
        x = cmd === 'm' ? x + a : a; y = cmd === 'm' ? y + b : b;
        depart = [x, y]; sous.push({ points: [[x, y]], ferme: false });
        cmd = cmd === 'm' ? 'l' : 'L';
        break;
      }
      case 'L': case 'l': { const a = lire(), b = lire(); x = cmd === 'l' ? x + a : a; y = cmd === 'l' ? y + b : b; sous.at(-1)?.points.push([x, y]); break; }
      case 'H': case 'h': { const a = lire(); x = cmd === 'h' ? x + a : a; sous.at(-1)?.points.push([x, y]); break; }
      case 'V': case 'v': { const b = lire(); y = cmd === 'v' ? y + b : b; sous.at(-1)?.points.push([x, y]); break; }
      case 'Z': case 'z': { const s = sous.at(-1); if (s) s.ferme = true; [x, y] = depart; break; }
      default: return null;
    }
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  }
  return sous;
}

interface Page { readonly largeurPt: number; readonly hauteurPt: number; readonly contenu: string; readonly titre: string | null }

/** Une planche SVG → opérateurs PDF de sa page. */
export function pageDepuisSvg(svg: string, bandeau: string | null, ignores: Record<string, number>): Page {
  const racine = /<svg\b([^>]*)>/.exec(svg);
  if (!racine) throw new Error('planche sans élément <svg>');
  const ra = attributs(racine[1]);
  const vb = (ra.viewBox ?? '').trim().split(/[\s,]+/).map(Number);
  const W = vb.length === 4 && vb[2] > 0 ? vb[2] : num(ra.width), H = vb.length === 4 && vb[3] > 0 ? vb[3] : num(ra.height);
  if (!(W > 0 && H > 0)) throw new Error('planche sans dimensions');
  const k = PT_PAR_MM;
  const X = (x: number) => f2(x * k), Y = (y: number) => f2((H - y) * k);
  const ops: string[] = [];
  const peinture = (a: Attrs, defautFill: string | null, defautStroke: string | null): { fill: string | null; stroke: string | null } => {
    const fill = couleur(a.fill, defautFill), stroke = couleur(a.stroke, defautStroke);
    ops.push('q');
    if (fill) ops.push(`${fill} rg`);
    if (stroke) {
      ops.push(`${stroke} RG`, `${f2(num(a['stroke-width'], 1) * k)} w`);
      const dash = (a['stroke-dasharray'] ?? '').trim();
      if (dash && dash !== 'none') ops.push(`[${dash.split(/[\s,]+/).map((v) => f2(num(v) * k)).join(' ')}] 0 d`);
      if (a['stroke-linecap'] === 'square') ops.push('2 J'); else if (a['stroke-linecap'] === 'round') ops.push('1 J');
    }
    return { fill, stroke };
  };
  const finir = (p: { fill: string | null; stroke: string | null }) => ops.push(p.fill && p.stroke ? 'B' : p.fill ? 'f' : p.stroke ? 'S' : 'n', 'Q');
  const trace = (sous: readonly { points: readonly [number, number][]; ferme: boolean }[]) => {
    for (const s of sous) {
      s.points.forEach(([x, y], i) => ops.push(`${X(x)} ${Y(y)} ${i ? 'l' : 'm'}`));
      if (s.ferme) ops.push('h');
    }
  };
  const texte = (a: Attrs, contenu: string) => {
    const t = enWinAnsi(contenu.replace(/\s+/g, ' ').trim());
    if (!t) return;
    const taille = num(a['font-size'], 3) * k;
    const gras = a['font-weight'] === 'bold';
    const larg = largeurTexte(t, gras) * taille;
    const ancre = a['text-anchor'] ?? 'start';
    const dx = ancre === 'middle' ? -larg / 2 : ancre === 'end' ? -larg : 0;
    const rot = /rotate\(\s*(-?[\d.]+)/.exec(a.transform ?? '');
    const ang = rot ? (-Number(rot[1]) * Math.PI) / 180 : 0;
    const c = Math.cos(ang), s = Math.sin(ang);
    const x0 = num(a.x) * k, y0 = (H - num(a.y)) * k;
    const fill = couleur(a.fill, '#000000') ?? '0 0 0';
    const echappe = t.replace(/[\\()]/g, (m) => `\\${m}`);
    ops.push(`BT ${fill} rg /${gras ? 'F2' : 'F1'} ${f2(taille)} Tf ${f3(c)} ${f3(s)} ${f3(-s)} ${f3(c)} ${f2(x0 + dx * c)} ${f2(y0 + dx * s)} Tm (${echappe}) Tj ET`);
  };
  let titre: string | null = null;
  const re = /<(\/?)([a-zA-Z]+)\b([^>]*?)(\/?)>|([^<]+)/g;
  let enTexte: Attrs | null = null, contenuTexte = '', enTitre = false;
  for (const m of svg.slice(racine.index + racine[0].length).matchAll(re)) {
    if (m[5] !== undefined) { if (enTexte) contenuTexte += desechapper(m[5]); else if (enTitre) titre = (titre ?? '') + desechapper(m[5]); continue; }
    const ferme = m[1] === '/', nom = m[2], auto = m[4] === '/';
    const a = attributs(m[3]);
    if (ferme) {
      if (nom === 'text' && enTexte) { texte(enTexte, contenuTexte); enTexte = null; contenuTexte = ''; }
      if (nom === 'title') enTitre = false;
      continue;
    }
    switch (nom) {
      case 'g': case 'svg': break;
      case 'title': enTitre = !auto; break;
      case 'text': if (auto) break; enTexte = a; contenuTexte = ''; break;
      case 'rect': {
        const p = peinture(a, '#000000', null);
        ops.push(`${X(num(a.x))} ${Y(num(a.y) + num(a.height))} ${f2(num(a.width) * k)} ${f2(num(a.height) * k)} re`);
        finir(p); break;
      }
      case 'polygon': case 'polyline': {
        const pts = lirePoints(a.points ?? '');
        if (pts.length < 2) break;
        const p = peinture(a, nom === 'polygon' ? '#000000' : null, null);
        trace([{ points: pts, ferme: nom === 'polygon' }]);
        finir(p); break;
      }
      case 'line': {
        const p = peinture({ ...a, fill: 'none' }, null, null);
        ops.push(`${X(num(a.x1))} ${Y(num(a.y1))} m`, `${X(num(a.x2))} ${Y(num(a.y2))} l`);
        finir(p); break;
      }
      case 'path': {
        const sous = lireChemin(a.d ?? '');
        if (!sous) { ignores['path (commande hors vocabulaire)'] = (ignores['path (commande hors vocabulaire)'] ?? 0) + 1; break; }
        // Chemin ouvert sans « fill » explicite : trait seul (un chemin ouvert rempli n'a pas de surface visible).
        const ouvert = sous.every((s) => !s.ferme);
        const p = peinture(a, ouvert && a.fill === undefined ? null : '#000000', null);
        trace(sous);
        finir(p); break;
      }
      default: ignores[nom] = (ignores[nom] ?? 0) + 1;
    }
  }
  if (bandeau) {
    const b = enWinAnsi(bandeau).replace(/[\\()]/g, (x) => `\\${x}`);
    ops.push(`BT 0.69 0 0.125 rg /F2 ${f2(3 * k)} Tf 1 0 0 1 ${f2(8 * k)} ${f2((H - 9) * k)} Tm (${b}) Tj ET`);
  }
  return { largeurPt: W * k, hauteurPt: H * k, contenu: ops.join('\n'), titre };
}

/** Chaîne de métadonnées en UTF-16BE (les chaînes de /Info ne sont pas en WinAnsi). */
const chaineInfo = (t: string): string => {
  let h = 'FEFF';
  for (let i = 0; i < t.length; i++) h += t.charCodeAt(i).toString(16).toUpperCase().padStart(4, '0');
  return `<${h}>`;
};

/** Planches → un PDF (une page par planche). Pur, déterministe (aucune date dans le fichier). */
export function pdfDesPlanches(planches: readonly PageSvg[], o: OptionsPdf): ResultatPdf {
  if (!planches.length) throw new Error('aucune planche à mettre en PDF');
  const ignores: Record<string, number> = {};
  const pages = planches.map((p) => pageDepuisSvg(p.svg, o.bandeau ?? null, ignores));
  const objets: string[] = [];
  const nPages = pages.length;
  // 1 catalogue, 2 pages, 3 F1, 4 F2, 5 info, puis (page, contenu) × n.
  const idPage = (i: number) => 6 + i * 2, idContenu = (i: number) => 7 + i * 2;
  objets[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objets[2] = `<< /Type /Pages /Kids [${pages.map((_, i) => `${idPage(i)} 0 R`).join(' ')}] /Count ${nPages} >>`;
  objets[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
  objets[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
  objets[5] = `<< /Title ${chaineInfo(o.titre.slice(0, 200))} /Producer ${chaineInfo(o.producteur ?? 'Mimmoza')} >>`;
  pages.forEach((p, i) => {
    objets[idPage(i)] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${f2(p.largeurPt)} ${f2(p.hauteurPt)}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${idContenu(i)} 0 R >>`;
    objets[idContenu(i)] = `<< /Length ${p.contenu.length} >>\nstream\n${p.contenu}\nendstream`;
  });
  let s = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n';
  const decalages: number[] = [];
  for (let id = 1; id < objets.length; id++) {
    decalages[id] = s.length;
    s += `${id} 0 obj\n${objets[id]}\nendobj\n`;
  }
  const xref = s.length;
  s += `xref\n0 ${objets.length}\n0000000000 65535 f \n${decalages.slice(1).map((d) => `${String(d).padStart(10, '0')} 00000 n \n`).join('')}`;
  s += `trailer\n<< /Size ${objets.length} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  const octets = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) octets[i] = s.charCodeAt(i) & 0xff;
  return { octets, pages: nPages, ignores };
}
