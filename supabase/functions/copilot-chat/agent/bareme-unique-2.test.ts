// supabase/functions/copilot-chat/agent/bareme-unique-2.test.ts
// BAREME-UNIQUE-2 (26/12/2026) — constat de production (mission du 26/12, Ascain, 12 logements R+1, 875 m² de SDP) :
// chiffrage M12a de la maquette proposée « SOUS la fourchette » du contrôle du coût des travaux (1 774 €/m² SDP contre
// 1 925 – 2 420), marge 21,8 % → 7,2 % au centre. Interrupteur COPILOT_BAREME_ALIGNE (éteint par défaut) : M12a chiffre le
// collectif au périmètre du barème (mission-plans-v1) et transmet le bâtiment chiffré ; M13 contrôle au même périmètre.
// Chaîne RÉELLE en processus : M07 (maquette proposée) → mission-plans-v1 (traitement HTTP, dépôt en mémoire) → M12a → M13.
// Aucun réseau : cadastre simulé (assiette SYNTHÉTIQUE d'Ascain), sorties d'outils fictives.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test <ce fichier>
import assert from 'node:assert/strict';
import test from 'node:test';
import type { CodeModule } from '../../_shared/billing/catalogue.ts';
import type { ContexteExecution, ResultatModule } from '../../_shared/mission-carte/execution.ts';
import type { Chercher } from '../../_shared/mission-carte/parcelle-cadastrale.ts';
import type { ControleCoutTravaux } from '../../_shared/finance/controleCoutTravaux.ts';
import { VERSION_CHIFFRES } from '../../_shared/urbanisme/chiffres.ts';
import { traiterPlans } from '../../mission-plans-v1/logique.ts';
import { executeursReels } from './mission-carte-reels.ts';
import { executeurM07Maquette } from './mission-m07-maquette.ts';
import { executeursPlansMaquette, produirePlansDistant } from './mission-plans-maquette.ts';
import { coutDepuisChiffrage } from './mission-m13-chiffrage.ts';
import { alignementM13 } from './chiffrage-controle-m13.ts';
import { CLE_PREALABLE_PRIX_FONCIER } from './carte-prix-foncier.ts';
import { CLE_PREALABLE_MARGE_CIBLE } from './carte-programme.ts';
import { CLE_COUT_BAREME } from './mission-coherence-1.ts';
import { ASSIETTE_ASCAIN } from '../../../../src/lib/maquette3d/__fixtures__/convergence-3d/ascain.ts';

const USER = '0b6f1c2e-3d4a-4b5c-8d9e-0f1a2b3c4d5e';
const IDU = '64065000AI0002';
const T0 = Date.UTC(2026, 11, 26, 9, 29, 0);
const CLE = 'cle-de-service-de-test-0123456789';
function cadastre(): Chercher {
  const lon0 = -1.58, lat0 = 43.31, kx = 111_320 * Math.cos((lat0 * Math.PI) / 180), ky = 110_574;
  const anneau = [...ASSIETTE_ASCAIN, ASSIETTE_ASCAIN[0]].map(([x, y]) => [lon0 + x / kx, lat0 + y / ky]);
  return (async () => ({ ok: true, status: 200, json: async () => ({ features: [{ type: 'Feature', geometry: { type: 'Polygon', coordinates: [anneau] }, properties: { idu: IDU, nom_com: 'Ascain', contenance: 2349, section: 'AI', numero: '0002' } }] }) })) as Chercher;
}
const SRC = { document: 'PLU d’Ascain', article: 'UC 10', page: 42, extrait: 'fictif', lien: null };
const CHIFFRES = {
  version: VERSION_CHIFFRES, mention: 'fictif', non_chiffres: [],
  hauteur_max_m: { valeur: 7, source: SRC, origine: 'regle_extraite', reserves: [], reference: 'egout', mesure_citee: '7 m à l’égout' },
  niveaux_max: null, emprise_max_pct: { valeur: 40, source: SRC, origine: 'regle_extraite', reserves: [] }, recul_voie_m: null,
  recul_limites_m: { valeur: 3, type: 'fixe', formule: null, prospect: null, mesure: null, source: SRC, origine: 'regle_extraite', reserves: [] },
  cos: null, pleine_terre_pct: { valeur: 35, source: SRC, origine: 'regle_extraite', reserves: [] },
};
const livre = (donnees: Record<string, unknown>): ResultatModule => ({ blocs: [{ type: 'texte', markdown: 'fictif', resume: 'fictif' }], artefacts: ['fictif'], donnees });
const ctx = (livres: Map<CodeModule, ResultatModule>, prealable?: Record<string, unknown>): ContexteExecution =>
  ({ ligne: {} as never, livres, montrerPartiel: async () => undefined, ...(prealable ? { prealable } : {}) });
/** Préalable de M13 de la mission de production (prix ECLN, marge cible 10 %, barème zone B1, prix du terrain saisi). */
const PREALABLE = {
  prix: { prixEurM2: 4804, base: 'TTC', provenance: 'ecln', source: 'moyenne départementale ECLN', ventes: null, perimetre: 'Pyrénées-Atlantiques', libelle: 'moyenne départementale ECLN' },
  [CLE_PREALABLE_MARGE_CIBLE]: { valeur_pct: 10 },
  [CLE_COUT_BAREME]: { valeur: 2169.96, typologie: 'collectif_r2', source: 'barème Mimmoza (get_couts_construction) : collectif R+2, gamme standard, zone B1' },
  [CLE_PREALABLE_PRIX_FONCIER]: { valeur_eur: 100_000 },
};

async function mission(allume: boolean) {
  const avant = process.env.COPILOT_BAREME_ALIGNE;
  if (allume) process.env.COPILOT_BAREME_ALIGNE = 'actif'; else delete process.env.COPILOT_BAREME_ALIGNE;
  try {
    const livres = new Map<CodeModule, ResultatModule>([
      ['M01', livre({ idu: IDU, commune: 'Ascain', code_insee: '64065', lat: 43.31, lng: -1.58, contenance_m2: 2349, adresse: 'Ascain' })],
      ['M03', livre({ hauteur_max_m: 7, emprise_max_m2: 939, surface_terrain_m2: 2349, chiffres: CHIFFRES, niveaux: 2 })],
      // programme souhaité de production (12 logements, 875,29 m² de SDP, 744 m² de SHAB)
      ['M06', livre({ sdp_m2: 875.29, shab_m2: 744, logements: 12, niveaux_lus: 2, niveaux: 2, variante_retenue: 'PS', programme_variante: { appliquee: true, code: 'PS', origine: 'souhaite', plafond: {} } })],
    ]);
    livres.set('M07', await executeurM07Maquette(cadastre())(ctx(livres)));
    const fetchLocal = (async (url: string, init: RequestInit) => traiterPlans(new Request(url, init), {
      estService: (r) => r.headers.get('authorization') === `Bearer ${CLE}`, deposer: async () => undefined,
    })) as unknown as typeof fetch;
    const produire = produirePlansDistant({ url: 'https://projet.supabase.co/', cle: CLE, fetch: fetchLocal });
    livres.set('M12a', await executeursPlansMaquette({ userId: USER, produire, horloge: () => T0 }).M12a(ctx(livres)));
    const m13 = executeursReels({ appeler: async (nom) => ({ status: 'error', message: `outil inattendu ${nom}` }) as never, adresse: null, carteProgramme: true, coherence: true, urbaMixite: false, m13Chiffrage: true, chiffrageControle: true, m13DepuisM12a: true, lire: () => undefined }).M13!;
    const r = await m13(ctx(livres, PREALABLE));
    return { m12a: livres.get('M12a')!, r, d: r.donnees as { controle_cout?: ControleCoutTravaux; resultat_eur?: number }, md: r.blocs.filter((x) => x.type === 'texte').map((x) => (x as { markdown: string }).markdown).join('\n') };
  } finally {
    if (avant === undefined) delete process.env.COPILOT_BAREME_ALIGNE; else process.env.COPILOT_BAREME_ALIGNE = avant;
  }
}

test('éteint : M12a et M13 d’avant — constat de production reproduit (sous la fourchette 1 925 – 2 420, marge rejouée au centre 2 145)', async () => {
  const off = await mission(false);
  const ch = (off.m12a.donnees as { chiffrage: Record<string, unknown> }).chiffrage;
  assert.equal(ch.maquette_chiffree, undefined, 'aucune donnée nouvelle dans M12a');
  assert.equal(ch.total_ht, 1_599_341.19);
  const c = off.d.controle_cout!;
  assert.equal(c.verdict, 'sous_fourchette');
  assert.deepEqual([c.reference.bas_eur_m2_sdp, c.reference.central_eur_m2_sdp, c.reference.haut_eur_m2_sdp], [1925, 2145, 2420]);
  assert.equal(Math.round(c.cout_retenu_eur_m2_sdp), 1756);
  assert.equal(c.alignement, undefined);
  assert.equal(c.marge!.au_central!.marge_sur_ca_pct, 7.2);
  assert.equal(c.marge!.actuelle_pct, 22.5);
  assert.doesNotMatch(off.md, /BAREME-UNIQUE-2/);
});

test('allumé : M12a chiffre le collectif au périmètre du barème ; M13 contrôle au même périmètre (même bâtiment, même géographie, même date)', async () => {
  const on = await mission(true);
  const ch = (on.m12a.donnees as { chiffrage: Record<string, unknown> }).chiffrage;
  // BAREME-UNIQUE-3 (À VALIDER PAR ALBÉ) : programme du bâtiment chiffré transmis, volets roulants par défaut (+34 144,50 €).
  assert.deepEqual(ch.maquette_chiffree, { sdp_approchee_m2: 1093, shab_m2: 855, niveaux: 2, coefficient_regional: 1.03, departement: '64', date_valeur: '2026-09', logements: 12, ascenseur: false, sous_sol: false });
  assert.equal(ch.total_ht, 1_722_984.95);
  const c = on.d.controle_cout!;
  assert.equal(c.alignement!.sdp_reference_m2, 983.7);
  // BAREME-UNIQUE-3 (À VALIDER PAR ALBÉ) : ligne « petit collectif simple » (D-BU2-1) → bas de la fourchette.
  assert.deepEqual([c.reference.bas_eur_m2_sdp, c.reference.central_eur_m2_sdp, c.reference.haut_eur_m2_sdp], [1615.08, 1802.63, 2031.87]);
  assert.equal(Math.round(c.cout_retenu_eur_m2_sdp), 1689);
  assert.equal(c.verdict, 'bas_de_fourchette', 'aucun chiffre n’est forcé : ligne sourcée [H] choisie par la règle du programme');
  assert.match(on.md, /Contrôle au périmètre du chiffrage \(BAREME-UNIQUE-2\)/);
  assert.match(on.md, /dépasse le programme du bilan \(875 m²\) de 12,4 %/);
  assert.equal(c.marge!.actuelle_pct, 17.4);
  assert.equal(c.marge!.au_central!.marge_sur_ca_pct, 12.8);
});

test('allumé côté copilot-chat seulement (M12a sans bâtiment chiffré) : contrôle d’avant ; éteint avec bâtiment transmis : rien d’aligné', async () => {
  const sans = { chiffrage: { travail_id: 'maquette:essai', niveau: 'esquisse', total_ht: 100, aleas_ht: null, precision: '±20 %', non_chiffres: [], corps_etat: [{ lot: '03', libelle: 'GO', montant_ht: 100 }], source: 'bareme_maquette' } };
  const avec = { chiffrage: { ...sans.chiffrage, maquette_chiffree: { sdp_approchee_m2: 1093, shab_m2: 855, niveaux: 2, coefficient_regional: 1.03, departement: '64', date_valeur: '2026-09' } } };
  const k0 = coutDepuisChiffrage(new Map([['M12a', livre(sans)]]))!;
  const k1 = coutDepuisChiffrage(new Map([['M12a', livre(avec)]]))!;
  assert.equal('maquette' in k0, false);
  assert.deepEqual(k1.maquette, { sdpBatimentM2: 1093, coefGeographique: 1.03, sourceGeographique: 'coefficient régional Mimmoza du département 64', dateValeur: '2026-09' });
  const on = (k: string) => (k === 'COPILOT_BAREME_ALIGNE' ? 'actif' : undefined);
  assert.deepEqual(alignementM13(k0, on), {});
  assert.deepEqual(alignementM13(k1, () => undefined), {});
  assert.deepEqual(alignementM13(k1, on), { alignement: k1.maquette });
  assert.deepEqual(alignementM13(null, on), {});
});
