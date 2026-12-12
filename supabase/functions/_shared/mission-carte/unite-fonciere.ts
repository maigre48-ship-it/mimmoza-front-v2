// supabase/functions/_shared/mission-carte/unite-fonciere.ts
// =============================================================================
// MULTI-PARCELLES-1 (12/12/2026) — mission à la carte sur PLUSIEURS parcelles (unité foncière).
//
// INTERRUPTEUR : COPILOT_MISSION_MULTI_PARCELLES=actif (ÉTEINT par défaut). Éteint : rien de ce module n'est appelé,
// la mission porte sur UNE parcelle exactement comme avant.
//
// Ce module est PUR (aucun réseau, aucune donnée inventée) :
//   1. lit PLUSIEURS références cadastrales dans le texte du terrain (IDU à 14 caractères, ou « section AI n° 2, 3 et 5
//      à Ascain ») ;
//   2. dit si les parcelles sont CONTIGUËS d'après les contours du cadastre : limite commune MESURÉE (longueur en
//      mètres), contact par un seul point signalé à part, distance minimale mesurée entre deux groupes séparés ;
//   3. calcule l'unité : union des contours (les limites communes sont retirées), surface totale (somme des contenances
//      cadastrales quand elles sont toutes publiées), groupes d'un seul tenant ;
//   4. rédige le récapitulatif et les réserves. AUCUNE règle n'est inventée : la contiguïté est un constat géométrique,
//      l'identité de propriétaire n'est pas vérifiée, le zonage du PLU est lu ailleurs (module Urbanisme).
// Jamais « conforme » ; tout ce qui n'est pas vérifié est dit « à valider par un professionnel ».
// =============================================================================

import { lireReferenceCadastrale, type RefCadastrale } from './parcelle-cadastrale.ts';

export type GeometrieUF = { type: 'Polygon'; coordinates: number[][][] } | { type: 'MultiPolygon'; coordinates: number[][][][] };

/** Interrupteur (secret de la fonction). Éteint par défaut. */
export function multiParcellesActif(lire: (k: string) => string | undefined = (k) => (typeof Deno !== 'undefined' ? Deno.env.get(k) : undefined)): boolean {
  return lire('COPILOT_MISSION_MULTI_PARCELLES') === 'actif';
}

/** Nombre maximal de parcelles d'une mission (borne technique : le texte du terrain fait 200 caractères au plus). */
export const MAX_PARCELLES_UNITE = 8;
/** Tolérance d'accrochage des sommets (m) : deux sommets plus proches sont tenus pour le même point du plan cadastral. */
export const TOLERANCE_M = 0.05;
/** En deçà de cette longueur (m), une limite commune est tenue pour un simple contact ponctuel (signalé, non retenu). */
export const LIMITE_COMMUNE_MIN_M = 0.5;
export const MENTION_UF = 'à valider par un professionnel';

const sansAccents = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '');
const RE_IDU_G = /(?:^|[^0-9A-Z])((?:2[AB]|\d{2})\d{3})\s?(\d{3})\s?([0-9A-Z]{2})\s?(\d{4})(?![0-9A-Z])/g;

/** Identifiant de comparaison d'une référence (IDU, ou section + numéro + commune). */
const cleRef = (r: RefCadastrale) => (r.forme === 'idu' ? r.idu : `${r.section}${r.numero}@${r.commune}`);

/**
 * TOUTES les références cadastrales du texte (pur), sans doublon, dans l'ordre de saisie. Formes lues :
 *   · plusieurs identifiants IDU : « 64065000AI0002, 64065000AI0003 et 64065000AI0004 » ;
 *   · une section et plusieurs numéros : « section AI n° 2, 3 et 5 à Ascain (64) ».
 *   · MULTI-PARCELLES-2 — références MÊLÉES, lues comme une liste : plusieurs sections dans la même phrase
 *     (« AI 2 et AK 14 à Ascain », « section AI n° 2, 3 et section AK n° 14 à Ascain »), ou des identifiants IDU suivis de
 *     « parcelle AK 14 à Ascain ». Toutes partagent la commune écrite après la dernière référence.
 * Une seule référence, ou aucune : tableau de 0 ou 1 élément (la mission reste alors celle d'une parcelle).
 */
export function lireReferencesCadastrales(texte: string | null | undefined): RefCadastrale[] {
  if (typeof texte !== 'string' || !texte.trim()) return [];
  const vus = new Set<string>();
  const refs: RefCadastrale[] = [];
  const ajouter = (r: RefCadastrale | null) => { if (r && !vus.has(cleRef(r))) { vus.add(cleRef(r)); refs.push(r); } };
  const brut = sansAccents(texte).toUpperCase().replace(/\s+/g, ' ').trim();
  RE_IDU_G.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = RE_IDU_G.exec(brut)) !== null) {
    ajouter(lireReferenceCadastrale(`${m[1]}${m[2]}${m[3]}${m[4]}`));
  }
  const t = sansAccents(texte).toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, ' ').trim();
  // MULTI-PARCELLES-2 : liste « section + numéro » (sections mêlées admises). Avec des IDU déjà lus, une seule suffit.
  const liste = lireListeSections(t, refs.length ? 1 : 2);
  if (liste.length) { for (const r of liste) ajouter(r); return refs; }
  if (refs.length) return refs;
  const s = /\b(?:sections?|parcelles?(?:\s+cadastrees?)?(?:\s+section)?)\s+([0-9]?[a-z]{1,2})\s*,?\s*(?:n\s*°\s*|n\s*os?\.?\s+|numeros?\s+|nos\s+)?(\d{1,4}(?:\s*(?:,|;|\+|et|\/)\s*(?:n\s*°\s*)?\d{1,4})+)(.*)$/.exec(t);
  if (!s) { ajouter(lireReferenceCadastrale(texte)); return refs; }
  for (const n of s[2].match(/\d{1,4}/g) ?? []) ajouter(lireReferenceCadastrale(`section ${s[1]} n° ${n}${s[3]}`));
  return refs;
}

// ── MULTI-PARCELLES-2 : liste de « section + numéro », sections mêlées ───────

const RE_MOT_CLE = /^(?:(?:les |des |aux |la |ma |mes |nos )?(?:sections?|parcelles?|cadastrees?|references? cadastrales?|ref\.? cadastrales?)\s*:?\s+)+/;
const RE_SEPARATEUR = /^\s*(?:,|;|\+|\/|&|\bet\b|\bpuis\b|\bainsi que\b)\s*(?:(?:,|\bet\b)\s*)?/;
const RE_MARQUE_NUMERO = /^(?:n\s*°\s*|n\s*os?\b\.?\s*|numeros?\s+|num\.?\s+|#\s*)/;
/** Mots courants de deux lettres jamais pris pour une section s'ils ne suivent pas « section » / « parcelle ». */
const MOTS_COURANTS = new Set(['le', 'la', 'de', 'du', 'au', 'et', 'en', 'un', 'no', 'os', 'ou', 'ce', 'sa', 'ma', 'ta', 'il', 'on', 'si', 'ne', 'se', 'je', 'tu', 'bd', 'av']);
/** Sans mot-clé du tout (« AI 2 et AK 14 à Ascain ») : les abréviations de voies ne sont pas des sections. */
const VOIES = new Set(['rd', 'rn', 'cd', 'cr', 'vc', 'cv', 'ch', 'rt', 'za', 'zi', 'zc']);

/**
 * Lit une LISTE de références « section + numéro » dans le texte normalisé (minuscules, sans accents). Chaque élément
 * porte sa section, ou reprend la précédente (« AI 2, 3 et AK 14 » → AI 2, AI 3, AK 14). La commune est celle écrite
 * après la dernière référence. Deux formes d'entrée : après un mot-clé (« parcelles », « section »…) n'importe où dans
 * la phrase, ou une phrase qui COMMENCE par les références. `minimum` : nombre d'éléments exigé (sinon liste vide).
 * Rien n'est deviné : un élément illisible arrête la liste ; sans commune lisible, la liste est vide.
 */
function lireListeSections(t: string, minimum: number): RefCadastrale[] {
  const departs: { i: number; nu: boolean }[] = [];
  const reCle = /\b(?:sections?|parcelles?|cadastrees?|references? cadastrales?)\s*:?\s+(?=[0-9]?[a-z]{1,2}\s*(?:n\s*°|n\s*os?\b|numeros?\b|num\b|#|,)?\s*\d)/g;
  let k: RegExpExecArray | null;
  while ((k = reCle.exec(t)) !== null) departs.push({ i: k.index, nu: false });
  departs.push({ i: 0, nu: true });
  for (const d of departs) {
    const elements: { section: string; numero: string }[] = [];
    let reste = t.slice(d.i), section: string | null = null, fin = reste;
    for (let n = 0; n <= MAX_PARCELLES_UNITE * 2; n++) {
      let r = reste;
      if (n > 0) { const sep = RE_SEPARATEUR.exec(r); if (!sep) break; r = r.slice(sep[0].length); }
      const cle = RE_MOT_CLE.exec(r);
      if (cle) r = r.slice(cle[0].length);
      const m = /^([0-9]?[a-z]{1,2})\s*,?\s*(?=\S)/.exec(r);
      let sec: string | null = null, marque = false;
      if (m && /^(?:n\s*°|n\s*os?\b|numeros?\b|num\b|#|\d)/.test(r.slice(m[0].length))) {
        const mot = m[1];
        const apres = r.slice(m[0].length);
        marque = RE_MARQUE_NUMERO.test(apres);
        // Section admise : après un mot-clé, toujours ; sinon deux caractères qui ne sont pas un mot courant ; une lettre
        // seule : seulement dans une liste ouverte par un mot-clé (a, d, l, n, y : suivie de « n° ») ; jamais une
        // abréviation de voie dans une phrase sans mot-clé.
        const admise = cle ? true : mot.length === 2 ? !MOTS_COURANTS.has(mot) && !(d.nu && VOIES.has(mot)) : !d.nu && (marque || !'adlny'.includes(mot));
        if (admise && !/^n\s*°?$|^no?s?$/.test(mot)) { sec = mot; r = apres; }
      }
      if (!sec && (n === 0 || cle)) break;
      const mq = RE_MARQUE_NUMERO.exec(r);
      if (mq) r = r.slice(mq[0].length);
      const num = /^(\d{1,4})(?![0-9a-z])/.exec(r);
      if (!num) break;
      section = sec ?? section;
      if (!section) break;
      elements.push({ section, numero: num[1] });
      reste = r.slice(num[0].length); fin = reste;
    }
    if (elements.length < minimum) continue;
    // Forme sans mot-clé : la phrase doit se poursuivre par la commune (« à … », « , … », « sur … », « commune de … »).
    if (d.nu && !/^\s*(?:,|a\b|sur\b|commune\b|\()/.test(fin)) continue;
    const lues = elements.map((e) => lireReferenceCadastrale(`section ${e.section} n° ${e.numero}${fin}`));
    if (lues.every((x): x is RefCadastrale => x !== null && x.forme === 'section_numero')) return lues;
  }
  return [];
}

// ── Géométrie (plan local en mètres) ─────────────────────────────────────────

export interface ParcelleUF {
  readonly idu: string;
  readonly contenance_m2: number | null;
  readonly geometrie: GeometrieUF | null;
  readonly commune?: string | null;
  readonly code_insee?: string | null;
}

export interface LimiteCommune { readonly a: string; readonly b: string; readonly longueur_m: number }

export interface UniteFonciere {
  readonly parcelles: readonly { readonly idu: string; readonly contenance_m2: number | null; readonly aire_contour_m2: number | null; readonly commune: string | null; readonly code_insee: string | null }[];
  /** true : un seul tenant ; false : plusieurs groupes ; null : contour manquant, contiguïté non vérifiable. */
  readonly contigue: boolean | null;
  /** Groupes d'un seul tenant (IDU), le plus grand d'abord. */
  readonly groupes: readonly (readonly string[])[];
  readonly limites_communes: readonly LimiteCommune[];
  /** Paires qui ne se touchent que par un point (ou moins de LIMITE_COMMUNE_MIN_M). */
  readonly contacts_ponctuels: readonly { readonly a: string; readonly b: string; readonly longueur_m: number }[];
  /** Plus petite distance mesurée entre deux groupes séparés (m) ; null si un seul groupe ou non mesurable. */
  readonly distance_min_groupes_m: number | null;
  /** Somme des contenances cadastrales, seulement si TOUTES sont publiées ; sinon null. */
  readonly surface_totale_m2: number | null;
  /** Somme des aires des contours (indicative) ; null si un contour manque. */
  readonly aire_contours_m2: number | null;
  /** Contour de l'unité : un Polygon si l'union a pu être faite (un seul tenant), sinon null. */
  readonly geometrie: GeometrieUF | null;
  readonly union_faite: boolean;
  readonly codes_insee: readonly string[];
  /** Parcelle de référence (la plus grande contenance ; à défaut la première saisie) : point des risques et du marché. */
  readonly reference: string;
}

interface Pt { x: number; y: number; lon: number; lat: number }

function anneauxDe(g: GeometrieUF | null): number[][][] {
  if (!g) return [];
  const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
  return polys.flatMap((p) => (Array.isArray(p) ? p : [])).filter((a) => Array.isArray(a) && a.length >= 4
    && a.every((c) => Array.isArray(c) && Number.isFinite(c[0]) && Number.isFinite(c[1])));
}
const aireSignee = (a: readonly { x: number; y: number }[]) => { let s = 0; for (let i = 0; i < a.length; i++) { const p = a[i], q = a[(i + 1) % a.length]; s += p.x * q.y - q.x * p.y; } return s / 2; };
const dist = (p: { x: number; y: number }, q: { x: number; y: number }) => Math.hypot(p.x - q.x, p.y - q.y);
/** Distance d'un point à un segment et position de sa projection (0 à 1). */
function projection(p: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }): { d: number; t: number } {
  const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
  if (l2 < 1e-12) return { d: dist(p, a), t: 0 };
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
  return { d: Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy)), t };
}
const arr1 = (v: number) => Math.round(v * 10) / 10;

/**
 * Unité foncière de plusieurs parcelles (pur). Les contours sont ceux du cadastre, projetés dans un plan local en mètres.
 * Limite commune = arêtes confondues (sommets accrochés à TOLERANCE_M près ; un sommet d'une parcelle posé sur l'arête
 * d'une autre la coupe). Union = arêtes non communes recousues ; elle n'est rendue que si elle redonne la somme des aires.
 */
export function calculerUniteFonciere(entree: readonly ParcelleUF[]): UniteFonciere {
  const parcelles = entree.filter((p, i, a) => a.findIndex((q) => q.idu === p.idu) === i);
  const tousAnneaux = parcelles.map((p) => anneauxDe(p.geometrie));
  const premier = tousAnneaux.find((a) => a.length)?.[0]?.[0];
  const lon0 = premier?.[0] ?? 0, lat0 = premier?.[1] ?? 0;
  const kx = 111_320 * Math.cos((lat0 * Math.PI) / 180), ky = 110_574;
  // Anneaux projetés (point de fermeture retiré), remis dans le même sens : extérieurs en sens direct, trous en sens inverse.
  const anneaux: Pt[][][] = tousAnneaux.map((as) => {
    const bruts = as.map((a) => {
      const pts = a.map(([lon, lat]) => ({ x: (lon - lon0) * kx, y: (lat - lat0) * ky, lon, lat }));
      return pts.length > 1 && dist(pts[0], pts[pts.length - 1]) < 1e-6 ? pts.slice(0, -1) : pts;
    }).filter((a) => a.length >= 3 && Math.abs(aireSignee(a)) > 1e-9);
    return bruts.map((a, i) => ((aireSignee(a) > 0) === !estTrou(bruts, i) ? a : [...a].reverse()));
  });
  const aires = anneaux.map((as) => (as.length ? arr1(as.reduce((s, a) => s + aireSignee(a), 0)) : null));

  // 1. Sommets accrochés : même numéro pour deux sommets à moins de TOLERANCE_M.
  const sommets: Pt[] = [];
  const numero = (p: Pt): number => {
    for (let i = 0; i < sommets.length; i++) if (dist(sommets[i], p) <= TOLERANCE_M) return i;
    sommets.push(p); return sommets.length - 1;
  };
  for (const as of anneaux) for (const a of as) for (const p of a) numero(p);

  // 2. Arêtes de chaque parcelle, coupées aux sommets des AUTRES posés dessus.
  interface Arete { de: number; a: number; parcelle: number }
  const aretes: Arete[] = [];
  anneaux.forEach((as, ip) => as.forEach((a) => {
    for (let i = 0; i < a.length; i++) {
      const p = a[i], q = a[(i + 1) % a.length];
      const np = numero(p), nq = numero(q);
      if (np === nq) continue;
      const coupes: { t: number; n: number }[] = [];
      sommets.forEach((s, n) => {
        if (n === np || n === nq) return;
        const pr = projection(s, p, q);
        if (pr.d <= TOLERANCE_M && pr.t > 0 && pr.t < 1) coupes.push({ t: pr.t, n });
      });
      coupes.sort((u, v) => u.t - v.t);
      const chaine = [np, ...coupes.map((c) => c.n), nq];
      for (let k = 0; k + 1 < chaine.length; k++) if (chaine[k] !== chaine[k + 1]) aretes.push({ de: chaine[k], a: chaine[k + 1], parcelle: ip });
    }
  }));
  const cle = (e: Arete) => (e.de < e.a ? `${e.de}-${e.a}` : `${e.a}-${e.de}`);
  const parCle = new Map<string, Arete[]>();
  for (const e of aretes) { const l = parCle.get(cle(e)); if (l) l.push(e); else parCle.set(cle(e), [e]); }

  // 3. Limites communes, par paire de parcelles.
  const longueurs = new Map<string, number>();
  for (const l of parCle.values()) {
    const ps = [...new Set(l.map((e) => e.parcelle))];
    for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) {
      const k = `${Math.min(ps[i], ps[j])}|${Math.max(ps[i], ps[j])}`;
      longueurs.set(k, (longueurs.get(k) ?? 0) + dist(sommets[l[0].de], sommets[l[0].a]));
    }
  }
  // Contact par un sommet partagé sans arête commune.
  const sommetsDe = anneaux.map((_, ip) => new Set(aretes.filter((e) => e.parcelle === ip).flatMap((e) => [e.de, e.a])));
  for (let i = 0; i < parcelles.length; i++) for (let j = i + 1; j < parcelles.length; j++) {
    const k = `${i}|${j}`;
    if (!longueurs.has(k) && [...sommetsDe[i]].some((n) => sommetsDe[j].has(n))) longueurs.set(k, 0);
  }
  const limites: LimiteCommune[] = [], ponctuels: { a: string; b: string; longueur_m: number }[] = [];
  const pere = parcelles.map((_, i) => i);
  const racine = (i: number): number => (pere[i] === i ? i : (pere[i] = racine(pere[i])));
  for (const [k, l] of longueurs) {
    const [i, j] = k.split('|').map(Number);
    const paire = { a: parcelles[i].idu, b: parcelles[j].idu, longueur_m: arr1(l) };
    if (l >= LIMITE_COMMUNE_MIN_M) { limites.push(paire); pere[racine(i)] = racine(j); } else ponctuels.push(paire);
  }
  const contenance = (p: ParcelleUF) => (typeof p.contenance_m2 === 'number' && Number.isFinite(p.contenance_m2) && p.contenance_m2 > 0 ? p.contenance_m2 : null);
  const poids = (i: number) => contenance(parcelles[i]) ?? aires[i] ?? 0;
  const groupesIdx = [...new Set(parcelles.map((_, i) => racine(i)))].map((r) => parcelles.map((_, i) => i).filter((i) => racine(i) === r))
    .sort((g, h) => h.reduce((s, i) => s + poids(i), 0) - g.reduce((s, i) => s + poids(i), 0));
  const contourManquant = anneaux.some((as) => !as.length);
  const contigue = contourManquant ? null : groupesIdx.length === 1;

  // 4. Distance minimale entre groupes séparés (sommets d'un groupe aux arêtes d'un autre).
  let distanceMin: number | null = null;
  if (!contourManquant && groupesIdx.length > 1) {
    const groupeDe = (ip: number) => groupesIdx.findIndex((g) => g.includes(ip));
    for (const e of aretes) for (let ip = 0; ip < parcelles.length; ip++) {
      if (groupeDe(ip) === groupeDe(e.parcelle)) continue;
      for (const n of sommetsDe[ip]) {
        const d = projection(sommets[n], sommets[e.de], sommets[e.a]).d;
        if (distanceMin === null || d < distanceMin) distanceMin = d;
      }
    }
    if (distanceMin !== null) distanceMin = arr1(distanceMin);
  }

  // 5. Union : arêtes portées par UNE seule parcelle, recousues en anneaux ; rendue seulement si elle est cohérente.
  let geometrie: GeometrieUF | null = null;
  if (contigue === true) {
    const bord = aretes.filter((e) => new Set((parCle.get(cle(e)) ?? []).map((x) => x.parcelle)).size === 1 && (parCle.get(cle(e)) ?? []).length === 1);
    const sortantes = new Map<number, Arete[]>();
    for (const e of bord) { const l = sortantes.get(e.de); if (l) l.push(e); else sortantes.set(e.de, [e]); }
    const prises = new Set<Arete>();
    const cousus: number[][] = [];
    let ok = true;
    for (const depart of bord) {
      if (prises.has(depart)) continue;
      const anneau = [depart.de];
      let e: Arete | undefined = depart;
      while (e && !prises.has(e)) {
        prises.add(e);
        if (e.a === depart.de) break;
        anneau.push(e.a);
        e = (sortantes.get(e.a) ?? []).find((x) => !prises.has(x));
      }
      if (!e || e.a !== depart.de || anneau.length < 3) { ok = false; break; }
      cousus.push(anneau);
    }
    if (ok && cousus.length) {
      const tries = cousus.map((a) => ({ a, s: aireSignee(a.map((n) => sommets[n])) })).sort((u, v) => Math.abs(v.s) - Math.abs(u.s));
      const aireUnion = Math.abs(tries[0].s) - tries.slice(1).reduce((s, t) => s + Math.abs(t.s), 0);
      const somme = aires.reduce<number>((s, a) => s + (a ?? 0), 0);
      // Cohérence : l'union redonne la somme des aires (à 0,5 % près) et l'anneau extérieur tourne à l'inverse des trous.
      if (somme > 0 && Math.abs(aireUnion - somme) / somme <= 0.005 && tries.slice(1).every((t) => Math.sign(t.s) !== Math.sign(tries[0].s))) {
        const fermer = (a: number[]) => [...a, a[0]].map((n) => [sommets[n].lon, sommets[n].lat]);
        geometrie = { type: 'Polygon', coordinates: tries.map((t) => fermer(t.a)) };
      }
    }
  }

  const contenances = parcelles.map(contenance);
  const reference = parcelles.map((p, i) => ({ p, c: contenances[i] ?? -1, i })).sort((u, v) => v.c - u.c || u.i - v.i)[0]?.p.idu ?? '';
  return {
    parcelles: parcelles.map((p, i) => ({ idu: p.idu, contenance_m2: contenances[i], aire_contour_m2: aires[i], commune: p.commune ?? null, code_insee: p.code_insee ?? null })),
    contigue, groupes: groupesIdx.map((g) => g.map((i) => parcelles[i].idu)), limites_communes: limites, contacts_ponctuels: ponctuels,
    distance_min_groupes_m: distanceMin,
    surface_totale_m2: contenances.every((c) => c !== null) && parcelles.length ? contenances.reduce<number>((s, c) => s + (c ?? 0), 0) : null,
    aire_contours_m2: aires.every((a) => a !== null) && parcelles.length ? arr1(aires.reduce<number>((s, a) => s + (a ?? 0), 0)) : null,
    geometrie, union_faite: geometrie !== null,
    codes_insee: [...new Set(parcelles.map((p) => p.code_insee ?? '').filter(Boolean))],
    reference,
  };
}

/** Anneau n° i d'une parcelle = trou si son sens est l'inverse de celui du plus grand anneau (GeoJSON : extérieur puis trous). */
function estTrou(anneaux: readonly Pt[][], i: number): boolean {
  if (anneaux.length < 2) return false;
  const s = anneaux.map((a) => aireSignee(a));
  const grand = s.reduce((k, v, n) => (Math.abs(v) > Math.abs(s[k]) ? n : k), 0);
  return i !== grand && Math.sign(s[i]) !== Math.sign(s[grand]);
}

// ── Récapitulatif (texte) ────────────────────────────────────────────────────

const m2 = (n: number) => `${String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} m²`;
const fr1 = (n: number) => String(n).replace('.', ',');

export type VerdictUF = 'un_seul_tenant' | 'non_contigues' | 'non_verifiable';
export const verdictUnite = (u: UniteFonciere): VerdictUF => (u.contigue === true ? 'un_seul_tenant' : u.contigue === false ? 'non_contigues' : 'non_verifiable');

/** Réserves de l'unité (toujours au moins celle du propriétaire). Aucune règle : seulement ce qui n'est pas vérifié. */
export function reservesUnite(u: UniteFonciere): string[] {
  const r: string[] = [];
  if (u.contigue === false) {
    r.push(`Les ${u.parcelles.length} parcelles ne forment pas un seul tenant d’après les contours du cadastre : ${u.groupes.length} ensembles séparés (${u.groupes.map((g) => g.join(' + ')).join(' | ')})${u.distance_min_groupes_m !== null ? `, distance minimale mesurée ${fr1(u.distance_min_groupes_m)} m` : ''}.`);
  }
  if (u.contigue === null) r.push('Contour cadastral absent pour au moins une parcelle : la contiguïté n’a pas pu être vérifiée.');
  if (u.contigue === true && !u.union_faite) r.push('Les parcelles se touchent, mais leurs contours ne se raccordent pas assez proprement pour en tirer un contour unique : l’enveloppe n’est pas calculée sur l’ensemble.');
  for (const c of u.contacts_ponctuels) r.push(`${c.a} et ${c.b} ne se touchent que par un point (limite commune mesurée : ${fr1(c.longueur_m)} m) : ce contact n’est pas retenu comme une contiguïté.`);
  if (u.codes_insee.length > 1) r.push(`Les parcelles relèvent de ${u.codes_insee.length} communes (INSEE ${u.codes_insee.join(', ')}) : les documents d’urbanisme peuvent différer.`);
  if (u.surface_totale_m2 === null) r.push('Contenance cadastrale non publiée pour au moins une parcelle : la surface totale n’est pas donnée comme une contenance.');
  r.push(`Une unité foncière suppose un même propriétaire (ou une même indivision) : Mimmoza ne le vérifie pas — ${MENTION_UF}.`);
  r.push('La contiguïté est un constat sur les contours du plan cadastral (non opposable, précision variable entre feuilles) : une voie, un chemin ou un cours d’eau non cadastré entre deux parcelles peut ne pas apparaître.');
  return r;
}

/** Récapitulatif des parcelles choisies (markdown), affiché AVANT le devis et repris par M01. */
export function markdownUnite(u: UniteFonciere, o: {
  readonly titre?: string; readonly avantDevis?: boolean;
  /** MULTI-PARCELLES-2 : section « zonage lu avant le devis » (déjà rédigée) ; absente : texte de MULTI-PARCELLES-1. */
  readonly sectionZonage?: string;
} = {}): string {
  const v = verdictUnite(u);
  const lignes = u.parcelles.map((p) => `| \`${p.idu}\`${p.idu === u.reference ? ' (référence)' : ''} | ${p.commune ?? '—'} | ${p.contenance_m2 !== null ? m2(p.contenance_m2) : 'non publiée'} | ${p.aire_contour_m2 !== null ? m2(p.aire_contour_m2) : '—'} |`);
  const total = u.surface_totale_m2 !== null ? `**${m2(u.surface_totale_m2)}** (somme des contenances cadastrales)`
    : u.aire_contours_m2 !== null ? `${m2(u.aire_contours_m2)} (somme des aires des contours, indicative — contenance non publiée pour au moins une parcelle)` : 'non calculable';
  return [
    `### ${o.titre ?? `Parcelles choisies (${u.parcelles.length})`}`,
    '| Parcelle | Commune | Contenance cadastrale | Aire du contour |\n|---|---|---|---|',
    ...lignes,
    `\n- Surface totale : ${total}`,
    v === 'un_seul_tenant'
      ? `- Contiguïté : **un seul tenant** d’après les contours du cadastre — ${u.limites_communes.map((l) => `${l.a} / ${l.b} : ${fr1(l.longueur_m)} m de limite commune`).join(' ; ')}.`
      : v === 'non_contigues'
        ? `- Contiguïté : **parcelles NON contiguës** — ${u.groupes.length} ensembles séparés : ${u.groupes.map((g) => g.join(' + ')).join(' | ')}${u.distance_min_groupes_m !== null ? ` (distance minimale mesurée : ${fr1(u.distance_min_groupes_m)} m)` : ''}.`
        : '- Contiguïté : **non vérifiable** (contour cadastral absent pour au moins une parcelle).',
    v === 'un_seul_tenant' && u.union_faite && !o.sectionZonage ? '- Urbanisme, programme et bilan : calculés sur l’ensemble si toutes les parcelles sont dans la même zone du PLU (vérifié par le module Urbanisme).' : '',
    o.sectionZonage ?? '',
    v !== 'un_seul_tenant' || !u.union_faite
      ? `\n**Deux façons de continuer**\n1. **Traiter séparément** : une mission par terrain d’un seul tenant (${u.groupes.map((g) => g.join(' + ')).join(' | ')}).\n2. **Continuer quand même** : la mission liste toutes les parcelles, mais l’urbanisme, le programme et le bilan ne portent que sur la parcelle de référence \`${u.reference}\` — réserve « ${MENTION_UF} ». Aucune règle n’est appliquée à un ensemble qui n’est pas d’un seul tenant.`
      : '',
    `\n**Réserves**\n${reservesUnite(u).map((x) => `- ${x}`).join('\n')}`,
    o.avantDevis ? '\nDans ce devis, chaque module est compté une fois pour la mission, quel que soit le nombre de parcelles.' : '',
    '\nSource : API Carto cadastre (IGN, plan cadastral informatisé).',
  ].filter(Boolean).join('\n');
}

export interface ZoneParcelle { readonly idu: string; readonly zone: string | null; readonly document: string | null; readonly lu: boolean }
export type CasUnite = 'ok' | 'non_contigues' | 'plusieurs_zones' | 'zone_non_lue' | 'union_impossible';

/** Zone lue dans une sortie de zonage du GPU (forme de get_zonage_plu) ; `lu` faux si la lecture a échoué. Pur. */
export function zoneDeSortie(idu: string, s: { status?: unknown; data?: unknown } | null | undefined): ZoneParcelle {
  const o = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {});
  const t = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 80) : null);
  if (!s || s.status !== 'ok') return { idu, zone: null, document: null, lu: false };
  const d = o(s.data), zs = (Array.isArray(d.zones) ? d.zones : []).map(o);
  return { idu, zone: t(o(d.zone_principale).zone) ?? t(zs[0]?.zone), document: t(zs[0]?.document_urbanisme), lu: true };
}

/**
 * Peut-on calculer l'urbanisme sur l'ENSEMBLE ? Oui seulement si : un seul tenant, union des contours faite, UNE même
 * zone lue pour chaque parcelle, un seul document d'urbanisme. Sinon le motif est dit ; aucune règle de répartition. Pur.
 */
export function decisionUnite(u: { readonly contigue: boolean | null; readonly union_faite: boolean }, zones: readonly ZoneParcelle[]): { appliquer: boolean; motif: string | null; cas: CasUnite } {
  if (u.contigue !== true) return { appliquer: false, cas: 'non_contigues', motif: u.contigue === false ? 'parcelles non contiguës d’après les contours du cadastre' : 'contiguïté non vérifiable (contour cadastral absent)' };
  if (!u.union_faite) return { appliquer: false, cas: 'union_impossible', motif: 'contours non raccordables en un contour unique' };
  const nonLues = zones.filter((z) => !z.lu || !z.zone);
  if (!zones.length || nonLues.length) return { appliquer: false, cas: 'zone_non_lue', motif: `zone du PLU non lue pour ${nonLues.length ? nonLues.map((z) => z.idu).join(', ') : 'les parcelles'}` };
  const codes = [...new Set(zones.map((z) => z.zone!))], docs = [...new Set(zones.map((z) => z.document).filter(Boolean))];
  if (codes.length > 1) return { appliquer: false, cas: 'plusieurs_zones', motif: `unité à cheval sur ${codes.length} zones du PLU (${codes.join(', ')})` };
  if (docs.length > 1) return { appliquer: false, cas: 'plusieurs_zones', motif: `parcelles couvertes par ${docs.length} documents d’urbanisme différents` };
  return { appliquer: true, cas: 'ok', motif: null };
}

/** Liste d'IDU reçue d'un outil (2 à MAX_PARCELLES_UNITE identifiants bien formés, sans doublon) ; null sinon. */
export function lireListeIdu(v: unknown): string[] | null {
  if (!Array.isArray(v)) return null;
  const l = [...new Set(v.filter((x): x is string => typeof x === 'string').map((x) => x.replace(/\s/g, '').toUpperCase()))];
  return l.length >= 2 && l.length <= MAX_PARCELLES_UNITE && l.length === v.length && l.every((x) => /^(?:2[AB]\d{3}|\d{5})\d{3}[0-9A-Z]{2}\d{4}$/.test(x)) ? l : null;
}
