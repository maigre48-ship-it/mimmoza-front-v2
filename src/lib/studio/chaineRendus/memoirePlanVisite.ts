// src/lib/studio/chaineRendus/memoirePlanVisite.ts
// =============================================================================
// PONT-VISITE-1 (04/12/2026) — plan de visite VALIDÉ dans le Studio, reçu par le pont des commandes et gardé par
// conversation (équivalent de memoireVersionPlans.ts pour la visite 360°).
//
// Chemin : le chat demande « montrer-plan-visite » au Studio → le compte rendu joint `plan-visite-valide.json`
// (`NOM_FICHIER_PLAN_VISITE`, format « mimmozia.plan-visite-valide » v1) → `pontCommandesSite.ts` › `recevoirCompteRendu`
// le relit SANS CONFIANCE (`lirePlanVisitePourTravail` : mêmes règles que le Studio et la machine de rendu, taille de la
// base), le mémorise ici pour la conversation et le range dans la conversation (trace « plan-visite » de
// copilot_action_runs, relue au rechargement) → `FilmVisitePanel` le passe à `creerTravail(…, { planVisite })` pour une
// visite 360°. Le DERNIER compte rendu « montrer-plan-visite » réussi décide : sans plan joint (aucun plan validé, dessin
// changé, autre version), le plan gardé est oublié (jamais un plan périmé envoyé en silence).
// Pur (hors la mémoire du module) ; aucun réseau ; textes en français sans nom d'outil interne.
// =============================================================================
import { NOM_FICHIER_PLAN_VISITE } from '../../../spaces/promoteur/shared/echangeStudio/pontCommandesStudio.ts';
import { lirePlanVisitePourTravail, TAILLE_MAX_PLAN_VISITE, type LecturePlanVisite, type PlanVisiteValide } from './planVisiteTravail.ts';
import type { TraceLue } from './optionsChaine.ts';

export { NOM_FICHIER_PLAN_VISITE };
export const COMMANDE_PLAN_VISITE = 'montrer-plan-visite';
/** `params.type` de la trace qui range le plan reçu dans la conversation. */
export const TYPE_TRACE_PLAN_VISITE = 'plan-visite';

/** PURE — plan d'un fichier joint au compte rendu ; null : ce n'est pas le fichier du plan. Lecture sans confiance. */
export function planVisiteDuFichier(f: { readonly nom: string; readonly octets: ArrayBuffer | null }): LecturePlanVisite | null {
  if (f.nom !== NOM_FICHIER_PLAN_VISITE) return null;
  if (!f.octets) return { ok: false, raison: 'Plan de visite transmis refusé : fichier vide.' };
  // Le texte JSON reçu ne peut dépasser de beaucoup la taille admise par la base (espaces en plus) : borne large, avant lecture.
  if (f.octets.byteLength > 2 * TAILLE_MAX_PLAN_VISITE) return { ok: false, raison: 'Plan de visite transmis refusé : document trop volumineux.' };
  let brut: unknown;
  try { brut = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(f.octets))); } catch {
    return { ok: false, raison: 'Plan de visite transmis refusé : document illisible.' };
  }
  return lirePlanVisitePourTravail(brut);
}

/* ─── Mémoire par conversation ─── */

const memoire = new Map<string, PlanVisiteValide | null>();

/** Note le plan reçu (null : le dernier compte rendu n'en joignait pas de valable → plus de plan pour la conversation). */
export function noterPlanVisite(conversationId: string | null | undefined, plan: PlanVisiteValide | null): void {
  if (!conversationId) return;
  memoire.set(conversationId, plan);
}

/** Plan gardé pour la conversation ; undefined : rien n'a été reçu dans cette session ; null : oublié (dernier compte rendu sans plan). */
export function planVisiteMemorise(conversationId: string | null | undefined): PlanVisiteValide | null | undefined {
  return conversationId ? memoire.get(conversationId) : undefined;
}

export function oublierPlansVisite(): void { memoire.clear(); }

/** PURE — ce qui part avec la visite : la mémoire de la session d'abord (dernier reçu), sinon le plan relu dans les traces. */
export function planVisiteRetenu(memorise: PlanVisiteValide | null | undefined, desTraces: PlanVisiteValide | null | undefined): PlanVisiteValide | null {
  return memorise !== undefined ? memorise : desTraces ?? null;
}

/* ─── Trace dans la conversation (copilot_action_runs), relue au rechargement ─── */

/** PURE — trace du plan reçu (rattachée au même message que le compte rendu ; `requeteId` la rend unique). */
export function tracePlanVisite(plan: PlanVisiteValide, messageId: string, requeteId: string, quand: string): {
  messageId: string; actionKind: 'run_step'; params: Record<string, unknown>; outcome: 'done'; decidedBy: 'auto'; message: string; createdAt: string;
} {
  const n = plan.points.length;
  return {
    messageId, actionKind: 'run_step', outcome: 'done', decidedBy: 'auto', createdAt: quand,
    message: `Plan de visite validé reçu du Studio (${n} point${n > 1 ? 's' : ''} de vue) : la prochaine visite 360° l’utilisera.`,
    params: { origine: 'studio', type: TYPE_TRACE_PLAN_VISITE, commande: COMMANDE_PLAN_VISITE, requeteId, planVisite: plan },
  };
}

const estCompteRenduPlanVisite = (t: TraceLue): boolean =>
  t.params?.['origine'] === 'studio' && t.params?.['type'] === 'compte-rendu' && t.params?.['commande'] === COMMANDE_PLAN_VISITE && t.params?.['statut'] === 'fait';

/**
 * PURE — plan de la conversation relu dans ses traces : le DERNIER compte rendu « montrer-plan-visite » réussi décide ;
 * son plan est la trace « plan-visite » de la même requête, relue sans confiance. undefined : aucun compte rendu de ce
 * genre ; null : le dernier n'avait pas de plan valable.
 */
export function planVisiteDesTraces(traces: readonly TraceLue[]): PlanVisiteValide | null | undefined {
  // Même ordre que la version des plans (versionPlansConnue) : date, puis ordre de lecture ; le dernier décide.
  const crs = traces.filter(estCompteRenduPlanVisite)
    .map((t, i) => ({ t, i, q: Date.parse(t.createdAt ?? '') }))
    .sort((a, b) => (Number.isFinite(a.q) && Number.isFinite(b.q) && a.q !== b.q ? a.q - b.q : a.i - b.i));
  const dernier = crs[crs.length - 1]?.t;
  if (!dernier) return undefined;
  const requete = dernier.params?.['requeteId'];
  const t = traces.find((x) => x.params?.['origine'] === 'studio' && x.params?.['type'] === TYPE_TRACE_PLAN_VISITE && x.params?.['requeteId'] === requete);
  if (!t) return null;
  const l = lirePlanVisitePourTravail(t.params?.['planVisite']);
  return l.ok ? l.plan : null;
}

/** PURE — ligne de la feuille « Visite 360° » : ce que la visite utilisera. */
export function lignePlanVisite(plan: PlanVisiteValide | null | undefined): string {
  if (!plan) return 'Aucun plan de visite validé reçu du Studio : la visite calculera ses points de vue elle-même.';
  const n = plan.points.length;
  const depart = plan.depart ? plan.points.find((p) => p.id === plan.depart)?.titre ?? null : null;
  return `Plan de visite validé dans le Studio : ${n} point${n > 1 ? 's' : ''} de vue${depart ? `, départ : ${depart}` : ''} ; la visite l’utilisera.`;
}
