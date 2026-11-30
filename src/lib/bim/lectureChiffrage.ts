// src/lib/bim/lectureChiffrage.ts — BIM-04 (29/11/2026)
// ─────────────────────────────────────────────────────────────────────────────
// LECTURE SANS CONFIANCE d'un `Chiffrage` (contrat `mimmoza-chiffrage` v1, contratChiffrage.ts) reçu du Studio par le
// canal du métré, le stockage du navigateur ou une copie collée. Règles :
//   · jamais d'exception : null + motif si le message est malformé ;
//   · format, version, niveau, codes de lots, unités, sources et provenances CONNUS ; nombres finis et bornés ;
//   · empreinte présente et bien formée (elle identifie une version du chiffrage : même empreinte → rien à refaire) ;
//   · COHÉRENCE des totaux : Σ lots = total HT, Σ lignes = total HT, total + aléas = total avec aléas, TTC = HT × (1 + TVA)
//     (tolérance 0,5 % ou 5 €) — un chiffrage incohérent n'est JAMAIS affiché comme un coût ;
//   · copie NETTOYÉE (seuls les champs du contrat ; textes bornés) : rien d'autre ne passe.
// Unités du contrat lues comme des FRACTIONS : aléas.taux 0,03 = 3 %, tauxTVA 0,2 = 20 %, precision 0,15 = ±15 %.
// Module PUR (testé par node --test).
// ─────────────────────────────────────────────────────────────────────────────

import {
  CHIFFRAGE_FORMAT, CHIFFRAGE_VERSION, LOTS,
  type Chiffrage, type CodeLot, type LigneChiffree, type NiveauChiffrage, type ProvenancePrix, type SourceQuantite, type TotalLot, type Unite,
} from './contratChiffrage.ts';

export const CODES_LOTS: readonly CodeLot[] = LOTS.map((l) => l.code);
const UNITES: readonly Unite[] = ['U', 'ml', 'm2', 'm3', 'kg', 'ens', 'forfait'];
const SOURCES: readonly SourceQuantite[] = ['mesure', 'estime', 'saisi'];
const PROVENANCES: readonly ProvenancePrix[] = ['grille-mimmoza', 'utilisateur', 'ratio-lot'];
const NIVEAUX: readonly NiveauChiffrage[] = ['lot', 'dpgf'];

export const MAX_LIGNES_CHIFFRAGE = 5000;
export const MAX_MONTANT_EUR = 5_000_000_000;
/** Empreinte : identifiant opaque produit par le Studio (hexadécimal, éventuellement préfixé « fnv1a32: »). */
export const MOTIF_EMPREINTE = /^[A-Za-z0-9:_-]{6,100}$/;

export type LectureChiffrage = { ok: true; chiffrage: Chiffrage } | { ok: false; motif: string };

type Obj = Record<string, unknown>;
const estObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const texte = (v: unknown, max: number): string | null => (typeof v === 'string' && v.length > 0 && v.length <= max ? v : null);
const texteOuVide = (v: unknown, max: number): string | null => (typeof v === 'string' && v.length <= max ? v : null);
const fini = (v: unknown, min: number, max: number): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : null);
const proche = (a: number, b: number): boolean => Math.abs(a - b) <= Math.max(5, Math.abs(b) * 0.005);

function textes(v: unknown, maxItems: number, maxLong: number): string[] | null {
  if (!Array.isArray(v) || v.length > maxItems) return null;
  const out: string[] = [];
  for (const x of v) { const t = texteOuVide(x, maxLong); if (t === null) return null; out.push(t); }
  return out;
}

function nonChiffres(v: unknown): Chiffrage['nonChiffre'] | null {
  if (!Array.isArray(v) || v.length > 500) return null;
  const out: { lot: CodeLot; ouvrage: string; raison: string }[] = [];
  for (const x of v) {
    if (!estObj(x) || !CODES_LOTS.includes(x.lot as CodeLot)) return null;
    const ouvrage = texte(x.ouvrage, 200), raison = texte(x.raison, 500);
    if (!ouvrage || !raison) return null;
    out.push({ lot: x.lot as CodeLot, ouvrage, raison });
  }
  return out;
}

function ligne(v: unknown): LigneChiffree | string {
  if (!estObj(v)) return 'ligne non objet';
  const id = texte(v.id, 200), ouvrage = texte(v.ouvrage, 200), designation = texte(v.designation, 300), regle = texteOuVide(v.regle, 500);
  if (!id || !ouvrage || !designation || regle === null) return `ligne « ${String(v.id).slice(0, 40)} » : identifiant, ouvrage, désignation ou règle invalide`;
  if (!CODES_LOTS.includes(v.lot as CodeLot)) return `ligne ${id} : lot inconnu`;
  if (!UNITES.includes(v.unite as Unite)) return `ligne ${id} : unité inconnue`;
  if (!SOURCES.includes(v.source as SourceQuantite)) return `ligne ${id} : source de quantité inconnue`;
  if (!PROVENANCES.includes(v.provenancePrix as ProvenancePrix)) return `ligne ${id} : provenance du prix inconnue`;
  const quantite = fini(v.quantite, 0, 1e9), pu = fini(v.prixUnitaireHT, 0, 1e8), montant = fini(v.montantHT, 0, MAX_MONTANT_EUR);
  if (quantite === null || pu === null || montant === null) return `ligne ${id} : quantité, prix unitaire ou montant hors bornes`;
  const out: Record<string, unknown> = {
    id, lot: v.lot, ouvrage, designation, unite: v.unite, quantite, source: v.source, regle,
    prixUnitaireHT: pu, provenancePrix: v.provenancePrix, montantHT: montant,
  };
  if (v.uniformat !== undefined) { const u = texte(v.uniformat, 20); if (!u) return `ligne ${id} : code Uniformat invalide`; out.uniformat = u; }
  if (v.batimentId !== undefined) { const b = texte(v.batimentId, 200); if (!b) return `ligne ${id} : bâtiment invalide`; out.batimentId = b; }
  if (v.niveau !== undefined) { const n = texte(v.niveau, 40); if (!n) return `ligne ${id} : niveau invalide`; out.niveau = n; }
  if (v.elements !== undefined) { const e = textes(v.elements, 2000, 200); if (!e) return `ligne ${id} : éléments invalides`; out.elements = e; }
  if (v.hypotheses !== undefined) { const h = textes(v.hypotheses, 20, 500); if (!h) return `ligne ${id} : hypothèses invalides`; out.hypotheses = h; }
  return out as unknown as LigneChiffree;
}

function totalLot(v: unknown): TotalLot | string {
  if (!estObj(v) || !CODES_LOTS.includes(v.lot as CodeLot)) return 'total de lot invalide (code)';
  const libelle = texte(v.libelle, 200);
  const montant = fini(v.montantHT, 0, MAX_MONTANT_EUR), part = fini(v.partMesuree, 0, 1);
  const lignes = typeof v.lignes === 'number' && Number.isInteger(v.lignes) && v.lignes >= 0 && v.lignes <= MAX_LIGNES_CHIFFRAGE ? v.lignes : null;
  if (!libelle || montant === null || part === null || lignes === null) return `lot ${String(v.lot)} : libellé, montant, part mesurée ou nombre de lignes invalide`;
  return { lot: v.lot as CodeLot, libelle, montantHT: montant, partMesuree: part, lignes };
}

/** Valide un chiffrage reçu ; motif en français si refusé. */
export function lireChiffrageDetaille(v: unknown): LectureChiffrage {
  try {
    if (!estObj(v)) return { ok: false, motif: 'chiffrage absent' };
    if (v.format !== CHIFFRAGE_FORMAT) return { ok: false, motif: 'format inconnu (attendu mimmoza-chiffrage)' };
    if (v.version !== CHIFFRAGE_VERSION) return { ok: false, motif: `version ${String(v.version)} non prise en charge (attendu ${CHIFFRAGE_VERSION})` };
    if (!NIVEAUX.includes(v.niveau as NiveauChiffrage)) return { ok: false, motif: 'niveau inconnu (lot ou dpgf)' };
    const empreinteModele = texte(v.empreinteModele, 200);
    if (!empreinteModele) return { ok: false, motif: 'empreinte du modèle absente' };
    if (typeof v.empreinte !== 'string' || !MOTIF_EMPREINTE.test(v.empreinte)) return { ok: false, motif: 'empreinte du chiffrage absente ou mal formée' };
    if (typeof v.dateValeur !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(v.dateValeur)) return { ok: false, motif: 'date de valeur invalide (AAAA-MM)' };
    if (v.departement !== null && (typeof v.departement !== 'string' || !/^(\d{2,3}|2A|2B)$/.test(v.departement))) return { ok: false, motif: 'département invalide' };
    const coef = fini(v.coefficientRegional, 0.5, 2);
    if (coef === null) return { ok: false, motif: 'coefficient régional hors bornes (0,5 à 2)' };
    if (!Array.isArray(v.lignes) || v.lignes.length > MAX_LIGNES_CHIFFRAGE) return { ok: false, motif: 'lignes absentes ou trop nombreuses' };
    const lignes: LigneChiffree[] = [];
    const ids = new Set<string>();
    for (const x of v.lignes) {
      const l = ligne(x);
      if (typeof l === 'string') return { ok: false, motif: l };
      if (ids.has(l.id)) return { ok: false, motif: `ligne ${l.id} en double` };
      ids.add(l.id); lignes.push(l);
    }
    if (!Array.isArray(v.lots) || v.lots.length === 0 || v.lots.length > CODES_LOTS.length) return { ok: false, motif: 'totaux par lot absents' };
    const lots: TotalLot[] = [];
    for (const x of v.lots) {
      const t = totalLot(x);
      if (typeof t === 'string') return { ok: false, motif: t };
      if (lots.some((y) => y.lot === t.lot)) return { ok: false, motif: `lot ${t.lot} en double` };
      lots.push(t);
    }
    lots.sort((a, b) => a.lot.localeCompare(b.lot));
    const totalHT = fini(v.totalHT, 0, MAX_MONTANT_EUR);
    if (totalHT === null || totalHT <= 0) return { ok: false, motif: 'total HT nul ou invalide' };
    const sommeLots = lots.reduce((s, l) => s + l.montantHT, 0);
    if (!proche(sommeLots, totalHT)) return { ok: false, motif: 'la somme des lots ne fait pas le total HT' };
    if (lignes.length > 0) {
      const sommeLignes = lignes.reduce((s, l) => s + l.montantHT, 0);
      if (!proche(sommeLignes, totalHT)) return { ok: false, motif: 'la somme des lignes ne fait pas le total HT' };
    }
    const al = estObj(v.aleas) ? v.aleas : null;
    const taux = al ? fini(al.taux, 0, 0.5) : null, montantAleas = al ? fini(al.montantHT, 0, MAX_MONTANT_EUR) : null;
    if (taux === null || montantAleas === null) return { ok: false, motif: 'aléas invalides (taux en fraction, 0 à 0,5)' };
    const totalAvecAleasHT = fini(v.totalAvecAleasHT, 0, MAX_MONTANT_EUR);
    if (totalAvecAleasHT === null || !proche(totalAvecAleasHT, totalHT + montantAleas)) return { ok: false, motif: 'total avec aléas incohérent' };
    const tauxTVA = fini(v.tauxTVA, 0, 0.3);
    if (tauxTVA === null) return { ok: false, motif: 'taux de TVA invalide (fraction, 0 à 0,3)' };
    const totalTTC = fini(v.totalTTC, 0, MAX_MONTANT_EUR * 1.3);
    if (totalTTC === null || !proche(totalTTC, totalAvecAleasHT * (1 + tauxTVA))) return { ok: false, motif: 'total TTC incohérent' };
    const r = estObj(v.ratios) ? v.ratios : null;
    if (!r) return { ok: false, motif: 'ratios absents' };
    const ratio = (x: unknown): number | null | undefined => (x === null ? null : fini(x, 0, 1e7) ?? undefined);
    const parM2SDP = ratio(r.parM2SDP), parM2SHAB = ratio(r.parM2SHAB), parLogement = ratio(r.parLogement);
    if (parM2SDP === undefined || parM2SHAB === undefined || parLogement === undefined) return { ok: false, motif: 'ratios invalides' };
    const precision = fini(v.precision, 0.001, 0.5);
    if (precision === null) return { ok: false, motif: 'précision invalide (fraction, par exemple 0,15 pour ±15 %)' };
    const hypotheses = textes(v.hypotheses, 200, 500);
    if (!hypotheses) return { ok: false, motif: 'hypothèses invalides' };
    const nonChiffre = nonChiffres(v.nonChiffre);
    if (!nonChiffre) return { ok: false, motif: 'liste « non chiffré » invalide' };
    if (typeof v.emisLe !== 'string' || v.emisLe.length > 40 || !Number.isFinite(Date.parse(v.emisLe))) return { ok: false, motif: 'date d’émission invalide' };
    const chiffrage: Chiffrage = {
      format: CHIFFRAGE_FORMAT, version: CHIFFRAGE_VERSION, niveau: v.niveau as NiveauChiffrage, empreinteModele, empreinte: v.empreinte,
      dateValeur: v.dateValeur, departement: v.departement as string | null, coefficientRegional: coef, lignes, lots, totalHT,
      aleas: { taux, montantHT: montantAleas }, totalAvecAleasHT, tauxTVA, totalTTC,
      ratios: { parM2SDP, parM2SHAB, parLogement }, precision, hypotheses, nonChiffre, emisLe: v.emisLe,
    };
    return { ok: true, chiffrage };
  } catch {
    return { ok: false, motif: 'chiffrage illisible' };
  }
}

/** Valide un chiffrage reçu ; null s'il est refusé. */
export function lireChiffrage(v: unknown): Chiffrage | null {
  const r = lireChiffrageDetaille(v);
  return r.ok ? r.chiffrage : null;
}

/** `a` est-il plus récent que `b` ? (horodatage d'émission). */
export function chiffragePlusRecent(a: Pick<Chiffrage, 'emisLe'>, b: Pick<Chiffrage, 'emisLe'> | null): boolean {
  return !b || Date.parse(a.emisLe) >= Date.parse(b.emisLe);
}

/**
 * MISE À JOUR PAR EMPREINTE : un chiffrage reçu remplace l'actuel s'il en diffère (empreinte) et n'est pas plus ancien.
 * Même empreinte → rien (aucun recalcul, aucun rendu).
 */
export function doitRemplacerChiffrage(actuel: Pick<Chiffrage, 'empreinte' | 'emisLe'> | null, recu: Pick<Chiffrage, 'empreinte' | 'emisLe'>): boolean {
  if (!actuel) return true;
  if (actuel.empreinte === recu.empreinte) return false;
  return chiffragePlusRecent(recu, actuel);
}
