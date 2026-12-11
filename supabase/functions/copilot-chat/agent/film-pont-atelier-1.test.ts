// FILM-PONT-ATELIER-1 (décision D-FM-2) — version de l'Atelier 3D choisie AU DEVIS pour le film (M15), derrière
// COPILOT_MISSION_FILM (éteint par défaut). Aucun réseau, aucune base, aucun modèle ; identifiants et chemins d'ESSAI
// (aucune donnée réelle).
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/agent/film-pont-atelier-1.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { validerMessageBlocs, type BlocConfigurateurMission } from '../../_shared/conversation/blocs.ts';
import { grilleFilm } from '../../_shared/billing/grille-film.ts';
import {
  CONSIGNE_ATELIER_FILM, consigneModuleImpossible, devisDeSelection, lireValidation, messageValidation, versionAtelierParDefaut, versionAtelierRequise,
  type ValidationMission,
} from '../../_shared/mission-carte/configurateur.ts';
import { PanneModule, PortFacturationMemoire, type ContexteExecution } from '../../_shared/mission-carte/execution.ts';
import type { ClientMissionCarte } from '../../_shared/mission-carte/port-supabase.ts';
import type { DevisMission } from '../../_shared/billing/mission.ts';
import { scenarioEssai } from '../../_shared/mission-file/__outils__/filmFictif.ts';
import { clientFictif, type Tables } from '../../_shared/mission-file/__outils__/tablesFictives.ts';
import { executeurFilm, lireChoixFilm, prealableFilm } from '../../_shared/mission-file/filmMission.ts';
import { identiteDeMission } from '../../_shared/mission-file/identite.ts';
import {
  RAISON_SANS_VERSION_ATELIER, RAISON_VERSIONS_ILLISIBLES, choisirVersionAtelier, cleVersionAtelier, lireCleVersionAtelier, listerVersionsAtelier,
  versionsAtelierDevis, type ClientVersionsAtelier, type VersionAtelier,
} from '../../_shared/mission-file/versionsAtelier.ts';
import { empreinteScenario } from '../../../../src/lib/studio/scenarioFilm.ts';
import { executerOutilMissionCarte, type DependancesMissionCarte, type ModeReelMissionCarte } from './mission-carte.ts';
import { avecMissionM07 } from './mission-m07.ts';
import { avecMissionFilm, type SourceScenariosFilm } from './mission-film.ts';

const T0 = Date.UTC(2026, 11, 11, 9, 0, 0);
const U = '00000000-0000-4000-8000-0000000000a1';
const AUTRE = '00000000-0000-4000-8000-0000000000a2';
const CONV = '00000000-0000-4000-8000-0000000000c1';
const CONV2 = '00000000-0000-4000-8000-0000000000c2';
const M_CONC = '00000000-0000-4000-8000-00000000d001'; // mission de conception de la conversation
const M_CARTE = '00000000-0000-4000-8000-00000000d002'; // mission à la carte de la conversation (origine d'une conception fille)
const M_AILLEURS = '00000000-0000-4000-8000-00000000d003'; // mission d'une autre conversation
const C1 = '00000000-0000-4000-8000-00000000e001';
const C2 = '00000000-0000-4000-8000-00000000e002';
const C3 = '00000000-0000-4000-8000-00000000e003';
const C_ARCH = '00000000-0000-4000-8000-00000000e004';
const ref = (u: string, c: string, n: number) => `${u}/${c}/modele-v${n}.mstudio.json`;
const ADRESSE = '3 rue FICTIVE, 00000 Essai';
const TOUT = { COPILOT_MISSION_FILM: 'actif', COPILOT_MISSION_M07: 'actif', COPILOT_MISSION_ASYNC: 'actif', COPILOT_MISSION_MOTEUR_DOSSIER: 'actif', PROJET_CORE_ACCEPTER_V2: '1', COPILOT_MISSION_FOND_SECRET: 'y'.repeat(40) } as Record<string, string>;
const env = () => (k: string) => TOUT[k];

// ── Faux client (sous-ensemble de supabase-js utilisé par listerVersionsAtelier : eq, neq, in, not is null, order, limit) ──
type Obj = Record<string, unknown>;
function clientLecture(t: Record<string, Obj[]>, panne?: string): ClientVersionsAtelier {
  return {
    from(table: string) {
      const f: ((l: Obj) => boolean)[] = [];
      let tri: { c: string; asc: boolean } | null = null, lim = Infinity;
      const q: Obj = {
        select: () => q,
        eq: (c: string, v: unknown) => { f.push((l) => l[c] === v); return q; },
        neq: (c: string, v: unknown) => { f.push((l) => l[c] !== v); return q; },
        in: (c: string, v: unknown[]) => { f.push((l) => v.includes(l[c])); return q; },
        not: (c: string, op: string, v: unknown) => { if (op === 'is' && v === null) f.push((l) => l[c] !== null && l[c] !== undefined); return q; },
        order: (c: string, o?: { ascending?: boolean }) => { tri = { c, asc: o?.ascending !== false }; return q; },
        limit: (n: number) => { lim = n; return q; },
        then: (ok: (r: unknown) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve().then(() => {
          if (panne === table) return { data: null, error: { message: 'panne simulée' } };
          let d = (t[table] ?? []).filter((l) => f.every((x) => x(l)));
          if (tri) { const { c, asc } = tri; d = [...d].sort((a, b) => (String(a[c]) < String(b[c]) ? -1 : String(a[c]) > String(b[c]) ? 1 : 0) * (asc ? 1 : -1)); }
          return { data: d.slice(0, lim).map((l) => ({ ...l })), error: null };
        }).then(ok, ko),
      };
      return q;
    },
  };
}

function tablesProjet(): Record<string, Obj[]> {
  return {
    agent_missions: [
      { id: M_CONC, user_id: U, conversation_id: CONV }, { id: M_CARTE, user_id: U, conversation_id: CONV },
      { id: M_AILLEURS, user_id: U, conversation_id: CONV2 },
    ],
    agent_conceptions: [
      { id: C1, user_id: U, mission_id: M_CONC, mission_origine_id: null, idu: '00000000AA0001', commune: 'Essai', statut: 'pret' },
      { id: C2, user_id: U, mission_id: null, mission_origine_id: M_CARTE, idu: '00000000AA0002', commune: null, statut: 'regles' },
      { id: C3, user_id: U, mission_id: M_AILLEURS, mission_origine_id: null, idu: '00000000AA0003', commune: 'Ailleurs', statut: 'pret' },
      { id: C_ARCH, user_id: U, mission_id: M_CONC, mission_origine_id: null, idu: '00000000AA0004', commune: 'Archive', statut: 'archive' },
    ],
    agent_conception_versions: [
      { user_id: U, conception_id: C1, n: 1, modele_ref: ref(U, C1, 1), cree_le: '2026-12-01T10:00:00Z', resume: 'Version enregistrée depuis l’Atelier 3D' },
      { user_id: U, conception_id: C1, n: 2, modele_ref: ref(U, C1, 2), cree_le: '2026-12-05T10:00:00Z', resume: null },
      { user_id: U, conception_id: C2, n: 1, modele_ref: ref(U, C2, 1), cree_le: '2026-12-08T10:00:00Z', resume: null },
      { user_id: U, conception_id: C1, n: 3, modele_ref: null, cree_le: '2026-12-09T10:00:00Z', resume: 'sans modèle : non filmable' },
      { user_id: U, conception_id: C1, n: 4, modele_ref: ref(AUTRE, C1, 4), cree_le: '2026-12-10T10:00:00Z', resume: 'hors du dossier du propriétaire' },
      { user_id: U, conception_id: C3, n: 1, modele_ref: ref(U, C3, 1), cree_le: '2026-12-10T11:00:00Z', resume: 'autre conversation' },
      { user_id: U, conception_id: C_ARCH, n: 1, modele_ref: ref(U, C_ARCH, 1), cree_le: '2026-12-10T12:00:00Z', resume: 'conception archivée' },
      { user_id: AUTRE, conception_id: C1, n: 9, modele_ref: ref(AUTRE, C1, 9), cree_le: '2026-12-10T13:00:00Z', resume: 'autre utilisateur' },
    ],
  };
}

// ── Outil mission_carte (mode réel, tâche de fond simulée qui s'arrête au lancement) ──
interface Lance { devis: DevisMission; saisies: Readonly<Record<string, unknown>> }
function deps(lances: Lance[]): DependancesMissionCarte {
  let n = 0;
  const reel: ModeReelMissionCarte = {
    userId: U, lireSolde: () => Promise.resolve(50_000), creerPort: () => new PortFacturationMemoire(50_000, () => T0),
    executeurs: () => ({}), impossibles: [], prealables: () => ({}),
    fond: {
      lancer: (_v, devis, saisies) => {
        lances.push({ devis, saisies });
        return Promise.resolve({ rapport: { statut: 'refusee', raison: 'arrêt du test après le lancement', emissions: [], bilan: null, journal: [] }, point: null as never, etats: [], blocs: [] });
      },
      reprendre: () => Promise.resolve(null),
    },
  };
  return { maintenant: () => T0, nouvelId: () => `mc-pont-${++n}`, reel };
}
const SOURCE: SourceScenariosFilm = { carte: { propositions: [scenarioEssai()], choisi: 0 }, messages: [] };
const avecVersions = (d: DependancesMissionCarte, versions: () => Promise<readonly VersionAtelier[]>) =>
  avecMissionFilm(avecMissionM07(d, env()), env(), { scenarios: () => Promise.resolve(SOURCE), versions });
const blocDe = (s: { data?: Record<string, unknown> }) => ((s.data!.mimmoza_blocs as { blocs: BlocConfigurateurMission[] }).blocs.find((b) => b.type === 'configurateur_mission'))!;
const SEL = ['M01', 'M03', 'M06', 'M07', 'M15'];
function validation(o: Partial<ValidationMission> = {}): ValidationMission {
  const d = devisDeSelection(SEL, { maintenant: T0, grille: grilleFilm() });
  return { missionId: 'mc-pont-v', selection: d.lignes.map((l) => l.code), totalJetons: d.total_jetons, versionGrille: d.version_grille, empreinteCatalogue: d.empreinte_catalogue, adresse: ADRESSE, scenarioFilm: empreinteScenario(scenarioEssai()), ...o };
}
const versionsDuProjet = () => listerVersionsAtelier(clientLecture(tablesProjet()), U, CONV);

test('source : versions filmables du projet de la conversation (conception du chat + conception fille), plus récentes d’abord', async () => {
  const v = await versionsDuProjet();
  assert.deepEqual(v.map((x) => [x.conceptionId, x.n]), [[C2, 1], [C1, 2], [C1, 1]],
    'ni version sans modèle, ni modèle hors du dossier, ni autre conversation, ni conception archivée, ni autre utilisateur');
  assert.equal(v[1].modeleRef, ref(U, C1, 2));
  const d = versionsAtelierDevis(v);
  assert.equal(d[0].cle, `va1-${C2}-v1`);
  assert.equal(d[0].libelle, 'Version 1 · parcelle 00000000AA0002');
  assert.equal(d[2].libelle, 'Version 1 · parcelle 00000000AA0001 (Essai) · Version enregistrée depuis l’Atelier 3D');
  assert.deepEqual(lireCleVersionAtelier(cleVersionAtelier(C1, 2)), { conceptionId: C1, n: 2 });
  for (const mauvaise of ['va1-x-v1', `va1-${C1}-v0`, `${C1}:2`, 42, null]) assert.equal(lireCleVersionAtelier(mauvaise), null);
  assert.equal(choisirVersionAtelier(v, cleVersionAtelier(C1, 2))?.n, 2);
  assert.equal(choisirVersionAtelier(v, cleVersionAtelier(C3, 1)), null, 'version d’une autre conversation : inconnue');
  // Identité ou conversation invalides : aucune lecture, aucune version ; panne de lecture : levée.
  assert.deepEqual(await listerVersionsAtelier(clientLecture(tablesProjet()), null, CONV), []);
  assert.deepEqual(await listerVersionsAtelier(clientLecture(tablesProjet()), U, 'pas-un-uuid'), []);
  assert.deepEqual(await listerVersionsAtelier(clientLecture(tablesProjet()), U, '00000000-0000-4000-8000-0000000000ff'), []);
  await assert.rejects(listerVersionsAtelier(clientLecture(tablesProjet(), 'agent_conception_versions'), U, CONV));
});

test('éteint : avecMissionFilm rend le MÊME objet, même avec une source de versions', () => {
  const d = deps([]);
  assert.equal(avecMissionFilm(d, () => undefined, { scenarios: () => Promise.resolve(SOURCE), versions: versionsDuProjet }), d);
});

test('devis avec version : versions de l’Atelier dans le bloc, la plus récente par défaut, choix obligatoire dit au modèle, bloc valide', async () => {
  const s = await executerOutilMissionCarte({ operation: 'devis', modules: ['M07', 'M15'] }, {}, avecVersions(deps([]), versionsDuProjet));
  assert.equal(s.status, 'ok');
  const b = blocDe(s);
  assert.equal((b.impossibles ?? []).some((i) => i.code === 'M15'), false, 'M15 vendable');
  assert.deepEqual(b.versionsAtelier!.map((x) => x.cle), [cleVersionAtelier(C2, 1), cleVersionAtelier(C1, 2), cleVersionAtelier(C1, 1)]);
  assert.equal(b.versionAtelierDefaut, cleVersionAtelier(C2, 1), 'défaut = la plus récente');
  assert.match(String(s.message), /CHOIX DE LA VERSION DE L’ATELIER 3D à filmer est OBLIGATOIRE/);
  assert.match(String(s.message), /« Version 1 · parcelle 00000000AA0002 » par défaut, la plus récente/);
  const r = validerMessageBlocs({ version: 1, blocs: JSON.parse(JSON.stringify([b])) });
  assert.ok(r.ok && !r.erreurs.length, JSON.stringify(r.erreurs));
  assert.deepEqual((r.message!.blocs[0] as BlocConfigurateurMission).versionsAtelier, b.versionsAtelier);
  assert.equal(versionAtelierRequise(b.selection, b), true);
  assert.equal(versionAtelierRequise(['M07'], b), false);
  assert.equal(versionAtelierParDefaut(b), b.versionAtelierDefaut);
  // Contrat : clé mal formée refusée par le navigateur.
  const faux = validerMessageBlocs({ version: 1, blocs: [{ ...JSON.parse(JSON.stringify(b)), versionAtelierDefaut: 'va1-pas-une-cle' }] });
  assert.equal(faux.erreurs.length, 1);
  assert.match(faux.erreurs[0].message, /clé de version mal formée/);
  assert.notEqual(faux.message!.blocs[0].type, 'configurateur_mission', 'bloc refusé, jamais affiché tel quel');
  // Sans M15 : bloc d'avant (aucune version).
  const sansFilm = await executerOutilMissionCarte({ operation: 'devis', modules: ['M07'] }, {}, avecVersions(deps([]), versionsDuProjet));
  assert.equal(blocDe(sansFilm).versionsAtelier, undefined);
});

test('devis SANS aucune version : M15 « impossible ici » (enregistrez d’abord une version dans l’Atelier 3D), consigne vers l’Atelier, rien de lancé', async () => {
  const aucune = () => listerVersionsAtelier(clientLecture({ ...tablesProjet(), agent_conception_versions: [] }), U, CONV);
  const s = await executerOutilMissionCarte({ operation: 'devis', modules: ['M07', 'M15'] }, {}, avecVersions(deps([]), aucune));
  const b = blocDe(s);
  const imp = (b.impossibles ?? []).find((i) => i.code === 'M15');
  assert.equal(imp?.raison, RAISON_SANS_VERSION_ATELIER);
  assert.match(RAISON_SANS_VERSION_ATELIER, /enregistrez d’abord une version dans l’Atelier 3D/);
  assert.ok(RAISON_SANS_VERSION_ATELIER.length <= 200);
  assert.equal(b.versionsAtelier, undefined);
  assert.equal(b.selection.includes('M15'), false, 'M15 non coché (désactivé)');
  assert.match(String(s.message), /M15 \(aucune version enregistrée dans l’Atelier 3D pour ce projet/);
  assert.deepEqual(validerMessageBlocs({ version: 1, blocs: JSON.parse(JSON.stringify([b])) }).erreurs, []);
  assert.equal(consigneModuleImpossible('M15', imp!.raison), CONSIGNE_ATELIER_FILM);
  assert.equal(consigneModuleImpossible('M15', 'autre raison'), null);
  assert.equal(consigneModuleImpossible('M07', RAISON_SANS_VERSION_ATELIER), null);
  // Une validation qui contient quand même M15 n'est jamais lancée.
  const lances: Lance[] = [];
  const v = await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_action: validation({ versionAtelier: cleVersionAtelier(C1, 2) }) }, avecVersions(deps(lances), aucune));
  assert.equal(v.status, 'error');
  assert.match(String(v.data!.refus), /enregistrez d’abord une version dans l’Atelier 3D/);
  assert.equal(lances.length, 0, 'rien lancé, rien réservé');
  // Lecture des versions en panne : M15 « impossible ici » aussi (jamais vendu à l'aveugle).
  const panne = await executerOutilMissionCarte({ operation: 'devis', modules: ['M07', 'M15'] }, {}, avecVersions(deps([]), () => Promise.reject(new Error('panne'))));
  assert.equal((blocDe(panne).impossibles ?? []).find((i) => i.code === 'M15')?.raison, RAISON_VERSIONS_ILLISIBLES);
});

test('validation : version choisie relue par le serveur et posée dans la saisie (conception_id, version_n) ; manquante ou inconnue → refusée, rien de lancé', async () => {
  const lances: Lance[] = [];
  const choisie = cleVersionAtelier(C1, 1);
  // Aller-retour du message du navigateur (action `version_atelier`).
  const lue = lireValidation(messageValidation(validation({ versionAtelier: choisie })));
  assert.equal(lue?.versionAtelier, choisie);
  assert.equal(lireValidation(messageValidation(validation({ versionAtelier: 'va1-mal-formee' })))?.versionAtelier, undefined);
  const s = await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_action: lue }, avecVersions(deps(lances), versionsDuProjet));
  assert.equal(lances.length, 1, String(s.message));
  const saisie = lances[0].saisies.film_scenario as Record<string, unknown>;
  assert.equal(saisie.conception_id, C1);
  assert.equal(saisie.version_n, 1, 'la version CHOISIE, pas la plus récente');
  const p = await prealableFilm({ saisies: lances[0].saisies } as never);
  assert.deepEqual({ c: (p as { film: Obj }).film.conception_id, n: (p as { film: Obj }).film.version_n }, { c: C1, n: 1 });
  // Sans version choisie : refus motivé, nouveau configurateur (avec les versions), rien de lancé.
  const l2: Lance[] = [];
  const sans = await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_action: validation() }, avecVersions(deps(l2), versionsDuProjet));
  assert.equal(sans.status, 'error');
  assert.match(String(sans.message), /choisir la version de l’Atelier 3D à filmer/);
  assert.equal(l2.length, 0);
  assert.ok(blocDe(sans).versionsAtelier?.length);
  // Version INCONNUE (clé bien formée, mais d'une autre conversation ou inventée) : refusée, rien de lancé.
  for (const inconnue of [cleVersionAtelier(C3, 1), cleVersionAtelier(C1, 7)]) {
    const l3: Lance[] = [];
    const r = await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_action: validation({ versionAtelier: inconnue }) }, avecVersions(deps(l3), versionsDuProjet));
    assert.equal(r.status, 'error');
    assert.match(String(r.data!.refus), /n’est pas \(ou plus\) une version enregistrée de ce projet/);
    assert.equal(l3.length, 0);
  }
});

test('saisie : version_n exige une conception et un entier ≥ 1 ; saisie d’avant (sans version_n) acceptée telle quelle', () => {
  const sc = scenarioEssai();
  const base = { empreinte: empreinteScenario(sc), scenario: sc };
  assert.equal(lireChoixFilm({ film_scenario: base }).ok, true);
  const avant = lireChoixFilm({ film_scenario: { ...base, conception_id: C1 } });
  assert.ok(avant.ok && avant.choix.versionN === null);
  const ok = lireChoixFilm({ film_scenario: { ...base, conception_id: C1, version_n: 2 } });
  assert.ok(ok.ok && ok.choix.versionN === 2);
  for (const mauvais of [{ version_n: 2 }, { conception_id: C1, version_n: 0 }, { conception_id: C1, version_n: 1.5 }, { conception_id: C1, version_n: '2' }]) {
    const r = lireChoixFilm({ film_scenario: { ...base, ...mauvais } });
    assert.equal(r.ok, false, JSON.stringify(mauvais));
  }
});

// ── Exécutant du film : filme la version CHOISIE (vrai exécutant + vrai dépôt serveur, faux client en mémoire) ──
const A = U;
const M = '00000000-0000-4000-8000-00000000f015';
function executant(versions: Obj[]) {
  const t: Tables = {
    agent_missions: [{ id: M, user_id: A, type: 'mission_carte', statut: 'en_cours', conversation_id: CONV, criteres: { cle_mission: 'mc-pont-film' }, etat: {} }],
    agent_conceptions: [{ id: C1, user_id: A }],
    // Ordre de la table : la plus récente (n = 3) d'abord — `derniereVersion` la prendrait (le faux client ne trie pas).
    agent_conception_versions: versions,
    studio_jobs: [],
  };
  const db = clientFictif(t) as unknown as ClientMissionCarte;
  const identite = identiteDeMission({ id: M, user_id: A, conversation_id: CONV, projet_id: null, point: { cle_mission: 'mc-pont-film' } as never });
  return { t, ex: executeurFilm({ db, identite }) };
}
const V3 = { user_id: A, conception_id: C1, n: 3, modele_ref: ref(A, C1, 3) };
const V2 = { user_id: A, conception_id: C1, n: 2, modele_ref: ref(A, C1, 2) };
async function contexte(saisie: Obj): Promise<ContexteExecution> {
  const sc = scenarioEssai();
  const p = await prealableFilm({ saisies: { film_scenario: { empreinte: empreinteScenario(sc), scenario: sc, ...saisie } } } as never);
  return { prealable: p } as unknown as ContexteExecution;
}

test('le film filme la version CHOISIE au devis (v2), pas la plus récente (v3) ; saisie d’avant : dernière version, comme avant', async () => {
  const { t, ex } = executant([V3, V2]);
  const r = await ex.enfiler(await contexte({ conception_id: C1, version_n: 2 }), 'mission:mc-pont-film:M15');
  assert.ok(r.travailId);
  assert.equal(t.studio_jobs.length, 1);
  const fiche = t.studio_jobs[0].fiche as { conception: { conception_id: string; n: number; modele_ref: string } };
  assert.deepEqual(fiche.conception, { conception_id: C1, n: 2, modele_ref: ref(A, C1, 2) });
  // Témoin : sans version_n (saisie d'avant), l'exécutant garde la règle d'avant (dernière version enregistrée).
  const avant = executant([V3, V2]);
  await avant.ex.enfiler(await contexte({ conception_id: C1 }), 'mission:mc-pont-film:M15');
  assert.equal((avant.t.studio_jobs[0].fiche as { conception: { n: number } }).conception.n, 3);
});

test('version choisie disparue (ou modèle hors du dossier) : panne motivée, AUCUN dépôt, jamais une autre version', async () => {
  for (const versions of [[V3], [V3, { ...V2, modele_ref: ref(AUTRE, C1, 2) }]]) {
    const { t, ex } = executant(versions);
    await assert.rejects(ex.enfiler(await contexte({ conception_id: C1, version_n: 2 }), 'mission:mc-pont-film:M15'),
      (e: unknown) => e instanceof PanneModule && /version 2 de l’Atelier 3D choisie au devis est introuvable/.test((e as Error).message));
    assert.equal(t.studio_jobs.length, 0);
  }
});
