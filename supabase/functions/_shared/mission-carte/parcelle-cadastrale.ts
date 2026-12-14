// supabase/functions/_shared/mission-carte/parcelle-cadastrale.ts
// =============================================================================
// PARCOURS-MISSION-1 (PC-A, 09/12/2026) — M01 « Identification foncière » par RÉFÉRENCE CADASTRALE.
//
// Constat (PARCOURS-COMPLET-1, rupture 6) : la mission n'acceptait qu'une adresse ; « 64065000AI0002 » partait au
// géocodeur BAN (0 résultat) → M01 en panne → toute la mission remboursée.
//
// Ce module :
//   1. RECONNAÎT une référence cadastrale dans le texte du terrain (pur) :
//        · identifiant IDU sur 14 caractères : « 64065000AI0002 », « 64065 000 AI 0002 » ;
//        · formes usuelles : « section AI n° 2 à Ascain », « parcelle AI 2, Ascain (64) », « AI n°0002 Ascain 64310 ».
//   2. La RÉSOUT par la source cadastrale déjà utilisée par Mimmoza : API Carto cadastre (IGN)
//      `https://apicarto.ign.fr/api/cadastre/parcelle` (mêmes paramètres que parcelCentroidDetaille d'index.ts :
//      code_insee, section, numero sur 4 chiffres, com_abs, et code_arr pour Paris / Lyon / Marseille), et la commune
//      par le référentiel geo.api.gouv.fr (déjà utilisé par resoudreInseeFiable d'index.ts).
//   3. Rend une sortie de la MÊME FORME que get_parcelle_depuis_adresse (adresse, parcelle, a_utiliser_ensuite) : M01
//      et les modules suivants ne changent pas.
// Jamais de donnée inventée : commune ambiguë, parcelle absente ou plusieurs parcelles → échec motivé (M01 remboursé),
// jamais un choix arbitraire. Le point transmis aux modules suivants est le centre géométrique de la parcelle
// (même calcul qu'index.ts) ; sans géométrie : aucun point.
// Réseau : seulement par la fonction `fetch` injectée (tests : réponses simulées).
// =============================================================================

import { requeteCadastre } from '../geo/cadastreCache.ts';

export type RefCadastrale =
  | { readonly forme: 'idu'; readonly idu: string; readonly codeInsee: string; readonly prefixe: string; readonly section: string; readonly numero: string }
  | {
    readonly forme: 'section_numero'; readonly section: string; readonly numero: string; readonly commune: string;
    readonly codePostal: string | null; readonly departement: string | null;
  };

const sansAccents = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '');
const RE_IDU = /(?:^|[^0-9A-Z])((?:2[AB]|\d{2})\d{3})\s?(\d{3})\s?([0-9A-Z]{2})\s?(\d{4})(?![0-9A-Z])/;

/** Section cadastrale sur 2 caractères (« A » → « 0A ») ; null si illisible. Au moins une lettre (évite un numéro de voie). */
function sectionNette(s: string): string | null {
  const t = s.toUpperCase();
  if (!/^[0-9A-Z]{1,2}$/.test(t) || !/[A-Z]/.test(t)) return null;
  return t.length === 1 ? `0${t}` : t;
}
const numeroNet = (n: string): string | null => {
  const v = Number(n);
  return Number.isInteger(v) && v > 0 && v <= 9999 ? String(v).padStart(4, '0') : null;
};

/**
 * Référence cadastrale lue dans le texte du terrain (pur). null si le texte n'en porte pas (adresse postale ordinaire).
 * L'identifiant IDU prime ; sinon « section XX n° N » suivi d'une commune (après « à », « a », « , », « commune de »).
 */
export function lireReferenceCadastrale(texte: string | null | undefined): RefCadastrale | null {
  if (typeof texte !== 'string' || !texte.trim()) return null;
  const brut = sansAccents(texte).toUpperCase().replace(/\s+/g, ' ').trim();
  const m = RE_IDU.exec(brut);
  if (m) {
    const section = sectionNette(m[3]);
    if (section) return { forme: 'idu', idu: `${m[1]}${m[2]}${section}${m[4]}`, codeInsee: m[1], prefixe: m[2], section, numero: m[4] };
  }
  const t = sansAccents(texte).toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, ' ').trim();
  // « section AI n° 2 », « parcelle AI 2 », « parcelle cadastrée section AI numéro 2 », « cadastre AI n°0002 ».
  const s = /\b(?:section|parcelle(?:\s+cadastree)?(?:\s+section)?|cadastree(?:\s+section)?|cadastre(?:\s+section)?|ref(?:erence)?\s+cadastrale)\s+([0-9]?[a-z]{1,2})\s*,?\s*(?:n\s*°|n\s*o\.?|no\b|numero|num\.?|parcelle|#)?\s*(\d{1,4})\b(.*)$/.exec(t);
  if (!s) return null;
  const section = sectionNette(s[1]);
  const numero = numeroNet(s[2]);
  if (!section || !numero) return null;
  const reste = s[3];
  const cp = /\b(\d{5})\b/.exec(reste)?.[1] ?? null;
  const dep = /\((\d{2}|2[ab]|97\d)\)/.exec(reste)?.[1]?.toUpperCase() ?? null;
  const c = /^\s*(?:,|-|a|à|sur|de|commune(?:\s+de)?|a la commune de)?\s*(?:la commune de\s+|commune de\s+)?([a-z][a-z' -]*[a-z])/.exec(reste.replace(/\b\d{5}\b/g, ' ').replace(/\([^)]*\)/g, ' '));
  const commune = c ? c[1].replace(/\s+(?:dans|en|pour|et)\b.*$/, '').trim() : '';
  if (!commune || commune.length < 2) return null;
  return { forme: 'section_numero', section, numero, commune, codePostal: cp, departement: dep ?? (cp ? (cp.startsWith('97') ? cp.slice(0, 3) : cp.slice(0, 2)) : null) };
}

// ── Résolution (réseau injecté) ──────────────────────────────────────────────

export const API_CARTO_CADASTRE = 'https://apicarto.ign.fr/api/cadastre/parcelle';
export const GEO_COMMUNES = 'https://geo.api.gouv.fr/communes';
export const SOURCE_CADASTRE = 'API Carto cadastre (IGN, PCI)';
export const SOURCE_COMMUNES = 'référentiel des communes geo.api.gouv.fr';

export type Chercher = (url: string) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

/** Résultat de même forme que get_parcelle_depuis_adresse (lu tel quel par M01). */
export interface SortieResolution { status: 'ok' | 'not_found' | 'error'; source: string; message?: string; data?: Record<string, unknown> }

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : {});
const txt = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);
const nb = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** Paris, Lyon, Marseille : l'IDU porte le code d'ARRONDISSEMENT ; API Carto attend la commune + code_arr (constat réel : 69383 → 0 résultat). */
export function communeArrondissement(codeInsee: string): { commune: string; codeArr: string } | null {
  if (/^751\d\d$/.test(codeInsee)) return { commune: '75056', codeArr: codeInsee.slice(2) };
  if (/^6938\d$/.test(codeInsee)) return { commune: '69123', codeArr: codeInsee.slice(2) };
  if (/^132\d\d$/.test(codeInsee)) return { commune: '13055', codeArr: codeInsee.slice(2) };
  return null;
}

/**
 * Arrondissements municipaux de Paris, Lyon et Marseille (INSEE, Code officiel géographique : Paris 75101 à 75120,
 * Lyon 69381 à 69389, Marseille 13201 à 13216), par code de la commune entière. API Carto rend le code de la commune
 * (69123 pour EM0156, constat réel du 02/12) alors que l'IDU, DVF (fichiers geo-dvf par arrondissement) et la BAN
 * utilisent l'arrondissement.
 */
export const ARRONDISSEMENTS_PLM: Readonly<Record<string, { readonly ville: string; readonly premier: number; readonly dernier: number }>> = {
  '75056': { ville: 'Paris', premier: 75101, dernier: 75120 },
  '69123': { ville: 'Lyon', premier: 69381, dernier: 69389 },
  '13055': { ville: 'Marseille', premier: 13201, dernier: 13216 },
};

/**
 * Code INSEE à transmettre aux modules suivants : l'arrondissement porté par l'IDU quand le code reçu est celui de la
 * commune entière de Paris, Lyon ou Marseille (et que l'IDU désigne bien un de ses arrondissements) ; sinon le code reçu.
 * Pur : aucune donnée devinée, l'arrondissement est lu dans l'identifiant cadastral lui-même.
 */
export function inseeDeLaParcelle(codeRecu: string | null, idu: string | null): string | null {
  const a = codeRecu ? ARRONDISSEMENTS_PLM[codeRecu] : undefined;
  if (!a || !idu) return codeRecu;
  const n = Number(/^\d{5}/.exec(idu)?.[0] ?? NaN);
  return Number.isInteger(n) && n >= a.premier && n <= a.dernier ? String(n) : codeRecu;
}

/** Centre géométrique (formule du polygone, premier anneau) — même calcul que parcelCentroidDetaille d'index.ts. */
export function centreParcelle(geom: unknown): { lat: number; lon: number } | null {
  const g = obj(geom);
  const anneau = g.type === 'Polygon' ? (g.coordinates as unknown[] | undefined)?.[0]
    : g.type === 'MultiPolygon' ? ((g.coordinates as unknown[] | undefined)?.[0] as unknown[] | undefined)?.[0] : null;
  if (!Array.isArray(anneau) || !anneau.length) return null;
  const pts = anneau.filter((p): p is number[] => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]));
  if (!pts.length) return null;
  let a = 0, cx = 0, cy = 0;
  for (let i = 0; i < pts.length; i++) {
    const p1 = pts[i], p2 = pts[(i + 1) % pts.length];
    const f = p1[0] * p2[1] - p2[0] * p1[1];
    a += f; cx += (p1[0] + p2[0]) * f; cy += (p1[1] + p2[1]) * f;
  }
  if (Math.abs(a) > 1e-12) return { lon: cx / (3 * a), lat: cy / (3 * a) };
  return { lon: pts.reduce((s, p) => s + p[0], 0) / pts.length, lat: pts.reduce((s, p) => s + p[1], 0) / pts.length };
}

const lisible = (s: string) => s.replace(/(^|[\s'-])([a-z])/g, (_m, a: string, b: string) => `${a}${b.toUpperCase()}`);
const normNom = (s: string) => sansAccents(s).toLowerCase().replace(/[-']/g, ' ').replace(/\bst\b/g, 'saint').replace(/\bste\b/g, 'sainte').replace(/\s+/g, ' ').trim();

/** Commune nommée → code INSEE (geo.api.gouv.fr). Plusieurs communes homonymes sans code postal / département : ambiguïté dite. */
async function communeParNom(r: Extract<RefCadastrale, { forme: 'section_numero' }>, chercher: Chercher):
  Promise<{ ok: true; code: string; nom: string } | { ok: false; status: 'not_found' | 'error'; message: string }> {
  const q = new URLSearchParams({ nom: r.commune, fields: 'code,nom,codesPostaux,codeDepartement', boost: 'population', limit: '10' });
  if (r.codePostal) q.set('codePostal', r.codePostal);
  else if (r.departement) q.set('codeDepartement', r.departement);
  let liste: unknown;
  try {
    const rep = await chercher(`${GEO_COMMUNES}?${q.toString()}`);
    if (!rep.ok) return { ok: false, status: 'error', message: `référentiel des communes indisponible (HTTP ${rep.status})` };
    liste = await rep.json();
  } catch (e) {
    return { ok: false, status: 'error', message: `référentiel des communes injoignable (${e instanceof Error ? e.message : String(e)})` };
  }
  const exactes = (Array.isArray(liste) ? liste : []).map(obj).filter((c) => txt(c.code) && txt(c.nom) && normNom(String(c.nom)) === normNom(r.commune));
  if (!exactes.length) return { ok: false, status: 'not_found', message: `commune « ${lisible(r.commune)} » introuvable dans le ${SOURCE_COMMUNES}${r.codePostal ? ` (code postal ${r.codePostal})` : ''} : vérifiez l’orthographe ou donnez l’identifiant cadastral à 14 caractères` };
  if (exactes.length > 1) {
    return { ok: false, status: 'not_found', message: `plusieurs communes s’appellent « ${lisible(r.commune)} » (${exactes.slice(0, 5).map((c) => `${String(c.nom)}, ${String(c.codeDepartement ?? '?')}`).join(' ; ')}) : précisez le code postal ou le département` };
  }
  return { ok: true, code: String(exactes[0].code), nom: String(exactes[0].nom) };
}

/**
 * Résout une référence cadastrale par API Carto (et geo.api.gouv.fr pour une commune nommée). Sortie de la forme de
 * get_parcelle_depuis_adresse : `ok` (une seule parcelle), `not_found` (rien, ou ambiguïté), `error` (service en panne).
 * MULTI-PARCELLES-1 : `o.avecGeometrie` ajoute le contour (`geometrie`) à la sortie ; absent : sortie strictement identique.
 */
export async function resoudreReferenceCadastrale(ref: RefCadastrale, chercher: Chercher, o: { readonly avecGeometrie?: boolean } = {}): Promise<SortieResolution> {
  let codeInsee: string, prefixe: string, nomCommune: string | null = null;
  const sources = [SOURCE_CADASTRE];
  if (ref.forme === 'idu') { codeInsee = ref.codeInsee; prefixe = ref.prefixe; }
  else {
    const c = await communeParNom(ref, chercher);
    if (!c.ok) return { status: c.status, source: SOURCE_COMMUNES, message: c.message };
    codeInsee = c.code; prefixe = '000'; nomCommune = c.nom; sources.push(SOURCE_COMMUNES);
  }
  const libRef = ref.forme === 'idu' ? ref.idu : `section ${ref.section} n° ${Number(ref.numero)}${nomCommune ? ` à ${nomCommune}` : ''}`;
  const arr = communeArrondissement(codeInsee);
  // Numéro sur 4 chiffres d'abord (format PCI), puis court (certains millésimes) ; commune d'arrondissement en second essai.
  const numeros = [ref.numero, String(Number(ref.numero))].filter((x, i, a) => a.indexOf(x) === i);
  const essais = [...numeros.map((n) => ({ n, arr: null as typeof arr })), ...(arr ? numeros.map((n) => ({ n, arr })) : [])];
  let incident: string | null = null;
  for (const e of essais) {
    const q = new URLSearchParams({ code_insee: e.arr ? e.arr.commune : codeInsee, section: ref.section, numero: e.n });
    if (e.arr) q.set('code_arr', e.arr.codeArr);
    if (prefixe !== '000') q.set('com_abs', prefixe);
    let fc: unknown;
    try {
      const rep = await chercher(`${API_CARTO_CADASTRE}?${q.toString()}`);
      if (!rep.ok) { if (rep.status === 429 || rep.status >= 500) incident = `HTTP ${rep.status}`; continue; }
      fc = await rep.json();
    } catch (err) { incident = err instanceof Error ? err.message : String(err); continue; }
    const feats = (Array.isArray(obj(fc).features) ? obj(fc).features as unknown[] : []).map(obj);
    if (!feats.length) continue;
    const idus = [...new Set(feats.map((f) => txt(obj(f.properties).idu)).filter(Boolean))];
    if (idus.length > 1) {
      return { status: 'not_found', source: sources.join(' + '), message: `référence ${libRef} ambiguë : ${idus.length} parcelles répondent (${idus.slice(0, 5).join(', ')}) — donnez l’identifiant cadastral à 14 caractères` };
    }
    const f = feats[0];
    const p = obj(f.properties);
    const idu = (txt(p.idu) ?? '').toUpperCase();
    if (ref.forme === 'idu' && idu !== ref.idu) continue; // réponse d'une autre parcelle : ignorée
    const centre = centreParcelle(f.geometry);
    const commune = txt(p.nom_com) ?? nomCommune;
    // Code INSEE de l'IDU (arrondissement pour Paris / Lyon / Marseille), comme get_parcelle_depuis_adresse le rend.
    const insee = /^(?:2[AB]|\d{2})\d{3}/.exec(idu)?.[0] ?? codeInsee;
    const contenance = nb(p.contenance);
    return {
      status: 'ok', source: sources.join(' + '),
      data: {
        adresse: { libelle: `Parcelle ${idu}${commune ? ` — ${commune}` : ''}`, precision: 'parcelle', score_confiance: null, code_insee: insee, commune },
        parcelle: { idu, code_insee: insee, section: txt(p.section) ?? ref.section, numero: txt(p.numero) ?? ref.numero, prefixe: txt(p.com_abs) ?? prefixe, contenance_m2: contenance },
        a_utiliser_ensuite: { cadastral_ref: idu, ...(centre ? { lat: centre.lat, lng: centre.lon } : {}), code_insee: insee },
        perimetre: 'parcelle_designee_par_sa_reference',
        reference_saisie: ref.forme === 'idu' ? ref.idu : libRef,
        unite_fonciere_confirmee: false,
        // MULTI-PARCELLES-1 : contour du cadastre, seulement à la demande (unité foncière) ; sinon sortie d'avant.
        ...(o.avecGeometrie ? { geometrie: f.geometry ?? null } : {}),
        avertissement: 'Parcelle désignée par sa référence cadastrale : l’unité foncière du projet peut compter d’autres parcelles ; sa contenance ne vaut pas surface totale du terrain.' +
          (centre ? ' Les risques et le marché sont mesurés au centre géométrique de la parcelle.' : ' Géométrie absente de la réponse du cadastre : aucun point transmis aux modules suivants.'),
      },
    };
  }
  if (incident) return { status: 'error', source: SOURCE_CADASTRE, message: `cadastre (API Carto) indisponible pour ${libRef} : ${incident}` };
  return { status: 'not_found', source: sources.join(' + '), message: `aucune parcelle ${libRef} au cadastre (API Carto, ${SOURCE_CADASTRE}) : vérifiez la section, le numéro et la commune` };
}

/**
 * `fetch` réel avec délai (8 s, comme get_parcelle_depuis_adresse).
 * CADASTRE-MARCHE-2 (COPILOT_CADASTRE_CACHE=actif ; éteint : demande directe, inchangé) : la demande à API Carto
 * cadastre/parcelle passe par le magasin de la requête (`_shared/geo/cadastreCache.ts`) ; le référentiel des communes non.
 */
export const chercherReseau: Chercher = (url) => requeteCadastre(url, () => fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(8000) }));
