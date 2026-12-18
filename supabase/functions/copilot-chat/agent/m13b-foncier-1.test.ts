// supabase/functions/copilot-chat/agent/m13b-foncier-1.test.ts
// M13B-FONCIER-1 — constat de production (mission 9274d7fc, 18/12/2026 14:58 UTC, Ascain, 12 logements, prix d'acquisition
// SAISI 100 000 € HT, marge cible 10 %) : M13 livré au prix saisi (CA 2 978 480, coût 2 792 871, marge 185 609 €) mais charge
// foncière admissible 0 € (marge cible inatteignable) → M13 ne gardait pas ses entrées → M13b remboursé (« entrées du bilan de
// M13 non transmises »). Ici : VRAI exécutant M13 (interrupteur M13b allumé) sur les entrées de production, puis M13b.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test supabase/functions/copilot-chat/agent/m13b-foncier-1.test.ts
/* eslint-disable @typescript-eslint/no-explicit-any -- lecture libre des sorties dans les assertions */
// deno-lint-ignore-file no-explicit-any
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { CodeModule } from '../../_shared/billing/catalogue.ts';
import type { Bloc } from '../../_shared/conversation/blocs.ts';
import type { ResultatModule } from '../../_shared/mission-carte/execution.ts';
import { executeursReels, type AppelerOutil } from './mission-carte-reels.ts';
import { executeurM13b } from './mission-m13b.ts';
import { CLE_PREALABLE_PRIX_FONCIER } from './carte-prix-foncier.ts';
import { CLE_PREALABLE_MARGE_CIBLE } from './carte-programme.ts';
import { CLE_COUT_BAREME } from './mission-coherence-1.ts';

const X: Bloc = { type: 'texte', markdown: 'x' } as Bloc;
const aucunOutil: AppelerOutil = async (nom) => ({ status: 'error', message: `outil indisponible dans le test (${nom})` });
const M01 = { idu: '64065000AI0002', lat: 43.3484, lng: -1.6215, code_insee: '64065', contenance_m2: 66, commune: 'Ascain' };
// Programme SOUHAITÉ (12 logements) porté par M06, comme en production.
const M06 = { sdp_m2: 875.29, shab_m2: 744, logements: 12, variante_retenue: 'PS', programme_variante: { appliquee: true, code: 'PS', origine: 'souhaite', plafond: {} } };
const prealable = (prixSaisi: number | null) => ({
  prix: { prixEurM2: 4804, base: 'TTC', provenance: 'ecln', source: 'moyenne départementale ECLN', ventes: null, perimetre: 'Pyrénées-Atlantiques', libelle: 'moyenne départementale ECLN' },
  [CLE_PREALABLE_MARGE_CIBLE]: { valeur_pct: 10 },
  [CLE_COUT_BAREME]: { valeur: 2169.96, typologie: 'collectif_r2', source: 'barème Mimmoza (get_couts_construction) : collectif R+2, gamme standard, zone B1' },
  ...(prixSaisi !== null ? { [CLE_PREALABLE_PRIX_FONCIER]: { valeur_eur: prixSaisi } } : {}),
});
const reels = () => executeursReels({
  appeler: aucunOutil, adresse: null, lire: () => undefined, carteProgramme: true, coherence: true, urbaMixite: false, m13Chiffrage: false,
  chiffrageControle: false, m06m13Robustes: false, m17SousReserve: true, m13bTresorerie: true,
});
const ctx = (livres: Map<CodeModule, ResultatModule>, pre?: unknown) => ({ ligne: {} as any, livres, ...(pre ? { prealable: pre } : {}), montrerPartiel: async () => {} }) as any;
const livres = () => new Map<CodeModule, ResultatModule>([
  ['M01', { blocs: [X], artefacts: ['a'], donnees: M01 }], ['M06', { blocs: [X], artefacts: ['a'], donnees: M06 }],
]);

test('production 9274d7fc : prix saisi 100 000 €, charge admissible 0 € → M13 garde le bilan AU PRIX SAISI, M13b livré', async () => {
  const l = livres();
  const r13 = await reels().M13!(ctx(l, prealable(100_000)));
  const d13 = r13.donnees as any;
  assert.equal(d13.charge_fonciere_admissible_eur, 0, 'marge cible inatteignable');
  const bp = d13.bilan_programme.data;
  assert.deepEqual([bp.recettes_eur, bp.cout_total_eur, bp.resultat_eur], [2_978_480, 2_792_871, 185_609], 'montants de production');
  assert.equal(d13.entrees_tresorerie.foncier, 'prix_saisi');
  assert.equal(d13.entrees_tresorerie.foncier_eur, 100_000);
  l.set('M13', r13);
  const r = await executeurM13b()(ctx(l));
  const d = r.donnees as any;
  assert.ok(r.blocs.length > 0);
  assert.ok(d.tresorerie.besoin_max_tresorerie_eur > 0);
  assert.equal(d.tresorerie.besoin_max_tresorerie_eur, 510_261, 'même plan que le cas ff752070');
  assert.equal(d.tresorerie.tri_operation.valeur_pct, 37.2);
});

test('sans prix saisi et charge admissible 0 : aucun bilan exploitable → panne remboursée gardée', async () => {
  const l = livres();
  const r13 = await reels().M13!(ctx(l, prealable(null)));
  assert.equal((r13.donnees as any).charge_fonciere_admissible_eur, 0);
  assert.equal('entrees_tresorerie' in (r13.donnees as object), false);
  assert.equal('bilan_programme' in (r13.donnees as object), false);
  l.set('M13', r13);
  await assert.rejects(executeurM13b()(ctx(l)), /entrées du bilan de M13 non transmises/);
});

test('interrupteur M13b éteint : M13 au prix saisi ne garde rien de plus (sortie d’avant)', async () => {
  const r13 = await executeursReels({
    appeler: aucunOutil, adresse: null, lire: () => undefined, carteProgramme: true, coherence: true, urbaMixite: false, m13Chiffrage: false,
    chiffrageControle: false, m06m13Robustes: false, m13bTresorerie: false,
  }).M13!(ctx(livres(), prealable(100_000)));
  assert.equal('entrees_tresorerie' in (r13.donnees as object), false);
});
