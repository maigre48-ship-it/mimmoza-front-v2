// supabase/functions/_shared/marche/ecln.ts
// =============================================================================
// BANQUE-ECLN-1 (08/12/2026) — REPÈRE DÉPARTEMENTAL DU NEUF (SDES, enquête ECLN).
//
// Quand DVF n'a pas assez de ventes en VEFA autour du projet (Ascain, Bayonne, Lyon 3e dans les extraits réels), le
// dossier banque comparait le prix de sortie à l'ANCIEN. Ce module donne un repère public du NEUF au niveau du
// département : le prix moyen au m² des logements neufs réservés par des particuliers, publié chaque trimestre par le
// SDES, pour le MÊME type de bien que le projet (ECLN « collectif » → Appartement, « individuel » → Maison ; la ligne
// « tous logements » n'est jamais utilisée).
//
// Données : fichier versionné `donnees/ecln-prix-departements.json` (aucune migration, décision d'Albé du 08/12/2026),
// régénéré par `__outils__/regenerer-ecln.mjs`. Licence ouverte (identifiant DiDo « fr-lo », décret n° 2017-638).
// Valeur « secret » ou sans réservation : AUCUNE valeur, jamais estimée.
//
// Pur : aucun réseau, aucune horloge. Le module importe le JSON (≈ 50 Ko) : il n'est PAS importé par prixNeuf.ts, qui
// reste léger pour le graphe du chat et du front ; l'appelant construit la référence ici et la passe à `ecartPrixSortie`.
// =============================================================================
import DONNEES from './donnees/ecln-prix-departements.json' with { type: 'json' };
import { VENTES_NEUF_ROBUSTE, type ReferenceEcln, type TypeBienNeuf } from './prixNeuf.ts';

export type { ReferenceEcln, StatutEcln } from './prixNeuf.ts';

interface LigneEcln { readonly reservations: number; readonly prixM2: number | null; readonly prixM2Publie: string | null }
interface DepartementEcln { readonly libelle: string | null; readonly collectif: LigneEcln; readonly individuel: LigneEcln; readonly tousLogements: LigneEcln }
export interface DonneesEcln {
  readonly schema: string;
  readonly source: {
    readonly trimestre: string; readonly periode: { readonly debut: string; readonly fin: string }; readonly datePublication: string;
    readonly millesimeDido: string; readonly urlJeu: string; readonly licence: { readonly identifiantDido: string; readonly mention: string };
  };
  readonly departements: Readonly<Record<string, DepartementEcln>>;
}

export const DONNEES_ECLN = DONNEES as unknown as DonneesEcln;

const COLONNE: Readonly<Record<TypeBienNeuf, 'collectif' | 'individuel'>> = { Appartement: 'collectif', Maison: 'individuel' };
const NEUFS_RESERVES: Readonly<Record<TypeBienNeuf, string>> = { Appartement: 'appartements neufs réservés', Maison: 'maisons neuves réservées' };
const grouper = (n: number): string => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

/**
 * Code département depuis un code INSEE de commune (« 64065 » → « 64 », « 69383 » → « 69 », « 2A004 » → « 2A »,
 * « 97411 » → « 974 ») ou depuis un code département déjà formé (« 64 », « 2b »). null si illisible. Pure.
 */
export function departementDepuisInsee(code: unknown): string | null {
  const c = typeof code === 'string' ? code.trim().toUpperCase() : typeof code === 'number' && Number.isInteger(code) ? String(code).padStart(5, '0') : '';
  if (/^\d{5}$/.test(c)) return c.startsWith('97') ? c.slice(0, 3) : c.slice(0, 2);
  if (/^2[AB]\d{3}$/.test(c)) return c.slice(0, 2);
  if (/^(\d{2}|2[AB]|97\d)$/.test(c)) return c;
  if (/^\d$/.test(c)) return `0${c}`;
  return null;
}

/**
 * Repère ECLN d'un département pour un type de bien (Appartement → « collectif », Maison → « individuel »). Pure.
 * Statuts : « disponible » (prix publié), « secret » (secret statistique), « sans_reservation » (aucune réservation
 * au trimestre), « departement_absent » (hors fichier : DOM, code inconnu), « non_lisible » (code ou type illisible).
 */
export function referenceEcln(codeDepartementOuInsee: unknown, type: unknown, donnees: DonneesEcln = DONNEES_ECLN): ReferenceEcln {
  const s = donnees.source;
  const t: TypeBienNeuf | null = type === 'Appartement' || type === 'Maison' ? type : null;
  const code = departementDepuisInsee(codeDepartementOuInsee);
  const source = `SDES, enquête ECLN, données départementales ${s.trimestre} (millésime ${s.millesimeDido}, publié le ${s.datePublication}), licence ouverte — ${s.urlJeu}`;
  const base = { statistique: 'moyenne' as const, base: 'TTC' as const, trimestre: s.trimestre, donneesJusquau: s.periode.fin, datePublication: s.datePublication, source, type: t };
  const lib = t ? `ECLN ${s.trimestre}, ${NEUFS_RESERVES[t]}` : `ECLN ${s.trimestre}`;
  if (!code || !t) {
    return { ...base, statut: 'non_lisible', departement: code ? { code, libelle: null } : null, valeurEurM2: null, reservations: null, indicatif: false,
      texte: `${lib} : ${!code ? 'département illisible' : 'type de bien illisible (appartements ou maisons attendus)'} — aucun repère départemental.` };
  }
  const d = donnees.departements[code];
  if (!d) {
    return { ...base, statut: 'departement_absent', departement: { code, libelle: null }, valeurEurM2: null, reservations: null, indicatif: false,
      texte: `${lib} : département ${code} absent des données départementales (diffusion SDES : France métropolitaine) — aucun repère départemental.` };
  }
  const departement = { code, libelle: d.libelle };
  const nomDep = `${d.libelle ?? 'département'} (${code})`;
  const l = d[COLONNE[t]];
  if (l.reservations <= 0) {
    return { ...base, statut: 'sans_reservation', departement, valeurEurM2: null, reservations: 0, indicatif: false,
      texte: `${lib}, ${nomDep} : aucune réservation au trimestre — aucun prix publié, non estimé.` };
  }
  if (l.prixM2 === null || !(l.prixM2 > 0)) {
    return { ...base, statut: 'secret', departement, valeurEurM2: null, reservations: l.reservations, indicatif: false,
      texte: `${lib}, ${nomDep} : prix couvert par le secret statistique (${l.reservations} réservation(s)) — non publié, non estimé.` };
  }
  const indicatif = l.reservations < VENTES_NEUF_ROBUSTE;
  return { ...base, statut: 'disponible', departement, valeurEurM2: l.prixM2, reservations: l.reservations, indicatif,
    texte: `Repère départemental ${lib}, ${nomDep} : prix moyen ${grouper(l.prixM2)} €/m² TTC hors parking sur ${l.reservations} réservation(s)${indicatif ? ` (indicatif : moins de ${VENTES_NEUF_ROBUSTE} réservations)` : ''} — moins précis que des ventes autour de la parcelle.` };
}

/**
 * Repère ECLN depuis une ÉTUDE de marché (complète ou compacte) : département de `perimetre.commune.insee`, type de
 * référence de l'étude (`reference.type`). Pure.
 */
export function referenceEclnDepuisEtude(etude: unknown, donnees: DonneesEcln = DONNEES_ECLN): ReferenceEcln {
  const e = etude && typeof etude === 'object' ? etude as Record<string, unknown> : {};
  const perim = e.perimetre && typeof e.perimetre === 'object' ? e.perimetre as Record<string, unknown> : {};
  const commune = perim.commune && typeof perim.commune === 'object' ? perim.commune as Record<string, unknown> : {};
  const ref = e.reference && typeof e.reference === 'object' ? e.reference as Record<string, unknown> : {};
  return referenceEcln(commune.insee, ref.type, donnees);
}
