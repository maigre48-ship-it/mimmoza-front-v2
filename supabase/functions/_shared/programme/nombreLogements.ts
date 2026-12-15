// supabase/functions/_shared/programme/nombreLogements.ts
// =============================================================================
// FAISA-SUITE-1 (12/12/2026) — lot F-6 « un seul nombre de logements ».
//
// Constat (AUDIT-MODULES-1 § 1.2, F4) : pour la même surface de plancher, M06 et le moteur de bilan annoncent
// ⌊SHAB ÷ 62 m²⌋, le volume du Dossier 3D ⌊SDP ÷ 70 m²⌋, une variante de programme la somme de ses typologies, et
// la maquette du Studio le nombre qu'elle mesure. Ascain AP0350 (1 190 m² de SDP) : 16 / 17 / 17.
//
// Ce module est le SEUL endroit où un nombre de logements se déduit d'une surface. Il rend le nombre AVEC sa trace :
// origine, source, formule, hypothèse de surface moyenne. Ordre de priorité (le plus précis d'abord) :
//   1. typologies connues (variante de programme retenue, programme saisi par type) : somme des typologies ;
//   2. nombre déclaré (utilisateur, programme confirmé) ;
//   3. à défaut : ⌊SHAB ÷ surface moyenne⌋ (SHAB = SDP × ratio si elle n'est pas donnée), au moins 1.
// Module PUR (aucun réseau, aucune horloge, aucun import) : le moteur de bilan l'appelle pour son défaut (résultat
// identique à avant), les autres appelants derrière l'interrupteur COPILOT_LOGEMENTS_UNIQUE (éteint par défaut).
// =============================================================================

import { valeurInterrupteur } from "../config/interrupteurs.ts";
export const INTERRUPTEUR_LOGEMENTS_UNIQUE = 'COPILOT_LOGEMENTS_UNIQUE';
/** SEULE la valeur exacte « actif » allume. */
export function logementsUniqueActif(lire: (k: string) => string | undefined): boolean {
  return valeurInterrupteur(lire, INTERRUPTEUR_LOGEMENTS_UNIQUE) === 'actif';
}

/** Mêmes valeurs que DEFAUTS_PROGRAMME (finance/bilan/programme.ts) — égalité vérifiée par test. */
export const SURFACE_MOYENNE_LOGEMENT_REFERENCE_M2 = 62;
export const RATIO_SHAB_SDP_REFERENCE = 0.85;
export const SOURCE_SURFACE_MOYENNE = '[H] surface moyenne d’un logement du moteur de bilan (62 m² SHAB, buildingMetrics.ts SURFACE_MOYENNE_LOGEMENT_M2), arrondi à l’inférieur';

export type TypoLogement = 'T1' | 'T2' | 'T3' | 'T4' | 'T5';
const TYPOS: readonly TypoLogement[] = ['T1', 'T2', 'T3', 'T4', 'T5'];
export type OrigineLogements = 'variante_retenue' | 'typologies' | 'declare' | 'surface_moyenne';

export interface NombreLogements {
  readonly logements: number;
  readonly origine: OrigineLogements;
  /** D'où vient le nombre (phrase affichable). */
  readonly source: string;
  /** Calcul écrit (« ⌊1 011,5 m² ÷ 62 m²⌋ », « 4 T2 + 6 T3 + 4 T4 »). */
  readonly formule: string;
  /** Hypothèse de surface moyenne affichée avec le nombre. */
  readonly hypothese: string;
  /** Surface moyenne retenue (défaut) ou constatée (SHAB ÷ logements), en m² SHAB ; null si la SHAB est inconnue. */
  readonly surface_moyenne_m2: number | null;
  readonly shab_m2: number | null;
  readonly sdp_m2: number | null;
}

export interface EntreeNombreLogements {
  readonly sdpM2?: number | null;
  readonly shabM2?: number | null;
  readonly ratioShabSdp?: number | null;
  readonly surfaceMoyenneM2?: number | null;
  readonly typologies?: Readonly<Partial<Record<TypoLogement, number>>> | null;
  /** Variante de programme retenue par l'utilisateur (code A / B / C) : origine « variante_retenue ». */
  readonly variante?: string | null;
  /** Source des surfaces par typologie (phrase), si elle est connue. */
  readonly sourceTypologies?: string | null;
  readonly declare?: { readonly nombre: number; readonly source?: string | null } | null;
}

const fini = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const pos = (v: unknown): number | null => (fini(v) && v > 0 ? v : null);
const arr2 = (v: number): number => Math.sign(v) * Math.round((Math.abs(v) + Number.EPSILON) * 100) / 100;
const fr = (n: number): string => { const [e, d] = String(Math.round(n * 100) / 100).split('.'); return `${e.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}${d ? `,${d}` : ''}`; };

/** Défaut du moteur : ⌊SHAB ÷ surface moyenne⌋, au moins 1 (formule historique de entreesDepuisProgramme, inchangée). Pure. */
export function logementsParSurfaceMoyenne(shabM2: number, surfaceMoyenneM2: number): number {
  return Math.max(1, Math.floor(shabM2 / surfaceMoyenneM2));
}

/** Somme des typologies (entiers positifs) ; 0 si aucune. Pure. */
export function sommeTypologies(t: Readonly<Partial<Record<TypoLogement, number>>> | null | undefined): number {
  if (!t) return 0;
  return TYPOS.reduce((s, k) => s + (fini(t[k]) && t[k]! > 0 ? Math.round(t[k]!) : 0), 0);
}
export const texteTypologies = (t: Readonly<Partial<Record<TypoLogement, number>>>): string =>
  TYPOS.filter((k) => fini(t[k]) && t[k]! > 0).map((k) => `${Math.round(t[k]!)} ${k}`).join(' + ');

/**
 * LE nombre de logements d'un programme, avec sa trace. null quand rien ne permet de le dire (ni typologies, ni
 * nombre déclaré, ni surface) — jamais de valeur de remplacement. Pure.
 */
export function nombreLogementsUnique(e: EntreeNombreLogements): NombreLogements | null {
  const sdp = pos(e.sdpM2);
  const ratio = pos(e.ratioShabSdp) !== null && e.ratioShabSdp! <= 1 ? e.ratioShabSdp! : RATIO_SHAB_SDP_REFERENCE;
  const shab = pos(e.shabM2) ?? (sdp !== null ? arr2(sdp * ratio) : null);
  const constatee = (n: number) => (shab !== null && n > 0 ? Math.round(shab / n * 10) / 10 : null);
  const n1 = sommeTypologies(e.typologies);
  if (n1 > 0) {
    const moy = constatee(n1);
    const v = typeof e.variante === 'string' && e.variante.trim() ? e.variante.trim() : null;
    return {
      logements: n1, origine: v ? 'variante_retenue' : 'typologies',
      source: v ? `variante ${v} retenue par l’utilisateur (typologies calculées par le code)` : 'typologies du programme',
      formule: texteTypologies(e.typologies!),
      hypothese: `${e.sourceTypologies ?? '[H] surfaces habitables par typologie du programme'}${moy !== null ? ` ; surface moyenne constatée ${fr(moy)} m² SHAB par logement` : ''}`,
      surface_moyenne_m2: moy, shab_m2: shab, sdp_m2: sdp,
    };
  }
  const d = e.declare && fini(e.declare.nombre) && e.declare.nombre >= 1 ? Math.round(e.declare.nombre) : null;
  if (d !== null) {
    const moy = constatee(d);
    return {
      logements: d, origine: 'declare', source: e.declare!.source ?? 'nombre de logements donné par l’utilisateur', formule: `${d} (donné)`,
      hypothese: moy !== null ? `surface moyenne constatée ${fr(moy)} m² SHAB par logement (SHAB ÷ nombre donné)` : 'surface moyenne non calculable (surface habitable inconnue)',
      surface_moyenne_m2: moy, shab_m2: shab, sdp_m2: sdp,
    };
  }
  if (shab === null) return null;
  const moyenne = pos(e.surfaceMoyenneM2) ?? SURFACE_MOYENNE_LOGEMENT_REFERENCE_M2;
  const n = logementsParSurfaceMoyenne(shab, moyenne);
  return {
    logements: n, origine: 'surface_moyenne',
    source: pos(e.shabM2) !== null ? 'surface habitable du programme' : `surface de plancher × ${fr(ratio)} (ratio SHAB / SDP)`,
    formule: `⌊${fr(shab)} m² SHAB ÷ ${fr(moyenne)} m²⌋`,
    hypothese: pos(e.surfaceMoyenneM2) !== null ? `surface moyenne de ${fr(moyenne)} m² SHAB par logement (donnée), arrondi à l’inférieur` : SOURCE_SURFACE_MOYENNE,
    surface_moyenne_m2: moyenne, shab_m2: shab, sdp_m2: sdp,
  };
}

/** « 16 logements — ⌊1 011,5 m² SHAB ÷ 62 m²⌋ ; source : … ; hypothèse : … ». Pure. */
export function mentionLogements(n: NombreLogements): string {
  return `${n.logements} logement${n.logements > 1 ? 's' : ''} — ${n.formule} ; source : ${n.source} ; hypothèse : ${n.hypothese}`;
}

/** Trace compacte à ranger dans les données d'un outil (même forme partout). Pure. */
export function traceLogements(n: NombreLogements): { nombre: number; origine: OrigineLogements; source: string; formule: string; hypothese: string; surface_moyenne_m2: number | null } {
  return { nombre: n.logements, origine: n.origine, source: n.source, formule: n.formule, hypothese: n.hypothese, surface_moyenne_m2: n.surface_moyenne_m2 };
}
