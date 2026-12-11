// Grille 2026-12-c (film à 149 € HT, décision d'Albé du 11/12/2026) — recopie le bloc SQL généré depuis catalogue.ts
// dans la migration à décider. À relancer si un prix de la grille 2026-12-c change AVANT son application :
//   node --experimental-transform-types --no-warnings supabase/scripts/grille_c_generer.ts
// Une fois la migration appliquée, la grille 2026-12-c est figée : tout changement = nouvelle grille, nouvelle migration.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DEBUT_BLOC, FIN_BLOC, catalogueEnSql } from '../functions/_shared/billing/catalogue-sql.ts';

const racine = fileURLToPath(new URL('../../', import.meta.url));
export const MIGRATION_C = 'supabase/migrations_a_decider/20261211150000_grille_2026_12_c_film_149.sql';

const sql = readFileSync(racine + MIGRATION_C, 'utf8');
const debut = sql.indexOf(DEBUT_BLOC);
const fin = sql.indexOf(FIN_BLOC);
if (debut < 0 || fin < debut) throw new Error('marqueurs absents');
writeFileSync(racine + MIGRATION_C, sql.slice(0, debut) + catalogueEnSql() + sql.slice(fin + FIN_BLOC.length));
console.log('Grille 2026-12-c : bloc SQL régénéré');
