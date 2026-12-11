// src/spaces/promoteur/bilan-promoteur/bilanBascule3.test.ts
// BILAN-BASCULE-3 (10/12/2026) — base du prix enregistrée avec l'étude et TVA par lot de recettes,
// modes « parallele » et « unique ». Le mode éteint reste identique (bilanBascule*.test.ts non modifiés).
// Ascain : données du message réel du 02/12 (SDP 350 m², 5 500 €/m², foncier 500 100 €, 2 145 €/m² SDP).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { computeProForma, type Assumptions } from '../../../../supabase/functions/_shared/finance/proForma.ts';
import { CAS_A, hypothesesProFormaTauxEgaux } from '../../../../supabase/functions/_shared/finance/bilan/__fixtures__/casEssai.ts';
import type { EntreePage } from '../../../../supabase/functions/_shared/finance/bilan/ombre.ts';
import { bilanProgramme } from '../../../../supabase/functions/_shared/finance/bilan/programme.ts';
import { calculerBilanPageUnique } from './bilanMoteurUnique.ts';
import { hypothesesPrixHt, indicationPrixHt } from './saisiesPageBilanUnique.ts';
import {
  TAUX_TVA_LOTS, TEXTE_BANDEAU_BASE_PRIX, baseAConfirmer, basePrixEtude, choisirTvaLot, confirmerBasePrix, hydraterSaisiePrix,
  indicationCaLogementsEtude, indicationPrixTtcDepuisHt, texteBaseEtTaux, tvaLotEtude,
} from './basePrixEtude.ts';

const lire = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');

const ASCAIN_SDP = 350, ASCAIN_SHAB = 297.5;
const assAscain = (): Assumptions => hypothesesProFormaTauxEgaux(CAS_A, 500_100, {
  salePriceEurM2Hab: 5500, notaryFeesPct: 7.5, worksCostEurM2Sdp: 2145, vrdPct: 6, extPct: 3, contingencyPct: 3, surveyorEur: 6000, geotechEur: 12000,
  moePct: 10, betPct: 3, spsCtOpcEur: 15000, insuranceDoPct: 2, miscEur: 8000, marketingPctCa: 5, financingRatePct: 4, financingFeesEur: 8000,
  taxeAmenagementEurM2Sdp: 80, targetMarginPct: 18,
});

/** Stockage existant de l'étude : JSON des hypothèses sous `mimmoza.bilan.assumptions.<étude>`, relu comme la page le fait. */
function relire(stocke: string | null): Assumptions {
  if (stocke === null) return hydraterSaisiePrix(assAscain(), null);
  const saved = JSON.parse(stocke) as Partial<Assumptions>;
  const merged: Assumptions = { ...assAscain(), ...saved };
  return hydraterSaisiePrix(merged, saved);
}

/** Bilan de la page comme BilanPromoteurPage.tsx l'appelle (options inchangées depuis BILAN-BASCULE-2). */
function bilanPage(ass: Assumptions, mode: 'parallele' | 'unique' = 'parallele') {
  const assCalcul = hypothesesPrixHt(ass, mode);
  const pf = computeProForma(assCalcul, ASCAIN_SDP, ASCAIN_SHAB, null, 1, 1, 6);
  const entree: EntreePage = {
    ass: { ...assCalcul, salePriceEurM2Hab: ass.salePriceEurM2Hab }, sdpM2: ASCAIN_SDP, surfaceVendableM2: ASCAIN_SHAB, pf, terrassementEur: 0, parkingCost: 0,
    coutTotalAffiche: pf.coutTotal, margeAffichee: pf.caTotal - pf.coutTotal, foncierMaxAffiche: null, triAffichePct: null, dureeOperationMois: null,
  };
  return { u: calculerBilanPageUnique(entree, { prixVenteTtc: true, fondsPropresSaisisEur: null }), caAncien: pf.caTotal, assCalcul };
}

const chat = (o: { base?: 'HT' | 'TTC'; tva?: number } = {}) => bilanProgramme({
  titre: 'Ascain AI0001+AI0002', sdpM2: 350, prixVenteEurM2: 5500, foncierEur: 500_100, coutTravauxEurM2Sdp: 2145,
  provenances: { coutTravauxEurM2Sdp: 'outil' }, taux: { commercialisationPctCa: 2 },
  ...(o.base ? { basePrixVente: o.base } : {}), ...(o.tva !== undefined ? { tvaVentePct: o.tva } : {}),
}).bilan!;

// ── 1. Étude ancienne → HT + bandeau ─────────────────────────────────────────

test('étude ancienne (hypothèses enregistrées sans base_prix) : lue HT, prix non converti, bandeau à confirmer', () => {
  const ancienne = JSON.stringify(assAscain()); // ce qu'une étude enregistrée avant le 10/12 contient
  for (const mode of ['parallele', 'unique'] as const) {
    const a = relire(ancienne);
    assert.equal(a.salePriceEurM2Hab, 5500, 'valeur stockée intacte');
    assert.equal(basePrixEtude(a), 'HT');
    assert.equal(baseAConfirmer(a), true);
    const { u, caAncien, assCalcul } = bilanPage(a, mode);
    assert.equal(assCalcul, a, 'aucune conversion : même objet');
    assert.equal(u.prixVenteBase, 'HT', 'le moteur unique reçoit la base réelle (HT), malgré prixVenteTtc: true');
    assert.equal(u.caTotal, 1_636_250);
    assert.equal(caAncien, 1_636_250);
    assert.equal(u.marge, -41_959.9, 'marge de BILAN-BASCULE-1 (journal : −41 960 €, 5 500 lu HT), pas les −308 k€');
  }
  assert.equal(TEXTE_BANDEAU_BASE_PRIX, 'Prix saisi avant le 10/12/2026 : lu comme HT. Confirmer HT ou TTC');
  const src = lire('./BilanPromoteurPage.tsx');
  assert.match(src, /\{saisiesTtcActives\(modeBilan\) && baseAConfirmer\(ass\) && \(/);
  assert.match(src, /\{TEXTE_BANDEAU_BASE_PRIX\}/);
  assert.match(src, /onClick=\{\(\) => setAss\(\(p\) => confirmerBasePrix\(p, "HT"\)\)\}[^>]*>Confirmer HT</);
  assert.match(src, /onClick=\{\(\) => setAss\(\(p\) => confirmerBasePrix\(p, "TTC"\)\)\}[^>]*>Confirmer TTC</);
  assert.match(src, />Prix de vente HT \/m²</);
});

test('étude sans hypothèses enregistrées (nouvelle) : TTC, sans bandeau ; le choix est écrit dans le stockage existant', () => {
  const a = relire(null);
  assert.equal(basePrixEtude(a), 'TTC');
  assert.equal(baseAConfirmer(a), false);
  assert.equal(JSON.parse(JSON.stringify(a)).base_prix, 'TTC');
  const src = lire('./BilanPromoteurPage.tsx');
  assert.match(src, /setAss\(saisiesTtcActives\(modeBilan\) \? hydraterSaisiePrix\(merged, saved\) : merged\);/);
  assert.match(src, /setAss\(saisiesTtcActives\(modeBilan\) \? hydraterSaisiePrix\(neuves, null\) : neuves\);/);
  // Même clé, même écriture qu'avant : les champs voyagent dans l'objet des hypothèses.
  assert.match(src, /userStorage\.setItem\(bilanAssumptionsKey\(studyId\), JSON\.stringify\(ass\)\);/);
});

// ── 2. Confirmation ──────────────────────────────────────────────────────────

test('confirmation TTC : choix enregistré (relu après stockage), prix inchangé, Ascain = chat (1 363 542 € HT)', () => {
  const ancienne = relire(JSON.stringify(assAscain()));
  const confirmee = confirmerBasePrix(ancienne, 'TTC', '2026-12-10');
  assert.equal(confirmee.salePriceEurM2Hab, 5500);
  const relue = relire(JSON.stringify(confirmee));
  assert.equal(basePrixEtude(relue), 'TTC');
  assert.equal(baseAConfirmer(relue), false);
  assert.equal((relue as { base_prix_confirmee_le?: string }).base_prix_confirmee_le, '2026-12-10');
  const c = chat();
  for (const mode of ['parallele', 'unique'] as const) {
    const { u, caAncien } = bilanPage(relue, mode);
    assert.equal(u.prixVenteBase, 'TTC');
    assert.equal(u.tvaVentePct, 20);
    assert.equal(u.caTotal, 1_363_541.67);
    assert.equal(Math.round(u.caTotal), c.ca_ht_eur);
    assert.equal(u.caTTC, c.ca_ttc_eur);
    assert.equal(Math.round(caAncien * 100) / 100, 1_363_541.67);
    assert.equal(u.marge, -308_292.41); // journal BILAN-BASCULE-2 : −308 292 €
  }
});

test('confirmation HT : bandeau retiré, toujours lu HT ; Ascain = chat quand le chat reçoit aussi « HT »', () => {
  const relue = relire(JSON.stringify(confirmerBasePrix(relire(JSON.stringify(assAscain())), 'HT', '2026-12-10')));
  assert.equal(basePrixEtude(relue), 'HT');
  assert.equal(baseAConfirmer(relue), false);
  const { u } = bilanPage(relue, 'unique');
  const c = chat({ base: 'HT' });
  assert.equal(u.caTotal, 1_636_250);
  assert.equal(u.caTotal, c.ca_ht_eur);
  assert.equal(u.caTTC, c.ca_ttc_eur);
  assert.match(indicationPrixTtcDepuisHt(5500, 20), /^lu HT ; soit 6.600 €\/m² TTC \(TVA 20 %\)$/);
});

// ── 3. TVA par lot ───────────────────────────────────────────────────────────

test('TVA par lot : 20 / 10 / 5,5 %, chacun avec son article du CGI ; défaut 20 % ; taux non sourcé refusé', () => {
  assert.deepEqual(TAUX_TVA_LOTS.map((t) => t.pct), [20, 10, 5.5]);
  assert.deepEqual(TAUX_TVA_LOTS.map((t) => t.article), ['CGI, art. 278', 'CGI, art. 279-0 bis A', 'CGI, art. 278 sexies, I-7° et III-2°']);
  for (const t of TAUX_TVA_LOTS) assert.ok(t.cas.length > 10 && t.verifie.startsWith('BOI-'));
  const a = relire(null);
  assert.equal(tvaLotEtude(a), 20);
  assert.equal(choisirTvaLot(a, 7), a, '7 % : non proposé, refusé');
  const stocke = JSON.stringify({ ...assAscain(), base_prix: 'TTC', tva_lots: { logements: 7 } });
  assert.equal(tvaLotEtude(relire(stocke)), 20, 'taux illisible relu : défaut 20 %');
  const src = lire('./BilanPromoteurPage.tsx');
  assert.match(src, /setAss\(\(p\) => choisirTvaLot\(p, Number\(e\.target\.value\)\)\)/);
  assert.match(src, /TAUX_TVA_LOTS\.map\(/);
});

test('TVA par lot : 5,5 % en TTC → HT = TTC ÷ 1,055 (page = chat) ; 10 % en HT → HT inchangé, seul le CA TTC suit', () => {
  const a55 = relire(JSON.stringify(choisirTvaLot(confirmerBasePrix(assAscain(), 'TTC', '2026-12-10'), 5.5)));
  assert.equal(tvaLotEtude(a55), 5.5);
  const { u, caAncien } = bilanPage(a55, 'parallele');
  const c = chat({ base: 'TTC', tva: 5.5 });
  assert.equal(u.tvaVentePct, 5.5);
  assert.equal(u.caTotal, 1_550_947.87);
  assert.equal(Math.round(u.caTotal), c.ca_ht_eur);
  assert.equal(u.caTTC, 1_636_250);
  assert.equal(Math.round(caAncien * 100) / 100, 1_550_947.87, 'ancien calcul (parallele) sur le même CA HT');
  assert.match(u.resultat.recettes[0].montantHT.formule, /TTC ÷ \(1 \+ 5,5 %\)/);
  assert.match(indicationPrixHt(5500, 5.5), /^soit 5.213 €\/m² HT \(TVA 5,5 %, calculée\)$/);
  assert.match(indicationCaLogementsEtude('297,5 m²', a55), /× 5.213 €\/m² HT \(5.500 €\/m² TTC saisis, TVA 5,5 %\)/);

  const a10 = relire(JSON.stringify(choisirTvaLot(confirmerBasePrix(assAscain(), 'HT', '2026-12-10'), 10)));
  const r10 = bilanPage(a10, 'unique').u;
  assert.equal(r10.caTotal, 1_636_250);
  assert.equal(r10.caTTC, 1_799_875);
  assert.equal(r10.tvaVentePct, 10);
});

// ── 4. Encadré d'écart (parallele) et mode éteint ────────────────────────────

test('parallele : l’encadré d’écart affiche la base de prix et le taux retenus', () => {
  const ancien = bilanPage(relire(JSON.stringify(assAscain())), 'parallele').u;
  assert.equal(texteBaseEtTaux(ancien, true), "Prix de vente lu HT (étude ancienne, base à confirmer) ; la TVA ne sert qu'au CA TTC · TVA 20 % [H] défaut du moteur");
  const ttc = bilanPage(relire(null), 'parallele').u;
  assert.equal(texteBaseEtTaux(ttc), 'Prix de vente lu TTC, HT = TTC ÷ (1 + 20 %) · TVA logements 20 % (CGI, art. 278)');
  const src = lire('./BilanPromoteurPage.tsx');
  assert.match(src, /baseEtTaux: texteBaseEtTaux\(bilanUnique, baseAConfirmer\(ass\)\),/);
  assert.match(src, /baseEtTaux=\{ecartsMoteurUnique\.baseEtTaux\}/);
  assert.match(lire('./EncadreEcartMoteurUnique.tsx'), /Base de prix et TVA retenues par le moteur unique : \{baseEtTaux\}/);
});

test('éteint : base et TVA enregistrées ignorées (prix lu comme aujourd’hui), aucun champ ajouté à l’hydratation', () => {
  const a = { ...assAscain(), base_prix: 'TTC', tva_lots: { logements: 5.5 } } as Assumptions;
  assert.equal(hypothesesPrixHt(a, 'eteint'), a);
  assert.equal(computeProForma(hypothesesPrixHt(a, 'eteint'), ASCAIN_SDP, ASCAIN_SHAB, null, 1, 1, 6).caTotal, 1_636_250);
  const src = lire('./BilanPromoteurPage.tsx');
  // Champs nouveaux (bandeau, sélecteurs) seulement derrière saisiesTtcActives(modeBilan).
  assert.match(src, /\{saisiesTtcActives\(modeBilan\) && \(\n\s*<div><div style=\{labelStyle\}>Base du prix · TVA lot « Logements »<\/div>/);
});
