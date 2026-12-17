// supabase/functions/_shared/mission-carte/sans-amont.ts
// =============================================================================
// MISSION-SUITE-1 (lot 1) — M13 sans M06 : quand M06 (programme et faisabilité) n'a pas pu être livré, le bilan M13 est
// quand même calculé sur le programme SOUHAITÉ par l'utilisateur (nombre de logements saisi au configurateur, avec sa
// surface moyenne s'il l'a donnée), avec la mention « bilan sur votre programme, non vérifié par la faisabilité ».
//
// INTERRUPTEUR : COPILOT_MISSION_M13_SANS_M06=actif (ÉTEINT par défaut ; seule la valeur exacte « actif » allume ;
// secret individuel ou liste COPILOT_INTERRUPTEURS). Éteint : `poursuiteSansAmont` rend undefined et l'exécution est
// celle d'avant, à l'octet. Aucun programme souhaité saisi : rien ne change non plus (M13 arrêté et remboursé).
//
// Facturation : la base retire d'office les dépendants NON DÉMARRÉS d'un module en panne (cascade de
// mission_module_terminer) et refuse de démarrer un module dont un amont n'est pas livré (AMONT_NON_LIVRE). M13 est
// donc démarré AVANT que la panne de M06 soit enregistrée, par une fonction dédiée (`mission_module_demarrer_sans_amont`,
// migration À DÉCIDER supabase/migrations_a_decider/20261217120000_mission_suite1_demarrer_sans_amont.sql). Tant
// qu'elle n'est pas appliquée, l'appel échoue et la mission fait exactement comme avant (M13 retiré, remboursé).
// Module pur : aucune E/S.
// =============================================================================

import { valeurInterrupteur } from '../config/interrupteurs.ts';
import type { CodeModule } from '../billing/catalogue.ts';
import { logementsSouhaitesNet, surfaceMoyenneNet } from './configurateur.ts';
import { RATIO_SHAB_SDP_REFERENCE, SURFACE_MOYENNE_LOGEMENT_REFERENCE_M2 } from '../programme/nombreLogements.ts';

export const INTERRUPTEUR_M13_SANS_M06 = 'COPILOT_MISSION_M13_SANS_M06';
export function m13SansM06Actif(lire?: (k: string) => string | undefined): boolean {
  const env = (globalThis as { Deno?: { env?: { get(k: string): string | undefined } } }).Deno?.env;
  const l = lire ?? ((k: string) => { try { return env?.get(k); } catch { return undefined; } });
  return valeurInterrupteur(l, INTERRUPTEUR_M13_SANS_M06) === 'actif';
}

/** Clés de saisie du configurateur (= CHAMP_LOGEMENTS_SOUHAITES / CHAMP_SURFACE_MOYENNE_SOUHAITEE de carte-programme.ts, testé égal). */
export const CLE_LOGEMENTS_SOUHAITES = 'logements_souhaites';
export const CLE_SURFACE_MOYENNE_SOUHAITEE = 'surface_moyenne_logement_m2';
/** Saisie posée à la mise en attente : la reprise sait que le dépendant a été démarré sans son amont (et pourquoi). */
export const CLE_SANS_AMONT = 'sans_amont';

/** Poursuite d'un dépendant quand son amont n'est pas livré. `substitut` : données tenant lieu de l'amont (null : arrêt d'avant). */
export interface PoursuiteSansAmont {
  readonly amont: CodeModule;
  readonly dependant: CodeModule;
  substitut(saisies: Readonly<Record<string, unknown>>, raison: string): Readonly<Record<string, unknown>> | null;
}

const arr2 = (v: number) => Math.round(v * 100) / 100;
const fr = (v: number) => { const [e, d] = String(arr2(v)).split('.'); return `${e!.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}${d ? `,${d}` : ''}`; };

/** Raison de la panne de M06 telle que le client la lit (préfixes techniques retirés, 400 caractères au plus). */
export function raisonPanneLisible(raison: string): string {
  const r = raison.replace(/^Panne\s*:\s*/i, '').replace(/\s+/g, ' ').trim();
  return r.length > 400 ? `${r.slice(0, 399)}…` : r;
}

/**
 * Données tenant lieu de M06 pour le bilan : programme souhaité (N logements × surface moyenne = SHAB ; SDP = SHAB ÷ 0,85,
 * ratio [H] du moteur de bilan), marqué comme programme retenu d'origine « souhaité » (lu par M13 comme celui que M06
 * aurait retenu), plafond NON calculé, et la marque `sans_m06` (raison de la panne). null : aucun programme souhaité. Pur.
 */
export function donneesProgrammeSouhaiteSansM06(saisies: Readonly<Record<string, unknown>>, raison: string): Readonly<Record<string, unknown>> | null {
  const N = logementsSouhaitesNet(saisies[CLE_LOGEMENTS_SOUHAITES]);
  if (N === undefined) return null;
  const sm = surfaceMoyenneNet(saisies[CLE_SURFACE_MOYENNE_SOUHAITEE]);
  const S = sm ?? SURFACE_MOYENNE_LOGEMENT_REFERENCE_M2;
  const shab = arr2(N * S);
  const sdp = arr2(shab / RATIO_SHAB_SDP_REFERENCE);
  const sourceS = sm !== undefined ? 'surface moyenne indiquée par vous' : `[H] surface moyenne par défaut du moteur de bilan (${SURFACE_MOYENNE_LOGEMENT_REFERENCE_M2} m² SHAB)`;
  const source = 'nombre de logements souhaité par l’utilisateur (configurateur de la mission), non vérifié par la faisabilité';
  return {
    sdp_m2: sdp, shab_m2: shab, logements: N, variante_retenue: 'PS',
    logements_trace: { source, hypothese: `surface moyenne ${fr(S)} m² SHAB par logement (${sourceS})` },
    programme_variante: {
      appliquee: true, origine: 'souhaite', code: 'PS', nom: `Votre programme (${N} logements), non vérifié`,
      sdp_m2: sdp, shab_m2: shab, logements: N, logements_sociaux: 0, logements_sociaux_au_prix_bailleur: false, source,
      plafond: { sdp_m2: null, shab_m2: null, logements: null },
    },
    sans_m06: {
      raison: raisonPanneLisible(raison), logements: N, surface_moyenne_m2: S, surface_moyenne_saisie: sm !== undefined,
      shab_m2: shab, sdp_m2: sdp, ratio_shab_sdp: RATIO_SHAB_SDP_REFERENCE,
    },
  };
}

/** Poursuite de M13 sans M06 (interrupteur allumé) ; undefined éteint. */
export function poursuiteM13SansM06(lire?: (k: string) => string | undefined): PoursuiteSansAmont | undefined {
  return m13SansM06Actif(lire) ? { amont: 'M06', dependant: 'M13', substitut: donneesProgrammeSouhaiteSansM06 } : undefined;
}
