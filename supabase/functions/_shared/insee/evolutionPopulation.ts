// supabase/functions/_shared/insee/evolutionPopulation.ts
// CORRECTIFS-AUDIT2-1 — lecture de l'évolution de la population sur 5 ans dans insee_socioeco_communes.
//
// Avant : market-study-investisseur-v1 et market-study-promoteur-v1 demandaient
//   select("evolution_population_5y, evol_pop_5y, variation_pop_5y")
// Or `evol_pop_5y` et `variation_pop_5y` n'existent pas : PostgREST refusait TOUTE la requête (HTTP 400, 42703),
// l'erreur n'était pas lue, et l'évolution de la population restait toujours vide (constaté par AUDIT-PROD-2).
//
// Ici, on ne demande plus que des colonnes du schéma réel, relevé en lecture seule dans la production le 08/12/2026
// (information_schema.columns). Le test evolutionPopulation.test.ts vérifie que chaque colonne demandée y figure.
// Si le schéma change, mettre à jour COLONNES_INSEE_SOCIOECO_COMMUNES en même temps que la requête.

/** Colonnes de public.insee_socioeco_communes en production (relevé du 08/12/2026, ordre de la table). */
export const COLONNES_INSEE_SOCIOECO_COMMUNES = [
  'code_commune', 'commune', 'revenu_median_eur', 'taux_chomage_pct', 'taux_pauvrete_pct', 'pct_proprietaires',
  'annee', 'source', 'updated_at', 'pension_retraite_moyenne_eur_mois', 'part_menages_imposes_pct',
  'revenu_moyen_eur', 'part_cadres_pct', 'part_employes_pct', 'part_ouvriers_pct', 'part_actifs_occupes_pct',
  'evolution_population_5y', 'evolution_revenu_5y',
] as const;

export const TABLE_INSEE_SOCIOECO_COMMUNES = 'insee_socioeco_communes';

/** Colonne réelle de l'évolution de la population sur 5 ans (numeric). */
export const COLONNE_EVOLUTION_POPULATION_5Y = 'evolution_population_5y';

/** Colonnes demandées par la requête (une seule : la colonne réelle). */
export const COLONNES_DEMANDEES_EVOLUTION_POPULATION = [COLONNE_EVOLUTION_POPULATION_5Y] as const;

/** Sources de test écartées, comme dans fetchSocioEcoExtended (Correctif B d'investisseur). */
export const SOURCES_DE_TEST_EXCLUES = '("TEST_ONLY","TEST","FIXTURE","DEMO")';

/** Sous-ensemble du client Supabase utilisé ici (permet un faux client dans les tests). */
// deno-lint-ignore no-explicit-any
type ClientSupabaseMinimal = { from: (table: string) => any };

/** Convertit une valeur lue en nombre arrondi à 2 décimales, comme pickFirstNumeric ; sinon null. */
export function nombreOuNull(val: unknown): number | null {
  if (val == null || val === '' || val === 'ns' || val === 'nd') return null;
  const n = typeof val === 'number' ? val : parseFloat(String(val).replace(',', '.').replace(/\s/g, ''));
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}

/**
 * Lit l'évolution de la population sur 5 ans d'une commune dans insee_socioeco_communes.
 * Ligne retenue : la plus récente (annee décroissante) qui porte une valeur, hors sources de test.
 * Rend null si la commune est absente, si la valeur est vide, ou si la requête échoue (l'erreur est journalisée,
 * elle n'est plus avalée en silence).
 */
export async function lireEvolutionPopulationSocioeco(
  supabase: ClientSupabaseMinimal,
  codeInsee: string,
): Promise<number | null> {
  if (!codeInsee) return null;
  const { data, error } = await supabase
    .from(TABLE_INSEE_SOCIOECO_COMMUNES)
    .select(COLONNES_DEMANDEES_EVOLUTION_POPULATION.join(', '))
    .eq('code_commune', codeInsee)
    .not(COLONNE_EVOLUTION_POPULATION_5Y, 'is', null)
    .not('source', 'in', SOURCES_DE_TEST_EXCLUES)
    .order('annee', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) {
    console.warn('[PopEvol] insee_socioeco_communes :', error.message ?? String(error));
    return null;
  }
  if (!data) return null;
  return nombreOuNull((data as Record<string, unknown>)[COLONNE_EVOLUTION_POPULATION_5Y]);
}
