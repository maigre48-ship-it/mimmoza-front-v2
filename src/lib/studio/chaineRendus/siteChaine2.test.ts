// npm test   (ou : node --import ./scripts/crochets-tests.mjs --test src/lib/studio/chaineRendus/siteChaine2.test.ts)
// SITE-CHAINE-2 (04/12/2026) — plan de visite validé joint aux visites 360° (côté site) et migration PRÉPARÉE des options
// de la chaîne (texte vérifié sans base). Règles et textes du plan validé : ceux du Studio (c2-visite-3,
// src/core/visite360/planValideTransport.ts), recopiés à la lettre.
// Plan de visite d'essai : document SYNTHÉTIQUE (forme du format v1), aucune donnée d'un vrai projet.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import {
  FORMAT_PLAN_VISITE, OPTION_PLAN_VISITE, POINTS_MAX_PLAN_VISITE, TAILLE_MAX_PLAN_VISITE, controleVersionPlanVisite, lirePlanVisitePourTravail,
  planVisitePourTravail, tailleTexteJsonb,
} from './planVisiteTravail.ts';
import { CHAINE_RENDUS_OPTIONS_ACTIVES, CLES_CHAINE, optionsChaineRendu, sansOptionsChaine } from './optionsChaine.ts';
import { optionsDuTravailChaine } from './travailChaine.ts';
import { FORMAT_VERSION_PLANS } from './versionRendus.ts';
import { FORMAT_SEQUENCE } from '../film/sequenceUnreal.ts';

const A = 'pd1-0123456789ab';
const B = 'pd1-ba9876543210';
const copie = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
const point = (id: string, piece: string, fonction: string, x: number) => ({
  id, titre: `Point ${id}`, piece, fonction, niveau: 1, cap_initial: 90, position: [x, 2.5], solM: 3.1,
});
/** Plan validé SYNTHÉTIQUE (format v1 du Studio). */
const PLAN = {
  format: 'mimmozia.plan-visite-valide', version: 1, versionProjet: A, empreinte: 'essai-empreinte', logement: 'lgt-essai',
  depart: 'chambre-1', retires: ['cuisine-1'], ajouts: [], meubles: 'amenagement', meublesNombre: 12, repere: 'site-plan',
  points: [point('sejour-1', 'piece:sejour', 'sejour', 1), point('chambre-1', 'piece:chambre', 'chambre', 4), { ...point('degagement-1', 'piece:degagement', 'degagement', 6), circulation: true }],
};

test('1. lecture sans confiance : document nettoyé, refus motivés (mêmes raisons que le Studio)', () => {
  const ok = lirePlanVisitePourTravail({ ...copie(PLAN), inconnu: 'x', points: PLAN.points.map((p) => ({ ...p, secret: 1 })) });
  assert.ok(ok.ok);
  if (!ok.ok) return;
  assert.equal(ok.plan.points.length, 3);
  assert.equal('inconnu' in ok.plan, false);
  assert.equal('secret' in ok.plan.points[0], false);
  assert.equal(ok.plan.points[2].circulation, true);
  assert.equal(ok.plan.depart, 'chambre-1');
  const raison = (brut: unknown): string => { const r = lirePlanVisitePourTravail(brut); assert.equal(r.ok, false); return r.ok ? '' : r.raison; };
  assert.equal(raison(null), 'Plan de visite transmis refusé : document illisible.');
  assert.equal(raison({ ...copie(PLAN), version: 2 }), 'Plan de visite transmis refusé : format « mimmozia.plan-visite-valide » v2 inconnu.');
  assert.equal(raison({ ...copie(PLAN), repere: 'dessin' }), 'Plan de visite transmis refusé : repère inconnu.');
  assert.equal(raison({ ...copie(PLAN), points: [] }), 'Plan de visite transmis refusé : aucun point de vue.');
  const trop = Array.from({ length: POINTS_MAX_PLAN_VISITE + 1 }, (_, i) => point(`p-${i}`, 'piece:sejour', 'sejour', i / 10));
  assert.equal(raison({ ...copie(PLAN), depart: null, points: trop }), 'Plan de visite transmis refusé : 61 points (au plus 60).');
  assert.equal(raison({ ...copie(PLAN), points: [{ ...point('Sejour', 'piece:sejour', 'sejour', 1) }] }), 'Plan de visite transmis refusé : point 1 : identifiant invalide.');
  assert.equal(raison({ ...copie(PLAN), points: [point('a', 'p:a', 'sejour', 1), point('a', 'p:a', 'sejour', 2)] }), 'Plan de visite transmis refusé : point a en double.');
  assert.equal(raison({ ...copie(PLAN), points: [{ ...point('a', 'p:a', 'sejour', 1), position: [1e6, 0] }] }), 'Plan de visite transmis refusé : point a : position invalide.');
  assert.equal(raison({ ...copie(PLAN), points: [{ ...point('a', 'p:a', 'sejour', 1), niveau: 1.5 }] }), 'Plan de visite transmis refusé : point a : niveau invalide.');
  assert.equal(raison({ ...copie(PLAN), depart: 'cuisine-1' }), 'Plan de visite transmis refusé : départ absent des points.');
  assert.equal(raison({ ...copie(PLAN), retires: [3] }), 'Plan de visite transmis refusé : réglages illisibles.');
  assert.equal(raison({ ...copie(PLAN), versionProjet: 'v3 du 12/11' }), 'Plan de visite transmis refusé : version du projet illisible.');
});

test('2. version du plan : règle CHAINE-1, textes identiques au Studio', () => {
  assert.deepEqual(controleVersionPlanVisite({ versionProjet: A }, A, A), { bloquant: false, avertissements: [], message: null });
  assert.equal(controleVersionPlanVisite({ versionProjet: A }, B, null).message,
    `Le plan de visite validé a été calculé sur la version ${A} du projet, la maquette à rendre est en version ${B} : refaites le plan de visite sur le projet actuel avant de lancer les panoramas.`);
  assert.equal(controleVersionPlanVisite({ versionProjet: A }, null, B).message,
    `Le plan de visite validé a été calculé sur la version ${A} du projet, les plans d’architecte sont en version ${B} : refaites le plan de visite sur le projet actuel avant de lancer les panoramas.`);
  assert.deepEqual(controleVersionPlanVisite({ versionProjet: null }, A, A).avertissements, ['Plan de visite validé sans version du projet : version non vérifiée.']);
  assert.deepEqual(controleVersionPlanVisite({ versionProjet: A }, null, null).avertissements, ['Version du plan de visite non vérifiée : ni la maquette ni les plans n’ont de version lisible.']);
});

test('3. taille : texte jsonb compté comme la base, document trop volumineux refusé avant envoi', () => {
  assert.equal(tailleTexteJsonb({ a: 1, b: [1, 2], c: 'é' }), '{"a": 1, "b": [1, 2], "c": "é"}'.length + 1);
  assert.equal(tailleTexteJsonb({ a: Number.NaN }), Number.POSITIVE_INFINITY);
  assert.equal(TAILLE_MAX_PLAN_VISITE, 65536);
  const lourd = { ...copie(PLAN), retires: Array.from({ length: 700 }, (_, i) => `piece-${String(i).padStart(4, '0')}-${'x'.repeat(90)}`) };
  const r = lirePlanVisitePourTravail(lourd);
  assert.equal(r.ok, false);
  assert.match(r.ok ? '' : r.raison, /^Plan de visite transmis refusé : document trop volumineux \(\d+ Kio, au plus 64 Kio\)\.$/);
  // 60 points aux libellés les plus longs permis : sous la borne.
  const long = Array.from({ length: 60 }, (_, i) => ({ ...point(`p-${i}`, `piece:${'a'.repeat(110)}`, 'sejour', i), titre: 't'.repeat(200) }));
  assert.ok(lirePlanVisitePourTravail({ ...copie(PLAN), depart: null, points: long }).ok);
});

test('4. options d’un travail : visite 360° seulement, version contrôlée avant création, valeur illisible jamais envoyée', () => {
  const v = optionsChaineRendu({ type: 'visite360', versionPlans: A, planVisite: copie(PLAN) });
  assert.ok(v.ok);
  if (!v.ok) return;
  assert.equal(v.cles.version_plans, A);
  assert.equal((v.cles.plan_visite as { format: string }).format, 'mimmozia.plan-visite-valide');
  assert.deepEqual(v.notes, []);
  for (const type of ['film', 'image']) {
    const f = optionsChaineRendu({ type, versionPlans: A, planVisite: copie(PLAN) });
    assert.ok(f.ok && !('plan_visite' in f.cles));
    assert.deepEqual(f.ok ? f.notes : [], ['Plan de visite ignoré : il ne sert qu’à la visite 360°.']);
  }
  const p = optionsChaineRendu({ type: 'visite360', versionPlans: B, planVisite: copie(PLAN) });
  assert.equal(p.ok, false);
  assert.equal(p.ok ? '' : p.message, `Le plan de visite validé a été calculé sur la version ${A} du projet, les plans d’architecte sont en version ${B} : refaites le plan de visite sur le projet actuel avant de lancer les panoramas.`);
  const s = optionsChaineRendu({ type: 'visite360', versionPlans: null, planVisite: { ...copie(PLAN), versionProjet: null } });
  assert.ok(s.ok && s.cles.plan_visite);
  assert.ok(s.ok && s.notes.includes('Plan de visite validé sans version du projet : version non vérifiée.'));
  const i = optionsChaineRendu({ type: 'visite360', versionPlans: A, planVisite: { ...copie(PLAN), repere: 'dessin' } });
  assert.ok(i.ok && !('plan_visite' in i.cles));
  assert.deepEqual(i.ok ? i.notes : [], ['Plan de visite transmis refusé : repère inconnu. La visite calculera ses points de vue elle-même.']);
  assert.ok(optionsChaineRendu({ type: 'visite360', versionPlans: A }).ok);
});

test('5. création : interrupteur éteint = options inchangées ; allumé = plan joint, repli sans aucune clé de la chaîne', () => {
  assert.equal(CHAINE_RENDUS_OPTIONS_ACTIVES, false, 'la base refuse ces clés tant que la migration C2 n’est pas appliquée');
  assert.ok(CLES_CHAINE.includes(OPTION_PLAN_VISITE));
  const options = { ambiance: 'jour', qualite: 'finale' };
  const eteint = optionsDuTravailChaine('visite360', 'conv-c2', options, { planVisite: copie(PLAN), versionPlans: A });
  assert.ok(eteint.ok && eteint.options === options && eteint.repli === null);
  const allume = optionsDuTravailChaine('visite360', 'conv-c2', options, { planVisite: copie(PLAN), versionPlans: A }, true);
  assert.ok(allume.ok);
  if (!allume.ok) return;
  assert.deepEqual(Object.keys(allume.options).sort(), ['ambiance', 'plan_visite', 'qualite', 'version_plans']);
  assert.deepEqual(allume.repli, options);
  assert.deepEqual(sansOptionsChaine(allume.options), options);
  assert.deepEqual(options, { ambiance: 'jour', qualite: 'finale' });
  const refus = optionsDuTravailChaine('visite360', 'conv-c2', options, { planVisite: copie(PLAN), versionPlans: B }, true);
  assert.equal(refus.ok, false);
  const film = optionsDuTravailChaine('film', 'conv-c2', options, { planVisite: copie(PLAN), versionPlans: A }, true);
  assert.ok(film.ok && !('plan_visite' in film.options));
});

const MIGRATIONS = new URL('../../../../supabase/migrations/', import.meta.url);
const ROLLBACK = new URL('../../../../supabase/migrations_rollback/', import.meta.url);
const NOUVELLE = '20261204120000_c2_options_chaine_rendus';
const fonction = (sql: string): string => sql.slice(sql.indexOf('CREATE OR REPLACE FUNCTION public._studio_job_options_valides'));
const lignes = (sql: string): string[] => sql.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('--'));

test('6. migration PRÉPARÉE (texte, sans base) : dernière version recopiée, ajouts seulement, retour arrière hors migrations', () => {
  const vis82 = readFileSync(new URL('20261128200000_vis82_rendu_soleil_image.sql', MIGRATIONS), 'utf8');
  const sql = readFileSync(new URL(`${NOUVELLE}.sql`, MIGRATIONS), 'utf8');
  // La plus récente de toutes les migrations qui recréent la fonction (aucune autre ne passe après elle).
  const recreent = readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql') && readFileSync(new URL(f, MIGRATIONS), 'utf8').includes('FUNCTION public._studio_job_options_valides')).sort();
  assert.equal(recreent.at(-1), `${NOUVELLE}.sql`);
  assert.equal(recreent.at(-2), '20261128200000_vis82_rendu_soleil_image.sql');
  assert.match(sql, /PRÉPARÉE, NON APPLIQUÉE/);
  // Tout le corps VIS-82 est conservé : chaque ligne y figure, sauf les trois listes de clés, prolongées (préfixe gardé).
  const nouv = lignes(fonction(sql));
  for (const l of lignes(fonction(vis82))) {
    const liste = l.endsWith(")), true)") && l.includes('bool_and(k in (');
    assert.ok(liste ? nouv.some((n) => n.startsWith(l.slice(0, -")), true)".length))) : nouv.includes(l), `ligne VIS-82 perdue : ${l}`);
  }
  assert.equal(lignes(fonction(sql)).length - lignes(fonction(vis82)).length, 20);
  const corps = fonction(sql);
  for (const k of ['version_plans', 'version_maquette']) {
    assert.ok(corps.includes(`(jsonb_typeof(p_options->'${k}') = 'string' and p_options->>'${k}' ~ '${FORMAT_VERSION_PLANS.source}')`), k);
  }
  // Clés permises par type : film + séquence, visite + plan, image : versions seules.
  const listes = [...corps.matchAll(/bool_and\(k in \(([^)]*)\)\)/g)].map((m) => m[1].replace(/\s+/g, ' '));
  assert.equal(listes.length, 3);
  assert.match(listes[0], /'scenario', 'version_plans', 'version_maquette', 'sequence_film'$/);
  assert.match(listes[1], /'nuit', 'version_plans', 'version_maquette', 'plan_visite'$/);
  assert.match(listes[2], /'soleil', 'version_plans', 'version_maquette'$/);
  assert.ok(!listes[2].includes('sequence_film') && !listes[2].includes('plan_visite') && !listes[1].includes('sequence_film'));
  // Formats écrits comme les produisent le site (FORMAT_SEQUENCE) et le Studio (« mimmozia.plan-visite-valide »).
  assert.equal(FORMAT_SEQUENCE, 'mimmoza.sequence-film');
  assert.ok(corps.includes(`p_options->'sequence_film'->>'format' = '${FORMAT_SEQUENCE}'`) && corps.includes("p_options->'sequence_film'->>'version' = '1'"));
  assert.ok(corps.includes("octet_length((p_options->'sequence_film')::text) <= 262144"));
  assert.ok(corps.includes(`p_options->'plan_visite'->>'format' = '${FORMAT_PLAN_VISITE}'`) && corps.includes("p_options->'plan_visite'->>'version' = '1'"));
  assert.ok(corps.includes(`octet_length((p_options->'plan_visite')::text) <= ${TAILLE_MAX_PLAN_VISITE}`));
  assert.doesNotMatch(sql.replace(/--[^\n]*/g, ''), /create function|drop function|config\.toml/i);
  // Retour arrière : rangé HORS de supabase/migrations, il remet exactement la fonction VIS-82.
  assert.ok(existsSync(new URL(`${NOUVELLE}_rollback.sql`, ROLLBACK)));
  assert.equal(fonction(readFileSync(new URL(`${NOUVELLE}_rollback.sql`, ROLLBACK), 'utf8')), fonction(vis82));
  assert.deepEqual(readdirSync(MIGRATIONS).filter((f) => /rollback/i.test(f)), []);
});

test('7. textes : jamais « conforme », aucun nom d’outil interne', () => {
  const textes = [
    ...['visite360', 'film'].flatMap((type) => { const r = optionsChaineRendu({ type, versionPlans: B, planVisite: copie(PLAN) }); return r.ok ? r.notes : [r.message]; }),
    ...[null, { ...copie(PLAN), repere: 'x' }].map((b) => { const r = lirePlanVisitePourTravail(b); return r.ok ? '' : r.raison; }),
    ...controleVersionPlanVisite({ versionProjet: null }, null, null).avertissements,
  ];
  for (const t of textes) {
    assert.doesNotMatch(t, /conforme/i);
    assert.doesNotMatch(t, /supabase|worker|python|unreal|json|edge|copilot/i, t);
  }
});
