// src/spaces/revue/PanneauRevue.tsx
// =============================================================================
// VIS-84 — Panneau « Commentaires » commun à la visite 360°, aux images et au film :
// épingler, fils de discussion, réponses, statut ouvert / traité (propriétaire),
// partage d'un lien de relecture (client, architecte) et révocation.
// Un bouton par action ; textes sombres lisibles même sous `.jarvis-dossier * { color: inherit !important }` ;
// boutons actifs : fond #dbeafe, texte #1e3a8a ; plein écran sur téléphone.
// =============================================================================

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Copy, Crosshair, Link2, MapPin, MessageSquare, RotateCcw, Send, Share2, X } from "lucide-react";
import { compter, filtrerFils, libelleAncrage, ROLES_RELECTEUR, type Ancrage, type FiltreStatut, type Fil, type RoleRelecteur } from "../../lib/revue/modele";
import type { Revue } from "./useRevue";
import "./revue.css";

export interface Brouillon {
  readonly ancrage: Ancrage;
}

export interface PanneauRevueProps {
  readonly revue: Revue;
  readonly titre: string;
  readonly titres: Readonly<Record<string, string>>;
  /** Lieu courant (panorama ou vue affichée) : filtre « Cette vue ». */
  readonly lieuCourant?: { readonly cle: string; readonly libelle: string } | null;
  readonly brouillon: Brouillon | null;
  readonly surAnnulerBrouillon: () => void;
  readonly surEpingler: () => void;
  readonly libelleEpingler: string;
  readonly enEpinglage: boolean;
  readonly surAller: (f: Fil) => void;
  readonly filActif: string | null;
  readonly surFilActif: (id: string | null) => void;
  /** Absent : panneau toujours affiché (page de revue des médias), pas de bouton de fermeture. */
  readonly surFermer?: () => void;
  readonly lienDePartage: (jeton: string) => string;
}

const date = (iso: string) => {
  try {
    return new Date(iso).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
};

export default function PanneauRevue(p: PanneauRevueProps) {
  const { revue } = p;
  const [statut, setStatut] = useState<FiltreStatut>("ouvert");
  const [iciSeulement, setIciSeulement] = useState(false);
  const [texte, setTexte] = useState("");
  const [partage, setPartage] = useState(false);
  const zone = useRef<HTMLTextAreaElement>(null);
  const pret = revue.etat.type === "pret";
  const ctx = revue.etat.type === "pret" ? revue.etat.ctx : null;
  const proprietaire = ctx?.role === "proprietaire";

  useEffect(() => { if (p.brouillon) zone.current?.focus(); }, [p.brouillon]);

  const visibles = useMemo(() => {
    const lieu = iciSeulement && p.lieuCourant ? p.lieuCourant.cle : null;
    const f = filtrerFils(revue.fils, statut);
    return lieu ? f.filter((x) => {
      const a = x.racine.ancrage;
      return a?.type === "panorama" ? a.panorama === lieu : a?.type === "image" ? a.vue === lieu : true;
    }) : f;
  }, [revue.fils, statut, iciSeulement, p.lieuCourant]);
  const n = compter(revue.fils);

  const publier = async () => {
    if (!p.brouillon) return;
    if (await revue.publier(p.brouillon.ancrage, texte)) {
      setTexte("");
      p.surAnnulerBrouillon();
      setStatut("ouvert");
    }
  };

  return (
    <aside className="rv-panneau" aria-label="Commentaires de revue">
      <header className="rv-tete">
        <div>
          <span className="rv-surtitre">{proprietaire ? "Revue · propriétaire" : ctx ? `Revue · ${ctx.libelleLien ?? "relecteur"}` : "Revue"}</span>
          <h2>{p.titre}</h2>
          {pret && <p className="rv-compte">{n.ouverts} ouvert{n.ouverts > 1 ? "s" : ""} · {n.traites} traité{n.traites > 1 ? "s" : ""}</p>}
        </div>
        {p.surFermer && <button type="button" className="rv-icone" onClick={p.surFermer} aria-label="Fermer les commentaires"><X aria-hidden="true" /></button>}
      </header>

      {revue.etat.type === "chargement" && <p className="rv-info" role="status">Ouverture de la revue…</p>}
      {revue.etat.type === "erreur" && <p className="rv-alerte" role="alert">{revue.etat.message}</p>}
      {revue.erreur && (
        <p className="rv-alerte" role="alert">
          {revue.erreur}
          <button type="button" className="rv-icone rv-icone-petit" onClick={revue.effacerErreur} aria-label="Fermer le message"><X aria-hidden="true" /></button>
        </p>
      )}

      {pret && (
        <>
          <div className="rv-barre">
            {ctx?.peutCommenter !== false && (
              <button type="button" className={`rv-bouton rv-principal ${p.enEpinglage ? "actif" : ""}`} aria-pressed={p.enEpinglage} onClick={p.surEpingler}>
                <Crosshair aria-hidden="true" /> {p.enEpinglage ? "Cliquez sur l'endroit…" : p.libelleEpingler}
              </button>
            )}
            {revue.peutPartager && (
              <button type="button" className={`rv-bouton ${partage ? "actif" : ""}`} aria-pressed={partage} aria-expanded={partage} onClick={() => setPartage((x) => !x)}>
                <Share2 aria-hidden="true" /> Partager pour relecture
              </button>
            )}
          </div>

          {partage && revue.peutPartager && <BlocPartage revue={revue} lienDePartage={p.lienDePartage} />}

          {p.brouillon && (
            <div className="rv-brouillon">
              <p className="rv-lieu"><MapPin aria-hidden="true" /> {libelleAncrage(p.brouillon.ancrage, p.titres)}</p>
              <label className="rv-champ">
                <span>Votre nom</span>
                <input type="text" value={revue.nom} maxLength={80} onChange={(e) => revue.setNom(e.target.value)} placeholder={proprietaire ? "Promoteur" : "Votre nom"} />
              </label>
              <label className="rv-champ">
                <span>Commentaire</span>
                <textarea ref={zone} value={texte} maxLength={2000} rows={3} onChange={(e) => setTexte(e.target.value)}
                  placeholder="Ex. : changer la faïence, éclaircir le séjour…"
                  onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) void publier(); }} />
              </label>
              <div className="rv-barre">
                <button type="button" className="rv-bouton rv-principal" disabled={revue.occupe || !texte.trim()} onClick={() => void publier()}>
                  <Send aria-hidden="true" /> Publier
                </button>
                <button type="button" className="rv-bouton" onClick={() => { setTexte(""); p.surAnnulerBrouillon(); }}>Annuler</button>
              </div>
            </div>
          )}

          <div className="rv-filtres" role="group" aria-label="Filtrer les commentaires">
            {(["ouvert", "traite", "tous"] as const).map((s) => (
              <button key={s} type="button" className={`rv-puce ${statut === s ? "actif" : ""}`} aria-pressed={statut === s} onClick={() => setStatut(s)}>
                {s === "ouvert" ? `Ouverts (${n.ouverts})` : s === "traite" ? `Traités (${n.traites})` : "Tous"}
              </button>
            ))}
            {p.lieuCourant && (
              <button type="button" className={`rv-puce ${iciSeulement ? "actif" : ""}`} aria-pressed={iciSeulement} onClick={() => setIciSeulement((x) => !x)}
                title={`Seulement : ${p.lieuCourant.libelle}`}>
                Cette vue
              </button>
            )}
          </div>

          <ol className="rv-liste">
            {visibles.length === 0 && (
              <li className="rv-vide">
                <MessageSquare aria-hidden="true" />
                {revue.fils.length === 0 ? "Aucun commentaire pour l'instant. Épinglez le premier à l'endroit concerné." : "Aucun commentaire dans ce filtre."}
              </li>
            )}
            {visibles.map((f) => (
              <FilRevue key={f.racine.id} fil={f} revue={revue} titres={p.titres} proprietaire={proprietaire} actif={p.filActif === f.racine.id}
                surOuvrir={() => p.surFilActif(p.filActif === f.racine.id ? null : f.racine.id)} surAller={() => p.surAller(f)} />
            ))}
          </ol>
        </>
      )}
    </aside>
  );
}

function FilRevue({ fil, revue, titres, proprietaire, actif, surOuvrir, surAller }: {
  fil: Fil; revue: Revue; titres: Readonly<Record<string, string>>; proprietaire: boolean; actif: boolean; surOuvrir: () => void; surAller: () => void;
}) {
  const [reponse, setReponse] = useState("");
  const [edition, setEdition] = useState<string | null>(null);
  const [texteEdition, setTexteEdition] = useState("");
  const r = fil.racine;
  const commentaire = (c: typeof r) => (
    <div className="rv-message" key={c.id}>
      <p className="rv-auteur">
        <strong>{c.auteur}</strong>
        <span className={`rv-role ${c.role === "relecteur" ? "rv-role-relecteur" : ""}`}>{c.role === "relecteur" ? "relecteur" : "promoteur"}</span>
        <span className="rv-date">{date(c.creeLe)}</span>
      </p>
      {edition === c.id ? (
        <div className="rv-edition">
          <textarea value={texteEdition} rows={3} maxLength={2000} onChange={(e) => setTexteEdition(e.target.value)} aria-label="Modifier le commentaire" />
          <div className="rv-barre">
            <button type="button" className="rv-bouton rv-principal" onClick={async () => { if (await revue.modifier(c, texteEdition)) setEdition(null); }}>Enregistrer</button>
            <button type="button" className="rv-bouton" onClick={() => setEdition(null)}>Annuler</button>
          </div>
        </div>
      ) : (
        <p className="rv-texte">{c.texte}</p>
      )}
      {revue.estMoi(c) && edition !== c.id && (
        <button type="button" className="rv-lien" onClick={() => { setEdition(c.id); setTexteEdition(c.texte); }}>Modifier</button>
      )}
    </div>
  );
  return (
    <li className={`rv-fil ${actif ? "rv-fil-actif" : ""} ${r.statut === "traite" ? "rv-fil-traite" : ""}`}>
      <button type="button" className="rv-fil-tete" onClick={surOuvrir} aria-expanded={actif}>
        <span className={`rv-numero ${r.statut === "traite" ? "rv-numero-traite" : ""}`} aria-hidden="true">{r.statut === "traite" ? <Check /> : fil.numero}</span>
        <span className="rv-fil-resume">
          <span className="rv-fil-texte">{r.texte}</span>
          <span className="rv-fil-lieu">{libelleAncrage(r.ancrage, titres)} · {r.auteur}{fil.reponses.length ? ` · ${fil.reponses.length} réponse${fil.reponses.length > 1 ? "s" : ""}` : ""}</span>
        </span>
      </button>
      {actif && (
        <div className="rv-fil-corps">
          {commentaire(r)}
          {fil.reponses.map(commentaire)}
          <div className="rv-barre">
            <button type="button" className="rv-bouton" onClick={surAller}><MapPin aria-hidden="true" /> Voir l'endroit</button>
            {proprietaire && (
              <button type="button" className={`rv-bouton ${r.statut === "traite" ? "actif" : ""}`} aria-pressed={r.statut === "traite"} onClick={() => void revue.basculerStatut(fil)}>
                {r.statut === "traite" ? <><RotateCcw aria-hidden="true" /> Rouvrir</> : <><Check aria-hidden="true" /> Marquer traité</>}
              </button>
            )}
          </div>
          <div className="rv-reponse">
            <textarea value={reponse} rows={2} maxLength={2000} onChange={(e) => setReponse(e.target.value)} placeholder="Répondre…" aria-label="Répondre dans ce fil" />
            <button type="button" className="rv-bouton rv-principal" disabled={revue.occupe || !reponse.trim()}
              onClick={async () => { if (await revue.repondre(fil, reponse)) setReponse(""); }}>
              <Send aria-hidden="true" /> Répondre
            </button>
          </div>
        </div>
      )}
    </li>
  );
}

function BlocPartage({ revue, lienDePartage }: { revue: Revue; lienDePartage: (jeton: string) => string }) {
  const [role, setRole] = useState<RoleRelecteur>("client");
  const [libelle, setLibelle] = useState("Client");
  const [jours, setJours] = useState(30);
  const [cree, setCree] = useState<{ url: string; expireLe: string } | null>(null);
  const [copie, setCopie] = useState(false);
  return (
    <div className="rv-partage">
      <p className="rv-info">Le relecteur ouvre le lien sans compte Mimmoza. Il voit et commente CE livrable seulement ; vous seul changez les statuts.</p>
      <div className="rv-filtres" role="group" aria-label="Relecteur">
        {ROLES_RELECTEUR.map((r) => (
          <button key={r.id} type="button" className={`rv-puce ${role === r.id ? "actif" : ""}`} aria-pressed={role === r.id}
            onClick={() => { setRole(r.id); setLibelle(r.id === "autre" ? "" : r.libelle); }}>{r.libelle}</button>
        ))}
      </div>
      <label className="rv-champ">
        <span>Nom affiché du relecteur</span>
        <input type="text" value={libelle} maxLength={80} onChange={(e) => setLibelle(e.target.value)} placeholder="Ex. : M. et Mme Durand" />
      </label>
      <div className="rv-filtres" role="group" aria-label="Durée du lien">
        {[7, 30, 90].map((j) => (
          <button key={j} type="button" className={`rv-puce ${jours === j ? "actif" : ""}`} aria-pressed={jours === j} onClick={() => setJours(j)}>{j} jours</button>
        ))}
      </div>
      <button type="button" className="rv-bouton rv-principal" disabled={!libelle.trim()} onClick={async () => {
        const r = await revue.creerLien(libelle.trim(), role, jours);
        if (r) { setCree({ url: lienDePartage(r.jeton), expireLe: r.expireLe }); setCopie(false); }
      }}>
        <Link2 aria-hidden="true" /> Créer le lien
      </button>
      {cree && (
        <div className="rv-lien-cree">
          <input type="text" readOnly value={cree.url} aria-label="Lien de relecture" onFocus={(e) => e.currentTarget.select()} />
          <button type="button" className={`rv-bouton ${copie ? "actif" : ""}`} onClick={async () => {
            try { await navigator.clipboard.writeText(cree.url); setCopie(true); } catch { setCopie(false); }
          }}>
            {copie ? <><Check aria-hidden="true" /> Copié</> : <><Copy aria-hidden="true" /> Copier</>}
          </button>
          <p className="rv-info">Ce lien ne sera plus affiché : copiez-le maintenant. Valable jusqu'au {date(cree.expireLe)}.</p>
        </div>
      )}
      {revue.liens.length > 0 && (
        <ul className="rv-liens">
          {revue.liens.map((l) => {
            const actif = !l.revoqueLe && new Date(l.expireLe).getTime() > Date.now();
            return (
              <li key={l.id}>
                <span><strong>{l.libelle}</strong> · {actif ? `jusqu'au ${date(l.expireLe)}` : l.revoqueLe ? "révoqué" : "expiré"}</span>
                {actif && <button type="button" className="rv-bouton rv-petit" onClick={() => void revue.revoquer(l)}>Révoquer</button>}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
