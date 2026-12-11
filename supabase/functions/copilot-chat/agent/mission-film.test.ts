// FILM-MISSION-1 — ouverture de M15 dans l'outil `mission_carte` (mode réel), derrière COPILOT_MISSION_FILM :
// éteint = même objet de dépendances ; allumé sans M15 dans la sélection = sortie IDENTIQUE ; allumé avec M15 = grille
// 2026-12-f (prix inchangés) et M15 « impossible ici » AVEC la raison tant qu'un réglage manque (dont le choix du
// scénario au devis, lot L5) ; validation 2026-12-f refusée interrupteur éteint ; préalable de M15 ajouté ; route
// planifiée : exécutant long M15 branché seulement allumé. Aucun réseau, aucune base.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/agent/mission-film.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { validerMessageBlocs, type BlocConfigurateurMission } from '../../_shared/conversation/blocs.ts';
import { VERSION_GRILLE } from '../../_shared/billing/catalogue.ts';
import { VERSION_GRILLE_M07 } from '../../_shared/billing/grille-m07.ts';
import { VERSION_GRILLE_FILM, grilleFilm } from '../../_shared/billing/grille-film.ts';
import { devisDeSelection, type ValidationMission } from '../../_shared/mission-carte/configurateur.ts';
import { PortFacturationMemoire, executerMission } from '../../_shared/mission-carte/execution.ts';
import type { ClientMissionCarte } from '../../_shared/mission-carte/port-supabase.ts';
import type { DevisMission } from '../../_shared/billing/mission.ts';
import { clientFictif } from '../../_shared/mission-file/__outils__/tablesFictives.ts';
import { saisieFilm, scenarioEssai } from '../../_shared/mission-file/__outils__/filmFictif.ts';
import { DELAIS_FILM, prealableFilm } from '../../_shared/mission-file/filmMission.ts';
import type { MissionDeFond } from '../../_shared/mission-file/supabase.ts';
import { executerOutilMissionCarte, type DependancesMissionCarte, type ModeReelMissionCarte } from './mission-carte.ts';
import { avecMissionM07 } from './mission-m07.ts';
import { SCENARIO_AU_DEVIS_OUVERT, avecMissionFilm, prealablesFilm, raisonFilmImpossible } from './mission-film.ts';
import { construireMissionDeFond } from './mission-fond.ts';

const T0 = Date.UTC(2026, 11, 10, 15, 0, 0);
const U = '00000000-0000-4000-8000-00000000bbbb';
const ADRESSE = '1 rue FICTIVE, 00000 Essai';
const TOUT = { COPILOT_MISSION_FILM: 'actif', COPILOT_MISSION_M07: 'actif', COPILOT_MISSION_ASYNC: 'actif', COPILOT_MISSION_MOTEUR_DOSSIER: 'actif', PROJET_CORE_ACCEPTER_V2: '1', COPILOT_MISSION_FOND_SECRET: 'y'.repeat(40) } as Record<string, string>;
const env = (sans: string[] = [], plus: Record<string, string> = {}) => (k: string) => (sans.includes(k) ? undefined : ({ ...TOUT, ...plus })[k]);

function deps(o: { fond?: boolean; lances?: DevisMission[] } = {}): DependancesMissionCarte {
  let n = 0;
  const reel: ModeReelMissionCarte = {
    userId: U, lireSolde: () => Promise.resolve(50_000), creerPort: () => new PortFacturationMemoire(50_000, () => T0),
    executeurs: () => ({}), impossibles: [], prealables: () => ({ M13: () => Promise.resolve(undefined) }),
    ...(o.fond ? {
      fond: {
        lancer: (_v, devis) => { o.lances?.push(devis); return Promise.resolve({ rapport: { statut: 'refusee', raison: 'arrêt du test après le devis', emissions: [], bilan: null, journal: [] }, point: null as never, etats: [], blocs: [] }); },
        reprendre: () => Promise.resolve(null),
      },
    } : {}),
  };
  return { maintenant: () => T0, nouvelId: () => `mc-test-${++n}`, reel };
}
const complet = (d: DependancesMissionCarte, lire: (k: string) => string | undefined) => avecMissionFilm(avecMissionM07(d, lire), lire);
const bloc = (s: { data?: Record<string, unknown> }) => ((s.data!.mimmoza_blocs as { blocs: BlocConfigurateurMission[] }).blocs.find((b) => b.type === 'configurateur_mission'))!;
type Devis = { version_grille: string; total_jetons: number; lignes: { code: string; prix_jetons: number }[]; indisponibles: { code: string; raison: string }[] };

test('éteint : dépendances rendues TELLES QUELLES (même objet) ; allumé sans M15 dans la sélection : sortie identique', async () => {
  const d = deps({ fond: true });
  assert.equal(avecMissionFilm(d, () => undefined), d);
  for (const v of ['Actif', '1', 'oui', '']) assert.equal(avecMissionFilm(d, env([], { COPILOT_MISSION_FILM: v })), d, v);
  const sansReel: DependancesMissionCarte = { maintenant: () => T0 };
  assert.equal(avecMissionFilm(sansReel, env()), sansReel);
  for (const input of [{ operation: 'proposer', adresse: ADRESSE }, { operation: 'devis', modules: ['M01', 'M03', 'M06', 'M13'] }, { operation: 'devis', modules: ['M07'] }]) {
    const off = await executerOutilMissionCarte(input, {}, avecMissionM07(deps({ fond: true }), env()));
    const on = await executerOutilMissionCarte(input, {}, complet(deps({ fond: true }), env()));
    assert.deepEqual(on, off, JSON.stringify(input));
  }
  assert.deepEqual(prealablesFilm(() => undefined), {});
});

test('allumé : M15 chiffré dans la grille 2026-12-f (14 900 jetons, prix de la grille active) mais « impossible ici » tant que le scénario au devis (L5) manque', async () => {
  // FILM-L5-1 : lot L5 fait ; sans source de scénarios branchée (cas de ce test), M15 reste « impossible ici », même raison.
  assert.equal(SCENARIO_AU_DEVIS_OUVERT, true, 'lot L5 fait (FILM-L5-1)');
  const s = await executerOutilMissionCarte({ operation: 'devis', modules: ['M07', 'M15'] }, {}, complet(deps({ fond: true }), env()));
  assert.equal(s.status, 'ok');
  const dv = s.data!.devis as Devis;
  assert.equal(dv.version_grille, VERSION_GRILLE_FILM);
  assert.equal(dv.lignes.some((l) => l.code === 'M15'), false, 'M15 impossible ici : hors devis');
  assert.ok(dv.lignes.some((l) => l.code === 'M07'), 'M07 reste commandable');
  assert.match(String(s.message), /M15 \(choix du scénario du film au devis pas encore ouvert\)/);
  const b = bloc(s);
  assert.equal(b.versionGrille, VERSION_GRILLE_FILM);
  assert.ok(validerMessageBlocs({ version: 1, blocs: [b] }).ok);
  // Prix : dans la grille 2026-12-f, M15 coûte ce qu'il coûte dans la grille active (aucun prix changé).
  const d = devisDeSelection(['M15'], { maintenant: T0, grille: grilleFilm() });
  assert.equal(d.lignes.find((l) => l.code === 'M15')!.prix_jetons, 14_900);
});

test('« impossible ici » : raisons dans l’ordre (tâche de fond, secret, M07, moteur, scénario au devis) ; null seulement quand tout est prêt', () => {
  assert.equal(raisonFilmImpossible(env(['COPILOT_MISSION_ASYNC'])), 'exécution en tâche de fond non ouverte sur ce serveur');
  assert.equal(raisonFilmImpossible(env(), { fond: false }), 'exécution en tâche de fond non ouverte sur ce serveur');
  assert.equal(raisonFilmImpossible(env(['COPILOT_MISSION_FOND_SECRET'])), 'reprise planifiée des missions non configurée sur ce serveur');
  assert.match(String(raisonFilmImpossible(env(['COPILOT_MISSION_M07']))), /maquette 3D \(M07\), que le film filme, pas encore ouverte/);
  assert.match(String(raisonFilmImpossible(env(['COPILOT_MISSION_MOTEUR_DOSSIER']))), /M07\) impossible ici : service moteur/);
  assert.match(String(raisonFilmImpossible(env(['PROJET_CORE_ACCEPTER_V2']))), /M07\) impossible ici : enregistrement du projet/);
  assert.equal(raisonFilmImpossible(env()), null);
  assert.equal(raisonFilmImpossible(env(), { scenarioAuDevis: false }), 'choix du scénario du film au devis pas encore ouvert');
  assert.equal(raisonFilmImpossible(env(), { scenarioAuDevis: true }), null);
  // M07 éteint mais film allumé : M07 aussi « impossible ici » dans la grille du film (jamais vendu sans moteur).
});

test('M07 éteint, film allumé : M07 et M15 « impossible ici » dans la grille 2026-12-f', async () => {
  const lire = env(['COPILOT_MISSION_M07']);
  const s = await executerOutilMissionCarte({ operation: 'devis', modules: ['M15'] }, {}, complet(deps({ fond: true }), lire));
  const dv = s.data!.devis as Devis;
  assert.equal(dv.version_grille, VERSION_GRILLE_FILM);
  assert.equal(dv.lignes.some((l) => l.code === 'M07' || l.code === 'M15'), false);
  assert.match(String(s.message), /M07 \(maquette 3D non ouverte sur ce serveur\)/);
});

test('validation 2026-12-f : interrupteur éteint → recalculée dans la grille active, refusée, rien réservé', async () => {
  const sel = ['M01', 'M03', 'M06', 'M07', 'M15'] as const;
  const d = devisDeSelection([...sel], { maintenant: T0, grille: grilleFilm() });
  const v: ValidationMission = { missionId: 'mc-f', selection: [...sel], totalJetons: d.total_jetons, versionGrille: d.version_grille, empreinteCatalogue: d.empreinte_catalogue, adresse: ADRESSE };
  const port = new PortFacturationMemoire(50_000, () => T0);
  const r = await executerMission({ devis: devisDeSelection([...sel], { maintenant: T0 }), validation: v, executeurs: {}, port, maintenant: T0 });
  assert.equal(r.statut, 'refusee');
  assert.match(String(r.raison), /grille de prix a changé/);
  assert.equal(port.operations.length, 0);
  // Outil : éteint, la validation 2026-12-f n'est pas lue dans 2026-12-f (version active ou 2026-12-c seulement).
  for (const vg of [VERSION_GRILLE, VERSION_GRILLE_M07]) assert.notEqual(vg, VERSION_GRILLE_FILM);
});

test('préalable de M15 : ajouté allumé ; scénario du devis rendu à l’exécutant ; route planifiée : exécutant long M15 avec délais de 7 jours', async () => {
  assert.equal(prealablesFilm(env()).M15, prealableFilm);
  const sc = scenarioEssai();
  const r = await prealableFilm({ ligne: { code: 'M15' } as never, livres: new Map(), saisies: saisieFilm(sc) });
  assert.deepEqual((r as { film: { scenario: unknown } }).film.scenario, sc);
  await assert.rejects(prealableFilm({ ligne: { code: 'M15' } as never, livres: new Map(), saisies: {} }), /préalable de M15 : scénario du film non choisi au devis/);
  const d = complet(deps({ fond: true }), env());
  assert.equal(d.reel!.prealables!({} as ValidationMission).M15, prealableFilm);

  const M = '00000000-0000-4000-8000-00000000a015', A = '00000000-0000-4000-8000-0000000000aa';
  const db = clientFictif({ agent_missions: [{ id: M, user_id: A, type: 'mission_carte', statut: 'en_cours', criteres: { cle_mission: 'mc-f' }, etat: {} }] }) as unknown as ClientMissionCarte;
  const m = { id: M, user_id: A, conversation_id: null, projet_id: null, point: { cle_mission: 'mc-f', adresse: ADRESSE } } as unknown as MissionDeFond;
  const executer = () => Promise.resolve({ status: 'error', message: 'non appelé' });
  const on = await construireMissionDeFond(m, { db, lire: env(), executer, horloge: () => T0 });
  assert.deepEqual(Object.keys(on.longs ?? {}).sort(), ['M07', 'M15']);
  assert.equal(on.longs!.M15!.delais, DELAIS_FILM);
  assert.equal(on.longs!.M07!.delais, undefined, 'le moteur garde sa règle (24 h en file)');
  assert.equal(on.prealables!.M15, prealableFilm);
  const filmSeul = await construireMissionDeFond(m, { db, lire: env(['COPILOT_MISSION_MOTEUR_DOSSIER']), executer, horloge: () => T0 });
  assert.deepEqual(Object.keys(filmSeul.longs ?? {}), ['M15']);
  const off = await construireMissionDeFond(m, { db, lire: env(['COPILOT_MISSION_FILM']), executer, horloge: () => T0 });
  assert.deepEqual(Object.keys(off.longs ?? {}), ['M07']);
  assert.equal(off.prealables!.M15, undefined);
});
