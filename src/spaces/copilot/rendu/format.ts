// src/spaces/copilot/rendu/format.ts
// UI-2 — Mise en forme des chiffres du contrat (module pur). Aucune valeur n'est recalculée : seulement affichée.
import type { Chiffre, NatureImage, Provenance, StatutLivrable } from '../../../../supabase/functions/_shared/conversation/blocs.ts';

const nf = (max: number, min = 0) => new Intl.NumberFormat('fr-FR', { maximumFractionDigits: max, minimumFractionDigits: min });

/** « 12,4 M€ », « 845 k€ », « 9 500 € » : montants importants lisibles en grand. */
export function eurosCourts(v: number): string {
  const a = Math.abs(v);
  if (a >= 1_000_000) return `${nf(a >= 10_000_000 ? 1 : 2).format(v / 1_000_000)} M€`;
  if (a >= 10_000) return `${nf(0).format(Math.round(v / 1000))} k€`;
  return `${nf(0).format(Math.round(v))} €`;
}
export const eurosComplets = (v: number): string => `${nf(0).format(Math.round(v))} €`;

export function afficherChiffre(c: Chiffre, court = false): string {
  switch (c.unite) {
    case 'EUR': return court ? eurosCourts(c.valeur) : eurosComplets(c.valeur);
    case 'EUR_M2': return `${nf(0).format(Math.round(c.valeur))} €/m²`;
    case 'PCT': return `${nf(1).format(c.valeur)} %`;
    case 'M2': return `${nf(0).format(c.valeur)} m²`;
    case 'MOIS': return `${nf(0).format(c.valeur)} mois`;
    case 'NOMBRE': return nf(2).format(c.valeur);
  }
}

export const LIBELLES_PROVENANCE: Readonly<Record<Provenance, string>> = { calcule: 'calculé', saisi: 'saisi', defaut: 'valeur par défaut' };

/** Info-bulle accessible : provenance, formule, référence. */
export function titreChiffre(c: Chiffre): string {
  return [`Valeur ${LIBELLES_PROVENANCE[c.source]}`, c.formule ? `Formule : ${c.formule}` : null, `Référence : ${c.ref}`].filter(Boolean).join(' · ');
}

export function dureeTexte(s: number | null | undefined): string | null {
  if (s === null || s === undefined || !Number.isFinite(s)) return null;
  const m = Math.floor(s / 60), r = Math.round(s % 60);
  return m ? `${m} min ${String(r).padStart(2, '0')} s` : `${r} s`;
}

export function tailleTexte(o: number | null | undefined): string | null {
  if (o === null || o === undefined || !Number.isFinite(o)) return null;
  if (o < 1024) return `${o} o`;
  if (o < 1024 * 1024) return `${nf(0).format(o / 1024)} Ko`;
  return `${nf(1).format(o / 1024 / 1024)} Mo`;
}

/** Indice de la meilleure marge (strictement unique), ou -1. */
export function indiceMeilleureMarge(marges: readonly (Chiffre | null)[]): number {
  let best = -1, val = -Infinity, egalite = false;
  marges.forEach((m, i) => {
    if (!m) return;
    if (m.valeur > val) { val = m.valeur; best = i; egalite = false; } else if (m.valeur === val) egalite = true;
  });
  return egalite || marges.filter(Boolean).length < 2 ? -1 : best;
}

export const LIBELLES_NATURE: Readonly<Record<NatureImage, string>> = {
  rendu_fidele: 'Rendu fidèle au projet',
  inspiration_ia: 'Inspiration IA — non contractuelle',
};

export const LIBELLES_STATUT: Readonly<Record<StatutLivrable, string>> = {
  pret: 'Prêt', en_cours: 'En cours', a_actualiser: 'À actualiser', indisponible: 'Indisponible',
};
