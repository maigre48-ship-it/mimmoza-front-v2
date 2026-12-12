// OFFRE-GRILLE-1 — grille candidate 2026-12-d (INACTIVE) : packs « Dossier complet », pack Dossier banque corrigé,
// deux options de prix pour M07, paiement direct au-delà de 500 €. La grille active (2026-12-b) ne bouge pas.
//   node --experimental-transform-types --no-warnings --test supabase/functions/_shared/billing/grille-2026-12-d.test.ts
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  CODES_MODULES, GRILLE_2026_12_D_ACTIVE, MODULES_MISSION, PACKS_MISSION, SEUIL_PAIEMENT_DIRECT_EUR, VERSION_GRILLE,
  empreinteCatalogue, fnv1a, jetonsDepuisEur, jsonCanonique, sommeModulesPackHT,
  type GrilleMission,
} from './catalogue.ts';
import { DEBUT_BLOC, FIN_BLOC, catalogueEnSql } from './catalogue-sql.ts';
import { grilleB } from './grille-2026-12-b.ts';
import {
  CODES_PACKS_MISSION_D, INCLUS_DANS_M07_OPTION_B, LIBELLE_M07_DOSSIER_PROJET, OPTION_M07_D, PRIX_D,
  SEUIL_PAIEMENT_DIRECT_OBLIGATOIRE_EUR, VERSION_GRILLE_D, grilleD, modePaiementD, type OptionM07,
} from './grille-2026-12-d.ts';
import { calculerDevisMission, type ChoixModule } from './mission.ts';
// TESTS-ROUGES-1 : fins de ligne Windows (CRLF, conversion de Git) neutralisées À LA LECTURE ; ce qui est vérifié ne change pas.
const sansCR = (s: string): string => s.replace(/\r\n/g, '\n');

const racine = fileURLToPath(new URL('../../../../', import.meta.url));
const lire = (c: string) => sansCR(readFileSync(racine + c, 'utf8'));
const MIGRATION_B = 'supabase/migrations_a_decider/20261207120000_mc3_grille_2026_12_b.sql';
const MIGRATION_C = 'supabase/migrations_a_decider/20261211150000_grille_2026_12_c_film_149.sql';
const MIGRATION_D = 'supabase/migrations_a_decider/20261210120000_offre_grille_2026_12_d.sql';
const RETOUR_D = 'supabase/migrations_a_decider/20261210120000_offre_grille_2026_12_d_rollback.sql';
const OPTIONS: readonly OptionM07[] = ['A', 'B'];
const T = Date.UTC(2026, 11, 10, 12);

/** Variante où tout est « disponible » : pour tester le choix des packs sans ouvrir les modules (comme mission.test.ts). */
const toutDisponible = (g: GrilleMission) => ({
  version: g.version,
  modules: g.modules.map((m) => ({ ...m, statutOffre: 'disponible' as const })),
  packs: g.packs.map((p) => ({ ...p, statutOffre: 'disponible' as const })),
});
/** Les modules d'un pack, plus les modules à 0 € (M17, M18) qu'un « dossier complet » contient aussi. */
const selectionDuPack = (codes: readonly { code: string; quantite: number }[], avecInclus: boolean): ChoixModule[] => [
  ...codes.map((l) => ({ code: l.code, quantite: l.quantite })),
  ...(avecInclus ? [{ code: 'M17' }, { code: 'M18' }] : []),
];

// ── Grille active : INCHANGÉE ────────────────────────────────────────────────

// DÉCISION ALBÉ 11/12 : film 149 € (PARCOURS-INTEGRATION-7) — la grille active est désormais la grille de PRODUCTION
// 2026-12-c (main, film 149 €, appliquée le 11/12) et non plus 2026-12-b : ce contrôle vérifie qu'elle est inchangée.
test('grille active INCHANGÉE : 2026-12-d inactive ; grille de production 2026-12-c (film 149 €) à l’identique (empreinte, SQL)', () => {
  assert.equal(GRILLE_2026_12_D_ACTIVE, false);
  assert.equal(VERSION_GRILLE, '2026-12-c');
  assert.equal(empreinteCatalogue(), 'a52c885a', 'empreinte de la grille de production 2026-12-c');
  assert.ok(lire(MIGRATION_B).includes(`values ('2026-12-b', '99a1fa79', 0.1)`), 'migration 2026-12-b inchangée');
  const sqlC = lire(MIGRATION_C);
  assert.ok(sqlC.includes(`values ('2026-12-c', 'a52c885a', 0.1)`), 'même empreinte que la migration 2026-12-c appliquée');
  assert.equal(catalogueEnSql(), sqlC.slice(sqlC.indexOf(DEBUT_BLOC), sqlC.indexOf(FIN_BLOC) + FIN_BLOC.length));
  assert.deepEqual(PACKS_MISSION.map((p) => [p.code, p.prixHT, p.statutOffre]), [
    ['express', 29, 'disponible'], ['faisabilite', 119, 'disponible'], ['dossier_banque', 479, 'bientot'], ['commercialisation', 2129, 'bientot'],
  ]);
  assert.deepEqual(MODULES_MISSION.filter((m) => m.statutOffre === 'disponible').map((m) => m.code), ['M01', 'M03', 'M04', 'M05', 'M06', 'M13', 'M17', 'M18']);
});

test('devis existants IDENTIQUES : 26 devis (21 modules seuls + packs + vues/film), grille active et « tout disponible »', () => {
  // Batterie et empreintes figées sur parcours-integration-3 (d1affe6c), AVANT toute modification d'OFFRE-GRILLE-1.
  const sels: ChoixModule[][] = [
    ...CODES_MODULES.map((c) => [{ code: c }]),
    ['M01', 'M03', 'M04'].map((code) => ({ code })),
    ['M01', 'M03', 'M04', 'M05', 'M06', 'M13'].map((code) => ({ code })),
    ['M01', 'M03', 'M04', 'M05', 'M06', 'M13', 'M17', 'M18'].map((code) => ({ code })),
    [{ code: 'M14', quantite: 5 }],
    [{ code: 'M14', quantite: 7 }, { code: 'M15' }],
  ];
  const tout = { modules: MODULES_MISSION.map((m) => ({ ...m, statutOffre: 'disponible' as const })), packs: PACKS_MISSION.map((p) => ({ ...p, statutOffre: 'disponible' as const })) };
  const d1 = sels.map((s) => calculerDevisMission(s, { maintenant: T }));
  const d2 = sels.map((s) => calculerDevisMission(s, { maintenant: T, catalogue: tout }));
  assert.equal(sels.length, 26);
  // DÉCISION ALBÉ 11/12 : film 149 € — batterie mesurée sur main (b82db0de, production) : 0bc140c9 / 346d7a87 ; la branche
  // donne les mêmes (avant, sur 2026-12-b : 1e17fc2f / 056b8fd4).
  assert.equal(fnv1a(jsonCanonique(d1)), '0bc140c9');
  assert.equal(fnv1a(jsonCanonique(d2)), '346d7a87');
});

// ── Grille candidate 2026-12-d ───────────────────────────────────────────────
// DÉCISION ALBÉ 11/12 : film 149 € — 2026-12-d (remplacée par 2026-12-h, jamais appliquée) reste mesurée sur SA base,
// 2026-12-b FIGÉE (actes de 2026-12-b, sans abonnements ni paramètres) : mêmes contrôles, empreintes et bloc SQL qu'avant.
const BASE = grilleB();
const grilleDB = (o: OptionM07): GrilleMission => ({ ...grilleD(BASE, o), actes: BASE.actes, abonnements: [], parametres: [] });

test('2026-12-d option A : seuls les packs changent (Dossier banque corrigé + 4 packs) ; aucun module, aucun statut', () => {
  const g = grilleDB('A');
  assert.equal(OPTION_M07_D, 'A');
  assert.equal(g.version, VERSION_GRILLE_D);
  assert.deepStrictEqual(g.modules, [...BASE.modules]);
  g.modules.forEach((m, i) => assert.equal(m, BASE.modules[i], `${m.code} : même objet`));
  for (const code of ['express', 'faisabilite', 'commercialisation']) {
    assert.equal(g.packs.find((p) => p.code === code), BASE.packs.find((p) => p.code === code), `${code} : même objet`);
  }
  const db = g.packs.find((p) => p.code === 'dossier_banque')!;
  const dbA = BASE.packs.find((p) => p.code === 'dossier_banque')!;
  assert.deepEqual({ ...db, modules: dbA.modules, prixHT: dbA.prixHT }, dbA, 'Dossier banque : seuls composition et prix changent');
  assert.deepEqual(db.modules, dbA.modules.filter((l) => l.code !== 'M17'), 'M17 (inclus, 0 €) retiré, rien d’autre');
  assert.equal(db.statutOffre, 'bientot');
  assert.deepEqual(g.packs.map((p) => [p.code, p.prixHT, jetonsDepuisEur(p.prixHT), p.statutOffre]), [
    ['express', 29, 290, 'disponible'], ['faisabilite', 119, 1190, 'disponible'], ['dossier_banque', 359, 3590, 'bientot'],
    ['commercialisation', 3390, 33900, 'bientot'], ['dossier_etude', 790, 7900, 'bientot'], ['dossier_complet', 2290, 22900, 'bientot'],
    ['dossier_complet_lancement', 3690, 36900, 'bientot'], ['dossier_projet', 390, 3900, 'bientot'],
  ]);
  const calculs = ['M01', 'M03', 'M04', 'M05', 'M06', 'M07', 'M08', 'M09', 'M10', 'M11', 'M12a', 'M12b', 'M13', 'M13b'];
  const compo = (code: string) => g.packs.find((p) => p.code === code)!.modules.map((l) => (l.quantite > 1 ? `${l.code}x${l.quantite}` : l.code));
  assert.deepEqual(compo('dossier_etude'), [...calculs, 'M14']);
  assert.deepEqual(compo('dossier_complet'), [...calculs, 'M14x5', 'M15']);
  assert.deepEqual(compo('dossier_complet_lancement'), [...calculs, 'M14x5', 'M15', 'M16']);
  assert.deepEqual(compo('dossier_projet'), ['M07', 'M08', 'M09', 'M12b']);
  assert.equal(empreinteCatalogue(g), 'abdc6cd8');
});

test('2026-12-d option B : M07 forfait « Dossier projet » 390 €, M08 / M09 / M12b inclus ; rien d’autre ; pas de pack dossier_projet', () => {
  const g = grilleDB('B');
  const changes = g.modules.filter((m, i) => JSON.stringify(m) !== JSON.stringify(BASE.modules[i])).map((m) => m.code);
  assert.deepEqual(changes, ['M07', 'M08', 'M09', 'M12b']);
  const m07 = g.modules.find((m) => m.code === 'M07')!;
  const a07 = BASE.modules.find((m) => m.code === 'M07')!;
  assert.deepEqual({ ...m07, prixHT: a07.prixHT, libelle: a07.libelle, mentionProfessionnel: a07.mentionProfessionnel }, a07);
  assert.equal(m07.prixHT, 390);
  assert.equal(m07.libelle, LIBELLE_M07_DOSSIER_PROJET);
  for (const c of INCLUS_DANS_M07_OPTION_B) {
    const m = g.modules.find((x) => x.code === c)!;
    assert.deepEqual({ ...m, prixHT: BASE.modules.find((x) => x.code === c)!.prixHT }, BASE.modules.find((x) => x.code === c));
    assert.equal(m.prixHT, 0);
  }
  for (const [i, m] of g.modules.entries()) assert.equal(m.statutOffre, BASE.modules[i].statutOffre, `${m.code} : statut inchangé`);
  assert.deepEqual(g.packs.map((p) => [p.code, p.prixHT]), [
    ['express', 29], ['faisabilite', 119], ['dossier_banque', 629], ['commercialisation', 3390],
    ['dossier_etude', 699], ['dossier_complet', 2290], ['dossier_complet_lancement', 3690],
  ]);
  assert.equal(empreinteCatalogue(g), 'd95543a0');
});

test('chaque pack est MOINS CHER que la somme de ses modules, sans module inclus (0 €), dans les deux options', () => {
  for (const o of OPTIONS) {
    const g = grilleDB(o);
    for (const p of g.packs) {
      assert.ok(p.prixHT < sommeModulesPackHT(p, g.modules), `${o} ${p.code} : ${p.prixHT} € ≥ ${sommeModulesPackHT(p, g.modules)} €`);
      if (p.code === 'commercialisation') continue; // non touché : contient M18 (0 €), décision D-OG-6
      for (const l of p.modules) assert.ok(g.modules.find((m) => m.code === l.code)!.prixHT > 0, `${o} ${p.code} : ${l.code} inclus`);
    }
  }
  // Sommes attendues (option A) : 1 001 / 2 932 / 4 422 / 456 / 496 €.
  const gA = grilleDB('A');
  const somme = (c: string) => sommeModulesPackHT(gA.packs.find((p) => p.code === c)!, gA.modules);
  assert.deepEqual(['dossier_etude', 'dossier_complet', 'dossier_complet_lancement', 'dossier_banque', 'dossier_projet'].map(somme), [1001, 2932, 4422, 456, 496]);
});

test('le devis CHOISIT bien chaque pack quand sa composition est commandée (tout ouvert), dans les deux options', () => {
  for (const o of OPTIONS) {
    const g = grilleDB(o);
    const cat = toutDisponible(g);
    for (const p of g.packs) {
      if (p.code === 'commercialisation') continue; // contient M18 inclus : ne peut pas s'appliquer (D-OG-6)
      const dossier = p.code.startsWith('dossier_complet') || p.code === 'dossier_etude';
      const d = calculerDevisMission(selectionDuPack(p.modules, dossier), { maintenant: T, catalogue: cat });
      assert.deepEqual(d.erreurs, [], `${o} ${p.code}`);
      assert.deepEqual(d.packs_appliques.map((x) => x.code), [p.code], `${o} ${p.code} : pack choisi`);
      const horsPack = d.lignes.filter((l) => l.pack == null).reduce((s, l) => s + l.prix_jetons, 0);
      assert.equal(d.total_jetons, jetonsDepuisEur(p.prixHT) + horsPack, `${o} ${p.code} : total`);
      assert.equal(d.version_grille, VERSION_GRILLE_D);
    }
  }
  // Le « dossier complet » commandé : exactement le prix du pack (M17 / M18 inclus, aucun module hors pack payant).
  const cat = toutDisponible(grilleDB('A'));
  const calculs = ['M01', 'M03', 'M04', 'M05', 'M06', 'M07', 'M08', 'M09', 'M10', 'M11', 'M12a', 'M12b', 'M13', 'M13b', 'M17', 'M18'].map((code) => ({ code }));
  const p2 = calculerDevisMission([...calculs, { code: 'M14', quantite: 5 }, { code: 'M15' }], { maintenant: T, catalogue: cat });
  assert.equal(p2.total_jetons, 22900);
  assert.equal(p2.total_eur, 2290);
  assert.equal(p2.somme_modules_jetons, 29320);
  assert.equal(calculerDevisMission([...calculs, { code: 'M14' }], { maintenant: T, catalogue: cat }).total_jetons, 7900);
  assert.equal(calculerDevisMission([...calculs, { code: 'M14', quantite: 5 }, { code: 'M15' }, { code: 'M16' }], { maintenant: T, catalogue: cat }).total_jetons, 36900);
});

test('grille candidate FERMÉE telle quelle : les nouveaux packs ne s’appliquent pas (modules « bientôt »)', () => {
  const g = grilleDB('A');
  const d = calculerDevisMission([{ code: 'M14', quantite: 5 }, { code: 'M15' }], { maintenant: T, catalogue: { ...g } });
  assert.deepEqual(d.packs_appliques, []);
  assert.equal(d.total_jetons, 0);
  // Ce qui est ouvert aujourd'hui garde son prix : Faisabilité + M17 + M18 = 1 190 jetons.
  const f = calculerDevisMission(['M01', 'M03', 'M04', 'M05', 'M06', 'M13', 'M17', 'M18'].map((code) => ({ code })), { maintenant: T, catalogue: { ...g } });
  assert.deepEqual(f.packs_appliques.map((p) => p.code), ['faisabilite']);
  assert.equal(f.total_jetons, 1190);
});

test('idempotence : 2026-12-d appliquée à elle-même ne change rien (vrai aussi après activation)', () => {
  for (const o of OPTIONS) {
    const g = grilleD(BASE, o);
    assert.deepStrictEqual(grilleD(g, o), g);
  }
  assert.deepEqual([...CODES_PACKS_MISSION_D], ['dossier_etude', 'dossier_complet', 'dossier_complet_lancement', 'dossier_projet']);
  assert.equal(PRIX_D.A.dossier_complet * 10, 22900);
});

test('paiement direct OBLIGATOIRE au-delà de 500 € : même seuil que le catalogue, même borne que le devis', () => {
  assert.equal(SEUIL_PAIEMENT_DIRECT_OBLIGATOIRE_EUR, SEUIL_PAIEMENT_DIRECT_EUR);
  assert.equal(modePaiementD(29), 'jetons');
  assert.equal(modePaiementD(500), 'jetons');
  assert.equal(modePaiementD(500.1), 'paiement_direct');
  assert.equal(modePaiementD(2290), 'paiement_direct');
  const cat = toutDisponible(grilleDB('A'));
  for (const sel of [[{ code: 'M15' }], [{ code: 'M13' }], [{ code: 'M17' }], [{ code: 'M14', quantite: 5 }]] as ChoixModule[][]) {
    const d = calculerDevisMission(sel, { maintenant: T, catalogue: cat });
    assert.equal(modePaiementD(d.total_eur) === 'paiement_direct', d.paiement_direct_conseille, JSON.stringify(sel));
  }
});

test('migration 2026-12-d (à décider, NON appliquée) : bloc généré à l’octet près, retour arrière présent', () => {
  const sql = lire(MIGRATION_D);
  const debut = sql.indexOf(DEBUT_BLOC);
  const fin = sql.indexOf(FIN_BLOC);
  assert.ok(debut >= 0 && fin > debut);
  assert.equal(sql.slice(debut, fin + FIN_BLOC.length), catalogueEnSql(grilleDB('A')));
  assert.ok(sql.includes(`values ('2026-12-d', 'abdc6cd8', 0.1)`));
  assert.ok(sql.includes(`set active = true where version_grille = '2026-12-d'`));
  assert.ok(!existsSync(racine + 'supabase/migrations/20261210120000_offre_grille_2026_12_d.sql'), 'hors supabase/migrations');
  const r = lire(RETOUR_D);
  assert.ok(r.includes(`set active = true where version_grille = '2026-12-b'`));
  assert.ok(!/update\s+public\.credit_accounts/i.test(r) && !/credit_transactions/i.test(r.replace(/^--.*$/gm, '')), 'aucun solde touché');
});

