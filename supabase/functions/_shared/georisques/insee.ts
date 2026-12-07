// supabase/functions/_shared/georisques/insee.ts
// =============================================================
// RISQUES-4 (04/12/2026) — code INSEE d'ARRONDISSEMENT municipal (Paris 751xx, Lyon 6938x, Marseille 132xx) et code
// de la COMMUNE (75056, 69123, 13055) face aux jeux de données Géorisques. Module PUR (aucun réseau), seul module
// commun pour cette conversion.
//
// Constat en production (04/12, Paris 16e, 29 avenue Georges Mandel, IDU 75116000DT0032) : « Inondation : aucune zone
// inondable, aucun PPRI », « 0 arrêté CatNat ». Cause : GASPAR interrogé avec 75116.
//
// Indexation constatée par appels réels le 04/12/2026 (https://georisques.gouv.fr/api/v1/…) — elle N'EST PAS la même
// d'un jeu à l'autre, d'où une table par jeu et non une substitution aveugle :
//   · gaspar/catnat?code_insee=      75116 → 0 ; 75056 → 20 arrêtés ; 69383 → 0 ; 69123 → 24          ⇒ COMMUNE
//   · gaspar/pprn?codeInsee=         75116 → 0 ; 75056 → 3 PPR (dont « PPRi de Paris - Révision ») ;
//                                    13208 → 0 ; 13055 → 5                                              ⇒ COMMUNE
//   · gaspar/risques?code_insee=     75116 → 0 ; 75056 → 1 (Inondation ; Transport de marchandises dangereuses) ⇒ COMMUNE
//   · radon?code_insee=              75116 → classe 1 ; 75056 → 0 ; 69383 → classe 1 ; 69123 → 0 ;
//                                    13208 → classe 1 ; 13055 → 0                                       ⇒ ARRONDISSEMENT
//   · zonage_sismique?code_insee=    75116 → zone 1 ; 75056 → 0 ; 69383 → 0 ; 69123 → zone 2 ;
//                                    13208 → 0 ; 13055 → zone 2                                         ⇒ MIXTE
// Règle retenue : on interroge d'abord le code attendu par le jeu, puis l'autre code (repli), et on garde la première
// réponse NON VIDE. Le code réellement interrogé est rendu, pour être affiché (jamais de substitution silencieuse).
// =============================================================

export type JeuGeorisques = 'gaspar' | 'radon' | 'sismique';

const ARRONDISSEMENTS: ReadonlyArray<{ commune: string; nom: string; re: RegExp }> = [
  { commune: '75056', nom: 'Paris', re: /^751(?:0[1-9]|1\d|20)$/ },
  { commune: '69123', nom: 'Lyon', re: /^6938[1-9]$/ },
  { commune: '13055', nom: 'Marseille', re: /^132(?:0[1-9]|1[0-6])$/ },
];

const norm = (code: unknown): string => (typeof code === 'string' || typeof code === 'number' ? String(code).trim().toUpperCase() : '');

/** Vrai si `code` est un arrondissement municipal de Paris, Lyon ou Marseille. */
export function estArrondissementPlm(code: unknown): boolean {
  const c = norm(code);
  return ARRONDISSEMENTS.some((a) => a.re.test(c));
}

/** 75116 → 75056, 69383 → 69123, 13208 → 13055 ; null pour tout autre code (y compris 75056 lui-même). */
export function communeDeArrondissement(code: unknown): string | null {
  const c = norm(code);
  return ARRONDISSEMENTS.find((a) => a.re.test(c))?.commune ?? null;
}

/** Code de la commune : la commune globale pour un arrondissement, le code lui-même sinon (null si vide). */
export function codeCommune(code: unknown): string | null {
  const c = norm(code);
  return c ? communeDeArrondissement(c) ?? c : null;
}

/** Nom de la commune globale d'un arrondissement (« Paris »…), null sinon. */
export function nomCommuneDeArrondissement(code: unknown): string | null {
  const c = norm(code);
  return ARRONDISSEMENTS.find((a) => a.re.test(c))?.nom ?? null;
}

/** Codes à interroger, dans l'ordre, pour un jeu Géorisques donné (dédoublonnés ; vide si le code est vide). */
export function codesInseeGeorisques(code: unknown, jeu: JeuGeorisques): string[] {
  const c = norm(code);
  if (!c) return [];
  const commune = communeDeArrondissement(c);
  if (!commune) return [c];
  let ordre: string[];
  if (jeu === 'gaspar') ordre = [commune, c];
  else if (jeu === 'radon') ordre = [c, commune];
  else ordre = commune === '75056' ? [c, commune] : [commune, c]; // sismique : Paris par arrondissement, Lyon/Marseille par commune
  return [...new Set(ordre)];
}

export interface EssaiInsee<T> { code: string; resultat: T }

/**
 * Interroge les codes dans l'ordre et garde la première réponse non vide ; sinon la première réponse obtenue
 * (`repondu`), sinon celle du premier code. Ne lève pas : une exception d'un essai compte comme « pas de réponse ».
 */
export async function premierCodeNonVide<T>(
  codes: readonly string[],
  essai: (code: string) => Promise<T>,
  nonVide: (r: T) => boolean,
  repondu: (r: T) => boolean = () => true,
): Promise<{ code: string | null; resultat: T | null; essais: Array<EssaiInsee<T>>; repli: boolean }> {
  const essais: Array<EssaiInsee<T>> = [];
  for (const code of codes) {
    let r: T;
    try { r = await essai(code); } catch { continue; }
    essais.push({ code, resultat: r });
    if (nonVide(r)) return { code, resultat: r, essais, repli: code !== codes[0] };
  }
  const choisi = essais.find((e) => repondu(e.resultat)) ?? essais[0] ?? null;
  return { code: choisi?.code ?? null, resultat: choisi?.resultat ?? null, essais, repli: !!choisi && choisi.code !== codes[0] };
}
