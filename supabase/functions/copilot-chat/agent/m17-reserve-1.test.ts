// supabase/functions/copilot-chat/agent/m17-reserve-1.test.ts
// M17-RESERVE-1 — lot 1 « M17 sous réserve » (COPILOT_MISSION_M17_SOUS_RESERVE) et lot 2 « M13b trésorerie préparé »
// (COPILOT_MISSION_M13B_TRESORERIE), ÉTEINTS par défaut. Cas réel e089d883 (Ascain, M06 en panne) rejoué avec les
// exécutants et préalables RÉELS de M06 / M13 / M17 / M13b, `executerMission` / `reprendreMission` / `avancerTranche`
// réels (port en mémoire = règles de la base, cascade CTE comprise). Aucun réseau, aucune base.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test supabase/functions/copilot-chat/agent/m17-reserve-1.test.ts
/* eslint-disable @typescript-eslint/no-explicit-any -- lecture libre des sorties dans les assertions */
// deno-lint-ignore-file no-explicit-any
import assert from 'node:assert/strict';
import test from 'node:test';
import type { CodeModule } from '../../_shared/billing/catalogue.ts';
import { validerMessageBlocs, type Bloc } from '../../_shared/conversation/blocs.ts';
import { devisDeSelection, type ValidationMission } from '../../_shared/mission-carte/configurateur.ts';
import { PanneModule, PortFacturationMemoire, executerMission, reprendreMission, type Executeurs, type ResultatModule } from '../../_shared/mission-carte/execution.ts';
import {
  CLE_SOUS_RESERVE, INTERRUPTEUR_M13B_TRESORERIE, INTERRUPTEUR_M13_SANS_M06, INTERRUPTEUR_M17_SOUS_RESERVE, m13bTresorerieActif, m17SousReserveActif,
  modulesSousReserve, poursuiteM13SansM06, sousReserveDesSaisies,
} from '../../_shared/mission-carte/sans-amont.ts';
import { CHAMP_LOGEMENTS_SOUHAITES } from './carte-programme.ts';
import { executeursReels, modulesImpossiblesServeur, prealablesReels, type AppelerOutil } from './mission-carte-reels.ts';
import { moduleMission } from '../../_shared/billing/catalogue.ts';
import { CHAMP_PRIX_SAISI } from './mission-carte-saisie.ts';
import { executeursDocuments, projetMissionDuRapport, texteReserveProgramme } from './mission-carte-documents.ts';
import { executeurM13b, prealableM13b } from './mission-m13b.ts';
import { avancerTranche } from '../../_shared/mission-file/tranche.ts';
import { BaseFictive } from '../../_shared/mission-carte/__outils__/baseFictive.ts';
import { PortFacturationSupabase, type ClientMissionCarte } from '../../_shared/mission-carte/port-supabase.ts';
import { avancerMissionsDeFond, lancerMissionDeFond, type ConstructionMission, type IssueFond } from '../../_shared/mission-file/fond.ts';
import { lirePoint } from '../../_shared/mission-file/point.ts';
import type { MissionDeFond } from '../../_shared/mission-file/supabase.ts';
import type { Executeur } from '../../_shared/mission-carte/execution.ts';

if (typeof process !== 'undefined') for (const k of [INTERRUPTEUR_M13_SANS_M06, INTERRUPTEUR_M17_SOUS_RESERVE, INTERRUPTEUR_M13B_TRESORERIE]) delete process.env[k];

const T0 = Date.UTC(2026, 11, 17, 23, 0, 0);
const ACTIF = (...noms: string[]) => (k: string) => (noms.includes(k) ? 'actif' : undefined);
const R = (donnees: Record<string, unknown>): ResultatModule => ({ blocs: [{ type: 'texte', markdown: 'Double de test' } as Bloc], artefacts: ['double'], donnees });
const texteDe = (blocs: readonly Bloc[]) => blocs.map((b) => JSON.stringify(b)).join('\n');
const aucunOutil: AppelerOutil = async (nom) => ({ status: 'error', message: `outil indisponible dans le test (${nom})` });

// ── Cas réel e089d883 (15/12/2026, Ascain 64065) : M06 en panne (emprise 0 m² sous les reculs) ────────────────────
const M01 = { idu: '64065000AI0001', lat: 43.3484, lng: -1.6215, code_insee: '64065', contenance_m2: 66, commune: 'Ascain', adresse: '64065000AI0001, 64065000AI0002' };
const M03 = {
  statut_global: 'a_verifier_professionnel', zone: 'UC', sdp_brute_m2: 0, enveloppe_statut: 'partielle', niveaux: 2, emprise_max_m2: 0, surface_terrain_m2: 66, hauteur_max_m: 7,
  limites: ['L\'emprise bâtie est plafonnée à 0 m² par la règle « Reculs : 10 m sur tout le pourtour (voie 10 m, limites 3 m minimum) ».'],
  manquants: ['règle de hauteur relative à la voie (alignement opposé) : non calculée, elle peut abaisser la hauteur en front de rue'],
};
const RAISON = 'enveloppe constructible non calculée par la synthèse d’urbanisme (règle de hauteur relative à la voie (alignement opposé) : non calculée, elle peut abaisser la hauteur en front de rue) : aucun programme sans règle chiffrée';
const SOUHAIT = { [CHAMP_LOGEMENTS_SOUHAITES]: 12, [CHAMP_PRIX_SAISI]: 4200 };

/** Exécutants RÉELS de M06 / M13 / M17 / M13b ; doubles pour M01 / M03 / M04 / M05 (blocs non vides). */
function executants(o: { m17: boolean; m13b: boolean }): Executeurs {
  const reels = executeursReels({
    appeler: aucunOutil, adresse: null, lire: () => undefined, urbaChiffres: true, m06Question: true, plafondSaisi: true, gardeEmprise: true,
    carteProgramme: true, coherence: false, urbaMixite: false, m13Chiffrage: false, chiffrageControle: false, m06m13Robustes: false,
    m17SousReserve: o.m17, m13bTresorerie: o.m13b,
  });
  return { M01: async () => R(M01), M03: async () => R(M03), M04: async () => R({}), M05: async () => R({}), M06: reels.M06, M13: reels.M13, M17: reels.M17, ...(reels.M13b ? { M13b: reels.M13b } : {}) };
}
const prealables = (m13b = false) => prealablesReels(aucunOutil, { repliEcln: false, urbaChiffres: true, m06Question: true, urbaMixite: false, prixFoncier: false, coherence: false, carteProgramme: true, m06m13Robustes: false, m13bTresorerie: m13b });

const SELECTION: CodeModule[] = ['M01', 'M03', 'M04', 'M05', 'M06', 'M13', 'M17'];
function lancement() {
  const devis = devisDeSelection(SELECTION, { maintenant: T0 });
  const validation: ValidationMission = { missionId: 'mc-m17-reserve-1', selection: SELECTION, totalJetons: devis.total_jetons, versionGrille: devis.version_grille, empreinteCatalogue: devis.empreinte_catalogue };
  return { devis, validation };
}

type O = { m13SansM06?: boolean; m17?: boolean; m13b?: boolean; arret?: boolean; saisies?: Record<string, unknown>; sousReserve?: readonly CodeModule[] | null };
async function mission(o: O = {}) {
  const { devis, validation } = lancement();
  const port = new PortFacturationMemoire(100_000, () => T0);
  const rapport = await executerMission({
    devis, validation, executeurs: executants({ m17: !!o.m17, m13b: !!o.m13b }), prealables: prealables(!!o.m13b), port, maintenant: T0,
    saisies: o.saisies ?? SOUHAIT,
    sansAmont: o.m13SansM06 === false ? null : poursuiteM13SansM06(ACTIF(INTERRUPTEUR_M13_SANS_M06)),
    ...(o.sousReserve !== undefined ? { sousReserve: o.sousReserve } : {}),
    ...(o.arret !== undefined ? { arretDependants: o.arret } : {}),
  });
  const ligne = (c: string) => rapport.bilan!.lignes.find((x) => x.code === c)!;
  return { devis, port, rapport, ligne, blocsDe: (c: string) => rapport.emissions.filter((x) => x.code === c).flatMap((x) => x.blocs) };
}

// ── Interrupteurs ────────────────────────────────────────────────────────────

test('interrupteurs COPILOT_MISSION_M17_SOUS_RESERVE / COPILOT_MISSION_M13B_TRESORERIE : éteints par défaut, seule « actif » allume (secret ou liste)', () => {
  assert.equal(m17SousReserveActif(), false);
  assert.equal(m13bTresorerieActif(), false);
  assert.equal(modulesSousReserve(), undefined);
  for (const v of ['Actif', 'oui', '1', ' actif']) assert.equal(m17SousReserveActif((k) => (k === INTERRUPTEUR_M17_SOUS_RESERVE ? v : undefined)), false, v);
  assert.deepEqual(modulesSousReserve(ACTIF(INTERRUPTEUR_M17_SOUS_RESERVE)), ['M17']);
  assert.deepEqual(modulesSousReserve(ACTIF(INTERRUPTEUR_M13B_TRESORERIE)), ['M13b']);
  assert.deepEqual(modulesSousReserve((k) => (k === 'COPILOT_INTERRUPTEURS' ? 'COPILOT_MISSION_M17_SOUS_RESERVE, COPILOT_MISSION_M13B_TRESORERIE' : undefined)), ['M13b', 'M17']);
  assert.equal(sousReserveDesSaisies(null), null);
  assert.equal(sousReserveDesSaisies({ modules: [], amont: 'M13', origine: 'M06', raison: 'r' }), null);
});

// ── Lot 1 : M06 en panne → M13 sans M06 → M17 sous réserve ───────────────────

test('ÉTEINT (défaut) : e089d883 avec M13 sans M06 — M17 retiré par la cascade, comme en production ; identique avec `sousReserve: null`', async () => {
  const a = await mission({});
  assert.equal(a.ligne('M06').statut, 'rembourse');
  assert.equal(a.ligne('M13').statut, 'livre');
  assert.equal(a.ligne('M17').statut, 'retire');
  assert.equal(a.ligne('M17').raison, 'Dépend de M06, arrêté : non démarré, remboursé.');
  const b = await mission({ sousReserve: null });
  assert.deepEqual(a.rapport, b.rapport, 'rapport identique');
  assert.deepEqual(a.port.operations, b.port.operations, 'opérations du port identiques');
  assert.ok(!(a.rapport.donneesLivrees!.M13 as any).entrees_tresorerie, 'M13 ne garde rien de plus interrupteur éteint');
  // Exécutant M17 éteint mais module démarré sous réserve (interrupteur coupé entre deux tranches) : M17 d'avant → panne, remboursé.
  const c = await mission({ sousReserve: ['M17'] });
  assert.equal(c.ligne('M17').statut, 'rembourse');
  assert.match(c.ligne('M17').raison ?? '', /programme \(M06\) absent ou incohérent/);
});

test('ALLUMÉ : M06 en panne → M13 sans M06 → M17 LIVRÉ sous réserve, démarré avant la panne de M06 (cascade évitée), réserve en tête et dans les données', async () => {
  const { ligne, rapport, port, blocsDe } = await mission({ m17: true, sousReserve: ['M17'] });
  assert.equal(rapport.statut, 'terminee');
  assert.equal(ligne('M06').statut, 'rembourse');
  assert.equal(ligne('M13').statut, 'livre');
  assert.equal(ligne('M17').statut, 'livre');
  const ops = port.operations.map((x) => `${x.op}:${x.code ?? ''}`);
  assert.ok(ops.indexOf('demarrer:M13') < ops.indexOf('demarrer:M17') && ops.indexOf('demarrer:M17') < ops.indexOf('rembourser:M06'), ops.join(' '));
  assert.equal(ops.filter((x) => x === 'demarrer:M17').length, 1, 'jamais redémarré');
  assert.ok(rapport.journal.includes('M17 : démarré sous réserve (attend M13 ; programme non vérifié, M06 non livré)'));
  assert.ok(rapport.journal.includes('M17 : poursuivi sous réserve (programme non vérifié, M06 non livré)'));
  const blocs = blocsDe('M17');
  assert.equal(validerMessageBlocs({ version: 1, blocs }).ok, true);
  const md = texteDe(blocs);
  const reserve = texteReserveProgramme(RAISON);
  assert.match(md, /Dossier de financement — prêt, SOUS RÉSERVE \(programme non vérifié\)/);
  assert.ok(md.includes(`Réserve — ${reserve}.`), md.slice(0, 600));
  assert.match(md, /Programme \(sous réserve\)/);
  assert.match(md, /NON VÉRIFIÉ par une étude de faisabilité/);
  assert.match(md, /sur le programme déclaré, non vérifié : CA/);
  assert.match(md, /744 m² SHAB, 12 logements/);
  assert.doesNotMatch(md, /conforme|vérifié par M06|hypothèses par défaut \[H\]\)$/);
  assert.match((blocs[0] as any).resume, /SOUS RÉSERVE/);
  const pm = projetMissionDuRapport(rapport.donneesLivrees)!;
  assert.deepEqual(pm.programme_non_verifie, { sans_m06: true, raison_m06: RAISON, reserve });
  assert.equal(pm.programme!.logements, 12);
  assert.equal(pm.programme!.shab_m2, 744);
  assert.ok(pm.bilan, 'bilan de M13 transmis au dossier');
  assert.equal(rapport.bilan!.totalDebite, ['M01', 'M03', 'M04', 'M05', 'M13', 'M17'].reduce((t, c) => t + (rapport.bilan!.lignes.find((x) => x.code === c)!.prixJetons), 0));
});

test('ALLUMÉ avec l’arrêt des dépendants (production) : même résultat ; M13 en panne après coup → M17 arrêté et remboursé (jamais de dossier sans bilan)', async () => {
  const a = await mission({ m17: true, sousReserve: ['M17'], arret: true });
  assert.equal(a.ligne('M17').statut, 'livre');
  // M13 tombe APRÈS le démarrage de M17 (panne de son exécutant) : M17, démarré sous réserve, est arrêté et remboursé.
  for (const arret of [true, false]) {
    const { devis, validation } = lancement();
    const port = new PortFacturationMemoire(100_000, () => T0);
    const ex = { ...executants({ m17: true, m13b: false }), M13: async () => { throw new PanneModule('panne de test du bilan'); } };
    const r = await executerMission({ devis, validation, executeurs: ex, prealables: prealables(), port, maintenant: T0, saisies: SOUHAIT, sansAmont: poursuiteM13SansM06(ACTIF(INTERRUPTEUR_M13_SANS_M06)), sousReserve: ['M17'], arretDependants: arret });
    assert.equal(r.statut, 'terminee');
    assert.equal(port.etat('M13')!.statut, 'rembourse');
    assert.equal(port.etat('M17')!.statut, 'rembourse', `arrêt ${arret}`);
    assert.equal(port.etat('M17')!.jetonsDebites, 0);
    assert.ok(r.journal.includes('M17 : arrêté (dépend de M13, non livré), aucun débit, remboursé'), r.journal.join('\n'));
    assert.equal(r.emissions.filter((e) => e.code === 'M17').length, 0, 'rien de montré');
  }
});

test('M13 sans M06 ÉTEINT mais M17 sous réserve allumé : rien ne change (M13 et M17 retirés)', async () => {
  const { ligne, rapport } = await mission({ m13SansM06: false, m17: true, sousReserve: ['M17'] });
  assert.equal(ligne('M13').statut, 'retire');
  assert.equal(ligne('M17').statut, 'retire');
  assert.ok(!rapport.journal.some((j) => /sous réserve/.test(j)));
});

test('M13 en attente du prix (pas de prix saisi) : M17 attend aussi, la reprise relit la réserve (saisie « sous_reserve ») et livre M17 sous réserve', async () => {
  const { devis, validation } = lancement();
  const port = new PortFacturationMemoire(100_000, () => T0);
  const ex = executants({ m17: true, m13b: false });
  const pre = prealables();
  const sa = poursuiteM13SansM06(ACTIF(INTERRUPTEUR_M13_SANS_M06));
  const r1 = await executerMission({ devis, validation, executeurs: ex, prealables: pre, port, maintenant: T0, saisies: { [CHAMP_LOGEMENTS_SOUHAITES]: 12 }, sansAmont: sa, sousReserve: ['M17'] });
  assert.equal(r1.statut, 'en_attente_saisie');
  assert.deepEqual([...r1.enAttente!], ['M13', 'M17']);
  const reprise = port.attente!.reprise as any;
  assert.deepEqual(reprise.saisies[CLE_SOUS_RESERVE], { modules: ['M17'], amont: 'M13', origine: 'M06', raison: RAISON });
  assert.equal(port.etat('M17')!.statut, 'en_cours', 'M17 reste démarré (la base ne le met pas en attente)');
  const livres = new Map(Object.entries(reprise.livres)) as any;
  const r2 = await reprendreMission({ devis, livres, executeurs: ex, prealables: pre, port, maintenant: T0, saisies: { ...reprise.saisies, [CHAMP_PRIX_SAISI]: 4000 }, sansAmont: sa, sousReserve: ['M17'] });
  assert.equal(r2.statut, 'terminee');
  assert.equal(port.etat('M13')!.statut, 'livre');
  assert.equal(port.etat('M17')!.statut, 'livre');
  assert.equal((r2.donneesLivrees!.M17 as any).projet.programme_non_verifie.raison_m06, RAISON);
});

test('mode fond (tranche) : la réserve est rangée dans le point de reprise pour les tranches suivantes', async () => {
  // Rappel `sousReserve` du mode fond, appelé par le moteur (même chemin qu'avancerTranche).
  const { devis, validation } = lancement();
  const port = new PortFacturationMemoire(100_000, () => T0);
  const recus: unknown[] = [];
  const r = await executerMission({
    devis, validation, executeurs: executants({ m17: true, m13b: false }), prealables: prealables(), port, maintenant: T0, saisies: SOUHAIT,
    sansAmont: poursuiteM13SansM06(ACTIF(INTERRUPTEUR_M13_SANS_M06)), sousReserve: ['M17'],
    fond: { avantLivraison: async () => {}, poursuiteSansAmont: async () => {}, sousReserve: async (x) => { recus.push(x); } },
  });
  assert.deepEqual(recus, [{ modules: ['M17'], amont: 'M13', origine: 'M06', raison: RAISON }]);
  assert.equal(r.statut, 'terminee');
  assert.equal(port.etat('M17')!.statut, 'livre');
  assert.equal(typeof avancerTranche, 'function');
  // Éteint : le rappel n'est jamais appelé.
  const recus2: unknown[] = [];
  const { devis: d2, validation: v2 } = lancement();
  await executerMission({
    devis: d2, validation: v2, executeurs: executants({ m17: false, m13b: false }), prealables: prealables(), port: new PortFacturationMemoire(100_000, () => T0), maintenant: T0, saisies: SOUHAIT,
    sansAmont: poursuiteM13SansM06(ACTIF(INTERRUPTEUR_M13_SANS_M06)),
    fond: { avantLivraison: async () => {}, sousReserve: async (x) => { recus2.push(x); } },
  });
  assert.deepEqual(recus2, []);
});

test('M06 livré : M17 d’avant, allumé ou éteint (aucune réserve, aucun démarrage anticipé)', async () => {
  const ex = executeursDocuments(true);
  const ex0 = executeursDocuments(false);
  // Contexte d'un dossier normal (M06 livré) : même sortie avec ou sans l'interrupteur.
  const { entreesDepuisProgramme } = await import('../../_shared/finance/bilan/programme.ts');
  const p = entreesDepuisProgramme({ sdpM2: 1000, foncierEur: null }).programme;
  const livres = new Map<CodeModule, ResultatModule>([
    ['M01', R(M01)], ['M03', R(M03)], ['M04', R({})], ['M05', R({})],
    ['M06', R({ sdp_m2: 1000, logements: p.logements, shab_m2: p.shab_m2 })],
    ['M13', { blocs: [{ type: 'synthese_financiere', titre: 'B', base: 'HT', ca: { valeur: 1, unite: 'EUR', source: 'calcule', ref: 'r' }, prixRevient: { valeur: 1, unite: 'EUR', source: 'calcule', ref: 'r' }, marge: { valeur: 0, unite: 'EUR', source: 'calcule', ref: 'r' }, tauxMarge: { valeur: 0, unite: 'PCT', source: 'calcule', ref: 'r' }, repartitionCouts: [], reference: { moteur: 'bilan-unique', ref: 'r', version: 1 }, statut: 'brouillon', avertissements: [], resume: 'r' } as any], artefacts: ['b'], donnees: { charge_fonciere_admissible_eur: 1 } }],
  ]);
  const c = { ligne: {} as any, livres, montrerPartiel: async () => {} };
  assert.deepEqual(await ex.M17!(c), await ex0.M17!(c));
});


// ── Mode fond RÉEL (copie du client de mission-fond-2.test.ts : base fictive + mission_module_demarrer_sans_amont) ──
const U = '00000000-0000-4000-8000-0000000f1701';
const ASYNC = 'COPILOT_MISSION_ASYNC';
const env = (noms: readonly string[], extra: Record<string, string> = {}) => (k: string) => (noms.includes(k) ? 'actif' : extra[k]);
/** Client de test (copie de fond.test.ts) + la fonction de MISSION-SUITE-1 (`mission_module_demarrer_sans_amont`). */
function client(db: BaseFictive): ClientMissionCarte {
  return {
    rpc: (fn: string, a: Record<string, unknown>) => {
      if (fn === 'mission_module_demarrer_sans_amont') {
        db.appels.push(`rpc:${fn}`);
        const r = db.modules.find((x) => x.id === a.p_module_id);
        if (!r || !['devis', 'en_attente'].includes(String(r.statut))) return Promise.resolve({ data: null, error: { message: 'MODULE_NON_DEMARRABLE' } });
        r.statut = 'en_cours';
        return Promise.resolve({ data: r, error: null });
      }
      return db.rpc(fn, a);
    },
    from(t: string) {
      const q = db.from(t);
      const post: Array<(l: Record<string, unknown>) => boolean> = [];
      const enveloppe: Record<string, unknown> = {
        select: () => enveloppe, order: (c: string) => { q.order(c); return enveloppe; }, limit: (n: number) => { q.limit(n); return enveloppe; },
        single: () => { q.single(); return enveloppe; }, maybeSingle: () => { q.maybeSingle(); return enveloppe; },
        update: (v: Record<string, unknown>) => { q.update(v); return enveloppe; }, insert: (v: Record<string, unknown>) => { q.insert(v); return enveloppe; },
        is: (c: string, v: unknown) => { q.eq(c, v ?? undefined); return enveloppe; },
        eq: (c: string, v: unknown) => {
          const m = /^(\w+)->(\w+)->>(\w+)$/.exec(c);
          if (m) post.push((l) => String(((l[m[1]] as Record<string, Record<string, unknown>> | undefined)?.[m[2]] ?? {})[m[3]] ?? '') === v);
          else q.eq(c, v);
          return enveloppe;
        },
        then: (ok: (r: unknown) => unknown, ko?: (e: unknown) => unknown) => q.then((r) => {
          if (post.length && Array.isArray(r.data)) return ok({ ...r, data: (r.data as Record<string, unknown>[]).filter((l) => post.every((f) => f(l))) });
          return ok(r);
        }, ko),
      };
      return enveloppe;
    },
  } as unknown as ClientMissionCarte;
}

/** Monde d'une mission de fond : base fictive, horloge, port du chat (lancement). */
function monde() {
  const h = { t: T0 };
  const horloge = () => h.t;
  const base = new BaseFictive({ soldes: { [U]: 100_000 }, maintenant: horloge });
  const db = client(base);
  const port = (cle: string) => new PortFacturationSupabase(db, { userId: U, cleMission: cle, objectif: 'Mission de test', adresse: 'Ascain (FICTIF)', horloge });
  const point = () => lirePoint(base.missions[0].etat);
  const statut = (c: string) => base.modules.find((x) => x.module_code === c)?.statut;
  /** Une tranche de la route planifiée (mêmes appels que routeMissionDeFond), issue publiée capturée. */
  const route = async (construire: (m: MissionDeFond) => Promise<ConstructionMission> | ConstructionMission) => {
    const publies: Array<{ m: MissionDeFond; issue: IssueFond }> = [];
    const b = await avancerMissionsDeFond({ db, lire: env([ASYNC]), horloge, construire, publier: (m, issue) => { publies.push({ m, issue }); return Promise.resolve(); }, porteur: 'test' });
    return { b, publies };
  };
  return { h, horloge, base, db, port, point, statut, route };
}


test('mode fond RÉEL : M06 en panne en tranche 1 → M13 et M17 démarrés (réserve gardée dans le point) ; la route planifiée livre M13 puis M17 sous réserve', async () => {
  const avant = { a: process.env[INTERRUPTEUR_M13_SANS_M06], b: process.env[INTERRUPTEUR_M17_SOUS_RESERVE] };
  process.env[INTERRUPTEUR_M13_SANS_M06] = 'actif';
  process.env[INTERRUPTEUR_M17_SOUS_RESERVE] = 'actif';
  try {
    const w = monde();
    const cle = 'm17r-fond';
    const { devis, validation } = lancement();
    const ex = executants({ m17: true, m13b: false });
    const m06: Executeur = async (c) => { try { return await ex.M06!(c); } finally { w.h.t += 120_000; } };
    const construction: ConstructionMission = { executeurs: { ...ex, M06: m06 }, prealables: prealables() };
    const i1 = await lancerMissionDeFond({ db: w.db, port: w.port(cle), validation, devis, construction, horloge: w.horloge, saisies: SOUHAIT });
    assert.equal(i1.rapport.statut, 'a_suivre', i1.rapport.journal.join('\n'));
    assert.equal(w.statut('M06'), 'rembourse');
    assert.equal(w.statut('M13'), 'en_cours');
    assert.equal(w.statut('M17'), 'en_cours', 'M17 démarré sous réserve avant la panne de M06');
    assert.deepEqual(w.point()!.saisies[CLE_SOUS_RESERVE], { modules: ['M17'], amont: 'M13', origine: 'M06', raison: RAISON });
    w.h.t += 60_000;
    const { b, publies } = await w.route(() => construction);
    assert.deepEqual(b.erreurs, []);
    assert.equal(w.statut('M13'), 'livre');
    assert.equal(w.statut('M17'), 'livre');
    const issue = publies[0].issue;
    assert.equal(issue.rapport.statut, 'terminee');
    assert.match(issue.rapport.journal.join('\n'), /M17 : poursuivi sous réserve/);
    assert.equal((projetMissionDuRapport(issue.rapport.donneesLivrees)!.programme_non_verifie)!.raison_m06, RAISON);
  } finally {
    if (avant.a === undefined) delete process.env[INTERRUPTEUR_M13_SANS_M06]; else process.env[INTERRUPTEUR_M13_SANS_M06] = avant.a;
    if (avant.b === undefined) delete process.env[INTERRUPTEUR_M17_SOUS_RESERVE]; else process.env[INTERRUPTEUR_M17_SOUS_RESERVE] = avant.b;
  }
});

test('mode fond RÉEL, interrupteur M17 éteint : M17 retiré avec M06, point de reprise sans « sous_reserve »', async () => {
  const avant = process.env[INTERRUPTEUR_M13_SANS_M06];
  process.env[INTERRUPTEUR_M13_SANS_M06] = 'actif';
  try {
    const w = monde();
    const { devis, validation } = lancement();
    const ex = executants({ m17: false, m13b: false });
    const m06: Executeur = async (c) => { try { return await ex.M06!(c); } finally { w.h.t += 120_000; } };
    const i1 = await lancerMissionDeFond({ db: w.db, port: w.port('m17r-fond-eteint'), validation, devis, construction: { executeurs: { ...ex, M06: m06 }, prealables: prealables() }, horloge: w.horloge, saisies: SOUHAIT });
    assert.equal(i1.rapport.statut, 'a_suivre');
    assert.notEqual(w.statut('M17'), 'en_cours');
    assert.equal(CLE_SOUS_RESERVE in w.point()!.saisies, false);
  } finally {
    if (avant === undefined) delete process.env[INTERRUPTEUR_M13_SANS_M06]; else process.env[INTERRUPTEUR_M13_SANS_M06] = avant;
  }
});

// ── Lot 2 : M13b trésorerie (programme Ascain type) ──────────────────────────

test('M13b « bientôt » dans la grille active : pré-vol inchangé, allumé ou éteint (M13b jamais listé, jamais vendu)', () => {
  assert.equal(moduleMission('M13b')?.statutOffre, 'bientot', 'la grille n’est pas changée par ce lot');
  for (const lire of [() => undefined, ACTIF(INTERRUPTEUR_M13B_TRESORERIE)]) {
    for (const sv of [{ urbanisme: true, risques: true, dvf: true }, { urbanisme: false, risques: false, dvf: false }]) {
      assert.ok(!modulesImpossiblesServeur(sv, lire).some((x) => x.code === 'M13b'));
    }
  }
});

test('M13b ÉTEINT : aucun exécutant, aucun préalable, M13 sans `entrees_tresorerie`', () => {
  const reels = executeursReels({ appeler: aucunOutil, adresse: null, lire: () => undefined });
  assert.equal(reels.M13b, undefined);
  assert.equal(prealables(false).M13b, undefined);
});

test('M13b ALLUMÉ, programme Ascain type (12 logements, M13 sans M06) : plan mensuel, besoin maximal, TRI fonds propres, R261-14 — même bilan que M13, réserve dite', async () => {
  const { rapport, ligne } = await mission({ m17: true, m13b: true, sousReserve: ['M13b', 'M17'] });
  assert.equal(ligne('M13').statut, 'livre');
  assert.equal(ligne('M17').statut, 'livre');
  const d13 = rapport.donneesLivrees!.M13 as any;
  assert.ok(d13.entrees_tresorerie, 'M13 garde ses entrées pour M13b');
  assert.equal(d13.entrees_tresorerie.foncier, 'charge_admissible');
  // M13b (fermé dans la grille : appelé ici directement, comme le fera la mission quand la grille l'ouvrira).
  const livres = new Map(Object.entries(rapport.donneesLivrees!).map(([k, v]) => [k, { blocs: [{ type: 'texte', markdown: 'x' } as Bloc], artefacts: ['a'], donnees: v }])) as any;
  const res = await executeurM13b()({ ligne: {} as any, livres, montrerPartiel: async () => {} });
  assert.equal(validerMessageBlocs({ version: 1, blocs: res.blocs }).ok, true);
  const t = (res.donnees as any).tresorerie;
  assert.ok(t.duree_operation_mois > 12);
  assert.ok(t.besoin_max_tresorerie_eur > 0);
  assert.ok(t.credit_max_encours_eur >= 0);
  assert.ok('valeur_pct' in t.tri_fonds_propres);
  assert.ok((res.donnees as any).mois >= t.duree_operation_mois, 'un mois par ligne, livraison comprise');
  const md = texteDe(res.blocs);
  assert.match(md, /Plan de trésorerie mensuel — SOUS RÉSERVE \(programme non vérifié\)/);
  assert.ok(md.includes(texteReserveProgramme(RAISON)));
  assert.match(md, /Besoin maximal de trésorerie/);
  assert.match(md, /TRI des fonds propres/);
  assert.match(md, /R261-14/);
  assert.match(md, /Garantie financière d’achèvement : non saisi : 0 € — à chiffrer/);
  assert.equal((res.donnees as any).programme_non_verifie.raison_m06, RAISON);
  // Saisies banque (lecture partagée lireEntreesBanque) : GFA 1 % du CA HT et apport 300 000 € → coût augmenté, dit.
  const pre = await prealableM13b({ ligne: {} as any, livres, saisies: { garantie_financiere_achevement_pct_ca_ht: 1, fonds_propres_eur: 300_000, appels_fonds_vefa: 'nimporte' } });
  assert.deepEqual((pre as any).invalides, ['appels_fonds_vefa']);
  const res2 = await executeurM13b()({ ligne: {} as any, livres, prealable: pre, montrerPartiel: async () => {} });
  const md2 = texteDe(res2.blocs);
  assert.match(md2, /Avec vos saisies banque : coût/);
  assert.doesNotMatch(md2, /Garantie financière d’achèvement : non saisi/);
  assert.match(md2, /Valeurs saisies illisibles, non prises : appels_fonds_vefa/);
  assert.equal(await prealableM13b({ ligne: {} as any, livres, saisies: {} }), undefined);
});

test('M13b : bilan rejoué différent de celui de M13 → panne (jamais deux bilans) ; M13 sans entrées → panne', async () => {
  const { rapport } = await mission({ m17: false, m13b: true, sousReserve: ['M13b'] });
  const d13 = { ...(rapport.donneesLivrees!.M13 as any) };
  const mk = (d: any) => new Map<CodeModule, ResultatModule>([['M13', { blocs: [{ type: 'texte', markdown: 'x' } as Bloc], artefacts: ['a'], donnees: d }]]);
  const c = (d: any) => ({ ligne: {} as any, livres: mk(d), montrerPartiel: async () => {} });
  await assert.rejects(executeurM13b()(c({ ...d13, bilan_programme: { ...d13.bilan_programme, data: { ...d13.bilan_programme.data, resultat_eur: 1 } } })), /ne redonne pas celui de M13/);
  await assert.rejects(executeurM13b()(c({ ...d13, entrees_tresorerie: undefined })), /entrées du bilan de M13 non transmises/);
  // JSON aller-retour (données de reprise stockées en base) : même trésorerie.
  const a = await executeurM13b()(c(d13));
  const b = await executeurM13b()(c(JSON.parse(JSON.stringify(d13))));
  assert.deepEqual(a, b);
});
