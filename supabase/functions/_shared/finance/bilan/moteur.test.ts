// supabase/functions/_shared/finance/bilan/moteur.test.ts
// T3.5 / T3.6 — tests unitaires du moteur de bilan unique : cas calculables à la main, postes par défaut, prix
// multiples, TVA, arrondis, trésorerie, frais financiers sur l'encours, inversion, sensibilité, chiffrage BIM.
// TOUTES LES VALEURS SONT DES VALEURS D'ESSAI, NON REPRÉSENTATIVES.
// Lancement : node --test supabase/functions/_shared/finance/bilan/moteur.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import { arrondi2, calculerBilanUnique, dateDuMois, fmt, moisEntre } from './moteur.ts';
import { chargeFonciereMaximale } from './inversion.ts';
import { sensibilite } from './sensibilite.ts';
import { DEFAUTS } from './defauts.ts';
import type { EntreesBilan } from './types.ts';
import { chiffrageEssai } from '../../../../../src/lib/bim/__fixtures__/chiffrageEssai.ts';

const proche = (obtenu: number, attendu: number, tol = 0.005) =>
  assert.ok(Math.abs(obtenu - attendu) <= tol, `obtenu ${obtenu}, attendu ${attendu} (± ${tol})`);

/** Opération minimale : tous les postes par défaut mis à zéro EXPLICITEMENT (saisis), calendrier court. */
function minimale(surcharge: Partial<EntreesBilan> = {}): EntreesBilan {
  return {
    foncier: { prixEur: 1_000_000, fraisAcquisitionPct: 10, droitsPct: 0, tvaPct: 0 },
    surfaces: { sdpM2: 1000 },
    construction: { base: { mode: 'montant', montantHT: 2_000_000 }, vrdPct: 0, exterieursPct: 0, aleasPct: 0 },
    honoraires: { moePct: 0, betPct: 0, assuranceDoPct: 0, geometreEur: 0, etudeSolEur: 0, spsCtOpcEur: 0, diversEur: 0 },
    commercial: { commercialisationPctCa: 0, commercialisationFixeEur: 0, taxeAmenagementEurM2Sdp: 0 },
    recettes: [{ type: 'libre', montantEur: 4_000_000, encaissement: 'livraison' }],
    planning: { moisActe: 0, moisDebutTravaux: 0, dureeTravauxMois: 2, moisDebutCommercialisation: 0, dureeCommercialisationMois: 1 },
    financement: { tauxCreditPct: 0, fraisDossierEur: 0 },
    ...surcharge,
  };
}

// ── 1. Cas calculables à la main ────────────────────────────────────────────

test('à la main — marge, marges sur CA et sur coûts, seuil de rentabilité', () => {
  const r = calculerBilanUnique(minimale());
  assert.equal(r.statut, 'complet');
  assert.equal(r.indicateurs.caHT.valeur, 4_000_000);
  assert.equal(r.indicateurs.totalFoncier.valeur, 1_100_000);       // 1 000 000 + 10 %
  assert.equal(r.indicateurs.totalTravaux.valeur, 2_000_000);
  assert.equal(r.indicateurs.prixRevientHT.valeur, 3_100_000);
  assert.equal(r.indicateurs.margeBrute.valeur, 900_000);
  assert.equal(r.indicateurs.margeNette.valeur, 900_000);
  assert.equal(r.indicateurs.margeSurCaPct.valeur, 22.5);           // 900 / 4 000
  assert.equal(r.indicateurs.margeSurCoutsPct.valeur, 29.03);       // 900 / 3 100 = 29,032…
  assert.equal(r.indicateurs.seuilRentabiliteCA.valeur, 3_100_000); // aucun coût proportionnel au CA
  assert.equal(r.indicateurs.seuilRentabilitePctCA.valeur, 77.5);
  assert.equal(r.indicateurs.dureeOperationMois, 2);
});

test('à la main — échéancier : foncier à l\'acte, travaux linéaires, recette à la livraison', () => {
  const r = calculerBilanUnique(minimale());
  assert.deepEqual(r.tresorerie.map((m) => m.fluxOperation), [-2_100_000, -1_000_000, 4_000_000]);
  assert.deepEqual(r.tresorerie.map((m) => m.cumulOperation), [-2_100_000, -3_100_000, 900_000]);
  assert.equal(r.indicateurs.besoinMaxTresorerie.valeur, 3_100_000);
});

test('à la main — TRI projet sur flux = racine du trinôme 4x² − x − 2,1 = 0', () => {
  const r = calculerBilanUnique(minimale());
  const x = (1 + Math.sqrt(1 + 4 * 4 * 2.1)) / 8;
  const mensuel = 1 / x - 1;
  proche(r.tri.projet.valeurPct!, (Math.pow(1 + mensuel, 12) - 1) * 100);
  assert.equal(r.tri.fondsPropres.valeurPct, null);
  assert.match(r.tri.fondsPropres.motif!, /aucun apport/);
});

test('à la main — frais financiers sur l\'encours (D-5) : 12 %/an = 1 %/mois, intérêts capitalisés', () => {
  // m0 : tirage 2 100 000 ; m1 : intérêts 21 000, tirage 1 021 000 → encours 3 121 000 ;
  // m2 : intérêts 31 210, remboursement 3 121 000, reste 847 790 distribués.
  const r = calculerBilanUnique(minimale({ financement: { tauxCreditPct: 12, fraisDossierEur: 0 } }));
  assert.deepEqual(r.tresorerie.map((m) => m.interets), [0, 21_000, 31_210]);
  assert.deepEqual(r.tresorerie.map((m) => m.encoursCredit), [2_100_000, 3_121_000, 0]);
  assert.equal(r.indicateurs.interets.valeur, 52_210);
  assert.equal(r.indicateurs.totalFinancier.valeur, 52_210);
  assert.equal(r.indicateurs.margeNette.valeur, 847_790);
  assert.equal(r.indicateurs.creditMaxEncours.valeur, 3_121_000);
  assert.equal(r.indicateurs.besoinMaxTresorerie.valeur, 3_121_000);
  assert.equal(r.tresorerie[2].distributionFondsPropres, 847_790);
});

test('à la main — fonds propres d\'abord, puis crédit ; TRI des fonds propres', () => {
  // Apport 600 000 : m0 600 000 FP + 1 500 000 crédit ; m1 intérêts 15 000 → crédit 2 515 000 ;
  // m2 intérêts 25 150 → remboursement, distribution 4 000 000 − 25 150 − 2 515 000 = 1 459 850.
  const r = calculerBilanUnique(minimale({ financement: { tauxCreditPct: 12, fraisDossierEur: 0, fondsPropresEur: 600_000 } }));
  assert.deepEqual(r.tresorerie.map((m) => m.apportFondsPropres), [600_000, 0, 0]);
  assert.deepEqual(r.tresorerie.map((m) => m.encoursCredit), [1_500_000, 2_515_000, 0]);
  assert.equal(r.indicateurs.interets.valeur, 40_150);
  assert.equal(r.tresorerie[2].distributionFondsPropres, 1_459_850);
  assert.equal(r.indicateurs.fondsPropres.valeur, 600_000);
  // TRI FP : −600 000 au mois 0, +1 459 850 au mois 2 → (1 459 850 / 600 000)^(1/2) − 1 par mois.
  const mensuel = Math.sqrt(1_459_850 / 600_000) - 1;
  proche(r.tri.fondsPropres.valeurPct!, (Math.pow(1 + mensuel, 12) - 1) * 100);
});

test('à la main — plafond de crédit dépassé : complément de fonds propres signalé', () => {
  const r = calculerBilanUnique(minimale({ financement: { tauxCreditPct: 0, fraisDossierEur: 0, fondsPropresEur: 0, plafondCreditEur: 2_500_000 } }));
  assert.deepEqual(r.tresorerie.map((m) => m.apportFondsPropres), [0, 600_000, 0]);
  assert.equal(r.indicateurs.fondsPropres.valeur, 600_000);
  assert.ok(r.avertissements.some((a) => a.includes('Complément de fonds propres de 600 000')));
});

test('invariants de trésorerie — Σ encaissements = CA ; Σ flux de fonds propres = marge nette ; crédit soldé', () => {
  for (const fp of [undefined, 0, 300_000, 5_000_000]) {
    const e = minimale({ financement: { tauxCreditPct: 5, fraisDossierEur: 7000, ...(fp === undefined ? {} : { fondsPropresEur: fp }) } });
    const r = calculerBilanUnique(e);
    const somme = (k: keyof (typeof r.tresorerie)[number]) => r.tresorerie.reduce((s, m) => s + (m[k] as number), 0);
    proche(somme('encaissements'), r.indicateurs.caHT.valeur, 0.05);
    proche(somme('decaissementsOperation') + somme('fraisFinanciers'), r.indicateurs.prixRevientHT.valeur, 0.05);
    proche(somme('distributionFondsPropres') - somme('apportFondsPropres'), r.indicateurs.margeNette.valeur, 0.05);
    assert.equal(r.tresorerie.at(-1)!.encoursCredit, 0);
  }
});

// ── 2. Postes par défaut de la page (D-5 q. 3), chacun modifiable ──────────

test('postes de la page comptés par défaut, avec leur source, et modifiables un par un', () => {
  const e: EntreesBilan = {
    foncier: { prixEur: 500_000 }, surfaces: { sdpM2: 1000 },
    construction: { base: { mode: 'ratio' } },
    recettes: [{ type: 'libre', surfaceM2: 820, prixEurM2: 5000 }],
  };
  const r = calculerBilanUnique(e);
  const ligne = (cle: string) => r.couts.find((c) => c.cle === cle)!.montantHT.valeur;
  const base = 1000 * 1850;                                          // COUT_BATIMENT_REF_EUR_M2_SDP
  assert.equal(ligne('travaux.base'), base);
  assert.equal(ligne('travaux.vrd'), base * 0.06);
  assert.equal(ligne('travaux.exterieurs'), base * 0.03);
  assert.equal(ligne('travaux.aleas'), base * 0.03);
  assert.equal(ligne('honoraires.moe'), base * 0.10);
  assert.equal(ligne('honoraires.bet'), base * 0.03);
  assert.equal(ligne('honoraires.do'), base * 0.02);
  assert.equal(ligne('honoraires.geometre'), 6000);
  assert.equal(ligne('honoraires.etudeSol'), 12000);
  assert.equal(ligne('honoraires.spsCtOpc'), 15000);
  assert.equal(ligne('honoraires.divers'), 8000);
  assert.equal(ligne('foncier.frais'), 500_000 * 0.075);
  assert.equal(ligne('taxes.amenagement'), 1000 * 80);
  assert.equal(ligne('commercial.pct'), 820 * 5000 * 0.05);                // 5 % du CA : décision D2 (intégration 5)
  assert.equal(ligne('financier.dossier'), 8000);
  const h = (cle: string) => r.hypotheses.find((x) => x.cle === cle)!;
  assert.equal(h('betPct').source, 'defaut');
  assert.match(h('betPct').origine, /BilanPromoteurPage\.tsx/);
  assert.match(h('coutTravauxEurM2Sdp').origine, /constructionCostRefs\.ts/);
  // Chaque poste est modifiable ; 0 saisi vaut 0 et est marqué « saisi ».
  const r2 = calculerBilanUnique({ ...e, honoraires: { betPct: 0, geometreEur: 1234 } });
  assert.equal(r2.couts.find((c) => c.cle === 'honoraires.bet')!.montantHT.valeur, 0);
  assert.equal(r2.hypotheses.find((x) => x.cle === 'betPct')!.source, 'saisi');
  assert.equal(r2.couts.find((c) => c.cle === 'honoraires.geometre')!.montantHT.valeur, 1234);
});

test('aucun taux inventé : chaque défaut du registre cite sa source dans l\'existant', () => {
  for (const [cle, d] of Object.entries(DEFAUTS)) {
    assert.ok(d.origine.length > 10, `source absente : ${cle}`);
    if (d.valeur !== 0) assert.match(d.origine, /\.tsx?|ARCHITECTURE_CIBLE/, `défaut non nul sans fichier source : ${cle}`);
  }
});

test('chaque montant porte une formule et une provenance', () => {
  const r = calculerBilanUnique({ foncier: { prixEur: 500_000 }, surfaces: { sdpM2: 1000 }, construction: { base: { mode: 'ratio' } }, recettes: [{ type: 'libre', surfaceM2: 820, prixEurM2: 5000 }] });
  for (const c of r.couts) { assert.ok(c.montantHT.formule.length > 0, c.cle); assert.ok(['saisi', 'calcule', 'defaut'].includes(c.montantHT.source)); }
  for (const [k, v] of Object.entries(r.indicateurs)) if (typeof v === 'object') assert.ok(v.formule.length > 0, k);
});

// ── 3. Prix multiples par type de lot (D-5 q. 6) ────────────────────────────

test('prix multiples : libre, social, commerce, parking, annexe', () => {
  const r = calculerBilanUnique(minimale({
    recettes: [
      { type: 'libre', surfaceM2: 700, prixEurM2: 5000 },
      { type: 'social', surfaceM2: 300, prixEurM2: 3000, tvaPct: 5.5 },
      { type: 'commerce', surfaceM2: 150, prixEurM2: 3500 },
      { type: 'parking', nombre: 20, prixUnitaireEur: 15_000 },
      { type: 'annexe', montantEur: 12_000 },
    ],
  }));
  assert.deepEqual(r.recettes.map((x) => x.montantHT.valeur), [3_500_000, 900_000, 525_000, 300_000, 12_000]);
  assert.equal(r.indicateurs.caHT.valeur, 5_237_000);
  assert.equal(r.indicateurs.tvaCollectee.valeur, 3_500_000 * 0.2 + 900_000 * 0.055 + 525_000 * 0.2 + 300_000 * 0.2 + 12_000 * 0.2);
});

test('cas C du test de caractérisation : 30 % de LLS à prix distinct → CA 10 824 000 €', () => {
  const shab = Math.round(3000 * 0.82 * 100) / 100;
  const r = calculerBilanUnique(minimale({ recettes: [{ type: 'libre', surfaceM2: shab * 0.7, prixEurM2: 5000 }, { type: 'social', surfaceM2: shab * 0.3, prixEurM2: 3000 }] }));
  assert.equal(r.indicateurs.caHT.valeur, 10_824_000);
});

test('recette incomplète : bilan « incomplet », le manque est nommé', () => {
  const r = calculerBilanUnique(minimale({ recettes: [{ type: 'commerce', surfaceM2: 100 }] }));
  assert.equal(r.statut, 'incomplet');
  assert.ok(r.manques.some((m) => m.startsWith('Commerces')));
  const sansFoncier = calculerBilanUnique(minimale({ foncier: { prixEur: null } }));
  assert.equal(sansFoncier.statut, 'incomplet');
});

// ── 4. TVA : HT et TTC distingués ───────────────────────────────────────────

test('TVA totale : prix saisi TTC → HT, TVA collectée, déductible, nette ; TTC des coûts', () => {
  const r = calculerBilanUnique(minimale({
    construction: { base: { mode: 'montant', montantHT: 500_000 }, vrdPct: 0, exterieursPct: 0, aleasPct: 0 },
    recettes: [{ type: 'libre', montantEur: 1_200_000, basePrix: 'TTC', encaissement: 'livraison' }],
  }));
  assert.equal(r.indicateurs.caHT.valeur, 1_000_000);
  assert.equal(r.indicateurs.caTTC.valeur, 1_200_000);
  assert.equal(r.indicateurs.tvaCollectee.valeur, 200_000);
  assert.equal(r.indicateurs.tvaDeductible.valeur, 100_000);        // 20 % × 500 000 ; foncier, frais de notaire : sans TVA
  assert.equal(r.indicateurs.tvaNette.valeur, 100_000);
  assert.equal(r.indicateurs.prixRevientTTC.valeur, r.indicateurs.prixRevientHT.valeur + 100_000);
});

test('TVA sur marge : (prix TTC − prix du foncier) × 20/120 ; saisie HT : (HT − foncier) × 20 %', () => {
  const ttc = calculerBilanUnique(minimale({ foncier: { prixEur: 200_000, fraisAcquisitionPct: 0 }, fiscalite: { modeTva: 'marge' }, recettes: [{ type: 'libre', montantEur: 1_200_000, basePrix: 'TTC', encaissement: 'livraison' }] }));
  proche(ttc.indicateurs.tvaCollectee.valeur, 1_000_000 * 20 / 120, 0.01);
  proche(ttc.indicateurs.caHT.valeur, 1_200_000 - 1_000_000 / 6, 0.01);
  const ht = calculerBilanUnique(minimale({ foncier: { prixEur: 200_000, fraisAcquisitionPct: 0 }, fiscalite: { modeTva: 'marge' }, recettes: [{ type: 'libre', montantEur: 1_000_000, encaissement: 'livraison' }] }));
  assert.equal(ht.indicateurs.tvaCollectee.valeur, 160_000);
  assert.equal(ht.indicateurs.caTTC.valeur, 1_160_000);
});

test('TVA : logement social sans taux saisi → TTC partiel signalé, jamais un taux supposé', () => {
  const r = calculerBilanUnique(minimale({ recettes: [{ type: 'social', montantEur: 1_000_000 }] }));
  assert.equal(r.recettes[0].montantTTC, null);
  assert.ok(r.avertissements.some((a) => a.includes('logements sociaux')));
  const s = calculerBilanUnique(minimale({ recettes: [{ type: 'social', montantEur: 1_000_000, basePrix: 'TTC' }] }));
  assert.equal(s.statut, 'incomplet');
});

test('TVA « aucune » : TTC = HT', () => {
  const r = calculerBilanUnique(minimale({ fiscalite: { modeTva: 'aucune' } }));
  assert.equal(r.indicateurs.caTTC.valeur, r.indicateurs.caHT.valeur);
  assert.equal(r.indicateurs.tvaCollectee.valeur, 0);
});

// ── 5. Arrondis ─────────────────────────────────────────────────────────────

test('arrondis — au centime, demi-centime éloigné de zéro ; formatage indépendant de la locale', () => {
  assert.equal(arrondi2(1.005), 1.01);
  assert.equal(arrondi2(-1.005), -1.01);
  assert.equal(arrondi2(2.675), 2.68);
  assert.equal(arrondi2(0.004), 0);
  assert.equal(fmt(1234567.5), '1 234 567,5');
  assert.equal(fmt(-1000), '−1 000');
  assert.equal(fmt(0.1 + 0.2), '0,3');
});

test('arrondis — les totaux sont calculés sur les valeurs exactes puis arrondis (écart ≤ ½ centime par ligne)', () => {
  const r = calculerBilanUnique(minimale({ construction: { base: { mode: 'montant', montantHT: 1_000_000.333 }, vrdPct: 3.333, exterieursPct: 1.111, aleasPct: 2.222 } }));
  const lignes = r.couts.filter((c) => c.section === 'travaux');
  const sommeArrondie = lignes.reduce((s, c) => s + c.montantHT.valeur, 0);
  assert.ok(Math.abs(sommeArrondie - r.indicateurs.totalTravaux.valeur) <= 0.005 * lignes.length + 1e-9);
});

// ── 6. Planning, VEFA, vitesse ──────────────────────────────────────────────

test('planning par défaut (page, ÉV.4) : acte au mois 12, livraison au mois 30, ventes des mois 0 à 23', () => {
  const r = calculerBilanUnique({ foncier: { prixEur: 500_000 }, surfaces: { sdpM2: 1000 }, construction: { base: { mode: 'ratio' } }, recettes: [{ type: 'libre', surfaceM2: 820, prixEurM2: 5000 }], planning: { debut: '2027-01' } });
  assert.equal(r.indicateurs.dureeOperationMois, 30);               // = max(3 + 6 + 3 + 18, 24) de la page
  assert.equal(r.tresorerie[12].date, '2028-01');
  assert.ok(r.tresorerie[12].decaissementsOperation > 500_000);      // foncier à l'acte
  assert.equal(r.tresorerie[23].ventesCumuleesPct, 100);
  assert.equal(r.tresorerie[29].avancementTravauxPct, 100);
});

test('VEFA — appels plafonnés à 95 % avant la livraison, solde à la livraison', () => {
  const r = calculerBilanUnique(minimale({ planning: { moisActe: 0, moisDebutTravaux: 0, dureeTravauxMois: 10, moisDebutCommercialisation: 0, dureeCommercialisationMois: 1 }, recettes: [{ type: 'libre', montantEur: 1_000_000 }] }));
  const cumul = r.tresorerie.map((_, t) => r.tresorerie.slice(0, t + 1).reduce((s, m) => s + m.encaissements, 0));
  assert.equal(arrondi2(cumul[8]), 900_000);                         // avancement 90 %
  assert.equal(arrondi2(cumul[9]), 950_000);                         // avancement 100 % mais plafond 95 %
  assert.equal(arrondi2(cumul[10]), 1_000_000);                      // livraison
});

test('VEFA — jalons saisis (35 / 70 / 95 %)', () => {
  const r = calculerBilanUnique(minimale({
    planning: { moisActe: 0, moisDebutTravaux: 0, dureeTravauxMois: 10, moisDebutCommercialisation: 0, dureeCommercialisationMois: 1 },
    recettes: [{ type: 'libre', montantEur: 1_000_000 }],
    appelsFonds: { mode: 'jalons', jalons: [{ avancement: 0.2, cumulPct: 35 }, { avancement: 0.6, cumulPct: 70 }, { avancement: 1, cumulPct: 95 }] },
  }));
  const enc = r.tresorerie.map((m) => m.encaissements);
  assert.equal(enc[1], 350_000);                                     // avancement 20 % au mois 1
  assert.equal(enc[5], 350_000);                                     // 60 % au mois 5
  assert.equal(enc[9], 250_000);                                     // 100 %
  assert.equal(enc[10], 50_000);                                     // solde à la livraison
});

test('dates AAAA-MM converties en mois ; libellés de mois', () => {
  assert.equal(moisEntre('2027-01', '2028-03'), 14);
  assert.equal(dateDuMois('2027-11', 3), '2028-02');
  const r = calculerBilanUnique(minimale({ planning: { debut: '2027-01', dateActe: '2027-04', moisDebutTravaux: 4, dureeTravauxMois: 2, dureeCommercialisationMois: 1 } }));
  assert.ok(r.tresorerie[3].decaissementsOperation >= 1_100_000);
});

// ── 7. Chiffrage BIM (contrat mimmoza-chiffrage v1) ─────────────────────────

test('chiffrage BIM : lots du modèle, aléas du chiffrage, VRD neutralisés (lot 01 couvert), TVA du chiffrage', () => {
  const r = calculerBilanUnique({
    foncier: { prixEur: 300_000 }, surfaces: { sdpM2: 400 },
    construction: { base: { mode: 'chiffrage', chiffrage: chiffrageEssai() } },
    recettes: [{ type: 'libre', surfaceM2: 328, prixEurM2: 5000 }],
  });
  const ligne = (cle: string) => r.couts.find((c) => c.cle === cle)!;
  assert.equal(ligne('travaux.lot.01').montantHT.valeur, 80_000);
  assert.equal(ligne('travaux.lot.03').montantHT.valeur, 400_000);
  assert.equal(ligne('travaux.lot.06').montantHT.valeur, 120_000);
  assert.match(ligne('travaux.lot.03').montantHT.origine!, /fnv1a32:0badc0de/);
  assert.equal(ligne('travaux.vrd').montantHT.valeur, 0);            // lot 01 chiffré : pas de double compte
  assert.equal(ligne('travaux.exterieurs').montantHT.valeur, 18_000); // lot 18 absent : 3 % de 600 000
  assert.equal(ligne('travaux.aleas').montantHT.valeur, 18_000);     // 3 % du chiffrage
  assert.equal(ligne('travaux.aleas').tvaPct, 20);
  assert.equal(ligne('honoraires.moe').montantHT.valeur, 60_000);    // 10 % × 600 000
});

// ── 8. Inversion (à rebours) et cohérence à 1 € près ────────────────────────

test('inversion : au prix trouvé, la marge vaut la marge cible à 1 € près (à l\'endroit ↔ à rebours)', () => {
  for (const marge of [8, 12, 15, 18, 25]) {
    const e: EntreesBilan = { foncier: { prixEur: null }, surfaces: { sdpM2: 1134, terrainM2: 804 }, construction: { base: { mode: 'ratio', coutEurM2Sdp: 2000 } }, recettes: [{ type: 'libre', surfaceM2: 929.88, prixEurM2: 5000 }], margeCiblePctCa: marge };
    const inv = chargeFonciereMaximale(e);
    if (inv.chargeFonciereMax === 0) continue;
    const r = calculerBilanUnique({ ...e, foncier: { prixEur: inv.chargeFonciereMax } });
    const ecart = r.indicateurs.margeNette.valeur - marge / 100 * r.indicateurs.caHT.valeur;
    assert.ok(ecart >= -0.01 && ecart <= 1, `marge ${marge} % : écart ${ecart} €`);
    assert.equal(inv.parM2Terrain, arrondi2(inv.chargeFonciereMax! / 804));
  }
});

test('inversion en règle « % du CA » = formule fermée du bilan à rebours (cas A : 862 333,33 €)', () => {
  const inv = chargeFonciereMaximale({
    foncier: { prixEur: null, fraisAcquisitionPct: 8, demolitionEur: 30_000 }, surfaces: { sdpM2: 1134 },
    construction: { base: { mode: 'ratio', coutEurM2Sdp: 2000 }, vrdEur: 50_000, aleasPct: 5, exterieursPct: 0 },
    honoraires: { moePct: 10, betPct: 0, assuranceDoPct: 0, geometreEur: 0, etudeSolEur: 0, spsCtOpcEur: 0, diversEur: 0 },
    commercial: { commercialisationPctCa: 2, taxeAmenagementEurM2Sdp: 0, taxesAutresEur: 100_000 },
    recettes: [{ type: 'libre', surfaceM2: 929.88, prixEurM2: 5000 }],
    financement: { mode: 'pctCa', pctCa: 3, fraisDossierEur: 0 }, margeCiblePctCa: 15,
  });
  proche(inv.chargeFonciereMax!, (4_649_400 * 0.85 - 3_020_670) / 1.08, 0.01);
});

test('inversion : marge cible inatteignable → 0 et motif ; bilan incomplet → null', () => {
  const e = minimale({ recettes: [{ type: 'libre', montantEur: 2_000_000 }], margeCiblePctCa: 15 });
  const inv = chargeFonciereMaximale(e);
  assert.equal(inv.chargeFonciereMax, 0);
  assert.match(inv.motif!, /inatteignable/);
  assert.equal(chargeFonciereMaximale(minimale({ recettes: [] })).chargeFonciereMax, null);
});

// ── 9. Sensibilité ──────────────────────────────────────────────────────────

test('sensibilité : 6 variables × 4 pas, sens de variation attendus', () => {
  const e: EntreesBilan = { foncier: { prixEur: 800_000 }, surfaces: { sdpM2: 1134 }, construction: { base: { mode: 'ratio', coutEurM2Sdp: 2000 } }, recettes: [{ type: 'libre', surfaceM2: 929.88, prixEurM2: 5000 }] };
  const s = sensibilite(e);
  assert.equal(s.cellules.length, 24);
  const d = (v: string, p: number) => s.cellules.find((c) => c.variable === v && c.variationPct === p)!.ecartMarge;
  assert.ok(d('foncier', 10) < 0 && d('foncier', -10) > 0);
  assert.ok(d('couts', 10) < 0 && d('couts', -10) > 0);
  assert.ok(d('prix', 10) > 0 && d('prix', -10) < 0);
  assert.ok(d('taux', 10) < 0 && d('taux', -10) > 0);
  assert.ok(d('duree', 10) < 0);                                     // chantier plus long : plus d'intérêts
  assert.ok(d('vitesse', 10) >= 0 && d('vitesse', -10) <= 0);       // ventes plus rapides : encours plus court
  // Prix +10 % : la marge gagne 10 % du CA moins la commercialisation (5 %, décision D2), plus les intérêts économisés
  // (encaissements plus forts → encours plus faible) — décomposition exacte.
  const base = calculerBilanUnique(e), haut = calculerBilanUnique(e, { prix: 1.1 });
  proche(d('prix', 10), 0.1 * 4_649_400 * 0.95 + (base.indicateurs.interets.valeur - haut.indicateurs.interets.valeur), 0.02);
  assert.ok(base.indicateurs.interets.valeur > haut.indicateurs.interets.valeur);
});

// ── 10. Déterminisme ────────────────────────────────────────────────────────

test('déterminisme : deux calculs identiques au bit près', () => {
  const e: EntreesBilan = { foncier: { prixEur: 800_000 }, surfaces: { sdpM2: 1134 }, construction: { base: { mode: 'ratio', coutEurM2Sdp: 2000 }, courbe: 's' }, recettes: [{ type: 'libre', surfaceM2: 929.88, prixEurM2: 5000 }], financement: { fondsPropresEur: 250_000 }, planning: { debut: '2027-01' } };
  assert.equal(JSON.stringify(calculerBilanUnique(e)), JSON.stringify(calculerBilanUnique(e)));
  assert.equal(JSON.stringify(sensibilite(e)), JSON.stringify(sensibilite(e)));
});

test('TRI saisi : restitué tel quel et marqué « saisi », à côté du TRI calculé', () => {
  const r = calculerBilanUnique(minimale({ triSaisiPct: 14.5 }));
  assert.equal(r.tri.saisi!.valeurPct, 14.5);
  assert.equal(r.tri.saisi!.source, 'saisi');
  assert.equal(r.tri.projet.source, 'calcule');
});
