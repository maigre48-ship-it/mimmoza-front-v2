// supabase/functions/_shared/urbanisme/regles.ts
import { couper } from '../texte/client.ts';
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
  /**
   * PARCOURS-INTEGRATION-2 (interrupteur COPILOT_URBA_CHIFFRES, ÉTEINT par défaut) : lit aussi les formulations
   * symboliques « H ≤ 9 m », « Hmax = 9 m », « H max : 9 mètres » (mêmes que la lecture complémentaire de chiffres.ts).
   * Absent ou faux : extraction d'avant, inchangée.
   */
  lectureSymboles?: boolean;
  /**
   * FAISA-URBA-1 (interrupteur COPILOT_URBA_LECTURE_ELARGIE, ÉTEINT par défaut) : lit aussi des formulations courantes
   * jusque-là ignorées — coefficient d'emprise au sol écrit en fraction (« CES fixé à 0,40 » → 40 %), places « de
   * stationnement » par logement (« 2 places de stationnement par logement »), et places « par tranche de 60 m² de
   * surface de plancher » (formule, valeur par logement NON déduite : « à vérifier »). Absent ou faux : inchangé.
   */
  lectureElargie?: boolean;
  /**
   * MIXITE-LLS-1 (interrupteur COPILOT_URBA_MIXITE, ÉTEINT par défaut) : lit aussi la règle de MIXITÉ SOCIALE (part de
   * logements sociaux imposée au-delà d'un seuil, L.151-15) → `mixite` du résultat. Absent ou faux : résultat d'avant,
   * sans champ `mixite` ni point non résolu ajouté.
   */
  lectureMixite?: boolean;
}

export interface ResultatExtraction {
  regles: RegleExtraite[]; non_resolues: NonResolue[]; pages_lues: number[];
  /** MIXITE-LLS-1 : présent SEULEMENT si `lectureMixite` est vrai. */
  mixite?: RegleMixiteLue;
}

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

const RE_ARTICLE = /(?:^|[\s.;:])(?:ARTICLE|Article|ART\.?|Art\.)\s+((?:[1-9]?(?:AU|U|A|N)[A-Za-z0-9]{0,4})\s*[-–.]?\s*)?(\d{1,2}(?:\s*[.-]\s*\d{1,2}){0,2})\b/g;
const NUMEROTATION_R123_9: Record<number, Theme> = { 6: 'voies', 7: 'limites', 8: 'interbat', 9: 'emprise', 10: 'hauteur', 12: 'stationnement', 13: 'espaces' };
const FAMILLE_THEME: Record<string, Theme> = { voies: 'voies', limites: 'limites', emprise: 'emprise', hauteur: 'hauteur' };

/** Thème d'un titre (texte qui suit « Article UC 10 », ou en-tête de fiche). */
export function themeDuTitre(titre: string): Theme | null {
  const t = titre.toLowerCase();
  // URBA-3 : « Clôtures en limite séparative », « Saillies » (Paris UG.2.1.6, UG.2.1.7) ne sont pas des règles d'implantation.
  if (/^\s*(?:cl[ôo]tures?|saillies?|devantures?)/.test(t)) return null;
  if (/hauteur/.test(t)) return 'hauteur';
  if (/emprise au sol/.test(t)) return 'emprise';
  if (/(?:voies|emprises) (?:et emprises )?publiques|alignement|par rapport aux voies/.test(t)) return 'voies';
  if (/limites? s[ée]paratives?/.test(t)) return 'limites';
  if (/m[êe]me (?:propri[ée]t[ée]|terrain|unit[ée] fonci[èe]re)|les unes par rapport aux autres/.test(t)) return 'interbat';
  if (/stationnement/.test(t)) return 'stationnement';
  if (/espaces? libres|pleine terre|\bplantations|espaces? verts|biotope|nature en ville/.test(t)) return 'espaces';
  return null;
}

interface Troncon { page: number; article: string | null; theme: Theme | null; origine: RegleExtraite['theme_origine']; texte: string; /** URBA-3 : sous-section « Règles alternatives ». */ alternatif?: boolean }

/**
 * URBA-3 — règlements « modernisés » (après 2016) sans « Article » : sections numérotées « 2.5 - Hauteur des
 * constructions », « CHAPITRE 3 - LA NATURE EN VILLE » (PLU-H de la Métropole de Lyon). Seul un titre qui donne un
 * THÈME ouvre un tronçon ; une sous-section sans thème (« 2.2.1 - Règle générale ») garde celui de sa section ; une
 * section de premier ou deuxième niveau sans thème (« 2.3 - … », « CHAPITRE 4 - … ») le referme.
 */
const RE_SECTION = /(?:^|\n)[ \t]*(?:(CHAPITRE\s+\d{1,2})|(\d{1,2}(?:\.\d{1,2}){1,3}))[ \t]*[-–—][ \t]*([^\n]{3,140})|(?:^|\n)[ \t]*([1-9]?(?:AU|U|A|N)[A-Za-z]{0,5}\.\d{1,2}(?:\.\d{1,2}){0,3})\.?[ \t]+([A-ZÀ-ÝÉ][^\n]{3,140})|(?:^|\n)[ \t]*(\d{1,2})°[ \t]+([A-ZÀ-ÝÉ][^\n]{3,140})/g;

/** Découpe les pages en tronçons d'article, chacun avec son thème (titre, sinon numérotation R.123-9). */
export function tronconsArticles(pages: readonly PageLue[]): Troncon[] {
  const out: Troncon[] = [];
  let courant: { article: string | null; theme: Theme | null; origine: RegleExtraite['theme_origine']; alternatif?: boolean } = { article: null, theme: null, origine: 'titre' };
  let altSection = false, altNiveau = 0; // section entière d'exceptions (« UG.3.3 Dépassements admis … ») : ses sous-sections le restent
  // Les sections numérotées ne sont lues que si le texte ne contient AUCUN « Article » (sinon : comportement d'URBA-1).
  const sansArticles = !pages.some((p) => { RE_ARTICLE.lastIndex = 0; return RE_ARTICLE.test(p.texte); });
  RE_ARTICLE.lastIndex = 0;
  for (const p of pages) {
    const marques = [...p.texte.matchAll(RE_ARTICLE)];
    let pos = 0;
    const pousser = (fin: number) => { const t = p.texte.slice(pos, fin); if (t.trim()) out.push({ page: p.page, ...courant, texte: t }); };
    if (sansArticles) {
      for (const m of p.texte.matchAll(RE_SECTION)) {
        const idx = (m.index ?? 0) + (m[0].length - m[0].trimStart().length);
        // Forme parisienne « UG.3.2.1 Limitation générale des hauteurs » : m[4] (numéro), m[5] (titre).
        // Paragraphe « 3° Dispositions particulières applicables dans certains secteurs » : m[6], m[7] (jamais un thème).
        const titre = (m[3] ?? m[5] ?? m[7] ?? '').trim();
        const theme = m[6] ? null : themeDuTitre(titre);
        const num = m[2] ?? (m[4] ? m[4].replace(/^[^.]*\./, '') : '');
        const niveau = m[6] ? 9 : m[1] ? 1 : num.split('.').length + (m[4] ? 1 : 0);
        let alternatif = /r[èe]gles?\s+alternatives?|d[ée]rogations?|exceptions?|d[ée]passements?\s+admis|dispositions\s+particuli[èe]res/i.test(titre);
        if (!theme && niveau > 2) {
          // Sous-section sans thème : même thème ; « Règles alternatives » marque ses valeurs (et celles des
          // sous-sections suivantes) comme exceptions, jusqu'à une « Règle générale » ou une nouvelle section.
          const alt = altSection || (/r[èe]gle\s+g[ée]n[ée]rale|dispositions\s+g[ée]n[ée]rales/i.test(titre) ? false : alternatif ? true : !!courant.alternatif);
          if (alt === !!courant.alternatif) continue;
          pousser(idx);
          courant = { ...courant, alternatif: alt };
          pos = idx;
          continue;
        }
        pousser(idx);
        // Section à thème DANS une section d'exceptions (« UG.3.3.4 Adossements en limite séparative ») : reste une exception.
        const herite = altSection && niveau > altNiveau;
        if (herite) alternatif = true;
        else { altSection = alternatif; altNiveau = niveau; }
        courant = { article: `${m[1] ? m[1].replace(/\s+/g, ' ') : `§ ${m[2] ?? m[4]}`} — ${couper(titre, 60)}`, theme, origine: 'titre', alternatif };
        pos = idx;
      }
      pousser(p.texte.length);
      continue;
    }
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

const RE_ALTERNATIVE = /\b(toutefois|sauf (?:si|pour|en cas|dans)|à l.exception|except[ée]|peu(?:t|vent) (?:toutefois |également )?(?:[êe]tre )?(?:admise?s?|autoris[ée]e?s?|accept[ée]e?s?|impos[ée]e?s?)|pourr(?:a|ont) (?:toutefois )?[êe]tre (?:admise?s?|autoris[ée]e?s?|accept[ée]e?s?|impos[ée]e?s?)|implantation diff[ée]rente|hauteurs? sup[ée]rieures?|d[ée]rogation|cependant|n[ée]anmoins|est admise sous r[ée]serve|peu(?:t|vent) s.implanter soit sur (?:les|la|l.une des) limites?)\b/i;
const RE_RENVOI = /(?:\b(?:à l.|aux|de l.|selon l.|par l.|conform[ée]ment à l.)\s?articles?\s+(?![LR]\s?\.?\s?\d)[1-9]?(?:AU|U|A|N)?[A-Za-z]{0,3}\s*[-.]?\s*\d{1,2}(?:\.\d{1,2})*|\bdispositions g[ée]n[ée]rales|\bse reporter|\bcf\.|\ben annexe|\b(?:pi[èe]ce|document) annex[ée]e?)/i;
const RE_GRAPHIQUE = /\b(documents? graphiques?|plans? de zonage|r[èe]glement graphique|plan des hauteurs|report[ée]e?s? (?:au|sur le) plan|figur(?:ant|e|ent|[ée]e?s?) (?:au|sur le) plan|rep[ée]r[ée]e?s? (?:au|sur le) plan|port[ée]e?s? (?:au|sur le) plan|polygones? d.implantation|marges? de recul (?:port[ée]es?|figurant|graphiques?)|emplacements? r[ée]serv[ée]s?|indice « ?[A-Za-z0-9]+ ?»)/i;
const RE_OAP = /\b(orientations? d.am[ée]nagement(?: et de programmation)?|O\.?A\.?P\.?)\b/;
const RE_COMMUNE = /\b(sur la commune de|communes? ayant de[s]? dispositions sp[ée]cifiques)/i;
const RE_NON_REGLEMENTE = /\b(il n.est pas fix[ée] de r[èe]gle|non r[ée]glement[ée]e?|sans objet|pas de r[èe]gle)\b/i;
const RE_SECTEUR = /\b(?:en|dans l[ea]s?|pour l[ea]s?) (?:secteurs?|sous-secteurs?|zones?)\s+((?:[1-9]?(?:AU|U|A|N)[A-Za-z0-9]{0,4})(?:\s*(?:,|et|ou)\s*[1-9]?(?:AU|U|A|N)[A-Za-z0-9]{0,4})*)/i;
/** Exclut une PHRASE entière (exemple chiffré, légende de schéma). */
const RE_EXCLU_PHRASE = /\b(exemple|sch[ée]ma ne repr[ée]sente)\b/i;
/** Exclut une VALEUR quand ces mots l'entourent (fenêtre de 70 caractères avant, 50 après). */
const RE_EXCLU_FENETRE = /\b(sections?|sens de la pente|affouillements?|exhaussements?|saillies?|d[ée]bords?|cl[ôo]tures?|annexes?|piscines?|abris|coeff(?:icient)? (?:futur|existant))\b/i;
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
  return texte.split(/(?<=[.;!?])\s+(?=[A-ZÀ-ÝÉ«(0-9•▪◾])|\s*[•▪◾]\s*|\n{2,}|\s(?=\(\d\)\s)|\n(?=(?:La|Le|Les|En|Dans|Des|Une|Un|Il|Toute?s?|Pour|Sur|Au|Aux|Cette|Ces)\s)/).map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean); // URBA-3 : retours à la ligne du PDF → espaces (« peut être\nimposée »)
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
/** FAISA-URBA-1 (lecture élargie) — un pourcentage dans la phrase (non global : sans état entre deux appels). */
const RE_PCT_UN = /\d\s*%/;
/** FAISA-URBA-1 — « coefficient d'emprise au sol (CES) est fixé à 0,40 », « CES maximal : 0,5 », « CES ≤ 0,35 ». */
const RE_CES_FRACTION = /(?:coefficient\s+d.emprise\s+au\s+sol|\bC\.?E\.?S\.?\b)[^.;0-9]{0,60}?(?:fix[ée]e?\s+à|limit[ée]e?\s+à|maxim(?:al|um)e?\s*(?:de|:|est\s+de)?|ne\s+(?:doit|peut)\s+(?:pas\s+)?(?:exc[ée]der|d[ée]passer)|est\s+de|≤|⩽|<=|=|:)\s*(0(?:[.,]\d{1,2})?|1(?:[.,]0{1,2})?)(?![\d.,]*\s*(?:%|m\b|m²|m[èe]tres?))/i;
/** FAISA-URBA-1 — « 2 places de stationnement par logement », « trois places de parking / logement ». */
const RE_PLACES_PAR_LOGEMENT_ELARGI = /(?:minimum de\s*)?(\d{1,2}(?:[.,]\d{1,2})?|une|deux|trois)\s*places?\s+(?:de\s+(?:stationnement|parking)\s+)?(?:\/|par)\s*(?:logement|logt)\b/i;
/** FAISA-URBA-1 — « une place (de stationnement) par tranche (entamée) de 60 m² de surface de plancher ». */
const RE_PLACES_PAR_TRANCHE = /(une|\d{1,2})\s*places?\s+(?:de\s+(?:stationnement|parking)\s+)?par\s+tranche\s+(?:entam[ée]e\s+)?de\s+(\d{2,3})\s*m(?:²|2)\s+de\s+(?:la\s+)?(?:surface\s+de\s+plancher|SDP)/i;
const AVANT_INTERDIT = /(?:d[ée]passe pas|largeur(?: minimale| maximale)?|plate-forme|profondeur(?: de)?|bande de|longueur|sur plus de|à moins de|plus de|au-del[àa] de|inf[ée]rieure? à|surface|tranche de|par tranche)\s*(?:d.une |de |d')?$/i;

/** URBA-3 — valeur qui est une LARGEUR de voie (« voies dont la largeur est supérieure à 10 mètres », Saint-Cloud UA 10.2 p. 21). */
const AVANT_LARGEUR = /\b(?:largeur|plate-?forme|emprise)\s+(?:de\s+la\s+voie\s+)?(?:est\s+)?(?:(?:inf|sup)[ée]rieure?|[ée]gale)(?:\s+ou\s+(?:[ée]gale|(?:inf|sup)[ée]rieure?))?\s+à\s*$/i;
/** URBA-3 — retrait des ÉTAGES supérieurs (gabarit), pan coupé : pas un recul de la construction (Saint-Cloud UA 6 p. 18). */
const RE_PAS_UN_RECUL = /niveaux\s+sup[ée]rieurs|[ée]tages?\s+sup[ée]rieurs|à\s+partir\s+(?:du\s+R\s*\+|de\s+l.[ée]tage)|pan\s+coup[ée]/i;

function bandeDe(prefixe: string, avant: string): Valeur['bande'] {
  // La mention de bande la plus PROCHE avant la valeur l'emporte (« BP : R+5 BS : R+3 », « Dans la bande secondaire : … »).
  const t = `${avant.slice(-200)} ${prefixe}`;
  const dernier = (re: RegExp) => { let k = -1; for (const m of t.matchAll(re)) k = m.index ?? k; return k; };
  // URBA-3 : « Au-delà de la bande de constructibilité principale » (Paris UG.3.2.1 p. 69) = bande secondaire.
  const p = dernier(/BP\s*:|bande principale|(?<!au-del[àa] de la )bande de constructibilit[ée] principale/gi), s2 = dernier(/BS\s*:|bande secondaire|au-del[àa] de la bande(?: de constructibilit[ée])?(?: principale)?/gi);
  if (p < 0 && s2 < 0) return null;
  return s2 > p ? 'secondaire' : 'principale';
}

function mesureHauteur(fenetre: string): string | null {
  const e = /[ée]gout/i.test(fenetre), a = /acrot[èe]re/i.test(fenetre), f = /fa[iî]tage/i.test(fenetre);
  return e && a ? 'égout ou acrotère' : e ? 'égout' : a ? 'acrotère' : f ? 'faîtage' : /point le plus haut/i.test(fenetre) ? 'point le plus haut' : null;
}

/** PARCOURS-INTEGRATION-2 : même motif que RE_H_SYMBOLE de chiffres.ts (« H ≤ 9 m », « Hmax = 9 m »). */
const RE_H_SYMBOLE_REGLE = /\bH\s*(?:max(?:imale|imum)?|maxi)?\s*(?:≤|⩽|<=|=|:)\s*(\d{1,3}(?:[.,]\d{1,2})?)\s*(?:m\b|m[èe]tres?\b)/i;

function candidatsDuTroncon(t: Troncon, theme: Theme, lectureSymboles = false, lectureElargie = false): Candidat[] {
  const out: Candidat[] = [];
  const ph = phrases(t.texte);
  ph.forEach((phrase, i) => {
    if (RE_EXCLU_PHRASE.test(phrase)) return;
    const avant = ph.slice(Math.max(0, i - 2), i).join(' ');
    const secteurs = secteursDe(phrase);
    const base = { secteurs, troncon: t, phrase };
    if (theme === 'hauteur') {
      // PARCOURS-INTEGRATION-2 : « H ≤ 9 m » / « Hmax = 9 m » valent mention de hauteur ET plafond (interrupteur).
      const symbole = lectureSymboles && RE_H_SYMBOLE_REGLE.test(phrase);
      if (!symbole && !/hauteur|[ée]gout|acrot[èe]re|fa[iî]tage|BP\s*:|BS\s*:/i.test(`${avant.slice(-200)} ${phrase}`)) return;
      const plafond = symbole || /exc[ée]d|maxim|limit[ée]e?s?\s+à|ne (?:doit|peut|pourra) (?:pas )?(?:d[ée]passer|[êe]tre sup[ée]rieure?)|au plus|plafonn|BP\s*:|BS\s*:/i.test(`${avant.slice(-120)} ${phrase}`);
      if (!plafond || /distance horizontale|alignement oppos[ée]/i.test(phrase)) return;
      for (const m of phrase.matchAll(RE_METRES)) {
        const av = phrase.slice(0, m.index ?? 0);
        if (AVANT_INTERDIT.test(av) || AVANT_LARGEUR.test(av) || exclue(phrase, m.index ?? 0, m[0].length)) continue;
        // URBA-3 : moins de 2,5 m n'est pas la hauteur d'une construction (garde-corps 1,20 m, pare-vues 1,90 m, Paris p. 82-83).
        if (nombre(m[1]) < 2.5) continue;
        out.push({ ...base, cle: 'hauteur_max_m', valeur: nombre(m[1]), mesure: mesureHauteur(phrase.slice(m.index ?? 0, (m.index ?? 0) + 80)), bande: bandeDe(phrase.slice(0, m.index ?? 0), avant), formule: null });
      }
      for (const m of phrase.matchAll(/\bR\s*\+\s*(\d{1,2})\b/g)) {
        if (/à\s+partir\s+(?:du|de\s+l.[ée]tage)\s*$/i.test(phrase.slice(Math.max(0, (m.index ?? 0) - 30), m.index ?? 0))) continue;
        out.push({ ...base, cle: 'niveaux_max', valeur: Number(m[1]) + 1, mesure: `R+${m[1]}`, bande: bandeDe(phrase.slice(0, m.index ?? 0), avant), formule: null });
      }
      // URBA-3 — « le nombre de niveaux étant limité à 5 » (Saint-Cloud UA 10.1 c p. 21).
      const nv = /nombre\s+de\s+niveaux[^.;]{0,30}?(?:limit[ée]e?\s+à|maximum\s+de|ne\s+peut\s+exc[ée]der)\s*(\d{1,2})\b/i.exec(phrase);
      if (nv) out.push({ ...base, cle: 'niveaux_max', valeur: Number(nv[1]), mesure: `${nv[1]} niveaux`, bande: bandeDe(phrase.slice(0, nv.index ?? 0), avant), formule: null });
    } else if (theme === 'emprise') {
      if (/emprise au sol/i.test(phrase) && /exc[ée]d|limit[ée]e|maxim|au plus|ne (?:doit|peut)/i.test(phrase)) {
        for (const m of phrase.matchAll(RE_PCT)) if (!exclue(phrase, m.index ?? 0, m[0].length)) out.push({ ...base, cle: 'emprise_sol_max_pct', valeur: nombre(m[1]), mesure: null, bande: bandeDe(phrase.slice(0, m.index ?? 0), avant), formule: null });
      }
      // FAISA-URBA-1 (lecture élargie) : coefficient d'emprise au sol écrit en fraction, sans « % » dans la phrase.
      if (lectureElargie && !RE_PCT_UN.test(phrase)) {
        const ces = RE_CES_FRACTION.exec(phrase);
        if (ces && !exclue(phrase, ces.index ?? 0, ces[0].length)) {
          const v = nombre(ces[1]);
          if (v > 0 && v <= 1) out.push({ ...base, cle: 'emprise_sol_max_pct', valeur: Math.round(v * 10000) / 100, mesure: `CES ${ces[1]}`, bande: bandeDe(phrase.slice(0, ces.index ?? 0), avant), formule: null });
        }
      }
      pleineTerre(phrase, base, out);
    } else if (theme === 'espaces') {
      pleineTerre(phrase, base, out);
    } else if (theme === 'voies') {
      if (/distance minimum|les unes par rapport aux autres/i.test(phrase) || RE_PAS_UN_RECUL.test(phrase)) return;
      if (!/recul|retrait|distance|alignement|axe|implant/i.test(`${avant.slice(-160)} ${phrase}`)) return;
      // « implantées à l'alignement » sans distance chiffrée : recul nul, cité tel quel.
      // URBA-3 : « implantées en limite d'emprise des voies » (Saint-Cloud UA 6.1 p. 18) = à l'alignement.
      if (/(?:implant[ée]e?s?|s.implanter) (?:obligatoirement )?(?:à l.alignement|en limite d.emprise (?:des|de la) voies?|en limite de r[ée]f[ée]rence|à la limite de la voie)/i.test(phrase) && !/cl[ôo]ture/i.test(phrase) && !RE_METRES.test(phrase)) {
        out.push({ ...base, cle: 'recul_voie_m', valeur: 0, mesure: 'à l’alignement', bande: null, formule: null });
      }
      RE_METRES.lastIndex = 0;
      for (const m of phrase.matchAll(RE_METRES)) {
        const av = phrase.slice(0, m.index ?? 0);
        if (AVANT_INTERDIT.test(av) || AVANT_LARGEUR.test(av) || exclue(phrase, m.index ?? 0, m[0].length)) continue;
        const apres = phrase.slice((m.index ?? 0) + m[0].length, (m.index ?? 0) + m[0].length + 50);
        const mesure = /^\s*(?:par rapport à |de )?l.axe/i.test(apres) ? 'axe de la voie' : /alignement/i.test(apres) ? 'alignement' : null;
        out.push({ ...base, cle: 'recul_voie_m', valeur: nombre(m[1]), mesure, bande: null, formule: null });
      }
    } else if (theme === 'limites') {
      if (/distance minimum|les unes par rapport aux autres|m[êe]me terrain|berge|ruisseau|cours d.eau|non aedificandi|hauteur maximale|longueur/i.test(phrase)) return;
      // URBA-3 — « s'implanter … en ordre continu d'une limite latérale de propriété à l'autre » (Lyon UPr1 § 2.2.1 p. 407) : 0 m.
      if (/implanter[^.;]{0,80}en ordre continu d.une limite lat[ée]rale/i.test(phrase)) { out.push({ ...base, cle: 'recul_limites_m', valeur: 0, mesure: 'ordre continu (sur limites latérales)', bande: bandeDe(phrase, avant), formule: null }); return; }
      // URBA-3 — « les constructions doivent en principe être implantées en limite séparative » (Paris UG.3.1.2 p. 63) : 0 m.
      if (/doi(?:t|vent) (?:en principe )?[êe]tre implant[ée]e?s? (?:en|sur (?:la|les)) limites? s[ée]paratives?/i.test(phrase)) { out.push({ ...base, cle: 'recul_limites_m', valeur: 0, mesure: 'en limite séparative', bande: bandeDe(phrase, avant), formule: null }); return; }
      const motCle = /limite|retrait|recul|distance/i.test(`${avant.slice(-160)} ${phrase}`);
      const f = /(?:L|R\d?|D)?\s*[≥>]=?\s*\(?\s*H\s*[-/]\s*\d+\s*\)?|\bH\s*\/\s*\d\b|\(\s*H\s*-\s*\d+\s*\)/i.exec(phrase);
      // URBA-3 — formule RÉDIGÉE (symboles perdus à l'extraction du PDF, Saint-Cloud UA 7.1.3 p. 19-20) :
      // « … égale à la hauteur … diminuée de 3 mètres » → (H - 3) ; « … à la moitié de la hauteur … » → H/2.
      const fMoins = /hauteur[^.;]{0,160}?diminu[ée]e\s+de\s+(\d{1,2}(?:[.,]\d{1,2})?)\s*(?:m\b|m[èe]tres?)/i.exec(phrase);
      const fMoitie = /(?:moiti[ée]|demi)\s+(?:de\s+)?la\s+hauteur/i.test(phrase);
      const formule = f ? plat(f[0]).replace(/^[A-Z]\d?\s*[≥>]=?\s*/i, '') : fMoins ? `(H - ${fMoins[1]})` : fMoitie ? 'H/2' : null;
      // Une formule rédigée suffit dans l'article des limites (phrase coupée par un saut de page : « … lui | faisant face … »).
      if (!motCle && !(formule && (fMoins || fMoitie))) return;
      const mini = /(?:sans pouvoir [êe]tre inf[ée]rieure? à|mini(?:mum)?(?: de)?|\bet)\s*(\d{1,2}(?:[.,]\d{1,2})?)\s*(?:m\b|m[èe]tres?\b)/i.exec(fMoins ? phrase.slice((fMoins.index ?? 0) + fMoins[0].length) : phrase);
      if (formule && mini) { out.push({ ...base, cle: 'recul_limites_m', valeur: nombre(mini[1]), mesure: 'minimum', bande: null, formule }); return; }
      if (formule) { out.push({ ...base, cle: 'recul_limites_m', valeur: NaN, mesure: null, bande: null, formule }); return; }
      for (const m of phrase.matchAll(RE_METRES)) {
        const av = phrase.slice(0, m.index ?? 0);
        if (AVANT_INTERDIT.test(av) || exclue(phrase, m.index ?? 0, m[0].length) || !/au moins|minimum|minimale|recul|retrait/i.test(phrase)) continue;
        out.push({ ...base, cle: 'recul_limites_m', valeur: nombre(m[1]), mesure: null, bande: null, formule: null });
      }
    } else if (theme === 'stationnement') {
      // FAISA-URBA-1 (lecture élargie) : « 2 places de stationnement par logement », « trois places par logement ».
      const m = /(?:minimum de\s*)?(\d{1,2}(?:[.,]\d{1,2})?|une|deux)\s*places?\s*(?:\/|par)\s*(?:logement|logt)\b/i.exec(phrase)
        ?? (lectureElargie ? RE_PLACES_PAR_LOGEMENT_ELARGI.exec(phrase) : null);
      // FAISA-URBA-1 (lecture élargie) : « une place par tranche de 60 m² de surface de plancher » → formule seule
      // (le nombre de places par logement dépend de la taille des logements : jamais déduit ici).
      const tranche = !m && lectureElargie ? RE_PLACES_PAR_TRANCHE.exec(phrase) : null;
      if (tranche && !/locatifs? financ|pr[êe]t aid[ée]/i.test(phrase.slice(0, tranche.index ?? 0).slice(-80))) {
        out.push({ ...base, cle: 'stationnement_par_logement', valeur: NaN, mesure: null, bande: null, formule: plat(tranche[0]) });
      }
      if (m && !/locatifs? financ|pr[êe]t aid[ée]/i.test(phrase.slice(0, m.index ?? 0).slice(-80))) {
        const v = m[1] === 'une' ? 1 : m[1] === 'deux' ? 2 : lectureElargie && /^une$/i.test(m[1]) ? 1 : lectureElargie && /^deux$/i.test(m[1]) ? 2 : lectureElargie && /^trois$/i.test(m[1]) ? 3 : nombre(m[1]);
        const f = /(une|\d+)\s*places?\s*pour\s*(\d+)\s*m²\s*de\s*(?:surface de )?plancher/i.exec(phrase);
        out.push({ ...base, cle: 'stationnement_par_logement', valeur: v, mesure: /minimum/i.test(m[0]) ? 'minimum' : null, bande: null, formule: f ? plat(f[0]) : null });
      }
    }
  });
  // Une valeur portée par une phrase d'EXCEPTION (« Toutefois, un retrait de 4 m peut être admis ») n'est pas la règle.
  for (const c of out) if (RE_ALTERNATIVE.test(c.phrase) || t.alternatif) c.alternative = true;
  // URBA-3 — phrase qui CONTINUE une exception (« Elles devront s'implanter … avec un recul d'au moins 2 m » après
  // « Les agrandissements … pourront être autorisés sans respecter les règles précitées », Saint-Cloud UA 7.2 p. 20).
  for (const c of out) {
    const k = ph.indexOf(c.phrase);
    if (k > 0 && /^(?:Elles?|Ils?|Celles?-ci|Ceux-ci)\b/.test(c.phrase) && RE_ALTERNATIVE.test(ph[k - 1])) c.alternative = true;
  }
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
      if (/distance horizontale|alignement oppos[ée]|plan inclin[ée] à 45|limite oppos[ée]e/i.test(p)) types.push('formule');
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
    candidats.push(...candidatsDuTroncon(t, t.theme, e.lectureSymboles === true, e.lectureElargie === true));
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
        // URBA-3 : « La hauteur maximale des constructions est indiquée au document graphique » (Lyon UPr1 § 2.5 p. 411).
        const motTheme = ({ hauteur: /hauteur/i, emprise: /emprise/i, espaces: /pleine terre|espaces? verts|coefficient/i, voies: /recul|implant|alignement/i, limites: /limites?|retrait/i, stationnement: /stationnement|places?/i, interbat: /distance/i } as Record<Theme, RegExp>)[def.theme];
        const auPlan = trDuTheme.flatMap((t) => phrases(t.texte).map((x) => ({ t, x }))).find(({ x }) => motTheme.test(x) && /(?:indiqu|report|fix|d[ée]fini|figur)[ée]e?s?\s+(?:au|sur le|aux|par le)\s+(?:r[èe]glement|documents?|plans?)\s+graphiques?/i.test(x) && !RE_ALTERNATIVE.test(x));
        if (auPlan) { nonResolues.push({ sujet: def.libelle, raison: 'valeur reportée au document graphique : à lire sur le plan', page: auPlan.t.page, article: auPlan.t.article, extrait: extrait(auPlan.x, 200) }); continue; }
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
  const resultat: ResultatExtraction = { regles, non_resolues: dedoublonnees, pages_lues: [...new Set(e.pages.map((p) => p.page))].sort((a, b) => a - b) };
  // MIXITE-LLS-1 (interrupteur) : règle de mixité sociale, et ses points non résolus, ajoutés APRÈS les autres.
  if (e.lectureMixite === true) {
    const mx = extraireMixite(troncons, zone, e.document);
    resultat.mixite = mx.regle;
    resultat.non_resolues = [...resultat.non_resolues, ...mx.non_resolues];
  }
  return resultat;
}


// ── MIXITE-LLS-1 : règle de mixité sociale (interrupteur COPILOT_URBA_MIXITE) ──────────────────────────────────
// Lecture DÉTERMINISTE, dans TOUS les tronçons lus (la mixité est le plus souvent à l'article 2 « occupations soumises à
// conditions », sans thème R.123-9) : part de logements sociaux (%), assiette (logements, surface de plancher), seuil de
// déclenchement (« de plus de 3 logements », « à partir de 12 logements », « dès 800 m² de surface de plancher »), règle
// d'arrondi, catégories (PLAI, PLUS, PLS, BRS, accession sociale) si le texte les dit, fondement (L.151-15), article, page,
// extrait. Aucune valeur inventée : un sous-secteur, un renvoi au document graphique (secteur de mixité délimité au plan)
// ou à une autre disposition rend la règle « à vérifier » ; plusieurs parts applicables la rendent « ambiguë ».

export type StatutMixite = StatutRegle | 'non_trouvee';
export interface SeuilMixite {
  valeur: number; unite: 'logements' | 'm2_sdp'; comparaison: 'plus_de' | 'a_partir_de';
  /** Nombre de logements à partir duquel la règle s'applique (« plus de 3 » → 4) ; null pour un seuil en m². */
  a_partir_de_logements: number | null; texte: string;
}
export type AssietteMixite = 'logements' | 'surface_plancher' | 'surface_habitable';
export type ArrondiMixite = 'superieur' | 'inferieur' | 'plus_proche';
export interface CategorieMixite { categories: string[]; part_pct: number | null; sens: 'min' | 'max' | null; extrait: string; page: number }
export interface ValeurMixite { part_pct: number; assiette: AssietteMixite | null; seuil: SeuilMixite | null; arrondi: ArrondiMixite | null; secteur: string | null; citation: Citation }
export interface RegleMixiteLue {
  cle: 'mixite_sociale'; libelle: string; statut: StatutMixite;
  /** Part minimale de logements sociaux, seulement si elle est unique et applicable (statut « extraite » ou « a_verifier » sur renvoi). */
  part_pct: number | null; assiette: AssietteMixite | null; seuil: SeuilMixite | null; arrondi: ArrondiMixite | null;
  categories: CategorieMixite[]; fondement: string | null; citation: Citation | null;
  valeurs: ValeurMixite[]; autres_secteurs: ValeurMixite[]; conditions: Condition[];
  /** Pourquoi la règle n'est pas « lue » (statut autre qu'« extraite »). */
  raison: string | null;
  mention: string;
  /**
   * MIXITE-SUITE-1 — cas de la réhabilitation / transformation d'un bâtiment existant (« 1 logement social par tranche de
   * 3 logements ou 200 m² de surface de plancher », Ascain UC 2) : LU et signalé ; appliqué seulement si l'utilisateur dit
   * que son projet est une réhabilitation. Absent si le texte n'en parle pas.
   */
  rehabilitation?: RehabilitationMixite;
}
export interface RehabilitationMixite {
  logements_sociaux: number; par_tranche_logements: number | null; par_tranche_sdp_m2: number | null; citation: Citation; texte: string;
}

/** MIXITE-SUITE-1 — « 1 logement social par tranche (minimale) de (réhabilitation de) 3 logements ou 200 m² de SDP ». Pure. */
const RE_MX_TRANCHE = /(\d{1,2})\s*logements?\s+(?:locatifs?\s+)?soci(?:al|aux)\s+par\s+tranche\s+(?:minimale\s+)?(?:de\s+(?:r[ée]habilitation|transformation)\s+)?(?:de\s+)?(\d{1,3})\s+logements?(?:\s+ou\s+(?:de\s+)?(\d{1,3}(?:[\s\u00a0\u202f]\d{3})*|\d+)\s*m(?:²|2)\s+(?:de\s+)?(?:surface\s+de\s+plancher|SDP))?/i;
const RE_MX_REHAB = /r[ée]habilitation|transformation\s+d['’]\s*un\s+(?:b[âa]timent|immeuble)\s+existant/i;
export function rehabilitationMixite(troncons: readonly Troncon[], doc: EntreeExtraction['document']): RehabilitationMixite | null {
  for (const t of troncons) {
    const m = RE_MX_TRANCHE.exec(t.texte);
    if (!m) continue;
    const debut = Math.max(0, (m.index ?? 0) - 400);
    const avant = t.texte.slice(debut, m.index ?? 0);
    if (!RE_MX_REHAB.test(avant) && !RE_MX_REHAB.test(m[0])) continue;
    const iR = avant.search(RE_MX_REHAB); const iP = iR >= 0 ? avant.lastIndexOf('. ', iR) : -1;
    const ph = avant.slice(iP >= 0 ? iP + 2 : Math.max(0, iR - 40)) + m[0];
    const n = (x: string | undefined) => (x ? Number(x.replace(/[\s\u00a0\u202f]/g, '')) : null);
    return { logements_sociaux: Number(m[1]), par_tranche_logements: n(m[2]), par_tranche_sdp_m2: n(m[3]), citation: citationDe({ troncon: t, phrase: ph }, doc), texte: plat(m[0]) };
  }
  return null;
}

export const LIBELLE_MIXITE = 'Mixité sociale (part de logements sociaux)';
export const MENTION_MIXITE = 'Règle lue automatiquement dans les pages du règlement citées ; elle ne vaut que pour ces pages. La mémoire du projet ou des connaissances générales ne la « confirment » jamais ; à vérifier par un professionnel.';

const RE_MX_SOCIAL = /logements?\s+(?:locatifs?\s+)?sociaux|logements?\s+(?:locatifs?\s+)?social\b|logements?\s+locatifs?\s+aid[ée]s|logements?\s+aid[ée]s|mixit[ée]\s+sociale|\bLLS\b|L\.?\s?151-15\b/i;
/** Catégories de financement (sigles en majuscules : « PLUS » n'est jamais l'adverbe « plus »). */
const RE_MX_CATEGORIE = /\b(?:PLAI|PLUS|PLS|PLSA|PSLA|BRS|LLI)\b|accession\s+sociale|bail\s+r[ée]el\s+solidaire|logements?\s+interm[ée]diaires?/;
const RE_MX_HORS_SUJET = /stationnement|\bplaces?\b|taxe|exon[ée]r|emprise au sol|hauteur|pleine terre/i;
const RE_MX_PLAN = /secteurs?\s+de\s+mixit[ée]\s+sociale|p[ée]rim[èe]tres?\s+de\s+mixit[ée]/i;
const RE_MX_PCT = /(\d{1,3}(?:[.,]\d{1,2})?)\s*%/g;

function seuilMixite(phrase: string): SeuilMixite | null {
  const n = (s: string) => Number(s.replace(/[\s  ]/g, '').replace(',', '.'));
  const plus = /(?:de\s+|d['’]\s*)?(?:plus\s+de|sup[ée]rieure?s?\s+à|au-del[àa]\s+de)\s+(\d{1,4})\s+logements?/i.exec(phrase);
  if (plus) return { valeur: n(plus[1]), unite: 'logements', comparaison: 'plus_de', a_partir_de_logements: n(plus[1]) + 1, texte: plat(plus[0]) };
  const des = /(?:à\s+partir\s+de|dès|d['’]\s*au\s+moins|au\s+moins|un\s+minimum\s+de|sup[ée]rieure?\s+ou\s+[ée]gale?\s+à|[ée]gale?\s+ou\s+sup[ée]rieure?\s+à|≥)\s*(\d{1,4})\s+logements?/i.exec(phrase);
  if (des) return { valeur: n(des[1]), unite: 'logements', comparaison: 'a_partir_de', a_partir_de_logements: n(des[1]), texte: plat(des[0]) };
  const m2 = /(plus\s+de|sup[ée]rieure?s?\s+à|au-del[àa]\s+de|à\s+partir\s+de|dès|d['’]\s*au\s+moins|au\s+moins)\s*(\d{1,3}(?:[\s  ]\d{3})*|\d+)\s*m(?:²|2)\s*(?:de\s+)?(?:la\s+)?(?:surface\s+de\s+plancher|SDP)/i.exec(phrase);
  if (m2) return { valeur: n(m2[2]), unite: 'm2_sdp', comparaison: /plus|sup|au-del/i.test(m2[1]) ? 'plus_de' : 'a_partir_de', a_partir_de_logements: null, texte: plat(m2[0]) };
  return null;
}

function arrondiMixite(texte: string): ArrondiMixite | null {
  const m = /arrondi[es]*\s+(?:à\s+l['’]\s*(?:unit[ée]|entier)\s+|au\s+nombre\s+entier\s+|à\s+l['’]\s*entier\s+)?(sup[ée]rieur|inf[ée]rieur|le\s+plus\s+proche)/i.exec(texte);
  if (!m) return null;
  return /sup/i.test(m[1]) ? 'superieur' : /inf/i.test(m[1]) ? 'inferieur' : 'plus_proche';
}

function assietteMixite(fenetre: string): AssietteMixite | null {
  const l = /en\s+nombre\s+de\s+logements|du\s+nombre\s+(?:total\s+)?(?:de\s+)?logements|\bdes\s+logements\b|\blogements\s+(?:cr[ée][ée]s|r[ée]alis[ée]s|construits)/i.exec(fenetre);
  const s = /surface\s+de\s+plancher|\bSDP\b/i.exec(fenetre);
  const h = /surface\s+habitable|\bSHAB\b/i.exec(fenetre);
  const c = [l && { a: 'logements' as const, i: l.index }, s && { a: 'surface_plancher' as const, i: s.index }, h && { a: 'surface_habitable' as const, i: h.index }].filter(Boolean) as { a: AssietteMixite; i: number }[];
  return c.length ? c.sort((x, y) => x.i - y.i)[0].a : null;
}

export function extraireMixite(troncons: readonly Troncon[], zone: string | null, doc: EntreeExtraction['document']): { regle: RegleMixiteLue; non_resolues: NonResolue[] } {
  interface Cand { part: number; phrase: string; t: Troncon; secteurs: string[]; assiette: AssietteMixite | null; seuil: SeuilMixite | null; arrondi: ArrondiMixite | null; alternative: boolean; suivante: string | null }
  const mains: Cand[] = []; const categories: CategorieMixite[] = []; const conditions: Condition[] = []; const vus = new Set<string>();
  let fondement = null as string | null; let mentionsSansPart = null as { t: Troncon; phrase: string } | null;
  for (const t of troncons) {
    const ph = phrases(t.texte);
    ph.forEach((phrase, i) => {
      const sujet = RE_MX_SOCIAL.test(phrase), categorie = RE_MX_CATEGORIE.test(phrase);
      if (!sujet && !categorie) return;
      if (RE_MX_HORS_SUJET.test(phrase) || RE_EXCLU_PHRASE.test(phrase)) return;
      if (!fondement && /L\.?\s?151-15\b/.test(phrase)) fondement = 'L.151-15 du code de l’urbanisme';
      const pcts = [...phrase.matchAll(RE_MX_PCT)];
      let principale = false;
      for (const m of pcts) {
        const idx = m.index ?? 0;
        const apres = phrase.slice(idx, idx + 160);
        const iCat = apres.search(RE_MX_CATEGORIE), iSoc = apres.search(RE_MX_SOCIAL);
        const dont = /\bdont\b[^%]{0,20}$/i.test(phrase.slice(Math.max(0, idx - 30), idx));
        const part = nombre(m[1]);
        if (!(part > 0 && part <= 100)) continue;
        if (dont || (iCat >= 0 && (iSoc < 0 || iCat < iSoc))) {
          const fen = phrase.slice(Math.max(0, idx - 60), idx + 160);
          const cats = [...new Set([...fen.matchAll(/\b(?:PLAI|PLUS|PLS|PLSA|PSLA|BRS|LLI)\b|accession\s+sociale|bail\s+r[ée]el\s+solidaire|logements?\s+interm[ée]diaires?/g)].map((x) => plat(x[0])))];
          const sens = /maxim|au\s+plus|n['’]\s*exc[ée]d|ne\s+(?:peut|doit)\s+(?:pas\s+)?d[ée]passer/i.test(fen) ? 'max' : /minim|au\s+moins/i.test(fen) ? 'min' : null;
          categories.push({ categories: cats, part_pct: part, sens, extrait: extrait(phrase, 300), page: t.page });
          continue;
        }
        if (iSoc < 0 && !sujet) continue;
        principale = true;
        const fen = phrase.slice(Math.max(0, idx - 60), idx + 160);
        const suivante = ph[i + 1] && /^(?:Le|Ce|Leur)\s+nombre/i.test(ph[i + 1]) ? ph[i + 1] : null;
        mains.push({ part, phrase, t, secteurs: secteursDe(phrase), assiette: assietteMixite(fen), seuil: seuilMixite(phrase), arrondi: arrondiMixite(phrase) ?? (suivante ? arrondiMixite(suivante) : null), alternative: RE_ALTERNATIVE.test(phrase) || !!t.alternatif, suivante });
      }
      if (!principale && !pcts.length && sujet) {
        // Mention sans part chiffrée (« 1 logement social par tranche de 3 logements », renvoi au plan…) : condition citée.
        const cle = phrase.slice(0, 80);
        if (!vus.has(cle)) { vus.add(cle); conditions.push({ type: RE_MX_PLAN.test(phrase) || RE_GRAPHIQUE.test(phrase) ? 'graphique' : RE_RENVOI.test(phrase) ? 'renvoi' : 'alternative', texte: extrait(phrase, 280), page: t.page }); }
        mentionsSansPart ??= { t, phrase };
      }
    });
  }
  const versValeur = (c: Cand, secteur: string | null): ValeurMixite => ({ part_pct: c.part, assiette: c.assiette, seuil: c.seuil, arrondi: c.arrondi, secteur, citation: citationDe({ troncon: c.t, phrase: c.phrase }, doc) });
  const principales = mains.filter((c) => !c.alternative);
  for (const a of mains.filter((c) => c.alternative).slice(0, 3)) conditions.push({ type: 'alternative', texte: `Exception chiffrée : ${a.part} % — ${extrait(a.phrase, 200)}`, page: a.t.page });
  const generales = principales.filter((c) => !c.secteurs.length);
  const duSecteur = zone ? principales.filter((c) => c.secteurs.includes(zone)) : [];
  // Sous-secteur (« UCa » pour une parcelle en « UC », ou l'inverse) : jamais appliqué d'office, « à vérifier ».
  const voisins = zone ? principales.filter((c) => c.secteurs.length && !c.secteurs.includes(zone) && c.secteurs.some((s) => s.startsWith(zone) || zone.startsWith(s))) : principales.filter((c) => c.secteurs.length);
  const autres = principales.filter((c) => c.secteurs.length && !duSecteur.includes(c) && !voisins.includes(c));
  const applicables = duSecteur.length ? duSecteur : generales;
  const nonResolues: NonResolue[] = [];
  const base = { cle: 'mixite_sociale' as const, libelle: LIBELLE_MIXITE, categories: categories.slice(0, 6), fondement, conditions: conditions.slice(0, 8), mention: MENTION_MIXITE };
  const principal = applicables[0] ?? voisins[0] ?? autres[0] ?? null;
  const regleVide = (statut: StatutMixite, raison: string, citation: Citation | null): RegleMixiteLue => ({
    ...base, statut, part_pct: null, assiette: null, seuil: null, arrondi: null, citation, raison,
    valeurs: applicables.map((c) => versValeur(c, duSecteur.includes(c) ? zone : null)), autres_secteurs: [...voisins, ...autres].map((c) => versValeur(c, c.secteurs.join(', '))),
  });
  let regle: RegleMixiteLue;
  if (!principal) {
    const cat = categories[0];
    if (cat || mentionsSansPart) {
      const ref = mentionsSansPart ? citationDe({ troncon: mentionsSansPart.t, phrase: mentionsSansPart.phrase }, doc) : null;
      regle = regleVide('a_verifier', 'logements sociaux cités sans part minimale chiffrée reconnue : à lire dans le texte', ref);
      nonResolues.push({ sujet: LIBELLE_MIXITE, raison: regle.raison!, page: ref?.page ?? cat?.page ?? null, article: ref?.article ?? null, extrait: ref?.extrait ?? cat?.extrait ?? null });
    } else {
      regle = regleVide('non_trouvee', 'aucune règle de mixité sociale trouvée dans les pages lues (ce n’est pas une absence de règle : document graphique, OAP, PLH ou autre article non lus)', null);
      nonResolues.push({ sujet: LIBELLE_MIXITE, raison: regle.raison!, page: null, article: null, extrait: null });
    }
  } else if (!applicables.length) {
    const raison = voisins.length ? `part citée pour un autre secteur ou un sous-secteur (${[...new Set(voisins.flatMap((c) => c.secteurs))].join(', ')}) que celui de la parcelle (${zone ?? 'zone inconnue'}) : à vérifier`
      : zone ? `parts citées seulement pour d'autres secteurs que ${zone}` : 'parts citées par secteur ; secteur de la parcelle inconnu';
    regle = regleVide('a_verifier', raison, citationDe({ troncon: principal.t, phrase: principal.phrase }, doc));
    nonResolues.push({ sujet: LIBELLE_MIXITE, raison, page: principal.t.page, article: principal.t.article, extrait: extrait(principal.phrase, 200) });
  } else {
    const distinctes = new Set(applicables.map((c) => `${c.part}|${c.seuil?.valeur ?? ''}|${c.seuil?.unite ?? ''}`));
    const p = applicables[0];
    const cit = citationDe({ troncon: p.t, phrase: p.phrase }, doc);
    if (distinctes.size > 1) {
      const raison = `plusieurs parts applicables (${applicables.map((c) => `${c.part} %${c.seuil ? ` ${c.seuil.texte}` : ''}`).filter((x, k, t) => t.indexOf(x) === k).join(' ; ')}) selon la taille de l’opération ou la situation : à trancher`;
      regle = regleVide('ambigue', raison, cit);
      nonResolues.push({ sujet: LIBELLE_MIXITE, raison, page: p.t.page, article: p.t.article, extrait: extrait(p.phrase, 200) });
    } else {
      const motifs: string[] = [];
      if (RE_GRAPHIQUE.test(p.phrase) || RE_MX_PLAN.test(p.phrase)) motifs.push('secteur de mixité délimité au document graphique : vérifier sur le plan que la parcelle y est');
      if (RE_RENVOI.test(p.phrase)) motifs.push('renvoi à une autre disposition');
      if (RE_OAP.test(p.phrase)) motifs.push('renvoi à une OAP');
      if (RE_COMMUNE.test(p.phrase)) motifs.push('disposition propre à une commune');
      if (!p.assiette) motifs.push('assiette (nombre de logements ou surface de plancher) non précisée');
      const statut: StatutMixite = motifs.length ? 'a_verifier' : 'extraite';
      const raison = motifs.length ? `${motifs.join(', ')} : pièce ou précision non lue par Mimmoza` : null;
      regle = {
        ...base, statut, part_pct: p.part, assiette: p.assiette, seuil: p.seuil, arrondi: p.arrondi, citation: cit, raison,
        valeurs: applicables.map((c) => versValeur(c, duSecteur.includes(c) ? zone : null)), autres_secteurs: [...voisins, ...autres].map((c) => versValeur(c, c.secteurs.join(', '))),
      };
      if (raison) nonResolues.push({ sujet: LIBELLE_MIXITE, raison, page: p.t.page, article: p.t.article, extrait: extrait(p.phrase, 200) });
    }
  }
  // Renvoi au plan hors de la phrase de la part (« secteurs de mixité sociale délimités au document graphique ») : point non résolu.
  const auPlan = conditions.find((c) => c.type === 'graphique');
  if (auPlan && !nonResolues.some((n) => /document graphique/.test(n.raison))) nonResolues.push({ sujet: `${LIBELLE_MIXITE} — secteur au plan`, raison: 'le règlement renvoie au document graphique (secteur de mixité sociale) : périmètre, et le cas échéant part, à lire sur le plan', page: auPlan.page, article: null, extrait: auPlan.texte.slice(0, 200) });
  // MIXITE-SUITE-1 : cas de la réhabilitation lu et signalé (champ absent si le texte n'en parle pas).
  const rehab = rehabilitationMixite(troncons, doc);
  if (rehab) regle = { ...regle, rehabilitation: rehab };
  return { regle, non_resolues: nonResolues };
}

/** Libellé de statut de la règle de mixité (mêmes mots que les autres règles). */
export const LIB_STATUT_MIXITE: Readonly<Record<StatutMixite, string>> = { extraite: 'lue', a_verifier: 'à vérifier', ambigue: 'ambiguë', non_reglementee: 'non réglementée', non_trouvee: 'non trouvée dans les pages lues' };

/** Valeur lisible : « 60 % des logements, dès 4 logements (plus de 3), arrondi à l'entier supérieur ». Pure. */
export function mixiteLisible(m: RegleMixiteLue): string {
  if (m.part_pct === null) return m.valeurs.length ? m.valeurs.map((v) => `${v.part_pct} %${v.seuil ? ` (${v.seuil.texte})` : ''}`).join(' / ') : '—';
  const as = m.assiette === 'logements' ? ' des logements' : m.assiette === 'surface_plancher' ? ' de la surface de plancher' : m.assiette === 'surface_habitable' ? ' de la surface habitable' : '';
  const s = m.seuil ? (m.seuil.unite === 'logements' ? `, dès ${m.seuil.a_partir_de_logements} logements (${m.seuil.texte})` : `, ${m.seuil.texte}`) : ', sans seuil lu';
  const a = m.arrondi ? `, arrondi à l’entier ${m.arrondi === 'superieur' ? 'supérieur' : m.arrondi === 'inferieur' ? 'inférieur' : 'le plus proche'}` : '';
  const c = m.categories.length ? ` ; ${m.categories.map((x) => `${x.sens === 'max' ? 'au plus ' : x.sens === 'min' ? 'au moins ' : ''}${x.part_pct ?? '?'} % ${x.categories.join('/')}`).join(' ; ')}` : '';
  return `${m.part_pct} %${as}${s}${a}${c}`;
}
