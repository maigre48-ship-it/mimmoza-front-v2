// src/spaces/copilot/accueil/BoutonVisite3D.tsx
// =============================================================================
// Accueil de Mimmo (/mimmozia) : « Visitez votre plan en 3D ». Un clic ouvre le sélecteur de fichiers (PDF, DXF) ;
// le plan choisi est confié à /maquette-3d, qui le lit SUR L'APPAREIL et ouvre la maquette (tourner, étages,
// murs coupés, aménagement avec le catalogue). Glisser-déposer accepté. Aucun envoi, aucun jeton.
// =============================================================================

import { useRef, useState, type DragEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Rotate3d } from "lucide-react";
import { FORMATS_PLAN_3D, deposerPlanEnAttente, refusPlan } from "../../../lib/maquette3d/planLocal";
import "./boutonVisite3D.css";

export function BoutonVisite3D() {
  const navigate = useNavigate();
  const entree = useRef<HTMLInputElement>(null);
  const [refus, setRefus] = useState<string | null>(null);
  const [survol, setSurvol] = useState(false);

  const ouvrir = (f: File | undefined): void => {
    if (!f) return;
    const r = refusPlan(f);
    setRefus(r);
    if (r) return;
    deposerPlanEnAttente(f);
    navigate("/maquette-3d");
  };
  const surDepot = (e: DragEvent): void => {
    if (!Array.from(e.dataTransfer.types).includes("Files")) return;
    e.preventDefault();
    setSurvol(false);
    ouvrir(e.dataTransfer.files[0]);
  };

  return (
    <section
      className={`mzia-visite3d${survol ? " is-survol" : ""}`}
      aria-label="Visiter un plan en 3D"
      onDragOver={(e) => { if (Array.from(e.dataTransfer.types).includes("Files")) { e.preventDefault(); setSurvol(true); } }}
      onDragLeave={() => setSurvol(false)}
      onDrop={surDepot}
    >
      <span className="mzia-visite3d__icone" aria-hidden="true"><Rotate3d size={22} strokeWidth={1.75} /></span>
      <div className="mzia-visite3d__texte">
        <span className="mzia-visite3d__titre">Visitez votre plan en 3D <span className="mzia-visite3d__nouveau">Nouveau</span></span>
        <span className="mzia-visite3d__explication">Déposez un plan PDF ou DXF : tournez autour du logement, changez d’étage et meublez-le.</span>
        {refus && <span className="mzia-visite3d__refus" role="alert">{refus}</span>}
      </div>
      <div className="mzia-visite3d__actions">
        <button type="button" className="mzia-visite3d__bouton" onClick={() => entree.current?.click()}>Voir mon plan en 3D</button>
        <Link className="mzia-visite3d__exemple" to="/visite/demo?vue=maquette">Voir un exemple</Link>
      </div>
      <input ref={entree} type="file" accept={FORMATS_PLAN_3D} hidden onChange={(e) => { ouvrir(e.target.files?.[0]); e.target.value = ""; }} />
    </section>
  );
}
