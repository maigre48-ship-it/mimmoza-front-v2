// src/spaces/visite/PanneauExterieur.tsx
// =============================================================================
// Panneau « Extérieur » de la maquette 3D, en quatre onglets :
//   Façades     : revêtement de tout le bâtiment ou d'une façade (nord, sud, est, ouest), soubassement ;
//   Menuiseries : couleur des châssis, volets (battants, roulants) et leur couleur, garde-corps ;
//   Toiture     : aucune, plate, 2 pans, 4 pans ; tuiles, ardoise, zinc ; pente ; sens du faîtage ; parties basses des
//                 étages en retrait (automatique, toit-terrasse, appentis — VISITE-NUIT-1) ;
//   Jardin      : terrain (pelouse, gravier, dallage), taille, « Aménager le jardin ».
// La maquette est reconstruite à chaque changement (VisionneuseMaquette.setExterieur).
// =============================================================================

import { lazy, Suspense, useState, type CSSProperties } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Copy, Crosshair, Hand, House, Loader2, RotateCcw, RotateCw, Trash2, Trees, Undo2, X } from "lucide-react";
import { ELEMENTS_JARDIN, INCLURE_DEFAUT, type ElementJardin } from "../../lib/maquette3d/jardinAuto";
import { CATALOGUE_ARCHITECTURE } from "../../lib/maquette3d/catalogue";
import type { ReglageParcelle } from "../../lib/maquette3d/parcelle";
import {
  COULEURS_VOLETS, COUVERTURES, FACADES, LIBELLE_ORIENTATION, MENUISERIES, ORIENTATIONS, facadeDe, facadeParId,
  type FinitionFacade, type Orientation, type PartiesBasses, type ReglagesExterieur,
} from "../../lib/maquette3d/exterieur";

const ChoixParcelle = lazy(() => import("./ChoixParcelle"));

export interface PanneauExterieurProps {
  readonly reglages: ReglagesExterieur;
  readonly onChange: (r: ReglagesExterieur, message?: string) => void;
  /** Parcelle utilisable pour le jardin (maquette du Studio ou sélection Promoteur › Foncier), placée par défaut. */
  readonly parcelleDisponible: ReglageParcelle | null;
  /** Part du rez-de-chaussée hors de la parcelle (0 = tout dedans). */
  readonly horsParcelle: number;
  readonly onAjouterBalcons: () => void;
  readonly onAjouterElement: (idArticle: string) => void;
  /** Parcelle choisie par son adresse ou sur la carte cadastrale (GeoJSON en degrés). */
  readonly onChoisirParcelle: (geo: unknown, libelle: string) => void;
  /** Élément sélectionné sur la maquette (à déplacer au doigt, pivoter, dupliquer, supprimer). */
  readonly selection: { readonly nom: string } | null;
  readonly onAgir: (action: "pivoter" | "pivoter-fin" | "supprimer" | "dupliquer") => void;
  readonly onAmenagerJardinAvec: (inclure: Readonly<Record<ElementJardin, boolean>>) => void;
  /** Annuler la dernière modification des éléments posés (absent : rien à annuler). */
  readonly onAnnuler?: () => void;
  /** Flèches / rotation de la parcelle : la visite replace le jardin après un court délai. */
  readonly onDeplacerParcelle?: (p: ReglageParcelle) => void;
  /** Pose automatique de la maison sur la parcelle (recul aux limites, porte côté limite longue, jardin côté séjour). */
  readonly onPoserSurParcelle?: (p: ReglageParcelle) => void;
  readonly onOrigine: () => void;
  readonly onFermer: () => void;
  /**
   * Parties basses des étages en retrait (etatPartiesBasses) : le choix « Parties basses » ne s'affiche que s'il y en a
   * (VISITE-NUIT-1). Absent : aucune.
   */
  readonly partiesBasses?: { readonly presentes: number; readonly appentis: number; readonly refusees: number };
  /** Réglage enregistré comme une étape d'historique (« Annuler » / « Rétablir ») ; absent : comme onChange. */
  readonly onChangeAnnulable?: (r: ReglagesExterieur, message?: string) => void;
}

const LIBELLE_PARTIES_BASSES: Record<PartiesBasses, string> = { auto: "automatique", terrasse: "toit-terrasse", appentis: "appentis" };

type Onglet = "facades" | "menuiseries" | "toiture" | "jardin";
const ONGLETS: readonly [Onglet, string][] = [["facades", "Façades"], ["menuiseries", "Menuiseries"], ["toiture", "Toiture"], ["jardin", "Jardin"]];

function apercuFacade(f: FinitionFacade): CSSProperties {
  const fond = f.dessin === "brique" ? "#a9553b" : f.dessin === "pierre" ? "#cbbfab" : f.teinte;
  return {
    backgroundColor: fond,
    ...(f.dessin === "bardage" ? { backgroundImage: "repeating-linear-gradient(90deg, rgba(0,0,0,.28) 0 1px, transparent 1px 6px)" } : {}),
  };
}

const AJOUTS_JARDIN: readonly [string, string][] = [
  ["piscine", "Piscine"], ["garage", "Garage"], ["voiture", "Voiture"], ["voiture-citadine", "Citadine"],
  ["portique", "Portique de jeux"], ["portail", "Portail"], ["portillon", "Portillon"], ["arbre", "Arbre"],
];

const SOUBASSEMENTS = ["pierre-claire", "brique-rouge", "enduit-anthracite", "beton-banche"];

function Teinte({ nom, actif, style, onClick, disabled }: { nom: string; actif: boolean; style: CSSProperties; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" className="m3d-teinte" aria-pressed={actif} onClick={onClick} title={nom} disabled={disabled}>
      <span className="m3d-teinte-apercu" style={style} aria-hidden="true" />
      <span className="m3d-teinte-nom">{nom}</span>
    </button>
  );
}

function Puces<T extends string>({ valeurs, valeur, onChange, libelle, disabled }: { valeurs: readonly [T, string][]; valeur: T; onChange: (v: T) => void; libelle: string; disabled?: boolean }) {
  return (
    <div className="m3d-categories" role="group" aria-label={libelle}>
      {valeurs.map(([v, nom]) => (
        <button key={v} type="button" className="m3d-puce" aria-pressed={valeur === v} onClick={() => onChange(v)} disabled={disabled}>{nom}</button>
      ))}
    </div>
  );
}

export default function PanneauExterieur({
  reglages: r, onChange, onOrigine, onFermer, parcelleDisponible, horsParcelle, onAjouterBalcons, onAjouterElement, onDeplacerParcelle, onPoserSurParcelle,
  onChoisirParcelle, selection, onAgir, onAmenagerJardinAvec, onAnnuler, partiesBasses, onChangeAnnulable,
}: PanneauExterieurProps) {
  const [inclure, setInclure] = useState<Record<ElementJardin, boolean>>({ ...INCLURE_DEFAUT });
  // (11/12/2026) le champ de parcelle est toujours affiché : plus d'état « chercher une parcelle ».
  const [onglet, setOnglet] = useState<Onglet>("facades");
  const [cote, setCote] = useState<Orientation | "tout">("tout");
  const maj = (p: Partial<ReglagesExterieur>, message?: string): void => onChange({ ...r, ...p }, message);

  const facadeChoisie = cote === "tout" ? r.facade : facadeDe(r, cote).id;
  const choisirFacade = (id: string): void => {
    if (cote === "tout") maj({ facade: id, facadesParCote: {} }, `${facadeParId(id)?.nom ?? ""} sur toutes les façades.`);
    else maj({ facadesParCote: { ...r.facadesParCote, [cote]: id } }, `${facadeParId(id)?.nom ?? ""} sur la façade ${LIBELLE_ORIENTATION[cote].toLowerCase()}.`);
  };
  const familles = [...new Set(FACADES.map((f) => f.famille))];
  // Couverture et pente servent aussi aux appentis des parties basses demandés sous un toit-terrasse (VISITE-NUIT-1).
  const pente = r.toit === "2pans" || r.toit === "4pans" || (r.partiesBasses === "appentis" && (partiesBasses?.appentis ?? 0) > 0);
  const p = r.parcelle;
  const deplacer = (dx: number, dy: number, rot: number): void => {
    if (!p || p.source !== "mimmoza") return;
    const nouvelle = { ...p, dx: Math.round((p.dx + dx) * 100) / 100, dy: Math.round((p.dy + dy) * 100) / 100, rot_deg: (((p.rot_deg + rot) % 360) + 360) % 360, pose: "manuel" as const };
    if (onDeplacerParcelle) onDeplacerParcelle(nouvelle); else maj({ parcelle: nouvelle });
  };

  return (
    <aside className="m3d-panneau m3d-finitions m3d-exterieur" aria-label="Extérieur">
      <div className="m3d-panneau-tete">
        <h2><Trees aria-hidden="true" /> Extérieur</h2>
        <button type="button" className="m3d-fermer" onClick={onFermer} aria-label="Fermer l'extérieur"><X aria-hidden="true" /></button>
      </div>

      <div className="m3d-groupe m3d-onglets m3d-onglets-4" role="tablist" aria-label="Partie de l'extérieur">
        {ONGLETS.map(([id, nom]) => (
          <button key={id} type="button" role="tab" className="m3d-bouton" aria-selected={onglet === id} aria-pressed={onglet === id} onClick={() => setOnglet(id)}>{nom}</button>
        ))}
      </div>

      {selection ? (
        <div className="m3d-selection" role="group" aria-label={`Élément sélectionné : ${selection.nom}`}>
          <p className="m3d-aide"><strong>{selection.nom}</strong> — glissez-le sur la maquette pour le déplacer (flèches : 5 cm, R : 15°).</p>
          <div className="m3d-outils">
            <button type="button" className="m3d-outil" onClick={() => onAgir("pivoter")}><RotateCw aria-hidden="true" />90°</button>
            <button type="button" className="m3d-outil" onClick={() => onAgir("pivoter-fin")}><RotateCw aria-hidden="true" />15°</button>
            <button type="button" className="m3d-outil" onClick={() => onAgir("dupliquer")}><Copy aria-hidden="true" />Dupliquer</button>
            <button type="button" className="m3d-outil danger" onClick={() => onAgir("supprimer")}><Trash2 aria-hidden="true" />Supprimer</button>
          </div>
        </div>
      ) : (
        <p className="m3d-aide m3d-astuce"><Hand aria-hidden="true" /> Cliquez un élément (garage, voiture, arbre, balcon…) sur la maquette pour le déplacer, le pivoter ou le supprimer.</p>
      )}

      <div className="m3d-nuanciers">
        {onglet === "facades" && (
          <>
            <label className="m3d-choix-piece">
              <span>Appliquer à</span>
              <select value={cote} onChange={(e) => setCote(e.target.value as Orientation | "tout")}>
                <option value="tout">Toutes les façades</option>
                {ORIENTATIONS.map((o) => <option key={o} value={o}>Façade {LIBELLE_ORIENTATION[o].toLowerCase()}{r.facadesParCote[o] ? ` · ${facadeParId(r.facadesParCote[o])?.nom ?? ""}` : ""}</option>)}
              </select>
            </label>
            {familles.map((fam) => (
              <section key={fam}>
                <h3>{fam}</h3>
                <div className="m3d-nuancier">
                  {FACADES.filter((f) => f.famille === fam).map((f) => (
                    <Teinte key={f.id} nom={f.nom} actif={facadeChoisie === f.id} style={apercuFacade(f)} onClick={() => choisirFacade(f.id)} />
                  ))}
                </div>
              </section>
            ))}
            <section>
              <h3>Balcons et éléments d'architecture</h3>
              <button type="button" className="m3d-outil m3d-outil-fort" onClick={onAjouterBalcons}><House aria-hidden="true" />Balcons devant les portes-fenêtres</button>
              <p className="m3d-aide">Un balcon devant chaque porte-fenêtre des étages qui donne sur le vide. Chaque élément se pose contre la façade la plus proche et se glisse le long des façades dans « Aménager ».</p>
              <div className="m3d-categories" role="group" aria-label="Ajouter un élément">
                {CATALOGUE_ARCHITECTURE.map((a) => (
                  <button key={a.id} type="button" className="m3d-puce" onClick={() => onAjouterElement(a.id)}>+ {a.nom}</button>
                ))}
              </div>
            </section>
            <section>
              <h3>Soubassement (rez-de-chaussée)</h3>
              <div className="m3d-nuancier">
                <Teinte nom="Aucun" actif={!r.soubassement} style={{ background: "repeating-linear-gradient(45deg,#eee 0 4px,#fff 4px 8px)" }} onClick={() => maj({ soubassement: null })} />
                {SOUBASSEMENTS.map((id) => {
                  const f = facadeParId(id);
                  return f ? <Teinte key={id} nom={f.nom} actif={r.soubassement === id} style={apercuFacade(f)} onClick={() => maj({ soubassement: id })} /> : null;
                })}
              </div>
            </section>
          </>
        )}

        {onglet === "menuiseries" && (
          <>
            <section>
              <h3>Fenêtres, baies et portes</h3>
              <div className="m3d-nuancier">
                {MENUISERIES.map((m) => <Teinte key={m.id} nom={m.nom} actif={r.menuiserie === m.id} style={{ backgroundColor: m.teinte }} onClick={() => maj({ menuiserie: m.id })} />)}
              </div>
            </section>
            <section>
              <h3>Volets</h3>
              <Puces libelle="Volets" valeur={r.volets} onChange={(v) => maj({ volets: v })} valeurs={[["aucun", "Aucun"], ["battants", "Battants"], ["roulants", "Roulants"]]} />
              {r.volets !== "aucun" && (
                <div className="m3d-nuancier">
                  {COULEURS_VOLETS.map((c) => <Teinte key={c.id} nom={c.nom} actif={r.couleurVolets === c.id} style={{ backgroundColor: c.teinte }} onClick={() => maj({ couleurVolets: c.id })} />)}
                </div>
              )}
              {r.volets === "battants" && <p className="m3d-aide">Les baies de plus de 1,90 m reçoivent un volet roulant.</p>}
            </section>
            <section>
              <h3>Garde-corps des balcons et terrasses</h3>
              <Puces libelle="Garde-corps" valeur={r.gardeCorps} onChange={(v) => maj({ gardeCorps: v })} valeurs={[["verre", "Verre"], ["barreaux", "Barreaux"], ["plein", "Plein (maçonné)"]]} />
              <p className="m3d-aide">Hauteur 1 m, barreaux espacés de 11 cm au plus.</p>
            </section>
          </>
        )}

        {onglet === "toiture" && (
          <>
            <section>
              <h3>Forme</h3>
              <Puces libelle="Forme du toit" valeur={r.toit} onChange={(v) => maj({ toit: v })} valeurs={[["aucun", "Aucun"], ["plat", "Toit-terrasse"], ["2pans", "2 pans"], ["4pans", "4 pans"]]} />
            </section>
            <section>
              <h3>Couverture</h3>
              <div className="m3d-nuancier">
                {COUVERTURES.map((c) => <Teinte key={c.id} nom={c.nom} actif={r.couverture === c.id} style={{ backgroundColor: c.teinte }} onClick={() => maj({ couverture: c.id })} disabled={!pente} />)}
              </div>
            </section>
            <section>
              <h3>Pente : {Math.round(r.pente_deg)}°</h3>
              <input className="m3d-curseur" type="range" min={15} max={50} step={1} value={r.pente_deg} disabled={!pente} onChange={(e) => maj({ pente_deg: Number(e.target.value) })} aria-label="Pente du toit en degrés" />
              {r.toit === "2pans" && (
                <Puces libelle="Sens du faîtage" valeur={r.faitageLong ? "long" : "court"} onChange={(v) => maj({ faitageLong: v === "long" })} valeurs={[["long", "Faîtage dans la longueur"], ["court", "Dans la largeur"]]} />
              )}
            </section>
            {partiesBasses && partiesBasses.presentes > 0 && (
              <section>
                <h3>Parties basses</h3>
                <Puces
                  libelle="Couverture des parties basses" valeur={r.partiesBasses}
                  onChange={(v) => (onChangeAnnulable ?? onChange)({ ...r, partiesBasses: v }, `Parties basses : ${LIBELLE_PARTIES_BASSES[v]}.`)}
                  valeurs={[["auto", "Automatique"], ["terrasse", "Toit-terrasse"], ["appentis", "Appentis"]]}
                />
                <p className="m3d-aide">
                  Parties d'un niveau que l'étage du dessus ne couvre pas (étage en retrait).
                  {r.partiesBasses === "auto" ? " Automatique : appentis sous un toit en pente quand la forme s'y prête, sinon toit-terrasse." : ""}
                </p>
                {partiesBasses.refusees > 0 && (
                  <p className="m3d-aide" role="status">
                    {partiesBasses.refusees > 1 ? `${partiesBasses.refusees} parties basses restent` : "Une partie basse reste"} en toit-terrasse : un appentis demande un rectangle adossé à l'étage, libre sur les trois autres côtés, et assez peu profond pour passer sous les fenêtres de l'étage.
                  </p>
                )}
              </section>
            )}
            {/* Texte à jour du 11/12/2026 : toit-terrasse sur les pièces mêmes, toits en pente par aile (plus de « rectangle »). */}
            <p className="m3d-aide">Le toit s'affiche en vue Maquette, au dernier étage, murs entiers. Toit-terrasse : posé sur les pièces du dernier étage (cours et patios restent ouverts). Toit en pente : un toit par aile (plan en L, en T, en U).{partiesBasses && partiesBasses.presentes > 0 ? "" : " Les parties plus basses reçoivent un toit plat."}</p>
          </>
        )}

        {onglet === "jardin" && (
          <>
            <section>
              <h3>Terrain</h3>
              <Puces libelle="Terrain" valeur={r.terrain} onChange={(v) => maj({ terrain: v })} valeurs={[["aucun", "Aucun"], ["pelouse", "Pelouse"], ["gravier", "Gravier"], ["dallage", "Dallage"]]} />
            </section>
            <section>
              <h3>Forme du jardin</h3>
              <Puces
                libelle="Forme du jardin" valeur={p ? "parcelle" : "autour"}
                onChange={(v) => {
                  if (v === "autour") maj({ parcelle: null, parcelleChoisie: true });
                  else if (parcelleDisponible && onPoserSurParcelle) onPoserSurParcelle(parcelleDisponible);
                  else if (parcelleDisponible) maj({ parcelle: parcelleDisponible, parcelleChoisie: true, terrain: r.terrain === "aucun" ? "pelouse" : r.terrain }, `Jardin à la forme de la parcelle (${parcelleDisponible.surface_m2} m²).`);
                  else document.getElementById("m3d-ref-cadastrale")?.focus();
                }}
                valeurs={[["autour", "Autour du bâtiment"], ["parcelle", "Parcelle"]]}
              />
              {/* Champ toujours visible (retour d'Albé du 11/12/2026) : référence cadastrale, adresse ou carte. */}
              <Suspense fallback={<p className="m3d-aide"><Loader2 className="m3d-tourne" aria-hidden="true" /> Chargement…</p>}>
                {/* Parcelle en place : ligne compacte (référence + « Changer »), le formulaire revient au clic (VISITE-RESTES-1). */}
                <ChoixParcelle
                  onChoisir={onChoisirParcelle}
                  inseeConnu={p?.insee ?? null}
                  actuelle={p ? { libelle: p.libelle, detail: `${p.surface_m2.toLocaleString("fr-FR")} m²${p.source === "maquette" ? " · position du projet" : ""}` } : null}
                />
              </Suspense>
              {p ? (
                <>
                  {horsParcelle > 0 && <p className="m3d-aide m3d-alerte" role="status">Le bâtiment dépasse de la parcelle{p.source === "mimmoza" ? " : déplacez ou pivotez la parcelle." : "."}</p>}
                  {p.source === "mimmoza" && (
                    <>
                      <p className="m3d-aide">La maison est posée automatiquement (recul aux limites, porte d'entrée face à la limite la plus longue, jardin côté séjour). Corrigez à la main si besoin (pas de 1 m, 5°) : le jardin suit.</p>
                      <div className="m3d-recul">
                        <label>Recul aux limites
                          <input type="number" min={0} max={20} step={0.5} value={r.recul_m} onChange={(e) => maj({ recul_m: Math.max(0, Math.min(20, Number(e.target.value) || 0)) })} aria-label="Recul minimal de la maison aux limites, en mètres" /> m
                        </label>
                        {onPoserSurParcelle && <button type="button" className="m3d-outil m3d-outil-fort" onClick={() => onPoserSurParcelle(p)}><Crosshair aria-hidden="true" /> Poser la maison sur la parcelle</button>}
                      </div>
                      <div className="m3d-categories" role="group" aria-label="Placer la parcelle">
                        <button type="button" className="m3d-puce" onClick={() => deplacer(-1, 0, 0)} aria-label="Parcelle vers l'ouest"><ArrowLeft aria-hidden="true" /></button>
                        <button type="button" className="m3d-puce" onClick={() => deplacer(1, 0, 0)} aria-label="Parcelle vers l'est"><ArrowRight aria-hidden="true" /></button>
                        <button type="button" className="m3d-puce" onClick={() => deplacer(0, 1, 0)} aria-label="Parcelle vers le nord"><ArrowUp aria-hidden="true" /></button>
                        <button type="button" className="m3d-puce" onClick={() => deplacer(0, -1, 0)} aria-label="Parcelle vers le sud"><ArrowDown aria-hidden="true" /></button>
                        <button type="button" className="m3d-puce" onClick={() => deplacer(0, 0, 5)} aria-label="Pivoter la parcelle de 5° à gauche"><RotateCcw aria-hidden="true" /></button>
                        <button type="button" className="m3d-puce" onClick={() => deplacer(0, 0, -5)} aria-label="Pivoter la parcelle de 5° à droite"><RotateCw aria-hidden="true" /></button>
                      </div>
                    </>
                  )}
                </>
              ) : (
                <>
                  <h3>Jardin autour du bâtiment : {Math.round(r.jardin_m)} m</h3>
                  <input className="m3d-curseur" type="range" min={2} max={20} step={1} value={r.jardin_m} onChange={(e) => maj({ jardin_m: Number(e.target.value) })} aria-label="Largeur du jardin autour du bâtiment, en mètres" />
                </>
              )}
            </section>
            <section>
              <h3>Limites du terrain</h3>
              <Puces libelle="Limites" valeur={r.limite} onChange={(v) => maj({ limite: v })} valeurs={[["haie", "Haie"], ["cloture", "Clôture"], ["aucune", "Rien"]]} />
            </section>
            <section>
              <h3>Aménager le jardin avec</h3>
              <div className="m3d-coches" role="group" aria-label="Éléments à poser">
                {ELEMENTS_JARDIN.map(([id, nom]) => (
                  <label key={id}><input type="checkbox" checked={inclure[id]} onChange={(e) => setInclure((x) => ({ ...x, [id]: e.target.checked }))} /> {nom}</label>
                ))}
              </div>
            </section>
            <button type="button" className="m3d-outil m3d-outil-fort" onClick={() => onAmenagerJardinAvec(inclure)}><Trees aria-hidden="true" />Aménager le jardin</button>
            <section>
              <h3>Ajouter</h3>
              <div className="m3d-categories" role="group" aria-label="Ajouter au jardin">
                {AJOUTS_JARDIN.map(([id, nom]) => (
                  <button key={id} type="button" className="m3d-puce" onClick={() => onAjouterElement(id)}>+ {nom}</button>
                ))}
              </div>
            </section>
            <p className="m3d-aide">Pose seulement ce qui est coché, plus la limite choisie, et remplace le jardin déjà posé (« Annuler » revient en arrière). Chaque élément se déplace ensuite en le faisant glisser sur la maquette, ou s'ajoute un par un ci-dessous.</p>
          </>
        )}
      </div>

      <div className="m3d-pied-panneau">
        <button type="button" className="m3d-outil" onClick={onAnnuler} disabled={!onAnnuler}><Undo2 aria-hidden="true" />Annuler</button>
        <button type="button" className="m3d-outil" onClick={onOrigine}><RotateCcw aria-hidden="true" />D'origine</button>
      </div>
    </aside>
  );
}
