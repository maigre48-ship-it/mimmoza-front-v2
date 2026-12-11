// FILM-L5-1 — lot L5 (scénario du film choisi au devis) + avis au client + raccord 4K côté serveur, derrière
// COPILOT_MISSION_FILM (éteint par défaut). Aucun réseau, aucune base, aucun modèle ; scénarios d'ESSAI (aucune donnée réelle).
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/agent/film-l5-1.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { validerMessageBlocs, type BlocConfigurateurMission } from '../../_shared/conversation/blocs.ts';
import { VERSION_GRILLE, empreinteCatalogue } from '../../_shared/billing/catalogue.ts';
import { VERSION_GRILLE_M07, empreinteGrilleM07 } from '../../_shared/billing/grille-m07.ts';
import { VERSION_GRILLE_FILM, empreinteGrilleFilm, grilleFilm } from '../../_shared/billing/grille-film.ts';
import {
  actionValidation, devisDeSelection, grilleDuBloc, lireValidation, messageValidation, scenarioFilmParDefaut, scenarioFilmRequis, type ValidationMission,
} from '../../_shared/mission-carte/configurateur.ts';
import { PortFacturationMemoire } from '../../_shared/mission-carte/execution.ts';
import type { DevisMission } from '../../_shared/billing/mission.ts';
import { scenarioEssai } from '../../_shared/mission-file/__outils__/filmFictif.ts';
import { filmFinalDuTravail, lireChoixFilm, prealableFilm } from '../../_shared/mission-file/filmMission.ts';
import { empreinteScenario, validerScenario, type ScenarioFilm } from '../../../../src/lib/studio/scenarioFilm.ts';
import { executerOutilMissionCarte, type DependancesMissionCarte, type ModeReelMissionCarte } from './mission-carte.ts';
import { avecMissionM07 } from './mission-m07.ts';
import { SCENARIO_AU_DEVIS_OUVERT, avecMissionFilm, candidatsScenarioFilm, raisonFilmImpossible, type SourceScenariosFilm } from './mission-film.ts';
import { sourceScenariosFilm } from './mission-film-scenarios.ts';
import { titrePublication } from './mission-fond.ts';
import type { DepotFilms } from './studio-films.ts';

const T0 = Date.UTC(2026, 11, 10, 18, 0, 0);
const U = '00000000-0000-4000-8000-00000000cccc';
const ADRESSE = '2 rue FICTIVE, 00000 Essai';
const TOUT = { COPILOT_MISSION_FILM: 'actif', COPILOT_MISSION_M07: 'actif', COPILOT_MISSION_ASYNC: 'actif', COPILOT_MISSION_MOTEUR_DOSSIER: 'actif', PROJET_CORE_ACCEPTER_V2: '1', COPILOT_MISSION_FOND_SECRET: 'z'.repeat(40) } as Record<string, string>;
const env = (sans: string[] = []) => (k: string) => (sans.includes(k) ? undefined : TOUT[k]);

/** Second scénario d'essai (autre titre → autre empreinte). */
const scenarioEssai2 = (): ScenarioFilm => {
  const v = validerScenario({ ...scenarioEssai(), titre: 'Essai FILM-L5-1 bis' });
  assert.ok(v.ok && !v.corrections.length);
  return v.scenario;
};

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
  return { maintenant: () => T0, nouvelId: () => `mc-l5-${++n}`, reel };
}
const SOURCE: SourceScenariosFilm = { carte: { propositions: [scenarioEssai(), scenarioEssai2()], choisi: 1 }, messages: [] };
const complet = (d: DependancesMissionCarte, lire = env(), source: SourceScenariosFilm | null = SOURCE) =>
  avecMissionFilm(avecMissionM07(d, lire), lire, { scenarios: () => Promise.resolve(source) });
const blocDe = (s: { data?: Record<string, unknown> }) => ((s.data!.mimmoza_blocs as { blocs: BlocConfigurateurMission[] }).blocs.find((b) => b.type === 'configurateur_mission'))!;
const SEL = ['M01', 'M03', 'M06', 'M07', 'M15'];
function validation(o: { scenarioFilm?: string } = {}): ValidationMission {
  const d = devisDeSelection(SEL, { maintenant: T0, grille: grilleFilm() });
  return { missionId: 'mc-l5-v', selection: d.lignes.map((l) => l.code), totalJetons: d.total_jetons, versionGrille: d.version_grille, empreinteCatalogue: d.empreinte_catalogue, adresse: ADRESSE, ...o };
}

test('scénarios proposés au devis : choisi de la carte d’abord, puis la carte, puis les messages, sans doublon ; sinon scénarios standard du chat', () => {
  const [a, b] = [scenarioEssai(), scenarioEssai2()];
  const c = candidatsScenarioFilm({ carte: { propositions: [a, b], choisi: 1 }, messages: [a] });
  assert.deepEqual(c.map((x) => [x.devis.empreinte, x.devis.origine]), [[empreinteScenario(b), 'carte'], [empreinteScenario(a), 'carte']]);
  assert.equal(c[0].devis.dureeS, 60);
  assert.match(c[0].devis.resume, /« Essai FILM-L5-1 bis » — 60 s/);
  const m = candidatsScenarioFilm({ carte: null, messages: [b] });
  assert.deepEqual(m.map((x) => x.devis.origine), ['message']);
  // Rien dans la conversation (ou lecture en erreur) : scénarios standard du chat (code du film automatique, VIS-46).
  for (const vide of [null, { carte: null, messages: [] }]) {
    const st = candidatsScenarioFilm(vide);
    assert.ok(st.length >= 2, 'au moins deux scénarios standard');
    assert.ok(st.every((x) => x.devis.origine === 'standard' && /^sf1-[0-9a-f]{8}$/.test(x.devis.empreinte)));
    assert.deepEqual(candidatsScenarioFilm(vide).map((x) => x.devis.empreinte), st.map((x) => x.devis.empreinte), 'déterministe (même empreinte au devis et à la validation)');
    for (const x of st) assert.ok(lireChoixFilm({ film_scenario: { empreinte: x.devis.empreinte, scenario: x.scenario } }).ok, 'accepté par le préalable de M15');
  }
  // Un scénario qui demande une correction n'est jamais proposé (l'exécutant le refuserait).
  const corrige = { ...scenarioEssai(), duree_s: 59 };
  assert.ok(validerScenario(corrige).ok && (validerScenario(corrige) as { corrections: string[] }).corrections.length > 0);
  assert.deepEqual(candidatsScenarioFilm({ carte: { propositions: [corrige as ScenarioFilm], choisi: 0 }, messages: [] }).map((x) => x.devis.origine).every((o) => o === 'standard'), true);
});

test('éteint : même objet, même avec une source de scénarios ; allumé sans source : M15 « impossible ici » (raison d’avant)', async () => {
  const d = deps([]);
  assert.equal(avecMissionFilm(d, () => undefined, { scenarios: () => Promise.resolve(SOURCE) }), d);
  assert.equal(SCENARIO_AU_DEVIS_OUVERT, true);
  const sans = await executerOutilMissionCarte({ operation: 'devis', modules: ['M07', 'M15'] }, {}, avecMissionFilm(avecMissionM07(deps([]), env()), env()));
  assert.match(String(sans.message), /M15 \(choix du scénario du film au devis pas encore ouvert\)/);
  assert.equal(blocDe(sans).scenariosFilm, undefined);
  assert.equal(raisonFilmImpossible(env(), { scenarioAuDevis: true }), null);
});

test('devis avec scénario : M15 vendable (14 900 jetons, grille 2026-12-f), scénarios du chat dans le bloc, défaut proposé, choix obligatoire dit au modèle', async () => {
  const s = await executerOutilMissionCarte({ operation: 'devis', modules: ['M07', 'M15'] }, {}, complet(deps([])));
  assert.equal(s.status, 'ok');
  const dv = s.data!.devis as { version_grille: string; lignes: { code: string; prix_jetons: number }[] };
  assert.equal(dv.version_grille, VERSION_GRILLE_FILM);
  assert.equal(dv.lignes.find((l) => l.code === 'M15')?.prix_jetons, 14_900, 'prix inchangé');
  const b = blocDe(s);
  assert.equal(b.versionGrille, VERSION_GRILLE_FILM);
  assert.deepEqual(b.scenariosFilm!.map((x) => x.empreinte), [empreinteScenario(scenarioEssai2()), empreinteScenario(scenarioEssai())]);
  assert.equal(b.scenarioFilmDefaut, empreinteScenario(scenarioEssai2()), 'défaut = scénario choisi sur la carte');
  assert.match(String(s.message), /CHOIX DU SCÉNARIO est OBLIGATOIRE/);
  assert.match(String(s.message), /« Essai FILM-L5-1 bis » par défaut/);
  // Contrat des blocs : le bloc passe la validation du navigateur, scénarios compris.
  const r = validerMessageBlocs({ version: 1, blocs: JSON.parse(JSON.stringify([b])) });
  assert.ok(r.ok, JSON.stringify(r.erreurs));
  assert.deepEqual((r.message!.blocs[0] as BlocConfigurateurMission).scenariosFilm, b.scenariosFilm);
  // Fonctions du configurateur (navigateur) : grille 2026-12-f reconnue, choix requis seulement avec M15 coché.
  assert.equal(grilleDuBloc(b).version, VERSION_GRILLE_FILM);
  assert.equal(scenarioFilmRequis(b.selection, b), true);
  assert.equal(scenarioFilmRequis(['M07'], b), false);
  assert.equal(scenarioFilmParDefaut(b), b.scenarioFilmDefaut);
  // Sans M15 dans la sélection : aucun scénario (bloc d'avant).
  const sansFilm = await executerOutilMissionCarte({ operation: 'devis', modules: ['M07'] }, {}, complet(deps([])));
  assert.equal(blocDe(sansFilm).scenariosFilm, undefined);
});

test('validation avec scénario : relu par son empreinte, posé dans la saisie film_scenario, accepté par le préalable de M15', async () => {
  const lances: Lance[] = [];
  const choisi = empreinteScenario(scenarioEssai());
  const s = await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_action: validation({ scenarioFilm: choisi }) }, complet(deps(lances)));
  assert.equal(lances.length, 1, 'mission lancée une fois');
  assert.ok(lances[0].devis.lignes.some((l) => l.code === 'M15'));
  const saisie = lances[0].saisies.film_scenario as { empreinte: string; scenario: ScenarioFilm };
  assert.equal(saisie.empreinte, choisi);
  assert.deepEqual(saisie.scenario, scenarioEssai());
  const p = await prealableFilm({ ligne: { code: 'M15' } as never, livres: new Map(), saisies: lances[0].saisies });
  assert.equal((p as { film: { empreinte: string } }).film.empreinte, choisi);
  assert.equal(s.status, 'error', 'le faux lancement de ce test s’arrête après la réservation');
});

test('refus sans scénario (et scénario inconnu) : rien n’est lancé ni débité, nouveau configurateur avec les scénarios', async () => {
  for (const v of [validation(), validation({ scenarioFilm: 'sf1-00000000' })]) {
    const lances: Lance[] = [];
    const s = await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_action: v }, complet(deps(lances)));
    assert.equal(s.status, 'error');
    assert.equal(lances.length, 0, 'rien de lancé');
    assert.match(String(s.message), /Rien n’est lancé ni débité/);
    assert.match(String(s.data!.refus), v.scenarioFilm ? /n’est plus proposé/ : /choisir son scénario/);
    const b = blocDe(s);
    assert.equal(b.versionGrille, VERSION_GRILLE_FILM);
    assert.ok(b.scenariosFilm!.length >= 1, 'le nouveau configurateur repropose les scénarios');
  }
});

test('validation : le scénario voyage dans l’action (scenario_film), relu sans confiance ; sans scénario : action et message d’avant', () => {
  const v = validation({ scenarioFilm: empreinteScenario(scenarioEssai()) });
  const msg = messageValidation(v);
  assert.equal(lireValidation(msg)?.scenarioFilm, v.scenarioFilm);
  assert.equal(actionValidation(v).contexte!.scenario_film, v.scenarioFilm);
  const sans = validation();
  assert.equal('scenario_film' in actionValidation(sans).contexte!, false);
  assert.equal(messageValidation({ ...sans, scenarioFilm: 'pas-une-empreinte' }), messageValidation(sans), 'empreinte mal formée : ignorée');
  assert.equal(lireValidation(messageValidation(sans))!.scenarioFilm, undefined);
});

test('grilleDuBloc : 2026-12-f seulement si version ET empreinte la désignent ; autres blocs inchangés', () => {
  assert.equal(grilleDuBloc({ versionGrille: VERSION_GRILLE_FILM, empreinteCatalogue: empreinteGrilleFilm() }).version, VERSION_GRILLE_FILM);
  assert.equal(grilleDuBloc({ versionGrille: VERSION_GRILLE_FILM, empreinteCatalogue: '00000000' }).version, VERSION_GRILLE);
  assert.equal(grilleDuBloc({ versionGrille: VERSION_GRILLE_M07, empreinteCatalogue: empreinteGrilleM07() }).version, VERSION_GRILLE_M07);
  assert.equal(grilleDuBloc({ versionGrille: VERSION_GRILLE, empreinteCatalogue: empreinteCatalogue() }).version, VERSION_GRILLE);
});

test('source des scénarios : carte et messages de la conversation, lecture en erreur → aucun', async () => {
  const carte = { carte: 'scenarios-film', version: 2, propositions: [scenarioEssai(), scenarioEssai2()], choisi: 0 };
  const depot: DepotFilms = {
    sortiesFilm: () => Promise.resolve([carte]),
    scenariosMessages: () => Promise.resolve([]),
  };
  const s = await sourceScenariosFilm(depot, U, 'conv-1');
  assert.equal(s!.carte!.choisi, 0);
  assert.equal(s!.carte!.propositions.length, 2);
  assert.equal(await sourceScenariosFilm(depot, null, 'conv-1'), null);
  const panne: DepotFilms = { sortiesFilm: () => Promise.reject(new Error('x')), scenariosMessages: () => Promise.reject(new Error('y')) };
  assert.deepEqual(await sourceScenariosFilm(panne, U, 'c'), { carte: null, messages: [] });
});

test('avis au client (publication de fin, mécanisme existant) : « Votre film est prêt » / remboursement motivé ; éteint : titre d’avant', () => {
  const issue = (etat: 'fait' | 'echec', detail: string | null = null, rem = 0) => ({
    rapport: { statut: 'terminee' } as never,
    etats: [{ code: 'M15' as const, libelle: 'Film 60 s', etat, detail, progression: null, jetonsDebites: etat === 'fait' ? 14_900 : 0, jetonsRembourses: rem }],
  });
  const AVANT = 'Votre mission à la carte est terminée : voici le récapitulatif.';
  assert.equal(titrePublication(issue('fait')), AVANT);
  assert.equal(titrePublication(issue('fait'), { film: false }), AVANT);
  assert.match(titrePublication(issue('fait'), { film: true }), /^Votre film est prêt : le film final \(MP4\)/);
  const r = titrePublication(issue('echec', 'film non livré sous 7 jours', 14_900), { film: true });
  assert.match(r, /^Votre film n’a pas pu être livré \(film non livré sous 7 jours\) : il vous est remboursé \(14\s900 jetons\)/);
  assert.equal(titrePublication({ rapport: { statut: 'en_attente_saisie' } as never, etats: [] }, { film: true }), 'Votre mission à la carte attend une réponse pour continuer.');
  assert.equal(titrePublication({ rapport: { statut: 'terminee' } as never, etats: [] }, { film: true }), AVANT, 'mission sans film : titre d’avant');
});

test('raccord 4K : video_path reste le 1080p ; 4K gardée seulement dans le dossier du travail, jamais requise', () => {
  const A = U, J = 'job-4k';
  const base = { video_path: `${A}/${J}/film.mp4`, poster_path: `${A}/${J}/affiche.jpg`, duree_s: 60 };
  const sans = filmFinalDuTravail(base, A, J);
  assert.ok(sans.ok && sans.video4k === null && sans.taille4kMo === null);
  const avec = filmFinalDuTravail({ ...base, video_1080p_path: base.video_path, video_4k_path: `${A}/${J}/film-4k.mp4`, video_4k_taille_mo: 312.4 }, A, J);
  assert.ok(avec.ok);
  assert.equal(avec.video, base.video_path);
  assert.equal(avec.video4k, `${A}/${J}/film-4k.mp4`);
  assert.equal(avec.taille4kMo, 312.4);
  for (const autre of [`${A}/autre/film-4k.mp4`, `00000000-0000-4000-8000-0000000000dd/${J}/film-4k.mp4`, `${A}/${J}/../x/film-4k.mp4`, `${A}/${J}/film-4k.mov`, base.video_path]) {
    const r = filmFinalDuTravail({ ...base, video_4k_path: autre, video_4k_taille_mo: 10 }, A, J);
    assert.ok(r.ok && r.video4k === null && r.taille4kMo === null, autre);
  }
});
