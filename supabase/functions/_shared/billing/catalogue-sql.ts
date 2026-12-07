// supabase/functions/_shared/billing/catalogue-sql.ts
// =============================================================================
// Bloc SQL du catalogue, généré depuis catalogue.ts (lot MC-0). Module PUR.
// La migration 20261201120000_mc0_catalogue_facturation.sql contient ce bloc À L'OCTET près, entre les marqueurs
// DEBUT_BLOC / FIN_BLOC ; catalogue-table.test.ts le vérifie. Pour une nouvelle grille : monter VERSION_GRILLE,
// puis coller catalogueEnSql() dans une NOUVELLE migration (une version publiée ne se modifie pas).
// =============================================================================

import { JETON_VALEUR_EUR, empreinteCatalogue, grilleActive, jsonCanonique, lignesCatalogue, type GrilleMission } from './catalogue.ts';

export const DEBUT_BLOC = '-- >>> CATALOGUE GÉNÉRÉ par supabase/functions/_shared/billing/catalogue-sql.ts — ne pas modifier à la main';
export const FIN_BLOC = '-- <<< FIN DU CATALOGUE GÉNÉRÉ';

const lit = (s: string) => `'${s.replaceAll("'", "''")}'`;
const num = (n: number) => (Number.isInteger(n) ? `${n}` : n.toFixed(2));

/** MISSION-CARTE-3 : `grille` facultative (par défaut la grille active, bloc inchangé) — bloc d'une grille candidate. */
export function catalogueEnSql(grille: GrilleMission = grilleActive()): string {
  const v = lit(grille.version);
  const lignes = lignesCatalogue(grille).map(
    (l) =>
      `  (${v}, ${lit(l.genre)}, ${lit(l.code)}, ${lit(l.libelle)}, ${num(l.prix_ht_eur)}, ${l.prix_jetons}, ` +
      `${l.jetons_credites ?? 'null'}, ${lit(l.statut_offre)}, ${lit(jsonCanonique(l.details))}::jsonb)`,
  );
  return [
    DEBUT_BLOC,
    `insert into public.billing_catalogue_versions (version_grille, empreinte, jeton_valeur_eur)`,
    `values (${v}, ${lit(empreinteCatalogue(grille))}, ${JETON_VALEUR_EUR})`,
    `on conflict (version_grille) do nothing;`,
    ``,
    `insert into public.billing_catalogue`,
    `  (version_grille, genre, code, libelle, prix_ht_eur, prix_jetons, jetons_credites, statut_offre, details)`,
    `values`,
    lignes.join(',\n'),
    `on conflict (version_grille, genre, code) do nothing;`,
    FIN_BLOC,
  ].join('\n');
}
