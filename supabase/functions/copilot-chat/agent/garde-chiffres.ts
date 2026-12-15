// supabase/functions/copilot-chat/agent/garde-chiffres.ts
// =============================================================
// GARDE-CHIFFRES-1 (13/12/2026) — garde de FIN DE TOUR pour les chiffres sans source.
//
// Constat (essai réel du 13/12, Ascain AP0350, rapport ESSAIS-REELS-1 § 2) : malgré la consigne, le modèle a écrit
// « souvent 6 000–7 000 €/m² SHAB pour du collectif neuf » — fourchette tirée d'aucun outil, d'aucun snapshot, d'aucun
// message de l'utilisateur. La règle 1bis du prompt (« aucun chiffre de mémoire ») n'est qu'une consigne.
//
// Ce module est PUR (aucun réseau, aucun modèle, aucune base). Il fournit :
//   · chiffresAControler     : repère, dans le TEXTE DU MODÈLE, les montants (€, k€, M€, €/m², € HT/TTC), les
//                              pourcentages, les fourchettes « X–Y » et les ordres de grandeur (« environ 2 000 m² ») ;
//   · sourcesDuTour          : rassemble les textes qui font foi (sorties d'outils du tour, rappel des données déjà
//                              obtenues, contexte/snapshot de la page, messages de l'utilisateur, extraits cités du web) ;
//   · chiffresSansSource     : les chiffres repérés qu'on ne retrouve dans AUCUNE source (aux arrondis et formats
//                              français près : « 2 318 k€ » = 2 317 620, « 9,59 % » = 0,0959, « 5 000 » ≈ 4 931) ;
//   · avisChiffresSansSource : la note sobre ajoutée en fin de réponse.
// La garde ne réécrit JAMAIS la réponse et ne rappelle PAS le modèle (aucun coût) : elle signale, et l'appelant trace.
// Interrupteur COPILOT_GARDE_CHIFFRES=actif (ÉTEINT par défaut : rien n'est repéré, rien n'est ajouté).
// GARDE-CHIFFRES-2 : sous-interrupteur COPILOT_GARDE_CHIFFRES_LIBELLE=actif (éteint par défaut, sans effet si la garde est
// éteinte) — rapprochement par valeur ET par nature du libellé (garde-chiffres-libelle.ts, chiffresSansSourceLibelle).
//
// Hors champ (jamais signalé) : dates et années, numéros d'article, de page, de parcelle, codes INSEE, références
// cadastrales, numérotation de listes, nombres sans unité (niveaux, places, logements comptés), 0 et 100 %.
// Constantes réglementaires admises sans outil (le prompt les autorise ou ce sont des taux légaux) : TVA 20 / 10 / 5,5 /
// 2,1 % près de « TVA » ; frais de notaire 7 à 8 % près de « notaire » ; objectifs SRU 20 / 25 % près de « SRU ».
// =============================================================

import { valeurInterrupteur } from '../../_shared/config/interrupteurs.ts';
import { gardeChiffresLibelleActif, natureDuChiffre, occurrencesDesSources, type GenreSource } from './garde-chiffres-libelle.ts';

export const INTERRUPTEUR_GARDE_CHIFFRES = 'COPILOT_GARDE_CHIFFRES';

const lecteurEnv = (k: string): string | undefined => {
  try { return typeof Deno !== 'undefined' ? Deno.env.get(k) : undefined; } catch { return undefined; }
};

export function gardeChiffresActif(lire: (k: string) => string | undefined = lecteurEnv): boolean {
  return valeurInterrupteur(lire, INTERRUPTEUR_GARDE_CHIFFRES) === 'actif';
}

/** Nombre maximal de chiffres cités dans la note (les autres sont comptés dans le journal). */
export const CHIFFRES_CITES_MAX = 3;

export type GenreChiffre = 'euro' | 'pourcent' | 'surface' | 'quantite';

export interface ChiffreRepere {
  /** Le texte tel qu'écrit (« 6 000–7 000 €/m² »), espaces normalisées. */
  texte: string;
  genre: GenreChiffre;
  /** Valeurs à retrouver (une par borne d'une fourchette), dans l'unité écrite (k€ et M€ déjà multipliés). */
  bornes: Borne[];
  /** GARDE-CHIFFRES-2 : positions [début, fin) de chaque occurrence dans le texte nettoyé (propre). */
  occurrences?: Array<[number, number]>;
  /** GARDE-CHIFFRES-2 (sous-interrupteur allumé) : nature du libellé de l'occurrence sans source, citée dans la note. */
  libelle?: string;
}

interface Borne { valeur: number; ecrit: string; echelle: number }

// ── Lecture des nombres ──────────────────────────────────────────────────────

const ESP = '[ \\u00a0\\u202f]';
// Nombre français : « 6 000 », « 2 318 », « 9,59 », « 4 931,5 » ; aussi « 6000 », « 1.5 ».
const NB = `\\d{1,3}(?:${ESP}\\d{3})+(?:,\\d+)?|\\d+(?:[.,]\\d+)?`;
// Jamais au milieu d'un nombre (« 2024 150 € » ne donne pas « 024 150 € »).
const AVANT = '(?<![\\d.,])';
const TIRET = '\\s*(?:–|—|-|‑|à|et)\\s*';
const UNITE_EURO = `(?:k€|K€|M€|Md€|Mds?€|€|euros?|millions?${ESP}?d['’]euros|milliers${ESP}?d['’]euros)`;
const SUITE_EURO = `(?:${ESP}?(?:HT|TTC|H\\.T\\.))?(?:${ESP}?(?:\\/${ESP}?m²|\\/${ESP}?m2|${ESP}le${ESP}m²|${ESP}par${ESP}m²|${ESP}du${ESP}m²)(?:${ESP}(?:SHAB|SDP|SU|habitable))?)?`;
const UNITE_SURF = '(?:m²|m2|ha)';
const UNITE_QTE = "(?:logements?|lots?|places?|ventes?|transactions?)";
const APPROX = "(?:environ|env\\.|près de|pres de|autour de|de l['’]ordre de|aux alentours de|approximativement|quelque|~|≈|±|souvent|généralement|generalement|typiquement|en moyenne|grosso modo)";

/** « 6 000 » → 6000 ; « 9,59 » → 9.59 ; « 1.5 » → 1.5. NaN si illisible. */
export function lireNombre(ecrit: string): number {
  const t = ecrit.replace(/[   ]/g, '');
  if (/^\d{1,3}(?:\.\d{3})+$/.test(t) && t.split('.').length > 2) return Number(t.replace(/\./g, ''));
  return Number(t.replace(',', '.'));
}

/** Moitié de l'unité du dernier chiffre significatif écrit (« 6 000 » → 500 ; « 4 931 » → 0,5 ; « 9,59 » → 0,005). */
function demiUnite(ecrit: string): number {
  const t = ecrit.replace(/[   ]/g, '').replace('.', ',');
  const [ent, dec] = t.split(',');
  if (dec !== undefined && dec.length) return 0.5 * 10 ** -dec.length;
  const zeros = (/0+$/.exec(ent)?.[0].length ?? 0);
  return 0.5 * 10 ** Math.min(zeros, Math.max(0, ent.length - 1));
}

function echelleEuro(unite: string): number {
  const u = unite.toLowerCase();
  if (/^md|^mds|milliard/.test(u)) return 1e9;
  if (/^m€|^million/.test(u)) return 1e6;
  if (/^k€|^millier/.test(u)) return 1e3;
  return 1;
}

export const propre = (t: string): string => (t ?? '').replace(/\*\*|__|`/g, '').replace(/\[(?:\d+)\]/g, ' ');

// Contexte immédiatement avant un nombre qui en fait un NUMÉRO, jamais un chiffre à contrôler.
const RE_NUMERO_AVANT = /(?:\bart(?:icle)?\.?|\bp\.|\bpages?|\bn°|\bno\.|\bnuméro|\bsection|\bparcelles?|\bzone|\blot n°|\bcode|\binsee|\bidu)\s*$/i;
const RE_CODE_ZONE_AVANT = /(?:\b(?:UA|UB|UC|UD|UE|UG|UH|AU[A-Z]?|N[a-z]?)|R\+)\s*$/;

function bornes(ecrits: string[], echelle: number): Borne[] {
  return ecrits.map((e) => ({ valeur: lireNombre(e) * echelle, ecrit: e, echelle }));
}

/**
 * Chiffres à contrôler dans `texte` (texte rédigé par le modèle), dans l'ordre, sans doublon.
 * Ne repère PAS : nombre sans unité ni marque d'approximation, date, année, numéro, 0, 100 %.
 */
export function chiffresAControler(texte: string): ChiffreRepere[] {
  const t = propre(texte);
  const res: ChiffreRepere[] = [];
  const couverts: Array<[number, number]> = [];
  const libre = (a: number, b: number) => !couverts.some(([x, y]) => a < y && b > x);
  const ajouter = (m: RegExpMatchArray, c: ChiffreRepere) => {
    const a = m.index ?? 0; const b = a + m[0].length;
    if (!libre(a, b)) return;
    const avant = t.slice(Math.max(0, a - 12), a);
    if (RE_NUMERO_AVANT.test(avant) || RE_CODE_ZONE_AVANT.test(avant)) return;
    couverts.push([a, b]);
    c.bornes = c.bornes.filter((x) => Number.isFinite(x.valeur) && x.valeur !== 0);
    // Valeur machine (coordonnée, identifiant : 4 décimales ou plus) : pas un chiffre rédigé.
    if (c.bornes.some((x) => /[.,]\d{4,}$/.test(x.ecrit))) return;
    if (!c.bornes.length) return;
    if (c.genre === 'pourcent' && c.bornes.every((x) => x.valeur === 100)) return;
    if (constanteAdmise(c, t.slice(Math.max(0, a - 60), Math.min(t.length, b + 40)))) return;
    const texteNet = m[0].replace(/\s+/g, ' ').trim();
    const deja = res.find((r) => r.texte === texteNet);
    if (deja) deja.occurrences?.push([a, b]);
    else res.push({ ...c, texte: texteNet, occurrences: [[a, b]] });
  };
  const passe = (re: RegExp, f: (m: RegExpMatchArray) => ChiffreRepere | null) => {
    for (const m of t.matchAll(re)) { const c = f(m); if (c) ajouter(m, c); }
  };
  // 1. Fourchettes : « 6 000–7 000 €/m² », « entre 5 et 7 % », « de 2 500 à 3 000 € ».
  passe(new RegExp(`(?:entre${ESP}|de${ESP})?${AVANT}(${NB})${ESP}?(${UNITE_EURO}|%|${UNITE_SURF})?${TIRET}(${NB})${ESP}?(${UNITE_EURO}${SUITE_EURO}|%|${UNITE_SURF})(?![\\p{L}\\d])`, 'gu'), (m) => {
    const unite = m[4];
    // « 4 992 € à 45 % » n'est pas une fourchette : deux unités différentes (chaque chiffre est repris seul plus bas).
    if (m[2] && genreUnite(m[2]) !== genreUnite(unite)) return null;
    if (/^\d{4}$/.test(m[1]) && /^\d{4}$/.test(m[3]) && Number(m[1]) >= 1800 && Number(m[1]) <= 2100) return null;
    if (unite === '%') return { texte: '', genre: 'pourcent', bornes: bornes([m[1], m[3]], 1) };
    if (/^(m²|m2|ha)$/.test(unite)) return { texte: '', genre: 'surface', bornes: bornes([m[1], m[3]], 1) };
    const e = echelleEuro(unite);
    return { texte: '', genre: 'euro', bornes: [...bornes([m[1]], m[2] ? echelleEuro(m[2]) : e), ...bornes([m[3]], e)] };
  });
  // 2. Montants : « 4 931 €/m² », « 2 318 k€ », « 1,2 M€ HT », « 400 000 euros ».
  passe(new RegExp(`${AVANT}(${NB})${ESP}?(${UNITE_EURO})${SUITE_EURO}(?![\\p{L}\\d])`, 'gu'), (m) =>
    ({ texte: '', genre: 'euro', bornes: bornes([m[1]], echelleEuro(m[2])) }));
  // 3. Pourcentages : « 9,59 % », « 60 % ».
  passe(new RegExp(`${AVANT}(${NB})${ESP}?(?:%(?![0-9A-Za-z])|pour${ESP}?cent)`, 'gu'), (m) => ({ texte: '', genre: 'pourcent', bornes: bornes([m[1]], 1) }));
  // 4. Ordres de grandeur : « environ 2 000 m² », « près de 40 logements ».
  passe(new RegExp(`${APPROX}${ESP}?(${NB})${ESP}?(${UNITE_SURF}|${UNITE_QTE})(?![\\p{L}\\d])`, 'giu'), (m) =>
    ({ texte: '', genre: /^(m²|m2|ha)$/i.test(m[2]) ? 'surface' : 'quantite', bornes: bornes([m[1]], 1) }));
  return res;
}

function genreUnite(u: string): GenreChiffre {
  return u === '%' ? 'pourcent' : /^(m²|m2|ha)$/.test(u) ? 'surface' : 'euro';
}

/** Taux légaux et constantes que le prompt autorise sans outil (voir l'en-tête). */
function constanteAdmise(c: ChiffreRepere, voisinage: string): boolean {
  if (c.genre !== 'pourcent') return false;
  const v = voisinage.toLowerCase();
  const toutes = (ok: number[]) => c.bornes.every((b) => ok.includes(b.valeur));
  if (/\btva\b/.test(v) && toutes([20, 10, 5.5, 2.1])) return true;
  if (/notaire|frais d['’]acquisition/.test(v) && toutes([7, 7.5, 8])) return true;
  if (/\bsru\b/.test(v) && toutes([20, 25])) return true;
  return false;
}

// ── Sources ─────────────────────────────────────────────────────────────────

/** Valeurs numériques présentes dans les sources, triées (JSON « 4931.27 » comme texte français « 4 931,27 »). */
export function nombresDesSources(sources: readonly string[]): Float64Array {
  const vals: number[] = [];
  for (const s of sources) {
    if (!s) continue;
    for (const m of s.matchAll(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi)) { const n = Number(m[0]); if (Number.isFinite(n)) vals.push(Math.abs(n)); }
    for (const m of s.matchAll(new RegExp(`\\d{1,3}(?:${ESP}\\d{3})+(?:,\\d+)?|\\d+,\\d+`, 'g'))) {
      const n = lireNombre(m[0]); if (Number.isFinite(n)) vals.push(n);
    }
  }
  const a = Float64Array.from(vals); a.sort(); return a;
}

function present(nombres: Float64Array, cible: number, tol: number): boolean {
  let lo = 0, hi = nombres.length;
  const min = cible - tol;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (nombres[mid] < min) lo = mid + 1; else hi = mid; }
  return lo < nombres.length && nombres[lo] <= cible + tol;
}

/** Une borne est retrouvée si une source porte la même valeur, à l'arrondi écrit près (et au moins à 0,5 %). */
function borneRetrouvee(b: Borne, genre: GenreChiffre, nombres: Float64Array): boolean {
  const essais: Array<{ v: number; tol: number }> = [];
  const brut = lireNombre(b.ecrit);
  const tolRel = (v: number, d: number) => Math.max(Math.min(d, Math.abs(v) * 0.025), Math.abs(v) * 0.005, 1e-9);
  const d = demiUnite(b.ecrit);
  essais.push({ v: b.valeur, tol: tolRel(b.valeur, d * b.echelle) });
  if (b.echelle !== 1) {                                              // source en k€ ou en M€
    essais.push({ v: brut, tol: tolRel(brut, d) });
    if (b.echelle === 1e6) essais.push({ v: brut * 1e3, tol: tolRel(brut * 1e3, d * 1e3) });
  }
  if (genre === 'pourcent') essais.push({ v: brut / 100, tol: tolRel(brut / 100, d / 100) });   // source en fraction (0,0959)
  return essais.some((e) => present(nombres, e.v, e.tol));
}

/** Chiffres repérés dans `texteModele` qu'aucune source ne porte (dans l'ordre du texte). */
export function chiffresSansSource(texteModele: string, sources: readonly string[] | Float64Array, options: { libelle?: boolean } = {}): ChiffreRepere[] {
  if (options.libelle && !(sources instanceof Float64Array)) return chiffresSansSourceLibelle(texteModele, sources);
  const reperes = chiffresAControler(texteModele);
  if (!reperes.length) return [];
  const nombres = sources instanceof Float64Array ? sources : nombresDesSources(sources);
  return reperes.filter((c) => !c.bornes.every((b) => borneRetrouvee(b, c.genre, nombres)));
}

// ── GARDE-CHIFFRES-2 : rapprochement par valeur ET par nature (COPILOT_GARDE_CHIFFRES_LIBELLE) ─────────────────

/** Index des nombres des sources par nature : clé « famille|unité|écartée ». */
export function indexParNature(sources: readonly string[], retenir?: (valeur: number) => boolean): Map<string, Float64Array> {
  const groupes = new Map<string, number[]>();
  for (const o of occurrencesDesSources(sources, retenir)) {
    const k = `${o.famille ?? '∅'}|${o.genre ?? '?'}|${o.ecartee ? 1 : 0}`;
    const g = groupes.get(k); if (g) g.push(o.valeur); else groupes.set(k, [o.valeur]);
  }
  const idx = new Map<string, Float64Array>();
  for (const [k, v] of groupes) { const a = Float64Array.from(v); a.sort(); idx.set(k, a); }
  return idx;
}

function tableauxAdmis(idx: Map<string, Float64Array>, famille: string, genre: GenreChiffre, nie: boolean): Float64Array[] {
  const genres: Array<GenreSource | '?'> = genre === 'quantite' ? ['?'] : [genre, '?'];
  const out: Float64Array[] = [];
  for (const f of [famille, '∅']) for (const g of genres) for (const e of nie ? [0, 1] : [0]) {
    const t = idx.get(`${f}|${g}|${e}`); if (t) out.push(t);
  }
  return out;
}

/**
 * Version 2 : chaque OCCURRENCE d'un chiffre est contrôlée avec sa nature. Occurrence sans libellé reconnaissable :
 * règle de la version 1 (valeur seule, toutes sources). Occurrence de famille F : une source de même valeur, de famille F
 * ou sans libellé, d'unité compatible, non écartée (sauf si le texte dit lui-même la valeur non appliquée).
 */
export function chiffresSansSourceLibelle(texteModele: string, sources: readonly string[]): ChiffreRepere[] {
  const reperes = chiffresAControler(texteModele);
  if (!reperes.length) return [];
  const tous = nombresDesSources(sources);
  // Valeurs à qualifier : voisines (3 %) d'une borne, aussi en k€ / M€ écrits et en fraction pour les pourcentages.
  const cibles = reperes.flatMap((c) => c.bornes.flatMap((x) => { const brut = lireNombre(x.ecrit); return [x.valeur, brut, brut * 1e3, brut / 100]; }));
  const idx = indexParNature(sources, (v) => cibles.some((c) => Math.abs(v - c) <= Math.abs(c) * 0.03 + 1e-9));
  const t = propre(texteModele);
  const res: ChiffreRepere[] = [];
  for (const c of reperes) {
    let manque: string | null | undefined;
    for (const [a, b] of c.occurrences ?? []) {
      const nat = natureDuChiffre(t, a, b);
      const ok = nat.famille
        ? (() => { const tabs = tableauxAdmis(idx, nat.famille.id, c.genre, nat.nie); return c.bornes.every((x) => tabs.some((tab) => borneRetrouvee(x, c.genre, tab))); })()
        : c.bornes.every((x) => borneRetrouvee(x, c.genre, tous));
      if (!ok) { manque = nat.famille?.libelle ?? null; break; }
    }
    if (manque !== undefined) res.push(manque ? { ...c, libelle: manque } : c);
  }
  return res;
}

export function avisChiffresSansSource(chiffres: readonly ChiffreRepere[]): string {
  if (!chiffres.length) return '';
  const cites = chiffres.slice(0, CHIFFRES_CITES_MAX).map((c) => `« ${c.texte} »${c.libelle ? ` (${c.libelle})` : ''}`);
  const reste = chiffres.length - cites.length;
  const liste = cites.length === 1 ? cites[0] : `${cites.slice(0, -1).join(', ')} et ${cites[cites.length - 1]}`;
  const sujet = cites.length === 1 ? `le chiffre ${liste} n'a pas de source` : `les chiffres ${liste}${reste > 0 ? ` (et ${reste} autre${reste > 1 ? 's' : ''})` : ''} n'ont pas de source`;
  return `\n\n_[Contrôle Mimmoza : ${sujet} dans cette réponse : ne pas ${cites.length === 1 ? 'le' : 'les'} retenir sans vérification.]_`;
}

// ── Rassemblement des sources d'un tour (lecture seule) ─────────────────────

type Bloc = Record<string, unknown>;
type MessageBrut = { role: string; content: unknown };

const enTexte = (x: unknown): string => {
  if (x == null) return '';
  if (typeof x === 'string') return x;
  try { return JSON.stringify(x); } catch { return ''; }
};

/**
 * Textes qui font foi pour les chiffres du tour. Exclus : le texte et la réflexion du modèle (jamais sa propre source),
 * la mémoire du projet (règle 1bis : elle ne confirme rien).
 */
export function sourcesDuTour(p: {
  sortiesOutils: ReadonlyArray<{ output: unknown; input?: unknown }>;
  messages: ReadonlyArray<MessageBrut>;
  rappel?: string | null;
  contexte?: unknown;
}): string[] {
  const s: string[] = [];
  for (const o of p.sortiesOutils) s.push(enTexte(o.output));
  if (p.rappel) s.push(p.rappel);
  if (p.contexte) s.push(enTexte(p.contexte));
  for (const m of p.messages) {
    if (typeof m.content === 'string') { if (m.role === 'user') s.push(m.content); continue; }
    if (!Array.isArray(m.content)) continue;
    for (const b of m.content as Bloc[]) {
      if (!b || typeof b !== 'object') continue;
      if (m.role === 'user') {
        if (b.type === 'text') s.push(String(b.text ?? ''));
        else if (b.type === 'tool_result') s.push(enTexte(b.content));
        else if (b.type === 'document') s.push(enTexte((b.source as Bloc | undefined)?.type === 'text' ? (b.source as Bloc).data : ''));
      } else {
        // Assistant : seuls les résultats d'outils du serveur (web) et les extraits CITÉS comptent, jamais son texte.
        if (b.type === 'web_fetch_tool_result' || b.type === 'web_search_tool_result') s.push(enTexte(b.content));
        if (b.type === 'text' && Array.isArray(b.citations)) for (const c of b.citations as Bloc[]) s.push(String(c?.cited_text ?? ''));
      }
    }
  }
  return s;
}

/** Vrai si une pièce illisible pour la garde (PDF en base64, image) figure dans les messages : la garde s'abstient. */
export function sourcesIllisibles(messages: ReadonlyArray<MessageBrut>): boolean {
  return messages.some((m) => m.role === 'user' && Array.isArray(m.content) && (m.content as Bloc[]).some((b) =>
    b?.type === 'image' || (b?.type === 'document' && (b.source as Bloc | undefined)?.type !== 'text')));
}

/**
 * Garde complète (interrupteur lu par l'appelant). Rend l'avis à ajouter ('' si rien) et ce qu'il faut tracer.
 * `texteModele` : le texte RÉDIGÉ par le modèle dans ce tour (sans les blocs ajoutés par le code).
 */
export function gardeChiffres(p: {
  texteModele: string;
  sortiesOutils: ReadonlyArray<{ output: unknown; input?: unknown }>;
  messages: ReadonlyArray<MessageBrut>;
  rappel?: string | null;
  contexte?: unknown;
  /** GARDE-CHIFFRES-2 : rapprochement par nature ; par défaut le sous-interrupteur COPILOT_GARDE_CHIFFRES_LIBELLE. */
  libelle?: boolean;
  /**
   * CHAT-FAISA-2 (interrupteur COPILOT_CHAT_FAISA_2 ; absent : comportement d'avant) : texte tel que le chat l'AFFICHE
   * (chat-faisa-2.ts, texteAfficheParLeChat). Un chiffre sans source qui n'y figure pas n'est pas signalé (le signaler
   * citerait un chiffre que l'utilisateur ne voit nulle part).
   */
  texteAffiche?: string;
  /**
   * CHAT-FAISA-2 (même interrupteur ; absent : comportement d'avant) : sorties des OUTILS DE CALCUL du tour (moteur de bilan,
   * programmes, capacité). Un chiffre qu'elles portent (valeur, aux arrondis près) a une source, quelle que soit la nature
   * reconnue par GARDE-CHIFFRES-2 (« 4 021 €/m² », prix d'équilibre du moteur, rangé « LLS » côté sortie).
   */
  sourcesCalcul?: ReadonlyArray<unknown>;
}): { avis: string; sansSource: string[]; abstention: boolean } {
  if (!p.texteModele || !chiffresAControler(p.texteModele).length) return { avis: '', sansSource: [], abstention: false };
  if (sourcesIllisibles(p.messages)) return { avis: '', sansSource: [], abstention: true };
  const tous = chiffresSansSource(p.texteModele, sourcesDuTour(p), { libelle: p.libelle ?? gardeChiffresLibelleActif() });
  const affiche = p.texteAffiche === undefined ? null : propre(p.texteAffiche).replace(/\s+/g, ' ');
  const visibles = affiche === null ? tous : tous.filter((c) => affiche.includes(c.texte));
  const calc = p.sourcesCalcul && p.sourcesCalcul.length ? nombresDesSources(p.sourcesCalcul.map(enTexte)) : null;
  const manquants = calc === null ? visibles : visibles.filter((c) => !c.bornes.every((b) => borneRetrouvee(b, c.genre, calc)));
  return { avis: avisChiffresSansSource(manquants), sansSource: manquants.map((c) => (c.libelle ? `${c.texte} (${c.libelle})` : c.texte)), abstention: false };
}
