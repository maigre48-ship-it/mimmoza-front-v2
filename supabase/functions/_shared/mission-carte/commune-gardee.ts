// supabase/functions/_shared/mission-carte/commune-gardee.ts
// =============================================================================
// M01-COMMUNE-1 (15/12/2026) — M01 ne livre JAMAIS une autre commune que celle demandée.
//
// INTERRUPTEUR : COPILOT_M01_COMMUNE_GARDEE=actif (ÉTEINT par défaut). Éteint : rien de ce module n'est appelé, M01 lit
// le terrain exactement comme avant (lireReferenceCadastrale / lireReferencesCadastrales, puis géocodage BAN).
//
// Incident du 15/12 (mission à la carte 330b348d) : terrain « Ascain, parcelles AI0001 et AI0002 ». La commune écrite
// AVANT les références et le pluriel « parcelles AI0001 » n'étaient pas lus → géocodage BAN du texte → parcelle
// 18015000AW0739 (Aubigny-sur-Nère) livrée et débitée pour M01, M03, M04, M05.
//
// Ce module :
//   1. LIT le terrain (pur) : commune écrite avant les références (« Ascain, parcelles AI0001 et AI0002 », « Ascain (64) :
//      section AI n° 1 et 2 », « À Ascain, AI 1 et AI 2 »), pluriel d'une seule référence (« parcelles AI0001 à Ascain »),
//      sections collées à un numéro sur 4 chiffres (« AI0001+AI0002 ») ; il réutilise les lecteurs existants
//      (references-cadastrales.ts, parcelle-cadastrale.ts) sur un texte remis dans leur forme (« … à Ascain »).
//      Il dit aussi quelle commune le texte NOMME (référence cadastrale, ou adresse postale « 64310 Ascain » / « …, Ascain »)
//      et si le texte porte une TRACE de référence cadastrale qu'aucun lecteur ne comprend (jamais géocodée alors).
//   2. VÉRIFIE (réseau injecté, référentiel geo.api.gouv.fr déjà utilisé par communeParNom) : la commune de chaque
//      parcelle résolue est celle nommée ; plusieurs parcelles d'une assiette sont dans UNE commune. Paris, Lyon,
//      Marseille : un arrondissement vaut sa commune (table ARRONDISSEMENTS_PLM).
// Rien n'est deviné : un nom qui n'est pas une commune n'est pas une commune nommée ; un référentiel injoignable alors
// que les noms diffèrent → vérification impossible, dite (M01 en panne, remboursé), jamais une commune supposée.
// =============================================================================

import { valeurInterrupteur } from '../config/interrupteurs.ts';
import { lireReferenceCadastrale, ARRONDISSEMENTS_PLM, GEO_COMMUNES, SOURCE_COMMUNES, type Chercher, type RefCadastrale } from './parcelle-cadastrale.ts';
import { lireListeSections, lireReferencesCadastrales } from './references-cadastrales.ts';

export const INTERRUPTEUR_M01_COMMUNE_GARDEE = 'COPILOT_M01_COMMUNE_GARDEE';

/** Interrupteur (secret de la fonction). Éteint par défaut. */
export function m01CommuneGardeeActif(lire: (k: string) => string | undefined = (k) => (typeof Deno !== 'undefined' ? Deno.env.get(k) : undefined)): boolean {
  return valeurInterrupteur(lire, INTERRUPTEUR_M01_COMMUNE_GARDEE) === 'actif';
}

/** Commune nommée dans le texte du terrain (nom en minuscules sans accents, tel qu'écrit). */
export interface CommuneNommee { readonly nom: string; readonly codePostal: string | null; readonly departement: string | null }

export interface TerrainLu {
  /** Références cadastrales lues (0 : adresse postale, ou trace illisible). */
  readonly refs: RefCadastrale[];
  /** Commune nommée par le texte (null : aucune lisible). */
  readonly commune: CommuneNommee | null;
  /** Le texte porte une référence cadastrale (mot-clé suivi d'une section, « AI0001 »…) qu'aucun lecteur n'a comprise. */
  readonly traceIllisible: boolean;
}

const sansAccents = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '');
const norm = (t: string) => sansAccents(t).toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, ' ').trim();
/** Même normalisation des noms que communeParNom (parcelle-cadastrale.ts). */
export const normNom = (s: string) => sansAccents(s).toLowerCase().replace(/[-']/g, ' ').replace(/\bst\b/g, 'saint').replace(/\bste\b/g, 'sainte').replace(/\s+/g, ' ').trim();
const depDuCp = (cp: string | null) => (cp ? (cp.startsWith('97') ? cp.slice(0, 3) : cp.slice(0, 2)) : null);

const RE_IDU_G = /(?:^|[^0-9A-Z])((?:2[AB]|\d{2})\d{3})\s?(\d{3})\s?([0-9A-Z]{2})\s?(\d{4})(?![0-9A-Z])/g;
/** Trace d'une référence cadastrale : mot-clé suivi d'une section et d'un numéro, ou section collée à un numéro sur 4 chiffres. */
const RE_TRACE = /\b(?:parcelles?|sections?|cadastr\w*|references? cadastrales?)\s*:?\s*(?:n\s*°\s*)?[0-9]?[a-z]{1,2}\s*(?:n\s*°|n\s*os?\b\.?|numeros?)?\s*\d|\b[0-9]?[a-z]{2}\s?0\d{3}\b/;
/** Mots-clés qui ouvrent la partie « références » d'un texte. */
const RE_CLE = /\b(?:parcelles?|sections?|cadastr\w*|references? cadastrales?)\b/;
/** Mots qui ne sont jamais une commune écrite en tête. */
const RE_PAS_COMMUNE = /^(?:le |la |les |l'|un |une |mon |ma |mes |notre |nos )?(?:terrain|projet|mission|dossier|parcelles?|sections?|cadastre|references?|reference|adresse|bien|lot|unite fonciere|assiette)\b/;

/**
 * Commune écrite EN TÊTE (« Ascain, parcelles … », « À Ascain (64) : section … », « Commune d'Ascain 64310 - AI 1 et AI 2 »).
 * `reste` : la suite du texte (les références). null : pas de commune en tête.
 */
function communeEnTete(t: string): { commune: CommuneNommee; reste: string } | null {
  const m = /^(?:(?:a|sur|commune(?: de)?|ville(?: de)?)\s+)?(?:d')?([a-z][a-z' -]*?[a-z])\s*(?:\((\d{2}|2[ab]|97\d)\))?\s*(\d{5})?\s*(?:[,:;]|\s[-–—]\s|(?=\s(?:parcelles?|sections?|cadastr|references? cadastrales?)\b))\s*(.+)$/.exec(t);
  if (!m) return null;
  const nom = m[1].replace(/^commune (?:de |d')/, '').trim();
  if (nom.length < 2 || RE_PAS_COMMUNE.test(nom) || RE_CLE.test(nom)) return null;
  const cp = m[3] ?? null;
  return { commune: { nom, codePostal: cp, departement: m[2]?.toUpperCase() ?? depDuCp(cp) }, reste: m[4] };
}

/** Commune écrite APRÈS la dernière référence (« … à Ascain », « …, Ascain (64) », « … commune de Ciboure 64500 »). */
function communeApres(fin: string): CommuneNommee | null {
  const cp = /\b(\d{5})\b/.exec(fin)?.[1] ?? null;
  const dep = /\((\d{2}|2[ab]|97\d)\)/.exec(fin)?.[1]?.toUpperCase() ?? null;
  const c = /^\s*(?:,|-|a\b|sur\b|commune(?:\s+de)?\b|(?:sur )?la commune de\b)\s*(?:d')?([a-z][a-z' -]*[a-z])/.exec(fin.replace(/\b\d{5}\b/g, ' ').replace(/\([^)]*\)/g, ' '));
  if (!c) return null;
  const nom = c[1].replace(/\s+(?:dans|en|pour|et|avec)\b.*$/, '').trim();
  if (nom.length < 2 || nom.split(' ').length > 5 || RE_PAS_COMMUNE.test(nom)) return null;
  return { nom, codePostal: cp, departement: dep ?? depDuCp(cp) };
}

/** Commune d'une ADRESSE POSTALE (« 12 rue X, 64310 Ascain », « 12 rue X, Ascain ») ; null si elle n'est pas lisible. */
export function communeDeLAdresse(texte: string): CommuneNommee | null {
  const t = norm(texte);
  const cp = /\b(\d{5})\s+([a-z][a-z' -]*[a-z])/.exec(t);
  if (cp) {
    const nom = cp[2].replace(/\s+(?:dans|en|pour|et|avec|france)\b.*$/, '').trim();
    if (nom.length >= 2 && nom.split(' ').length <= 5) return { nom, codePostal: cp[1], departement: depDuCp(cp[1]) };
  }
  const segs = t.split(',').map((s) => s.trim()).filter(Boolean);
  if (segs.length >= 2) {
    const dernier = segs[segs.length - 1].replace(/\((\d{2}|2[ab]|97\d)\)/, '').trim();
    const dep = /\((\d{2}|2[ab]|97\d)\)/.exec(segs[segs.length - 1])?.[1]?.toUpperCase() ?? null;
    if (/^[a-z][a-z' -]*[a-z]$/.test(dernier) && dernier.split(' ').length <= 5 && !RE_PAS_COMMUNE.test(dernier)) return { nom: dernier, codePostal: null, departement: dep };
  }
  return null;
}

/** Sections + numéros lus (sections_numero seulement) dont la commune est la même partout ; null sinon. */
const communeDesRefs = (refs: readonly RefCadastrale[]): CommuneNommee | null => {
  const sn = refs.filter((r): r is Extract<RefCadastrale, { forme: 'section_numero' }> => r.forme === 'section_numero');
  if (!sn.length) return null;
  return { nom: sn[0].commune, codePostal: sn[0].codePostal, departement: sn[0].departement };
};

/** Lecture complète, en plusieurs essais ; la première qui lit au moins une référence est retenue. */
function lireRefs(t: string, brut: string): RefCadastrale[] {
  const refs = lireReferencesCadastrales(brut);
  if (refs.length) return refs;
  // Pluriel d'une seule référence (« parcelles AI0001 à Ascain ») : seulement avec un mot-clé cadastral.
  if (RE_CLE.test(t)) return lireListeSections(t, 1);
  return [];
}

/**
 * M01-COMMUNE-1 — lecture du terrain (pur). Interrupteur allumé seulement (l'appelant le vérifie).
 * Ordre : commune en tête + références remises dans la forme des lecteurs existants (« <références> à <commune> ») ;
 * sinon le texte tel quel (lecteurs existants, puis pluriel d'une seule référence).
 */
export function lireTerrainCadastral(texte: string | null | undefined): TerrainLu {
  if (typeof texte !== 'string' || !texte.trim()) return { refs: [], commune: null, traceIllisible: false };
  const t = norm(texte);
  const trace = RE_TRACE.test(t) || /(?:^|[^0-9a-z])(?:2[ab]|\d{2})\d{3}\s?\d{3}\s?[0-9a-z]{2}\s?\d{4}(?![0-9a-z])/.test(t);
  const tete = communeEnTete(t);
  if (tete) {
    // Le reste porte-t-il sa PROPRE commune (« Ascain, parcelle AI 1 à Ciboure ») ? alors il est lu tel quel et la garde
    // comparera les deux. Une « commune » qui commence par « et » (« parcelle AI 1 et AI 2 ») n'en est pas une.
    const seul = lireRefs(tete.reste, tete.reste);
    const seulSn = seul.filter((r): r is Extract<RefCadastrale, { forme: 'section_numero' }> => r.forme === 'section_numero');
    if (seulSn.length && seulSn.every((r) => !/^(?:et|ou|puis)\b/.test(r.commune))) return { refs: seul, commune: tete.commune, traceIllisible: false };
    const { nom, codePostal, departement } = tete.commune;
    const canon = `${tete.reste} a ${nom}${codePostal ? ` ${codePostal}` : ''}${departement && !codePostal ? ` (${departement})` : ''}`;
    const refs = lireRefs(norm(canon), canon);
    if (refs.length) return { refs, commune: tete.commune, traceIllisible: false };
  }
  const refs = lireRefs(t, texte);
  if (refs.length) {
    const apresIdu = (() => {
      const brut = sansAccents(texte).toUpperCase().replace(/\s+/g, ' ').trim();
      let m: RegExpExecArray | null, fin = -1;
      RE_IDU_G.lastIndex = 0;
      while ((m = RE_IDU_G.exec(brut)) !== null) fin = m.index + m[0].length;
      return fin >= 0 ? communeApres(norm(brut.slice(fin))) : null;
    })();
    return { refs, commune: communeDesRefs(refs) ?? apresIdu ?? tete?.commune ?? null, traceIllisible: false };
  }
  return { refs: [], commune: null, traceIllisible: trace };
}

// ── Vérification (réseau injecté) ────────────────────────────────────────────

/** Parcelle résolue, telle que M01 la connaît. */
export interface ParcelleCommune { readonly idu: string; readonly code_insee: string | null; readonly commune: string | null }

/** Code de la commune entière (Paris / Lyon / Marseille : l'arrondissement vaut sa commune). */
export function communeEntiere(code: string | null): string | null {
  if (!code) return null;
  const n = Number(code);
  for (const [commune, a] of Object.entries(ARRONDISSEMENTS_PLM)) if (Number.isInteger(n) && n >= a.premier && n <= a.dernier) return commune;
  return code;
}
const codeDe = (p: ParcelleCommune) => communeEntiere(p.code_insee ?? /^(?:2[AB]|\d{2})\d{3}/.exec(p.idu)?.[0] ?? null);
const lisible = (s: string) => s.replace(/(^|[\s'-])([a-z])/g, (_m, a: string, b: string) => `${a}${b.toUpperCase()}`);
/** Nom d'une commune résolue, sans l'arrondissement (« Lyon 3e Arrondissement » → « lyon »). */
const nomSansArr = (s: string) => normNom(s).replace(/\s+\d+(?:er|e|eme)?\s+arrondissement$/, '').trim();

export type VerdictCommune = { readonly ok: true } | { readonly ok: false; readonly message: string };

/**
 * La commune de chaque parcelle est celle nommée par le texte ; les parcelles sont dans UNE commune.
 * `nommee` null : seule la cohérence entre parcelles est vérifiée. `exigerNommee` : une commune nommée que le référentiel
 * ne connaît pas fait échouer (référence « section + numéro » : elle a déjà été cherchée) ; sinon elle est ignorée.
 */
export async function verifierCommune(nommee: CommuneNommee | null, parcelles: readonly ParcelleCommune[], chercher: Chercher): Promise<VerdictCommune> {
  const codes = [...new Set(parcelles.map(codeDe))];
  if (codes.length > 1 || codes.some((c) => c === null)) {
    const liste = parcelles.map((p) => `${p.idu} (${p.commune ?? 'commune non lue'}${p.code_insee ? `, INSEE ${p.code_insee}` : ''})`).join(', ');
    return { ok: false, message: `les parcelles désignées ne sont pas dans une seule commune : ${liste}. Rien n’est livré ni débité : désignez les parcelles d’une seule commune (une mission par commune)` };
  }
  if (!nommee) return { ok: true };
  const code = codes[0]!;
  const nomsResolus = parcelles.map((p) => p.commune).filter((x): x is string => !!x);
  if (nomsResolus.length && nomsResolus.every((n) => nomSansArr(n) === normNom(nommee.nom))) return { ok: true };
  const q = new URLSearchParams({ nom: nommee.nom, fields: 'code,nom,codeDepartement', boost: 'population', limit: '20' });
  if (nommee.codePostal) q.set('codePostal', nommee.codePostal);
  else if (nommee.departement) q.set('codeDepartement', nommee.departement);
  const resolue = `${parcelles.map((p) => p.idu).join(', ')}${nomsResolus[0] ? ` — ${nomsResolus[0]}` : ''}, INSEE ${parcelles[0].code_insee ?? code}`;
  let liste: unknown;
  try {
    const rep = await chercher(`${GEO_COMMUNES}?${q.toString()}`);
    if (!rep.ok) return { ok: false, message: `impossible de vérifier que la parcelle trouvée (${resolue}) est bien à ${lisible(nommee.nom)} : ${SOURCE_COMMUNES} indisponible (HTTP ${rep.status}). Rien n’est livré ni débité ; réessayez plus tard ou donnez l’identifiant cadastral à 14 caractères` };
    liste = await rep.json();
  } catch (e) {
    return { ok: false, message: `impossible de vérifier que la parcelle trouvée (${resolue}) est bien à ${lisible(nommee.nom)} : ${SOURCE_COMMUNES} injoignable (${e instanceof Error ? e.message : String(e)}). Rien n’est livré ni débité` };
  }
  const exactes = (Array.isArray(liste) ? liste : []).filter((c): c is Record<string, unknown> => !!c && typeof c === 'object')
    .filter((c) => typeof c.code === 'string' && typeof c.nom === 'string' && normNom(String(c.nom)) === normNom(nommee.nom));
  // Le nom écrit n'est pas une commune du référentiel (« Résidence les Pins ») : ce n'est pas une commune nommée.
  if (!exactes.length) return { ok: true };
  if (exactes.some((c) => communeEntiere(String(c.code)) === code)) return { ok: true };
  return {
    ok: false,
    message: `la parcelle trouvée (${resolue}) n’est pas dans la commune demandée (${lisible(nommee.nom)}${exactes.length === 1 ? `, INSEE ${String(exactes[0].code)}` : ''}). Rien n’est livré ni débité : vérifiez la référence ou donnez l’identifiant cadastral à 14 caractères`,
  };
}

/** Message de la trace illisible (jamais géocodée). */
export const MESSAGE_TRACE_ILLISIBLE = 'le terrain porte une référence cadastrale que Mimmoza ne sait pas lire avec certitude : elle n’est pas envoyée au géocodeur (risque de trouver une autre commune). Rien n’est livré ni débité ; écrivez par exemple « section AI n° 1 et 2 à Ascain » ou l’identifiant cadastral à 14 caractères (64065000AI0001)';

// ── Lot 1 : terrain STRUCTURÉ (idu / parcel_ids) ─────────────────────────────

const RE_IDU_STRICT = /^(?:2[AB]\d{3}|\d{5})\d{3}[0-9A-Z]{2}\d{4}$/;

/** IDU à 14 caractères, en majuscules, espaces retirés ; null si illisible. */
export function iduNet(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const t = v.toUpperCase().replace(/\s+/g, '');
  return RE_IDU_STRICT.test(t) ? t : null;
}

/**
 * IDU fournis par l'outil (`idu` et / ou `parcel_ids`), dédoublonnés, dans l'ordre (idu d'abord). `invalides` : valeurs
 * données mais illisibles (jamais ignorées en silence). Rien de fourni : liste vide.
 */
export function idusStructures(input: { idu?: unknown; parcel_ids?: unknown }, max: number): { idus: string[]; invalides: string[]; trop: boolean } {
  const bruts: unknown[] = [...(input.idu !== undefined && input.idu !== null && input.idu !== '' ? [input.idu] : []), ...(Array.isArray(input.parcel_ids) ? input.parcel_ids : [])];
  const idus: string[] = [], invalides: string[] = [];
  for (const b of bruts) {
    const i = iduNet(b);
    if (!i) invalides.push(String(b).slice(0, 40));
    else if (!idus.includes(i)) idus.push(i);
  }
  return { idus, invalides, trop: idus.length > max };
}

/**
 * Texte du terrain construit depuis des IDU structurés : « 64065000AI0001, 64065000AI0002 à Ascain ». La commune est
 * celle que le texte libre nomme (si lisible) : la garde vérifiera qu'elle est bien celle des IDU. Les lecteurs existants
 * lisent les IDU directement (API Carto par IDU, aucun géocodage).
 */
export function terrainDepuisIdus(idus: readonly string[], texteLibre: string | null): string {
  const lu = texteLibre ? lireTerrainCadastral(texteLibre) : null;
  const commune = lu?.commune ?? (texteLibre ? communeDeLAdresse(texteLibre) : null);
  return `${idus.join(', ')}${commune ? ` à ${lisible(commune.nom)}${commune.codePostal ? ` ${commune.codePostal}` : ''}` : ''}`.slice(0, 200);
}

/** Lecture prioritaire de la référence (pur) : ré-export pour les appelants qui n'ont que ce module. */
export { lireReferenceCadastrale };
