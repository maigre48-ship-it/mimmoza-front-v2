// src/lib/maquette3d/depuisPlan.ts
// =============================================================================
// Plan lu (PDF vectoriel, DXF) → maquette 3D. Module PUR, testé par depuisPlan.test.ts.
//
// Entrée : la sortie `PlanReconnu` (mimmoza.plan-reconnu/1) du paquet importPlans du Studio, celui que le chat utilise
// déjà pour lire les plans (supabase/functions/_shared/importPlans, lu dans le navigateur par plans-navigateur/).
// Ce paquet donne, par niveau : les murs sur leur AXE avec leur épaisseur et leur nature (façade, refend, cloison),
// les ouvertures rattachées à un mur (centre, largeur, allège, hauteur), les pièces au NU des murs (nom, surface),
// le contour extérieur, l'altitude et la hauteur sous plafond — en mètres, x vers la droite, y vers le haut du plan.
//
// Escaliers : `niveaux[i].escaliers` (et une liste `escaliers` à la racine, avec un numéro de niveau) sont lus de façon
// TOLÉRANTE par escaliersPlan.ts et placés dans la maquette (volée droite, quart tournant, demi-tournant, hélice) ; les
// volées du paquet (mimmoza.plan-reconnu.escalier/1) liées par un palier y sont assemblées en un seul escalier. La scène
// découpe alors la trémie de l'étage, et « Meubler » ne propose plus d'escalier pour ces niveaux.
//
// Rien n'est inventé : une hauteur supposée par le paquet est signalée comme telle ; une pièce sans contour n'a pas
// de pastille ; un niveau sans contour ni mur est écarté. Les niveaux sont superposés par le CENTRE de leur contour
// extérieur (chaque page de plan a sa propre origine) : hypothèse signalée quand il y a plusieurs niveaux.
// =============================================================================

import {
  aire, cadre, libelleNiveau, type DalleMaquette, type Escalier, type Maquette, type MurMaquette, type NatureMur,
  type NiveauMaquette, type Ouverture, type PieceMaquette, type Pt, type TypeOuverture,
} from "./modele.ts";
import { lireEscaliersListe, listeEscaliers, memeEmprise, translaterEscalier, type EscalierPlan, type LectureEscalier } from "./escaliersPlan.ts";

type Obj = Record<string, unknown>;

export const VERSION_PLAN_RECONNU = "mimmoza.plan-reconnu/1";
/** Calque d'escalier (« A-ESCALIER », « 600 - Escaliers », « STAIRS »…) : ses traits ne sont jamais des murs. */
const CALQUE_ESCALIER = /escalier|stair|treppe/i;

export type ConversionPlan =
  | { readonly ok: true; readonly maquette: Maquette; readonly constats: readonly string[]; readonly statut: string }
  | { readonly ok: false; readonly erreur: string };

const estObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** `Valeur<T>` du paquet : { valeur, nature, source }. */
function val(v: unknown): unknown {
  return estObj(v) ? v["valeur"] : undefined;
}
function nombre(v: unknown): number | null {
  const x = val(v);
  return num(x) ? x : null;
}
function nature(v: unknown): string | null {
  return estObj(v) && typeof v["nature"] === "string" ? v["nature"] : null;
}
function point(v: unknown): Pt | null {
  return estObj(v) && num(v["x"]) && num(v["y"]) ? [v["x"], v["y"]] : null;
}
function contour(v: unknown): Pt[] | null {
  if (!Array.isArray(v)) return null;
  const pts = v.map(point);
  return pts.length >= 3 && pts.every((p): p is Pt => !!p) ? (pts as Pt[]) : null;
}

/** Type d'ouverture pour la maquette : un passage intérieur sans menuiserie est une baie libre → « porte » (vide). */
export function typeOuverture(type: unknown, enFacade: boolean): TypeOuverture {
  const t = typeof type === "string" ? type : "";
  if (t === "porte" || t === "porte-interieure") return "porte";
  if (!enFacade) return "porte";
  if (t === "fenetre") return "fenetre";
  return "baie"; // porte-fenêtre, baie vitrée
}

const arr = (v: number): number => Math.round(v * 1000) / 1000;

/** Convertit un `PlanReconnu` en maquette 3D. `titre` : nom du fichier, à défaut. */
export function maquetteDepuisPlanReconnu(plan: unknown, titre: string): ConversionPlan {
  if (!estObj(plan) || plan["version"] !== VERSION_PLAN_RECONNU) return { ok: false, erreur: "résultat de lecture inconnu" };
  const brutsNiveaux = Array.isArray(plan["niveaux"]) ? plan["niveaux"].filter(estObj) : [];
  const constats: string[] = [];

  interface NiveauLu {
    index: number;
    libelle: string;
    altitude: number | null;
    hsp: number;
    hspSupposee: boolean;
    hauteurEtage: number;
    murs: { a: Pt; b: Pt; ep: number; nature: NatureMur; id: string }[];
    ouvertures: { murId: string; centre: Pt; largeur: number; type: unknown; enFacade: boolean; allege: number | null; hauteur: number | null }[];
    pieces: { id: string; nom: string; surface: number | null; contour: Pt[] | null }[];
    contour: Pt[] | null;
    /** Index du niveau tel qu'écrit dans le plan (avant renumérotation) et rang dans la liste : pour la liste racine. */
    indexOrigine: number;
    rang: number;
    escaliers: unknown[];
  }

  const lus: NiveauLu[] = [];
  let mursEscalier = 0;
  brutsNiveaux.forEach((n, i) => {
    const murs = (Array.isArray(n["murs"]) ? n["murs"] : []).flatMap((m): NiveauLu["murs"] => {
      if (!estObj(m)) return [];
      // Traits d'un calque d'escalier lus comme murs (limons, nez de marche) : jamais un mur ; l'escalier est placé à part.
      if (typeof m["calque"] === "string" && CALQUE_ESCALIER.test(m["calque"])) { mursEscalier++; return []; }
      const a = point(m["a"]);
      const b = point(m["b"]);
      const ep = nombre(m["epaisseur"]);
      const nat = val(m["nature"]);
      if (!a || !b || Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.05) return [];
      const n2: NatureMur = nat === "facade" || nat === "refend" ? nat : "cloison";
      return [{ a, b, ep: ep && ep > 0.02 && ep < 1 ? ep : n2 === "cloison" ? 0.1 : 0.2, nature: n2, id: typeof m["id"] === "string" ? m["id"] : "" }];
    });
    const ouvertures = (Array.isArray(n["ouvertures"]) ? n["ouvertures"] : []).flatMap((o): NiveauLu["ouvertures"] => {
      if (!estObj(o)) return [];
      const c = point(o["centre"]);
      const l = nombre(o["largeur"]);
      if (!c || !l || l < 0.3 || l > 12 || typeof o["murId"] !== "string") return [];
      return [{ murId: o["murId"], centre: c, largeur: l, type: val(o["type"]), enFacade: o["enFacade"] === true, allege: nombre(o["allege"]), hauteur: nombre(o["hauteur"]) }];
    });
    const pieces = (Array.isArray(n["pieces"]) ? n["pieces"] : []).flatMap((p, k): NiveauLu["pieces"] => {
      if (!estObj(p)) return [];
      const nom = val(p["nom"]);
      return [{
        id: typeof p["id"] === "string" ? p["id"] : `piece-${i}-${k}`,
        nom: typeof nom === "string" && nom.trim() ? nom.trim() : "Pièce",
        surface: nombre(p["surfaceRetenue"]) ?? nombre(p["surface"]),
        contour: contour(p["contour"]),
      }];
    });
    const ctr = contour(n["contourExterieur"]);
    if (!murs.length && !ctr && !pieces.some((p) => p.contour)) return;
    const hsp = nombre(n["hauteurSousPlafond"]);
    lus.push({
      index: nombre(n["index"]) ?? i,
      libelle: typeof n["libelle"] === "string" && n["libelle"].trim() ? n["libelle"].trim().replace(/\s*\(supposé\)\s*$/i, "") : libelleNiveau(i),
      altitude: nature(n["altitude"]) === "lu" ? nombre(n["altitude"]) : null,
      hsp: hsp && hsp > 1.8 && hsp < 8 ? hsp : 2.5,
      hspSupposee: nature(n["hauteurSousPlafond"]) !== "lu",
      hauteurEtage: (() => { const h = nombre(n["hauteurEtage"]); return h && h > 2 && h < 10 ? h : 2.7; })(),
      murs, ouvertures, pieces, contour: ctr,
      indexOrigine: nombre(n["index"]) ?? i, rang: i, escaliers: listeEscaliers(n["escaliers"]),
    });
  });
  if (!lus.length) return { ok: false, erreur: "aucun mur ni aucune pièce n'a été reconnu sur ce plan" };
  if (mursEscalier) constats.push(`${mursEscalier} trait${mursEscalier > 1 ? "s" : ""} du calque d'escalier lu${mursEscalier > 1 ? "s" : ""} comme mur${mursEscalier > 1 ? "s" : ""} : ignoré${mursEscalier > 1 ? "s" : ""}.`);

  // Ordre des niveaux, numéros uniques (deux pages peuvent porter le même index supposé).
  lus.sort((a, b) => a.index - b.index);
  const nums = new Set<number>();
  for (const n of lus) {
    let k = Math.round(n.index);
    while (nums.has(k)) k++;
    nums.add(k);
    n.index = k;
  }

  // Superposition : centre du contour extérieur (ou des murs) de chaque niveau ramené sur celui du premier.
  const centreDe = (n: NiveauLu): [number, number] => {
    const pts = n.contour ?? (n.murs.length ? n.murs.flatMap((m) => [m.a, m.b]) : n.pieces.flatMap((p) => p.contour ?? []));
    const [x0, y0, x1, y1] = cadre(pts);
    return [(x0 + x1) / 2, (y0 + y1) / 2];
  };
  const ref = centreDe(lus[0]);
  if (lus.length > 1) constats.push("Les niveaux sont superposés par le centre de leur contour : vérifiez l'alignement d'un étage à l'autre.");

  // Altitudes : lues si le plan les donne, sinon empilées par hauteur d'étage.
  const niveaux: NiveauMaquette[] = [];
  let altitude = 0;
  lus.forEach((n, i) => {
    const alt = n.altitude ?? (i === 0 ? 0 : altitude);
    niveaux.push({ niveau: n.index, libelle: n.libelle, altitude_m: arr(alt), hauteur_m: n.hsp });
    altitude = alt + n.hauteurEtage;
  });
  if (lus.some((n) => n.hspSupposee)) constats.push(`Hauteur sous plafond non écrite sur le plan : ${lus[0].hsp.toFixed(2).replace(".", ",")} m supposée.`);

  const pieces: PieceMaquette[] = [];
  const murs: MurMaquette[] = [];
  const ouvertures: Ouverture[] = [];
  const dalles: DalleMaquette[] = [];
  const decalages = new Map<NiveauLu, (p: Pt) => Pt>();
  let sansContour = 0;
  for (const n of lus) {
    const [cx, cy] = centreDe(n);
    const dx = ref[0] - cx;
    const dy = ref[1] - cy;
    const t = (p: Pt): Pt => [arr(p[0] + dx), arr(p[1] + dy)];
    decalages.set(n, t);
    const parId = new Map(n.murs.map((m) => [m.id, m]));
    for (const m of n.murs) murs.push({ niveau: n.index, a: t(m.a), b: t(m.b), epaisseur_m: arr(m.ep), nature: m.nature });
    for (const o of n.ouvertures) {
      const mur = parId.get(o.murId);
      if (!mur) continue;
      const L = Math.hypot(mur.b[0] - mur.a[0], mur.b[1] - mur.a[1]);
      const ux = (mur.b[0] - mur.a[0]) / L;
      const uy = (mur.b[1] - mur.a[1]) / L;
      const h = o.largeur / 2;
      const type = typeOuverture(o.type, o.enFacade);
      ouvertures.push({
        niveau: n.index, type,
        a: t([o.centre[0] - ux * h, o.centre[1] - uy * h]), b: t([o.centre[0] + ux * h, o.centre[1] + uy * h]),
        ...(type === "fenetre" && o.allege !== null && o.allege >= 0 && o.allege < 2 ? { allege_m: o.allege } : {}),
        ...(o.hauteur !== null && o.hauteur > 0.5 && o.hauteur < 4 ? { hauteur_m: o.hauteur } : {}),
      });
    }
    n.pieces.forEach((p) => {
      if (!p.contour) { sansContour++; return; }
      const poly = p.contour.map(t);
      pieces.push({ id: `${n.index}-${p.id}`, titre: titrePiece(p.nom), fonction: p.nom.toLowerCase(), niveau: n.index, surface_m2: arr(p.surface ?? aire(poly)), polygone_m: poly });
    });
    if (n.contour) dalles.push({ niveau: n.index, polygone_m: n.contour.map(t) });
  }
  if (sansContour) constats.push(`${sansContour} pièce(s) lue(s) sans contour fermé : présentes dans les surfaces du plan, sans pastille sur la maquette.`);
  if (!pieces.length && dalles.length) {
    // Aucun contour de pièce : chaque niveau devient une seule surface, pour garder un sol et une pastille.
    for (const d of dalles) pieces.push({ id: `niveau-${d.niveau}`, titre: niveaux.find((x) => x.niveau === d.niveau)?.libelle ?? "Niveau", fonction: "", niveau: d.niveau, surface_m2: arr(aire(d.polygone_m)), polygone_m: d.polygone_m });
    constats.push("Aucune pièce fermée reconnue : la maquette montre les murs et la surface de chaque niveau.");
  }
  if (!pieces.length) return { ok: false, erreur: "le plan ne donne ni pièce fermée ni contour du bâtiment" };

  const niveauxGardes = niveaux.filter((n) => pieces.some((p) => p.niveau === n.niveau) || murs.some((m) => m.niveau === n.niveau));
  const escaliers = placerEscaliersDuPlan(plan["escaliers"], lus, decalages, niveauxGardes.map((n) => n.niveau), constats);

  const statut = typeof plan["statut"] === "string" ? plan["statut"] : "partiel";
  return {
    ok: true, statut, constats,
    maquette: {
      titre: titre.replace(/\.(pdf|dxf)$/i, "").slice(0, 120) || "Plan en 3D",
      niveaux: niveauxGardes,
      pieces, ouvertures, escaliers, meubles: [], murs, dalles, source: "plan",
    },
  };
}

/**
 * Escaliers du plan → escaliers de la maquette, sur leur niveau de DÉPART, dans le repère superposé.
 *  · lus sur chaque niveau (`niveaux[i].escaliers`) et dans la liste racine (`escaliers`, champ `niveau` = index du
 *    niveau dans le plan, à défaut son rang) ; invalides écartés avec leur motif ;
 *  · une volée qui DESCEND (vue depuis l'étage) est rattachée au niveau du dessous ;
 *  · un même escalier dessiné sur deux niveaux (départ au rez-de-chaussée, arrivée à l'étage) n'est gardé qu'une fois,
 *    sur le niveau du dessous ; deux escaliers de même emprise sur un niveau aussi ; pour les volées du paquet, le lien
 *    `superposeeA` (calculé dans le repère du plan) vaut aussi recouvrement ;
 *  · un escalier lu seulement sur le dernier niveau, sans escalier au niveau du dessous, est l'arrivée de celui-ci.
 */
function placerEscaliersDuPlan(
  racine: unknown, lus: readonly { index: number; indexOrigine: number; rang: number; escaliers: unknown[] }[],
  decalages: ReadonlyMap<unknown, (p: Pt) => Pt>, niveauxGardes: readonly number[], constats: string[],
): Escalier[] {
  interface Candidat { niveau: number; e: EscalierPlan; descend: boolean; ids: readonly string[]; superposeeA: readonly string[] }
  const candidats: Candidat[] = [];
  const motifs: string[] = [];
  const notes = new Set<string>();
  const prendre = (r: LectureEscalier, n: (typeof lus)[number] | undefined) => {
    if (!r.ok) { motifs.push(r.motif); return; }
    const niv = n ?? (r.niveau !== null ? lus.find((x) => x.indexOrigine === r.niveau) ?? lus.find((x) => x.rang === r.niveau) : lus.length === 1 ? lus[0] : undefined);
    if (!niv) { motifs.push(r.niveau === null ? "niveau de l'escalier non précisé" : `niveau ${r.niveau} absent du plan`); return; }
    const t = decalages.get(niv) ?? ((p: Pt) => p);
    r.notes.forEach((x) => notes.add(x));
    candidats.push({ niveau: niv.index, e: translaterEscalier(r.escalier, t), descend: r.descend, ids: r.ids ?? [], superposeeA: r.superposeeA ?? [] });
  };
  for (const n of lus) for (const r of lireEscaliersListe(n.escaliers)) prendre(r, n);
  for (const r of lireEscaliersListe(listeEscaliers(racine))) prendre(r, undefined);
  if (!candidats.length && !motifs.length) return [];

  const ordre = [...niveauxGardes].sort((a, b) => a - b);
  const dessous = (k: number): number | null => { const i = ordre.indexOf(k); return i > 0 ? ordre[i - 1] : null; };
  const dessus = (k: number): number | null => { const i = ordre.indexOf(k); return i >= 0 && i + 1 < ordre.length ? ordre[i + 1] : null; };
  const places: Escalier[] = [];
  const idsPlaces = new Map<Escalier, readonly string[]>();
  let doublons = 0;
  let rattaches = 0;
  let versNonDessine = 0;
  // Descentes d'abord ramenées sur leur niveau de départ, puis traitement du bas vers le haut.
  const tries = candidats
    .map((c) => (c.descend ? { ...c, niveau: dessous(c.niveau) ?? Number.NaN } : c))
    .filter((c) => { if (Number.isNaN(c.niveau)) { motifs.push("escalier descendant depuis le niveau le plus bas"); return false; } return true; })
    .filter((c) => { if (!ordre.includes(c.niveau)) { motifs.push("escalier sur un niveau sans mur ni pièce"); return false; } return true; })
    .sort((a, b) => a.niveau - b.niveau);
  // Même escalier : emprises qui se recouvrent, ou volées que le paquet dit superposées (`superposeeA`).
  const meme = (p: Escalier, c: Candidat): boolean =>
    memeEmprise(p.polygone_m, c.e.polygone_m) || (idsPlaces.get(p) ?? []).some((id) => c.superposeeA.includes(id));
  for (const c of tries) {
    let niveau = c.niveau;
    if (places.some((p) => p.niveau === niveau && meme(p, c))) { doublons++; continue; }
    const kb = dessous(niveau);
    if (kb !== null && places.some((p) => p.niveau === kb && meme(p, c))) { doublons++; continue; }
    if (dessus(niveau) === null) {
      if (kb !== null && !places.some((p) => p.niveau === kb) && !tries.some((x) => x.niveau === kb)) { niveau = kb; rattaches++; }
      else versNonDessine++;
    }
    const place: Escalier = { niveau, ...c.e };
    places.push(place);
    idsPlaces.set(place, c.ids);
  }

  if (places.length) constats.push(`${places.length} escalier${places.length > 1 ? "s" : ""} du plan placé${places.length > 1 ? "s" : ""} dans la maquette (trémie de l'étage découpée).`);
  if (doublons) constats.push(`${doublons} escalier${doublons > 1 ? "s" : ""} dessiné${doublons > 1 ? "s" : ""} sur deux niveaux : gardé${doublons > 1 ? "s" : ""} une seule fois, sur son niveau de départ.`);
  if (rattaches) constats.push(`${rattaches} escalier${rattaches > 1 ? "s" : ""} lu${rattaches > 1 ? "s" : ""} seulement sur le dernier niveau : rattaché${rattaches > 1 ? "s" : ""} au niveau du dessous, d'où il${rattaches > 1 ? "s" : ""} monte${rattaches > 1 ? "nt" : ""}.`);
  if (versNonDessine) constats.push(`${versNonDessine} escalier${versNonDessine > 1 ? "s" : ""} monte${versNonDessine > 1 ? "nt" : ""} vers un niveau non dessiné sur le plan.`);
  for (const n of notes) constats.push(`Escalier du plan : ${n}.`);
  if (motifs.length) {
    const uniques = [...new Set(motifs)];
    constats.push(`${motifs.length} escalier${motifs.length > 1 ? "s" : ""} du plan ignoré${motifs.length > 1 ? "s" : ""} (${uniques.join(" ; ")}) : ajoutez-le${motifs.length > 1 ? "s" : ""} avec « Aménager » si besoin.`);
  }
  return places;
}

/** « SEJOUR » → « Séjour » ; « CHAMBRE 1 » → « Chambre 1 » (accents usuels rétablis). */
export function titrePiece(nom: string): string {
  const bas = nom.trim().toLowerCase();
  const accents: Record<string, string> = {
    sejour: "séjour", "salle d'eau": "salle d'eau", entree: "entrée", degagement: "dégagement", cellier: "cellier",
    "salle a manger": "salle à manger", cuisine: "cuisine", wc: "WC", sdb: "salle de bains", sde: "salle d'eau",
  };
  let t = bas;
  for (const [k, v] of Object.entries(accents)) t = t.replace(new RegExp(`\\b${k}\\b`, "g"), v);
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** Résumé d'une ligne pour l'écran de chargement : niveaux, pièces, surface. */
export function resumeMaquettePlan(m: Maquette): string {
  const n = m.niveaux.length;
  const s = m.pieces.reduce((acc, p) => acc + p.surface_m2, 0);
  return `${n} niveau${n > 1 ? "x" : ""}, ${m.pieces.length} pièce${m.pieces.length > 1 ? "s" : ""}, ${s.toFixed(1).replace(".", ",")} m²`;
}
