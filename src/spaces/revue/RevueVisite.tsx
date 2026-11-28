// src/spaces/revue/RevueVisite.tsx
// =============================================================================
// VIS-84 — Revue collaborative SUR LA VISITE 360° (/visite/<id>?revue=…) :
//   * bouton « Commentaires (n) » dans la barre de la visite (un bouton, une action) ;
//   * épingles numérotées posées sur le panorama (direction cap / inclinaison), suivies à chaque image ;
//   * « Épingler un commentaire » : on clique l'endroit (ou « Au centre de la vue » au clavier) ;
//   * « Voir l'endroit » : change de pièce si besoin et tourne le regard vers l'épingle.
// Sans paramètre `revue` dans l'adresse, rien n'est rendu : la visite publique reste inchangée.
// =============================================================================

import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { MessageSquare, X } from "lucide-react";
import type { Visionneuse } from "../../pages/visite/visionneuse";
import type { Ambiance, PanoramaInteractif, VisiteInteractive } from "../../lib/visiteInteractive/metadonnees";
import { directionDepuisEcran, lienRelecture, modeRevue, type Fil, type ModeRevue } from "../../lib/revue/modele";
import { ID_DEMO } from "../../pages/visite/manifeste";
import { useRevue, type Revue } from "./useRevue";
import PanneauRevue, { type Brouillon } from "./PanneauRevue";
import { depotDemoVisite } from "./demoRevue";
import "./revue.css";

export interface RevueVisiteEtat {
  readonly mode: ModeRevue;
  readonly revue: Revue;
  readonly ouvert: boolean;
  readonly setOuvert: (v: boolean | ((x: boolean) => boolean)) => void;
}

/** À appeler une fois dans VisiteInteractive. `param` : valeur de `?revue=` dans l'adresse. */
export function useRevueVisite(param: string | null, visiteId: string, visite: VisiteInteractive): RevueVisiteEtat {
  // Démonstration (dépôt en mémoire) : visite de démonstration, ou poste local de développement.
  const demoPermise = visiteId === ID_DEMO || (typeof window !== "undefined" && /^(localhost|127\.0\.0\.1)$/.test(window.location.hostname));
  const mode = useMemo(() => modeRevue(param, demoPermise), [param, demoPermise]);
  const depot = useMemo(() => (mode?.type === "demo" ? depotDemoVisite(visite) : null), [mode, visite]);
  const [ouvert, setOuvert] = useState(() => mode !== null);
  const revue = useRevue({ mode, support: "visite360", visiteId, depot }, mode !== null);
  return { mode, revue, ouvert, setOuvert };
}

export function BoutonRevue({ etat }: { etat: RevueVisiteEtat }) {
  if (!etat.mode) return null;
  const ouverts = etat.revue.fils.filter((f) => f.racine.statut === "ouvert").length;
  return (
    <button type="button" className={`vi-bouton ${etat.ouvert ? "actif" : ""}`} aria-pressed={etat.ouvert} onClick={() => etat.setOuvert((x) => !x)}
      title={etat.ouvert ? "Masquer les commentaires" : "Commentaires de revue : épingler une remarque à un endroit précis"}>
      <MessageSquare aria-hidden="true" /><span className="vi-libelle">Commentaires{ouverts ? ` (${ouverts})` : ""}</span>
      {ouverts > 0 && <span className="rv-pastille-compte" aria-hidden="true">{ouverts}</span>}
    </button>
  );
}

export interface CalqueRevueProps {
  readonly etat: RevueVisiteEtat;
  readonly visite: VisiteInteractive;
  readonly visiteId: string;
  readonly visionneuse: RefObject<Visionneuse | null>;
  readonly courant: PanoramaInteractif;
  readonly ambiance: Ambiance;
  readonly aller: (id: string) => Promise<void>;
}

export function CalqueRevue({ etat, visite, visiteId, visionneuse, courant, ambiance, aller }: CalqueRevueProps) {
  const { revue, ouvert, setOuvert, mode } = etat;
  const [epinglage, setEpinglage] = useState(false);
  const [brouillon, setBrouillon] = useState<Brouillon | null>(null);
  const [filActif, setFilActif] = useState<string | null>(null);
  const epingles = useRef(new Map<string, HTMLButtonElement>());
  const titres = useMemo(() => Object.fromEntries(visite.panoramas.map((p) => [p.id, p.titre])), [visite]);
  const ici = useMemo(() => revue.fils.filter((f) => f.racine.ancrage?.type === "panorama" && f.racine.ancrage.panorama === courant.id), [revue.fils, courant.id]);

  // Épingles suivies à chaque image (même principe que les pastilles de la visite).
  useEffect(() => {
    if (!mode || !ouvert) return;
    let id = 0;
    const pas = () => {
      const v = visionneuse.current;
      if (v) {
        for (const [cle, el] of epingles.current) {
          const a = cle === "brouillon" ? brouillon?.ancrage : ici.find((f) => f.racine.id === cle)?.racine.ancrage;
          if (!a || a.type !== "panorama") continue;
          const pr = v.projeter(a.cap_deg, a.inclinaison_deg);
          el.style.transform = `translate(${pr.x.toFixed(1)}px, ${pr.y.toFixed(1)}px)`;
          el.style.visibility = pr.visible ? "visible" : "hidden";
        }
      }
      id = requestAnimationFrame(pas);
    };
    id = requestAnimationFrame(pas);
    return () => cancelAnimationFrame(id);
  }, [mode, ouvert, ici, brouillon, visionneuse]);

  const poser = useCallback((x: number, y: number, l: number, h: number) => {
    const v = visionneuse.current;
    if (!v) return;
    const o = v.orientation;
    const d = directionDepuisEcran(x, y, l, h, o.cap, o.inclinaison, o.champ);
    setBrouillon({ ancrage: { type: "panorama", panorama: courant.id, cap_deg: d.cap_deg, inclinaison_deg: d.inclinaison_deg, ambiance } });
    setEpinglage(false);
    setOuvert(true);
  }, [visionneuse, courant.id, ambiance, setOuvert]);

  const voir = useCallback(async (f: Fil) => {
    const a = f.racine.ancrage;
    if (a?.type !== "panorama") return;
    setFilActif(f.racine.id);
    if (a.panorama !== courant.id) await aller(a.panorama);
    await visionneuse.current?.tourner(a.cap_deg, a.inclinaison_deg, 450);
  }, [aller, courant.id, visionneuse]);

  useEffect(() => {
    if (!epinglage) return;
    const echap = (e: KeyboardEvent) => { if (e.key === "Escape") setEpinglage(false); };
    window.addEventListener("keydown", echap);
    return () => window.removeEventListener("keydown", echap);
  }, [epinglage]);

  if (!mode) return null;
  return (
    <>
      {ouvert && (
        <div className="rv-epingles" aria-label="Commentaires épinglés dans cette vue">
          {ici.map((f) => (
            <button key={f.racine.id} type="button" ref={(el) => { if (el) epingles.current.set(f.racine.id, el); else epingles.current.delete(f.racine.id); }}
              className={`rv-epingle ${f.racine.statut === "traite" ? "rv-epingle-traitee" : ""} ${filActif === f.racine.id ? "actif" : ""}`}
              style={{ visibility: "hidden" }} onClick={() => setFilActif(f.racine.id)}
              aria-label={`Commentaire ${f.numero} : ${f.racine.texte}`}>
              <span aria-hidden="true">{f.numero}</span>
            </button>
          ))}
          {brouillon && (
            <button type="button" ref={(el) => { if (el) epingles.current.set("brouillon", el); else epingles.current.delete("brouillon"); }}
              className="rv-epingle rv-epingle-brouillon" style={{ visibility: "hidden" }} aria-label="Endroit du nouveau commentaire" tabIndex={-1}>
              <span aria-hidden="true">+</span>
            </button>
          )}
        </div>
      )}
      {epinglage && (
        <div className="rv-capture" role="button" tabIndex={0} aria-label="Cliquez à l'endroit à commenter"
          onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); poser(e.clientX - r.left, e.clientY - r.top, r.width, r.height); }}>
          <div className="rv-consigne" onClick={(e) => e.stopPropagation()}>
            <span>Cliquez à l'endroit à commenter</span>
            <button type="button" className="rv-bouton" onClick={(e) => { const r = (e.currentTarget.closest(".rv-capture") as HTMLElement).getBoundingClientRect(); poser(r.width / 2, r.height / 2, r.width, r.height); }}>
              Au centre de la vue
            </button>
            <button type="button" className="rv-icone" onClick={() => setEpinglage(false)} aria-label="Annuler"><X aria-hidden="true" /></button>
          </div>
          <span className="rv-mire" aria-hidden="true" />
        </div>
      )}
      {ouvert && (
        <div className="rv-hote-panneau">
          <PanneauRevue
            revue={revue} titre={visite.titre} titres={titres} lieuCourant={{ cle: courant.id, libelle: courant.titre }}
            brouillon={brouillon} surAnnulerBrouillon={() => setBrouillon(null)}
            surEpingler={() => { setBrouillon(null); setEpinglage((x) => !x); }} libelleEpingler="Épingler un commentaire" enEpinglage={epinglage}
            surAller={(f) => void voir(f)} filActif={filActif} surFilActif={setFilActif} surFermer={() => { setOuvert(false); setEpinglage(false); }}
            lienDePartage={(j) => lienRelecture(typeof window !== "undefined" ? window.location.origin : "https://mimmoza.fr", j, "visite360", visiteId)}
          />
        </div>
      )}
    </>
  );
}
