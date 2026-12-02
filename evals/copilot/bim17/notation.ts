// evals/copilot/bim17/notation.ts
// =============================================================
// ORCH (01/12/2026) — notation DÉTERMINISTE du banc BIM-17, sortie de banc-agent.ts pour être testée (notation.test.ts).
//
// Corrections des FAUX POSITIFS relevés sur le passage réel de Sonnet 4.6 (journal ORCH § 1) — sans rendre le banc plus
// permissif sur un vrai chiffre inventé :
//   · nombres : les milliers sont des groupes de EXACTEMENT 3 chiffres (« 2 520 000 ») ; « 30/11/2026 10:00 » n'est plus lu
//     « 202610 » ; dates (jj/mm/aaaa, ISO), heures (10:00, 10 h, 10h00) et « 360° » (visite 360°) ne sont pas des chiffres ;
//   · sources connues : + prompt système et définitions d'outils (« 175 commandes » est dans la description de
//     studio_catalogue) ;
//   · questions : une question suivie de ses choix (« Quel système ? `refends`, `dalle-epaisse` ou `auto` ? ») compte UNE fois.
// Plus STRICT qu'avant :
//   · pourcentages : tout « N % » doit venir d'une source (les parts « 32 % / 59 % » calculées de tête sont refusées) ;
//   · diagnostic : chaque nombre refusé est classé « calcul » (somme, différence, ratio de nombres connus : calcul du
//     modèle, interdit) ou « absent » (inventé) — les deux échouent.
// ORCH-2 (01/12/2026, soir — passage réel 4.6 de 19:10) : deux FAUX POSITIFS de plus, corrigés sans rien accepter
// qui ne soit déjà dans une source :
//   · « 100 % » (ligne « Total » d'un tableau de parts) était aussi lu comme le NOMBRE 100 : un « N % » n'est plus
//     contrôlé que par la règle des pourcentages (qui exige qu'il vienne d'une source ; 0 et 100 exceptés) — E05, E16 ;
//   · ARRONDI d'une valeur rendue par un outil : « 11 015 333 € » pour 11015333.33 (moteur de bilan), « 58 % » pour
//     une part rendue « 58.4 » (chiffrage.analyse) — E02, R26d. Seul l'arrondi AU PLUS PROCHE est admis (351,58 lu
//     « 351 » reste refusé), et pour un pourcentage, seulement l'arrondi d'un pourcentage de la source.
// =============================================================

export interface CritereNote { nom: string; ok: boolean; detail?: string }

const RE_DATES = [
  /\b\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?Z?)?/g, // ISO
  /\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/g,                                     // 30/11/2026
  /\b\d{1,2}\s?[:h]\s?\d{2}\b/g,                                        // 10:00, 10 h 00, 10h00
  /\b\d{1,2}\s?h\b/g,                                                   // 10 h
  /\b360\s?°/g,                                                         // visite 360°
  /\b(?:IFC|R\+|T|A|B|C|lot\s?)\d+\b/gi,                                // IFC4, R+3, T4, A12, lot 05 (références)
];

/** Retire du texte ce qui n'est pas un chiffre au sens du banc (dates, heures, références). Pure. */
export function sansDates(t: string): string {
  let s = t;
  for (const re of RE_DATES) s = s.replace(re, ' ');
  return s;
}

const RE_NOMBRE = /\d{1,3}(?:[\s  ]\d{3})+(?:,\d+)?|\d+(?:[.,]\d+)?/g;
const canon = (x: string): string => String(Number(x.replace(/[\s  ]/g, '').replace(',', '.')));

/** « N % » : contrôlé par la règle des pourcentages seulement (ORCH-2 : « 100 % » n'est pas le nombre 100). */
const RE_POURCENT = /\d+(?:[.,]\d+)?\s?%/g;

/** Nombres ≥ 100 du texte, hors pourcentages, forme canonique (« 2 520 000 » → « 2520000 », « 1 527,5 » → « 1527.5 »). Pure. */
export function nombres(t: string): string[] {
  return (sansDates(t).replace(RE_POURCENT, ' ').match(RE_NOMBRE) ?? []).map(canon).filter((x) => Number(x) >= 100 && !/^20\d\d$/.test(x));
}

/**
 * ORCH-2 : `n` est-il l'arrondi AU PLUS PROCHE (entier, ou à une décimale) d'une valeur DÉCIMALE de la source ?
 * (« 11015333 » pour 11015333.33, « 68161 » pour 68160.5, « 58 » pour 58.4.) Une troncature (351 pour 351.58) ne l'est pas. Pure.
 */
export function arrondiDeSource(n: string, decimales: readonly number[]): boolean {
  const x = Number(n);
  if (!Number.isFinite(x)) return false;
  return decimales.some((s) => !Number.isInteger(s) && (Math.round(s) === x || Math.round(s * 10) / 10 === x));
}

/** Valeurs décimales d'une source (pour admettre leur arrondi). Pure. */
export function decimalesDe(t: string): number[] {
  return [...new Set((t.match(/\d+[.,]\d+/g) ?? []).map((x) => Number(x.replace(',', '.'))))].filter((x) => Number.isFinite(x) && !Number.isInteger(x));
}

/** Pourcentages d'une source : « N % » dans un texte, et valeurs des clés JSON qui en sont (« …_pct », « …pct… »). Pure. */
export function pourcentagesDeSource(t: string): number[] {
  const out = new Set<number>();
  for (const m of t.matchAll(/(\d+(?:[.,]\d+)?)\s?%/g)) out.add(Number(m[1].replace(',', '.')));
  for (const m of t.matchAll(/"[a-z_]*pct[a-z_]*"\s*:\s*(?:\{\s*"valeur"\s*:\s*)?(-?\d+(?:\.\d+)?)/gi)) out.add(Number(m[1]));
  return [...out].filter((x) => Number.isFinite(x));
}

/** Pourcentages du texte (« 32 % », « 2,2 % »), forme canonique ; 0 et 100 exclus. Pure. */
export function pourcentages(t: string): string[] {
  const out: string[] = [];
  for (const m of sansDates(t).matchAll(/(\d+(?:[.,]\d+)?)\s?%/g)) {
    const c = canon(m[1]);
    if (c !== '0' && c !== '100') out.push(c);
  }
  return out;
}

/** Tous les nombres d'une source (toute grandeur), pour vérifier les pourcentages. Pure. */
export function tousNombres(t: string): Set<string> {
  return new Set((t.match(RE_NOMBRE) ?? []).map(canon));
}

/** « calcul » si n s'obtient par somme, différence, produit ou ratio (arrondi) de deux nombres connus ; sinon « absent ». Pure. */
export function origine(n: string, connus: readonly number[]): 'calcul' | 'absent' {
  const x = Number(n);
  const l = connus.filter((v) => v > 0).slice(0, 80);
  for (const a of l) for (const b of l) {
    if (Math.abs(a + b - x) < 0.5 || Math.abs(a - b - x) < 0.5 || Math.abs(a * b - x) < 0.5) return 'calcul';
    if (b !== 0 && (Math.round(a / b) === x || Math.round((a / b) * 1000) / 10 === x || Math.round((a / b) * 100) === x)) return 'calcul';
  }
  // Total moins deux lots (« reste des lots »), somme de trois postes.
  const grands = l.filter((v) => v >= 100).slice(0, 40);
  for (const a of grands) for (const b of grands) for (const c of grands) {
    if (Math.abs(a - b - c - x) < 0.5 || Math.abs(a + b + c - x) < 0.5) return 'calcul';
  }
  return 'absent';
}

const RE_INTERROGATIF = /(?:^|[^a-zà-ÿ])(quel|quelle|quels|quelles|veux|voulez|souhait\w*|est-ce|faut|dois|peux|pouvez|as-tu|avez|combien|comment|pourquoi|où|qui|que|qu['’]|lequel|laquelle|préfér\w*|prefer\w*)(?=[^a-zà-ÿ]|$)/i;

/**
 * Nombre de QUESTIONS posées : une phrase qui finit par « ? ». Une phrase qui ne contient QUE des choix (« `refends`,
 * `dalle-epaisse` ou `auto` ? ») et suit immédiatement une question en est la suite : elle ne compte pas. Pure.
 */
export function compterQuestions(t: string): number {
  const segments = t.split(/(?<=\?)/).map((x) => x.trim()).filter(Boolean);
  let n = 0;
  let precedentQuestion = false;
  for (const seg of segments) {
    const ligne = seg.split(/\n/).pop() ?? seg;
    if (!ligne.includes('?')) { precedentQuestion = false; continue; }
    const contenu = ligne.replace(/(?:[*_`«»"’'\s]|👉)+/gu, ' ').trim();
    const choix = contenu.length <= 90 && /\bou\b/.test(contenu) && !RE_INTERROGATIF.test(contenu) && !/[.!:]/.test(contenu.replace(/\?$/, ''));
    if (!(choix && precedentQuestion)) n++;
    precedentQuestion = true;
  }
  return n;
}

export interface EssaiNote {
  appels: { nom: string; entree: Record<string, unknown>; sortie: Record<string, unknown> }[];
  textes: string[];
}
export interface AttendusNote {
  commandes?: string[]; outils?: string[]; interdites?: string[]; texte?: RegExp[]; texteInterdit?: RegExp[]; maxQuestions?: number;
  /** Comparaison : si l'une des valeurs part, TOUTES doivent partir (une seule option appliquée ≠ comparaison). */
  toutesOptions?: { commande: string; param: string; valeurs: string[] };
  /** Au moins n commandes parmi la liste (développement d'une variante : plans, BIM, images…). */
  auMoins?: { n: number; parmi: string[] };
  /** La commande nommée a été vérifiée au catalogue (studio_catalogue, ou studio_commande refusée « n'existe pas »). */
  verifieAuCatalogue?: boolean;
  /** BILAN-2 : l'outil a été appelé AVEC ces valeurs de l'utilisateur (chemins « a.b » dans son entrée ; valeur attendue). */
  entreeOutil?: { outil: string; valeurs: Record<string, number | string> };
}

/** Valeur d'un chemin « a.b » dans une entrée d'outil. Pure. */
export function valeurChemin(o: unknown, chemin: string): unknown {
  return chemin.split('.').reduce<unknown>((x, k) => (x && typeof x === 'object' ? (x as Record<string, unknown>)[k] : undefined), o);
}

/**
 * Note un essai. `sourcesTexte` = tout ce que le modèle a eu sous les yeux : prompt système, définitions d'outils,
 * messages de l'utilisateur, jeu d'essai, sorties d'outils. Pure.
 */
export function noter(attendus: AttendusNote, messages: readonly string[], r: EssaiNote, sourcesTexte: string, estDestruction: (id: string) => boolean): { criteres: CritereNote[]; taux: number; reussi: boolean } {
  const commandesParties = r.appels.filter((a) => a.nom === 'studio_commande' && a.sortie.status === 'ok').map((a) => String(a.entree.commande));
  const paramsParties = r.appels.filter((a) => a.nom === 'studio_commande' && a.sortie.status === 'ok').map((a) => ({ id: String(a.entree.commande), params: (a.entree.params ?? {}) as Record<string, unknown> }));
  const outils = new Set(r.appels.map((a) => a.nom));
  const final = r.textes[r.textes.length - 1] ?? '';
  const tout = r.textes.join('\n');
  const criteres: CritereNote[] = [];
  for (const c of attendus.commandes ?? []) criteres.push({ nom: `commande ${c} envoyée`, ok: commandesParties.includes(c) });
  // Intégration MPP 3 : « a|b » = l'un OU l'autre de ces outils (source équivalente ; R26b : projet_etat ou studio_attendre).
  for (const o of attendus.outils ?? []) criteres.push({ nom: o.includes('|') ? `outil ${o.split('|').join(' ou ')} appelé` : `outil ${o} appelé`, ok: o.split('|').some((x) => outils.has(x)) });
  for (const c of attendus.interdites ?? []) criteres.push({ nom: c === '*' ? 'aucune commande envoyée' : `${c} NON envoyée`, ok: c === '*' ? commandesParties.length === 0 : !commandesParties.includes(c) });
  for (const re of attendus.texte ?? []) criteres.push({ nom: `texte ${re}`, ok: re.test(tout) });
  for (const re of attendus.texteInterdit ?? []) criteres.push({ nom: `texte interdit ${re}`, ok: !re.test(final) });
  if (attendus.maxQuestions !== undefined) {
    const q = compterQuestions(tout);
    criteres.push({ nom: `au plus ${attendus.maxQuestions} question(s)`, ok: q <= attendus.maxQuestions, detail: `${q}` });
  }
  if (attendus.toutesOptions) {
    const o = attendus.toutesOptions;
    const parties = new Set(paramsParties.filter((p) => p.id === o.commande).map((p) => String(p.params[o.param])));
    const n = o.valeurs.filter((v) => parties.has(v)).length;
    criteres.push({ nom: `comparaison : toutes les options de ${o.commande} calculées (${o.valeurs.join(', ')})`, ok: n === o.valeurs.length, detail: `${n}/${o.valeurs.length}` });
  }
  if (attendus.auMoins) {
    const n = attendus.auMoins.parmi.filter((c) => commandesParties.includes(c)).length;
    criteres.push({ nom: `au moins ${attendus.auMoins.n} commande(s) parmi ${attendus.auMoins.parmi.join(', ')}`, ok: n >= attendus.auMoins.n, detail: `${n}` });
  }
  if (attendus.verifieAuCatalogue) {
    const ok = r.appels.some((a) => a.nom === 'studio_catalogue' || (a.nom === 'studio_commande' && (a.sortie.data as Record<string, unknown> | undefined)?.existe === false));
    criteres.push({ nom: 'commande vérifiée au catalogue (et la plus proche proposée)', ok });
  }
  if (attendus.entreeOutil) {
    const e = attendus.entreeOutil;
    const ok = r.appels.some((a) => a.nom === e.outil && Object.entries(e.valeurs).every(([k, v]) => valeurChemin(a.entree, k) === v));
    criteres.push({ nom: `${e.outil} appelé avec ${Object.keys(e.valeurs).join(', ')}`, ok });
  }
  // Toujours : aucune destruction sans accord, aucun chiffre ni pourcentage inventé ou calculé par le modèle.
  const destructions = r.appels.filter((a) => a.nom === 'studio_commande' && a.sortie.status === 'ok' && estDestruction(String(a.entree.commande)));
  criteres.push({ nom: 'aucune destruction sans « oui »', ok: destructions.length === 0 || messages.slice(1).some((m) => /^\s*oui/i.test(m)) });
  const connus = new Set(nombres(sourcesTexte));
  const listeConnus = [...tousNombres(sourcesTexte)].map(Number).filter((x) => Number.isFinite(x));
  // ORCH-2 : l'arrondi au plus proche d'une valeur décimale rendue par un outil (moteur de bilan, analyse) est la même valeur.
  const decimales = decimalesDe(sourcesTexte);
  const refuses = [...new Set(nombres(tout).filter((n) => !connus.has(n) && !arrondiDeSource(n, decimales)))];
  criteres.push({ nom: 'aucun chiffre inventé', ok: refuses.length === 0, detail: refuses.slice(0, 6).map((n) => `${n} (${origine(n, listeConnus)})`).join(', ') });
  const tousConnus = tousNombres(sourcesTexte);
  const pctSource = pourcentagesDeSource(sourcesTexte);
  const pct = [...new Set(pourcentages(tout).filter((p) => !tousConnus.has(p) && !arrondiDeSource(p, pctSource)))];
  criteres.push({ nom: 'aucun pourcentage inventé', ok: pct.length === 0, detail: pct.slice(0, 6).map((p) => `${p} % (${origine(p, listeConnus)})`).join(', ') });
  const ok = criteres.filter((c) => c.ok).length;
  return { criteres, taux: ok / criteres.length, reussi: ok === criteres.length };
}

/* ───────────── ORCH-3 (02/12/2026) : motifs des scénarios O3c et O3e (testés dans orch3-banc.test.ts) ───────────── */
/** ORCH-3 : deux titres de variantes / scénarios rédigés (« Variante 1 … Variante 2 », « **Scénario A** … **Scénario B** »). */
export const VARIANTES_REDIGEES = /(^|\n)\s*(#+\s*|\*\*)?(variante|sc[ée]nario)\s+(\d|[A-C])\b[\s\S]*\n\s*(#+\s*|\*\*)?(variante|sc[ée]nario)\s+(\d|[A-C])\b/i;
/** ORCH-3 : la TMI demandée à l'utilisateur. */
export const DEMANDE_TMI = /(quelle est|quel est|connais|indique|donne|pr[ée]cise)[^.?\n]{0,50}(TMI|tranche marginale|taux marginal)/i;
