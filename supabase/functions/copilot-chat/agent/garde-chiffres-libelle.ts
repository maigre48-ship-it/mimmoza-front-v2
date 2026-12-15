// supabase/functions/copilot-chat/agent/garde-chiffres-libelle.ts
// =============================================================
// GARDE-CHIFFRES-2 (13/12/2026) — rapprochement des chiffres par VALEUR et par NATURE (libellé).
//
// Constat (GARDE-CHIFFRES-1, limite connue) : la garde de fin de tour rapproche les chiffres par valeur seulement ;
// « 60 % LLS » (tiré de la mémoire du projet, essai d'Ascain du 13/12) passait parce que « 60 % du plafond » figure dans
// la sortie de comparer_trois_programmes — et parce que la même sortie REDIT la part proposée par l'assistant dans la
// liste des « valeurs écartées par le code ».
//
// Ce module est PUR (aucun réseau, aucun modèle, aucune base). Il fournit :
//   · FAMILLES               : petite table EXPLICITE de 15 familles de libellés (LLS, charge foncière, prix de vente /
//                              marché, marge, emprise / CES, hauteur, TVA, CA, coût des travaux, surface de plancher,
//                              espaces libres, loyer / rendement, frais d'acquisition, frais et honoraires, taxes) ;
//   · natureDuChiffre        : la famille du libellé le plus proche d'un chiffre (même cellule, même membre de phrase ;
//                              à défaut, l'en-tête de ligne d'un tableau), et s'il est dit NON appliqué (« n'a pas pu être
//                              intégrée », « écartée », « faute de ») ;
//   · occurrencesDesSources  : chaque nombre des sources avec SA famille, son unité écrite (%, €, m²) et s'il figure dans
//                              une mention de valeur ÉCARTÉE / proposée par l'assistant (jamais une source affirmative).
// Règle (appliquée par garde-chiffres.ts) : un chiffre du texte qui porte une famille F n'est sourcé que par une
// occurrence de même valeur dont la famille est F OU qui n'a pas de libellé reconnaissable (prudence : valeur seule),
// d'unité compatible, et non écartée (sauf si le texte lui-même dit la valeur non appliquée). Un chiffre du texte SANS
// libellé reconnaissable garde la règle de la version 1 (valeur seule).
// Sous-interrupteur COPILOT_GARDE_CHIFFRES_LIBELLE=actif — sans effet si COPILOT_GARDE_CHIFFRES est éteint.
// =============================================================

import { valeurInterrupteur } from "../../_shared/config/interrupteurs.ts";
export const INTERRUPTEUR_GARDE_CHIFFRES_LIBELLE = 'COPILOT_GARDE_CHIFFRES_LIBELLE';

const lecteurEnv = (k: string): string | undefined => {
  try { return typeof Deno !== 'undefined' ? Deno.env.get(k) : undefined; } catch { return undefined; }
};

/** Vrai seulement si la garde (COPILOT_GARDE_CHIFFRES) ET le sous-interrupteur valent exactement « actif ». */
export function gardeChiffresLibelleActif(lire: (k: string) => string | undefined = lecteurEnv): boolean {
  return valeurInterrupteur(lire, 'COPILOT_GARDE_CHIFFRES') === 'actif' && valeurInterrupteur(lire, INTERRUPTEUR_GARDE_CHIFFRES_LIBELLE) === 'actif';
}

export interface Famille { id: string; libelle: string; motif: RegExp }
type FamilleCompilee = { f: Famille; g: RegExp };

// Motifs écrits sur le texte NORMALISÉ (minuscules, sans accents, « _ » → espace, « ’ » → « ' », « ² » → « 2 »), donc
// valables pour les clés JSON (« part_lls_pct ») comme pour la prose (« logements sociaux »). L'ordre départage deux
// libellés à la même distance.
export const FAMILLES: readonly Famille[] = [
  { id: 'lls', libelle: 'LLS / logements sociaux', motif: /\blls\b|logements? (?:locatifs? )?sociaux|logement social|\bsociau?x?\b|\bsociales?\b|mixite|\bsru\b|bailleurs?\b|\bplai\b|\bpls\b|\bbrs\b/ },
  { id: 'charge_fonciere', libelle: 'charge foncière', motif: /charges? foncieres?|prix (?:du |de |d'un )?(?:terrain|foncier)|(?:prix d')?acquisition (?:du )?(?:terrain|foncier)|cout (?:du )?foncier|\bfoncier\b|valeur du terrain/ },
  { id: 'prix_vente', libelle: 'prix de vente / marché', motif: /prix (?:de |du |de la |des )?(?:vente|sortie|neuf|vefa|logements?|marche|moyens?|medians?|m2|au m2)|prix (?:moyen|median)|\bprix m2\b|valeur venale|\bdvf\b|medianes?\b|\bprix\b/ },
  { id: 'marge', libelle: 'marge', motif: /marges? (?:nette |brute )?(?:sur |du |de )(?:le )?ca\b|\bmarges?\b|\bmargin\b|benefice/ },
  { id: 'emprise_ces', libelle: 'emprise / CES', motif: /emprises?\b|\bces\b|coefficient d'emprise/ },
  { id: 'hauteur', libelle: 'hauteur', motif: /hauteurs?\b|\begout\b|faitage|acrotere/ },
  { id: 'tva', libelle: 'TVA', motif: /\btva\b|\bvat\b/ },
  { id: 'ca', libelle: "chiffre d'affaires", motif: /\bca\b|chiffre d'affaires|chiffre affaires|recettes?\b/ },
  { id: 'cout_travaux', libelle: 'coût des travaux', motif: /couts? (?:des |de |de la |du )?(?:travaux|construction|batiment|chantier)|cout travaux|cout construction|cout eur m2|cout m2|\btravaux\b/ },
  // « plafond » seul n'est PAS un libellé (plafond d'emprise, plafond fiscal, plafonds d'appels de fonds…).
  { id: 'sdp_plafond', libelle: 'surface de plancher', motif: /surfaces? de plancher|\bsdp\b|plafond de (?:surface de plancher|sdp)|utilisation (?:du )?plafond|constructibilite|\bcos\b|densite/ },
  { id: 'espaces_libres', libelle: 'espaces libres', motif: /espaces? (?:libres?|verts?)|pleine terre|vegetalis/ },
  { id: 'loyer', libelle: 'loyer / rendement', motif: /loyers?\b|rendements?\b|rentabilite/ },
  { id: 'frais_acquisition', libelle: "frais d'acquisition", motif: /notaires?\b|frais d'acquisition|droits de mutation|\bdmto\b|emoluments?|\bcsi\b/ },
  { id: 'frais_honoraires', libelle: 'frais et honoraires', motif: /honoraires?|commercialisation|frais (?:de structure|financiers|de gestion|de commercialisation)|\bmoe\b|\bbet\b|maitrise d'oeuvre|assurances?/ },
  { id: 'taxes', libelle: 'taxes', motif: /taxes? d'amenagement|taxes? foncieres?|redevance d'archeologie|redevance archeologique/ },
];

// ── Normalisation à longueur constante (les positions restent celles du texte d'origine) ─────────────────────
const CAR: Record<string, string> = { '_': ' ', '’': "'", '‘': "'", '²': '2', ' ': ' ', ' ': ' ', '\t': '\t' };
const cache = new Map<string, string>();
function normCar(c: string): string {
  const d = cache.get(c);
  if (d !== undefined) return d;
  let r = CAR[c];
  if (r === undefined) {
    const code = c.charCodeAt(0);
    if (code >= 0xd800 && code <= 0xdfff) r = c;
    else { const n = c.normalize('NFD')[0].toLowerCase(); r = n.length === 1 ? n : c; }
  }
  cache.set(c, r);
  return r;
}
/** Minuscules, sans accents, « _ » → espace ; MÊME longueur que l'entrée (une unité UTF-16 pour une). */
export function normaliser(s: string): string {
  let o = '';
  for (let i = 0; i < s.length; i++) o += normCar(s[i]);
  return o;
}

// ── Fenêtres de voisinage ──────────────────────────────────────────────────────────────────────────────────────
// Fin de membre de phrase : saut de ligne (réel ou échappé dans un JSON), frontière d'objet ou de tableau JSON, virgule
// avant une clé JSON (crochets seulement collés à du JSON : « [source : …] » n'en est pas une), cellule de tableau
// (| ou tabulation), point-virgule, point de fin de phrase (hors abréviations).
const RE_BORNE = /\n|\\n|,"|[{}|\t;]|\[(?=["{\d])|(?<=["}\d])\]|(?<!\b(?:art|p|cf|env|min|max|n|no|nb|etc|vol|ex|M|Mme|av|bd))\.\s+(?=[A-ZÀ-Ý«"(])/g;
// Même chose sans les cellules (pour la négation et les valeurs écartées, qui portent sur le membre de phrase).
const RE_BORNE_PHRASE = /\n|\\n|,"|[{}]|\[(?=["{\d])|(?<=["}\d])\]|(?<!\b(?:art|p|cf|env|min|max|n|no|nb|etc|vol|ex|M|Mme|av|bd))\.\s+(?=[A-ZÀ-Ý«"(])/g;

function debutFenetre(orig: string, a: number, largeur: number, re: RegExp): number {
  const d = Math.max(0, a - largeur);
  const morceau = orig.slice(d, a);
  let fin = -1;
  re.lastIndex = 0;
  for (const m of morceau.matchAll(re)) fin = (m.index ?? 0) + m[0].length;
  return fin < 0 ? d : d + fin;
}
function finFenetre(orig: string, b: number, largeur: number, re: RegExp): number {
  const morceau = orig.slice(b, b + largeur);
  re.lastIndex = 0;
  const m = re.exec(morceau);
  re.lastIndex = 0;
  return b + (m ? (m.index ?? 0) : morceau.length);
}

const AVANT_MAX = 80;
// Montant au m² (« 2 145 €/m² SDP », « 1 850 €/m² de SDP ») : la base de l'unité n'est pas la nature du montant. Pour
// une surface (« 960 m² de surface de plancher »), elle l'est : rien n'est effacé.
const BASE_UNITE = /^(?:\s*(?:k€|m€|€|euros?|eur|ht|ttc|hors taxes?|\/\s*m2|par m2|le m2|du m2|\)|\*))*\s*(?:de |d')?(?:sdp|shab|su|surface de plancher|surface habitable)\b/;
const COMPILEES: FamilleCompilee[] = FAMILLES.map((f) => ({ f, g: new RegExp(f.motif.source, 'g') }));
const BORNE = new RegExp(RE_BORNE.source, 'g');
// Après le chiffre, le libellé ne se cherche pas au-delà d'une virgule (« 5 500 €/m², foncier 500 100 € ») ni d'un
// élément de liste suivant (« '6 000 €', 'marge…' »).
const BORNE_APRES = new RegExp(`${RE_BORNE.source}|\\set\\s|,\\s|['"]\\s*,|[×=+]`, 'g');
// Avant le chiffre, une énumération de chiffres (« notaire 7,5 %, MOE 10 % ») : le libellé du chiffre précédent ne compte pas.
const BORNE_AVANT = new RegExp(`${RE_BORNE.source}|×|(?<=\\d\\s?(?:%|€|k€|M€|m²|m2|ha|ans?|mois|logements?|places?)?)\\s?[,;]\\s`, 'g');
const BORNE_PHRASE = new RegExp(RE_BORNE_PHRASE.source, 'g');
const APRES_MAX = 40;

/** Famille du libellé le plus proche de [a, b) dans `orig`, ou null (seul le voisinage est normalisé). */
export function familleEn(orig: string, a: number, b: number): Famille | null {
  const da = debutFenetre(orig, a, AVANT_MAX, BORNE_AVANT);
  const fb = finFenetre(orig, b, APRES_MAX, BORNE_APRES);
  // Clé JSON d'un montant (« cout_eur_m2_sdp ») : la base « sdp / shab / su » n'est pas sa nature non plus.
  const avant = normaliser(orig.slice(da, a)).replace(/"?[^"]*"\s*:\s*$/, (cle) => (/\beur\b|€/.test(cle) ? cle.replace(/\b(?:sdp|shab|su)\b/g, (x) => ' '.repeat(x.length)) : cle));
  // « €/m² SDP », « m² de SHAB » : la base de l'unité n'est pas la nature du chiffre (effacée, positions gardées).
  const apresBrut = normaliser(orig.slice(b, fb));
  const montant = /€|eur/.test(orig.slice(a, b)) || /^\s*(?:k€|m€|€|euros?\b|eur\b)/.test(apresBrut);
  const apres = montant ? apresBrut.replace(BASE_UNITE, (m) => ' '.repeat(m.length)) : apresBrut;
  // 1. Avant le chiffre (même cellule, même membre de phrase) : le plus proche.
  let meilleure: Famille | null = null, dist = Infinity;
  for (const { f, g } of COMPILEES) {
    for (const m of avant.matchAll(g)) { const d = avant.length - ((m.index ?? 0) + m[0].length); if (d < dist) { dist = d; meilleure = f; } }
  }
  // 2. Juste après, s'il est plus proche (« 60 % LLS », « 60 % du plafond »).
  let apresF: Famille | null = null, distApres = Infinity;
  for (const { f } of COMPILEES) { const m = f.motif.exec(apres); if (m && (m.index ?? 0) < distApres) { distApres = m.index ?? 0; apresF = f; } }
  if (meilleure && dist <= distApres) return meilleure;
  // 3. Tableau, rien avant dans la cellule : l'en-tête de la ligne (première cellule) prime sur ce qui suit le chiffre.
  if (!meilleure) { const e = enteteDeLigne(orig, a, b); if (e) return e; }
  return apresF ?? meilleure;
}

function enteteDeLigne(orig: string, a: number, b: number): Famille | null {
  // Ligne courante, bornée à 2 000 caractères de part et d'autre (une ligne plus longue n'est pas un tableau lisible).
  const d0 = Math.max(0, a - 2000);
  const avantLigne = orig.slice(d0, a).split(/\n|\\n/);
  const apresLigne = orig.slice(b, b + 2000).split(/\n|\\n/);
  const debutTrouve = avantLigne.length > 1 || d0 === 0;
  const finTrouvee = apresLigne.length > 1 || b + 2000 >= orig.length;
  if (!debutTrouve || !finTrouvee) return null;
  const ligne = `${avantLigne[avantLigne.length - 1]}${orig.slice(a, b)}${apresLigne[0]}`;
  if ((ligne.match(/\t|\|/g) ?? []).length < 2) return null;
  const entete = ligne.split(/\t|\|/).map((x) => x.trim()).find((x) => x.length > 0);
  if (!entete || /\d/.test(entete)) return null;
  const n = normaliser(entete);
  for (const f of FAMILLES) if (f.motif.test(n)) return f;
  return null;
}

// Le texte du modèle dit la valeur NON appliquée (« n'a pas pu être intégrée », « écartée ») : une mention « écartée »
// de la même valeur dans une sortie d'outil la source alors bien.
const RE_NIE = /pas (?:pu )?(?:ete |etre )?(?:integree?s?|appliquee?s?|retenue?s?|prise?s? en compte)|non (?:integree?s?|appliquee?s?|retenue?s?)|\becartee?s?\b|faute de/;
// Sortie d'outil : valeur proposée par l'assistant et écartée par le code — jamais une source affirmative.
const RE_ECARTEE = /\becartee?s?\b|valeurs? proposees?|part proposee|proposee?s? par l'assistant|non appliquee?s?|n'est pas appliquee?|ne s'applique pas/;

function membre(orig: string, a: number, b: number, avant = 160, apres = 260): string {
  const da = debutFenetre(orig, a, avant, BORNE_PHRASE);
  const fb = finFenetre(orig, b, apres, BORNE_PHRASE);
  return normaliser(orig.slice(da, a)) + ' # ' + normaliser(orig.slice(b, fb));
}

/** Élément de liste (« - … ») placé sous un titre de valeurs écartées (on remonte au plus 3 000 caractères). */
function sousTitreEcarte(orig: string, a: number): boolean {
  const d0 = Math.max(0, a - 3000);
  const lignes = orig.slice(d0, a).split(/\n|\\n/);
  const courante = lignes.pop() ?? '';
  if (!/^\s*(?:[-*•]|\d+[.)])\s/.test(courante)) return false;
  for (let k = lignes.length - 1; k >= 0; k--) {
    if (/^\s*(?:[-*•]|\d+[.)])\s/.test(lignes[k])) continue;
    return RE_ECARTEE.test(normaliser(lignes[k]));
  }
  return false;
}

export interface Nature { famille: Famille | null; nie: boolean }

/** Nature d'un chiffre du texte du modèle (positions dans le texte nettoyé `orig`). */
export function natureDuChiffre(orig: string, a: number, b: number): Nature {
  return { famille: familleEn(orig, a, b), nie: RE_NIE.test(membre(orig, a, b, 160, 260)) };
}

export type GenreSource = 'euro' | 'pourcent' | 'surface' | null;
export interface OccurrenceSource { valeur: number; ecrit: string; famille: string | null; genre: GenreSource; ecartee: boolean }

const ESP = '[ \\u00a0\\u202f]';
const RE_NB_SOURCE = new RegExp(`\\d{1,3}(?:${ESP}\\d{3})+(?:,\\d+)?(?![\\d])|\\d+(?:[.,]\\d+)?(?:e[+-]?\\d+)?`, 'g');
const SUFFIXES_ADMIS = /^(?:m2|m²|m|ha|k|ke|keur|eur|euros?|ht|ttc|pct|ans?|mois|e|x)$/i;

function lire(ecrit: string): number {
  const t = ecrit.replace(/[   ]/g, '');
  return Number(t.replace(',', '.'));
}

/**
 * Nombres des sources avec leur nature. Exclus d'emblée : chiffres collés à un identifiant (« c60f5 », « T5 », « UC2a »),
 * qui ne sont pas des valeurs.
 */
export function occurrencesDesSources(sources: readonly string[], retenir: (valeur: number) => boolean = () => true): OccurrenceSource[] {
  const res: OccurrenceSource[] = [];
  for (const s of sources) {
    if (!s) continue;
    for (const m of s.matchAll(RE_NB_SOURCE)) {
      const a = m.index ?? 0, b = a + m[0].length;
      const prec = s[a - 1] ?? '';
      if (/[A-Za-z_À-ÿ\d.]/.test(prec)) continue;          // collé à un mot, un identifiant ou un autre nombre
      const suite = /^[A-Za-zÀ-ÿ²]+/.exec(s.slice(b))?.[0];
      if (suite && !SUFFIXES_ADMIS.test(suite)) continue;
      const valeur = lire(m[0]);
      if (!Number.isFinite(valeur)) continue;
      // Seules les valeurs voisines d'un chiffre à contrôler sont qualifiées (coût : la nature se lit à la demande).
      const parts = /^\d+,\d+$/.test(m[0]) ? m[0].split(',').map(Number) : [];
      if (!retenir(Math.abs(valeur)) && !parts.some(retenir)) continue;
      const apres = s.slice(b, b + 14);
      const genre: GenreSource = /^\s?(?:%|pour\s?cent)/.test(apres) ? 'pourcent'
        : /^\s?(?:k€|K€|M€|€|eur\b|euros?\b|keur\b)/i.test(apres) ? 'euro'
        : /^\s?(?:m²|m2\b|ha\b)/.test(apres) ? 'surface' : null;
      const f = familleEn(s, a, b);
      const ecartee = RE_ECARTEE.test(membre(s, a, b, 160, 40)) || sousTitreEcarte(s, a);
      res.push({ valeur: Math.abs(valeur), ecrit: m[0], famille: f?.id ?? null, genre, ecartee });
      // « 60,80 » peut être une liste JSON (« [60,80] ») : chaque partie compte aussi (prudence).
      for (const part of parts) res.push({ valeur: part, ecrit: String(part), famille: f?.id ?? null, genre, ecartee });
    }
  }
  return res;
}
