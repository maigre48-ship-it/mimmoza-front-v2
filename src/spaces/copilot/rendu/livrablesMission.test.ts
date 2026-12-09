// src/spaces/copilot/rendu/livrablesMission.test.ts — BANQUE-DECLENCHEMENT-1 (phase 2), essai réel du 09/12 :
// « Identification foncière et cadastre ne peut pas être ouvert ici : l'espace de travail n'est pas disponible sur cette page ».
import assert from 'node:assert/strict';
import test from 'node:test';
import { PREFIXE_DOCUMENT_NAVIGATEUR, estLivrableMission, noteLivrableMission } from './livrablesMission.ts';
import { PREFIXE_DOCUMENT_NAVIGATEUR_MISSION } from '../../../../supabase/functions/_shared/mission-carte/recapitulatif.ts';
import { attendReponseDansLeChat, peutRepondre } from '../agent/agentLogique.ts';

test('livrable d’une mission à la carte : phrase utile au lieu de « l’espace de travail n’est pas disponible »', () => {
  assert.equal(PREFIXE_DOCUMENT_NAVIGATEUR, PREFIXE_DOCUMENT_NAVIGATEUR_MISSION);
  const m01 = { id: 'mc-9910a211-e12b-48f1-a769-0b5c699df1ac-M01', titre: 'Identification foncière et cadastre' };
  assert.equal(estLivrableMission(m01.id), true);
  assert.match(noteLivrableMission(m01)!, /affiché plus haut dans cette réponse/);
  const m17 = { id: 'document-navigateur:dossier_banque:mc-9910a211-e12b-48f1-a769-0b5c699df1ac', titre: 'Dossier banque' };
  assert.match(noteLivrableMission(m17)!, /boutons « Dossier banque » et « Brochure »/);
  // Livrable de projet (autre forme d'identifiant) : comportement d'avant (action vers l'orchestrateur ou phrase d'origine).
  assert.equal(noteLivrableMission({ id: '7d0f2a4e-1111-4222-8333-444455556666', titre: 'Plans' }), null);
  assert.equal(estLivrableMission('livrable-plans-1'), false);
});

test('mission à la carte en attente : réponse dans la conversation, pas par « Répondre et reprendre » du panneau', () => {
  const m = { statut: 'attente_utilisateur', question_en_attente: 'Quel est votre prix de vente HT au m² ?', type: 'mission_carte' };
  assert.equal(attendReponseDansLeChat(m), true);
  assert.equal(peutRepondre(m), false);
  assert.equal(peutRepondre({ ...m, type: 'faisabilite' }), true, 'autres missions : inchangé');
  assert.equal(peutRepondre({ statut: 'attente_utilisateur', question_en_attente: 'q' }), true, 'sans type : inchangé');
});
