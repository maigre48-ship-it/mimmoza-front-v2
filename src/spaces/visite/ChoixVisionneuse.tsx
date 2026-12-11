// src/spaces/visite/ChoixVisionneuse.tsx
// =============================================================================
// VIS-69 — Choix de la visionneuse pour /visite/<id> : la visite interactive si
// visite-interactive.json est publié et cohérent avec le manifeste, sinon (fichier
// absent, illisible, incohérent, ou ?classique=1) l'ancienne visionneuse, INCHANGÉE.
// =============================================================================

import { useEffect, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { Box, Loader2 } from "lucide-react";
import { ID_DEMO, urlFichier, type ManifesteVisite } from "../../pages/visite/manifeste";
import { FICHIER_INTERACTIF, lireVisiteInteractive, type VisiteInteractive as Visite } from "../../lib/visiteInteractive/metadonnees";
import VisiteInteractive from "./VisiteInteractive";
import { FICHIER_MAQUETTE } from "../../lib/maquette3d/modele";
import "./visiteMaquette3D.css";

type Choix = { readonly type: "attente" } | { readonly type: "classique" } | { readonly type: "interactive"; readonly visite: Visite };

export interface ChoixVisionneuseProps {
  readonly manifeste: ManifesteVisite;
  readonly dossier: string;
  readonly visiteId: string;
  /** Ancienne visionneuse, rendue telle quelle en repli. */
  readonly repli: ReactNode;
}

export default function ChoixVisionneuse({ manifeste, dossier, visiteId, repli }: ChoixVisionneuseProps) {
  const [recherche] = useSearchParams();
  const classique = recherche.get("classique") === "1";
  const [choix, setChoix] = useState<Choix>(classique ? { type: "classique" } : { type: "attente" });

  useEffect(() => {
    if (classique) return;
    const ctrl = new AbortController();
    (async () => {
      try {
        const rep = await fetch(urlFichier(dossier, FICHIER_INTERACTIF), { signal: ctrl.signal, cache: "no-cache" });
        if (!rep.ok) return setChoix({ type: "classique" });
        const lu = lireVisiteInteractive(await rep.json(), manifeste);
        if (!lu.ok) {
          console.warn("[visite interactive] repli sur la visionneuse classique :", lu.erreur);
          return setChoix({ type: "classique" });
        }
        for (const a of lu.avertissements) console.warn("[visite interactive]", a);
        setChoix({ type: "interactive", visite: lu.visite });
      } catch (e) {
        if ((e as Error).name !== "AbortError") setChoix({ type: "classique" });
      }
    })();
    return () => ctrl.abort();
  }, [classique, dossier, manifeste]);

  // La démo 360° (panoramas d'essai) et la maison de démonstration en 3D ne montrent pas le même bien : pas de lien croisé.
  const lien = visiteId !== ID_DEMO;
  if (choix.type === "classique") return <>{repli}{lien && <LienMaquette3D dossier={dossier} disponible={null} />}</>;
  if (choix.type === "interactive") {
    return (
      <>
        <VisiteInteractive visite={choix.visite} manifeste={manifeste} dossier={dossier} visiteId={visiteId} />
        {lien && <LienMaquette3D dossier={dossier} disponible={choix.visite.pieces.length > 0 ? true : null} />}
      </>
    );
  }
  return (
    <div className="v360-racine v360-ecran">
      <div className="v360-message" role="status" aria-live="polite">
        <Loader2 className="v360-tourne" aria-hidden="true" />
        <p>Chargement de la visite…</p>
      </div>
    </div>
  );
}

/**
 * Bouton « Maquette 3D » posé sur la visite 360° : affiché si la maquette est publiée
 * (maquette-3d.json) ou si les pièces de la visite interactive permettent de la monter.
 */
function LienMaquette3D({ dossier, disponible }: { readonly dossier: string; readonly disponible: boolean | null }) {
  const [, setRecherche] = useSearchParams();
  const [publiee, setPubliee] = useState(false);
  useEffect(() => {
    if (disponible) return;
    const ctrl = new AbortController();
    fetch(urlFichier(dossier, FICHIER_MAQUETTE), { signal: ctrl.signal, cache: "no-cache" })
      .then((r) => setPubliee(r.ok))
      .catch(() => undefined);
    return () => ctrl.abort();
  }, [dossier, disponible]);
  if (!disponible && !publiee) return null;
  return (
    <button
      type="button"
      className="m3d-lien"
      onClick={() => setRecherche((r) => { const s = new URLSearchParams(r); s.set("vue", "maquette"); return s; })}
    >
      <Box aria-hidden="true" /> Maquette 3D
    </button>
  );
}
