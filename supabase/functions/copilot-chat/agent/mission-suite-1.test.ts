// supabase/functions/copilot-chat/agent/mission-suite-1.test.ts
// MISSION-SUITE-1 — lot 1 « M13 sans M06 » (COPILOT_MISSION_M13_SANS_M06) et lot 2 « surfaces lues par M02 → M06 »
// (COPILOT_MISSION_M02_VERS_M06), tous deux ÉTEINTS par défaut. Missions exécutées par `executerMission` /
// `reprendreMission` (règles de débit réelles, port en mémoire ou port Supabase réel sur base fictive), exécutants et
// préalables RÉELS de M06 / M13, cas réels de FIABILITE-M06-M13-1 rejoués (e089d883, 330b348d). Aucun réseau, aucune base.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/agent/mission-suite-1.test.ts
/* eslint-disable @typescript-eslint/no-explicit-any -- lecture libre des sorties dans les assertions */
// deno-lint-ignore-file no-explicit-any
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import * as paquet from '../../_shared/importPlans/importPlans.mjs';
import { traiterImportPlans, type ModuleImportPlans } from '../../import-plans-v1/handler.ts';
import { fauxClient, nouvelleBase } from '../../projet-core-v1/tests/faux-client.ts';
import type { CodeModule } from '../../_shared/billing/catalogue.ts';
import { validerMessageBlocs, type Bloc } from '../../_shared/conversation/blocs.ts';
import { devisDeSelection, type ValidationMission } from '../../_shared/mission-carte/configurateur.ts';
import {
  PortFacturationMemoire, executerMission, reprendreMission, type ContexteExecution, type Executeurs, type PortFacturationMission, type ResultatModule,
} from '../../_shared/mission-carte/execution.ts';
import { PortFacturationSupabase } from '../../_shared/mission-carte/port-supabase.ts';
import { BaseFictive } from '../../_shared/mission-carte/__outils__/baseFictive.ts';
import {
  CLE_LOGEMENTS_SOUHAITES, CLE_SANS_AMONT, CLE_SURFACE_MOYENNE_SOUHAITEE, INTERRUPTEUR_M13_SANS_M06, donneesProgrammeSouhaiteSansM06,
  m13SansM06Actif, poursuiteM13SansM06,
} from '../../_shared/mission-carte/sans-amont.ts';
import { CHAMP_LOGEMENTS_SOUHAITES, CHAMP_SURFACE_MOYENNE_SOUHAITEE } from './carte-programme.ts';
import { executeursReels, prealablesReels, type AppelerOutil } from './mission-carte-reels.ts';
import { CHAMP_PRIX_SAISI, CHAMP_REGLES_DECLAREES, valeurDuChamp } from './mission-carte-saisie.ts';
import { executerAnalyserPlanDistant, OUTIL_ANALYSER_PLAN } from './outil-analyser-plan.ts';
import { INTERRUPTEUR_MISSION_M02_LECTURE, avecMissionM02, executeurM02, type DepotPlans } from './mission-m02.ts';
import { INTERRUPTEUR_M02_VERS_M06, avecPlanLuM06, comparerPlanEnveloppe, m02VersM06Actif, sansM06De } from './mission-suite-1.ts';
import type { DependancesMissionCarte } from './mission-carte.ts';

if (typeof process !== 'undefined') { delete process.env[INTERRUPTEUR_M13_SANS_M06]; delete process.env[INTERRUPTEUR_M02_VERS_M06]; }

const T0 = Date.UTC(2026, 11, 17, 9, 0, 0);
const ACTIF13 = (k: string) => (k === INTERRUPTEUR_M13_SANS_M06 ? 'actif' : undefined);
const R = (donnees: Record<string, unknown>, blocs: readonly Bloc[] = [{ type: 'texte', markdown: 'Double de test' } as Bloc]): ResultatModule => ({ blocs, artefacts: ['double'], donnees });
const texteDe = (blocs: readonly Bloc[]) => blocs.map((b) => JSON.stringify(b)).join('\n');
const aucunOutil: AppelerOutil = async (nom) => ({ status: 'error', message: `outil indisponible dans le test (${nom})` });

// ── Cas réel e089d883 (15/12/2026 15 h 15) : M06 remboursé (emprise 0 m² sous les reculs, 66 m²), M13 retiré ──────
const M01_E089 = { idu: '64065000AI0001', lat: 43.3484, lng: -1.6215, code_insee: '64065', contenance_m2: 66, commune: 'Ascain', adresse: '64065000AI0001, 64065000AI0002' };
const M03_E089 = {
  statut_global: 'a_verifier_professionnel', zone: 'UC', sdp_brute_m2: 0, enveloppe_statut: 'partielle', niveaux: 2, emprise_max_m2: 0, surface_terrain_m2: 66, hauteur_max_m: 7,
  limites: ['L\'emprise bâtie est plafonnée à 0 m² par la règle « Reculs : 10 m sur tout le pourtour (voie 10 m, limites 3 m minimum) » (autres plafonds : Emprise au sol 40 % (Article UC 9, p. 28) → 26 m² ; Pleine terre 35 % minimum (Article UC 13, p. 32) → 42 m²).'],
  manquants: ['règle de hauteur relative à la voie (alignement opposé) : non calculée, elle peut abaisser la hauteur en front de rue'],
};
const RAISON_E089 = 'enveloppe constructible non calculée par la synthèse d’urbanisme (règle de hauteur relative à la voie (alignement opposé) : non calculée, elle peut abaisser la hauteur en front de rue) : aucun programme sans règle chiffrée';
// ── Cas réel 330b348d (15/12/2026 9 h 19) : règlement non lu, M06 remboursé, M13 / M17 retirés ─────────────────────
const M01_330 = { idu: '18015000AW0739', lat: 47.487318, lng: 2.435294, code_insee: '18015', contenance_m2: 1068, commune: 'Aubigny-sur-Nère', adresse: 'Ascain, parcelles AI0001 et AI0002' };
const M03_330 = { statut_global: 'insuffisant', zone: 'Ub', sdp_brute_m2: null, enveloppe_statut: null, niveaux: null, emprise_max_m2: null, surface_terrain_m2: null, hauteur_max_m: null, limites: [], manquants: [] };

/** Exécutants RÉELS de M06 / M13 (interrupteurs de production du 16/12), doubles pour M01 / M03 / M04 / M05 / M17. */
function executants(m01: Record<string, unknown>, m03: Record<string, unknown>): Executeurs {
  const reels = executeursReels({
    appeler: aucunOutil, adresse: null, lire: () => undefined, urbaChiffres: true, m06Question: true, plafondSaisi: true, gardeEmprise: true,
    carteProgramme: true, coherence: false, urbaMixite: false, m13Chiffrage: false, chiffrageControle: false, m06m13Robustes: false,
  });
  return {
    M01: async () => R(m01), M03: async () => R(m03), M04: async () => R({}), M05: async () => R({}),
    M06: reels.M06, M13: reels.M13, M17: async () => R({}),
  };
}
const prealables = (robustes = false) => prealablesReels(aucunOutil, { repliEcln: false, urbaChiffres: true, m06Question: true, urbaMixite: false, prixFoncier: false, coherence: false, carteProgramme: true, m06m13Robustes: robustes });

const SELECTION: CodeModule[] = ['M01', 'M03', 'M04', 'M05', 'M06', 'M13', 'M17'];
function lancement(selection: CodeModule[] = SELECTION) {
  const devis = devisDeSelection(selection, { maintenant: T0 });
  const validation: ValidationMission = { missionId: 'mc-suite-1', selection, totalJetons: devis.total_jetons, versionGrille: devis.version_grille, empreinteCatalogue: devis.empreinte_catalogue };
  return { devis, validation };
}
const prixDe = (devis: ReturnType<typeof devisDeSelection>, c: string) => devis.lignes.find((l) => l.code === c)!.prix_jetons;

async function missionE089(o: { saisies?: Record<string, unknown>; sansAmont?: Parameters<typeof executerMission>[0]['sansAmont']; port?: PortFacturationMission; arret?: boolean } = {}) {
  const { devis, validation } = lancement();
  const port = (o.port ?? new PortFacturationMemoire(100_000, () => T0)) as PortFacturationMemoire;
  const rapport = await executerMission({
    devis, validation, executeurs: executants(M01_E089, M03_E089), prealables: prealables(), port, maintenant: T0,
    ...(o.saisies ? { saisies: o.saisies } : {}), ...(o.sansAmont !== undefined ? { sansAmont: o.sansAmont } : {}), ...(o.arret !== undefined ? { arretDependants: o.arret } : {}),
  });
  const ligne = (c: string) => rapport.bilan!.lignes.find((x) => x.code === c)!;
  return { devis, port, rapport, ligne, blocsDe: (c: string) => rapport.emissions.filter((x) => x.code === c).flatMap((x) => x.blocs) };
}
const SOUHAIT = { [CHAMP_LOGEMENTS_SOUHAITES]: 12, [CHAMP_PRIX_SAISI]: 4200 };

// ── Lot 1 : interrupteur, données ────────────────────────────────────────────

test('lot 1 · interrupteur COPILOT_MISSION_M13_SANS_M06 : éteint par défaut, seule « actif » allume (secret ou liste) ; clés = celles du configurateur', () => {
  assert.equal(m13SansM06Actif(), false, 'environnement du test : éteint');
  for (const v of ['Actif', 'oui', ' actif', '1']) assert.equal(m13SansM06Actif((k) => (k === INTERRUPTEUR_M13_SANS_M06 ? v : undefined)), false, v);
  assert.equal(m13SansM06Actif(ACTIF13), true);
  assert.equal(m13SansM06Actif((k) => (k === 'COPILOT_INTERRUPTEURS' ? 'COPILOT_MISSION_CARTE,COPILOT_MISSION_M13_SANS_M06' : undefined)), true);
  assert.equal(poursuiteM13SansM06(() => undefined), undefined);
  assert.deepEqual({ ...poursuiteM13SansM06(ACTIF13), substitut: null }, { amont: 'M06', dependant: 'M13', substitut: null });
  assert.equal(CLE_LOGEMENTS_SOUHAITES, CHAMP_LOGEMENTS_SOUHAITES);
  assert.equal(CLE_SURFACE_MOYENNE_SOUHAITEE, CHAMP_SURFACE_MOYENNE_SOUHAITEE);
});

test('lot 1 · programme souhaité sans M06 : 12 logements × 62 m² [H] = 744 m² SHAB, SDP ÷ 0,85 ; surface saisie reprise ; rien sans nombre de logements', () => {
  assert.equal(donneesProgrammeSouhaiteSansM06({}, 'x'), null);
  assert.equal(donneesProgrammeSouhaiteSansM06({ [CLE_SURFACE_MOYENNE_SOUHAITEE]: 70 }, 'x'), null, 'une surface seule ne fait pas un programme');
  const d = donneesProgrammeSouhaiteSansM06({ [CLE_LOGEMENTS_SOUHAITES]: 12 }, `Panne : ${RAISON_E089}`)! as any;
  assert.equal(d.shab_m2, 744);
  assert.equal(d.sdp_m2, 875.29);
  assert.equal(d.logements, 12);
  assert.equal(d.programme_variante.origine, 'souhaite');
  assert.deepEqual(d.programme_variante.plafond, { sdp_m2: null, shab_m2: null, logements: null }, 'aucun plafond inventé');
  assert.equal(d.sans_m06.raison, RAISON_E089, 'préfixe « Panne : » retiré');
  assert.equal(d.sans_m06.surface_moyenne_saisie, false);
  const s = donneesProgrammeSouhaiteSansM06({ [CLE_LOGEMENTS_SOUHAITES]: 10, [CLE_SURFACE_MOYENNE_SOUHAITEE]: 70 }, 'r')! as any;
  assert.equal(s.shab_m2, 700);
  assert.equal(s.sans_m06.surface_moyenne_saisie, true);
  assert.deepEqual(sansM06De(s), { raison: 'r', logements: 10, surface_moyenne_m2: 70, surface_moyenne_saisie: true, shab_m2: 700, sdp_m2: 823.53, ratio_shab_sdp: 0.85 });
  assert.equal(sansM06De({ sdp_m2: 100 }), null);
});

// ── Lot 1 : cas réel e089d883 rejoué ─────────────────────────────────────────

test('lot 1 · e089d883 (réel) ÉTEINT : comme en production — M06 remboursé, M13 et M17 retirés, même avec un programme souhaité', async () => {
  for (const saisies of [undefined, SOUHAIT]) {
    const { ligne, rapport } = await missionE089({ ...(saisies ? { saisies } : {}) });
    assert.equal(ligne('M06').statut, 'rembourse');
    assert.equal(ligne('M06').raison, `Panne : ${RAISON_E089} — Aucun résultat visible : remboursé.`);
    assert.equal(ligne('M13').statut, 'retire');
    assert.equal(ligne('M13').raison, 'Dépend de M06, arrêté : non démarré, remboursé.');
    assert.equal(ligne('M17').statut, 'retire');
    assert.ok(!rapport.journal.some((j) => /sans M06/.test(j)));
  }
});

test('lot 1 · ÉTEINT au mot près : rapport identique avec ou sans le nouveau paramètre explicitement nul', async () => {
  const a = await missionE089({ saisies: SOUHAIT });
  const b = await missionE089({ saisies: SOUHAIT, sansAmont: null });
  assert.deepEqual(a.rapport, b.rapport);
  assert.deepEqual(a.port.operations, b.port.operations);
});

test('lot 1 · e089d883 ALLUMÉ, 12 logements souhaités : M06 remboursé, M13 LIVRÉ sur « votre programme, non vérifié par la faisabilité » avec la raison de M06', async () => {
  const { ligne, rapport, devis, blocsDe, port } = await missionE089({ saisies: SOUHAIT, sansAmont: poursuiteM13SansM06(ACTIF13) });
  assert.equal(rapport.statut, 'terminee');
  assert.equal(ligne('M06').statut, 'rembourse');
  assert.equal(ligne('M06').jetonsRembourses, prixDe(devis, 'M06'));
  assert.equal(ligne('M13').statut, 'livre');
  assert.equal(ligne('M13').jetonsDebites, prixDe(devis, 'M13'));
  assert.equal(ligne('M17').statut, 'retire', 'aucun dossier banque sur un programme non vérifié');
  assert.equal(rapport.bilan!.totalDebite, ['M01', 'M03', 'M04', 'M05', 'M13'].reduce((t, c) => t + prixDe(devis, c), 0));
  assert.ok(!rapport.donneesLivrees!.M06, 'M06 n’est jamais présenté comme livré');
  assert.equal((rapport.donneesLivrees!.M13 as any).programme_non_verifie.sans_m06, true);
  // Ordre des opérations : M13 démarré AVANT que la panne de M06 soit enregistrée (sinon la base le retirerait).
  const ops = port.operations.map((x) => `${x.op}:${x.code ?? ''}`);
  assert.ok(ops.indexOf('demarrer:M13') < ops.indexOf('rembourser:M06'), ops.join(' '));
  const blocs = blocsDe('M13');
  assert.equal(validerMessageBlocs({ version: 1, blocs }).ok, true);
  const synthese = blocs.find((b) => b.type === 'synthese_financiere') as any;
  assert.equal(synthese.titre, 'Bilan promoteur à rebours — votre programme (12 logements), non vérifié par la faisabilité');
  assert.match(synthese.avertissements[0], /^Bilan sur votre programme \(12 logements\), non vérifié par la faisabilité \(M06 n’a pas pu être livré : enveloppe constructible non calculée par la synthèse d’urbanisme/);
  const md = texteDe(blocs);
  assert.match(md, /Programme du bilan : votre programme, non vérifié par la faisabilité/);
  assert.match(md, /744 m²/);
  assert.match(md, /875 m²/);
  assert.match(md, /\[H\] ratio SHAB \/ SDP par défaut/);
  assert.match(md, /Aucune règle d’urbanisme n’a vérifié que ce programme tient sur le terrain/);
  assert.doesNotMatch(md, /conforme/i);
  assert.doesNotMatch(md, /Plafond calculé/, 'aucun plafond présenté : M06 n’en a pas calculé');
  assert.ok(rapport.journal.includes('M13 : démarré sans M06 (programme souhaité par l’utilisateur)'));
});

test('lot 1 · ALLUMÉ avec l’arrêt des dépendants (COPILOT_MISSION_ARRET_DEPENDANTS, en production) : M13 n’est pas arrêté, il est livré', async () => {
  const { ligne, rapport } = await missionE089({ saisies: SOUHAIT, sansAmont: poursuiteM13SansM06(ACTIF13), arret: true });
  assert.equal(ligne('M13').statut, 'livre');
  assert.equal(ligne('M17').statut, 'retire');
  assert.ok(!(rapport.arretes ?? []).some((a) => a.code === 'M13'));
});

test('lot 1 · ALLUMÉ sans programme souhaité : comportement actuel (M13 retiré, remboursé)', async () => {
  const { ligne } = await missionE089({ saisies: { [CHAMP_PRIX_SAISI]: 4200 }, sansAmont: poursuiteM13SansM06(ACTIF13) });
  assert.equal(ligne('M06').statut, 'rembourse');
  assert.equal(ligne('M13').statut, 'retire');
});

test('lot 1 · ALLUMÉ, port Supabase RÉEL sur une base SANS la migration : l’appel échoue, arrêt d’avant (M13 retiré), rien de débité pour lui', async () => {
  const U = '00000000-0000-4000-8000-00000000bbbb';
  const db = new BaseFictive({ soldes: { [U]: 100_000 }, maintenant: () => T0 });
  const port = new PortFacturationSupabase(db as any, { userId: U, cleMission: 'mc-suite-1-sans-migration', objectif: 'FICTIF', adresse: 'FICTIVE', horloge: () => T0 });
  const { ligne, rapport } = await missionE089({ saisies: SOUHAIT, sansAmont: poursuiteM13SansM06(ACTIF13), port });
  assert.equal(ligne('M06').statut, 'rembourse');
  assert.equal(ligne('M13').statut, 'retire');
  assert.equal(ligne('M13').jetonsDebites, 0);
  assert.ok(rapport.journal.some((j) => /^M13 : poursuite sans M06 impossible \(.*mission_module_demarrer_sans_amont does not exist/.test(j)), rapport.journal.join('\n'));
});

/** Base fictive + la fonction de la migration à décider (mêmes règles que le SQL). */
class BaseAvecMigration extends BaseFictive {
  override rpc(fn: string, a: Record<string, unknown> = {}): ReturnType<BaseFictive['rpc']> {
    if (fn !== 'mission_module_demarrer_sans_amont') return super.rpc(fn, a);
    (this as any).appels.push(`rpc:${fn}`);
    const r = this.modules.find((x) => x.id === a.p_module_id)!;
    const freres = this.modules.filter((x) => x.mission_id === r.mission_id);
    const dep = r.depend_de as string[];
    const erreur = (m: string) => Promise.resolve({ data: null, error: { message: m } }) as any;
    if (!['devis', 'en_attente', 'attente_utilisateur'].includes(String(r.statut))) return erreur(`MODULE_DEJA_TERMINE ${r.module_code}`);
    if (!dep.includes(String(a.p_amont)) || freres.some((x) => x.module_code === a.p_amont && x.statut === 'livre')) return erreur(`AMONT_INVALIDE ${r.module_code}`);
    if (freres.some((x) => dep.includes(String(x.module_code)) && x.module_code !== a.p_amont && x.statut !== 'livre')) return erreur(`AMONT_NON_LIVRE ${r.module_code}`);
    r.statut = 'en_cours';
    return Promise.resolve({ data: r, error: null }) as any;
  }
}

test('lot 1 · ALLUMÉ, port Supabase RÉEL avec la migration (simulée) : M13 démarré sans M06, échappe à la cascade, livré et débité', async () => {
  const U = '00000000-0000-4000-8000-00000000cccc';
  const db = new BaseAvecMigration({ soldes: { [U]: 100_000 }, maintenant: () => T0 });
  const port = new PortFacturationSupabase(db as any, { userId: U, cleMission: 'mc-suite-1-migration', objectif: 'FICTIF', adresse: 'FICTIVE', horloge: () => T0 });
  const { ligne, devis } = await missionE089({ saisies: SOUHAIT, sansAmont: poursuiteM13SansM06(ACTIF13), port });
  assert.equal(ligne('M06').statut, 'rembourse');
  assert.equal(ligne('M13').statut, 'livre');
  assert.equal(ligne('M13').jetonsDebites, prixDe(devis, 'M13'));
  // (La base fictive ne rejoue pas la CTE récursive de la vraie cascade : le sort de M17 est vérifié avec le port en mémoire.)
  const p = port as any;
  assert.ok(p.appels.indexOf('mission_module_demarrer_sans_amont') < p.appels.lastIndexOf('mission_module_terminer'));
});

test('lot 1 · migration à décider : fonction réservée au service, amont seul non livré exigé, autres amonts livrés, statut « en_cours » seulement', () => {
  const sql = readFileSync(new URL('../../../migrations_a_decider/20261217120000_mission_suite1_demarrer_sans_amont.sql', import.meta.url), 'utf8');
  assert.match(sql, /est_appel_service_role\(\)/);
  assert.match(sql, /AMONT_INVALIDE/);
  assert.match(sql, /AMONT_NON_LIVRE/);
  assert.match(sql, /set statut = 'en_cours'/);
  assert.doesNotMatch(sql, /jetons_debites|jetons_rembourses|credit_accounts/, 'aucun solde ni débit touché');
  assert.match(sql, /grant execute on function public\.mission_module_demarrer_sans_amont\(uuid, text, text, uuid\) to service_role/);
});

// ── Lot 1 : cas réel 330b348d rejoué, avec la question de M06 (reprise) ──────

test('lot 1 · 330b348d (réel) ALLUMÉ : question « hauteur + emprise », réponse « je ne sais pas » → M06 remboursé, M13 livré sur le programme souhaité', async () => {
  const { devis, validation } = lancement();
  const port = new PortFacturationMemoire(100_000, () => T0);
  const ex = executants(M01_330, M03_330);
  const pre = prealables(true);
  const saisies = { [CHAMP_LOGEMENTS_SOUHAITES]: 12, [CHAMP_SURFACE_MOYENNE_SOUHAITEE]: 65, [CHAMP_PRIX_SAISI]: 3100 };
  const r1 = await executerMission({ devis, validation, executeurs: ex, prealables: pre, port, maintenant: T0, saisies, sansAmont: poursuiteM13SansM06(ACTIF13) });
  assert.equal(r1.statut, 'en_attente_saisie');
  assert.equal(r1.saisie!.champ, CHAMP_REGLES_DECLAREES);
  const livres = new Map(Object.entries((port.attente!.reprise as any).livres)) as Map<CodeModule, ResultatModule>;
  const r2 = await reprendreMission({
    devis, livres, executeurs: ex, prealables: pre, port, maintenant: T0, sansAmont: poursuiteM13SansM06(ACTIF13),
    saisies: { ...(port.attente!.reprise as any).saisies, [CHAMP_REGLES_DECLAREES]: valeurDuChamp(CHAMP_REGLES_DECLAREES, 'je ne sais pas') },
  });
  const l = (c: string) => r2.bilan!.lignes.find((x) => x.code === c)!;
  assert.equal(r2.statut, 'terminee');
  assert.equal(l('M06').statut, 'rembourse');
  assert.match(String(l('M06').raison), /aucune règle chiffrée lue par Mimmoza|ni hauteur maximale/);
  assert.equal(l('M13').statut, 'livre');
  const s = r2.emissions.filter((x) => x.code === 'M13').flatMap((x) => x.blocs).find((b) => b.type === 'synthese_financiere') as any;
  assert.match(s.titre, /votre programme \(12 logements\), non vérifié par la faisabilité/);
  assert.match(s.avertissements[0], /M06 n’a pas pu être livré : /);
  const md = texteDe(r2.emissions.filter((x) => x.code === 'M13').flatMap((x) => x.blocs));
  assert.match(md, /\| Surface habitable vendue \(SHAB\) \| 780 m² \| 12 × 65 m² \(surface moyenne indiquée par vous\)/, '12 × 65 m² = 780 m² de SHAB');
});

test('lot 1 · M13 démarré sans M06 puis en attente du prix : la reprise le sait (saisie « sans_amont ») et le livre', async () => {
  const { devis, validation } = lancement(['M01', 'M03', 'M05', 'M06', 'M13']);
  const port = new PortFacturationMemoire(100_000, () => T0);
  const ex = executants(M01_E089, M03_E089);
  const pre = prealables();
  const r1 = await executerMission({ devis, validation, executeurs: ex, prealables: pre, port, maintenant: T0, saisies: { [CHAMP_LOGEMENTS_SOUHAITES]: 8 }, sansAmont: poursuiteM13SansM06(ACTIF13) });
  assert.equal(r1.statut, 'en_attente_saisie', r1.journal.join('\n'));
  assert.equal(r1.saisie!.code, 'M13');
  const reprise = port.attente!.reprise as any;
  assert.deepEqual(reprise.saisies[CLE_SANS_AMONT], { dependant: 'M13', amont: 'M06', raison: RAISON_E089 });
  assert.equal(port.etat('M13')!.statut, 'en_cours');
  const livres = new Map(Object.entries(reprise.livres)) as Map<CodeModule, ResultatModule>;
  const r2 = await reprendreMission({ devis, livres, executeurs: ex, prealables: pre, port, maintenant: T0, saisies: { ...reprise.saisies, [CHAMP_PRIX_SAISI]: 4000 }, sansAmont: poursuiteM13SansM06(ACTIF13), arretDependants: true });
  assert.equal(r2.bilan!.lignes.find((x) => x.code === 'M13')!.statut, 'livre');
  assert.ok(r2.journal.includes('M13 : poursuivi sans M06 (non livré)'));
  // Interrupteur éteint entre-temps : la reprise ne poursuit plus, M13 démarré n'a rien montré → remboursé.
  const port2 = new PortFacturationMemoire(100_000, () => T0);
  await executerMission({ devis, validation, executeurs: ex, prealables: pre, port: port2, maintenant: T0, saisies: { [CHAMP_LOGEMENTS_SOUHAITES]: 8 }, sansAmont: poursuiteM13SansM06(ACTIF13) });
  const rep2 = port2.attente!.reprise as any;
  const r3 = await reprendreMission({ devis, livres: new Map(Object.entries(rep2.livres)) as any, executeurs: ex, prealables: pre, port: port2, maintenant: T0, saisies: { ...rep2.saisies, [CHAMP_PRIX_SAISI]: 4000 }, sansAmont: null, arretDependants: true });
  const m13 = r3.bilan!.lignes.find((x) => x.code === 'M13')!;
  assert.equal(m13.statut, 'rembourse');
  assert.equal(m13.jetonsDebites, 0);
});

test('lot 1 · M06 livré normalement : rien ne change allumé (aucune marque, aucun démarrage anticipé)', async () => {
  const { devis, validation } = lancement(['M01', 'M03', 'M05', 'M06', 'M13']);
  const ex: Executeurs = { ...executants(M01_E089, M03_E089), M06: async () => R({ sdp_m2: 1774, shab_m2: 1507.9, logements: 24 }) };
  const run = (sa: any) => executerMission({ devis, validation, executeurs: ex, prealables: prealables(), port: new PortFacturationMemoire(100_000, () => T0), maintenant: T0, saisies: SOUHAIT, sansAmont: sa });
  const a = await run(null), b = await run(poursuiteM13SansM06(ACTIF13));
  assert.deepEqual(b, a);
  assert.equal(a.bilan!.lignes.find((x) => x.code === 'M13')!.statut, 'livre');
});

// ── Lot 2 : surfaces lues par M02 → M06 ──────────────────────────────────────

const ACTIF_M02 = (k: string) => (k === INTERRUPTEUR_MISSION_M02_LECTURE || k === INTERRUPTEUR_M02_VERS_M06 ? 'actif' : undefined);
const q = (valeur: number | null, nature: string) => ({ valeur, nature, source: null });

test('lot 2 · interrupteur COPILOT_MISSION_M02_VERS_M06 : éteint par défaut, seule « actif » allume', () => {
  assert.equal(m02VersM06Actif(() => undefined), false);
  for (const v of ['Actif', 'oui', ' actif']) assert.equal(m02VersM06Actif((k) => (k === INTERRUPTEUR_M02_VERS_M06 ? v : undefined)), false, v);
  assert.equal(m02VersM06Actif(ACTIF_M02), true);
  assert.equal(m02VersM06Actif((k) => (k === 'COPILOT_INTERRUPTEURS' ? 'COPILOT_MISSION_M02_VERS_M06=actif' : undefined)), true);
});

test('lot 2 · comparaison : seules les valeurs lues ou mesurées sont reprises ; supposées / déduites jamais ; incomplet dit « au moins »', () => {
  const plan = {
    niveaux: [
      { libelle: 'RDC', emprise: q(300, 'mesure'), surface_ecrite: q(250, 'lu'), surface_mesuree: q(245, 'mesure') },
      { libelle: 'R+1', emprise: q(310, 'hypothese'), surface_ecrite: q(240, 'deduit'), surface_mesuree: q(238, 'hypothese') },
    ],
    nombre_niveaux: q(2, 'hypothese'), logements: { nombre_lu: 6 },
  };
  const c = comparerPlanEnveloppe(plan, { sdp_m2: 900, shab_m2: 765, logements: 12 }, { emprise_max_m2: 280, niveaux: 3 })!;
  assert.equal(c.surface_m2, 250, 'R+1 (déduite / supposée) non repris');
  assert.equal(c.complete, false);
  assert.deepEqual(c.emprise, { valeur: 300, nature: 'mesure' }, 'l’emprise supposée du R+1 n’est pas reprise');
  assert.deepEqual(c.niveaux_plan, { valeur: 2, comment: 'niveaux dessinés lus sur le plan' }, 'nombre de niveaux supposé non repris');
  assert.match(c.niveaux[1].non_repris!, /surface déduite \/ supposée : non reprise/);
  assert.match(c.verdicts[0], /au moins 250 m² .*comparaison incomplète, rien n’est conclu/);
  assert.match(c.verdicts[1], /Emprise du plan : 300 m² \(mesurée\), plus que l’emprise au sol maximale de la synthèse \(280 m²\)/);
  assert.match(c.verdicts[2], /dans les 3 niveau\(x\)/);
  assert.match(c.verdicts[3], /Logements lus sur le plan : 6/);
  // Complet et au-delà de l'enveloppe.
  const d = comparerPlanEnveloppe({ niveaux: [{ libelle: 'RDC', surface_ecrite: q(500, 'lu') }, { libelle: 'R+1', surface_mesuree: q(400, 'mesure') }] },
    { sdp_m2: 900, shab_m2: 765, logements: 12, programme_variante: { plafond: { sdp_m2: 1000, shab_m2: 850, logements: 13 } } }, {})!;
  assert.equal(d.surface_m2, 900);
  assert.match(d.verdicts[0], /900 m², soit 50 m² de PLUS que la surface habitable de l’enveloppe calculée \(850 m²\)/, 'enveloppe = plafond, pas le programme retenu');
  assert.equal(comparerPlanEnveloppe(undefined, {}, {}), null);
  // Lecture contradictoire : écart > 10 % entre surfaces écrite et mesurée, ou surface plus grande que l'emprise du niveau → non reprise.
  const e = comparerPlanEnveloppe({ niveaux: [
    { libelle: 'RDC', emprise: q(108, 'mesure'), surface_ecrite: q(279.09, 'lu'), surface_mesuree: q(69.85, 'hypothese') },
    { libelle: 'R+1', emprise: q(100, 'mesure'), surface_ecrite: q(150, 'lu') },
    { libelle: 'R+2', emprise: q(100, 'mesure'), surface_ecrite: q(90, 'lu') },
  ] }, { shab_m2: 340 }, {})!;
  assert.equal(e.niveaux[0].surface, null);
  assert.match(e.niveaux[0].non_repris!, /^279 m² \(lue\) non repris : écart de plus de 10 %/);
  assert.equal(e.niveaux[1].surface, null);
  assert.match(e.niveaux[1].non_repris!, /plus que l’emprise du niveau \(100 m²\)/);
  assert.equal(e.surface_m2, 90);
  assert.equal(e.complete, false);
});

test('lot 2 · M06 enveloppé : sans M02 livré, même résultat (même objet) ; avec M02, bloc et données ajoutés, programme de M06 inchangé', async () => {
  const base: ResultatModule = { blocs: [{ type: 'texte', markdown: 'M06' } as Bloc], artefacts: ['m06'], donnees: { sdp_m2: 900, shab_m2: 765, logements: 12 } };
  const ex = avecPlanLuM06(async () => base);
  const c = (livres: [CodeModule, ResultatModule][]): ContexteExecution => ({ ligne: { code: 'M06' } as never, livres: new Map(livres), montrerPartiel: async () => undefined });
  assert.equal(await ex(c([])), base);
  const res = await ex(c([['M02', R({ plan_lu: { niveaux: [{ libelle: 'RDC', surface_ecrite: q(500, 'lu') }] } })]]));
  assert.equal(res.blocs.length, 2);
  assert.equal((res.donnees as any).sdp_m2, 900, 'le bilan reste sur le programme de M06');
  assert.equal((res.donnees as any).plan_depose_compare.statut, 'projete_ou_existant_a_preciser');
  assert.equal(validerMessageBlocs({ version: 1, blocs: res.blocs }).ok, true);
  const md = texteDe(res.blocs);
  assert.match(md, /projeté ou existant, à préciser/);
  assert.match(md, /n’est pas remplacé par le plan/);
  assert.doesNotMatch(md.replace(/« conforme »/g, ''), /conforme/i);
});

// Bout en bout sur le corpus FICTIF du Studio (même montage que mission-m02.test.ts).
const UID = '0a0a0a0a-0000-4000-8000-000000000001';
const CONV = '0c0c0c0c-0000-4000-8000-000000000002';
const RDC = `${UID}/${CONV}/20261201-101500-plan-rdc.dxf`;
const R1 = `${UID}/${CONV}/20261201-101501-plan-r1.dxf`;
const DOSSIER = new URL('../../import-plans-v1/tests/fixtures/corpus-studio/C11-maison-r1-projet-dxf-plans/', import.meta.url);
const FICHIERS = new Map<string, Uint8Array>([[RDC, readFileSync(new URL('plans-maison-r-1-plan-rdc.dxf', DOSSIER))], [R1, readFileSync(new URL('plans-maison-r-1-plan-r1.dxf', DOSSIER))]]);
const appelerReel: AppelerOutil = async (nom, input) => {
  assert.equal(nom, OUTIL_ANALYSER_PLAN);
  const fetchVersHandler = (async (_url: string, init: RequestInit) => traiterImportPlans(new Request('https://local/import-plans-v1', { method: 'POST', body: init.body as string }), {
    userId: UID, db: fauxClient(nouvelleBase(), UID), telecharger: async (c: string) => FICHIERS.get(c) ?? null,
    compterPagesPdf: async () => 1, module: paquet as unknown as ModuleImportPlans, projetDeConversation: async () => null, accepterV2: false, maintenant: () => new Date('2026-12-17T10:00:00Z'),
  } as any)) as unknown as typeof fetch;
  return await executerAnalyserPlanDistant(input, { url: 'https://local', apikey: 'cle-publique', authHeader: 'Bearer a.b.c', conversationId: CONV, fetch: fetchVersHandler }) as any;
};
const depotDxf: DepotPlans = { chemins: [RDC, R1], noms: ['plan-rdc.dxf', 'plan-r1.dxf'] };

test('lot 2 · bout en bout (plans DXF FICTIFS R+1) : M02 lit le plan, M06 compare ; chaque chiffre repris est une valeur lue ou mesurée de la carte', async () => {
  const m02 = await executeurM02(appelerReel, async () => depotDxf)({ ligne: { code: 'M02' } as never, livres: new Map(), montrerPartiel: async () => undefined });
  const planLu = (m02.donnees as any).plan_lu;
  const m06 = avecPlanLuM06(async () => R({ sdp_m2: 400, shab_m2: 340, logements: 5 }));
  const res = await m06({ ligne: { code: 'M06' } as never, livres: new Map<CodeModule, ResultatModule>([['M02', m02], ['M03', R({ emprise_max_m2: 150, niveaux: 2 })]]), montrerPartiel: async () => undefined });
  const cmp = (res.donnees as any).plan_depose_compare;
  // Valeurs de la carte : chaque surface reprise est une surface écrite « lu » ou un contour « mesure » de la lecture.
  const autorisees = new Set<number>();
  for (const n of planLu.niveaux) for (const k of ['surface_ecrite', 'surface_mesuree']) if (['lu', 'mesure'].includes(n[k]?.nature)) autorisees.add(n[k].valeur);
  const c = comparerPlanEnveloppe(planLu, { sdp_m2: 400, shab_m2: 340, logements: 5 }, { emprise_max_m2: 150, niveaux: 2 })!;
  for (const n of c.niveaux) if (n.surface) assert.ok(autorisees.has(n.surface.valeur), `${n.libelle} : ${n.surface.valeur}`);
  for (const n of planLu.niveaux) for (const k of ['surface_ecrite', 'surface_mesuree']) {
    if (n[k] && !['lu', 'mesure'].includes(n[k].nature) && n[k].valeur != null) assert.ok(!c.niveaux.some((x) => x.surface?.valeur === n[k].valeur), `valeur ${n[k].nature} reprise : ${n[k].valeur}`);
  }
  assert.equal(cmp.niveaux, c.niveaux_plan?.valeur ?? null);
  assert.ok(cmp.verdicts.length >= 1);
  const md = texteDe(res.blocs);
  assert.match(md, /Plan déposé \(lu par M02\) comparé à l’enveloppe constructible/);
  assert.match(md, /Rez-de-chaussée/);
  assert.equal(c.niveaux[0].surface, null, 'RDC : surface écrite 279 m² contre 70 m² de contours, lecture contradictoire non reprise');
  assert.match(md, /non repris : écart de plus de 10 %/);
});

test('lot 2 · branchement (avecMissionM02) : interrupteur éteint → exécutant M06 d’origine ; allumé → enveloppé', async () => {
  const m06 = async () => R({});
  const deps = { reel: { impossibles: [], executeurs: () => ({ M06: m06 }) } } as unknown as DependancesMissionCarte;
  const seulLecture = (k: string) => (k === INTERRUPTEUR_MISSION_M02_LECTURE ? 'actif' : undefined);
  const a = await avecMissionM02(deps, seulLecture, { plans: async () => null, appeler: aucunOutil });
  assert.equal(a.reel!.executeurs({} as never).M06, m06);
  const b = await avecMissionM02(deps, ACTIF_M02, { plans: async () => null, appeler: aucunOutil });
  assert.notEqual(b.reel!.executeurs({} as never).M06, m06);
  assert.equal(typeof b.reel!.executeurs({} as never).M02, 'function');
});
