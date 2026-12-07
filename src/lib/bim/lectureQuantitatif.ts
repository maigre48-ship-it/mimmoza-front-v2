// src/lib/bim/lectureQuantitatif.ts — C2-BIM-CHIFFRAGE-3 (03/12/2026)
// ─────────────────────────────────────────────────────────────────────────────
// LECTURE SANS CONFIANCE du `Quantitatif` (contrat `mimmoza-quantitatif` v1, contratChiffrage.ts) que le Studio joint au
// chiffrage (valeur stockée `mimmoza.chiffrage.v1.*`, champ additif `quantitatif`). Il donne aux ouvrages SANS PRIX leur
// quantité, leur unité et la SOURCE de la quantité (mesurée / estimée / saisie) : l'utilisateur n'a plus que le prix à
// renseigner dans la DPGF. Règles :
//   · jamais d'exception : null + motif si l'ensemble est malformé (format, version, empreinte, listes) ;
//   · chaque LIGNE est vérifiée : identifiant, lot connu, ouvrage, désignation, unité CONNUE, quantité finie ≥ 0 et
//     bornée, source OBLIGATOIRE et connue, règle (texte) ; une ligne invalide est ÉCARTÉE (comptée et dite), jamais
//     corrigée : son ouvrage reste « quantité et prix à renseigner » comme avant ;
//   · copie NETTOYÉE (seuls les champs du contrat, textes bornés).
// Module PUR (testé par node --test).
// ─────────────────────────────────────────────────────────────────────────────

import {
  LOTS, QUANTITATIF_FORMAT, QUANTITATIF_VERSION,
  type CodeLot, type LigneQuantitatif, type Quantitatif, type SourceQuantite, type Unite,
} from './contratChiffrage.ts';

const CODES_LOTS: readonly string[] = LOTS.map((l) => l.code);
export const UNITES_QUANTITATIF: readonly Unite[] = ['U', 'ml', 'm2', 'm3', 'kg', 'ens', 'forfait'];
export const SOURCES_QUANTITE: readonly SourceQuantite[] = ['mesure', 'estime', 'saisi'];
export const MAX_LIGNES_QUANTITATIF = 5000;
export const MAX_QUANTITE = 1e9;

export type LectureQuantitatif =
  | { ok: true; quantitatif: Quantitatif; ecartees: readonly string[] }
  | { ok: false; motif: string };

type Obj = Record<string, unknown>;
const estObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const texte = (v: unknown, max: number): string | null => (typeof v === 'string' && v.length > 0 && v.length <= max ? v : null);
const texteOuVide = (v: unknown, max: number): string | null => (typeof v === 'string' && v.length <= max ? v : null);

function textes(v: unknown, maxItems: number, maxLong: number): string[] | null {
  if (!Array.isArray(v) || v.length > maxItems) return null;
  const out: string[] = [];
  for (const x of v) { const t = texteOuVide(x, maxLong); if (t === null) return null; out.push(t); }
  return out;
}

/** Une ligne du quantitatif, nettoyée ; ou le motif du refus (en français). */
export function lireLigneQuantitatif(v: unknown): LigneQuantitatif | string {
  if (!estObj(v)) return 'ligne non objet';
  const id = texte(v.id, 200);
  if (!id) return 'ligne sans identifiant';
  const ouvrage = texte(v.ouvrage, 200), designation = texte(v.designation, 300), regle = texteOuVide(v.regle, 500);
  if (!ouvrage || !designation || regle === null) return `ligne ${id} : ouvrage, désignation ou règle invalide`;
  if (!CODES_LOTS.includes(v.lot as string)) return `ligne ${id} : lot inconnu`;
  if (!UNITES_QUANTITATIF.includes(v.unite as Unite)) return `ligne ${id} : unité inconnue`;
  if (v.source === undefined || v.source === null) return `ligne ${id} : source de la quantité absente`;
  if (!SOURCES_QUANTITE.includes(v.source as SourceQuantite)) return `ligne ${id} : source de la quantité inconnue`;
  if (typeof v.quantite !== 'number' || !Number.isFinite(v.quantite) || v.quantite < 0 || v.quantite > MAX_QUANTITE) return `ligne ${id} : quantité invalide (nombre fini, positif ou nul, attendu)`;
  const out: Record<string, unknown> = { id, lot: v.lot as CodeLot, ouvrage, designation, unite: v.unite, quantite: v.quantite, source: v.source, regle };
  if (v.uniformat !== undefined) { const u = texte(v.uniformat, 20); if (!u) return `ligne ${id} : code Uniformat invalide`; out.uniformat = u; }
  if (v.batimentId !== undefined) { const b = texte(v.batimentId, 200); if (!b) return `ligne ${id} : bâtiment invalide`; out.batimentId = b; }
  if (v.niveau !== undefined) { const n = texte(v.niveau, 40); if (!n) return `ligne ${id} : niveau invalide`; out.niveau = n; }
  if (v.elements !== undefined) { const e = textes(v.elements, 2000, 200); if (!e) return `ligne ${id} : éléments invalides`; out.elements = e; }
  if (v.hypotheses !== undefined) { const h = textes(v.hypotheses, 20, 500); if (!h) return `ligne ${id} : hypothèses invalides`; out.hypotheses = h; }
  return out as unknown as LigneQuantitatif;
}

/** Valide un quantitatif reçu ; lignes invalides écartées (motifs rendus), ensemble malformé refusé. */
export function lireQuantitatifDetaille(v: unknown): LectureQuantitatif {
  try {
    if (!estObj(v)) return { ok: false, motif: 'quantitatif absent' };
    if (v.format !== QUANTITATIF_FORMAT) return { ok: false, motif: 'format inconnu (attendu mimmoza-quantitatif)' };
    if (v.version !== QUANTITATIF_VERSION) return { ok: false, motif: `version ${String(v.version)} non prise en charge (attendu ${QUANTITATIF_VERSION})` };
    const empreinteModele = texte(v.empreinteModele, 200);
    if (!empreinteModele) return { ok: false, motif: 'empreinte du modèle absente' };
    if (!Array.isArray(v.lignes) || v.lignes.length > MAX_LIGNES_QUANTITATIF) return { ok: false, motif: 'lignes absentes ou trop nombreuses' };
    const lignes: LigneQuantitatif[] = [];
    const ecartees: string[] = [];
    const ids = new Set<string>();
    for (const x of v.lignes) {
      const l = lireLigneQuantitatif(x);
      if (typeof l === 'string') { ecartees.push(l); continue; }
      if (ids.has(l.id)) { ecartees.push(`ligne ${l.id} en double`); continue; }
      ids.add(l.id); lignes.push(l);
    }
    const nq: { lot: CodeLot; ouvrage: string; raison: string }[] = [];
    if (v.nonQuantifie !== undefined) {
      if (!Array.isArray(v.nonQuantifie) || v.nonQuantifie.length > 500) return { ok: false, motif: 'liste « non quantifié » invalide' };
      for (const x of v.nonQuantifie) {
        if (!estObj(x) || !CODES_LOTS.includes(x.lot as string)) return { ok: false, motif: 'liste « non quantifié » invalide' };
        const ouvrage = texte(x.ouvrage, 200), raison = texte(x.raison, 500);
        if (!ouvrage || !raison) return { ok: false, motif: 'liste « non quantifié » invalide' };
        nq.push({ lot: x.lot as CodeLot, ouvrage, raison });
      }
    }
    const hypotheses = v.hypotheses === undefined ? [] : textes(v.hypotheses, 200, 500);
    if (!hypotheses) return { ok: false, motif: 'hypothèses invalides' };
    return {
      ok: true,
      quantitatif: { format: QUANTITATIF_FORMAT, version: QUANTITATIF_VERSION, empreinteModele, lignes, nonQuantifie: nq, hypotheses },
      ecartees,
    };
  } catch {
    return { ok: false, motif: 'quantitatif illisible' };
  }
}

/** Valide un quantitatif reçu ; null s'il est refusé (les lignes invalides sont seulement écartées). */
export function lireQuantitatif(v: unknown): Quantitatif | null {
  const r = lireQuantitatifDetaille(v);
  return r.ok ? r.quantitatif : null;
}
