// supabase/functions/_shared/finance/marchand/bilan.test.ts — MARCHAND-BILAN-1
// Lancement : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
// Chaque montant attendu est calculé À LA MAIN dans le journal (§ Cas de référence), pas recopié du code.
import test from 'node:test';
import assert from 'node:assert/strict';
import { calculerBilanMarchand, prixAchatCible, lignesExportMarchand, type EntreesMarchand } from './bilan.ts';
import { REGLES_MARCHAND, regimeTvaRevente, tvaSurMarge } from './regles.ts';
import { CHAT_BILAN_MARCHAND_SCHEMA, executerBilanMarchandTchat } from './chat.ts';
import { computeTravauxSimulation } from './travaux/simulateur.ts';
import type { TravauxSimulationV1 } from './travaux/types.ts';

const proche = (obtenu: number | null, attendu: number, tol = 0.005) =>
  assert.ok(obtenu !== null && Math.abs(obtenu - attendu) <= tol, `obtenu ${obtenu}, attendu ${attendu} (± ${tol})`);
const poste = (b: ReturnType<typeof calculerBilanMarchand>, cle: string) => b.postes.find((p) => p.cle === cle)?.valeur;

// ── Cas de référence R1 : T3 ancien, régime marchand, revente exonérée, crédit 80 % ──
const R1: EntreesMarchand = {
  titre: 'R1', prixAchatEur: 200_000,
  travaux: { devis: [{ libelle: 'Rénovation T3', montantHT: 40_000 }] },
  honorairesEur: 2_000, portageMensuelEur: 300, ventes: [{ prixEur: 300_000 }],
  dureeTravauxMois: 4, dureeCommercialisationMois: 4,
  financement: { mode: 'credit', quotitePct: 80, tauxAnnuelPct: 4.8, fraisDossierEur: 1_000 },
};

test('R1 — postes et indicateurs calculés à la main', () => {
  const b = calculerBilanMarchand(R1);
  assert.equal(b.complet, true);
  assert.equal(b.regimeTva, 'exoneree');
  assert.equal(poste(b, 'foncier.droits'), 1_430);          // 200 000 × 0,715 %
  assert.equal(poste(b, 'foncier.notaire'), 2_000);         // 200 000 × 1 % [H]
  assert.equal(poste(b, 'travaux.tva'), 8_000);             // 40 000 × 20 %, non récupérable (revente exonérée)
  assert.equal(poste(b, 'honoraires.autres'), 2_400);       // 2 000 × 1,2
  assert.equal(poste(b, 'portage'), 2_400);                 // 300 × 8 mois
  assert.equal(poste(b, 'financement.interets'), 6_052.61); // 2 834,304 + 4 × 804,576
  const i = b.indicateurs;
  assert.equal(i.coutAcquisition, 203_430);
  assert.equal(i.travauxRetenus, 48_000);
  assert.equal(i.fraisFinanciers, 7_052.61);
  assert.equal(i.coutRevient, 263_282.61);
  assert.equal(i.margeNette, 36_717.39);
  assert.equal(i.margePctCout, 13.95);
  assert.equal(i.margePctCa, 12.24);
  assert.equal(i.fondsPropresMax, 61_034.03);
  assert.equal(i.dureeMois, 8);
  // Somme des flux des fonds propres = marge nette (tout ce qui entre et sort est compté une fois).
  proche(b.flux!.fondsPropres.reduce((s, x) => s + x, 0), 36_717.39, 0.05); // 9 flux arrondis au centime
});

test('R1 — TRI comparés à une méthode de Newton indépendante', () => {
  const b = calculerBilanMarchand(R1);
  const newton = (flux: readonly number[]) => {
    let r = 0.01;
    for (let k = 0; k < 100; k++) {
      let f = 0, d = 0;
      flux.forEach((x, t) => { f += x / (1 + r) ** t; d -= t * x / (1 + r) ** (t + 1); });
      r -= f / d;
    }
    return ((1 + r) ** 12 - 1) * 100;
  };
  proche(b.tri.projet.annuelPct, newton(b.flux!.projet), 0.01);
  proche(b.tri.fondsPropres.annuelPct, newton(b.flux!.fondsPropres), 0.01);
  assert.ok(b.tri.fondsPropres.annuelPct! > b.tri.projet.annuelPct!, 'effet de levier positif');
});

test('Prix d\'achat cible — même moteur à l\'endroit et à rebours (15 % par défaut, [H])', () => {
  const c = prixAchatCible(R1);
  assert.equal(c.source, 'defaut');
  assert.ok(c.prixAchatMax !== null && c.prixAchatMax < 200_000);
  proche(calculerBilanMarchand({ ...R1, prixAchatEur: c.prixAchatMax }).indicateurs.margePctCout, 15, 0.01);
  const audessus = calculerBilanMarchand({ ...R1, prixAchatEur: c.prixAchatMax! + 10 });
  assert.ok(audessus.indicateurs.margeNette / audessus.indicateurs.coutRevient < 0.15);
  const c20 = prixAchatCible({ ...R1, margeCiblePctCout: 20 });
  assert.equal(c20.source, 'saisi');
  assert.ok(c20.prixAchatMax! < c.prixAchatMax!);
  assert.equal(prixAchatCible({ ...R1, ventes: [{ prixEur: 10_000 }] }).prixAchatMax, null);
});

// ── Cas R2 : division en 2 lots, option TVA → TVA sur marge ──
const R2: EntreesMarchand = {
  prixAchatEur: 300_000, natureBien: 'immeuble_plus_5_ans', optionTva: true,
  travaux: { montantHT: 50_000 }, division: { fraisEur: 5_000 },
  ventes: [{ libelle: 'Lot A', prixEur: 220_000 }, { libelle: 'Lot B', prixEur: 180_000 }],
  dureeTravauxMois: 6, dureeCommercialisationMois: 6,
};

test('R2 — division + TVA sur marge (prix d\'achat + droits déduits, travaux NON déduits, marge TTC)', () => {
  const b = calculerBilanMarchand(R2);
  assert.equal(b.regimeTva, 'marge');
  assert.equal(b.division, true);
  assert.equal(poste(b, 'foncier.droits'), 2_145);           // 300 000 × 0,715 %
  assert.equal(b.indicateurs.tvaDue, 16_309.17);             // (400 000 − 302 145) / 6
  assert.equal(b.indicateurs.travauxRetenus, 50_000);        // HT : TVA récupérable, la revente est taxée
  assert.equal(poste(b, 'division.frais'), 5_000);
  assert.equal(b.indicateurs.coutRevient, 360_145);          // 305 145 + 50 000 + 5 000
  assert.equal(b.indicateurs.margeNette, 23_545.83);         // 400 000 − 16 309,17 − 360 145
  assert.ok(b.hypotheses.some((h) => h.cle === 'repartitionAchatLots' && h.source.startsWith('[H]')));
  assert.ok(b.regles.some((r) => r.cle === 'baseMarge' && r.url?.includes('BOI-TVA-IMM-10-20-10')));
});

test('TVA sur marge — exemple du BOFiP (BOI-TVA-IMM-10-20-10 § 450) : (80 000 − 50 000) / 1,2 → 5 000 € de TVA', () => {
  proche(tvaSurMarge(80_000, 50_000, 20), 5_000, 1e-9);
  assert.equal(tvaSurMarge(50_000, 80_000, 20), 0);
});

test('Régime de TVA de la revente (BOI-TVA-IMM-10-20-10 § 30, 100, 220)', () => {
  assert.equal(regimeTvaRevente('immeuble_plus_5_ans', false, false), 'exoneree');
  assert.equal(regimeTvaRevente('immeuble_plus_5_ans', true, false), 'marge');
  assert.equal(regimeTvaRevente('immeuble_plus_5_ans', true, true), 'prix_total');
  assert.equal(regimeTvaRevente('immeuble_5_ans_au_plus', false, false), 'prix_total');
  assert.equal(regimeTvaRevente('terrain_a_batir', false, false), 'marge');
  const neuf = calculerBilanMarchand({ ...R2, natureBien: 'immeuble_5_ans_au_plus', ventes: [{ prixEur: 240_000 }] });
  assert.equal(neuf.indicateurs.tvaDue, 40_000);              // 240 000 × 20 / 120
  assert.equal(neuf.indicateurs.caHT, 200_000);
});

test('Cas limite — revente inférieure à l\'achat : TVA sur marge nulle, marge négative signalée', () => {
  const b = calculerBilanMarchand({ ...R2, ventes: [{ prixEur: 250_000 }] });
  assert.equal(b.indicateurs.tvaDue, 0);
  assert.ok(b.indicateurs.margeNette < 0);
  assert.ok(b.avertissements.some((a) => a.startsWith('Marge négative')));
  assert.ok(prixAchatCible({ ...R2, ventes: [{ prixEur: 250_000 }] }).prixAchatMax! < 250_000);
});

test('Cas limite — travaux nuls : 0 € signalé, pas de ligne de TVA travaux', () => {
  const b = calculerBilanMarchand({ ...R1, travaux: undefined });
  assert.equal(b.indicateurs.travauxRetenus, 0);
  assert.equal(poste(b, 'travaux.tva'), undefined);
  assert.ok(b.avertissements.includes('Aucun travaux saisi : 0 € retenu.'));
});

test('Données manquantes : jamais transformées en zéro', () => {
  const b = calculerBilanMarchand({ prixAchatEur: null, ventes: [{ surfaceM2: 60 }] });
  assert.equal(b.complet, false);
  assert.deepEqual(b.manques, [
    'Prix d\'achat',
    'Prix de revente du lot 1 (prix, ou surface × prix au m²)',
    'Durées des travaux et de la commercialisation (pour le TRI et les intérêts)',
  ]);
  assert.equal(b.tri.projet.annuelPct, null);
  assert.equal(b.tri.projet.motif, 'durées inconnues');
});

test('Régime d\'acquisition : droit commun [H] 6,32 % ; décompte du notaire saisi', () => {
  const dc = calculerBilanMarchand({ ...R1, regimeAcquisition: 'droit_commun' });
  assert.equal(poste(dc, 'foncier.droits'), 12_640);          // 200 000 × 6,32 %
  assert.ok(dc.hypotheses.some((h) => h.cle === 'droitsDroitCommunPct' && h.source.startsWith('[H]')));
  const notaire = calculerBilanMarchand({ ...R1, fraisAcquisitionEur: 4_100 });
  assert.equal(notaire.indicateurs.fraisAcquisition, 4_100);
});

test('Avertissements de délai : 5 ans (CGI art. 1115) et 2 ans pour une vente par lots', () => {
  const long = calculerBilanMarchand({ ...R1, dureeTravauxMois: 12, dureeCommercialisationMois: 50 });
  assert.ok(long.avertissements.some((a) => a.includes('5 ans') && a.includes('1840 G ter')));
  const lots = calculerBilanMarchand({ ...R2, dureeTravauxMois: 12, dureeCommercialisationMois: 14 });
  assert.ok(lots.avertissements.some((a) => a.includes('ramené à 2 ans')));
});

test('Travaux au barème du simulateur du site (mode expert calculé à la main)', () => {
  const sim: TravauxSimulationV1 = {
    version: 1, mode: 'expert', range: 'standard', renovationLevel: 'standard', surfaceTotalM2: 50, complexity: 0, bufferPct: 0.1,
    options: { cuisineRefaire: 'none', sdbRefaire: 'none', electricite: 'none', plomberie: 'none', menuiseries: 'none', isolationThermique: 'none', isolationPhonique: 'none', demolition: 'none', gravats: 'none', humiditeTraitement: 'none', moe: 'none' },
    pieces: [{ id: 'p1', type: 'sejour', name: 'Séjour', surfaceM2: 50, items: [
      { itemCode: 'sol_parquet', qty: 50 }, { itemCode: 'mur_peinture_simple', qty: 130 }, { itemCode: 'cuisine_pack', qty: 1 },
    ] }],
    updatedAt: '2026-12-07T00:00:00.000Z',
  } as unknown as TravauxSimulationV1;
  // BILAN-INDICES-3 (accord explicite d'Albé du 08/12/2026) : pack cuisine au forfait de la surface, 50 m² → 8 500 € HT.
  // 50 × 75 + 130 × 32 + 8 500 + 450 + 400 + 600 × 0,6 = 17 620 ; × 1,10 aléas = 19 382 HT.
  assert.equal(computeTravauxSimulation(sim).totalWithBuffer, 19_382);
  const b = calculerBilanMarchand({ ...R1, travaux: { simulation: sim } });
  assert.equal(b.travaux.totalHT, 19_382);
  assert.equal(b.indicateurs.travauxRetenus, 23_258.4);       // TTC : revente exonérée
  const taxe = calculerBilanMarchand({ ...R2, travaux: { simulation: sim, devis: [{ libelle: 'toiture', montantHT: 8_000 }] } });
  assert.equal(taxe.indicateurs.travauxRetenus, 27_382);      // HT : revente taxée
});

test('Règles : toute règle non [H] porte une URL officielle ; toute hypothèse est marquée', () => {
  for (const r of Object.values(REGLES_MARCHAND)) {
    if (!r.h) assert.ok('url' in r && /^https:\/\/bofip\.impots\.gouv\.fr\//.test(r.url), r.cle);
  }
  const b = calculerBilanMarchand(R1);
  for (const h of b.hypotheses) if (h.provenance === 'defaut') assert.ok(h.source.startsWith('[H]') || !!REGLES_MARCHAND[h.cle as keyof typeof REGLES_MARCHAND], h.cle);
});

test('Déterminisme et export tableur', () => {
  assert.deepEqual(calculerBilanMarchand(R2), calculerBilanMarchand(R2));
  const lignes = lignesExportMarchand(calculerBilanMarchand(R1));
  assert.deepEqual(lignes[0], ['Poste', 'Montant (€)', 'Formule', 'Provenance']);
  assert.ok(lignes.some((l) => l[0] === 'Marge nette (avant impôt)' && l[1] === 36_717.39));
});

test('Outil de tchat prêt à brancher : a_citer, incomplet, prix cible seul', () => {
  const ok = executerBilanMarchandTchat({
    prix_achat_eur: 200_000, travaux_devis: [{ libelle: 'Rénovation T3', montant_ht_eur: 40_000 }], honoraires_ht_eur: 2_000,
    portage_mensuel_eur: 300, lots: [{ prix_eur: 300_000 }], duree_travaux_mois: 4, duree_commercialisation_mois: 4,
    credit_quotite_pct: 80, credit_taux_annuel_pct: 4.8, credit_frais_dossier_eur: 1_000,
  });
  assert.equal(ok.status, 'ok');
  assert.equal(ok.a_citer.marge_nette, '36 717 €');
  assert.equal(ok.a_citer.marge_pct_cout, '13,95 %');   // 36 717,39 / 263 282,61
  const seul = executerBilanMarchandTchat({ lots: [{ surface_m2: 60, prix_eur_m2: 5_000 }], travaux_ht_eur: 30_000 });
  assert.equal(seul.status, 'cible_seule');
  assert.equal(seul.data.bilan, null);
  assert.ok(seul.a_citer.prix_achat_cible.includes('pour 15 %'));
  const vide = executerBilanMarchandTchat({});
  assert.equal(vide.status, 'incomplet');
  assert.ok(Object.keys(CHAT_BILAN_MARCHAND_SCHEMA.properties).includes('travaux_bareme'));
});
