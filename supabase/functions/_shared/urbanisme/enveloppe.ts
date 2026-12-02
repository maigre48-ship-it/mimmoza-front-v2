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
}

const arrondi = (v: number, p = 0) => { const k = 10 ** p; return Math.round(v * k) / k; };

/** Anneau extérieur du plus grand polygone, projeté en mètres (projection locale équirectangulaire, suffisante à l'échelle d'une parcelle). */
export function anneauMetres(g: Geometrie | null | undefined): Vec2[] | null {
  if (!g) return null;
  const anneaux = g.type === 'Polygon' ? [g.coordinates[0]] : g.type === 'MultiPolygon' ? g.coordinates.map((p) => p[0]) : [];
  const valides = anneaux.filter((a) => Array.isArray(a) && a.length >= 4);
  if (!valides.length) return null;
  const projeter = (a: number[][]): Vec2[] => {
    const [lon0, lat0] = a[0];
    const kx = 111_320 * Math.cos((lat0 * Math.PI) / 180), ky = 110_574;
    const pts = a.map(([lon, lat]) => ({ x: (lon - lon0) * kx, y: (lat - lat0) * ky }));
    const [p0, pn] = [pts[0], pts[pts.length - 1]];
    return Math.abs(p0.x - pn.x) < 1e-6 && Math.abs(p0.y - pn.y) < 1e-6 ? pts.slice(0, -1) : pts;
  };
  return valides.map(projeter).sort((a, b) => aire(b) - aire(a))[0];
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

export function calculerEnveloppe(p: { regles: readonly RegleExtraite[]; surface_m2: number | null; geometrie: Geometrie | null; hauteurEtageM?: number }): Enveloppe {
  const r = (cle: CleRegle) => p.regles.find((x) => x.cle === cle);
  const h = p.hauteurEtageM ?? HAUTEUR_ETAGE_M;
  const explications: string[] = [], hypotheses: string[] = [], manquants: string[] = [];
  const anneau = anneauMetres(p.geometrie);
  const S = p.surface_m2 ?? (anneau ? arrondi(aire(anneau)) : null);
  const sourceS = p.surface_m2 ? 'contenance cadastrale' : anneau ? 'aire du contour cadastral' : null;
  if (S === null || !(S > 0)) {
    return { statut: 'impossible', surface_terrain_m2: null, source_surface: null, recul_applique_m: null, emprise_max_m2: null, emprise_limitante: null, emprise_candidats: [], hauteur_max_m: null, hauteur_limitante: null, hauteur_candidats: [], niveaux: null, surface_plancher_brute_m2: null, explications: ['Surface du terrain inconnue : aucune enveloppe calculée.'], hypotheses: [], manquants: ['surface du terrain'] };
  }
  const cite = (x: RegleExtraite | undefined) => (x?.citation.article ? `${x.citation.article}${x.citation.page ? `, p. ${x.citation.page}` : ''}` : 'règlement');
  // ── Emprise ──
  const emprise: ContrainteCalculee[] = [];
  const ces = valeurDeCalcul(r('emprise_sol_max_pct'));
  if (ces) { emprise.push({ regle: `Emprise au sol ${ces.valeur} % (${cite(r('emprise_sol_max_pct'))})`, valeur: arrondi(S * ces.valeur / 100), detail: `${S} m² × ${ces.valeur} %` }); if (ces.note) hypotheses.push(`Emprise au sol : ${ces.note}.`); }
  else manquants.push(r('emprise_sol_max_pct')?.statut === 'non_reglementee' ? 'emprise au sol non réglementée (aucun plafond de ce fait)' : 'emprise au sol maximale');
  const pt = valeurDeCalcul(r('pleine_terre_min_pct'));
  if (pt) { emprise.push({ regle: `Pleine terre ${pt.valeur} % minimum (${cite(r('pleine_terre_min_pct'))})`, valeur: arrondi(S * (1 - pt.valeur / 100)), detail: `${S} m² × (1 − ${pt.valeur} %) : la pleine terre ne peut pas être bâtie (aucune autre surface non bâtie n'est déduite)` }); if (pt.note) hypotheses.push(`Pleine terre : ${pt.note}.`); }
  else manquants.push('pleine terre minimale');
  const rv = valeurDeCalcul(r('recul_voie_m')), rl = valeurDeCalcul(r('recul_limites_m'));
  let recul: number | null = null;
  if (rv || rl) {
    recul = Math.max(rv?.valeur ?? 0, rl?.valeur ?? 0);
    if (!anneau) manquants.push('contour cadastral (reculs non appliqués)');
    else {
      const env = retraitParDemiPlans(anneau, recul);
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
  else manquants.push('hauteur maximale');
  const formule = r('recul_limites_m')?.formule ?? null;
  if (formule && recul !== null && anneau) {
    const div = /H\s*\/\s*(\d)/i.exec(formule), moins = /H\s*-\s*(\d+(?:[.,]\d+)?)/i.exec(formule);
    const hp = div ? recul * Number(div[1]) : moins ? recul + Number(moins[1].replace(',', '.')) : null;
    if (hp !== null) hauteur.push({ regle: `Prospect sur limites séparatives « ${formule} » avec ${recul} m de recul (${cite(r('recul_limites_m'))})`, valeur: arrondi(hp, 1), detail: div ? `${recul} m × ${div[1]}` : `${recul} m + ${moins![1]} m` });
    else manquants.push(`formule de prospect « ${formule} » non calculée`);
  }
  const hMin = hauteur.length ? hauteur.reduce((a, b) => (b.valeur < a.valeur ? b : a)) : null;
  if (hMin) explications.push(`La hauteur est plafonnée à ${hMin.valeur} m par « ${hMin.regle} »${hauteur.length > 1 ? ` (autre plafond : ${hauteur.filter((x) => x !== hMin).map((x) => `${x.regle} → ${x.valeur} m`).join(' ; ')})` : ''}.`);
  const nvRegle = valeurDeCalcul(r('niveaux_max'));
  let niveaux: number | null = hMin ? Math.max(0, Math.floor(hMin.valeur / h)) : null;
  if (hMin) hypotheses.push(`Niveaux : ${h} m par niveau supposés (hauteur ÷ ${h}, arrondi à l'entier inférieur).`);
  if (nvRegle) {
    if (niveaux === null || nvRegle.valeur < niveaux) explications.push(`Le nombre de niveaux est limité à ${nvRegle.valeur} par la règle de niveaux (${cite(r('niveaux_max'))}).`);
    niveaux = niveaux === null ? nvRegle.valeur : Math.min(niveaux, nvRegle.valeur);
  }
  const relative = r('hauteur_max_m')?.conditions.some((c) => c.type === 'formule');
  if (relative) manquants.push('règle de hauteur relative à la voie (alignement opposé) : non calculée, elle peut abaisser la hauteur en front de rue');
  const sdp = empMin && niveaux ? arrondi(empMin.valeur * niveaux) : null;
  if (sdp !== null) hypotheses.push('Surface de plancher BRUTE = emprise plafond × niveaux : sans déduction des murs, circulations, gaines, ni des règles non calculées ; ce n’est pas une surface vendable.');
  const statut: Enveloppe['statut'] = empMin && hMin ? (manquants.length ? 'partielle' : 'calculee') : (empMin || hMin) ? 'partielle' : 'impossible';
  return {
    statut, surface_terrain_m2: S, source_surface: sourceS, recul_applique_m: recul,
    emprise_max_m2: empMin?.valeur ?? null, emprise_limitante: empMin?.regle ?? null, emprise_candidats: emprise,
    hauteur_max_m: hMin?.valeur ?? null, hauteur_limitante: hMin?.regle ?? null, hauteur_candidats: hauteur,
    niveaux, surface_plancher_brute_m2: sdp, explications, hypotheses, manquants,
  };
}
