// supabase/functions/copilot-chat/agent/face-unique-1.test.ts
// FACE-UNIQUE-1 (lot 2 de FUSION-MISSIONS-1, interrupteur COPILOT_MISSION_FACE_UNIQUE) — une étude d'UN terrain ou d'UNE
// assiette passe par le configurateur `mission_carte` ; `proposer_mission` n'est exposé au chat que pour la prospection.
// Rejeu des 4 messages RÉELS du 15/12 (conversation Ascain) + 07:09, sans réseau, base ni modèle : on rejoue la décision
// du SERVEUR (outils offerts, outil imposé, filet, garde d'exécution), qui est ce qui a dérapé le 15/12.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/agent/face-unique-1.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { devisDeSelection, messageValidation } from '../../_shared/mission-carte/configurateur.ts';
import type { CodeModule } from '../../_shared/billing/catalogue.ts';
import {
  CONSIGNE_FACE_UNIQUE, INTERRUPTEUR_FACE_UNIQUE, consigneFaceUniqueDuTour, OUTIL_PROPOSER_MISSION_FACE_UNIQUE, OUTIL_PROPOSER_MISSION_PARCOURS,
  aiguillerFaceUnique, carteImposee, consigneIntentionCarte, demandeConceptionDuParcours, detecterIntentionCarte,
  faceUniqueActive, filetMissionPermis, outilsAgentChat, outilsDuTourFaceUnique, refusTypeMission, terrainDesigne,
  typesAdmisDuTour,
} from './face-unique.ts';
import { detecterIntentionMission, proposeMissionEnTexte } from './intention-mission.ts';
import { OUTILS_AGENT_CHAT, OUTIL_PROPOSER_MISSION } from './outils.ts';
import { DESCRIPTION_MISSION_CARTE_FACE_UNIQUE, OUTIL_MISSION_CARTE_DEF, actionMissionDuMessage, consigneMissionCarte, executerOutilMissionCarte, outilsMissionCarte } from './mission-carte.ts';

const ALLUME = (k: string) => (k === INTERRUPTEUR_FACE_UNIQUE || k === 'COPILOT_MISSION_CARTE' ? 'actif' : undefined);
const SANS_CARTE = (k: string) => (k === INTERRUPTEUR_FACE_UNIQUE ? 'actif' : undefined);
const ETEINT = (k: string) => (k === 'COPILOT_MISSION_CARTE' ? 'actif' : undefined);
const T0 = Date.UTC(2026, 11, 15, 9, 18, 0);
const AI1 = '64065000AI0001', AI2 = '64065000AI0002';

// Messages RÉELS du 15/12 (FUSION-MISSIONS-1 § 0 ; « … » complété de façon plausible là où l'étude l'abrège).
const M0709 = 'Fais-moi une faisabilité sur un terrain à Ascain';
const M0909 = 'Je veux une mission complète sur l\'assiette AI0001+AI0002 à Ascain : PLU, marché, programme, chiffrage et dossier';
const M0918 = 'Je veux composer une mission à la carte sur l\'assiette AI0001+AI0002 à Ascain : montre-moi le prix de chaque module';
const FAISA_8: CodeModule[] = ['M01', 'M03', 'M04', 'M05', 'M06', 'M13', 'M17', 'M18'];
const M_FAISA = 'Fais-moi une faisabilité sur l\'assiette AI0001+AI0002 à Ascain, avec le programme et le bilan';
// Fin de réponse du modèle au 09:19 (après mission_carte valider) que le FILET a lue comme une mission de l'agent.
const TEXTE_0919 = 'La mission est validée. Souhaitez-vous que je relance le configurateur mission à la carte pour ajouter un module ?';

// Outils offerts au tour, tels qu'index.ts les sélectionne pour ces messages (vertical promoteur, mission_carte pertinente).
const OUTILS = ['get_parcelle_depuis_adresse', 'rechercher_parcelles', 'proposer_mission', 'etat_mission', 'lister_missions', 'memoriser', 'mission_carte']
  .map((name) => ({ name }));
const noms = (l: readonly { name: string }[]) => l.map((o) => o.name);

test('interrupteur : allumé seulement avec COPILOT_MISSION_CARTE (sans configurateur, la face unique reste inerte)', () => {
  assert.equal(faceUniqueActive(ALLUME), true);
  assert.equal(faceUniqueActive(SANS_CARTE), false);
  assert.equal(faceUniqueActive(ETEINT), false);
  assert.equal(faceUniqueActive(() => undefined), false);
  assert.equal(faceUniqueActive((k) => (k === INTERRUPTEUR_FACE_UNIQUE ? 'oui' : k === 'COPILOT_MISSION_CARTE' ? 'actif' : undefined)), false);
});

test('(a) proposer_mission exposé au chat : prospection seulement ; éteint = même objet qu’avant', () => {
  assert.strictEqual(outilsAgentChat(OUTILS_AGENT_CHAT, ETEINT), OUTILS_AGENT_CHAT);
  const on = outilsAgentChat(OUTILS_AGENT_CHAT, ALLUME);
  assert.deepEqual(noms(on), noms(OUTILS_AGENT_CHAT), 'mêmes outils, même ordre');
  const pm = on.find((o) => o.name === 'proposer_mission')!;
  const schema = pm.input_schema as { properties: Record<string, { enum?: string[] }>; required: string[] };
  assert.deepEqual(schema.properties.type.enum, ['prospection_fonciere']);
  assert.equal(schema.properties.refaire, undefined, '« refaire » ne sert qu’à la conception');
  assert.deepEqual(schema.required, ['type', 'objectif']);
  assert.match(pm.description, /PLUSIEURS terrains/);
  assert.match(pm.description, /JAMAIS pour étudier UN terrain ou UNE assiette/);
  assert.match(pm.description, /mission_carte/);
  // Les autres outils de l'agent sont les mêmes objets.
  for (const o of on.filter((x) => x.name !== 'proposer_mission')) assert.ok(OUTILS_AGENT_CHAT.includes(o));
  // Définition d'avant intacte (les appels internes et les missions la gardent).
  assert.deepEqual((OUTIL_PROPOSER_MISSION.input_schema as { properties: Record<string, { enum?: string[] }> }).properties.type.enum,
    ['prospection_fonciere', 'faisabilite', 'etude_marche', 'veille', 'libre', 'conception']);
  assert.deepEqual((OUTIL_PROPOSER_MISSION_FACE_UNIQUE.input_schema as { properties: Record<string, { enum?: string[] }> }).properties.type.enum, ['prospection_fonciere']);
  const parcours = (OUTIL_PROPOSER_MISSION_PARCOURS.input_schema as { properties: Record<string, { enum?: string[] }> }).properties;
  assert.deepEqual(parcours.type.enum, ['prospection_fonciere', 'conception'], 'faisabilité jamais, même pour le parcours');
  assert.ok(parcours.refaire);
});

test('(b) mission_carte offert aussi en mode quick, description « seule porte » ; éteint : définition d’avant (advanced, report)', () => {
  assert.deepEqual(outilsMissionCarte(ETEINT), [OUTIL_MISSION_CARTE_DEF]);
  assert.deepEqual(OUTIL_MISSION_CARTE_DEF.available_in_modes, ['advanced', 'report']);
  const [on] = outilsMissionCarte(ALLUME);
  assert.deepEqual(on.available_in_modes, ['quick', 'advanced', 'report']);
  assert.equal(on.description, DESCRIPTION_MISSION_CARTE_FACE_UNIQUE);
  assert.ok(on.description.endsWith(OUTIL_MISSION_CARTE_DEF.description));
  assert.deepEqual(on.input_schema, OUTIL_MISSION_CARTE_DEF.input_schema, 'schéma inchangé (idu / parcel_ids : COPILOT_M01_COMMUNE_GARDEE)');
  const [avecGarde] = outilsMissionCarte((k) => (ALLUME(k) ?? (k === 'COPILOT_M01_COMMUNE_GARDEE' ? 'actif' : undefined)));
  assert.ok((avecGarde.input_schema.properties as Record<string, unknown>).parcel_ids);
  assert.deepEqual(avecGarde.available_in_modes, ['quick', 'advanced', 'report']);
});

// ── Rejeu des messages du 15/12 ─────────────────────────────────────────────

for (const [heure, message] of [['09:09', M0909], ['09:18', M0918], ['faisabilité assiette', M_FAISA]] as const) {
  test(`rejeu ${heure} — « ${message.slice(0, 60)}… » → mission_carte SEULE et imposée, jamais proposer_mission`, () => {
    const a = aiguillerFaceUnique(message);
    assert.ok(a.carte, 'étude d’un terrain reconnue');
    assert.equal(a.carte!.terrainDesigne, true);
    assert.equal(a.carte!.motif, 'étude d’une assiette de parcelles');
    assert.equal(a.mission.mission, false, 'aucune intention de mission de l’agent');
    assert.equal(a.conceptionParcours, false);
    const outils = outilsDuTourFaceUnique({ outilsDuTour: OUTILS, disponibles: OUTILS, aiguillage: a, validationCarte: false });
    assert.deepEqual(noms(outils), ['mission_carte']);
    assert.equal(carteImposee(a, outils), true, 'premier tour imposé sur mission_carte');
    assert.equal(filetMissionPermis({ outilsDuTour: outils, appels: [], aiguillage: a, message }), false);
    // Même si le modèle tentait la mission de l'agent, le serveur refuse : faisabilité, conception.
    for (const type of ['faisabilite', 'conception', 'etude_marche']) {
      const r = refusTypeMission({ type, objectif: 'x' }, typesAdmisDuTour(a));
      assert.equal(r?.status, 'error', type);
      assert.match(r!.message, /AUCUN devis/);
      assert.match(r!.message, /mission_carte/);
    }
    assert.match(consigneIntentionCarte(a.carte!), /appelle l’outil maintenant/);
  });
}

test('rejeu 07:09 — « Fais-moi une faisabilité sur un terrain à Ascain » → mission_carte offert (pas imposé : terrain à demander), proposer_mission retiré', () => {
  const a = aiguillerFaceUnique(M0709);
  assert.deepEqual(a.carte, { motif: 'étude d’un terrain', terrainDesigne: false });
  assert.equal(a.mission.mission, false);
  const outils = outilsDuTourFaceUnique({ outilsDuTour: OUTILS, disponibles: OUTILS, aiguillage: a, validationCarte: false });
  assert.ok(!noms(outils).includes('proposer_mission'));
  assert.equal(noms(outils).at(-1), 'mission_carte');
  assert.ok(noms(outils).includes('get_parcelle_depuis_adresse'));
  assert.equal(carteImposee(a, outils), false);
  assert.match(consigneIntentionCarte(a.carte!), /pose UNE question/);
  // Le modèle répond « Souhaitez-vous que je lance une mission de faisabilité… ? » : le filet ne détourne plus.
  assert.equal(proposeMissionEnTexte('Souhaitez-vous que je lance une mission de faisabilité sur ce terrain ?'), true);
  assert.equal(filetMissionPermis({ outilsDuTour: outils, appels: [], aiguillage: a, message: M0709 }), false);
  assert.equal(refusTypeMission({ type: 'faisabilite' }, typesAdmisDuTour(a))?.status, 'error');
});

test('rejeu 09:19 — validation du configurateur (8 modules, 1 190 jetons) → mission_carte valider ; le FILET ne relance plus proposer_mission', () => {
  const d = devisDeSelection(FAISA_8, { maintenant: T0 });
  const msg = messageValidation({ missionId: 'mc-ascain-0919', selection: FAISA_8 as never, totalJetons: d.total_jetons, versionGrille: d.version_grille, empreinteCatalogue: d.empreinte_catalogue });
  const validation = actionMissionDuMessage(msg);
  assert.ok(validation, 'validation explicite lue');
  assert.match(consigneMissionCarte(validation)!, /operation « valider »/);
  const a = aiguillerFaceUnique(msg);
  assert.equal(a.mission.mission, false);
  // index.ts : validation → intention « carte » neutralisée (la consigne de validation prime).
  const tour = { ...a, carte: null };
  const outils = outilsDuTourFaceUnique({ outilsDuTour: OUTILS, disponibles: OUTILS, aiguillage: tour, validationCarte: true });
  assert.ok(!noms(outils).includes('proposer_mission'), 'jamais les deux dans un même tour');
  assert.ok(noms(outils).includes('mission_carte'));
  // L'incident : texte final « Souhaitez-vous que je relance le configurateur mission à la carte… ? ».
  assert.equal(proposeMissionEnTexte(TEXTE_0919), true, 'avant : le filet se déclenchait sur ce texte');
  assert.equal(filetMissionPermis({ outilsDuTour: outils, appels: [{ name: 'mission_carte' }], aiguillage: tour, message: msg }), false);
  // Même si mission_carte n'était plus au tour, son APPEL suffit à bloquer le filet.
  assert.equal(filetMissionPermis({ outilsDuTour: [{ name: 'proposer_mission' }], appels: [{ name: 'mission_carte' }], aiguillage: tour, message: msg }), false);
  assert.equal(refusTypeMission({ type: 'faisabilite' }, typesAdmisDuTour(tour))?.status, 'error');
});

test('rejeu : le configurateur s’affiche bien pour l’assiette du 15/12 (simulation, pack Faisabilité 1 190 jetons)', async () => {
  const s = await executerOutilMissionCarte({ operation: 'proposer', adresse: 'Ascain, parcelles AI0001 et AI0002', parcel_ids: [AI1, AI2] },
    {}, { communeGardee: true, multiParcelles: false, nouvelId: () => 'mc-fu-1', maintenant: () => T0 });
  assert.equal(s.status, 'ok');
  const blocs = (s.data!.mimmoza_blocs as { blocs: { type: string; adresse?: string }[] }).blocs;
  const conf = blocs.find((b) => b.type === 'configurateur_mission') as { adresse?: string; selection?: string[] } | undefined;
  assert.ok(conf);
  assert.equal(conf!.adresse, `${AI1}, ${AI2} à Ascain`);
  assert.deepEqual(conf!.selection, ['M01', 'M03', 'M04', 'M05', 'M06', 'M13']);
  assert.equal(devisDeSelection(['M01', 'M03', 'M04', 'M05', 'M06', 'M13'], { maintenant: T0 }).total_jetons, 1190);
});

// ── Ce qui ne change pas ─────────────────────────────────────────────────────

test('prospection et comparaison : proposer_mission imposé comme avant, type ramené à la prospection ; filet permis', () => {
  for (const m of [
    'trouve les 4 meilleurs terrains pour faire un immeuble social de 40 logements à Nanterre',
    'Trouve-moi des terrains constructibles à Bayonne pour 20 logements',
    'Compare ces 3 terrains et dis-moi lequel est le meilleur',
    'Fais un dossier complet sur chacun des 4 terrains de la liste',
    'Lance une prospection foncière sur Anglet et Biarritz',
  ]) {
    const a = aiguillerFaceUnique(m);
    assert.equal(a.carte, null, m);
    assert.equal(a.mission.mission, true, m);
    assert.equal(a.mission.type, 'prospection_fonciere', m);
    assert.equal(detecterIntentionMission(m).mission, true, `${m} (détection d’avant identique)`);
    assert.equal(refusTypeMission({ type: 'prospection_fonciere' }, typesAdmisDuTour(a)), null);
    assert.equal(filetMissionPermis({ outilsDuTour: [{ name: 'proposer_mission' }], appels: [], aiguillage: a, message: m }), true, m);
    assert.deepEqual(noms(outilsDuTourFaceUnique({ outilsDuTour: OUTILS, disponibles: OUTILS, aiguillage: a, validationCarte: false })), noms(OUTILS));
  }
});

test('assiette nommée « multi-parcelles » par l’ancienne détection → mission_carte (une unité foncière, pas plusieurs terrains)', () => {
  const m = 'Fais-moi une faisabilité sur les 3 parcelles AI0001, AI0002 et AI0003 à Ascain';
  assert.equal(detecterIntentionMission(m).motif, 'dossier complet multi-parcelles', 'avant : proposer_mission faisabilite imposé');
  const a = aiguillerFaceUnique(m);
  assert.equal(a.mission.mission, false);
  assert.equal(a.carte?.terrainDesigne, true);
});

test('refus de mission, question sur une mission, sujets hors étude : rien n’est imposé', () => {
  for (const m of [
    'Sans lancer de mission, donne-moi la faisabilité de la parcelle AI 2 ici directement',
    'Où en est ma mission de faisabilité ?',
    'Quel est le prix moyen au m² à Ascain ?',
    'Quelle est la hauteur maximale en zone UC à Ascain ?',
  ]) {
    assert.equal(detecterIntentionCarte(m), null, m);
    assert.equal(aiguillerFaceUnique(m).mission.mission, false, m);
  }
});

test('conception demandée par le PARCOURS (boutons du site) : proposer_mission « parcours » (conception admise), jamais la carte', () => {
  for (const m of [
    'Concevoir le projet sur le terrain 64065000AI0002 (Ascain), retenu par la prospection 1234. Propose-moi une mission de conception (type « conception », critères : idu 64065000AI0002, mission_origine_id 1234) avec son devis.',
    'Concevoir le projet sur l’assiette 64065000AI0001 + 64065000AI0002 (Ascain), retenue par la mission 1234. Propose-moi une mission de conception (type « conception », critères : parcel_ids [64065000AI0001, 64065000AI0002], mission_origine_id 1234) avec son devis.',
    'Étape 2 — Programme & conception : propose-moi ici, dans le chat, la mission de conception sur mon terrain (12 logements, R+1).',
    'Relance la mission de conception sur l\'assiette groupée complète (AI0001 + AI0002), puis ouvre le projet en 3D.',
  ]) {
    assert.equal(demandeConceptionDuParcours(m), true, m);
    const a = aiguillerFaceUnique(m);
    assert.equal(a.carte, null, m);
    assert.equal(a.conceptionParcours, true);
    assert.deepEqual(typesAdmisDuTour(a), ['prospection_fonciere', 'conception']);
    assert.equal(refusTypeMission({ type: 'conception' }, typesAdmisDuTour(a)), null);
    assert.equal(refusTypeMission({ type: 'faisabilite' }, typesAdmisDuTour(a))?.status, 'error');
    const outils = outilsDuTourFaceUnique({ outilsDuTour: [{ name: 'proposer_mission', description: 'avant' }], disponibles: OUTILS.map((o) => ({ ...o, description: '' })), aiguillage: a, validationCarte: false });
    assert.equal(outils[0].description, OUTIL_PROPOSER_MISSION_PARCOURS.description);
    assert.equal(filetMissionPermis({ outilsDuTour: outils, appels: [], aiguillage: a, message: m }), false);
  }
  // Une demande de conception TAPÉE dans le chat n'est pas un bouton du parcours : la conception reste refusée.
  const tapee = aiguillerFaceUnique('Propose-moi une mission de conception sur mon terrain');
  assert.equal(tapee.conceptionParcours, false);
  assert.equal(refusTypeMission({ type: 'conception' }, typesAdmisDuTour(tapee))?.status, 'error');
  // ORCH-3 « génère 3 variantes » : la conception (moteur 3D) reste appelable.
  assert.equal(aiguillerFaceUnique('Que puis-je construire ? génère 3 variantes', { variantesConstruire: true }).conceptionParcours, true);
});

test('garde d’exécution : clé absente (interrupteur éteint) → aucun refus, même pour la faisabilité', () => {
  assert.equal(refusTypeMission({ type: 'faisabilite' }, undefined), null);
  assert.equal(refusTypeMission({ type: 'conception' }, null), null);
});

test('terrain désigné : identifiant, références cadastrales, adresse ; pas une surface ni une typologie', () => {
  for (const m of [AI2, 'la parcelle AI 2 à Ascain', 'parcelles AI 1 et AI 2', 'section AI n° 12', 'AI0001+AI0002', '12 rue des Essais, Villefictive', '3 bis avenue de la Plage'])
    assert.equal(terrainDesigne(m), true, m);
  for (const m of ['un terrain à Ascain', 'une parcelle de 1200 m² à Ascain', 'des T3 et des T4 en R+2', 'Ascain'])
    assert.equal(terrainDesigne(m), false, m);
});

test('(e) consigne unique', () => {
  assert.match(CONSIGNE_FACE_UNIQUE, /UN terrain ou UNE assiette .* = `mission_carte`/);
  assert.match(CONSIGNE_FACE_UNIQUE, /PLUSIEURS terrains à trouver, comparer ou classer = `proposer_mission` de type « prospection_fonciere »/);
  assert.match(CONSIGNE_FACE_UNIQUE, /Jamais les deux dans un même tour/);
  assert.equal(consigneFaceUniqueDuTour([{ name: 'mission_carte' }]), CONSIGNE_FACE_UNIQUE);
  assert.equal(consigneFaceUniqueDuTour([{ name: 'proposer_mission' }, { name: 'etat_mission' }]), CONSIGNE_FACE_UNIQUE);
  assert.equal(consigneFaceUniqueDuTour([{ name: 'get_parcel_plu' }]), null, 'aucune mission au tour : rien ajouté');
});
