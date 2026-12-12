// supabase/functions/copilot-chat/agent/parcours-integration-8.test.ts
// PARCOURS-INTEGRATION-8 — le bilan de M13 (bilan à rebours, foncier = charge foncière admissible) est transmis au site
// par `projet_mission` : le « Dossier banque » du chat porte « bilan calculé » quand M13 est livré (avant : « bilan non
// renseigné »). Mêmes montants que M13, jamais un second bilan différent ; rien si la marge cible est inatteignable.
// Données FICTIVES (SDP, prix), moteur réel.
// Lancement (racine du dépôt) :
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs \
//        --import ./scripts/crochets-tests.mjs --test supabase/functions/copilot-chat/agent/parcours-integration-8.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { arrondirBilan, entreesDepuisProgramme, type EntreesProgramme } from '../../_shared/finance/bilan/programme.ts';
import { calculerBilanUnique } from '../../_shared/finance/bilan/moteur.ts';
import { chargeFonciereMaximale } from '../../_shared/finance/bilan/inversion.ts';
import { bilanProgrammeAuFoncierAdmissible } from './mission-carte-reels.ts';
import { projetMissionDuRapport } from './mission-carte-documents.ts';
import { donneesProjetDepuisConversation, projetMissionDepuisSortie, type MessageProjet } from '../../../../src/spaces/copilot/rendu/export/donneesProjet.ts';
import { dossierBanqueDepuisProjet } from '../../../../src/spaces/copilot/rendu/export/dossierBanque.ts';
import { textesDuDocument } from '../../../../src/spaces/copilot/rendu/export/documentExport.ts';

// Même enchaînement que l'exécutant M13 (mission-carte-reels.ts).
const P: EntreesProgramme = {
  titre: 'Bilan à rebours — parcelle 64065000AB0001 (FICTIF)', sdpM2: 1200, prixVenteEurM2: 5200, foncierEur: null,
  taxeAmenagement: { ileDeFrance: false }, provenances: { prixVenteEurM2: 'etude' }, sources: { prixVenteEurM2: 'médiane DVF FICTIVE' },
};
function m13(p: EntreesProgramme) {
  const r = entreesDepuisProgramme(p);
  const inv = chargeFonciereMaximale(r.entrees);
  const x = inv.chargeFonciereMax!;
  const b = arrondirBilan(calculerBilanUnique({ ...r.entrees, foncier: { ...r.entrees.foncier, prixEur: x } }));
  return { x, b, marge: inv.margeCiblePctCa };
}

test('bilan programme au foncier admissible : mêmes CA, coût et résultat que M13 ; foncier marqué « outil » avec sa source', () => {
  const { x, b, marge } = m13(P);
  assert.ok(x > 0);
  const s = bilanProgrammeAuFoncierAdmissible(P, x, marge, b) as { status: string; data: Record<string, unknown> };
  assert.equal(s.status, 'ok');
  assert.equal(s.data.kind, 'chat_bilan_vente_v1');
  assert.equal(s.data.mode, 'programme');
  assert.equal(s.data.recettes_eur, b.ca_ht_eur);
  assert.equal(s.data.cout_total_eur, b.cout_total_eur);
  assert.equal(s.data.resultat_eur, b.resultat_eur);
  const fon = (s.data.hypotheses_detail as { cle: string; provenance: string; source: string }[]).find((h) => h.cle === 'foncierEur')!;
  assert.equal(fon.provenance, 'outil');
  assert.match(fon.source, /charge foncière admissible/);
  assert.match(fon.source, /pas un prix de terrain négocié/);
  assert.ok((s.data.reserves as string[])[0].startsWith('Bilan à rebours'));
  assert.ok(!JSON.stringify(s).includes('conforme'));
});

test('aucun bilan transmis : terrain à 0 € (marge inatteignable) ou montants différents de ceux affichés par M13', () => {
  const { x, b, marge } = m13(P);
  assert.equal(bilanProgrammeAuFoncierAdmissible(P, 0, marge, b), null);
  assert.equal(bilanProgrammeAuFoncierAdmissible(P, x, marge, { ...b, resultat_eur: b.resultat_eur + 1 }), null);
});

test('site : projet_mission avec le bilan de M13 → dossier banque « bilan calculé » ; sans bilan → inchangé', () => {
  const { x, b, marge } = m13(P);
  const bilan = bilanProgrammeAuFoncierAdmissible(P, x, marge, b)!;
  const projet = { version: 1, parcelle: { idu: '64065000AB0001', commune: 'Ascain (FICTIF)', insee: '64065', surfaceM2: 1200 }, adresse: null, programme: null, documents: ['dossier_banque'] };
  const avec = projetMissionDuRapport({ M17: { projet }, M13: { bilan_programme: bilan } })!;
  const sans = projetMissionDuRapport({ M17: { projet } })!;
  assert.ok(avec.bilan);
  assert.equal('bilan' in sans, false, 'sans bilan de M13 : projet_mission identique à avant');
  const sortie = (pm: unknown) => ({ status: 'ok', source: 'mission-carte', data: { kind: 'mission_carte_v1', operation: 'valider', simulation: false, mimmoza_blocs: { version: 1, blocs: [] }, projet_mission: pm } });
  const conv = (pm: unknown): MessageProjet[] => [
    { role: 'user', text: 'Fais-moi le dossier complet (FICTIF)' },
    { role: 'assistant', text: 'Mission exécutée.', status: 'complete', createdAt: '2026-12-12T10:00:00Z', toolCalls: [{ id: 'tc1', name: 'mission_carte', status: 'success', output: sortie(pm) }] },
  ];
  assert.equal(projetMissionDepuisSortie(sortie(avec))!.bilan!.etat, 'complet');
  const statut = (pm: unknown) => /Statut du dossier : (bilan calculé|bilan à compléter|bilan non renseigné)/.exec(textesDuDocument(dossierBanqueDepuisProjet(donneesProjetDepuisConversation(conv(pm)), '2026-12-12')).join('\n'))?.[1];
  assert.equal(statut(avec), 'bilan calculé');
  assert.equal(statut(sans), 'bilan non renseigné');
  const d = donneesProjetDepuisConversation(conv(avec));
  assert.equal(d.bilan!.resultat, b.resultat_eur);
  assert.equal(d.bilan!.caHt, b.ca_ht_eur);
});
