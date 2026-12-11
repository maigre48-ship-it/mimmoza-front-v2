// supabase/functions/import-plans-v1/dossierPdf.ts
// =============================================================================
// LECTURE-PLANS-22 — dossier de plans en PDF de plusieurs pages, lu PAGE PAR PAGE en edge, et messages de format exacts.
// Module PUR (aucun réseau, aucun Deno) : testé par tests/lecture-plans-22.test.ts.
//
// Pourquoi 4 pages lues par appel (mesure du 09/12, journal LECTURE-PLANS-22 § 2) : la limite qui casse est le TEMPS
// CPU de l'edge (2 s par requête, hors attente réseau ; mémoire 256 Mo ; le corps de l'appel ne porte que des chemins).
// Sur la VM de mesure (chargée, Node 22, même paquet, pdf.js 6.2) : 1 page de plan = 0,17 à 0,51 s CPU ; 3 plans de
// niveaux d'un dossier = 2,0 s CPU (1,0 s de temps réel) ; 4 pages = 1,6 à 2,4 s ; 13 pages = 3,1 s (refus certain).
// La mémoire reste entre 95 et 165 Mo (processus Node entier). Le relevé des titres (texte seul) d'un dossier de 13 à
// 17 pages coûte 0,6 à 0,8 s CPU : il tient seul dans un appel, pas avec la lecture des pages.
// Pourquoi 20 pages au plus : le paquet du Studio ne lit jamais au-delà de la 20e page (`maxPages: 20`) et le site
// traite un PDF de plus de 20 pages comme un document (PAGES_MAX_PLANCHE) : au-delà, des pages seraient perdues en
// silence.
// Le choix des pages est EXPLICITE (`pages` de l'appel). Sans lui, un dossier de plus de 4 pages reçoit un SOMMAIRE :
// titres lus page par page (textes du fichier, rien d'inventé), nature probable et pages proposées. Le classement par
// titres est provisoire : il attend la reconnaissance du type de feuille du Studio (LP-12).
// =============================================================================

type Obj = Record<string, unknown>;

/** Pages d'un même PDF lues dans un appel (budget CPU mesuré, voir en-tête). */
export const MAX_PAGES_LUES_PAR_APPEL = 4;
/** Pages d'un dossier PDF acceptées (= pages lues au plus par le paquet du Studio). */
export const MAX_PAGES_DOSSIER = 20;
/** Poids de DESSIN au-delà duquel le paquet confie la lecture au service moteur (SEUIL_SERVICE_MOTEUR_OCTETS). */
export const SEUIL_DESSIN_EDGE = 512 * 1024;
/** Au-delà, un PDF n'est jamais lu en edge (SEUIL_SERVICE_MOTEUR_PDF_OCTETS). */
export const SEUIL_PDF_EDGE = 10 * 1024 * 1024;

export type NaturePage = 'plan de niveau' | 'plan de masse' | 'toiture' | 'coupe' | 'façade' | 'inconnue';
export interface PageDossier { readonly page: number; readonly nature: NaturePage; readonly titres: readonly string[]; readonly niveau: string | null }

const RE_TITRE = /\b(plan\s+(du|de|des|d['’])\s*\S|fa[cç]ades?\b|coupes?\b|toiture|plan\s+de\s+masse|rez[- ]de[- ]chauss|sous[- ]sol|r\s*\+\s*\d|[ée]tage)/i;
const RE_NIVEAU = /\bplan\s+(du|de\s+l['’]|de|d['’])\s*(rez[- ]de[- ](chauss[ée]e|jardin)|rdc\b|r\s*[+-]\s*\d+|\d+(er|e|ème)?\s*[ée]tage|[ée]tage|sous[- ]sol|niveau|combles?|attique)/i;

/** Clé de niveau d'un titre de plan (pour ne pas proposer deux fois le même niveau) ; null si absente. */
function cleNiveau(t: string): string | null {
  const s = t.toLowerCase().replace(/\s+/g, ' ');
  if (/rez[- ]de[- ]|\brdc\b/.test(s)) return 'R+0';
  const m = /\br\s*([+-])\s*(\d+)/.exec(s);
  if (m) return `R${m[1]}${Number(m[2])}`;
  const e = /(\d+)\s*(er|e|ème)?\s*[ée]tage/.exec(s);
  if (e) return `R+${Number(e[1])}`;
  if (/sous[- ]sol/.test(s)) return 'R-1';
  if (/combles?/.test(s)) return 'combles';
  if (/attique/.test(s)) return 'attique';
  return null;
}

/** Nature probable d'une page d'après ses titres (ordre : niveau > masse > toiture > coupe > façade). Pur. */
export function classerPage(page: number, textes: readonly string[]): PageDossier {
  const titres: string[] = [];
  for (const brut of textes) {
    const t = String(brut ?? '').replace(/\s+/g, ' ').trim();
    if (t.length < 4 || t.length > 80 || !RE_TITRE.test(t)) continue;
    if (!titres.some((x) => x.toLowerCase() === t.toLowerCase())) titres.push(t);
    if (titres.length >= 40) break;
  }
  const niveaux = titres.filter((t) => RE_NIVEAU.test(t));
  let nature: NaturePage = 'inconnue';
  if (niveaux.length) nature = 'plan de niveau';
  else if (titres.some((t) => /plan\s+de\s+masse/i.test(t))) nature = 'plan de masse';
  else if (titres.some((t) => /toiture/i.test(t))) nature = 'toiture';
  else if (titres.some((t) => /\bcoupes?\b/i.test(t))) nature = 'coupe';
  else if (titres.some((t) => /fa[cç]ades?/i.test(t))) nature = 'façade';
  const montres = (niveaux.length ? niveaux : titres).slice(0, 3).map((t) => t.slice(0, 60));
  return { page, nature, titres: montres, niveau: niveaux.length ? cleNiveau(niveaux[0]!) : null };
}

/** Pages proposées : un plan par niveau (première page trouvée pour chaque niveau), au plus 4. Pur. */
export function pagesProposees(pages: readonly PageDossier[]): number[] {
  const vus = new Set<string>();
  const out: number[] = [];
  for (const p of pages) {
    if (p.nature !== 'plan de niveau') continue;
    const cle = p.niveau ?? `page-${p.page}`;
    if (vus.has(cle)) continue;
    vus.add(cle);
    out.push(p.page);
    if (out.length >= MAX_PAGES_LUES_PAR_APPEL) break;
  }
  return out;
}

const plage = (ns: readonly number[]): string => {
  const s = [...ns].sort((a, b) => a - b);
  const morceaux: string[] = [];
  for (let i = 0; i < s.length;) {
    let j = i;
    while (j + 1 < s.length && s[j + 1] === s[j]! + 1) j += 1;
    morceaux.push(j > i ? `${s[i]}–${s[j]}` : String(s[i]));
    i = j + 1;
  }
  return morceaux.join(', ');
};
export const plagePages = plage;

/** Réponse « sommaire » d'un dossier de plus de 4 pages appelé sans `pages` : rien n'est lu ni enregistré. Pur. */
export function sommaireDossier(fichier: string, total: number, textes: readonly (readonly string[])[] | null): { message: string; data: Obj } {
  const pages = textes ? textes.slice(0, total).map((t, i) => classerPage(i + 1, t)) : [];
  const proposition = pagesProposees(pages);
  const parNature = (n: NaturePage) => pages.filter((p) => p.nature === n).map((p) => p.page);
  const lignes: string[] = [];
  if (pages.length) {
    for (const n of ['plan de masse', 'toiture', 'coupe', 'façade', 'inconnue'] as const) {
      const l = parNature(n);
      if (l.length) lignes.push(`${n === 'inconnue' ? 'sans titre reconnu' : n} : p. ${plage(l)}`);
    }
  }
  const niveaux = pages.filter((p) => proposition.includes(p.page)).map((p) => `p. ${p.page} (« ${p.titres[0] ?? '?'} »)`);
  const message = [
    `Dossier PDF « ${fichier} » de ${total} pages : au plus ${MAX_PAGES_LUES_PAR_APPEL} pages sont lues par lecture (limite de calcul du serveur). Rien n’est encore lu ni enregistré.`,
    proposition.length
      ? `Pages qui semblent être des plans de niveaux (d’après leurs titres) : ${niveaux.join(', ')}.`
      : pages.length ? 'Aucune page n’a de titre de plan de niveau reconnu (« Plan du rez-de-chaussée », « Plan du R+1 »…).' : 'Les titres des pages n’ont pas pu être relevés.',
    lignes.length ? `Pages non proposées : ${lignes.join(' ; ')}.` : '',
    `Pour lire le plan : relancez la lecture sur les pages des plans de niveaux (paramètre pages, ${MAX_PAGES_LUES_PAR_APPEL} au plus${proposition.length ? `, par exemple [${proposition.join(', ')}]` : ''}), ou joignez un PDF ne contenant que ces pages. Les façades, coupes et toitures ne sont pas lues comme des niveaux.`,
  ].filter(Boolean).join(' ');
  return {
    message,
    data: {
      enregistre: false,
      dossier_pdf: { fichier, pages_total: total, pages_max_par_lecture: MAX_PAGES_LUES_PAR_APPEL, pages, proposition, titres_releves: Boolean(textes) },
    },
  };
}

/** Compte rendu des pages lues / ignorées d'un appel avec `pages`. Pur. */
export function comptePages(total: number, lues: readonly number[]): { phrase: string; data: Obj } {
  const ignorees = Array.from({ length: total }, (_, i) => i + 1).filter((p) => !lues.includes(p));
  const phrase = `Pages lues : ${plage(lues)} sur ${total}${ignorees.length ? ` ; pages non lues : ${plage(ignorees)} (non demandées)` : ''}. Dans le diagnostic, « p.1 » désigne la ${lues[0]}${lues[0] === 1 ? 're' : 'e'} page du PDF, et ainsi de suite dans l’ordre demandé.`;
  return { phrase, data: { pages_total: total, lues: [...lues], ignorees: ignorees.map((page) => ({ page, raison: 'non demandée' })), correspondance: lues.map((page, i) => ({ diagnostic: `p.${i + 1}`, page })) } };
}

/**
 * pdf.js RESTREINT aux pages demandées : le paquet (lirePdfVectoriel) voit un document de `pages.length` pages et lit la
 * page `pages[i-1]` quand il demande la page i. Rien d'autre n'est modifié.
 */
export function pdfjsRestreint(bib: unknown, pages: readonly number[]): unknown {
  const b = bib as { getDocument(a: unknown): { promise: Promise<object>; destroy?: () => unknown } } & Obj;
  const vue = (doc: object) => new Proxy(doc, {
    get(cible, cle) {
      if (cle === 'numPages') return pages.length;
      if (cle === 'getPage') return (i: number) => (cible as { getPage(n: number): unknown }).getPage(pages[i - 1]!);
      const v = Reflect.get(cible, cle);
      return typeof v === 'function' ? v.bind(cible) : v;
    },
  });
  return {
    ...b, OPS: b['OPS'],
    getDocument: (a: unknown) => {
      const t = b.getDocument(a);
      return { promise: t.promise.then(vue), destroy: () => t.destroy?.() };
    },
  };
}

/** Lignes de texte d'une page pdf.js (morceaux recollés par ligne : un titre est souvent coupé en plusieurs morceaux). Pur. */
export function lignesDeTexte(items: readonly unknown[]): string[] {
  const lignes: string[] = [];
  let cur = '';
  let y: number | null = null;
  for (const it of items) {
    const o = (it && typeof it === 'object' ? it : {}) as { str?: unknown; transform?: unknown; hasEOL?: unknown };
    if (typeof o.str !== 'string') continue;
    const yi = Array.isArray(o.transform) && typeof o.transform[5] === 'number' ? Math.round(o.transform[5] as number) : null;
    if (cur && y !== null && yi !== null && Math.abs(yi - y) > 1) { lignes.push(cur.trim()); cur = ''; }
    cur = cur && o.str && !/\s$/.test(cur) && !/^\s/.test(o.str) ? `${cur} ${o.str}` : cur + o.str;
    if (yi !== null) y = yi;
    if (o.hasEOL === true) { lignes.push(cur.trim()); cur = ''; y = null; }
    if (lignes.length > 4000) break;
  }
  if (cur.trim()) lignes.push(cur.trim());
  return lignes.filter(Boolean);
}

/** Poids du dessin (hors images) d'un PDF au prorata des pages lues : estimation, l'en-tête dit pourquoi. Pur. */
export function dessinAuProrata(octets: number, octetsImages: number, total: number, lues: number): number {
  return Math.round(Math.max(0, octets - octetsImages) * Math.min(1, lues / Math.max(1, total)));
}

/* ───────────── Formats : ce qui est réellement lu (décision d'Albé du 09/12 : le DWG n'est pas lu) ───────────── */

export const FORMATS_LUS = 'PDF vectoriel issu du logiciel de dessin (pas un scan) ou DXF (ASCII)';

/** Refus d'une extension non lue, avec le conseil exact. Pur. */
export function messageFormatNonLu(nom: string): string {
  if (/\.ifc$/i.test(nom)) return `format non lu par l’import de plans : ${nom}. Un IFC n’est pas lu par la lecture de plans du chat : exportez depuis le logiciel les plans de niveaux en ${FORMATS_LUS}.`;
  return `format non lu par l’import de plans : ${nom}. Formats lus : ${FORMATS_LUS} ; une image ou un scan reçoit seulement un diagnostic ; un DWG n’est pas lu (exportez-le en DXF ou en PDF vectoriel).`;
}

const CONSEIL_IFC_PAQUET = 'Demandez à l’architecte un export DXF (« Enregistrer sous… DXF ») ou, mieux, IFC ; un PDF vectoriel issu du logiciel convient aussi.';
const CONSEIL_DWG = 'Exportez-le en DXF (« Enregistrer sous… DXF ») ou en PDF vectoriel depuis le logiciel de l’architecte : le DWG n’est pas lu par Mimmoza.';
const CHOIX_IFC = 'Je dépose un IFC';
const LIGNE_LIBREDWG_PAQUET = 'Aucune conversion automatique n’est branchée : voir le journal IMPORT-PLANS § 3 (LibreDWG en service moteur, à valider).';
const LIGNE_DWG = 'Aucune conversion automatique : le DWG n’est pas lu (décision du 09/12/2026) ; un export DXF ou PDF vectoriel est nécessaire.';

/**
 * Le paquet du Studio (non régénéré ici) conseille un IFC pour un DWG, alors que l'IFC est refusé : ce conseil est
 * retiré partout où il apparaît (message, carte, bloc). Ne touche à rien d'autre. Pur.
 */
export function corrigerConseilsFormat<T>(v: T): T {
  if (typeof v === 'string') {
    if (!v.includes(CONSEIL_IFC_PAQUET) && !v.includes(CHOIX_IFC) && !v.includes(LIGNE_LIBREDWG_PAQUET)) return v;
    return v.split(CONSEIL_IFC_PAQUET).join(CONSEIL_DWG).split(LIGNE_LIBREDWG_PAQUET).join(LIGNE_DWG)
      .split(`"${CHOIX_IFC}",`).join('').split(`,"${CHOIX_IFC}"`).join('') as T;
  }
  if (Array.isArray(v)) return v.filter((x) => x !== CHOIX_IFC).map((x) => corrigerConseilsFormat(x)) as T;
  if (v && typeof v === 'object') {
    const o: Obj = {};
    for (const [k, x] of Object.entries(v as Obj)) o[k] = corrigerConseilsFormat(x);
    return o as T;
  }
  return v;
}

/* ───────────── Planche lourde sans service moteur en service ───────────── */

/** Refus explicite d'une planche lourde quand le service moteur n'est pas en service (aucune mise en file). Pur. */
export function messagePlancheLourdeSansService(raison: string): string {
  return `Plan trop lourd pour une lecture sur le serveur (${raison}) et le service de calcul de Mimmoza n’est pas en service : rien n’est lu ni mis en attente. `
    + 'Ce plan peut être lu sur votre appareil : rejoignez-le depuis un ordinateur avec Chrome ou Edge (la lecture se fait à l’envoi de la pièce jointe). '
    + `Sinon, exportez un PDF par niveau sans images (moins de ${SEUIL_PDF_EDGE / 1048576} Mo) ou un DXF.`;
}
