// src/spaces/copilot/rendu/reponseMission.test.ts — BANQUE-DECLENCHEMENT-1, phase 3 : champ de saisie de la carte d'une
// mission en attente ; le message envoyé est relu tel quel par le serveur (aller-retour testé).
import assert from 'node:assert/strict';
import test from 'node:test';
import type { ActionProposee } from '../../../../supabase/functions/_shared/conversation/blocs.ts';
import { lireAction } from '../../../../supabase/functions/_shared/conversation/blocs.ts';
import { messageReponseMission, valeurSaisie } from './reponseMission.ts';
import { reponseDeLaCarte } from '../../../../supabase/functions/copilot-chat/agent/mission-carte-saisie.ts';

const prix: ActionProposee = { action: 'repondre_mission', objet: { type: 'mission', id: 'mc-fictif-p3' }, contexte: { champ: 'prix_vente_neuf_ht_m2', saisie: 'prix_ht_m2', question: 'Quel est votre prix de vente HT ?' } };
const projet: ActionProposee = { action: 'repondre_mission', objet: { type: 'mission', id: 'mc-fictif-p3' }, contexte: { champ: 'projet_terrain_bati', saisie: 'texte' } };

test('prix saisi sur la carte : message lisible + action relue par le serveur (sans projet)', () => {
  const m = messageReponseMission(prix, '7 500')!;
  assert.match(m, /^Ma réponse : 7 500 € HT\/m²/);
  assert.equal(lireAction(m).action?.projetId, 'mission-sans-projet');
  assert.deepEqual(reponseDeLaCarte(m), { champ: 'prix_vente_neuf_ht_m2', valeur: 7500, origine: 'carte', missionCle: 'mc-fictif-p3' });
});

test('projet saisi sur la carte : relu comme précision de projet', () => {
  assert.deepEqual(reponseDeLaCarte(messageReponseMission(projet, 'surélévation de 600 m² de SDP')!)?.valeur, { type: 'surelevation', sdpM2: 600, logements: null });
});

test('saisie invalide : rien n’est envoyé', () => {
  assert.equal(messageReponseMission(prix, ''), null);
  assert.equal(messageReponseMission(prix, '12'), null);
  assert.equal(messageReponseMission(projet, '   '), null);
  assert.equal(valeurSaisie('prix_ht_m2', '7 500 €'), '7500');
  assert.equal(messageReponseMission({ ...prix, action: 'telecharger' }, '7500'), null);
});
