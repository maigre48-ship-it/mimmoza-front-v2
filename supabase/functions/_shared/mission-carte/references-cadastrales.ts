// supabase/functions/_shared/mission-carte/references-cadastrales.ts
// =============================================================================
// MULTI-PARCELLES-UI-2 (12/12/2026) — lecteur de PLUSIEURS références cadastrales dans un texte.
//
// Code DÉPLACÉ tel quel depuis unite-fonciere.ts (MULTI-PARCELLES-1 et -2), sans changement de comportement, pour être
// partagé entre le serveur (mission à la carte) et la saisie « plusieurs parcelles » de l'accueil du site : ce fichier
// est PUR et ne lit aucune variable d'environnement (pas de `Deno`), il peut donc être assemblé dans le site.
// unite-fonciere.ts le ré-exporte : les imports existants ne changent pas.
// Rien n'est deviné : un texte qui ne porte pas de référence lisible rend une liste vide.
// =============================================================================

import { lireReferenceCadastrale, type RefCadastrale } from './parcelle-cadastrale.ts';

/** Nombre maximal de parcelles d'une mission (borne technique : le texte du terrain fait 200 caractères au plus). */
export const MAX_PARCELLES_UNITE = 8;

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
 * M01-COMMUNE-1 : exportée (sans changement) pour commune-gardee.ts.
 */
export function lireListeSections(t: string, minimum: number): RefCadastrale[] {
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

/**
 * MULTI-PARCELLES-UI-2 — références d'UNE LIGNE d'une saisie dédiée aux parcelles (accueil du site). Même grammaire que
 * `lireReferencesCadastrales` ; en plus, une référence SEULE sans mot-clé est admise (« AI 2 à Ascain »), avec les
 * mêmes garde-fous que la liste sans mot-clé : la ligne commence par la référence, la commune suit (« à … », « , … »),
 * ni mot courant ni abréviation de voie pris pour une section. Le texte libre du chat ne passe PAS par ici.
 */
export function lireReferencesLigne(ligne: string | null | undefined): RefCadastrale[] {
  const refs = lireReferencesCadastrales(ligne);
  if (refs.length || typeof ligne !== 'string') return refs;
  return lireListeSections(sansAccents(ligne).toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, ' ').trim(), 1);
}
