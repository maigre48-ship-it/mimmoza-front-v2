// src/spaces/copilot/rendu/export/banqueDecisionCredit.test.ts
// BANQUE-DECISIONS-1 — crédit sollicité (déclaré) rapproché de l'encours maximal calculé (section 7) ; vigilance au-delà de 20 %.
// Commit « À VALIDER PAR ALBÉ » : ce fichier part avec le commit si Albé le refuse (git revert). Données FICTIVES uniquement.
// Sous Windows : node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/banqueDecisionCredit.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import { dossierBanqueDepuisProjet } from './dossierBanque.ts';
import { eur, textesDuDocumentComplet } from './documentExport.ts';
import { construirePdfDocument } from './documentExportPdf.ts';
import { ecartCreditFiche } from './ficheComite.ts';
import { planFinancement, rapprochementCredit, SEUIL_ECART_CREDIT_SOLLICITE_PCT } from './dossierBanqueFinancement.ts';
import { avecMarche, EDITE, sansTitre } from './__fixtures__/banqueDecisionsProjets.ts';

test('À VALIDER — rapprochementCredit : écart chiffré, vigilance au-delà de SEUIL_ECART_CREDIT_SOLLICITE_PCT (20 %), jamais de jugement', () => {
  assert.equal(SEUIL_ECART_CREDIT_SOLLICITE_PCT, 20);
  assert.equal(rapprochementCredit(undefined, 1_000_000), null, 'rien de déclaré');
  assert.equal(rapprochementCredit(1_200_000, null), null, 'rien de calculé');
  const dans = rapprochementCredit(1_200_000, 1_000_000)!;
  assert.deepEqual([dans.ecartPct, dans.vigilance, dans.texte], [20, null, 'encours maximal calculé : 1 000 000 € (section 7)'], 'exactement 20 % : sous le seuil (strictement au-delà)');
  const dessus = rapprochementCredit(1_201_000, 1_000_000)!;
  assert.equal(dessus.ecartPct, 20.1);
  assert.equal(dessus.vigilance, 'Financement : crédit sollicité (déclaré, montant en annexe A) supérieur de 20,1 % à l’encours maximal calculé de 1 000 000 € (section 7) — écart au-delà du seuil de vigilance Mimmoza de 20 %.');
  const dessous = rapprochementCredit(700_000, 1_000_000)!;
  assert.equal(dessous.ecartPct, -30);
  assert.match(dessous.vigilance!, /inférieur de 30 % à l’encours maximal calculé/);
  const zero = rapprochementCredit(500_000, 0)!;
  assert.equal(zero.ecartPct, null);
  assert.match(zero.vigilance!, /ne tire aucun crédit \(encours maximal calculé : 0 €, section 7\)/);
  for (const r of [dans, dessus, dessous, zero]) assert.doesNotMatch(`${r.texte} ${r.vigilance ?? ''}`, /insuffisant|excessif|trop|surdimensionn|conforme|refus|risqu/i);
  assert.equal(ecartCreditFiche(dessus), '+20,1 %, au-delà du seuil de 20 %');
  assert.equal(ecartCreditFiche(dans), '+20 %');
  assert.equal(ecartCreditFiche(dessous), '−30 %, au-delà du seuil de 20 %');
});

test('À VALIDER — dossier : encours calculé à côté du crédit sollicité (fiche + section 7), vigilance section 11, montant déclaré seulement en annexe A, fiche sur une page', () => {
  const p = avecMarche();
  const pieces = { creditSollicite: 3_200_000, apportFondsPropres: 800_000, creditDureeMois: 30, dateDemarrage: '2027-03-01' };
  const d = dossierBanqueDepuisProjet(p, EDITE, { pieces, dateDemarrage: pieces.dateDemarrage });
  const fin = planFinancement(p.bilan, 's', { pieces });
  const encours = fin.creditMaxCalcule!;
  assert.ok(encours > 0);
  const r = rapprochementCredit(3_200_000, encours)!;
  // Fiche : ligne « Encours maximal calculé » sous le crédit sollicité (déclaré), écart chiffré.
  const dem = d.fiche!.elements.find((e) => e.type === 'tableau' && e.titre === 'Demande et porteur');
  assert.ok(dem && dem.type === 'tableau');
  assert.equal(dem.lignes[0][1], '3 200 000 € (déclaré)');
  assert.deepEqual(dem.lignes[2].slice(0, 3), ['Encours maximal calculé', `${eur(encours)} (section 7)`, 'Écart au crédit sollicité']);
  assert.equal(dem.lignes[2][3], ecartCreditFiche(r));
  // Section 7 : ligne « Crédit sollicité » sans le montant déclaré (règle BANQUE-PIECES-1), encours et écart.
  const s7 = d.sections.find((x) => /^7\./.test(x.titre))!;
  const res = s7.elements.find((e) => e.type === 'tableau' && /ressources/.test(e.titre ?? ''));
  assert.ok(res && res.type === 'tableau');
  const l = res.lignes.find((x) => x[0] === 'Crédit sollicité')!;
  assert.equal(l[1], 'déclaré par l’utilisateur (montant en annexe A)');
  assert.match(l[2], new RegExp(`^rapproché de l’encours maximal calculé \\(${eur(encours)}\\) : écart de \\+`));
  // Section 11 : le point de vigilance (écart > 20 %) ; la fiche le reprend dans sa ligne, hors des 5 places.
  const v11 = d.sections.find((x) => /^11\./.test(x.titre))!.elements.flatMap((e) => (e.type === 'puces' ? [...e.items] : []));
  if (Math.abs(r.ecartPct!) > SEUIL_ECART_CREDIT_SOLLICITE_PCT) {
    assert.ok(v11.includes(r.vigilance!));
    assert.ok(!d.fiche!.elements.some((e) => e.type === 'puces' && e.items.includes(r.vigilance!)), 'repris dans la ligne de la fiche, pas en double');
  }
  // Montant déclaré jamais repris dans les sections 1 à 11.
  const t1a11 = textesDuDocumentComplet({ ...d, sections: d.sections.slice(0, 11), fiche: undefined, manques: [] }).join('\n');
  assert.ok(!t1a11.includes('3 200 000'));
  // Fiche sur UNE page, même avec la ligne en plus et une durée déclarée.
  assert.equal(construirePdfDocument(d).getNumberOfPages(), construirePdfDocument({ ...d, fiche: undefined }).getNumberOfPages() + 1);
  // Pré-dossier (aucune trésorerie calculée) : ni ligne, ni vigilance ; montant déclaré seul.
  const pre = dossierBanqueDepuisProjet(sansTitre(), EDITE, { pieces });
  const demPre = pre.fiche!.elements.find((e) => e.type === 'tableau' && e.titre === 'Demande et porteur');
  assert.ok(demPre && demPre.type === 'tableau' && !demPre.lignes.some((x) => x[0] === 'Encours maximal calculé'));
  assert.ok(!textesDuDocumentComplet(pre).some((x) => /encours maximal calculé/.test(x)));
});
