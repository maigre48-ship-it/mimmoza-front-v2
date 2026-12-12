// supabase/functions/_shared/plansNavigateur/escaliersComplements.ts
// =============================================================================
// LECTURE-SITE-4 — COMPLÉMENTS du format `mimmoza.plan-reconnu.escalier/1` (volées du `PlanReconnu`, paquet importPlans
// du Studio, LECTURE-ESCALIERS-1), demandés par la conversation « Visite virtuelle » (demandes A à D). Tous les champs
// ajoutés sont FACULTATIFS : un lecteur qui les ignore lit le plan comme avant ; la version reste `escalier/1`.
//
//   A  `versNiveau` : 'superieur' | 'inferieur' — niveau que la volée relie, vu depuis le niveau du plan ; ABSENT quand
//      rien ne permet de le déduire (règles dans `versNiveauDe`, justification ajoutée aux `preuves`).
//   B  dans un groupe `voleesLiees` : `ordre` (1, 2, … dans le sens de la montée) de chaque volée, et
//      `palier: { contour, nature, source }` sur chaque volée SUIVIE d'une autre (palier d'arrivée de la volée = départ de
//      la suivante) ; contour en mètres, repère du plan (celui des murs), sens trigonométrique.
//   C  escalier hélicoïdal (lu dans le DXF brut : lignes rayonnantes du calque d'escalier autour d'un centre) :
//      `forme` 'helicoidale', `centre`, `rayon` (m), `rotation` 'horaire' | 'anti-horaire' (seulement si une flèche est lue).
//   D  aucun mur issu d'un trait du calque d'escalier (« A-ESCALIER », « 600 - Escaliers », « STAIRS »…) : retirés, avec
//      les ouvertures qui y étaient posées ; et `forme` 'droite-a-palier' pour deux volées liées montant dans le MÊME
//      sens (que le paquet étiquette « demi-tournant »).
//
// Rien n'est inventé en silence : une valeur non déductible est absente ; une valeur supposée le dit (`nature`, `preuves`).
// Module PUR (aucun réseau, aucun Deno, aucun import) : utilisable par l'Edge et par le front. Écrit pour être reporté tel
// quel dans le Studio (src/core/importPlans/escaliers.ts) : voir docs/mon-petit-promoteur/LECTURE-SITE-4-journal.md.
// =============================================================================

type Obj = Record<string, unknown>;
interface P { readonly x: number; readonly y: number }

export const VERSION_COMPLEMENTS_ESCALIERS = 'lecture-site-4' as const;
/** Calque d'escalier (même famille que `roleDuCalque` du paquet, sans ascenseur) : ses traits ne sont jamais des murs. */
export const CALQUE_ESCALIER = /ESCAL|STAIR|TREPPE/;
export const estCalqueEscalier = (nom: unknown): boolean =>
  typeof nom === 'string' && CALQUE_ESCALIER.test(nom.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase());

/** Tolérance de liaison du paquet (TOLERANCE_PALIER_M de escaliers.ts du Studio). */
const TOLERANCE_PALIER_M = 0.4;
const RAYON_HELICE: readonly [number, number] = [0.4, 2.5];
const MIN_RAYONNANTES = 6;

const r3 = (v: number): number => Math.round(v * 1000) / 1000 + 0; // + 0 : jamais -0
const r2 = (v: number): number => Math.round(v * 100) / 100 + 0;
const fr = (v: number): string => String(r2(v)).replace('.', ',');
const estObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const ptOk = (v: unknown): v is P => estObj(v) && num(v['x']) && num(v['y']);
const valeurNum = (v: unknown): number | null => (estObj(v) && num(v['valeur']) ? v['valeur'] as number : null);
const dist = (a: P, b: P): number => Math.hypot(a.x - b.x, a.y - b.y);
const V = <T>(valeur: T, nature: string, source: string) => ({ valeur, nature, source });

function aireSignee(p: readonly P[]): number {
  let s = 0;
  for (let i = 0; i < p.length; i++) { const a = p[i]!, b = p[(i + 1) % p.length]!; s += a.x * b.y - b.x * a.y; }
  return s / 2;
}
const trigo = (p: P[]): P[] => (aireSignee(p) < 0 ? [...p].reverse() : p);

/* ───────────── Volées (forme du paquet) ───────────── */

interface Volee { readonly e: Obj; readonly id: string; readonly depart: P; readonly m: P; readonly largeur: number; readonly longueur: number }

function volee(e: Obj): Volee | null {
  const largeur = valeurNum(e['largeur']), longueur = valeurNum(e['longueur']);
  if (typeof e['id'] !== 'string' || !ptOk(e['depart']) || !ptOk(e['montee']) || largeur === null || longueur === null) return null;
  const n = Math.hypot(e['montee'].x, e['montee'].y);
  if (!(n > 0)) return null;
  return { e, id: e['id'], depart: e['depart'], m: { x: e['montee'].x / n, y: e['montee'].y / n }, largeur, longueur };
}
const arrivee = (v: Volee): P => ({ x: v.depart.x + v.m.x * v.longueur, y: v.depart.y + v.m.y * v.longueur });
/** Coins du bord de départ (t = 0) ou d'arrivée (t = longueur) de la volée. */
function bord(v: Volee, t: number): [P, P] {
  const g = { x: -v.m.y * v.largeur / 2, y: v.m.x * v.largeur / 2 };
  const c = { x: v.depart.x + v.m.x * t, y: v.depart.y + v.m.y * t };
  return [{ x: c.x - g.x, y: c.y - g.y }, { x: c.x + g.x, y: c.y + g.y }];
}
/** A puis B est-il possible ? (l'arrivée de A touche le départ de B, à la tolérance de liaison du paquet près). */
const suitePossible = (a: Volee, b: Volee): boolean => dist(arrivee(a), b.depart) <= (a.largeur + b.largeur) / 2 + TOLERANCE_PALIER_M + 1e-6;

/** Groupes de volées liées (`voleesLiees`, lu dans les deux sens), dans l'ordre de la liste. */
function groupes(vs: readonly Volee[]): Volee[][] {
  const parent = vs.map((_, i) => i);
  const rac = (i: number): number => { while (parent[i] !== i) { parent[i] = parent[parent[i]!]!; i = parent[i]!; } return i; };
  const idx = new Map(vs.map((v, i) => [v.id, i] as const));
  vs.forEach((v, i) => {
    const l = Array.isArray(v.e['voleesLiees']) ? v.e['voleesLiees'] : [];
    for (const id of l) { const j = typeof id === 'string' ? idx.get(id) : undefined; if (j !== undefined) parent[rac(j)] = rac(i); }
  });
  const g = new Map<number, Volee[]>();
  vs.forEach((v, i) => { const r = rac(i); g.set(r, [...(g.get(r) ?? []), v]); });
  return [...g.values()].filter((x) => x.length > 1);
}

/** Ordres de montée possibles (chaînes où chaque volée arrive au départ de la suivante) ; groupes de 6 volées au plus. */
function ordresPossibles(g: readonly Volee[]): Volee[][] {
  if (g.length > 6) return [];
  const out: Volee[][] = [];
  const aller = (ch: Volee[], reste: Volee[]): void => {
    if (!reste.length) { out.push(ch); return; }
    for (const v of reste) if (!ch.length || suitePossible(ch[ch.length - 1]!, v)) aller([...ch, v], reste.filter((x) => x !== v));
  };
  aller([], [...g]);
  return out;
}

/** Palier entre la volée `a` (qui y arrive) et `b` (qui en part), dans le repère de `a`. */
function palierEntre(a: Volee, b: Volee, ordreSuppose: boolean): Obj {
  const u = a.m, w = { x: -a.m.y, y: a.m.x };
  const o = arrivee(a);
  const loc = (p: P): P => ({ x: (p.x - o.x) * u.x + (p.y - o.y) * u.y, y: (p.x - o.x) * w.x + (p.y - o.y) * w.y });
  const pts = [...bord(a, a.longueur), ...bord(b, 0)].map(loc);
  const vmin = Math.min(...pts.map((p) => p.y)), vmax = Math.max(...pts.map((p) => p.y));
  const umax = Math.max(0, ...pts.map((p) => p.x));
  const dot = a.m.x * b.m.x + a.m.y * b.m.y;
  let prof = umax, nature = 'deduit';
  let source: string;
  if (Math.abs(dot) < 0.17) source = `palier d'angle : bord d'arrivée de ${a.id} et bord de départ de ${b.id} (volées à angle droit)`;
  else if (dot > 0.98) source = `palier intermédiaire : entre l'arrivée de ${a.id} et le départ de ${b.id} (montées dans le même sens)`;
  else source = `palier de demi-tour : bords d'arrivée de ${a.id} et de départ de ${b.id}`;
  if (prof < 0.05) {
    prof = Math.max(a.largeur, b.largeur);
    nature = 'hypothese';
    source += ` ; profondeur NON dessinée : prise égale à la largeur des volées (${fr(prof)} m)`;
  }
  if (ordreSuppose) { nature = 'hypothese'; source += ' ; ordre des volées supposé'; }
  source += ' ; palier non lu sur le dessin (déduit des volées)';
  const glob = (p: P): P => ({ x: r3(o.x + u.x * p.x + w.x * p.y), y: r3(o.y + u.y * p.x + w.y * p.y) });
  return { contour: trigo([{ x: 0, y: vmin }, { x: prof, y: vmin }, { x: prof, y: vmax }, { x: 0, y: vmax }].map(glob)), nature, source };
}

/* ───────────── A : niveau relié ───────────── */

interface NiveauInfo { readonly id: string; readonly index: number | null }

/**
 * Règles (dans l'ordre) :
 *   1. sens écrit sur le dessin (« descente », « DN » → inférieur ; « montée », « UP » → supérieur), s'il figure dans la
 *      source du sens ;
 *   2. flèche de MONTÉE lue (sens « lu ») : la volée part du niveau du plan → supérieur, sauf sur le DERNIER niveau d'un
 *      plan complet (rien au-dessus) : contradiction, champ absent ;
 *   3. sans flèche : dernier niveau d'un plan complet → inférieur ; premier niveau d'un plan complet dont la volée se
 *      retrouve au même endroit SEULEMENT sur des niveaux supérieurs → supérieur ;
 *   sinon ABSENT.
 */
export function versNiveauDe(e: Obj, n: NiveauInfo, niveaux: readonly NiveauInfo[], complet: boolean): { valeur: 'superieur' | 'inferieur'; preuve: string } | null {
  const sens = estObj(e['sens']) ? e['sens'] : {};
  const src = typeof sens['source'] === 'string' ? sens['source'].normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase() : '';
  // Seulement un texte CITÉ (« … ») dans la source du sens : la mention « flèche de montée » seule ne compte pas ici.
  if (/«[^»]*(\bdescen|\bdn\b|\bdown\b)[^»]*»/.test(src)) return { valeur: 'inferieur', preuve: 'versNiveau inférieur : sens « descente » écrit sur le dessin' };
  if (/«[^»]*(\bmontee\b|\bmonte\b|\bup\b)[^»]*»/.test(src)) return { valeur: 'superieur', preuve: 'versNiveau supérieur : sens « montée » écrit sur le dessin' };
  const idx = niveaux.map((x) => x.index).filter((x): x is number => x !== null);
  const haut = complet && n.index !== null && idx.length > 1 && n.index === Math.max(...idx);
  const bas = complet && n.index !== null && idx.length > 1 && n.index === Math.min(...idx);
  if (sens['nature'] === 'lu') {
    if (haut) return null;
    return { valeur: 'superieur', preuve: 'versNiveau supérieur : flèche de montée lue, la volée part de ce niveau (déduit)' };
  }
  if (haut) return { valeur: 'inferieur', preuve: 'versNiveau inférieur : dernier niveau du plan, rien au-dessus (déduit)' };
  const sup = Array.isArray(e['superposeeA']) ? e['superposeeA'].filter((x): x is string => typeof x === 'string') : [];
  const idxDe = (id: string): number | null => niveaux.find((x) => id.startsWith(`${x.id}/`))?.index ?? null;
  const autres = sup.map(idxDe);
  if (bas && autres.length && autres.every((i) => i !== null && n.index !== null && i > n.index)) {
    return { valeur: 'superieur', preuve: 'versNiveau supérieur : premier niveau du plan, volée retrouvée au-dessus seulement (déduit)' };
  }
  return null;
}

/* ───────────── C : hélices du DXF brut ───────────── */

interface Seg { readonly a: P; readonly b: P }
interface DxfEscalier { readonly cercles: { c: P; r: number }[]; readonly segs: Seg[]; readonly polys: P[][] }

/** Entités du calque d'escalier (section ENTITIES : LINE, LWPOLYLINE, CIRCLE, ARC), en mètres (× `k`). Blocs non lus. */
export function entitesEscalierDxf(texte: string, k: number): DxfEscalier {
  const l = texte.replace(/\r\n?/g, '\n').split('\n');
  const ps: [number, string][] = [];
  for (let i = 0; i + 1 < l.length; i += 2) { const c = Number.parseInt(l[i]!.trim(), 10); if (Number.isFinite(c)) ps.push([c, l[i + 1]!.trim()]); }
  const out: DxfEscalier = { cercles: [], segs: [], polys: [] };
  let section = '';
  for (let i = 0; i < ps.length; i++) {
    const [c, v] = ps[i]!;
    if (c === 0 && v === 'SECTION' && ps[i + 1]?.[0] === 2) { section = ps[i + 1]![1]; i++; continue; }
    if (c === 0 && v === 'ENDSEC') { section = ''; continue; }
    if (section !== 'ENTITIES' || c !== 0) continue;
    const codes: [number, string][] = [];
    let j = i + 1;
    while (j < ps.length && ps[j]![0] !== 0) { codes.push(ps[j]!); j++; }
    const calque = codes.find((x) => x[0] === 8)?.[1] ?? '0';
    if (estCalqueEscalier(calque)) {
      const n = (code: number): number => Number(codes.find((x) => x[0] === code)?.[1]);
      const P2 = (x: number, y: number): P => ({ x: x * k, y: y * k });
      if (v === 'LINE') { const a = P2(n(10), n(20)), b = P2(n(11), n(21)); if ([a.x, a.y, b.x, b.y].every(Number.isFinite)) out.segs.push({ a, b }); }
      else if ((v === 'CIRCLE' || v === 'ARC') && [n(10), n(20), n(40)].every(Number.isFinite)) out.cercles.push({ c: P2(n(10), n(20)), r: n(40) * k });
      else if (v === 'LWPOLYLINE') {
        const pts: P[] = [];
        let x: number | null = null;
        for (const [cc, vv] of codes) { if (cc === 10) x = Number(vv); else if (cc === 20 && x !== null) { pts.push(P2(x, Number(vv))); x = null; } }
        if (pts.length === 2) out.segs.push({ a: pts[0]!, b: pts[1]! });
        else if (pts.length > 2) out.polys.push(pts);
      }
    }
    i = j - 1;
  }
  return out;
}

/** Hélices reconnues : ≥ 6 lignes rayonnantes autour du centre d'un cercle (ou arc) de rayon 0,4 à 2,5 m. */
export function helicesDxf(d: DxfEscalier, niveauId: string, echelleHypothese: boolean): Obj[] {
  const centres: { c: P; r: number }[] = [];
  for (const ce of d.cercles) {
    const deja = centres.find((x) => dist(x.c, ce.c) < 0.05);
    if (deja) deja.r = Math.max(deja.r, ce.r); else centres.push({ ...ce });
  }
  const out: Obj[] = [];
  for (const { c, r: rCercle } of centres) {
    if (rCercle < RAYON_HELICE[0] || rCercle > RAYON_HELICE[1] * 1.05) continue;
    const ray = d.segs.map((s) => {
      const [p, q] = dist(s.a, c) <= dist(s.b, c) ? [s.a, s.b] : [s.b, s.a];
      const L = dist(p, q), dq = dist(q, c);
      if (L < 0.15 || dq < 1e-6) return null;
      const croix = Math.abs(((q.x - p.x) * (q.y - c.y) - (q.y - p.y) * (q.x - c.x)) / (L * dq));
      return croix < 0.03 && dq <= rCercle + 0.05 ? { p, q, a: Math.atan2(q.y - c.y, q.x - c.x) } : null;
    }).filter((x): x is { p: P; q: P; a: number } => x !== null);
    if (ray.length < MIN_RAYONNANTES) continue;
    const rayon = r2(Math.max(rCercle, ...ray.map((x) => dist(x.q, c))));
    const noyau = r2(Math.min(...ray.map((x) => dist(x.p, c))));
    const preuves = [`${ray.length} lignes rayonnantes du calque d'escalier autour du centre (${fr(c.x)} ; ${fr(c.y)}) (+0,5)`];
    let confiance = 0.5;
    if (rCercle >= RAYON_HELICE[0]) { confiance += 0.1; preuves.push(`cercle ou arc extérieur de rayon ${fr(rCercle)} m (+0,1)`); }
    // Flèche : polyligne en « V » (3 points, branches de 5 à 60 cm) dont la pointe est entre le noyau et le bord.
    let rotation: 'horaire' | 'anti-horaire' | null = null, pointe: P | null = null;
    for (const p of d.polys) {
      if (p.length !== 3) continue;
      const [a, t, b] = p as [P, P, P];
      const la = dist(a, t), lb = dist(b, t), dt = dist(t, c);
      if (la < 0.05 || la > 0.6 || lb < 0.05 || lb > 0.6 || dt <= noyau || dt >= rayon) continue;
      const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const dir = { x: t.x - m.x, y: t.y - m.y };
      const cr = (t.x - c.x) * dir.y - (t.y - c.y) * dir.x;
      if (Math.abs(cr) < 1e-9) continue;
      rotation = cr > 0 ? 'anti-horaire' : 'horaire';
      pointe = t;
      break;
    }
    // Départ : bout de la ligne de foulée (polyligne à distance ~ constante du centre) opposé à la pointe de la flèche.
    let depart: P | null = null;
    if (pointe) {
      const foulee = d.polys.find((p) => p.length > 3 && p.every((q) => Math.abs(dist(q, c) - dist(p[0]!, c)) < 0.05)
        && Math.min(dist(p[0]!, pointe!), dist(p[p.length - 1]!, pointe!)) < 0.05);
      if (foulee) depart = dist(foulee[0]!, pointe) < dist(foulee[foulee.length - 1]!, pointe) ? foulee[foulee.length - 1]! : foulee[0]!;
      confiance += 0.2;
      preuves.push(`flèche lue : rotation ${rotation} (+0,2)`);
    }
    let sens: Obj;
    if (!depart) {
      // Départ non lu : milieu de la première ligne rayonnante (dans l'ordre des angles) ; sens NON lu.
      const r0 = [...ray].sort((x, y) => x.a - y.a)[0]!;
      depart = { x: (r0.p.x + r0.q.x) / 2, y: (r0.p.y + r0.q.y) / 2 };
      sens = { nature: 'hypothese', source: pointe ? 'flèche lue sans ligne de foulée : départ non lu (milieu d\'une ligne rayonnante)' : 'aucune flèche lue : départ et sens de montée NON lus' };
    } else sens = { nature: 'lu', source: 'ligne de foulée et pointe de flèche (DXF)' };
    // Montée : tangente au départ, dans le sens de la rotation (trigonométrique si non lu).
    const rd = { x: depart.x - c.x, y: depart.y - c.y }, nr = Math.hypot(rd.x, rd.y) || 1;
    const t = rotation === 'horaire' ? { x: rd.y / nr, y: -rd.x / nr } : { x: -rd.y / nr, y: rd.x / nr };
    if (echelleHypothese) { confiance = Math.min(confiance, 0.5); preuves.push('échelle à confirmer : dimensions non établies (confiance plafonnée à 0,5)'); }
    const nat = echelleHypothese ? 'hypothese' : 'deduit';
    const emprise = trigo(Array.from({ length: 16 }, (_, i) => ({ x: r3(c.x + rayon * Math.cos(i * Math.PI / 8)), y: r3(c.y + rayon * Math.sin(i * Math.PI / 8)) })));
    out.push({
      version: 'mimmoza.plan-reconnu.escalier/1',
      id: `${niveauId}/helice-${out.length + 1}`,
      depart: { x: r3(depart.x), y: r3(depart.y) },
      montee: { x: r3(t.x), y: r3(t.y) },
      sens,
      largeur: V(r2(rayon - noyau), nat, `rayon ${fr(rayon)} m − noyau ${fr(noyau)} m (lignes rayonnantes)`),
      longueur: V(null, 'hypothese', 'longueur développée d\'une hélice non mesurée'),
      marches: V(ray.length, 'deduit', `lignes rayonnantes comptées (${ray.length}) : une par nez de marche`),
      giron: V(null, 'hypothese', 'giron d\'une hélice non mesuré'),
      forme: V('helicoidale', 'deduit', `lignes rayonnantes autour d'un centre unique (${ray.length}) dans un cercle de rayon ${fr(rayon)} m`),
      voleesLiees: [],
      superposeeA: [],
      emprise,
      confiance: Math.round(Math.min(1, confiance) * 100) / 100,
      preuves,
      centre: { x: r3(c.x), y: r3(c.y) },
      rayon,
      ...(rotation ? { rotation } : {}),
    });
  }
  return out;
}

/* ───────────── Point d'entrée ───────────── */

export interface OptionsComplementsEscaliers {
  /** Texte DXF du fichier de CHAQUE niveau (pour C, hélices) ; `niveauId` = id du niveau du PlanReconnu (« p1 »…). */
  readonly dxf?: readonly { readonly niveauId: string; readonly texte: string }[];
}

/**
 * Applique A–D à un `PlanReconnu` (objet JSON du paquet). Ne modifie pas l'entrée ; idempotent. Un plan sans niveaux
 * (ou de forme inattendue) est rendu tel quel. Les notes sont aussi ajoutées à `diagnostic.lignes`.
 */
export function completerEscaliers(plan: Obj, o: OptionsComplementsEscaliers = {}): { plan: Obj; notes: string[] } {
  const notes: string[] = [];
  if (!estObj(plan) || !Array.isArray(plan['niveaux'])) return { plan, notes };
  const echelle = estObj(plan['echelle']) ? plan['echelle'] : {};
  const k = valeurNum(echelle['metresParUnite']);
  const echelleHyp = estObj(echelle['metresParUnite']) && echelle['metresParUnite']['nature'] === 'hypothese';
  const niveauxBruts = plan['niveaux'] as unknown[];
  const infos: NiveauInfo[] = niveauxBruts.map((n) => ({ id: estObj(n) && typeof n['id'] === 'string' ? n['id'] : '', index: estObj(n) ? valeurNum(n['index']) : null }));
  const nb = valeurNum(plan['nombreNiveaux']);
  const complet = nb !== null && nb === infos.length;

  // D (murs) et C (hélices), niveau par niveau.
  let niveaux = niveauxBruts.map((n) => {
    if (!estObj(n)) return n;
    let x: Obj = n;
    const murs = Array.isArray(n['murs']) ? n['murs'] as unknown[] : null;
    if (murs) {
      const retires = new Set(murs.filter((m) => estObj(m) && estCalqueEscalier(m['calque'])).map((m) => (m as Obj)['id']));
      if (retires.size) {
        const ouv = Array.isArray(n['ouvertures']) ? (n['ouvertures'] as unknown[]) : [];
        const ouvGardees = ouv.filter((w) => !(estObj(w) && retires.has(w['murId'])));
        x = { ...x, murs: murs.filter((m) => !(estObj(m) && retires.has(m['id']))), ouvertures: ouvGardees };
        notes.push(`niveau ${String(n['libelle'] ?? n['id'])} : ${retires.size} trait(s) du calque d'escalier lu(s) comme murs : retiré(s)${ouv.length !== ouvGardees.length ? ` (et ${ouv.length - ouvGardees.length} ouverture(s) posée(s) dessus)` : ''}`);
      }
    }
    const src = o.dxf?.find((f) => f.niveauId === n['id']);
    if (src && k !== null) {
      const deja = new Set((Array.isArray(x['escaliers']) ? x['escaliers'] as unknown[] : []).map((e) => (estObj(e) ? e['id'] : null)));
      const h = helicesDxf(entitesEscalierDxf(src.texte, k), String(n['id']), echelleHyp).filter((e) => !deja.has(e['id']));
      if (h.length) {
        x = { ...x, escaliers: [...(Array.isArray(x['escaliers']) ? x['escaliers'] as unknown[] : []), ...h] };
        notes.push(`niveau ${String(n['libelle'] ?? n['id'])} : ${h.length} escalier(s) hélicoïdal(aux) lu(s) dans le DXF`);
      }
    } else if (src && k === null) notes.push(`niveau ${String(n['libelle'] ?? n['id'])} : échelle inconnue, hélices non cherchées`);
    return x;
  });

  // Hélices superposées d'un niveau à l'autre (même centre à 20 cm près).
  const helices = niveaux.flatMap((n) => (estObj(n) && Array.isArray(n['escaliers']) ? (n['escaliers'] as unknown[]).filter((e): e is Obj => estObj(e) && ptOk(e['centre'])).map((e) => ({ n: n['id'], e })) : []));
  if (helices.length > 1) {
    niveaux = niveaux.map((n) => (!estObj(n) || !Array.isArray(n['escaliers']) ? n : {
      ...n,
      escaliers: (n['escaliers'] as unknown[]).map((e) => (estObj(e) && ptOk(e['centre'])
        ? { ...e, superposeeA: helices.filter((h) => h.n !== n['id'] && dist(h.e['centre'] as P, e['centre'] as P) < 0.2).map((h) => h.e['id']) }
        : e)),
    }));
  }

  // B, D (forme), A.
  niveaux = niveaux.map((n, ni) => {
    if (!estObj(n) || !Array.isArray(n['escaliers'])) return n;
    const liste = (n['escaliers'] as unknown[]).map((e) => (estObj(e) ? { ...e, preuves: Array.isArray(e['preuves']) ? [...e['preuves'] as unknown[]] : [] } as Obj : e));
    const vs = liste.filter(estObj).map(volee).filter((v): v is Volee => v !== null);
    const parId = new Map<string, Obj>();
    for (const e of liste) if (estObj(e) && typeof e['id'] === 'string') parId.set(e['id'], e);
    for (const g of groupes(vs)) {
      const ordres = ordresPossibles(g);
      if (!ordres.length) { for (const v of g) (parId.get(v.id)!['preuves'] as unknown[]).push('ordre des volées non tranché : aucune chaîne départ → arrivée'); continue; }
      const ordre = ordres[0]!;
      const suppose = ordres.length > 1;
      ordre.forEach((v, i) => {
        const e = parId.get(v.id)!;
        e['ordre'] = i + 1;
        (e['preuves'] as unknown[]).push(`ordre ${i + 1}/${ordre.length} dans la montée${suppose ? ' (SUPPOSÉ : plusieurs ordres possibles d\'après le dessin, ordre de la liste gardé)' : ' (déduit : arrivée de chaque volée au départ de la suivante)'}`);
        if (i < ordre.length - 1) e['palier'] = palierEntre(v, ordre[i + 1]!, suppose);
        else delete e['palier'];
      });
      // D : deux volées liées montant dans le même sens = escalier droit à palier (pas un demi-tournant).
      if (g.length === 2) {
        const [a, b] = g as [Volee, Volee];
        if (a.m.x * b.m.x + a.m.y * b.m.y > 0.98) {
          for (const v of g) {
            const e = parId.get(v.id)!;
            e['forme'] = V('droite-a-palier', 'deduit', `volée reliée par un palier à ${g.filter((x) => x !== v).map((x) => x.id).join(', ')} ; montées dans le MÊME sens (parallèles) : escalier droit à palier intermédiaire ; palier NON lu`);
          }
        }
      }
    }
    for (const e of liste) {
      if (!estObj(e)) continue;
      const vn = versNiveauDe(e, infos[ni]!, infos, complet);
      if (vn) { e['versNiveau'] = vn.valeur; (e['preuves'] as unknown[]).push(vn.preuve); } else delete e['versNiveau'];
      // Idempotence : une preuve déjà présente n'est pas répétée.
      e['preuves'] = [...new Set(e['preuves'] as unknown[])];
    }
    return { ...n, escaliers: liste };
  });

  if (!notes.length && niveaux.every((n, i) => n === niveauxBruts[i])) return { plan, notes };
  const diag = estObj(plan['diagnostic']) ? plan['diagnostic'] : null;
  const lignes = diag && Array.isArray(diag['lignes']) ? diag['lignes'] as unknown[] : null;
  const ajout = notes.map((x) => `Escaliers (LECTURE-SITE-4) : ${x}.`).filter((x) => !(lignes ?? []).includes(x));
  return { plan: { ...plan, niveaux, ...(diag && lignes ? { diagnostic: { ...diag, lignes: [...lignes, ...ajout] } } : {}) }, notes };
}
