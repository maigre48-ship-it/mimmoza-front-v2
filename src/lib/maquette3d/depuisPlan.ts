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
// Rien n'est inventé : une hauteur supposée par le paquet est signalée comme telle ; une pièce sans contour n'a pas
// de pastille ; un niveau sans contour ni mur est écarté. Les niveaux sont superposés par le CENTRE de leur contour
// extérieur (chaque page de plan a sa propre origine) : hypothèse signalée quand il y a plusieurs niveaux.
// =============================================================================

import {
  aire, cadre, libelleNiveau, type DalleMaquette, type Maquette, type MurMaquette, type NatureMur,
  type NiveauMaquette, type Ouverture, type PieceMaquette, type Pt, type TypeOuverture,
} from "./modele";

type Obj = Record<string, unknown>;

export const VERSION_PLAN_RECONNU = "mimmoza.plan-reconnu/1";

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
  }

  const lus: NiveauLu[] = [];
  brutsNiveaux.forEach((n, i) => {
    const murs = (Array.isArray(n["murs"]) ? n["murs"] : []).flatMap((m): NiveauLu["murs"] => {
      if (!estObj(m)) return [];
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
    });
  });
  if (!lus.length) return { ok: false, erreur: "aucun mur ni aucune pièce n'a été reconnu sur ce plan" };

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
  let sansContour = 0;
  for (const n of lus) {
    const [cx, cy] = centreDe(n);
    const dx = ref[0] - cx;
    const dy = ref[1] - cy;
    const t = (p: Pt): Pt => [arr(p[0] + dx), arr(p[1] + dy)];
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

  const statut = typeof plan["statut"] === "string" ? plan["statut"] : "partiel";
  return {
    ok: true, statut, constats,
    maquette: {
      titre: titre.replace(/\.(pdf|dxf)$/i, "").slice(0, 120) || "Plan en 3D",
      niveaux: niveaux.filter((n) => pieces.some((p) => p.niveau === n.niveau) || murs.some((m) => m.niveau === n.niveau)),
      pieces, ouvertures, escaliers: [], meubles: [], murs, dalles, source: "plan",
    },
  };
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
