// supabase/functions/copilot-chat/agent/mission-fond-2.test.ts
// MISSION-FOND-2 — la mission à la carte prête pour le mode « en arrière-plan » (COPILOT_MISSION_ASYNC, ÉTEINT), chaque
// trou relevé par les agents précédents REJOUÉ EN MODE FOND, de bout en bout : première tranche du chat
// (lancerMissionDeFond, ou l'enveloppe réelle avecMissionDeFond), puis tranche(s) de la route planifiée
// (avancerMissionsDeFond, et construireMissionDeFond pour la route réelle), point de reprise relu en base entre deux
// tranches. Faux client Supabase en mémoire (mission-carte/__outils__/baseFictive.ts) : aucune base, aucun réseau.
//   1. § 5.2 de MISSION-ASYNC-1 : fin de mission en tâche de fond → carte « Ouvrir la maquette 3D » ET bons de M14 / M15
//      publiés, même remis dans une tranche antérieure ; donneesLivrees / aLaLivraison sur plusieurs tranches ;
//   2. D-M02-4 (LECTURE-M02-1) : M02 lu dans la PREMIÈRE tranche (chat, session) ; route planifiée : panne motivée ;
//   3. D-MS1-6 (MISSION-SUITE-1) : M13 poursuivi sans M06 relu entre deux tranches (livré, plus remboursé) ;
//   4. PLANS-MOTEUR-2 : M08 / M12a / M12b de la maquette proposée exécutés par la ROUTE planifiée réelle ;
//   5. interrupteurs éteints : sorties d'avant (même objet, mêmes données, aucun ajout au point de reprise).
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test supabase/functions/copilot-chat/agent/mission-fond-2.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { MODULES_MISSION, type CodeModule, type ModuleMission } from '../../_shared/billing/catalogue.ts';
import { DEPENDANCES_M12B_K } from '../../_shared/billing/grille-2026-12-k.ts';
import type { Bloc } from '../../_shared/conversation/blocs.ts';
import { devisDeSelection, type ValidationMission } from '../../_shared/mission-carte/configurateur.ts';
import { PanneModule, type ContexteExecution, type Executeur, type Executeurs, type ResultatModule } from '../../_shared/mission-carte/execution.ts';
import { BaseFictive } from '../../_shared/mission-carte/__outils__/baseFictive.ts';
import type { Chercher } from '../../_shared/mission-carte/parcelle-cadastrale.ts';
import { PortFacturationSupabase, type ClientMissionCarte } from '../../_shared/mission-carte/port-supabase.ts';
import { CLE_LOGEMENTS_SOUHAITES, CLE_SANS_AMONT, INTERRUPTEUR_M13_SANS_M06 } from '../../_shared/mission-carte/sans-amont.ts';
import { clientFictif, type Tables } from '../../_shared/mission-file/__outils__/tablesFictives.ts';
import { avancerMissionsDeFond, lancerMissionDeFond, type ConstructionMission, type IssueFond } from '../../_shared/mission-file/fond.ts';
import { CLE_POINT, lirePoint, nouveauPoint } from '../../_shared/mission-file/point.ts';
import type { MissionDeFond } from '../../_shared/mission-file/supabase.ts';
import { avancerTranche, type DepotPoint } from '../../_shared/mission-file/tranche.ts';
import { VERSION_CHIFFRES } from '../../_shared/urbanisme/chiffres.ts';
import { traiterPlans } from '../../mission-plans-v1/logique.ts';
import type { DependancesMissionCarte } from './mission-carte.ts';
import { construireMissionDeFond, ligneOutilProjetMission, maquetteDeLIssue, publierDansConversation, type ExecuterEnMission } from './mission-fond.ts';
import { INTERRUPTEUR_MISSION_M02_LECTURE, RAISON_M02_FOND, avecMissionM02, executeursM02DeFond } from './mission-m02.ts';
import { executeurM07Maquette } from './mission-m07-maquette.ts';
import { INTERRUPTEUR_PLANS_MAQUETTE, produirePlansDistant } from './mission-plans-maquette.ts';
import { avecMissionDeFond } from './mission-fond.ts';
import { executeursRendusMaquette } from './mission-rendus-maquette.ts';
import { INTERRUPTEUR_M02_VERS_M06 } from './mission-suite-1.ts';
import { lireCarteMaquette3D } from '../../../../src/spaces/copilot/studio3d/carteMaquette3D.ts';
import { ASSIETTE_ASCAIN } from '../../../../src/lib/maquette3d/__fixtures__/convergence-3d/ascain.ts';

const T0 = Date.UTC(2026, 11, 17, 22, 0, 0);
const U = '00000000-0000-4000-8000-0000000f2001';
const CONV = '00000000-0000-4000-8000-0000000f2c01';
const IDU = '64065000AI0002';
const SECRET_BONS = 'secret-des-bons-de-test-mission-fond-2-assez-long';
const SECRET_FOND = 'secret-de-route-de-test-0123456789-abcdefghij';
const env = (noms: readonly string[], extra: Record<string, string> = {}) => (k: string) => (noms.includes(k) ? 'actif' : extra[k]);
const ASYNC = 'COPILOT_MISSION_ASYNC';

// ── Monde : catalogue du code avec les modules du test ouverts (M12b dépend de M07 : grille 2026-12-k) ──────────
const OUVERTS: readonly ModuleMission[] = MODULES_MISSION.map((m) => ({
  ...m, statutOffre: 'disponible' as const, ...(m.code === 'M12b' ? { dependances: [...DEPENDANCES_M12B_K] } : {}),
}));
const GRILLE = { version: 'test-mission-fond-2', modules: OUVERTS, packs: [] };
function lancement(selection: CodeModule[], cle: string, quantites?: Partial<Record<CodeModule, number>>) {
  const devis = devisDeSelection(selection, { maintenant: T0, grille: GRILLE, ...(quantites ? { quantites } : {}) });
  assert.deepEqual(devis.erreurs ?? [], [], 'devis du test valide');
  const validation: ValidationMission = { missionId: cle, selection, totalJetons: devis.total_jetons, versionGrille: devis.version_grille, empreinteCatalogue: devis.empreinte_catalogue, adresse: 'Ascain (FICTIF)' };
  return { devis, validation };
}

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

const R = (code: string, donnees: Record<string, unknown> = {}): ResultatModule => ({ blocs: [{ type: 'texte', markdown: `Résultat de test ${code}`, resume: code }], artefacts: [`test:${code}`], donnees: { code, ...donnees } });
const double = (code: string, donnees?: Record<string, unknown>): Executeur => async () => R(code, donnees);
/** Exécutant qui fait passer l'horloge au-delà de l'échéance de la tranche APRÈS lui (fin de tranche réelle). */
const puisFinDeTranche = (ex: Executeur, h: { t: number }): Executeur => async (c) => { try { return await ex(c); } finally { h.t += 120_000; } };
const markdowns = (blocs: readonly Bloc[]) => blocs.filter((b) => b.type === 'texte').map((b) => (b as { markdown: string }).markdown).join('\n');

// ── Maquette proposée RÉELLE (exécutant de M07, cadastre simulé : assiette d'Ascain, comme plans-moteur-2.test.ts) ──
function cadastre(): Chercher {
  const lon0 = -1.58, lat0 = 43.31, kx = 111_320 * Math.cos((lat0 * Math.PI) / 180), ky = 110_574;
  const anneau = [...ASSIETTE_ASCAIN, ASSIETTE_ASCAIN[0]].map(([x, y]) => [lon0 + x / kx, lat0 + y / ky]);
  return (async () => ({ ok: true, status: 200, json: async () => ({ features: [{ type: 'Feature', geometry: { type: 'Polygon', coordinates: [anneau] }, properties: { idu: IDU, nom_com: 'Ascain', contenance: 2349, section: 'AI', numero: '0002' } }] }) })) as Chercher;
}
const SRC = { document: 'PLU d’Ascain', article: 'UC 10', page: 42, extrait: 'fictif', lien: null };
const CHIFFRES = {
  version: VERSION_CHIFFRES, mention: 'fictif', non_chiffres: [],
  hauteur_max_m: { valeur: 7, source: SRC, origine: 'regle_extraite', reserves: [], reference: 'egout', mesure_citee: '7 m à l’égout' },
  niveaux_max: null, emprise_max_pct: { valeur: 40, source: SRC, origine: 'regle_extraite', reserves: [] }, recul_voie_m: null,
  recul_limites_m: { valeur: 3, type: 'fixe', formule: null, prospect: null, mesure: null, source: SRC, origine: 'regle_extraite', reserves: [] },
  cos: null, pleine_terre_pct: { valeur: 35, source: SRC, origine: 'regle_extraite', reserves: [] },
};
const AMONT: Record<string, Record<string, unknown>> = {
  M01: { idu: IDU, commune: 'Ascain', code_insee: '64065', lat: 43.31, lng: -1.58, contenance_m2: 2349, adresse: 'Ascain' },
  M03: { hauteur_max_m: 7, emprise_max_m2: 939, surface_terrain_m2: 2349, chiffres: CHIFFRES, niveaux: 2 },
  M06: { sdp_m2: 1095, shab_m2: 855, logements: 12, niveaux_lus: 2, niveaux: 2 },
};
const amont = (): Executeurs => ({ M01: double('M01', AMONT.M01), M03: double('M03', AMONT.M03), M06: double('M06', AMONT.M06) });

class DepotMemoire implements DepotPoint {
  json: string | null = null;
  lire() { return Promise.resolve(this.json ? lirePoint({ [CLE_POINT]: JSON.parse(this.json) }) : null); }
  ecrire(json: string) { this.json = json; return Promise.resolve(); }
}

// ═══ 1. § 5.2 de MISSION-ASYNC-1 : carte de la maquette et bons publiés en fin de mission de fond ═══════════════

test('§ 5.2 · fin de mission EN TÂCHE DE FOND : carte « Ouvrir la maquette 3D » + bons de M14 (tranche 1) et M15 (tranche 2) publiés ; données livrées de toutes les tranches', async () => {
  const w = monde();
  const cle = 'mf2-bons';
  const { devis, validation } = lancement(['M01', 'M03', 'M06', 'M07', 'M14', 'M15'], cle, { M14: 2 });
  const bons = (missionId: string) => executeursRendusMaquette({ images: true, film: true }, { userId: U, missionId, secret: SECRET_BONS, maintenant: w.horloge });
  const b = bons(cle);
  const construction: ConstructionMission = {
    executeurs: { ...amont(), M07: executeurM07Maquette(cadastre()), M14: puisFinDeTranche(b.M14!, w.h), M15: b.M15! },
    prealables: { M14: async () => ({ images: { vues: ['facade', 'jardin'] } }) },
  };
  // Tranche 1 (chat) : M01…M07 livrés, bon de M14 remis, puis la tranche s'épuise → M15 « à suivre ».
  const i1 = await lancerMissionDeFond({ db: w.db, port: w.port(cle), validation, devis, construction, horloge: w.horloge });
  assert.equal(i1.rapport.statut, 'a_suivre', i1.rapport.journal.join('\n'));
  assert.equal(w.statut('M07'), 'livre');
  assert.equal(w.statut('M14'), 'rembourse', 'bon remis : rien débité dans la mission');
  assert.equal(w.statut('M15'), 'devis', 'M15 pas encore démarré');
  const p1 = w.point()!;
  assert.deepEqual(Object.keys(p1.a_la_livraison ?? {}), ['M14'], 'bon de M14 gardé dans le point de reprise (relu en base)');
  assert.match(markdowns(i1.blocs), /Images du projet — à lancer depuis la maquette 3D/, 'bouton de M14 montré dès l’avancement');

  // Tranche 2 (route planifiée) : M15 → bon remis → mission close et publiée.
  w.h.t += 60_000;
  const { b: b2, publies } = await w.route(() => ({ executeurs: { ...amont(), M15: bons(cle).M15! } }));
  assert.deepEqual(b2.erreurs, []);
  assert.equal(publies.length, 1);
  const { m, issue } = publies[0];
  assert.equal(issue.rapport.statut, 'terminee');
  assert.deepEqual(Object.keys(issue.rapport.aLaLivraison ?? {}).sort(), ['M14', 'M15'], 'bons de TOUTES les tranches');
  assert.ok(issue.rapport.donneesLivrees?.M07, 'données de M07 (livré en tranche 1) présentes en tranche 2');
  assert.deepEqual(Object.keys(issue.rapport.donneesLivrees ?? {}).sort(), ['M01', 'M03', 'M06', 'M07']);
  const texte = markdowns(issue.blocs);
  assert.match(texte, /Images du projet — à lancer depuis la maquette 3D/);
  assert.match(texte, /Film du projet — à lancer depuis la maquette 3D/);
  assert.match(texte, /Récapitulatif de la mission/);

  // Publication : message + ligne « mission_carte » portant la carte de M07 et ses deux bons (lue par le site).
  const t: Tables = { copilot_conversations: [{ id: CONV, user_id: U }] };
  await publierDansConversation(clientFictif(t) as unknown as ClientMissionCarte, { ...m, conversation_id: CONV }, issue);
  assert.equal(t.copilot_messages?.length, 1);
  assert.equal(t.copilot_tool_calls?.length, 1, 'ligne d’outil écrite (avant : rien, la carte était perdue)');
  const sortie = t.copilot_tool_calls![0].tool_output as { data: Record<string, unknown> };
  assert.equal(sortie.data.projet_mission, undefined, 'ni M17 ni M18 : pas de projet_mission');
  const carte = sortie.data.maquette_3d as { module: string; panneau?: string; rendus?: Array<{ module: string }> };
  assert.equal(carte.module, 'M07');
  assert.equal(carte.panneau, 'pro');
  assert.deepEqual(carte.rendus?.map((x) => x.module), ['M14', 'M15']);
  assert.equal(t.copilot_tool_calls![0].message_id, t.copilot_messages![0].id);
  const site = lireCarteMaquette3D({ id: 'tc-1', name: 'mission_carte', status: 'success', output: sortie });
  assert.ok(site?.proposition, 'le site relit la proposition de la carte publiée');
  assert.deepEqual(site?.bons?.map((x) => x.module), ['M14', 'M15'], 'le site relit les deux bons');
  // Débit : M14 / M15 jamais débités dans la mission ; le reste rendu.
  assert.equal(w.base.comptes.get(U), 100_000 - devis.lignes.filter((l) => ['M01', 'M03', 'M06', 'M07'].includes(l.code)).reduce((s, l) => s + l.prix_jetons, 0));
});

test('§ 5.2 · point de reprise relu en JSON entre deux tranches (coupure) : le bon remis survit ; carte publiée identique à celle du chemin synchrone', async () => {
  const cle = 'mf2-json';
  const { devis } = lancement(['M01', 'M03', 'M06', 'M07', 'M15'], cle);
  const port = new (await import('../../_shared/mission-carte/execution.ts')).PortFacturationMemoire(100_000, () => T0);
  port.reserver(devis);
  const depot = new DepotMemoire();
  const h = { t: T0 };
  const b = executeursRendusMaquette({ images: false, film: true }, { userId: U, missionId: cle, secret: SECRET_BONS, maintenant: () => T0 });
  const executeurs = { ...amont(), M07: puisFinDeTranche(executeurM07Maquette(cadastre()), h), M15: b.M15! };
  const r1 = await avancerTranche({ port, depot, point: nouveauPoint({ cleMission: cle, adresse: null, devis, maintenant: T0 }), executeurs, horloge: () => h.t, budgetMs: 60_000 });
  assert.equal(r1.rapport.statut, 'a_suivre');
  const r2 = await avancerTranche({ port, depot, point: (await depot.lire())!, executeurs, horloge: () => h.t, budgetMs: 600_000 });
  assert.equal(r2.rapport.statut, 'terminee');
  const carte = maquetteDeLIssue({ rapport: r2.rapport });
  assert.deepEqual(carte?.rendus?.map((x) => x.module), ['M15']);
  // Relecture JSON (coupure entre deux tranches) : bons et données gardés.
  const relu = (await depot.lire())!;
  assert.deepEqual(Object.keys(relu.a_la_livraison ?? {}), ['M15']);
  // Chemin synchrone de référence (executerMission d'un seul tenant) : même carte, mêmes bons.
  const { executerMission, PortFacturationMemoire } = await import('../../_shared/mission-carte/execution.ts');
  const ref = await executerMission({ devis, validation: { missionId: cle, selection: devis.lignes.map((l) => l.code), totalJetons: devis.total_jetons, versionGrille: devis.version_grille, empreinteCatalogue: devis.empreinte_catalogue }, executeurs: { ...amont(), M07: executeurM07Maquette(cadastre()), M15: b.M15! }, port: new PortFacturationMemoire(100_000, () => T0), maintenant: T0 });
  const carteRef = maquetteDeLIssue({ rapport: ref });
  assert.deepEqual(carte, carteRef, 'mode fond (2 tranches) = mode synchrone (un seul tenant)');
});

test('§ 5.2 · éteint / sans bon ni M07 maquette : publication d’avant (aucune ligne d’outil), ligne d’outil identique à l’octet quand seul projet_mission existe', async () => {
  const { devis } = lancement(['M01'], 'mf2-sans');
  const point = nouveauPoint({ cleMission: 'mf2-sans', adresse: null, devis, maintenant: T0 });
  const m: MissionDeFond = { id: '00000000-0000-4000-8000-0000000f2a01', user_id: U, worker: null, bail_jusqu_a: null, conversation_id: CONV, projet_id: null, criteres: null, point };
  const issue: IssueFond = { rapport: { statut: 'terminee', raison: null, emissions: [], bilan: null, journal: [], donneesLivrees: { M01: { code: 'M01' } } }, point, etats: [], blocs: [] };
  assert.equal(maquetteDeLIssue(issue), null);
  const journal = { appels: [] as string[] };
  const t: Tables = { copilot_conversations: [{ id: CONV, user_id: U }] };
  await publierDansConversation(clientFictif(t, journal) as unknown as ClientMissionCarte, m, issue);
  assert.deepEqual(journal.appels, ['copilot_conversations.select', 'copilot_messages.insert'], 'aucune ligne d’outil, comme avant');
  // Ligne avec projet_mission seul : données d'avant (mêmes clés, même ordre).
  const pm = { parcelle: null } as never;
  const l = ligneOutilProjetMission(m, CONV, pm) as { tool_output: { data: Record<string, unknown> } };
  assert.deepEqual(Object.keys(l.tool_output.data), ['kind', 'operation', 'simulation', 'mission_id', 'projet_mission']);
  assert.deepEqual(ligneOutilProjetMission(m, CONV, pm, null), l);
});

// ═══ 2. D-M02-4 : M02 lu dans la première tranche (chat) ; route planifiée sans session : panne motivée ══════════

const PLAN = {
  status: 'ok', message: 'Plan lu.',
  data: { plan: { fichier: 'maison.dxf', format: 'DXF', statut: 'exploitable', niveaux: [{ libelle: 'RDC', emprise: { valeur: 96, nature: 'mesure' }, pieces: [{ nom: 'Séjour', surface: 32.5, nature: 'lu' }, { nom: 'T3', surface: 68, nature: 'lu' }] }] } },
};
const M02_ACTIF = [ASYNC, INTERRUPTEUR_MISSION_M02_LECTURE];

test('D-M02-4 · chat EN MODE FOND : M02 enveloppe le mode fond de l’extérieur et est quand même LU dans la première tranche (session du chat)', async () => {
  const w = monde();
  const cle = 'mf2-m02';
  const { devis, validation } = lancement(['M01', 'M02', 'M03'], cle);
  const appels: string[] = [];
  const deps = {
    reel: {
      userId: U, impossibles: [], creerPort: () => w.port(cle),
      executeurs: () => ({ M01: double('M01', AMONT.M01), M03: double('M03', AMONT.M03) }),
    },
  } as unknown as DependancesMissionCarte;
  // Même empilement qu'index.ts : avecMissionM02(avecMissionDeFond(dependancesReelles(…))).
  const lire = env(M02_ACTIF);
  const dehors = await avecMissionM02(avecMissionDeFond(deps, { admin: () => w.db, lire, horloge: w.horloge }), lire, {
    plans: async () => ({ chemins: [`${U}/brouillon-${U}/20261217-220000-maison.dxf`], noms: ['maison.dxf'] }),
    appeler: async (nom) => { appels.push(nom); return PLAN; },
  });
  const reel = dehors.reel!;
  assert.ok(reel.fond, 'mode fond posé (interrupteur allumé)');
  // Appel de mission-carte.ts (opération « valider ») : exécutants du mode réel COMPLET passés au lancement.
  const i = await reel.fond!.lancer(validation, devis, {}, { executeurs: reel.executeurs(validation) });
  assert.equal(i.rapport.statut, 'terminee', i.rapport.journal.join('\n'));
  assert.equal(w.statut('M02'), 'livre', 'M02 lu dans la première tranche (avant : « exécutant non branché », remboursé)');
  assert.deepEqual(appels, ['analyser_plan']);
  assert.match(markdowns(i.blocs), /Lecture du plan déposé/);
  // Sans les exécutants extérieurs (appel d'avant) : M02 n'a pas d'exécutant → remboursé. C'est le trou corrigé.
  const w2 = monde();
  const deps2 = { reel: { ...(deps.reel as object), creerPort: () => w2.port(cle) } } as unknown as DependancesMissionCarte;
  const dehors2 = await avecMissionM02(avecMissionDeFond(deps2, { admin: () => w2.db, lire, horloge: w2.horloge }), lire, { plans: async () => null, appeler: async () => PLAN });
  const i2 = await dehors2.reel!.fond!.lancer(validation, devis, {});
  assert.equal(i2.rapport.statut, 'terminee');
  assert.equal(w2.statut('M02'), 'rembourse');
  assert.match(String(w2.base.modules.find((x) => x.module_code === 'M02')?.raison), /Exécutant non branché/);
});

test('D-M02-4 · mission-carte.ts passe les exécutants et préalables du mode réel complet au lancement de fond (câblage)', () => {
  const src = readFileSync(new URL('./mission-carte.ts', import.meta.url), 'utf8');
  assert.match(src, /reel\.fond\.lancer\(validation, devis, \{[^\n]*\},\n\s*\/\/[^\n]*\n\s*\{ executeurs: reel\.executeurs\(validation\), \.\.\.\(reel\.prealables \? \{ prealables: reel\.prealables\(validation\) \} : \{\}\) \}\)/);
});

test('D-M02-4 · route planifiée (sans session) : M02 jamais lu, PANNE MOTIVÉE avant tout affichage (remboursé) ; M06 comparé au plan comme dans le chat ; éteint : même objet', async () => {
  const base: Executeurs = { M01: double('M01'), M06: double('M06') };
  assert.equal(executeursM02DeFond(base, env([ASYNC])), base, 'COPILOT_MISSION_M02_LECTURE éteint : même objet');
  const x = executeursM02DeFond(base, env(M02_ACTIF));
  assert.equal(x.M06, base.M06, 'M02_VERS_M06 éteint : M06 d’avant');
  await assert.rejects(x.M02!({} as ContexteExecution), (e: unknown) => e instanceof PanneModule && e.message === RAISON_M02_FOND);
  assert.notEqual(executeursM02DeFond(base, env([...M02_ACTIF, INTERRUPTEUR_M02_VERS_M06])).M06, base.M06, 'M06 comparé au plan lu');
  // Un M02 déjà présent n'est jamais remplacé.
  const avec = { ...base, M02: double('M02') };
  assert.equal(executeursM02DeFond(avec, env(M02_ACTIF)).M02, avec.M02);

  // Route réelle : M02 non fait au lancement (coupure) → remboursé avec la raison, M03 continue.
  const w = monde();
  const cle = 'mf2-m02-route';
  const { devis, validation } = lancement(['M01', 'M02', 'M03'], cle);
  const i1 = await lancerMissionDeFond({ db: w.db, port: w.port(cle), validation, devis, horloge: w.horloge, construction: { executeurs: { M01: puisFinDeTranche(double('M01', AMONT.M01), w.h) } } });
  assert.equal(i1.rapport.statut, 'a_suivre');
  const espion: string[] = [];
  const executer: ExecuterEnMission = (nom) => { espion.push(nom); return Promise.resolve({ status: 'ok', data: {} }); };
  const { b, publies } = await w.route(async (m) => {
    const c = await construireMissionDeFond(m, { db: w.db, lire: env(M02_ACTIF, { COPILOT_MISSION_FOND_SECRET: SECRET_FOND }), executer, horloge: w.horloge });
    return { ...c, executeurs: { ...c.executeurs, M03: double('M03', AMONT.M03) } };
  });
  assert.deepEqual(b.erreurs, []);
  assert.equal(w.statut('M02'), 'rembourse');
  assert.match(String(w.base.modules.find((x) => x.module_code === 'M02')?.raison), /lecture du plan se fait au lancement de la mission, dans le chat/);
  assert.equal(w.statut('M03'), 'livre');
  assert.deepEqual(espion, [], 'aucun outil appelé par la route pour M02 (analyser_plan jamais appelé sans session)');
  assert.match(markdowns(publies[0].issue.blocs), /Récapitulatif/);
});

// ═══ 3. D-MS1-6 : M13 poursuivi sans M06, relu entre deux tranches ════════════════════════════════════════════

test('D-MS1-6 · M06 en panne en tranche 1, la tranche s’épuise : M13 (programme souhaité) est LIVRÉ par la route planifiée, plus remboursé', async () => {
  const avant = process.env[INTERRUPTEUR_M13_SANS_M06];
  process.env[INTERRUPTEUR_M13_SANS_M06] = 'actif';
  try {
    const w = monde();
    const cle = 'mf2-suite';
    const { devis, validation } = lancement(['M01', 'M03', 'M06', 'M13'], cle);
    const vus: Array<Record<string, unknown> | undefined> = [];
    const m13: Executeur = async (c) => { vus.push(c.livres.get('M06')?.donnees as Record<string, unknown> | undefined); return R('M13'); };
    const m06: Executeur = puisFinDeTranche(async () => { throw new PanneModule('enveloppe constructible non calculée (test)'); }, w.h);
    const construction: ConstructionMission = { executeurs: { M01: double('M01'), M03: double('M03'), M06: m06, M13: m13 } };
    const i1 = await lancerMissionDeFond({ db: w.db, port: w.port(cle), validation, devis, construction, horloge: w.horloge, saisies: { [CLE_LOGEMENTS_SOUHAITES]: 12 } });
    assert.equal(i1.rapport.statut, 'a_suivre', i1.rapport.journal.join('\n'));
    assert.equal(w.statut('M06'), 'rembourse');
    assert.equal(w.statut('M13'), 'en_cours', 'M13 démarré sans M06, non fait (tranche écoulée)');
    assert.deepEqual(w.point()!.saisies[CLE_SANS_AMONT], { dependant: 'M13', amont: 'M06', raison: 'enveloppe constructible non calculée (test)' }, 'poursuite gardée dans le point de reprise');

    w.h.t += 60_000;
    const { b, publies } = await w.route(() => construction);
    assert.deepEqual(b.erreurs, [], 'avant : AMONT_NON_LIVRE à la reprise (tranche en erreur), ou M13 remboursé');
    assert.equal(w.statut('M13'), 'livre');
    assert.equal(vus.length, 1);
    assert.equal((vus[0]?.sans_m06 as { logements?: number } | undefined)?.logements, 12, 'M13 calculé sur le programme souhaité (12 logements)');
    assert.equal(publies[0].issue.rapport.statut, 'terminee');
    assert.match(publies[0].issue.rapport.journal.join('\n'), /M13 : poursuivi sans M06/);
    const debit = devis.lignes.filter((l) => ['M01', 'M03', 'M13'].includes(l.code)).reduce((s, l) => s + l.prix_jetons, 0);
    assert.equal(w.base.comptes.get(U), 100_000 - debit, 'M06 remboursé, M13 débité une fois');
  } finally {
    if (avant === undefined) delete process.env[INTERRUPTEUR_M13_SANS_M06]; else process.env[INTERRUPTEUR_M13_SANS_M06] = avant;
  }
});

test('D-MS1-6 · interrupteur COPILOT_MISSION_M13_SANS_M06 éteint : comportement d’avant (M13 retiré avec M06), point de reprise sans clé ajoutée', async () => {
  assert.notEqual(process.env[INTERRUPTEUR_M13_SANS_M06], 'actif');
  const w = monde();
  const cle = 'mf2-suite-eteint';
  const { devis, validation } = lancement(['M01', 'M03', 'M06', 'M13'], cle);
  const construction: ConstructionMission = { executeurs: { M01: double('M01'), M03: double('M03'), M06: async () => { throw new PanneModule('panne de test'); }, M13: double('M13') } };
  const i1 = await lancerMissionDeFond({ db: w.db, port: w.port(cle), validation, devis, construction, horloge: w.horloge, saisies: { [CLE_LOGEMENTS_SOUHAITES]: 12 } });
  assert.equal(i1.rapport.statut, 'terminee');
  assert.equal(w.statut('M13'), 'retire');
  const p = (w.base.missions[0].etat as Record<string, Record<string, unknown>>)[CLE_POINT];
  assert.deepEqual(Object.keys(p.saisies as object), [CLE_LOGEMENTS_SOUHAITES]);
  assert.equal('a_la_livraison' in p, false, 'aucune clé nouvelle dans le point de reprise');
});

// ═══ 4. PLANS-MOTEUR-2 : M08 / M12a / M12b exécutés par la route planifiée réelle ═══════════════════════════════

test('PLANS-MOTEUR-2 · M07 (maquette proposée) en tranche 1, M08 / M12a / M12b par la ROUTE planifiée réelle (construireMissionDeFond, option plansMaquette) ; carte publiée', async () => {
  const w = monde();
  const cle = 'mf2-plans';
  const { devis, validation } = lancement(['M01', 'M03', 'M06', 'M07', 'M08', 'M12a', 'M12b'], cle);
  const i1 = await lancerMissionDeFond({ db: w.db, port: w.port(cle), validation, devis, horloge: w.horloge, construction: { executeurs: { ...amont(), M07: puisFinDeTranche(executeurM07Maquette(cadastre()), w.h) } } });
  assert.equal(i1.rapport.statut, 'a_suivre');
  assert.equal(w.statut('M07'), 'livre');
  assert.equal(w.statut('M08'), 'devis', 'M08 pas encore démarré');

  // mission-plans-v1 EN PROCESSUS (traitement HTTP réel, dépôt en mémoire), comme plans-moteur-2.test.ts.
  const depot = new Map<string, { octets: Uint8Array; mime: string }>();
  const demandes: Array<{ user_id: string; livrables: string[] }> = [];
  const fetchLocal = (async (url: string, init: RequestInit) => {
    demandes.push(JSON.parse(String(init.body)));
    return traiterPlans(new Request(url, init), { estService: (r) => r.headers.get('authorization') === 'Bearer cle-de-service-de-test-0123456789', deposer: async (chemin, octets, mime) => { depot.set(chemin, { octets, mime }); } });
  }) as unknown as typeof fetch;
  const produirePlans = produirePlansDistant({ url: 'https://projet.supabase.co/', cle: 'cle-de-service-de-test-0123456789', fetch: fetchLocal });
  const lire = env([ASYNC, 'COPILOT_M07_MAQUETTE', 'COPILOT_MAQUETTE_3D', 'COPILOT_MISSION_M08', 'COPILOT_MISSION_M12', INTERRUPTEUR_PLANS_MAQUETTE], { COPILOT_MISSION_FOND_SECRET: SECRET_FOND });
  const espion: string[] = [];
  const executer: ExecuterEnMission = (nom) => { espion.push(nom); return Promise.resolve({ status: 'error', message: 'aucun outil attendu' }); };
  w.h.t += 60_000;
  const { b, publies } = await w.route((m) => construireMissionDeFond(m, { db: w.db, lire, executer, horloge: w.horloge, chercherCadastre: cadastre(), produirePlans }));
  assert.deepEqual(b.erreurs, []);
  for (const c of ['M08', 'M12a', 'M12b']) assert.equal(w.statut(c), 'livre', `${c} livré par la route planifiée`);
  assert.deepEqual(espion, [], 'aucun outil du chat appelé');
  assert.deepEqual(demandes.map((d) => d.livrables), [['plans'], ['chiffrage'], ['chiffrage', 'dpgf']]);
  assert.ok(demandes.every((d) => d.user_id === U), 'fichiers déposés au nom du PROPRIÉTAIRE de la mission (identité relue en base)');
  assert.ok([...depot.keys()].every((k) => k.startsWith(`${U}/missions/plans-maquette/`)));
  const issue = publies[0].issue;
  assert.equal(issue.rapport.statut, 'terminee');
  assert.equal((issue.rapport.donneesLivrees?.M12a?.chiffrage as { source?: string } | undefined)?.source, 'bareme_maquette');
  assert.equal(maquetteDeLIssue(issue)?.module, 'M07', 'carte « Ouvrir la maquette 3D » de M07 (tranche 1) publiée en fin de route');
  // Interrupteur des plans éteint : exécutants de M08 / M12 d'avant (service moteur), aucun appel au service des plans.
  const m = { id: String(w.base.missions[0].id), user_id: U, worker: null, bail_jusqu_a: null, conversation_id: null, projet_id: null, criteres: { cle_mission: cle }, point: w.point()! };
  const c0 = await construireMissionDeFond(m, { db: w.db, lire: env([ASYNC, 'COPILOT_M07_MAQUETTE', 'COPILOT_MAQUETTE_3D', 'COPILOT_MISSION_M08', 'COPILOT_MISSION_M12']), executer, produirePlans });
  const { executeurM08 } = await import('./mission-m08.ts');
  assert.equal(c0.executeurs.M08, executeurM08);
});
