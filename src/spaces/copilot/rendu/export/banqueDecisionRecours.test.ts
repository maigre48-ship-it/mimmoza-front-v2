// src/spaces/copilot/rendu/export/banqueDecisionRecours.test.ts
// BANQUE-DECISIONS-1 — « Purge des recours » → « Délais de recours » au rendu ; ni « purge » ni « purgé » dans les livrables.
// Commit « À VALIDER PAR ALBÉ » : ce fichier part avec le commit si Albé le refuse (git revert). Données FICTIVES uniquement.
// Sous Windows : node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/banqueDecisionRecours.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import { dossierBanqueDepuisProjet } from './dossierBanque.ts';
import { libelleRecours, textesDuDocumentComplet } from './documentExport.ts';
import { avecMarche, EDITE, sansTitre, textePdf, texteClasseur, texteWord } from './__fixtures__/banqueDecisionsProjets.ts';

test('À VALIDER — ni « purge » ni « purgé » dans le PDF, le Word et le classeur ; « Délais de recours » en sections 9 et 10', async () => {
  for (const [p, options] of [[avecMarche(), { dateDemarrage: '2027-03-01' }], [avecMarche(), {}], [sansTitre(), {}]] as const) {
    const d = dossierBanqueDepuisProjet(p, EDITE, options);
    assert.doesNotMatch(textesDuDocumentComplet(d).join('\n'), /purg/i);
    assert.doesNotMatch(textePdf(d), /purg/i);
    assert.doesNotMatch(await texteWord(d), /purg/i);
    assert.doesNotMatch(await texteClasseur(p, options), /purg/i);
  }
  const d = dossierBanqueDepuisProjet(avecMarche(), EDITE, { dateDemarrage: '2027-03-01' });
  const lignes = (re: RegExp) => d.sections.find((x) => re.test(x.titre))!.elements.flatMap((e) => (e.type === 'tableau' ? e.lignes.map((l) => l[0]) : []));
  assert.ok(lignes(/^9\./).includes('Délais de recours'), 'section 9 : phase');
  assert.ok(lignes(/^10\./).includes('Durée des délais de recours'), 'section 10 : hypothèse');
  assert.match(await texteClasseur(avecMarche()), /Durée des délais de recours/);
  // Sans date de démarrage : durées par défaut, même libellé.
  assert.ok(lignes(/^9\./).length > 0);
  // Libellé du moteur inchangé (clé interne) ; transformation idempotente.
  assert.equal(libelleRecours('Durée de purge des recours'), 'Durée des délais de recours');
  assert.equal(libelleRecours('Purge des recours'), 'Délais de recours');
  assert.equal(libelleRecours(libelleRecours('Durée de purge des recours')), 'Durée des délais de recours');
  assert.equal(libelleRecours('Durée des travaux'), 'Durée des travaux');
});
