// supabase/functions/_shared/mission-file/fond.ts
// =============================================================================
// PARCOURS-ASYNC-1 — Points d'entrée de la mission à la carte EN TÂCHE DE FOND.
// -----------------------------------------------------------------------------
// INTERRUPTEUR : COPILOT_MISSION_ASYNC=actif (ÉTEINT par défaut). Éteint : aucune de ces fonctions n'agit
// (`avancerMissionsDeFond` rend { eteint: true } sans lire la base) et le chat garde la mission synchrone (95 s).
//
//   lancerMissionDeFond     chat, opération « valider » : réservation (R1) + première tranche courte (45 s), puis la
//                           main est rendue à la route de fond ;
//   reprendreMissionDeFond  chat, réponse à une question : tranche avec la réponse (même contrat que la phase 2) ;
//   avancerMissionsDeFond   route interne planifiée `{"interne":"mission_carte_avancer"}` (clé de service), chaque
//                           minute : une tranche par mission en cours, dans le budget de l'invocation.
// Raccordements (index.ts, mission-carte.ts) : docs/mon-petit-promoteur/PARCOURS-ASYNC-1-journal.md, « À raccorder ».
// =============================================================================

import { valeurInterrupteur } from '../config/interrupteurs.ts';
import type { CodeModule } from '../billing/catalogue.ts';
import type { DevisMission } from '../billing/mission.ts';
import type { Bloc } from '../conversation/blocs.ts';
import type { ValidationMission } from '../mission-carte/configurateur.ts';
import type { Executeurs, PortFacturationMission, Prealable, RapportExecution, ResultatModule } from '../mission-carte/execution.ts';
import { TRAVAILLEUR_MISSION_CARTE, type ClientMissionCarte, type PortFacturationSupabase } from '../mission-carte/port-supabase.ts';
import { blocsDuRapport } from '../mission-carte/recapitulatif.ts';
import { blocsAvancement, emissionsVisibles, etatsMission, type EtatAffiche } from './etats.ts';
import { nouveauPoint, suivi, type PointMission } from './point.ts';
import { depotPointSupabase, missionsDeFond, ouvrirPort, prendreTenue, rendreTenue, type MissionDeFond } from './supabase.ts';
import { BUDGET_TRANCHE_CHAT_MS, BUDGET_TRANCHE_FOND_MS, avancerTranche, type ExecuteurLong, type ResultatTranche } from './tranche.ts';

export const INTERRUPTEUR_MISSION_ASYNC = 'COPILOT_MISSION_ASYNC';
export const ROUTE_INTERNE_MISSION_FOND = 'mission_carte_avancer';
export const missionAsyncActive = (lire: (k: string) => string | undefined): boolean => valeurInterrupteur(lire, INTERRUPTEUR_MISSION_ASYNC) === 'actif';

/** Exécutants d'une mission (index.ts : les mêmes que `reel.executeurs(v)` / `reel.prealables(v)` du mode réel). */
export interface ConstructionMission {
  readonly executeurs: Executeurs;
  readonly longs?: Partial<Record<CodeModule, ExecuteurLong>>;
  readonly prealables?: Partial<Record<CodeModule, Prealable>>;
}

export interface IssueFond {
  readonly rapport: RapportExecution;
  readonly point: PointMission;
  readonly etats: readonly EtatAffiche[];
  /** Blocs à montrer : avancement (à suivre) ou blocs du récapitulatif / de la question (toutes tranches confondues). */
  readonly blocs: Bloc[];
}

/** Blocs d'une issue : avancement si « à suivre », sinon récapitulatif ou question avec TOUS les résultats montrés. */
export function blocsDeLIssue(r: ResultatTranche, port: Pick<PortFacturationMission, 'etat'>, missionId: string): { blocs: Bloc[]; etats: EtatAffiche[] } {
  const enQuestion = r.rapport.statut === 'en_attente_saisie' ? (r.rapport.enAttente ?? []) : [];
  const etats = etatsMission(r.point, port, enQuestion);
  if (r.rapport.statut === 'a_suivre') return { blocs: blocsAvancement(r.point, etats, port, { missionId }), etats };
  const rapport = { ...r.rapport, emissions: emissionsVisibles(r.point, port) };
  return { blocs: blocsDuRapport(r.point.devis, rapport, { fictif: false, missionId }), etats };
}

/** Chat, « valider » : réservation + première tranche ; « à suivre » → la tenue est rendue à la route de fond. */
export async function lancerMissionDeFond(a: {
  readonly db: ClientMissionCarte; readonly port: PortFacturationSupabase; readonly validation: ValidationMission; readonly devis: DevisMission;
  readonly construction: ConstructionMission; readonly horloge: () => number; readonly budgetMs?: number;
  /** PARCOURS-INTEGRATION-1 : réponses déjà connues au lancement (prix HT saisi au configurateur, M13). */
  readonly saisies?: Readonly<Record<string, unknown>>;
}): Promise<IssueFond> {
  const point = nouveauPoint({ cleMission: a.validation.missionId, adresse: a.validation.adresse ?? null, devis: a.devis, maintenant: a.horloge(), ...(a.saisies ? { saisies: { ...a.saisies } } : {}) });
  const r = await avancerTranche({
    port: a.port, depot: depotPointSupabase(a.db, () => a.port.missionId), point, ...a.construction, horloge: a.horloge,
    budgetMs: a.budgetMs ?? BUDGET_TRANCHE_CHAT_MS, lancement: { validation: a.validation },
  });
  if (r.rapport.statut === 'refusee') return { rapport: r.rapport, point, etats: [], blocs: blocsDuRapport(a.devis, r.rapport, { fictif: false, missionId: a.validation.missionId }) };
  if (r.rapport.statut === 'a_suivre' && a.port.missionId) await rendreTenue(a.db, a.port.missionId, TRAVAILLEUR_MISSION_CARTE, a.horloge());
  return { rapport: r.rapport, point: r.point, ...blocsDeLIssue(r, a.port, a.validation.missionId) };
}

/**
 * Chat, réponse à une question : `port` vient de `PortFacturationSupabase.rattacher` (mission repassée « en cours »).
 * null si la mission n'est pas une mission de fond (l'appelant garde alors la reprise synchrone existante).
 * `remplacements` : résultats livrés modifiés par la réponse (ex. M06 confirmé sur terrain bâti, `programmeConfirme`).
 */
export async function reprendreMissionDeFond(a: {
  readonly db: ClientMissionCarte; readonly port: PortFacturationSupabase; readonly saisies: Readonly<Record<string, unknown>>;
  readonly remplacements?: Partial<Record<CodeModule, ResultatModule>>; readonly construction: ConstructionMission;
  readonly horloge: () => number; readonly budgetMs?: number;
}): Promise<IssueFond | null> {
  const depot = depotPointSupabase(a.db, () => a.port.missionId);
  const point = await depot.lire();
  if (!point) return null;
  for (const [code, res] of Object.entries(a.remplacements ?? {}) as [CodeModule, ResultatModule][]) suivi(point, code).resultat = res;
  point.publie = false;
  const r = await avancerTranche({ port: a.port, depot, point, ...a.construction, horloge: a.horloge, budgetMs: a.budgetMs ?? BUDGET_TRANCHE_CHAT_MS, saisies: a.saisies });
  if (r.rapport.statut === 'a_suivre' && a.port.missionId) await rendreTenue(a.db, a.port.missionId, TRAVAILLEUR_MISSION_CARTE, a.horloge());
  return { rapport: r.rapport, point: r.point, ...blocsDeLIssue(r, a.port, point.cle_mission) };
}

export interface BilanFond {
  readonly eteint: boolean;
  readonly avancees: ReadonlyArray<{ id: string; statut: RapportExecution['statut'] }>;
  /** Missions tenues par une autre tranche (non prises). */
  readonly tenues: readonly string[];
  readonly erreurs: ReadonlyArray<{ id: string; erreur: string }>;
}

/** Route planifiée : une tranche par mission de fond « en cours », tant que le budget de l'invocation le permet. */
export async function avancerMissionsDeFond(d: {
  readonly db: ClientMissionCarte;
  readonly lire: (k: string) => string | undefined;
  readonly horloge?: () => number;
  /** Exécutants de CETTE mission (mêmes que le mode réel du chat). */
  construire(m: MissionDeFond): Promise<ConstructionMission> | ConstructionMission;
  /** Publie dans la conversation de la mission les blocs d'une question ou de la clôture (une seule fois). */
  publier?(m: MissionDeFond, issue: IssueFond): Promise<void>;
  /** PARCOURS-INTEGRATION-1 : après chaque tranche (pont vers le projet) ; une erreur est notée, jamais bloquante. */
  apresTranche?(m: MissionDeFond, r: ResultatTranche, port: PortFacturationSupabase): Promise<void>;
  readonly budgetMs?: number;
  readonly porteur?: string;
}): Promise<BilanFond> {
  if (!missionAsyncActive(d.lire)) return { eteint: true, avancees: [], tenues: [], erreurs: [] };
  const h = d.horloge ?? Date.now;
  const fin = h() + (d.budgetMs ?? BUDGET_TRANCHE_FOND_MS);
  const avancees: Array<{ id: string; statut: RapportExecution['statut'] }> = [];
  const tenues: string[] = [];
  const erreurs: Array<{ id: string; erreur: string }> = [];
  for (const m of await missionsDeFond(d.db)) {
    const reste = fin - h();
    if (reste < 5_000) break;
    const tenue = await prendreTenue(d.db, m, d.porteur ?? crypto.randomUUID().slice(0, 8), h());
    if (!tenue) { tenues.push(m.id); continue; }
    try {
      const port = await ouvrirPort(d.db, m, h);
      const depot = depotPointSupabase(d.db, () => m.id);
      const r = await avancerTranche({ port, depot, point: m.point, ...(await d.construire(m)), horloge: h, budgetMs: reste });
      avancees.push({ id: m.id, statut: r.rapport.statut });
      if (d.apresTranche) {
        try { await d.apresTranche(m, r, port); } catch (e) { erreurs.push({ id: m.id, erreur: `après la tranche : ${e instanceof Error ? e.message : String(e)}` }); }
      }
      if (r.rapport.statut !== 'a_suivre' && d.publier && !r.point.publie) {
        await d.publier(m, { rapport: r.rapport, point: r.point, ...blocsDeLIssue(r, port, m.point.cle_mission) });
        r.point.publie = true;
        await depot.ecrire(JSON.stringify(r.point), r.point);
      }
    } catch (e) {
      erreurs.push({ id: m.id, erreur: e instanceof Error ? e.message : String(e) });
    } finally {
      try { await rendreTenue(d.db, m.id, tenue, h()); } catch { /* tenue expirée d'elle-même (170 s) */ }
    }
  }
  return { eteint: false, avancees, tenues, erreurs };
}

/** Sortie de l'outil `mission_carte` pour une mission « à suivre » (les autres issues gardent les sorties existantes). */
export function sortieMissionDeFond(i: IssueFond, o: { missionId: string; projetId: string | null; operation: unknown }) {
  const moteur = i.etats.filter((e) => e.etat === 'attente_moteur').map((e) => e.code);
  return {
    status: 'ok' as const, source: 'mission-carte',
    message: 'Mission lancée EN TÂCHE DE FOND : les modules continuent de s’exécuter après cette réponse, un par un ; ' +
      'l’avancement est affiché ci-dessus et les résultats, questions éventuelles et le récapitulatif arriveront dans cette conversation. ' +
      'Ne promets AUCUN délai ; ne présente aucun résultat qui n’est pas affiché ; restitue uniquement les montants affichés.' +
      (moteur.length ? ` Modules en attente du moteur (${moteur.join(', ')}) : dis-le tel quel (le poste moteur doit être allumé), sans inventer de délai.` : ''),
    data: {
      kind: 'mission_carte_v1', operation: o.operation, simulation: false, mission_id: o.missionId, en_fond: true,
      modules: i.etats.map((e) => ({ code: e.code, etat: e.etat, detail: e.detail, jetons_debites: e.jetonsDebites, jetons_rembourses: e.jetonsRembourses })),
      journal: i.rapport.journal,
      mimmoza_blocs: { version: 1, ...(o.projetId ? { projetId: o.projetId } : {}), blocs: i.blocs },
    },
  };
}
