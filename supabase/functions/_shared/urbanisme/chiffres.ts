// supabase/functions/_shared/urbanisme/chiffres.ts
// =============================================================
// URBA-CHIFFRES-1 — VALEURS CHIFFRÉES de la synthèse d'urbanisme, chacune avec sa source (document, article, page,
// extrait mot pour mot), puis CONTRÔLE d'un gabarit (niveaux × hauteur d'étage, emprise, reculs) contre ces valeurs.
//
// Module PUR : aucun réseau, aucun modèle, aucune horloge. « L'IA orchestre, le code calcule. »
//
// Règles (non négociables) :
//   · une valeur n'est CHIFFRÉE que si elle est LUE dans le règlement (article et page cités). Sinon le champ est
//     null et la raison est donnée dans `non_chiffres` : l'utilisateur sera questionné, rien n'est inventé ;
//   · plusieurs valeurs applicables (sous-secteurs, bandes), renvoi au document graphique, à une OAP ou à un autre
//     article, valeur d'exception seule : NON chiffré, avec la raison et les valeurs citées ;
//   · le contrôle produit des alertes « dépassement à vérifier » ou « non contrôlé » ; il ne dit JAMAIS qu'un projet
//     respecte le règlement. Urbanisme : toujours à vérifier par un professionnel.
//
// Sources des valeurs :
//   · « regle_extraite » : règle lue par regles.ts (extraireRegles), statut « extraite », valeur unique ;
//   · « lecture_complementaire » : formulations que regles.ts ne lit pas encore (« H ≤ 9 m », « Hmax = 9 m »,
//     coefficient d'occupation du sol), lues ICI dans les mêmes pages, avec les mêmes exclusions (exceptions,
//     sous-secteurs, valeurs inférieures à 2,5 m pour une hauteur).
// =============================================================

// Allègement de copilot-chat (piste 1, 14/12) : phrases et tronçons lus dans reglesBase.ts (regles.ts n'entre plus dans la copie).
import { phrases, tronconsArticles } from './reglesBase.ts';
import type { NonResolue, PageLue, RegleExtraite, Theme } from './regles.ts';

export const VERSION_CHIFFRES = 'urba-chiffres-1' as const;

export const MENTION_CHIFFRES =
  "Valeurs LUES dans le règlement (article, page et extrait cités) ; une valeur absente n'a pas été lue et n'est pas " +
  'devinée. Indicatif : à vérifier par un professionnel et auprès du service instructeur.';

export type ChampChiffre = 'hauteur_max_m' | 'niveaux_max' | 'emprise_max_pct' | 'recul_voie_m' | 'recul_limites_m' | 'cos' | 'pleine_terre_pct';

/** Référence de mesure de la hauteur, telle que l'extrait la dit (sinon « non_precisee »). */
export type ReferenceHauteur = 'egout' | 'acrotere' | 'egout_ou_acrotere' | 'faitage' | 'absolue' | 'non_precisee';

export interface SourceChiffre {
  document: string;
  article: string | null;
  page: number | null;
  extrait: string;
  lien: string | null;
}

interface BaseChiffre {
  valeur: number;
  source: SourceChiffre;
  /** URBA-RUPTURES-1 : « prescription_graphique » = nombre de niveaux écrit dans un attribut du GPU (« R+2+A »),
   *  posé seulement avec l'interrupteur COPILOT_URBA_RUPTURES (ruptures.ts, niveauxDepuisGraphiques). */
  origine: 'regle_extraite' | 'lecture_complementaire' | 'prescription_graphique';
  /** Réserves citées (règle relative à la voie, exceptions, valeurs d'autres secteurs) : n'empêchent pas le chiffre. */
  reserves: string[];
}

export interface ChiffreHauteur extends BaseChiffre { reference: ReferenceHauteur; mesure_citee: string | null }
/** `valeur` = nombre de niveaux (R+2 → 3) ; l'attique ou les combles autorisés EN PLUS sont signalés à part. */
export interface ChiffreNiveaux extends BaseChiffre { notation: string | null; attique: boolean; combles: boolean }
export interface ChiffreReculVoie extends BaseChiffre { mesure: string | null }
export interface ChiffreReculLimites {
  /** Retrait fixe, ou MINIMUM d'un prospect (« (H - 3) mini 3 m ») ; null pour un prospect sans minimum. */
  valeur: number | null;
  type: 'fixe' | 'prospect' | 'implantation_sur_limite';
  /** Formule citée (« H/2 », « (H - 3) ») et sa lecture : distance ≥ H / diviseur, ou ≥ H − soustrait. */
  formule: string | null;
  prospect: { diviseur: number | null; soustrait_m: number | null } | null;
  mesure: string | null;
  source: SourceChiffre;
  origine: 'regle_extraite';
  reserves: string[];
}
export type ChiffreSimple = BaseChiffre;

export interface NonChiffre {
  champ: ChampChiffre;
  raison: string;
  article: string | null;
  page: number | null;
  extrait: string | null;
  /** Valeurs citées mais NON retenues (plusieurs, exception, autre secteur, renvoi). */
  valeurs_citees: number[];
}

export interface ChiffresUrbanisme {
  version: typeof VERSION_CHIFFRES;
  hauteur_max_m: ChiffreHauteur | null;
  niveaux_max: ChiffreNiveaux | null;
  emprise_max_pct: ChiffreSimple | null;
  recul_voie_m: ChiffreReculVoie | null;
  recul_limites_m: ChiffreReculLimites | null;
  cos: ChiffreSimple | null;
  pleine_terre_pct: ChiffreSimple | null;
  non_chiffres: NonChiffre[];
  mention: string;
  /** URBA-RUPTURES-1 (interrupteur COPILOT_URBA_RUPTURES, éteint : champ absent) : alertes de contexte (terrain déjà
   *  bâti, périmètre d'attente) reprises telles quelles, en « information », par le contrôle du gabarit. */
  alertes_prealables?: AlerteGabarit[];
}

export interface EntreeChiffres {
  regles: readonly RegleExtraite[];
  non_resolues?: readonly NonResolue[];
  /** Pages lues du règlement (lecture complémentaire) ; absentes : seules les règles extraites sont reprises. */
  pages?: readonly PageLue[];
  /** Document cité par les lectures complémentaires. */
  document?: { libelle: string; url: string | null } | null;
  /** Règlement non lu (RNU, carte communale, PDF absent, chapitre trop long) : raison donnée à chaque champ. */
  reglement_non_lu?: string | null;
}

const CHAMPS: ReadonlyArray<{ champ: ChampChiffre; cle: RegleExtraite['cle'] | null; libelle: string; unite: string; themes: Theme[] }> = [
  { champ: 'hauteur_max_m', cle: 'hauteur_max_m', libelle: 'Hauteur maximale', unite: 'm', themes: ['hauteur'] },
  { champ: 'niveaux_max', cle: 'niveaux_max', libelle: 'Nombre de niveaux maximal', unite: 'niveaux', themes: ['hauteur'] },
  { champ: 'emprise_max_pct', cle: 'emprise_sol_max_pct', libelle: 'Emprise au sol maximale', unite: '%', themes: ['emprise'] },
  { champ: 'recul_voie_m', cle: 'recul_voie_m', libelle: 'Recul par rapport aux voies et emprises publiques', unite: 'm', themes: ['voies'] },
  { champ: 'recul_limites_m', cle: 'recul_limites_m', libelle: 'Retrait par rapport aux limites séparatives', unite: 'm', themes: ['limites'] },
  { champ: 'cos', cle: null, libelle: "Coefficient d'occupation du sol (COS)", unite: '', themes: [] },
  { champ: 'pleine_terre_pct', cle: 'pleine_terre_min_pct', libelle: 'Pleine terre minimale', unite: '%', themes: ['espaces', 'emprise'] },
];

const plat = (t: string) => t.replace(/\s+/g, ' ').trim();
const court = (t: string, n = 300) => { const p = plat(t); return p.length > n ? `${p.slice(0, n - 1)}…` : p; };
const nombre = (s: string) => Number(s.replace(',', '.'));
const fr = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',');
const ref = (s: { article: string | null; page: number | null }) => [s.article, s.page !== null ? `p. ${s.page}` : null].filter(Boolean).join(', ') || 'référence non repérée';

const sourceDe = (r: RegleExtraite): SourceChiffre => ({ document: r.citation.document, article: r.citation.article, page: r.citation.page, extrait: r.citation.extrait, lien: r.citation.lien });

export function referenceHauteur(mesure: string | null, extrait = ''): ReferenceHauteur {
  const m = (mesure ?? '').toLowerCase();
  if (/[ée]gout/.test(m) && /acrot/.test(m)) return 'egout_ou_acrotere';
  if (/[ée]gout/.test(m)) return 'egout';
  if (/acrot/.test(m)) return 'acrotere';
  if (/fa[iî]tage/.test(m)) return 'faitage';
  if (/point le plus haut|absolue|totale/.test(m) || /hauteur (?:absolue|totale)|point le plus (?:haut|[ée]lev[ée])/i.test(extrait)) return 'absolue';
  return 'non_precisee';
}

const LIB_REFERENCE: Record<ReferenceHauteur, string> = {
  egout: "à l'égout du toit", acrotere: "à l'acrotère", egout_ou_acrotere: "à l'égout du toit ou à l'acrotère", faitage: 'au faîtage',
  absolue: 'au point le plus haut (hauteur absolue)', non_precisee: 'référence de mesure non précisée',
};

/** « (H - 3) » → soustrait 3 ; « H/2 » → diviseur 2. */
export function lireProspect(formule: string | null): { diviseur: number | null; soustrait_m: number | null } | null {
  if (!formule) return null;
  const d = /H\s*\/\s*(\d+(?:[.,]\d+)?)/i.exec(formule), s = /H\s*-\s*(\d+(?:[.,]\d+)?)/i.exec(formule);
  if (!d && !s) return null;
  return { diviseur: d ? nombre(d[1]) : null, soustrait_m: s ? nombre(s[1]) : null };
}

/** « R+2+attique », « R + 1 + combles » dans un extrait. */
export function lireNotationNiveaux(texte: string): { notation: string; niveaux: number; attique: boolean; combles: boolean } | null {
  const m = /\bR\s*\+\s*(\d{1,2})(\s*\+\s*(?:attique|combles?|C\b|A\b))?/i.exec(texte);
  if (!m) return null;
  const suite = (m[2] ?? '').toLowerCase();
  return { notation: plat(m[0]).replace(/\s+/g, ''), niveaux: Number(m[1]) + 1, attique: /attique|\ba\b/.test(suite), combles: /comble|\bc\b/.test(suite) };
}

function reservesDe(r: RegleExtraite, unite: string): string[] {
  const out: string[] = [];
  for (const c of r.conditions) {
    if (c.type === 'formule') out.push(`Règle relative (voie ou alignement opposé) non calculée, peut abaisser la valeur (p. ${c.page ?? '?'}) : ${court(c.texte, 200)}`);
    else if (c.type === 'alternative') out.push(`Exception ou règle alternative citée (p. ${c.page ?? '?'}) : ${court(c.texte, 200)}`);
  }
  for (const a of r.autres_secteurs.slice(0, 3)) out.push(`Valeur d'un autre secteur (${a.secteur ?? '?'}), non applicable ici : ${fr(a.valeur)} ${unite} (${ref(a.citation)})`);
  return [...new Set(out)].slice(0, 6);
}

function raisonNonResolue(nr: readonly NonResolue[], libelle: string): NonResolue | null {
  return nr.find((n) => n.sujet === libelle) ?? null;
}

// ── Lectures complémentaires (formulations que regles.ts ne lit pas) ─────────

const RE_EXCEPTION = /\b(toutefois|sauf|à l.exception|except[ée]|peu(?:t|vent) (?:toutefois |également )?(?:[êe]tre )?(?:admise?s?|autoris[ée]e?s?|accept[ée]e?s?)|d[ée]rogation|cependant|n[ée]anmoins|exemple)\b/i;
const RE_SOUS_SECTEUR = /\b(?:en|dans l[ea]s?|pour l[ea]s?) (?:secteurs?|sous-secteurs?)\s+[1-9]?(?:AU|U|A|N)[A-Za-z0-9]{0,4}/i;
const RE_HORS_SUJET = /\b(affouillements?|exhaussements?|cl[ôo]tures?|annexes?|piscines?|abris|saillies?|garde-corps|murs? de sout[èe]nement)\b/i;

interface Lu { valeur: number; phrase: string; page: number; article: string | null; exclue: string | null }

function lectures(pages: readonly PageLue[], filtre: (theme: Theme | null) => boolean, re: RegExp, valide: (v: number) => boolean): Lu[] {
  const out: Lu[] = [];
  for (const t of tronconsArticles(pages)) {
    if (!filtre(t.theme)) continue;
    for (const p of phrases(t.texte)) {
      re.lastIndex = 0;
      for (const m of p.matchAll(re)) {
        const v = nombre(m[1]);
        if (!Number.isFinite(v) || !valide(v) || RE_HORS_SUJET.test(p)) continue;
        const exclue = t.alternatif || RE_EXCEPTION.test(p) ? 'exception ou règle alternative'
          : RE_SOUS_SECTEUR.test(p) ? 'valeur propre à un sous-secteur' : null;
        out.push({ valeur: v, phrase: p, page: t.page, article: t.article, exclue });
      }
    }
  }
  return out;
}

/** « H ≤ 9 m », « Hmax = 9 m », « H max : 9 mètres » dans un article de hauteur. */
const RE_H_SYMBOLE = /\bH\s*(?:max(?:imale|imum)?|maxi)?\s*(?:≤|⩽|<=|=|:)\s*(\d{1,3}(?:[.,]\d{1,2})?)\s*(?:m\b|m[èe]tres?\b)/gi;
/** « coefficient d'occupation du sol (COS) est fixé à 0,5 », « C.O.S. : 0,8 ». */
const RE_COS = /(?:coefficient d.occupation (?:du|des) sols?|\bC\.?\s?O\.?\s?S\.?)(?:\s*\([^)]{0,12}\))?[^.;\d]{0,60}?(?:fix[ée]e?\s+à|est\s+de|[ée]gal\s+à|=|:|maximum(?:\s+de)?|limit[ée]e?\s+à)\s*(\d(?:[.,]\d{1,2})?)(?!\s*(?:m\b|%|m²))/gi;

function chiffreComplementaire(lus: Lu[], doc: { libelle: string; url: string | null }): { chiffre: BaseChiffre | null; non: Omit<NonChiffre, 'champ'> | null } {
  const retenues = lus.filter((l) => !l.exclue);
  if (!lus.length) return { chiffre: null, non: null };
  const distinctes = [...new Set(retenues.map((l) => l.valeur))];
  if (distinctes.length === 1) {
    const l = retenues[0];
    const lien = doc.url && /^https:\/\//.test(doc.url) ? `${doc.url.split('#')[0]}#page=${l.page}` : null;
    const reserves = lus.filter((x) => x.exclue).slice(0, 3).map((x) => `Valeur non retenue (${x.exclue}) : ${fr(x.valeur)} (${ref(x)}) — ${court(x.phrase, 160)}`);
    return { chiffre: { valeur: l.valeur, source: { document: doc.libelle, article: l.article, page: l.page, extrait: court(l.phrase), lien }, origine: 'lecture_complementaire', reserves }, non: null };
  }
  const l = (retenues[0] ?? lus[0]);
  return {
    chiffre: null,
    non: {
      raison: retenues.length ? `plusieurs valeurs citées (${distinctes.map(fr).join(' ; ')}) selon la situation : à trancher` : `seules des valeurs d'exception ou de sous-secteur sont citées (${[...new Set(lus.map((x) => x.valeur))].map(fr).join(' ; ')})`,
      article: l.article, page: l.page, extrait: court(l.phrase, 200), valeurs_citees: [...new Set(lus.map((x) => x.valeur))],
    },
  };
}

/** « En l'absence d'indication graphique, l'emprise au sol n'est pas réglementée » (Lyon UPr1 § 2.4.1, p. 410). */
function nonReglementeDansTexte(pages: readonly PageLue[], themes: Theme[], mot: RegExp): { raison: string; article: string | null; page: number; extrait: string } | null {
  for (const t of tronconsArticles(pages)) {
    if (!t.theme || !themes.includes(t.theme)) continue;
    for (const p of phrases(t.texte)) {
      if (!mot.test(p) || !/(?:n.est pas|non) r[ée]glement[ée]e?/i.test(p)) continue;
      const graphique = /graphique|plan de zonage|au plan/i.test(p);
      return { raison: graphique ? 'non réglementée SAUF indication du document graphique (plan non lu par Mimmoza) : à vérifier sur le plan' : 'non réglementée selon l’extrait cité', article: t.article, page: t.page, extrait: court(p, 200) };
    }
  }
  return null;
}

// ── Assemblage ────────────────────────────────────────────────────────────────

export function chiffresUrbanisme(e: EntreeChiffres): ChiffresUrbanisme {
  const nr = e.non_resolues ?? [];
  const pages = e.pages ?? [];
  const doc = e.document ?? { libelle: e.regles[0]?.citation.document ?? 'règlement', url: null };
  const out: ChiffresUrbanisme = {
    version: VERSION_CHIFFRES, hauteur_max_m: null, niveaux_max: null, emprise_max_pct: null, recul_voie_m: null, recul_limites_m: null,
    cos: null, pleine_terre_pct: null, non_chiffres: [], mention: MENTION_CHIFFRES,
  };
  const non = (champ: ChampChiffre, raison: string, x: Partial<Omit<NonChiffre, 'champ' | 'raison'>> = {}) =>
    out.non_chiffres.push({ champ, raison, article: x.article ?? null, page: x.page ?? null, extrait: x.extrait ?? null, valeurs_citees: x.valeurs_citees ?? [] });

  if (e.reglement_non_lu) {
    for (const c of CHAMPS) non(c.champ, `règlement écrit non lu (${e.reglement_non_lu}) : aucune valeur chiffrée ; à demander à l'utilisateur ou à lire dans le règlement`);
    return out;
  }

  for (const c of CHAMPS) {
    if (c.champ === 'cos') continue;
    const r = e.regles.find((x) => x.cle === c.cle) ?? null;
    const n = raisonNonResolue(nr, c.libelle);
    if (r && r.statut === 'extraite' && r.valeur !== null && Number.isFinite(r.valeur)) {
      const base = { valeur: r.valeur, source: sourceDe(r), origine: 'regle_extraite' as const, reserves: reservesDe(r, c.unite) };
      if (c.champ === 'hauteur_max_m') out.hauteur_max_m = { ...base, reference: referenceHauteur(r.mesure, r.citation.extrait), mesure_citee: r.mesure };
      else if (c.champ === 'niveaux_max') {
        const nt = lireNotationNiveaux(r.citation.extrait);
        const memeValeur = nt && nt.niveaux === r.valeur;
        out.niveaux_max = { ...base, notation: memeValeur ? nt!.notation : r.mesure, attique: !!(memeValeur && nt!.attique), combles: !!(memeValeur && nt!.combles) };
      } else if (c.champ === 'recul_voie_m') out.recul_voie_m = { ...base, mesure: r.mesure };
      else if (c.champ === 'recul_limites_m') {
        const prospect = lireProspect(r.formule);
        const surLimite = r.valeur === 0 && /ordre continu|en limite/i.test(r.mesure ?? '');
        out.recul_limites_m = { valeur: r.valeur, type: prospect ? 'prospect' : surLimite ? 'implantation_sur_limite' : 'fixe', formule: r.formule, prospect, mesure: r.mesure, source: base.source, origine: 'regle_extraite', reserves: base.reserves };
      } else if (c.champ === 'emprise_max_pct') out.emprise_max_pct = base;
      else if (c.champ === 'pleine_terre_pct') out.pleine_terre_pct = base;
      continue;
    }
    // Prospect sans minimum chiffré : la formule est lue, la distance dépend de H (le contrôle la calcule).
    if (c.champ === 'recul_limites_m' && r && r.statut === 'a_verifier' && r.formule && !r.valeurs.some((v) => Number.isFinite(v.valeur)) && lireProspect(r.formule)) {
      const n2 = raisonNonResolue(nr, c.libelle);
      out.recul_limites_m = { valeur: null, type: 'prospect', formule: r.formule, prospect: lireProspect(r.formule), mesure: null, source: sourceDe(r), origine: 'regle_extraite', reserves: [...reservesDe(r, c.unite), ...(n2 ? [`${n2.raison}`] : [])].slice(0, 6) };
      continue;
    }
    // Lecture complémentaire de la hauteur (« H ≤ 9 m ») si regles.ts n'a rien trouvé.
    if (c.champ === 'hauteur_max_m' && !r && pages.length) {
      const lus = lectures(pages, (t) => t === 'hauteur', RE_H_SYMBOLE, (v) => v >= 2.5 && v <= 300);
      const cc = chiffreComplementaire(lus, doc);
      if (cc.chiffre) { out.hauteur_max_m = { ...cc.chiffre, reference: referenceHauteur(null, cc.chiffre.source.extrait), mesure_citee: null }; const m = /[ée]gout|acrot[èe]re|fa[iî]tage/i.exec(cc.chiffre.source.extrait); if (m) out.hauteur_max_m.reference = referenceHauteur(m[0], cc.chiffre.source.extrait); continue; }
      if (cc.non) { non(c.champ, cc.non.raison, cc.non); continue; }
    }
    if (r && r.statut !== 'extraite') {
      const valeurs = [...new Set(r.valeurs.map((v) => v.valeur).filter((v) => Number.isFinite(v)))];
      const raison = r.statut === 'non_reglementee' ? `non réglementée selon le règlement (${ref(r.citation)})`
        : r.statut === 'ambigue' ? (n?.raison ?? `plusieurs valeurs applicables (${valeurs.map(fr).join(' ; ')} ${c.unite}) : à trancher`)
          : (n?.raison ?? 'valeur à vérifier (renvoi ou condition)');
      non(c.champ, raison, { article: r.citation.article, page: r.citation.page, extrait: r.citation.extrait, valeurs_citees: valeurs });
      continue;
    }
    // Aucune règle : raison du point non résolu, sinon « non réglementée » lue dans le texte, sinon « non trouvée ».
    const nrTexte = pages.length && c.themes.length ? nonReglementeDansTexte(pages, c.themes, ({ emprise_max_pct: /emprise/i, pleine_terre_pct: /pleine terre/i, hauteur_max_m: /hauteur/i, recul_voie_m: /implant|recul/i, recul_limites_m: /limite|retrait/i } as Record<string, RegExp>)[c.champ] ?? /./) : null;
    if (n && /graphique|au plan/i.test(n.raison)) non(c.champ, n.raison, { article: n.article, page: n.page, extrait: n.extrait });
    else if (nrTexte && c.champ !== 'niveaux_max') non(c.champ, nrTexte.raison, nrTexte);
    else if (n) non(c.champ, n.raison, { article: n.article, page: n.page, extrait: n.extrait });
    else non(c.champ, c.champ === 'niveaux_max' ? 'aucun nombre de niveaux (R+n) cité dans les pages lues' : 'non trouvée dans les pages lues');
  }

  // COS (supprimé pour les PLU par la loi ALUR de 2014 ; peut subsister dans un ancien document) : lecture complémentaire.
  if (pages.length) {
    const lus = lectures(pages, () => true, RE_COS, (v) => v > 0 && v <= 10);
    const cc = chiffreComplementaire(lus, doc);
    if (cc.chiffre) out.cos = { ...cc.chiffre, reserves: [...cc.chiffre.reserves, 'Le COS a été supprimé pour les PLU par la loi ALUR (2014) : vérifier qu’il est encore applicable à ce document.'] };
    else if (cc.non) non('cos', cc.non.raison, cc.non);
    else {
      // « ARTICLE UC 14 - Coefficient d'occupation du sol — Sans objet. » (Ascain, p. 32 du PDF)
      const t = tronconsArticles(pages).find((x) => /coefficient d.occupation (?:du|des) sols?/i.test(x.texte.slice(0, 160)) && /sans objet|non r[ée]glement[ée]|pas (?:de|fix[ée])/i.test(x.texte.slice(0, 400)));
      if (t) non('cos', 'sans objet ou non réglementé selon le règlement', { article: t.article, page: t.page, extrait: court(t.texte, 160) });
      else non('cos', 'aucun COS cité dans les pages lues');
    }
  } else non('cos', 'pages du règlement non transmises : COS non recherché');
  return out;
}

/** Valeurs chiffrées d'une synthèse déjà construite (sans les pages : pas de lecture complémentaire). */
export function chiffresDepuisSynthese(s: { regles: readonly RegleExtraite[]; non_resolues?: readonly NonResolue[]; lecture_reglement?: { statut: string; message: string | null } | null; regime?: string | null }): ChiffresUrbanisme {
  const lu = s.lecture_reglement?.statut === 'pret';
  const nonLu = s.regime === 'rnu' ? 'commune au RNU' : s.regime === 'carte_communale' ? 'carte communale' : !lu && !s.regles.length ? (s.lecture_reglement?.message ?? `statut ${s.lecture_reglement?.statut ?? 'inconnu'}`) : null;
  return chiffresUrbanisme({ regles: s.regles, non_resolues: s.non_resolues, reglement_non_lu: nonLu });
}

// ── Contrôle d'un gabarit ─────────────────────────────────────────────────────

export interface GabaritProjet {
  /** Niveaux hors sol (R+1 = 2). */
  niveaux?: number | null;
  /** Hauteur d'étage uniforme (m) ; ou `hauteurs_niveaux_m` niveau par niveau ; ou `hauteur_totale_m` mesurée. */
  hauteur_par_niveau_m?: number | null;
  hauteurs_niveaux_m?: readonly number[] | null;
  hauteur_totale_m?: number | null;
  /** Où la hauteur du gabarit est mesurée (par défaut : point le plus haut). */
  reference_hauteur?: 'egout' | 'acrotere' | 'faitage' | 'point_le_plus_haut' | null;
  /** Le dernier niveau est un attique (ou des combles) : admis en plus si le règlement le dit (« R+2+attique »). */
  attique?: boolean | null;
  emprise_m2?: number | null;
  surface_terrain_m2?: number | null;
  recul_voie_m?: number | null;
  recul_limites_m?: number | null;
  pleine_terre_m2?: number | null;
  surface_plancher_m2?: number | null;
}

export interface AlerteGabarit {
  /** « reglement » : règlement écrit non lu, aucun champ contrôlable. « contexte » (URBA-RUPTURES-1) : alerte de la
   *  synthèse (terrain déjà bâti, périmètre d'attente), hors valeurs chiffrées. */
  champ: ChampChiffre | 'reglement' | 'contexte';
  nature: 'depassement_a_verifier' | 'non_controle' | 'information';
  message: string;
  valeur_projet: number | null;
  valeur_reglement: number | null;
  unite: string;
  source: SourceChiffre | null;
}

export interface ControleGabarit {
  alertes: AlerteGabarit[];
  depassements: number;
  non_controles: number;
  hauteur_gabarit_m: number | null;
  message: string;
  mention: string;
}

const TOL = 0.005;
const pos = (v: number | null | undefined): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;

/** Hauteur du gabarit : mesurée, sinon somme des étages, sinon niveaux × hauteur d'étage. */
export function hauteurGabarit(g: GabaritProjet): number | null {
  if (pos(g.hauteur_totale_m)) return g.hauteur_totale_m;
  if (g.hauteurs_niveaux_m?.length && g.hauteurs_niveaux_m.every(pos)) return Math.round(g.hauteurs_niveaux_m.reduce((a, b) => a + b, 0) * 100) / 100;
  if (pos(g.niveaux) && pos(g.hauteur_par_niveau_m)) return Math.round(g.niveaux * g.hauteur_par_niveau_m * 100) / 100;
  return null;
}

const MENTION_CONTROLE = "Contrôle automatique et indicatif sur les seules valeurs chiffrées lues : il ne vaut ni instruction, ni avis de conformité. À vérifier par un professionnel.";

export function controlerGabarit(c: ChiffresUrbanisme, g: GabaritProjet): ControleGabarit {
  const alertes: AlerteGabarit[] = [];
  const push = (a: AlerteGabarit) => alertes.push(a);
  // URBA-RUPTURES-1 : alertes de contexte (absentes interrupteur éteint : aucun changement).
  for (const a of c.alertes_prealables ?? []) push(a);
  const nonChiffre = (champ: ChampChiffre) => c.non_chiffres.find((n) => n.champ === champ) ?? null;
  const pasLu = (champ: ChampChiffre, libelle: string, unite: string) => {
    const n = nonChiffre(champ);
    if (!n) return;
    push({ champ, nature: 'non_controle', message: `${libelle} : valeur non chiffrée dans le règlement lu — ${n.raison}${n.page !== null ? ` (${ref(n)})` : ''}. Non contrôlé : à demander à l'utilisateur ou à lire dans le règlement.`, valeur_projet: null, valeur_reglement: null, unite, source: null });
  };
  // Règlement non lu (PDF absent, chapitre trop long, RNU) : UNE alerte, pas une par champ.
  const nonLu = c.non_chiffres.find((n) => /^règlement écrit non lu/.test(n.raison));
  if (nonLu && !c.hauteur_max_m && !c.emprise_max_pct && !c.recul_voie_m && !c.recul_limites_m && !c.niveaux_max) {
    push({ champ: 'reglement', nature: 'non_controle', message: `Gabarit non contrôlé : ${nonLu.raison}.`, valeur_projet: null, valeur_reglement: null, unite: '', source: null });
    return { alertes, depassements: 0, non_controles: 1, hauteur_gabarit_m: hauteurGabarit(g), message: "Aucune valeur chiffrée lue : le gabarit n'a pas pu être contrôlé. À vérifier par un professionnel.", mention: MENTION_CONTROLE };
  }
  const H = hauteurGabarit(g);
  const detailH = pos(g.hauteur_totale_m) ? `${fr(H!)} m mesurés` : g.hauteurs_niveaux_m?.length ? `${fr(H!)} m (${g.hauteurs_niveaux_m.map(fr).join(' + ')} m)` : H !== null ? `${fr(H)} m (${g.niveaux} niveau(x) × ${fr(g.hauteur_par_niveau_m!)} m)` : '';

  // Hauteur
  const h = c.hauteur_max_m;
  if (h) {
    if (H === null) push({ champ: 'hauteur_max_m', nature: 'non_controle', message: `Hauteur du gabarit non fournie : non comparée aux ${fr(h.valeur)} m ${LIB_REFERENCE[h.reference]} (${ref(h.source)}).`, valeur_projet: null, valeur_reglement: h.valeur, unite: 'm', source: h.source });
    else if (H > h.valeur + TOL) {
      const refG = g.reference_hauteur ?? 'point_le_plus_haut';
      const nuance = (h.reference === 'egout' || h.reference === 'acrotere' || h.reference === 'egout_ou_acrotere') && (refG === 'point_le_plus_haut' || refG === 'faitage')
        ? ` La hauteur du gabarit est prise au point le plus haut, la règle ${LIB_REFERENCE[h.reference]} : l'écart réel peut être moindre (toiture en pente).` : '';
      push({ champ: 'hauteur_max_m', nature: 'depassement_a_verifier', message: `Hauteur du gabarit ${detailH} > ${fr(h.valeur)} m ${LIB_REFERENCE[h.reference]} (${ref(h.source)}) : dépassement à vérifier par un professionnel.${nuance}`, valeur_projet: H, valeur_reglement: h.valeur, unite: 'm', source: h.source });
    }
  } else pasLu('hauteur_max_m', 'Hauteur maximale', 'm');

  // Niveaux
  const nv = c.niveaux_max;
  if (nv) {
    if (!pos(g.niveaux)) push({ champ: 'niveaux_max', nature: 'non_controle', message: `Nombre de niveaux du gabarit non fourni : non comparé à ${nv.notation ?? `${nv.valeur} niveaux`} (${ref(nv.source)}).`, valeur_projet: null, valeur_reglement: nv.valeur, unite: 'niveaux', source: nv.source });
    else {
      const admis = nv.valeur + ((nv.attique || nv.combles) && g.attique ? 1 : 0);
      if (g.niveaux > admis) push({ champ: 'niveaux_max', nature: 'depassement_a_verifier', message: `Gabarit de ${g.niveaux} niveaux (R+${g.niveaux - 1}) > ${nv.notation ?? `${nv.valeur} niveaux`} (${ref(nv.source)}) : dépassement à vérifier par un professionnel.`, valeur_projet: g.niveaux, valeur_reglement: nv.valeur, unite: 'niveaux', source: nv.source });
    }
  } else if (nonChiffre('niveaux_max') && !h) pasLu('niveaux_max', 'Nombre de niveaux maximal', 'niveaux');

  // Emprise
  const em = c.emprise_max_pct;
  if (em) {
    if (!pos(g.emprise_m2) || !pos(g.surface_terrain_m2) || g.surface_terrain_m2 === 0) push({ champ: 'emprise_max_pct', nature: 'non_controle', message: `Emprise du gabarit ou surface du terrain non fournie : non comparée aux ${fr(em.valeur)} % (${ref(em.source)}).`, valeur_projet: null, valeur_reglement: em.valeur, unite: '%', source: em.source });
    else {
      const pct = (g.emprise_m2 / g.surface_terrain_m2) * 100;
      if (pct > em.valeur + TOL) push({ champ: 'emprise_max_pct', nature: 'depassement_a_verifier', message: `Emprise du gabarit ${fr(g.emprise_m2)} m² = ${fr(pct)} % du terrain (${fr(g.surface_terrain_m2)} m²) > ${fr(em.valeur)} % (${ref(em.source)}), soit ${fr(em.valeur * g.surface_terrain_m2 / 100)} m² : dépassement à vérifier par un professionnel.`, valeur_projet: Math.round(pct * 100) / 100, valeur_reglement: em.valeur, unite: '%', source: em.source });
    }
  } else pasLu('emprise_max_pct', 'Emprise au sol maximale', '%');

  // Recul sur voie
  const rv = c.recul_voie_m;
  if (rv) {
    if (rv.mesure && /axe/i.test(rv.mesure)) push({ champ: 'recul_voie_m', nature: 'non_controle', message: `Recul de ${fr(rv.valeur)} m mesuré depuis l'axe de la voie (${ref(rv.source)}) : la largeur de voie est nécessaire, non comparé.`, valeur_projet: g.recul_voie_m ?? null, valeur_reglement: rv.valeur, unite: 'm', source: rv.source });
    else if (!pos(g.recul_voie_m)) push({ champ: 'recul_voie_m', nature: 'non_controle', message: `Recul du gabarit sur la voie non fourni : non comparé aux ${fr(rv.valeur)} m (${ref(rv.source)}).`, valeur_projet: null, valeur_reglement: rv.valeur, unite: 'm', source: rv.source });
    else if (rv.valeur === 0 && g.recul_voie_m > TOL) push({ champ: 'recul_voie_m', nature: 'information', message: `Le règlement cite une implantation ${rv.mesure ?? 'à l’alignement'} (${ref(rv.source)}) ; le gabarit est en recul de ${fr(g.recul_voie_m)} m : à vérifier par un professionnel.`, valeur_projet: g.recul_voie_m, valeur_reglement: 0, unite: 'm', source: rv.source });
    else if (g.recul_voie_m + TOL < rv.valeur) push({ champ: 'recul_voie_m', nature: 'depassement_a_verifier', message: `Recul du gabarit sur la voie ${fr(g.recul_voie_m)} m < ${fr(rv.valeur)} m (${ref(rv.source)}) : dépassement à vérifier par un professionnel.`, valeur_projet: g.recul_voie_m, valeur_reglement: rv.valeur, unite: 'm', source: rv.source });
  } else pasLu('recul_voie_m', 'Recul sur voie', 'm');

  // Retrait sur limites (fixe, ou prospect calculé avec la hauteur du gabarit)
  const rl = c.recul_limites_m;
  if (rl) {
    if (rl.type === 'implantation_sur_limite') {
      if (pos(g.recul_limites_m) && g.recul_limites_m > TOL) push({ champ: 'recul_limites_m', nature: 'information', message: `Le règlement cite une implantation ${rl.mesure ?? 'sur limite'} (${ref(rl.source)}) ; le gabarit est en retrait de ${fr(g.recul_limites_m)} m : à vérifier par un professionnel.`, valeur_projet: g.recul_limites_m, valeur_reglement: 0, unite: 'm', source: rl.source });
    } else {
      let exige = rl.valeur;
      let detail = rl.valeur !== null ? `${fr(rl.valeur)} m` : '';
      if (rl.type === 'prospect' && rl.prospect && H !== null) {
        const p = rl.prospect.diviseur ? H / rl.prospect.diviseur : rl.prospect.soustrait_m !== null ? H - rl.prospect.soustrait_m : null;
        if (p !== null) {
          exige = Math.round(Math.max(p, rl.valeur ?? 0) * 100) / 100;
          detail = `${fr(exige)} m (prospect « ${rl.formule} » avec H = ${fr(H)} m${rl.valeur !== null ? `, minimum ${fr(rl.valeur)} m` : ''})`;
        }
      }
      const hAuMin = rl.type === 'prospect' && rl.prospect && rl.valeur !== null
        ? (rl.prospect.diviseur ? rl.valeur * rl.prospect.diviseur : rl.valeur + (rl.prospect.soustrait_m ?? 0)) : null;
      const noteMin = hAuMin !== null ? ` Au retrait minimal de ${fr(rl.valeur!)} m, ce prospect limite la hauteur à ${fr(hAuMin)} m.` : '';
      const noteH = rl.type === 'prospect' ? ' (H du gabarit prise au point le plus haut : la règle se calcule point par point.)' : '';
      if (exige === null) push({ champ: 'recul_limites_m', nature: 'non_controle', message: `Prospect « ${rl.formule} » (${ref(rl.source)}) : hauteur du gabarit non fournie, retrait exigé non calculé.`, valeur_projet: g.recul_limites_m ?? null, valeur_reglement: null, unite: 'm', source: rl.source });
      else if (!pos(g.recul_limites_m)) push({ champ: 'recul_limites_m', nature: 'non_controle', message: `Retrait du gabarit sur les limites séparatives non fourni : il doit être d'au moins ${detail} (${ref(rl.source)}).${noteMin}${noteH}`, valeur_projet: null, valeur_reglement: exige, unite: 'm', source: rl.source });
      else if (g.recul_limites_m + TOL < exige) push({ champ: 'recul_limites_m', nature: 'depassement_a_verifier', message: `Retrait du gabarit sur les limites ${fr(g.recul_limites_m)} m < ${detail} (${ref(rl.source)}) : dépassement à vérifier par un professionnel.${noteMin}${noteH}`, valeur_projet: g.recul_limites_m, valeur_reglement: exige, unite: 'm', source: rl.source });
    }
  } else pasLu('recul_limites_m', 'Retrait sur limites séparatives', 'm');

  // Pleine terre (minimum)
  const pt = c.pleine_terre_pct;
  if (pt && pos(g.pleine_terre_m2) && pos(g.surface_terrain_m2) && g.surface_terrain_m2 > 0) {
    const pct = (g.pleine_terre_m2 / g.surface_terrain_m2) * 100;
    if (pct + TOL < pt.valeur) push({ champ: 'pleine_terre_pct', nature: 'depassement_a_verifier', message: `Pleine terre du projet ${fr(g.pleine_terre_m2)} m² = ${fr(pct)} % du terrain < ${fr(pt.valeur)} % minimum (${ref(pt.source)}) : insuffisance à vérifier par un professionnel.`, valeur_projet: Math.round(pct * 100) / 100, valeur_reglement: pt.valeur, unite: '%', source: pt.source });
  } else if (pt && pos(g.emprise_m2) && pos(g.surface_terrain_m2) && g.surface_terrain_m2 > 0 && 100 - (g.emprise_m2 / g.surface_terrain_m2) * 100 + TOL < pt.valeur) {
    push({ champ: 'pleine_terre_pct', nature: 'depassement_a_verifier', message: `Même sans voirie ni stationnement, le terrain hors emprise (${fr(100 - (g.emprise_m2 / g.surface_terrain_m2) * 100)} %) est inférieur aux ${fr(pt.valeur)} % de pleine terre exigés (${ref(pt.source)}) : à vérifier par un professionnel.`, valeur_projet: null, valeur_reglement: pt.valeur, unite: '%', source: pt.source });
  }

  // COS
  const cos = c.cos;
  if (cos && pos(g.surface_plancher_m2) && pos(g.surface_terrain_m2) && g.surface_terrain_m2 > 0 && g.surface_plancher_m2 / g.surface_terrain_m2 > cos.valeur + TOL) {
    push({ champ: 'cos', nature: 'depassement_a_verifier', message: `Surface de plancher ${fr(g.surface_plancher_m2)} m² / terrain ${fr(g.surface_terrain_m2)} m² = ${fr(g.surface_plancher_m2 / g.surface_terrain_m2)} > COS ${fr(cos.valeur)} (${ref(cos.source)}) : dépassement à vérifier (COS supprimé pour les PLU par la loi ALUR : vérifier qu'il s'applique).`, valeur_projet: Math.round((g.surface_plancher_m2 / g.surface_terrain_m2) * 100) / 100, valeur_reglement: cos.valeur, unite: '', source: cos.source });
  }

  const depassements = alertes.filter((a) => a.nature === 'depassement_a_verifier').length;
  const nonCtrl = alertes.filter((a) => a.nature === 'non_controle').length;
  const message = depassements
    ? `${depassements} dépassement(s) à vérifier par un professionnel${nonCtrl ? ` ; ${nonCtrl} point(s) non contrôlé(s)` : ''}. Le gabarit n'est pas corrigé automatiquement.`
    : `Aucun dépassement détecté sur les valeurs chiffrées lues${nonCtrl ? ` ; ${nonCtrl} point(s) non contrôlé(s)` : ''}. Cela ne vaut pas validation : à vérifier par un professionnel.`;
  return { alertes, depassements, non_controles: nonCtrl, hauteur_gabarit_m: H, message, mention: MENTION_CONTROLE };
}
