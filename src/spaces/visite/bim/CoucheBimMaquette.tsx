// src/spaces/visite/bim/CoucheBimMaquette.tsx — MAQUETTE-BIM-1 (11/12/2026), MAQUETTE-BIM-2 (11/12/2026 : part de l'objet seul),
// MAQUETTE-BIM-3 (11/12/2026 : bouton fidèle à l'état réel en pause ; panneau placé à droite du sélecteur d'étage)
// =============================================================================
// Couche « BIM » de la maquette 3D, en un seul composant à poser dans la barre de commandes de VueMaquette3D :
//   · bouton bascule « Maquette / BIM » ;
//   · en vue BIM : objets recolorés par lot, légende des lots avec leurs montants, total HT et mention
//     « Estimation — à valider par un professionnel », lot cliqué = ses objets mis en évidence ;
//   · clic sur un objet : fiche (lot, ligne, quantité, prix unitaire, montant, source) ;
//   · « Voir la DPGF complète » : TableauDpgf de l'Espace 3D, réutilisé sans modification (lecture seule ici).
// Le panneau est rendu (portail) dans le conteneur `.m3d-racine` le plus proche du bouton.
// =============================================================================

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type Ref } from "react";
import { createPortal } from "react-dom";
import { Calculator, FileSpreadsheet, X } from "lucide-react";
import { TableauDpgf } from "../../copilot/studio3d/bim/TableauDpgf";
import { dpgfEnCsv, MIME_CSV } from "../../../lib/bim/dpgfCsv";
import type { Unite } from "../../../lib/bim/contratChiffrage";
import { affichageVueBim, gaucheDuPanneauBim, LIBELLES_SOURCE_MONTANT, type LigneBim, type LotBim } from "../../../lib/maquette3d-bim";
import { useVueBim, type FicheBim, type OptionsVueBim, type PartFiche, type VueBim } from "./useVueBim";
import "../../copilot/studio3d/bim/Bim.css";
import "./coucheBimMaquette.css";

export interface CoucheBimMaquetteProps extends OptionsVueBim {
  /** Où rendre le panneau (défaut : le `.m3d-racine` qui contient le bouton, sinon document.body). */
  readonly conteneur?: HTMLElement | null;
}

const EUR0 = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const EUR2 = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const NB = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });
const UNITES: Readonly<Record<Unite, string>> = { U: "u", ml: "ml", m2: "m²", m3: "m³", kg: "kg", ens: "ens.", forfait: "forfait" };
export const euros = (v: number | null): string => (v === null ? "non chiffré" : EUR0.format(v));
const quantite = (q: number | null, u: Unite | null): string => (q === null ? "quantité non mesurée" : `${NB.format(q)} ${u ? UNITES[u] : ""}`.trim());

/** Composant unique : bouton « Maquette / BIM » + panneau de la vue BIM. */
export function CoucheBimMaquette({ conteneur = null, ...options }: CoucheBimMaquetteProps) {
  const vue = useVueBim(options);
  const bouton = useRef<HTMLButtonElement>(null);
  // Case « Avec meubles » (11/12/2026) : en vue BIM, le mobilier peut être masqué ; il revient toujours en sortant du BIM.
  const [avecMeubles, setAvecMeubles] = useState(true);
  const bimVisible = vue.actif && !options.inactif;
  useEffect(() => {
    const v = options.visionneuse?.current as { setMeublesMasques?: (m: boolean) => void } | null | undefined;
    v?.setMeublesMasques?.(bimVisible && !avecMeubles);
  }, [bimVisible, avecMeubles, options.visionneuse]);
  const [cible, setCible] = useState<HTMLElement | null>(conteneur);
  useEffect(() => {
    setCible(conteneur ?? (bouton.current?.closest(".m3d-racine") as HTMLElement | null) ?? (typeof document !== "undefined" ? document.body : null));
  }, [conteneur]);
  const gauche = useGaucheDuPanneau(bimVisible ? cible : null);
  return (
    <>
      <BoutonBim vue={vue} refBouton={bouton} inactif={!!options.inactif} />
      {bimVisible && cible && createPortal(<PanneauBim vue={vue} avecMeubles={avecMeubles} onAvecMeubles={setAvecMeubles} gauche={gauche} />, cible)}
      {bimVisible && vue.dpgfOuverte && vue.dpgf && cible && createPortal(<DialogueDpgf vue={vue} />, cible)}
    </>
  );
}

/**
 * MAQUETTE-BIM-3 : bord gauche du panneau (px), mesuré sur le sélecteur d'étage `.m3d-niveaux` du conteneur, tenu à jour
 * quand l'écran ou le sélecteur changent de taille. null tant que rien n'est mesuré (le CSS garde alors son repli).
 */
function useGaucheDuPanneau(cible: HTMLElement | null): number | null {
  const [gauche, setGauche] = useState<number | null>(null);
  useLayoutEffect(() => {
    if (!cible || typeof window === "undefined") return;
    const mesurer = (): void => {
      const n = cible.querySelector<HTMLElement>(".m3d-niveaux");
      setGauche(gaucheDuPanneauBim(n ? n.getBoundingClientRect() : null, cible.getBoundingClientRect()));
    };
    mesurer();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(mesurer);
    ro?.observe(cible);
    const n = cible.querySelector<HTMLElement>(".m3d-niveaux");
    if (n) ro?.observe(n);
    window.addEventListener("resize", mesurer);
    return () => { ro?.disconnect(); window.removeEventListener("resize", mesurer); };
  }, [cible]);
  return gauche;
}

export function BoutonBim({ vue, refBouton, inactif = false }: { vue: VueBim; refBouton?: Ref<HTMLButtonElement>; inactif?: boolean }) {
  // MAQUETTE-BIM-3 : le bouton suit l'état VISIBLE (pause = vraies matières → « Maquette » mis en avant, désactivé).
  const a = affichageVueBim(vue.actif, inactif);
  return (
    <button
      ref={refBouton}
      type="button"
      className={`m3d-bouton bim3d-bascule bim3d-etat-${a.etat}`}
      aria-pressed={a.appuye}
      disabled={a.desactive}
      data-etat-bim={a.etat}
      onClick={vue.basculer}
      title={a.titre}
    >
      <Calculator aria-hidden="true" />
      <span className="m3d-libelle">
        <span className={a.misEnAvant === "Maquette" ? "bim3d-actif" : ""}>Maquette</span> / <span className={a.misEnAvant === "BIM" ? "bim3d-actif" : ""}>BIM</span>
      </span>
    </button>
  );
}

export function PanneauBim({ vue, avecMeubles, onAvecMeubles, gauche = null }: { vue: VueBim; avecMeubles?: boolean; onAvecMeubles?: (v: boolean) => void; gauche?: number | null }) {
  const c = vue.chiffrage;
  const nonChiffrees = c.lots.reduce((s, l) => s + l.lignesNonChiffrees, 0);
  // MAQUETTE-BIM-3 : à droite du sélecteur d'étage, jamais dessus (variable lue par coucheBimMaquette.css).
  const style = gauche === null ? undefined : ({ "--bim3d-gauche": `${gauche}px` } as CSSProperties);
  return (
    <aside className="bim3d-panneau" aria-label="Vue BIM : lots de travaux et chiffrage" style={style}>
      <div className="bim3d-tete">
        <h2>Vue BIM · chiffrage</h2>
        <button type="button" className="bim3d-fermer" onClick={() => vue.activer(false)} aria-label="Revenir à la maquette"><X aria-hidden="true" /></button>
      </div>
      {onAvecMeubles && (
        <label className="bim3d-case">
          <input type="checkbox" checked={avecMeubles ?? true} onChange={(e) => onAvecMeubles(e.target.checked)} />
          Avec meubles
        </label>
      )}
      {!vue.disponible && <p className="bim3d-alerte">La scène 3D n’est pas accessible : la légende et les montants restent valables, la recoloration est indisponible.</p>}
      <div className="bim3d-total">
        <span className="bim3d-total-libelle">Total HT{c.complet ? "" : " (partiel)"}</span>
        <strong>{EUR0.format(c.totalHT)}</strong>
        <span className="bim3d-mention">{c.mention}</span>
        {!c.complet && <span className="bim3d-partiel">{nonChiffrees} ligne(s) non chiffrée(s), non comprises dans le total.</span>}
      </div>
      {vue.fiche ? <FicheObjet fiche={vue.fiche} onFermer={vue.fermerFiche} /> : <p className="bim3d-aide">Cliquez un objet de la maquette pour voir sa ligne de DPGF ; cliquez un lot pour mettre ses objets en évidence.</p>}
      <ul className="bim3d-legende" aria-label="Lots de travaux">
        {c.lots.map((l) => <LigneLot key={l.code} lot={l} choisi={vue.lotSelectionne === l.code} onChoisir={() => vue.choisirLot(l.code)} />)}
      </ul>
      <button type="button" className="bim3d-lien" onClick={() => vue.ouvrirDpgf(true)}>
        <FileSpreadsheet aria-hidden="true" /> Voir la DPGF complète
      </button>
      <details className="bim3d-sources">
        <summary>Sources et hypothèses</summary>
        <ul>{[...c.sources, ...c.avertissements, ...c.hypotheses].map((t, i) => <li key={i}>{t}</li>)}</ul>
        {vue.quantitatif.nonQuantifie.length > 0 && (
          <>
            <p>Non compté (absent de la maquette) :</p>
            <ul>{vue.quantitatif.nonQuantifie.map((n, i) => <li key={i}>Lot {n.lot} — {n.objet} : {n.raison}</li>)}</ul>
          </>
        )}
      </details>
    </aside>
  );
}

function LigneLot({ lot, choisi, onChoisir }: { lot: LotBim; choisi: boolean; onChoisir: () => void }) {
  return (
    <li>
      <button type="button" aria-pressed={choisi} onClick={onChoisir} disabled={lot.sansObjet} title={lot.sansObjet ? "Aucun objet de la maquette ne porte ce lot (équipement compté par logement)" : "Mettre ses objets en évidence"}>
        <span className="bim3d-pastille" style={{ background: lot.couleur }} aria-hidden="true" />
        <span className="bim3d-lot">
          <span className="bim3d-lot-nom">{lot.code} · {lot.libelle}</span>
          <span className={`bim3d-source bim3d-source-${lot.source}`}>
            {LIBELLES_SOURCE_MONTANT[lot.source]}{lot.lignesNonChiffrees > 0 && lot.montantHT !== null ? ` · ${lot.lignesNonChiffrees} ligne(s) non chiffrée(s)` : ""}{lot.sansObjet ? " · sans objet 3D" : ""}
          </span>
        </span>
        <span className="bim3d-montant">{euros(lot.montantHT)}</span>
      </button>
    </li>
  );
}

function FicheObjet({ fiche, onFermer }: { fiche: FicheBim; onFermer: () => void }) {
  const [principale, ...autres] = fiche.lignes;
  const [partPrincipale, ...partsAutres] = fiche.parts;
  return (
    <section className="bim3d-fiche" aria-label="Fiche de l’objet choisi">
      <div className="bim3d-tete">
        <h3>{fiche.titre}</h3>
        <button type="button" className="bim3d-fermer" onClick={onFermer} aria-label="Fermer la fiche"><X aria-hidden="true" /></button>
      </div>
      {fiche.message && <p>{fiche.message}</p>}
      {fiche.lot && (
        <p className="bim3d-fiche-lot"><span className="bim3d-pastille" style={{ background: fiche.lot.couleur }} aria-hidden="true" /> Lot {fiche.lot.code} · {fiche.lot.libelle}</p>
      )}
      {principale && <DetailLigne ligne={principale} part={partPrincipale ?? null} />}
      {autres.length > 0 && (
        <details>
          <summary>Autres lignes de cet objet ({autres.length})</summary>
          <ul className="bim3d-autres">
            {autres.map((l, i) => {
              const p = partsAutres[i] ?? null;
              return (
                <li key={l.id}>
                  <b>Lot {l.lot}</b> · {l.designation} — {p && !p.ligneEntiere ? <>cet élément {quantite(p.quantite, l.unite)} · {p.montantHT === null ? "non chiffré" : EUR2.format(p.montantHT)} ; ligne </> : null}{euros(l.montantHT)}
                </li>
              );
            })}
          </ul>
        </details>
      )}
    </section>
  );
}

function DetailLigne({ ligne: l, part }: { ligne: LigneBim; part?: PartFiche | null }) {
  return (
    <dl className="bim3d-detail">
      {part !== undefined && (
        <>
          <dt>Cet élément</dt>
          <dd>
            {part ? (
              <>
                {part.libelle} : <strong>{quantite(part.quantite, l.unite)}</strong>
                {" · "}<strong>{part.montantHT === null ? "non chiffré" : `${EUR2.format(part.montantHT)} HT`}</strong>
                {part.ligneEntiere && <span className="bim3d-gris"> (toute la ligne)</span>}
              </>
            ) : <span className="bim3d-gris">non isolable : l’objet est compris dans la ligne ci-dessous</span>}
          </dd>
        </>
      )}
      <dt>Ligne</dt><dd>{l.designation}</dd>
      <dt>Quantité (ligne)</dt>
      <dd>
        {quantite(l.quantite, l.unite)}
        {l.sourceQuantite && <span className="bim3d-gris"> · {l.sourceQuantite === "mesure" ? "mesurée sur la maquette" : l.sourceQuantite === "estime" ? "estimée (règle dite)" : "saisie"}</span>}
        {l.quantiteMaquette !== null && <span className="bim3d-gris"> · maquette : {quantite(l.quantiteMaquette, l.unite)}</span>}
      </dd>
      <dt>Prix unitaire</dt><dd>{l.prixUnitaireHT === null ? "—" : `${EUR2.format(l.prixUnitaireHT)} HT / ${l.unite ? UNITES[l.unite] : "u"}`}</dd>
      <dt>Montant (ligne)</dt><dd><strong>{l.montantHT === null ? "non chiffré" : `${EUR2.format(l.montantHT)} HT`}</strong></dd>
      <dt>Source</dt><dd>{l.motif ? `${l.sourcePrix} — ${l.motif}` : l.sourcePrix}</dd>
      {l.regle && (<><dt>Règle</dt><dd>{l.regle}</dd></>)}
      {l.hypotheses.length > 0 && (<><dt>Hypothèses</dt><dd>{l.hypotheses.join(" ; ")}</dd></>)}
    </dl>
  );
}

function DialogueDpgf({ vue }: { vue: VueBim }) {
  const fermer = () => vue.ouvrirDpgf(false);
  useEffect(() => {
    const t = (e: KeyboardEvent) => { if (e.key === "Escape") fermer(); };
    window.addEventListener("keydown", t);
    return () => window.removeEventListener("keydown", t);
  });
  if (!vue.dpgf) return null;
  const d = vue.dpgf;
  const telecharger = () => {
    const url = URL.createObjectURL(new Blob([dpgfEnCsv(d)], { type: MIME_CSV }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `dpgf-maquette-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };
  return (
    <div className="bim3d-voile" role="dialog" aria-modal="true" aria-label="DPGF complète de la maquette" onClick={(e) => { if (e.target === e.currentTarget) fermer(); }}>
      <div className="bim3d-dialogue">
        <div className="bim3d-tete">
          <h2>DPGF de la maquette · {vue.chiffrage.mention.toLowerCase()}</h2>
          <button type="button" className="bim3d-fermer" onClick={fermer} aria-label="Fermer la DPGF"><X aria-hidden="true" /></button>
        </div>
        <div className="mzbim bim3d-dpgf">
          <TableauDpgf
            dpgf={d}
            saisies={{}}
            onSaisir={() => "Saisie des prix : depuis l’écran « BIM & coût des travaux » de l’Espace 3D (la vue BIM de la maquette est en lecture)."}
            onTelecharger={telecharger}
          />
        </div>
      </div>
    </div>
  );
}
