// supabase/functions/_shared/plans/pmr/controlePmr.ts — M10-M19-PERMIS-1 (18/12/2026)
// =============================================================================
// M10 « Contrôle PMR » — contrôle INDICATIF des plans de principe produits par M08 (la maquette proposée redessinée par
// mission-plans-v1 : niveaux, logements, halls et paliers communs, escaliers, portes) contre les règles d'accessibilité
// des bâtiments d'habitation collectifs NEUFS. Module PUR : aucune base, aucun réseau, aucune horloge.
//
// Textes (cités par numéro, jamais recopiés) :
//   · arrêté du 24 décembre 2015 relatif à l'accessibilité aux personnes handicapées des bâtiments d'habitation
//     collectifs et des maisons individuelles lors de leur construction (Légifrance JORFTEXT000031692481, modifié par les
//     arrêtés des 23 mars 2016, 11 octobre 2019 et 11 septembre 2020) : art. 2 (cheminements extérieurs), 3
//     (stationnement), 4 (accès au bâtiment), 5 (circulations horizontales communes), 6 (circulations verticales :
//     6.1 escaliers, 6.2 ascenseurs), 8 (portes des parties communes), 11 (caractéristiques de base des logements), 13
//     (logements au rez-de-chaussée ou desservis par ascenseur : unité de vie, chambre, salle d'eau, WC), annexe 2
//     (espace de manœuvre avec possibilité de demi-tour : cercle de 1,50 m) ;
//   · code de la construction et de l'habitation, numérotation en vigueur depuis le 1er juillet 2021 (décret
//     n° 2021-872 du 30 juin 2021) : art. R.162-1 à R.162-4 (construction de bâtiments d'habitation collectifs) ;
//     R.162-3 (ex-R.111-5) : ascenseur obligatoire dans les parties de bâtiment comportant plus de deux étages de
//     logements au-dessus ou au-dessous du rez-de-chaussée (seuil abaissé par le décret n° 2019-305 du 11 avril 2019
//     pour les permis déposés depuis le 1er octobre 2019) ; R.162-4 (ex-R.111-18-2) : parmi les logements du
//     rez-de-chaussée ou desservis par ascenseur, 20 % (et au moins un) accessibles dès la construction, les autres
//     logements desservis par ascenseur « évolutifs » (décret n° 2019-305, pris pour l'art. 64 de la loi ELAN
//     n° 2018-1021 du 23 novembre 2018). Vérification des citations : docs/mon-petit-promoteur/PMR-ARTICLES-1.md.
//
// Pour chaque point : « conforme », « non conforme » ou « non contrôlable sur un plan de principe », avec la VALEUR
// MESURÉE sur le dessin. Il n'y a JAMAIS de verdict « conforme » global : un plan de principe ne porte ni mobilier, ni
// altimétrie, ni voirie. Réserve portée partout : à faire vérifier par un contrôleur technique ou un architecte.
// =============================================================================

import { geometrieDemiTournant, type Escalier, type Maquette, type PieceMaquette, type Pt } from '../../../../../src/lib/maquette3d/modele.ts';

export const VERSION_CONTROLE_PMR = 'pmr-principe/1' as const;
export const RESERVE_PMR = 'Contrôle indicatif sur des plans de principe : il ne vaut pas attestation d’accessibilité — à faire vérifier par un contrôleur technique ou un architecte.';
export const TEXTE_ARRETE = 'arrêté du 24 décembre 2015';

export type StatutPointPmr = 'conforme' | 'non_conforme' | 'non_controlable';
export const LIBELLE_STATUT_PMR: Readonly<Record<StatutPointPmr, string>> = {
  conforme: 'conforme', non_conforme: 'non conforme', non_controlable: 'non contrôlable sur un plan de principe',
};

export interface PointPmr {
  /** Identifiant stable du point (« portes_palieres », « escalier_giron »…). */
  readonly id: string;
  readonly theme: string;
  /** Article(s) cité(s) par numéro. */
  readonly article: string;
  /** Exigence résumée (valeur seuil). */
  readonly exigence: string;
  /** Valeur mesurée sur le dessin (ou ce qui manque pour la mesurer). */
  readonly mesure: string;
  readonly statut: StatutPointPmr;
  readonly note?: string;
}

export interface ControlePmr {
  readonly version: typeof VERSION_CONTROLE_PMR;
  readonly points: readonly PointPmr[];
  readonly compte: Readonly<Record<StatutPointPmr, number>>;
  readonly logements: {
    readonly total: number; readonly au_rdc: number; readonly en_etage: number; readonly concernes: number;
    readonly accessibles_min: number; readonly etages_au_dessus_rdc: number; readonly ascenseur_exige: boolean; readonly ascenseur_dessine: boolean;
  };
  readonly reserve: string;
}

// ── Géométrie (pure) ─────────────────────────────────────────────────────────

const r2 = (v: number) => Math.round(v * 100) / 100;
const fr = (v: number, d = 2) => v.toFixed(d).replace('.', ',');
const m = (v: number) => `${fr(v)} m`;
const cm = (v: number) => `${Math.round(v * 100)} cm`;
/** PMR-OUVERTURE-1 : hauteur de marche au millimètre (16,875 cm → « 16,9 cm », pas « 17 cm » qui se lit comme le maximum). */
const cmMarche = (v: number) => `${(Math.round(v * 1000) / 10).toString().replace('.', ',')} cm`;
const dist = (a: Pt, b: Pt) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const sansAccents = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

function dansPoly(x: number, y: number, p: readonly Pt[]): boolean {
  let dedans = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, yi] = p[i], [xj, yj] = p[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi || 1e-12) + xi) dedans = !dedans;
  }
  return dedans;
}
function distSegment(x: number, y: number, a: Pt, b: Pt): number {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l2));
  return Math.hypot(x - (a[0] + t * dx), y - (a[1] + t * dy));
}
export function distanceContour(x: number, y: number, p: readonly Pt[]): number {
  let d = Infinity;
  for (let i = 0; i < p.length; i++) d = Math.min(d, distSegment(x, y, p[i], p[(i + 1) % p.length]));
  return d;
}
/** Diamètre du plus grand cercle inscrit dans la pièce VIDE (grille de 5 cm). */
export function diametreInscrit(p: readonly Pt[]): number {
  if (p.length < 3) return 0;
  const xs = p.map((q) => q[0]), ys = p.map((q) => q[1]);
  let best = 0;
  for (let x = Math.min(...xs); x <= Math.max(...xs) + 1e-9; x += 0.05) {
    for (let y = Math.min(...ys); y <= Math.max(...ys) + 1e-9; y += 0.05) {
      if (dansPoly(x, y, p)) best = Math.max(best, distanceContour(x, y, p));
    }
  }
  return r2(2 * best);
}
/** Côtés (petit, grand) d'une pièce rectangulaire (4 sommets) ; null sinon. */
export function cotesRectangle(p: readonly Pt[]): { l: number; L: number } | null {
  if (p.length !== 4) return null;
  const a = dist(p[0], p[1]), b = dist(p[1], p[2]), c = dist(p[2], p[3]), d = dist(p[3], p[0]);
  if (Math.abs(a - c) > 0.05 || Math.abs(b - d) > 0.05) return null;
  return { l: r2(Math.min(a, b)), L: r2(Math.max(a, b)) };
}
const centre = (p: readonly Pt[]): Pt => [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length];

// ── Lecture des pièces de la proposition ────────────────────────────────────

const estCommun = (p: Pick<PieceMaquette, 'titre' | 'fonction'>) => /\bcommun/.test(sansAccents(`${p.titre} ${p.fonction}`));
/**
 * PLANS-CONFORMES-2 — logement DÉSIGNÉ accessible par le plan (« Chambre 1 · A01 (T4, LLS, accessible PMR) », variante
 * « chambre accessible économe » de planPropose.ts). Sans aucune désignation, le contrôle reste celui d'avant.
 */
const RE_ACCESSIBLE = /\(T\d[^)]*\baccessible PMR\b[^)]*\)/;
/** Demi-tournant lisible (rectangle, côté du virage connu) : géométrie partagée avec la 3D et l'IFC. */
const estDemiTournant = (s: Escalier): boolean => s.forme === 'demi_tournant' && !!s.tournant && s.polygone_m.length === 4 && !!cotesRectangle(s.polygone_m);
const RE_LOGEMENT = /·\s*([A-Z]\d{2,3})\s*\((T\d)/;
/** Logement d'une pièce (« Séjour · A01 (T4) » → A01 / T4) ; null pour une partie commune ou un plateau libre. */
export function logementDe(p: Pick<PieceMaquette, 'titre'>): { id: string; typo: string } | null {
  const x = RE_LOGEMENT.exec(p.titre);
  return x ? { id: x[1], typo: x[2] } : null;
}
type Nature = 'sejour' | 'cuisine' | 'sde' | 'wc' | 'chambre' | 'degagement' | 'autre';
function natureDe(p: Pick<PieceMaquette, 'titre' | 'fonction'>): Nature {
  const t = sansAccents(`${p.titre.split('·')[0]} ${p.fonction}`);
  if (/\bwc\b|toilette|cabinet d.aisance/.test(t)) return 'wc';
  if (/salle d.eau|salle de bains?|\bsde\b|douche/.test(t)) return 'sde';
  if (/chambre/.test(t)) return 'chambre';
  if (/sejour/.test(t)) return 'sejour';
  if (/cuisine/.test(t)) return 'cuisine';
  if (/degagement|entree|couloir|circulation/.test(t)) return 'degagement';
  return 'autre';
}

/**
 * Chambre (arrêté du 24 décembre 2015, art. 13 et annexe 2 ; PMR-ARTICLES-1) : lit de 1,40 × 1,90 m, tête contre un mur,
 * avec SOIT des passages de 0,90 m sur les deux grands côtés et de 1,20 m sur le petit côté libre, SOIT 1,20 m sur les deux
 * grands côtés et 0,90 m sur le petit côté libre ; plus, hors emprise du lit, un cercle de 1,50 m (demi-tour), qui peut
 * empiéter sur les passages. Pièce rectangulaire VIDE (l ≤ L), les deux orientations du lit sont essayées ; les
 * chevauchements admis par l'annexe 2 (débattement de porte, dessous d'un lavabo) ne sont pas comptés.
 */
export function chambreAccueilleLitEtCercle(l: number, L: number): boolean {
  const LIT = { l: 1.4, L: 1.9 }, R = 0.75, EPS = 1e-6;
  const PASSAGES = [{ cotes: 0.9, pied: 1.2 }, { cotes: 1.2, pied: 0.9 }];
  for (const [X, Y] of [[l, L], [L, l]]) {
    if (X < 2 * R - EPS || Y < 2 * R - EPS) continue;
    for (const p of PASSAGES) {
      if (X < LIT.l + 2 * p.cotes - EPS || Y < LIT.L + p.pied - EPS) continue;
      // Lit : x ∈ [x0, x0 + 1,40], y ∈ [0, 1,90] (tête contre le mur y = 0). Cercle : centre à ≥ 0,75 m des murs et du
      // lit. La distance au lit est convexe en (centre, x0) : son maximum est atteint à un sommet du domaine, d'où le
      // seul examen des positions extrêmes du lit et des coins du rectangle des centres possibles (exact, sans grille).
      for (const x0 of [p.cotes, X - LIT.l - p.cotes]) {
        for (const cx of [R, X - R]) {
          for (const cy of [R, Y - R]) {
            const dx = Math.max(x0 - cx, 0, cx - (x0 + LIT.l)), dy = Math.max(0, cy - LIT.L);
            if (Math.hypot(dx, dy) >= R - EPS) return true;
          }
        }
      }
    }
  }
  return false;
}

// ── Contrôle ─────────────────────────────────────────────────────────────────

export interface EntreeControlePmr {
  readonly maquette: Pick<Maquette, 'niveaux' | 'pieces' | 'ouvertures' | 'escaliers'> & Partial<Pick<Maquette, 'gaines'>>;
  /** Hauteur d'étage de référence (m), si les niveaux de la maquette ne la donnent pas. */
  readonly hauteurEtageM?: number | null;
}

export function controlerPmr(e: EntreeControlePmr): ControlePmr {
  const mq = e.maquette;
  const points: PointPmr[] = [];
  const pt = (p: PointPmr) => points.push(p);
  const art = (n: string) => `${TEXTE_ARRETE}, art. ${n}`;

  // Logements et niveaux
  const parLogement = new Map<string, { id: string; typo: string; niveau: number; pieces: PieceMaquette[] }>();
  for (const p of mq.pieces) {
    const lg = logementDe(p);
    if (!lg) continue;
    const k = `${p.niveau}:${lg.id}`;
    if (!parLogement.has(k)) parLogement.set(k, { ...lg, niveau: p.niveau, pieces: [] });
    parLogement.get(k)!.pieces.push(p);
  }
  const logements = [...parLogement.values()];
  const niveauxLogements = [...new Set(logements.map((l) => l.niveau))].sort((a, b) => a - b);
  const etages = niveauxLogements.length ? Math.max(0, niveauxLogements[niveauxLogements.length - 1]) : 0;
  const auRdc = logements.filter((l) => l.niveau <= 0).length;
  const ascenseurDessine = (mq.gaines ?? []).length > 0 || mq.pieces.some((p) => /ascenseur/.test(sansAccents(p.titre)));
  const ascenseurExige = etages > 2;
  // Ascenseur exigé (dessiné ou non) : tous les logements en relèvent ; sinon ceux du rez-de-chaussée seulement.
  const desservis = ascenseurDessine || ascenseurExige;
  const concernes = desservis ? logements.length : auRdc;
  const accessiblesMin = concernes > 0 ? Math.max(1, Math.ceil(concernes * 0.2 - 1e-9)) : 0;
  const communs = mq.pieces.filter(estCommun);
  const designes = logements.filter((l) => (desservis || l.niveau <= 0) && l.pieces.some((p) => RE_ACCESSIBLE.test(p.titre)));

  // 1. Cheminement extérieur, accès, stationnement : non dessinés sur un plan de principe.
  pt({ id: 'cheminement_exterieur', theme: 'Cheminement extérieur', article: art('2'), exigence: 'largeur ≥ 1,20 m, pente ≤ 5 % (tolérances courtes), dévers ≤ 2 %, ressaut ≤ 2 cm',
    mesure: 'voirie, cheminements et altimétrie du terrain non dessinés', statut: 'non_controlable' });
  pt({ id: 'acces_batiment', theme: 'Accès au bâtiment', article: art('2 et 4'), exigence: 'accès de plain-pied depuis le cheminement, commandes et interphonie entre 0,90 m et 1,30 m',
    mesure: 'niveau du rez-de-chaussée par rapport au terrain non connu', statut: 'non_controlable' });
  pt({ id: 'stationnement', theme: 'Places de stationnement adaptées', article: art('3'),
    exigence: 'au moins 5 % des places des occupants et 5 % des places visiteurs (arrondi à l’unité supérieure), largeur ≥ 3,30 m', // vérifié (PMR-ARTICLES-1) : 2 % est la règle des ERP, pas des logements
    mesure: `stationnement non dessiné ; à titre d’exemple, ${logements.length} place(s) (une par logement) → au moins ${Math.max(1, Math.ceil(logements.length * 0.05 - 1e-9))} place(s) adaptée(s)`,
    statut: 'non_controlable' });

  // 2. Circulations communes horizontales : largeur libre du hall / palier, volée d'escalier déduite.
  if (!communs.length) {
    pt({ id: 'circulations_communes', theme: 'Circulations communes (halls, paliers)', article: art('5 (renvoi à l’art. 2)'), exigence: 'largeur ≥ 1,20 m', mesure: 'aucun hall ni palier commun dessiné', statut: 'non_controlable' });
  } else {
    let min = Infinity;
    let demi = false;
    for (const c of communs) {
      const r = cotesRectangle(c.polygone_m);
      const largeur = r ? r.l : diametreInscrit(c.polygone_m);
      const dedans = mq.escaliers.filter((s) => s.niveau === c.niveau && dansPoly(...centre(s.polygone_m), c.polygone_m));
      const volee = dedans.filter((s) => !estDemiTournant(s)).reduce((mx, s) => Math.max(mx, s.largeur_m ?? cotesRectangle(s.polygone_m)?.l ?? 0), 0);
      // PLANS-CONFORMES-2 : un demi-tournant occupe le FOND de la cage (on n'y passe pas à côté) : le passage est le palier
      // d'étage devant lui, de toute la largeur du hall, sur la longueur que l'escalier laisse libre.
      let passage = largeur - volee;
      for (const s of dedans.filter(estDemiTournant)) {
        demi = true;
        const e = cotesRectangle(s.polygone_m)!;
        passage = Math.min(passage, r ? Math.min(r.l, r.L - e.L) : largeur);
      }
      min = Math.min(min, passage);
    }
    pt({ id: 'circulations_communes', theme: 'Circulations communes (halls, paliers)', article: art('5 (renvoi à l’art. 2)'), exigence: 'largeur ≥ 1,20 m',
      mesure: demi
        ? `${m(min)} de passage libre au plus étroit (palier d’étage devant l’escalier demi-tournant, au fond de la cage)`
        : `${m(min)} de passage libre au plus étroit (largeur du hall ou du palier, volée d’escalier déduite)`,
      statut: min >= 1.2 - 1e-6 ? 'conforme' : 'non_conforme' });
  }

  // 3. Portes : entrée du bâtiment, portes palières (entrée des logements), portes intérieures.
  const portes = mq.ouvertures.filter((o) => o.type === 'porte').map((o) => {
    const c: Pt = [(o.a[0] + o.b[0]) / 2, (o.a[1] + o.b[1]) / 2];
    const surCommun = communs.some((p) => p.niveau === o.niveau && distanceContour(c[0], c[1], p.polygone_m) < 0.35);
    const dansLogement = mq.pieces.some((p) => p.niveau === o.niveau && logementDe(p) && distanceContour(c[0], c[1], p.polygone_m) < 0.35);
    const sorte = surCommun && !dansLogement ? 'entree' : surCommun ? 'paliere' : 'interieure';
    return { sorte, largeur: r2(dist(o.a, o.b)) };
  });
  const regle = [
    { sorte: 'entree', id: 'porte_entree', theme: 'Porte d’entrée du bâtiment (hall)', article: art('8'), seuil: 0.9, exigence: 'largeur nominale ≥ 0,90 m (passage utile ≥ 0,83 m), seuil ≤ 2 cm' },
    { sorte: 'paliere', id: 'portes_palieres', theme: 'Portes d’entrée des logements', article: art('11'), seuil: 0.9, exigence: 'largeur nominale ≥ 0,90 m (passage utile ≥ 0,83 m)' },
    { sorte: 'interieure', id: 'portes_interieures', theme: 'Portes intérieures des logements', article: art('11'), seuil: 0.8, exigence: 'largeur nominale ≥ 0,80 m (passage utile ≥ 0,77 m)' },
  ];
  for (const r of regle) {
    const l = portes.filter((p) => p.sorte === r.sorte).map((p) => p.largeur);
    if (!l.length) { pt({ id: r.id, theme: r.theme, article: r.article, exigence: r.exigence, mesure: 'aucune porte de ce type dessinée', statut: 'non_controlable' }); continue; }
    const mn = Math.min(...l);
    pt({ id: r.id, theme: r.theme, article: r.article, exigence: r.exigence, mesure: `${l.length} porte(s), la plus étroite ${m(mn)} de largeur nominale dessinée`,
      statut: mn >= r.seuil - 1e-6 ? 'conforme' : 'non_conforme', note: 'Passage utile et seuils : à préciser sur les plans de l’architecte.' });
  }

  // 4. Escaliers des parties communes.
  const esc = mq.escaliers;
  if (!esc.length) {
    if (niveauxLogements.length > 1) pt({ id: 'escalier_largeur', theme: 'Escalier commun', article: art('6'), exigence: 'largeur ≥ 1,00 m entre mains courantes', mesure: 'aucun escalier dessiné', statut: 'non_controlable' });
  } else {
    const alt = new Map(mq.niveaux.map((n) => [n.niveau, n.altitude_m]));
    const hEtage = (n: number) => { const a = alt.get(n), b = alt.get(n + 1); return a !== undefined && b !== undefined && b > a ? b - a : (e.hauteurEtageM ?? null); };
    const mesures = esc.map((s) => {
      const r = cotesRectangle(s.polygone_m);
      const h = hEtage(s.niveau);
      const n = s.marches ?? null;
      if (estDemiTournant(s)) {
        // PLANS-CONFORMES-2 : deux volées parallèles et un palier intermédiaire (geometrieDemiTournant) : giron = longueur
        // de chaque volée ÷ ses marches (le plus court des deux), contremarches de l'étage, largeur d'une volée.
        const g = geometrieDemiTournant(s, h ?? 0);
        const giron = n ? Math.min(g.giron1, g.giron2) : null;
        return { largeur: g.largeurVolee, contremarche: h !== null && n ? h / g.contremarches : null, giron, n: n ? g.contremarches : null, h, longueur: g.longueurVolee,
          demi: { m1: g.marches1, m2: g.marches2, palier: g.palier } };
      }
      const largeur = s.largeur_m ?? r?.l ?? null;
      const longueur = r ? r.L : null;
      return { largeur, contremarche: h !== null && n ? h / n : null, giron: longueur !== null && n ? longueur / n : null, n, h, longueur, demi: null };
    });
    const larg = mesures.map((x) => x.largeur).filter((x): x is number => x !== null);
    pt({ id: 'escalier_largeur', theme: 'Escalier commun — largeur', article: art('6'), exigence: 'largeur ≥ 1,00 m entre mains courantes',
      mesure: larg.length ? `volée de ${m(Math.min(...larg))} (mains courantes non dessinées)` : 'largeur non dessinée',
      statut: !larg.length ? 'non_controlable' : Math.min(...larg) >= 1.0 - 1e-6 ? 'conforme' : 'non_conforme' });
    const cm_ = mesures.filter((x) => x.contremarche !== null);
    const pire = cm_.length ? cm_.reduce((a, b) => (b.contremarche! > a.contremarche! ? b : a)) : null;
    pt({ id: 'escalier_contremarche', theme: 'Escalier commun — hauteur des marches', article: art('6'), exigence: 'hauteur de marche ≤ 17 cm',
      mesure: pire ? `${cmMarche(pire.contremarche!)} (${m(pire.h!)} d’étage ÷ ${pire.n} marches)` : 'nombre de marches non dessiné',
      statut: !pire ? 'non_controlable' : pire.contremarche! <= 0.17 + 1e-6 ? 'conforme' : 'non_conforme' });
    const gi = mesures.filter((x) => x.giron !== null);
    const pireG = gi.length ? gi.reduce((a, b) => (b.giron! < a.giron! ? b : a)) : null;
    pt({ id: 'escalier_giron', theme: 'Escalier commun — giron', article: art('6'), exigence: 'giron ≥ 28 cm',
      mesure: !pireG ? 'longueur de volée ou nombre de marches non dessiné'
        : pireG.demi ? `≈ ${cm(pireG.giron!)} (demi-tournant : volées de ${m(pireG.longueur!)} pour ${pireG.demi.m1} et ${pireG.demi.m2} marches, palier intermédiaire de ${m(pireG.demi.palier)})`
        : `≈ ${cm(pireG.giron!)} (volée de ${m(pireG.longueur!)} ÷ ${pireG.n} marches)`,
      statut: !pireG ? 'non_controlable' : pireG.giron! >= 0.28 - 0.005 ? 'conforme' : 'non_conforme',
      ...(pireG?.demi ? { note: `Palier intermédiaire de ${m(pireG.demi.palier)} pour des volées de ${m(pireG.largeur ?? 0)} de large${pireG.demi.palier >= (pireG.largeur ?? 0) - 1e-6 ? ' (au moins la largeur de la volée)' : ' : moins profond que la largeur de la volée'}.` } : {}) });
  }

  // 5. Ascenseur (règle des étages) et logements concernés.
  pt({ id: 'ascenseur', theme: 'Ascenseur', article: `CCH, art. R.162-3 (ex-R.111-5 ; seuil du décret n° 2019-305, permis déposés depuis le 1er octobre 2019) ; ${art('6.2')} (caractéristiques)`,
    exigence: 'ascenseur obligatoire dans les parties de bâtiment comportant plus de deux étages de logements au-dessus ou au-dessous du rez-de-chaussée (R+3 et plus)',
    mesure: `${etages === 0 ? 'logements au rez-de-chaussée seulement' : `logements jusqu’au ${etages === 1 ? '1er' : `${etages}e`} étage (R+${etages})`} ; ${ascenseurDessine ? 'ascenseur dessiné' : 'aucun ascenseur dessiné'}`,
    statut: ascenseurExige && !ascenseurDessine ? 'non_conforme' : 'conforme',
    note: ascenseurExige ? undefined : 'Ascenseur non exigé à cette hauteur (étages en sous-sol accueillant des logements non comptés sur un plan de principe) : seuls les logements du rez-de-chaussée relèvent alors des règles des logements accessibles.' });
  pt({ id: 'logements_accessibles', theme: 'Logements accessibles et évolutifs', article: `CCH, art. R.162-4 (ex-R.111-18-2 ; décret n° 2019-305 pris pour l’art. 64 de la loi ELAN) ; ${art('13 et 16')}`,
    exigence: 'parmi les logements du rez-de-chaussée ou desservis par ascenseur : au moins 20 % (et au moins un) accessibles dès la construction ; les autres logements desservis par ascenseur évolutifs (rendus accessibles par travaux simples)',
    mesure: `${logements.length} logement(s) dessiné(s), dont ${auRdc} au rez-de-chaussée ; ${concernes} concerné(s)${concernes ? ` → au moins ${accessiblesMin} accessible(s)` : ''}${desservis ? (ascenseurDessine ? '' : ' (tous, une fois l’ascenseur exigé ajouté)') : ` ; ${logements.length - auRdc} en étage sans ascenseur, non concerné(s)`}${designes.length ? ` ; désigné(s) accessible(s) sur le plan : ${designes.slice(0, 8).map((l) => l.id).join(', ')}` : ''}`,
    statut: 'non_controlable', note: 'La répartition accessible / évolutif est un choix de conception, à fixer avec l’architecte.' });

  // 6. Intérieur des logements concernés (art. 11 et 13).
  const cibles = logements.filter((l) => desservis || l.niveau <= 0);
  const deg = logements.flatMap((l) => l.pieces.filter((p) => natureDe(p) === 'degagement')).map((p) => cotesRectangle(p.polygone_m)?.l ?? diametreInscrit(p.polygone_m));
  pt({ id: 'circulations_logements', theme: 'Circulations intérieures des logements', article: art('11'), exigence: 'largeur ≥ 0,90 m',
    mesure: deg.length ? `entrées et dégagements de ${m(Math.min(...deg))} au plus étroit` : 'aucun dégagement dessiné',
    statut: !deg.length ? 'non_controlable' : Math.min(...deg) >= 0.9 - 1e-6 ? 'conforme' : 'non_conforme' });
  if (!cibles.length) {
    pt({ id: 'unite_de_vie', theme: 'Unité de vie (logements accessibles)', article: art('13'), exigence: 'cuisine, séjour, une chambre, un WC et une salle d’eau au niveau d’accès', mesure: 'aucun logement concerné dessiné', statut: 'non_controlable' });
    return fin(points, logements.length, auRdc, concernes, accessiblesMin, etages, ascenseurExige, ascenseurDessine);
  }
  const manque = cibles.filter((l) => {
    const n = new Set(l.pieces.map(natureDe));
    return !(n.has('sejour') && n.has('sde') && (n.has('chambre') || l.typo === 'T1'));
  });
  pt({ id: 'unite_de_vie', theme: 'Unité de vie (logements accessibles)', article: art('13'), exigence: 'cuisine, séjour, une chambre, un WC et une salle d’eau au niveau d’accès',
    mesure: manque.length ? `${manque.length} logement(s) concerné(s) sans séjour, chambre ou salle d’eau au niveau d’accès (${manque.slice(0, 6).map((l) => l.id).join(', ')})` : `${cibles.length} logement(s) concerné(s), tous de plain-pied avec séjour, cuisine, chambre et salle d’eau`,
    statut: manque.length ? 'non_conforme' : 'conforme' });
  const wc = cibles.filter((l) => l.pieces.some((p) => natureDe(p) === 'wc'));
  pt({ id: 'wc', theme: 'WC adapté', article: art('13'), exigence: 'espace libre de 0,80 × 1,30 m à côté de la cuvette, hors débattement de porte',
    mesure: wc.length ? `${wc.length} WC dessiné(s), appareils non posés` : 'WC non dessiné séparément (salle d’eau seule sur le plan de principe)', statut: 'non_controlable' });
  // Chambre : la meilleure chambre de chaque logement concerné doit accueillir lit + cercle (le studio n'en a pas).
  // PLANS-CONFORMES-2 : le plan désigne ses logements accessibles (≥ 20 % et au moins un des logements concernés) :
  // seuls ceux-là doivent loger lit et cercle (CCH R.162-4 ; arrêté, art. 13). Sans désignation : tous les concernés.
  const ciblesChambre = designes.length ? designes : cibles;
  const chambres = ciblesChambre.filter((l) => l.typo !== 'T1').map((l) => {
    const dims = l.pieces.filter((p) => natureDe(p) === 'chambre').map((p) => cotesRectangle(p.polygone_m)).filter((x): x is { l: number; L: number } => !!x);
    const ok = dims.find((d) => chambreAccueilleLitEtCercle(d.l, d.L));
    return { id: l.id, ok: !!ok, best: ok ?? dims.sort((a, b) => b.l * b.L - a.l * a.L)[0] ?? null };
  });
  const mesurables = chambres.filter((c) => c.best);
  if (!mesurables.length) {
    pt({ id: 'chambre', theme: 'Chambre de l’unité de vie', article: art('13'), exigence: 'lit de 1,40 × 1,90 m avec passages de 0,90 m sur les deux grands côtés et 1,20 m au pied (ou 1,20 m sur les côtés et 0,90 m au pied), et cercle de 1,50 m hors lit', mesure: 'aucune chambre rectangulaire mesurable', statut: 'non_controlable' });
  } else {
    const ko = mesurables.filter((c) => !c.ok);
    const ref = (ko[0] ?? mesurables[0]).best!;
    const manquent = designes.length ? Math.max(0, accessiblesMin - designes.length) : 0;
    const base = ko.length ? `${ko.length} logement(s) sans chambre assez grande (${ko.slice(0, 6).map((c) => c.id).join(', ')} : ${m(ref.l)} × ${m(ref.L)} au mieux)` : `${mesurables.length} logement(s) : une chambre d’au moins ${m(ref.l)} × ${m(ref.L)} accueille lit et cercle`;
    pt({ id: 'chambre', theme: 'Chambre de l’unité de vie', article: art('13'), exigence: 'lit de 1,40 × 1,90 m avec passages de 0,90 m sur les deux grands côtés et 1,20 m au pied (ou 1,20 m sur les côtés et 0,90 m au pied), et cercle de 1,50 m hors lit',
      mesure: designes.length ? `logements désignés accessibles (${designes.length} pour ${accessiblesMin} exigé(s) : ${designes.slice(0, 6).map((l) => l.id).join(', ')}) — ${base}` : base,
      statut: ko.length || manquent ? 'non_conforme' : 'conforme', note: 'Lit, passages et cercle placés sur la chambre vide ; porte et mobilier à vérifier sur un plan meublé.' });
  }
  const sde = cibles.flatMap((l) => l.pieces.filter((p) => natureDe(p) === 'sde').map((p) => ({ id: l.id, d: diametreInscrit(p.polygone_m) })));
  if (!sde.length) {
    pt({ id: 'salle_d_eau', theme: 'Salle d’eau', article: art('13'), exigence: 'cercle de 1,50 m (demi-tour) hors équipements, chevauchements limités admis par l’annexe 2 (débattement de porte, dessous du lavabo)', mesure: 'aucune salle d’eau dessinée', statut: 'non_controlable' });
  } else {
    const mn = sde.reduce((a, b) => (b.d < a.d ? b : a));
    pt({ id: 'salle_d_eau', theme: 'Salle d’eau', article: art('13'), exigence: 'cercle de 1,50 m (demi-tour) hors équipements, chevauchements limités admis par l’annexe 2 (débattement de porte, dessous du lavabo)',
      mesure: `pièce vide : ${m(mn.d)} de diamètre libre au plus petit (${mn.id})${mn.d >= 1.5 ? ' ; douche, lavabo et WC non posés' : ''}`,
      statut: mn.d < 1.5 - 1e-6 ? 'non_conforme' : 'non_controlable', note: mn.d < 1.5 - 1e-6 ? 'Même vide, la pièce ne contient pas le cercle.' : 'Le cercle tient dans la pièce vide ; avec les équipements, à vérifier sur un plan meublé.' });
  }
  return fin(points, logements.length, auRdc, concernes, accessiblesMin, etages, ascenseurExige, ascenseurDessine);
}

function fin(points: PointPmr[], total: number, auRdc: number, concernes: number, accessiblesMin: number, etages: number, exige: boolean, dessine: boolean): ControlePmr {
  const compte = { conforme: 0, non_conforme: 0, non_controlable: 0 };
  for (const p of points) compte[p.statut]++;
  return {
    version: VERSION_CONTROLE_PMR, points, compte,
    logements: { total, au_rdc: auRdc, en_etage: total - auRdc, concernes, accessibles_min: accessiblesMin, etages_au_dessus_rdc: etages, ascenseur_exige: exige, ascenseur_dessine: dessine },
    reserve: RESERVE_PMR,
  };
}
