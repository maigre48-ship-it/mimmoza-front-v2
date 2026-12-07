// src/spaces/copilot/studio3d/useVersionPlans.ts — SITE-CHAINE-1 (03/12/2026)
// Version des plans de la conversation : relue dans les comptes rendus du Studio rangés dans la conversation (dossier de
// plans d'architecte réussi, « Version des plans : pd1-… ») et mémorisée pour la création des travaux de rendu.
// Traces de la conversation COURANTE seulement (les suivis de session ne disent pas leur conversation).
import { useEffect, useMemo } from 'react';
import { useCopilotStore } from '../store/copilotStore';
import { versionPlansConnue, type TraceLue, type VersionPlansConnue } from '../../../lib/studio/chaineRendus/optionsChaine';
import { noterVersionPlans, versionPlansMemorisee } from '../../../lib/studio/chaineRendus/memoireVersionPlans';

export function useVersionPlans(conversationId: string | null): VersionPlansConnue {
  const courante = useCopilotStore((s) => s.currentConversationId ?? null);
  const runs = useCopilotStore((s) => s.actionRuns);
  const lue = useMemo(
    () => (conversationId && conversationId === courante ? versionPlansConnue({ traces: runs as unknown as TraceLue[] }) : null),
    [conversationId, courante, runs],
  );
  useEffect(() => { if (lue) noterVersionPlans(conversationId, lue); }, [conversationId, lue]);
  return (lue?.dossierProduit ? lue : null) ?? versionPlansMemorisee(conversationId) ?? { version: null, dossierProduit: false, source: null };
}
