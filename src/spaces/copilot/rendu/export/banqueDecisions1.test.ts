// src/spaces/copilot/rendu/export/banqueDecisions1.test.ts
// BANQUE-DECISIONS-1 (11/12/2026, nuit) — suites de la recette navigateur BANQUE-RECETTE-1, défauts de FORME (commit
// normal) : signe moins au rendu PDF, nom d'annexe répété, nom du classeur, bouton « Dossier complet (.zip) » visible sans
// ouvrir le formulaire. Les corrections proposées à Albé ont chacune leur fichier (banqueDecision*.test.ts).
// Données FICTIVES uniquement.
// Sous Windows : node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/banqueDecisions1.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { donneesProjetDepuisConversation } from './donneesProjet.ts';
import { dossierBanqueDepuisProjet } from './dossierBanque.ts';
import { MOINS_PDF, textePdfDocument, textePdfRecette } from './documentExportPdf.ts';
import { segmentNomAnnexe, tableDesAnnexes, type PieceJointe } from './piecesJointes.ts';
import { nomFichierBilanTresorerie } from './bilanTresorerieExcel.ts';
import { DocumentsProjet } from '../../components/DocumentsProjet.tsx';
import { LIBELLE_DOSSIER_COMPLET, texteDossierComplet } from '../../components/PiecesJointesBanque.tsx';
import { bilan, EDITE, Q, sansTitre } from './__fixtures__/banqueDecisionsProjets.ts';

// ── 5. Défauts de forme (commit normal) ──

test('PDF : le signe moins U+2212 est dessiné par le tiret demi-cadratin (WinAnsi), jamais par le trait d’union', () => {
  assert.equal(MOINS_PDF, '–');
  for (const t of ['Ventes −5 %', 'Ventes −5 % et travaux +10 %', 'Résultat avant impôt (CA HT − coût total)', 'CA HT − coût total = 211 796 €']) {
    // BANQUE-REPRISE-1 : rendu du dossier banque (textePdfRecette) ; les autres PDF (textePdfDocument) restent comme sur main.
    const r = textePdfRecette(t);
    assert.ok(r.includes(MOINS_PDF), r);
    assert.ok(!r.includes('-') && !r.includes('−'), r);
    assert.ok(!textePdfDocument(t).includes(MOINS_PDF), 'hors dossier banque : inchangé');
  }
  // Le trait d'union d'un mot composé reste un trait d'union.
  assert.equal(textePdfRecette('pré-commercialisation'), 'pré-commercialisation');
});

test('nom d’annexe : les mots du type déjà en tête du nom de fichier ne sont pas répétés', () => {
  assert.equal(segmentNomAnnexe('promesse_compromis', 'compromis-FICTIF.pdf'), 'promesse-compromis-FICTIF');
  assert.equal(segmentNomAnnexe('promesse_compromis', 'compromis.pdf'), 'promesse-compromis');
  assert.equal(segmentNomAnnexe('promesse_compromis', 'Promesse compromis signé.pdf'), 'promesse-compromis-signe');
  assert.equal(segmentNomAnnexe('arrete_pc', 'Arrêté PC n°42.pdf'), 'arrete-pc-n-42');
  assert.equal(segmentNomAnnexe('kbis', 'Kbis SCCV.pdf'), 'kbis-SCCV');
  // Aucun recouvrement : nom gardé tel quel derrière le type.
  assert.equal(segmentNomAnnexe('plans', 'plan-masse.png'), 'plans-plan-masse');
  assert.equal(segmentNomAnnexe('promesse_compromis', 'Acte FICTIF.pdf'), 'promesse-compromis-Acte-FICTIF');
  const p: PieceJointe = { id: 'x', type: 'promesse_compromis', nom: 'compromis-FICTIF.pdf', format: 'pdf', mime: 'application/pdf', taille: 403, jointeLe: '2026-12-11T22:00:00.000Z', empreinteSha256: 'a'.repeat(64) };
  assert.equal(tableDesAnnexes([p])[0].nomArchive, 'annexe-01-promesse-compromis-FICTIF.pdf');
  assert.doesNotMatch(tableDesAnnexes([p])[0].nomArchive, /compromis-compromis/);
});

test('nom du classeur : même partie « projet » que le dossier PDF / Word (titre ou « Opération immobilière »)', () => {
  const pre = sansTitre();
  const d = dossierBanqueDepuisProjet(pre, EDITE);
  const projet = d.nomFichier.replace(/^dossier-financement-/, '').replace(/-\d{4}-\d{2}-\d{2}$/, '');
  assert.equal(nomFichierBilanTresorerie(pre, EDITE), `dossier-banque-bilan-tresorerie-${projet}-${EDITE}.xlsx`);
  const complet = donneesProjetDepuisConversation([Q, bilan()]);
  const dc = dossierBanqueDepuisProjet(complet, EDITE);
  assert.equal(nomFichierBilanTresorerie(complet, EDITE), `dossier-banque-bilan-tresorerie-${dc.nomFichier.replace(/^dossier-financement-/, '').replace(/-\d{4}-\d{2}-\d{2}$/, '')}-${EDITE}.xlsx`);
  assert.equal(nomFichierBilanTresorerie(complet, EDITE), `dossier-banque-bilan-tresorerie-Residence-des-Tilleuls-FICTIF-${EDITE}.xlsx`);
  assert.doesNotMatch(nomFichierBilanTresorerie(pre, EDITE), /-projet-/);
});

test('écran : « Dossier complet (.zip) » visible dès que le dossier banque peut être produit, sans ouvrir le formulaire', () => {
  const html = renderToStaticMarkup(h(DocumentsProjet, { messages: [Q, bilan()] }));
  assert.match(html, /Télécharger le dossier banque en PDF/, 'dossier exportable');
  assert.ok(html.includes(LIBELLE_DOSSIER_COMPLET), 'bouton visible formulaire fermé');
  assert.match(html, /aria-label="Télécharger le dossier banque complet \(\.zip\)"/);
  assert.ok(!html.includes('Pièces jointes du dossier banque'), 'panneau des pièces jointes fermé');
  // Projet non exploitable : aucun bouton (même condition que PDF / Word).
  assert.equal(renderToStaticMarkup(h(DocumentsProjet, { messages: [Q] })), '');
  // Formulaire ouvert : un seul bouton d'archive, celui du panneau des pièces jointes (source du composant).
  const comp = readFileSync(new URL('../../components/DocumentsProjet.tsx', import.meta.url), 'utf8');
  assert.match(comp, /nature === 'dossier_banque' && !formulairePieces && \(/);
  assert.equal(texteDossierComplet({ table: [1], ecartees: [] }), 'Dossier complet téléchargé : dossier, table des annexes et 1 pièce jointe.');
  assert.equal(texteDossierComplet({ table: [1, 2], ecartees: ['x.pdf illisible.'] }), 'Dossier complet téléchargé : dossier, table des annexes et 2 pièces jointes. Pièces écartées : x.pdf illisible.');
});
