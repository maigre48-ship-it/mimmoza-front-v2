// src/lib/maquette3d/referenceCadastrale.ts
// =============================================================================
// Lecture d'une référence cadastrale saisie à la main (champ « Parcelle cadastrale » de la maquette 3D). Module PUR.
// Formes acceptées (espaces, points, tirets et casse indifférents) :
//   · IDU complet, 14 caractères : 64102000AB0123 (INSEE 5 + préfixe 3 + section 2 + numéro 4) ;
//   · INSEE + section + numéro : « 64102 AB 123 », « 64102 000 AB 123 », « 2A004 B 12 » ;
//   · section + numéro seuls : « AB 123 », « B 12 » — la commune vient alors de l'adresse choisie.
// Sortie : les paramètres de l'API Carto IGN (/api/cadastre/parcelle?code_insee=…&section=…&numero=…).
// =============================================================================

export interface ReferenceCadastrale {
  /** Code INSEE de la commune (null : à prendre dans l'adresse). */
  insee: string | null;
  /** Préfixe (ancienne commune absorbée), « 000 » le plus souvent ; null si non saisi. */
  prefixe: string | null;
  /** Section sur 2 caractères (« B » → « 0B »). */
  section: string;
  /** Numéro sur 4 chiffres (« 12 » → « 0012 »). */
  numero: string;
}

const INSEE = "(\\d{5}|2[AB]\\d{3})";
const SECTION = "([A-Z0-9]{1,2})";
const NUMERO = "(\\d{1,4})";

const section2 = (s: string): string => s.padStart(2, "0");
const numero4 = (n: string): string => n.padStart(4, "0");

/** Lit une référence ; null si la saisie n'a pas l'une des formes acceptées. */
export function lireReferenceCadastrale(saisie: string): ReferenceCadastrale | null {
  const brut = saisie.toUpperCase().replace(/[.\-_/]/g, " ").replace(/\s+/g, " ").trim();
  if (!brut) return null;
  const colle = brut.replace(/ /g, "");
  // IDU complet (14 caractères, sans séparateur obligatoire).
  let m = new RegExp(`^${INSEE}(\\d{3})([A-Z0-9]{2})(\\d{4})$`).exec(colle);
  if (m) return { insee: m[1], prefixe: m[2], section: m[3], numero: m[4] };
  // INSEE [préfixe] section numéro, séparés par des espaces.
  m = new RegExp(`^${INSEE} (?:(\\d{3}) )?${SECTION} ${NUMERO}$`).exec(brut);
  if (m && /[A-Z]/.test(m[3])) return { insee: m[1], prefixe: m[2] ?? null, section: section2(m[3]), numero: numero4(m[4]) };
  // Section numéro seuls (la section contient au moins une lettre : « AB 123 », « B 12 », « 0B 12 »).
  // Sans espace (« B12 »), la section finit par sa lettre : « B » + « 12 », pas « B1 » + « 2 ».
  m = (brut.includes(" ") ? new RegExp(`^${SECTION} ${NUMERO}$`) : new RegExp(`^([A-Z0-9]?[A-Z])${NUMERO}$`)).exec(brut);
  if (m && /[A-Z]/.test(m[1])) return { insee: null, prefixe: null, section: section2(m[1]), numero: numero4(m[2]) };
  return null;
}

/** Paramètres de recherche API Carto ; null si la commune manque (référence sans INSEE et pas d'adresse). */
export function parametresApiCarto(ref: ReferenceCadastrale, inseeAdresse: string | null): URLSearchParams | null {
  const insee = ref.insee ?? inseeAdresse;
  if (!insee) return null;
  const q = new URLSearchParams({ code_insee: insee, section: ref.section, numero: ref.numero });
  if (ref.prefixe) q.set("com_abs", ref.prefixe);
  return q;
}

/** Libellé court : « 64102 AB 0123 » ou « AB 0123 ». */
export function libelleReference(ref: ReferenceCadastrale): string {
  return [ref.insee, ref.prefixe && ref.prefixe !== "000" ? ref.prefixe : null, ref.section, ref.numero].filter(Boolean).join(" ");
}

/** Libellé sans commune : « AI 0002 » (préfixe d'ancienne commune gardé s'il n'est pas « 000 »). */
export function libelleCourtReference(ref: ReferenceCadastrale): string {
  return [ref.prefixe && ref.prefixe !== "000" ? ref.prefixe : null, ref.section, ref.numero].filter(Boolean).join(" ");
}

/** IDU (14 caractères) d'une référence dont la commune est connue ; préfixe « 000 » si non saisi. */
export function iduReference(ref: ReferenceCadastrale): string | null {
  return ref.insee ? `${ref.insee}${ref.prefixe ?? "000"}${ref.section}${ref.numero}` : null;
}

/** Nombre maximal de parcelles réunies en une saisie (une requête au cadastre par parcelle). */
export const MAX_PARCELLES = 12;

export interface SaisieParcelles {
  /** Références reconnues, sans doublon, dans l'ordre de saisie ; commune complétée quand elle est connue. */
  readonly refs: readonly ReferenceCadastrale[];
  /** Morceaux de saisie non reconnus, tels que saisis. */
  readonly invalides: readonly string[];
  /** Références saisies deux fois (libellé court), ignorées la seconde fois. */
  readonly doublons: readonly string[];
  /** Au moins une référence n'a pas de commune (ni dans la saisie, ni connue par ailleurs). */
  readonly communeManquante: boolean;
}

/**
 * Saisie de une ou plusieurs parcelles (champ « Parcelle(s) » de la visite 3D — PARCELLES-CHAMP-1, 12/12/2026).
 * Séparateurs : « + », « , », « ; » (et « & »). Un numéro seul reprend la section de la référence précédente :
 * « AI 2 + 3 » = AI 0002 + AI 0003. Commune d'une référence sans code INSEE : celle d'une autre référence de la même
 * saisie (« 64065 AI 2 + AI 3 »), sinon `inseeConnu` (parcelle déjà en place ou adresse), sinon inconnue.
 */
export function lireSaisieParcelles(saisie: string, inseeConnu: string | null = null): SaisieParcelles {
  const morceaux = saisie.split(/[+,;&]/).map((m) => m.trim()).filter(Boolean);
  const lues: ReferenceCadastrale[] = [];
  const invalides: string[] = [];
  for (const m of morceaux) {
    const prec = lues[lues.length - 1];
    if (prec && /^\d{1,4}$/.test(m)) { lues.push({ ...prec, numero: numero4(m) }); continue; }
    const ref = lireReferenceCadastrale(m);
    if (ref) lues.push(ref); else invalides.push(m);
  }
  const inseeSaisi = lues.find((r) => r.insee)?.insee ?? null;
  const commune = inseeSaisi ?? (inseeConnu && new RegExp(`^${INSEE}$`).test(inseeConnu) ? inseeConnu : null);
  const refs: ReferenceCadastrale[] = [];
  const doublons: string[] = [];
  const vus = new Set<string>();
  for (const r of lues) {
    const ref = r.insee ? r : { ...r, insee: commune };
    const cle = `${ref.insee ?? "?"}|${ref.prefixe && ref.prefixe !== "000" ? ref.prefixe : ""}|${ref.section}|${ref.numero}`;
    if (vus.has(cle)) { doublons.push(libelleCourtReference(ref)); continue; }
    vus.add(cle);
    refs.push(ref);
  }
  return { refs, invalides, doublons, communeManquante: refs.some((r) => !r.insee) };
}

/** Texte du champ pour une liste d'IDU : « AI 0002 + AI 0003 » (même commune) ; code INSEE ajouté si elles diffèrent. */
export function texteSaisieParcelles(idus: readonly string[]): string {
  const refs = idus.map(lireReferenceCadastrale).filter((r): r is ReferenceCadastrale => !!r);
  const communes = new Set(refs.map((r) => r.insee));
  return refs.map((r) => (communes.size > 1 ? `${r.insee} ${libelleCourtReference(r)}` : libelleCourtReference(r))).join(" + ");
}
