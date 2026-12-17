// supabase/functions/_shared/billing/grille-2026-12-k.test.ts
// GRILLE-K-1 (17/12/2026) — grille structurelle 2026-12-k : M12b (DPGF) dépend de M07 au lieu de M09.
//   1. la production 2026-12-i est reconstruite à l'empreinte près (ffabbe20, lue en base le 17/12) ;
//   2. le code accepte 2026-12-i ET 2026-12-k (« la grille fait foi ») : déployer le code d'abord ne change rien ;
//   3. la migration (constantes, ordre des lignes, un seul bloc DO) est celle du code ; empreinte de k = af8ca24c sur i ;
//   4. 2026-12-j (proposée par PLANS-MOTEUR-2) : k s'en déduit en gardant ses prix / libellés / statuts ;
//   5. Administration › Tarifs : M12b ne s'ouvre qu'après k ; jamais de numéro 2026-12-k donné par une publication ;
//   6. configurateur (dépendances affichées, prérequis cochés) et packs (aucun ne contient M12b ; Dossier banque inchangé).
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test supabase/functions/_shared/billing/grille-2026-12-k.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, test } from 'node:test';
import {
  PACKS_MISSION, VERSION_GRILLE, empreinteCatalogue, fnv1a, grilleActive, grilleH, jsonCanonique, lignesCatalogue,
  moduleMission, sommeModulesPackHT, type LigneCatalogue,
} from './catalogue.ts';
import {
  VERSIONS_RESERVEES, appliquerGrilleServeur, calculerNouvelleGrille, revenirAuCatalogueDuCode, validerChangements,
  versionCompatible, versionSuivante, type LigneServeur,
} from './grilleDynamique.ts';
import {
  DEPENDANCES_M12B_AVANT, DEPENDANCES_M12B_K, VARIANTES_DEPENDANCES, VERSION_GRILLE_K, lignesGrilleK, varianteDependances,
} from './grille-2026-12-k.ts';
import { basculerModule, phrasePrerequis, prerequis } from '../mission-carte/configurateur.ts';

const ICI = dirname(fileURLToPath(import.meta.url));
const MIGRATIONS = resolve(ICI, '../../../migrations_a_decider');
const NOM = '20261217190000_grille_2026_12_k_m12b_m07';
const lire = (suffixe: string) => readFileSync(resolve(MIGRATIONS, `${NOM}${suffixe}.sql`), 'utf8');

/** Versions en base le 17/12/2026 vers 19 h (SELECT de billing_catalogue_versions). */
const EN_BASE = ['2026-12-a', '2026-12-b', '2026-12-c', '2026-12-d', '2026-12-e', '2026-12-i'];
const EMPREINTE_E = '00769846';
const EMPREINTE_I = 'ffabbe20';
/** Empreinte de 2026-12-k construite sur 2026-12-i, calculée par le code ; la migration la contrôle (c_emp_k_de_i). */
const EMPREINTE_K_DE_I = 'af8ca24c';
const T = new Date(Date.UTC(2026, 11, 17, 18, 0, 0));

/** Une ligne telle que PostgREST la rend (numeric en texte). */
const commeEnBase = (l: readonly object[]) => l.map((x) => ({ ...x, prix_ht_eur: String((x as { prix_ht_eur: number }).prix_ht_eur) })) as LigneServeur[];
const actuelle = () => ({ version: VERSION_GRILLE, empreinte: empreinteCatalogue(), lignes: commeEnBase(lignesCatalogue()) });
function publier(changements: readonly object[], version: string) {
  const n = calculerNouvelleGrille(actuelle(), validerChangements(changements), version);
  assert.equal(appliquerGrilleServeur(n.version, n.empreinte, commeEnBase(n.lignes)).ok, true);
  return n;
}
/** Production : 2026-12-e (M07 ouvert) puis 2026-12-i (journal de billing_grille_journal du 15/12, lu le 17/12). */
function productionI() {
  const e = publier([{ genre: 'module_mission', code: 'M07', champ: 'statut', valeur: 'disponible' }], '2026-12-e');
  assert.equal(e.empreinte, EMPREINTE_E);
  return publier([
    { genre: 'module_mission', code: 'M14', champ: 'statut', valeur: 'disponible' },
    { genre: 'module_mission', code: 'M15', champ: 'libelle', valeur: 'Film 60 s Full HD 1080p' },
    { genre: 'module_mission', code: 'M15', champ: 'statut', valeur: 'disponible' },
  ], '2026-12-i');
}
/** 2026-12-j telle que proposée par PLANS-MOTEUR-2 § 9 (non publiée le 17/12). */
const CHANGEMENTS_J = [
  { genre: 'module_mission', code: 'M02', champ: 'statut', valeur: 'disponible' },
  { genre: 'module_mission', code: 'M08', champ: 'libelle', valeur: 'Plans de principe cotés' },
  { genre: 'module_mission', code: 'M08', champ: 'prix', valeur: 49 },
  { genre: 'module_mission', code: 'M08', champ: 'statut', valeur: 'disponible' },
  { genre: 'module_mission', code: 'M12a', champ: 'prix', valeur: 29 },
  { genre: 'module_mission', code: 'M12a', champ: 'statut', valeur: 'disponible' },
  { genre: 'module_mission', code: 'M12b', champ: 'prix', valeur: 49 },
];
/** Ce que fait la migration : lignes de la grille active, dépendance de M12b remplacée, empreinte sous 2026-12-k. */
function grilleK(actives: readonly LigneCatalogue[]) {
  const lignes = lignesGrilleK(actives);
  return { lignes, empreinte: fnv1a(jsonCanonique({ version: VERSION_GRILLE_K, jeton_valeur_eur: 0.1, lignes })) };
}
const OUVRIR_M12B = [{ genre: 'module_mission', code: 'M12b', champ: 'statut', valeur: 'disponible' }];
const deps = (code: string) => moduleMission(code)!.dependances.map((d) => `${d.code}:${d.sorte}`);

afterEach(() => revenirAuCatalogueDuCode());

// ── 1. Production ────────────────────────────────────────────────────────────

test('production 2026-12-i reconstruite à l’empreinte près (ffabbe20) ; M12b y dépend de M09', () => {
  const i = productionI();
  assert.equal(i.empreinte, EMPREINTE_I);
  assert.deepEqual(deps('M12b'), ['M09:obligatoire', 'M11:conseillee']);
  const m12b = i.lignes.find((l) => l.code === 'M12b')!;
  assert.deepEqual(m12b.details['dependances'], DEPENDANCES_M12B_AVANT);
  assert.equal(m12b.statut_offre, 'bientot');
});

// ── 2. Le code accepte les deux structures ───────────────────────────────────

test('code : dépendance par défaut de M12b INCHANGÉE (M09) — grilles figées et grille h identiques', () => {
  const h = empreinteCatalogue(grilleH());
  assert.deepEqual(deps('M12b'), ['M09:obligatoire', 'M11:conseillee']);
  assert.deepEqual(VARIANTES_DEPENDANCES.M12b, [DEPENDANCES_M12B_AVANT, DEPENDANCES_M12B_K]);
  const i = productionI();
  const k = grilleK(i.lignes);
  assert.equal(appliquerGrilleServeur(VERSION_GRILLE_K, k.empreinte, commeEnBase(k.lignes)).ok, true);
  assert.equal(empreinteCatalogue(grilleH()), h, 'grille h figée : empreinte inchangée quand k est appliquée');
});

test('2026-12-k (af8ca24c) appliquée : M12b dépend de M07 ; retour à 2026-12-i sans redéploiement', () => {
  const i = productionI();
  const k = grilleK(i.lignes);
  assert.equal(k.empreinte, EMPREINTE_K_DE_I);
  const r = appliquerGrilleServeur(VERSION_GRILLE_K, k.empreinte, commeEnBase(k.lignes));
  assert.deepEqual(r, { ok: true, version: VERSION_GRILLE_K, deja: false });
  assert.equal(VERSION_GRILLE, VERSION_GRILLE_K);
  assert.deepEqual(deps('M12b'), ['M07:obligatoire', 'M11:conseillee']);
  // Tout le reste est identique à 2026-12-i (prix, statuts, libellés, packs).
  const sansM12b = (l: readonly LigneCatalogue[]) => l.filter((x) => x.code !== 'M12b');
  assert.deepEqual(sansM12b(lignesCatalogue()), sansM12b(i.lignes));
  assert.equal(moduleMission('M12b')!.prixHT, 149);
  assert.equal(moduleMission('M12b')!.statutOffre, 'bientot');
  // Retour arrière : 2026-12-i se réapplique (Administration › Tarifs › Réactiver, ou le _rollback.sql).
  assert.deepEqual(versionCompatible('2026-12-i', EMPREINTE_I, commeEnBase(i.lignes)), { ok: true, version: '2026-12-i', deja: false });
  assert.equal(appliquerGrilleServeur('2026-12-i', EMPREINTE_I, commeEnBase(i.lignes)).ok, true);
  assert.deepEqual(deps('M12b'), ['M09:obligatoire', 'M11:conseillee']);
});

test('variante inconnue de la dépendance : grille refusée (empreinte), catalogue laissé comme avant', () => {
  const i = productionI();
  const lignes = i.lignes.map((l) => (l.code === 'M12b'
    ? { ...l, details: { ...l.details, dependances: [{ code: 'M08', sorte: 'obligatoire' }] } } : l));
  const emp = fnv1a(jsonCanonique({ version: VERSION_GRILLE_K, jeton_valeur_eur: 0.1, lignes }));
  const r = appliquerGrilleServeur(VERSION_GRILLE_K, emp, commeEnBase(lignes));
  assert.equal(r.ok, false);
  assert.equal(r.ok === false && r.raison, 'empreinte');
  assert.equal(VERSION_GRILLE, '2026-12-i');
  assert.deepEqual(deps('M12b'), ['M09:obligatoire', 'M11:conseillee']);
  assert.equal(varianteDependances('M12b', [{ code: 'M08', sorte: 'obligatoire' }]), undefined);
  assert.equal(varianteDependances('M12a', DEPENDANCES_M12B_K), undefined, 'variantes : M12b seulement');
  // La variante rendue est une copie (le catalogue n'est jamais lié à la constante).
  const v = varianteDependances('M12b', DEPENDANCES_M12B_K)!;
  assert.notEqual(v[0], DEPENDANCES_M12B_K[0]);
});

test('lignesGrilleK refuse une grille active qui ne porte pas la dépendance d’avant (double application)', () => {
  const k = grilleK(productionI().lignes);
  assert.throws(() => lignesGrilleK(k.lignes), /dépendance d’avant/);
});

// ── 3. La migration est celle du code ─────────────────────────────────────────

test('migration : constantes = code (version, dépendances, ordre des lignes de lignesCatalogue, empreintes)', () => {
  const sql = lire('');
  const constante = (nom: string) => new RegExp(`${nom}\\s+constant\\s+\\S+\\s*:=\\s*'([^']*)'`).exec(sql)?.[1];
  assert.equal(constante('c_version'), VERSION_GRILLE_K);
  assert.equal(constante('c_emp_i'), EMPREINTE_I);
  assert.equal(constante('c_emp_k_de_i'), EMPREINTE_K_DE_I);
  assert.deepEqual(JSON.parse(constante('c_deps_avant')!), DEPENDANCES_M12B_AVANT);
  assert.deepEqual(JSON.parse(constante('c_deps_k')!), DEPENDANCES_M12B_K);
  assert.match(sql, /c_attendues\s+constant text\[\] := array\['2026-12-i', '2026-12-j'\]/);
  const bloc = /c_ordre constant text\[\] := array\[([\s\S]*?)\];/.exec(sql)![1];
  const ordre = [...bloc.matchAll(/'([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual(ordre, lignesCatalogue().map((l) => `${l.genre}:${l.code}`));
  assert.equal(ordre.length, 63);
});

/** Texte SQL sans les commentaires de ligne. */
const sansCommentaires = (s: string) => s.split('\n').map((l) => l.replace(/^\s*--.*$/, '')).join('\n').trim();

test('migration, retour arrière, vérification : un seul bloc DO / une seule requête, UTF-8, aucun SECURITY DEFINER', () => {
  for (const suffixe of ['', '_rollback']) {
    const s = lire(suffixe);
    assert.equal(s.charCodeAt(0) === 0xfeff, false, 'pas de BOM');
    const corps = sansCommentaires(s);
    assert.match(corps, /^do \$\$[\s\S]*end \$\$;$/, `${suffixe || 'migration'} : un seul bloc DO`);
    assert.equal((corps.match(/\$\$/g) ?? []).length, 2);
    assert.match(corps, /perform set_config\('lock_timeout', '5s', true\);/);
    assert.doesNotMatch(corps, /security\s+definer|create\s+(or\s+replace\s+)?function|temporary|temp\s+table|\bbegin;|\bcommit;/i);
  }
  const v = sansCommentaires(lire('.verification'));
  assert.equal(v.trimEnd().endsWith(';'), true);
  assert.equal(v.split(';').length, 2, 'une seule requête');
  assert.doesNotMatch(v, /\b(insert|update|delete|alter|drop|create)\b/i, 'lecture seule');
  assert.match(lire('_rollback'), /version_precedente/);
});

// ── 4. 2026-12-j publiée entre-temps ─────────────────────────────────────────

test('2026-12-j publiée avant la migration : k garde ses prix, libellés et statuts (M08 49 €, M12a 29 €, M12b 49 € bientôt)', () => {
  productionI();
  const j = publier(CHANGEMENTS_J, versionSuivante(EN_BASE, T));
  assert.equal(j.version, '2026-12-j');
  const k = grilleK(j.lignes);
  assert.notEqual(k.empreinte, EMPREINTE_K_DE_I);
  assert.equal(appliquerGrilleServeur(VERSION_GRILLE_K, k.empreinte, commeEnBase(k.lignes)).ok, true);
  assert.deepEqual(
    ['M02', 'M08', 'M12a', 'M12b'].map((c) => { const m = moduleMission(c)!; return [c, m.libelle, m.prixHT, m.statutOffre]; }),
    [['M02', 'Lecture du plan déposé', 0, 'disponible'], ['M08', 'Plans de principe cotés', 49, 'disponible'],
      ['M12a', "Chiffrage par corps d'état", 29, 'disponible'], ['M12b', 'DPGF', 49, 'bientot']],
  );
  assert.deepEqual(deps('M12b'), ['M07:obligatoire', 'M11:conseillee']);
});

// ── 5. Administration › Tarifs ───────────────────────────────────────────────

test('Tarifs : M12b refusé sur 2026-12-i (exige M09) ; ouvert sur 2026-12-k → publication 2026-12-l', () => {
  const i = productionI();
  assert.throws(() => calculerNouvelleGrille(actuelle(), validerChangements(OUVRIR_M12B), 'x'), /M12b DPGF est ouvert mais exige M09/);
  const k = grilleK(i.lignes);
  appliquerGrilleServeur(VERSION_GRILLE_K, k.empreinte, commeEnBase(k.lignes));
  const v = versionSuivante([...EN_BASE, VERSION_GRILLE_K], T);
  assert.equal(v, '2026-12-l');
  const l = calculerNouvelleGrille(actuelle(), validerChangements(OUVRIR_M12B), v);
  assert.deepEqual(l.differences.map((d) => [d.code, d.champ, d.avant, d.apres]), [['M12b', 'statut', 'bientot', 'disponible']]);
  // La publication suivante garde la structure de k (M07) : elle se réapplique telle quelle.
  assert.deepEqual(l.lignes.find((x) => x.code === 'M12b')!.details['dependances'], DEPENDANCES_M12B_K);
  assert.equal(appliquerGrilleServeur(l.version, l.empreinte, commeEnBase(l.lignes)).ok, true);
  assert.equal(moduleMission('M12b')!.statutOffre, 'disponible');
});

test('numéros réservés : 2026-12-k n’est jamais donné par une publication d’administration', () => {
  assert.equal(VERSIONS_RESERVEES.includes(VERSION_GRILLE_K), true);
  assert.deepEqual(VERSIONS_RESERVEES.slice(0, 3), ['2026-12-f', '2026-12-g', '2026-12-h']);
  assert.equal(versionSuivante(EN_BASE, T), '2026-12-j');
  assert.equal(versionSuivante([...EN_BASE, '2026-12-j'], T), '2026-12-l');
  assert.equal(versionSuivante([...EN_BASE, '2026-12-j', '2026-12-k'], T), '2026-12-l');
});

// ── 6. Configurateur et packs ────────────────────────────────────────────────

test('configurateur : dépendances affichées de M12b — « Exige : Maquette BIM » (i) → « Exige : Maquette 3D » (k)', () => {
  const i = productionI();
  assert.equal(phrasePrerequis('M12b', grilleActive()), 'Exige : Maquette BIM (IFC) · Conseillé : Structure (prédimensionnement)');
  const k = grilleK(i.lignes);
  appliquerGrilleServeur(VERSION_GRILLE_K, k.empreinte, commeEnBase(k.lignes));
  assert.equal(phrasePrerequis('M12b', grilleActive()), 'Exige : Maquette 3D et volumétrie · Conseillé : Structure (prédimensionnement)');
  assert.deepEqual(prerequis('M12b').obligatoires, ['M07']);
  // M12b « bientôt » : non cochable (rien n'est vendu avant l'ouverture par Tarifs).
  assert.notEqual(basculerModule([], 'M12b', true, [], grilleActive()).refus, null);
  // Ouvert par Tarifs : cocher M12b ajoute M07 et ses prérequis, jamais M09.
  const l = calculerNouvelleGrille(actuelle(), validerChangements(OUVRIR_M12B), '2026-12-l');
  appliquerGrilleServeur(l.version, l.empreinte, commeEnBase(l.lignes));
  const b = basculerModule(['M01'], 'M12b', true, [], grilleActive());
  assert.equal(b.refus, null);
  assert.deepEqual([...b.selection].sort(), ['M01', 'M03', 'M06', 'M07', 'M12b']);
  assert.equal(b.selection.includes('M09'), false);
  // Décocher M07 retire M12b.
  assert.equal(basculerModule(b.selection, 'M07', false, [], grilleActive()).selection.includes('M12b'), false);
});

test('packs : aucun ne contient M12b ; Dossier banque (M12a) et les autres packs identiques entre i et k', () => {
  const i = productionI();
  assert.deepEqual(PACKS_MISSION.filter((p) => p.modules.some((m) => m.code === 'M12b')).map((p) => p.code), []);
  assert.equal(PACKS_MISSION.find((p) => p.code === 'dossier_banque')!.modules.some((m) => m.code === 'M12a'), true);
  const sommes = () => PACKS_MISSION.map((p) => [p.code, p.prixHT, p.statutOffre, sommeModulesPackHT(p)]);
  const avant = sommes();
  const k = grilleK(i.lignes);
  appliquerGrilleServeur(VERSION_GRILLE_K, k.empreinte, commeEnBase(k.lignes));
  assert.deepEqual(sommes(), avant);
  const packs = (l: readonly LigneCatalogue[]) => l.filter((x) => x.genre === 'pack_mission');
  assert.deepEqual(packs(k.lignes), packs(i.lignes));
});
