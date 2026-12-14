// supabase/functions/_shared/urbanisme/enveloppe.ts
// =============================================================
// URBA-1 — ENVELOPPE CONSTRUCTIBLE INDICATIVE, calculée par le CODE à partir des règles extraites (regles.ts) et du
// contour cadastral. Module PUR. La géométrie des reculs reprend la MÉTHODE du site
// (src/spaces/promoteur/plan2d/plan.buildableEnvelope.ts : découpe par demi-plans, prudente sur parcelle concave) ;
// ce fichier du site ne peut pas être importé tel quel par Deno (imports sans extension), d'où `retraitParDemiPlans`.
//
// Ce n'est NI un projet NI un contrôle de conformité : c'est un plafond théorique, sous hypothèses écrites, avec la
// règle qui le LIMITE expliquée. Toute valeur retenue « par prudence » (règle ambiguë, valeurs par bande) le dit.
// =============================================================

import { plusRestrictive, type CleRegle, type RegleExtraite } from './regles.ts';
// URBA-2 : façade sur rue, gabarit sur rue (bandes, hauteur relative à la voie), valeurs graphiques — types seulement.
import type { Voirie } from './voirie.ts';
import type { Gabarit } from './gabarit.ts';
import type { CleGraphique } from './graphiques.ts';

type Vec2 = { x: number; y: number };
export type Geometrie = { type: 'Polygon'; coordinates: number[][][] } | { type: 'MultiPolygon'; coordinates: number[][][][] };

// Allègement de copilot-chat (piste 1, 14/12) : la constante vit dans hauteurEtage.ts (seule partie de ce fichier
// atteinte par le chat) ; réexportée ici à l'identique.
import { HAUTEUR_ETAGE_M } from './hauteurEtage.ts';
export { HAUTEUR_ETAGE_M };

export interface ContrainteCalculee { regle: string; valeur: number; detail: string }

export interface Enveloppe {
  statut: 'calculee' | 'partielle' | 'impossible';
  surface_terrain_m2: number | null;
  source_surface: string | null;
  recul_applique_m: number | null;
  emprise_max_m2: number | null;
  emprise_limitante: string | null;
  emprise_candidats: ContrainteCalculee[];
  hauteur_max_m: number | null;
  hauteur_limitante: string | null;
  hauteur_candidats: ContrainteCalculee[];
  niveaux: number | null;
  surface_plancher_brute_m2: number | null;
  /** Phrases prêtes à l'emploi : quelles règles limitent, et pourquoi. */
  explications: string[];
  hypotheses: string[];
  manquants: string[];
  /** URBA-2 — façade sur rue retenue (arêtes du contour), ou null si non identifiée. */
  facade: { aretes: number[]; voie: string | null; largeur_voie_m: number | null; methode_largeur: string | null; segments: number[][][] } | null;
  /** URBA-2 — reculs effectivement appliqués (façade / autres limites). */
  reculs: { voie_m: number | null; limites_m: number | null; mode: 'facade_identifiee' | 'pourtour' | 'aucun' };
  /** URBA-2 — bandes de constructibilité (épannelage) calculées sur l'enveloppe. */
  bandes: BandeCalculee[];
  /** URBA-2 — hauteur relative à la largeur de voie, si la règle existe et la largeur est connue. */
  hauteur_voie: { regle: string; largeur_m: number; methode_largeur: string | null; hauteur_m: number } | null;
  /** URBA-2 — polygone de l'emprise constructible (intérieur des reculs) en WGS 84 [lon, lat], anneau fermé. */
  polygone: number[][] | null;
}

export interface BandeCalculee {
  nom: string;
  profondeur_debut_m: number;
  profondeur_fin_m: number | null;
  aire_m2: number;
  hauteur_max_m: number | null;
  niveaux: number | null;
  source: string;
}

const arrondi = (v: number, p = 0) => { const k = 10 ** p; return Math.round(v * k) / k; };

/** Anneau extérieur du plus grand polygone, projeté en mètres (projection locale équirectangulaire, suffisante à l'échelle d'une parcelle). */
export function anneauMetres(g: Geometrie | null | undefined): Vec2[] | null {
  return anneauEtRepere(g)?.anneau ?? null;
}

/** URBA-2 — anneau en mètres ET son repère (origine = premier sommet), pour revenir en WGS 84 et projeter d'autres objets. */
export function anneauEtRepere(g: Geometrie | null | undefined): { anneau: Vec2[]; lon0: number; lat0: number; kx: number; ky: number } | null {
  if (!g) return null;
  const anneaux = g.type === 'Polygon' ? [g.coordinates[0]] : g.type === 'MultiPolygon' ? g.coordinates.map((p) => p[0]) : [];
  const valides = anneaux.filter((a) => Array.isArray(a) && a.length >= 4);
  if (!valides.length) return null;
  const projeter = (a: number[][]) => {
    const [lon0, lat0] = a[0];
    const kx = 111_320 * Math.cos((lat0 * Math.PI) / 180), ky = 110_574;
    const pts = a.map(([lon, lat]) => ({ x: (lon - lon0) * kx, y: (lat - lat0) * ky }));
    const [p0, pn] = [pts[0], pts[pts.length - 1]];
    return { anneau: Math.abs(p0.x - pn.x) < 1e-6 && Math.abs(p0.y - pn.y) < 1e-6 ? pts.slice(0, -1) : pts, lon0, lat0, kx, ky };
  };
  return valides.map(projeter).sort((a, b) => aire(b.anneau) - aire(a.anneau))[0];
}

export function aire(p: readonly Vec2[]): number {
  let s = 0;
  for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a.x * b.y - b.x * a.y; }
  return Math.abs(s) / 2;
}

/**
 * Polygone en retrait de `d` mètres sur toutes ses faces : intersection des demi-plans intérieurs de chaque arête
 * (Sutherland-Hodgman). Exact sur un terrain convexe ; sur un terrain concave le résultat est PLUS PETIT que le
 * vrai retrait (jamais plus grand) — même compromis que l'enveloppe du site. [] si rien ne reste.
 */
export function retraitParDemiPlans(poly: readonly Vec2[], d: number): Vec2[] {
  if (poly.length < 3) return [];
  let s = 0;
  for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; s += a.x * b.y - b.x * a.y; }
  const ccw = s > 0 ? poly.slice() : poly.slice().reverse();
  let res: Vec2[] = ccw.slice();
  for (let i = 0; i < ccw.length && res.length >= 3; i++) {
    const a = ccw[i], b = ccw[(i + 1) % ccw.length];
    const lx = b.x - a.x, ly = b.y - a.y, l = Math.hypot(lx, ly);
    if (l < 1e-9) continue;
    const n = { x: -ly / l, y: lx / l };
    const o = { x: a.x + n.x * d, y: a.y + n.y * d };
    const f = (p: Vec2) => (p.x - o.x) * n.x + (p.y - o.y) * n.y;
    const suivant: Vec2[] = [];
    for (let k = 0; k < res.length; k++) {
      const p = res[k], q = res[(k + 1) % res.length], fp = f(p), fq = f(q);
      if (fp >= 0) suivant.push(p);
      if ((fp >= 0) !== (fq >= 0)) { const t = fp / (fp - fq); suivant.push({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t }); }
    }
    res = suivant;
  }
  return res.length >= 3 ? res : [];
}

/** URBA-2 — retrait PAR ARÊTE : `distances[i]` s'applique à l'arête i (sommet i → i+1). Même méthode prudente. */
export function retraitParAretes(poly: readonly Vec2[], distances: readonly number[]): Vec2[] {
  if (poly.length < 3) return [];
  let s = 0;
  for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; s += a.x * b.y - b.x * a.y; }
  const sens = s > 0 ? 1 : -1;
  let res: Vec2[] = poly.slice();
  for (let i = 0; i < poly.length && res.length >= 3; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const lx = b.x - a.x, ly = b.y - a.y, l = Math.hypot(lx, ly);
    if (l < 1e-9) continue;
    const n = { x: (-ly / l) * sens, y: (lx / l) * sens }; // normale intérieure
    res = couperDemiPlan(res, (p) => (p.x - a.x) * n.x + (p.y - a.y) * n.y - (distances[i] ?? 0));
  }
  return res.length >= 3 ? res : [];
}

/** Garde la partie du polygone où f(p) ≥ 0 (f affine). */
export function couperDemiPlan(poly: readonly Vec2[], f: (p: Vec2) => number): Vec2[] {
  const out: Vec2[] = [];
  for (let k = 0; k < poly.length; k++) {
    const p = poly[k], q = poly[(k + 1) % poly.length], fp = f(p), fq = f(q);
    if (fp >= 0) out.push(p);
    if ((fp >= 0) !== (fq >= 0)) { const t = fp / (fp - fq); out.push({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t }); }
  }
  return out.length >= 3 ? out : [];
}

/** URBA-3 — vrai si le polygone est convexe (tous les virages dans le même sens ; sommets alignés ignorés). */
export function estConvexe(poly: readonly Vec2[]): boolean {
  let signe = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], c = poly[(i + 2) % poly.length];
    const z = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(z) < 1e-3) continue;
    const s = z > 0 ? 1 : -1;
    if (signe === 0) signe = s;
    else if (s !== signe) return false;
  }
  return true;
}

function distanceSegment(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
  const t = l2 < 1e-12 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function dansPolygone(p: Vec2, poly: readonly Vec2[]): boolean {
  let dedans = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) dedans = !dedans;
  }
  return dedans;
}

export interface ZoneEchantillonnee { aire: number; pas: number; cellules: Vec2[] }

/**
 * URBA-3 — zone à l'intérieur des reculs d'un terrain CONCAVE : centres des cellules d'une grille, dans le terrain, à
 * une distance ≥ distances[i] de CHAQUE arête i (distance au SEGMENT, c'est-à-dire à la limite elle-même).
 * L'intersection des demi-plans (retraitParAretes) est exacte sur un terrain convexe mais VIDE ou presque sur un
 * terrain en L, en V ou en drapeau : constaté sur Ascain AP 350 (0 m² pour 1 487 m², rejeu du 02/12/2026).
 * Pas de grille : au plus `maxCellules` cellules sur l'emprise du terrain, jamais moins de 0,25 m.
 */
export function zoneParEchantillonnage(poly: readonly Vec2[], distances: readonly number[], maxCellules = 60_000): ZoneEchantillonnee {
  if (poly.length < 3) return { aire: 0, pas: 0, cellules: [] };
  const xs = poly.map((q) => q.x), ys = poly.map((q) => q.y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const pas = Math.max(0.25, Math.sqrt(((x1 - x0) * (y1 - y0)) / maxCellules));
  const cellules: Vec2[] = [];
  for (let y = y0 + pas / 2; y < y1; y += pas) {
    for (let x = x0 + pas / 2; x < x1; x += pas) {
      const p = { x, y };
      if (!dansPolygone(p, poly)) continue;
      let ok = true;
      for (let i = 0; i < poly.length && ok; i++) if (distanceSegment(p, poly[i], poly[(i + 1) % poly.length]) < (distances[i] ?? 0)) ok = false;
      if (ok) cellules.push(p);
    }
  }
  return { aire: cellules.length * pas * pas, pas, cellules };
}

/**
 * URBA-3 — recul sur voie PAR FAÇADE quand le règlement le fait dépendre de la largeur de la voie
 * (« 5 m … des voies dont la plate-forme ne dépasse pas 10 m » / « 10 m … des autres voies », Ascain UC 6 p. 26).
 * Bornes de la largeur : chaussée BD TOPO (minorante) ≤ plate-forme ≤ distance entre alignements (cadastre).
 * Petite valeur seulement si la borne HAUTE est sous le seuil ; grande valeur si la borne BASSE le dépasse ;
 * sinon la plus forte, par prudence (et dit). Null si la règle n'a pas cette forme.
 */
export function reculVoieSelonLargeur(
  r: RegleExtraite | undefined,
  f: { largeur_chaussee_m?: number | null; largeur_alignements_m?: number | null },
): { valeur: number; note: string } | null {
  if (!r) return null;
  const align = r.valeurs.filter((v) => v.mesure !== 'axe de la voie');
  const RE_SEUIL = /(?:plate-?forme|largeur|emprise)[^.;]{0,40}?(?:ne\s+d[ée]passe\s+pas|inf[ée]rieure?\s+(?:ou\s+[ée]gale?\s+)?[àa]|au\s+plus\s+[ée]gale?\s+[àa]|≤)\s*(\d+(?:[.,]\d+)?)\s*m/i;
  const petite = align.map((v) => ({ v, m: RE_SEUIL.exec(v.citation.extrait ?? '') })).find((x) => x.m);
  const autre = align.find((v) => v !== petite?.v && /autres\s+voies/i.test(v.citation.extrait ?? ''));
  if (!petite || !autre) return null;
  const seuil = Number(petite.m![1].replace(',', '.'));
  const haut = f.largeur_alignements_m ?? null, bas = f.largeur_chaussee_m ?? null;
  if (haut !== null && haut <= seuil) return { valeur: petite.v.valeur, note: `voie de ${haut} m au plus entre alignements (≤ ${seuil} m) : ${petite.v.valeur} m` };
  if (bas !== null && bas > seuil) return { valeur: autre.valeur, note: `chaussée de ${bas} m (> ${seuil} m) : ${autre.valeur} m` };
  return { valeur: Math.max(petite.v.valeur, autre.valeur), note: `plate-forme entre ${bas ?? '?'} m (chaussée) et ${haut ?? '?'} m (alignements), seuil ${seuil} m non tranché : ${Math.max(petite.v.valeur, autre.valeur)} m par prudence` };
}

/** Valeur d'une règle utilisable pour le calcul, et la façon dont elle a été retenue. */
export function valeurDeCalcul(r: RegleExtraite | undefined): { valeur: number; note: string | null } | null {
  if (!r || r.statut === 'non_reglementee') return null;
  // URBA-3 : plus de 3 valeurs distinctes « applicables » = lecture trop dispersée (Paris UG : 9 hauteurs, de 3 à 37 m) ;
  // la plus restrictive n'aurait aucun sens : aucune valeur de calcul.
  if (r.valeur === null && new Set(r.valeurs.map((v) => v.valeur)).size > 3) return null;
  if (r.valeur !== null && Number.isFinite(r.valeur)) return { valeur: r.valeur, note: r.statut === 'a_verifier' ? 'valeur citée, à vérifier (renvoi)' : null };
  let vals = r.valeurs.map((v) => v.valeur).filter((x) => Number.isFinite(x));
  // Recul sur voie : une distance comptée depuis l'AXE n'est pas un recul à l'alignement ; on ne la mélange pas.
  if (r.cle === 'recul_voie_m') { const align = r.valeurs.filter((v) => v.mesure !== 'axe de la voie').map((v) => v.valeur); if (align.length) vals = align; }
  const v = plusRestrictive(r.cle, vals);
  return v === null ? null : { valeur: v, note: `plusieurs valeurs citées (${[...new Set(vals)].join(' ; ')} ${r.unite}) : la plus restrictive est retenue par prudence` };
}

export interface EntreeEnveloppe {
  regles: readonly RegleExtraite[];
  surface_m2: number | null;
  geometrie: Geometrie | null;
  hauteurEtageM?: number;
  /** URBA-2 (facultatifs : absents, le calcul d'URBA-1 est inchangé). */
  voirie?: Voirie | null;
  gabarit?: Gabarit | null;
  graphiques?: ReadonlyArray<{ cle: CleGraphique; valeur: number; libelle: string }>;
  /** URBA-3 — prescription de hauteur reportée au plan SANS valeur lue (Paris « Hauteur plafond ») : libellé. */
  hauteurAuPlan?: string | null;
  /**
   * PARCOURS-INTEGRATION-2 (interrupteur COPILOT_URBA_CHIFFRES, ÉTEINT par défaut) : les plafonds d'emprise (emprise au
   * sol %, pleine terre, surface dans les reculs) sont arrondis au m² INFÉRIEUR — jamais au-dessus de la règle
   * (Ascain : 1 487 m² × 40 % = 594,8 → 594 m², et non 595). Absent ou faux : arrondi au plus proche (inchangé).
   */
  arrondiPlafondBas?: boolean;
  /**
   * URBA-RUPTURES-1 (interrupteur COPILOT_URBA_RUPTURES, ÉTEINT par défaut) : retrait sur limites séparatives AMBIGU
   * dont l'une des valeurs citées est l'implantation en limite (0 m) — Paris UG § UG.3.1.2 : 0 m dans la bande
   * principale, 6 m ou 3 m au droit de baies. Le plus fort n'est plus appliqué « par prudence » à toutes les limites
   * (184 m² → 0 m² à Paris 11e BL0012) : « retrait non chiffré — à vérifier », 0 m appliqué (emprise MAXIMUM, dit),
   * et l'emprise avec le retrait le plus fort est écrite dans les explications. Absent ou faux : inchangé.
   */
  urbaRuptures?: boolean;
}

/** URBA-RUPTURES-1 : le retrait sur limites est-il « non tranché » au sens de `urbaRuptures` ? */
export function retraitLimitesNonTranche(regles: readonly RegleExtraite[]): RegleExtraite | null {
  const r = regles.find((x) => x.cle === 'recul_limites_m');
  return r && r.statut === 'ambigue' && r.valeurs.some((v) => v.valeur === 0) && r.valeurs.some((v) => v.valeur > 0) ? r : null;
}

/**
 * URBA-3 — prospect sur limites séparatives (« R ≥ (H - 3) mini 3 m », « H/2 ») : deux lectures possibles de
 * l'enveloppe. (A) retrait MINIMUM, hauteur limitée par le prospect (Ascain : 3 m → 6 m) ; (B) retrait porté à ce
 * qu'exige la hauteur maximale (Ascain : 4 m → 7 m), emprise plus petite. Les deux sont calculées ; la variante à la
 * plus grande surface de plancher BRUTE est retenue (égalité : A), l'autre est écrite dans les explications.
 */
export function calculerEnveloppe(p: EntreeEnveloppe): Enveloppe {
  const a = calculerEnveloppeAvec(p, null);
  // URBA-RUPTURES-1 : retrait non tranché — la lecture prudente (retrait le plus fort partout) est DITE, pas appliquée.
  const nonTranche = p.urbaRuptures ? retraitLimitesNonTranche(p.regles) : null;
  if (nonTranche) {
    const prudente = calculerEnveloppeAvec({ ...p, urbaRuptures: false }, null);
    const fort = prudente.reculs.mode === 'facade_identifiee' ? prudente.reculs.limites_m : prudente.recul_applique_m;
    if (fort !== null && prudente.emprise_max_m2 !== null && prudente.emprise_max_m2 !== a.emprise_max_m2) {
      a.explications.push(`Avec le retrait le plus fort cité (${fort} m) appliqué par prudence à toutes les limites séparatives, l'emprise serait de ${prudente.emprise_max_m2} m²${prudente.emprise_max_m2 === 0 ? ' (rien de constructible)' : ''} : lecture NON retenue, le retrait dépend de la situation (baies, bande de constructibilité) et n'est pas tranché.`);
    }
    return a;
  }
  const rl = a.reculs.mode === 'facade_identifiee' ? a.reculs.limites_m : a.recul_applique_m;
  const regleL = p.regles.find((x) => x.cle === 'recul_limites_m');
  const hm = valeurDeCalcul(p.regles.find((x) => x.cle === 'hauteur_max_m'));
  const formule = regleL?.formule ?? null;
  if (!formule || rl === null || !hm || a.reculs.mode === 'aucun') return a;
  const fDiv = /H\s*\/\s*(\d)/i.exec(formule), fMoins = /H\s*-\s*(\d+(?:[.,]\d+)?)/i.exec(formule);
  const requis = fDiv ? hm.valeur / Number(fDiv[1]) : fMoins ? hm.valeur - Number(fMoins[1].replace(',', '.')) : null;
  if (requis === null || !(requis > rl)) return a;
  const b = calculerEnveloppeAvec(p, arrondi(requis, 2));
  const sdp = (e: Enveloppe) => e.surface_plancher_brute_m2 ?? 0;
  const [retenue, autre] = sdp(b) > sdp(a) ? [b, a] : [a, b];
  const rAutre = autre.reculs.mode === 'facade_identifiee' ? autre.reculs.limites_m : autre.recul_applique_m;
  retenue.explications.push(`Prospect « ${formule} » : autre lecture possible — avec ${rAutre} m de retrait sur les limites, hauteur ${autre.hauteur_max_m ?? '—'} m, emprise ${autre.emprise_max_m2 ?? '—'} m², ${autre.niveaux ?? '—'} niveau(x), surface de plancher brute ${autre.surface_plancher_brute_m2 ?? '—'} m² ; non retenue (surface de plancher brute ${sdp(autre) < sdp(retenue) ? 'moindre' : 'égale'}).`);
  return retenue;
}

function calculerEnveloppeAvec(p: EntreeEnveloppe, retraitForce: number | null): Enveloppe {
  const r = (cle: CleRegle) => p.regles.find((x) => x.cle === cle);
  const h = p.hauteurEtageM ?? HAUTEUR_ETAGE_M;
  const explications: string[] = [], hypotheses: string[] = [], manquants: string[] = [];
  const rep = anneauEtRepere(p.geometrie);
  const anneau = rep?.anneau ?? null;
  const S = p.surface_m2 ?? (anneau ? arrondi(aire(anneau)) : null);
  const sourceS = p.surface_m2 ? 'contenance cadastrale' : anneau ? 'aire du contour cadastral' : null;
  // PARCOURS-INTEGRATION-2 : plafond d'emprise arrondi vers le bas (interrupteur), sinon au plus proche (comme avant).
  const plafondM2 = (v: number) => (p.arrondiPlafondBas ? Math.floor(v + 1e-9) : arrondi(v));
  const vide = { facade: null, reculs: { voie_m: null, limites_m: null, mode: 'aucun' as const }, bandes: [], hauteur_voie: null, polygone: null };
  if (S === null || !(S > 0)) {
    return { statut: 'impossible', surface_terrain_m2: null, source_surface: null, recul_applique_m: null, emprise_max_m2: null, emprise_limitante: null, emprise_candidats: [], hauteur_max_m: null, hauteur_limitante: null, hauteur_candidats: [], niveaux: null, surface_plancher_brute_m2: null, explications: ['Surface du terrain inconnue : aucune enveloppe calculée.'], hypotheses: [], manquants: ['surface du terrain'], ...vide };
  }
  const cite = (x: RegleExtraite | undefined) => (x?.citation.article ? `${x.citation.article}${x.citation.page ? `, p. ${x.citation.page}` : ''}` : 'règlement');
  const graph = (cle: CleGraphique) => (p.graphiques ?? []).filter((g) => g.cle === cle);
  const fac = p.voirie?.statut === 'identifiee' && anneau && p.voirie.facades.length ? p.voirie : null;
  const aretesFacade = new Set((fac?.facades ?? []).map((f) => f.arete));
  // URBA-3 — petites arêtes (≤ 5 m cumulés) prises ENTRE deux arêtes de façade : décrochements du cadastre sur la rue
  // (Saint-Cloud AH 545 : arêtes de 0,4 m, 1,9 m + 2,5 m). Sans cela, le retrait sur limites y creuse des encoches.
  if (fac && anneau) {
    const n = anneau.length, long = (i: number) => Math.hypot(anneau[(i + 1) % n].x - anneau[i].x, anneau[(i + 1) % n].y - anneau[i].y);
    for (let i = 0; i < n; i++) {
      if (!aretesFacade.has(i) || aretesFacade.has((i + 1) % n)) continue;
      const run: number[] = [];
      let cumul = 0, j = (i + 1) % n;
      while (!aretesFacade.has(j) && cumul + long(j) <= 5 && run.length < n) { run.push(j); cumul += long(j); j = (j + 1) % n; }
      if (run.length && aretesFacade.has(j) && j !== i) for (const k of run) aretesFacade.add(k);
    }
  }
  const principale = fac ? fac.facades.find((f) => f.arete === fac.principale) ?? fac.facades[0] : null;
  // ── Emprise ──
  const emprise: ContrainteCalculee[] = [];
  const ces = valeurDeCalcul(r('emprise_sol_max_pct'));
  if (ces) { emprise.push({ regle: `Emprise au sol ${ces.valeur} % (${cite(r('emprise_sol_max_pct'))})`, valeur: plafondM2(S * ces.valeur / 100), detail: `${S} m² × ${ces.valeur} %` }); if (ces.note) hypotheses.push(`Emprise au sol : ${ces.note}.`); }
  else manquants.push(r('emprise_sol_max_pct')?.statut === 'non_reglementee' ? 'emprise au sol non réglementée (aucun plafond de ce fait)' : 'emprise au sol maximale');
  const pt = valeurDeCalcul(r('pleine_terre_min_pct'));
  if (pt) { emprise.push({ regle: `Pleine terre ${pt.valeur} % minimum (${cite(r('pleine_terre_min_pct'))})`, valeur: plafondM2(S * (1 - pt.valeur / 100)), detail: `${S} m² × (1 − ${pt.valeur} %) : la pleine terre ne peut pas être bâtie (aucune autre surface non bâtie n'est déduite)` }); if (pt.note) hypotheses.push(`Pleine terre : ${pt.note}.`); }
  else manquants.push('pleine terre minimale');
  const rv0 = valeurDeCalcul(r('recul_voie_m'));
  let rl = valeurDeCalcul(r('recul_limites_m'));
  // URBA-RUPTURES-1 : retrait ambigu avec implantation en limite citée → non appliqué (interrupteur), et dit.
  const rlNonTranche = p.urbaRuptures && retraitForce === null && rl ? retraitLimitesNonTranche(p.regles) : null;
  if (rlNonTranche) rl = null;
  const libRlNonTranche = 'retrait sur limites non chiffré — à vérifier (0 m appliqué)';
  // URBA-3 — prospect sur limites (« (H - 3) mini 3 m », « H/2 ») : variante où le retrait est porté à ce qu'exige la
  // hauteur maximale (retraitForce, voir calculerEnveloppe).
  const hm = valeurDeCalcul(r('hauteur_max_m'));
  const formule = r('recul_limites_m')?.formule ?? null;
  const fDiv = formule ? /H\s*\/\s*(\d)/i.exec(formule) : null, fMoins = formule ? /H\s*-\s*(\d+(?:[.,]\d+)?)/i.exec(formule) : null;
  const hauteurPourRecul = (d: number) => (fDiv ? d * Number(fDiv[1]) : fMoins ? d + Number(fMoins[1].replace(',', '.')) : null);
  if (retraitForce !== null && rl) {
    const hMinimal = hauteurPourRecul(rl.valeur);
    rl = { valeur: retraitForce, note: `retrait porté de ${rl.valeur} m à ${retraitForce} m : prospect « ${formule} » appliqué à la hauteur maximale de ${hm?.valeur} m (avec le retrait minimum de ${rl.valeur} m, la hauteur serait limitée à ${hMinimal} m) ; H est la hauteur du point le plus haut : une toiture au-dessus de l'égout demande un retrait plus grand` };
  }
  // Recul graphique écrit au GPU (marge de recul portée au plan) : le plus fort des deux s'applique sur la façade.
  const rg = graph('recul_voie_m').sort((a, b) => b.valeur - a.valeur)[0] ?? null;
  const rv = rg && (!rv0 || rg.valeur > rv0.valeur) ? { valeur: rg.valeur, note: `recul graphique « ${rg.libelle} » (${rg.valeur} m, Géoportail de l'urbanisme)${rv0 ? ` plus fort que le recul écrit (${rv0.valeur} m)` : ''}` } : rv0;
  let recul: number | null = null;
  let env: Vec2[] | null = null;
  // URBA-3 — terrain concave : surface mesurée par échantillonnage (le contour de la zone n'est pas tracé).
  let ech: ZoneEchantillonnee | null = null;
  const concave = !!anneau && !estConvexe(anneau);
  const aireDansReculs = () => (ech ? ech.aire : env && env.length >= 3 ? aire(env) : 0);
  let reculs: Enveloppe['reculs'] = { voie_m: null, limites_m: null, mode: 'aucun' };
  if (rv || rl) {
    recul = Math.max(rv?.valeur ?? 0, rl?.valeur ?? 0);
    if (!anneau) manquants.push('contour cadastral (reculs non appliqués)');
    else if (fac) {
      // URBA-3 — recul selon la largeur de CHAQUE voie quand le règlement l'écrit (jamais pour un recul graphique).
      const parFacade = new Map<number, { valeur: number; note: string }>();
      if (rv && rv === rv0) for (const f of fac.facades) { const x = reculVoieSelonLargeur(r('recul_voie_m'), f); if (x) parFacade.set(f.arete, x); }
      const reculFacade = (i: number) => parFacade.get(i)?.valeur ?? rv?.valeur ?? 0;
      const distances = anneau.map((_, i) => (aretesFacade.has(i) ? reculFacade(i) : rl?.valeur ?? 0));
      if (concave) ech = zoneParEchantillonnage(anneau, distances);
      else env = retraitParAretes(anneau, distances);
      reculs = { voie_m: rv ? Math.max(...fac.facades.map((f) => reculFacade(f.arete))) : null, limites_m: rl?.valeur ?? null, mode: 'facade_identifiee' };
      const parVoie = new Map<string, number>();
      for (const f of fac.facades) { const n = f.voie ?? 'voie sans nom'; parVoie.set(n, Math.max(parVoie.get(n) ?? 0, reculFacade(f.arete))); }
      const voies = [...parVoie.keys()].join(', ');
      const valeursVoie = new Set(parVoie.values());
      const texteVoie = !rv ? 'aucun recul sur voie lu (0 m sur la façade)' : valeursVoie.size > 1 ? [...parVoie].map(([n, v]) => `${v} m sur ${n}`).join(', ') : `${[...valeursVoie][0]} m sur la façade sur rue (${voies})`;
      emprise.push({ regle: `Reculs : ${texteVoie} ; ${rl ? `${rl.valeur} m sur les autres limites` : rlNonTranche ? libRlNonTranche : 'aucun retrait sur limites lu (0 m)'}`, valeur: plafondM2(aireDansReculs()), detail: `surface restant à l’intérieur des reculs, façade sur rue identifiée${ech ? ` (terrain concave : mesurée sur une grille de ${arrondi(ech.pas, 2)} m)` : ''}` });
      const notesVoie = new Map<string, string>();
      for (const [i, x] of parFacade) { const n = fac.facades.find((f) => f.arete === i)?.voie ?? 'voie sans nom'; if (!notesVoie.has(n)) notesVoie.set(n, x.note); }
      for (const [n, note] of notesVoie) hypotheses.push(`Recul sur voie, ${n} : ${note}.`);
      hypotheses.push(`Façade sur rue identifiée (${fac.facades.length} arête(s), ${voies}) : recul sur voie appliqué à la façade, retrait sur limites aux autres arêtes.`);
      if (!rv) manquants.push('recul sur voie (0 m appliqué sur la façade)');
      if (!rl && !rlNonTranche) manquants.push('retrait sur limites séparatives (0 m appliqué aux limites)');
    } else {
      if (concave) ech = zoneParEchantillonnage(anneau, anneau.map(() => recul!));
      else env = retraitParDemiPlans(anneau, recul);
      reculs = { voie_m: rv?.valeur ?? null, limites_m: rl?.valeur ?? null, mode: 'pourtour' };
      emprise.push({ regle: `Reculs : ${recul} m sur tout le pourtour (${[rv ? `voie ${rv.valeur} m` : null, rl ? `limites ${rl.valeur} m minimum` : rlNonTranche ? libRlNonTranche : null].filter(Boolean).join(', ')})`, valeur: plafondM2(aireDansReculs()), detail: `surface restant à l’intérieur des reculs${ech ? ` (terrain concave : mesurée sur une grille de ${arrondi(ech.pas, 2)} m)` : ''}` });
      hypotheses.push(`Façade sur rue non identifiée : le recul le plus fort (${recul} m) est appliqué sur tout le pourtour — hypothèse prudente, à affiner avec le plan.`);
    }
    if (ech) hypotheses.push(`Terrain concave : la surface à l'intérieur des reculs est mesurée sur une grille de ${arrondi(ech.pas, 2)} m (distance à chaque limite) ; le contour de cette zone n'est pas tracé (il n'est donc pas dessiné dans la maquette 3D).`);
    if (rv?.note && !(fac && rv === rv0 && fac.facades.some((f) => reculVoieSelonLargeur(r('recul_voie_m'), f)))) hypotheses.push(`Recul sur voie : ${rv.note}.`);
    if (rl?.note) hypotheses.push(`Recul aux limites : ${rl.note}.`);
    // URBA-3 — implantation SUR limite séparative admise (sous conditions) : non modélisée, l'enveloppe la minore.
    const surLimite = r('recul_limites_m')?.conditions.find((c) => c.type === 'alternative' && /(?:implantation|s.implanter)[^.;]{0,40}sur (?:les|la|l.une)[^.;]{0,30}limites? s[ée]paratives?|soit sur (?:les|la) limites?/i.test(c.texte));
    if (!rlNonTranche && !surLimite && r('recul_limites_m')?.statut === 'ambigue' && r('recul_limites_m')!.valeurs.some((v) => v.valeur === 0)) manquants.push(`implantation en limite séparative prévue par le règlement (0 m cité, p. ${r('recul_limites_m')!.valeurs.find((v) => v.valeur === 0)!.citation.page ?? '?'}) : le retrait le plus fort, retenu par prudence, MINORE l'enveloppe`);
    if (surLimite) manquants.push(`implantation sur limite séparative admise sous conditions (p. ${surLimite.page ?? '?'}) : non modélisée, l'enveloppe peut être MINORÉE`);
  } else manquants.push('reculs (voies et limites séparatives)');
  if (rlNonTranche) {
    const vals = [...new Set(rlNonTranche.valeurs.map((v) => v.valeur))];
    const pages = [...new Set(rlNonTranche.valeurs.map((v) => v.citation.page).filter((x): x is number => x !== null))].sort((a, b) => a - b);
    manquants.push(`retrait sur limites séparatives non chiffré — à vérifier : le règlement cite plusieurs valeurs selon la situation (${vals.join(' ; ')} m${rlNonTranche.citation.article ? `, ${rlNonTranche.citation.article}` : ''}${pages.length ? `, p. ${pages.join(', ')}` : ''}), dont l'implantation en limite (0 m) ; aucun retrait forfaitaire n'est appliqué : l'emprise calculée est un MAXIMUM`);
    hypotheses.push('Retrait sur limites séparatives non tranché : 0 m appliqué aux limites (implantation en limite citée par le règlement) ; les retraits au droit des baies ne sont pas modélisés.');
  }
  const empMin = emprise.length ? emprise.reduce((a, b) => (b.valeur < a.valeur ? b : a)) : null;
  if (empMin) explications.push(`L'emprise bâtie est plafonnée à ${empMin.valeur} m² par la règle « ${empMin.regle} »${emprise.length > 1 ? ` (autres plafonds : ${emprise.filter((x) => x !== empMin).map((x) => `${x.regle} → ${x.valeur} m²`).join(' ; ')})` : ''}.`);
  if (empMin && p.arrondiPlafondBas) hypotheses.push('Plafonds d’emprise arrondis au m² inférieur : jamais au-dessus de la règle.');
  // ── Hauteur ──
  const hauteur: ContrainteCalculee[] = [];
  // URBA-3 : hauteur fixée au plan (sans valeur lue) et règle écrite non univoque → aucune hauteur de calcul.
  const hauteurBloquee = !!p.hauteurAuPlan && r('hauteur_max_m')?.statut !== 'extraite';
  if (hauteurBloquee) manquants.push(`hauteur : « ${p.hauteurAuPlan} » reportée au document graphique (valeur à lire sur le plan) et règle écrite non univoque — hauteur non calculée`);
  if (hm && !hauteurBloquee) { hauteur.push({ regle: `Hauteur maximale ${hm.valeur} m${r('hauteur_max_m')?.mesure ? ` (${r('hauteur_max_m')!.mesure})` : ''} (${cite(r('hauteur_max_m'))})`, valeur: hm.valeur, detail: 'valeur du règlement' }); if (hm.note) hypotheses.push(`Hauteur : ${hm.note}.`); }
  for (const g of graph('hauteur_max_m')) hauteur.push({ regle: `Hauteur reportée au plan « ${g.libelle} » (Géoportail de l'urbanisme)`, valeur: g.valeur, detail: 'valeur écrite dans les attributs de la prescription graphique' });
  if (!hm && !graph('hauteur_max_m').length && !hauteurBloquee) manquants.push('hauteur maximale');
  const reculProspect = fac ? rl?.valeur ?? null : recul;
  if (formule && reculProspect !== null && anneau && !hauteurBloquee) {
    const hp = hauteurPourRecul(reculProspect);
    if (hp !== null) hauteur.push({ regle: `Prospect sur limites séparatives « ${formule} » avec ${reculProspect} m de recul (${cite(r('recul_limites_m'))})`, valeur: arrondi(hp, 1), detail: fDiv ? `${reculProspect} m × ${fDiv[1]}` : `${reculProspect} m + ${fMoins![1]} m` });
    else manquants.push(`formule de prospect « ${formule} » non calculée`);
  }
  // Hauteur relative à la largeur de voie (prospect sur voie), si la règle est écrite et la largeur connue.
  let hauteurVoie: Enveloppe['hauteur_voie'] = null;
  const hv = p.gabarit?.hauteur_voie ?? null;
  if (hv) {
    if (principale?.largeur_retenue_m) {
      const reculFacade = rv?.valeur ?? 0;
      const L = principale.largeur_retenue_m;
      const hvM = arrondi(hv.coefficient * (L + reculFacade) + hv.ajout_m, 1);
      const libelle = `Hauteur relative à la voie « H ≤ ${hv.coefficient === 1 ? '' : `${hv.coefficient} × `}L${hv.ajout_m ? ` ${hv.ajout_m > 0 ? '+' : '−'} ${Math.abs(hv.ajout_m)} m` : ''} » (${hv.citation.article ?? 'règlement'}${hv.citation.page ? `, p. ${hv.citation.page}` : ''})`;
      hauteur.push({ regle: libelle, valeur: hvM, detail: `L = ${L} m (${principale.methode_largeur === 'alignement_oppose_cadastre' ? 'alignement opposé estimé au cadastre' : 'chaussée BD TOPO, minorante'}) + recul de façade ${reculFacade} m` });
      hauteurVoie = { regle: libelle, largeur_m: L, methode_largeur: principale.methode_largeur, hauteur_m: hvM };
      hypotheses.push(`Hauteur relative à la voie : L compté de la façade en recul jusqu'à l'alignement opposé (${L} m + ${reculFacade} m) ; « ${hv.definition_l} » — définition exacte de L à lire au lexique du règlement.`);
      if (principale.methode_largeur === 'chaussee_bdtopo_minorante') hypotheses.push('Largeur de voie prise égale à la chaussée BD TOPO (trottoirs exclus) : valeur MINORANTE, hauteur sur rue probablement sous-estimée.');
    } else manquants.push('règle de hauteur relative à la voie : largeur de voie inconnue (façade sur rue non identifiée), non calculée');
  } else if (r('hauteur_max_m')?.conditions.some((c) => c.type === 'formule')) {
    manquants.push('règle de hauteur relative à la voie (alignement opposé) : non calculée, elle peut abaisser la hauteur en front de rue');
  }
  const hMin = hauteur.length ? hauteur.reduce((a, b) => (b.valeur < a.valeur ? b : a)) : null;
  if (hMin) explications.push(`La hauteur est plafonnée à ${hMin.valeur} m par « ${hMin.regle} »${hauteur.length > 1 ? ` (autre plafond : ${hauteur.filter((x) => x !== hMin).map((x) => `${x.regle} → ${x.valeur} m`).join(' ; ')})` : ''}.`);
  const nvRegle = valeurDeCalcul(r('niveaux_max'));
  const nvGraph = graph('niveaux_max').sort((a, b) => a.valeur - b.valeur)[0] ?? null;
  const nvPlafond = nvRegle && nvGraph ? Math.min(nvRegle.valeur, nvGraph.valeur) : nvRegle?.valeur ?? nvGraph?.valeur ?? null;
  const niveauxDe = (hauteurM: number | null) => {
    let n: number | null = hauteurM !== null ? Math.max(0, Math.floor(hauteurM / h)) : null;
    if (nvPlafond !== null) n = n === null ? nvPlafond : Math.min(n, nvPlafond);
    return n;
  };
  const niveaux = niveauxDe(hMin?.valeur ?? null);
  if (hMin) hypotheses.push(`Niveaux : ${h} m par niveau supposés (hauteur ÷ ${h}, arrondi à l'entier inférieur).`);
  if (nvPlafond !== null && (hMin === null || nvPlafond < Math.floor(hMin.valeur / h))) explications.push(`Le nombre de niveaux est limité à ${nvPlafond} par ${nvRegle && nvPlafond === nvRegle.valeur ? `la règle de niveaux (${cite(r('niveaux_max'))})` : `la prescription graphique « ${nvGraph!.libelle} »`}.`);
  // ── Bandes de constructibilité (épannelage) ──
  const bandes: BandeCalculee[] = [];
  // URBA-RUPTURES-1 : hauteur non calculée (plan non lu) → pas d'épannelage en niveaux (il affichait « 0 niveau(x) »).
  const epannelageSansHauteur = !!p.urbaRuptures && hauteurBloquee;
  if (epannelageSansHauteur && p.gabarit?.bandes.length) manquants.push('bandes de constructibilité : hauteur non calculée (valeur au plan), épannelage non calculé');
  const bandeP = epannelageSansHauteur ? null : p.gabarit?.bandes.find((b) => b.nom !== 'secondaire') ?? null;
  let sdpBandes: number | null = null;
  const facadeEnBord = (() => {
    if (!principale || !ech || !anneau) return true;
    const k = principale.arete, a = anneau[k], b = anneau[(k + 1) % anneau.length];
    let sg = 0;
    for (let i = 0; i < anneau.length; i++) { const u = anneau[i], v = anneau[(i + 1) % anneau.length]; sg += u.x * v.y - v.x * u.y; }
    const l = Math.hypot(b.x - a.x, b.y - a.y), sens = sg > 0 ? 1 : -1;
    const n = { x: (-(b.y - a.y) / l) * sens, y: ((b.x - a.x) / l) * sens };
    return ech.cellules.filter((q) => (q.x - a.x) * n.x + (q.y - a.y) * n.y < -0.5).length <= 0.1 * ech.cellules.length;
  })();
  if (bandeP && principale && !facadeEnBord) manquants.push('bandes de constructibilité : façade sur rue retenue au milieu du terrain (terrain des deux côtés), épannelage non calculé');
  if (bandeP && principale && facadeEnBord && ((env && env.length >= 3) || (ech && ech.cellules.length)) && anneau) {
    const k = principale.arete, a = anneau[k], b = anneau[(k + 1) % anneau.length];
    let sg = 0;
    for (let i = 0; i < anneau.length; i++) { const u = anneau[i], v = anneau[(i + 1) % anneau.length]; sg += u.x * v.y - v.x * u.y; }
    const l = Math.hypot(b.x - a.x, b.y - a.y), sens = sg > 0 ? 1 : -1;
    const n = { x: (-(b.y - a.y) / l) * sens, y: ((b.x - a.x) / l) * sens };
    const prof = (q: Vec2) => (q.x - a.x) * n.x + (q.y - a.y) * n.y;
    // URBA-3 — façade retenue qui n'est pas en bord de terrain (terrain des DEUX côtés de sa droite, Lyon EM 156) :
    // la profondeur depuis la rue n'a pas de sens, l'épannelage n'est pas calculé.
    const dans = env && env.length >= 3 ? couperDemiPlan(env, (q) => bandeP.profondeur_m - prof(q)) : [];
    const aireEnv = aireDansReculs();
    const aireDans = ech ? ech.cellules.filter((q) => prof(q) >= -0.5 && prof(q) <= bandeP.profondeur_m).length * ech.pas * ech.pas : dans.length >= 3 ? aire(dans) : 0;
    const hSec = bandeP.hauteur_au_dela_m ?? r('hauteur_max_m')?.valeurs.find((v) => v.bande === 'secondaire')?.valeur ?? null;
    const hPrin = bandeP.hauteur_max_m ?? r('hauteur_max_m')?.valeurs.find((v) => v.bande === 'principale')?.valeur ?? hMin?.valeur ?? null;
    const hPrinCap = hPrin !== null && hMin ? Math.min(hPrin, hMin.valeur) : hPrin;
    const src = `${bandeP.citation.article ?? 'règlement'}${bandeP.citation.page ? `, p. ${bandeP.citation.page}` : ''}`;
    bandes.push({ nom: bandeP.nom === 'unique' ? 'bande de constructibilité' : 'bande principale', profondeur_debut_m: 0, profondeur_fin_m: bandeP.profondeur_m, aire_m2: arrondi(aireDans), hauteur_max_m: hPrinCap, niveaux: niveauxDe(hPrinCap), source: src });
    bandes.push({ nom: 'au-delà de la bande', profondeur_debut_m: bandeP.profondeur_m, profondeur_fin_m: null, aire_m2: arrondi(Math.max(0, aireEnv - aireDans)), hauteur_max_m: hSec, niveaux: hSec !== null ? niveauxDe(hSec) : null, source: hSec !== null ? src : 'hauteur au-delà de la bande non lue' });
    hypotheses.push(`Bandes comptées depuis la façade sur rue principale (${principale.voie ?? 'voie sans nom'}), profondeur ${bandeP.profondeur_m} m (${src}).`);
    // Surface de plancher : emprise plafond répartie d'abord dans la bande, puis au-delà.
    const cap = empMin?.valeur ?? aireEnv;
    const e1 = Math.min(aireDans, cap), e2 = Math.min(Math.max(0, aireEnv - aireDans), Math.max(0, cap - e1));
    const n1 = bandes[0].niveaux ?? 0, n2 = bandes[1].niveaux;
    sdpBandes = bandes[0].niveaux === null ? null : arrondi(e1 * n1 + (n2 !== null ? e2 * n2 : 0));
    explications.push(`Épannelage : ${arrondi(e1)} m² d'emprise dans la bande de ${bandeP.profondeur_m} m (${n1} niveau(x))${n2 !== null ? ` et ${arrondi(e2)} m² au-delà (${n2} niveau(x))` : ` ; au-delà (${arrondi(e2)} m² possibles), hauteur non lue : NON comptée`}.`);
  } else if (!epannelageSansHauteur && p.gabarit?.bandes.length && facadeEnBord) manquants.push(principale ? 'bandes de constructibilité : enveloppe non calculée' : 'bandes de constructibilité : façade sur rue non identifiée, épannelage non calculé');
  const sdp = sdpBandes ?? (empMin && niveaux ? arrondi(empMin.valeur * niveaux) : null);
  if (sdp !== null) hypotheses.push('Surface de plancher BRUTE = emprise plafond × niveaux (par bande si l’épannelage est calculé) : sans déduction des murs, circulations, gaines, ni des règles non calculées ; ce n’est pas une surface vendable.');
  const statut: Enveloppe['statut'] = empMin && hMin ? (manquants.length ? 'partielle' : 'calculee') : (empMin || hMin) ? 'partielle' : 'impossible';
  const polygone = env && env.length >= 3 && rep
    ? [...env, env[0]].map((q) => [Math.round((rep.lon0 + q.x / rep.kx) * 1e7) / 1e7, Math.round((rep.lat0 + q.y / rep.ky) * 1e7) / 1e7])
    : null;
  return {
    statut, surface_terrain_m2: S, source_surface: sourceS, recul_applique_m: recul,
    emprise_max_m2: empMin?.valeur ?? null, emprise_limitante: empMin?.regle ?? null, emprise_candidats: emprise,
    hauteur_max_m: hMin?.valeur ?? null, hauteur_limitante: hMin?.regle ?? null, hauteur_candidats: hauteur,
    niveaux, surface_plancher_brute_m2: sdp, explications, hypotheses, manquants,
    facade: fac && rep ? {
      aretes: [...aretesFacade], voie: principale?.voie ?? null, largeur_voie_m: principale?.largeur_retenue_m ?? null, methode_largeur: principale?.methode_largeur ?? null,
      segments: [...aretesFacade].map((i) => [anneau![i], anneau![(i + 1) % anneau!.length]].map((q) => [Math.round((rep.lon0 + q.x / rep.kx) * 1e7) / 1e7, Math.round((rep.lat0 + q.y / rep.ky) * 1e7) / 1e7])),
    } : null,
    reculs, bandes, hauteur_voie: hauteurVoie, polygone,
  };
}
