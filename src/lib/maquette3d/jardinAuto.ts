// src/lib/maquette3d/jardinAuto.ts
// =============================================================================
// « Aménager le jardin » — module PUR, testé par jardinAuto.test.ts.
//   * terrasse bois devant la baie du séjour (côté dehors), salon de jardin dessus, deux transats à côté ;
//   * allée de gravier de la porte d'entrée jusqu'au bord du terrain, portillon au bout ;
//   * garage à côté de l'allée, accès dallé jusqu'à la limite avec portail, voiture garée devant ;
//   * piscine au-delà de la terrasse, portique de jeux dans le jardin ;
//   * haies ou clôture le long des limites du terrain (rectangle autour du bâtiment ou contour de la
//     parcelle), ouvertes au droit de l'allée ;
//   * un arbre dans les angles du terrain, quelques arbustes le long des façades.
// Rien n'est posé sur le bâtiment (ni sur ses balcons ou terrasses du plan). Les articles
// de jardin déjà posés sont remplacés ; les meubles de l'intérieur ne bougent pas.
// =============================================================================

import { estJardin, type ArticleCatalogue } from "./catalogue";
import { rotationVers } from "./architecture";
import { contourJardin, empriseBatiment, emplacementJardin, toucheBatiment, type Limite, type RectPlan, type ReglagesExterieur } from "./exterieur";
import { dansPolygone, emprise, estExterieure, nouvelIdMeuble, pieceSous, type Maquette, type MeublePlace, type Ouverture, type Pt } from "./modele";

export interface ResultatJardin {
  /** Meubles de l'intérieur gardés + articles de jardin posés. */
  readonly meubles: readonly MeublePlace[];
  readonly poses: number;
  readonly notes: readonly string[];
}

type M = Pick<Maquette, "pieces" | "niveaux" | "ouvertures" | "murs" | "dalles">;

const arr = (v: number): number => Math.round(v * 20) / 20;

/** Côté dehors d'une ouverture : normale unitaire en plan, et pièce intérieure. */
function versDehors(m: M, o: Ouverture): { n: Pt; mid: Pt; dedans: string } | null {
  const dx = o.b[0] - o.a[0];
  const dy = o.b[1] - o.a[1];
  const L = Math.hypot(dx, dy) || 1;
  const n: Pt = [-dy / L, dx / L];
  const mid: Pt = [(o.a[0] + o.b[0]) / 2, (o.a[1] + o.b[1]) / 2];
  for (const k of [1, -1]) {
    const dehors = pieceSous(m, o.niveau, mid[0] + k * n[0] * 0.45, mid[1] + k * n[1] * 0.45);
    const dedans = pieceSous(m, o.niveau, mid[0] - k * n[0] * 0.45, mid[1] - k * n[1] * 0.45);
    if ((!dehors || estExterieure(dehors)) && dedans && !estExterieure(dedans)) return { n: [k * n[0], k * n[1]], mid, dedans: `${dedans.fonction} ${dedans.titre}` };
  }
  return null;
}

/** Coins réels d'un élément l × p pivoté (même convention que la scène : axe l = (cos r, sin r) en plan). */
function coins(x: number, y: number, l: number, p: number, rot: number): Pt[] {
  const r = (rot * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return ([[-l / 2, -p / 2], [l / 2, -p / 2], [l / 2, p / 2], [-l / 2, p / 2]] as Pt[]).map(([u, w]) => [x + u * c + w * s, y + u * s - w * c] as Pt);
}

/** Éléments que « Aménager le jardin » peut poser ; l'utilisateur coche ceux qu'il veut. */
export type ElementJardin = "allee" | "terrasse" | "arbres" | "garage" | "piscine" | "portique";
export const ELEMENTS_JARDIN: readonly [ElementJardin, string][] = [
  ["allee", "Allée et portillon"], ["terrasse", "Terrasse et salon"], ["arbres", "Arbres et arbustes"],
  ["garage", "Garage, accès, portail et voiture"], ["piscine", "Piscine"], ["portique", "Portique de jeux"],
];
/** Par défaut : le minimum (allée, terrasse, arbres) ; garage, piscine et portique seulement si on les coche. */
export const INCLURE_DEFAUT: Readonly<Record<ElementJardin, boolean>> = { allee: true, terrasse: true, arbres: true, garage: false, piscine: false, portique: false };

export function amenagerJardin(
  m: M, existants: readonly MeublePlace[], catalogue: readonly ArticleCatalogue[],
  reglages: Pick<ReglagesExterieur, "parcelle" | "jardin_m"> & { readonly limite?: Limite },
  inclure: Partial<Record<ElementJardin, boolean>> = INCLURE_DEFAUT,
): ResultatJardin {
  const veut = (e: ElementJardin): boolean => inclure[e] ?? INCLURE_DEFAUT[e] ?? false;
  const parId = new Map(catalogue.map((a) => [a.id, a]));
  const interieur = existants.filter((x) => { const a = parId.get(x.catalogue); return !a || !estJardin(a); });
  const n0 = Math.min(...m.niveaux.map((n) => n.niveau));
  const zone = contourJardin(m, reglages);
  const [bx0, by0, bx1, by1] = empriseBatiment(m);
  const occupes: RectPlan[] = [];
  const poses: MeublePlace[] = [];
  const notes: string[] = [];

  const rectDe = (x: number, y: number, l: number, p: number, rot: number): RectPlan => {
    const e = emprise(x, y, l, p, rot);
    return { x0: e.x - e.hx, x1: e.x + e.hx, y0: e.y - e.hy, y1: e.y + e.hy };
  };
  const dansZone = (pts: readonly Pt[]): boolean => pts.every(([x, y]) => dansPolygone(x, y, zone));
  const libre = (r: RectPlan, marge = 0.05): boolean =>
    !toucheBatiment(m, r) && occupes.every((o) => r.x1 + marge <= o.x0 || o.x1 + marge <= r.x0 || r.y1 + marge <= o.y0 || o.y1 + marge <= r.y0);
  /** Pose si la place est libre (ou si `force` : sur une terrasse déjà posée). `occupe` : compte pour les suivants. */
  const poser = (id: string, x: number, y: number, rot: number, force = false, marge = 0.05, occupe = true): boolean => {
    const a = parId.get(id);
    if (!a) return false;
    const [l, p] = a.dimensions_m;
    const r = rectDe(x, y, l, p, rot);
    if (!force && (!dansZone([...coins(x, y, l, p, rot), [x, y]]) || !libre(r, marge))) return false;
    if (!force && occupe) occupes.push(r);
    poses.push({ id: nouvelIdMeuble(), catalogue: id, niveau: n0, x: arr(x), y: arr(y), rotation_deg: rot });
    return true;
  };

  const ouvertures = m.ouvertures.filter((o) => o.niveau === n0);

  // 1. Allée de la porte d'entrée jusqu'au bord du terrain (d'abord : l'accès prime).
  const portes = ouvertures
    .filter((o) => o.type === "porte")
    .map((o) => ({ o, d: versDehors(m, o) }))
    .filter((x): x is { o: Ouverture; d: NonNullable<ReturnType<typeof versDehors>> } => !!x.d)
    .sort((a, b) => Number(/entr[ée]e|hall/i.test(b.d.dedans)) - Number(/entr[ée]e|hall/i.test(a.d.dedans)));
  let axeAllee: { mid: Pt; n: Pt } | null = null;
  const allee = veut("allee") ? parId.get("allee-gravier") : undefined;
  if (portes[0] && allee) {
    const { mid, n } = portes[0].d;
    const horizontale = Math.abs(n[1]) >= Math.abs(n[0]);
    const pas = allee.dimensions_m[1];
    const rot = horizontale ? 0 : 90;
    let k = 0;
    // Premier dallage à 25 cm du nu de la façade (au-delà de la garde de 20 cm autour du bâtiment).
    for (let d = pas / 2 + 0.25; ; d += pas) {
      const x = mid[0] + n[0] * d;
      const y = mid[1] + n[1] * d;
      const r = rectDe(x, y, allee.dimensions_m[0], pas, rot);
      if (!dansZone([[r.x0, r.y0], [r.x1, r.y0], [r.x1, r.y1], [r.x0, r.y1]])) break;
      if (poser("allee-gravier", x, y, rot, false, -0.01)) { // dalles d'allée jointives
        k++;
        axeAllee = { mid, n };
      } else if (k > 0) break;
      if (d > 60) break;
    }
    if (!k) notes.push("Pas de place pour l'allée devant la porte d'entrée.");
  } else if (allee) notes.push("Porte d'entrée non repérée sur le plan : pas d'allée.");

  /** Distance, le long de n depuis o, jusqu'à la sortie du terrain (pas de 10 cm). */
  const sortie = (o: Pt, n: Pt): number => {
    let t = 0;
    while (t < 80 && dansPolygone(o[0] + n[0] * (t + 0.1), o[1] + n[1] * (t + 0.1), zone)) t += 0.1;
    return t;
  };
  /** Accès percés dans la haie : axe, direction, demi-largeur, et l'article de portail à poser au bout. */
  const acces: { o: Pt; n: Pt; demi: number; portail: string }[] = [];
  if (axeAllee) acces.push({ o: axeAllee.mid, n: axeAllee.n, demi: 1.0, portail: "portillon" });

  // 1 bis. Garage à côté de l'allée (porte vers l'extérieur), accès dallé jusqu'à la limite, voiture devant.
  const garage = veut("garage") ? parId.get("garage") : undefined;
  if (garage && portes[0]) {
    const { mid, n } = portes[0].d;
    const [gl, gp] = garage.dimensions_m;
    const lat: Pt = [-n[1], n[0]];
    const rot = rotationVers(n);
    let place: { o: Pt; x: number; y: number } | null = null;
    for (const recul of [gp / 2 + 0.6, gp / 2 + 2, gp / 2 + 4]) {
      for (const dec of [2.6, 3.6, 5, 7]) for (const sgn of [1, -1]) {
        if (place) break;
        const o: Pt = [mid[0] + lat[0] * dec * sgn + lat[0] * (gl / 2) * sgn, mid[1] + lat[1] * dec * sgn + lat[1] * (gl / 2) * sgn];
        const x = o[0] + n[0] * recul;
        const y = o[1] + n[1] * recul;
        if (poser("garage", x, y, rot)) place = { o, x, y };
      }
    }
    if (place) {
      // Accès en dalles de 3 × 3 m, du garage à la limite ; la voiture se gare dessus.
      const dalle = parId.get("dallage");
      const depart = Math.hypot(place.x - place.o[0], place.y - place.o[1]) + gp / 2;
      if (dalle) {
        for (let t = depart + 1.5; t + 1.5 <= depart + sortie([place.o[0] + n[0] * depart, place.o[1] + n[1] * depart], n) + 0.01; t += 3) {
          if (!poser("dallage", place.o[0] + n[0] * t, place.o[1] + n[1] * t, rot, false, -0.01)) break;
        }
      }
      const voiture = parId.get("voiture");
      if (voiture) {
        // Garée devant la porte du garage, sur l'accès (seulement si elle tient dans le terrain).
        const vx = place.o[0] + n[0] * (depart + 2.6);
        const vy = place.o[1] + n[1] * (depart + 2.6);
        const rv = (rot + 90) % 360;
        let garee = dansZone([...coins(vx, vy, voiture.dimensions_m[0], voiture.dimensions_m[1], rv), [vx, vy]]) && poser("voiture", vx, vy, rv, true);
        if (!garee) {
          // Terrain trop court devant le garage : la voiture se gare à côté.
          const [vl, vp] = voiture.dimensions_m;
          const pos = emplacementJardin(m, zone, occupes, vl, vp, place.x, place.y);
          garee = !!pos && poser("voiture", pos[0], pos[1], 0);
        }
        if (!garee) notes.push("Pas de place pour garer la voiture.");
      }
      acces.push({ o: place.o, n, demi: 2.0, portail: "portail" });
    } else notes.push("Pas de place pour le garage à côté de l'allée.");
  }

  // 2. Terrasse devant la baie du séjour (sinon la plus grande baie, sinon façade sud).
  const baies = ouvertures
    .filter((o) => o.type === "baie" || o.type === "fenetre")
    .map((o) => ({ o, d: versDehors(m, o), L: Math.hypot(o.b[0] - o.a[0], o.b[1] - o.a[1]) }))
    .filter((x): x is { o: Ouverture; d: NonNullable<ReturnType<typeof versDehors>>; L: number } => !!x.d)
    .sort((a, b) => {
      const sej = (x: typeof a): number => (/s[ée]jour|salon|living|repas/i.test(x.d.dedans) ? 10 : 0) + (x.o.type === "baie" ? 5 : 0);
      return sej(b) - sej(a) || b.L - a.L;
    });
  const terrasse = veut("terrasse") ? parId.get("terrasse-bois") : undefined;
  let surTerrasse: { x: number; y: number; n: Pt; rot: number } | null = null;
  if (terrasse) {
    const [l, p] = terrasse.dimensions_m;
    const depart = baies[0]
      ? { mid: baies[0].d.mid, n: baies[0].d.n }
      : { mid: [(bx0 + bx1) / 2, by0] as Pt, n: [0, -1] as Pt };
    const horizontale = Math.abs(depart.n[1]) >= Math.abs(depart.n[0]);
    const rot = horizontale ? 0 : 90;
    const prof = horizontale ? p : l;
    for (let recul = prof / 2 + 0.05; recul < prof / 2 + 3; recul += 0.25) {
      const x = depart.mid[0] + depart.n[0] * recul;
      const y = depart.mid[1] + depart.n[1] * recul;
      if (poser("terrasse-bois", x, y, rot)) {
        surTerrasse = { x, y, n: depart.n, rot };
        break;
      }
    }
    if (surTerrasse) {
      poser("salon-jardin", surTerrasse.x, surTerrasse.y, 0, true);
      // Deux transats sur la pelouse, à côté de la terrasse.
      const cote: Pt = [-depart.n[1], depart.n[0]];
      const decal = (horizontale ? l : p) / 2 + 0.8;
      const rotT = horizontale ? (depart.n[1] < 0 ? 0 : 180) : depart.n[0] > 0 ? 90 : 270;
      for (const k of [0, 1]) poser("transat", surTerrasse.x + cote[0] * (decal + k * 0.9), surTerrasse.y + cote[1] * (decal + k * 0.9), rotT);
    } else notes.push("Pas de place pour la terrasse : élargissez le jardin.");
  }

  // 2 bis. Piscine au-delà de la terrasse (au moins 1,5 m de plage), sinon où il y a la place.
  const piscine = veut("piscine") ? parId.get("piscine") : undefined;
  if (piscine) {
    const [l, p] = piscine.dimensions_m;
    let ok = false;
    if (surTerrasse) {
      const horiz = Math.abs(surTerrasse.n[1]) >= Math.abs(surTerrasse.n[0]);
      const prof = (terrasse ? (horiz ? terrasse.dimensions_m[1] : terrasse.dimensions_m[0]) : 3) / 2;
      for (let recul = prof + 1.5 + p / 2; recul < prof + 8 && !ok; recul += 0.5) {
        for (const glisse of [0, 2, -2, 4, -4]) {
          if (ok) break;
          const x = surTerrasse.x + surTerrasse.n[0] * recul - surTerrasse.n[1] * glisse;
          const y = surTerrasse.y + surTerrasse.n[1] * recul + surTerrasse.n[0] * glisse;
          ok = poser("piscine", x, y, horiz ? 0 : 90, false, 1.2);
        }
      }
    }
    if (!ok) {
      const pos = emplacementJardin(m, zone, occupes.map((o) => ({ x0: o.x0 - 1.2, x1: o.x1 + 1.2, y0: o.y0 - 1.2, y1: o.y1 + 1.2 })), l, p, (bx0 + bx1) / 2, by0 - p / 2 - 3);
      ok = !!pos && poser("piscine", pos[0], pos[1], 0, false, 1.2);
    }
    if (!ok) notes.push("Pas de place pour la piscine (8 × 4 m avec 1,2 m de plage).");
  }

  // 2 ter. Portique de jeux, du côté opposé à la terrasse si possible.
  const portique = veut("portique") ? parId.get("portique") : undefined;
  if (portique) {
    const [l, p] = portique.dimensions_m;
    const n = surTerrasse?.n ?? [0, -1];
    const [cx, cy] = [(bx0 + bx1) / 2, (by0 + by1) / 2];
    const cible: Pt = [cx - n[0] * ((bx1 - bx0) / 2 + 5), cy - n[1] * ((by1 - by0) / 2 + 5)];
    const pos = emplacementJardin(m, zone, occupes.map((o) => ({ x0: o.x0 - 1.5, x1: o.x1 + 1.5, y0: o.y0 - 1.5, y1: o.y1 + 1.5 })), l + 3, p + 3, cible[0], cible[1])
      ?? emplacementJardin(m, zone, occupes, l + 3, p + 3, cx, cy);
    if (!pos || !poser("portique", pos[0], pos[1], 0, false, 1.5)) notes.push("Pas de place pour le portique de jeux (zone de sécurité de 1,5 m).");
  }

  // 3. Haie ou clôture le long de chaque limite du terrain, ouverte au droit de l'allée.
  const limite = reglages.limite ?? "haie";
  const idLimite = limite === "cloture" ? "cloture" : "haie";
  const artLimite = limite === "aucune" ? undefined : parId.get(idLimite);
  if (artLimite) {
    const [l, p] = artLimite.dimensions_m;
    // Ouvertures au droit de l'allée et de l'accès au garage (portillon et portail).
    const pres = (x: number, y: number): boolean => acces.some((a) => {
      const vx = x - a.o[0];
      const vy = y - a.o[1];
      return vx * a.n[0] + vy * a.n[1] > 0 && Math.abs(vx * a.n[1] - vy * a.n[0]) < a.demi + l / 2 - 0.2;
    });
    for (let i = 0; i < zone.length; i++) {
      const a = zone[i];
      const b = zone[(i + 1) % zone.length];
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L < l * 0.6) continue;
      const ux = (b[0] - a[0]) / L;
      const uy = (b[1] - a[1]) / L;
      // Contour en sens trigonométrique : l'intérieur est à gauche.
      const nx = -uy;
      const ny = ux;
      const rot = Math.round(((Math.atan2(uy, ux) * 180) / Math.PI + 360) % 360);
      const n = Math.max(1, Math.floor((L - 0.3) / l));
      const pasL = (L - 0.3) / n;
      for (let k = 0; k < n; k++) {
        const t = 0.15 + pasL * (k + 0.5);
        const x = a[0] + ux * t + nx * (p / 2 + 0.03);
        const y = a[1] + uy * t + ny * (p / 2 + 0.03);
        if (!pres(x, y)) poser(idLimite, x, y, rot, false, 0.05, false);
      }
    }
  }

  // 3 bis. Portillon au bout de l'allée, portail au bout de l'accès du garage (sur la limite).
  for (const a of acces) {
    if (!parId.get(a.portail)) continue;
    const t = sortie(a.o, a.n);
    poser(a.portail, a.o[0] + a.n[0] * (t - 0.25), a.o[1] + a.n[1] * (t - 0.25), rotationVers(a.n), true);
  }

  // 4. Arbres dans les angles du terrain (vers l'intérieur, sur la bissectrice), arbustes le long des façades.
  const arbre = veut("arbres") ? parId.get("arbre") : undefined;
  if (arbre) {
    const r = arbre.dimensions_m[0] / 2 + 0.8;
    const angles: Pt[] = zone.map((q, i) => {
      const a = zone[(i - 1 + zone.length) % zone.length];
      const b = zone[(i + 1) % zone.length];
      const ua = [a[0] - q[0], a[1] - q[1]];
      const ub = [b[0] - q[0], b[1] - q[1]];
      const la = Math.hypot(ua[0], ua[1]) || 1;
      const lb = Math.hypot(ub[0], ub[1]) || 1;
      const bx = ua[0] / la + ub[0] / lb;
      const by = ua[1] / la + ub[1] / lb;
      const lbis = Math.hypot(bx, by) || 1;
      return [q[0] + (bx / lbis) * r * 1.4, q[1] + (by / lbis) * r * 1.4] as Pt;
    }).filter(([x, y]) => dansPolygone(x, y, zone));
    // Pas plus de 6 arbres : les angles les plus éloignés les uns des autres.
    const choisis: Pt[] = [];
    for (const c of angles) if (choisis.length < 6 && choisis.every((d) => Math.hypot(c[0] - d[0], c[1] - d[1]) > 4)) choisis.push(c);
    choisis.forEach(([x, y], i) => {
      if (!poser(i % 2 ? "arbre-petit" : "arbre", x, y, 0)) {
        const a = parId.get("arbre-petit");
        const pos = a ? emplacementJardin(m, zone, occupes, a.dimensions_m[0], a.dimensions_m[1], x, y) : null;
        if (pos && Math.hypot(pos[0] - x, pos[1] - y) < 3) poser("arbre-petit", pos[0], pos[1], 0);
      }
    });
  }
  if (veut("arbres") && parId.get("arbuste")) {
    const g = 0.9;
    const candidats: Pt[] = [
      [bx0 - g, by0 - g], [bx1 + g, by0 - g], [bx1 + g, by1 + g], [bx0 - g, by1 + g],
      [(bx0 + bx1) / 2, by1 + g], [bx0 - g, (by0 + by1) / 2], [bx1 + g, (by0 + by1) / 2],
    ];
    for (const [x, y] of candidats) poser("arbuste", x, y, 0);
  }

  if (!poses.length) notes.push("Aucun élément posé : le terrain autour du bâtiment est trop étroit.");
  return { meubles: [...interieur, ...poses], poses: poses.length, notes };
}
