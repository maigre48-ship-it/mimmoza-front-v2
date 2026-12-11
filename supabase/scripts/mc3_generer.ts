// MISSION-CARTE-3 — Génère (1) le bloc SQL de la grille candidate 2026-12-b dans la migration à décider, (2) les devis
// figés des scénarios SQL (supabase/scripts/mc3_devis/). À relancer si un prix ou une dépendance de
// supabase/functions/_shared/billing/grille-2026-12-b.ts change :
//   node --experimental-transform-types --no-warnings supabase/scripts/mc3_generer.ts
// Les tests (_shared/billing/grille-2026-12-b.test.ts) vérifient que les fichiers sont à jour.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DEBUT_BLOC, FIN_BLOC, catalogueEnSql } from '../functions/_shared/billing/catalogue-sql.ts';
import { PACKS_MISSION, VERSION_GRILLE } from '../functions/_shared/billing/catalogue.ts';
import { calculerDevisMission } from '../functions/_shared/billing/mission.ts';
import { grilleB, modulesGrilleB } from '../functions/_shared/billing/grille-2026-12-b.ts';

const racine = fileURLToPath(new URL('../../', import.meta.url));
export const MIGRATION_B = 'supabase/migrations_a_decider/20261207120000_mc3_grille_2026_12_b.sql';
export const T_DEVIS = Date.UTC(2026, 11, 7, 12, 0, 0);

/** Devis figés : M17 et M18 sur la grille candidate ; M17 forcé sur la grille ACTIVE (doit être refusé en base). */
export function devisMc3(): Record<string, unknown> {
  const b = grilleB();
  return {
    'devis_b_dossier_banque.json': calculerDevisMission([{ code: 'M17' }], { maintenant: T_DEVIS, catalogue: { modules: b.modules, packs: b.packs, version: b.version, actes: b.actes, abonnements: b.abonnements, parametres: b.parametres } }),
    'devis_b_brochure.json': calculerDevisMission([{ code: 'M18' }], { maintenant: T_DEVIS, catalogue: { modules: b.modules, packs: b.packs, version: b.version, actes: b.actes, abonnements: b.abonnements, parametres: b.parametres } }),
    // Falsification : M17 compté « disponible » mais porté par la version et l'empreinte de la grille 2026-12-a (n'a de
    // sens, et n'est régénéré, que tant que 2026-12-a est la grille active).
    ...((VERSION_GRILLE as string) === '2026-12-a'
      ? { 'devis_a_m17_force.json': calculerDevisMission([{ code: 'M17' }], { maintenant: T_DEVIS, catalogue: { modules: modulesGrilleB(), packs: PACKS_MISSION } }) }
      : {}),
  };
}

export function migrationAvecBloc(sql: string): string {
  const debut = sql.indexOf(DEBUT_BLOC);
  const fin = sql.indexOf(FIN_BLOC);
  if (debut < 0 || fin < debut) throw new Error('marqueurs absents');
  return sql.slice(0, debut) + catalogueEnSql(grilleB()) + sql.slice(fin + FIN_BLOC.length);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  writeFileSync(racine + MIGRATION_B, migrationAvecBloc(readFileSync(racine + MIGRATION_B, 'utf8')));
  for (const [f, d] of Object.entries(devisMc3())) writeFileSync(`${racine}supabase/scripts/mc3_devis/${f}`, JSON.stringify(d, null, 2) + '\n');
  console.log('MC3 généré');
}
