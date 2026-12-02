// supabase/functions/_shared/urbanisme/gabarit.ts
// =============================================================
// URBA-2 — RÈGLES DE GABARIT SUR RUE lues dans le règlement écrit : bandes de constructibilité (épannelage) et
// hauteur relative à la largeur de la voie (prospect sur voie : « H ≤ L », « H ≤ L + 2 m », « H ≤ 1,5 L »,
// « la hauteur ne peut excéder la distance … à l'alignement opposé »). Module PUR, déterministe.
//
// Même discipline que regles.ts : une règle n'est retenue que si l'extrait la porte, dans un article du thème
// « hauteur » ou « voies » (titre, ou numérotation R.123-9 d'un article préfixé d'une zone) ; article, page et
// extrait mot pour mot ; phrase d'exception (« toutefois », « sauf ») listée, jamais prise pour la règle.
// La définition de L (largeur de la voie, entre alignements, ou distance à l'alignement opposé) se lit dans le
// lexique : elle est citée, le calcul reste une HYPOTHÈSE écrite.
// =============================================================

import { phrases, tronconsArticles, type Citation, type PageLue } from './regles.ts';

export interface BandeConstructibilite {
  nom: 'principale' | 'secondaire' | 'unique';
  /** Profondeur de la bande comptée depuis l'alignement (ou la limite de voie), en mètres. */
  profondeur_m: number;
  /** Hauteur maximale écrite DANS la phrase de la bande, sinon null (la hauteur de zone s'applique). */
  hauteur_max_m: number | null;
  /** Hauteur au-delà de la bande, si elle est écrite dans la même phrase ou la suivante. */
  hauteur_au_dela_m: number | null;
  citation: Citation;
}

export interface HauteurRelativeVoie {
  /** H ≤ coefficient × L + ajout. */
  coefficient: number;
  ajout_m: number;
  /** Ce que L désigne d'après l'extrait (« largeur de la voie », « distance à l'alignement opposé »…). */
  definition_l: string;
  citation: Citation;
}

export interface Gabarit {
  bandes: BandeConstructibilite[];
  hauteur_voie: HauteurRelativeVoie | null;
  /** Autres valeurs ou phrases d'exception trouvées : listées, non retenues. */
  alternatives: Array<{ texte: string; page: number | null }>;
}

const plat = (t: string) => t.replace(/\s+/g, ' ').trim();
const nombre = (s: string) => Number(s.replace(',', '.'));
const RE_EXCEPTION = /\b(toutefois|sauf|à l.exception|except[ée]|peu(?:t|vent) (?:toutefois )?[êe]tre (?:admise?s?|autoris[ée]e?s?)|d[ée]rogation|cependant|n[ée]anmoins)\b/i;

const RE_BANDE = /\bbande\s+(?:de\s+constructibilit[ée]\s+|constructible\s+|d.implantation\s+)?(principale|secondaire)?[^.;]{0,60}?(?:de|d.une profondeur (?:maximale )?de|profonde de|sur une profondeur de)\s+(\d{1,3}(?:[.,]\d{1,2})?)\s*(?:m\b|m[èe]tres?)/i;
const RE_BANDE_INV = /(\d{1,3}(?:[.,]\d{1,2})?)\s*(?:m\b|m[èe]tres?)\s+(?:de profondeur\s+)?(?:compt[ée]e?s?|mesur[ée]e?s?)\s+(?:à partir|depuis)\s+de\s+l.alignement/i;
const RE_HAUTEUR_DANS = /hauteur[^.;]{0,80}?(\d{1,3}(?:[.,]\d{1,2})?)\s*(?:m\b|m[èe]tres?)/i;
const RE_AU_DELA = /(?:au-del[àa]|en dehors|hors)\s+de\s+(?:cette|la)\s+bande[^.;]{0,160}?hauteur[^.;]{0,80}?(\d{1,3}(?:[.,]\d{1,2})?)\s*(?:m\b|m[èe]tres?)/i;

/** « H ≤ L », « H = L + 2 m », « H ≤ 1,5 L », « hauteur … ne peut excéder la largeur de la voie (+ 2 m) ». */
const RE_H_L_FORMULE = /\bH\s*(?:≤|<=|=|<|ne\s+(?:doit|peut)\s+(?:pas\s+)?exc[ée]der)\s*(?:(\d(?:[.,]\d{1,2})?)\s*(?:[x×*]\s*)?)?L\b(?:\s*([+-])\s*(\d{1,2}(?:[.,]\d{1,2})?)\s*m?)?/;
const RE_H_L_TEXTE = /hauteur[^.;]{0,120}?(?:ne\s+(?:doit|peut)\s+(?:pas\s+)?(?:exc[ée]der|d[ée]passer)|inf[ée]rieure?\s+ou\s+[ée]gale?\s+[àa]|au\s+plus\s+[ée]gale?\s+[àa])\s+(?:(\d(?:[.,]\d{1,2})?)\s*fois\s+)?(?:la\s+)?(largeur\s+(?:de\s+la\s+voie|de\s+l.emprise(?:\s+publique)?|entre\s+alignements)|distance\s+(?:horizontale\s+)?(?:qui\s+)?(?:la\s+)?s[ée]pare[^.;]{0,60}?alignement\s+oppos[ée]|distance\s+(?:horizontale\s+)?[^.;]{0,40}?alignement\s+oppos[ée])(?:[^.;]{0,30}?(?:major[ée]e?|augment[ée]e?)\s+de\s+(\d{1,2}(?:[.,]\d{1,2})?)\s*m)?/i;

/**
 * @param pagesThematiques pages des fiches d'indices d'un PLUi (hauteur, voies, emprise) : sans titre d'article, elles
 *        sont lues comme du bon thème (même source que regles.ts, `indices`).
 */
export function extraireGabarit(p: { pages: readonly PageLue[]; document: { libelle: string; url: string | null }; pagesThematiques?: readonly number[] }): Gabarit {
  const bandes: BandeConstructibilite[] = [];
  let hauteurVoie: HauteurRelativeVoie | null = null;
  const alternatives: Gabarit['alternatives'] = [];
  const citer = (t: { page: number; article: string | null }, ph: string): Citation => ({
    document: p.document.libelle, article: t.article, page: t.page, extrait: plat(ph).slice(0, 300),
    lien: p.document.url && /^https:\/\//.test(p.document.url) ? `${p.document.url.split('#')[0]}#page=${t.page}` : null,
  });
  for (const t of tronconsArticles(p.pages)) {
    // URBA-3 : la bande constructible peut être écrite dans l'article des limites séparatives (« Les constructions doivent
    // s'implanter dans une bande constructible principale de 30 mètres », Lyon UPr1 § 2.2.1.1 p. 407) — seulement sous
    // cette forme d'OBLIGATION (« peuvent s'implanter sur les limites dans une bande de 25 m » n'est pas une bande).
    const thematique = t.theme === 'hauteur' || t.theme === 'voies' || t.theme === 'emprise' || t.theme === 'limites' || (t.theme === null && (p.pagesThematiques ?? []).includes(t.page));
    if (!thematique) continue;
    const ph = phrases(t.texte);
    ph.forEach((s, i) => {
      const exception = RE_EXCEPTION.test(s);
      // Bandes de constructibilité.
      const b = t.theme === 'limites' && !/doi(?:t|vent)\s+s.implanter\s+dans\s+une\s+bande/i.test(s) ? null : RE_BANDE.exec(s);
      const bi = b || t.theme === 'limites' ? null : (/\bbande\b/i.test(s) ? RE_BANDE_INV.exec(s) : null);
      if (b || bi) {
        if (exception) { alternatives.push({ texte: plat(s).slice(0, 240), page: t.page }); return; }
        const profondeur = nombre(b ? b[2] : bi![1]);
        const nom = (b?.[1]?.toLowerCase() as 'principale' | 'secondaire' | undefined) ?? 'unique';
        if (profondeur > 0 && profondeur <= 80 && !bandes.some((x) => x.nom === nom && x.profondeur_m === profondeur)) {
          const h = RE_HAUTEUR_DANS.exec(s.replace(b ? b[0] : bi![0], ''));
          const suite = `${s} ${ph[i + 1] ?? ''}`;
          const ad = RE_AU_DELA.exec(suite);
          bandes.push({ nom, profondeur_m: profondeur, hauteur_max_m: h ? nombre(h[1]) : null, hauteur_au_dela_m: ad ? nombre(ad[1]) : null, citation: citer(t, ad && !RE_AU_DELA.test(s) ? suite : s) });
        }
      }
      // Hauteur relative à la voie.
      if (t.theme !== 'emprise' && t.theme !== 'limites' && (t.theme === 'hauteur' || /hauteur/i.test(s))) {
        const f = RE_H_L_FORMULE.exec(s);
        const x = f ? null : RE_H_L_TEXTE.exec(s);
        if (f || x) {
          if (exception || hauteurVoie) { alternatives.push({ texte: plat(s).slice(0, 240), page: t.page }); return; }
          const coef = f ? (f[1] ? nombre(f[1]) : 1) : (x![1] ? nombre(x![1]) : 1);
          const ajout = f ? (f[3] ? (f[2] === '-' ? -1 : 1) * nombre(f[3]) : 0) : (x![3] ? nombre(x![3]) : 0);
          const defL = f ? 'L (définition à lire au lexique du règlement)' : plat(x![2]);
          if (coef > 0 && coef <= 4) hauteurVoie = { coefficient: coef, ajout_m: ajout, definition_l: defL, citation: citer(t, s) };
        }
      }
    });
  }
  return { bandes: bandes.slice(0, 4), hauteur_voie: hauteurVoie, alternatives: alternatives.slice(0, 10) };
}
