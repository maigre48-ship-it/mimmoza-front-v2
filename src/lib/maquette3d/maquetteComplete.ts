// src/lib/maquette3d/maquetteComplete.ts
// =============================================================================
// « Images & film pro » — instantané serveur de la maquette, module PUR (testé par maquetteComplete.test.ts).
//
// Le rendu (Blender → Unreal) tourne sur une autre machine : au moment de la commande, on dépose à côté du .glb
// un fichier « maquette-complete.json » qui fige ce que l'utilisateur voit (aménagement, finitions, extérieur),
// alors que ces réglages ne vivent sinon que dans le navigateur (localStorage) :
//   { format: "mimmozia.maquette-complete", version: 1, maquette: <maquette-3d.json v1>, meubles, finitions,
//     exterieur, cree_le, empreinte_glb: "sha256:…" }
// Aussi ici : le REPÈRE du .glb (extras du nœud racine), la porte d'entrée, les chemins du bucket « maquettes ».
// Aucune dépendance à three.js ni au DOM (crypto.subtle : navigateur et Node ≥ 20).
// =============================================================================

import { dansPolygone, estExterieure, troncons, type Maquette, type MeublePlace, type Pt } from "./modele";
import type { Finitions } from "./finitions";
import { orientation, type Orientation, type ReglagesExterieur } from "./exterieur";
import { placementPourRendu, type PlacementParcelle } from "./parcelle";

export const FORMAT_MAQUETTE_COMPLETE = "mimmozia.maquette-complete";
export const FICHIER_MAQUETTE_COMPLETE = "maquette-complete.json";
export const FORMAT_MAQUETTE_GLB = "mimmozia.maquette-glb";
export const BUCKET_MAQUETTES = "maquettes";

/** Axes RÉELS de la scène three.js exportée (glTF : Y vers le haut, main droite ; aucune conversion). */
export const REPERE_GLB =
  "x = est, y = haut, z = sud (repère three.js = repère glTF, main droite, Y vers le haut). " +
  "Point du plan de la maquette (x_m, y_m, altitude) → glb (x_m, altitude, −y_m). Nord = −z.";
export const ORIGINE_GLB =
  "(0, 0, 0) = origine (0, 0) du plan de maquette-3d.json (repère de l'architecte, non géoréférencé), à l'altitude 0 " +
  "des niveaux : le plancher fini de chaque niveau est à y = altitude_m ; le dessus du terrain est 20 cm sous le " +
  "plancher du niveau le plus bas.";

export interface PorteEntree {
  readonly niveau: number;
  /** Milieu du seuil, dans le repère du .glb : [x, y (altitude du plancher), z]. */
  readonly position_m: readonly [number, number, number];
  /** Côté vers lequel la porte s'ouvre sur le dehors. */
  readonly orientation: Orientation;
  /** Largeur de la baie (m). */
  readonly largeur_m: number;
}

const RE_ENTREE = /entr[ée]e|hall|vestibule|sas/i;

/**
 * Porte d'entrée : porte d'un mur de façade du niveau le plus bas ; côté dehors = côté sans pièce intérieure.
 * Plusieurs portes : celle qui donne sur une entrée (hall, vestibule) ; sinon la plus large. null : aucune.
 */
export function porteEntree(m: Pick<Maquette, "pieces" | "ouvertures" | "murs" | "niveaux">): PorteEntree | null {
  const bas = [...m.niveaux].sort((a, b) => a.niveau - b.niveau)[0];
  if (!bas) return null;
  const candidates: { p: PorteEntree; entree: boolean }[] = [];
  for (const t of troncons(m, bas.niveau)) {
    if (t.type !== "porte" || !t.exterieur) continue;
    const L = Math.hypot(t.b[0] - t.a[0], t.b[1] - t.a[1]);
    if (L < 0.3) continue;
    const nx = -(t.b[1] - t.a[1]) / L;
    const ny = (t.b[0] - t.a[0]) / L;
    const mx = (t.a[0] + t.b[0]) / 2;
    const my = (t.a[1] + t.b[1]) / 2;
    const d = (t.epaisseur ?? 0.22) / 2 + 0.2;
    const interieure = (k: 1 | -1) => m.pieces.find((p) => p.niveau === bas.niveau && !estExterieure(p) && dansPolygone(mx + k * nx * d, my + k * ny * d, p.polygone_m)) ?? null;
    const plus = interieure(1);
    const moins = interieure(-1);
    if (plus && moins) continue; // mur mitoyen de deux pièces : pas une porte sur le dehors
    const k = plus ? -1 : 1;
    const dedans = plus ?? moins;
    candidates.push({
      p: { niveau: bas.niveau, position_m: [arr(mx), arr(bas.altitude_m), arr(-my)], orientation: orientation(k * nx, k * ny), largeur_m: arr(L) },
      entree: !!dedans && RE_ENTREE.test(`${dedans.fonction} ${dedans.titre}`),
    });
  }
  candidates.sort((a, b) => Number(b.entree) - Number(a.entree) || b.p.largeur_m - a.p.largeur_m);
  return candidates[0]?.p ?? null;
}

const arr = (v: number): number => {
  const r = Math.round(v * 1000) / 1000;
  return r === 0 ? 0 : r;
};

/** Extras du nœud racine du .glb : format, unité, repère, origine, niveaux, porte d'entrée. */
export function extrasRacine(m: Maquette, o: { readonly cree_le: string; readonly maquette_id?: string | null }): Record<string, unknown> {
  return {
    format: FORMAT_MAQUETTE_GLB,
    version: 1,
    unite: "m",
    repere: REPERE_GLB,
    origine: ORIGINE_GLB,
    titre: m.titre,
    ...(o.maquette_id ? { maquette_id: o.maquette_id } : {}),
    source: m.source,
    cree_le: o.cree_le,
    niveaux: [...m.niveaux].sort((a, b) => a.niveau - b.niveau).map((n) => ({ niveau: n.niveau, libelle: n.libelle, altitude_m: n.altitude_m, hauteur_m: n.hauteur_m })),
    porte_entree: porteEntree(m),
  };
}

// ───────────── maquette-3d.json (format mimmozia.maquette-3d v1, relu par lireMaquette) ─────────────

const pt = (p: Pt): [number, number] => [p[0], p[1]];

/** Maquette en mémoire → maquette-3d.json v1 (format existant, inchangé ; aménagement d'ORIGINE dans « meubles »). */
export function maquetteVersFichier(m: Maquette): Record<string, unknown> {
  return {
    format: "mimmozia.maquette-3d",
    version: 1,
    titre: m.titre,
    niveaux: m.niveaux.map((n) => ({ niveau: n.niveau, libelle: n.libelle, altitude_m: n.altitude_m, hauteur_m: n.hauteur_m })),
    pieces: m.pieces.map((p) => ({ id: p.id, titre: p.titre, fonction: p.fonction, niveau: p.niveau, surface_m2: p.surface_m2, polygone_m: p.polygone_m.map(pt) })),
    ouvertures: m.ouvertures.map((o) => ({
      niveau: o.niveau, type: o.type, a: pt(o.a), b: pt(o.b),
      ...(o.allege_m !== undefined ? { allege_m: o.allege_m } : {}), ...(o.hauteur_m !== undefined ? { hauteur_m: o.hauteur_m } : {}),
    })),
    escaliers: m.escaliers.map((e) => ({
      niveau: e.niveau, polygone_m: e.polygone_m.map(pt), montee: pt(e.montee),
      // Compléments (forme, hélice, quart tournant, marches, hauteurs) : relus par lireMaquette, gardés à l'export.
      ...(e.forme ? { forme: e.forme } : {}), ...(e.tournant ? { tournant: e.tournant } : {}),
      ...(e.largeur_m !== undefined ? { largeur_m: e.largeur_m } : {}), ...(e.rotation ? { rotation: e.rotation } : {}),
      ...(e.marches !== undefined ? { marches: e.marches } : {}), ...(e.palier_m !== undefined ? { palier_m: e.palier_m } : {}), ...(e.depart_m !== undefined ? { depart_m: e.depart_m } : {}),
      ...(e.arrivee_m !== undefined ? { arrivee_m: e.arrivee_m } : {}), ...(e.centre_m ? { centre_m: pt(e.centre_m) } : {}),
      ...(e.rayon_m !== undefined ? { rayon_m: e.rayon_m } : {}),
    })),
    meubles: m.meubles.map((x) => ({ ...x })),
    ...(m.murs?.length ? { murs: m.murs.map((x) => ({ niveau: x.niveau, a: pt(x.a), b: pt(x.b), epaisseur_m: x.epaisseur_m, nature: x.nature })) } : {}),
    ...(m.dalles?.length ? { dalles: m.dalles.map((d) => ({ niveau: d.niveau, polygone_m: d.polygone_m.map(pt) })) } : {}),
    ...(m.finitions && Object.keys(m.finitions).length ? { finitions: m.finitions } : {}),
    ...(m.exterieur ? { exterieur: m.exterieur } : {}),
  };
}

export interface MaquetteComplete {
  readonly format: typeof FORMAT_MAQUETTE_COMPLETE;
  readonly version: 1;
  readonly maquette: Record<string, unknown>;
  /** Aménagement EFFECTIF (celui affiché, sauvegarde de l'appareil comprise). */
  readonly meubles: readonly MeublePlace[];
  readonly finitions: Finitions;
  readonly exterieur: ReglagesExterieur;
  /** Parcelle réelle et son contour PLACÉ dans le repère de la maquette (null : pas de parcelle). */
  readonly parcelle_placee: PlacementParcelle | null;
  readonly cree_le: string;
  readonly empreinte_glb: string;
}

export function maquetteComplete(p: {
  readonly maquette: Maquette; readonly meubles: readonly MeublePlace[]; readonly finitions: Finitions;
  readonly exterieur: ReglagesExterieur; readonly cree_le: string; readonly empreinte_glb: string;
}): MaquetteComplete {
  return {
    format: FORMAT_MAQUETTE_COMPLETE,
    version: 1,
    maquette: maquetteVersFichier(p.maquette),
    meubles: p.meubles.map((m) => ({ ...m })),
    finitions: p.finitions,
    exterieur: p.exterieur,
    parcelle_placee: placementPourRendu(p.exterieur.parcelle),
    cree_le: p.cree_le,
    empreinte_glb: p.empreinte_glb,
  };
}

// ───────────── empreinte et chemins du bucket « maquettes » ─────────────

/** « sha256:<64 hex> » des octets du .glb. */
export async function empreinteSha256(octets: ArrayBuffer | Uint8Array): Promise<string> {
  const donnees = octets instanceof Uint8Array ? octets : new Uint8Array(octets);
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", donnees as Uint8Array<ArrayBuffer>));
  return `sha256:${Array.from(h, (o) => o.toString(16).padStart(2, "0")).join("")}`;
}

/** Identifiant de maquette sûr pour un chemin de stockage (lettres, chiffres, _ et -). */
export function idMaquetteSur(id: string): string {
  const s = id.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);
  return s || "maquette";
}

/** « 20261211T081500Z » (UTC). */
export function horodatage(d: Date): string {
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

export interface CheminsMaquette {
  /** <user_id>/<maquette_id>/<horodatage>-<empreinte8>.glb */
  readonly glb: string;
  /** <user_id>/<maquette_id>/<horodatage>-<empreinte8>/maquette-complete.json */
  readonly json: string;
}

/** Chemins dans le bucket privé « maquettes » (le premier dossier est TOUJOURS l'identifiant du compte). */
export function cheminsMaquette(userId: string, maquetteId: string, date: Date, empreinte: string): CheminsMaquette {
  const e8 = empreinte.replace(/^sha256:/, "").slice(0, 8);
  const base = `${userId}/${idMaquetteSur(maquetteId)}/${horodatage(date)}-${e8}`;
  return { glb: `${base}.glb`, json: `${base}/${FICHIER_MAQUETTE_COMPLETE}` };
}
