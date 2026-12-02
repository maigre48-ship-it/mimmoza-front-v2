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

/** Hauteur d'étage SUPPOSÉE pour convertir une hauteur en niveaux (hypothèse affichée). */
export const HAUTEUR_ETAGE_M = 3;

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

/** Valeur d'une règle utilisable pour le calcul, et la façon dont elle a été retenue. */
export function valeurDeCalcul(r: RegleExtraite | undefined): { valeur: number; note: string | null } | null {
  if (!r || r.statut === 'non_reglementee') return null;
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
}

export function calculerEnveloppe(p: EntreeEnveloppe): Enveloppe {
  const r = (cle: CleRegle) => p.regles.find((x) => x.cle === cle);
  const h = p.hauteurEtageM ?? HAUTEUR_ETAGE_M;
  const explications: string[] = [], hypotheses: string[] = [], manquants: string[] = [];
  const rep = anneauEtRepere(p.geometrie);
  const anneau = rep?.anneau ?? null;
  const S = p.surface_m2 ?? (anneau ? arrondi(aire(anneau)) : null);
  const sourceS = p.surface_m2 ? 'contenance cadastrale' : anneau ? 'aire du contour cadastral' : null;
  const vide = { facade: null, reculs: { voie_m: null, limites_m: null, mode: 'aucun' as const }, bandes: [], hauteur_voie: null, polygone: null };
  if (S === null || !(S > 0)) {
    return { statut: 'impossible', surface_terrain_m2: null, source_surface: null, recul_applique_m: null, emprise_max_m2: null, emprise_limitante: null, emprise_candidats: [], hauteur_max_m: null, hauteur_limitante: null, hauteur_candidats: [], niveaux: null, surface_plancher_brute_m2: null, explications: ['Surface du terrain inconnue : aucune enveloppe calculée.'], hypotheses: [], manquants: ['surface du terrain'], ...vide };
  }
  const cite = (x: RegleExtraite | undefined) => (x?.citation.article ? `${x.citation.article}${x.citation.page ? `, p. ${x.citation.page}` : ''}` : 'règlement');
  const graph = (cle: CleGraphique) => (p.graphiques ?? []).filter((g) => g.cle === cle);
  const fac = p.voirie?.statut === 'identifiee' && anneau && p.voirie.facades.length ? p.voirie : null;
  const aretesFacade = new Set((fac?.facades ?? []).map((f) => f.arete));
  const principale = fac ? fac.facades.find((f) => f.arete === fac.principale) ?? fac.facades[0] : null;
  // ── Emprise ──
  const emprise: ContrainteCalculee[] = [];
  const ces = valeurDeCalcul(r('emprise_sol_max_pct'));
  if (ces) { emprise.push({ regle: `Emprise au sol ${ces.valeur} % (${cite(r('emprise_sol_max_pct'))})`, valeur: arrondi(S * ces.valeur / 100), detail: `${S} m² × ${ces.valeur} %` }); if (ces.note) hypotheses.push(`Emprise au sol : ${ces.note}.`); }
  else manquants.push(r('emprise_sol_max_pct')?.statut === 'non_reglementee' ? 'emprise au sol non réglementée (aucun plafond de ce fait)' : 'emprise au sol maximale');
  const pt = valeurDeCalcul(r('pleine_terre_min_pct'));
  if (pt) { emprise.push({ regle: `Pleine terre ${pt.valeur} % minimum (${cite(r('pleine_terre_min_pct'))})`, valeur: arrondi(S * (1 - pt.valeur / 100)), detail: `${S} m² × (1 − ${pt.valeur} %) : la pleine terre ne peut pas être bâtie (aucune autre surface non bâtie n'est déduite)` }); if (pt.note) hypotheses.push(`Pleine terre : ${pt.note}.`); }
  else manquants.push('pleine terre minimale');
  const rv0 = valeurDeCalcul(r('recul_voie_m')), rl = valeurDeCalcul(r('recul_limites_m'));
  // Recul graphique écrit au GPU (marge de recul portée au plan) : le plus fort des deux s'applique sur la façade.
  const rg = graph('recul_voie_m').sort((a, b) => b.valeur - a.valeur)[0] ?? null;
  const rv = rg && (!rv0 || rg.valeur > rv0.valeur) ? { valeur: rg.valeur, note: `recul graphique « ${rg.libelle} » (${rg.valeur} m, Géoportail de l'urbanisme)${rv0 ? ` plus fort que le recul écrit (${rv0.valeur} m)` : ''}` } : rv0;
  let recul: number | null = null;
  let env: Vec2[] | null = null;
  let reculs: Enveloppe['reculs'] = { voie_m: null, limites_m: null, mode: 'aucun' };
  if (rv || rl) {
    recul = Math.max(rv?.valeur ?? 0, rl?.valeur ?? 0);
    if (!anneau) manquants.push('contour cadastral (reculs non appliqués)');
    else if (fac) {
      const distances = anneau.map((_, i) => (aretesFacade.has(i) ? rv?.valeur ?? 0 : rl?.valeur ?? 0));
      env = retraitParAretes(anneau, distances);
      reculs = { voie_m: rv?.valeur ?? null, limites_m: rl?.valeur ?? null, mode: 'facade_identifiee' };
      const voies = [...new Set(fac.facades.map((f) => f.voie ?? 'voie sans nom'))].join(', ');
      emprise.push({ regle: `Reculs : ${rv ? `${rv.valeur} m sur la façade sur rue (${voies})` : 'aucun recul sur voie lu (0 m sur la façade)'} ; ${rl ? `${rl.valeur} m sur les autres limites` : 'aucun retrait sur limites lu (0 m)'}`, valeur: env.length >= 3 ? arrondi(aire(env)) : 0, detail: 'surface restant à l’intérieur des reculs, façade sur rue identifiée' });
      hypotheses.push(`Façade sur rue identifiée (${fac.facades.length} arête(s), ${voies}) : recul sur voie appliqué à la façade, retrait sur limites aux autres arêtes.`);
      if (!rv) manquants.push('recul sur voie (0 m appliqué sur la façade)');
      if (!rl) manquants.push('retrait sur limites séparatives (0 m appliqué aux limites)');
    } else {
      env = retraitParDemiPlans(anneau, recul);
      reculs = { voie_m: rv?.valeur ?? null, limites_m: rl?.valeur ?? null, mode: 'pourtour' };
      emprise.push({ regle: `Reculs : ${recul} m sur tout le pourtour (${[rv ? `voie ${rv.valeur} m` : null, rl ? `limites ${rl.valeur} m minimum` : null].filter(Boolean).join(', ')})`, valeur: env.length >= 3 ? arrondi(aire(env)) : 0, detail: 'surface restant à l’intérieur des reculs' });
      hypotheses.push(`Façade sur rue non identifiée : le recul le plus fort (${recul} m) est appliqué sur tout le pourtour — hypothèse prudente, à affiner avec le plan.`);
    }
    if (rv?.note) hypotheses.push(`Recul sur voie : ${rv.note}.`);
    if (rl?.note) hypotheses.push(`Recul aux limites : ${rl.note}.`);
  } else manquants.push('reculs (voies et limites séparatives)');
  const empMin = emprise.length ? emprise.reduce((a, b) => (b.valeur < a.valeur ? b : a)) : null;
  if (empMin) explications.push(`L'emprise bâtie est plafonnée à ${empMin.valeur} m² par la règle « ${empMin.regle} »${emprise.length > 1 ? ` (autres plafonds : ${emprise.filter((x) => x !== empMin).map((x) => `${x.regle} → ${x.valeur} m²`).join(' ; ')})` : ''}.`);
  // ── Hauteur ──
  const hauteur: ContrainteCalculee[] = [];
  const hm = valeurDeCalcul(r('hauteur_max_m'));
  if (hm) { hauteur.push({ regle: `Hauteur maximale ${hm.valeur} m${r('hauteur_max_m')?.mesure ? ` (${r('hauteur_max_m')!.mesure})` : ''} (${cite(r('hauteur_max_m'))})`, valeur: hm.valeur, detail: 'valeur du règlement' }); if (hm.note) hypotheses.push(`Hauteur : ${hm.note}.`); }
  for (const g of graph('hauteur_max_m')) hauteur.push({ regle: `Hauteur reportée au plan « ${g.libelle} » (Géoportail de l'urbanisme)`, valeur: g.valeur, detail: 'valeur écrite dans les attributs de la prescription graphique' });
  if (!hm && !graph('hauteur_max_m').length) manquants.push('hauteur maximale');
  const formule = r('recul_limites_m')?.formule ?? null;
  const reculProspect = fac ? rl?.valeur ?? null : recul;
  if (formule && reculProspect !== null && anneau) {
    const div = /H\s*\/\s*(\d)/i.exec(formule), moins = /H\s*-\s*(\d+(?:[.,]\d+)?)/i.exec(formule);
    const hp = div ? reculProspect * Number(div[1]) : moins ? reculProspect + Number(moins[1].replace(',', '.')) : null;
    if (hp !== null) hauteur.push({ regle: `Prospect sur limites séparatives « ${formule} » avec ${reculProspect} m de recul (${cite(r('recul_limites_m'))})`, valeur: arrondi(hp, 1), detail: div ? `${reculProspect} m × ${div[1]}` : `${reculProspect} m + ${moins![1]} m` });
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
  const bandeP = p.gabarit?.bandes.find((b) => b.nom !== 'secondaire') ?? null;
  let sdpBandes: number | null = null;
  if (bandeP && principale && env && env.length >= 3 && anneau) {
    const k = principale.arete, a = anneau[k], b = anneau[(k + 1) % anneau.length];
    let sg = 0;
    for (let i = 0; i < anneau.length; i++) { const u = anneau[i], v = anneau[(i + 1) % anneau.length]; sg += u.x * v.y - v.x * u.y; }
    const l = Math.hypot(b.x - a.x, b.y - a.y), sens = sg > 0 ? 1 : -1;
    const n = { x: (-(b.y - a.y) / l) * sens, y: ((b.x - a.x) / l) * sens };
    const prof = (q: Vec2) => (q.x - a.x) * n.x + (q.y - a.y) * n.y;
    const dans = couperDemiPlan(env, (q) => bandeP.profondeur_m - prof(q));
    const aireEnv = aire(env), aireDans = dans.length >= 3 ? aire(dans) : 0;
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
    sdpBandes = arrondi(e1 * n1 + (n2 !== null ? e2 * n2 : 0));
    explications.push(`Épannelage : ${arrondi(e1)} m² d'emprise dans la bande de ${bandeP.profondeur_m} m (${n1} niveau(x))${n2 !== null ? ` et ${arrondi(e2)} m² au-delà (${n2} niveau(x))` : ` ; au-delà (${arrondi(e2)} m² possibles), hauteur non lue : NON comptée`}.`);
  } else if (p.gabarit?.bandes.length) manquants.push(principale ? 'bandes de constructibilité : enveloppe non calculée' : 'bandes de constructibilité : façade sur rue non identifiée, épannelage non calculé');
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
