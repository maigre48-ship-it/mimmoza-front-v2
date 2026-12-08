// src/spaces/copilot/studio3d/usePlanVisite.ts — PONT-VISITE-1 (04/12/2026)
// Plan de visite validé dans le Studio pour la conversation : reçu dans cette session par le pont (mémoire), sinon relu
// dans les traces de la conversation COURANTE (trace « plan-visite » du dernier compte rendu « montrer-plan-visite »).
// null : aucun plan (la visite 360° calculera ses points de vue elle-même).
import { useEffect, useMemo } from 'react';
import { useCopilotStore } from '../store/copilotStore';
import type { TraceLue } from '../../../lib/studio/chaineRendus/optionsChaine';
import type { PlanVisiteValide } from '../../../lib/studio/chaineRendus/planVisiteTravail';
import { noterPlanVisite, planVisiteDesTraces, planVisiteMemorise, planVisiteRetenu } from '../../../lib/studio/chaineRendus/memoirePlanVisite';

export function usePlanVisite(conversationId: string | null): PlanVisiteValide | null {
  const courante = useCopilotStore((s) => s.currentConversationId ?? null);
  const runs = useCopilotStore((s) => s.actionRuns);
  const lu = useMemo(
    () => (conversationId && conversationId === courante ? planVisiteDesTraces(runs as unknown as TraceLue[]) : undefined),
    [conversationId, courante, runs],
  );
  useEffect(() => { if (lu !== undefined && planVisiteMemorise(conversationId) === undefined) noterPlanVisite(conversationId, lu); }, [conversationId, lu]);
  return planVisiteRetenu(planVisiteMemorise(conversationId), lu);
}
