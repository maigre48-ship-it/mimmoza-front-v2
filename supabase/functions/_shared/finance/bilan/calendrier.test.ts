// BILAN-DUREES-1 — durées des phases, calendrier et frais financiers expliqués du bilan programme du tchat.
// Node : node --experimental-transform-types --no-warnings --test supabase/functions/_shared/finance/bilan/calendrier.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateChatBilan } from '../chatBilan.ts';
import { entreesDepuisProgramme, type EntreesProgramme } from './programme.ts';
import { calendrierEtFraisFinanciers } from './calendrier.ts';

const E = { titre: 'Résidence d’essai (FICTIF)', sdp_m2: 1200, prix_vente_m2_eur: 5200, foncier_eur: 900_000, cout_travaux_eur_m2_sdp: 1900 };
// deno-lint-ignore no-explicit-any
const data = (r: unknown) => (r as any).data;
const sansEntree = (d: Record<string, unknown>) => { const { chiffres_entree: _c, ...reste } = d; return reste; };

test('ÉTEINT — sans option, sortie identique ; les champs de durée sont ignorés comme avant', () => {
  const avant = calculateChatBilan(E);
  assert.deepEqual(calculateChatBilan(E, null, {}), avant);
  assert.equal(data(avant).calendrier, undefined);
  assert.equal(data(avant).frais_financiers_detail, undefined);
  const avecDurees = calculateChatBilan({ ...E, duree_permis_mois: 14, taux_credit_pct: 6, date_debut_operation: 'xx' });
  assert.equal(avecDurees.status, 'ok');
  assert.deepEqual(sansEntree(data(avecDurees)), sansEntree(data(avant)));
});

test('ÉTEINT — entrées du moteur sans planning ni taux : aucune clé ajoutée', () => {
  const p: EntreesProgramme = { sdpM2: 1200, prixVenteEurM2: 5200, foncierEur: 900_000 };
  const r = entreesDepuisProgramme(p);
  assert.equal(r.entrees.planning, undefined);
  assert.equal(r.entrees.financement, undefined);
  assert.ok(!r.hypotheses.some((h) => h.cle.startsWith('planning.') || h.cle === 'tauxCreditPct'));
});

test('ALLUMÉ — calendrier par défaut : 3 + 6 + 3 mois avant l’acte, 18 mois de travaux, ventes dès le permis', () => {
  const d = data(calculateChatBilan(E, null, { durees: true }));
  const ph = Object.fromEntries(d.calendrier.phases.map((x: { cle: string; debut_mois: number; fin_mois: number }) => [x.cle, [x.debut_mois, x.fin_mois]]));
  assert.deepEqual(ph, { acquisition: [0, 3], permis: [3, 9], purge: [9, 12], travaux: [12, 30], commercialisation: [9, 33] });
  assert.equal(d.calendrier.duree_operation_mois, 33);
  assert.ok(d.calendrier.durees.every((x: { provenance: string }) => x.provenance === 'defaut'));
  assert.equal(d.durees_supposees.length, 5);
  assert.ok(d.durees_supposees.some((x: string) => x.startsWith('J’ai supposé 6 mois pour « durée d’obtention du permis de construire » [H]') && x.endsWith('dites-moi si c’est différent.')));
  assert.equal(d.a_citer['duree.dureePermisMois'], '6 mois [H]');
  // À VALIDER PAR ALBÉ : repère dit avec chaque durée supposée ; ventes dès l'obtention du permis.
  assert.ok(d.durees_supposees.some((x: string) => x.includes('C. urb. R600-2')));
  assert.match(d.frais_financiers_detail.explication, /dont .* de portage du foncier/);
});

test('ALLUMÉ — durées données par l’utilisateur : provenance utilisateur, plus de « j’ai supposé » pour elles, dates', () => {
  const d = data(calculateChatBilan({ ...E, duree_permis_mois: 12, duree_travaux_mois: 24, date_debut_operation: '2027-01' }, null, { durees: true }));
  const permis = d.calendrier.durees.find((x: { cle: string }) => x.cle === 'dureePermisMois');
  assert.equal(permis.mois, 12);
  assert.equal(permis.provenance, 'utilisateur');
  assert.equal(d.durees_supposees.length, 3);
  assert.ok(!d.durees_supposees.some((x: string) => /permis de construire|travaux/.test(x)));
  const acte = d.calendrier.jalons.find((x: { libelle: string }) => x.libelle.startsWith('Acte'));
  assert.deepEqual([acte.mois, acte.date], [18, '2028-07']);
  assert.ok(d.hypotheses.some((x: string) => x.startsWith('Durée d’obtention du permis de construire : 12 mois — donnée utilisateur')));
});

test('ALLUMÉ — frais financiers : intérêts = poste du bilan, portage foncier entre 0 et les intérêts, total = section financière', () => {
  const d = data(calculateChatBilan(E, null, { durees: true }));
  const f = d.frais_financiers_detail;
  const poste = d.postes.find((x: { label: string }) => x.label === 'Intérêts sur l\'encours');
  assert.equal(f.interets_eur, poste.montant_eur);
  assert.ok(f.dont_portage_foncier_eur > 0 && f.dont_portage_foncier_eur < f.interets_eur);
  assert.equal(f.total_frais_financiers_eur, d.totaux_sections_eur.financier);
  assert.equal(f.interets_eur + f.autres_frais_financiers_eur, f.total_frais_financiers_eur);
  assert.equal(f.taux_credit_provenance, 'defaut');
  assert.equal(f.taux_credit_pct, 4);
});

test('ALLUMÉ — plus de mois de permis ou un taux plus haut : plus d’intérêts, résultat plus bas', () => {
  const r = (x: Record<string, unknown>) => data(calculateChatBilan({ ...E, ...x }, null, { durees: true }));
  const a = r({ duree_permis_mois: 6 }), b = r({ duree_permis_mois: 12 }), c = r({ taux_credit_pct: 6 });
  assert.ok(b.frais_financiers_detail.interets_eur > a.frais_financiers_detail.interets_eur);
  assert.ok(b.resultat_eur < a.resultat_eur);
  assert.ok(a.frais_financiers_detail.cout_mois_permis_supplementaire_eur > 0);
  assert.ok(c.frais_financiers_detail.interets_eur > a.frais_financiers_detail.interets_eur);
  assert.equal(c.frais_financiers_detail.taux_credit_provenance, 'utilisateur');
});

test('ALLUMÉ — date de début illisible : erreur, aucun montant', () => {
  const r = calculateChatBilan({ ...E, date_debut_operation: '2027-13' }, null, { durees: true });
  assert.equal(r.status, 'error');
});

test('ALLUMÉ — mode déclaré (sans SDP) : inchangé (frais financiers déclarés par l’utilisateur)', () => {
  const declare = { base_montants: 'HT', recettes_eur: 2_000_000, foncier_eur: 400_000, frais_acquisition_eur: 30_000, travaux_eur: 900_000, honoraires_eur: 200_000, assurances_eur: 20_000, taxes_eur: 50_000, commercialisation_eur: 40_000, financement_eur: 60_000, aleas_eur: 50_000, autres_couts_eur: 0 };
  assert.deepEqual(calculateChatBilan(declare, null, { durees: true }), calculateChatBilan(declare));
});

test('calendrierEtFraisFinanciers : null si le programme est incomplet', () => {
  assert.equal(calendrierEtFraisFinanciers({ sdpM2: 1000, prixVenteEurM2: null, foncierEur: 500_000 }), null);
});
