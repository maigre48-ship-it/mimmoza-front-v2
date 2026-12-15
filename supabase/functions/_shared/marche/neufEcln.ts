// supabase/functions/_shared/marche/neufEcln.ts
// =============================================================================
// NEUF-ECLN-1 (14/12/2026) — REPÈRE départemental du neuf (SDES, enquête ECLN) quand le neuf DVF de la commune est
// « insuffisant ».
//
// Constat (NEUF-CARREZ-1, décision 4) : à Ascain, même avec la surface Carrez des lots, le segment neuf (VEFA) reste
// « insuffisant » (VEFA déclarées sans aucune surface). Le dépôt a déjà un repère public du NEUF au niveau du
// département : `ecln.ts` (prix moyen au m² TTC des logements neufs RÉSERVÉS par des particuliers au trimestre, par
// type : collectif → appartements, individuel → maisons ; « tous logements » jamais utilisé ; secret ou sans
// réservation → aucune valeur, jamais estimée). Aucune nouvelle source, aucune donnée inventée.
//
// Interrupteur : COPILOT_ETUDE_MARCHE_NEUF_ECLN=actif, EN PLUS de COPILOT_ETUDE_MARCHE_SEGMENTS=actif (éteint par
// défaut : `segments_dvf` strictement identique, même référence). Allumé :
//   · pour chaque type (appartements, maisons) dont le segment neuf n'est PAS « ok » (après le complément Carrez s'il
//     est allumé), `segments_dvf.neuf_repere_ecln.parType.<type>` porte le repère ECLN du département de la commune
//     (ou le statut qui dit pourquoi il n'y en a pas : secret, sans réservation, département absent) ;
//   · le segment neuf lui-même (statut « insuffisant », transactions, médiane nulle) N'EST PAS modifié : le repère est
//     un objet À CÔTÉ, de nature « repere_departemental_ecln », jamais un prix DVF communal ni un prix de sortie
//     validé — « repère départemental (ECLN) — à confirmer localement » ;
//   · une phrase est ajoutée à `limites` (relayée au chat).
// Aucun type insuffisant (neuf « ok » partout) : segments tels quels. Pur : aucun réseau, aucune horloge.
// =============================================================================
import { valeurInterrupteur } from '../config/interrupteurs.ts';
import { referenceEcln, type ReferenceEcln } from './ecln.ts';
import {
  INTERRUPTEUR_SEGMENTS_ETUDE_MARCHE, LIBELLE_REPERE_ECLN, NATURE_REPERE_ECLN, USAGE_REPERE_ECLN,
} from './etudeMarcheSegments.ts';
import type { SegmentsDvf, TypeLogementDvf } from './segmentsDvf.ts';

export const INTERRUPTEUR_NEUF_ECLN = 'COPILOT_ETUDE_MARCHE_NEUF_ECLN';
export const VERSION_NEUF_ECLN = 'neuf-ecln-1';
const TYPES: readonly TypeLogementDvf[] = ['Appartement', 'Maison'];
const LIB: Readonly<Record<TypeLogementDvf, string>> = { Appartement: 'appartements', Maison: 'maisons' };
const grouper = (n: number): string => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

type Lire = (k: string) => string | undefined;
/** Allumé seulement si les DEUX interrupteurs valent « actif ». */
export function neufEclnActif(lire: Lire): boolean {
  return valeurInterrupteur(lire, INTERRUPTEUR_SEGMENTS_ETUDE_MARCHE) === 'actif' && valeurInterrupteur(lire, INTERRUPTEUR_NEUF_ECLN) === 'actif';
}

/** Repère ECLN d'un type, tel que porté par l'étude (champs à plat, lisibles par le chat et par le Bilan). */
export interface RepereEclnType {
  readonly nature: typeof NATURE_REPERE_ECLN;
  readonly libelle: typeof LIBELLE_REPERE_ECLN;
  /** Statut de la donnée ECLN (ecln.ts) : seul « disponible » porte une valeur. */
  readonly statut: ReferenceEcln['statut'];
  /** Prix MOYEN au m² TTC (hors parking) des logements neufs réservés au trimestre ; null si non publié. */
  readonly prix_moyen_eur_m2: number | null;
  readonly statistique: 'moyenne';
  readonly base: 'TTC';
  readonly departement: ReferenceEcln['departement'];
  readonly trimestre: string | null;
  readonly donnees_jusquau: string | null;
  readonly reservations: number | null;
  /** Moins de 10 réservations au trimestre. */
  readonly indicatif: boolean;
  readonly source: string;
  /** Phrase d'ecln.ts (département, trimestre, réservations, ou pourquoi aucune valeur). */
  readonly texte: string;
}

export interface NeufRepereEcln {
  readonly version: typeof VERSION_NEUF_ECLN;
  readonly nature: typeof NATURE_REPERE_ECLN;
  readonly usage: typeof USAGE_REPERE_ECLN;
  /** Seulement les types dont le segment neuf DVF n'est pas « ok ». */
  readonly parType: Readonly<Partial<Record<TypeLogementDvf, RepereEclnType>>>;
}
export type SegmentsDvfAvecEcln<S extends SegmentsDvf = SegmentsDvf> = S & { readonly neuf_repere_ecln: NeufRepereEcln };

/** ReferenceEcln (ecln.ts) → repère porté par l'étude. Pure. */
export function repereEclnType(r: ReferenceEcln): RepereEclnType {
  return {
    nature: NATURE_REPERE_ECLN, libelle: LIBELLE_REPERE_ECLN, statut: r.statut,
    prix_moyen_eur_m2: r.statut === 'disponible' ? r.valeurEurM2 : null,
    statistique: 'moyenne', base: 'TTC', departement: r.departement, trimestre: r.trimestre, donnees_jusquau: r.donneesJusquau,
    reservations: r.reservations, indicatif: r.indicatif, source: r.source, texte: r.texte,
  };
}

/** Phrase de `limites`. Pure. */
export function limiteRepereEcln(parType: NeufRepereEcln['parType']): string {
  const parties = TYPES.filter((t) => parType[t]).map((t) => {
    const r = parType[t]!;
    const dep = r.departement ? `${r.departement.libelle ?? 'département'} (${r.departement.code})` : 'département illisible';
    return r.prix_moyen_eur_m2 !== null
      ? `${LIB[t]} : ${grouper(r.prix_moyen_eur_m2)} €/m² TTC, moyenne des ${t === 'Appartement' ? 'appartements neufs réservés' : 'maisons neuves réservées'}, ${dep}, ECLN ${r.trimestre}, ${r.reservations} réservation(s)${r.indicatif ? ' (indicatif)' : ''}`
      : `${LIB[t]} : aucune valeur ECLN pour ${dep} (${r.statut === 'secret' ? 'secret statistique' : r.statut === 'sans_reservation' ? 'aucune réservation au trimestre' : 'département absent des données'})`;
  });
  return `Neuf (VEFA) insuffisant dans DVF pour ${TYPES.filter((t) => parType[t]).map((t) => LIB[t]).join(' et ')} : repère départemental (ECLN, SDES) ajouté à côté — `
    + `${parties.join(' ; ')}. Ce n’est PAS un prix DVF de la commune ni un prix de sortie validé : repère à confirmer localement.`;
}

/**
 * Point d'entrée des fonctions d'étude de marché (après le complément Carrez). Interrupteur éteint, segments absents, ou
 * aucun type insuffisant → `segments` TELS QUELS (même référence). `codeCommuneOuDepartement` : INSEE de la commune
 * (département déduit) ou code département. Pure, ne lève jamais.
 */
export function segmentsAvecRepereEcln<S extends SegmentsDvf>(
  segments: S | null,
  o: { lire: Lire; codeCommuneOuDepartement: string | null | undefined },
): S | SegmentsDvfAvecEcln<S> | null {
  if (!segments || !neufEclnActif(o.lire)) return segments;
  const manquants = TYPES.filter((t) => segments.parType?.neuf?.[t]?.statut !== 'ok');
  if (!manquants.length) return segments;
  const parType = Object.fromEntries(manquants.map((t) => [t, repereEclnType(referenceEcln(o.codeCommuneOuDepartement ?? null, t))])) as Partial<Record<TypeLogementDvf, RepereEclnType>>;
  return {
    ...segments,
    limites: [...segments.limites, limiteRepereEcln(parType)],
    neuf_repere_ecln: { version: VERSION_NEUF_ECLN, nature: NATURE_REPERE_ECLN, usage: USAGE_REPERE_ECLN, parType },
  };
}
