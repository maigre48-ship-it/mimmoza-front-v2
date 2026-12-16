// supabase/functions/copilot-chat/agent/fiabilite-m06-m13-1.test.ts
// FIABILITE-M06-M13-1 — les 3 pannes réelles de M06 / M13 (base de production, 09/12 → 15/12/2026) REJOUÉES avec leurs
// entrées (données de M01 / M03 / M05 recopiées des sorties enregistrées de l'outil mission_carte), avant et après
// l'interrupteur COPILOT_MISSION_M06_M13_ROBUSTES. Moteurs réels, aucun réseau, aucune base.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test <ce fichier>
import assert from 'node:assert/strict';
import test from 'node:test';
import type { BlocEtudeMarche } from '../../_shared/conversation/blocs.ts';
import type { CodeModule } from '../../_shared/billing/catalogue.ts';
import { PanneModule, SaisieRequise, type ContexteExecution, type ResultatModule } from '../../_shared/mission-carte/execution.ts';
import { executeursReels, prealablesReels, type AppelerOutil } from './mission-carte-reels.ts';
import { CHAMP_PRIX_SAISI, CHAMP_REGLES_DECLAREES, QUESTION_REGLES_M06, QUESTION_REGLES_M06_PARTIELLES, valeurDuChamp } from './mission-carte-saisie.ts';
import { INTERRUPTEUR_M06_M13_ROBUSTES, avecReglesPartiellesM06, causePanneM06, m06M13RobustesActif } from './mission-m06-m13-robustes.ts';

if (typeof process !== 'undefined') delete process.env[INTERRUPTEUR_M06_M13_ROBUSTES];

type Livres = Map<CodeModule, ResultatModule>;
const R = (donnees: Record<string, unknown>, blocs: ResultatModule['blocs'] = []): ResultatModule => ({ blocs, artefacts: [], donnees });
const ctx = (code: CodeModule, livres: Livres, prealable?: Record<string, unknown>): ContexteExecution => ({
  ligne: { code } as never, livres, montrerPartiel: async () => undefined, ...(prealable ? { prealable } : {}),
});
const ctxPrealable = (code: CodeModule, livres: Livres, saisies: Record<string, unknown> = {}) => ({ ligne: { code } as never, livres, saisies });
const aucunOutil: AppelerOutil = async (nom) => ({ status: 'error', message: `outil indisponible dans le test (${nom})` });
const lireRien = () => undefined;
/** Exécutants comme en production le 16/12 (interrupteurs listés allumés), sauf le nouveau, choisi par le test. */
const executants = (robustes: boolean) => executeursReels({
  appeler: aucunOutil, adresse: null, lire: lireRien, urbaChiffres: true, m06Question: true, plafondSaisi: true, gardeEmprise: true,
  carteProgramme: false, coherence: false, urbaMixite: false, m13Chiffrage: false, chiffrageControle: false, m06m13Robustes: robustes,
});
const prealables = (robustes: boolean, repliEcln = true) => prealablesReels(aucunOutil, {
  repliEcln, urbaChiffres: true, m06Question: true, urbaMixite: false, prixFoncier: false, coherence: false, carteProgramme: false, m06m13Robustes: robustes,
});
const raisonDe = async (p: Promise<unknown>): Promise<string> => {
  try { await p; } catch (e) { assert.ok(e instanceof PanneModule, `PanneModule attendue, reçu ${String(e)}`); return e.message; }
  assert.fail('panne attendue');
};
const saisieDe = async (p: Promise<unknown>): Promise<SaisieRequise['demande']> => {
  try { await p; } catch (e) { assert.ok(e instanceof SaisieRequise, `SaisieRequise attendue, reçu ${String(e)}`); return e.demande; }
  assert.fail('question attendue');
};

// ── Mission e089d883 (15/12/2026 15 h 15) : « 64065000AI0001, 64065000AI0002 », M06 remboursé ─────────────────────
// Données de M03 telles que rendues par la synthèse (bloc `contraintes_reglementaires`, champ `enveloppe`) : la
// synthèse n'a porté que sur AI0001 (66 m²) ; reculs de 10 m → emprise 0 m², SDP 0. Hauteur 7 m lue, 2 niveaux.
const RAISON_E089 = 'enveloppe constructible non calculée par la synthèse d’urbanisme (règle de hauteur relative à la voie (alignement opposé) : non calculée, elle peut abaisser la hauteur en front de rue) : aucun programme sans règle chiffrée';
const livresE089 = (): Livres => new Map<CodeModule, ResultatModule>([
  ['M01', R({ idu: '64065000AI0001', lat: 43.3484, lng: -1.6215, code_insee: '64065', contenance_m2: 66, commune: 'Ascain', adresse: '64065000AI0001, 64065000AI0002' })],
  ['M03', R({
    statut_global: 'a_verifier_professionnel', zone: 'UC', sdp_brute_m2: 0, enveloppe_statut: 'partielle', niveaux: 2, emprise_max_m2: 0, surface_terrain_m2: 66, hauteur_max_m: 7,
    limites: [
      'L\'emprise bâtie est plafonnée à 0 m² par la règle « Reculs : 10 m sur tout le pourtour (voie 10 m, limites 3 m minimum) » (autres plafonds : Emprise au sol 40 % (Article UC 9, p. 28) → 26 m² ; Pleine terre 35 % minimum (Article UC 13, p. 32) → 42 m²).',
      'La hauteur est plafonnée à 7 m par « Hauteur maximale 7 m (égout ou acrotère) (Article UC 10, p. 28) » (autre plafond : Prospect sur limites séparatives « (H - 3) » avec 10 m de recul (Article UC 7, p. 27) → 13 m).',
    ],
    manquants: ['règle de hauteur relative à la voie (alignement opposé) : non calculée, elle peut abaisser la hauteur en front de rue'],
  })],
]);

// ── Mission 330b348d (15/12/2026 9 h 19) : « Ascain, parcelles AI0001 et AI0002 », M06 remboursé ──────────────────
// M01 avait géocodé « Chemin des Parcelles, Aubigny-sur-Nère » (corrigé depuis par M01-COMMUNE-1, test m01-commune-1) ;
// M03 : zone Ub, règlement écrit non lu (« chapitre de la zone Ub non repéré »), enveloppe nulle, pas « à compléter ».
const RAISON_330 = 'enveloppe constructible non calculée par la synthèse d’urbanisme : aucun programme sans règle chiffrée';
const livres330 = (): Livres => new Map<CodeModule, ResultatModule>([
  ['M01', R({ idu: '18015000AW0739', lat: 47.487318, lng: 2.435294, code_insee: '18015', contenance_m2: 1068, commune: 'Aubigny-sur-Nère', adresse: 'Ascain, parcelles AI0001 et AI0002' })],
  ['M03', R({
    statut_global: 'insuffisant', zone: 'Ub', sdp_brute_m2: null, enveloppe_statut: null, niveaux: null, emprise_max_m2: null, surface_terrain_m2: null, hauteur_max_m: null,
    limites: [], manquants: [],
  })],
]);

test('interrupteur COPILOT_MISSION_M06_M13_ROBUSTES : éteint par défaut, seule la valeur exacte « actif » l’allume (secret ou liste)', () => {
  assert.equal(m06M13RobustesActif(() => undefined), false);
  assert.equal(m06M13RobustesActif((k) => (k === INTERRUPTEUR_M06_M13_ROBUSTES ? 'oui' : undefined)), false);
  assert.equal(m06M13RobustesActif((k) => (k === INTERRUPTEUR_M06_M13_ROBUSTES ? 'Actif' : undefined)), false);
  assert.equal(m06M13RobustesActif((k) => (k === INTERRUPTEUR_M06_M13_ROBUSTES ? 'actif' : undefined)), true);
  assert.equal(m06M13RobustesActif((k) => (k === 'COPILOT_INTERRUPTEURS' ? 'COPILOT_MISSION_CARTE, COPILOT_MISSION_M06_M13_ROBUSTES' : undefined)), true);
  assert.equal(m06M13RobustesActif(), false, 'environnement du test : éteint');
});

test('e089d883 (réel) · ÉTEINT : même panne qu’en production, au mot près', async () => {
  const l = livresE089();
  const pre = await prealables(false).M06!(ctxPrealable('M06', l));
  assert.equal(pre, undefined);
  assert.equal(await raisonDe(executants(false).M06!(ctx('M06', l, pre))), RAISON_E089);
});

test('e089d883 (réel) · ALLUMÉ : la vraie cause (emprise nulle sous les reculs sur 66 m²) est dite, l’unité foncière proposée ; toujours remboursé, aucune question', async () => {
  const l = livresE089();
  const pre = await prealables(true).M06!(ctxPrealable('M06', l));
  assert.equal(pre, undefined, 'emprise CALCULÉE à 0 m² : ce n’est pas une valeur manquante, aucune question');
  const raison = await raisonDe(executants(true).M06!(ctx('M06', l, pre)));
  assert.match(raison, /^aucune surface constructible sur le terrain étudié \(66 m²\) \(zone UC\) : l’emprise bâtie y est nulle/);
  assert.match(raison, /plafonnée à 0 m² par la règle « Reculs : 10 m sur tout le pourtour/);
  assert.match(raison, /désignez-les toutes \(unité foncière\)/);
  assert.match(raison, /Points non pris en compte par la synthèse \(ils ne sont pas la cause\) : règle de hauteur relative à la voie/);
  assert.doesNotMatch(raison, /aucun programme sans règle chiffrée/);
});

test('330b348d · aujourd’hui déjà (sans le lot) : si M03 n’a lu AUCUNE valeur (« à compléter »), la question de MISSION-M06-1 est posée', async () => {
  const l = livres330();
  l.set('M03', R({ ...(l.get('M03')!.donnees as Record<string, unknown>), a_completer: true, regles_chiffrees_lues: 0, motif_a_completer: 'règlement écrit non lu' }));
  const d = await saisieDe(prealables(false).M06!(ctxPrealable('M06', l)));
  assert.equal(d.question, QUESTION_REGLES_M06);
});

test('330b348d (réel) · ÉTEINT, M03 non « à compléter » (une valeur secondaire lue, ou question pas encore en service) : M06 tombe en panne sans rien demander, au mot près', async () => {
  const l = livres330();
  const pre = await prealables(false).M06!(ctxPrealable('M06', l));
  assert.equal(pre, undefined);
  assert.equal(await raisonDe(executants(false).M06!(ctx('M06', l, pre))), RAISON_330);
});

test('330b348d (réel) · ALLUMÉ : M06 pose la question « hauteur + emprise » (textes exacts), la mission attend au lieu de rembourser', async () => {
  const d = await saisieDe(prealables(true).M06!(ctxPrealable('M06', livres330())));
  assert.equal(d.champ, CHAMP_REGLES_DECLAREES);
  assert.equal(d.code, 'M06');
  assert.equal(d.question, QUESTION_REGLES_M06_PARTIELLES);
  assert.notEqual(d.question, QUESTION_REGLES_M06);
  assert.match(String(d.explication), /n’a lu ni hauteur maximale \(ou nombre de niveaux\) ni emprise au sol maximale pour ce terrain \(zone Ub\)/);
  assert.match(String(d.explication), /Aucune hauteur ni emprise n’est supposée/);
});

test('330b348d · ALLUMÉ, réponse « R+1, emprise 40 % » : M06 livré comme plafond, valeurs « déclarées par l’utilisateur, non vérifiées »', async () => {
  const l = livres330();
  const saisie = valeurDuChamp(CHAMP_REGLES_DECLAREES, 'R+1, emprise 40 %');
  const pre = await prealables(true).M06!(ctxPrealable('M06', l, { [CHAMP_REGLES_DECLAREES]: saisie }));
  const p = (pre as { programme_declare: Record<string, unknown> }).programme_declare;
  // 1 068 m² (contenance de M01) × 40 % = 427 m² ; R+1 = 2 niveaux ; SDP 854 m².
  assert.equal(p.emprise_m2, 427);
  assert.equal(p.niveaux, 2);
  assert.equal(p.sdp_m2, 854);
  assert.equal(p.regles_partielles, true);
  const r = await executants(true).M06!(ctx('M06', l, pre));
  const md = (r.blocs[0] as { markdown: string }).markdown;
  assert.match(md, /Synthèse d’urbanisme : ni hauteur ni emprise au sol lues, à compléter/);
  assert.match(md, /au plus \d+ logements/);
  assert.equal((r.donnees as Record<string, unknown>).regles_declarees, true);
});

test('330b348d · ALLUMÉ, réponse « je ne sais pas » : remboursé avec la raison exacte (rien n’est supposé)', async () => {
  const saisie = valeurDuChamp(CHAMP_REGLES_DECLAREES, 'je ne sais pas');
  const raison = await raisonDe(prealables(true).M06!(ctxPrealable('M06', livres330(), { [CHAMP_REGLES_DECLAREES]: saisie })));
  assert.match(raison, /^ni hauteur maximale \(ou nombre de niveaux\) ni emprise au sol maximale lues par Mimmoza et règles non connues de l’utilisateur/);
});

test('garde : préalable enrichi inerte quand M03 a lu une emprise, une hauteur, des niveaux, une SDP, ou est déjà « à compléter »', async () => {
  const base = async () => undefined;
  const enrichi = avecReglesPartiellesM06(base);
  for (const extra of [{ emprise_max_m2: 300 }, { hauteur_max_m: 9 }, { niveaux: 3 }, { sdp_brute_m2: 900 }, { a_completer: true }]) {
    const l = livres330();
    l.set('M03', R({ ...(l.get('M03')!.donnees as Record<string, unknown>), ...extra }));
    assert.equal(await enrichi(ctxPrealable('M06', l)), undefined, JSON.stringify(extra));
  }
  assert.equal(await enrichi(ctxPrealable('M06', new Map())), undefined, 'sans M03 : rien');
});

test('causePanneM06 : hauteur sous un niveau, emprise seule non lue, hauteur seule non lue', () => {
  assert.match(causePanneM06({ emprise_max_m2: 200, hauteur_max_m: 2.5, niveaux: 0, zone: 'N' }), /^hauteur maximale retenue \(2,5 m\) inférieure à un niveau de 3 m \(zone N\)/);
  assert.match(causePanneM06({ emprise_max_m2: null, hauteur_max_m: 9 }), /^emprise au sol maximale non lue/);
  assert.match(causePanneM06({ emprise_max_m2: 200, hauteur_max_m: null, niveaux: null }), /^hauteur maximale \(ou nombre de niveaux\) non lue/);
});

// ── Mission bb9c2d18 (09/12/2026, Saint-Cloud 92064000AC0030) : M13 remboursé « aucune vente d’appartement NEUF » ──
// Segment « neuf » de l'étude M05 recopié de la sortie réelle : 3 ventes en VEFA (moins de 5), aucune médiane.
const segmentNeuf = (typeBien?: 'Appartement') => ({
  segment: 'neuf', ...(typeBien ? { typeBien } : {}), transactions: 3, mediane: null, moyenne: null,
  motif: '3 vente(s) neuf (VEFA) seulement : moins de 5, aucune médiane publiée',
});
const livresBb9 = (): Livres => new Map<CodeModule, ResultatModule>([
  ['M01', R({ idu: '92064000AC0030', lat: 48.8436, lng: 2.2109, code_insee: '92064', contenance_m2: 37082, commune: 'Saint-Cloud', adresse: '6 parc de la Bérengère, 92210 Saint-Cloud' })],
  ['M05', R({}, [{ type: 'etude_marche', titre: 'Étude de marché', segments: [segmentNeuf(), segmentNeuf('Appartement')] } as unknown as BlocEtudeMarche])],
  ['M06', R({ sdp_m2: 59332, shab_m2: 50432, logements: 813 })],
]);

test('bb9c2d18 (réel) · corrigé AVANT ce lot (COPILOT_MISSION_REPLI_ECLN, allumé) : prix ECLN des Hauts-de-Seine, M13 LIVRÉ, sans prix tiré de l’ancien', async () => {
  const l = livresBb9();
  const pre = await prealables(false).M13!(ctxPrealable('M13', l));
  const prix = (pre as { prix: { provenance: string; prixEurM2: number; source: string } }).prix;
  assert.equal(prix.provenance, 'ecln');
  assert.ok(prix.prixEurM2 > 0);
  assert.match(prix.source, /moyenne départementale ECLN/);
  const r = await executants(false).M13!(ctx('M13', l, pre as Record<string, unknown>));
  assert.ok(r.blocs.some((b) => b.type === 'synthese_financiere'), 'bilan livré');
  const md = r.blocs.filter((b) => b.type === 'texte').map((b) => (b as { markdown: string }).markdown).join('\n');
  assert.match(md, /ECLN/);
  assert.doesNotMatch(md, /ancien décoté|prime sur l’ancien/);
});

test('bb9c2d18 · repli ECLN éteint : la mission ATTEND le prix (question), jamais un remboursement', async () => {
  const d = await saisieDe(prealables(false, false).M13!(ctxPrealable('M13', livresBb9())));
  assert.equal(d.champ, CHAMP_PRIX_SAISI);
  assert.match(String(d.explication), /Aucun prix n’est estimé à partir de l’ancien/);
});
