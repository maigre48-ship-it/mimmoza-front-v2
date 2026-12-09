// src/spaces/copilot/document/documentModele.ts
// =============================================================================
// LOT D1 — Réponse en document (logique PURE, testée par documentModele.test.ts
// avec `node --test`).
//
// Une réponse longue de MimmozIA (analyse, étude, bilan) est relue comme un
// document professionnel :
//   - une CONCLUSION (texte avant le premier titre, ou section « Ce qu'il faut
//     retenir / En bref / Conclusion / Synthèse / Verdict ») ;
//   - des SECTIONS numérotées automatiquement (titres « ## … ») ;
//   - les RÉSERVES et les SOURCES regroupées en pied de document.
// Aucun mot n'est réécrit : on ne fait que découper le Markdown reçu. Fonctionne
// aussi pour les anciens messages déjà stockés (aucune balise serveur requise).
// =============================================================================

import { phrasesLisibles } from '../utils/lisibilite.ts';
import { neutraliserFormulationsBancaires } from '../../../../supabase/functions/_shared/conversation/formulations-bancaires.ts';

/** Section numérotée du document (Markdown brut, rendu ensuite par le rendu sûr du projet). */
export interface SectionDocument {
  titre: string;
  markdown: string;
}

export interface DocumentReponse {
  /** Libellé du type de document (« Analyse de parcelle », « Note d'analyse »…). */
  type: string;
  titre: string;
  /** Date lisible (« 9 novembre 2026 »), '' si inconnue. */
  date: string;
  /** Conclusion en Markdown ('' si aucune n'a pu être isolée). */
  conclusion: string;
  sections: SectionDocument[];
  reserves: string | null;
  sources: string | null;
}

/** Seuils : en dessous, la réponse reste un message de chat ordinaire. */
export const SEUIL_DOCUMENT_CARS = 1400;
export const SEUIL_DOCUMENT_TITRES_CARS = 700;

const TITRE_MD = /^(#{1,3})\s+(.+?)\s*#*\s*$/;
const RE_CONCLUSION = /^(ce qu['’]il faut retenir|en bref|en résumé|résumé|conclusion|synthèse|verdict|réponse|notre avis|recommandation)\b/i;
const RE_RESERVES = /^(réserves?|limites?|avertissements?|précautions?|points? de vigilance|à vérifier|mises? en garde)\b/i;
const RE_SOURCES = /^(sources?|références?|données utilisées)\b/i;

/** Blocs techniques jamais visibles comme du texte (puces cliquables, brouillon Studio). */
function sansBlocsTechniques(texte: string): string {
  return texte
    .replace(/```mimmoza-choix[\s\S]*?(```|$)/g, '')
    .replace(/```(?:jarvis|mimmoza-brief|mimmoza-jarvis)[\s\S]*?(```|$)/g, '')
    .trim();
}

// ── CHAT-QUALITE-1 : brouillon du modèle écrit AVANT ses appels d'outils ─────────────────────────────────────────
// Constat de production (04/12) : la « Conclusion » du document commençait par la phrase d'annonce écrite avant les
// appels d'outils, collée à la réponse finale : « …puis j'interroge les risques en parallèle.Voici l'analyse… ».
// Le serveur sépare désormais les tours par un paragraphe ; les messages déjà enregistrés restent collés. Le document
// ne garde que la réponse finale : en tête du texte (avant le premier titre), chaque segment dont la DERNIÈRE phrase
// annonce une action du modèle (« je vais récupérer… », « je l'interroge directement ») est retiré, tant qu'il reste
// une réponse après. Un segment = un paragraphe, une ligne, ou un morceau séparé par une jonction collée « .Voici ».
// Rien n'est retiré au-delà du premier segment qui n'est pas une annonce, ni dans les sections.

/** Phrase d'annonce d'une action du modèle (première personne : « je vais », « je commence par », « je l'interroge »…). */
const RE_ANNONCE_ACTION = new RegExp(
  '(?:^|[^\\p{L}])(?:je|j[\'’])\\s*(?:(?:l[\'’]|les\\s+|la\\s+|le\\s+|leur\\s+|lui\\s+)?(?:vais|commence|lance|relance|r[ée]cup[èe]re|interroge|consulte|regarde|v[ée]rifie|cherche|recherche|' +
    'calcule|analyse|r[ée]sous|pr[ée]pare|rassemble|collecte|essaie|tente|lirai|appelle|mobilise|' +
    'croise|contr[ôo]le|r[ée]cup[ée]rerai|interrogerai|consulterai|lancerai|attends|' +
    // CHAT-FIABILITE-2 (07/12) : « Je complète avec le détail des PPR… », « je dois d'abord résoudre l'adresse… ».
    'compl[èe]te|poursuis|encha[îi]ne|dois\\s+d[\'’]abord)(?![\\p{L}]))' +
    '|(?:^|[^\\p{L}])(?:laissez-moi|commençons|voyons\\s+(?:d[\'’]abord|ce\\s+que))',
  'iu',
);
/** Jonction collée entre deux tours du modèle : ponctuation finale immédiatement suivie d'une majuscule. */
// BANQUE-DECLENCHEMENT-1 : aussi un titre collé (« …l'analyse de marché.## Périmètre de l'étude ») ; avant, la ligne entière
// (annonce + titre) était retirée et le titre perdu.
const RE_JONCTION_COLLEE = /(?<=[.!?…:])(?=[A-ZÀÂÄÉÈÊËÎÏÔÖÙÛÜÇ][a-zàâäéèêëîïôöùûüç]|#{1,3}\s)/u;
const LONGUEUR_MAX_ANNONCE = 700;

function derniereLignePhrase(segment: string): string {
  const phrases = segment.trim().split(/(?<=[.!?…])\s+/).filter((p) => p.trim());
  return phrases[phrases.length - 1] ?? '';
}

/** Vrai si le segment est une annonce d'action du modèle (et rien d'autre de structurant : ni titre, ni liste, ni tableau). */
export function estAnnonceAction(segment: string): boolean {
  const t = segment.trim();
  if (!t || t.length > LONGUEUR_MAX_ANNONCE) return false;
  if (/^\s*(?:#|[-*•]\s|\d{1,2}[.)]\s|\|)/m.test(t)) return false;
  const derniere = derniereLignePhrase(t);
  // « Je détaille ci-dessous… », « je vérifie ci-après… » : annonce du contenu de la RÉPONSE, pas d'un appel d'outil.
  if (/ci-dessous|ci-apr[èe]s|ci-contre|suivante?s?\s*:|\bdans\s+(?:ce|cette)\s+(?:document|note|analyse|r[ée]ponse)/i.test(derniere)) return false;
  return RE_ANNONCE_ACTION.test(derniere);
}

/**
 * Retire du début de la réponse le brouillon écrit par le modèle avant ses appels d'outils (voir plus haut).
 * Le texte rendu commence par la réponse finale ; s'il n'y a rien d'autre que des annonces, le texte est rendu tel quel.
 */
export function sansBrouillonOutils(md: string): string {
  let reste = md.replace(/^\s+/, '');
  for (let garde = 0; garde < 8; garde++) {
    // Premier segment : jusqu'à une ligne vide, un retour à la ligne ou une jonction collée « .Voici ».
    const fin = /\n/.exec(reste);
    const ligne = fin ? reste.slice(0, fin.index) : reste;
    const jonction = RE_JONCTION_COLLEE.exec(ligne);
    const coupe = jonction ? jonction.index : ligne.length;
    const segment = reste.slice(0, coupe);
    const suite = reste.slice(coupe).replace(/^\s+/, '');
    if (!suite || /^#/.test(segment.trim()) || !estAnnonceAction(segment)) break;
    reste = suite;
  }
  return reste;
}

/** Texte visible approximatif (pour mesurer la longueur), sans blocs de code ni balises Markdown. */
function texteVisible(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[#*_`>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function nbTitres(md: string): number {
  return md.split(/\r?\n/).filter((l) => /^#{2,3}\s+\S/.test(l.trim())).length;
}

/**
 * Vrai si la réponse mérite d'être présentée comme un document : longue
 * (≥ 1 400 caractères visibles), ou structurée (≥ 2 sous-titres et ≥ 700 caractères).
 */
export function estReponseDocument(texte: string | null | undefined): boolean {
  const md = sansBlocsTechniques(texte ?? '');
  if (!md) return false;
  const n = texteVisible(md).length;
  if (n >= SEUIL_DOCUMENT_CARS) return true;
  return n >= SEUIL_DOCUMENT_TITRES_CARS && nbTitres(md) >= 2;
}

/** « 1. Urbanisme », « **2) Marché** », « A — Bilan » → « Urbanisme », « Marché », « Bilan ». */
export function nettoyerTitre(titre: string): string {
  return titre
    .replace(/^\*\*(.*)\*\*$/, '$1')
    .replace(/^(?:\d{1,2}|[A-Z]|[IVX]{1,4})\s*[.)—–-]\s+/, '')
    .replace(/[:：]\s*$/, '')
    .trim();
}

interface Bloc { titre: string | null; niveau: number; lignes: string[] }

function decouperBlocs(md: string): Bloc[] {
  const blocs: Bloc[] = [{ titre: null, niveau: 0, lignes: [] }];
  let dansCode = false;
  for (const ligne of md.split(/\r?\n/)) {
    if (/^\s*```/.test(ligne)) dansCode = !dansCode;
    const t = dansCode ? null : TITRE_MD.exec(ligne.trim());
    if (t) blocs.push({ titre: nettoyerTitre(t[2]), niveau: t[1].length, lignes: [] });
    else blocs[blocs.length - 1].lignes.push(ligne);
  }
  return blocs;
}

const contenu = (b: Bloc) => b.lignes.join('\n').trim();

/** Type de document déduit de la question et du texte (libellé seulement, aucun effet métier). */
const TYPES: [RegExp, string][] = [
  [/bilan (promoteur|financier|d['’]opération)|marge promoteur|charge foncière/, 'Bilan d’opération'],
  [/parcelle|terrain|\bplu\b|constructib|cadastr/, 'Analyse de parcelle'],
  [/travaux|rénovation|renovation|chiffrage/, 'Estimation de travaux'],
  [/rendement|investiss|locatif|loyer/, 'Analyse d’investissement'],
  [/march[ée]|prix au m|\bdvf\b|comparables/, 'Étude de marché'],
];

/** Type de document : la QUESTION décide d'abord ; le début du texte seulement si la question ne dit rien. */
export function typeDocument(question: string | null | undefined, texte: string): string {
  for (const source of [(question ?? '').toLowerCase(), texte.slice(0, 600).toLowerCase()]) {
    const trouve = TYPES.find(([re]) => re.test(source));
    if (trouve) return trouve[1];
  }
  return 'Note d’analyse';
}

/** Titre du document : 1er titre de niveau 1 s'il existe, sinon la question raccourcie. */
export function titreDocument(question: string | null | undefined, blocs: { titre: string | null; niveau: number }[], type: string): string {
  const h1 = blocs.find((b) => b.niveau === 1 && b.titre);
  if (h1?.titre) return h1.titre;
  const q = (question ?? '').replace(/\s+/g, ' ').trim();
  if (!q) return type;
  const court = q.length > 110 ? `${q.slice(0, 107).replace(/\s+\S*$/, '')}…` : q;
  return court.charAt(0).toUpperCase() + court.slice(1);
}

export function dateLongue(iso: string | null | undefined): string {
  const t = iso ? Date.parse(iso) : NaN;
  if (!Number.isFinite(t)) return '';
  return new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' });
}

// ── BANQUE-DECLENCHEMENT-1 (09/12) : la « Conclusion » du document n'est jamais une annonce de travail ─────────────
// Constat de production (09/12, « Prépare-moi un dossier banque pour… ») : la « Conclusion » en tête du document
// montrait « Je commence par résoudre l'adresse en parcelle cadastrale, puis j'enchaîne avec… ». sansBrouillonOutils
// ne retire l'annonce que dans les premiers segments du texte et s'arrête au premier segment qui n'en est pas une
// (« Parcelle trouvée. Je passe à l'étude… », « Je lance les analyses suivantes : … », annonce suivie d'une
// présentation dans la même ligne…). Règle ajoutée, sur la conclusion elle-même : ses paragraphes de tête qui sont des
// annonces sont retirés, puis ses phrases de tête qui en sont ; s'il ne reste rien, la conclusion est prise dans
// « Ce qu'il faut retenir » (même règle que la bulle, resumeChat), sinon elle reste vide (aucun encadré).
const RE_RETENIR = /^ce\s+qu['’]il\s+faut\s+retenir\b/i;
const RE_ANNONCE_LARGE = /(?:^|[^\p{L}])(?:je|j['’])\s*(?:passe|m['’]occupe|continue|encha[îi]ne|r[ée]sous|lance|commence|vais|r[ée]cup[èe]re|interroge|consulte|compl[èe]te|poursuis)(?![\p{L}])[^.!?…]*(?:[.!?…]|$)/iu;

/** Phrase de tête d'une conclusion qui n'est qu'une annonce de travail (première personne, aucun chiffre ni résultat). */
function phraseAnnonce(phrase: string): boolean {
  const p = phrase.trim();
  if (!p || /\*\*|\d/.test(p)) return estAnnonceAction(p);
  return estAnnonceAction(p) || (RE_ANNONCE_LARGE.test(p) && /^(?:je|j['’]|puis|ensuite|d['’]abord|maintenant|pour (?:cela|commencer))/i.test(p));
}

/**
 * Paragraphe d'annonce : reconnu par estAnnonceAction, ou fait seulement de phrases d'annonce, ou court, sans chiffre ni
 * gras ni tableau, et terminé par une annonce (« Parcelle trouvée. Je passe maintenant à l'étude de marché. »).
 */
function paragrapheAnnonce(p: string): boolean {
  if (/^\s*(?:[-*•]\s|\d{1,2}[.)]\s|\||>|#)/.test(p)) return false;
  const phrases = p.split(/(?<=[.!?…])\s+/).filter((x) => x.trim());
  if (estAnnonceAction(p) || phrases.every((ph) => phraseAnnonce(ph))) return true;
  return p.length <= 400 && !/\d|\*\*|\|/.test(p) && phraseAnnonce(phrases[phrases.length - 1] ?? '');
}

/** Conclusion sans ses annonces de travail de tête (paragraphes, puis phrases) ; '' s'il ne reste rien. */
export function conclusionSansAnnonce(md: string): string {
  const paras = md.split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean);
  while (paras.length && paragrapheAnnonce(paras[0])) paras.shift();
  if (!paras.length) return '';
  // Phrases de tête du premier paragraphe (sauf liste, tableau, citation ou titre : contenu structuré, gardé tel quel).
  if (!/^\s*(?:[-*•]\s|\d{1,2}[.)]\s|\||>|#)/.test(paras[0])) {
    const phrases = paras[0].split(/(?<=[.!?…])\s+/);
    let k = 0;
    while (k < phrases.length - 1 && phraseAnnonce(phrases[k])) k++;
    if (k > 0) paras[0] = phrases.slice(k).join(' ');
  }
  return paras.join('\n\n');
}

/** Découpe une réponse Markdown en document. Mots inchangés ; seuls les titres sont nettoyés de leur numéro. */
export function construireDocumentReponse(params: {
  texte: string;
  question?: string | null;
  createdAt?: string | null;
}): DocumentReponse {
  // CHAT-QUALITE-1 : réponse finale seule (sans le brouillon d'avant-outils), formulations neutres pour une banque.
  const md = neutraliserFormulationsBancaires(sansBrouillonOutils(sansBlocsTechniques(params.texte)));
  const blocs = decouperBlocs(md);
  const type = typeDocument(params.question, md);
  const titre = titreDocument(params.question, blocs, type);

  // BANQUE-DECLENCHEMENT-1 : la « Conclusion » n'est jamais une annonce de travail (voir conclusionSansAnnonce).
  let conclusion = conclusionSansAnnonce(contenu(blocs[0]));
  const sections: SectionDocument[] = [];
  const reserves: string[] = [];
  const sources: string[] = [];
  // Sans conclusion en tête : « Ce qu'il faut retenir » d'abord (même règle que la bulle, resumeChat), sinon la première
  // section de conclusion (« Conclusion », « Synthèse », « Verdict »…), comme avant.
  const retenir = conclusion ? -1 : blocs.findIndex((b, i) => i > 0 && RE_RETENIR.test(b.titre ?? '') && conclusionSansAnnonce(contenu(b)));

  for (const [i, b] of blocs.entries()) {
    if (i === 0) continue;
    const c = contenu(b);
    const t = b.titre ?? '';
    if (b.niveau === 1 && t === titre) { if (c) conclusion = conclusion ? `${conclusion}\n\n${c}` : conclusionSansAnnonce(c); continue; }
    if (RE_RESERVES.test(t)) { if (c) reserves.push(c); continue; }
    if (RE_SOURCES.test(t)) { if (c) sources.push(c); continue; }
    if (i === retenir) { conclusion = conclusionSansAnnonce(c); continue; }
    if (!conclusion && retenir < 0 && RE_CONCLUSION.test(t) && conclusionSansAnnonce(c)) { conclusion = conclusionSansAnnonce(c); continue; }
    // Un sous-titre de niveau 3 sous une section reste DANS la section (pas de renumérotation).
    if (b.niveau === 3 && sections.length) {
      sections[sections.length - 1].markdown += `\n\n### ${t}\n${c}`;
      continue;
    }
    if (!c && !t) continue;
    sections.push({ titre: t || 'Détail', markdown: c });
  }

  return {
    type,
    titre,
    date: dateLongue(params.createdAt),
    conclusion,
    sections: sections.filter((s) => s.markdown.trim() || s.titre),
    reserves: reserves.length ? reserves.join('\n\n') : null,
    sources: sources.length ? sources.join('\n\n') : null,
  };
}

/** Longueur maximale du résumé affiché dans le chat. */
export const RESUME_CHAT_MAX_CARS = 360;

/**
 * Résumé affiché dans le fil du chat : les 1 à 3 premières phrases de la
 * conclusion (ou de la 1re section), sans dépasser ~360 caractères.
 * Le Markdown inline (gras) est conservé ; les listes sont aplaties.
 */
/**
 * CHAT-FIABILITE-2 (07/12) : paragraphe qui ne fait que PRÉSENTER la réponse (« Voici l'analyse complète des risques
 * pour… ») ou annoncer un travail : la bulle affichait cela à la place de l'essentiel.
 */
const RE_PRESENTATION = /^\s*(?:>\s*)?voici\s+(?:l['’]|la\s+|le\s+|les\s+|une?\s+|votre\s+|mon\s+|ma\s+)?\s*(?:analyse|[ée]tude|synth[èe]se|note|rapport|dossier|point|bilan|r[ée]ponse|d[ée]tail|[ée]valuation)/iu;
/** « Voici l'analyse … [source : …]. » présente ; « Voici votre dossier banque : le financement … » répond déjà (contenu après « : »). */
const estPresentation = (p: string) => {
  const t = p.replace(/\*\*/g, '');
  if (estAnnonceAction(p)) return true;
  if (!RE_PRESENTATION.test(t)) return false;
  const premiere = t.replace(/\[[^\]]*\]|\([^)]*\)/g, '').split(/(?<=[.!?…])\s+/)[0] ?? '';
  return !premiere.includes(':');
};
const estParagrapheResume = (p: string) => !!p.trim() && !/^\s*(?:\||---|```|>)/.test(p);
/** Section qui porte l'essentiel (« Ce qu'il faut retenir », « En bref », « Synthèse »…). */
const RE_ESSENTIEL = /ce\s+qu['’]il\s+faut\s+retenir|l['’]essentiel|en\s+bref|en\s+r[ée]sum[ée]|synth[èe]se|verdict|conclusion/i;

export function resumeChat(doc: DocumentReponse): string {
  const paragraphes = (t: string) => t.split(/\n\s*\n/).filter(estParagrapheResume);
  const conclusion = paragraphes(doc.conclusion);
  // La conclusion garde la priorité quand elle commence par du contenu ; sinon la section de l'essentiel, puis le premier
  // paragraphe de contenu de la conclusion, puis la première section (comportement d'avant).
  const essentiel = doc.sections.find((s) => RE_ESSENTIEL.test(s.titre));
  const premierBloc = (conclusion[0] && !estPresentation(conclusion[0]) ? conclusion[0] : null)
    ?? (essentiel ? paragraphes(essentiel.markdown)[0] : null)
    ?? conclusion.find((p) => !estPresentation(p))
    ?? paragraphes(doc.sections[0]?.markdown ?? '')[0]
    ?? conclusion[0]
    ?? '';
  const aplati = premierBloc.split(/\r?\n/).map((l) => l.replace(/^\s*(?:[-*•]|\d{1,2}\.)\s+/, '').trim()).filter(Boolean).join(' ');
  let out = '';
  for (const ph of phrasesLisibles(aplati).slice(0, 3)) {
    const suivant = out ? `${out} ${ph}` : ph;
    if (suivant.length > RESUME_CHAT_MAX_CARS && out) break;
    out = suivant;
  }
  if (out.length > RESUME_CHAT_MAX_CARS) out = `${out.slice(0, RESUME_CHAT_MAX_CARS - 1).replace(/\s+\S*$/, '')}…`;
  return out;
}

/**
 * Titre d'un objectif de mission : la phrase d'annonce finale (« La mission doit : »,
 * « Points à traiter : ») est retirée ; un « : » final seul est ôté. Mots inchangés sinon.
 */
export function titreObjectif(titre: string | null | undefined): string {
  const t = (titre ?? '').replace(/\s+/g, ' ').trim();
  if (!t.endsWith(':')) return t;
  const phrases = phrasesLisibles(t);
  if (phrases.length > 1) return phrases.slice(0, -1).join(' ').trim();
  return t.replace(/\s*:\s*$/, '').trim();
}

/** Points d'un objectif de mission (Markdown « - … » / « 1. … ») → textes, un par point. */
export function pointsListe(detail: string | null | undefined): string[] {
  if (!detail) return [];
  return detail.split(/\r?\n/)
    .map((l) => /^\s*(?:[-*•]|\d{1,2}[.)])\s+(.*)$/.exec(l)?.[1]?.trim() ?? '')
    .filter(Boolean);
}
