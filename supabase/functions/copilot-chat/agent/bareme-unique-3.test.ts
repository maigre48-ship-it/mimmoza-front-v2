// supabase/functions/copilot-chat/agent/bareme-unique-3.test.ts
// BAREME-UNIQUE-3 (28/12/2026) — décisions d'Albé D-BU2-1 (ligne « petit collectif simple »), D-BU2-3 (volets roulants
// par défaut dans un collectif proposé) et D-BU2-4 (R+4 comparé SANS parking, parking en poste à part), toutes derrière
// COPILOT_BAREME_ALIGNE (éteint). Chaîne RÉELLE en processus : Ascain = M07 → mission-plans-v1 → M12a → M13 (assiette
// SYNTHÉTIQUE) ; R+4 30 logements = dossier de la maquette proposée sur un terrain SYNTHÉTIQUE 60 × 40 m → M12a → M13.
// Aucun réseau ; fixtures synthétiques seulement.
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
import { CLE_PREALABLE_PRIX_FONCIER } from './carte-prix-foncier.ts';
import { CLE_PREALABLE_MARGE_CIBLE } from './carte-programme.ts';
import { CLE_COUT_BAREME } from './mission-coherence-1.ts';
import { ASSIETTE_ASCAIN } from '../../../../src/lib/maquette3d/__fixtures__/convergence-3d/ascain.ts';
import { dossierDepuisEntree } from '../../../../src/lib/maquette3d-bim/dossierProposition.ts';
import { ENTREE_R4_30 } from '../../../../src/lib/chiffrage/comparaisonBaremes.ts';

const USER = '0b6f1c2e-3d4a-4b5c-8d9e-0f1a2b3c4d5e';
const IDU = '64065000AI0002';
const T0 = Date.UTC(2026, 11, 28, 9, 0, 0);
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
const prealable = (foncier: number) => ({
  prix: { prixEurM2: 4804, base: 'TTC', provenance: 'ecln', source: 'moyenne départementale ECLN', ventes: null, perimetre: 'Pyrénées-Atlantiques', libelle: 'moyenne départementale ECLN' },
  [CLE_PREALABLE_MARGE_CIBLE]: { valeur_pct: 10 },
  [CLE_COUT_BAREME]: { valeur: 2169.96, typologie: 'collectif_r2', source: 'barème Mimmoza (get_couts_construction) : collectif R+2, gamme standard, zone B1' },
  [CLE_PREALABLE_PRIX_FONCIER]: { valeur_eur: foncier },
});
const m13 = () => executeursReels({ appeler: async (nom) => ({ status: 'error', message: `outil inattendu ${nom}` }) as never, adresse: null, carteProgramme: true, coherence: true, urbaMixite: false, m13Chiffrage: true, chiffrageControle: true, m13DepuisM12a: true, lire: () => undefined }).M13!;
const lireMd = (r: ResultatModule) => r.blocs.filter((x) => x.type === 'texte').map((x) => (x as { markdown: string }).markdown).join('\n');

async function avecInterrupteur<T>(allume: boolean, f: () => Promise<T>): Promise<T> {
  const avant = process.env.COPILOT_BAREME_ALIGNE;
  if (allume) process.env.COPILOT_BAREME_ALIGNE = 'actif'; else delete process.env.COPILOT_BAREME_ALIGNE;
  try { return await f(); } finally { if (avant === undefined) delete process.env.COPILOT_BAREME_ALIGNE; else process.env.COPILOT_BAREME_ALIGNE = avant; }
}

/** Ascain : programme souhaité de production (12 logements R+1, 875,29 m² SDP, 744 m² SHAB), foncier saisi 100 000 €. */
const ascain = (allume: boolean) => avecInterrupteur(allume, async () => {
  const livres = new Map<CodeModule, ResultatModule>([
    ['M01', livre({ idu: IDU, commune: 'Ascain', code_insee: '64065', lat: 43.31, lng: -1.58, contenance_m2: 2349, adresse: 'Ascain' })],
    ['M03', livre({ hauteur_max_m: 7, emprise_max_m2: 939, surface_terrain_m2: 2349, chiffres: CHIFFRES, niveaux: 2 })],
    ['M06', livre({ sdp_m2: 875.29, shab_m2: 744, logements: 12, niveaux_lus: 2, niveaux: 2, variante_retenue: 'PS', programme_variante: { appliquee: true, code: 'PS', origine: 'souhaite', plafond: {} } })],
  ]);
  livres.set('M07', await executeurM07Maquette(cadastre())(ctx(livres)));
  const fetchLocal = (async (url: string, init: RequestInit) => traiterPlans(new Request(url, init), {
    estService: (r) => r.headers.get('authorization') === `Bearer ${CLE}`, deposer: async () => undefined,
  })) as unknown as typeof fetch;
  const produire = produirePlansDistant({ url: 'https://projet.supabase.co/', cle: CLE, fetch: fetchLocal });
  livres.set('M12a', await executeursPlansMaquette({ userId: USER, produire, horloge: () => T0 }).M12a(ctx(livres)));
  const r = await m13()(ctx(livres, prealable(100_000)));
  return { m12a: livres.get('M12a')!, r, d: r.donnees as { controle_cout?: ControleCoutTravaux }, md: lireMd(r) };
});

/** R+4 30 logements : M12a livré depuis le dossier de la maquette proposée (mêmes données que mission-plans-v1 + M12a). */
const r4 = (allume: boolean) => avecInterrupteur(allume, async () => {
  const d = dossierDepuisEntree(ENTREE_R4_30, { emisLe: '2026-12-28', departement: '64', ...(allume ? { baremeAligne: true } : {}) });
  if (!d.ok) throw new Error(d.raison);
  const ch = d.dossier.chiffrage, b = d.dossier.bilan;
  const chiffrage = {
    travail_id: 'maquette:r4-synthetique', niveau: ch.niveau, total_ht: ch.total_ht, aleas_ht: ch.aleas_ht, precision: ch.precision, corps_etat: ch.corps_etat, non_chiffres: [], source: 'bareme_maquette',
    ...(allume ? { maquette_chiffree: { sdp_approchee_m2: b.sdp_approchee_m2, shab_m2: b.shab_m2, niveaux: b.niveaux, coefficient_regional: d.dossier.dpgf.coefficientRegional, departement: '64', date_valeur: d.dossier.dpgf.dateValeur, logements: b.logements_places, ascenseur: ch.corps_etat.some((x) => x.lot === '17' && x.montant_ht > 0), sous_sol: false } } : {}),
  };
  const sdpReg = Math.round(b.sdp_approchee_m2 * 0.9 * 100) / 100;
  const livres = new Map<CodeModule, ResultatModule>([
    ['M01', livre({ idu: '64065000ZZ0001', commune: 'Ascain', code_insee: '64065', lat: 43.31, lng: -1.58, contenance_m2: 2400, adresse: 'terrain synthétique' })],
    ['M03', livre({ surface_terrain_m2: 2400, niveaux: 5 })],
    ['M06', livre({ sdp_m2: sdpReg, shab_m2: b.shab_m2, logements: 30, niveaux_lus: 5, niveaux: 5, variante_retenue: 'PS', programme_variante: { appliquee: true, code: 'PS', origine: 'souhaite', plafond: {} } })],
    ['M12a', livre({ chiffrage })],
  ]);
  const r = await m13()(ctx(livres, prealable(500_000)));
  return { ch, b, sdpReg, r, d: r.donnees as { controle_cout?: ControleCoutTravaux }, md: lireMd(r) };
});

type Donnees = { controle_cout?: ControleCoutTravaux; charge_fonciere_admissible_eur?: number };
const ref = (c: ControleCoutTravaux) => [c.reference.bas_eur_m2_sdp, c.reference.central_eur_m2_sdp, c.reference.haut_eur_m2_sdp];

test('Ascain éteint : M12a et M13 d’avant à l’identique (1 925 – 2 420, marge 22,5 %, 7,2 % au centre), aucun texte nouveau', async () => {
  const off = await ascain(false);
  const ch = (off.m12a.donnees as { chiffrage: Record<string, unknown> }).chiffrage;
  assert.equal(ch.maquette_chiffree, undefined);
  assert.equal(ch.total_ht, 1_599_341.19);
  const c = off.d.controle_cout!;
  assert.deepEqual(ref(c), [1925, 2145, 2420]);
  assert.equal(c.marge!.actuelle_pct, 22.5);
  assert.equal(c.marge!.au_central!.marge_sur_ca_pct, 7.2);
  assert.doesNotMatch(lireMd(off.m12a) + off.md, /BAREME-UNIQUE-3|Volets roulants inclus|poste à part/);
});

test('Ascain allumé : volets roulants par défaut (M12a), ligne « petit collectif simple » → BAS de la fourchette, marge 17,4 %', async () => {
  const on = await ascain(true);
  const ch = (on.m12a.donnees as { chiffrage: Record<string, unknown> }).chiffrage;
  assert.deepEqual(ch.maquette_chiffree, { sdp_approchee_m2: 1093, shab_m2: 855, niveaux: 2, coefficient_regional: 1.03, departement: '64', date_valeur: '2026-09', logements: 12, ascenseur: false, sous_sol: false });
  assert.equal(ch.total_ht, 1_722_984.95, '1 688 840,45 (BAREME-UNIQUE-2) + 51 volets roulants 34 144,50');
  assert.match(lireMd(on.m12a), /\nVolets roulants inclus par défaut : 51 \(un par fenêtre ou baie de façade\), 34 145 € HT ; modifiables/);
  const c = on.d.controle_cout!;
  assert.equal(c.reference.typologie, 'petit collectif simple (R+1 / R+2)');
  assert.deepEqual(ref(c), [1615.08, 1802.63, 2031.87]);
  assert.equal(Math.round(c.cout_retenu_eur_m2_sdp), 1689);
  assert.equal(c.verdict, 'bas_de_fourchette');
  assert.equal(c.marge!.actuelle_pct, 17.4);
  assert.equal(c.marge!.au_central!.marge_sur_ca_pct, 12.8);
  assert.equal(Math.round((on.d as Donnees).charge_fonciere_admissible_eur!), 309_734);
  assert.match(on.md, /Ligne de référence \(BAREME-UNIQUE-3\) : ligne « petit collectif simple » : 12 logements, R\+1, ni sous-sol ni ascenseur/);
});

test('R+4 30 logements éteint : contrôle d’avant (2 090 – 2 640, parking partiellement enterré, marge 34,3 %)', async () => {
  const off = await r4(false);
  const c = off.d.controle_cout!;
  assert.equal(off.ch.total_ht, 3_662_495.37);
  assert.deepEqual(ref(c), [2090, 2310, 2640]);
  assert.match(c.reference.note, /partiellement enterré/);
  assert.equal(c.marge!.actuelle_pct, 34.3);
  assert.equal(c.alignement, undefined);
});

test('R+4 30 logements allumé : ligne R+4 SANS parking (1 850 – 2 058 – 2 371), aucun parking dans le bâtiment chiffré, SOUS la fourchette', async () => {
  const on = await r4(true);
  const c = on.d.controle_cout!;
  assert.equal(on.ch.total_ht, 4_167_346, '4 078 972 (BAREME-UNIQUE-2) + volets roulants 88 374');
  assert.equal(c.reference.typologie, 'collectif R+3 et plus, sans parking');
  assert.deepEqual(ref(c), [1849.52, 2057.92, 2370.52]);
  assert.equal(Math.round(c.cout_retenu_eur_m2_sdp), 1684);
  assert.equal(c.verdict, 'sous_fourchette', 'aucun chiffre forcé');
  assert.equal(c.parking_a_part, undefined);
  assert.equal(c.marge!.actuelle_pct, 27.1);
  assert.equal(c.marge!.au_central!.marge_sur_ca_pct, 14.1);
  assert.doesNotMatch(on.md, /partiellement enterré/);
});
