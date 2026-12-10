// supabase/functions/_shared/commune/resolution.ts
// =============================================================
// COMMUNE-RESOLUTION-3 (10/12/2026) — quelle commune pour une étude ? Module PUR (le réseau est injecté).
//
// Constat (COMMUNE-RESOLUTION-2, code de production 902f1478) : la recherche geo.api par coordonnées
// (/communes?lat&lon) rend la COMMUNE (75056, 69123, 13055), jamais l'arrondissement. Utilisée en premier, elle
// REMPLAÇAIT le code transmis (75116, 6938x, 132xx) : DVF interrogé sur « 56 » (0 vente) → repli départemental ;
// bpe_equipements / bpe_depcom_aggregates (indexées à l'arrondissement) → vides. Et geo.api muet → étude vide
// alors que le code était connu.
//
// Règle (même que risk-study-v1 `communeRetenue`, commit cbb3e099) : le code INSEE TRANSMIS et valide fait foi.
// Le reverse ne complète nom / département / région que s'il tombe dans la même commune ou dans la commune
// parente de l'arrondissement ; la population n'est reprise que si le reverse porte exactement ce code.
//
// Seuls market-study-investisseur-v1 et market-study-promoteur-v1 importent ce module (smartscore-enriched-v3 a son
// propre ./arrondissement.ts).
// La table des arrondissements vient de ../georisques/insee.ts, importé SANS modification.
// =============================================================
import { communeDeArrondissement, estArrondissementPlm, nomCommuneDeArrondissement } from '../georisques/insee.ts';

export { estArrondissementPlm };

const INSEE_VALIDE = /^(?:\d{5}|2[AB]\d{3})$/;

/** Code INSEE normalisé (majuscules, sans espaces) s'il a une forme valide (5 chiffres, ou 2A/2B + 3 chiffres), sinon null. */
export function normaliserInsee(code: unknown): string | null {
  if (typeof code !== 'string' && typeof code !== 'number') return null;
  const c = String(code).trim().toUpperCase();
  return INSEE_VALIDE.test(c) ? c : null;
}

/** Premier code INSEE de forme valide parmi les candidats (les formes invalides sont ignorées, pas bloquantes). */
export function premierInseeValide(...candidats: unknown[]): string | null {
  for (const c of candidats) { const n = normaliserInsee(c); if (n) return n; }
  return null;
}

/** Département d'un code INSEE : 3 caractères outre-mer (97x), 2 sinon (dont 2A / 2B). null si le code est invalide. */
export function departementDeInsee(code: unknown): string | null {
  const c = normaliserInsee(code);
  if (!c) return null;
  return c.startsWith('97') ? c.slice(0, 3) : c.slice(0, 2);
}

/** Commune parente : 751xx → 75056, 6938x → 69123, 132xx → 13055 ; le code lui-même pour toute autre commune. */
export function communeParente(code: unknown): string | null {
  const c = normaliserInsee(code);
  if (!c) return null;
  return communeDeArrondissement(c) ?? c;
}

/** « Paris 16e Arrondissement », « Lyon 1er Arrondissement »… (libellé geo.api) ; null hors arrondissement PLM. */
export function nomArrondissement(code: unknown): string | null {
  const c = normaliserInsee(code);
  const ville = c ? nomCommuneDeArrondissement(c) : null;
  if (!c || !ville) return null;
  const n = Number(c.slice(ville === 'Lyon' ? 4 : 3));
  return `${ville} ${n === 1 ? '1er' : `${n}e`} Arrondissement`;
}

/**
 * Code commune de la table `dvf` : suffixe du code INSEE après le département, SANS zéro de tête (vérifié en base le
 * 10/12 : 92064 → '92'/'64', 64065 → '64'/'65', 2A004 → '2A'/'4', 97411 → '974'/'11', 75116 → '75'/'116',
 * 69386 → '69'/'386', 13216 → '13'/'216'). Toujours combiné avec `code_departement` (le suffixe n'est pas unique).
 */
export function codeCommuneDvf(code: unknown): string | null {
  const c = normaliserInsee(code);
  const dep = departementDeInsee(c);
  if (!c || !dep) return null;
  return String(Number(c.slice(dep.length)));
}

/** Réponse geo.api /communes?lat&lon (champs code,nom,departement,region,population). */
export interface ReverseGeo {
  code: string;
  nom?: string | null;
  departement?: { code?: string | null } | null;
  region?: { nom?: string | null } | null;
  population?: number | null;
}

export type SourceCommune =
  | 'geo_api'                  // pas de code transmis, ou reverse = code transmis
  | 'geo_api_commune_parente'  // arrondissement transmis, reverse = sa commune parente (nom / région repris)
  | 'transmis'                 // reverse dans une autre commune : seul le code transmis est retenu
  | 'hors_ligne';              // geo.api n'a rien rendu : seul le code transmis est retenu

export interface CommuneRetenue {
  code_insee: string;
  nom: string | null;
  departement: string | null;
  region: string | null;
  population: number | null;
  source: SourceCommune;
}

/**
 * Commune retenue pour l'étude. Sans code transmis valide : le reverse tel quel (comportement historique).
 * Avec un code transmis valide : ce code, toujours ; le reverse ne fait que compléter (voir l'en-tête).
 */
export function retenirCommune(codeTransmis: unknown, reverse: ReverseGeo | null | undefined): CommuneRetenue | null {
  const code = normaliserInsee(codeTransmis);
  const r = reverse && typeof reverse.code === 'string' && reverse.code ? reverse : null;
  if (!code) {
    if (!r) return null;
    return {
      code_insee: r.code, nom: r.nom ?? null, departement: r.departement?.code ?? departementDeInsee(r.code),
      region: r.region?.nom ?? null, population: r.population ?? null, source: 'geo_api',
    };
  }
  const base: CommuneRetenue = {
    code_insee: code, nom: nomArrondissement(code), departement: departementDeInsee(code),
    region: null, population: null, source: r ? 'transmis' : 'hors_ligne',
  };
  if (!r) return base;
  if (r.code === code) {
    return { ...base, nom: r.nom ?? base.nom, departement: r.departement?.code ?? base.departement, region: r.region?.nom ?? null, population: r.population ?? null, source: 'geo_api' };
  }
  if (r.code === communeDeArrondissement(code)) {
    return { ...base, nom: base.nom ?? r.nom ?? null, departement: r.departement?.code ?? base.departement, region: r.region?.nom ?? null, source: 'geo_api_commune_parente' };
  }
  return base;
}

/**
 * Recherche geo.api par coordonnées. `obtenir` rend la Response (ou null : réseau en panne, délai dépassé) ;
 * toute erreur rend null — c'est `retenirCommune` qui décide quoi faire d'un reverse absent.
 */
export async function reverseGeoApi(
  lat: number, lon: number,
  obtenir: (url: string) => Promise<Response | null>,
  base = 'https://geo.api.gouv.fr',
): Promise<ReverseGeo | null> {
  try {
    const res = await obtenir(`${base}/communes?lat=${lat}&lon=${lon}&fields=code,nom,departement,region,population&limit=1`);
    if (!res || !res.ok) return null;
    const data = await res.json();
    const c = Array.isArray(data) ? data[0] : null;
    return c && typeof c.code === 'string' ? c as ReverseGeo : null;
  } catch {
    return null;
  }
}
