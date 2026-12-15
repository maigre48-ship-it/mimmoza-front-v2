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
import { lireBilanRetenuSupabase } from './bilanRetenuClient';
import { RenduBloc } from './RegistreBlocs';
import './rendu.css';

export interface RenduRicheProps {
  readonly rendus: readonly MessageBlocsValide[];
  readonly envoyer?: (texte: string) => void;
  /** MULTI-PARCELLES-UI-2 : écrit un texte dans la zone de saisie du chat, sans l'envoyer. */
  readonly preRemplir?: (texte: string) => void;
  /** Résolution des médias (défaut : stockage Supabase du projet). La page de démonstration en fournit une autre. */
  readonly resoudreMedia?: (ref: RefMedia, telecharger?: string) => Promise<string | null>;
  /** MISSION-UX-1 : état « Bilan retenu » relu dans la mission (défaut : client Supabase du site, session de l'utilisateur). */
  readonly lireBilanRetenu?: ValeurRendu['lireBilanRetenu'];
}

function MessageRendu({ m, envoyer, preRemplir, resoudreMedia, lireBilanRetenu }: { m: MessageBlocsValide; envoyer?: (t: string) => void; preRemplir?: (t: string) => void; resoudreMedia: ValeurRendu['resoudreMedia']; lireBilanRetenu?: ValeurRendu['lireBilanRetenu'] }) {
  const valeur = useMemo<ValeurRendu>(() => ({ projetId: m.projetId, versionProjet: m.versionProjet, envoyer, ...(preRemplir ? { preRemplir } : {}), resoudreMedia, ...(lireBilanRetenu ? { lireBilanRetenu } : {}) }), [m.projetId, m.versionProjet, envoyer, preRemplir, resoudreMedia, lireBilanRetenu]);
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

export function RenduRiche({ rendus, envoyer, preRemplir, resoudreMedia = resoudreMediaSupabase, lireBilanRetenu = lireBilanRetenuSupabase }: RenduRicheProps) {
  if (!rendus.length) return null;
  return <div className="mzr">{rendus.map((m, i) => <MessageRendu key={i} m={m} envoyer={envoyer} preRemplir={preRemplir} resoudreMedia={resoudreMedia} lireBilanRetenu={lireBilanRetenu} />)}</div>;
}
