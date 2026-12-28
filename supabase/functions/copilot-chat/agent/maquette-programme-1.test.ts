// supabase/functions/copilot-chat/agent/maquette-programme-1.test.ts
// MAQUETTE-PROGRAMME-1 (28/12/2026) — décision D-BU2-2 d'Albé : « la maquette est dessinée pour la surface vendue ».
// Constat : mission Ascain (12 logements R+1, programme souhaité 875,29 m² SDP / 744 m² SHAB) → maquette proposée de
// 855 m² SHAB (+15 %), chiffrage M12a / M13 trop haut. Interrupteur COPILOT_MAQUETTE_AU_PROGRAMME (éteint par défaut) :
// M07 transmet la SHAB vendue et les typologies de M06 ; planPropose.ts dessine pour elles.
// Chaîne RÉELLE en processus (copie du montage de bareme-unique-2.test.ts) : M07 → mission-plans-v1 → M12a → M13.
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
import { INTERRUPTEUR_MAQUETTE_AU_PROGRAMME, auProgrammeDeM06, executeurM07Maquette, maquetteAuProgrammeActive, propositionDepuisLivres } from './mission-m07-maquette.ts';
import { executeursPlansMaquette, produirePlansDistant } from './mission-plans-maquette.ts';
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

async function mission(aligne: boolean, auProgramme: boolean) {
  const avant = process.env.COPILOT_BAREME_ALIGNE;
  if (aligne) process.env.COPILOT_BAREME_ALIGNE = 'actif'; else delete process.env.COPILOT_BAREME_ALIGNE;
  const lire = (k: string) => (auProgramme && k === 'COPILOT_INTERRUPTEURS' ? INTERRUPTEUR_MAQUETTE_AU_PROGRAMME : undefined);
  try {
    const livres = new Map<CodeModule, ResultatModule>([
      ['M01', livre({ idu: IDU, commune: 'Ascain', code_insee: '64065', lat: 43.31, lng: -1.58, contenance_m2: 2349, adresse: 'Ascain' })],
      ['M03', livre({ hauteur_max_m: 7, emprise_max_m2: 939, surface_terrain_m2: 2349, chiffres: CHIFFRES, niveaux: 2 })],
      // programme souhaité de production (12 logements, 875,29 m² de SDP, 744 m² de SHAB)
      ['M06', livre({ sdp_m2: 875.29, shab_m2: 744, logements: 12, niveaux_lus: 2, niveaux: 2, variante_retenue: 'PS', typologies: { T2: 3, T3: 6, T4: 3 }, programme_variante: { appliquee: true, code: 'PS', origine: 'souhaite', plafond: {} } })],
    ]);
    livres.set('M07', await executeurM07Maquette(cadastre(), lire)(ctx(livres)));
    const fetchLocal = (async (url: string, init: RequestInit) => traiterPlans(new Request(url, init), {
      estService: (r) => r.headers.get('authorization') === `Bearer ${CLE}`, deposer: async () => undefined,
    })) as unknown as typeof fetch;
    const produire = produirePlansDistant({ url: 'https://projet.supabase.co/', cle: CLE, fetch: fetchLocal });
    livres.set('M12a', await executeursPlansMaquette({ userId: USER, produire, horloge: () => T0 }).M12a(ctx(livres)));
    const m13 = executeursReels({ appeler: async (nom) => ({ status: 'error', message: `outil inattendu ${nom}` }) as never, adresse: null, carteProgramme: true, coherence: true, urbaMixite: false, m13Chiffrage: true, chiffrageControle: true, m13DepuisM12a: true, lire: () => undefined }).M13!;
    const r = await m13(ctx(livres, PREALABLE));
    return { livres, m07: livres.get('M07')!, m12a: livres.get('M12a')!, r, d: r.donnees as { controle_cout?: ControleCoutTravaux; resultat_eur?: number }, md: r.blocs.filter((x) => x.type === 'texte').map((x) => (x as { markdown: string }).markdown).join('\n') };
  } finally {
    if (avant === undefined) delete process.env.COPILOT_BAREME_ALIGNE; else process.env.COPILOT_BAREME_ALIGNE = avant;
  }
}


const programmeM07 = (m: { m07: ResultatModule }) => (m.m07.donnees as { maquette_3d: { proposition: { programme: unknown; sources: string[] } } }).maquette_3d.proposition;
const chiffrage = (m: { m12a: ResultatModule }) => (m.m12a.donnees as { chiffrage: Record<string, unknown> }).chiffrage;
const texte = (r: ResultatModule) => r.blocs.filter((x) => x.type === 'texte').map((x) => (x as { markdown: string }).markdown).join('\n');

test('interrupteur : seule la valeur « actif » allume, par secret individuel ou par la liste COPILOT_INTERRUPTEURS', () => {
  assert.equal(INTERRUPTEUR_MAQUETTE_AU_PROGRAMME, 'COPILOT_MAQUETTE_AU_PROGRAMME');
  assert.equal(maquetteAuProgrammeActive(() => undefined), false);
  assert.equal(maquetteAuProgrammeActive((k) => (k === INTERRUPTEUR_MAQUETTE_AU_PROGRAMME ? 'true' : undefined)), false);
  assert.equal(maquetteAuProgrammeActive((k) => (k === INTERRUPTEUR_MAQUETTE_AU_PROGRAMME ? 'actif' : undefined)), true);
  assert.equal(maquetteAuProgrammeActive((k) => (k === 'COPILOT_INTERRUPTEURS' ? 'COPILOT_BAREME_ALIGNE, COPILOT_MAQUETTE_AU_PROGRAMME' : undefined)), true);
});

test('lecture de M06 : SHAB cible arrondie au centime, typologies gardées seulement si leur somme = logements', () => {
  assert.deepEqual(auProgrammeDeM06({ typologies: { T2: 3, T3: 6, T4: 3 } }, 744, 12), { shab_cible_m2: 744, typologies: { T2: 3, T3: 6, T4: 3 } });
  assert.deepEqual(auProgrammeDeM06({ typologies: { T2: 3, T3: 6 } }, 744.004, 12), { shab_cible_m2: 744, typologies: null });
  assert.deepEqual(auProgrammeDeM06({ typologies: { T2: 3.5, T3: 6, T4: 3 } }, 744, 12), { shab_cible_m2: 744, typologies: null });
  assert.equal(auProgrammeDeM06({}, null, 12), null);
});

test('éteint : proposition de M07 d’avant (typologies null, pas de SHAB cible) et chiffrage M12a / marge M13 d’avant', async () => {
  const off = await mission(false, false);
  const p = programmeM07(off);
  assert.deepEqual(p.programme, { nb_logements: 12, typologies: null, niveaux: 2, nb_lls: null });
  assert.equal(p.sources.some((x) => /surface vendue/.test(x)), false);
  // Même sortie qu'avec le lecteur par défaut (aucun secret posé) et que l'appel sans option : M07 d'avant à l'octet.
  assert.equal(JSON.stringify(await executeurM07Maquette(cadastre())(ctx(off.livres))), JSON.stringify(off.m07));
  assert.equal(JSON.stringify(propositionDepuisLivres(off.livres)), JSON.stringify(propositionDepuisLivres(off.livres, { auProgramme: false })));
  assert.equal(chiffrage(off).total_ht, 1_599_341.19);
  assert.equal(off.d.controle_cout!.marge!.actuelle_pct, 22.5);
  assert.doesNotMatch(texte(off.m12a), /au programme/);
});

test('allumé : la maquette est dessinée pour les 744 m² vendus (756 m², +1,7 %), typologies de M06 ; M12a et la marge de M13 suivent', async () => {
  const on = await mission(false, true);
  const p = programmeM07(on);
  assert.deepEqual(p.programme, { nb_logements: 12, typologies: { T2: 3, T3: 6, T4: 3 }, niveaux: 2, nb_lls: null, shab_cible_m2: 744 });
  assert.ok(p.sources.includes('maquette dessinée pour la surface vendue : 744 m² habitables du programme de M06 (3 T2 + 6 T3 + 3 T4) ; l’écart restant est dit sur la maquette'));
  assert.match(texte(on.m07), /surface vendue : 744 m² habitables/);
  assert.equal(chiffrage(on).total_ht, 1_516_306.22);
  assert.match(texte(on.m12a), /756 m² habitables dessinés/);
  const c = on.d.controle_cout!;
  assert.equal(c.marge!.actuelle_pct, 25.9, 'marge 22,5 % → 25,9 % (fixture synthétique)');
});

test('allumé avec COPILOT_BAREME_ALIGNE (BAREME-UNIQUE-3) : bâtiment chiffré 756 m² SHAB / 992 m² SDP, ligne « petit collectif simple », bas de fourchette, l’alerte « dépasse le programme » disparaît, marge 20,9 %', async () => {
  const on = await mission(true, true);
  assert.deepEqual(chiffrage(on).maquette_chiffree, { sdp_approchee_m2: 992, shab_m2: 756, niveaux: 2, coefficient_regional: 1.03, departement: '64', date_valeur: '2026-09', logements: 12, ascenseur: false, sous_sol: false });
  assert.equal(chiffrage(on).total_ht, 1_637_572.39, 'volets roulants par défaut inclus (BAREME-UNIQUE-3, D-BU2-3)');
  const c = on.d.controle_cout!;
  assert.equal(c.verdict, 'bas_de_fourchette', 'ligne « petit collectif simple » de BAREME-UNIQUE-3 (D-BU2-1), aucun chiffre forcé');
  assert.equal(Math.round(c.cout_retenu_eur_m2_sdp), 1767);
  assert.equal(c.marge!.actuelle_pct, 20.9);
  assert.equal(c.marge!.au_central!.marge_sur_ca_pct, 19.6);
  assert.match(on.md, /petit collectif simple/);
  assert.doesNotMatch(on.md, /dépasse le programme du bilan/);
});
