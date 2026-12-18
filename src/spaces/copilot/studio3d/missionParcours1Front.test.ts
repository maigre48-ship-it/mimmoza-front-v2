// src/spaces/copilot/studio3d/missionParcours1Front.test.ts
// MISSION-PARCOURS-1 — le parcours hérite d'une mission à la carte livrée (terrain M01, programme M06, maquette M07),
// étapes « Maquette 3D et coût travaux » / « Plans de principe cotés » sans « Faites d'abord le volume 3D », bloc
// « Et maintenant ? ». Sans mission lisible : comportement d'avant, à l'identique. Sans réseau ni navigateur.
// Lancement : node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/studio3d/missionParcours1Front.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { avancement, calculerParcours, prochaineEtape, sourcesVides } from '../../../lib/studio/parcours.ts';
import { assemblerSourcesEcran } from './parcoursEcran.ts';
import {
  actionsEtMaintenant, carteMaquetteMission, cibleMaquetteMission, demanderDocumentsProjet, demandeRelance, etapeMissionChat,
  EVENEMENT_DOCUMENTS_PROJET, heriterMission, missionDuMessage, missionLivreeDesMessages, TITRE_COUT_MISSION, TITRE_PLANS_MISSION,
  type DemandeDocumentsProjet,
} from './missionLivree.ts';
import { EtMaintenantMission, TITRE_ET_MAINTENANT } from './EtMaintenantMission.tsx';

const FIXTURE = JSON.parse(readFileSync(new URL('../rendu/__fixtures__/mission-ascain-a4f9f4c4-blocs-2026-12-15.json', import.meta.url), 'utf8')) as {
  mimmoza_blocs: { version: number; blocs: Record<string, unknown>[] };
};
const MC = 'mc-115bed65-e614-4dc1-a75a-eb6a437cb00e';
const PANNE = 'Panne : M08 impossible ici : plusieurs parcelles — leur réunion en un seul terrain n’est pas encore disponible pour les plans et la DPGF';
/** Avancement de la mission d'essai du 18/12 (Ascain) : 9 terminées, 5 en échec (capture d'Albé). */
const ETAPES_ESSAI = [
  ['M01', 'Identification foncière et cadastre', 'termine'], ['M03', 'Urbanisme et PLU', 'termine'], ['M04', 'Risques', 'termine'],
  ['M05', 'Étude de marché', 'termine'], ['M06', 'Programme et faisabilité', 'termine'], ['M07', 'Maquette 3D et volumétrie', 'termine'],
  ['M13', 'Bilan promoteur', 'termine'], ['M18', 'Brochure commerciale (hors images)', 'termine'], ['M08', 'Plans de principe cotés', 'echec'],
  ['M12a', 'Chiffrage par corps d\'état', 'echec'], ['M12b', 'DPGF', 'echec'], ['M14', 'Perspective photoréaliste', 'echec'],
  ['M15', 'Film 60 s Full HD 1080p', 'echec'], ['M17', 'Dossier banque', 'termine'],
] as const;

const carre = (i: number) => {
  const x0 = -1.58 + i * 0.00065, y0 = 43.31;
  return { type: 'Feature', properties: { idu: `64065000AI000${i + 1}` }, geometry: { type: 'Polygon', coordinates: [[[x0, y0], [x0 + 0.00065, y0], [x0 + 0.00065, y0 + 0.00043], [x0, y0 + 0.00043], [x0, y0]]] } };
};
/** Forme de la carte du serveur (copilot-chat/agent/mission-m07-maquette.ts), avec les bons M14 / M15 (MISSION-IMAGES-1). */
const carteM07 = (bons = true) => ({
  type: 'maquette_3d', libelle: 'Ouvrir la maquette 3D', evenement: 'mimmoza:ouvrir-maquette-3d', module: 'M07',
  proposition: {
    version: 'm07-maquette/1', titre: 'Proposition Mimmoza — Ascain, parcelles 64065000AI0001 + 64065000AI0002',
    parcelles: ['64065000AI0001', '64065000AI0002'], commune: 'Ascain', code_insee: '64065', parcelles_geo: [carre(0), carre(1)],
    regles: { hauteur_max_m: 7, point_mesure: 'egout', niveaux_max: null, emprise_sol_max_pct: 40, recul_voie_m: null, recul_limites_m: 4, pleine_terre_min_pct: null, mixite_sociale_pct: null },
    programme: { nb_logements: 12, typologies: null, niveaux: null, nb_lls: null },
    sources: ['hauteur maximale 7 m (à l’égout) lue par M03'],
  },
  ...(bons ? { rendus: [
    { module: 'M14', bon: 'bon1.essai-images', vues: ['trois_quarts_gauche', 'aerienne'], jetons: 7390, libelle: '6 images de la mission', expire_le: '2027-01-17T00:00:00Z' },
    { module: 'M15', bon: 'bon1.essai-film', vues: [], jetons: 1490, libelle: 'Film 60 s de la mission', expire_le: '2027-01-17T00:00:00Z' },
  ] } : {}),
});
const blocsMission = (etapes: readonly (readonly [string, string, string])[]) => ({
  ...FIXTURE.mimmoza_blocs,
  blocs: FIXTURE.mimmoza_blocs.blocs.map((b) => (b.type === 'progression_taches'
    ? { ...b, etapes: etapes.map(([code, libelle, statut]) => ({ id: `${MC}-${code}`, libelle, statut, detail: statut === 'echec' ? PANNE : 'Livrable livré et vérifié.' })) }
    : b)),
});
const reponseMission = (o: { etapes?: readonly (readonly [string, string, string])[]; carte?: unknown; id?: string } = {}) => ({
  id: o.id ?? 'msg-mission', role: 'assistant' as const, status: 'complete', text: 'Voici le récapitulatif complet de votre mission.',
  toolCalls: [{ id: 'tc-mission', name: 'mission_carte', status: 'success', output: { status: 'ok', data: {
    kind: 'mission_carte_v1', mimmoza_blocs: blocsMission(o.etapes ?? ETAPES_ESSAI), ...(o.carte === null ? {} : { maquette_3d: o.carte ?? carteM07() }),
  } } }],
});
const question = { id: 'msg-q', role: 'user' as const, status: 'complete', text: 'Je valide la mission : 14 module(s).', toolCalls: [] };

test('mission de la capture d’Albé : modules, parcelles, commune, programme et carte de M07 lus dans le fil', () => {
  const m = missionDuMessage(reponseMission());
  assert.ok(m);
  assert.equal(m.messageId, 'msg-mission');
  assert.equal(m.modules.M07?.statut, 'termine');
  assert.equal(m.modules.M08?.statut, 'echec');
  assert.equal(m.modules.M12a?.statut, 'echec');
  assert.deepEqual([...m.parcelles], ['64065000AI0001', '64065000AI0002']);
  assert.equal(m.commune, 'Ascain');
  assert.equal(m.nbLogements, 12);
  assert.equal(m.carteMaquette?.bons?.length, 2);
  assert.equal(missionLivreeDesMessages([question, reponseMission()])?.messageId, 'msg-mission');
});

test('le parcours hérite de la mission : terrain, programme, volume faits ; plus de parcelles redemandées ; étape suivante = style', () => {
  const messages = [question, reponseMission()];
  const avant = calculerParcours(assemblerSourcesEcran({ messages: messages as never, conversationId: 'c1', typeChoisi: null, missions: [], travaux: [], parcelle: null, brief: null, film: null, visite: null }));
  assert.equal(avancement(avant).faites, 0, 'constat : « 0 sur 8 étapes faites »');
  assert.equal(prochaineEtape(avant)?.cle, 'terrain');
  const sources = heriterMission(assemblerSourcesEcran({ messages: messages as never, conversationId: 'c1', typeChoisi: null, missions: [], travaux: [], parcelle: null, brief: null, film: null, visite: null }), missionLivreeDesMessages(messages));
  const p = calculerParcours(sources);
  const statut = (cle: string) => p.etapes.find((e) => e.cle === cle)?.statut;
  assert.equal(statut('terrain'), 'fait');
  assert.equal(statut('conception'), 'fait');
  assert.equal(statut('volume'), 'fait');
  assert.equal(avancement(p).faites, 3);
  assert.equal(prochaineEtape(p)?.cle, 'style', 'étape suivante : ce qui reste réellement');
  assert.notEqual(statut('apercu'), 'bloquee', 'l’aperçu n’est plus bloqué par le volume');
  assert.match(p.etapes[0].resume, /AI0001 \+ AI0002 · Ascain — terrain de la mission/);
  assert.match(p.etapes[1].resume, /livrés par la mission : 12 logements retenus/);
  assert.match(p.etapes[2].resume, /Maquette 3D livrée par la mission \(2 parcelles\)/);
  assert.ok(!p.etapes.some((e) => e.raison === 'Choisissez d’abord le terrain.' || e.raison === 'La 3D part de la conception terminée.'));
});

test('sans mission lisible : sources et parcours d’avant, à l’identique (même objet)', () => {
  const s = sourcesVides('image');
  assert.equal(heriterMission(s, null), s);
  const ordinaires = [question, { id: 'a', role: 'assistant' as const, status: 'complete', text: 'Bonjour', toolCalls: [] }];
  assert.equal(missionLivreeDesMessages(ordinaires), null);
  assert.equal(missionLivreeDesMessages([{ ...reponseMission(), status: 'streaming' }]), null, 'jamais pendant le flux');
  // Avancement sans identifiant de module (gestionnaire de tâches ordinaire) : pas une mission.
  const autre = reponseMission();
  (autre.toolCalls[0].output.data.mimmoza_blocs.blocs.find((b) => b.type === 'progression_taches') as { etapes: { id: string }[] }).etapes.forEach((e, i) => { e.id = `tache-${String(i)}`; });
  assert.equal(missionDuMessage(autre), null);
});

test('héritage partiel : seuls les modules TERMINÉS comptent ; une parcelle retenue ou une conception réelle gardent la main', () => {
  const enCours = missionDuMessage(reponseMission({ etapes: [['M01', 'Identification foncière et cadastre', 'termine'], ['M06', 'Programme et faisabilité', 'en_cours'], ['M07', 'Maquette 3D et volumétrie', 'en_attente']], carte: null }));
  assert.ok(enCours);
  const s = heriterMission(sourcesVides('image'), enCours);
  assert.equal(s.terrain, '64065000AI0002'.slice(8) + ' — terrain de la mission', 'M01 livré sans maquette : parcelles lues dans la réponse (jamais inventées)');
  assert.equal(heriterMission(sourcesVides('image'), missionDuMessage(reponseMission({ etapes: [['M01', 'Identification foncière et cadastre', 'en_cours']], carte: null }))!).terrain, null, 'M01 non livré : pas de terrain');
  assert.equal(s.conception, null);
  assert.equal(s.volume.pret, false);
  const m = missionDuMessage(reponseMission())!;
  const base = { ...sourcesVides('image'), terrain: 'AI0003 · Ascain', conception: { statut: 'en_cours', resume: null } };
  const h = heriterMission(base, m);
  assert.equal(h.terrain, 'AI0003 · Ascain');
  assert.equal(h.conception?.statut, 'en_cours');
  assert.equal(h.volume.pret, true);
});

test('étapes du chat : renommées, plus jamais « Faites d’abord le volume 3D » ; modules refusés → demande PRÉREMPLIE', () => {
  const m = missionDuMessage(reponseMission())!;
  const cout = etapeMissionChat(m, 'cout')!;
  const plans = etapeMissionChat(m, 'plans')!;
  assert.equal(cout.titre, TITRE_COUT_MISSION);
  assert.equal(cout.titre, 'Maquette 3D et coût travaux');
  assert.equal(plans.titre, TITRE_PLANS_MISSION);
  assert.equal(plans.titre, 'Plans de principe cotés');
  for (const e of [cout, plans]) {
    assert.equal(e.statut, 'a_faire');
    assert.notEqual(e.raison, 'Faites d’abord le volume 3D');
    assert.equal(e.action.libelle, 'Redemander à Mimmo');
    assert.match(e.action.preremplir ?? '', /64065000AI0001, 64065000AI0002, Ascain/);
  }
  assert.match(plans.raison ?? '', /plusieurs parcelles/);
  assert.equal(cout.action.preremplir, demandeRelance(m, 'cout'));
  // Non commandé : « Demander à Mimmo ».
  const sans = missionDuMessage(reponseMission({ etapes: ETAPES_ESSAI.filter(([c]) => c !== 'M08') }))!;
  assert.equal(etapeMissionChat(sans, 'plans')?.action.libelle, 'Demander à Mimmo');
  // Livré : fait, « Voir dans la réponse ».
  const livre = missionDuMessage(reponseMission({ etapes: [...ETAPES_ESSAI.filter(([c]) => c !== 'M12a'), ['M12a', 'Chiffrage par corps d\'état', 'termine']] }))!;
  assert.equal(etapeMissionChat(livre, 'cout')?.statut, 'fait');
  assert.equal(etapeMissionChat(livre, 'cout')?.action.section, 'Chiffrage par corps d\'état');
  // Sans M07 livré : étape d'avant (null).
  assert.equal(etapeMissionChat(missionDuMessage(reponseMission({ carte: null }))!, 'cout'), null);
  assert.equal(etapeMissionChat(null, 'plans'), null);
});

test('« Et maintenant ? » : 4 actions pour la mission d’essai ; moins de 2 : pas de bloc', () => {
  const m = missionDuMessage(reponseMission())!;
  assert.deepEqual(actionsEtMaintenant(m).map((a) => a.libelle),
    ['Ouvrir la maquette 3D', 'Lancer les images et le film commandés', 'Télécharger le dossier banque', 'Compléter la brochure']);
  const seule = missionDuMessage(reponseMission({ carte: carteM07(false), etapes: ETAPES_ESSAI.filter(([c]) => c !== 'M17' && c !== 'M18') }))!;
  assert.deepEqual(actionsEtMaintenant(seule), [], 'une seule action : la carte de M07 suffit');
  assert.deepEqual(actionsEtMaintenant(null), []);
  const html = renderToStaticMarkup(createElement(EtMaintenantMission, { mission: m, actions: actionsEtMaintenant(m) }));
  assert.match(html, new RegExp(TITRE_ET_MAINTENANT.replace('?', '\\?')));
  assert.match(html, /Lancer les images et le film commandés/);
  assert.equal(renderToStaticMarkup(createElement(EtMaintenantMission, { mission: m, actions: actionsEtMaintenant(m).slice(0, 1) })), '');
});

test('actions du parcours avec la maquette de la mission : volume / Studio → maquette ; vues, aperçu, final → Images & film pro', () => {
  const m = missionDuMessage(reponseMission())!;
  assert.equal(cibleMaquetteMission(m, 'dimensions'), 'maquette');
  assert.equal(cibleMaquetteMission(m, 'studio-interieur'), 'maquette');
  assert.equal(cibleMaquetteMission(m, 'feuille-image'), 'pro');
  assert.equal(cibleMaquetteMission(m, 'apercu'), 'pro');
  assert.equal(cibleMaquetteMission(m, 'terrain'), null);
  assert.equal(cibleMaquetteMission(m, 'habillage'), null);
  assert.equal(cibleMaquetteMission(null, 'dimensions'), null);
  assert.equal(carteMaquetteMission(m, true)?.panneau, 'pro');
  assert.equal(carteMaquetteMission(m, true)?.bons?.length, 2);
  assert.equal(carteMaquetteMission(m, false)?.panneau, undefined);
});

test('pont vers les boutons « Documents du projet » : pris par l’écouteur, sinon false', () => {
  const cible = new EventTarget();
  assert.equal(demanderDocumentsProjet('dossier-banque', cible as never), false);
  const vus: string[] = [];
  cible.addEventListener(EVENEMENT_DOCUMENTS_PROJET, (e) => { const d = (e as CustomEvent<DemandeDocumentsProjet>).detail; d.prise = true; vus.push(d.action); });
  assert.equal(demanderDocumentsProjet('completer-brochure', cible as never), true);
  assert.deepEqual(vus, ['completer-brochure']);
  assert.equal(demanderDocumentsProjet('dossier-banque', null), false);
});

test('branchements : CopilotChat, EtapesBimChat, DocumentsProjet, CopilotMessage, useParcours', () => {
  const lire = (chemin: string) => readFileSync(new URL(chemin, import.meta.url), 'utf8');
  const chat = lire('../components/CopilotChat.tsx');
  assert.match(chat, /mission=\{parcoursEcran\.mission\} onPreremplir=\{\(texte\) => remplirSaisie\(\(\) => texte\)\}/);
  assert.match(chat, /cibleMaquetteMission\(parcoursEcran\.mission, action\.cible\)/);
  assert.match(lire('./bim/EtapesBimChat.tsx'), /etapeMissionChat\(mission, 'cout'\)/);
  const docs = lire('../components/DocumentsProjet.tsx');
  assert.match(docs, /window\.addEventListener\(EVENEMENT_DOCUMENTS_PROJET, surDemande\)/);
  assert.match(docs, /if \(d\.action === 'dossier-banque'\) void exporter\('dossier_banque', 'pdf'\);/);
  assert.match(lire('../components/CopilotMessage.tsx'), /<EtMaintenantMission mission=\{missionFil\} actions=\{etMaintenant\} \/>/);
  assert.match(lire('./useParcours.ts'), /heriterMission\(assemblerSourcesEcran\(/);
});
