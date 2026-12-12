// Cohérence du catalogue unique (lot MC-0) : catalogue.ts ⇄ migration (table billing_catalogue) ⇄ constantes
// encore dupliquées côté serveur (marge du chat, TARIFS de featureBilling.ts).
// Node : node --experimental-transform-types --no-warnings --test supabase/functions/_shared/billing/catalogue-table.test.ts
import { VERSION_GRILLE_B, grilleB } from './grille-2026-12-b.ts';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  ACTES_EUROS, ACTES_JETONS, JETON_VALEUR_EUR, MARGE_CHAT, MODULES_MISSION, PACKS_JETONS, PACKS_MISSION, USD_VERS_EUR,
  VERSION_GRILLE, empreinteCatalogue, jetonsDepuisEur, lignesCatalogue, sommeModulesPackHT,
} from './catalogue.ts';
import { DEBUT_BLOC, FIN_BLOC, catalogueEnSql } from './catalogue-sql.ts';
import { calculerDevisMission } from './mission.ts';
// TESTS-ROUGES-1 : fins de ligne Windows (CRLF, conversion de Git) neutralisées À LA LECTURE ; ce qui est vérifié ne change pas.
const sansCR = (s: string): string => s.replace(/\r\n/g, '\n');

const racine = fileURLToPath(new URL('../../../../', import.meta.url));
const lire = (chemin: string) => sansCR(readFileSync(racine + chemin, 'utf8'));
const MIGRATION = 'supabase/migrations/20261201120000_mc0_catalogue_facturation.sql';
const RETOUR = 'supabase/migrations_rollback/20261201120000_mc0_catalogue_facturation_rollback.sql';

// INTÉGRATION 14 : grille 2026-12-b ouverte (décision d’Albé du 07/12/2026). Sa migration est appliquée par l’éditeur
// SQL (hors supabase/migrations, comme les autres migrations à décider) ; la migration MC-0 garde la grille 2026-12-a figée.
// Grille 2026-12-c (11/12/2026, film à 149 € HT) : la migration active est celle de 2026-12-c ; 2026-12-b reste figée dans la sienne.
const MIGRATION_ACTIVE = 'supabase/migrations_a_decider/20261211150000_grille_2026_12_c_film_149.sql';

test('table : la migration contient le bloc généré à l’octet près (mêmes lignes, même empreinte)', () => {
  const sql = lire(MIGRATION_ACTIVE);
  const debut = sql.indexOf(DEBUT_BLOC);
  const fin = sql.indexOf(FIN_BLOC);
  assert.ok(debut >= 0 && fin > debut, 'marqueurs du bloc présents');
  assert.equal(sql.slice(debut, fin + FIN_BLOC.length), catalogueEnSql());
  assert.ok(sql.includes(`values ('${VERSION_GRILLE}', '${empreinteCatalogue()}', 0.1)`));
  assert.ok(sql.includes(`set active = true where version_grille = '${VERSION_GRILLE}'`), 'la version du fichier est celle activée');
  // MC-0 : la grille 2026-12-a publiée reste figée dans sa migration (bloc présent, version et empreinte d’origine).
  const mc0 = lire(MIGRATION);
  assert.ok(mc0.indexOf(DEBUT_BLOC) >= 0 && mc0.indexOf(FIN_BLOC) > mc0.indexOf(DEBUT_BLOC));
  assert.ok(mc0.includes(`values ('2026-12-a', '0a393c07', 0.1)`));
});

test('table : aucune autre migration ne réécrit la grille 2026-12-a (une version publiée est figée)', () => {
  const autres = readdirSync(racine + 'supabase/migrations').filter((f) => f.endsWith('.sql') && !MIGRATION.endsWith(f));
  for (const f of autres) {
    assert.ok(!lire('supabase/migrations/' + f).includes(`'${VERSION_GRILLE}'`), f);
  }
});

test('table : les devis figés des scénarios SQL portent l’empreinte et la version courantes', () => {
  // INTÉGRATION 14 : chaque devis figé est lié à SA grille. Ceux de MC-0 restent en 2026-12-a (0a393c07) ; leurs
  // lignes sont reproduites à l’identique par la grille active (aucun de leurs modules n’a changé).
  for (const f of ['devis_faisabilite.json', 'devis_m04.json']) {
    const d = JSON.parse(lire('supabase/scripts/mc0_devis/' + f));
    assert.equal(d.empreinte_catalogue, '0a393c07', f);
    assert.equal(d.version_grille, '2026-12-a', f);
    const recalcule = calculerDevisMission(
      d.lignes.filter((l: { origine: string }) => l.origine === 'coche').map((l: { code: string; quantite: number }) => ({ code: l.code, quantite: l.quantite })),
      { maintenant: Date.parse(d.cree_le), etats: f === 'devis_m04.json' ? { M01: { etat: 'deja_fait' } } : {} },
    );
    assert.deepEqual(recalcule, { ...d, version_grille: VERSION_GRILLE, empreinte_catalogue: empreinteCatalogue() }, `${f} : reproduit par calculerDevisMission`);
  }
  // Ceux de MISSION-CARTE-3 restent liés à la grille 2026-12-b (figée) ; leurs lignes sont reproduites à l’identique
  // par la grille active 2026-12-c (M17 et M18 n’ont pas changé).
  for (const f of ['devis_b_dossier_banque.json', 'devis_b_brochure.json']) {
    const d = JSON.parse(lire('supabase/scripts/mc3_devis/' + f));
    assert.equal(d.empreinte_catalogue, empreinteCatalogue(grilleB()), f);
    assert.equal(d.version_grille, VERSION_GRILLE_B, f);
    const recalcule = calculerDevisMission(
      d.lignes.filter((l: { origine: string }) => l.origine === 'coche').map((l: { code: string; quantite: number }) => ({ code: l.code, quantite: l.quantite })),
      { maintenant: Date.parse(d.cree_le) },
    );
    assert.deepEqual(recalcule, { ...d, version_grille: VERSION_GRILLE, empreinte_catalogue: empreinteCatalogue() }, `${f} : reproduit par calculerDevisMission`);
  }
});

test('table : retour arrière présent et symétrique', () => {
  assert.ok(existsSync(racine + RETOUR));
  const r = lire(RETOUR);
  for (const objet of ['billing_catalogue', 'billing_catalogue_versions', 'agent_mission_modules', 'mission_carte_enregistrer_devis',
    'mission_module_terminer', 'mission_carte_cloturer', 'agent_missions_carte_active_uidx', 'agent_mission_debits_forfait',
    'credit_packs_code_uidx', 'v_billing_catalogue', 'v_mission_carte_modules']) {
    assert.ok(r.includes(objet), `retour arrière : ${objet}`);
  }
  assert.ok(!/update\s+public\.credit_accounts/i.test(r) && !/credit_transactions/i.test(r.replace(/^--.*$/gm, '')), 'aucun solde touché');
});

test('migration : aucune écriture de solde ni de transaction de crédit', () => {
  const sql = lire(MIGRATION).replace(/^\s*--.*$/gm, '');
  assert.ok(!/update\s+public\.credit_accounts/i.test(sql));
  assert.ok(!/insert\s+into\s+public\.credit_transactions/i.test(sql));
});

test('catalogue : 1 jeton = 0,10 € ; prix en jetons = euros × 10 ; 63 lignes (51 + 9 abonnements + 3 paramètres, TARIFS-ADMIN)', () => {
  assert.equal(JETON_VALEUR_EUR, 0.1);
  const lignes = lignesCatalogue();
  assert.equal(lignes.length, 63);
  for (const l of lignes) {
    if (l.genre !== 'pack_jetons') assert.equal(l.prix_jetons, Math.round(l.prix_ht_eur * 10), l.code);
  }
  assert.equal(new Set(lignes.map((l) => `${l.genre}:${l.code}`)).size, lignes.length, 'codes uniques');
});

test('catalogue : prix validés par Albé (01/12/2026) et sommes des packs du document', () => {
  const prix = Object.fromEntries(MODULES_MISSION.map((m) => [m.code, m.prixHT]));
  assert.deepEqual(
    { M01: prix.M01, M03: prix.M03, M04: prix.M04, M05: prix.M05, M06: prix.M06, M13: prix.M13 },
    { M01: 9, M03: 19, M04: 5, M05: 29, M06: 49, M13: 39 },
  );
  assert.equal(prix.M02, 0, 'D-MC10 : lecture de plan incluse');
  // INTÉGRATION 14 : décision d’Albé du 07/12/2026 — M17 Dossier banque et M18 Brochure inclus (0 €).
  assert.deepEqual({ M17: prix.M17, M18: prix.M18 }, { M17: 0, M18: 0 });
  const packs = Object.fromEntries(PACKS_MISSION.map((p) => [p.code, [p.prixHT, sommeModulesPackHT(p)]]));
  assert.deepEqual(packs, { express: [29, 33], faisabilite: [119, 150], dossier_banque: [479, 456], commercialisation: [2129, 2278] });
  // Grille 2026-12-c (décision d’Albé du 11/12/2026) : film 60 s à 149 € HT, packs qui le contiennent ajustés.
  assert.equal(MODULES_MISSION.find((m) => m.code === 'M15')!.prixHT, 149);
  assert.deepEqual(
    Object.fromEntries(ACTES_EUROS.filter((a) => ['film_60s', 'film_sup', 'pack_lancement'].includes(a.code)).map((a) => [a.code, a.prixHT])),
    { film_60s: 149, pack_lancement: 2049, film_sup: 99 },
  );
  assert.equal(ACTES_EUROS.find((a) => a.code === 'rapport_faisabilite_parcelle')!.prixHT, 29, 'D-MC9');
  // Chaque pack ne contient que des modules connus, et est fermé pour ses dépendances obligatoires… sauf
  // Commercialisation, qui suppose la faisabilité déjà faite (M01, M03, M06 ajoutés sinon : testé dans mission.test.ts).
  for (const p of PACKS_MISSION.filter((x) => x.code !== 'commercialisation')) {
    const codes = new Set(p.modules.map((l) => l.code));
    for (const l of p.modules) {
      for (const d of MODULES_MISSION.find((m) => m.code === l.code)!.dependances) {
        if (d.sorte === 'obligatoire') assert.ok(codes.has(d.code), `${p.code} : ${l.code} demande ${d.code}`);
      }
    }
  }
});

test('packs de jetons : remise dégressive modérée (≤ 15 %), jamais au-dessus de la valeur nominale', () => {
  let precedent = Infinity;
  for (const p of PACKS_JETONS) {
    const nominal = p.jetons * JETON_VALEUR_EUR;
    assert.ok(p.prixHT <= nominal + 1e-9, p.code);
    assert.equal(Math.round((1 - p.prixHT / nominal) * 100), p.remisePct, p.code);
    assert.ok(p.remisePct <= 15, p.code);
    const parJeton = p.prixHT / p.jetons;
    assert.ok(parJeton <= precedent, `${p.code} : prix par jeton décroissant`);
    precedent = parJeton;
  }
  // Marge plancher du chat même au pack le plus remisé : 3 × 0,85 = 2,55 × le coût fournisseur.
  assert.ok(MARGE_CHAT * (1 - Math.max(...PACKS_JETONS.map((p) => p.remisePct)) / 100) >= 2.5);
  // Le pack Faisabilité (1 190 jetons) tient dans 1 000 + 200 jetons, pour 115 €.
  assert.ok(1000 + 200 >= jetonsDepuisEur(119));
});

test('serveur : constantes lues dans le catalogue unique, plus recopiées (marge ×3, USD→EUR, jeton) — intégration MPP 3', () => {
  // Règle changée à l'intégration MPP 3 (report demandé par MC-0 § 6.1) : avant, ce test exigeait des valeurs recopiées
  // ÉGALES au catalogue ; désormais il exige qu'elles soient IMPORTÉES du catalogue et qu'aucun nombre ne soit recopié.
  for (const f of ['supabase/functions/copilot-chat/index.ts', 'supabase/functions/agent-proactif-v1/logique.ts']) {
    const src = lire(f).replace(/^\s*\/\/.*$/gm, '');
    assert.match(src, /from '\.\.\/_shared\/billing\/catalogue\.ts'/, f);
    assert.match(src, /MARGIN = MARGE_CHAT(_CATALOGUE)?\b/, f);
    assert.match(src, /USD_TO_EUR = USD_VERS_EUR(_CATALOGUE)?\b/, f);
    assert.match(src, /JETON_VALUE_EUR = JETON_VALEUR_EUR(_CATALOGUE)?\b/, f);
    assert.doesNotMatch(src, /\b(MARGIN|USD_TO_EUR|JETON_VALUE_EUR)\s*=\s*\d/, `${f} : aucune valeur recopiée`);
  }
  assert.equal(MARGE_CHAT, 3);
  assert.equal(USD_VERS_EUR, 0.95);
  // Le front (pricingPolicy.ts) lit désormais la marge et le taux dans le catalogue.
  const politique = lire('src/lib/billing/pricingPolicy.ts');
  assert.match(politique, /export const MARGIN = MARGE_CHAT;/);
  assert.match(politique, /export const USD_TO_EUR = USD_VERS_EUR;/);
});

test('serveur : TARIFS de featureBilling.ts = actes en jetons du catalogue (CORRECTIFS-PROD : plus d\'écart)', () => {
  // Règle changée par CORRECTIFS-PROD (I-9 corrigé) : featureBilling.ts réexporte les tarifs du module pur
  // tarifsFonctionnalites.ts, qui les lit dans le catalogue ; aucun montant recopié ; plus de facade_ia ni de rehab_*.
  const src = lire('supabase/functions/_shared/billing/featureBilling.ts');
  assert.match(src, /export \{ TARIFS, tarifFacade, type QualiteFacade \} from '\.\/tarifsFonctionnalites\.ts';/);
  assert.doesNotMatch(src, /export const TARIFS/);
  const pur = lire('supabase/functions/_shared/billing/tarifsFonctionnalites.ts');
  // TARIFS-ADMIN (11/12/2026) : accesseurs (lecture vivante du catalogue, prix modifiables depuis l'administration).
  const bloc = pur.slice(pur.indexOf('export const TARIFS'), pur.indexOf('\n};', pur.indexOf('export const TARIFS')));
  const lignes = [...bloc.matchAll(/^\s*get (\w+)\(\): number \{ return ([^;]+); \},/gm)].map((m) => [m[1], m[2].trim()]);
  assert.deepEqual(lignes.map(([k]) => k).sort(), ['export_rapport_ia', 'facade_high', 'facade_low', 'facade_medium', 'refresh_veille', 'rendu_ia']);
  for (const [k, v] of lignes) assert.equal(v, `ACTES_JETONS.${k}`, `${k} lu dans le catalogue, pas recopié`);
  for (const [k] of lignes) assert.ok(Number.isInteger((ACTES_JETONS as Record<string, number>)[k]), `${k} existe au catalogue`);
});
