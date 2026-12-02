// supabase/functions/_shared/urbanisme/oap.ts
// =============================================================
// URBA-2 — ORIENTATIONS D'AMÉNAGEMENT ET DE PROGRAMMATION (OAP) applicables à la parcelle. Module PUR.
//
// Entrées : périmètres d'OAP publiés au GPU sur la parcelle (prescriptions / informations dont le libellé cite une
// OAP), pièces écrites « OAP » du document (détails GPU : nom + URL publique), et — quand la pièce a été lue
// (rejeu hors ligne, ou cache) — le TEXTE de ses pages.
// Sortie, par OAP : le contenu applicable (pages de la pièce qui nomment l'OAP et orientations principales, citées
// mot pour mot avec leur page), à défaut le titre et le lien. Rien n'est résumé ni reformulé.
//
// Honnêteté : une OAP est opposable en COMPATIBILITÉ (pas en conformité) ; une OAP sans périmètre publié sur la
// parcelle n'est pas déclarée « absente » : les OAP thématiques s'appliquent à tout le territoire.
// =============================================================

export interface OrientationCitee { texte: string; page: number }

export interface OapApplicable {
  titre: string;
  origine: 'perimetre_gpu' | 'piece_ecrite';
  statut: 'contenu_lu' | 'titre_et_lien' | 'piece_non_lue';
  pieces: Array<{ nom: string; url: string | null; pages: number[] }>;
  orientations: OrientationCitee[];
  lien: string | null;
  note: string;
}

export interface EntreeOap {
  /** Prescriptions et informations GPU sur la parcelle (libelle, txt, typepsc / typeinf…). */
  perimetres: ReadonlyArray<Record<string, unknown>>;
  /** Pièces OAP publiées (détails GPU). */
  pieces: ReadonlyArray<{ nom: string; url: string }>;
  /** Texte des pièces lues : pages[i] = texte de la page i + 1. */
  textes?: ReadonlyArray<{ nom: string; pages: readonly string[] }>;
}

const txt = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim().replace(/\s+/g, ' ') : null);
const RE_OAP = /\bO\.?A\.?P\.?\b|orientations? d['’]am[ée]nagement/i;
const MOTS_VIDES = new Set(['oap', 'orientation', 'orientations', 'amenagement', 'aménagement', 'programmation', 'secteur', 'site', 'zone', 'perimetre', 'périmètre', 'de', 'du', 'des', 'la', 'le', 'les', 'et', 'd', 'l', 'n', 'no', 'au', 'aux', 'en', 'sur']);

export const sansAccent = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Mots significatifs d'un titre d'OAP (« OAP n°3 — Secteur du Bourg » → [« bourg »], plus le numéro). */
export function motsCles(titre: string): { mots: string[]; numero: string | null } {
  const numero = /\bn[°o]\s*(\d{1,3})\b|\boap\s*(\d{1,3})\b/i.exec(titre);
  const mots = sansAccent(titre).split(/[^a-z0-9]+/).filter((m) => m.length >= 3 && !MOTS_VIDES.has(m) && !/^\d+$/.test(m));
  return { mots: [...new Set(mots)], numero: numero ? (numero[1] ?? numero[2]) : null };
}

/** Pages d'une pièce qui traitent de l'OAP (titre trouvé), et la suite jusqu'au titre d'une autre OAP (≤ 3 pages). */
export function pagesDeLOap(pages: readonly string[], titre: string): number[] {
  const { mots, numero } = motsCles(titre);
  if (!mots.length && !numero) return [];
  const score = (t: string) => {
    const s = sansAccent(t.slice(0, 1500));
    const m = mots.filter((x) => new RegExp(`(?:^|[^a-z0-9])${x}(?:[^a-z0-9]|$)`).test(s)).length;
    const n = numero && new RegExp(`(?:oap|n[°o]|orientation)\\s*${numero}\\b`).test(s) ? 1 : 0;
    const base = mots.length ? (m / mots.length) + n * 0.5 : n;
    // Sommaire / table des matières (points de conduite) : cite toutes les OAP, n'en traite aucune.
    return /sommaire|table des mati[eè]res|\.{5,}/i.test(t.slice(0, 2000)) ? base * 0.3 : base;
  };
  let meilleure = -1, best = 0;
  pages.forEach((t, i) => { const s = score(t); if (s > best + 1e-9) { best = s; meilleure = i; } });
  if (meilleure < 0 || best < (mots.length ? 0.99 : 1)) return [];
  const out = [meilleure + 1];
  for (let i = meilleure + 1; i < Math.min(pages.length, meilleure + 3); i++) {
    const tete = pages[i].slice(0, 300);
    if (RE_OAP.test(tete) && score(pages[i]) < 0.5) break;
    out.push(i + 1);
  }
  return out;
}

const RE_ORIENTATION = /^\s*(?:[-–•▪►➢✓*]|\d{1,2}[.)]\s)|\b(?:doit|doivent|devra|devront|sera|seront|est impos[ée]e?|sont impos[ée]e?s|privil[ée]gi|pr[ée]voir|pr[ée]server|cr[ée]er|maintenir|implant|hauteur|densit[ée]|logements?|acc[èe]s|stationnement|recul|espace vert|liaison|programme)\b/i;

/** Orientations principales citées mot pour mot (lignes à puce ou prescriptives), page par page. */
export function orientationsCitees(pages: readonly string[], numeros: readonly number[], max = 8): OrientationCitee[] {
  const out: OrientationCitee[] = [];
  for (const n of numeros) {
    const lignes = (pages[n - 1] ?? '').split(/\n+/).map((l) => l.replace(/\s+/g, ' ').trim()).filter((l) => l.length >= 25 && l.length <= 400);
    for (const l of lignes) {
      if (!RE_ORIENTATION.test(l)) continue;
      if (out.some((o) => o.texte === l)) continue;
      out.push({ texte: l.length > 240 ? `${l.slice(0, 239)}…` : l, page: n });
      if (out.length >= max) return out;
    }
  }
  return out;
}

const lienPage = (url: string | null, page: number | null) => (url && /^https:\/\//.test(url) ? (page ? `${url.split('#')[0]}#page=${page}` : url) : null);

export function oapApplicables(e: EntreeOap): { oap: OapApplicable[]; non_resolues: string[] } {
  const titres = new Map<string, string>();
  for (const p of e.perimetres) {
    const l = txt(p.libelle), t = txt(p.txt);
    const tout = [l, t].filter(Boolean).join(' — ');
    if (tout && RE_OAP.test(tout)) titres.set(sansAccent(tout), tout);
  }
  const pieces = e.pieces.filter((p) => /orientation|(^|[_\- ])oap([_\- .]|\d|$)/i.test(p.nom));
  const oap: OapApplicable[] = [];
  const nonResolues: string[] = [];
  for (const titre of titres.values()) {
    const lus: OapApplicable['pieces'] = [];
    let orientations: OrientationCitee[] = [];
    let urlRetenue: string | null = null, pageRetenue: number | null = null;
    for (const piece of pieces) {
      const t = e.textes?.find((x) => x.nom === piece.nom);
      if (!t) { lus.push({ nom: piece.nom, url: piece.url, pages: [] }); continue; }
      const pg = pagesDeLOap(t.pages, titre);
      lus.push({ nom: piece.nom, url: piece.url, pages: pg });
      if (pg.length && !orientations.length) { orientations = orientationsCitees(t.pages, pg); urlRetenue = piece.url; pageRetenue = pg[0]; }
    }
    const luQuelquePart = lus.some((x) => x.pages.length);
    const statut: OapApplicable['statut'] = luQuelquePart ? 'contenu_lu' : pieces.length ? (e.textes?.length ? 'titre_et_lien' : 'piece_non_lue') : 'titre_et_lien';
    oap.push({
      titre, origine: 'perimetre_gpu', statut, pieces: lus, orientations,
      lien: lienPage(urlRetenue ?? pieces[0]?.url ?? null, pageRetenue),
      note: statut === 'contenu_lu'
        ? `Périmètre d'OAP publié sur la parcelle ; contenu lu p. ${lus.flatMap((x) => x.pages).join(', ')} de la pièce OAP. Opposable en compatibilité : le schéma graphique de l'OAP est à lire sur la pièce.`
        : pieces.length
          ? `Périmètre d'OAP publié sur la parcelle ; ${e.textes?.length ? "le titre n'a pas été retrouvé dans la pièce lue" : 'la pièce OAP n’a pas été lue'} : orientations à lire dans la pièce (lien).`
          : "Périmètre d'OAP publié sur la parcelle, mais aucune pièce OAP n'est publiée au Géoportail de l'urbanisme : à demander à la collectivité.",
    });
    if (statut !== 'contenu_lu') nonResolues.push(`OAP « ${titre} » : ${statut === 'piece_non_lue' ? 'pièce non lue' : 'contenu non retrouvé'}, orientations à lire dans la pièce OAP`);
  }
  if (!titres.size && pieces.length) {
    for (const piece of pieces.slice(0, 3)) {
      const t = e.textes?.find((x) => x.nom === piece.nom);
      oap.push({
        titre: `Pièce OAP du document : ${piece.nom}`, origine: 'piece_ecrite', statut: t ? 'titre_et_lien' : 'piece_non_lue',
        pieces: [{ nom: piece.nom, url: piece.url, pages: [] }], orientations: [], lien: lienPage(piece.url, null),
        note: "Aucun périmètre d'OAP publié au GPU sur la parcelle. Une absence de périmètre n'exclut pas une OAP sectorielle non numérisée, et les OAP THÉMATIQUES (trame verte, mobilité, patrimoine…) s'appliquent à tout le territoire : vérifier la pièce.",
      });
    }
    nonResolues.push(`OAP : aucun périmètre publié sur la parcelle ; pièce(s) OAP du document à vérifier (${pieces.slice(0, 3).map((p) => p.nom).join(', ')})`);
  }
  return { oap, non_resolues: nonResolues };
}
