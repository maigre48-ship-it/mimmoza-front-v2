// Grille 2026-12-h (grille unique, INACTIVE) — recopie le bloc SQL généré depuis catalogue.ts (grilleH()) dans la migration
// à décider. À relancer si un prix de 2026-12-h change AVANT son application (puis reporter la nouvelle empreinte dans les
// contrôles de la migration : le script l'affiche) :
//   node --experimental-transform-types --no-warnings supabase/scripts/grille_h_generer.ts
// PARCOURS-INTEGRATION-7 : 2026-12-h est construite sur la grille de production 2026-12-c FIGÉE (catalogue.ts).
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DEBUT_BLOC, FIN_BLOC, catalogueEnSql } from '../functions/_shared/billing/catalogue-sql.ts';
import { empreinteCatalogue, grilleH } from '../functions/_shared/billing/catalogue.ts';

const racine = fileURLToPath(new URL('../../', import.meta.url));
export const MIGRATION_H = 'supabase/migrations_a_decider/20261211160000_grille_unique_2026_12_h.sql';

const sql = readFileSync(racine + MIGRATION_H, 'utf8');
const debut = sql.indexOf(DEBUT_BLOC);
const fin = sql.indexOf(FIN_BLOC);
if (debut < 0 || fin < debut) throw new Error('marqueurs absents');
writeFileSync(racine + MIGRATION_H, sql.slice(0, debut) + catalogueEnSql(grilleH()) + sql.slice(fin + FIN_BLOC.length));
console.log(`Grille 2026-12-h : bloc SQL régénéré, empreinte ${empreinteCatalogue(grilleH())}`);
