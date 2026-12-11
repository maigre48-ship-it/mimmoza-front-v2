// IMAGES-MISSION-1 — ouverture de M14 dans l'outil `mission_carte` (mode réel), derrière COPILOT_MISSION_IMAGES :
// éteint = même objet de dépendances ; allumé sans M14 dans la sélection = sortie IDENTIQUE ; allumé avec M14 = grille
// 2026-12-g (prix inchangés), vues du catalogue proposées au devis, quantité = nombre de vues choisies ; vues non choisies
// ou non proposées REFUSÉES avant toute réservation ; « impossible ici » AVEC la raison si un réglage manque ; route
// planifiée : exécutant long M14 branché seulement allumé. Aucun réseau, aucune base.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/agent/mission-images.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { validerMessageBlocs, type BlocConfigurateurMission } from '../../_shared/conversation/blocs.ts';
import { VERSION_GRILLE_IMAGES, grilleImages } from '../../_shared/billing/grille-images.ts';
import { VERSION_GRILLE_FILM } from '../../_shared/billing/grille-film.ts';
import {
  actionValidation, devisDeSelection, grilleDuBloc, lireValidation, messageValidation, quantitesDeValidation, verifierValidation, vuesImagesParDefaut, vuesImagesRequises,
  type ValidationMission,
} from '../../_shared/mission-carte/configurateur.ts';
import { PortFacturationMemoire } from '../../_shared/mission-carte/execution.ts';
import type { ClientMissionCarte } from '../../_shared/mission-carte/port-supabase.ts';
import type { DevisMission } from '../../_shared/billing/mission.ts';
import { clientFictif } from '../../_shared/mission-file/__outils__/tablesFictives.ts';
import { DELAIS_IMAGES, prealableImages } from '../../_shared/mission-file/imagesMission.ts';
import type { MissionDeFond } from '../../_shared/mission-file/supabase.ts';
import { vuesDisponibles } from '../../../../src/lib/studio/catalogueVues.ts';
import { executerOutilMissionCarte, type DependancesMissionCarte, type ModeReelMissionCarte } from './mission-carte.ts';
import { avecMissionM07 } from './mission-m07.ts';
import { avecMissionFilm } from './mission-film.ts';
import { avecMissionImages, choixVuesImages, prealablesImages, raisonImagesImpossible, vuesProposeesImages } from './mission-images.ts';
import { construireMissionDeFond } from './mission-fond.ts';

const T0 = Date.UTC(2026, 11, 11, 15, 0, 0);
const U = '00000000-0000-4000-8000-00000000dddd';
const ADRESSE = '3 rue FICTIVE, 00000 Essai';
const TOUT = { COPILOT_MISSION_IMAGES: 'actif', COPILOT_MISSION_M07: 'actif', COPILOT_MISSION_ASYNC: 'actif', COPILOT_MISSION_MOTEUR_DOSSIER: 'actif', PROJET_CORE_ACCEPTER_V2: '1', COPILOT_MISSION_FOND_SECRET: 'w'.repeat(40) } as Record<string, string>;
const env = (sans: string[] = [], plus: Record<string, string> = {}) => (k: string) => (sans.includes(k) ? undefined : ({ ...TOUT, ...plus })[k]);

interface Lance { devis: DevisMission; saisies: Readonly<Record<string, unknown>> }
function deps(lances: Lance[] = [], o: { fond?: boolean } = { fond: true }): DependancesMissionCarte {
  let n = 0;
  const reel: ModeReelMissionCarte = {
    userId: U, lireSolde: () => Promise.resolve(50_000), creerPort: () => new PortFacturationMemoire(50_000, () => T0),
    executeurs: () => ({}), impossibles: [], prealables: () => ({}),
    ...(o.fond ? {
      fond: {
        lancer: (_v, devis, saisies) => {
          lances.push({ devis, saisies });
          return Promise.resolve({ rapport: { statut: 'refusee', raison: 'arrêt du test après le lancement', emissions: [], bilan: null, journal: [] }, point: null as never, etats: [], blocs: [] });
        },
        reprendre: () => Promise.resolve(null),
      },
    } : {}),
  };
  return { maintenant: () => T0, nouvelId: () => `mc-im-${++n}`, reel };
}
const complet = (d: DependancesMissionCarte, lire = env()) => avecMissionImages(avecMissionFilm(avecMissionM07(d, lire), lire), lire);
const blocDe = (s: { data?: Record<string, unknown> }) => ((s.data!.mimmoza_blocs as { blocs: BlocConfigurateurMission[] }).blocs.find((b) => b.type === 'configurateur_mission'))!;
const SEL = ['M01', 'M03', 'M06', 'M07', 'M14'];
function validation(vues?: string[]): ValidationMission {
  const d = devisDeSelection(SEL, { maintenant: T0, grille: grilleImages(), ...(vues ? { quantites: { M14: vues.length } } : {}) });
  return { missionId: 'mc-im-v', selection: d.lignes.map((l) => l.code), totalJetons: d.total_jetons, versionGrille: d.version_grille, empreinteCatalogue: d.empreinte_catalogue, adresse: ADRESSE, ...(vues ? { vuesImages: vues } : {}) };
}

test('éteint : dépendances rendues TELLES QUELLES (même objet) ; allumé sans M14 dans la sélection : sortie identique', async () => {
  const d = deps();
  assert.equal(avecMissionImages(d, () => undefined), d);
  for (const v of ['Actif', '1', 'oui', 'true', '']) assert.equal(avecMissionImages(d, env([], { COPILOT_MISSION_IMAGES: v })), d, v);
  const sansReel: DependancesMissionCarte = { maintenant: () => T0 };
  assert.equal(avecMissionImages(sansReel, env()), sansReel);
  for (const input of [{ operation: 'proposer', adresse: ADRESSE }, { operation: 'devis', modules: ['M01', 'M03', 'M06', 'M13'] }, { operation: 'devis', modules: ['M07'] }]) {
    const off = await executerOutilMissionCarte(input, {}, avecMissionFilm(avecMissionM07(deps(), env()), env()));
    const on = await executerOutilMissionCarte(input, {}, complet(deps()));
    assert.deepEqual(on, off, JSON.stringify(input));
  }
  // Éteint, M14 reste « bientôt » (grille active ou 2026-12-c) : aucune vue proposée.
  const s = await executerOutilMissionCarte({ operation: 'devis', modules: ['M07', 'M14'] }, {}, complet(deps(), env(['COPILOT_MISSION_IMAGES'])));
  assert.notEqual(blocDe(s).versionGrille, VERSION_GRILLE_IMAGES);
  assert.equal(blocDe(s).vuesImages, undefined);
  assert.ok(!blocDe(s).selection.includes('M14'));
});

test('devis avec M14 : grille 2026-12-g, vues du catalogue (VIS-03/VIS-04, jamais « bientôt ») proposées, 1 vue par défaut, choix obligatoire dit au modèle', async () => {
  const s = await executerOutilMissionCarte({ operation: 'devis', modules: ['M07', 'M14'] }, {}, complet(deps()));
  assert.equal(s.status, 'ok');
  const b = blocDe(s);
  assert.equal(b.versionGrille, VERSION_GRILLE_IMAGES);
  assert.ok(b.selection.includes('M14'));
  assert.deepEqual(b.vuesImages!.map((v) => v.id), vuesDisponibles());
  assert.ok(!b.vuesImages!.some((v) => v.id === 'hall'), 'vue « bientôt » jamais proposée');
  assert.equal(b.vuesImages!.find((v) => v.id === 'balcon')!.condition, 'si le projet a des balcons ou des loggias');
  assert.deepEqual(b.vuesImagesDefaut, ['trois_quarts_gauche']);
  assert.deepEqual(vuesImagesParDefaut(b), ['trois_quarts_gauche']);
  assert.ok(vuesImagesRequises(b.selection, b));
  assert.equal(grilleDuBloc(b), grilleImages());
  const devis = s.data!.devis as { version_grille: string; lignes: { code: string; prix_jetons: number }[] };
  assert.equal(devis.lignes.find((l) => l.code === 'M14')!.prix_jetons, 1490);
  assert.match(String(s.message), /CHOIX DES VUES \(1 à 6, parmi \d+ vues du catalogue\) est OBLIGATOIRE/);
  const v = validerMessageBlocs({ version: 1, blocs: JSON.parse(JSON.stringify([b])) });
  assert.ok(v.ok && v.message!.blocs[0].type === 'configurateur_mission', JSON.stringify(v.erreurs));
  // M14 + M15 (film éteint ici) : M15 reste « bientôt », M14 vendable.
  const f = await executerOutilMissionCarte({ operation: 'devis', modules: ['M07', 'M14', 'M15'] }, {}, complet(deps()));
  assert.equal(blocDe(f).versionGrille, VERSION_GRILLE_IMAGES);
  // Film ET images allumés : la grille du film garde la priorité (M14 n'y est pas ouvert) — limite documentée.
  const ff = await executerOutilMissionCarte({ operation: 'devis', modules: ['M07', 'M14', 'M15'] }, {}, complet(deps(), env([], { COPILOT_MISSION_FILM: 'actif' })));
  assert.equal(blocDe(ff).versionGrille, VERSION_GRILLE_FILM);
});

test('validation avec 3 vues : quantité de M14 = 3 (4 470 jetons), saisie images_vues posée, acceptée par le préalable de M14', async () => {
  const lances: Lance[] = [];
  const vues = ['aerienne', 'trois_quarts_gauche', 'face'];
  const v = validation(vues);
  const s = await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_action: v }, complet(deps(lances)));
  assert.equal(lances.length, 1, 'mission lancée une fois');
  const l = lances[0].devis.lignes.find((x) => x.code === 'M14')!;
  assert.equal(l.quantite, 3);
  assert.equal(l.prix_jetons, 4470);
  assert.equal(lances[0].devis.total_jetons, v.totalJetons);
  assert.deepEqual(lances[0].saisies.images_vues, { vues: ['trois_quarts_gauche', 'face', 'aerienne'] });
  const p = await prealableImages({ ligne: l, livres: new Map(), saisies: lances[0].saisies });
  assert.deepEqual((p as { images: { vues: string[] } }).images.vues, ['trois_quarts_gauche', 'face', 'aerienne']);
  assert.equal(s.status, 'error', 'le faux lancement de ce test s’arrête après la réservation');
});

test('vues non choisies ou non proposées REFUSÉES : rien n’est lancé ni débité, nouveau configurateur avec les vues', async () => {
  for (const [vues, re] of [
    [undefined, /choisir leurs vues/],
    [['hall'], /Vue non proposée : hall/],
    [['piscine', 'face'], /Vue non proposée : piscine/],
  ] as const) {
    const lances: Lance[] = [];
    const v = vues ? validation([...vues]) : validation();
    const s = await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_action: v }, complet(deps(lances)));
    assert.equal(s.status, 'error', JSON.stringify(vues));
    assert.equal(lances.length, 0, 'rien de lancé');
    assert.match(String(s.message), /Rien n’est lancé ni débité/);
    assert.match(String(s.data!.refus ?? s.message), re);
    assert.ok(blocDe(s).vuesImages!.length >= 1, 'le nouveau configurateur repropose les vues');
  }
  // Total confirmé pour 1 vue mais 3 vues envoyées : le devis recalculé (3 vues) diffère du total confirmé → la réservation
  // (executerMission, R1) le refuse : rien n'est réservé.
  const lances: Lance[] = [];
  const v = { ...validation(['face']), vuesImages: ['face', 'aerienne', 'entree'] };
  await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_action: v }, complet(deps(lances)));
  assert.notEqual(lances[0].devis.total_jetons, v.totalJetons);
  const ver = verifierValidation(v, lances[0].devis);
  assert.ok(!ver.ok && /diffère du total confirmé/.test(ver.raison));
  assert.equal(choixVuesImages(vuesProposeesImages(), { vuesImages: ['face', 'face'] }).ok, false);
  assert.equal(choixVuesImages(vuesProposeesImages(), { vuesImages: vuesDisponibles().slice(0, 7) }).ok, false, '7 vues : refusé');
});

test('validation : les vues voyagent dans l’action (vues_images), relues sans confiance ; sans vues : action et message d’avant', () => {
  const v = validation(['face', 'aerienne']);
  const msg = messageValidation(v);
  assert.deepEqual(lireValidation(msg)?.vuesImages, ['face', 'aerienne']);
  assert.equal(actionValidation(v).contexte!.vues_images, 'face,aerienne');
  assert.deepEqual(quantitesDeValidation(v), { M14: 2 });
  const sans = validation();
  assert.equal('vues_images' in actionValidation(sans).contexte!, false);
  assert.equal(quantitesDeValidation(sans), undefined);
  for (const mal of [['Face'], ['face', 'face'], ['a'.repeat(50)], ['x;drop'], []]) assert.equal(messageValidation({ ...sans, vuesImages: mal }), messageValidation(sans), JSON.stringify(mal));
  assert.equal(lireValidation(messageValidation(sans))!.vuesImages, undefined);
});

test('« impossible ici » avec la raison si un réglage manque, dans l’ordre ; M14 retiré du devis', async () => {
  assert.equal(raisonImagesImpossible(env()), null);
  assert.equal(raisonImagesImpossible(env(['COPILOT_MISSION_ASYNC'])), 'exécution en tâche de fond non ouverte sur ce serveur');
  assert.equal(raisonImagesImpossible(env(), { fond: false }), 'exécution en tâche de fond non ouverte sur ce serveur');
  assert.equal(raisonImagesImpossible(env(['COPILOT_MISSION_FOND_SECRET'])), 'reprise planifiée des missions non configurée sur ce serveur');
  assert.equal(raisonImagesImpossible(env(['COPILOT_MISSION_M07'])), 'maquette 3D (M07), que les images rendent, pas encore ouverte sur ce serveur');
  assert.match(String(raisonImagesImpossible(env(['COPILOT_MISSION_MOTEUR_DOSSIER']))), /^maquette 3D \(M07\) impossible ici : /);
  const s = await executerOutilMissionCarte({ operation: 'devis', modules: ['M07', 'M14'] }, {}, complet(deps([], { fond: false })));
  const b = blocDe(s);
  assert.equal(b.versionGrille, VERSION_GRILLE_IMAGES);
  assert.deepEqual(b.impossibles!.find((i) => i.code === 'M14'), { code: 'M14', raison: 'exécution en tâche de fond non ouverte sur ce serveur' });
  assert.ok(!b.selection.includes('M14'));
  assert.equal(b.vuesImages, undefined, 'aucune vue proposée quand M14 est impossible ici');
});

test('route planifiée : exécutant long M14 (délais 7 j / 24 h, règlement à l’unité) et préalable branchés SEULEMENT allumé', async () => {
  assert.deepEqual(prealablesImages(env(['COPILOT_MISSION_IMAGES'])), {});
  assert.equal(prealablesImages(env()).M14, prealableImages);
  const M = '00000000-0000-4000-8000-00000000e014';
  const m = { id: M, user_id: U, conversation_id: null, projet_id: null, point: { cle_mission: 'mc-route', adresse: ADRESSE } } as unknown as MissionDeFond;
  const db = () => clientFictif({ agent_missions: [{ id: M, user_id: U, type: 'mission_carte', statut: 'en_cours', conversation_id: null, criteres: { cle_mission: 'mc-route' }, etat: {} }] }) as unknown as ClientMissionCarte;
  const exec = () => Promise.resolve({ status: 'error' as const, message: 'non appelé' });
  const on = await construireMissionDeFond(m, { db: db(), lire: env(), executer: exec, horloge: () => T0 });
  assert.ok(on.longs?.M14, 'M14 branché');
  assert.equal(on.longs!.M14!.delais, DELAIS_IMAGES);
  assert.equal(typeof on.longs!.M14!.reglementPartiel, 'function');
  assert.equal(on.prealables?.M14, prealableImages);
  const off = await construireMissionDeFond(m, { db: db(), lire: env(['COPILOT_MISSION_IMAGES']), executer: exec, horloge: () => T0 });
  assert.equal(off.longs?.M14, undefined);
  assert.equal(off.prealables?.M14, undefined);
});
