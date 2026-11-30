// src/spaces/copilot/studio3d/visionneuseIfc/diagnostic.ts
//
// BIM-05 — Contrôle PRÉALABLE d'un fichier avant toute lecture (pur, sans web-ifc) :
// est-ce un IFC (STEP physique, ISO 10303-21) ? quel schéma ? taille acceptable ?
// Chaque refus est MOTIVÉ par une phrase affichable : jamais de page d'erreur.

export const SCHEMAS_PRIS_EN_CHARGE = ['IFC2X3', 'IFC4', 'IFC4X3'] as const;
/** Au-delà : refus (le navigateur n'a pas la mémoire nécessaire de façon fiable). */
export const TAILLE_MAX_OCTETS = 250 * 1024 * 1024;
/** Au-delà : lecture acceptée mais annoncée comme longue. */
export const TAILLE_LOURDE_OCTETS = 60 * 1024 * 1024;

export type MotifRefus = 'vide' | 'non-ifc' | 'ifc-zip' | 'ifc-xml' | 'schema' | 'trop-gros' | 'lecteur-absent' | 'lecture' | 'reseau';

export interface Refus {
  readonly ok: false;
  readonly motif: MotifRefus;
  readonly message: string;
}

export interface Diagnostic {
  readonly ok: true;
  /** Schéma lu dans l'en-tête (FILE_SCHEMA), normalisé (« IFC4X3_ADD2 » → famille « IFC4X3 »). */
  readonly schema: string;
  readonly famille: (typeof SCHEMAS_PRIS_EN_CHARGE)[number];
  readonly octets: number;
  readonly lourd: boolean;
  /** Logiciel d'origine déclaré dans FILE_NAME (originating_system), s'il est lisible. */
  readonly logiciel: string | null;
}

export const refus = (motif: MotifRefus, message: string): Refus => ({ ok: false, motif, message });

const mo = (n: number) => `${(n / 1024 / 1024).toLocaleString('fr-FR', { maximumFractionDigits: 0 })} Mo`;

/** Décode l'en-tête (premiers Ko) en texte, sans dépendre de TextDecoder pour l'ASCII. */
function entete(octets: Uint8Array, n = 16384): string {
  const fin = Math.min(octets.length, n);
  let s = '';
  for (let i = 0; i < fin; i += 1) s += String.fromCharCode(octets[i]!);
  return s;
}

export function diagnostiquerIfc(octets: Uint8Array): Diagnostic | Refus {
  if (octets.length === 0) return refus('vide', 'Le fichier est vide : il ne contient aucune maquette.');
  if (octets.length > TAILLE_MAX_OCTETS) {
    return refus('trop-gros', `Maquette trop lourde pour être ouverte dans le navigateur (${mo(octets.length)} ; limite ${mo(TAILLE_MAX_OCTETS)}). Demandez un export allégé (par bâtiment ou par lot) à son auteur.`);
  }
  const tete = entete(octets);
  if (octets[0] === 0x50 && octets[1] === 0x4b) {
    return refus('ifc-zip', 'Ce fichier est compressé (archive ZIP / .ifczip). Décompressez-le puis ouvrez le fichier .ifc qu’il contient.');
  }
  const debut = tete.replace(/^\uFEFF|^\u00EF\u00BB\u00BF/, '').trimStart();
  if (/^<\?xml|^<ifcXML|^<iso_10303_28/i.test(debut)) {
    return refus('ifc-xml', 'Ce fichier est un ifcXML : seule la forme texte (.ifc, ISO 10303-21) est prise en charge. Réexportez la maquette au format IFC « STEP ».');
  }
  if (!/^ISO-10303-21\s*;/.test(debut)) {
    return refus('non-ifc', 'Ce fichier n’est pas une maquette IFC (il devrait commencer par « ISO-10303-21; »). Vérifiez que vous avez choisi le fichier .ifc exporté du logiciel de conception.');
  }
  const m = /FILE_SCHEMA\s*\(\s*\(\s*'([^']+)'/i.exec(tete);
  if (!m) return refus('schema', 'L’en-tête du fichier ne déclare pas de schéma IFC (FILE_SCHEMA) : la maquette ne peut pas être interprétée.');
  const schema = m[1]!.trim().toUpperCase();
  const famille = SCHEMAS_PRIS_EN_CHARGE.find((f) => schema === f || (f === 'IFC4X3' ? schema.startsWith('IFC4X3') : f === 'IFC4' ? /^IFC4(_|$)/.test(schema) : false));
  if (!famille) {
    return refus('schema', `Schéma ${schema} non pris en charge (acceptés : IFC 2x3, IFC 4, IFC 4.3). Réexportez la maquette en IFC 4 ou IFC 2x3.`);
  }
  const fn = /FILE_NAME\s*\(([\s\S]*?)\)\s*;/i.exec(tete);
  let logiciel: string | null = null;
  if (fn) {
    const chaines = [...fn[1]!.matchAll(/'((?:[^']|'')*)'/g)].map((x) => x[1]!.replace(/''/g, "'"));
    // FILE_NAME(nom, date, (auteurs), (organisations), preprocessor, originating_system, authorization)
    const candidat = chaines.length >= 2 ? chaines[chaines.length - 2] : null;
    logiciel = candidat && candidat.trim() !== '' ? candidat.trim() : null;
  }
  return { ok: true, schema, famille, octets: octets.length, lourd: octets.length > TAILLE_LOURDE_OCTETS, logiciel };
}
