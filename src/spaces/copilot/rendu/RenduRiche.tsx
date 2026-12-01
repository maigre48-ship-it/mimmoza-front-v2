// src/spaces/copilot/rendu/RenduRiche.tsx
// =============================================================================
// UI-2 — Rendu riche d'une réponse : messages de blocs VALIDÉS (extraction.ts) → composants du registre.
// Chaque bloc est isolé par CopilotRenderBoundary : une erreur d'affichage donne un repli lisible, jamais une
// réponse blanche. Projet et version du message sont transmis aux actions (l'utilisateur ne recopie rien).
// =============================================================================
import { useMemo } from 'react';
import type { MessageBlocsValide, RefMedia } from '@shared/conversation/blocs';
import { texteFallback } from '@shared/conversation/blocs';
import { CopilotRenderBoundary } from '../components/CopilotRenderBoundary';
import { ContexteRendu, type ValeurRendu } from './contexte';
import { resoudreMediaSupabase } from './medias';
import { RenduBloc } from './RegistreBlocs';
import './rendu.css';

export interface RenduRicheProps {
  readonly rendus: readonly MessageBlocsValide[];
  readonly envoyer?: (texte: string) => void;
  /** Résolution des médias (défaut : stockage Supabase du projet). La page de démonstration en fournit une autre. */
  readonly resoudreMedia?: (ref: RefMedia, telecharger?: string) => Promise<string | null>;
}

function MessageRendu({ m, envoyer, resoudreMedia }: { m: MessageBlocsValide; envoyer?: (t: string) => void; resoudreMedia: ValeurRendu['resoudreMedia'] }) {
  const valeur = useMemo<ValeurRendu>(() => ({ projetId: m.projetId, versionProjet: m.versionProjet, envoyer, resoudreMedia }), [m.projetId, m.versionProjet, envoyer, resoudreMedia]);
  return (
    <ContexteRendu.Provider value={valeur}>
      {m.blocs.map((b, i) => (
        <CopilotRenderBoundary key={`${b.type}:${'id' in b && b.id ? b.id : i}`} label="Contenu de la réponse"
          fallback={<p className="mzr-repli" role="status">{texteFallback({ type: 'bloc_invalide', typeOrigine: b.type, raison: 'affichage', ...('resume' in b && b.resume ? { resume: b.resume } : {}) })}</p>}>
          <RenduBloc bloc={b} />
        </CopilotRenderBoundary>
      ))}
    </ContexteRendu.Provider>
  );
}

export function RenduRiche({ rendus, envoyer, resoudreMedia = resoudreMediaSupabase }: RenduRicheProps) {
  if (!rendus.length) return null;
  return <div className="mzr">{rendus.map((m, i) => <MessageRendu key={i} m={m} envoyer={envoyer} resoudreMedia={resoudreMedia} />)}</div>;
}
