// supabase/functions/_shared/finance/bilan/banqueMoteur1.test.ts
// BANQUE-MOTEUR-1 (08/12/2026) — trésorerie transmise par calculer_bilan_financier (mode programme), postes bancaires
// « à chiffrer », appels de fonds VEFA par jalons (art. R261-14 CCH). Tous les ajouts sont ADDITIFS : sans les nouvelles
// entrées, les montants existants ne changent pas (contrôle aussi fait contre le code de a56cb6fc : journal § 5).
// Cas de référence = projet synthétique de BANQUE-TRESORERIE-1 (journal § 5 : besoin maximal 1 349 983 €, TRI 20,6 %,
// frais financiers 56 917 €, tirages = remboursements = 1 359 155 €, encaissements = CA HT 4 420 000 €).
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/finance/bilan/banqueMoteur1.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import { calculerBilanProgramme, calculateChatBilan, CHAT_BILAN_SCHEMA, ENTREES_APPELS_FONDS, ENTREES_POSTES_BANCAIRES, tresorerieDepuisChiffresEntree } from '../chatBilan.ts';
import { sansAffichage } from '../../../copilot-chat/agent/sortie-ecran.ts';
import { arrondirBilan, entreesDepuisProgramme, euro, type EntreesProgramme } from './programme.ts';
import { calculerBilanUnique, SECTIONS_DECAISSEMENT } from './moteur.ts';
import { JALONS_VEFA_A_VALIDER, lireEntreesBanque, PLAFONDS_VEFA_R261_14, POSTES_BANCAIRES_A_CHIFFRER, resoudreJalonsVefa } from './tresorerieProgramme.ts';

// BANQUE-REPRISE-1 : ce fichier vérifie la sortie ALLUMÉE (interrupteur COPILOT_BILAN_TRESORERIE). Éteint (défaut) :
// sortie de main à l'octet près — sourcesBilan.test.ts (sortie figée) et banqueReprise1.test.ts.
Deno.env.set('COPILOT_BILAN_TRESORERIE', 'actif');

const REF = { sdp_m2: 1200, prix_vente_m2_eur: 5200, foncier_eur: 900_000, cout_travaux_eur_m2_sdp: 1900, base_prix_vente: 'TTC' } as const;
// deno-lint-ignore no-explicit-any
type Sortie = any;
const outil = (extra: Record<string, unknown> = {}, opts = {}): Sortie => calculerBilanProgramme({ ...REF, ...extra }, null, opts);

/** Rejeu « comme le front » (BANQUE-TRESORERIE-1, entreesProgrammeDepuisChiffres → moteur), pour le cas de référence. */
const P_REF: EntreesProgramme = {
  titre: 'Bilan promoteur', sdpM2: 1200, prixVenteEurM2: 5200, basePrixVente: 'TTC', lls: {}, foncierEur: 900_000, coutTravauxEurM2Sdp: 1900,
  taxeAmenagement: { ileDeFrance: false }, taux: {}, provenances: {}, sources: {},
};
const rejeu = () => calculerBilanUnique(entreesDepuisProgramme(P_REF).entrees);

test('1 · défaut : data.tresorerie = moteur rejoué (à l’euro) = valeurs du dossier BANQUE-TRESORERIE-1', () => {
  const o = outil();
  assert.equal(o.status, 'ok');
  const r = rejeu();
  const b = arrondirBilan(r);
  assert.equal(o.data.cout_total_eur, b.cout_total_eur);
  assert.equal(o.data.recettes_eur, 4_420_000);
  const t = o.data.tresorerie;
  assert.equal(t.besoin_max_tresorerie_eur, euro(r.indicateurs.besoinMaxTresorerie.valeur));
  assert.equal(t.besoin_max_tresorerie_eur, 1_349_983);
  assert.equal(t.credit_max_encours_eur, euro(r.indicateurs.creditMaxEncours.valeur));
  assert.equal(t.fonds_propres_apportes_eur, euro(r.indicateurs.fondsPropres.valeur));
  assert.equal(t.frais_financiers_eur, 56_917);
  assert.equal(t.frais_financiers_eur, o.data.totaux_sections_eur.financier);
  assert.equal(t.interets_eur, euro(r.couts.find((l) => l.cle === 'financier.interets')!.montantHT.valeur));
  assert.equal(t.tirages_credit_cumules_eur, 1_359_155);
  assert.equal(t.tri_operation.valeur_pct, r.tri.projet.valeurPct);
  assert.equal(Math.round(t.tri_operation.valeur_pct * 10) / 10, 20.6);
  assert.equal(t.tri_fonds_propres.valeur_pct, null);
  assert.equal(t.tri_fonds_propres.motif, 'aucun apport en fonds propres');
  assert.equal(t.duree_operation_mois, r.indicateurs.dureeOperationMois);
  // compact : aucun tableau mensuel dans data, aucune partie « affichage » sans l'option
  assert.equal('affichage' in o, false);
  assert.ok(!JSON.stringify(o.data).includes('"encaissements"'));
  assert.ok(JSON.stringify(t).length < 600, `tresorerie compacte : ${JSON.stringify(t).length} caractères`);
});

test('2 · option tresorerieMensuelle : affichage.tresorerie_mensuelle = mois du moteur au centime, natures cohérentes', () => {
  const o = outil({}, { tresorerieMensuelle: true });
  const r = rejeu();
  const mm = o.affichage.tresorerie_mensuelle.mois;
  assert.deepEqual(mm.map(({ decaissementsParNature: _d, ...x }: Sortie) => x), r.tresorerie);
  for (const m of mm) {
    const s = SECTIONS_DECAISSEMENT.reduce((x, k) => x + m.decaissementsParNature[k], 0);
    assert.ok(Math.abs(s - m.decaissementsOperation) <= 0.05, `mois ${m.mois} : Σ natures ${s} ≠ ${m.decaissementsOperation}`);
  }
  const b = arrondirBilan(r);
  for (const k of SECTIONS_DECAISSEMENT) {
    const total = mm.reduce((x: number, m: Sortie) => x + m.decaissementsParNature[k], 0);
    assert.ok(Math.abs(total - (b.totaux_sections_eur[k] ?? 0)) <= 1, `${k} : Σ mois ${total} ≠ total du bilan ${b.totaux_sections_eur[k] ?? 0}`);
  }
  assert.equal(euro(mm.reduce((x: number, m: Sortie) => x + m.encaissements, 0)), o.data.recettes_eur);
  assert.equal(euro(mm.reduce((x: number, m: Sortie) => x + m.tirageCredit, 0)), euro(mm.reduce((x: number, m: Sortie) => x + m.remboursementCredit, 0)));
  assert.equal(mm[mm.length - 1].encoursCredit, 0);
  assert.equal(o.data.tresorerie.detail_mensuel, 'affichage.tresorerie_mensuelle (écran seulement)');
  // l'option ne change aucune donnée lue par le modèle, hors ce libellé
  const sans = outil();
  assert.deepEqual({ ...o.data, tresorerie: { ...o.data.tresorerie, detail_mensuel: '' } }, { ...sans.data, tresorerie: { ...sans.data.tresorerie, detail_mensuel: '' } });
});

test('3 · moteur : detailDecaissements est une option (aucune clé ajoutée par défaut, aucun montant changé)', () => {
  const e = entreesDepuisProgramme(P_REF).entrees;
  const sans = calculerBilanUnique(e);
  const avec = calculerBilanUnique(e, {}, { detailDecaissements: true });
  assert.equal('decaissementsParSection' in sans, false);
  const { decaissementsParSection, ...reste } = avec;
  assert.deepEqual(reste, sans);
  assert.deepEqual(Object.keys(decaissementsParSection!), [...SECTIONS_DECAISSEMENT]);
});

test('4 · écran : tresorerieDepuisChiffresEntree(chiffres_entree) redonne la même trésorerie que l’outil', () => {
  const o = calculateChatBilan({ ...REF }) as Sortie;
  const e = tresorerieDepuisChiffresEntree(o.data.chiffres_entree)!;
  assert.ok(e);
  assert.deepEqual({ ...e.tresorerie as object, detail_mensuel: '' }, { ...o.data.tresorerie, detail_mensuel: '' });
  assert.deepEqual(e.postes_a_chiffrer, o.data.postes_a_chiffrer);
  assert.deepEqual(e.controle, { recettes_eur: o.data.recettes_eur, cout_total_eur: o.data.cout_total_eur, resultat_eur: o.data.resultat_eur });
  assert.equal(e.tresorerie_mensuelle.mois.length, o.data.tresorerie.duree_operation_mois + 1);
  assert.equal(tresorerieDepuisChiffresEntree({ ...REF, prix_vente_m2_eur: undefined }), null); // bilan incomplet
  assert.equal(tresorerieDepuisChiffresEntree({ recettes_eur: 1 }), null); // mode déclaré : pas de calendrier
});

test('5 · postes à chiffrer : les 4 postes à 0 € sans saisie, aucune valeur inventée', () => {
  const o = outil();
  assert.deepEqual(o.data.postes_a_chiffrer.map((p: Sortie) => p.cle), POSTES_BANCAIRES_A_CHIFFRER.map((p) => p.cle));
  for (const p of o.data.postes_a_chiffrer) assert.equal(p.motif, 'non saisi : 0 € — à chiffrer');
  for (const lib of ['Garantie financière d’achèvement', 'Commission d’engagement', 'Frais bancaires', 'Frais de structure']) {
    assert.ok(!o.data.postes.some((x: Sortie) => x.label.replace('\'', '’') === lib), `${lib} ne doit pas apparaître (0 €)`);
  }
  // une saisie à 0 € est un choix : plus listée ; montants inchangés
  const zero = outil({ garantie_financiere_achevement_pct_ca_ht: 0, commission_engagement_pct: 0, frais_bancaires_eur: 0, frais_structure_eur: 0 });
  assert.deepEqual(zero.data.postes_a_chiffrer, []);
  assert.equal(zero.data.cout_total_eur, o.data.cout_total_eur);
  assert.equal(zero.data.resultat_eur, o.data.resultat_eur);
});

test('6 · postes saisis : comptés par le moteur (GFA % CA HT, frais bancaires, structure), commission sans plafond signalée', () => {
  const o = outil({ garantie_financiere_achevement_pct_ca_ht: 1, frais_bancaires_eur: 5000, frais_structure_pct_ca_ht: 2, commission_engagement_pct: 1 });
  const poste = (l: string) => o.data.postes.find((x: Sortie) => x.label === l)?.montant_eur;
  assert.equal(poste('Garantie financière d\'achèvement'), 44_200); // 1 % × 4 420 000
  assert.equal(poste('Frais bancaires'), 5000);
  assert.equal(poste('Frais de structure'), 88_400); // 2 % × 4 420 000
  assert.deepEqual(o.data.postes_a_chiffrer, [{ cle: 'financier.commission', libelle: 'Commission d’engagement', motif: 'plafond du crédit non saisi : 0 € — à chiffrer' }]);
  assert.equal(o.data.resultat_eur, o.data.recettes_eur - o.data.cout_total_eur);
  assert.ok(o.data.reserves.includes('Résultat avant impôt sur les sociétés, frais de structure comptés (saisis).'));
  assert.ok(!o.data.reserves.includes('Résultat avant impôt sur les sociétés, frais de structure non comptés.'));
  assert.ok(o.data.hypotheses_detail.some((h: Sortie) => h.cle === 'postesBancaires.garantieFinanciereAchevementPctCaHt' && h.provenance === 'utilisateur'));
  // commission avec plafond : % du plafond, payée à l'acte
  const c = outil({ commission_engagement_pct: 1, plafond_credit_eur: 2_000_000 });
  assert.equal(c.data.postes.find((x: Sortie) => x.label === 'Commission d\'engagement')?.montant_eur, 20_000);
  assert.ok(!c.data.postes_a_chiffrer.some((p: Sortie) => p.cle === 'financier.commission'));
  // entrée illisible : erreur, aucun calcul
  const err = outil({ frais_bancaires_eur: -1, appels_fonds_vefa: 'trimestriel' });
  assert.equal(err.status, 'error');
  assert.deepEqual(err.data.invalid, ['frais_bancaires_eur', 'appels_fonds_vefa (avancement ou jalons)']);
});

test('7 · VEFA : plafonds R261-14 (35 / 70 / 95 %) ; jalons à valider sans valeur ; mode avancement par défaut', () => {
  assert.deepEqual([PLAFONDS_VEFA_R261_14.fondationsPct, PLAFONDS_VEFA_R261_14.horsEauPct, PLAFONDS_VEFA_R261_14.achevementPct], [35, 70, 95]);
  assert.equal(JALONS_VEFA_A_VALIDER.avancementFondationsPct, null);
  assert.equal(JALONS_VEFA_A_VALIDER.avancementHorsEauPct, null);
  const v = outil().data.appels_fonds_vefa;
  assert.equal(v.mode, 'avancement');
  assert.deepEqual(v.controles, [
    { jalon: 'fondations', plafond_pct: 35, part_max_pct: null, tenu: null },
    { jalon: 'hors_eau', plafond_pct: 70, part_max_pct: null, tenu: null },
    { jalon: 'achevement', plafond_pct: 95, part_max_pct: 95, tenu: true },
  ]);
  assert.equal(v.plafonds_tenus, null);
  assert.equal('jalons_indisponibles' in v, false);
});

test('8 · VEFA : jalons demandés sans avancements → indisponible, calcul inchangé ; avancements incohérents refusés', () => {
  const d = outil();
  const j = outil({ appels_fonds_vefa: 'jalons' });
  assert.equal(j.data.appels_fonds_vefa.mode, 'avancement');
  assert.match(j.data.appels_fonds_vefa.jalons_indisponibles, /JALONS_VEFA_A_VALIDER/);
  assert.equal(j.data.cout_total_eur, d.data.cout_total_eur);
  assert.deepEqual(j.data.tresorerie, d.data.tresorerie);
  const inc = resoudreJalonsVefa({ mode: 'jalons', avancementFondationsPct: 60, avancementHorsEauPct: 40 });
  assert.equal(inc.mode, 'avancement');
  assert.match(inc.motif!, /incohérents/);
});

test('9 · VEFA : avancements donnés en mode avancement → contrôle 35 / 70 % (dépassement montré) ; mode jalons → plafonds tenus', () => {
  const jalons = { avancement_fondations_pct_duree_travaux: 20, avancement_hors_eau_pct_duree_travaux: 55 };
  const av = outil(jalons).data.appels_fonds_vefa;
  assert.equal(av.mode, 'avancement');
  assert.deepEqual(av.jalons_pct_duree_travaux, { fondations: 20, hors_eau: 55, provenance: 'utilisateur' });
  assert.equal(av.controles[0].tenu, false); // le prorata de l'avancement appelle plus de 35 % avant la mise hors d'eau
  assert.ok(av.controles[0].part_max_pct > 35);
  assert.equal(av.plafonds_tenus, false);
  const d = outil();
  const o = outil({ ...jalons, appels_fonds_vefa: 'jalons' });
  const v = o.data.appels_fonds_vefa;
  assert.equal(v.mode, 'jalons');
  assert.equal(v.plafonds_tenus, true);
  assert.deepEqual(v.controles.map((c: Sortie) => c.part_max_pct), [35, 70, 95]);
  assert.equal(v.part_avant_fondations_max_pct, 0);
  // encaissements plus tardifs : même CA et même coût hors frais financiers, besoin de trésorerie plus élevé
  assert.equal(o.data.recettes_eur, d.data.recettes_eur);
  assert.ok(o.data.tresorerie.besoin_max_tresorerie_eur > d.data.tresorerie.besoin_max_tresorerie_eur);
  assert.equal(o.data.cout_total_eur - o.data.totaux_sections_eur.financier, d.data.cout_total_eur - d.data.totaux_sections_eur.financier);
  // trésorerie mensuelle : encaissement cumulé ≤ 35 % du prix vendu tant que la mise hors d'eau n'est pas atteinte
  const mm = outil({ ...jalons, appels_fonds_vefa: 'jalons' }, { tresorerieMensuelle: true }).affichage.tresorerie_mensuelle.mois;
  let cum = 0;
  for (const m of mm) {
    cum += m.encaissements;
    const vendu = o.data.recettes_eur * m.ventesCumuleesPct / 100;
    // tolérance 0,05 point : arrondis au centime des encaissements et des ventes cumulées (même tolérance que le contrôle)
    if (vendu > 0 && m.avancementTravauxPct < 55) assert.ok(cum / vendu * 100 <= 35.05, `mois ${m.mois}`);
  }
});

test('10 · taille : les ajouts lus par le modèle restent compacts (cas de référence < 24 000 caractères)', () => {
  const o = outil();
  const ajouts = JSON.stringify({ t: o.data.tresorerie, p: o.data.postes_a_chiffrer, v: o.data.appels_fonds_vefa }).length;
  assert.ok(ajouts < 1500, `ajouts : ${ajouts} caractères`);
  assert.ok(JSON.stringify(o).length < 24_000); // TOOL_OUTPUT_MAX_CHARS de copilot-chat
});

/* ───────── BANQUE-FUSION-5 : raccord de l'outil du chat (schéma, lecture partagée, taille) ───────── */

const BANQUE = {
  garantie_financiere_achevement_pct_ca_ht: 1, commission_engagement_pct: 0.5, plafond_credit_eur: 1_500_000, frais_bancaires_eur: 15_000,
  frais_structure_pct_ca_ht: 2, appels_fonds_vefa: 'jalons', avancement_fondations_pct_duree_travaux: 20, avancement_hors_eau_pct_duree_travaux: 55,
} as const;

test('11 · schéma de l’outil : les 9 entrées BANQUE-MOTEUR-1 sont déclarées au modèle, mêmes bornes que la lecture', () => {
  const props = CHAT_BILAN_SCHEMA.properties as Record<string, { type: string; minimum?: number; maximum?: number; enum?: readonly string[] }>;
  const cles = [...Object.keys(ENTREES_POSTES_BANCAIRES), ...ENTREES_APPELS_FONDS];
  assert.equal(cles.length, 9);
  for (const [k, [, max]] of Object.entries(ENTREES_POSTES_BANCAIRES)) {
    assert.equal(props[k]?.type, 'number', k);
    assert.equal(props[k].minimum, 0, k);
    assert.equal(props[k].maximum, max, k);
  }
  assert.deepEqual(props.appels_fonds_vefa.enum, ['avancement', 'jalons']);
  for (const k of ['avancement_fondations_pct_duree_travaux', 'avancement_hors_eau_pct_duree_travaux']) { assert.equal(props[k].minimum, 0); assert.equal(props[k].maximum, 100); }
  for (const k of cles) assert.doesNotMatch((props[k] as { description?: string }).description ?? '', /conforme|norme bancaire|purgé/i, k);
});

test('12 · lecture partagée (outil et rejeu du navigateur) : mêmes valeurs, mêmes refus, aucune clé sans saisie', () => {
  const num = (input: Record<string, unknown>) => (k: string, max: number) => { const v = input[k]; return typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max ? v : undefined; };
  assert.deepEqual(lireEntreesBanque(REF, num(REF)), {});
  const e = { ...REF, ...BANQUE };
  assert.deepEqual(lireEntreesBanque(e, num(e)), {
    postesBancaires: { garantieFinanciereAchevementPctCaHt: 1, commissionEngagementPct: 0.5, plafondCreditEur: 1_500_000, fraisBancairesEur: 15_000, fraisStructurePctCaHt: 2 },
    appelsFondsVefa: { mode: 'jalons', avancementFondationsPct: 20, avancementHorsEauPct: 55 },
  });
  let refus = 0;
  lireEntreesBanque({ appels_fonds_vefa: 'autre' }, num({}), () => { refus++; });
  assert.equal(refus, 1);
  // L'outil refuse le même mode, à la même place dans la liste des données invalides.
  assert.deepEqual(outil({ appels_fonds_vefa: 'autre', commission_engagement_pct: 120 }).data.invalid, ['commission_engagement_pct', 'appels_fonds_vefa (avancement ou jalons)']);
});

test('13 · taille de la sortie LUE PAR LE MODÈLE (sansAffichage) : programme chargé + 9 entrées < 24 000 caractères', () => {
  const charge = {
    ...REF, titre: 'Résidence des Tilleuls (FICTIF)', part_lls_pct: 30, prix_lls_m2_ht_eur: 2400, tva_lls_pct: 10, nombre_logements: 48, commune_insee: '75056',
    taux_ta_communal_pct: 5, taux_ta_departemental_pct: 2.5, moe_pct: 10, assurance_do_pct: 2, aleas_pct: 5, commercialisation_pct: 4, fonds_propres_eur: 600_000,
    marge_cible_pct: 12, cout_travaux_source: 'get_couts_construction, barème Mimmoza indexé BT01',
    hypotheses: ['Prix de vente TTC confirmé par l’utilisateur.', 'Coût des travaux : barème Mimmoza.', 'Fonds propres : apport de la SCCV.', 'Aucun autre coût.'],
  };
  for (const [nom, entree] of Object.entries({ reference: REF, reference_banque: { ...REF, ...BANQUE }, charge, charge_banque: { ...charge, ...BANQUE } })) {
    const o = calculateChatBilan(entree);
    assert.equal(o.status, 'ok', nom);
    assert.ok(JSON.stringify(sansAffichage(o)).length < 24_000, `${nom} : ${JSON.stringify(sansAffichage(o)).length} caractères`);
    // Avec le détail mensuel demandé (écran), `affichage` est retiré avant le modèle : même taille à quelques caractères.
    const avecEcran = calculerBilanProgramme(entree, null, { tresorerieMensuelle: true });
    assert.ok('affichage' in avecEcran, nom);
    assert.equal('affichage' in (sansAffichage(avecEcran) as object), false, nom);
    assert.ok(JSON.stringify(sansAffichage(avecEcran)).length < 24_000, nom);
  }
});
