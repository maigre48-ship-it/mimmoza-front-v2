// supabase/functions/_shared/urbanisme/regles.ts
// =============================================================
// URBA-1 — EXTRACTION DÉTERMINISTE des règles d'un règlement de PLU / PLUi lu au Géoportail de l'urbanisme.
//
// Module PUR : aucun réseau, aucun modèle. Entrée : le texte des pages lues (« [Page N] … »), la zone de la parcelle,
// le document source. Sortie : des règles STRUCTURÉES, chacune avec sa valeur, son article, sa page, son extrait
// mot pour mot et son lien, plus la liste des points NON RÉSOLUS.
//
// Principes (cahier § 12 ; « ne jamais inventer ») :
//   · une valeur n'est retenue que si l'extrait la porte, dans un article (ou une fiche d'indices) du bon thème ;
//   · plusieurs valeurs applicables → « ambigue » (toutes listées, la plus restrictive est seulement une hypothèse) ;
//   · une règle qui renvoie au document graphique, à une OAP, à un autre article ou à une commune précise →
//     « a_verifier » ; les règles alternatives (« toutefois », « sauf », « peut être admis ») sont listées ;
//   · une valeur d'un sous-secteur (« En secteur UCa : 9 m ») ne s'applique qu'à ce secteur ;
//   · un thème absent des pages lues est « non trouvé dans les pages lues », JAMAIS « non réglementé ».
// Le thème d'un article se lit dans son titre ; à défaut, dans la numérotation de l'ancien article R.123-9 du code
// de l'urbanisme (6 voies, 7 limites séparatives, 8 même propriété, 9 emprise, 10 hauteur, 12 stationnement,
// 13 espaces libres) — heuristique signalée dans `theme_origine`.
// =============================================================

export type CleRegle =
  | 'hauteur_max_m' | 'niveaux_max' | 'emprise_sol_max_pct' | 'recul_voie_m' | 'recul_limites_m'
  | 'pleine_terre_min_pct' | 'stationnement_par_logement';

export type Theme = 'voies' | 'limites' | 'interbat' | 'emprise' | 'hauteur' | 'stationnement' | 'espaces';

export const DEFINITIONS_REGLES: ReadonlyArray<{ cle: CleRegle; libelle: string; unite: string; theme: Theme; sens: 'max' | 'min' }> = [
  { cle: 'hauteur_max_m', libelle: 'Hauteur maximale', unite: 'm', theme: 'hauteur', sens: 'max' },
  { cle: 'niveaux_max', libelle: 'Nombre de niveaux maximal', unite: 'niveaux', theme: 'hauteur', sens: 'max' },
  { cle: 'emprise_sol_max_pct', libelle: 'Emprise au sol maximale', unite: '%', theme: 'emprise', sens: 'max' },
  { cle: 'recul_voie_m', libelle: 'Recul par rapport aux voies et emprises publiques', unite: 'm', theme: 'voies', sens: 'min' },
  { cle: 'recul_limites_m', libelle: 'Retrait par rapport aux limites séparatives', unite: 'm', theme: 'limites', sens: 'min' },
  { cle: 'pleine_terre_min_pct', libelle: 'Pleine terre minimale', unite: '%', theme: 'espaces', sens: 'min' },
  { cle: 'stationnement_par_logement', libelle: 'Stationnement (places par logement)', unite: 'places/logement', theme: 'stationnement', sens: 'min' },
];
const DEF = new Map(DEFINITIONS_REGLES.map((d) => [d.cle, d]));

export type TypeCondition = 'alternative' | 'renvoi' | 'graphique' | 'oap' | 'secteur' | 'formule' | 'commune' | 'bande';
export interface Condition { type: TypeCondition; texte: string; page: number | null }

export interface Citation {
  document: string;
  article: string | null;
  page: number | null;
  extrait: string;
  /** URL publique du règlement au Géoportail de l'urbanisme, à la page (#page=N), si elle est connue. */
  lien: string | null;
}

export interface Valeur {
  valeur: number;
  /** égout, acrotère, faîtage, axe de la voie… seulement si l'extrait le dit. */
  mesure: string | null;
  secteur: string | null;
  bande: 'principale' | 'secondaire' | null;
  citation: Citation;
}

export type StatutRegle = 'extraite' | 'a_verifier' | 'ambigue' | 'non_reglementee';

export interface RegleExtraite {
  cle: CleRegle;
  libelle: string;
  unite: string;
  /** Valeur applicable si elle est unique ; null si ambiguë ou non réglementée. */
  valeur: number | null;
  mesure: string | null;
  statut: StatutRegle;
  /** Formule citée (prospect : « H/2 », « (H - 3) »), sans calcul. */
  formule: string | null;
  citation: Citation;
  /** Valeurs applicables (plusieurs = ambiguë) et valeurs d'autres secteurs (non applicables), citées. */
  valeurs: Valeur[];
  autres_secteurs: Valeur[];
  conditions: Condition[];
  theme_origine: 'titre' | 'numerotation' | 'fiche_indices';
}

export interface NonResolue { sujet: string; raison: string; page: number | null; article: string | null; extrait: string | null }

export interface PageLue { page: number; texte: string }

export interface EntreeExtraction {
  pages: readonly PageLue[];
  /** Code de zone de la parcelle (« UC », « UCa », « UC91Jb2 »). */
  zone: string | null;
  /** Zone mère et indices d'un PLUi à indices (reglementIndices.decouperCodeZone), si découpé. */
  indices?: ReadonlyArray<{ famille: 'voies' | 'limites' | 'emprise' | 'hauteur'; indice: string; pages: readonly number[] }> | null;
  document: { libelle: string; url: string | null };
}

export interface ResultatExtraction { regles: RegleExtraite[]; non_resolues: NonResolue[]; pages_lues: number[] }

// ── Lecture des pages ─────────────────────────────────────────────────────────

/** « [Page 12]\n… [Page 13]\n… » → pages numérotées (format de lectureCiblee.assemblerTexte). */
export function pagesDepuisTexte(texte: string | null | undefined): PageLue[] {
  if (!texte) return [];
  const out: PageLue[] = [];
  const re = /\[Page (\d{1,4})\]/g;
  const marques = [...texte.matchAll(re)];
  marques.forEach((m, i) => {
    const debut = (m.index ?? 0) + m[0].length;
    const fin = i + 1 < marques.length ? marques[i + 1].index ?? texte.length : texte.length;
    out.push({ page: Number(m[1]), texte: texte.slice(debut, fin).trim() });
  });
  return out;
}

const plat = (t: string) => t.replace(/\s+/g, ' ').trim();
const nombre = (s: string) => Number(s.replace(',', '.'));
const extrait = (t: string, max = 300) => { const p = plat(t); return p.length > max ? `${p.slice(0, max - 1)}…` : p; };
export const normaliserZone = (z: string | null | undefined): string | null => (z ? z.replace(/\s+/g, '').toUpperCase() : null);

// ── Articles et thèmes ────────────────────────────────────────────────────────

const RE_ARTICLE = /(?:^|[\s.;:])(?:ARTICLE|Article|ART\.?)\s+((?:[1-9]?(?:AU|U|A|N)[A-Za-z0-9]{0,4})\s*[-–.]?\s*)?(\d{1,2}(?:\s*[.-]\s*\d{1,2}){0,2})\b/g;
const NUMEROTATION_R123_9: Record<number, Theme> = { 6: 'voies', 7: 'limites', 8: 'interbat', 9: 'emprise', 10: 'hauteur', 12: 'stationnement', 13: 'espaces' };
const FAMILLE_THEME: Record<string, Theme> = { voies: 'voies', limites: 'limites', emprise: 'emprise', hauteur: 'hauteur' };

/** Thème d'un titre (texte qui suit « Article UC 10 », ou en-tête de fiche). */
export function themeDuTitre(titre: string): Theme | null {
  const t = titre.toLowerCase();
  if (/hauteur/.test(t)) return 'hauteur';
  if (/emprise au sol/.test(t)) return 'emprise';
  if (/(?:voies|emprises) (?:et emprises )?publiques|alignement/.test(t)) return 'voies';
  if (/limites? s[ée]paratives?/.test(t)) return 'limites';
  if (/m[êe]me (?:propri[ée]t[ée]|terrain|unit[ée] fonci[èe]re)|les unes par rapport aux autres/.test(t)) return 'interbat';
  if (/stationnement/.test(t)) return 'stationnement';
  if (/espaces? libres|pleine terre|plantations|espaces? verts|biotope|nature en ville/.test(t)) return 'espaces';
  return null;
}

interface Troncon { page: number; article: string | null; theme: Theme | null; origine: RegleExtraite['theme_origine']; texte: string }

/** Découpe les pages en tronçons d'article, chacun avec son thème (titre, sinon numérotation R.123-9). */
export function tronconsArticles(pages: readonly PageLue[]): Troncon[] {
  const out: Troncon[] = [];
  let courant: { article: string | null; theme: Theme | null; origine: RegleExtraite['theme_origine'] } = { article: null, theme: null, origine: 'titre' };
  for (const p of pages) {
    const marques = [...p.texte.matchAll(RE_ARTICLE)];
    let pos = 0;
    const pousser = (fin: number) => { const t = p.texte.slice(pos, fin); if (t.trim()) out.push({ page: p.page, ...courant, texte: t }); };
    for (const m of marques) {
      const idx = (m.index ?? 0) + (m[0].length - m[0].trimStart().length);
      pousser(idx);
      const zone = (m[1] ?? '').replace(/[\s.–-]+$/, '').trim();
      const num = m[2].replace(/\s+/g, '');
      const titre = p.texte.slice(idx + m[0].trimStart().length, idx + m[0].trimStart().length + 120);
      const parTitre = themeDuTitre(titre.split(/\n/)[0] ?? '') ?? null;
      const n = Number(num.split(/[.-]/)[0]);
      // Numérotation R.123-9 seulement pour un article PRÉFIXÉ d'une zone (« ARTICLE UC 7 ») : les articles des
      // dispositions générales (« Article 7 — Adaptations mineures ») ne suivent pas cette numérotation.
      const parNum = zone && /^\d{1,2}$/.test(num) ? NUMEROTATION_R123_9[n] ?? null : null;
      courant = {
        article: `Article ${zone ? `${zone} ` : ''}${num}`,
        theme: parTitre ?? parNum,
        origine: parTitre ? 'titre' : parNum ? 'numerotation' : 'titre',
      };
      pos = idx;
    }
    pousser(p.texte.length);
  }
  return out;
}

// ── Repérages dans une phrase ─────────────────────────────────────────────────

const RE_ALTERNATIVE = /\b(toutefois|sauf (?:si|pour|en cas|dans)|à l.exception|except[ée]|peu(?:t|vent) (?:toutefois |également )?(?:[êe]tre )?(?:admise?s?|autoris[ée]e?s?|accept[ée]e?s?|impos[ée]e?s?)|pourr(?:a|ont) (?:toutefois )?[êe]tre (?:admise?s?|autoris[ée]e?s?|accept[ée]e?s?|impos[ée]e?s?)|implantation diff[ée]rente|hauteurs? sup[ée]rieures?|d[ée]rogation|cependant|n[ée]anmoins|est admise sous r[ée]serve)\b/i;
const RE_RENVOI = /(?:\b(?:à l.|aux|de l.|selon l.|par l.|conform[ée]ment à l.)\s?articles?\s+(?![LR]\s?\.?\s?\d)[1-9]?(?:AU|U|A|N)?[A-Za-z]{0,3}\s*[-.]?\s*\d{1,2}(?:\.\d{1,2})*|\bdispositions g[ée]n[ée]rales|\bse reporter|\bcf\.|\ben annexe|\b(?:pi[èe]ce|document) annex[ée]e?)/i;
const RE_GRAPHIQUE = /\b(documents? graphiques?|plans? de zonage|r[èe]glement graphique|plan des hauteurs|report[ée]e?s? (?:au|sur le) plan|figur(?:ant|e|ent) (?:au|sur le) plan|rep[ée]r[ée]e?s? (?:au|sur le) plan|port[ée]e?s? (?:au|sur le) plan|polygones? d.implantation|marges? de recul (?:port[ée]es?|figurant|graphiques?)|emplacements? r[ée]serv[ée]s?|indice « ?[A-Za-z0-9]+ ?»)/i;
const RE_OAP = /\b(orientations? d.am[ée]nagement(?: et de programmation)?|O\.?A\.?P\.?)\b/;
const RE_COMMUNE = /\b(sur la commune de|communes? ayant de[s]? dispositions sp[ée]cifiques)/i;
const RE_NON_REGLEMENTE = /\b(il n.est pas fix[ée] de r[èe]gle|non r[ée]glement[ée]e?|sans objet|pas de r[èe]gle)\b/i;
const RE_SECTEUR = /\b(?:en|dans l[ea]s?|pour l[ea]s?) (?:secteurs?|sous-secteurs?|zones?)\s+((?:[1-9]?(?:AU|U|A|N)[A-Za-z0-9]{0,4})(?:\s*(?:,|et|ou)\s*[1-9]?(?:AU|U|A|N)[A-Za-z0-9]{0,4})*)/i;
/** Exclut une PHRASE entière (exemple chiffré, légende de schéma). */
const RE_EXCLU_PHRASE = /\b(exemple|sch[ée]ma ne repr[ée]sente)\b/i;
/** Exclut une VALEUR quand ces mots l'entourent (fenêtre de 70 caractères avant, 50 après). */
const RE_EXCLU_FENETRE = /\b(affouillements?|exhaussements?|saillies?|d[ée]bords?|cl[ôo]tures?|annexes?|piscines?|abris|coeff(?:icient)? (?:futur|existant))\b/i;
/** Fin du contexte « avant » : on ne regarde que ce qui suit le dernier verbe de règle ou deux-points. */
const RE_COUPURE = /(?:exc[ée]d\w*|maxim\w*|limit[ée]e?s? à|au moins(?: [ée]gale à)?|ne (?:doit|peut) (?:pas )?d[ée]passer|:)/gi;
function exclue(phrase: string, idx: number, long: number): boolean {
  let avant = phrase.slice(Math.max(0, idx - 70), idx);
  const coupures = [...avant.matchAll(RE_COUPURE)];
  if (coupures.length) { const c = coupures[coupures.length - 1]; avant = avant.slice((c.index ?? 0) + c[0].length); }
  return RE_EXCLU_FENETRE.test(`${avant} ${phrase.slice(idx + long, idx + long + 50)}`);
}

/** Phrases d'un tronçon : coupe aux points, points-virgules, puces et doubles retours à la ligne. */
export function phrases(texte: string): string[] {
  return texte.split(/(?<=[.;!?])\s+(?=[A-ZÀ-ÝÉ«(0-9•▪◾])|\s*[•▪◾]\s*|\n{2,}|\s(?=\(\d\)\s)|\n(?=(?:La|Le|Les|En|Dans|Des|Une|Un|Il|Toute?s?|Pour|Sur|Au|Aux|Cette|Ces)\s)/).map((s) => s.trim()).filter(Boolean);
}

function secteursDe(phrase: string): string[] {
  const m = RE_SECTEUR.exec(phrase);
  if (!m) return [];
  return m[1].split(/\s*(?:,|et|ou)\s*/).map((s) => normaliserZone(s)).filter((s): s is string => !!s);
}

// ── Candidats par thème ───────────────────────────────────────────────────────

interface Candidat { cle: CleRegle; valeur: number; mesure: string | null; secteurs: string[]; bande: Valeur['bande']; formule: string | null; troncon: Troncon; phrase: string; alternative?: boolean }

const RE_METRES = /(\d{1,3}(?:[.,]\d{1,2})?)\s*(?:m\b|m[èe]tres?\b)/g;
const RE_PCT = /(\d{1,3}(?:[.,]\d{1,2})?)\s*%/g;
const AVANT_INTERDIT = /(?:d[ée]passe pas|largeur|plate-forme|profondeur(?: de)?|bande de|longueur|sur plus de|à moins de|plus de|au-del[àa] de|inf[ée]rieure? à|surface|tranche de|par tranche)\s*(?:d.une |de |d')?$/i;

function bandeDe(prefixe: string, avant: string): Valeur['bande'] {
  // La mention de bande la plus PROCHE avant la valeur l'emporte (« BP : R+5 BS : R+3 », « Dans la bande secondaire : … »).
  const t = `${avant.slice(-200)} ${prefixe}`;
  const dernier = (re: RegExp) => { let k = -1; for (const m of t.matchAll(re)) k = m.index ?? k; return k; };
  const p = dernier(/BP\s*:|bande principale/gi), s2 = dernier(/BS\s*:|bande secondaire/gi);
  if (p < 0 && s2 < 0) return null;
  return s2 > p ? 'secondaire' : 'principale';
}

function mesureHauteur(fenetre: string): string | null {
  const e = /[ée]gout/i.test(fenetre), a = /acrot[èe]re/i.test(fenetre), f = /fa[iî]tage/i.test(fenetre);
  return e && a ? 'égout ou acrotère' : e ? 'égout' : a ? 'acrotère' : f ? 'faîtage' : null;
}

function candidatsDuTroncon(t: Troncon, theme: Theme): Candidat[] {
  const out: Candidat[] = [];
  const ph = phrases(t.texte);
  ph.forEach((phrase, i) => {
    if (RE_EXCLU_PHRASE.test(phrase)) return;
    const avant = ph.slice(Math.max(0, i - 2), i).join(' ');
    const secteurs = secteursDe(phrase);
    const base = { secteurs, troncon: t, phrase };
    if (theme === 'hauteur') {
      if (!/hauteur|[ée]gout|acrot[èe]re|fa[iî]tage|BP\s*:|BS\s*:/i.test(`${avant.slice(-200)} ${phrase}`)) return;
      const plafond = /exc[ée]d|maxim|limit[ée]e?s?\s+à|ne (?:doit|peut|pourra) (?:pas )?(?:d[ée]passer|[êe]tre sup[ée]rieure?)|au plus|plafonn|BP\s*:|BS\s*:/i.test(`${avant.slice(-120)} ${phrase}`);
      if (!plafond || /distance horizontale|alignement oppos[ée]/i.test(phrase)) return;
      for (const m of phrase.matchAll(RE_METRES)) {
        const av = phrase.slice(0, m.index ?? 0);
        if (AVANT_INTERDIT.test(av) || exclue(phrase, m.index ?? 0, m[0].length)) continue;
        out.push({ ...base, cle: 'hauteur_max_m', valeur: nombre(m[1]), mesure: mesureHauteur(phrase.slice(m.index ?? 0, (m.index ?? 0) + 80)), bande: bandeDe(phrase.slice(0, m.index ?? 0), avant), formule: null });
      }
      for (const m of phrase.matchAll(/\bR\s*\+\s*(\d{1,2})\b/g)) {
        out.push({ ...base, cle: 'niveaux_max', valeur: Number(m[1]) + 1, mesure: `R+${m[1]}`, bande: bandeDe(phrase.slice(0, m.index ?? 0), avant), formule: null });
      }
    } else if (theme === 'emprise') {
      if (/emprise au sol/i.test(phrase) && /exc[ée]d|limit[ée]e|maxim|au plus|ne (?:doit|peut)/i.test(phrase)) {
        for (const m of phrase.matchAll(RE_PCT)) if (!exclue(phrase, m.index ?? 0, m[0].length)) out.push({ ...base, cle: 'emprise_sol_max_pct', valeur: nombre(m[1]), mesure: null, bande: bandeDe(phrase.slice(0, m.index ?? 0), avant), formule: null });
      }
      pleineTerre(phrase, base, out);
    } else if (theme === 'espaces') {
      pleineTerre(phrase, base, out);
    } else if (theme === 'voies') {
      if (/distance minimum|les unes par rapport aux autres/i.test(phrase)) return;
      if (!/recul|retrait|distance|alignement|axe|implant/i.test(`${avant.slice(-160)} ${phrase}`)) return;
      // « implantées à l'alignement » sans distance chiffrée : recul nul, cité tel quel.
      if (/implant[ée]e?s? (?:obligatoirement )?à l.alignement/i.test(phrase) && !RE_METRES.test(phrase)) {
        out.push({ ...base, cle: 'recul_voie_m', valeur: 0, mesure: 'à l’alignement', bande: null, formule: null });
      }
      RE_METRES.lastIndex = 0;
      for (const m of phrase.matchAll(RE_METRES)) {
        const av = phrase.slice(0, m.index ?? 0);
        if (AVANT_INTERDIT.test(av) || exclue(phrase, m.index ?? 0, m[0].length)) continue;
        const apres = phrase.slice((m.index ?? 0) + m[0].length, (m.index ?? 0) + m[0].length + 50);
        const mesure = /^\s*(?:par rapport à |de )?l.axe/i.test(apres) ? 'axe de la voie' : /alignement/i.test(apres) ? 'alignement' : null;
        out.push({ ...base, cle: 'recul_voie_m', valeur: nombre(m[1]), mesure, bande: null, formule: null });
      }
    } else if (theme === 'limites') {
      if (/distance minimum|les unes par rapport aux autres|m[êe]me terrain|berge|ruisseau|cours d.eau|non aedificandi|hauteur maximale|longueur/i.test(phrase)) return;
      if (!/limite|retrait|recul|distance/i.test(`${avant.slice(-160)} ${phrase}`)) return;
      const f = /(?:L|R\d?|D)?\s*[≥>]=?\s*\(?\s*H\s*[-/]\s*\d+\s*\)?|\bH\s*\/\s*\d\b|\(\s*H\s*-\s*\d+\s*\)/i.exec(phrase);
      const formule = f ? plat(f[0]).replace(/^[A-Z]\d?\s*[≥>]=?\s*/i, '') : null;
      const mini = /(?:sans pouvoir [êe]tre inf[ée]rieure? à|mini(?:mum)?(?: de)?|\bet)\s*(\d{1,2}(?:[.,]\d{1,2})?)\s*(?:m\b|m[èe]tres?\b)/i.exec(phrase);
      if (formule && mini) { out.push({ ...base, cle: 'recul_limites_m', valeur: nombre(mini[1]), mesure: 'minimum', bande: null, formule }); return; }
      if (formule) { out.push({ ...base, cle: 'recul_limites_m', valeur: NaN, mesure: null, bande: null, formule }); return; }
      for (const m of phrase.matchAll(RE_METRES)) {
        const av = phrase.slice(0, m.index ?? 0);
        if (AVANT_INTERDIT.test(av) || exclue(phrase, m.index ?? 0, m[0].length) || !/au moins|minimum|minimale|recul|retrait/i.test(phrase)) continue;
        out.push({ ...base, cle: 'recul_limites_m', valeur: nombre(m[1]), mesure: null, bande: null, formule: null });
      }
    } else if (theme === 'stationnement') {
      const m = /(?:minimum de\s*)?(\d{1,2}(?:[.,]\d{1,2})?|une|deux)\s*places?\s*(?:\/|par)\s*(?:logement|logt)\b/i.exec(phrase);
      if (m && !/locatifs? financ|pr[êe]t aid[ée]/i.test(phrase.slice(0, m.index ?? 0).slice(-80))) {
        const v = m[1] === 'une' ? 1 : m[1] === 'deux' ? 2 : nombre(m[1]);
        const f = /(une|\d+)\s*places?\s*pour\s*(\d+)\s*m²\s*de\s*(?:surface de )?plancher/i.exec(phrase);
        out.push({ ...base, cle: 'stationnement_par_logement', valeur: v, mesure: /minimum/i.test(m[0]) ? 'minimum' : null, bande: null, formule: f ? plat(f[0]) : null });
      }
    }
  });
  // Une valeur portée par une phrase d'EXCEPTION (« Toutefois, un retrait de 4 m peut être admis ») n'est pas la règle.
  for (const c of out) if (RE_ALTERNATIVE.test(c.phrase)) c.alternative = true;
  return out;
}

function pleineTerre(phrase: string, base: { secteurs: string[]; troncon: Troncon; phrase: string }, out: Candidat[]): void {
  if (!/pleine terre/i.test(phrase)) return;
  for (const m of phrase.matchAll(RE_PCT)) {
    if (exclue(phrase, m.index ?? 0, m[0].length)) continue;
    const autour = phrase.slice(Math.max(0, (m.index ?? 0) - 40), (m.index ?? 0) + 60);
    if (!/minimum|au moins|minimale|doit [êe]tre (?:maintenue|trait[ée]e|r[ée]alis[ée]e)/i.test(autour)) continue;
    out.push({ ...base, cle: 'pleine_terre_min_pct', valeur: nombre(m[1]), mesure: null, bande: null, formule: null });
  }
}

// ── PLUi à indices : segment de l'indice dans sa fiche ────────────────────────

/** Texte de la disposition d'un indice : de son nom (isolé, suivi d'une majuscule ou de « BP ») au nom suivant. */
export function segmentIndice(texte: string, indice: string): string | null {
  const esc = indice.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(?:^|\\s)${esc}\\s+(?=[A-ZÀ-ÝÉ•]|BP\\b)`, 'g');
  const m = re.exec(texte);
  if (!m) return null;
  const debut = (m.index ?? 0) + m[0].length;
  const suite = texte.slice(debut);
  const fin = /\s(?:[a-z]\d|[A-Z]|\d{1,2})\s+(?=BP\b|Sur |Dans |L[’'`]|Il |Une |Les? )/.exec(suite);
  return `${indice} ${suite.slice(0, fin ? fin.index : Math.min(suite.length, 900))}`.trim();
}

// ── Assemblage ────────────────────────────────────────────────────────────────

function citationDe(c: { troncon: Troncon; phrase: string }, doc: EntreeExtraction['document']): Citation {
  const url = doc.url && /^https:\/\//.test(doc.url) ? `${doc.url.split('#')[0]}#page=${c.troncon.page}` : null;
  return { document: doc.libelle, article: c.troncon.article, page: c.troncon.page, extrait: extrait(c.phrase), lien: url };
}

function conditionsDu(tr: Troncon[], doc: EntreeExtraction['document']): Condition[] {
  void doc;
  const out: Condition[] = [];
  const vus = new Set<string>();
  for (const t of tr) {
    for (const p of phrases(t.texte)) {
      const types: TypeCondition[] = [];
      if (RE_ALTERNATIVE.test(p)) types.push('alternative');
      if (RE_RENVOI.test(p)) types.push('renvoi');
      if (RE_GRAPHIQUE.test(p)) types.push('graphique');
      if (RE_OAP.test(p)) types.push('oap');
      if (RE_COMMUNE.test(p)) types.push('commune');
      if (/distance horizontale|alignement oppos[ée]/i.test(p)) types.push('formule');
      for (const ty of types) {
        const cle = `${ty}:${p.slice(0, 80)}`;
        if (vus.has(cle)) continue;
        vus.add(cle);
        out.push({ type: ty, texte: extrait(p, 280), page: t.page });
      }
    }
  }
  return out.slice(0, 12);
}

const QUALIFIANT_BLOQUANT: ReadonlySet<TypeCondition> = new Set(['renvoi', 'graphique', 'oap', 'commune']);

/** Valeur retenue PAR PRUDENCE parmi plusieurs (jamais présentée comme la règle) : la plus restrictive. */
export function plusRestrictive(cle: CleRegle, valeurs: readonly number[]): number | null {
  const v = valeurs.filter((x) => Number.isFinite(x));
  if (!v.length) return null;
  return DEF.get(cle)!.sens === 'max' ? Math.min(...v) : Math.max(...v);
}

export function extraireRegles(e: EntreeExtraction): ResultatExtraction {
  const zone = normaliserZone(e.zone);
  const nonResolues: NonResolue[] = [];
  // Tronçons : chapitre lu (articles) + fiches d'indices (PLUi), ces dernières réduites au segment de l'indice.
  let troncons = tronconsArticles(e.pages);
  const pagesIndices = new Set<number>();
  for (const ind of e.indices ?? []) {
    for (const n of ind.pages) {
      const p = e.pages.find((x) => x.page === n);
      if (!p) { nonResolues.push({ sujet: `Fiche d'indices « ${ind.famille} » (indice ${ind.indice})`, raison: `page ${n} non lue`, page: n, article: null, extrait: null }); continue; }
      pagesIndices.add(n);
      const seg = segmentIndice(plat(p.texte), ind.indice);
      if (seg) troncons.push({ page: n, article: `Fiche d'indices — ${ind.famille}, indice ${ind.indice}`, theme: FAMILLE_THEME[ind.famille] ?? null, origine: 'fiche_indices', texte: seg });
    }
  }
  if (pagesIndices.size) troncons = troncons.filter((t) => t.origine === 'fiche_indices' || !pagesIndices.has(t.page));

  const candidats: Candidat[] = [];
  const nonReglementes = new Map<Theme, Troncon>();
  for (const t of troncons) {
    if (!t.theme) continue;
    candidats.push(...candidatsDuTroncon(t, t.theme));
    if (t.theme === 'emprise' && t.origine !== 'fiche_indices') { /* pleine terre parfois en emprise (nature en ville) : déjà traité */ }
    if (RE_NON_REGLEMENTE.test(t.texte.slice(0, 400))) nonReglementes.set(t.theme, t);
  }

  const regles: RegleExtraite[] = [];
  for (const def of DEFINITIONS_REGLES) {
    const cs = candidats.filter((c) => c.cle === def.cle);
    const trDuTheme = troncons.filter((t) => t.theme === def.theme);
    const nonRegl = nonReglementes.get(def.theme);
    if (!cs.length) {
      if (nonRegl && def.cle !== 'niveaux_max') {
        regles.push({
          cle: def.cle, libelle: def.libelle, unite: def.unite, valeur: null, mesure: null, statut: 'non_reglementee', formule: null,
          citation: citationDe({ troncon: nonRegl, phrase: (RE_NON_REGLEMENTE.exec(nonRegl.texte)?.[0] ?? nonRegl.texte).slice(0, 200) }, e.document),
          valeurs: [], autres_secteurs: [], conditions: conditionsDu([nonRegl], e.document), theme_origine: nonRegl.origine,
        });
      } else if (def.cle !== 'niveaux_max') {
        nonResolues.push({ sujet: def.libelle, raison: trDuTheme.length ? 'article lu, mais aucune valeur chiffrée reconnue : à lire dans le texte' : 'non trouvée dans les pages lues', page: trDuTheme[0]?.page ?? null, article: trDuTheme[0]?.article ?? null, extrait: trDuTheme[0] ? extrait(trDuTheme[0].texte, 200) : null });
      }
      continue;
    }
    const versValeur = (c: Candidat, secteur: string | null): Valeur => ({ valeur: c.valeur, mesure: c.mesure, secteur, bande: c.bande, citation: citationDe(c, e.document) });
    const principales = cs.filter((c) => !c.alternative);
    const alternatives = cs.filter((c) => c.alternative);
    const generales = principales.filter((c) => !c.secteurs.length);
    const duSecteur = zone ? principales.filter((c) => c.secteurs.includes(zone)) : [];
    const autres = principales.filter((c) => c.secteurs.length && !(zone && c.secteurs.includes(zone)));
    const applicables = duSecteur.length ? duSecteur : generales;
    const conditions = conditionsDu([...new Set(applicables.map((c) => c.troncon))], e.document);
    if (autres.length) conditions.push(...autres.slice(0, 4).map((c) => ({ type: 'secteur' as const, texte: `Valeur propre au secteur ${c.secteurs.join(', ')} : ${c.valeur} ${def.unite} — ${extrait(c.phrase, 160)}`, page: c.troncon.page })));
    const bandes = new Set(applicables.map((c) => c.bande).filter(Boolean));
    if (bandes.size > 1) conditions.push({ type: 'bande', texte: 'Valeurs différentes selon la bande (principale / secondaire) : la profondeur de bande se mesure depuis la voie.', page: applicables[0]?.troncon.page ?? null });
    const formules = [...new Set(applicables.map((c) => c.formule).filter((f): f is string => !!f))];
    const chiffrees = applicables.filter((c) => Number.isFinite(c.valeur));
    const distinctes = new Set(chiffrees.map((c) => `${c.valeur}|${c.mesure ?? ''}|${c.bande ?? ''}`));
    const principal = chiffrees[0] ?? applicables[0] ?? cs[0];
    for (const a of alternatives.slice(0, 3)) conditions.push({ type: 'alternative', texte: `Exception chiffrée : ${a.valeur} ${def.unite} — ${extrait(a.phrase, 200)}`, page: a.troncon.page });
    let statut: StatutRegle;
    let valeur: number | null;
    if (!applicables.length && !autres.length) {
      statut = 'a_verifier'; valeur = null;
      nonResolues.push({ sujet: def.libelle, raison: `seule une valeur d'exception est chiffrée (${[...new Set(alternatives.map((c) => c.valeur))].join(' ; ')} ${def.unite}) : la règle principale est à lire dans le texte`, page: cs[0].troncon.page, article: cs[0].troncon.article, extrait: extrait(cs[0].phrase, 200) });
    } else if (!applicables.length) {
      statut = 'a_verifier'; valeur = null;
      nonResolues.push({ sujet: def.libelle, raison: zone ? `valeurs citées seulement pour d'autres secteurs que ${e.zone}` : 'valeurs citées par secteur ; secteur de la parcelle inconnu', page: cs[0].troncon.page, article: cs[0].troncon.article, extrait: extrait(cs[0].phrase, 200) });
    } else if (distinctes.size > 1) {
      statut = bandes.size > 1 ? 'a_verifier' : 'ambigue'; valeur = null;
      nonResolues.push({ sujet: def.libelle, raison: bandes.size > 1 ? 'valeur selon la bande de constructibilité' : `plusieurs valeurs applicables (${[...new Set(chiffrees.map((c) => c.valeur))].join(' ; ')} ${def.unite}) selon la situation : à trancher sur le terrain`, page: principal.troncon.page, article: principal.troncon.article, extrait: extrait(principal.phrase, 200) });
    } else if (!chiffrees.length) {
      statut = 'a_verifier'; valeur = null;
      nonResolues.push({ sujet: def.libelle, raison: `formule citée sans minimum chiffré (${formules.join(' ; ')}) : à appliquer au projet`, page: principal.troncon.page, article: principal.troncon.article, extrait: extrait(principal.phrase, 200) });
    } else {
      valeur = chiffrees[0].valeur;
      // Seuls les renvois portés par la PHRASE de la valeur (ou par la fiche d'indices) la rendent « à vérifier » ;
      // ceux du reste de l'article restent listés en conditions (information).
      const locales = conditionsDu(applicables.map((c) => ({ ...c.troncon, texte: c.troncon.origine === 'fiche_indices' ? c.troncon.texte : c.phrase })), e.document);
      const bloquantes = locales.filter((c) => QUALIFIANT_BLOQUANT.has(c.type));
      statut = bloquantes.length ? 'a_verifier' : 'extraite';
      if (statut === 'a_verifier') {
        const motif = bloquantes.map((c) => ({ renvoi: 'renvoi à une autre disposition', graphique: 'renvoi au document graphique', oap: 'renvoi à une OAP', commune: 'disposition propre à une commune' } as Record<string, string>)[c.type]);
        nonResolues.push({ sujet: def.libelle, raison: [...new Set(motif)].join(', ') + ' : pièce non lue par Mimmoza', page: principal.troncon.page, article: principal.troncon.article, extrait: extrait(principal.phrase, 200) });
      }
    }
    if (conditions.some((c) => c.type === 'formule')) nonResolues.push({ sujet: `${def.libelle} — règle relative`, raison: 'règle relative à la voie ou à l’alignement opposé : dépend de la largeur de la voie, non calculée', page: principal.troncon.page, article: principal.troncon.article, extrait: conditions.find((c) => c.type === 'formule')!.texte });
    regles.push({
      cle: def.cle, libelle: def.libelle, unite: def.unite, valeur, mesure: valeur !== null ? principal.mesure : null, statut,
      formule: formules[0] ?? null, citation: citationDe(principal, e.document),
      valeurs: (applicables.length ? applicables : alternatives).map((c) => versValeur(c, duSecteur.includes(c) ? zone : null)),
      autres_secteurs: autres.map((c) => versValeur(c, c.secteurs.join(', '))),
      conditions: conditions.slice(0, 12), theme_origine: principal.troncon.origine,
    });
  }
  // Renvois graphiques et OAP hors des règles chiffrées : UN point non résolu par nature, avec les articles et pages.
  const renvois = new Map<string, { pages: Set<number>; articles: Set<string>; extrait: string; page: number }>();
  for (const t of troncons) for (const p of phrases(t.texte)) {
    const ty = RE_OAP.test(p) ? 'OAP' : RE_GRAPHIQUE.test(p) ? 'Document graphique' : null;
    if (!ty) continue;
    const r = renvois.get(ty) ?? { pages: new Set<number>(), articles: new Set<string>(), extrait: extrait(p, 200), page: t.page };
    r.pages.add(t.page); if (t.article) r.articles.add(t.article);
    renvois.set(ty, r);
  }
  for (const [ty, r] of renvois) {
    nonResolues.push({
      sujet: `${ty} cité par le règlement`,
      raison: `${ty === 'OAP' ? 'orientation d’aménagement et de programmation non lue : vérifier si la parcelle est dans son périmètre' : 'le règlement renvoie au plan : valeurs ou périmètres à lire sur le document graphique'} (${[...r.articles].slice(0, 6).join(', ') || 'article non repéré'} ; p. ${[...r.pages].sort((a, b) => a - b).join(', ')})`,
      page: r.page, article: [...r.articles][0] ?? null, extrait: r.extrait,
    });
  }
  // Une même règle peut être listée deux fois (ambiguë ET renvoi) : on garde la première.
  const dedoublonnees = nonResolues.filter((n, i) => nonResolues.findIndex((x) => x.sujet === n.sujet && x.raison === n.raison && x.article === n.article) === i);
  return { regles, non_resolues: dedoublonnees, pages_lues: [...new Set(e.pages.map((p) => p.page))].sort((a, b) => a - b) };
}
