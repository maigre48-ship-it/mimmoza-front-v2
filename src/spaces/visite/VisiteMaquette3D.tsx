// src/spaces/visite/VisiteMaquette3D.tsx
// =============================================================================
// Maquette 3D « façon Bayut » sur /visite/<id>?vue=maquette (publique, sans connexion).
//   * on tourne autour du logement, on zoome, pastilles numérotées par pièce,
//     barre ◀ ▶ pour aller de pièce en pièce, liste des pièces avec surfaces ;
//   * vues Maquette / Plan 2D, « Murs coupés », rotation automatique, qualité ;
//   * CHANGEMENT D'ÉTAGE (maison, duplex, immeuble) : les niveaux supérieurs sont
//     masqués, le niveau choisi est posé sur ceux du dessous ;
//   * AMÉNAGEMENT avec le catalogue de meubles (Studio + catalogue intégré) :
//     ajouter, déplacer (souris, doigt ou flèches), pivoter, dupliquer, supprimer,
//     annuler / rétablir ; sauvegarde automatique sur l'appareil ; copie de
//     l'aménagement (JSON) pour le renvoyer au Studio.
// Données : maquette-3d.json, sinon les pièces de visite-interactive.json ;
// catalogue-meubles.json facultatif (src/lib/maquette3d).
// =============================================================================

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import {
  ChevronLeft, ChevronRight, ClipboardCopy, Compass, Copy, Layers, Loader2, Map as IconePlan, Redo2, RotateCcw,
  RotateCw, Rotate3d, Scissors, Search, Sofa, Sparkles, Trash2, Undo2, X, Box, Wand, Paintbrush, Accessibility, House,
  Clapperboard, Trees,
} from "lucide-react";
import { ID_DEMO, urlFichier, type ManifesteVisite } from "../../pages/visite/manifeste";
import { FICHIER_INTERACTIF, lireVisiteInteractive } from "../../lib/visiteInteractive/metadonnees";
import {
  FICHIER_MAQUETTE, FORMAT_MAQUETTE, centre, cleAmenagement, dansPolygone, formatSurface, libelleCourtNiveau, libelleNiveau, lireMaquette,
  libelleSurfaceTotale, lireMeubles, maquetteDepuisPieces, niveauRez, surfaceHabitable, surfacePartiesCommunes, type Maquette, type MeublePlace, type PieceMaquette,
} from "../../lib/maquette3d/modele";
import {
  CATALOGUE_INTEGRE, CATEGORIES, FICHIER_CATALOGUE, estEscalier, estJardin, fusionnerCatalogues, lireCatalogue, rechercherArticles,
  type ArticleCatalogue, type Categorie,
} from "../../lib/maquette3d/catalogue";
import { VisionneuseMaquette } from "../../lib/maquette3d/scene";
import {
  SEUIL_FILTRE_LISTE, SEUIL_GRANDE_MAQUETTE, TAILLE_MIN_PASTILLE_PX, choisirPastilles, filtrePiece, largeurPastille, libellesPieces,
  prioritePastille, type CandidatPastille,
} from "../../lib/maquette3d/grandesMaquettes";
import { CoucheBimMaquette } from "./bim";
import { amenagerAutomatiquement } from "../../lib/maquette3d/amenagementAuto";
import { cleFinitions, lireFinitions, type Finitions } from "../../lib/maquette3d/finitions";
import PanneauFinitions from "./PanneauFinitions";
import { cerclesPMR, type CerclePMR } from "../../lib/maquette3d/pmr";
import { cleExterieur, exterieurDOrigine, lireExterieur, type ReglagesExterieur } from "../../lib/maquette3d/exterieur";
import { etatPartiesBasses } from "../../lib/maquette3d/toitsNiveaux";
import { amenagerJardin, type ElementJardin } from "../../lib/maquette3d/jardinAuto";
import { placerMaisonSurParcelle } from "../../lib/maquette3d/placementParcelle";
import { elementsPoses, miseAJourOuverture, reposerJardin } from "../../lib/maquette3d/jardinSuitParcelle";
import { proposerBalcons } from "../../lib/maquette3d/architecture";
import { contourPlace, parcelleMaquette, parcelleMimmoza, partHorsParcelle, type ReglageParcelle } from "../../lib/maquette3d/parcelle";
import EncartParcelles, { ECRAN_TELEPHONE } from "./EncartParcelles";
import { getCurrentPromoteurParcelSelection } from "../promoteur/shared/getCurrentPromoteurParcelSelection";
import PanneauExterieur from "./PanneauExterieur";
import { useSauvegardeMaquette } from "./useSauvegardeMaquette";
import type { EtatMaquette } from "../../lib/maquette3d/sauvegardeServeur";
// MAQUETTE-EXPORT : « Images & film pro » (export .glb de la maquette → rendu Unreal, commande d'images et de film).
import PanneauImagesFilmPro from "./PanneauImagesFilmPro";
import "./visiteMaquette3D.css";

export interface VisiteMaquette3DProps {
  readonly dossier: string;
  readonly visiteId: string;
  /** Manifeste de la visite 360° (pour relire visite-interactive.json à défaut de maquette-3d.json). */
  readonly manifeste: ManifesteVisite | null;
}

type Etat =
  | { readonly type: "chargement" }
  | { readonly type: "erreur"; readonly message: string }
  | { readonly type: "pret"; readonly maquette: Maquette; readonly catalogue: readonly ArticleCatalogue[] };

const estMobile = (): boolean => typeof window !== "undefined" && (window.matchMedia?.("(pointer: coarse)").matches ?? false);

async function lireJson(url: string, signal: AbortSignal): Promise<unknown | null> {
  try {
    const rep = await fetch(url, { signal, cache: "no-cache" });
    if (!rep.ok) return null;
    return await rep.json();
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    return null;
  }
}

function lireSauvegarde(visiteId: string): MeublePlace[] | null {
  try {
    const brut = localStorage.getItem(cleAmenagement(visiteId));
    return brut ? lireMeubles(JSON.parse(brut)) : null;
  } catch {
    return null;
  }
}

function lireFinitionsSauvees(visiteId: string): Finitions | null {
  try {
    const brut = localStorage.getItem(cleFinitions(visiteId));
    return brut ? lireFinitions(JSON.parse(brut)) : null;
  } catch {
    return null;
  }
}

function ecrireFinitions(visiteId: string, f: Finitions | null): void {
  try {
    if (f && Object.keys(f).length) localStorage.setItem(cleFinitions(visiteId), JSON.stringify(f));
    else localStorage.removeItem(cleFinitions(visiteId));
  } catch {
    /* navigation privée : les finitions restent le temps de la visite */
  }
}

function lireExterieurSauve(visiteId: string): ReglagesExterieur | null {
  try {
    const brut = localStorage.getItem(cleExterieur(visiteId));
    return brut ? lireExterieur(JSON.parse(brut)) : null;
  } catch {
    return null;
  }
}

function ecrireExterieur(visiteId: string, r: ReglagesExterieur | null): void {
  try {
    if (r) localStorage.setItem(cleExterieur(visiteId), JSON.stringify(r));
    else localStorage.removeItem(cleExterieur(visiteId));
  } catch {
    /* navigation privée : l'extérieur reste le temps de la visite */
  }
}

function ecrireSauvegarde(visiteId: string, meubles: readonly MeublePlace[] | null): boolean {
  try {
    if (meubles) localStorage.setItem(cleAmenagement(visiteId), JSON.stringify(meubles));
    else localStorage.removeItem(cleAmenagement(visiteId));
    return true;
  } catch {
    return false; // navigation privée : l'aménagement reste en mémoire le temps de la visite
  }
}

export default function VisiteMaquette3D({ dossier, visiteId, manifeste }: VisiteMaquette3DProps) {
  const [, setRecherche] = useSearchParams();
  const [etat, setEtat] = useState<Etat>({ type: "chargement" });

  useEffect(() => {
    const ctrl = new AbortController();
    (async () => {
      try {
        const [brutMaquette, brutCatalogue] = await Promise.all([
          lireJson(urlFichier(dossier, FICHIER_MAQUETTE), ctrl.signal),
          lireJson(urlFichier(dossier, FICHIER_CATALOGUE), ctrl.signal),
        ]);
        const catalogue = fusionnerCatalogues(CATALOGUE_INTEGRE, lireCatalogue(brutCatalogue));
        if (brutMaquette) {
          const lu = lireMaquette(brutMaquette);
          if (lu.ok) {
            for (const a of lu.avertissements) console.warn("[maquette 3D]", a);
            return setEtat({ type: "pret", maquette: lu.maquette, catalogue });
          }
          console.warn("[maquette 3D] maquette-3d.json écarté :", lu.erreur);
        }
        if (manifeste) {
          const brutVisite = await lireJson(urlFichier(dossier, FICHIER_INTERACTIF), ctrl.signal);
          const lu = brutVisite ? lireVisiteInteractive(brutVisite, manifeste) : null;
          const m = lu && lu.ok ? maquetteDepuisPieces(lu.visite.titre, lu.visite.pieces) : null;
          if (m) return setEtat({ type: "pret", maquette: m, catalogue });
        }
        setEtat({ type: "erreur", message: "La maquette 3D de ce logement n'est pas encore publiée." });
      } catch (e) {
        if ((e as Error).name !== "AbortError") setEtat({ type: "erreur", message: "Connexion impossible. Vérifiez votre réseau puis réessayez." });
      }
    })();
    return () => ctrl.abort();
  }, [dossier, manifeste]);

  const retour360 = useCallback(() => {
    setRecherche((r) => {
      const s = new URLSearchParams(r);
      s.delete("vue");
      return s;
    });
  }, [setRecherche]);

  if (etat.type !== "pret") {
    return (
      <div className="m3d-racine m3d-ecran">
        <div className="m3d-message-central" role={etat.type === "erreur" ? "alert" : "status"} aria-live="polite">
          {etat.type === "chargement" ? <Loader2 className="m3d-tourne" aria-hidden="true" /> : <Compass aria-hidden="true" />}
          <p>{etat.type === "chargement" ? "Chargement de la maquette 3D…" : etat.message}</p>
          {etat.type === "erreur" && manifeste && visiteId !== ID_DEMO && (
            <button type="button" className="m3d-bouton" onClick={retour360}>Revenir à la visite 360°</button>
          )}
        </div>
      </div>
    );
  }
  return <VueMaquette3D maquette={etat.maquette} catalogue={etat.catalogue} dossier={dossier} visiteId={visiteId} retour360={manifeste && visiteId !== ID_DEMO ? retour360 : null} />;
}

// ───────────────────────── Maquette chargée ─────────────────────────

export interface VueMaquette3DProps {
  readonly maquette: Maquette;
  readonly catalogue: readonly ArticleCatalogue[];
  /** Dossier public de la visite (modèles .glb du catalogue du Studio) ; absent pour un plan lu sur l'appareil. */
  readonly dossier?: string;
  /** Identifiant de sauvegarde de l'aménagement sur l'appareil (visite publiée ou plan lu). */
  readonly visiteId: string;
  readonly retour360?: (() => void) | null;
  /** Petit texte au-dessus du titre (défaut : « Maquette 3D »). */
  readonly surtitre?: string;
  /** Boutons supplémentaires dans la barre de commandes (ex. « Autre plan »). */
  readonly actions?: ReactNode;
  /** CONVERGENCE-3D-1 : panneau ouvert à l'arrivée (« pro » = Images & film pro, export .glb). Absent : aucun. */
  readonly panneauInitial?: "pro";
}

/** Maquette chargée : utilisable telle quelle par une autre page (plan lu sur l'appareil, /maquette-3d). */
export function VueMaquette3D({ maquette, catalogue, dossier, visiteId, retour360 = null, surtitre = "Maquette 3D", actions, panneauInitial }: VueMaquette3DProps) {
  const hote = useRef<HTMLDivElement>(null);
  // Les panneaux de droite commencent sous l'en-tête, quelle que soit sa hauteur (barre de boutons sur 1 ou 2 lignes).
  const racine = useRef<HTMLDivElement>(null);
  const entete = useRef<HTMLElement>(null);
  useEffect(() => {
    const e = entete.current;
    const r = racine.current;
    if (!e || !r || typeof ResizeObserver === "undefined") return;
    // Grand écran : bas de l'en-tête SANS le champ « Parcelle(s) » du titre (PARCELLES-CHAMP-1) — ce champ est à gauche,
    // les panneaux de droite ne descendent pas pour lui. Téléphone (portrait ou paysage) : tout l'en-tête, comme avant
    // (la rangée des étages se pose dessous).
    const etroit = typeof window !== "undefined" ? window.matchMedia?.(ECRAN_TELEPHONE) : undefined;
    const maj = (): void => {
      const titre = e.querySelector(".m3d-titre h1");
      const actions = e.querySelector(".m3d-actions");
      const b = etroit?.matches || !titre || !actions
        ? e.getBoundingClientRect().bottom
        : Math.max(actions.getBoundingClientRect().bottom, titre.getBoundingClientRect().bottom + 8);
      r.style.setProperty("--m3d-haut", `${Math.round(b - r.getBoundingClientRect().top + 10)}px`);
    };
    const ro = new ResizeObserver(maj);
    ro.observe(e);
    maj();
    return () => ro.disconnect();
  }, []);
  const vis = useRef<VisionneuseMaquette | null>(null);
  /**
   * Partie de la vue couverte par le panneau ouvert (Pièces, Extérieur, Finitions, Aménager, Images & film pro), mesurée
   * dans le DOM : la vue cadre la maison ou la parcelle dans la zone restée visible (VISITE-RESTES-1, 11/12/2026).
   *   - panneau latéral (bureau, tablette, téléphone en paysage) : largeur couverte à droite ;
   *   - feuille du bas (téléphone en portrait, panneau sur plus de 60 % de la largeur) : hauteur couverte en bas, et
   *     l'en-tête en haut (VISITE-MOBILE-1).
   * Liste des pièces repliée : un simple bandeau, ignoré.
   */
  const mesurerPanneau = useCallback((): { droite: number; bas: number; haut: number } => {
    const r = racine.current;
    const p = r?.querySelector<HTMLElement>(":scope > .m3d-panneau");
    if (!r || !p || p.classList.contains("ferme")) return { droite: 0, bas: 0, haut: 0 };
    const zr = r.getBoundingClientRect();
    const zp = p.getBoundingClientRect();
    if (zp.width > zr.width * 0.6) {
      // En haut : l'en-tête et, sur téléphone, la rangée des étages posée dessous.
      const bords = [entete.current, r.querySelector<HTMLElement>(":scope > .m3d-niveaux")]
        .map((x) => (x ? x.getBoundingClientRect().bottom - zr.top : 0));
      return { droite: 0, bas: Math.max(0, zr.bottom - zp.top), haut: Math.max(0, ...bords) };
    }
    return { droite: Math.max(0, zr.right - zp.left), bas: 0, haut: 0 };
  }, []);
  /** Mesure transmise à la visionneuse, et hauteur de la feuille du bas en variable CSS (poignée, messages). */
  const appliquerMesure = useCallback((v: VisionneuseMaquette | null): void => {
    const m = mesurerPanneau();
    racine.current?.style.setProperty("--m3d-bas", `${Math.round(m.bas)}px`);
    v?.setCouvertDroite(m.droite);
    v?.setCouvertBas(m.bas, m.haut);
  }, [mesurerPanneau]);
  const pastilles = useRef(new Map<string, HTMLButtonElement>());
  const mobile = useMemo(estMobile, []);
  // Libellés d'affichage (GRANDES-MAQUETTES-1) : abréviations développées, pièces sans nom rebaptisées d'après leur
  // surface et leur voisine. La maquette elle-même (fonction, titre d'origine) n'est pas modifiée.
  const libelles = useMemo(() => libellesPieces(maquette.pieces), [maquette]);
  const pieces = useMemo(
    () => [...maquette.pieces].filter((p) => p.surface_m2 >= 0.5).sort((a, b) => a.niveau - b.niveau)
      .map((p) => ({ ...p, titre: libelles.get(p.id)?.titre ?? p.titre })),
    [maquette, libelles],
  );
  const [rechercheListe, setRechercheListe] = useState("");
  const niveaux = maquette.niveaux;
  // Départ au rez-de-chaussée, pas au sous-sol (VISITE-NUIT-1) — comme la visionneuse.
  const [niveau, setNiveau] = useState(() => niveauRez(niveaux));
  const [vue, setVue] = useState<"ensemble" | "plan" | null>("ensemble");
  const [coupe, setCoupe] = useState(false);
  const [rotation, setRotation] = useState(true);
  const [haute, setHaute] = useState(!mobile);
  const [hauteDispo, setHauteDispo] = useState(true);
  const [courante, setCourante] = useState<number>(-1);
  const [listeOuverte, setListeOuverte] = useState(!mobile);
  const [edition, setEdition] = useState(false);
  const [selection, setSelection] = useState<string | null>(null);
  const [meubles, setMeubles] = useState<readonly MeublePlace[]>(() => lireSauvegarde(visiteId) ?? maquette.meubles);
  const [historique, setHistorique] = useState<{ passe: (readonly MeublePlace[])[]; futur: (readonly MeublePlace[])[] }>({ passe: [], futur: [] });
  const [recherche, setRecherche] = useState("");
  const [categorie, setCategorie] = useState<Categorie | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [finitionsOuvert, setFinitionsOuvert] = useState(false);
  // Repère PMR actif par défaut (cercle de 1,50 m dans les WC et salles de bains).
  const [pmr, setPmr] = useState(true);
  const [proposerRemeubler, setProposerRemeubler] = useState(false);
  const [finitions, setFinitionsEtat] = useState<Finitions>(() => lireFinitionsSauvees(visiteId) ?? maquette.finitions ?? {});
  const finitionsRef = useRef(finitions);
  const changerFinitions = useCallback((f: Finitions, info?: string) => {
    finitionsRef.current = f;
    setFinitionsEtat(f);
    ecrireFinitions(visiteId, f);
    if (info) setMessage(info);
  }, [visiteId]);
  // Extérieur : façades, menuiseries, toiture, jardin (sauvegarde sur l'appareil, sinon réglages de la maquette).
  const [exterieurOuvert, setExterieurOuvert] = useState(false);
  const [proOuvert, setProOuvert] = useState(panneauInitial === "pro");
  const [toit, setToit] = useState(false);
  const [exterieur, setExterieurEtat] = useState<ReglagesExterieur>(() => lireExterieurSauve(visiteId) ?? exterieurDOrigine(maquette));
  const exterieurRef = useRef(exterieur);
  const changerExterieur = useCallback((r: ReglagesExterieur, info?: string) => {
    exterieurRef.current = r;
    setExterieurEtat(r);
    ecrireExterieur(visiteId, r);
    if (info) setMessage(info);
  }, [visiteId]);
  const valide = useRef<readonly MeublePlace[]>(meubles);
  // Étapes « parcelle + jardin » : l'extérieur de chaque étape, pour qu'un seul « Annuler » rétablisse les deux.
  const exterieurDeLEtape = useRef(new WeakMap<readonly MeublePlace[], ReglagesExterieur>());
  const modifie = meubles !== maquette.meubles && JSON.stringify(meubles) !== JSON.stringify(maquette.meubles);

  const valider = useCallback((liste: readonly MeublePlace[]) => {
    const avant = valide.current;
    if (avant === liste) return;
    setHistorique((h) => ({ passe: [...h.passe.slice(-49), avant], futur: [] }));
    valide.current = liste;
    setMeubles(liste);
    if (!ecrireSauvegarde(visiteId, liste)) setMessage("Aménagement non enregistré sur cet appareil (navigation privée).");
  }, [visiteId]);

  // Sauvegarde dans le compte (table maquettes_3d) : reprise sur un autre appareil ; la version la plus récente gagne.
  // Chaque reprise est ensuite vérifiée (ancienne parcelle à poser, jardin hors contour) : voir mettreAJourSauvegarde.
  const [reprisesServeur, setReprisesServeur] = useState(0);
  const appliquerServeur = useCallback((e: EtatMaquette) => {
    valide.current = e.meubles;
    vis.current?.remplacerMeubles(e.meubles);
    setMeubles(e.meubles);
    ecrireSauvegarde(visiteId, e.meubles);
    changerFinitions(e.finitions);
    changerExterieur(e.exterieur);
    setMessage("Aménagement, finitions et extérieur repris depuis votre compte.");
    setReprisesServeur((n) => n + 1);
  }, [visiteId, changerFinitions, changerExterieur]);
  const etatMaquette = useMemo(() => ({ meubles, finitions, exterieur }), [meubles, finitions, exterieur]);
  const synchro = useSauvegardeMaquette({
    cle: maquette.source === "plan" ? `plan:${visiteId}` : visiteId,
    maquette, etat: etatMaquette, appliquer: appliquerServeur, garderMaquette: maquette.source === "plan",
  });

  // Création de la visionneuse.
  useEffect(() => {
    if (!hote.current) return;
    let v: VisionneuseMaquette;
    try {
      v = new VisionneuseMaquette(hote.current, { mobile, urlFichier: (nom) => (dossier ? urlFichier(dossier, nom) : nom) });
    } catch {
      setMessage("Votre navigateur n'affiche pas la 3D (WebGL désactivé).");
      return;
    }
    vis.current = v;
    v.rappels.selection = setSelection;
    v.rappels.vueLibre = () => { setRotation(false); setVue(null); };
    v.rappels.recadre = (vv) => { setVue(vv); setCourante(-1); };
    v.rappels.meubles = (liste, fin) => (fin ? valider(liste) : setMeubles(liste));
    v.rappels.piece = (id) => {
      const i = pieces.findIndex((p) => p.id === id);
      if (i >= 0) setCourante(i);
    };
    appliquerMesure(v); // avant charger : le premier cadrage tient compte du panneau
    v.setExterieur(exterieurRef.current); // avant charger : une seule construction
    v.charger(maquette, catalogue, valide.current);
    v.setFinitions(finitionsRef.current);
    setHauteDispo(v.hauteQualiteDisponible());
    v.setHauteQualite(!mobile);
    return () => {
      v.detruire();
      vis.current = null;
    };
    // La visionneuse est créée une fois par maquette ; les réglages passent par les effets ci-dessous.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [maquette, catalogue, dossier, mobile]);

  // Feuille du bas réduite à son en-tête (poignée, téléphone) : dépliée à chaque changement de panneau.
  const [feuilleReduite, setFeuilleReduite] = useState(false);
  useEffect(() => { setFeuilleReduite(false); }, [proOuvert, edition, exterieurOuvert, finitionsOuvert, listeOuverte]);
  const feuilleOuverte = proOuvert || edition || exterieurOuvert || finitionsOuvert || listeOuverte;
  // Poignée : glisser vers le bas réduit, vers le haut déplie ; un appui simple bascule.
  const poignee = useRef<{ y: number; glisse: boolean }>({ y: 0, glisse: false });
  // Panneau ouvert, fermé, changé ou redimensionné (fenêtre, liste repliée) : la zone visible est remesurée.
  useEffect(() => {
    const r = racine.current;
    if (!r) return;
    const maj = (): void => { appliquerMesure(vis.current); };
    maj();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(maj);
    ro.observe(r);
    const p = r.querySelector(":scope > .m3d-panneau");
    if (p) ro.observe(p);
    return () => ro.disconnect();
  }, [proOuvert, edition, exterieurOuvert, finitionsOuvert, listeOuverte, feuilleReduite, appliquerMesure]);
  useEffect(() => { vis.current?.setCoupe(coupe); }, [coupe]);
  useEffect(() => { vis.current?.setRotationAuto(rotation); }, [rotation]);
  useEffect(() => { vis.current?.setHauteQualite(haute); }, [haute]);
  // Les éléments se déplacent au doigt dans « Aménager », et aussi quand le panneau Extérieur est ouvert (jardin, balcons…).
  useEffect(() => { vis.current?.setEdition(edition || exterieurOuvert); }, [edition, exterieurOuvert]);
  useEffect(() => { vis.current?.setFinitions(finitions); }, [finitions]);
  useEffect(() => { vis.current?.setModeFinitions(finitionsOuvert); }, [finitionsOuvert]);
  // Premier passage : déjà appliqué avant charger() ; ensuite, la maquette est reconstruite à chaque réglage.
  const premierExterieur = useRef(true);
  // Parcelle choisie ou maison posée à la main : la vue d'ensemble cadre toute la parcelle, une fois l'extérieur
  // appliqué à la visionneuse (avant, la caméra restait sur la maison et la parcelle sortait du champ) — 11/12/2026.
  const cadrerTerrain = useRef(false);
  // « Annuler » / « Rétablir » qui change la parcelle : recadrage demandé (terrain ou maison seule) — VISITE-MOBILE-1.
  const recadrage = useRef<{ terrain: boolean } | null>(null);
  useEffect(() => {
    if (premierExterieur.current) { premierExterieur.current = false; return; }
    vis.current?.setExterieur(exterieur);
    if (cadrerTerrain.current) {
      cadrerTerrain.current = false;
      recadrage.current = null;
      vis.current?.vue("ensemble", true, true);
    } else if (recadrage.current) {
      const { terrain } = recadrage.current;
      recadrage.current = null;
      vis.current?.vue(vueRef.current === "plan" ? "plan" : "ensemble", true, terrain);
    }
  }, [exterieur]);
  useEffect(() => { vis.current?.setToitVisible(toit || exterieurOuvert); }, [toit, exterieurOuvert]);
  // Parties basses des étages en retrait : le choix « Parties basses » de l'onglet Toiture n'apparaît que s'il y en a.
  const partiesBasses = useMemo(() => etatPartiesBasses(maquette, exterieur), [maquette, exterieur]);
  const cercles = useMemo<readonly CerclePMR[]>(() => (pmr ? cerclesPMR(maquette, meubles, catalogue) : []), [pmr, maquette, meubles, catalogue]);
  useEffect(() => { vis.current?.setCerclesPMR(pmr ? cercles : null); }, [pmr, cercles]);

  // Pastilles : repositionnées à chaque image, sans re-rendu React. Grande maquette (plus de SEUIL_GRANDE_MAQUETTE
  // pièces sur le niveau) : seules les pièces assez grandes à l'écran ont une pastille, sans chevauchement, les plus
  // grandes d'abord et la pièce choisie toujours ; zoomer en fait apparaître d'autres. Le test « caché par un mur »
  // (un lancer de rayon par pastille) n'est fait que pour les pastilles montrées, 16 par image au plus.
  const couranteRef = useRef(courante);
  couranteRef.current = courante;
  const vueRef = useRef(vue);
  vueRef.current = vue;
  useEffect(() => {
    let raf = 0;
    const centres = new Map(pieces.map((p) => [p.id, centre(p.polygone_m)] as const));
    const parNiveau = new Map<number, number>();
    for (const p of pieces) parNiveau.set(p.niveau, (parNiveau.get(p.niveau) ?? 0) + 1);
    const masques = new Map<string, boolean>();
    let tourMasque = 0;
    const tour = (): void => {
      const v = vis.current;
      if (v) {
        const n = v.getNiveau();
        const toitVu = v.toitAffiche();
        const grand = (parNiveau.get(n) ?? 0) > SEUIL_GRANDE_MAQUETTE;
        const nommee = vueRef.current === "plan";
        const choisie = couranteRef.current >= 0 ? pieces[couranteRef.current]?.id : undefined;
        const places: { p: PieceMaquette; b: HTMLButtonElement; x: number; y: number }[] = [];
        const cands: CandidatPastille[] = [];
        for (const p of pieces) {
          const b = pastilles.current.get(p.id);
          if (!b) continue;
          if (p.niveau !== n || toitVu) { b.hidden = true; continue; }
          const [x, y] = centres.get(p.id) ?? centre(p.polygone_m);
          const pr = v.projeter(x, y, p.niveau, 1.1, false);
          if (!pr.visible) { b.hidden = true; continue; }
          if (grand) {
            // Taille de la pièce à l'écran : côté du carré de même surface, projeté.
            const bord = v.projeter(x + Math.sqrt(p.surface_m2), y, p.niveau, 1.1, false);
            const taille = Math.hypot(bord.x - pr.x, bord.y - pr.y);
            if (p.id !== choisie && taille < TAILLE_MIN_PASTILLE_PX) { b.hidden = true; continue; }
            cands.push({ id: p.id, x: pr.x, y: pr.y, largeur: largeurPastille(p.titre, nommee || p.id === choisie), priorite: prioritePastille(p, !!libelles.get(p.id)?.sansNom, p.id === choisie) });
          }
          places.push({ p, b, x: pr.x, y: pr.y });
        }
        const gardees = grand ? choisirPastilles(cands) : null;
        const montrees = places.filter((q) => !gardees || gardees.has(q.p.id));
        for (const q of places) if (gardees && !gardees.has(q.p.id)) q.b.hidden = true;
        // Masquage par les murs : toutes les pastilles sur une petite maquette, 16 par image (à tour de rôle) sinon.
        const parImage = grand ? 16 : montrees.length;
        for (let k = 0; k < Math.min(parImage, montrees.length); k++) {
          const q = montrees[(tourMasque + k) % montrees.length];
          const [x, y] = centres.get(q.p.id) ?? centre(q.p.polygone_m);
          masques.set(q.p.id, v.projeter(x, y, q.p.niveau).cache);
        }
        tourMasque = montrees.length ? (tourMasque + parImage) % montrees.length : 0;
        for (const q of montrees) {
          q.b.hidden = false;
          q.b.style.transform = `translate(${(q.x - 14).toFixed(1)}px, ${(q.y - 14).toFixed(1)}px)`;
          q.b.classList.toggle("m3d-cachee", masques.get(q.p.id) ?? false);
        }
      }
      raf = requestAnimationFrame(tour);
    };
    raf = requestAnimationFrame(tour);
    return () => cancelAnimationFrame(raf);
  }, [pieces, libelles]);

  const allerA = useCallback((i: number) => {
    const n = pieces.length;
    if (!n) return;
    const k = ((i % n) + n) % n;
    const p = pieces[k];
    setCourante(k);
    setNiveau(p.niveau);
    setVue(null);
    setRotation(false);
    vis.current?.allerPiece(p);
  }, [pieces]);

  const changerNiveau = (n: number): void => {
    setNiveau(n);
    setCourante(-1);
    vis.current?.setNiveau(n);
  };

  const changerVue = (v: "ensemble" | "plan"): void => {
    setVue(v);
    if (!finitionsOuvert) setCourante(-1); // en finitions, la pièce choisie reste choisie
    if (v === "plan") { setRotation(false); setCoupe(false); }
    vis.current?.vue(v);
  };

  // Clavier : ◀ ▶ entre les pièces (hors aménagement, où les flèches déplacent le meuble).
  useEffect(() => {
    const surTouche = (e: KeyboardEvent): void => {
      if ((e.target as HTMLElement | null)?.closest("input, textarea")) return;
      if (e.key === "Escape") { setEdition(false); setFinitionsOuvert(false); setExterieurOuvert(false); return; }
      if (edition) return;
      if (e.key === "ArrowRight") allerA(courante + 1);
      if (e.key === "ArrowLeft") allerA(courante < 0 ? pieces.length - 1 : courante - 1);
    };
    window.addEventListener("keydown", surTouche);
    return () => window.removeEventListener("keydown", surTouche);
  }, [allerA, courante, edition, pieces.length]);

  useEffect(() => {
    if (!message) return;
    const t = window.setTimeout(() => { setMessage(null); setProposerRemeubler(false); }, message.length > 90 || proposerRemeubler ? 8000 : 4000);
    return () => window.clearTimeout(t);
  }, [message]);

  // ───── aménagement ─────
  const piece = courante >= 0 ? pieces[courante] : null;
  const articles = useMemo(() => rechercherArticles(catalogue, recherche, categorie), [catalogue, recherche, categorie]);
  const parId = useMemo(() => new Map(catalogue.map((a) => [a.id, a])), [catalogue]);
  const meubleSel = selection ? meubles.find((m) => m.id === selection) : undefined;
  const articleSel = meubleSel ? parId.get(meubleSel.catalogue) : undefined;

  const ajouter = (a: ArticleCatalogue): void => {
    const v = vis.current;
    if (!v) return;
    // Dans la pièce choisie si elle est à cet étage, sinon au centre de la vue.
    const ici = piece && piece.niveau === v.getNiveau() ? centre(piece.polygone_m) : null;
    valider(ici ? v.ajouterArticle(a, ici[0], ici[1]) : v.ajouterArticle(a));
    hote.current?.querySelector<HTMLCanvasElement>("canvas")?.focus();
  };
  const agir = (action: "pivoter" | "pivoter-fin" | "supprimer" | "dupliquer"): void => {
    const v = vis.current;
    if (v) valider(v.agirSurSelection(action));
  };
  /**
   * Extérieur d'une étape annulée ou rétablie (VISITE-MOBILE-1) : si la parcelle change (pose annulée, par exemple), la
   * vue d'ensemble est recadrée une fois l'extérieur appliqué — sur la parcelle s'il en reste une, sinon sur la maison.
   * Avant, la caméra gardait le recul de la parcelle après « Annuler ».
   */
  const recadrerApres = (r: ReglagesExterieur): void => {
    const avant = exterieurRef.current;
    changerExterieur(r);
    if (avant.parcelle === r.parcelle) return;
    recadrage.current = { terrain: !!r.parcelle };
    if (vueRef.current !== "plan") setVue("ensemble");
  };
  const annuler = (): void => {
    // Flèches de parcelle cliquées il y a moins de 0,7 s (jardin pas encore replacé) : « Annuler » remet la parcelle
    // d'avant le lot. Avant (11/12/2026), il annulait l'étape précédente, puis le minuteur replaçait le jardin dans
    // l'état annulé et vidait « Rétablir ».
    const lot = lotParcelle.current;
    if (lot) {
      window.clearTimeout(lot.minuteur);
      lotParcelle.current = null;
      changerExterieur(lot.avant, "Déplacement de la parcelle annulé.");
      return;
    }
    const prec = historique.passe[historique.passe.length - 1];
    if (!prec) return;
    // État courant lu MAINTENANT (VISITE-NUIT-1) : la fonction passée à setHistorique peut s'exécuter au rendu suivant,
    // après `valide.current = prec` — « Rétablir » remettait alors l'état annulé au lieu de l'état défait.
    const courant = valide.current;
    setHistorique((h) => ({ passe: h.passe.slice(0, -1), futur: [courant, ...h.futur] }));
    valide.current = prec;
    const ePrec = exterieurDeLEtape.current.get(prec);
    if (ePrec) recadrerApres(ePrec);
    setMeubles(prec);
    vis.current?.remplacerMeubles(prec);
    ecrireSauvegarde(visiteId, prec);
  };
  const retablir = (): void => {
    // Lot de flèches en cours : c'est une nouvelle action, elle est validée d'abord (et vide « Rétablir »).
    if (lotParcelle.current) { finirLotParcelle(); return; }
    const suiv = historique.futur[0];
    if (!suiv) return;
    const courant = valide.current; // lu maintenant (voir annuler)
    setHistorique((h) => ({ passe: [...h.passe, courant], futur: h.futur.slice(1) }));
    valide.current = suiv;
    const eSuiv = exterieurDeLEtape.current.get(suiv);
    if (eSuiv) recadrerApres(eSuiv);
    setMeubles(suiv);
    vis.current?.remplacerMeubles(suiv);
    ecrireSauvegarde(visiteId, suiv);
  };
  const reinitialiser = (): void => {
    valider(maquette.meubles);
    vis.current?.remplacerMeubles(maquette.meubles);
    ecrireSauvegarde(visiteId, null);
    setMessage("Aménagement d'origine rétabli.");
  };
  /** Meublage automatique : pièces vides seulement, ou tout refaire (les escaliers posés sont gardés). */
  const meublerAuto = (tout: boolean): void => {
    const v = vis.current;
    if (!v) return;
    const base = tout ? meubles.filter((m) => { const a = parId.get(m.catalogue); return !!a && (estEscalier(a) || estJardin(a)); }) : meubles;
    const r = amenagerAutomatiquement(maquette, base, catalogue, { seulementVides: !tout });
    if (!r.meubles.length) {
      const dejaMeuble = !tout && meubles.length > 0;
      setMessage(dejaMeuble
        ? "« Meubler » ne remplit que les pièces vides, et toutes ont déjà des meubles."
        : "Aucune pièce reconnue à meubler : nommez les pièces (séjour, chambre, cuisine…) ou meublez-les avec « Aménager ».");
      setProposerRemeubler(dejaMeuble);
      return;
    }
    setProposerRemeubler(false);
    const liste = [...base, ...r.meubles];
    v.remplacerMeubles(liste);
    valider(liste);
    const n = r.piecesMeublees.length;
    setMessage([
      `${r.meubles.length} meuble${r.meubles.length > 1 ? "s" : ""} posé${r.meubles.length > 1 ? "s" : ""} dans ${n} pièce${n > 1 ? "s" : ""}.`,
      ...r.notes,
      r.piecesIgnorees.length ? `Non meublé (nom non reconnu ou local technique) : ${r.piecesIgnorees.slice(0, 4).join(", ")}${r.piecesIgnorees.length > 4 ? "…" : ""}.` : "",
      "« Annuler » revient en arrière.",
    ].filter(Boolean).join(" "));
  };
  /** Jardin automatique : terrasse, allée, haies, arbres (les articles de jardin déjà posés sont remplacés). */
  const jardinAuto = (inclure?: Readonly<Record<ElementJardin, boolean>>): void => {
    const v = vis.current;
    if (!v) return;
    let r = exterieurRef.current;
    if (r.terrain === "aucun") {
      r = { ...r, terrain: "pelouse" };
      changerExterieur(r);
    }
    const res = amenagerJardin(maquette, meubles, catalogue, r, inclure);
    v.remplacerMeubles(res.meubles);
    valider(res.meubles);
    setMessage([`Jardin aménagé : ${res.poses} élément${res.poses > 1 ? "s" : ""} posé${res.poses > 1 ? "s" : ""}.`, ...res.notes, "Faites glisser un élément pour le déplacer ; « Annuler » revient en arrière."].join(" "));
  };
  /**
   * Parcelle changée (choix, pose, flèches) : le jardin posé dans l'ancien contour est remplacé dans le nouveau, avec
   * les mêmes éléments (jardinSuitParcelle.ts). Une seule étape d'historique : « Annuler » rétablit parcelle ET jardin.
   */
  /**
   * Réglage de l'extérieur enregistré comme une étape d'historique (VISITE-NUIT-1, « Parties basses ») : mêmes meubles,
   * extérieur d'avant et d'après attachés à l'étape — « Annuler » / « Rétablir » le défont et le refont (recadrerApres).
   */
  const reglageAnnulable = (apres: ReglagesExterieur, info?: string): void => {
    if (lotParcelle.current) finirLotParcelle();
    const avant = exterieurRef.current;
    const meublesAvant = valide.current;
    const liste = [...meublesAvant];
    exterieurDeLEtape.current.set(meublesAvant, avant);
    exterieurDeLEtape.current.set(liste, apres);
    changerExterieur(apres, info);
    valider(liste);
  };
  /** `discret` : message court (mise à jour d'une ancienne sauvegarde) — seuls les éléments retirés sont signalés. */
  const jardinSuit = (avant: ReglagesExterieur, apres: ReglagesExterieur, info: string, discret = false): void => {
    const meublesAvant = valide.current;
    const j = reposerJardin(maquette, meublesAvant, catalogue, apres);
    const liste = j.change ? j.meubles : [...meublesAvant];
    exterieurDeLEtape.current.set(meublesAvant, avant);
    exterieurDeLEtape.current.set(liste, apres);
    vis.current?.remplacerMeubles(liste);
    valider(liste);
    setMessage((discret ? [
      info,
      j.retires ? `${j.retires} élément${j.retires > 1 ? "s" : ""} du jardin retiré${j.retires > 1 ? "s" : ""} faute de place dans la parcelle.` : "",
      "« Annuler » revient en arrière.",
    ] : [
      info,
      j.change ? `Jardin replacé dans la parcelle : ${j.poses} élément${j.poses > 1 ? "s" : ""}.` : "",
      ...j.notes,
      "« Annuler » revient en arrière.",
    ]).filter(Boolean).join(" "));
  };
  /** Pose automatique de la maison sur la parcelle (recul, porte, jardin), puis le jardin suit. */
  const poserSurParcelle = (p: ReglageParcelle, info: string, choisie = true, discret = false): void => {
    const avant = exterieurRef.current;
    // Garage posé : ~8 m gardés devant l'entrée pour le garage et son accès.
    const res = placerMaisonSurParcelle(maquette, p, { recul_m: avant.recul_m, devant_m: elementsPoses(valide.current).garage ? 8 : 0 });
    const apres: ReglagesExterieur = {
      ...avant, parcelle: res.parcelle, parcelleChoisie: avant.parcelleChoisie || choisie,
      terrain: avant.terrain === "aucun" ? "pelouse" : avant.terrain,
    };
    changerExterieur(apres);
    // Discret : le détail du placement n'est dit que si le recul voulu n'a pas pu être tenu.
    jardinSuit(avant, apres, [info, discret && res.reculRespecte ? "" : res.message].filter(Boolean).join(" "), discret);
  };
  /** Parcelle pour le jardin : celle de la maquette (Studio), sinon celle sélectionnée dans Promoteur › Foncier. */
  const parcelleDisponible = useMemo((): ReglageParcelle | null => {
    if (maquette.parcelle_m) return parcelleMaquette(maquette.parcelle_m);
    try {
      const sel = getCurrentPromoteurParcelSelection();
      const f = sel.parcelFeatures.find((x) => x.properties?.["parcel_id"] === sel.focusParcelId) ?? sel.parcelFeatures[0];
      const id = String(f?.properties?.["parcel_id"] ?? sel.focusParcelId ?? "");
      return f ? parcelleMimmoza(maquette, f, id ? `Parcelle ${id}` : "Parcelle sélectionnée") : null;
    } catch {
      return null;
    }
  }, [maquette]);
  // Parcelle sélectionnée (Foncier ou maquette du Studio) : le jardin en prend la forme d'office, tant que
  // l'utilisateur n'a pas choisi lui-même la forme du jardin.
  useEffect(() => {
    const r = exterieurRef.current;
    if (!parcelleDisponible || r.parcelle || r.parcelleChoisie) return;
    poserSurParcelle(parcelleDisponible,
      `Jardin à la forme de ${parcelleDisponible.libelle.toLowerCase().startsWith("parcelle") ? "la " + parcelleDisponible.libelle.toLowerCase() : parcelleDisponible.libelle} (${parcelleDisponible.surface_m2.toLocaleString("fr-FR")} m²).`, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- une fois par parcelle disponible
  }, [parcelleDisponible]);
  /**
   * Sauvegarde ouverte (appareil au chargement, compte à chaque reprise) — PARCELLE-POSE-2, 12/12/2026. Avant, seule une
   * maison qui DÉPASSAIT de la parcelle était reposée : une sauvegarde d'avant la pose automatique dont la maison tenait
   * de justesse gardait sa parcelle glissée sous la maison et son jardin posé autour du bâtiment, hors du contour.
   *   · parcelle Mimmoza sans marque « pose » (ou posée automatiquement et dépassée) : maison posée une fois, le jardin
   *     suit, en UNE étape d'historique ; une parcelle réglée à la main n'est jamais reposée ;
   *   · parcelle en place mais jardin hors du contour : jardin replacé, même si la maison tient.
   */
  const mettreAJourSauvegarde = (): void => {
    if (lotParcelle.current) return;
    const r = exterieurRef.current;
    const action = miseAJourOuverture(maquette, valide.current, catalogue, r);
    if (action === "poser" && r.parcelle) {
      // L'étape « avant » garde l'ancien placement marqué « manuel » : après « Annuler », il est respecté à la prochaine
      // ouverture (seul le jardin resté dehors y serait replacé), au lieu d'être reposé encore.
      changerExterieur({ ...r, parcelle: { ...r.parcelle, pose: "manuel" } });
      cadrerTerrain.current = true;
      poserSurParcelle(r.parcelle, "Maison et jardin posés sur la parcelle (ancienne sauvegarde mise à jour).", r.parcelleChoisie, true);
    } else if (action === "jardin") {
      jardinSuit(r, r, "Jardin replacé dans la parcelle (ancienne sauvegarde mise à jour).", true);
    }
  };
  useEffect(() => {
    mettreAJourSauvegarde();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- au chargement seulement
  }, []);
  useEffect(() => {
    if (reprisesServeur) mettreAJourSauvegarde();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- après chaque reprise depuis le compte
  }, [reprisesServeur]);
  const horsParcelle = useMemo(() => (exterieur.parcelle ? partHorsParcelle(maquette, contourPlace(exterieur.parcelle)) : 0), [maquette, exterieur.parcelle]);
  /**
   * Parcelle choisie (référence(s), adresse, carte cadastrale ; champ « Parcelle(s) » de l'écran ou onglet Jardin) :
   * la maison est posée dessus et le jardin suit. `notes` : parcelles non ajoutées (introuvables, non contiguës).
   */
  const choisirParcelle = (geo: unknown, libelle: string, notes: readonly string[] = []): void => {
    const p = parcelleMimmoza(maquette, geo, libelle);
    if (!p) { setMessage("Cette parcelle n'a pas de contour lisible."); return; }
    cadrerTerrain.current = true;
    setVue("ensemble");
    poserSurParcelle(p, [`${libelle} (${p.surface_m2.toLocaleString("fr-FR")} m²).`, ...notes].join(" "), true);
  };
  /** Flèches et rotation de la parcelle : la parcelle bouge tout de suite, le jardin suit 0,7 s après le dernier clic. */
  const lotParcelle = useRef<{ avant: ReglagesExterieur; minuteur: number } | null>(null);
  /** Fin du lot de flèches : le jardin suit, en une étape d'historique. */
  const finirLotParcelle = (): void => {
    const lot = lotParcelle.current;
    if (!lot) return;
    window.clearTimeout(lot.minuteur);
    lotParcelle.current = null;
    jardinSuit(lot.avant, exterieurRef.current, "Parcelle déplacée.");
  };
  const deplacerParcelle = (p: ReglageParcelle): void => {
    const r = exterieurRef.current;
    if (!lotParcelle.current) lotParcelle.current = { avant: r, minuteur: 0 };
    window.clearTimeout(lotParcelle.current.minuteur);
    changerExterieur({ ...r, parcelle: p });
    lotParcelle.current.minuteur = window.setTimeout(finirLotParcelle, 700);
  };
  useEffect(() => () => { if (lotParcelle.current) window.clearTimeout(lotParcelle.current.minuteur); }, []);
  const ajouterBalcons = (): void => {
    const v = vis.current;
    if (!v) return;
    const res = proposerBalcons(maquette, meubles, catalogue);
    if (!res.poses) {
      setMessage("Aucun balcon ajouté : pas de porte-fenêtre libre aux étages. Ajoutez-en un à la main (« + Balcon »).");
      return;
    }
    v.remplacerMeubles(res.meubles);
    valider(res.meubles);
    setMessage(`${res.poses} balcon${res.poses > 1 ? "s" : ""} ajouté${res.poses > 1 ? "s" : ""}. « Aménager » pour les faire glisser le long des façades ; « Annuler » revient en arrière.`);
  };
  const ajouterElement = (id: string): void => {
    const a = parId.get(id);
    const v = vis.current;
    if (!a || !v) return;
    valider(v.ajouterArticle(a));
    setMessage(estJardin(a)
      ? `${a.nom} posé dans le jardin. « Aménager » pour le déplacer, le faire pivoter (R) ou le supprimer.`
      : `${a.nom} posé contre la façade. « Aménager » pour le faire glisser le long des façades ou le supprimer.`);
  };
  /** Bâtiment entier : dernier étage, murs entiers, vue d'ensemble (pour voir la toiture). */
  const montrerBatiment = (): void => {
    setCoupe(false);
    const haut = Math.max(...niveaux.map((n) => n.niveau));
    if (haut !== niveau) changerNiveau(haut);
    if (vue !== "ensemble") changerVue("ensemble");
  };
  const ouvrirExterieur = (): void => {
    setProOuvert(false);
    setEdition(false);
    setFinitionsOuvert(false);
    if (exterieurOuvert) { setExterieurOuvert(false); return; }
    setExterieurOuvert(true);
    montrerBatiment();
  };
  const copier = async (): Promise<void> => {
    const json = JSON.stringify({ format: FORMAT_MAQUETTE, version: 1, visite: visiteId, meubles, finitions, exterieur }, null, 2);
    try {
      await navigator.clipboard.writeText(json);
      setMessage("Aménagement copié : collez-le dans le chat Mimmoza ou le Studio.");
    } catch {
      setMessage("Copie refusée par le navigateur.");
    }
  };

  const nbNiveau = (n: number): number => meubles.filter((m) => m.niveau === n).length;
  const filtreListe = useMemo(() => filtrePiece(rechercheListe), [rechercheListe]);
  const total = surfaceHabitable(maquette);
  // CONVERGENCE-3D-2 : halls et paliers communs comptés à part (hors surface habitable).
  const communs = surfacePartiesCommunes(maquette);

  return (
    <div className={`m3d-racine${feuilleOuverte ? " m3d-feuille-ouverte" : ""}${feuilleOuverte && feuilleReduite ? " m3d-feuille-reduite" : ""}`} ref={racine}>
      <div className="m3d-scene" ref={hote}>
        <div className="m3d-pastilles" aria-label="Pièces sur la maquette">
          {pieces.map((p, i) => (
            <button
              key={p.id}
              type="button"
              hidden
              className={`m3d-pastille ${i === courante ? "actif" : ""} ${vue === "plan" ? "nommee" : ""}`}
              ref={(b) => { if (b) pastilles.current.set(p.id, b); else pastilles.current.delete(p.id); }}
              onClick={() => allerA(i)}
              aria-label={`${i + 1}. ${p.titre}, ${formatSurface(p.surface_m2)}`}
            >
              <b>{i + 1}</b><span>{p.titre}</span>
            </button>
          ))}
        </div>
      </div>

      <header className="m3d-entete" ref={entete}>
        <div className="m3d-titre">
          <div className="m3d-titre-texte">
            <span className="m3d-surtitre">{surtitre}</span>
            <h1>{maquette.titre}</h1>
          </div>
          <EncartParcelles parcelle={exterieur.parcelle} onChoisir={choisirParcelle} />
        </div>
        <nav className="m3d-actions" aria-label="Commandes de la maquette">
          <div className="m3d-groupe" role="group" aria-label="Vue">
            <button type="button" className="m3d-bouton" aria-pressed={vue === "ensemble"} onClick={() => changerVue("ensemble")} title="Vue d'ensemble de la maquette (double-tap sur la maquette pour recadrer)">
              <Box aria-hidden="true" /><span className="m3d-libelle">Maquette</span>
            </button>
            <button type="button" className="m3d-bouton" aria-pressed={vue === "plan"} onClick={() => changerVue("plan")} title="Plan 2D vu de dessus">
              <IconePlan aria-hidden="true" /><span className="m3d-libelle">Plan 2D</span>
            </button>
          </div>
          <button type="button" className="m3d-bouton m3d-secondaire" aria-pressed={coupe} onClick={() => setCoupe((c) => !c)} title="Abaisser les murs pour voir l'intérieur">
            <Scissors aria-hidden="true" /><span className="m3d-libelle">Murs coupés</span>
          </button>
          <button type="button" className="m3d-bouton m3d-secondaire" aria-pressed={rotation} onClick={() => setRotation((r) => !r)} title="Rotation automatique">
            <Rotate3d aria-hidden="true" /><span className="m3d-libelle">Rotation</span>
          </button>
          {hauteDispo && (
            <button type="button" className="m3d-bouton m3d-secondaire" aria-pressed={haute} onClick={() => setHaute((h) => !h)} title="Ombres de contact et reflets (à couper sur un appareil lent)">
              <Sparkles aria-hidden="true" /><span className="m3d-libelle">Haute qualité</span>
            </button>
          )}
          <button type="button" className="m3d-bouton" aria-pressed={pmr} onClick={() => {
            const actif = !pmr;
            setPmr(actif);
            if (actif) {
              const c = cerclesPMR(maquette, meubles, catalogue);
              const ko = c.filter((x) => !x.ok);
              setMessage(!c.length ? "Aucun WC ni salle de bains reconnu." : ko.length
                ? `PMR : ${c.length - ko.length} pièce(s) avec un cercle de 1,50 m libre, ${ko.length} sans (${ko.map((x) => x.titre).join(", ")}).`
                : `PMR : cercle de 1,50 m libre dans les ${c.length} pièces d'eau.`);
            }
          }} title="Cercle de giration de 1,50 m dans les WC et salles de bains">
            <Accessibility aria-hidden="true" /><span className="m3d-libelle">PMR</span>
          </button>
          <button type="button" className="m3d-bouton" onClick={() => meublerAuto(false)} title="Meubler automatiquement les pièces vides, selon leur type (« Tout remeubler » dans Aménager pour tout refaire)">
            <Wand aria-hidden="true" /><span className="m3d-libelle">Meubler</span>
          </button>
          <button type="button" className="m3d-bouton m3d-secondaire" aria-pressed={toit} onClick={() => { if (!toit) montrerBatiment(); setToit(!toit); }} title="Afficher la toiture (vue d'ensemble)">
            <House aria-hidden="true" /><span className="m3d-libelle">Toit</span>
          </button>
          <button type="button" className="m3d-bouton" aria-pressed={finitionsOuvert} onClick={() => { setProOuvert(false); setEdition(false); setExterieurOuvert(false); setFinitionsOuvert((o) => !o); }} title="Couleurs et matières des sols et des murs, pièce par pièce">
            <Paintbrush aria-hidden="true" /><span className="m3d-libelle">Finitions</span>
          </button>
          <button type="button" className="m3d-bouton" aria-pressed={exterieurOuvert} onClick={ouvrirExterieur} title="Façades, menuiseries, toiture et jardin">
            <Trees aria-hidden="true" /><span className="m3d-libelle">Extérieur</span>
          </button>
          <button type="button" className="m3d-bouton m3d-principal" aria-pressed={edition} onClick={() => { setProOuvert(false); setFinitionsOuvert(false); setExterieurOuvert(false); setEdition((e) => !e); }} title="Aménager : ajouter, déplacer et pivoter les meubles">
            <Sofa aria-hidden="true" /><span className="m3d-libelle">Aménager</span>
          </button>
          <button type="button" className="m3d-bouton m3d-principal m3d-secondaire" aria-pressed={proOuvert} onClick={() => { setEdition(false); setFinitionsOuvert(false); setExterieurOuvert(false); setProOuvert((o) => !o); }} title="Images photoréalistes et film calculés à partir de cette maquette">
            <Clapperboard aria-hidden="true" /><span className="m3d-libelle">Images &amp; film pro</span>
          </button>
          {retour360 && (
            <button type="button" className="m3d-bouton" onClick={retour360} title="Revenir à la visite 360°">
              <Compass aria-hidden="true" /><span className="m3d-libelle">Visite 360°</span>
            </button>
          )}
          {/* MAQUETTE-BIM-1 : bascule « Maquette / BIM » — lots et montants sur la même maquette. En pause pendant l'export pro,
              l'Extérieur et les Finitions : on y voit les vraies matières (la vue BIM recolore tout par lot). */}
          <CoucheBimMaquette
            visionneuse={vis}
            maquette={maquette}
            exterieur={exterieur}
            finitions={finitions}
            meubles={meubles}
            catalogue={catalogue}
            inactif={proOuvert || exterieurOuvert || finitionsOuvert}
          />
          {actions}
        </nav>
      </header>

      {niveaux.length > 1 && (
        <div className="m3d-niveaux" role="group" aria-label="Étage affiché">
          <Layers aria-hidden="true" />
          {[...niveaux].reverse().map((n) => (
            <button key={n.niveau} type="button" className="m3d-puce" aria-pressed={n.niveau === niveau} onClick={() => changerNiveau(n.niveau)} title={n.libelle}>
              {libelleCourtNiveau(n.niveau)}
            </button>
          ))}
        </div>
      )}

      {proOuvert ? (
        <PanneauImagesFilmPro
          maquette={maquette}
          visiteId={visiteId}
          meubles={meubles}
          finitions={finitions}
          exterieur={exterieur}
          exporter={(o) => {
            const v = vis.current;
            return v ? v.exporterGlb(o) : Promise.reject(new Error("maquette non affichée"));
          }}
          onFermer={() => setProOuvert(false)}
          onChoisirParcelle={choisirParcelle}
        />
      ) : edition ? (
        <aside className="m3d-panneau m3d-catalogue" aria-label="Catalogue de meubles">
          <div className="m3d-panneau-tete">
            <h2>Aménager · {libelleNiveau(niveau)}</h2>
            <button type="button" className="m3d-fermer" onClick={() => setEdition(false)} aria-label="Fermer l'aménagement"><X aria-hidden="true" /></button>
          </div>
          {meubleSel ? (
            <div className="m3d-selection" aria-live="polite">
              <p><strong>{articleSel?.nom ?? meubleSel.catalogue}</strong> · {Math.round(meubleSel.rotation_deg)}°</p>
              <div className="m3d-outils">
                <button type="button" className="m3d-outil" onClick={() => agir("pivoter")}><RotateCw aria-hidden="true" />90°</button>
                <button type="button" className="m3d-outil" onClick={() => agir("pivoter-fin")}><RotateCw aria-hidden="true" />15°</button>
                <button type="button" className="m3d-outil" onClick={() => agir("dupliquer")}><Copy aria-hidden="true" />Dupliquer</button>
                <button type="button" className="m3d-outil danger" onClick={() => agir("supprimer")}><Trash2 aria-hidden="true" />Supprimer</button>
              </div>
              <p className="m3d-aide">Faites glisser le meuble. Flèches : 5 cm (Maj : 25 cm) · R : pivoter · Suppr : retirer.</p>
            </div>
          ) : (
            <p className="m3d-aide">Choisissez un meuble : il apparaît au centre de la vue. Touchez un meuble posé pour le déplacer ou le pivoter.</p>
          )}
          <div className="m3d-auto">
            <button type="button" className="m3d-outil m3d-outil-fort" onClick={() => meublerAuto(false)}><Wand aria-hidden="true" />Meubler les pièces vides</button>
            <button type="button" className="m3d-outil" onClick={() => meublerAuto(true)} disabled={!meubles.length}><RotateCcw aria-hidden="true" />Tout remeubler</button>
          </div>
          <label className="m3d-recherche">
            <Search aria-hidden="true" />
            <input type="search" value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder="Rechercher un meuble" aria-label="Rechercher un meuble" />
          </label>
          <div className="m3d-categories" role="group" aria-label="Catégories">
            <button type="button" className="m3d-puce" aria-pressed={categorie === null} onClick={() => setCategorie(null)}>Tout</button>
            {CATEGORIES.map((c) => (
              <button key={c} type="button" className="m3d-puce" aria-pressed={categorie === c} onClick={() => setCategorie(c)}>{c}</button>
            ))}
          </div>
          <ul className="m3d-articles">
            {articles.map((a) => (
              <li key={a.id}>
                <button type="button" onClick={() => ajouter(a)}>
                  <span className="m3d-article-nom">{a.nom}</span>
                  <span className="m3d-article-dim">{a.dimensions_m.slice(0, 2).map((d) => `${Math.round(d * 100)}`).join(" × ")} cm{a.source === "studio" ? " · Studio" : ""}</span>
                </button>
              </li>
            ))}
            {!articles.length && <li className="m3d-vide">Aucun meuble ne correspond.</li>}
          </ul>
          <div className="m3d-pied-panneau">
            <button type="button" className="m3d-outil" onClick={annuler} disabled={!historique.passe.length}><Undo2 aria-hidden="true" />Annuler</button>
            <button type="button" className="m3d-outil" onClick={retablir} disabled={!historique.futur.length}><Redo2 aria-hidden="true" />Rétablir</button>
            <button type="button" className="m3d-outil" onClick={() => void copier()}><ClipboardCopy aria-hidden="true" />Copier</button>
            <button type="button" className="m3d-outil" onClick={reinitialiser} disabled={!modifie}><RotateCcw aria-hidden="true" />D'origine</button>
          </div>
          <p className="m3d-aide">{meubles.length} meuble{meubles.length > 1 ? "s" : ""}{niveaux.length > 1 ? ` (${nbNiveau(niveau)} à cet étage)` : ""} · enregistré sur cet appareil.</p>
        </aside>
      ) : exterieurOuvert ? (
        <PanneauExterieur
          reglages={exterieur}
          onChange={changerExterieur}
          onChangeAnnulable={reglageAnnulable}
          partiesBasses={partiesBasses}
          onAmenagerJardinAvec={jardinAuto}
          onChoisirParcelle={choisirParcelle}
          selection={meubleSel && articleSel ? { nom: articleSel.nom } : null}
          onAgir={agir}
          onAnnuler={historique.passe.length ? annuler : undefined}
          onDeplacerParcelle={deplacerParcelle}
          onPoserSurParcelle={(p) => { cadrerTerrain.current = true; setVue("ensemble"); poserSurParcelle(p, ""); }}
          parcelleDisponible={parcelleDisponible}
          horsParcelle={horsParcelle}
          onAjouterBalcons={ajouterBalcons}
          onAjouterElement={ajouterElement}
          onOrigine={() => {
            const r = exterieurDOrigine(maquette);
            changerExterieur(r, "Extérieur d'origine rétabli.");
            ecrireExterieur(visiteId, null);
          }}
          onFermer={() => setExterieurOuvert(false)}
        />
      ) : finitionsOuvert ? (
        <PanneauFinitions
          pieces={pieces}
          niveaux={niveaux}
          piece={courante >= 0 ? pieces[courante] ?? null : null}
          finitions={finitions}
          onChange={changerFinitions}
          onChoisirPiece={(id) => {
            const i = pieces.findIndex((p) => p.id === id);
            if (i >= 0) allerA(i);
          }}
          onFermer={() => setFinitionsOuvert(false)}
        />
      ) : (
        <aside className={`m3d-panneau m3d-pieces ${listeOuverte ? "" : "ferme"}`} aria-label="Pièces">
          <button type="button" className="m3d-panneau-tete m3d-repli" onClick={() => setListeOuverte((o) => !o)} aria-expanded={listeOuverte}>
            <h2>Pièces</h2>
            <span className="m3d-total" title={communs > 0 ? `Hors ${formatSurface(communs)} de parties communes (halls, paliers)` : undefined}>{formatSurface(total)} {libelleSurfaceTotale(maquette)}</span>
          </button>
          {listeOuverte && pieces.length > SEUIL_FILTRE_LISTE && (
            <label className="m3d-recherche m3d-filtre-pieces">
              <Search aria-hidden="true" />
              <input type="search" value={rechercheListe} onChange={(e) => setRechercheListe(e.target.value)} placeholder={`Filtrer les ${pieces.length} pièces (nom, code, m²)`} aria-label="Filtrer les pièces" />
              {rechercheListe && <span className="m3d-total">{pieces.filter((p, i) => filtreListe(p.titre, p.surface_m2, i + 1)).length} / {pieces.length}</span>}
            </label>
          )}
          {listeOuverte && (
            <ul className="m3d-liste">
              {niveaux.map((n) => {
                const lignes = pieces.map((p, i) => [p, i] as const).filter(([p, i]) => p.niveau === n.niveau && filtreListe(p.titre, p.surface_m2, i + 1));
                if (!lignes.length && rechercheListe) return null;
                return (
                  <li key={n.niveau}>
                    {niveaux.length > 1 && <p className="m3d-niveau-titre">{n.libelle} · {formatSurface(surfaceHabitable(maquette, n.niveau))}{communs > 0 ? ` (+ ${formatSurface(surfacePartiesCommunes(maquette, n.niveau))} communs)` : ""}</p>}
                    <ul>
                      {lignes.map(([p, i]) => (
                        <li key={p.id}>
                          <button type="button" className={i === courante ? "actif" : ""} onClick={() => allerA(i)} title={libelles.get(p.id)?.detail ?? p.titre}>
                            <i>{i + 1}</i><span>{p.titre}</span><em>{formatSurface(p.surface_m2)}</em>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </li>
                );
              })}
              {rechercheListe && !pieces.some((p, i) => filtreListe(p.titre, p.surface_m2, i + 1)) && <li className="m3d-vide">Aucune pièce ne correspond.</li>}
            </ul>
          )}
          {listeOuverte && (maquette.avertissementsSource?.length || maquette.nordSource) ? (
            <details className="m3d-notes">
              <summary>Notes de la maquette</summary>
              <ul>
                {maquette.nordSource && <li>Nord : {maquette.nordSource}</li>}
                {(maquette.avertissementsSource ?? []).map((t, i) => <li key={i}>{t}</li>)}
              </ul>
            </details>
          ) : null}
        </aside>
      )}

      {feuilleOuverte && (
        // Poignée de la feuille du bas (téléphone en portrait seulement, masquée ailleurs par la feuille de style).
        <button
          type="button"
          className="m3d-poignee"
          aria-expanded={!feuilleReduite}
          aria-label={feuilleReduite ? "Agrandir le panneau" : "Réduire le panneau pour voir la maquette"}
          title={feuilleReduite ? "Agrandir le panneau" : "Réduire le panneau"}
          onPointerDown={(e) => { poignee.current = { y: e.clientY, glisse: false }; }}
          onPointerUp={(e) => {
            const dy = e.clientY - poignee.current.y;
            if (Math.abs(dy) > 24) { poignee.current.glisse = true; setFeuilleReduite(dy > 0); }
          }}
          onClick={() => {
            if (poignee.current.glisse) { poignee.current.glisse = false; return; }
            setFeuilleReduite((r) => !r);
          }}
        >
          <span aria-hidden="true" />
        </button>
      )}

      <footer className="m3d-barre">
        <button type="button" onClick={() => allerA(courante < 0 ? pieces.length - 1 : courante - 1)} aria-label="Pièce précédente"><ChevronLeft aria-hidden="true" /></button>
        <div aria-live="polite">
          {piece ? (
            <>
              <span>{courante + 1} · {libelles.get(piece.id)?.sansNom ? piece.titre.replace(/ [\d,]+ m²$/, "") : piece.titre} — {formatSurface(piece.surface_m2)}</span>
              <small>{niveaux.length > 1 ? `${libelleNiveau(piece.niveau)} · ` : ""}{libelles.get(piece.id)?.detail ? `${libelles.get(piece.id)?.detail} · ` : ""}{descriptionPiece(piece, meubles, parId)}{libellePMR(cercles.find((c) => c.piece === piece.id))}</small>
            </>
          ) : (
            <span>Sélectionnez une pièce</span>
          )}
        </div>
        <button type="button" onClick={() => allerA(courante + 1)} aria-label="Pièce suivante"><ChevronRight aria-hidden="true" /></button>
      </footer>

      {message && (
        <div className="m3d-toast" role="status">
          {message}
          {proposerRemeubler && (
            <button type="button" className="m3d-toast-action" onClick={() => { setMessage(null); meublerAuto(true); }}>Tout remeubler</button>
          )}
        </div>
      )}
      <p className="m3d-mentions">
        Images de synthèse non contractuelles · surfaces indicatives
        {synchro === "enregistre" ? " · enregistré dans votre compte" : synchro === "en_attente" ? " · enregistrement…" : synchro === "erreur" ? " · non enregistré dans votre compte (gardé sur cet appareil)" : ""}
      </p>
    </div>
  );
}

/** Une ligne sous le nom de la pièce : les meubles qui y sont posés (ou une invitation à l'aménager). */
function descriptionPiece(p: PieceMaquette, meubles: readonly MeublePlace[], parId: Map<string, ArticleCatalogue>): string {
  const noms = meubles
    .filter((m) => m.niveau === p.niveau && dansPolygone(m.x, m.y, p.polygone_m))
    .map((m) => parId.get(m.catalogue)?.nom)
    .filter((n): n is string => !!n);
  if (!noms.length) return "Pièce non meublée — « Meubler » la meuble automatiquement.";
  const uniques = [...new Set(noms)];
  return uniques.slice(0, 3).join(", ") + (uniques.length > 3 ? "…" : "");
}

/** Statut PMR d'une pièce d'eau dans la barre du bas. */
function libellePMR(c: CerclePMR | undefined): string {
  if (!c) return "";
  return c.ok ? " · PMR : cercle de 1,50 m libre" : ` · PMR : ${c.raison}`;
}
