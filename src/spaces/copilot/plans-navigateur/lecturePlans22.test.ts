// src/spaces/copilot/plans-navigateur/lecturePlans22.test.ts
// LECTURE-PLANS-22 : envoi d'un plan joint — messages exacts quand le service de calcul n'est pas en service (aucune
// promesse), interrupteur du site, formats refusés (IFC jamais conseillé, DWG : export DXF ou PDF vectoriel).
// Paquet et Worker FACTICES ; aucun réseau.
import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { lirePlanPourPiece, serviceMoteurPlansSite } from './lecturePlanPiece.ts';
import { modeEnvoi } from '../pieces-jointes/piecesJointesLogique.ts';

const CHEMIN = '0a0a0a0a-0000-4000-8000-000000000001/0c0c0c0c-0000-4000-8000-000000000002/20261209-101500-panneau-a0.pdf';
const PC = { memoireGo: 8, coeurs: 8, worker: true };
const lourd = new Blob([new Uint8Array(12 * 1024 * 1024)], { type: 'application/pdf' });
const deposer = async () => {};

test('interrupteur VITE_SERVICE_MOTEUR_PLANS : actif seulement si « actif »', () => {
  assert.equal(serviceMoteurPlansSite({ VITE_SERVICE_MOTEUR_PLANS: 'actif' }), true);
  assert.equal(serviceMoteurPlansSite({ VITE_SERVICE_MOTEUR_PLANS: '1' }), false);
  assert.equal(serviceMoteurPlansSite({}), false);
  assert.equal(serviceMoteurPlansSite(null), false);
});

test('planche lourde, service de calcul pas en service : jamais « sera lu par le service », solutions dites', async () => {
  const cas = [
    await lirePlanPourPiece({ fichier: lourd, type: 'application/pdf', chemin: CHEMIN, pages: 1, appareil: { ...PC, worker: false }, deposer, serviceMoteur: false, lire: async () => { throw new Error('ne doit pas être appelé'); } }),
    await lirePlanPourPiece({ fichier: lourd, type: 'application/pdf', chemin: CHEMIN, pages: 1, appareil: PC, deposer, serviceMoteur: false, lire: async () => ({ ok: false, motif: 'annule', message: 'x' }) }),
    await lirePlanPourPiece({ fichier: lourd, type: 'application/pdf', chemin: CHEMIN, pages: 1, appareil: PC, deposer, serviceMoteur: false, lire: async () => ({ ok: false, motif: 'echec', message: 'Mémoire insuffisante.' }) }),
  ];
  for (const c of cas) {
    assert.equal(c.lecturePath, null);
    assert.doesNotMatch(c.detail ?? '', /sera lu par le service/);
    assert.match(c.detail ?? '', /pas encore en service/);
    assert.match(c.detail ?? '', /Chrome ou Edge/);
    assert.match(c.detail ?? '', /PDF par niveau sans images \(moins de 10 Mo\) ou un DXF/);
  }
  assert.match(cas[0]!.detail ?? '', /^Planche lourde non lue sur cet appareil \(ce navigateur ne permet pas de calculer en arrière-plan\)/);
  assert.match(cas[1]!.detail ?? '', /^Lecture sur cet appareil annulée : le serveur de Mimmoza ne peut pas la lire non plus/);
  // Service déclaré en service : texte d'avant.
  const avec = await lirePlanPourPiece({ fichier: lourd, type: 'application/pdf', chemin: CHEMIN, pages: 1, appareil: { ...PC, worker: false }, deposer, serviceMoteur: true });
  assert.match(avec.detail ?? '', /le plan sera lu par le service de calcul de Mimmoza/);
});

test('formats : IFC refusé avec le bon conseil, jamais recommandé ; DWG accepté (diagnostic seulement)', () => {
  const ifc = modeEnvoi({ name: 'maquette.ifc', type: '', size: 1000 });
  assert.equal(ifc.ok, false);
  assert.match(!ifc.ok ? ifc.erreur : '', /l’IFC n’est pas lu dans le chat\. Exportez les plans de niveaux en PDF vectoriel ou en DXF/);
  const autre = modeEnvoi({ name: 'plan.skp', type: '', size: 1000 });
  assert.match(!autre.ok ? autre.erreur : '', /un DWG est accepté mais pas lu : exportez-le en DXF ou en PDF vectoriel/);
  assert.doesNotMatch(!autre.ok ? autre.erreur : '', /IFC/);
  assert.deepEqual(modeEnvoi({ name: 'plan.dwg', type: '', size: 1000 }), { ok: true, mode: 'plan' });
});
