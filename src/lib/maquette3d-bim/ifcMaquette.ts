// src/lib/maquette3d-bim/ifcMaquette.ts — M09-M11-BIM-1 (18/12/2026)
// =============================================================================
// EXPORT IFC 4 (STEP texte pur, ISO 10303-21) de la MAQUETTE PROPOSÉE par M07, sans aucune dépendance (module PUR :
// ni three.js, ni web-ifc, ni DOM, ni réseau, ni horloge — la date est fournie par l'appelant).
//
// Entrée : la `Maquette` que redessine dossierDepuisProposition (même bâtiment que les plans M08 et que la DPGF M12b) :
// niveaux, pièces, murs (façade / refend / cloison), dalles (avec trémies), ouvertures, escaliers.
// Sortie : IfcProject → IfcSite → IfcBuilding → IfcBuildingStorey (un par niveau), et dans chaque niveau :
//   · IfcWall (extrusion du rectangle de l'axe du mur à son épaisseur), Pset_WallCommon (IsExternal, LoadBearing :
//     façades et refends porteurs, cloisons non porteuses — HYPOTHÈSE, la même que le prédimensionnement M11) ;
//   · IfcSlab FLOOR (contour de la dalle extrudé vers le bas, trémies percées) et une IfcSlab ROOF au-dessus du dernier niveau ;
//   · IfcOpeningElement + IfcDoor / IfcWindow (IfcRelVoidsElement / IfcRelFillsElement) posés dans le mur qui les porte ;
//   · IfcStair (marches extrudées : volée droite, et demi-tournant — deux volées et palier intermédiaire,
//     PLANS-CONFORMES-2 ; autres formes : emprise seule, dite) ;
//   · IfcSpace par pièce (surface en Qto_SpaceBaseQuantities) et IfcZone par logement (A01, B12…).
// Réserve écrite DANS le fichier (FILE_DESCRIPTION, description du projet, Pset « Mimmoza_Reserves ») :
// « Maquette indicative, LOD 200, à reprendre par un BET / architecte ».
// Identifiants IFC (GlobalId) : 22 caractères de l'alphabet IFC, DÉTERMINISTES (empreinte de la maquette + clé de
// l'objet) : la même maquette donne le même fichier à l'octet (même chemin, même empreinte sha256).
// Contrôle de syntaxe : ifcControle.ts (en-tête, références, identifiants) — appelé par la production avant dépôt.
// =============================================================================

import { geometrieDemiTournant, type DalleMaquette, type Maquette, type MurMaquette, type Ouverture, type Pt } from "../maquette3d/modele.ts";

export const SCHEMA_IFC = "IFC4" as const;
export const VERSION_IFC_MAQUETTE = "ifc-maquette/1" as const;
export const RESERVE_IFC = "Maquette indicative, LOD 200, à reprendre par un BET / architecte";
export const NOM_FICHIER_IFC = "maquette-bim.ifc";
/** Épaisseur de dalle retenue quand l'écart entre niveaux ne la donne pas (m). */
export const DALLE_IFC_DEFAUT_M = 0.2;

export interface OptionsIfc {
  /** Empreinte de la maquette (graine des identifiants IFC). */
  readonly empreinte: string;
  /** Date d'émission ISO (AAAA-MM-JJ…), écrite dans FILE_NAME. */
  readonly emisLe: string;
  readonly titre: string;
  /** Lignes écrites dans le Pset « Mimmoza_Reserves » du projet (en plus de la réserve LOD 200). */
  readonly reserves?: readonly string[];
}

export interface ResumeIfc {
  readonly schema: typeof SCHEMA_IFC;
  readonly entites: number;
  readonly niveaux: number;
  readonly murs: number;
  readonly dalles: number;
  readonly portes: number;
  readonly fenetres: number;
  readonly escaliers: number;
  readonly espaces: number;
  readonly logements: number;
  /** Ouvertures du dessin qu'aucun mur ne porte (non exportées, dites). */
  readonly ouvertures_sans_mur: number;
  readonly constats: readonly string[];
}

export interface FichierIfc { readonly texte: string; readonly resume: ResumeIfc }

// ── Écriture STEP ──────────────────────────────────────────────────────────

const ALPHABET_GUID = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$";

function fnv32(s: string, graine: number): number {
  let h = graine >>> 0;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  // Brassage final (les clés voisines « mur:1 », « mur:2 » ne doivent pas donner des identifiants voisins).
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b) >>> 0; h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35) >>> 0; h ^= h >>> 16;
  return h >>> 0;
}

/** GlobalId IFC (22 caractères : 2 bits puis 21 × 6 bits = 128 bits) tiré d'un texte. Pur, déterministe. */
export function guidIfc(cle: string): string {
  const mots = [0x811c9dc5, 0x01234567, 0x89abcdef, 0x5bd1e995].map((g, i) => fnv32(`${i}|${cle}`, g));
  let bits = "";
  for (const m of mots) bits += m.toString(2).padStart(32, "0");
  let s = ALPHABET_GUID[parseInt(bits.slice(0, 2), 2)];
  for (let i = 2; i < 128; i += 6) s += ALPHABET_GUID[parseInt(bits.slice(i, i + 6), 2)];
  return s;
}

/** Chaîne STEP : apostrophes doublées, barre oblique inverse doublée, tout caractère hors ASCII imprimable en \X2\hhhh\X0\. */
export function texteStep(t: string): string {
  let o = "";
  let large = "";
  const vider = () => { if (large) { o += `\\X2\\${large}\\X0\\`; large = ""; } };
  for (const ch of t) {
    const c = ch.codePointAt(0)!;
    if (c >= 32 && c <= 126) {
      vider();
      o += ch === "'" ? "''" : ch === "\\" ? "\\\\" : ch;
    } else if (c > 0xffff) {
      vider(); o += "?";
    } else if (c < 32) {
      vider(); o += " ";
    } else large += c.toString(16).toUpperCase().padStart(4, "0");
  }
  vider();
  return `'${o}'`;
}

/** Réel STEP (toujours un point décimal ; 0,1 mm de résolution). */
export function reelStep(v: number): string {
  const r = Math.round(v * 10_000) / 10_000;
  const s = String(Object.is(r, -0) ? 0 : r);
  return /[.eE]/.test(s) ? s : `${s}.`;
}

class Ecrivain {
  private lignes: string[] = [];
  private guids = new Set<string>();
  private readonly graine: string;
  constructor(graine: string) { this.graine = graine; }
  /** Ajoute une entité, renvoie sa référence « #n ». */
  e(type: string, ...attributs: string[]): string {
    this.lignes.push(`${type}(${attributs.join(",")})`);
    return `#${this.lignes.length}`;
  }
  guid(cle: string): string {
    let g = guidIfc(`${this.graine}|${cle}`);
    for (let n = 1; this.guids.has(g); n++) g = guidIfc(`${this.graine}|${cle}|${n}`);
    this.guids.add(g);
    return `'${g}'`;
  }
  get nombre(): number { return this.lignes.length; }
  donnees(): string { return this.lignes.map((l, i) => `#${i + 1}=${l};`).join("\n"); }
}

const liste = (xs: readonly string[]) => `(${xs.join(",")})`;
const T = texteStep;
const R = reelStep;
const $ = "$";
const bool = (b: boolean) => `IFCBOOLEAN(${b ? ".T." : ".F."})`;

// ── Géométrie plane ────────────────────────────────────────────────────────

const sub = (a: Pt, b: Pt): [number, number] => [a[0] - b[0], a[1] - b[1]];
const longueur = (v: readonly [number, number]) => Math.hypot(v[0], v[1]);
function aireSignee(p: readonly Pt[]): number {
  let s = 0;
  for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1]; }
  return s / 2;
}
const aireAbs = (p: readonly Pt[]) => Math.abs(aireSignee(p));
function propre(p: readonly Pt[]): Pt[] {
  const q: Pt[] = [];
  for (const x of p) if (!q.length || longueur(sub(x, q[q.length - 1])) > 1e-4) q.push(x);
  if (q.length > 1 && longueur(sub(q[0], q[q.length - 1])) <= 1e-4) q.pop();
  return q;
}
/** Mur porteur d'une ouverture : même niveau, ouverture sur l'axe du mur (à l'épaisseur près), dans sa longueur. */
export function murDeLOuverture(o: Ouverture, murs: readonly MurMaquette[]): { index: number; debut: number; largeur: number } | null {
  let meilleur: { index: number; debut: number; largeur: number; d: number } | null = null;
  murs.forEach((m, index) => {
    if (m.niveau !== o.niveau) return;
    const v = sub(m.b, m.a), L = longueur(v);
    if (L < 1e-3) return;
    const u: [number, number] = [v[0] / L, v[1] / L];
    const proj = (p: Pt) => { const w = sub(p, m.a); return { s: w[0] * u[0] + w[1] * u[1], d: Math.abs(w[0] * u[1] - w[1] * u[0]) }; };
    const pa = proj(o.a), pb = proj(o.b);
    const tol = Math.max(m.epaisseur_m / 2 + 0.05, 0.12);
    if (pa.d > tol || pb.d > tol) return;
    const s0 = Math.min(pa.s, pb.s), s1 = Math.max(pa.s, pb.s);
    if (s0 < -0.05 || s1 > L + 0.05 || s1 - s0 < 0.2) return;
    const d = pa.d + pb.d;
    if (!meilleur || d < meilleur.d) meilleur = { index, debut: Math.max(0, s0), largeur: Math.min(L, s1) - Math.max(0, s0), d };
  });
  if (!meilleur) return null;
  const { index, debut, largeur } = meilleur;
  return { index, debut, largeur };
}

/** Code du logement d'une pièce (« 0-b1n0/A01-sejour » → « A01 ») et sa typologie (« … · A01 (T4) » → « T4 » ;
 *  PMR-OUVERTURE-1 : aussi « … · A01 (T4, LLS, accessible PMR) » → « T4 »). */
export function logementDeLaPiece(id: string, titre: string): { code: string; typologie: string | null } | null {
  const m = /\/([A-Z]{1,3}\d{2,3})-/.exec(id);
  if (!m) return null;
  const t = /\((T\d+(?:\s?bis)?)[,)]/.exec(titre);
  return { code: m[1], typologie: t ? t[1] : null };
}

// ── Export ─────────────────────────────────────────────────────────────────

/** Maquette → fichier IFC 4 (texte STEP). Pur, déterministe. Lève si la maquette n'a aucun niveau. */
export function ifcDepuisMaquette(m: Maquette, o: OptionsIfc): FichierIfc {
  if (!m.niveaux.length) throw new Error("maquette sans niveau : IFC non produit");
  const w = new Ecrivain(o.empreinte);
  const constats: string[] = [];
  const niveaux = [...m.niveaux].sort((a, b) => a.niveau - b.niveau);
  const epDalle = (i: number): number => {
    const n = niveaux[i], s = niveaux[i + 1] ?? niveaux[i - 1];
    if (!s) return DALLE_IFC_DEFAUT_M;
    const e = i + 1 < niveaux.length ? s.altitude_m - n.altitude_m - n.hauteur_m : n.altitude_m - s.altitude_m - s.hauteur_m;
    return e > 0.05 && e < 0.6 ? e : DALLE_IFC_DEFAUT_M;
  };

  // Repères, contexte, unités.
  const pt3 = (x: number, y: number, z: number) => w.e("IFCCARTESIANPOINT", `(${R(x)},${R(y)},${R(z)})`);
  const pt2 = (x: number, y: number) => w.e("IFCCARTESIANPOINT", `(${R(x)},${R(y)})`);
  const dir3 = (x: number, y: number, z: number) => w.e("IFCDIRECTION", `(${R(x)},${R(y)},${R(z)})`);
  const dir2 = (x: number, y: number) => w.e("IFCDIRECTION", `(${R(x)},${R(y)})`);
  const origine = pt3(0, 0, 0);
  const axeZ = dir3(0, 0, 1);
  const axeX = dir3(1, 0, 0);
  const repereMonde = w.e("IFCAXIS2PLACEMENT3D", origine, axeZ, axeX);
  const nord = dir2(0, 1);
  const ctx = w.e("IFCGEOMETRICREPRESENTATIONCONTEXT", $, T("Model"), "3", "1.E-05", repereMonde, nord);
  const corps = w.e("IFCGEOMETRICREPRESENTATIONSUBCONTEXT", T("Body"), T("Model"), "*", "*", "*", "*", ctx, $, ".MODEL_VIEW.", $);
  const unites = w.e("IFCUNITASSIGNMENT", liste([
    w.e("IFCSIUNIT", "*", ".LENGTHUNIT.", $, ".METRE."),
    w.e("IFCSIUNIT", "*", ".AREAUNIT.", $, ".SQUARE_METRE."),
    w.e("IFCSIUNIT", "*", ".VOLUMEUNIT.", $, ".CUBIC_METRE."),
    w.e("IFCSIUNIT", "*", ".PLANEANGLEUNIT.", $, ".RADIAN."),
  ]));
  const projet = w.e("IFCPROJECT", w.guid("projet"), $, T(o.titre.slice(0, 120)), T(`${RESERVE_IFC}.`), $, T("Maquette proposée Mimmoza"), T("Esquisse"), liste([ctx]), unites);

  const placement = (rel: string, x: number, y: number, z: number, dx = 1, dy = 0): string =>
    w.e("IFCLOCALPLACEMENT", rel, w.e("IFCAXIS2PLACEMENT3D", pt3(x, y, z), axeZ, Math.abs(dx - 1) < 1e-9 && Math.abs(dy) < 1e-9 ? axeX : dir3(dx, dy, 0)));
  const plSite = placement($, 0, 0, 0);
  const plBat = placement(plSite, 0, 0, 0);
  const forme = (items: readonly string[], type = "SweptSolid") =>
    w.e("IFCPRODUCTDEFINITIONSHAPE", $, $, liste([w.e("IFCSHAPEREPRESENTATION", corps, T("Body"), T(type), liste(items))]));
  const polyligne = (p: readonly Pt[]) => w.e("IFCPOLYLINE", liste([...p, p[0]].map(([x, y]) => pt2(x, y))));
  const profil = (contour: readonly Pt[], trous: readonly (readonly Pt[])[] = []) => {
    const c = aireSignee(contour) < 0 ? [...contour].reverse() : contour;
    if (!trous.length) return w.e("IFCARBITRARYCLOSEDPROFILEDEF", ".AREA.", $, polyligne(c));
    return w.e("IFCARBITRARYPROFILEDEFWITHVOIDS", ".AREA.", $, polyligne(c), liste(trous.map((t) => polyligne(aireSignee(t) > 0 ? [...t].reverse() : t))));
  };
  const extrusion = (pr: string, z: number, h: number, x = 0, y = 0) =>
    w.e("IFCEXTRUDEDAREASOLID", pr, w.e("IFCAXIS2PLACEMENT3D", pt3(x, y, z), $, $), axeZ, R(h));
  const rectangle = (cx: number, cy: number, dx: number, dy: number) =>
    w.e("IFCRECTANGLEPROFILEDEF", ".AREA.", $, w.e("IFCAXIS2PLACEMENT2D", pt2(cx, cy), $), R(dx), R(dy));

  // Site (contour de la parcelle, mince plaque sous la dalle basse) et bâtiment.
  const parcelle = m.parcelle_m && m.parcelle_m.length >= 3 ? propre(m.parcelle_m) : null;
  const z0 = -(epDalle(0)) - 0.05;
  const site = w.e("IFCSITE", w.guid("site"), $, T("Terrain"), T(parcelle ? `Parcelle du projet, ${Math.round(aireAbs(parcelle))} m² dessinés (repère local en mètres, non géoréférencé)` : "Parcelle non transmise"), $, plSite,
    parcelle && parcelle.length >= 3 ? forme([extrusion(profil(parcelle), z0 - 0.02, 0.02)]) : $, $, ".ELEMENT.", $, $, $, $, $);
  const batiment = w.e("IFCBUILDING", w.guid("batiment"), $, T("Bâtiment proposé"), T("Plots de la maquette proposée regroupés dans un seul bâtiment IFC"), $, plBat, $, T(o.titre.slice(0, 120)), ".ELEMENT.", $, $, $);
  w.e("IFCRELAGGREGATES", w.guid("rel:projet-site"), $, $, $, projet, liste([site]));
  w.e("IFCRELAGGREGATES", w.guid("rel:site-batiment"), $, $, $, site, liste([batiment]));

  // Matériaux (hypothèses, les mêmes que le prédimensionnement M11).
  const beton = w.e("IFCMATERIAL", T("Béton armé (hypothèse)"), $, T("Structure"));
  const platre = w.e("IFCMATERIAL", T("Cloison en plaques de plâtre (hypothèse)"), $, T("Cloisons"));
  const menuiserie = w.e("IFCMATERIAL", T("Menuiserie (non spécifiée)"), $, T("Menuiseries"));
  const parMateriau = new Map<string, string[]>([[beton, []], [platre, []], [menuiserie, []]]);
  const psets: { cle: string; nom: string; objets: string[]; props: [string, string][] }[] = [];
  const pset = (cle: string, nom: string, props: [string, string][], objet: string) => {
    const k = `${nom}|${props.map(([a, b]) => `${a}=${b}`).join("|")}`;
    const x = psets.find((p) => p.cle === k);
    if (x) x.objets.push(objet); else psets.push({ cle: k, nom, objets: [objet], props });
  };
  const quantites: { objet: string; nom: string; q: string[] }[] = [];

  let nbMurs = 0, nbDalles = 0, nbPortes = 0, nbFenetres = 0, nbEscaliers = 0, nbEspaces = 0, sansMur = 0;
  const etages: string[] = [];
  const logements = new Map<string, { typologie: string | null; espaces: string[] }>();

  niveaux.forEach((n, i) => {
    const plN = placement(plBat, 0, 0, n.altitude_m);
    const etage = w.e("IFCBUILDINGSTOREY", w.guid(`niveau:${n.niveau}`), $, T(n.libelle.slice(0, 60)), $, $, plN, $, T(`Niveau ${n.niveau}`), ".ELEMENT.", R(n.altitude_m));
    etages.push(etage);
    const contenus: string[] = [];
    const espaces: string[] = [];
    const e = epDalle(i);

    // Dalles du niveau (plancher bas au rez-de-chaussée).
    const dalles: DalleMaquette[] = (m.dalles ?? []).filter((d) => d.niveau === n.niveau);
    dalles.forEach((d, k) => {
      const c = propre(d.polygone_m);
      if (c.length < 3) return;
      const trous = (d.trous_m ?? []).map(propre).filter((t) => t.length >= 3);
      const dalle = w.e("IFCSLAB", w.guid(`dalle:${n.niveau}:${k}`), $, T(d.nature === "balcon" ? `Balcon ${n.libelle}` : `${i === 0 ? "Plancher bas" : "Plancher"} ${n.libelle}`), $, $, placement(plN, 0, 0, 0),
        forme([extrusion(profil(c, trous), -e, e)]), $, d.nature === "balcon" ? ".FLOOR." : i === 0 ? ".BASESLAB." : ".FLOOR.");
      contenus.push(dalle); parMateriau.get(beton)!.push(dalle); nbDalles++;
      pset("slab", "Pset_SlabCommon", [["IsExternal", bool(d.nature === "balcon")], ["LoadBearing", bool(true)]], dalle);
      quantites.push({ objet: dalle, nom: "Qto_SlabBaseQuantities", q: [
        w.e("IFCQUANTITYLENGTH", T("Depth"), $, $, R(e), $),
        w.e("IFCQUANTITYAREA", T("NetArea"), $, $, R(aireAbs(c) - trous.reduce((s, t) => s + aireAbs(t), 0)), $),
      ] });
    });
    // Toiture au-dessus du dernier niveau : mêmes contours que les dalles de ce niveau (hors balcons).
    if (i === niveaux.length - 1) {
      dalles.filter((d) => d.nature !== "balcon").forEach((d, k) => {
        const c = propre(d.polygone_m);
        if (c.length < 3) return;
        const toit = w.e("IFCSLAB", w.guid(`toiture:${k}`), $, T("Toiture (forme non dessinée : dalle plate de principe)"), $, $, placement(plN, 0, 0, 0),
          forme([extrusion(profil(c), n.hauteur_m, e)]), $, ".ROOF.");
        contenus.push(toit); parMateriau.get(beton)!.push(toit); nbDalles++;
        pset("roof", "Pset_SlabCommon", [["IsExternal", bool(true)], ["LoadBearing", bool(true)]], toit);
      });
    }
    if (!dalles.length) constats.push(`${n.libelle} : aucune dalle dessinée, plancher non exporté.`);

    // Murs.
    const murs = (m.murs ?? []).filter((x) => x.niveau === n.niveau);
    if (!murs.length) constats.push(`${n.libelle} : aucun mur explicite dans la maquette, murs non exportés.`);
    const refsMurs: { ref: string; pl: string; mur: MurMaquette; L: number }[] = [];
    murs.forEach((mu, k) => {
      const v = sub(mu.b, mu.a), L = longueur(v);
      if (L < 0.05) return;
      const pl = placement(plN, mu.a[0], mu.a[1], 0, v[0] / L, v[1] / L);
      const lib = mu.nature === "facade" ? "Mur de façade" : mu.nature === "refend" ? "Mur de refend" : "Cloison";
      const mur = w.e("IFCWALL", w.guid(`mur:${n.niveau}:${k}`), $, T(`${lib} ${n.libelle}`), $, $, pl,
        forme([extrusion(rectangle(L / 2, 0, L, mu.epaisseur_m), 0, n.hauteur_m)]), $, mu.nature === "cloison" ? ".PARTITIONING." : ".SOLIDWALL.");
      contenus.push(mur); nbMurs++;
      parMateriau.get(mu.nature === "cloison" ? platre : beton)!.push(mur);
      pset(`mur:${mu.nature}`, "Pset_WallCommon", [["IsExternal", bool(mu.nature === "facade")], ["LoadBearing", bool(mu.nature !== "cloison")]], mur);
      quantites.push({ objet: mur, nom: "Qto_WallBaseQuantities", q: [
        w.e("IFCQUANTITYLENGTH", T("Length"), $, $, R(L), $),
        w.e("IFCQUANTITYLENGTH", T("Width"), $, $, R(mu.epaisseur_m), $),
        w.e("IFCQUANTITYLENGTH", T("Height"), $, $, R(n.hauteur_m), $),
      ] });
      refsMurs.push({ ref: mur, pl, mur: mu, L });
    });

    // Ouvertures : percement du mur porteur, puis la menuiserie dans le percement.
    m.ouvertures.filter((x) => x.niveau === n.niveau).forEach((ou, k) => {
      const porteur = murDeLOuverture(ou, refsMurs.map((x) => x.mur));
      if (!porteur) { sansMur++; return; }
      const mu = refsMurs[porteur.index];
      const allege = ou.type === "fenetre" ? Math.max(0, ou.allege_m ?? 1) : 0;
      const hauteur = Math.min(ou.hauteur_m ?? (ou.type === "porte" ? 2.1 : ou.type === "baie" ? 2.15 : 1.25), Math.max(0.3, n.hauteur_m - allege - 0.05));
      const larg = porteur.largeur;
      const plO = placement(mu.pl, porteur.debut + larg / 2, 0, allege);
      const ep = mu.mur.epaisseur_m;
      const percement = w.e("IFCOPENINGELEMENT", w.guid(`percement:${n.niveau}:${k}`), $, T("Percement"), $, $, plO,
        forme([extrusion(rectangle(0, 0, larg, ep + 0.1), 0, hauteur)]), $, ".OPENING.");
      w.e("IFCRELVOIDSELEMENT", w.guid(`rel:vide:${n.niveau}:${k}`), $, $, $, mu.ref, percement);
      const plM = placement(plO, 0, 0, 0);
      const geo = forme([extrusion(rectangle(0, 0, larg, Math.min(0.07, ep)), 0, hauteur)]);
      const nom = ou.type === "porte" ? (mu.mur.nature === "facade" ? "Porte extérieure" : "Porte intérieure") : ou.type === "baie" ? "Baie vitrée" : "Fenêtre";
      const menuis = ou.type === "porte"
        ? w.e("IFCDOOR", w.guid(`porte:${n.niveau}:${k}`), $, T(nom), $, $, plM, geo, $, R(hauteur), R(larg), ".DOOR.", ".NOTDEFINED.", $)
        : w.e("IFCWINDOW", w.guid(`fenetre:${n.niveau}:${k}`), $, T(nom), $, $, plM, geo, $, R(hauteur), R(larg), ".WINDOW.", ".NOTDEFINED.", $);
      if (ou.type === "porte") nbPortes++; else nbFenetres++;
      w.e("IFCRELFILLSELEMENT", w.guid(`rel:remplit:${n.niveau}:${k}`), $, $, $, percement, menuis);
      contenus.push(menuis); parMateriau.get(menuiserie)!.push(menuis);
      if (ou.type !== "porte") pset("win", "Pset_WindowCommon", [["IsExternal", bool(mu.mur.nature === "facade")]], menuis);
      else pset(`door:${mu.mur.nature === "facade"}`, "Pset_DoorCommon", [["IsExternal", bool(mu.mur.nature === "facade")]], menuis);
    });

    // Escaliers (du niveau vers le suivant).
    m.escaliers.filter((x) => x.niveau === n.niveau).forEach((es, k) => {
      const p = propre(es.polygone_m);
      if (p.length < 3) return;
      const suivant = niveaux[i + 1];
      const montee = suivant ? suivant.altitude_m - n.altitude_m : n.hauteur_m;
      const items: string[] = [];
      const [ux, uy] = (() => { const L = Math.hypot(es.montee[0], es.montee[1]) || 1; return [es.montee[0] / L, es.montee[1] / L]; })();
      if ((es.forme ?? "droit") === "droit" && p.length === 4) {
        // Volée droite : longueur selon la montée, largeur perpendiculaire, marches extrudées en escalier.
        const proj = p.map((q) => q[0] * ux + q[1] * uy), perp = p.map((q) => -q[0] * uy + q[1] * ux);
        const s0 = Math.min(...proj), s1 = Math.max(...proj), t0 = Math.min(...perp), t1 = Math.max(...perp);
        const nM = Math.max(2, Math.min(30, es.marches ?? Math.round(montee / 0.18)));
        const giron = (s1 - s0) / nM, hM = montee / nM, larg = t1 - t0, tm = (t0 + t1) / 2;
        const ang = Math.atan2(uy, ux);
        for (let j = 0; j < nM; j++) {
          const s = s0 + giron * (j + 0.5);
          const cx = s * ux - tm * uy, cy = s * uy + tm * ux;
          const prof = w.e("IFCRECTANGLEPROFILEDEF", ".AREA.", $, w.e("IFCAXIS2PLACEMENT2D", pt2(cx, cy), dir2(Math.cos(ang), Math.sin(ang))), R(giron), R(larg));
          items.push(extrusion(prof, 0, hM * (j + 1)));
        }
      } else if (es.forme === "demi_tournant" && es.tournant && p.length === 4) {
        // PLANS-CONFORMES-2 : demi-tournant = marches des deux volées et palier intermédiaire, extrudés depuis le sol
        // du niveau (géométrie partagée avec la 3D et le contrôle PMR : geometrieDemiTournant).
        const g = geometrieDemiTournant(es, montee);
        const hM = montee / g.contremarches;
        for (const b of [...g.blocs, g.blocPalier]) {
          const prof = w.e("IFCRECTANGLEPROFILEDEF", ".AREA.", $, w.e("IFCAXIS2PLACEMENT2D", pt2(b.centre[0], b.centre[1]), dir2(b.direction[0], b.direction[1])), R(b.giron), R(b.largeur));
          items.push(extrusion(prof, 0, hM * b.rang));
        }
      } else {
        items.push(extrusion(profil(p), 0, 0.05));
        constats.push(`${n.libelle} : escalier de forme « ${es.forme} » exporté par son emprise seule.`);
      }
      const esc = w.e("IFCSTAIR", w.guid(`escalier:${n.niveau}:${k}`), $, T(`Escalier ${n.libelle}`), $, $, placement(plN, 0, 0, 0), forme(items), $,
        (es.forme ?? "droit") === "droit" ? ".STRAIGHT_RUN_STAIR." : es.forme === "demi_tournant" && es.tournant ? ".HALF_TURN_STAIR." : ".NOTDEFINED.");
      contenus.push(esc); parMateriau.get(beton)!.push(esc); nbEscaliers++;
    });

    // Pièces → espaces ; logements → zones.
    m.pieces.filter((x) => x.niveau === n.niveau).forEach((pi, k) => {
      const p = propre(pi.polygone_m);
      if (p.length < 3) return;
      const esp = w.e("IFCSPACE", w.guid(`espace:${pi.id}:${k}`), $, T(pi.id.slice(0, 60)), $, $, placement(plN, 0, 0, 0),
        forme([extrusion(profil(p), 0, n.hauteur_m)]), T(pi.titre.slice(0, 120)), ".ELEMENT.", ".INTERNAL.", $);
      espaces.push(esp); nbEspaces++;
      quantites.push({ objet: esp, nom: "Qto_SpaceBaseQuantities", q: [
        w.e("IFCQUANTITYAREA", T("NetFloorArea"), $, $, R(pi.surface_m2), $),
        w.e("IFCQUANTITYLENGTH", T("Height"), $, $, R(n.hauteur_m), $),
      ] });
      const lg = logementDeLaPiece(pi.id, pi.titre);
      if (lg) {
        const x = logements.get(lg.code) ?? { typologie: lg.typologie, espaces: [] };
        x.espaces.push(esp); logements.set(lg.code, x);
      }
    });

    if (contenus.length) w.e("IFCRELCONTAINEDINSPATIALSTRUCTURE", w.guid(`rel:contenu:${n.niveau}`), $, $, $, liste(contenus), etage);
    if (espaces.length) w.e("IFCRELAGGREGATES", w.guid(`rel:espaces:${n.niveau}`), $, $, $, etage, liste(espaces));
  });
  w.e("IFCRELAGGREGATES", w.guid("rel:batiment-niveaux"), $, $, $, batiment, liste(etages));

  for (const [code, lg] of [...logements].sort(([a], [b]) => a.localeCompare(b))) {
    const zone = w.e("IFCZONE", w.guid(`logement:${code}`), $, T(`Logement ${code}`), $, T("Logement"), T(`${code}${lg.typologie ? ` (${lg.typologie})` : ""}`));
    w.e("IFCRELASSIGNSTOGROUP", w.guid(`rel:logement:${code}`), $, $, $, liste(lg.espaces), $, zone);
  }
  for (const [mat, objets] of parMateriau) if (objets.length) w.e("IFCRELASSOCIATESMATERIAL", w.guid(`rel:materiau:${mat}`), $, $, $, liste(objets), mat);
  psets.forEach((p, k) => {
    const ps = w.e("IFCPROPERTYSET", w.guid(`pset:${k}`), $, T(p.nom), $, liste(p.props.map(([a, b]) => w.e("IFCPROPERTYSINGLEVALUE", T(a), $, b, $))));
    w.e("IFCRELDEFINESBYPROPERTIES", w.guid(`rel:pset:${k}`), $, $, $, liste(p.objets), ps);
  });
  quantites.forEach((q, k) => {
    const eq = w.e("IFCELEMENTQUANTITY", w.guid(`qto:${k}`), $, T(q.nom), $, T("Mesuré sur la maquette proposée"), liste(q.q));
    w.e("IFCRELDEFINESBYPROPERTIES", w.guid(`rel:qto:${k}`), $, $, $, liste([q.objet]), eq);
  });
  if (sansMur) constats.push(`${sansMur} ouverture(s) du dessin sans mur porteur reconnu : non exportée(s).`);
  const reserves = [RESERVE_IFC, ...(o.reserves ?? [])].slice(0, 12);
  const psR = w.e("IFCPROPERTYSET", w.guid("pset:reserves"), $, T("Mimmoza_Reserves"), $,
    liste(reserves.map((r, k) => w.e("IFCPROPERTYSINGLEVALUE", T(`Reserve${k + 1}`), $, `IFCTEXT(${T(r.slice(0, 400))})`, $))));
  w.e("IFCRELDEFINESBYPROPERTIES", w.guid("rel:pset:reserves"), $, $, $, liste([projet]), psR);

  const date = /^\d{4}-\d{2}-\d{2}/.test(o.emisLe) ? `${o.emisLe.slice(0, 10)}T00:00:00` : "2026-01-01T00:00:00";
  const texte = [
    "ISO-10303-21;",
    "HEADER;",
    `FILE_DESCRIPTION((${T("ViewDefinition [NotAssigned]")},${T(`Comment [${RESERVE_IFC}]`)}),'2;1');`,
    `FILE_NAME(${T(NOM_FICHIER_IFC)},${T(date)},(${T("Mimmoza")}),(${T("Mimmoza")}),${T(VERSION_IFC_MAQUETTE)},${T("Mimmoza mission-plans-v1")},${T("")});`,
    `FILE_SCHEMA((${T(SCHEMA_IFC)}));`,
    "ENDSEC;",
    "DATA;",
    w.donnees(),
    "ENDSEC;",
    "END-ISO-10303-21;",
    "",
  ].join("\n");
  return {
    texte,
    resume: {
      schema: SCHEMA_IFC, entites: w.nombre, niveaux: niveaux.length, murs: nbMurs, dalles: nbDalles, portes: nbPortes, fenetres: nbFenetres,
      escaliers: nbEscaliers, espaces: nbEspaces, logements: logements.size, ouvertures_sans_mur: sansMur, constats: constats.slice(0, 12),
    },
  };
}
