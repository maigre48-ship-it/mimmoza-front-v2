// MISSION-EXECUTANTS-1 — lecture des livrables du travail `dossier-projet` (livrablesMoteur.ts) : interrupteurs éteints =
// résultat de M07 inchangé ; lecture sans confiance ; raccord avec le filtrage M07-FILTRAGE-1 (livrables achetés).
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/mission-file/livrablesMoteur.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import type { CodeModule } from '../billing/catalogue.ts';
import type { ContexteExecution, ResultatModule } from '../mission-carte/execution.ts';
import { ALLUME, PREFIXE, TRAVAIL, U, VERSION, env, m07ParLeVraiFinaliser, resultatMoteurFictif } from './__outils__/livrablesMoteurFictif.ts';
import { livrablesM07Filtres } from './livrablesM07.ts';
import {
  CLE_LIVRABLES_MOTEUR, donneesLivrablesMoteur, livrableMoteurActif, livrablesMoteurAchetes, livrablesMoteurDepuisResultat, raisonLivrableImpossible,
  remettreLivrablesMoteur, unLivrableMoteurActif, type LivrablesMoteur,
} from './livrablesMoteur.ts';
import type { ExecuteurLong } from './tranche.ts';

const SANS = ['COPILOT_MISSION_M08', 'COPILOT_MISSION_M09', 'COPILOT_MISSION_M12'];
const ctx = { ligne: {} as never, livres: new Map<CodeModule, ResultatModule>([['M01', { blocs: [], artefacts: ['x'], donnees: { idu: '64065000AP0350' } }]]), montrerPartiel: () => Promise.resolve() } as ContexteExecution;
const m07 = (lire: (k: string) => string | undefined) => m07ParLeVraiFinaliser(lire, resultatMoteurFictif())(ctx);

test('interrupteurs : éteints par défaut, seule la valeur exacte « actif » allume, indépendants (M12 commande M12a et M12b)', () => {
  assert.equal(unLivrableMoteurActif(() => undefined), false);
  assert.equal(livrableMoteurActif('M08', (k) => (k === 'COPILOT_MISSION_M08' ? 'ACTIF' : undefined)), false);
  const m12 = (k: string) => (k === 'COPILOT_MISSION_M12' ? 'actif' : undefined);
  assert.deepEqual((['M08', 'M09', 'M12a', 'M12b'] as const).map((c) => livrableMoteurActif(c, m12)), [false, false, true, true]);
  assert.deepEqual(donneesLivrablesMoteur(() => undefined, resultatMoteurFictif(), { travailId: TRAVAIL, userId: U }), {});
  assert.equal(raisonLivrableImpossible('M08', env(SANS)), 'livrable du service moteur non ouvert sur ce serveur');
  assert.match(raisonLivrableImpossible('M08', env(['COPILOT_MISSION_M07']))!, /M07/);
  assert.match(raisonLivrableImpossible('M08', env(['COPILOT_MISSION_MOTEUR_DOSSIER']))!, /service moteur/);
  assert.equal(raisonLivrableImpossible('M08', env()), null);
});

test('M07 (vrai finaliser) : interrupteurs éteints → AUCUNE clé ajoutée, résultat identique ; un seul allumé → clé présente', async () => {
  const eteint = await m07(env(SANS));
  assert.equal(CLE_LIVRABLES_MOTEUR in (eteint.donnees ?? {}), false);
  const allume = await m07(env());
  const { [CLE_LIVRABLES_MOTEUR]: l, ...reste } = allume.donnees as Record<string, unknown>;
  assert.deepEqual(reste, eteint.donnees, 'toutes les autres données de M07 sont inchangées');
  assert.deepEqual(allume.blocs, eteint.blocs, 'les blocs de M07 sont inchangés : M07 ne montre aucun fichier');
  assert.deepEqual(allume.artefacts, eteint.artefacts);
  const lm = l as LivrablesMoteur;
  assert.equal(lm.travail_id, TRAVAIL);
  assert.equal(lm.version_id, VERSION);
  assert.deepEqual(lm.plans!.fichiers.map((f) => f.nom), ['planches.pdf', 'plan-rdc.dxf', 'plan-r1.dxf']);
  assert.equal(lm.ifc!.fichier.chemin, `${PREFIXE}/maquette.ifc`);
  assert.equal(lm.chiffrage!.total_ht, 2_048_570);
  assert.equal(lm.dpgf!.fichiers.length, 1);
  assert.equal(CLE_LIVRABLES_MOTEUR in ((await m07(env(SANS.slice(1)))).donnees ?? {}), true);
});

test('lecture sans confiance : artefact mal formé, d’un autre livrable ou d’un autre propriétaire écarté ; livrable sans fichier ABSENT', () => {
  const r = resultatMoteurFictif({ artefacts: [
    { livrable: 'plans', nature: 'pdf', seau: 'bim-livrables', chemin: `${PREFIXE}/a.pdf`, octets: 10, sha256: 'zz' },        // empreinte invalide
    { livrable: 'plans', nature: 'ifc', seau: 'bim-livrables', chemin: `${PREFIXE}/a.ifc`, octets: 10, sha256: 'a'.repeat(64) }, // nature d'un autre livrable
    { livrable: 'ifc', nature: 'ifc', seau: 'bim-livrables', chemin: `/${PREFIXE}/a.ifc`, octets: 10, sha256: 'a'.repeat(64) },  // chemin absolu
    { livrable: 'chiffrage', nature: 'xlsx', seau: 'bim-livrables', chemin: `${PREFIXE}/a.xlsx`, octets: 1.5, sha256: 'a'.repeat(64) }, // taille non entière
    'pas un objet', null,
  ] as never });
  const l = livrablesMoteurDepuisResultat(r, { travailId: TRAVAIL, userId: U });
  assert.equal(l.plans, undefined);
  assert.equal(l.ifc, undefined);
  assert.equal(l.dpgf, undefined);
  assert.equal(l.chiffrage!.total_ht, 2_048_570, 'le chiffrage (données) reste lu');
  assert.deepEqual(livrablesMoteurDepuisResultat(null, { travailId: null, userId: U }), { travail_id: 'dossier-projet', version_id: null });
});

test('livrables réduits aux achats : plans M08, IFC M09, totaux par lot M12a ou M12b, classeur M12b seulement', () => {
  const l = livrablesMoteurDepuisResultat(resultatMoteurFictif(), { travailId: TRAVAIL, userId: U });
  const cles = (codes: CodeModule[]) => Object.keys(livrablesMoteurAchetes(l, (c) => codes.includes(c))).filter((k) => !['travail_id', 'version_id'].includes(k));
  assert.deepEqual(cles([]), []);
  assert.deepEqual(cles(['M08']), ['plans']);
  assert.deepEqual(cles(['M09']), ['ifc']);
  assert.deepEqual(cles(['M12a']), ['chiffrage']);
  assert.deepEqual(cles(['M12b']), ['chiffrage', 'dpgf']);
  assert.deepEqual(cles(['M08', 'M09', 'M12a', 'M12b']), ['plans', 'ifc', 'chiffrage', 'dpgf']);
});

test('M07-FILTRAGE-1 allumé : la clé survit au filtrage, réduite aux modules achetés ; rien d’un livrable non acheté n’y reste', async () => {
  const lire = env([], { COPILOT_M07_LIVRABLES_ACHETES: 'actif' });
  const brut = await m07(lire);
  const long: ExecuteurLong = { enfiler: () => Promise.reject(new Error('non utilisé')), lire: () => Promise.resolve(null), finaliser: () => Promise.resolve(brut) };
  const achete = (codes: CodeModule[]) => (c: CodeModule) => codes.includes(c);
  const f = await livrablesM07Filtres(long, lire, achete(['M07', 'M12a'])).finaliser({}, ctx);
  const l = (f.donnees as Record<string, unknown>)[CLE_LIVRABLES_MOTEUR] as LivrablesMoteur;
  assert.deepEqual(Object.keys(l), ['travail_id', 'version_id', 'chiffrage']);
  assert.equal(l.chiffrage!.corps_etat.length, 3, 'les montants par lot achetés (M12a) ne sont pas abîmés par le filtre de texte');
  assert.doesNotMatch(JSON.stringify(f.donnees), /\.ifc|\.pdf|\.dxf|\.xlsx/, 'aucun chemin de fichier non acheté');
  const rien = await livrablesM07Filtres(long, lire, achete(['M07'])).finaliser({}, ctx);
  assert.deepEqual((rien.donnees as Record<string, unknown>)[CLE_LIVRABLES_MOTEUR], { travail_id: TRAVAIL, version_id: VERSION });
  // Tout acheté : résultat brut rendu TEL QUEL (même objet), comme avant.
  assert.equal(await livrablesM07Filtres(long, lire, () => true).finaliser({}, ctx), brut);
  // Sans la clé dans le résultat brut (interrupteurs éteints) : résultat filtré rendu tel quel (même objet).
  const sans: ResultatModule = { blocs: [], artefacts: ['x'], donnees: { a: 1 } };
  const filtre: ResultatModule = { blocs: [], artefacts: ['x'], donnees: { a: 1 } };
  assert.equal(remettreLivrablesMoteur(filtre, sans, () => false), filtre);
  assert.equal(Object.keys(ALLUME).length, 6);
});
