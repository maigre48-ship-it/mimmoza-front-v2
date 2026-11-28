// src/spaces/revue/RevueMedia.tsx
// =============================================================================
// VIS-84 — Revue des IMAGES et du FILM livrés :
//   * images : choisir la vue, « Épingler un commentaire », cliquer le point de l'image ;
//   * film   : « Épingler à 0:12 » (instant courant, film mis en pause), point de l'image facultatif ;
//              repères numérotés sur la frise ; « Voir l'endroit » remet le film à l'instant.
// Même panneau que la visite (fils, statut, partage). Utilisable par le propriétaire (Dossier 3D)
// comme par le relecteur (page /revue/<jeton>).
// =============================================================================

import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { formatTemps, lienRelecture, type Fil, type MediaRevue, type Support } from "../../lib/revue/modele";
import type { Revue } from "./useRevue";
import PanneauRevue, { type Brouillon } from "./PanneauRevue";
import "./revue.css";

export type MediaAffiche = MediaRevue & { readonly url: string; readonly urlPoster: string | null };

export interface RevueMediaProps {
  readonly revue: Revue;
  readonly support: Extract<Support, "image" | "film">;
  readonly titre: string;
  readonly medias: readonly MediaAffiche[];
  readonly mention?: string;
}

export default function RevueMedia({ revue, support, titre, medias, mention }: RevueMediaProps) {
  const [vue, setVue] = useState(medias[0]?.cle ?? "");
  const [epinglage, setEpinglage] = useState(false);
  const [brouillon, setBrouillon] = useState<Brouillon | null>(null);
  const [filActif, setFilActif] = useState<string | null>(null);
  const [temps, setTemps] = useState(0);
  const [duree, setDuree] = useState(0);
  const video = useRef<HTMLVideoElement>(null);
  const media = medias.find((m) => m.cle === vue) ?? medias[0];
  const titres = useMemo(() => Object.fromEntries(medias.map((m) => [m.cle, m.libelle])), [medias]);
  const ici = useMemo(() => revue.fils.filter((f) => {
    const a = f.racine.ancrage;
    return support === "film" ? a?.type === "film" : a?.type === "image" && a.vue === media?.cle;
  }), [revue.fils, support, media]);

  useEffect(() => {
    if (!epinglage) return;
    const echap = (e: KeyboardEvent) => { if (e.key === "Escape") setEpinglage(false); };
    window.addEventListener("keydown", echap);
    return () => window.removeEventListener("keydown", echap);
  }, [epinglage]);

  if (!media) return <div className="rv-ecran"><p>Aucun fichier à relire pour ce livrable.</p></div>;

  const point = (e: MouseEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) };
  };

  const surClicCadre = (e: MouseEvent<HTMLDivElement>) => {
    if (!epinglage) return;
    const { x, y } = point(e);
    if (support === "image") setBrouillon({ ancrage: { type: "image", vue: media.cle, x, y } });
    else setBrouillon({ ancrage: { type: "film", temps_s: video.current?.currentTime ?? 0, x, y } });
    setEpinglage(false);
  };

  const epinglerInstant = () => {
    const v = video.current;
    v?.pause();
    setBrouillon({ ancrage: { type: "film", temps_s: v?.currentTime ?? 0 } });
    setEpinglage(false);
  };

  const voir = (f: Fil) => {
    const a = f.racine.ancrage;
    setFilActif(f.racine.id);
    if (a?.type === "image") setVue(a.vue);
    if (a?.type === "film" && video.current) {
      video.current.currentTime = a.temps_s;
      video.current.pause();
    }
  };

  // Film : seules les épingles proches de l'instant courant (±1,5 s) restent posées sur l'image.
  const surImage = support === "film"
    ? ici.filter((f) => f.racine.ancrage?.type === "film" && f.racine.ancrage.x !== undefined && Math.abs(f.racine.ancrage.temps_s - temps) < 1.5)
    : ici;

  const xy = (f: Fil): { x: number; y: number } | null => {
    const a = f.racine.ancrage;
    if (a?.type === "image") return { x: a.x, y: a.y };
    if (a?.type === "film" && a.x !== undefined && a.y !== undefined) return { x: a.x, y: a.y };
    return null;
  };
  const brouillonXY = brouillon && (brouillon.ancrage.type === "image" || (brouillon.ancrage.type === "film" && brouillon.ancrage.x !== undefined))
    ? { x: (brouillon.ancrage as { x: number }).x, y: (brouillon.ancrage as { y: number }).y } : null;

  return (
    <div className="rv-media">
      <div className="rv-media-scene">
        <h1 className="rv-media-titre">{titre}</h1>
        {support === "image" && medias.length > 1 && (
          <div className="rv-vues" role="group" aria-label="Vues livrées">
            {medias.map((m) => (
              <button key={m.cle} type="button" className={`rv-puce ${m.cle === media.cle ? "actif" : ""}`} aria-pressed={m.cle === media.cle} onClick={() => setVue(m.cle)}>
                {m.libelle}
              </button>
            ))}
          </div>
        )}
        <div className={`rv-media-cadre ${epinglage ? "rv-en-epinglage" : ""}`} onClick={surClicCadre}>
          {support === "image" ? (
            <img src={media.url} alt={`Vue : ${media.libelle}`} draggable={false} />
          ) : (
            <video ref={video} src={media.url} poster={media.urlPoster ?? undefined} controls={!epinglage} playsInline preload="metadata"
              onTimeUpdate={(e) => setTemps(e.currentTarget.currentTime)} onLoadedMetadata={(e) => setDuree(e.currentTarget.duration || 0)} />
          )}
          {surImage.map((f) => {
            const p = xy(f);
            if (!p) return null;
            return (
              <button key={f.racine.id} type="button" className={`rv-epingle ${f.racine.statut === "traite" ? "rv-epingle-traitee" : ""} ${filActif === f.racine.id ? "actif" : ""}`}
                style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }} onClick={(e) => { e.stopPropagation(); setFilActif(f.racine.id); }}
                aria-label={`Commentaire ${f.numero} : ${f.racine.texte}`}>
                <span aria-hidden="true">{f.numero}</span>
              </button>
            );
          })}
          {brouillonXY && (
            <span className="rv-epingle rv-epingle-brouillon" style={{ left: `${brouillonXY.x * 100}%`, top: `${brouillonXY.y * 100}%` }} aria-hidden="true"><span>+</span></span>
          )}
        </div>
        {support === "film" && (
          <>
            <div className="rv-chrono" aria-label="Commentaires sur la frise du film">
              {duree > 0 && <span className="rv-chrono-curseur" style={{ left: `${(temps / duree) * 100}%` }} />}
              {duree > 0 && ici.map((f) => f.racine.ancrage?.type === "film" && (
                <button key={f.racine.id} type="button" className={`rv-chrono-repere ${f.racine.statut === "traite" ? "rv-epingle-traitee" : ""}`}
                  style={{ left: `${Math.min(100, (f.racine.ancrage.temps_s / duree) * 100)}%` }} onClick={() => voir(f)}
                  aria-label={`Commentaire ${f.numero} à ${formatTemps(f.racine.ancrage.temps_s)}`}>{f.numero}</button>
              ))}
            </div>
            <div className="rv-barre">
              <button type="button" className={`rv-bouton ${epinglage ? "actif" : ""}`} aria-pressed={epinglage} onClick={() => { video.current?.pause(); setEpinglage((x) => !x); }}>
                {epinglage ? "Cliquez un point de l'image…" : "Épingler un point de l'image"}
              </button>
            </div>
          </>
        )}
        {mention && <p className="rv-media-mention">{mention}</p>}
      </div>
      <PanneauRevue
        revue={revue} titre={support === "film" ? "Commentaires du film" : "Commentaires des images"} titres={titres}
        lieuCourant={support === "image" ? { cle: media.cle, libelle: media.libelle } : null}
        brouillon={brouillon} surAnnulerBrouillon={() => setBrouillon(null)}
        surEpingler={() => { setBrouillon(null); if (support === "film") epinglerInstant(); else setEpinglage((x) => !x); }}
        libelleEpingler={support === "film" ? `Épingler à ${formatTemps(temps)}` : "Épingler un commentaire"} enEpinglage={epinglage}
        surAller={voir} filActif={filActif} surFilActif={setFilActif}
        lienDePartage={(j) => lienRelecture(typeof window !== "undefined" ? window.location.origin : "https://mimmoza.fr", j, support, null)}
      />
    </div>
  );
}
