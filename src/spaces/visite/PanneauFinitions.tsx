// src/spaces/visite/PanneauFinitions.tsx
// =============================================================================
// Panneau « Finitions » de la maquette 3D : sol et murs de la pièce choisie (liste ou clic sur son sol).
// Nuanciers par famille (parquets, carrelages, pierre et béton, moquettes ; peintures, revêtements), application à
// la pièce, à tout l'étage ou à tout le logement, retour aux matières d'origine. Les choix sont appliqués à la
// maquette sans la reconstruire (VisionneuseMaquette.setFinitions).
// =============================================================================

import { useState, type CSSProperties } from "react";
import { Paintbrush, RotateCcw, X } from "lucide-react";
import { estExterieure, libelleNiveau, type NiveauMaquette, type PieceMaquette } from "../../lib/maquette3d/modele";
import {
  MURS, SOLS, appliquerFinition, murParId, parFamille, solParId, type FinitionMur, type FinitionSol, type Finitions,
} from "../../lib/maquette3d/finitions";

export interface PanneauFinitionsProps {
  readonly pieces: readonly PieceMaquette[];
  readonly niveaux: readonly NiveauMaquette[];
  readonly piece: PieceMaquette | null;
  readonly finitions: Finitions;
  readonly onChange: (f: Finitions, message?: string) => void;
  readonly onChoisirPiece: (id: string) => void;
  readonly onFermer: () => void;
}

/** Aperçu d'une finition dans le nuancier : sa teinte et un rappel du motif. */
function apercu(f: FinitionSol | FinitionMur): CSSProperties {
  const fond = f.dessin === "brique" ? "#a9553b" : f.dessin === "pierre" ? "#cbbfab" : f.teinte;
  return { backgroundColor: fond };
}

export default function PanneauFinitions({ pieces, niveaux, piece, finitions, onChange, onChoisirPiece, onFermer }: PanneauFinitionsProps) {
  const [onglet, setOnglet] = useState<"sol" | "murs">("sol");
  const actuel = piece ? finitions[piece.id] : undefined;
  const exterieur = piece ? estExterieure(piece) : false;
  const ongletEffectif = exterieur ? "sol" : onglet;
  const liste = ongletEffectif === "sol" ? SOLS : MURS;
  const choisi = ongletEffectif === "sol" ? actuel?.sol : actuel?.murs;

  /** Pièces concernées par « à l'étage » / « au logement » : même nature (intérieure ou extérieure) que la pièce choisie. */
  const cibles = (portee: "etage" | "logement"): string[] =>
    piece
      ? pieces.filter((p) => (portee === "logement" || p.niveau === piece.niveau) && estExterieure(p) === exterieur).map((p) => p.id)
      : [];

  const choisir = (id: string | null): void => {
    if (!piece) return;
    onChange(appliquerFinition(finitions, [piece.id], ongletEffectif, id));
  };
  const etendre = (portee: "etage" | "logement"): void => {
    if (!piece || !choisi) return;
    const ids = cibles(portee);
    const nom = (ongletEffectif === "sol" ? solParId(choisi) : murParId(choisi))?.nom ?? "";
    onChange(appliquerFinition(finitions, ids, ongletEffectif, choisi), `${nom} appliqué à ${ids.length} pièce${ids.length > 1 ? "s" : ""}${portee === "etage" ? ` (${libelleNiveau(piece.niveau).toLowerCase()})` : ""}.`);
  };

  return (
    <aside className="m3d-panneau m3d-finitions" aria-label="Finitions des sols et des murs">
      <div className="m3d-panneau-tete">
        <h2><Paintbrush aria-hidden="true" /> Finitions</h2>
        <button type="button" className="m3d-fermer" onClick={onFermer} aria-label="Fermer les finitions"><X aria-hidden="true" /></button>
      </div>

      <label className="m3d-choix-piece">
        <span>Pièce</span>
        <select value={piece?.id ?? ""} onChange={(e) => e.target.value && onChoisirPiece(e.target.value)}>
          {!piece && <option value="">Choisissez une pièce…</option>}
          {niveaux.map((n) => (
            <optgroup key={n.niveau} label={n.libelle}>
              {pieces.filter((p) => p.niveau === n.niveau).map((p) => <option key={p.id} value={p.id}>{p.titre}</option>)}
            </optgroup>
          ))}
        </select>
      </label>
      <p className="m3d-aide">Ou touchez le sol d'une pièce sur la maquette.</p>

      {!exterieur && (
        <div className="m3d-groupe m3d-onglets" role="tablist" aria-label="Sol ou murs">
          <button type="button" role="tab" className="m3d-bouton" aria-selected={ongletEffectif === "sol"} aria-pressed={ongletEffectif === "sol"} onClick={() => setOnglet("sol")}>Sol</button>
          <button type="button" role="tab" className="m3d-bouton" aria-selected={ongletEffectif === "murs"} aria-pressed={ongletEffectif === "murs"} onClick={() => setOnglet("murs")}>Murs</button>
        </div>
      )}

      <div className="m3d-nuanciers" aria-disabled={!piece}>
        {parFamille<FinitionSol | FinitionMur>(liste).map(([famille, items]) => (
          <section key={famille}>
            <h3>{famille}</h3>
            <div className="m3d-nuancier">
              {items.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  className={`m3d-teinte m3d-motif-${f.dessin}`}
                  aria-pressed={choisi === f.id}
                  disabled={!piece}
                  onClick={() => choisir(f.id)}
                  title={f.nom}
                >
                  <span className="m3d-teinte-apercu" style={apercu(f)} aria-hidden="true" />
                  <span className="m3d-teinte-nom">{f.nom}</span>
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>

      <div className="m3d-pied-panneau">
        <button type="button" className="m3d-outil" onClick={() => etendre("etage")} disabled={!choisi}>À tout l'étage</button>
        <button type="button" className="m3d-outil" onClick={() => etendre("logement")} disabled={!choisi}>À tout le logement</button>
        <button type="button" className="m3d-outil" onClick={() => choisir(null)} disabled={!choisi}><RotateCcw aria-hidden="true" />D'origine</button>
      </div>
      <p className="m3d-aide">
        {piece ? `${piece.titre} · ${ongletEffectif === "sol" ? "sol" : "murs"} : ${choisi ? ((ongletEffectif === "sol" ? solParId(choisi) : murParId(choisi))?.nom ?? "") : "d'origine"}.` : "Aucune pièce choisie."}
        {" "}Les murs sont peints côté pièce : chaque face d'une cloison garde la couleur de sa pièce.
      </p>
    </aside>
  );
}
