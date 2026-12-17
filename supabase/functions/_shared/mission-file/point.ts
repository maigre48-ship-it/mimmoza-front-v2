// supabase/functions/_shared/mission-file/point.ts
// =============================================================================
// PARCOURS-ASYNC-1 — POINT DE REPRISE d'une mission à la carte exécutée en tâche de fond.
// -----------------------------------------------------------------------------
// Rangé dans `agent_missions.etat.mission_file` (colonne jsonb existante : AUCUNE migration). La facturation n'y est
// PAS : l'état facturable de chaque module (démarré, visible, livré, remboursé) reste celui de `agent_mission_modules`,
// tenu par les RPC MC-0 (idempotentes : `mission_module_terminer` ne règle jamais deux fois un module). Le point de
// reprise garde seulement ce que la base ne sait pas : résultats des modules (pour les modules en aval), tentatives
// (coupures), travaux confiés à la file du moteur, blocs déjà montrés, réponses de l'utilisateur. Module PUR.
// =============================================================================

import type { CodeModule } from '../billing/catalogue.ts';
import type { DevisMission } from '../billing/mission.ts';
import type { AttenteFile, EmissionBlocs, ResultatModule } from '../mission-carte/execution.ts';

export const CLE_POINT = 'mission_file';
export const VERSION_POINT = 1;
/** Taille maximale du point (octets JSON) : au-delà, les blocs les plus anciens sont résumés (jamais les données). */
export const TAILLE_MAX_POINT = 400_000;
const JOURNAL_MAX = 80;

export interface TravailSuivi {
  readonly id: string;
  /** Date de dépôt dans la file (ISO) : sert au délai maximal d'attente du moteur. */
  readonly depuis: string;
  readonly etat: AttenteFile['etat'];
  readonly libelle: string;
  readonly progression?: number | null;
}

export interface SuiviModuleFile {
  /** Exécutions démarrées (une coupure du serveur en cours de module en ajoute une à la reprise). */
  tentatives: number;
  /** Travail confié à la file (module long). */
  travail?: TravailSuivi | null;
  /**
   * Résultat calculé, écrit AVANT le marquage « visible » et le débit (`avantLivraison`) : si la fonction est coupée
   * entre ce point et le débit, la reprise livre CE résultat sans le recalculer ; une fois le module livré, ses blocs
   * sont retirés (ils sont dans `emissions`) et seules ses données restent (modules en aval).
   */
  resultat?: ResultatModule | null;
  /**
   * SECOND-BILAN-RECALC-1 (interrupteur COPILOT_SECOND_BILAN_PRIX_M13 ; éteint : jamais posé) : complément recalculé
   * APRÈS la livraison du module (second bilan de M07 à l'arrivée de M13). Posé une seule fois : sa présence interdit
   * tout nouveau recalcul, même après une coupure et une reprise.
   */
  recalcul?: { readonly le: string; readonly declencheur: string } | null;
  /**
   * PARCOURS-INTEGRATION-6 (choix « Maquette produite par M07 (à venir) » ; jamais posé sinon) : début de l'attente d'un
   * module long dont l'amont (M07) n'a pas encore produit la version de l'Atelier à rendre (tranche.ts, `AttenteAmont`).
   */
  attenteAmont?: { readonly depuis: string; readonly libelle: string } | null;
}

export type StatutPoint = 'en_cours' | 'a_suivre' | 'question' | 'terminee';

export interface PointMission {
  readonly version: typeof VERSION_POINT;
  readonly async: true;
  readonly cle_mission: string;
  readonly adresse: string | null;
  readonly devis: DevisMission;
  modules: Partial<Record<CodeModule, SuiviModuleFile>>;
  /** Blocs produits, toutes tranches confondues (partiels compris), dans l'ordre ; affichés seulement si « visibles » en base. */
  emissions: EmissionBlocs[];
  saisies: Record<string, unknown>;
  tranches: number;
  statut: StatutPoint;
  journal: string[];
  maj_le: string;
  /** Les blocs de fin (question ou récapitulatif) ont été publiés dans la conversation. */
  publie?: boolean;
  /**
   * MISSION-FOND-2 — bons remis par les modules réglés hors mission, à la livraison (M14 / M15 « depuis la maquette »,
   * `RapportExecution.aLaLivraison`), toutes tranches confondues. Absent tant qu'aucun bon n'est remis (point d'avant).
   */
  a_la_livraison?: Partial<Record<CodeModule, Readonly<Record<string, unknown>>>>;
}

export function nouveauPoint(a: { cleMission: string; adresse: string | null; devis: DevisMission; maintenant: number; saisies?: Record<string, unknown> }): PointMission {
  return {
    version: VERSION_POINT, async: true, cle_mission: a.cleMission, adresse: a.adresse, devis: a.devis,
    modules: {}, emissions: [], saisies: { ...(a.saisies ?? {}) }, tranches: 0, statut: 'en_cours', journal: [],
    maj_le: new Date(a.maintenant).toISOString(),
  };
}

/** Lecture tolérante (jsonb de la base) : null si absent ou d'une autre version. */
export function lirePoint(etat: unknown): PointMission | null {
  if (!etat || typeof etat !== 'object' || Array.isArray(etat)) return null;
  const p = (etat as Record<string, unknown>)[CLE_POINT] as Partial<PointMission> | undefined;
  if (!p || typeof p !== 'object' || p.version !== VERSION_POINT || p.async !== true) return null;
  if (!p.devis || !Array.isArray(p.devis.lignes) || typeof p.cle_mission !== 'string') return null;
  return {
    ...(p as PointMission),
    modules: p.modules && typeof p.modules === 'object' ? { ...p.modules } : {},
    emissions: Array.isArray(p.emissions) ? [...p.emissions] : [],
    saisies: p.saisies && typeof p.saisies === 'object' ? { ...p.saisies } : {},
    journal: Array.isArray(p.journal) ? [...p.journal] : [],
    tranches: Number(p.tranches) || 0,
  };
}

export function suivi(p: PointMission, code: CodeModule): SuiviModuleFile {
  const s = p.modules[code] ?? { tentatives: 0 };
  p.modules[code] = s;
  return s;
}

/** Ajoute une émission (une seule émission finale par module : une reprise ne la duplique pas). */
export function ajouterEmission(p: PointMission, e: EmissionBlocs): void {
  if (!e.partiel && p.emissions.some((x) => x.code === e.code && !x.partiel)) return;
  p.emissions.push(e);
}

export function noter(p: PointMission, lignes: readonly string[]): void {
  p.journal.push(...lignes);
  if (p.journal.length > JOURNAL_MAX) p.journal.splice(0, p.journal.length - JOURNAL_MAX);
}

const RESUME = '_Résultat du module ';

/**
 * M17-TRANCHES-1 — blocs FINAUX d'un module déjà livré, relus dans `emissions` (là où `bornerPoint` les laisse quand il
 * les retire de `modules`). Sert à la REPRISE : un module en aval exécuté dans une tranche postérieure (M17, qui lit la
 * synthèse chiffrée de M13 ; M06, qui lit le bloc des règles de M03) retrouve les mêmes blocs que dans une exécution
 * d'un seul tenant. Lecture seule : rien n'est ajouté au point (sa taille ne change pas). Première émission finale du
 * module (celle de la livraison ; un complément recalculé après livraison vient toujours après elle). Si le point a
 * dépassé `TAILLE_MAX_POINT` et que cette émission a été résumée, c'est la ligne de résumé qui est rendue (jamais de
 * bloc reconstitué) : le module en aval qui exige un chiffre de ces blocs s'arrête alors en panne motivée.
 */
export function blocsLivres(p: PointMission, code: CodeModule): EmissionBlocs['blocs'] {
  return p.emissions.find((e) => e.code === code && !e.partiel)?.blocs ?? [];
}

/**
 * Borne la taille du point : (1) les blocs des modules déjà livrés sont retirés de `modules` (ils sont dans
 * `emissions`) ; (2) si c'est encore trop gros, les blocs les plus anciens d'`emissions` sont remplacés par une ligne
 * qui le dit (les données des modules, nécessaires en aval, ne sont jamais retirées). Rend le JSON écrit.
 */
export function bornerPoint(p: PointMission, livres: ReadonlySet<CodeModule>): string {
  for (const [code, s] of Object.entries(p.modules) as [CodeModule, SuiviModuleFile][]) {
    if (livres.has(code) && s.resultat && s.resultat.blocs.length) s.resultat = { ...s.resultat, blocs: [] };
  }
  let json = JSON.stringify(p);
  for (let i = 0; json.length > TAILLE_MAX_POINT && i < p.emissions.length; i++) {
    const e = p.emissions[i];
    if (e.blocs.length === 1 && e.blocs[0].type === 'texte' && String((e.blocs[0] as { markdown?: string }).markdown).startsWith(RESUME)) continue;
    p.emissions[i] = { ...e, blocs: [{ type: 'texte', markdown: `${RESUME}${e.code} trop volumineux pour être conservé ici : il a été affiché pendant la mission ; les livrables restent disponibles._` }] };
    json = JSON.stringify(p);
  }
  return json;
}
