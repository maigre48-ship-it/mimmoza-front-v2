// src/spaces/copilot/rendu/export/banqueDecisionEcln.test.ts
// BANQUE-DECISIONS-1 — repère ECLN (prix du neuf départemental, SDES) activé par défaut dans le dossier banque.
// Commit « À VALIDER PAR ALBÉ » : ce fichier part avec le commit si Albé le refuse (git revert). Données FICTIVES uniquement.
// Sous Windows : node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/banqueDecisionEcln.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import type { DonneesProjet } from './donneesProjet.ts';
import { dossierBanqueDepuisProjet } from './dossierBanque.ts';
import { textesDuDocumentComplet } from './documentExport.ts';
import { donneesProjetDepuisConversation } from './donneesProjet.ts';
import { avecMarche, bilan, EDITE, ENTREE, marche, Q, textePdf } from './__fixtures__/banqueDecisionsProjets.ts';

test('À VALIDER — repère ECLN par défaut : sans neuf DVF, l’écart se lit au neuf départemental (seuil +15 %) ; repereEcln: false = sortie d’avant', async () => {
  // Parcelle FICTIVE dans les Pyrénées-Atlantiques (code 64999), marché DVF « Ville-Moyenne » FICTIF sans neuf.
  const p: DonneesProjet = { ...avecMarche(), parcelle: { idu: '64999000AB0123', commune: 'Villefictive', insee: '64999', surfaceM2: 1450 } };
  const d = dossierBanqueDepuisProjet(p, EDITE), avant = dossierBanqueDepuisProjet(p, EDITE, { repereEcln: false });
  assert.deepEqual(d.sections, dossierBanqueDepuisProjet(p, EDITE, { repereEcln: true }).sections, 'défaut = true');
  const ecart = (x: typeof d) => x.sections[0].elements.flatMap((e) => (e.type === 'tableau' ? e.lignes : [])).find((l) => l[0] === 'Écart prix de sortie / marché')![1];
  // Fusion avec BANQUE-COHERENCE-1 : le repère est lu pour le type du PROGRAMME (collectif → appartements), plus pour le type
  // majoritaire des ventes (AVANT la fusion : « … ECLN 2026-T3, maisons neuves réservées », +29,4 %) ; à 5 200 €/m² l'écart
  // aux appartements neufs du département est sous +15 % : pas de point de vigilance « prix de sortie ».
  assert.match(ecart(d), /par rapport à la moyenne départementale ECLN 2026-T3, appartements neufs réservés/);
  assert.match(ecart(avant), /par rapport à l’ancien, maisons faute de ventes d’appartements \(neuf non disponible\)/);
  const v11 = (x: typeof d) => x.sections.find((s) => /^11\./.test(s.titre))!.elements.flatMap((e) => (e.type === 'puces' ? [...e.items] : []));
  assert.ok(!v11(d).some((v) => /^Marché : prix de sortie retenu au bilan supérieur/.test(v)));
  // Seuil du neuf (+15 %) appliqué au repère départemental : même projet FICTIF vendu 6 500 €/m².
  const pCher: DonneesProjet = { ...donneesProjetDepuisConversation([Q, marche(), bilan({ ...ENTREE, prix_vente_m2_eur: 6500 })]), parcelle: p.parcelle };
  assert.ok(v11(dossierBanqueDepuisProjet(pCher, EDITE)).some((v) => /^Marché : prix de sortie retenu au bilan supérieur de .* ECLN .* seuil de vigilance Mimmoza de \+15 %/.test(v)));
  assert.ok(v11(avant).some((v) => /applicable à l’ancien/.test(v)));
  // Source ECLN datée au format français partout (plus de « publié le 2026-11-24 »). (« ? », « purge » : tests des autres
  // décisions, ce fichier n'en dépend pas pour rester valable si l'une d'elles est refusée.)
  const tout = textesDuDocumentComplet(d).join('\n');
  assert.match(tout, /SDES, enquête ECLN/);
  assert.doesNotMatch(tout, /publié le \d{4}-/);
  // Aucune adresse web dans une cellule de tableau (elle écrasait la colonne Indicateur) ; l'adresse reste dans la liste des sources.
  for (const s of d.sections.slice(0, 11)) for (const e of s.elements) if (e.type === 'tableau') for (const l of e.lignes) for (const c of l) assert.doesNotMatch(c, /https?:\/\//, `${s.titre} : ${c}`);
  const sources5 = d.sections.find((s) => /^5\./.test(s.titre))!.elements.flatMap((e) => (e.type === 'puces' ? [...e.items] : []));
  assert.ok(sources5.some((x) => /SDES, enquête ECLN.*https:\/\/www\.statistiques\.developpement-durable\.gouv\.fr\//.test(x)), 'adresse citée dans les sources');
  assert.match(textePdf(d), /SDES, enqu/);
  // Sans parcelle (aucun département connu) : rien ne change, avec ou sans l'option.
  assert.deepEqual(dossierBanqueDepuisProjet(avecMarche(), EDITE).sections, dossierBanqueDepuisProjet(avecMarche(), EDITE, { repereEcln: false }).sections);
});
