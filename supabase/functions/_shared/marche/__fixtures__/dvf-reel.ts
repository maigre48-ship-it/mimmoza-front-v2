// supabase/functions/_shared/marche/__fixtures__/dvf-reel.ts
// =============================================================================
// MARCHE-2 — EXTRAITS DE DONNÉES DVF RÉELLES (tests uniquement).
//
// Source : « Demandes de valeurs foncières géolocalisées » (DVF, DGFiP ; mise en forme Etalab « geo-dvf »),
// https://files.data.gouv.fr/geo-dvf/latest/csv/<année>/communes/<dép>/<insee>.csv — Licence Ouverte 2.0 (Etalab).
// Fichiers 2021 à 2025 téléchargés par Albé le 02/12/2026 (C:\Users\maigr\Dev\_dvf-reel), extraits ici SANS
// modification de contenu (lignes CSV recopiées telles quelles, en-tête geo-dvf d'origine) :
//   · reel/ascain-64065-extrait.csv : Ascain (64065), toutes les lignes des mutations postérieures au 22/12/2023 dont
//     la première ligne est à 1 km ou moins du point 43.3434, -1.6203, plus les mutations du 22/12/2025 (dernière date
//     des fichiers, ancre de la période) — 158 lignes ;
//   · reel/lyon3-69383-extrait.csv : Lyon 3e (69383), 7 VEFA choisies (surface bâtie, Carrez, sans surface,
//     dépendances déclarées avec une surface Carrez) — 11 lignes ;
//   · reel/bayonne-64102-extrait.csv : Bayonne (64102), 5 VEFA déclarées sans local (Carrez unique ; 2 et 10 lots
//     Carrez = ventes groupées) — 31 lignes.
//   · reel/bayonne-64102-vefa-2025.csv (NEUF-CARREZ-1, 14/12/2026) : Bayonne (64102), TOUTES les lignes « Vente en l'état
//     futur d'achèvement » du fichier 2025 (64102-2025.csv, sha256 1f260af4…35f6), recopiées telles quelles — 328 lignes.
// Ces ventes sont publiques ; elles ne servent qu'à vérifier le moteur. Aucune n'est modifiée ni inventée.
// =============================================================================
import { readFileSync } from 'node:fs';
import type { LigneDvf } from '../etudeMarche.ts';

export const SOURCE_REELLE = Object.freeze({
  nom: 'DVF géolocalisées (DGFiP, Etalab — geo-dvf), extrait de test',
  url: 'https://files.data.gouv.fr/geo-dvf/latest/csv',
  licence: 'Licence Ouverte 2.0',
  millesimes: [2021, 2022, 2023, 2024, 2025] as readonly number[],
});
export const ASCAIN = { insee: '64065', nom: 'Ascain', lat: 43.3434, lon: -1.6203 } as const;

/** Lit un extrait (CSV geo-dvf sans guillemets, vérifié) en lignes DVF. */
export function extraitReel(nom: 'ascain-64065-extrait.csv' | 'lyon3-69383-extrait.csv' | 'bayonne-64102-extrait.csv' | 'bayonne-64102-vefa-2025.csv'): LigneDvf[] {
  const l = readFileSync(new URL(`./reel/${nom}`, import.meta.url), 'utf8').split(/\r?\n/).filter((x) => x.trim());
  const tete = l[0].split(',');
  return l.slice(1).map((x) => { const v = x.split(','); return Object.fromEntries(tete.map((h, i) => [h, v[i] ?? ''])); });
}
