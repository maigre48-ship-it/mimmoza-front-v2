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
