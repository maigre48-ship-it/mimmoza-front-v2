// src/spaces/copilot/rendu/RenduRiche.tsx
// =============================================================================
// UI-2 — Rendu riche d'une réponse : messages de blocs VALIDÉS (extraction.ts) → composants du registre.
// Chaque bloc est isolé par CopilotRenderBoundary : une erreur d'affichage donne un repli lisible, jamais une
// réponse blanche. Projet et version du message sont transmis aux actions (l'utilisateur ne recopie rien).
// =============================================================================
import { useContext, useMemo } from 'react';
import type { MessageBlocsValide, RefMedia } from '@shared/conversation/blocs';
import { texteFallback } from '@shared/conversation/blocs';
import { CopilotRenderBoundary } from '../components/CopilotRenderBoundary';
import { ContexteRendu, MaquettesDuMessage, type ValeurRendu } from './contexte';
import { resoudreMediaSupabase } from './medias';
import { lireBilanRetenuSupabase } from './bilanRetenuClient';
import { RenduBloc } from './RegistreBlocs';
import { ATTRIBUT_SECTION, carteMaquetteEnLigne, estBlocMaquetteMission, titreDeBloc, titresSections } from './sectionsMission';
import { CarteMaquette3D as BoutonMaquette3D } from '../studio3d/BoutonMaquette3D';
import type { CarteMaquette3D } from '../studio3d/carteMaquette3D';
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
  /** LIVRABLES-UX-1 : cartes « Ouvrir la maquette 3D » du message (bouton sous le bloc de M07, carte de livrable M07). */
  readonly maquettes?: readonly CarteMaquette3D[];
}

function MessageRendu({ m, envoyer, preRemplir, resoudreMedia, lireBilanRetenu, maquettes, enLigne, sections }: { m: MessageBlocsValide; envoyer?: (t: string) => void; preRemplir?: (t: string) => void; resoudreMedia: ValeurRendu['resoudreMedia']; lireBilanRetenu?: ValeurRendu['lireBilanRetenu']; maquettes?: readonly CarteMaquette3D[]; enLigne: CarteMaquette3D | null; sections?: readonly string[] }) {
  // LIVRABLES-UX-2 : `sections` = titres des sections de la réponse entière (cartes de livrables et étapes s'y rapportent).
  const valeur = useMemo<ValeurRendu>(() => ({ projetId: m.projetId, versionProjet: m.versionProjet, envoyer, ...(preRemplir ? { preRemplir } : {}), resoudreMedia, ...(lireBilanRetenu ? { lireBilanRetenu } : {}), ...(maquettes?.length ? { maquettes } : {}), ...(sections?.length ? { sections } : {}) }), [m.projetId, m.versionProjet, envoyer, preRemplir, resoudreMedia, lireBilanRetenu, maquettes, sections]);
  // LIVRABLES-UX-1 : le bouton de la maquette proposée suit le PREMIER bloc « Maquette 3D et volumétrie ».
  const iMaquette = enLigne ? m.blocs.findIndex(estBlocMaquetteMission) : -1;
  return (
    <ContexteRendu.Provider value={valeur}>
      {m.blocs.map((b, i) => {
        // LIVRABLES-UX-1 : repère de section (titre du bloc) — cible des cartes « Livrables » et de « Voir le résultat ».
        const titre = titreDeBloc(b);
        return (
          <div key={`${b.type}:${'id' in b && b.id ? b.id : i}`} className="mzr-section" {...(titre ? { [ATTRIBUT_SECTION]: titre, tabIndex: -1 } : {})}>
            <CopilotRenderBoundary label="Contenu de la réponse"
              fallback={<p className="mzr-repli" role="status">{texteFallback({ type: 'bloc_invalide', typeOrigine: b.type, raison: 'affichage', ...('resume' in b && b.resume ? { resume: b.resume } : {}) })}</p>}>
              <RenduBloc bloc={b} />
            </CopilotRenderBoundary>
            {i === iMaquette && enLigne && <CopilotRenderBoundary label="Maquette 3D"><BoutonMaquette3D carte={enLigne} /></CopilotRenderBoundary>}
          </div>
        );
      })}
    </ContexteRendu.Provider>
  );
}

export function RenduRiche({ rendus, envoyer, preRemplir, resoudreMedia = resoudreMediaSupabase, lireBilanRetenu = lireBilanRetenuSupabase, maquettes: maquettesProp }: RenduRicheProps) {
  // LIVRABLES-UX-1 : cartes du message (prop, sinon contexte posé par CopilotMessage).
  const duMessage = useContext(MaquettesDuMessage);
  const maquettes = maquettesProp ?? (duMessage.length ? duMessage : undefined);
  const sections = useMemo(() => titresSections(rendus), [rendus]);
  if (!rendus.length) return null;
  const enLigne = carteMaquetteEnLigne(rendus, maquettes);
  // Un seul bouton en ligne : sous le premier message de blocs qui porte le bloc de M07.
  const iEnLigne = enLigne ? rendus.findIndex((m) => m.blocs.some(estBlocMaquetteMission)) : -1;
  return <div className="mzr">{rendus.map((m, i) => <MessageRendu key={i} m={m} envoyer={envoyer} preRemplir={preRemplir} resoudreMedia={resoudreMedia} lireBilanRetenu={lireBilanRetenu} maquettes={maquettes} enLigne={i === iEnLigne ? enLigne : null} sections={sections} />)}</div>;
}
