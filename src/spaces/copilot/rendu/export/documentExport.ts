// src/spaces/copilot/rendu/export/documentExport.ts
// =============================================================================
// DOSSIER-BANQUE-1 — Modèle GÉNÉRIQUE d'un document exporté (PDF, Word) : titre, sections, paragraphes, puces, tableaux,
// encadrés, emplacements de visuels. Les assembleurs PURS (dossierBanque.ts, brochure.ts) produisent ce modèle ; les
// rendus (documentExportPdf.ts, documentExportWord.ts) le mettent en page avec la mécanique et la charte de l'étude de
// marché (MARCHE-1 : jsPDF + jspdf-autotable, docx). Module PUR (testé par node --test).
// Règles de texte communes : une donnée absente s'écrit « non renseignée », jamais remplacée ; aucune source n'expose
// un nom de fichier ou d'outil interne (sourceLisible) ; le mot « conforme » n'est jamais écrit (sansConforme).
// =============================================================================
import type { RefMedia } from '../../../../../supabase/functions/_shared/conversation/blocs.ts';
import { dateFr, grouper } from './etudeMarcheDocument.ts';
import type { CouvertureDocument } from './couverture.ts';

export { dateFr, grouper };

export type ElementDocument =
  | { readonly type: 'paragraphe'; readonly texte: string; readonly ton?: 'normal' | 'discret' | 'italique' | 'fort' }
  | { readonly type: 'puces'; readonly items: readonly string[]; readonly discret?: boolean }
  | {
    readonly type: 'tableau'; readonly titre?: string; readonly tete: readonly string[]; readonly lignes: readonly (readonly string[])[]; readonly derniereLigneTotal?: boolean;
    /** BANQUE-FICHE-1 : feu de chaque ligne (couleur de la cellule `colonneFeu`, pastille en PDF) ; absent = rendu inchangé. */
    readonly feux?: readonly (Feu | null)[]; readonly colonneFeu?: number;
  }
  | { readonly type: 'encadre'; readonly ton: 'alerte' | 'info'; readonly lignes: readonly string[] }
  /** Visuel du projet : `media` présent = fichier réel du projet (résolu à l'export) ; absent = emplacement prévu. */
  | { readonly type: 'visuel'; readonly id: string; readonly legende: string; readonly media: RefMedia | null };

export interface SectionDocument { readonly titre: string; readonly elements: readonly ElementDocument[] }

/** BANQUE-FICHE-1 : feu d'une ligne de tableau — favorable (vert), vigilance (orange), neutre (gris : non renseigné, déclaré, sans seuil). */
export type Feu = 'favorable' | 'vigilance' | 'neutre';

export interface DocumentExport {
  /** « Dossier de financement » ou « Brochure commerciale » (propriétés du fichier). */
  readonly sujet: string;
  readonly titre: string;
  readonly sousTitre: string;
  /** Lignes affichées sous le titre (statut, avertissements majeurs). */
  readonly bandeau: readonly string[];
  readonly sections: readonly SectionDocument[];
  /** Données manquantes signalées (aussi présentes dans une section du document). */
  readonly manques: readonly string[];
  readonly mention: string;
  readonly nomFichier: string;
  /** COUVERTURE-1 : page de couverture (dossier de financement) ; absente = pas de couverture. */
  readonly couverture?: CouvertureDocument;
  /**
   * BANQUE-FORME-1 : légende facultative, rendue EN TÊTE du document (après le titre, avant la 1re section) en PDF et
   * en Word. Sert à expliquer les marques et sources courtes avant leur premier emploi (« [H] », « calcul Mimmoza »).
   * Absente = rendu inchangé.
   */
  readonly legende?: LegendeDocument;
  /**
   * BANQUE-FICHE-1 : fiche de synthèse NON numérotée, rendue sur sa propre page juste après la couverture (avant le titre
   * du document et la section 1), en PDF et en Word. Absente = rendu inchangé. Hors `sections` (le dossier garde ses 12
   * sections numérotées) et hors `textesDuDocument` (voir `textesDuDocumentComplet`).
   */
  readonly fiche?: SectionDocument;
  /** BANQUE-FICHE-1 : sommaire court (titres des sections et annexes, sans numéro de page), rendu après la légende. */
  readonly sommaire?: readonly string[];
  /**
   * FICHE-DOCUMENT-1 : bandeau répété en EN-TÊTE et en PIED de chaque page (PDF et Word), à la place de « MIMMOZA » en
   * tête et du titre en pied (« Mimmoza · Fiche de relecture · À valider par un professionnel »). Absent = rendu inchangé.
   */
  readonly entetePied?: string;
  /**
   * BANQUE-REPRISE-1 : rendu « recette banque » (BANQUE-RECETTE-1) — pluriels « (s) » accordés, apostrophes
   * typographiques, tableaux du PDF jamais coupés au milieu d'une ligne et petits tableaux gardés entiers, encadrés
   * découpés à la taille de leur texte. Posé par le dossier banque SEULEMENT ; absent = rendu de main inchangé
   * (brochure, dossier complet hors banque, fiche de relecture).
   */
  readonly typographieRecette?: boolean;
}

/** BANQUE-FORME-1 : légende de lecture (titre court + une ligne par marque ou source abrégée). */
export interface LegendeDocument { readonly titre: string; readonly lignes: readonly string[] }

/** Image résolue par l'exporteur du navigateur (jamais par les modules purs). */
export interface ImageResolue { readonly dataUrl: string; readonly format: 'JPEG' | 'PNG'; readonly largeur: number; readonly hauteur: number; readonly octets?: Uint8Array }

/** Forme historique (féminin singulier), gardée pour compatibilité. Pour accorder, utiliser `nonRenseigne()`. */
export const NON_RENSEIGNE = 'non renseignée';

/**
 * BANQUE-FORME-1 — « non renseigné » accordé au nom qu'il qualifie. Pure.
 *   nonRenseigne()          → « non renseignée »  (défaut = NON_RENSEIGNE, compatibilité)
 *   nonRenseigne('m')       → « non renseigné »   (Chiffre d'affaires, Coût total, Résultat, Nombre de logements…)
 *   nonRenseigne('f')       → « non renseignée »  (Commune, Parcelle, Zone, Surface, Marge…)
 *   nonRenseigne('m', 'p')  → « non renseignés »  (Fonds propres, Risques…)
 *   nonRenseigne('f', 'p')  → « non renseignées » (Typologies, Règles…)
 */
export function nonRenseigne(genre: 'm' | 'f' = 'f', nombre: 's' | 'p' = 's'): string {
  return `non renseigné${genre === 'f' ? 'e' : ''}${nombre === 'p' ? 's' : ''}`;
}
export const NON_RENSEIGNE_M = nonRenseigne('m');
export const NON_RENSEIGNE_F = nonRenseigne('f');
export const NON_RENSEIGNES_M = nonRenseigne('m', 'p');
export const NON_RENSEIGNEES_F = nonRenseigne('f', 'p');
/** Vrai pour toute forme accordée de « non renseigné » (remplace les comparaisons `=== NON_RENSEIGNE`). Pure. */
export const estNonRenseigne = (v: string | null | undefined): boolean => typeof v === 'string' && /^non renseign[ée]e?s?$/.test(v.trim());

/**
 * Genre et nombre du PREMIER nom d'un libellé de tableau (« Chiffre d’affaires TTC » → masculin singulier), lus dans
 * un lexique fermé des libellés du dossier. Mot inconnu → féminin singulier (forme historique, rien n'est deviné). Pure.
 */
const GENRES: Readonly<Record<string, readonly ['m' | 'f', 's' | 'p']>> = {
  chiffre: ['m', 's'], cout: ['m', 's'], resultat: ['m', 's'], nombre: ['m', 's'], prix: ['m', 's'], document: ['m', 's'],
  programme: ['m', 's'], ratio: ['m', 's'], taux: ['m', 's'], bilan: ['m', 's'], planning: ['m', 's'], seuil: ['m', 's'],
  montant: ['m', 's'], calendrier: ['m', 's'], foncier: ['m', 's'], terrain: ['m', 's'], permis: ['m', 's'], apport: ['m', 's'],
  ecart: ['m', 's'], niveaux: ['m', 'p'], // BANQUE-RACCORD-1 : libellés « Écart prix de sortie / marché », « Niveaux »
  besoin: ['m', 's'], credit: ['m', 's'], ventes: ['f', 'p'], preventes: ['f', 'p'], // BANQUE-RACCORD-1 : plan de financement (autorisation du 08/12, 18 h 20)
  fonds: ['m', 'p'], risques: ['m', 'p'], postes: ['m', 'p'], frais: ['m', 'p'], honoraires: ['m', 'p'],
  commune: ['f', 's'], parcelle: ['f', 's'], zone: ['f', 's'], surface: ['f', 's'], marge: ['f', 's'], hauteur: ['f', 's'],
  emprise: ['f', 's'], reference: ['f', 's'], adresse: ['f', 's'], date: ['f', 's'], duree: ['f', 's'], synthese: ['f', 's'],
  etude: ['f', 's'], garantie: ['f', 's'], autorisation: ['f', 's'], maitrise: ['f', 's'], tresorerie: ['f', 's'],
  typologies: ['f', 'p'], regles: ['f', 'p'], hypotheses: ['f', 'p'], sensibilites: ['f', 'p'], references: ['f', 'p'],
};
export function nonRenseignePour(libelle: string): string {
  const mot = libelle.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().match(/[a-z]+/)?.[0] ?? '';
  const g = GENRES[mot];
  return g ? nonRenseigne(g[0], g[1]) : NON_RENSEIGNE;
}
export const eur = (n: number | null | undefined): string => (typeof n === 'number' && Number.isFinite(n) ? `${grouper(n)} €` : NON_RENSEIGNE);
export const m2 = (n: number | null | undefined, decimales = 0): string => (typeof n === 'number' && Number.isFinite(n) ? `${grouper(n, Number.isInteger(n) ? 0 : decimales || 1)} m²` : NON_RENSEIGNE);
export const pct = (n: number | null | undefined): string => (typeof n === 'number' && Number.isFinite(n) ? `${grouper(n, Number.isInteger(n) ? 0 : 1)} %` : NON_RENSEIGNE);
export const nombre = (n: number | null | undefined): string => (typeof n === 'number' && Number.isFinite(n) ? grouper(n, Number.isInteger(n) ? 0 : 2) : NON_RENSEIGNE);

/** BANQUE-FORME-1 : source courte des montants calculés par le moteur de bilan (expliquée dans la légende). */
export const SOURCE_CALCUL_MIMMOZA = 'calcul Mimmoza';
const RE_MOTEUR_BILAN = /(?:Bilan promoteur\s*[—–-]\s*)?moteur de bilan Mimmoza(?:\s*,\s*(?:calcul du \d{2}\/\d{2}\/\d{4}|date du calcul non précisée))?|Bilan Mimmoza \(moteur de bilan\)(?:\s*,\s*\d{2}\/\d{2}\/\d{4})?/g;

/**
 * Source lisible par un tiers (banque, acquéreur) : retire les noms de fichiers, de constantes et d'outils internes,
 * garde la référence réglementaire et la marque [H]. « défaut du moteur (…) » → « valeur par défaut du bilan Mimmoza ».
 */
export function sourceLisible(brut: string | null | undefined): string {
  if (!brut || !brut.trim()) return 'source non précisée';
  // BANQUE-DECISIONS-1 : date de publication ISO (source SDES / ECLN : « publié le 2026-11-24 ») → « publié le 24/11/2026 ».
  let s = brut.trim().replace(/\bpublié le (\d{4})-(\d{2})-(\d{2})\b/g, 'publié le $3/$2/$1');
  const h = /^\[H\]\s*/.test(s);
  s = s.replace(/^\[H\]\s*/, '');
  let parDefaut = false;
  // BANQUE-FORME-1 : « Bilan promoteur — moteur de bilan Mimmoza, calcul du 02/12/2026 » (répété dans la colonne Source)
  // → source courte et constante « calcul Mimmoza » ; la date du calcul est donnée une fois, dans la légende.
  s = s.replace(RE_MOTEUR_BILAN, SOURCE_CALCUL_MIMMOZA);
  const avant = s;
  // « défaut du moteur (Page.tsx, CONSTANTE cle (note (imbriquée))) » : la parenthèse entière.
  s = s.replace(/d[ée]faut du moteur\s*\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\)/gi, () => { parDefaut = true; return ''; });
  s = s.replace(/d[ée]faut du moteur/gi, () => { parDefaut = true; return ''; });
  s = s.replace(/[;,]?\s*même valeur dans le front[^;]*/gi, '');
  s = s.replace(/\bcahier BILAN-\d+\b/g, 'cahier des charges du bilan');
  s = s.replace(/,?\s*d[ée]cision D\d+[^;,)]*/g, '');
  s = s.replace(/,?\s*int[ée]gration \d+/g, '');
  // Chemins et fichiers (src/…/x.ts, Page.tsx), constantes (DEFAULT_ASSUMPTIONS), identifiants snake_case ou de fonction.
  s = s.replace(/[\w./-]*\.(?:tsx?|mjs|cjs|js|json|md)\b(?:\s+[A-Z][A-Z0-9_]{3,}\b)?(?:\s+[a-z][A-Za-z0-9]+(?=[\s);,]|$))?/g, () => { parDefaut = true; return ''; });
  s = s.replace(/\b[A-Z][A-Z0-9]*_[A-Z0-9_]+\b/g, '');
  s = s.replace(/\b[a-z]+(?:_[a-z0-9]+)+\b/g, '');
  s = s.replace(/\b[a-z]+(?:-[a-z0-9]+)*-v\d+(?:\.\d+)*\b/g, '');
  s = s.replace(/\bAlb[ée]\b(?:\s*,)?/g, '');
  // Nettoyage de ponctuation, seulement là où un élément a été retiré (un texte intact est rendu tel quel).
  if (s !== avant) {
    for (let i = 0; i < 4; i++) {
      s = s.replace(/\(\s*[,;:]?\s*\)/g, '').replace(/\(\s*[,;]\s*/g, '(').replace(/\s*[,;]\s*\)/g, ')').replace(/\s+([,)])/g, '$1')
        .replace(/([,;:])(?:\s*[,;:])+/g, '$1').replace(/^[\s,;:—–-]+|[\s,;:—–-]+$/g, '').replace(/\s{2,}/g, ' ');
    }
    s = s.replace(/^\((.*)\)$/, '$1').trim();
  }
  const base = parDefaut ? `valeur par défaut du bilan Mimmoza${s ? ` — ${s}` : ''}` : (s || 'source non précisée');
  return sansConforme(`${h ? '[H] ' : ''}${base}`);
}

/** Le document ne qualifie jamais un projet de « conforme » : le mot est remplacé (« avis conforme » → « accord »). */
export function sansConforme(t: string): string {
  return t.replace(/\bavis conformes?\b/gi, 'accord').replace(/\bnon[- ]conformes?\b/gi, 'à vérifier').replace(/\bconformes?\b/gi, 'à vérifier');
}

/**
 * BANQUE-DECISIONS-1 (À VALIDER PAR ALBÉ) — au RENDU du dossier banque et du classeur, « purge des recours » devient
 * « délais de recours » (« Durée de purge des recours » → « Durée des délais de recours ») : le dossier ne parle jamais de
 * purge, notion que seule une attestation de non-recours établit. Les clés et libellés internes du moteur
 * (dureePurgeMois, defauts.ts) ne changent pas. Pure, idempotente.
 */
/** BANQUE-REPRISE-1 — décision « délais de recours » (À VALIDER PAR ALBÉ) : allumée par son propre commit ; faux = libellés d'avant. */
export const DECISION_LIBELLE_RECOURS: boolean = false;

export function libelleRecours(t: string): string {
  if (!DECISION_LIBELLE_RECOURS) return t;
  return t.replace(/\b([Dd])urée de purge des recours\b/g, '$1urée des délais de recours')
    .replace(/\bPurge des recours\b/g, 'Délais de recours').replace(/\bpurge des recours\b/g, 'délais de recours');
}

/** Tous les textes d'un document (contrôles des tests, recherche). */
export function textesDuDocument(d: DocumentExport): string[] {
  const t: string[] = [d.sujet, d.titre, d.sousTitre, ...d.bandeau, d.mention, ...d.manques];
  if (d.legende) t.push(d.legende.titre, ...d.legende.lignes);
  for (const s of d.sections) {
    t.push(s.titre);
    for (const e of s.elements) {
      if (e.type === 'paragraphe') t.push(e.texte);
      else if (e.type === 'puces') t.push(...e.items);
      else if (e.type === 'tableau') t.push(...(e.titre ? [e.titre] : []), ...e.tete, ...e.lignes.flat());
      else if (e.type === 'encadre') t.push(...e.lignes);
      else t.push(e.legende);
    }
  }
  return t;
}

/**
 * BANQUE-FICHE-1 : textes du document AVEC la fiche de synthèse et le sommaire (contrôles des tests : mots interdits,
 * questions ouvertes). `textesDuDocument` reste celui des sections, verrouillé par les tests des lots précédents.
 */
export function textesDuDocumentComplet(d: DocumentExport): string[] {
  const t = textesDuDocument(d);
  if (d.sommaire) t.push(...d.sommaire);
  if (d.fiche) t.push(...textesDuDocument({ ...d, bandeau: [], manques: [], legende: undefined, sommaire: undefined, fiche: undefined, sections: [d.fiche] }).slice(4));
  return t;
}

export const nomFichierSur = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'projet';

/* ─────────── BANQUE-FORME-1 — défauts de forme génériques (rendus PDF et Word) ─────────── */

/** Lignes de légende des marques et sources courtes ; `dateCalcul` (JJ/MM/AAAA) = date du bilan, si connue. Pure. */
export function legendeSources(o: { readonly dateCalcul?: string | null; readonly hypotheses?: boolean } = {}): LegendeDocument {
  const lignes = [
    ...(o.hypotheses === false ? [] : ['[H] = hypothèse par défaut ou non officielle, à remplacer par une donnée de l’opération.']),
    `${SOURCE_CALCUL_MIMMOZA} = montant ou surface issu du bilan promoteur calculé par Mimmoza${o.dateCalcul ? ` (calcul du ${o.dateCalcul})` : ' (date du calcul non précisée)'}.`,
  ];
  return { titre: 'Lecture du document', lignes };
}

/** Accord de « somme de » avec le nom qui suit Σ (lexique fermé ; sinon « somme : »). */
const SOMME_FEMININ = new Set(['section', 'recette', 'ligne', 'valeur']);
const SOMME_MASCULIN = new Set(['coût', 'cout', 'montant', 'poste', 'encours', 'prix', 'flux']);
/**
 * « Σ » n'existe pas dans la police standard des PDF (textePdf le supprimait : « ( lignes ci-dessus) »). Il est écrit
 * en toutes lettres, AVANT le nettoyage de police, dans les rendus PDF et Word : « (Σ lignes ci-dessus) » →
 * « (somme des lignes ci-dessus) » ; « Σ section foncier » → « somme de la section foncier » ; « −Σ (flux) » →
 * « −somme (flux) ». Les autres caractères ne changent pas. Pure, idempotente.
 */
export function sansSigma(t: string): string {
  if (!t.includes('Σ')) return t;
  return t.replace(/Σ\s*(\(|[\p{L}\p{N}]+)?/gu, (_m, suite: string | undefined) => {
    if (!suite) return 'somme ';
    if (suite === '(') return 'somme (';
    const mot = suite.toLowerCase();
    if (/(?:s|x)$/.test(mot)) return `somme des ${suite}`;
    if (SOMME_FEMININ.has(mot)) return `somme de la ${suite}`;
    if (SOMME_MASCULIN.has(mot)) return `somme du ${suite}`;
    return `somme : ${suite}`;
  }).replace(/somme\s+$/, 'somme');
}

/** Espace insécable (U+00A0 : présente dans la police standard des PDF, jeu WinAnsi, et dans Word). */
export const INSECABLE = '\u00a0';
const UNITES = '€|%|m²|m³|m2|ha|km|m(?![\\p{L}²³\\d])';
const RE_URL = /\b(?:https?:\/\/|www\.)\S+/g;
/**
 * Typographie française du RENDU (PDF, Word), sans toucher aux chiffres ni aux identifiants (seules des espaces sont
 * ajoutées ou rendues insécables ; les adresses web sont laissées telles quelles). Pure, idempotente.
 *   · espace insécable avant « % » et « € » collés à un nombre : « 2% » → « 2 % », « 0€ » → « 0 € », « 5%/an » → « 5 %/an » ;
 *   · l'espace entre un nombre et son unité devient insécable : « 1 020 m² », « 4,8 % », « 12 m » ;
 *   · l'espace des milliers devient insécable : « 1 020 », « 4 208 204 » (jamais de coupure dans un nombre).
 */
export function typoRendu(t: string, recette = false): string {
  if (!t) return t;
  const morceaux: string[] = [];
  let dernier = 0;
  for (const m of t.matchAll(RE_URL)) { morceaux.push(typoMorceau(t.slice(dernier, m.index), recette), m[0]); dernier = m.index! + m[0].length; }
  morceaux.push(typoMorceau(t.slice(dernier), recette));
  return morceaux.join('');
}

/**
 * BANQUE-RECETTE-1 — accord au RENDU des pluriels abrégés « (s) » / « (aux) » derrière un nombre, comme un relecteur
 * l'écrirait : « 1 point(s) non résolu(s) » → « 1 point non résolu » ; « 4 vente(s) » → « 4 ventes » ; « 3 réservé(s)
 * ou acté(s) » → « 3 réservés ou actés » ; « 0 logement(s) social(aux) » → « 0 logement social » (français : pluriel
 * à partir de 2). Le nombre qui commande l'accord est le DERNIER nombre lu dans la même proposition (une ponctuation
 * forte, une parenthèse ou un tiret la ferme). Sans nombre dans la proposition, ou pour une forme « (e) » (genre
 * inconnu), le texte est laissé tel quel. Ne touche ni aux chiffres ni aux mots sans marque. Pure, idempotente.
 */
const RE_JETON_ACCORD = /(?<![\p{L}\d,.])\d{1,3}(?:[   ]\d{3})+(?![\d,])|(?<![\p{L}\d,.])\d+(?:,\d+)?(?![\p{L}\d])|[\p{L}’'-]+(?:\((?:e|s|aux)\))+|[;:()[\]—–.!?]/gu;
export function accordsPluriels(t: string): string {
  if (!t || !/\((?:s|aux)\)/.test(t)) return t;
  let pluriel: boolean | null = null;
  return t.replace(RE_JETON_ACCORD, (j) => {
    if (/^\d/.test(j)) { pluriel = Math.abs(Number(j.replace(/[   ]/g, '').replace(',', '.'))) >= 2; return j; }
    if (j.length === 1 && !/\p{L}/u.test(j)) { pluriel = null; return j; }
    if (pluriel === null || j.includes('(e)')) return j;
    const base = j.replace(/(?:\((?:s|aux)\))+$/, '');
    if (j.endsWith('(aux)')) return pluriel ? base.replace(/al$/, 'aux') : base;
    return pluriel ? `${base}s` : base;
  });
}

/** BANQUE-RECETTE-1 — apostrophe droite entre deux lettres (« Prix d'acquisition ») → apostrophe typographique. Pure. */
export const apostrophes = (t: string): string => t.replace(/(?<=\p{L})'(?=\p{L})/gu, '’');

function typoMorceau(t: string, recette = false): string {
  // BANQUE-RECETTE-1 : apostrophes typographiques et pluriels accordés avant les espaces insécables.
  // BANQUE-REPRISE-1 : seulement pour un document « recette » (dossier banque) ; sinon rendu de main inchangé.
  if (recette) t = accordsPluriels(apostrophes(t));
  // Milliers : groupe de 1 à 3 chiffres (début de nombre) suivi de groupes de 3 séparés par une espace.
  let r = t.replace(/(?<![\d,.])\d{1,3}(?:[ \u202f\u00a0]\d{3})+(?![\d])/g, (n) => n.replace(/[ \u202f]/g, INSECABLE));
  // Nombre + unité : espace (ou aucune, pour % et €) → insécable.
  r = r.replace(new RegExp(`(\\d)[ \\u202f]?(${UNITES})`, 'gu'), (_m, c: string, u: string) => `${c}${INSECABLE}${u}`);
  return r;
}

/** Texte d'une cellule ou d'un paragraphe prêt pour le Word : Σ en toutes lettres, puis typographie. Pure. */
export const texteRendu = (t: string, recette = false): string => typoRendu(sansSigma(t), recette);
