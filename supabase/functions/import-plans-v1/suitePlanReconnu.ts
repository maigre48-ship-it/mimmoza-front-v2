// supabase/functions/import-plans-v1/suitePlanReconnu.ts
// =============================================================================
// CALCULS-NAVIGATEUR-1 — SUITE d'une lecture de plan faite dans le navigateur : à partir du `PlanReconnu` revalidé
// (_shared/plansNavigateur/contrat.ts), le SERVEUR calcule lui-même maquette, ProjectGraph v2 et carte, avec SES
// données (projet, version précédente, horloge). C'est, ligne pour ligne, la fin de `executerAnalyserPlan` du paquet
// importPlans (mimmozia-studio/src/core/importPlans/outilChat.ts), après `analyserPlan` : le test d'égalité
// (tests/lecture-navigateur.test.ts) compare les deux voies sur un plan synthétique. Coût mesuré : ~30 ms pour la
// planche A0 réelle (journal CALCULS-NAVIGATEUR-1) — compatible avec les 2 s de CPU d'une Edge.
// À remplacer par `executerDepuisPlanReconnu` exporté du paquet dès que le Studio l'expose (changement décrit au journal).
// =============================================================================
import type { ResultatAnalyse } from './handler.ts';

type Obj = Record<string, unknown>;

/** Fonctions du paquet importPlans utilisées après la lecture (exportées par _shared/importPlans/importPlans.mjs). */
export interface ModuleSuitePlan {
  versModeleBatiment(plan: unknown, o?: { reponses?: Obj }): { ok: true; modele: unknown; hypotheses: unknown; notes: string[] } | { ok: false; raison: string };
  versProjectGraph(e: { plan: unknown; modele: unknown; hypothesesModele: unknown; projet: { nom: string; id?: string } }, o: { maintenant: string; precedent: Obj | null }):
    Promise<{ ok: boolean; graphe: Obj | null; avertissements: string[]; validation?: { schemaErrors?: unknown[]; errors?: unknown[] } }>;
  donneesCarte(plan: unknown, o?: { svg?: boolean }): Obj;
  blocPlan(plan: unknown): string;
  /** LECTURE-PLANS-10 (facultatif : paquets plus anciens) : maquette de volumes d'un PLAN DE MASSE reconnu. */
  versModeleMasse?(plan: unknown, o?: { reponses?: Obj }): { ok: true; modele: unknown; hypotheses: unknown; notes: string[] } | { ok: false; raison: string };
}

export function estModuleSuitePlan(m: unknown): m is ModuleSuitePlan {
  const x = m as Partial<ModuleSuitePlan> | null;
  return !!x && typeof x.versModeleBatiment === 'function' && typeof x.versProjectGraph === 'function' && typeof x.donneesCarte === 'function' && typeof x.blocPlan === 'function';
}

/** Fin de `executerAnalyserPlan` (outilChat.ts du Studio), à partir d'un plan déjà lu. */
export async function executerDepuisPlanReconnu(
  plan: Obj,
  entree: { reponses?: Obj; enregistrer?: boolean },
  d: { maintenant(): string; projet?: { nom: string; id?: string } | null; precedent?: Obj | null },
  m: ModuleSuitePlan,
): Promise<ResultatAnalyse> {
  const source = 'import-plans';
  const resume = String(plan['resume'] ?? '');
  const carte = m.donneesCarte(plan, { svg: false });
  if (plan['statut'] === 'non-exploitable') return { status: 'partial', source, message: resume, data: { plan: carte, bloc: m.blocPlan(plan), enregistre: false } };
  let mb = m.versModeleBatiment(plan, { reponses: entree.reponses ?? {} });
  // LECTURE-PLANS-10 (comme outilChat.ts du Studio) : un plan de masse reconnu donne une maquette de VOLUMES.
  const masse = plan['masse'] as Obj | null | undefined;
  if (!mb.ok && masse && typeof masse === 'object' && masse['planche'] && m.versModeleMasse) mb = m.versModeleMasse(plan, { reponses: entree.reponses ?? {} });
  if (!mb.ok) return { status: 'partial', source, message: `${resume} Maquette non construite : ${mb.raison}`, data: { plan: carte, bloc: m.blocPlan(plan), enregistre: false } };
  let graphe: Obj | null = null;
  const av: string[] = [...mb.notes];
  if (entree.enregistrer !== false && d.projet) {
    const g = await m.versProjectGraph({ plan, modele: mb.modele, hypothesesModele: mb.hypotheses, projet: d.projet }, { maintenant: d.maintenant(), precedent: d.precedent ?? null });
    av.push(...g.avertissements);
    if (!g.ok) return { status: 'error', source, message: `${resume} Version du projet refusée par la validation : ${[...(g.validation?.schemaErrors ?? []).slice(0, 3).map((x) => JSON.stringify(x)), ...(g.validation?.errors ?? []).slice(0, 3).map((x) => JSON.stringify(x))].join(' ; ')}`, data: { plan: carte, bloc: m.blocPlan(plan) } };
    graphe = g.graphe;
  }
  return {
    status: plan['statut'] === 'exploitable' ? 'ok' : 'partial', source,
    message: `${resume}${graphe ? ' Version du projet préparée (à enregistrer par projet-core-v1).' : ''}`,
    data: { plan: carte, bloc: m.blocPlan(plan), modele: mb.modele, hypotheses: mb.hypotheses, avertissements: av, graphe, enregistre: graphe !== null },
  };
}
