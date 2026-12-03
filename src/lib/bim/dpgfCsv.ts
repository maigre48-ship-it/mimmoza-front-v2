// src/lib/bim/dpgfCsv.ts — C2-BIM-CHIFFRAGE-1 (03/12/2026)
// ─────────────────────────────────────────────────────────────────────────────
// EXPORT DE LA DPGF au format CSV « Excel français » (module PUR, testé) : UTF-8 avec BOM, séparateur « ; », décimales
// à la virgule, une ligne par article, un sous-total par lot, puis total HT, aléas, total avec aléas, TVA, TTC et la
// mention d'estimation. Les lignes à renseigner gardent leurs cellules de prix et de montant VIDES (jamais 0).
// Une cellule de texte commençant par = + - @ est préfixée d'une apostrophe (pas de formule injectée dans le tableur).
// ─────────────────────────────────────────────────────────────────────────────

import { LIBELLES_PROVENANCE_PRIX, LIBELLES_SOURCE_QUANTITE, LIBELLES_STATUT, type Dpgf } from './dpgf.ts';

export const MIME_CSV = 'text/csv;charset=utf-8';
export const ENTETES_DPGF = [
  'N°', 'Lot', 'Désignation', 'Ouvrage', 'Unité', 'Quantité', 'Origine de la quantité',
  'Prix unitaire HT (€)', 'Origine du prix', 'Source du prix', 'Montant HT (€)', 'Statut',
] as const;

type Cellule = string | number | null;

/** Nombre au format français, sans séparateur de milliers (lisible par Excel FR), au plus 3 décimales. */
export function nombreCsv(v: number, decimales = 2): string {
  const f = 10 ** decimales;
  const r = Math.round(v * f + (v >= 0 ? 1e-9 : -1e-9)) / f;
  return String(r === 0 ? 0 : r).replace('.', ',');
}

export function celluleCsv(c: Cellule): string {
  if (c === null) return '';
  if (typeof c === 'number') return nombreCsv(c, 3);
  let t = c.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
  if (/^[=+\-@]/.test(t)) t = `'${t}`;
  return /[";\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
}

const ligne = (cs: readonly Cellule[]): string => cs.map(celluleCsv).join(';');

export interface ProjetCsv { readonly nom?: string | null }

export function dpgfEnCsv(d: Dpgf, projet: ProjetCsv = {}): string {
  const L: string[] = [];
  L.push(ligne([`DPGF — ${projet.nom?.trim() || 'Projet'}`]));
  L.push(ligne([`${d.mention}. Valeur ${d.dateValeur}${d.departement ? `, département ${d.departement}` : ''}.`]));
  if (!d.complet) L.push(ligne([`Attention : ${d.lignesARenseigner} ligne(s) à renseigner — total partiel, sous-estimé.`]));
  L.push('');
  L.push(ligne([...ENTETES_DPGF]));
  for (const lot of d.lots) {
    L.push(ligne([lot.code, `Lot ${lot.code} — ${lot.libelle}`]));
    for (const x of lot.lignes) {
      L.push(ligne([
        x.numero, lot.code, x.designation, x.ouvrage, x.unite, x.quantite,
        x.sourceQuantite ? LIBELLES_SOURCE_QUANTITE[x.sourceQuantite] : null,
        x.prixUnitaireHT !== null ? nombreCsv(x.prixUnitaireHT) : null,
        x.provenancePrix ? LIBELLES_PROVENANCE_PRIX[x.provenancePrix] : null,
        x.sourcePrix,
        x.montantHT !== null ? nombreCsv(x.montantHT) : null,
        LIBELLES_STATUT[x.statut],
      ]));
    }
    L.push(ligne(['', `Sous-total lot ${lot.code}${lot.lignesARenseigner ? ` (${lot.lignesARenseigner} ligne(s) à renseigner non comptée(s))` : ''}`,
      null, null, null, null, null, null, null, null, nombreCsv(lot.sousTotalHT), null]));
  }
  L.push('');
  const total = (lib: string, v: number) => L.push(ligne(['', lib, null, null, null, null, null, null, null, null, nombreCsv(v), null]));
  total(`Total HT${d.complet ? '' : ' (partiel)'}`, d.totalHT);
  total(`Aléas et imprévus ${nombreCsv(d.aleas.taux * 100, 1)} %`, d.aleas.montantHT);
  total('Total HT avec aléas', d.totalAvecAleasHT);
  total(`TVA ${nombreCsv(d.tauxTVA * 100, 1)} %`, d.montantTVA);
  total('Total TTC', d.totalTTC);
  if (d.avertissements.length) {
    L.push('');
    for (const a of d.avertissements) L.push(ligne([`À noter : ${a}`]));
  }
  return `﻿${L.join('\r\n')}\r\n`;
}
