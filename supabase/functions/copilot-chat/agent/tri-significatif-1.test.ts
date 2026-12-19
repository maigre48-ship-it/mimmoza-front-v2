// supabase/functions/copilot-chat/agent/tri-significatif-1.test.ts
// TRI-SIGNIFICATIF-1 — lecture du TRI dans M13b « Trésorerie et TRI » et dans la ligne du dossier banque (M17).
// Interrupteur COPILOT_TRI_SIGNIFICATIF (ÉTEINT par défaut ; éteint : sortie d'avant à l'octet).
//   1. Entrée EXACTE de production (mission 5cadb14d, 19/12/2026, Ascain, 12 logements, prix saisi 5 200 € HT/m² SHAB,
//      foncier 100 000 €, travaux M12a par lot 1 614 843 €) : CA 3 868 800, coût 2 370 135, besoin maximal 409 381,
//      TRI 282,28 % (variante 10 % : TRI FP 161,05 %) → « non significatif », TRI brut gardé.
//   2. Cas Ascain du 18/12 (ff752070) : TRI 37,2 % → affiché normalement.
//   3. Règle (jugerTri) aux bornes.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test supabase/functions/copilot-chat/agent/tri-significatif-1.test.ts
/* eslint-disable @typescript-eslint/no-explicit-any -- lecture libre des sorties dans les assertions */
// deno-lint-ignore-file no-explicit-any
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { CodeModule } from '../../_shared/billing/catalogue.ts';
import { validerMessageBlocs, type Bloc } from '../../_shared/conversation/blocs.ts';
import { bilanProgramme, type EntreesProgramme } from '../../_shared/finance/bilan/programme.ts';
import type { ResultatModule } from '../../_shared/mission-carte/execution.ts';
import { ligneTresorerieM13b } from './mission-carte-documents.ts';
import {
  INTERRUPTEUR_TRI_SIGNIFICATIF, PART_CAPITAL_MIN_DU_RESULTAT_PCT, SEUIL_TRI_SIGNIFICATIF_PCT, entreesTresorerieDeM13, executeurM13b, jugerTri, triSignificatifActif,
} from './mission-m13b.ts';

if (typeof process !== 'undefined') delete process.env[INTERRUPTEUR_TRI_SIGNIFICATIF];

const X: Bloc = { type: 'texte', markdown: 'x' } as Bloc;
const md = (r: ResultatModule) => r.blocs.map((b) => (b as any).markdown).join('\n');

/** Lots M12a de la mission 5cadb14d (DPGF de la maquette, € HT ; total 1 614 843 €). */
const LOTS_5CADB14D: [string, number][] = [['00', 92022], ['01', 61917], ['02', 72777], ['03', 462563], ['04', 102966], ['06', 106304], ['07', 125556], ['09', 33319], ['10', 29664], ['11', 61768], ['12', 33847], ['13', 96684], ['14', 102759], ['15', 129162], ['16', 103535]];
const PROD: EntreesProgramme = {
  sdpM2: 875.29, shabM2: 744, nombreLogements: 12, prixVenteEurM2: 5200, basePrixVente: 'HT', foncierEur: null, margeCiblePct: 10,
  travauxParLot: { lots: LOTS_5CADB14D.map(([code, montantHT]) => ({ code, libelle: `lot ${code}`, montantHT })), source: 'M12a (chiffrage par corps d’état)' },
};
const ASCAIN: EntreesProgramme = { sdpM2: 875.29, shabM2: 744, nombreLogements: 12, prixVenteEurM2: 4804, basePrixVente: 'TTC', foncierEur: null, coutTravauxEurM2Sdp: 2169.96, margeCiblePct: 10 };

function livres(entrees: EntreesProgramme, foncier = 100_000) {
  const b = bilanProgramme({ ...entrees, foncierEur: foncier }).bilan!;
  const d13 = { ...entreesTresorerieDeM13(entrees, foncier, true), bilan_programme: { data: { recettes_eur: b.ca_ht_eur, cout_total_eur: b.cout_total_eur, resultat_eur: b.resultat_eur } } };
  return new Map<CodeModule, ResultatModule>([['M13', { blocs: [X], artefacts: ['a'], donnees: d13 }], ['M01', { blocs: [X], artefacts: ['a'], donnees: { idu: '64065000AI0002' } }]]);
}
const ctx = (l: Map<CodeModule, ResultatModule>) => ({ ligne: {} as any, livres: l, montrerPartiel: async () => {} }) as any;
const avecM13b = (r: ResultatModule) => ({ livres: new Map<CodeModule, ResultatModule>([['M13b', r]]) });

test('5cadb14d (production) : montants exacts, interrupteur éteint = sortie d’avant (TRI 282,28 % affiché)', async () => {
  const b = bilanProgramme({ ...PROD, foncierEur: 100_000 }).bilan!;
  assert.deepEqual([b.ca_ht_eur, b.cout_total_eur, b.resultat_eur], [3_868_800, 2_370_135, 1_498_665], 'montants de production');
  const def = await executeurM13b()(ctx(livres(PROD)));
  const off = await executeurM13b({ triSignificatif: false })(ctx(livres(PROD)));
  const offLu = await executeurM13b({ lire: () => undefined })(ctx(livres(PROD)));
  assert.deepEqual(def, off, 'défaut (environnement sans interrupteur) = éteint');
  assert.deepEqual(offLu, off);
  const d = off.donnees as any;
  assert.equal(d.tresorerie.besoin_max_tresorerie_eur, 409_381);
  assert.equal(d.tresorerie.tri_operation.valeur_pct, 282.28);
  assert.equal(d.variante_fonds_propres.tri_fonds_propres.valeur_pct, 161.05);
  assert.equal('tri_significatif' in d, false);
  assert.equal('indicateurs_robustes' in d, false);
  assert.match(md(off), /\| TRI de l’opération \| 282,28 % \|/);
  assert.match(md(off), /\| TRI des fonds propres \| 161,05 % \|/);
  assert.doesNotMatch(md(off), /significatif|Indicateurs robustes/);
  assert.match(ligneTresorerieM13b(avecM13b(off))[0][1], /TRI de l’opération 282,28 %, TRI des fonds propres non calculable/);
});

test('5cadb14d, interrupteur allumé : TRI « non significatif » avec la raison, TRI brut gardé, indicateurs robustes, M17 suit', async () => {
  assert.equal(triSignificatifActif((k) => (k === INTERRUPTEUR_TRI_SIGNIFICATIF ? 'actif' : undefined)), true);
  assert.equal(triSignificatifActif((k) => (k === 'COPILOT_INTERRUPTEURS' ? `${INTERRUPTEUR_TRI_SIGNIFICATIF}` : undefined)), true, 'liste COPILOT_INTERRUPTEURS');
  assert.equal(triSignificatifActif((k) => (k === INTERRUPTEUR_TRI_SIGNIFICATIF ? 'oui' : undefined)), false, 'seule « actif » allume');
  const off = await executeurM13b({ triSignificatif: false })(ctx(livres(PROD)));
  const on = await executeurM13b({ lire: (k) => (k === INTERRUPTEUR_TRI_SIGNIFICATIF ? 'actif' : undefined) })(ctx(livres(PROD)));
  assert.equal(validerMessageBlocs({ version: 1, blocs: on.blocs }).ok, true);
  const d = on.donnees as any; const d0 = off.donnees as any;
  // Aucun calcul changé : trésorerie, VAN, variante, artefact identiques.
  assert.deepEqual(d.tresorerie, d0.tresorerie);
  assert.deepEqual(d.van, d0.van);
  assert.deepEqual(d.variante_fonds_propres, d0.variante_fonds_propres);
  assert.deepEqual(on.artefacts, off.artefacts);
  // Lecture du TRI : brut gardé (`tri_brut`), non significatif, motifs.
  const op = d.tri_significatif.operation;
  assert.deepEqual(op.tri_brut, { valeur_pct: 282.28, motif: null });
  assert.equal(op.significatif, false);
  assert.deepEqual(op.motifs, [`au-delà de ${SEUIL_TRI_SIGNIFICATIF_PCT} % par an [H]`]);
  assert.equal(d.tri_significatif.fonds_propres.significatif, null, 'aucun apport : non calculable, rien à juger');
  const v = d.tri_significatif.variante_fonds_propres;
  assert.deepEqual([v.tri_brut.valeur_pct, v.significatif], [161.05, false]);
  assert.deepEqual(d.tri_significatif.regle, { seuil_tri_pct: 100, part_capital_min_du_resultat_pct: 10, statut: 'hypothese_a_valider' });
  // Indicateurs robustes (bilan et trésorerie déjà calculés).
  const ir = d.indicateurs_robustes;
  assert.equal(ir.marge_sur_ca_pct, 38.74);
  assert.equal(ir.marge_sur_prix_revient_pct, 63.23);
  assert.equal(ir.multiple_resultat_sur_besoin_max, 3.66);
  assert.equal(ir.pic_credit_eur, 409_381);
  assert.equal(ir.duree_operation_mois, 30);
  assert.deepEqual([ir.duree_portage_mois, ir.portage_premier_mois, ir.portage_dernier_mois], [18, 1, 18], "trésorerie cumulée de l’opération négative des mois 1 à 18");
  // Texte du module.
  const t = md(on);
  assert.match(t, /\| TRI de l’opération \| non significatif \(282,28 % calculé : au-delà de 100 % par an \[H\]\) — besoin maximal de trésorerie 409 381 € pour un résultat de 1 498 665 € \(3,66 fois\)/);
  assert.match(t, /aucun apport saisi : saisissez votre apport réel/);
  assert.match(t, /\| TRI des fonds propres \| non significatif \(161,05 % calculé : au-delà de 100 % par an \[H\]\) — apport de fonds propres 237 014 € pour un résultat de 1 508 061 €/);
  assert.match(t, /\*\*Indicateurs robustes\*\*/);
  assert.match(t, /\| Marge sur chiffre d’affaires HT \| 38,74 % \|/);
  assert.match(t, /\| Marge sur prix de revient HT \| 63,23 % \|/);
  assert.match(t, /\| Résultat \/ besoin maximal de trésorerie \| 3,66 fois \(besoin maximal 409 381 €\) \|/);
  assert.match(t, /\| Pic de crédit \(encours maximal\) \| 409 381 € \|/);
  assert.doesNotMatch(t, /\| TRI de l’opération \| 282,28 % \|/);
  assert.match((on.blocs[0] as any).resume, /TRI opération non significatif/);
  // M17 suit.
  const l = ligneTresorerieM13b(avecM13b(on))[0][1];
  assert.match(l, /TRI de l’opération non significatif \(282,28 % calculé : au-delà de 100 % par an \[H\]\)/);
  assert.match(l, /marge 38,74 % du CA HT et 63,23 % du prix de revient, résultat 3,66 fois le besoin maximal/);
  assert.match(l, /pic de crédit 409 381 €/);
  assert.doesNotMatch(l, /TRI de l’opération 282,28 %/);
});

test('Ascain du 18/12 (ff752070) : TRI 37,2 % reste affiché normalement, interrupteur allumé', async () => {
  const on = await executeurM13b({ triSignificatif: true })(ctx(livres(ASCAIN)));
  const off = await executeurM13b({ triSignificatif: false })(ctx(livres(ASCAIN)));
  const d = on.donnees as any;
  assert.equal(d.tresorerie.tri_operation.valeur_pct, 37.2);
  assert.equal(d.tresorerie.besoin_max_tresorerie_eur, 510_261);
  assert.deepEqual([d.tri_significatif.operation.significatif, d.tri_significatif.operation.affichage, d.tri_significatif.operation.motifs], [true, '37,2 %', []]);
  assert.deepEqual([d.tri_significatif.variante_fonds_propres.significatif, d.tri_significatif.variante_fonds_propres.affichage], [true, '32,01 %']);
  assert.match(md(on), /\| TRI de l’opération \| 37,2 % \|/);
  assert.match(md(on), /\| TRI des fonds propres \| 32,01 % \|/);
  assert.match(md(off), /\| TRI de l’opération \| 37,2 % \|/);
  assert.equal(d.indicateurs_robustes.marge_sur_ca_pct, 6.23);
  assert.equal(d.indicateurs_robustes.multiple_resultat_sur_besoin_max, 0.36);
  assert.match(ligneTresorerieM13b(avecM13b(on))[0][1], /TRI de l’opération 37,2 %, TRI des fonds propres non calculable/);
  assert.doesNotMatch(md(on), /\| non significatif/, "aucune cellule « non significatif »");
});

test('règle jugerTri : bornes, capital nul ou très faible, perte, non calculable', () => {
  const T = (v: number | null) => ({ valeur_pct: v, motif: v === null ? 'flux sans changement de signe : TRI non défini' : null });
  assert.equal(jugerTri(T(100), 1_000, 1_000, 'capital').significatif, true, '100 % exactement : affiché (seuil strict)');
  assert.equal(jugerTri(T(100.01), 1_000, 1_000, 'capital').significatif, false);
  // TRI sous le seuil mais capital < 10 % du résultat : non significatif.
  const j = jugerTri(T(80), 9_999, 100_000, 'besoin maximal de trésorerie');
  assert.equal(j.significatif, false);
  assert.deepEqual(j.motifs, [`besoin maximal de trésorerie inférieur à ${PART_CAPITAL_MIN_DU_RESULTAT_PCT} % du résultat [H]`]);
  assert.equal(jugerTri(T(80), 10_000, 100_000, 'capital').significatif, true, '10 % exactement : affiché');
  assert.deepEqual(jugerTri(T(50), 0, 100_000, 'apport').motifs, ['apport nul']);
  // Perte : toujours affichée.
  assert.deepEqual([jugerTri(T(-12.5), 500_000, -80_000, 'capital').significatif, jugerTri(T(-12.5), 500_000, -80_000, 'capital').affichage], [true, '-12,5 %']);
  const n = jugerTri(T(null), 0, 0, 'apport');
  assert.deepEqual([n.significatif, n.affichage], [null, 'non calculable (flux sans changement de signe : TRI non défini)']);
});
