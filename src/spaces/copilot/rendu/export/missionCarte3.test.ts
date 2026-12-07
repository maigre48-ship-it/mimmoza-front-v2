// src/spaces/copilot/rendu/export/missionCarte3.test.ts
// MISSION-CARTE-3 — le site lit la parcelle et le programme d'une mission à la carte (`projet_mission`, émis SEULEMENT
// quand le dossier banque M17 ou la brochure M18 a été livré) ; sans eux, rien ne change. Données FICTIVES.
// Mesure aussi le temps de fabrication du PDF et du Word (dans Node, sans images).
// npm test (node --import ./scripts/crochets-tests.mjs --test)
import test from 'node:test';
import assert from 'node:assert/strict';
import { Packer } from 'docx';
import { entreesDepuisProgramme } from '../../../../../supabase/functions/_shared/finance/bilan/programme.ts';
import { PIECES_BANCAIRES_A_FOURNIR } from '../../../../../supabase/functions/copilot-chat/agent/mission-carte-documents.ts';
import { donneesProjetDepuisConversation, projetMissionDepuisSortie, type MessageProjet } from './donneesProjet.ts';
import { PIECES_BANCAIRES_NON_PRODUITES, dossierBanqueDepuisProjet } from './dossierBanque.ts';
import { brochureDepuisProjet, modeleBrochure } from './brochure.ts';
import { textesDuDocument } from './documentExport.ts';
import { construirePdfDocument } from './documentExportPdf.ts';
import { construireWordDocument } from './documentExportWord.ts';

const PROGRAMME = entreesDepuisProgramme({ sdpM2: 2900, foncierEur: null }).programme;
const sortieMission = (projet?: unknown) => ({
  status: 'ok', source: 'mission-carte',
  data: { kind: 'mission_carte_v1', operation: 'valider', simulation: false, ...(projet ? { projet_mission: projet } : {}), mimmoza_blocs: { version: 1, blocs: [{ type: 'texte', markdown: 'Mission close.', resume: 'Mission close.' }] } },
});
const PROJET = { version: 1, parcelle: { idu: '64065000AB0001', commune: 'Ascain (FICTIF)', insee: '64065', surfaceM2: 1200 }, adresse: '1 rue FICTIVE', programme: PROGRAMME, documents: ['dossier_banque'] };
const conversation = (projet?: unknown): MessageProjet[] => [
  { role: 'user', text: 'Je valide la mission.' },
  { role: 'assistant', text: 'Mission exécutée.', status: 'complete', createdAt: '2026-12-07T10:00:00Z', toolCalls: [{ id: 'tc-m', name: 'mission_carte', status: 'success', output: sortieMission(projet) }] },
];

test('pièces bancaires à fournir : même liste dans le chat (M17) et dans le dossier du site', () => {
  assert.deepEqual(PIECES_BANCAIRES_A_FOURNIR, PIECES_BANCAIRES_NON_PRODUITES);
});

test('projet_mission lu : parcelle vérifiée et programme du moteur ; sortie illisible ou absente → null', () => {
  const pm = projetMissionDepuisSortie(sortieMission(PROJET))!;
  assert.deepEqual(pm.parcelle, { idu: '64065000AB0001', commune: 'Ascain (FICTIF)', insee: '64065', surfaceM2: 1200 });
  assert.deepEqual(pm.programme, PROGRAMME);
  assert.equal(projetMissionDepuisSortie(sortieMission()), null);
  assert.equal(projetMissionDepuisSortie(sortieMission({ ...PROJET, version: 2 })), null);
  assert.equal(projetMissionDepuisSortie({ status: 'error', data: { projet_mission: PROJET } }), null);
  assert.equal(projetMissionDepuisSortie(sortieMission({ ...PROJET, programme: { ...PROGRAMME, logements: 'dix' } }))!.programme, null, 'programme incomplet ignoré');
});

test('sans projet_mission (toute mission d’aujourd’hui) : données du projet INCHANGÉES', () => {
  const d = donneesProjetDepuisConversation(conversation());
  assert.equal(d.parcelle, null);
  assert.equal('programme' in d, false);
});

test('avec projet_mission : le dossier banque reprend la parcelle et le programme ; la brochure annonce « environ N logements »', async () => {
  const d = donneesProjetDepuisConversation(conversation(PROJET));
  assert.equal(d.parcelle!.idu, '64065000AB0001');
  assert.deepEqual(d.programme, PROGRAMME);
  const t0 = performance.now();
  const dossier = dossierBanqueDepuisProjet(d, '2026-12-07');
  const textes = textesDuDocument(dossier).join('\n');
  assert.match(textes, /64065000AB0001/);
  assert.match(textes, new RegExp(`${PROGRAMME.logements}`));
  assert.doesNotMatch(textes, /Programme \(SDP, SHAB, logements\) : non renseigné/);
  const pdf = construirePdfDocument(dossier);
  const t1 = performance.now();
  const word = await Packer.toBuffer(construireWordDocument(dossier));
  const t2 = performance.now();
  assert.ok(pdf.getNumberOfPages() >= 2 && word.byteLength > 1000);
  const modele = modeleBrochure(d, '2026-12-07');
  assert.match(modele.accroche, new RegExp(`Environ ${PROGRAMME.logements} logements neufs à Ascain`));
  assert.ok(!modele.manques.some((m) => m.cle === 'programme'));
  const t3 = performance.now();
  construirePdfDocument(brochureDepuisProjet(d, '2026-12-07'));
  const t4 = performance.now();
  console.log(`MESURE navigateur (Node, sans image) : dossier banque PDF ${(t1 - t0).toFixed(0)} ms, Word ${(t2 - t1).toFixed(0)} ms ; brochure PDF ${(t4 - t3).toFixed(0)} ms`);
});
