// src/pages/maquette3d/MaquettePlanPage.tsx
// =============================================================================
// « Visitez votre plan en 3D » : /maquette-3d (choix du plan) et /maquette-3d/:planId (maquette obtenue).
// Le plan (PDF vectoriel ou DXF) est lu SUR L'APPAREIL par le même paquet que le chat (plans-navigateur, Web Worker),
// converti en maquette (src/lib/maquette3d/depuisPlan.ts) puis affiché comme les visites publiées : on tourne autour,
// on change d'étage, on coupe les murs, on meuble avec le catalogue. Rien n'est envoyé ni débité en jetons.
// Un plan trop lourd pour l'appareil, une photo ou un scan : l'utilisateur est renvoyé vers le chat (lecture serveur).
// =============================================================================

import { useCallback, useEffect, useRef, useState, type DragEvent } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, Box, FileUp, Loader2, Upload, X } from "lucide-react";
import { lirePlanDansLeNavigateur } from "../../spaces/copilot/plans-navigateur/lecturePlanNavigateur";
import { maquetteDepuisPlanReconnu, resumeMaquettePlan } from "../../lib/maquette3d/depuisPlan";
import { FORMAT_MAQUETTE, lireMaquette, type Maquette } from "../../lib/maquette3d/modele";
import { CATALOGUE_INTEGRE } from "../../lib/maquette3d/catalogue";
import {
  FORMATS_PLAN_3D, idPlanValide, memoriserPlan, nouvelIdPlan, prendrePlanEnAttente, refusPlan, relirePlan,
} from "../../lib/maquette3d/planLocal";
import { VueMaquette3D } from "../../spaces/visite/VisiteMaquette3D";
import { FICHIER_PROPOSITION } from "../../lib/maquette3d/convergence";
import { relirePropositionMimmoza } from "../../lib/maquette3d/planPropose";
import { chargerMaquetteServeur } from "../../spaces/visite/useSauvegardeMaquette";
import "../../spaces/visite/visiteMaquette3D.css";

type Etat =
  | { readonly type: "choix"; readonly message?: string }
  | { readonly type: "lecture"; readonly fichier: string; readonly part: number; readonly texte: string }
  | { readonly type: "erreur"; readonly message: string; readonly versChat: boolean }
  | { readonly type: "pret"; readonly id: string; readonly maquette: Maquette; readonly constats: readonly string[]; readonly proposition?: boolean };

/** Maquette relue de l'appareil : revalidée comme un fichier publié (rien n'est supposé). */
function revalider(m: Maquette): Maquette | null {
  const lu = lireMaquette({ ...m, format: FORMAT_MAQUETTE, version: 1 });
  return lu.ok ? { ...lu.maquette, source: "plan" } : null;
}

export default function MaquettePlanPage() {
  const { planId } = useParams<{ planId?: string }>();
  // CONVERGENCE-3D-1 : « ?panneau=pro » ouvre « Images & film pro » à l'arrivée (Images / Film / Visite par l'export .glb).
  const [recherche] = useSearchParams();
  const panneauInitial = recherche.get("panneau") === "pro" ? "pro" as const : undefined;
  const navigate = useNavigate();
  const entree = useRef<HTMLInputElement>(null);
  const annulation = useRef<AbortController | null>(null);
  const [etat, setEtat] = useState<Etat>({ type: "choix" });
  const [survol, setSurvol] = useState(false);
  const [constatsOuverts, setConstatsOuverts] = useState(true);

  const lire = useCallback(async (f: File) => {
    const refus = refusPlan(f);
    if (refus) {
      setEtat({ type: "erreur", message: refus, versChat: true });
      return;
    }
    annulation.current?.abort();
    const ctrl = new AbortController();
    annulation.current = ctrl;
    setEtat({ type: "lecture", fichier: f.name, part: 0.01, texte: "Préparation du plan…" });
    const octets = new Uint8Array(await f.arrayBuffer());
    const issue = await lirePlanDansLeNavigateur({
      chemin: `appareil/${f.name.replace(/[^\p{L}\p{N}._ -]/gu, "_")}`,
      octets,
      signal: ctrl.signal,
      surProgression: (part, texte) => setEtat((e) => (e.type === "lecture" ? { ...e, part, texte } : e)),
    });
    if (ctrl.signal.aborted) return;
    if (!issue.ok) {
      if (issue.motif === "annule") return setEtat({ type: "choix" });
      const lourd = issue.motif === "autre-voie" || issue.motif === "delai";
      return setEtat({
        type: "erreur",
        versChat: true,
        message: lourd
          ? "Ce plan est trop lourd pour être lu sur cet appareil. Déposez-le dans le chat : Mimmo le lira avec le service de calcul de Mimmoza."
          : `${issue.message} Vous pouvez le déposer dans le chat : Mimmo le lira avec le service de calcul.`,
      });
    }
    const r = maquetteDepuisPlanReconnu(issue.lecture.plan, f.name);
    if (!r.ok) {
      return setEtat({ type: "erreur", versChat: true, message: `Plan lu, mais impossible d'en faire une maquette : ${r.erreur}. Un plan d'architecte vectoriel (murs dessinés) donne le meilleur résultat.` });
    }
    const id = nouvelIdPlan();
    const constats: string[] = r.statut === "exploitable" ? [...r.constats] : ["Plan lu en partie : certaines pièces ou ouvertures peuvent manquer.", ...r.constats];
    if (!memoriserPlan({ id, fichier: f.name, date: new Date().toISOString(), statut: r.statut, constats, maquette: r.maquette })) {
      constats.push("Maquette non enregistrée sur cet appareil (navigation privée ou place insuffisante) : elle disparaîtra au rechargement.");
    }
    setConstatsOuverts(true);
    setEtat({ type: "pret", id, maquette: r.maquette, constats });
    navigate(`/maquette-3d/${id}`, { replace: true });
  }, [navigate]);

  // Arrivée : plan choisi sur l'accueil, ou maquette déjà lue (rechargement, lien direct sur cet appareil).
  useEffect(() => {
    if (etat.type === "pret" && etat.id === planId) return;
    if (idPlanValide(planId)) {
      const p = relirePlan(planId);
      const m = p ? revalider(p.maquette) : null;
      if (p && m) {
        // MENAGE-2 : la mention « Proposition indicative Mimmoza » est remise (elle était perdue à la relecture).
        const rp = relirePropositionMimmoza(m, { fichierProposition: p.fichier === FICHIER_PROPOSITION });
        setEtat({ type: "pret", id: planId, maquette: rp.maquette, constats: p.constats, ...(rp.proposition ? { proposition: true } : {}) });
        return;
      }
      // Pas sur cet appareil : maquette gardée dans le compte (sauvegarde serveur), sinon choisir de nouveau le plan.
      setEtat({ type: "lecture", fichier: "", part: 0.05, texte: "Recherche de la maquette dans votre compte…" });
      void chargerMaquetteServeur(`plan:${planId}`).then((ms) => {
        // MENAGE-2 : proposition Mimmoza rouverte depuis le compte → présentée comme telle (surtitre et mention), pas « Votre plan ».
        if (ms) { const rp = relirePropositionMimmoza(ms); setEtat({ type: "pret", id: planId, maquette: rp.maquette, constats: [], ...(rp.proposition ? { proposition: true } : {}) }); }
        else setEtat({ type: "choix", message: "Cette maquette n'est pas (ou plus) sur cet appareil : choisissez de nouveau le plan." });
      });
      return;
    }
    const f = prendrePlanEnAttente();
    if (f) void lire(f);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planId]);

  useEffect(() => () => annulation.current?.abort(), []);

  useEffect(() => {
    const precedent = document.title;
    document.title = etat.type === "pret" ? `${etat.maquette.titre} — Maquette 3D · Mimmoza` : "Visitez votre plan en 3D · Mimmoza";
    return () => { document.title = precedent; };
  }, [etat]);

  const choisir = (): void => entree.current?.click();
  const surFichier = (liste: FileList | null): void => {
    const f = liste?.[0];
    if (f) void lire(f);
  };
  const surDepot = (e: DragEvent): void => {
    e.preventDefault();
    setSurvol(false);
    surFichier(e.dataTransfer.files);
  };

  const champ = (
    <input ref={entree} type="file" accept={FORMATS_PLAN_3D} hidden onChange={(e) => { surFichier(e.target.files); e.target.value = ""; }} />
  );

  if (etat.type === "pret") {
    return (
      <>
        {champ}
        <VueMaquette3D
          key={etat.id}
          maquette={etat.maquette}
          catalogue={CATALOGUE_INTEGRE}
          visiteId={etat.id}
          surtitre={etat.proposition ? "Proposition indicative Mimmoza" : "Votre plan en 3D"}
          panneauInitial={panneauInitial}
          actions={
            <>
              <button type="button" className="m3d-bouton" onClick={choisir} title="Visiter un autre plan">
                <Upload aria-hidden="true" /><span className="m3d-libelle">Autre plan</span>
              </button>
              <Link className="m3d-bouton" to="/mimmozia" title="Revenir à Mimmo">
                <ArrowLeft aria-hidden="true" /><span className="m3d-libelle">Mimmo</span>
              </Link>
            </>
          }
        />
        {constatsOuverts && etat.constats.length > 0 && (
          <aside className="m3d-constats" aria-label="Ce qu'il faut savoir sur cette maquette">
            <div className="m3d-constats-tete">
              <strong>{resumeMaquettePlan(etat.maquette)}</strong>
              <button type="button" className="m3d-fermer" onClick={() => setConstatsOuverts(false)} aria-label="Fermer"><X aria-hidden="true" /></button>
            </div>
            <ul>{etat.constats.map((c) => <li key={c}>{c}</li>)}</ul>
          </aside>
        )}
      </>
    );
  }

  return (
    <div className="m3d-racine m3d-depot-page">
      {champ}
      <div
        className={`m3d-depot ${survol ? "survol" : ""}`}
        onDragOver={(e) => { e.preventDefault(); setSurvol(true); }}
        onDragLeave={() => setSurvol(false)}
        onDrop={surDepot}
      >
        <span className="m3d-depot-icone" aria-hidden="true"><Box /></span>
        <h1>Visitez votre plan en 3D</h1>
        {etat.type === "lecture" ? (
          <div className="m3d-progression" role="status" aria-live="polite">
            <p><Loader2 className="m3d-tourne" aria-hidden="true" /> Lecture de « {etat.fichier} »</p>
            <div className="m3d-jauge" aria-hidden="true"><span style={{ width: `${Math.round(etat.part * 100)}%` }} /></div>
            <p className="m3d-aide">{etat.texte}</p>
            <button type="button" className="m3d-bouton" onClick={() => annulation.current?.abort()}>Annuler</button>
          </div>
        ) : (
          <>
            <p>Déposez un plan d'architecte (PDF vectoriel ou DXF) : murs, portes, fenêtres et pièces sont reconnus, puis vous tournez autour de la maquette, changez d'étage et la meublez avec notre catalogue.</p>
            {etat.type === "erreur" && <p className="m3d-erreur" role="alert">{etat.message}</p>}
            {etat.type === "choix" && etat.message && <p className="m3d-erreur" role="status">{etat.message}</p>}
            <div className="m3d-depot-actions">
              <button type="button" className="m3d-bouton m3d-plein" onClick={choisir}><FileUp aria-hidden="true" /> Choisir un plan</button>
              <Link className="m3d-bouton" to="/visite/demo?vue=maquette">Voir un exemple</Link>
              {etat.type === "erreur" && etat.versChat && <Link className="m3d-bouton" to="/mimmozia">Déposer dans le chat</Link>}
            </div>
            <p className="m3d-aide">Ou glissez le fichier ici. Le plan est lu sur votre appareil : il n'est pas envoyé et ne consomme aucun jeton.</p>
          </>
        )}
      </div>
      <Link className="m3d-retour" to="/mimmozia"><ArrowLeft aria-hidden="true" /> Revenir à Mimmo</Link>
    </div>
  );
}
