// src/spaces/copilot/rendu/export/banqueDecisionTtcHt.test.ts
// BANQUE-DECISIONS-1 — « TTC ou HT ? » : la question du chat devient un constat dans les sections 5 et 11.
// Commit « À VALIDER PAR ALBÉ » : ce fichier part avec le commit si Albé le refuse (git revert). Données FICTIVES uniquement.
// Sous Windows : node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/banqueDecisionTtcHt.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import { dossierBanqueDepuisProjet, CONSTAT_BASE_PRIX_MARCHE, CONSTAT_BASE_PRIX_VIGILANCE, constatBasePrix } from './dossierBanque.ts';
import { textesDuDocumentComplet } from './documentExport.ts';
import { sansQuestionOuverte } from './ficheComite.ts';
import { avecMarche, EDITE, textePdf, texteWord } from './__fixtures__/banqueDecisionsProjets.ts';

test('À VALIDER — base du prix non précisée : constat (sans « ? ») en sections 5 et 11, au PDF et au Word ; fiche = section 11', async () => {
  const d = dossierBanqueDepuisProjet(avecMarche(), EDITE);
  const s5 = d.sections.find((x) => /^5\./.test(x.titre))!, s11 = d.sections.find((x) => /^11\./.test(x.titre))!;
  const lignes5 = s5.elements.flatMap((e) => (e.type === 'encadre' ? [...e.lignes] : []));
  const v11 = s11.elements.flatMap((e) => (e.type === 'puces' ? [...e.items] : []));
  assert.ok(lignes5.some((l) => l.includes(`(${CONSTAT_BASE_PRIX_MARCHE})`)), 'section 5');
  assert.ok(v11.some((l) => /^Marché : prix de sortie retenu/.test(l) && l.includes(`(${CONSTAT_BASE_PRIX_VIGILANCE})`)), 'section 11');
  for (const t of textesDuDocumentComplet(d)) assert.ok(!t.includes('?'), t);
  assert.doesNotMatch(textePdf(d), /TTC ou HT|\?/);
  assert.doesNotMatch(await texteWord(d), /TTC ou HT|\?/);
  // La fiche reprend le texte de la section 11 tel quel (sansQuestionOuverte n'a plus rien à retirer).
  for (const v of v11) assert.equal(sansQuestionOuverte(v), v);
  // Constat idempotent ; le texte du moteur (partagé avec le chat, où la question reste posée) n'est pas modifié.
  const q = 'prix retenu 5 200 €/m² (base non précisée : TTC ou HT ? comparé tel quel, sans conversion), +106,8 %';
  assert.equal(constatBasePrix(q), `prix retenu 5 200 €/m² (${CONSTAT_BASE_PRIX_MARCHE}), +106,8 %`);
  assert.equal(constatBasePrix(constatBasePrix(q)), constatBasePrix(q));
});
