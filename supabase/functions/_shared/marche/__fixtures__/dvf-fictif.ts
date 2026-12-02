// supabase/functions/_shared/marche/__fixtures__/dvf-fictif.ts
// =============================================================================
// MARCHE-1 — JEUX DVF **FICTIFS** (synthétiques), au format des colonnes geo-dvf d'Etalab.
//
//   ⚠️ FICTIF : aucune de ces ventes n'existe. Communes, codes INSEE (99xxx : département inexistant), adresses,
//   prix et coordonnées sont générés par un générateur pseudo-aléatoire À GRAINE FIXE (résultat identique à chaque
//   exécution). Ils servent UNIQUEMENT aux tests du moteur (doublons, ventes groupées, VEFA, aberrants, faible
//   échantillon). Ils ne sont jamais affichés en production et ne décrivent aucun marché réel.
//
// Pourquoi pas de données réelles : le 02/12/2026, files.data.gouv.fr (geo-dvf, Licence Ouverte 2.0) a été refusé par
// le mandataire réseau de la VM ET du conteneur (HTTP 403). La validation sur données réelles reste à faire (journal
// MARCHE-1 § 9 : commandes PowerShell pour enregistrer trois communes réelles et rejouer ces tests).
// =============================================================================
import type { LigneDvf } from '../etudeMarche.ts';

/** Générateur congruentiel (graine fixe) : déterministe, sans Math.random. */
function prng(graine: number): () => number {
  let s = graine >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

const VEFA = "Vente en l'état futur d'achèvement";

interface Commune { insee: string; nom: string; lat: number; lon: number }
export const GRANDE_VILLE_FICTIVE: Commune = { insee: '99101', nom: 'Grande-Ville-FICTIF', lat: 45.0, lon: 4.0 };
export const VILLE_MOYENNE_FICTIVE: Commune = { insee: '99201', nom: 'Ville-Moyenne-FICTIF', lat: 46.0, lon: 2.0 };
export const VILLAGE_FICTIF: Commune = { insee: '99301', nom: 'Village-FICTIF', lat: 44.0, lon: 1.0 };

/** Décalage en degrés pour ~`m` mètres (approximation locale suffisante pour un jeu d'essai). */
const dLat = (m: number) => m / 111_320;
const dLon = (m: number, lat: number) => m / (111_320 * Math.cos((lat * Math.PI) / 180));

function ligne(c: Commune, o: {
  id: string; date: string; nature?: string; valeur: number | null; type: string | null; surface: number | null; pieces?: number | null;
  distM: number; angle: number; lot?: string; parcelle?: string; coord?: boolean;
}): LigneDvf {
  const lat = c.lat + dLat(o.distM * Math.sin(o.angle));
  const lon = c.lon + dLon(o.distM * Math.cos(o.angle), c.lat);
  return {
    id_mutation: o.id, date_mutation: o.date, numero_disposition: '000001', nature_mutation: o.nature ?? 'Vente',
    valeur_fonciere: o.valeur === null ? '' : String(o.valeur), adresse_numero: String(1 + (o.id.length % 40)), adresse_suffixe: '',
    adresse_nom_voie: 'RUE FICTIVE', code_postal: '99000', code_commune: c.insee, nom_commune: c.nom, code_departement: '99',
    id_parcelle: o.parcelle ?? `${c.insee}000AB${o.id.slice(-4).padStart(4, '0')}`, lot1_numero: o.lot ?? '',
    type_local: o.type ?? '', surface_reelle_bati: o.surface === null ? '' : String(o.surface),
    nombre_pieces_principales: o.pieces === null || o.pieces === undefined ? '' : String(o.pieces),
    longitude: o.coord === false ? '' : lon.toFixed(6), latitude: o.coord === false ? '' : lat.toFixed(6),
  };
}

const iso = (annee: number, mois: number, jour: number) => `${annee}-${String(mois).padStart(2, '0')}-${String(jour).padStart(2, '0')}`;

/**
 * Grande ville FICTIVE : ~360 ventes d'ancien (appartements surtout) sur 2021-2026 autour de 4 200 €/m² (+3 %/an),
 * 30 VEFA avec surface autour de 5 600 €/m², 10 VEFA SANS surface, 12 ventes groupées, 15 lignes en double (même lot
 * répété sur deux parcelles), 4 prix aberrants (dont 2 hors bornes), 6 ventes sans coordonnées, 5 adjudications.
 */
export function grandeVilleFictive(): LigneDvf[] {
  const r = prng(101);
  const c = GRANDE_VILLE_FICTIVE;
  const out: LigneDvf[] = [];
  let k = 0;
  const id = () => `FICTIF-GV-${String(++k).padStart(5, '0')}`;
  for (let i = 0; i < 360; i++) {
    const annee = 2021 + Math.floor(r() * 5.5);
    const mois = 1 + Math.floor(r() * 12);
    const date = iso(Math.min(annee, 2026), annee >= 2026 ? Math.min(mois, 6) : mois, 1 + Math.floor(r() * 28));
    const appart = r() < 0.8;
    const pieces = appart ? 1 + Math.floor(r() * 5) : 3 + Math.floor(r() * 4);
    const surface = Math.round((appart ? 18 + pieces * 17 : 60 + pieces * 18) * (0.85 + r() * 0.3));
    const tendance = 1 + 0.03 * (Number(date.slice(0, 4)) - 2021);
    const prixM2 = 4200 * tendance * (0.75 + r() * 0.5) * (appart ? 1 : 0.85);
    const ident = id();
    const l = ligne(c, { id: ident, date, valeur: Math.round(prixM2 * surface), type: appart ? 'Appartement' : 'Maison', surface, pieces, distM: r() * 2500, angle: r() * 6.283, coord: i % 60 !== 7, lot: appart ? String(10 + i) : '' });
    out.push(l);
    // Dépendance (cave, parking) sur la même mutation : ignorée, sans effet sur le prix.
    if (i % 9 === 0) out.push({ ...l, type_local: 'Dépendance', surface_reelle_bati: '', nombre_pieces_principales: '0', lot1_numero: String(500 + i) });
    // Doublon : la même vente répétée sur une seconde parcelle.
    if (i % 24 === 0) out.push({ ...l, id_parcelle: `${c.insee}000AC${String(i).padStart(4, '0')}` });
  }
  for (let i = 0; i < 30; i++) {
    const date = iso(2024 + (i % 2), 1 + (i % 12), 3 + (i % 20));
    const pieces = 1 + (i % 4);
    const surface = 25 + pieces * 18;
    out.push(ligne(c, { id: id(), nature: VEFA, date, valeur: Math.round(5600 * (0.9 + r() * 0.2) * surface), type: 'Appartement', surface, pieces, distM: 300 + r() * 1200, angle: r() * 6.283, lot: String(900 + i) }));
  }
  for (let i = 0; i < 10; i++) out.push(ligne(c, { id: id(), nature: VEFA, date: iso(2025, 2 + i, 10), valeur: 250000 + i * 1000, type: null, surface: null, distM: 800, angle: 1 }));
  for (let i = 0; i < 12; i++) {
    const ident = id(), date = iso(2025, 1 + i, 15);
    out.push(ligne(c, { id: ident, date, valeur: 900000, type: 'Appartement', surface: 45, pieces: 2, distM: 600, angle: 2, lot: '1' }));
    out.push(ligne(c, { id: ident, date, valeur: 900000, type: 'Appartement', surface: 62, pieces: 3, distM: 600, angle: 2, lot: '2' }));
  }
  out.push(ligne(c, { id: id(), date: iso(2025, 5, 2), valeur: 1_900_000, type: 'Appartement', surface: 41, pieces: 2, distM: 400, angle: 0.5 }));   // ~46 000 €/m² : hors bornes
  out.push(ligne(c, { id: id(), date: iso(2025, 6, 2), valeur: 9_000, type: 'Appartement', surface: 30, pieces: 1, distM: 400, angle: 0.6 }));      // 300 €/m² : hors bornes
  out.push(ligne(c, { id: id(), date: iso(2025, 7, 2), valeur: 1_150_000, type: 'Appartement', surface: 50, pieces: 2, distM: 500, angle: 0.7 }));  // 23 000 €/m² : aberrant
  out.push(ligne(c, { id: id(), date: iso(2025, 8, 2), valeur: 48_000, type: 'Appartement', surface: 60, pieces: 3, distM: 500, angle: 0.8 }));     // 800 €/m² : aberrant
  for (let i = 0; i < 5; i++) out.push(ligne(c, { id: id(), nature: 'Adjudication', date: iso(2025, 3, 3 + i), valeur: 120000, type: 'Appartement', surface: 40, pieces: 2, distM: 900, angle: 3 }));
  return out;
}

/**
 * Ville moyenne FICTIVE : 70 ventes sur 2021-2026 (maisons majoritaires, ~2 300 €/m²), toutes à plus de 1 km du centre
 * sauf 6 (le rayon de 1 km doit donc être élargi), 3 VEFA SANS surface (référence du neuf absente).
 */
export function villeMoyenneFictive(): LigneDvf[] {
  const r = prng(202);
  const c = VILLE_MOYENNE_FICTIVE;
  const out: LigneDvf[] = [];
  for (let i = 0; i < 70; i++) {
    const annee = 2021 + (i % 6);
    const date = iso(annee, annee === 2026 ? 1 + (i % 5) : 1 + (i % 12), 1 + (i % 27));
    const maison = r() < 0.7;
    const pieces = maison ? 3 + Math.floor(r() * 4) : 1 + Math.floor(r() * 4);
    const surface = Math.round((maison ? 70 + pieces * 15 : 25 + pieces * 17) * (0.9 + r() * 0.2));
    out.push(ligne(c, { id: `FICTIF-VM-${String(i).padStart(4, '0')}`, date, valeur: Math.round(2300 * (0.8 + r() * 0.4) * surface), type: maison ? 'Maison' : 'Appartement', surface, pieces, distM: i < 6 ? 200 + i * 100 : 1100 + r() * 2500, angle: r() * 6.283 }));
  }
  for (let i = 0; i < 3; i++) out.push(ligne(c, { id: `FICTIF-VM-V${i}`, nature: VEFA, date: iso(2025, 4 + i, 12), valeur: 210000, type: null, surface: null, distM: 900, angle: 2 }));
  return out;
}

/** Village FICTIF : 6 ventes de maisons en 5 ans, dont une sans pièce renseignée ; aucune VEFA. */
export function villageFictif(): LigneDvf[] {
  const c = VILLAGE_FICTIF;
  const ventes: [string, number, number, number | null][] = [
    ['2021-09-14', 128000, 95, 4], ['2022-06-02', 155000, 110, 5], ['2023-03-21', 98000, 82, null],
    ['2024-05-30', 176000, 120, 5], ['2025-02-11', 142000, 101, 4], ['2025-10-08', 165000, 105, 4],
  ];
  return ventes.map(([date, valeur, surface, pieces], i) => ligne(c, { id: `FICTIF-VI-${i}`, date, valeur, type: 'Maison', surface, pieces, distM: 300 + i * 400, angle: i }));
}

export const SOURCE_FICTIVE = Object.freeze({
  nom: 'Jeu FICTIF au format geo-dvf (aucune vente réelle)', url: null, licence: null, millesimes: [2021, 2022, 2023, 2024, 2025, 2026],
});
