// MISSION-CARTE-3 — grille candidate 2026-12-b (NON active) : contenu, dépendances, migration à décider, devis figés.
//   node --experimental-transform-types --no-warnings --test supabase/functions/_shared/billing/grille-2026-12-b.test.ts
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  MODULES_MISSION, PACKS_MISSION, VERSION_GRILLE, empreinteCatalogue, grilleActive, jetonsDepuisEur, lignesCatalogue, moduleMission,
  type ModuleMission,
} from './catalogue.ts';
import { DEBUT_BLOC, FIN_BLOC, catalogueEnSql } from './catalogue-sql.ts';
import { DEPENDANCES_PROPOSEES, PRIX_PROPOSES, VERSION_GRILLE_B, grilleB, modulesGrilleB } from './grille-2026-12-b.ts';
import { calculerDevisMission } from './mission.ts';
import { MIGRATION_B, devisMc3 } from '../../../scripts/mc3_generer.ts';
// TESTS-ROUGES-1 : fins de ligne Windows (CRLF, conversion de Git) neutralisées À LA LECTURE ; ce qui est vérifié ne change pas.
const sansCR = (s: string): string => s.replace(/\r\n/g, '\n');

const racine = fileURLToPath(new URL('../../../../', import.meta.url));
const lire = (c: string) => sansCR(readFileSync(racine + c, 'utf8'));
const RETOUR_B = 'supabase/migrations_a_decider/20261207120000_mc3_grille_2026_12_b_rollback.sql';
const T0 = Date.UTC(2026, 11, 7, 12, 0, 0);
/** Grille 2026-12-b ACTIVE (correctif d'ouverture appliqué) : les tests de l'état fermé sont alors sautés, ceux de l'état ouvert tournent. */
// Grille 2026-12-c (11/12/2026) : « ouvert » = 2026-12-b ou une grille postérieure (comparaison AAAA-MM-lettre).
const OUVERT = (VERSION_GRILLE as string) >= VERSION_GRILLE_B;
const EXACTEMENT_B = { skip: (VERSION_GRILLE as string) === VERSION_GRILLE_B ? false : 'grille active postérieure à 2026-12-b' };
const FERME = { skip: OUVERT ? 'grille 2026-12-b active' : false };
const SI_OUVERT = { skip: OUVERT ? false : 'grille 2026-12-b pas encore active (décision d’Albé)' };
const catB = () => { const g = grilleB(); return { modules: g.modules, packs: g.packs, version: g.version, actes: g.actes, abonnements: g.abonnements, parametres: g.parametres }; };

test('grille active INCHANGÉE : 2026-12-a, empreinte 0a393c07, M17 et M18 « bientôt » (rien ne change pour l’utilisateur)', FERME, () => {
  assert.equal(VERSION_GRILLE, '2026-12-a');
  assert.equal(empreinteCatalogue(), '0a393c07');
  assert.equal(empreinteCatalogue(grilleActive()), empreinteCatalogue());
  assert.equal(catalogueEnSql(grilleActive()), catalogueEnSql());
  assert.equal(moduleMission('M17')!.statutOffre, 'bientot');
  assert.equal(moduleMission('M18')!.statutOffre, 'bientot');
});

test('APRÈS OUVERTURE : la grille active EST la grille 2026-12-b (même empreinte que la migration)', EXACTEMENT_B, () => {
  assert.equal(empreinteCatalogue(), empreinteCatalogue(grilleB()));
  assert.equal(catalogueEnSql(), catalogueEnSql(grilleB()));
  assert.equal(moduleMission('M17')!.statutOffre, 'disponible');
  assert.equal(moduleMission('M14')!.statutOffre, 'bientot');
});

test('grille candidate : SEULS M17 et M18 changent (statut, dépendances, prix, exécutant) ; M14 et les packs inchangés', FERME, () => {
  const b = grilleB();
  assert.equal(b.version, VERSION_GRILLE_B);
  assert.equal(b.packs, PACKS_MISSION);
  const champs = (m: ModuleMission) => JSON.stringify(m);
  const changes = b.modules.filter((m, i) => champs(m) !== champs(MODULES_MISSION[i])).map((m) => m.code);
  assert.deepEqual(changes, ['M17', 'M18']);
  for (const code of ['M17', 'M18'] as const) {
    const m = b.modules.find((x) => x.code === code)!;
    const a = MODULES_MISSION.find((x) => x.code === code)!;
    assert.deepEqual({ ...m, statutOffre: a.statutOffre, dependances: a.dependances, prixHT: a.prixHT, executant: a.executant }, a, `${code} : rien d’autre ne change`);
    assert.equal(m.statutOffre, 'disponible');
    assert.equal(m.prixHT, PRIX_PROPOSES[code]);
    assert.equal(m.executant, 'edge');
  }
  assert.equal(b.modules.find((m) => m.code === 'M14')!.statutOffre, 'bientot', 'verrou de vente des images inchangé');
  assert.deepEqual(modulesGrilleB(b.modules), b.modules, 'idempotent (vrai aussi après activation)');
});

test('« Exige : … » de M17 / M18 : seulement des modules DISPONIBLES, fermeture sans cycle ni module fermé', () => {
  const b = grilleB();
  const mod = (c: string) => b.modules.find((m) => m.code === c)!;
  const fermeture = (c: string, acc = new Set<string>()): Set<string> => {
    for (const d of mod(c).dependances) if (d.sorte === 'obligatoire' && !acc.has(d.code)) { acc.add(d.code); fermeture(d.code, acc); }
    return acc;
  };
  assert.deepEqual([...fermeture('M17')].sort(), ['M01', 'M03', 'M04', 'M05', 'M06', 'M13']);
  assert.deepEqual([...fermeture('M18')].sort(), ['M01', 'M03', 'M06']);
  for (const c of [...fermeture('M17'), ...fermeture('M18')]) assert.equal(mod(c).statutOffre, 'disponible', c);
  assert.deepEqual(DEPENDANCES_PROPOSEES.M17.filter((d) => d.sorte === 'conseillee').map((d) => d.code), ['M13b']);
  assert.deepEqual(DEPENDANCES_PROPOSEES.M18.filter((d) => d.sorte === 'conseillee').map((d) => d.code), ['M05', 'M14', 'M08']);
});

test('devis de la grille candidate : M17 = pack Faisabilité + dossier inclus (1 190 jetons), M18 = 770 jetons ; version et empreinte de 2026-12-b', () => {
  const db = calculerDevisMission([{ code: 'M17' }], { maintenant: T0, catalogue: catB() });
  assert.equal(db.version_grille, '2026-12-b');
  assert.equal(db.empreinte_catalogue, empreinteCatalogue(grilleB()));
  assert.notEqual(db.empreinte_catalogue, '0a393c07');
  assert.deepEqual(db.indisponibles, []);
  assert.deepEqual(db.lignes.map((l) => l.code), ['M01', 'M03', 'M04', 'M05', 'M06', 'M13', 'M17']);
  const l17 = db.lignes.find((l) => l.code === 'M17')!;
  assert.deepEqual([l17.tarif, l17.prix_jetons, l17.depend_de], ['inclus', 0, ['M03', 'M04', 'M05', 'M13']]);
  assert.equal(db.total_jetons, 1190);
  assert.deepEqual(db.packs_appliques.map((p) => p.code), ['faisabilite']);
  const br = calculerDevisMission([{ code: 'M18' }], { maintenant: T0, catalogue: catB() });
  assert.deepEqual(br.lignes.map((l) => `${l.code}:${l.prix_jetons}`), ['M01:90', 'M03:190', 'M06:490', 'M18:0']);
  assert.equal(br.total_jetons, 770);
});

test('grille ACTIVE fermée : M17 et M18 jamais dans un devis', FERME, () => {
  const ferme = calculerDevisMission([{ code: 'M17' }, { code: 'M18' }], { maintenant: T0 });
  assert.deepEqual(ferme.lignes, []);
  assert.deepEqual(ferme.indisponibles, [{ code: 'M17', raison: 'bientôt disponible' }, { code: 'M18', raison: 'bientôt disponible' }]);
});

test('variante payante (49 € / 29 €, à décider) : mêmes règles, M17 ajoute 490 jetons au pack Faisabilité', () => {
  const modules = modulesGrilleB().map((m) => (m.code === 'M17' ? { ...m, prixHT: 49 } : m.code === 'M18' ? { ...m, prixHT: 29 } : m));
  const d = calculerDevisMission([{ code: 'M17' }], { maintenant: T0, catalogue: { modules, packs: PACKS_MISSION, version: '2026-12-b' } });
  assert.equal(d.total_jetons, 1190 + jetonsDepuisEur(49));
  assert.equal(d.lignes.find((l) => l.code === 'M17')!.tarif, 'plein');
});

test('migration À DÉCIDER : hors supabase/migrations tant que la grille n’est pas ouverte (db push ne l’applique pas)', FERME, () => {
  assert.ok(!readdirSync(racine + 'supabase/migrations').some((f) => f.includes('mc3')), 'aucune migration MC3 dans supabase/migrations');
});

test('migration de la grille 2026-12-b : bloc généré à l’octet, activation de 2026-12-b seule', () => {
  const sql = lire(MIGRATION_B);
  const debut = sql.indexOf(DEBUT_BLOC);
  const fin = sql.indexOf(FIN_BLOC);
  assert.ok(debut >= 0 && fin > debut);
  assert.equal(sql.slice(debut, fin + FIN_BLOC.length), catalogueEnSql(grilleB()));
  assert.ok(sql.includes(`values ('2026-12-b', '${empreinteCatalogue(grilleB())}', 0.1)`));
  assert.ok(sql.includes(`update public.billing_catalogue_versions set active = true where version_grille = '2026-12-b' and not active;`));
  // Une fois copiée dans supabase/migrations, le test existant « aucune autre migration ne réécrit la grille 2026-12-a » reste vert.
  assert.ok(!sql.includes(`'2026-12-a'`));
  // Décision n° 11 (14/12) : la comparaison ne vaut que tant que la grille active est a ou b (active : 2026-12-c, film 149 €).
  if ((VERSION_GRILLE as string) <= VERSION_GRILLE_B) assert.equal(lignesCatalogue(grilleB()).length, lignesCatalogue().length);
  const nu = sql.replace(/^\s*--.*$/gm, '');
  assert.ok(!/update\s+public\.credit_accounts/i.test(nu) && !/credit_transactions/i.test(nu) && !/agent_mission/i.test(nu), 'ni solde, ni transaction, ni mission touchés');
});

test('retour arrière : présent, réactive 2026-12-a, ne touche à aucun solde', () => {
  assert.ok(existsSync(racine + RETOUR_B));
  const r = lire(RETOUR_B);
  assert.ok(r.includes(`update public.billing_catalogue_versions set active = true where version_grille = '2026-12-a' and not active;`));
  const nu = r.replace(/^\s*--.*$/gm, '');
  assert.ok(!/update\s+public\.credit_accounts/i.test(nu) && !/credit_transactions/i.test(nu));
});

test('devis figés des scénarios SQL (mc3_devis/) : à jour (régénérés à l’identique)', () => {
  for (const [f, d] of Object.entries(devisMc3())) {
    assert.deepEqual(JSON.parse(lire(`supabase/scripts/mc3_devis/${f}`)), JSON.parse(JSON.stringify(d)), f);
  }
});
