// CONFIG-1 — outil `mission_carte` et PACK FAISABILITÉ DE BOUT EN BOUT, avec des DONNÉES FICTIVES (adresse, parcelle,
// marché, programme, bilan) : adresse → proposition → sélection → devis → validation explicite → exécution simulée →
// rendu des résultats dans le chat (blocs validés par le contrat). Aucun appel au modèle, aucune base.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/agent/mission-carte.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { validerMessageBlocs, type BlocConfigurateurMission, type MessageBlocs } from '../../_shared/conversation/blocs.ts';
import { extraireRendus, texteBulleUtilisateur } from '../../../../src/spaces/copilot/rendu/extraction.ts';
import { basculerModule, devisDeSelection, messageValidation } from '../../_shared/mission-carte/configurateur.ts';
import { ADRESSE_FICTIVE, MARQUE_FICTIF, executeursFictifs } from '../../_shared/mission-carte/simulation.ts';
import {
  OUTIL_MISSION_CARTE, OUTIL_MISSION_CARTE_DEF, actionMissionDuMessage, consigneMissionCarte, executerOutilMissionCarte,
  missionCartePertinente, outilsMissionCarte,
} from './mission-carte.ts';

const T0 = Date.UTC(2026, 11, 2, 2, 0, 0);
const ETEINT = () => undefined;
const ALLUME = (k: string) => (k === 'COPILOT_MISSION_CARTE' ? 'actif' : undefined);
const deps = { maintenant: () => T0, nouvelId: () => 'mc-fictif-0001' };
const blocsDe = (sortie: { data?: Record<string, unknown> }) => {
  const r = validerMessageBlocs(sortie.data?.mimmoza_blocs);
  assert.equal(r.ok, true, JSON.stringify(r.erreurs));
  assert.deepEqual(r.erreurs, [], JSON.stringify(r.erreurs));
  return r.message!.blocs;
};

test('interrupteur éteint : aucun outil, jamais proposé au tour ; allumé : un seul outil, modes advanced/report', () => {
  assert.deepEqual(outilsMissionCarte(ETEINT), []);
  assert.deepEqual(outilsMissionCarte(() => 'oui'), []);
  assert.equal(missionCartePertinente(['je veux le pack faisabilité'], ETEINT), false);
  assert.deepEqual(outilsMissionCarte(ALLUME).map((t) => t.name), [OUTIL_MISSION_CARTE]);
  assert.deepEqual(OUTIL_MISSION_CARTE_DEF.available_in_modes, ['advanced', 'report']);
  assert.equal(missionCartePertinente(['Je voudrais une mission complète pour ce terrain'], ALLUME), true);
  assert.equal(missionCartePertinente(['Quel temps fait-il ?'], ALLUME), false);
});

test('« valider » sans validation explicite dans le message : refus, rien n’est exécuté ni débité', async () => {
  const s = await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_action: null }, deps);
  assert.equal(s.status, 'error');
  assert.match(s.message!, /Aucune validation explicite/);
  assert.equal(s.data, undefined);
  // Le modèle ne peut pas passer la validation dans les paramètres : seule compte celle lue dans le message.
  const s2 = await executerOutilMissionCarte({ operation: 'valider', selection: ['M01'], total_jetons: 90, confirme: true }, {}, deps);
  assert.equal(s2.status, 'error');
  assert.equal(consigneMissionCarte(null), null);
});

test('PACK FAISABILITÉ DE BOUT EN BOUT (données FICTIVES) : adresse → configurateur → sélection → devis → validation → exécution → résultats', async () => {
  // 1. Adresse (FICTIVE) → proposition : configurateur dans le chat.
  const p = await executerOutilMissionCarte({ operation: 'proposer', adresse: ADRESSE_FICTIVE }, { projet_id: null }, deps);
  assert.equal(p.status, 'ok');
  const [conf] = blocsDe(p) as BlocConfigurateurMission[];
  assert.equal(conf.type, 'configurateur_mission');
  assert.equal(conf.fictif, true);
  assert.ok(conf.titre.includes('FICTIVE'));
  assert.deepEqual(conf.selection, ['M01', 'M03', 'M04', 'M05', 'M06', 'M13']);
  assert.equal((p.data!.devis as { total_jetons: number }).total_jetons, 1190);
  const rendu = extraireRendus({ role: 'assistant', text: 'Voici votre configurateur.', toolCalls: [{ id: 't1', status: 'success', output: p }] });
  assert.equal(rendu.rendus[0].blocs[0].type, 'configurateur_mission');

  // 2. Sélection : le promoteur décoche les risques puis les recoche ; devis recalculé par le code.
  let sel: string[] = conf.selection.slice();
  sel = basculerModule(sel, 'M04', false).selection;
  assert.equal(devisDeSelection(sel, { maintenant: T0 }).total_jetons, 90 + 190 + 290 + 490 + 390, 'sans M04 : somme des modules (pack non applicable)');
  sel = basculerModule(sel, 'M04', true).selection;
  const devis = devisDeSelection(sel, { maintenant: T0 });
  assert.equal(devis.total_jetons, 1190);

  // 3. « Valider la mission » → confirmation explicite → message au chat (bloc masqué dans la bulle).
  const message = messageValidation({ missionId: conf.missionId, selection: sel as never, totalJetons: devis.total_jetons, versionGrille: devis.version_grille, empreinteCatalogue: devis.empreinte_catalogue });
  assert.equal(texteBulleUtilisateur(message).action, true);
  assert.doesNotMatch(texteBulleUtilisateur(message).visible, /mimmoza-action/);

  // 4. Serveur : validation lue dans le message reçu ; consigne ; exécution simulée module par module.
  const validation = actionMissionDuMessage(message);
  assert.ok(validation);
  assert.match(consigneMissionCarte(validation)!, /operation « valider »/);
  const v = await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_action: validation }, deps);
  assert.equal(v.status, 'ok', v.message);
  assert.equal(v.data!.simulation, true);
  assert.equal(v.data!.total_debite_jetons, 1190);
  assert.equal(v.data!.total_rembourse_jetons, 0);

  // 5. Rendu des résultats : avancement, résultats FICTIFS, livrables, récapitulatif.
  const blocs = blocsDe(v);
  const types = blocs.map((b) => b.type);
  assert.equal(types[0], 'progression_taches');
  assert.ok(types.includes('etude_marche') && types.includes('synthese_financiere') && types.includes('grille_livrables'));
  assert.equal(types.at(-1), 'texte');
  const prog = blocs[0] as Extract<typeof blocs[number], { type: 'progression_taches' }>;
  assert.equal(prog.etapes.length, 6);
  assert.ok(prog.etapes.every((e) => e.statut === 'termine'));
  assert.ok((JSON.stringify(blocs).match(new RegExp(MARQUE_FICTIF, 'g')) ?? []).length >= 6, 'chaque résultat porte la marque FICTIF');
  const bilan = blocs.find((b) => b.type === 'synthese_financiere') as Extract<typeof blocs[number], { type: 'synthese_financiere' }>;
  assert.ok(Math.abs(bilan.ca.valeur - bilan.prixRevient.valeur - bilan.marge.valeur) <= 1, 'bilan cohérent (moteur chatBilan)');
  const recap = blocs.at(-1) as Extract<typeof blocs[number], { type: 'texte' }>;
  assert.match(recap.markdown, /SIMULATION — DONNÉES FICTIVES/);
  assert.match(recap.markdown, /aucun jeton n’a été réellement réservé ni débité/);
  const r2 = extraireRendus({ role: 'assistant', text: '', toolCalls: [{ id: 't2', status: 'success', output: v }] });
  assert.equal(r2.erreurs.length, 0);
  assert.equal(r2.rendus[0].blocs.length, blocs.length);
});

test('bout en bout avec PANNE simulée du PLU : aucun débit pour lui, programme et bilan retirés et remboursés', async () => {
  const sel = ['M01', 'M03', 'M04', 'M05', 'M06', 'M13'] as const;
  const d = devisDeSelection([...sel], { maintenant: T0 });
  const validation = actionMissionDuMessage(messageValidation({ missionId: 'mc-fictif-0002', selection: [...sel], totalJetons: d.total_jetons, versionGrille: d.version_grille, empreinteCatalogue: d.empreinte_catalogue }));
  const v = await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_action: validation }, { ...deps, executeurs: executeursFictifs({ panne: 'M03' }) });
  assert.equal(v.status, 'ok');
  const mods = v.data!.modules as { code: string; statut: string; jetons_debites: number }[];
  const m = (c: string) => mods.find((x) => x.code === c)!;
  assert.equal(m('M03').statut, 'rembourse');
  assert.equal(m('M03').jetons_debites, 0);
  assert.equal(m('M06').statut, 'retire');
  assert.equal(m('M13').statut, 'retire');
  assert.equal((v.data!.total_debite_jetons as number) + (v.data!.total_rembourse_jetons as number), 1190);
  const blocs = blocsDe(v);
  assert.match((blocs.at(-1) as Extract<typeof blocs[number], { type: 'texte' }>).markdown, /Remboursés/);
});

test('validation trafiquée (total différent du devis recalculé) : refus, nouveau devis affiché, aucun débit', async () => {
  const d = devisDeSelection(['M01', 'M04'], { maintenant: T0 });
  const msg = messageValidation({ missionId: 'mc-x', selection: ['M01', 'M04'], totalJetons: d.total_jetons - 50, versionGrille: d.version_grille, empreinteCatalogue: d.empreinte_catalogue });
  const v = await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_action: actionMissionDuMessage(msg) }, deps);
  assert.equal(v.status, 'error');
  assert.match(v.message!, /diffère du total confirmé/);
  assert.ok(blocsDe(v).some((b) => b.type === 'configurateur_mission'));
  assert.equal((v.data as { mimmoza_blocs: MessageBlocs }).mimmoza_blocs.blocs.some((b) => b.type === 'progression_taches'), false);
});
