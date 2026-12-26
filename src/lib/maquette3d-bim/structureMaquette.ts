// src/lib/maquette3d-bim/structureMaquette.ts — M09-M11-BIM-1 (18/12/2026)
// =============================================================================
// PRÉDIMENSIONNEMENT INDICATIF de la structure de la MAQUETTE PROPOSÉE (module PUR, sans dépendance, sans réseau).
// CE N'EST PAS UNE NOTE DE CALCUL : ordres de grandeur tirés de RATIOS USUELS, chaque valeur portant sa source
// (norme citée par son nom seulement, ou « dire d'expert »). À faire établir par un bureau d'études structure.
//
// Par bâtiment (un plot = une dalle du rez-de-chaussée) :
//   · trame porteuse : murs porteurs supposés = façades et refends de la maquette (les cloisons ne portent pas) ;
//     dans le repère du bâtiment, lignes porteuses dans chaque sens → portées ; la dalle porte dans le sens court du
//     panneau, d'où la portée déterminante = min(plus grande portée dans un sens, plus grande dans l'autre) ;
//   · épaisseurs : dalle pleine au ratio L/25 (minimum 20 cm, acoustique), voiles de façade et de refend ;
//   · descente de charges simplifiée par niveau (poids propre des dalles et des voiles, charges permanentes
//     forfaitaires, charge d'exploitation de logement), cumul ELS (G + Q) et ELU (1,35 G + 1,5 Q) ;
//   · charge linéique moyenne sous les voiles du rez-de-chaussée et largeur de semelle indicative pour un sol
//     HYPOTHÉTIQUE (contrainte de 0,20 MPa à l'ELS, à remplacer par celle de l'étude géotechnique G2).
// Le type de fondation (aléa argiles, sismicité lus par M04) est choisi par l'exécutant de M11 (copilot-chat).
// =============================================================================

import type { Maquette, MurMaquette, Pt } from "../maquette3d/modele.ts";

export const VERSION_PREDIM = "predim-structure/1" as const;
export const MENTION_BET_STRUCTURE = "Prédimensionnement indicatif, à faire établir par un bureau d'études structure : ce n'est pas une note de calcul.";

export interface Hypothese { readonly cle: string; readonly libelle: string; readonly valeur: number; readonly unite: string; readonly source: string }

/** Hypothèses (ratios usuels). Chaque source : norme citée par son nom, ou « dire d'expert ». */
export const HYPOTHESES_PREDIM: readonly Hypothese[] = [
  { cle: "poids_ba", libelle: "Poids volumique du béton armé", valeur: 25, unite: "kN/m³", source: "Eurocode 1 (NF EN 1991-1-1), annexe A" },
  { cle: "g_sol", libelle: "Chape et revêtement de sol (plancher courant)", valeur: 1.0, unite: "kN/m²", source: "dire d'expert" },
  { cle: "g_cloisons", libelle: "Cloisons légères, charge répartie équivalente", valeur: 1.0, unite: "kN/m²", source: "dire d'expert (principe de l'Eurocode 1, NF EN 1991-1-1)" },
  { cle: "q_logement", libelle: "Charge d'exploitation de logement (planchers)", valeur: 1.5, unite: "kN/m²", source: "Eurocode 1 (NF EN 1991-1-1) et son annexe nationale, catégorie A" },
  { cle: "g_toiture", libelle: "Complexe de toiture (étanchéité ou couverture, isolant, protection)", valeur: 2.0, unite: "kN/m²", source: "dire d'expert" },
  { cle: "q_toiture", libelle: "Charge d'exploitation de toiture non accessible (neige non comptée)", valeur: 1.0, unite: "kN/m²", source: "dire d'expert (Eurocode 1, NF EN 1991-1-1, catégorie H ; neige : NF EN 1991-1-3, non calculée)" },
  { cle: "ratio_dalle", libelle: "Épaisseur de dalle pleine continue : portée / 25", valeur: 25, unite: "", source: "dire d'expert (ratio usuel de prédimensionnement, Eurocode 2 — NF EN 1992-1-1 — pour le calcul)" },
  { cle: "dalle_min", libelle: "Épaisseur minimale de dalle entre logements (isolement acoustique)", valeur: 0.2, unite: "m", source: "dire d'expert (réglementation acoustique des logements neufs)" },
  { cle: "voile_facade", libelle: "Voile de façade en béton armé (hors isolant)", valeur: 0.18, unite: "m", source: "dire d'expert" },
  { cle: "voile_refend", libelle: "Voile de refend séparatif entre logements", valeur: 0.2, unite: "m", source: "dire d'expert (acoustique entre logements)" },
  { cle: "sol_els", libelle: "Contrainte du sol supposée à l'ELS (À REMPLACER par l'étude géotechnique G2)", valeur: 0.2, unite: "MPa", source: "hypothèse de calcul (aucune étude de sol)" },
  { cle: "semelle_min", libelle: "Largeur minimale de semelle filante", valeur: 0.5, unite: "m", source: "dire d'expert (largeur courante sous voile ; fondations superficielles : NF DTU 13.1)" },
  { cle: "coef_g_elu", libelle: "Coefficient des charges permanentes à l'ELU", valeur: 1.35, unite: "", source: "Eurocode 0 (NF EN 1990)" },
  { cle: "coef_q_elu", libelle: "Coefficient des charges d'exploitation à l'ELU", valeur: 1.5, unite: "", source: "Eurocode 0 (NF EN 1990)" },
];
const H = Object.fromEntries(HYPOTHESES_PREDIM.map((h) => [h.cle, h.valeur])) as Record<string, number>;
/** Au-delà, une dalle pleine sans appui intermédiaire n'est plus un choix courant en logement (dire d'expert). */
export const PORTEE_DALLE_COURANTE_MAX_M = 7;

export interface ChargeNiveau {
  readonly niveau: number;
  readonly libelle: string;
  /** Surface du plancher porté à ce niveau (le dernier porte aussi la toiture). */
  readonly surface_m2: number;
  readonly g_kn: number;
  readonly q_kn: number;
  /** Cumul de ce niveau jusqu'à la toiture (charges descendues sous ce niveau). */
  readonly cumul_els_kn: number;
  readonly cumul_elu_kn: number;
}

export interface PredimBatiment {
  readonly nom: string;
  readonly emprise_m2: number;
  readonly longueur_m: number;
  readonly largeur_m: number;
  readonly niveaux: number;
  readonly lignes_porteuses: { readonly sens_long: number; readonly sens_court: number };
  readonly portees_m: { readonly sens_long: readonly number[]; readonly sens_court: readonly number[] };
  readonly portee_dalle_m: number;
  readonly dalle_m: number;
  /** Portée au-delà du courant (> 7 m) : appui intermédiaire conseillé, épaisseur avec cet appui. */
  readonly appui_intermediaire: { readonly conseille: boolean; readonly dalle_avec_appui_m: number | null };
  readonly voile_facade_m: number;
  readonly voile_refend_m: number;
  readonly longueur_voiles_rdc_m: number;
  readonly charges: readonly ChargeNiveau[];
  readonly fondation: { readonly charge_els_kn: number; readonly charge_elu_kn: number; readonly lineique_els_kn_m: number; readonly lineique_elu_kn_m: number; readonly largeur_semelle_m: number };
}

export interface PredimStructure {
  readonly version: typeof VERSION_PREDIM;
  readonly batiments: readonly PredimBatiment[];
  readonly hypotheses: readonly Hypothese[];
  readonly constats: readonly string[];
  readonly mention: string;
}

type V = [number, number];
const aireSignee = (p: readonly Pt[]) => { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
const aire = (p: readonly Pt[]) => Math.abs(aireSignee(p));
const r2 = (v: number) => Math.round(v * 100) / 100;
const r0 = (v: number) => Math.round(v);
function dans(pt: Pt, p: readonly Pt[]): boolean {
  let x = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, yi] = p[i], [xj, yj] = p[j];
    if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) x = !x;
  }
  return x;
}
const centroide = (p: readonly Pt[]): Pt => [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length];
const milieu = (m: MurMaquette): Pt => [(m.a[0] + m.b[0]) / 2, (m.a[1] + m.b[1]) / 2];

/** Lignes porteuses d'un sens (abscisses dans le repère du bâtiment, fusionnées à 0,40 m), bornées par le contour. */
function portees(xs: number[], mini: number, maxi: number): number[] {
  const t = [mini, maxi, ...xs.filter((x) => x > mini + 0.4 && x < maxi - 0.4)].sort((a, b) => a - b);
  const u: number[] = [];
  for (const x of t) if (!u.length || x - u[u.length - 1] > 0.4) u.push(x);
  return u.slice(1).map((x, i) => r2(x - u[i]));
}
/** Épaisseur de dalle au ratio, arrondie au centimètre supérieur, minimum acoustique. */
const epaisseurDalle = (portee: number) => Math.max(H.dalle_min, Math.ceil((portee / H.ratio_dalle) * 100) / 100);

/** Prédimensionnement de la maquette (un bâtiment par dalle du niveau le plus bas). Pur, déterministe. */
export function predimensionner(m: Maquette): PredimStructure {
  const constats: string[] = [];
  const niveaux = [...m.niveaux].sort((a, b) => a.niveau - b.niveau);
  if (!niveaux.length) return { version: VERSION_PREDIM, batiments: [], hypotheses: HYPOTHESES_PREDIM, constats: ["maquette sans niveau"], mention: MENTION_BET_STRUCTURE };
  const bas = niveaux[0];
  const plots = (m.dalles ?? []).filter((d) => d.niveau === bas.niveau && d.nature !== "balcon" && d.polygone_m.length >= 3);
  if (!plots.length) constats.push("aucune dalle au rez-de-chaussée : prédimensionnement impossible.");
  const hall = m.pieces.filter((p) => /bâtiment\s+([A-Z])/i.test(p.titre));
  const batiments: PredimBatiment[] = [];
  /** PMR-OUVERTURE-1 : bâtiments dont la portée déterminante est celle d'un panneau porté sur ses quatre côtés. */
  const quatreCotes: { nom: string; lx: number; ly: number; dalle: number; conseille: boolean }[] = [];
  plots.forEach((d, k) => {
    const c = d.polygone_m;
    // Repère du bâtiment : son plus long côté.
    let u: V = [1, 0], lmax = 0;
    for (let i = 0; i < c.length; i++) {
      const a = c[i], b = c[(i + 1) % c.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L > lmax) { lmax = L; u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L]; }
    }
    const v: V = [-u[1], u[0]];
    const pu = (p: Pt) => p[0] * u[0] + p[1] * u[1], pv = (p: Pt) => p[0] * v[0] + p[1] * v[1];
    const umin = Math.min(...c.map(pu)), umax = Math.max(...c.map(pu)), vmin = Math.min(...c.map(pv)), vmax = Math.max(...c.map(pv));
    const nom = (() => {
      const h = hall.find((p) => p.niveau === bas.niveau && dans(centroide(p.polygone_m), c));
      const x = h ? /bâtiment\s+([A-Z])/i.exec(h.titre) : null;
      return x ? `Bâtiment ${x[1].toUpperCase()}` : `Bâtiment ${k + 1}`;
    })();
    const niveauxBat = niveaux.filter((n) => (m.dalles ?? []).some((x) => x.niveau === n.niveau && x.nature !== "balcon" && dans(centroide(x.polygone_m), c)));
    const porteurs = (n: number) => (m.murs ?? []).filter((w) => w.niveau === n && w.nature !== "cloison" && dans(milieu(w), c));
    const murs0 = porteurs(bas.niveau);
    // Murs parallèles au sens court (|cos| < 0,17 avec u) → lignes porteuses le long du sens long, et inversement.
    const xsLong: number[] = [], xsCourt: number[] = [];
    for (const w of murs0) {
      const L = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
      if (L < 0.5) continue;
      const cu = Math.abs(((w.b[0] - w.a[0]) * u[0] + (w.b[1] - w.a[1]) * u[1]) / L);
      if (cu < 0.17) xsLong.push(pu(milieu(w)));
      else if (cu > 0.98) xsCourt.push(pv(milieu(w)));
    }
    const pl = portees(xsLong, umin, umax), pc = portees(xsCourt, vmin, vmax);
    const portee = r2(Math.min(Math.max(...pl), Math.max(...pc)));
    const dalle = epaisseurDalle(portee);
    const conseille = portee > PORTEE_DALLE_COURANTE_MAX_M;
    // Panneau déterminant : petite portée × grande portée de l'autre sens (refends filants d'une façade à l'autre).
    const ly = r2(Math.max(Math.max(...pl), Math.max(...pc)));
    if (pl.length && pc.length && ly > 0 && portee / ly >= 0.5 && dalle > H.dalle_min) quatreCotes.push({ nom: "", lx: portee, ly, dalle, conseille });
    const longueurVoiles = (ws: readonly MurMaquette[]) => ws.reduce((s, w) => s + Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]), 0);
    const emprise = aire(c);
    // Descente de charges, du haut vers le bas : le dernier niveau porte la toiture, chaque niveau son plancher
    // (plancher bas compris, supposé porté), ses voiles d'étage.
    const charges: ChargeNiveau[] = [];
    let cg = 0, cq = 0;
    const nb = niveauxBat.length ? niveauxBat : [bas];
    for (let i = nb.length - 1; i >= 0; i--) {
      const n = nb[i];
      const surf = (m.dalles ?? []).filter((x) => x.niveau === n.niveau && x.nature !== "balcon" && dans(centroide(x.polygone_m), c))
        .reduce((s, x) => s + aire(x.polygone_m) - (x.trous_m ?? []).reduce((t, h) => t + aire(h), 0), 0);
      const ws = porteurs(n.niveau);
      const hEtage = (nb[i + 1]?.altitude_m ?? n.altitude_m + n.hauteur_m + dalle) - n.altitude_m;
      const voiles = ws.reduce((s, w) => s + Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]) * hEtage * (w.nature === "facade" ? H.voile_facade : H.voile_refend), 0) * H.poids_ba;
      let g = surf * (dalle * H.poids_ba + H.g_sol + H.g_cloisons) + voiles;
      let q = surf * H.q_logement;
      if (i === nb.length - 1) { g += surf * (dalle * H.poids_ba + H.g_toiture); q += surf * H.q_toiture; }
      cg += g; cq += q;
      charges.unshift({ niveau: n.niveau, libelle: n.libelle, surface_m2: r0(surf), g_kn: r0(g), q_kn: r0(q), cumul_els_kn: r0(cg + cq), cumul_elu_kn: r0(H.coef_g_elu * cg + H.coef_q_elu * cq) });
    }
    const lv = longueurVoiles(murs0);
    const els = r0(cg + cq), elu = r0(H.coef_g_elu * cg + H.coef_q_elu * cq);
    const qels = lv > 0 ? (cg + cq) / lv : 0;
    if (!murs0.length) constats.push(`${nom} : aucun mur porteur dessiné au rez-de-chaussée, trame et charge linéique non calculées.`);
    if (quatreCotes.length && quatreCotes[quatreCotes.length - 1].nom === "") quatreCotes[quatreCotes.length - 1].nom = nom;
    batiments.push({
      nom, emprise_m2: r0(emprise), longueur_m: r2(umax - umin), largeur_m: r2(vmax - vmin), niveaux: nb.length,
      lignes_porteuses: { sens_long: pl.length + 1, sens_court: pc.length + 1 },
      portees_m: { sens_long: pl, sens_court: pc }, portee_dalle_m: portee, dalle_m: dalle,
      appui_intermediaire: { conseille, dalle_avec_appui_m: conseille ? epaisseurDalle(portee / 2) : null },
      voile_facade_m: H.voile_facade, voile_refend_m: H.voile_refend, longueur_voiles_rdc_m: r2(lv), charges,
      fondation: {
        charge_els_kn: els, charge_elu_kn: elu, lineique_els_kn_m: r0(qels), lineique_elu_kn_m: lv > 0 ? r0((H.coef_g_elu * cg + H.coef_q_elu * cq) / lv) : 0,
        largeur_semelle_m: Math.max(H.semelle_min, Math.ceil((qels / (H.sol_els * 1000)) * 20) / 20),
      },
    });
  });
  // PMR-OUVERTURE-1 (relecture de M11) : le ratio portée / 25 est celui d'une dalle portant dans UN sens ; sur un panneau
  // porté par ses quatre côtés (façades et refends), c'est un MAJORANT — le dire, sans inventer d'autre chiffre.
  if (quatreCotes.length) {
    const fr = (v: number) => (Math.round(v * 100) / 100).toString().replace(".", ",");
    const groupes = new Map<string, string[]>();
    for (const q of quatreCotes) { const k = `${fr(q.lx)} × ${fr(q.ly)} m|${Math.round(q.dalle * 100)}|${q.conseille}`; groupes.set(k, [...(groupes.get(k) ?? []), q.nom]); }
    for (const [k, noms] of groupes) {
      const [dim, cm, cons] = k.split("|");
      constats.push(`${noms.join(", ")} : panneau de ${dim} porté sur ses quatre côtés ; les ${cm} cm (portée / 25, dalle portant dans un sens) sont un majorant, réductible par un calcul en dalle portant dans les deux sens.${cons === "true" ? " L'appui conseillé recoupe le logement : sa place est à arrêter avec l'architecte." : ""}`);
    }
  }
  constats.push(
    "Murs porteurs supposés : façades et refends de la maquette ; cloisons non porteuses. Les murs sont supposés filants d'une façade à l'autre (trame lue sur le dessin, à confirmer).",
    "Charges réparties uniformément sur la longueur des voiles du rez-de-chaussée : les voiles les plus chargés (refends centraux) porteront davantage que la moyenne indiquée.",
    "Non pris en compte : neige, vent, séisme (calcul dynamique), poussée des terres, sous-sol, balcons, escaliers et ascenseurs, charges ponctuelles.",
  );
  return { version: VERSION_PREDIM, batiments, hypotheses: HYPOTHESES_PREDIM, constats, mention: MENTION_BET_STRUCTURE };
}
