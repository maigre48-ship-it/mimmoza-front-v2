// supabase/functions/copilot-chat/agent/chiffrage-controle-m13.test.ts
// CHIFFRAGE-CONTROLE-1 — contrôle du coût des travaux de M13 (interrupteur COPILOT_CHIFFRAGE_CONTROLE, éteint par défaut).
// Terrain et sorties d'outils FICTIFS (même jeu que mission-coherence-1.test.ts), moteur de bilan réel, aucun réseau.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test <ce fichier>
import assert from 'node:assert/strict';
import test from 'node:test';
import type { BlocSyntheseFinanciere } from '../../_shared/conversation/blocs.ts';
import type { CodeModule } from '../../_shared/billing/catalogue.ts';
import type { ContexteExecution, ResultatModule } from '../../_shared/mission-carte/execution.ts';
import type { ControleCoutTravaux } from '../../_shared/finance/controleCoutTravaux.ts';
import { executeursReels, type AppelerOutil, type SortieOutilChat } from './mission-carte-reels.ts';
import { avecCoutBaremeM13 } from './mission-coherence-1.ts';
import { chiffrageControleM13Actif, zoneDeLaSource } from './chiffrage-controle-m13.ts';

const livres = (niveaux = 2): Map<CodeModule, ResultatModule> => new Map<CodeModule, ResultatModule>([
  ['M01', { blocs: [], artefacts: [], donnees: { idu: '64065000AI0002', lat: 43.348, lng: -1.621, code_insee: '64065', contenance_m2: 2349, commune: 'Ascain', adresse: 'Ascain' } }],
  ['M03', { blocs: [], artefacts: [], donnees: { niveaux } }],
  ['M06', { blocs: [], artefacts: [], donnees: { sdp_m2: 1774, logements: 24, niveaux } }],
]);
const ctx = (l: Map<CodeModule, ResultatModule>, prealable: Record<string, unknown>): ContexteExecution => ({
  ligne: { code: 'M13' } as never, livres: l, montrerPartiel: async () => undefined, prealable,
});
const PRIX = { prix: { prixEurM2: 5200, base: 'HT', provenance: 'utilisateur', source: 'prix de vente HT au m² SHAB saisi par l’utilisateur (logements neufs)', ventes: null, perimetre: 'saisie' } };
const sortieBareme = (cout: number): SortieOutilChat => ({
  status: 'ok', source: 'couts-construction-v1',
  data: { summary: 'TEST', source: 'barème', stats: { typologie: 'collectif_r2', gamme: 'standard', cout_m2_sdp_ht: cout, calcul: { zone_abc: 'B1', coefficient_indexation: 1.04, indice: 'BT01' } } },
});
const aucunOutil: AppelerOutil = async (nom) => ({ status: 'error', message: `outil inattendu ${nom}` });
const m13 = (controle: boolean, coherence = false) => executeursReels({ appeler: aucunOutil, adresse: null, coherence, urbaMixite: false, m13Chiffrage: false, chiffrageControle: controle, lire: () => undefined }).M13!;
const bilan = (r: ResultatModule) => r.blocs.find((b) => b.type === 'synthese_financiere') as BlocSyntheseFinanciere;
const md = (r: ResultatModule) => (r.blocs.find((b) => b.type === 'texte') as { markdown: string }).markdown;
const donnees = (r: ResultatModule) => r.donnees as Record<string, unknown> & { controle_cout?: ControleCoutTravaux; charge_fonciere_admissible_eur: number; charge_fonciere_au_centre_fourchette_eur?: number };

test('interrupteur : éteint par défaut ; « actif » seulement', () => {
  assert.equal(chiffrageControleM13Actif(() => undefined), false);
  assert.equal(chiffrageControleM13Actif((k) => (k === 'COPILOT_CHIFFRAGE_CONTROLE' ? '1' : undefined)), false);
  assert.equal(chiffrageControleM13Actif((k) => (k === 'COPILOT_CHIFFRAGE_CONTROLE' ? 'actif' : undefined)), true);
});

test('zone ABC lue dans la source du coût au barème', () => {
  assert.equal(zoneDeLaSource('barème Mimmoza (get_couts_construction) : collectif R+2, gamme standard, zone B1, indexé BT01'), 'B1');
  assert.equal(zoneDeLaSource('… zone A bis, …'), 'Abis');
  assert.equal(zoneDeLaSource('zone ABC non appliquée'), null);
  assert.equal(zoneDeLaSource(null), null);
});

test('éteint : M13 STRICTEMENT identique à avant (blocs, avertissements, données)', async () => {
  const avant = await executeursReels({ appeler: aucunOutil, adresse: null, coherence: false, urbaMixite: false, m13Chiffrage: false, lire: () => undefined }).M13!(ctx(livres(), PRIX));
  assert.deepEqual(await m13(false)(ctx(livres(), PRIX)), avant);
});

test('allumé, défaut 1 850 €/m² (R+1, zone non connue) : verdict dit, tableau et ventilation, charge foncière au centre plus basse ; montants inchangés', async () => {
  const off = await m13(false)(ctx(livres(), PRIX));
  const on = await m13(true)(ctx(livres(), PRIX));
  const c = donnees(on).controle_cout!;
  assert.equal(c.cout_retenu_eur_m2_sdp, 1850);
  assert.equal(c.verdict, 'bas_de_fourchette', 'zone non connue : fourchette élargie, centre B2 1 950 €');
  assert.ok(bilan(on).avertissements!.some((a) => /^Coût des travaux dans le BAS de la fourchette de référence Mimmoza : 1 850 €\/m² SDP retenu/.test(a)));
  assert.match(md(on), /### Contrôle du coût des travaux/);
  assert.match(md(on), /\| Gros œuvre \(fondations, structure, maçonnerie\) \|/);
  assert.ok(donnees(on).charge_fonciere_au_centre_fourchette_eur! < donnees(on).charge_fonciere_admissible_eur);
  // Aucun montant affiché ne change.
  assert.deepEqual([bilan(on).ca, bilan(on).prixRevient, bilan(on).marge, bilan(on).tauxMarge], [bilan(off).ca, bilan(off).prixRevient, bilan(off).marge, bilan(off).tauxMarge]);
  assert.equal(donnees(on).charge_fonciere_admissible_eur, donnees(off).charge_fonciere_admissible_eur);
  assert.equal(bilan(on).avertissements!.at(-1), bilan(off).avertissements!.at(-1), 'mention « à valider par un professionnel » toujours en dernier');
  assert.ok(bilan(on).avertissements!.length <= 10);
});

test('allumé avec le barème (cohérence) : zone B1 lue dans la source ; coût sous le bas → ATTENTION en avertissement', async () => {
  const cb = (await avecCoutBaremeM13(async () => PRIX, async () => sortieBareme(1700))(ctx(livres(), {}) as never))!;
  const on = await m13(true, true)(ctx(livres(), cb));
  const c = donnees(on).controle_cout!;
  assert.equal(c.reference.zone, 'B1');
  assert.equal(c.verdict, 'sous_fourchette');
  assert.ok(bilan(on).avertissements!.some((a) => /^ATTENTION — coût des travaux SOUS la fourchette de référence Mimmoza : 1 700 €\/m² SDP retenu, fourchette 1 925 – 2 420 €\/m² \(centre 2 145\)/.test(a)));
  assert.ok(bilan(on).avertissements!.length <= 10);
});
