// src/spaces/revue/RevueDuRendu.tsx
// =============================================================================
// VIS-85 (VIS-84) — Revue d'un film ou d'images livrés, ouverte par le PROPRIÉTAIRE depuis l'Espace 3D
// (panneau film / visite / images, bouton « Commentaires et relecture »). Plein écran par-dessus la page :
//   * commentaires épinglés (image : point de la vue ; film : instant), fils, statut « traité » ;
//   * « Partager pour relecture » (lien /revue/<jeton> pour le client ou l'architecte).
// Tant que la migration de la revue n'est pas appliquée, ou si le compte n'est pas celui qui a commandé le rendu,
// le message de `useRevue` est affiché tel quel (« La revue n'est pas encore activée sur ce projet. ») — rien d'autre.
// =============================================================================

import { useEffect } from "react";
import { createPortal } from "react-dom";
import type { Support } from "../../lib/revue/modele";
import { useRevue } from "./useRevue";
import RevueMedia, { type MediaAffiche } from "./RevueMedia";
import "./revue.css";

export interface RevueDuRenduProps {
  readonly jobId: string;
  readonly support: Extract<Support, "image" | "film">;
  readonly medias: readonly MediaAffiche[];
  readonly onFermer: () => void;
}

const MODE = { type: "proprietaire" } as const;

export default function RevueDuRendu({ jobId, support, medias, onFermer }: RevueDuRenduProps) {
  const revue = useRevue({ mode: MODE, support, jobId }, true);
  useEffect(() => {
    const echap = (e: KeyboardEvent) => { if (e.key === "Escape") onFermer(); };
    window.addEventListener("keydown", echap);
    return () => window.removeEventListener("keydown", echap);
  }, [onFermer]);
  if (typeof document === "undefined") return null;
  const titre = support === "film" ? "Film du projet — commentaires" : "Images du projet — commentaires";
  return createPortal(
    <div className="rv-superposition" role="dialog" aria-modal="true" aria-label={titre}>
      <button type="button" className="rv-bouton rv-fermer-revue" onClick={onFermer}>Fermer les commentaires</button>
      {revue.etat.type === "erreur" ? <div className="rv-ecran"><p>{revue.etat.message}</p></div>
        : revue.etat.type !== "pret" ? <div className="rv-ecran" role="status"><p>Ouverture des commentaires…</p></div>
        : <RevueMedia revue={revue} support={support} medias={medias} titre={titre} mention="Images de synthèse non contractuelles" />}
    </div>,
    document.body,
  );
}
