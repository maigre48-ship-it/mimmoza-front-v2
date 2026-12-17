// src/spaces/copilot/rendu/export/m17Reserve1.test.ts
// M17-RESERVE-1 — dossier banque d'une mission dont le programme n'a PAS été vérifié par une étude de faisabilité (M06 non
// livré, `projet_mission.programme_non_verifie` posé par M17 SEULEMENT interrupteur COPILOT_MISSION_M17_SOUS_RESERVE
// allumé) : réserve en tête, sur chaque page (PDF / Word), en couverture, en premier point de vigilance (section 11 et
// fiche du comité), en section 6 et dans le classeur. Sans le champ : documents d'avant. Données FICTIVES.
// npm test (node --import ./scripts/crochets-tests.mjs --test)
import test from 'node:test';
import assert from 'node:assert/strict';
import { entreesDepuisProgramme } from '../../../../../supabase/functions/_shared/finance/bilan/programme.ts';
import { texteReserveProgramme } from '../../../../../supabase/functions/copilot-chat/agent/mission-carte-documents.ts';
import { donneesProjetDepuisConversation, projetMissionDepuisSortie, type MessageProjet } from './donneesProjet.ts';
import { ENTETE_RESERVE, PREFIXE_PROGRAMME_NON_VERIFIE, dossierBanqueDepuisProjet } from './dossierBanque.ts';
import { couvertureDossierBanque } from './couverture.ts';
import { pointsDeVigilanceFiche } from './ficheComite.ts';
import { textesDuDocument } from './documentExport.ts';
import { construirePdfDocument } from './documentExportPdf.ts';
import { construireClasseurBilanTresorerie } from './bilanTresorerieExcel.ts';

const RAISON = 'enveloppe constructible non calculée par la synthèse d’urbanisme (FICTIF)';
const PROGRAMME = entreesDepuisProgramme({ sdpM2: 875.29, shabM2: 744, nombreLogements: 12, foncierEur: null }).programme;
const PROJET = { version: 1, parcelle: { idu: '64065000AI0001', commune: 'Ascain (FICTIF)', insee: '64065', surfaceM2: 66 }, adresse: null, programme: PROGRAMME, documents: ['dossier_banque'] };
const RESERVE = { sans_m06: true, raison_m06: RAISON, reserve: texteReserveProgramme(RAISON) };
const sortie = (projet: unknown) => ({ status: 'ok', source: 'mission-carte', data: { kind: 'mission_carte_v1', operation: 'valider', simulation: false, projet_mission: projet } });
const conversation = (projet: unknown): MessageProjet[] => [
  { role: 'user', text: 'Je valide la mission.' },
  { role: 'assistant', text: 'Mission exécutée.', status: 'complete', createdAt: '2026-12-17T23:00:00Z', toolCalls: [{ id: 'tc', name: 'mission_carte', status: 'success', output: sortie(projet) }] },
];
const EDITE = '2026-12-17T23:30:00Z';

test('lecture : programme_non_verifie lu seulement s’il est complet ; absent → mêmes clés qu’avant', () => {
  const avec = projetMissionDepuisSortie(sortie({ ...PROJET, programme_non_verifie: RESERVE }))!;
  assert.deepEqual(avec.programmeNonVerifie, { raison: RAISON, reserve: RESERVE.reserve });
  const sans = projetMissionDepuisSortie(sortie(PROJET))!;
  assert.equal('programmeNonVerifie' in sans, false);
  assert.equal('programmeNonVerifie' in projetMissionDepuisSortie(sortie({ ...PROJET, programme_non_verifie: { sans_m06: false, raison_m06: RAISON, reserve: 'x' } }))!, false);
  assert.equal('programmeNonVerifie' in donneesProjetDepuisConversation(conversation(PROJET)), false);
  assert.deepEqual(donneesProjetDepuisConversation(conversation({ ...PROJET, programme_non_verifie: RESERVE })).programmeNonVerifie, { raison: RAISON, reserve: RESERVE.reserve });
});

test('dossier banque sous réserve : bandeau en tête, en-tête et pied de chaque page, couverture, section 6, 1er point de vigilance et fiche du comité', () => {
  const d = donneesProjetDepuisConversation(conversation({ ...PROJET, programme_non_verifie: RESERVE }));
  const doc = dossierBanqueDepuisProjet(d, EDITE);
  assert.match(doc.bandeau[0]!, /^RÉSERVE — Programme déclaré par le porteur, non vérifié par une étude de faisabilité \(M06 non livré : enveloppe constructible/);
  assert.equal(doc.entetePied, ENTETE_RESERVE);
  assert.ok(ENTETE_RESERVE.length <= 90, 'tient dans l’en-tête du PDF');
  assert.ok(doc.couverture!.lignes.some((l) => l.libelle === 'Réserve' && /non vérifié par une étude de faisabilité/.test(l.valeur)));
  const s6 = doc.sections.find((x) => x.titre === '6. Programme')!;
  assert.equal(s6.elements[0]!.type, 'encadre');
  const s11 = doc.sections.find((x) => x.titre === '11. Points de vigilance')!;
  const puces = (s11.elements[0] as { items: string[] }).items;
  assert.ok(puces[0]!.startsWith(PREFIXE_PROGRAMME_NON_VERIFIE), puces[0]);
  const fiche = textesDuDocument({ ...doc, bandeau: [], manques: [], legende: undefined, sommaire: undefined, fiche: undefined, sections: [doc.fiche!] }).join('\n');
  assert.ok(fiche.includes(PREFIXE_PROGRAMME_NON_VERIFIE), 'repris par la fiche du comité');
  assert.ok(pointsDeVigilanceFiche(['Marché : x', 'Bilan : résultat prévisionnel négatif', `${PREFIXE_PROGRAMME_NON_VERIFIE} (M06 non livré : r)`])[0]!.startsWith(PREFIXE_PROGRAMME_NON_VERIFIE), 'priorité la plus haute');
  assert.doesNotMatch(textesDuDocument(doc).join('\n'), /programme vérifié|conforme/i);
  // PDF : fabriqué, en-tête de réserve sur chaque page.
  const pdf = construirePdfDocument(doc, new Map());
  assert.ok(pdf.getNumberOfPages() > 2);
});

test('sans programme_non_verifie : dossier, couverture et classeur d’avant (aucune réserve, aucun en-tête)', () => {
  const d = donneesProjetDepuisConversation(conversation(PROJET));
  const doc = dossierBanqueDepuisProjet(d, EDITE);
  assert.equal(doc.entetePied, undefined);
  assert.equal('entetePied' in doc, false);
  assert.match(doc.bandeau[0]!, /^Statut du dossier/);
  assert.ok(!couvertureDossierBanque(d, EDITE).lignes.some((l) => l.libelle === 'Réserve'));
  assert.doesNotMatch(textesDuDocument(doc).join('\n'), /non vérifié par une étude de faisabilité/);
  // Même sortie que le même projet lu avant ce lot (champ absent = objet identique à la lecture d'avant).
  const d2 = { ...d };
  assert.deepEqual(dossierBanqueDepuisProjet(d2, EDITE), doc);
});

test('classeur Excel : réserve en tête de l’onglet de synthèse ; absente sans le champ', () => {
  const avec = construireClasseurBilanTresorerie(donneesProjetDepuisConversation(conversation({ ...PROJET, programme_non_verifie: RESERVE })), EDITE);
  const sans = construireClasseurBilanTresorerie(donneesProjetDepuisConversation(conversation(PROJET)), EDITE);
  const cellules = (wb: typeof avec.classeur) => { const t: string[] = []; wb.eachSheet((f) => f.eachRow((r) => r.eachCell((c) => { if (typeof c.value === 'string') t.push(c.value); }))); return t.join('\n'); };
  assert.match(cellules(avec.classeur), /RÉSERVE — Programme déclaré par le porteur, non vérifié/);
  assert.doesNotMatch(cellules(sans.classeur), /RÉSERVE/);
});
