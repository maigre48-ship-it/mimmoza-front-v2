// src/spaces/visite/bim/useVueBim.ts — MAQUETTE-BIM-1 (11/12/2026), MAQUETTE-BIM-2 (11/12/2026)
// =============================================================================
// Crochet de la vue « BIM » de la maquette 3D : quantitatif + chiffrage de la maquette (purs, src/lib/maquette3d-bim),
// recoloration de la scène par lot (matériaux d'origine restaurés à l'identique au retour en vue Maquette),
// lot mis en évidence, fiche de l'objet cliqué, DPGF complète. Ne modifie ni scene.ts ni VisiteMaquette3D.tsx :
// la scène est lue sur la visionneuse (accesVisionneuse.ts) et réappliquée toutes les 500 ms tant que la vue BIM est
// active (la visionneuse reconstruit ses maillages quand on change les finitions ou l'extérieur).
// MAQUETTE-BIM-2 : la fiche donne aussi la quantité et le montant de l'objet cliqué SEUL (ancre du tronçon, pièce, meuble),
// et le barème suit le coefficient régional du département de la parcelle choisie (exterieur.parcelle.insee).
// =============================================================================

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type * as THREE from "three";
import { libelleCourtNiveau, surfaceHabitable, type Maquette, type MeublePlace } from "../../../lib/maquette3d/modele";
import type { ReglagesExterieur } from "../../../lib/maquette3d/exterieur";
import type { Finitions } from "../../../lib/maquette3d/finitions";
import type { ArticleCatalogue } from "../../../lib/maquette3d/catalogue";
import type { Chiffrage, CodeLot } from "../../../lib/bim/contratChiffrage";
import type { Dpgf } from "../../../lib/bim/dpgf";
import { CLE_GRILLE_PRIX_DERNIER, lireGrillePubliee } from "../../../lib/bim/prixUtilisateurBim";
import {
  affichageVueBim, ancreObjet, chiffrerMaquette, COULEURS_LOTS, departementDeLaMaquette, dpgfDeLaMaquette, elementDuPoste, empreinteTexte, indexerPostes, marqueObjet, objetSous,
  partDeLigne, quantifierMaquette, rattacher, RecolorationBim, titreObjet,
  type ChiffrageBimMaquette, type LigneBim, type LotBim, type MarqueObjet, type PosteMaquette, type QuantitatifMaquette, type Rattachement, type TeinteBim,
} from "../../../lib/maquette3d-bim";
import { sceneDeVisionneuse, type SceneBim } from "./accesVisionneuse";

export interface OptionsVueBim {
  readonly maquette: Maquette;
  /** Référence de la VisionneuseMaquette (useRef de VueMaquette3D) — ou `scene` ci-dessous. */
  readonly visionneuse?: { readonly current: unknown } | null;
  /** Scène, caméra et toile données directement (autre visionneuse, tests). */
  readonly scene?: SceneBim | null;
  readonly exterieur?: ReglagesExterieur | null;
  readonly finitions?: Finitions | null;
  readonly meubles?: readonly MeublePlace[] | null;
  readonly catalogue?: readonly ArticleCatalogue[] | null;
  /** (a) Chiffrage du projet (Studio / useBimConversation) quand la maquette vient d'un projet chiffré. */
  readonly chiffrage?: Chiffrage | null;
  /** DPGF du projet avec les saisies de l'utilisateur (dpgfAvecSaisies(...).dpgf). */
  readonly dpgfProjet?: Dpgf | null;
  /** Vrai : la vue BIM est coupée (ex. pendant l'export « Images & film pro », qui lit les matériaux). */
  readonly inactif?: boolean;
  /** Stockage où lire la grille publiée par le Studio (défaut : localStorage). */
  readonly stockage?: { getItem(k: string): string | null } | null;
}

/** Part d'une ligne portée par l'objet cliqué seul (MAQUETTE-BIM-2). */
export interface PartFiche {
  readonly libelle: string;
  readonly quantite: number;
  /** Quantité de l'objet × prix unitaire de la ligne ; null si la ligne n'a pas de prix unitaire (non chiffrée). */
  readonly montantHT: number | null;
  /** L'objet porte toute la ligne (toiture entière, ensemble par logement…). */
  readonly ligneEntiere: boolean;
}

export interface FicheBim {
  readonly cle: string;
  readonly titre: string;
  readonly marque: MarqueObjet;
  readonly lot: LotBim | null;
  /** Lignes de l'objet, la principale d'abord. */
  readonly lignes: readonly LigneBim[];
  /** Part de chaque ligne (même ordre que `lignes`) portée par l'objet SEUL ; null : non isolable dans la ligne. */
  readonly parts: readonly (PartFiche | null)[];
  readonly postes: readonly PosteMaquette[];
  /** Objet hors marché de travaux (mobilier) ou sans correspondance : texte affiché à la place des lignes. */
  readonly message: string | null;
}

export interface VueBim {
  readonly actif: boolean;
  readonly basculer: () => void;
  readonly activer: (v: boolean) => void;
  /** Faux si la scène n'a pas pu être lue (visionneuse absente, WebGL coupé). */
  readonly disponible: boolean;
  readonly quantitatif: QuantitatifMaquette;
  readonly chiffrage: ChiffrageBimMaquette;
  readonly lotSelectionne: CodeLot | null;
  readonly choisirLot: (code: CodeLot | null) => void;
  readonly fiche: FicheBim | null;
  readonly fermerFiche: () => void;
  readonly dpgfOuverte: boolean;
  readonly ouvrirDpgf: (v: boolean) => void;
  readonly dpgf: Dpgf | null;
}

const QUANTITATIF_VIDE: QuantitatifMaquette = {
  postes: [], maison: true, logements: 1,
  typologie: { typologie: "maison", regle: "maison", raison: "aucune maquette", logements: 1, niveauxLogements: [], superposes: false }, hypotheses: [], nonQuantifie: [], empriseM2: 0, perimetreM: 0 };

function stockageParDefaut(): { getItem(k: string): string | null } | null {
  try { return typeof localStorage === "undefined" ? null : localStorage; } catch { return null; }
}

export function useVueBim(o: OptionsVueBim): VueBim {
  const [actif, setActif] = useState(false);
  const [disponible, setDisponible] = useState(true);
  const [lotSelectionne, setLot] = useState<CodeLot | null>(null);
  const [choix, setChoix] = useState<{ cle: string; marque: MarqueObjet; ancre: [number, number] | null } | null>(null);
  const [dpgfOuverte, setDpgfOuverte] = useState(false);
  // MAQUETTE-BIM-3 : même règle que le bouton (affichageVueBim) — en pause, matériaux d'origine restaurés.
  const actifReel = affichageVueBim(actif, !!o.inactif).recolorer;

  const grillePubliee = useMemo(() => {
    if (!actif) return null;
    try {
      const g = lireGrillePubliee((o.stockage ?? stockageParDefaut())?.getItem(CLE_GRILLE_PRIX_DERNIER) ?? null);
      return g && g.grille.length ? { grille: g.grille, emisLe: g.emisLe } : null;
    } catch { return null; }
  }, [actif, o.stockage]);

  // Calculé seulement en vue BIM (les meubles changent à chaque geste d'aménagement).
  const quantitatif = useMemo(
    () => (actif ? quantifierMaquette(o.maquette, { exterieur: o.exterieur, finitions: o.finitions, meubles: o.meubles, catalogue: o.catalogue }) : QUANTITATIF_VIDE),
    [actif, o.maquette, o.exterieur, o.finitions, o.meubles, o.catalogue],
  );
  // Département de la maquette : parcelle choisie (code INSEE) → coefficient régional du Studio sur le barème.
  const departement = departementDeLaMaquette(o.exterieur);
  const chiffrage = useMemo(
    () => chiffrerMaquette(quantitatif, { projet: o.chiffrage ? { chiffrage: o.chiffrage, dpgf: o.dpgfProjet ?? null } : null, grillePubliee, departement }),
    [quantitatif, o.chiffrage, o.dpgfProjet, grillePubliee, departement],
  );
  const index = useMemo(() => indexerPostes(quantitatif), [quantitatif]);
  const dpgf = useMemo(() => {
    if (!dpgfOuverte) return null;
    const empreinteModele = empreinteTexte(JSON.stringify([o.maquette.pieces, o.maquette.ouvertures, o.maquette.murs ?? null]));
    return dpgfDeLaMaquette(chiffrage, { empreinteModele, emisLe: new Date().toISOString(), surfaceHabitable: surfaceHabitable(o.maquette), projet: o.chiffrage ?? null });
  }, [dpgfOuverte, chiffrage, o.maquette, o.chiffrage]);

  // État lu par la boucle de recoloration (toujours le dernier rendu).
  const etat = useRef({ lotSelectionne, cle: choix?.cle ?? null, quantitatif, index, cache: new WeakMap<THREE.Mesh, Rattachement>(), o });
  if (etat.current.quantitatif !== quantitatif) etat.current.cache = new WeakMap();
  etat.current = { ...etat.current, lotSelectionne, cle: choix?.cle ?? null, quantitatif, index, o };
  const relancer = useRef<(() => void) | null>(null);

  const classer = useCallback((mesh: THREE.Mesh): TeinteBim | null => {
    const e = etat.current;
    const marque = marqueObjet(mesh);
    if (!marque) return null;
    let r = e.cache.get(mesh);
    if (!r) { r = rattacher(marque, e.quantitatif, e.index); e.cache.set(mesh, r); }
    const cle = cleObjet(mesh, marque);
    if (r.type !== "postes") return { couleur: "#cfcdd6", style: e.lotSelectionne ? "attenue" : "hors" };
    const lot = e.lotSelectionne && r.postes.some((p) => p.lot === e.lotSelectionne) ? e.lotSelectionne : r.postes[0].lot;
    if (e.cle === cle) return { couleur: COULEURS_LOTS[lot], style: "selection" };
    if (e.lotSelectionne && lot !== e.lotSelectionne) return { couleur: COULEURS_LOTS[lot], style: "attenue" };
    return { couleur: COULEURS_LOTS[lot], style: "plein" };
  }, []);

  useEffect(() => {
    if (!actifReel) return;
    const reco = new RecolorationBim();
    let courant: SceneBim | null = null;
    let detacher = (): void => {};
    const brancher = (s: SceneBim): (() => void) => {
      let appui: { x: number; y: number } | null = null;
      const bas = (ev: PointerEvent): void => { appui = ev.button === 0 ? { x: ev.clientX, y: ev.clientY } : null; };
      const haut = (ev: PointerEvent): void => {
        if (!appui || Math.hypot(ev.clientX - appui.x, ev.clientY - appui.y) > 6) return;
        appui = null;
        const r = s.toile.getBoundingClientRect();
        if (!r.width || !r.height) return;
        const ndc = { x: ((ev.clientX - r.left) / r.width) * 2 - 1, y: -((ev.clientY - r.top) / r.height) * 2 + 1 };
        const mesh = objetSous(s.scene, s.camera, ndc, (m) => marqueObjet(m) !== null);
        const marque = mesh ? marqueObjet(mesh) : null;
        setChoix(mesh && marque ? { cle: cleObjet(mesh, marque), marque, ancre: ancreObjet(mesh) } : null);
      };
      s.toile.addEventListener("pointerdown", bas);
      s.toile.addEventListener("pointerup", haut);
      return () => { s.toile.removeEventListener("pointerdown", bas); s.toile.removeEventListener("pointerup", haut); };
    };
    const tick = (): void => {
      const p = etat.current.o;
      const s = p.scene ?? sceneDeVisionneuse(p.visionneuse?.current);
      if (s?.scene !== courant?.scene) {
        reco.restaurer();
        detacher();
        courant = s;
        detacher = s ? brancher(s) : () => {};
        setDisponible(!!s);
      }
      if (courant) reco.appliquer(courant.scene, classer);
    };
    relancer.current = tick;
    tick();
    const id = setInterval(tick, 500);
    return () => {
      clearInterval(id);
      detacher();
      reco.restaurer();
      relancer.current = null;
    };
  }, [actifReel, classer]);

  useEffect(() => { relancer.current?.(); }, [lotSelectionne, choix, quantitatif]);
  useEffect(() => { if (!actif) { setChoix(null); setLot(null); setDpgfOuverte(false); } }, [actif]);

  const fiche = useMemo((): FicheBim | null => {
    if (!choix) return null;
    const r = rattacher(choix.marque, quantitatif, index);
    const titre = titreObjet(choix.marque, libelleCourtNiveau, (id) => o.maquette.pieces.find((p) => p.id === id)?.titre);
    if (r.type !== "postes") {
      return { cle: choix.cle, titre, marque: choix.marque, lot: null, lignes: [], parts: [], postes: [],
        message: r.type === "hors-dpgf" ? r.raison : "Élément sans correspondance dans la DPGF (décor, repère ou détail non chiffré)." };
    }
    const lignes: LigneBim[] = [];
    const parts: (PartFiche | null)[] = [];
    for (const p of r.postes) {
      const l = chiffrage.lignesParPoste[p.id];
      if (!l || lignes.includes(l)) continue;
      lignes.push(l);
      // L'objet seul : son élément dans le poste (même ligne), au prix unitaire de la ligne.
      const e = elementDuPoste(p, choix.marque, choix.ancre);
      parts.push(e ? { libelle: e.libelle, ligneEntiere: e.ligneEntiere, ...partDeLigne(l, e.quantite) } : null);
    }
    const lot = chiffrage.lots.find((l) => l.code === r.postes[0].lot) ?? null;
    return { cle: choix.cle, titre, marque: choix.marque, lot, lignes, parts, postes: r.postes, message: null };
  }, [choix, quantitatif, index, chiffrage, o.maquette]);

  return {
    actif, basculer: () => setActif((a) => !a), activer: setActif, disponible: disponible || !actifReel,
    quantitatif, chiffrage, lotSelectionne, choisirLot: (c) => setLot((x) => (x === c ? null : c)),
    fiche, fermerFiche: () => setChoix(null), dpgfOuverte, ouvrirDpgf: setDpgfOuverte, dpgf,
  };
}

/** Clé de sélection : un meuble entier (tous ses maillages), sinon le maillage. */
function cleObjet(mesh: THREE.Mesh, m: MarqueObjet): string {
  return m.meuble ? `meuble:${m.meuble}` : mesh.uuid;
}
