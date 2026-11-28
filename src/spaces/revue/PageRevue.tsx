// src/spaces/revue/PageRevue.tsx
// =============================================================================
// VIS-84 — Page PUBLIQUE du relecteur : /revue/:jeton (sans compte Mimmoza).
//   * lien d'une visite 360° → redirige vers /visite/<visite_id>?revue=<jeton> (revue sur la visite) ;
//   * images / film → fichiers signés par la fonction Edge revue-media-v1, puis RevueMedia.
// Lien expiré, révoqué ou inconnu : message clair, rien d'autre n'est montré.
// À brancher dans App.tsx (voir rapport VIS-84) : <Route path="/revue/:jeton" element={<PageRevue />} />.
// =============================================================================

import { useEffect, useMemo, useState } from "react";
import { Navigate, useParams } from "react-router-dom";
import { jetonValide, modeRevue } from "../../lib/revue/modele";
import { useRevue } from "./useRevue";
import RevueMedia, { type MediaAffiche } from "./RevueMedia";
import "./revue.css";

export default function PageRevue() {
  const { jeton } = useParams<{ jeton: string }>();
  const mode = useMemo(() => (jetonValide(jeton) ? modeRevue(jeton!, false) : null), [jeton]);
  const revue = useRevue({ mode, support: "image" }, mode !== null);
  const [medias, setMedias] = useState<MediaAffiche[] | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const ctx = revue.etat.type === "pret" ? revue.etat.ctx : null;

  useEffect(() => {
    if (!ctx || ctx.support === "visite360" || !revue.depot?.medias) return;
    let vivant = true;
    revue.depot.medias(ctx).then((m) => { if (vivant) setMedias(m); }).catch((e) => { if (vivant) setErreur(e instanceof Error ? e.message : "Fichiers inaccessibles."); });
    return () => { vivant = false; };
  }, [ctx, revue.depot]);

  if (!mode) return <div className="rv-ecran"><p>Ce lien de revue n'est pas valide. Vérifiez l'adresse reçue.</p></div>;
  if (revue.etat.type === "erreur") return <div className="rv-ecran"><p>{revue.etat.message}</p></div>;
  if (ctx?.support === "visite360" && ctx.visiteId) return <Navigate to={`/visite/${encodeURIComponent(ctx.visiteId)}?revue=${jeton}`} replace />;
  if (erreur) return <div className="rv-ecran"><p>{erreur}</p></div>;
  if (!ctx || !medias) return <div className="rv-ecran" role="status"><p>Ouverture de la revue…</p></div>;
  return (
    <RevueMedia revue={revue} support={ctx.support === "film" ? "film" : "image"} medias={medias}
      titre={ctx.support === "film" ? "Film du projet — revue" : "Images du projet — revue"} mention="Images de synthèse non contractuelles" />
  );
}
