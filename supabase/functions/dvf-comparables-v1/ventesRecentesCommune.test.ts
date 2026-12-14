// supabase/functions/dvf-comparables-v1/ventesRecentesCommune.test.ts — DVF-COMPARABLES-2
// Bloc « ventes plus récentes de la commune » (base Mimmoza) : code commune, période sans doublon, nettoyage, évolution,
// lecture paginée, synthèse à deux blocs. Jeux FICTIFS uniquement (__fixtures__/base-dvf-fictive.ts).
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test <ce fichier>
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  codeInseeVersDvf, construireVentesRecentes, evolutionLaPlusRecente, fenetresEvolution, lireVentesRecentesCommune,
  moisCivilsCouverts, PAGE_BASE, syntheseDeuxBlocs, type EvolutionUnAn, type LigneBaseDvf, unAnAvant,
} from './ventesRecentesCommune.ts';
import { baseDvfFictive, clientBaseFictif } from './__fixtures__/base-dvf-fictive.ts';

test('codeInseeVersDvf : équivalent de public.dvf_code_insee_vers_dvf (valeurs relues en base le 14/12/2026)', () => {
  const cas: Array<[string, string | null, string | null]> = [
    ['64065', '64', '65'], ['75116', '75', '116'], ['64102', '64', '102'], ['01001', '01', '1'], ['2A004', '2A', '4'],
    ['2b033', '2B', '33'], ['97411', '974', '11'], ['97100', '971', '0'], ['13055', '13', '55'], ['69381', '69', '381'],
    [' 33063 ', '33', '63'], ['75', null, null], ['ABCDE', null, null], ['97911', '97', '911'], ['', null, null],
  ];
  for (const [code, dep, com] of cas) {
    const r = codeInseeVersDvf(code);
    assert.deepEqual(r ? [r.departement, r.commune] : [null, null], [dep, com], code);
  }
  assert.equal(codeInseeVersDvf(null), null);
});

test('fenêtres de l’évolution : la plus récente que la base permet, et dite', () => {
  assert.equal(moisCivilsCouverts('2025-01-01', '2026-06-30'), 18);
  assert.equal(unAnAvant('2026-06-30'), '2025-06-30');
  assert.equal(unAnAvant('2028-02-29'), '2027-02-28');
  assert.deepEqual(fenetresEvolution('2025-01-01', '2026-06-30'), {
    mois: 6, recente: { du: '2026-01-01', au: '2026-06-30' }, precedente: { du: '2025-01-01', au: '2025-06-30' },
  });
  assert.deepEqual(fenetresEvolution('2024-07-01', '2026-06-30'), {
    mois: 12, recente: { du: '2025-07-01', au: '2026-06-30' }, precedente: { du: '2024-07-01', au: '2025-06-30' },
  });
  assert.equal(fenetresEvolution('2025-07-01', '2026-06-30'), null, '12 mois de base : aucune comparaison sur un an');
  assert.equal(fenetresEvolution(null, '2026-06-30'), null);
});

const BASE = { du: '2025-01-01', au: '2026-06-30' };

test('bloc : seules les ventes APRÈS la dernière vente géolocalisée ; doublons fusionnés ; groupée, hors bornes, VEFA sans surface écartées', () => {
  const b = construireVentesRecentes(baseDvfFictive(), { codeInsee: '99101', apres: '2025-12-31', base: BASE });
  assert.equal(b.statut, 'ok');
  assert.deepEqual(b.periode, { du: '2026-01-01', au: '2026-06-30', apres_derniere_vente_geolocalisee: '2025-12-31', derniere_vente: '2026-06-22' });
  assert.equal(b.ancien.Appartement.transactions, 36, '6 mois × 6, lignes répétées fusionnées');
  assert.equal(b.ancien.Appartement.mediane, 4200);
  assert.equal(b.ancien.Maison.transactions, 12);
  assert.equal(b.ancien.Maison.mediane, 3151);
  assert.equal(b.neuf.Appartement.transactions, 1);
  assert.equal(b.neuf.Appartement.mediane, null, 'une VEFA : pas de médiane');
  assert.deepEqual(b.exclusions, { vente_groupee: 1, sans_surface_ou_prix: 1, hors_bornes: 1, aberrant: 0 });
  assert.deepEqual(b.perimetre, { echelle: 'commune', code_insee: '99101', code_departement: '99', code_commune: '101', nom: 'GRANDE-VILLE-FICTIF' });
  assert.equal(b.source.base_a_jour_au, '2026-06-30');
  assert.match(b.phrase, /^Ventes plus récentes de la commune \(GRANDE-VILLE-FICTIF, code INSEE 99101 ; base Mimmoza, DVF DGFiP non géolocalisées, commune entière et non au rayon\), du 01\/01\/2026 au 30\/06\/2026 : ancien — appartements : médiane 4 200 €\/m² sur 36 ventes ; maisons : médiane 3 151 €\/m² sur 12 ventes/);
  assert.match(b.phrase, /postérieures au 31\/12\/2025 \(dernière vente du fichier géolocalisé\)/);
  assert.equal(b.segment_demande, null);
});

test('bloc : aucune vente du jour de la dernière vente géolocalisée (borne stricte) ni avant', () => {
  const lignes: LigneBaseDvf[] = [
    { date_mutation: '2025-12-22', nature_mutation: 'Vente', valeur_fonciere: 200000, type_local: 'Maison', surface_reelle_bati: 80, nombre_pieces_principales: 4, code_postal: '99100', commune: 'X' },
    { date_mutation: '2025-12-23', nature_mutation: 'Vente', valeur_fonciere: 210000, type_local: 'Maison', surface_reelle_bati: 80, nombre_pieces_principales: 4, code_postal: '99100', commune: 'X' },
  ];
  const b = construireVentesRecentes(lignes, { codeInsee: '99101', apres: '2025-12-22', base: BASE });
  assert.equal(b.periode.du, '2025-12-23');
  assert.equal(b.ancien.Maison.transactions, 1);
  assert.equal(b.ancien.Maison.derniere_vente, '2025-12-23');
});

test('segment demandé (type du projet ou filtre) et évolution du même type, période dite', () => {
  const b = construireVentesRecentes(baseDvfFictive(), { codeInsee: '99101', apres: '2025-12-31', base: BASE, typeDemande: 'Maison', choix: 'type_projet' });
  assert.equal(b.segment_demande?.type, 'Maison');
  assert.equal(b.segment_demande?.choix, 'type_projet');
  assert.equal(b.segment_demande?.ancien.transactions, 12);
  assert.match(b.phrase, /ancien — maisons : médiane 3 151 €\/m² sur 12 ventes ; appartements/);
  assert.equal(b.evolution?.type, 'Maison');
  assert.equal(b.evolution?.source, 'base_mimmoza');
  assert.equal(b.evolution?.pct, 5);
  assert.equal(b.evolution?.indicatif, true, '12 ventes par période : indicatif');
  const a = construireVentesRecentes(baseDvfFictive(), { codeInsee: '99101', apres: '2025-12-31', base: BASE });
  assert.equal(a.evolution?.type, 'Appartement', 'type majoritaire');
  assert.equal(a.evolution?.pct, 5);
  assert.equal(a.evolution?.indicatif, false);
  assert.deepEqual([a.evolution?.precedente.n, a.evolution?.recente.n], [36, 36]);
  assert.match(a.evolution!.libelle, /période la plus récente disponible : du 01\/01\/2026 au 30\/06\/2026 comparé au 01\/01\/2025 – 30\/06\/2025 \(6 mois contre les mêmes 6 mois un an plus tôt ; commune entière/);
  assert.match(a.evolution!.libelle, /: \+5 %$/);
});

test('fichier géolocalisé déjà à jour de la base : « déjà couvert », aucun chiffre', () => {
  const b = construireVentesRecentes(baseDvfFictive(), { codeInsee: '99101', apres: '2026-06-30', base: BASE });
  assert.equal(b.statut, 'deja_couvert');
  assert.equal(b.ancien.Appartement.transactions, 0);
  assert.match(b.phrase, /aucune — le fichier géolocalisé va déjà jusqu’à la fin de la base \(30\/06\/2026\)/);
});

test('lecture : deux intervalles (bloc + fenêtre précédente), pagination par 1 000, rien en dehors', async () => {
  const lignes = baseDvfFictive();
  // Commune volumineuse fictive : 2 500 ventes de plus au 1er trimestre 2026 → plusieurs pages.
  for (let i = 0; i < 2500; i++) {
    lignes.push({ date_mutation: `2026-02-${String(1 + (i % 28)).padStart(2, '0')}`, nature_mutation: 'Vente', valeur_fonciere: 200000 + (i * 37) % 50000, type_local: 'Appartement', surface_reelle_bati: 50, nombre_pieces_principales: 2, code_postal: '99100', commune: 'GRANDE-VILLE-FICTIF' });
  }
  const { client, appels } = clientBaseFictif(lignes);
  const b = await lireVentesRecentesCommune(client, { codeInsee: '99101', apres: '2025-12-31' });
  assert.equal(b.statut, 'ok');
  assert.equal(b.ancien.Appartement.transactions + b.exclusions.aberrant, 36 + 2500, 'toutes les pages lues (aberrants comptés à part)');
  assert.ok(b.ancien.Appartement.transactions > 2400);
  const intervalles = [...new Set(appels.map((a) => `${a.du}..${a.au}`))].sort();
  assert.deepEqual(intervalles, ['2025-01-01..2025-06-30', '2026-01-01..2026-06-30']);
  assert.ok(appels.some((a) => a.offset === 2 * PAGE_BASE), 'troisième page lue');
});

test('lecture : début du bloc avant la fenêtre récente (dernière vente géolocalisée au 20/12) → intervalle élargi', async () => {
  const { client, appels } = clientBaseFictif(baseDvfFictive());
  const b = await lireVentesRecentesCommune(client, { codeInsee: '99101', apres: '2025-12-20' });
  assert.ok(appels.some((a) => a.du === '2025-12-21' && a.au === '2026-06-30'));
  assert.equal(b.periode.du, '2025-12-21');
  assert.equal(b.ancien.Appartement.transactions, 36 + 1, 'la vente du 22/12/2025 est postérieure au 20/12');
});

test('lecture : base absente, en panne ou code illisible → « indisponible » qui le dit, jamais de chiffre', async () => {
  const sans = await lireVentesRecentesCommune(null, { codeInsee: '99101', apres: '2025-12-31' });
  assert.equal(sans.statut, 'indisponible');
  assert.match(sans.phrase, /non lues \(base non configurée\)/);
  const panne = await lireVentesRecentesCommune(clientBaseFictif([], { echoue: true }).client, { codeInsee: '99101', apres: '2025-12-31' });
  assert.equal(panne.statut, 'indisponible');
  assert.match(panne.motif ?? '', /délai dépassé/);
  const illisible = await lireVentesRecentesCommune(clientBaseFictif([]).client, { codeInsee: '75', apres: null });
  assert.equal(illisible.statut, 'indisponible');
  assert.equal(panne.ancien.Appartement.mediane, null);
});

const evo = (o: Partial<EvolutionUnAn>): EvolutionUnAn => ({
  source: 'geo_dvf', perimetre: 'p', type: 'Appartement', pct: 1.4, indicatif: false,
  recente: { du: '2025-01-01', au: '2025-12-31', n: 40, mediane: 1 }, precedente: { du: '2024-01-01', au: '2024-12-31', n: 40, mediane: 1 },
  libelle: 'L', motif: null, ...o,
});

test('évolution retenue : la plus récente publiable', () => {
  const geo = evo({});
  const base = evo({ source: 'base_mimmoza', pct: 5, recente: { du: '2026-01-01', au: '2026-06-30', n: 36, mediane: 1 } });
  assert.equal(evolutionLaPlusRecente(geo, base), base);
  assert.equal(evolutionLaPlusRecente(geo, { ...base, pct: null }), geo, 'base non calculée → geo-dvf');
  assert.equal(evolutionLaPlusRecente(null, null), null);
  // Ascain (cas réel du 14/12) : base indicative (11 puis 14 maisons) → geo-dvf fiable retenue ; base seule indicative → base.
  const baseIndicative = { ...base, pct: -15.8, indicatif: true };
  assert.equal(evolutionLaPlusRecente(geo, baseIndicative), geo);
  assert.equal(evolutionLaPlusRecente({ ...geo, pct: null }, baseIndicative), baseIndicative);
  assert.equal(evolutionLaPlusRecente({ ...geo, indicatif: true }, baseIndicative), baseIndicative, 'deux indicatives : la plus récente');
});

test('synthèse : « Données DVF jusqu’au … (publication décalée …) » remplacé ; blocs ajoutés, distincts', () => {
  const avant = 'Ancien — appartements : médiane 11 707 €/m² sur 553 ventes (500 m, 24 mois, ventes du 01/01/2024 au 31/12/2025). Évolution de l’ancien (appartements) sur un an : +4,8 %. Données DVF jusqu’au 31/12/2025 (publication décalée d’environ 12 mois).';
  const b = construireVentesRecentes(baseDvfFictive(), { codeInsee: '99101', apres: '2025-12-31', base: BASE });
  const s = syntheseDeuxBlocs(avant, { geoJusquau: '2025-12-31', evolutionGeo: evo({ pct: 4.8 }), bloc: b, evolutionRetenue: b.evolution });
  assert.doesNotMatch(s, /publication décalée/);
  assert.match(s, /Ventes géolocalisées \(geo-dvf, comparables au rayon\) jusqu’au 31\/12\/2025 \(dernière vente du fichier\)\. Ventes plus récentes de la commune/);
  assert.match(s, /Évolution de l’ancien \(appartements\) sur un an au rayon \(12 mois au 31\/12\/2025 contre les 12 précédents, geo-dvf\) : \+4,8 %/);
  assert.match(s, /Évolution sur un an de l’ancien \(appartements\), période la plus récente disponible/);
  assert.ok(s.startsWith('Ancien — appartements : médiane 11 707 €/m² sur 553 ventes'), 'bloc rayon inchangé en tête');
});

test('évolution : sans type demandé, même type que la référence de l’étude géolocalisée', () => {
  const b = construireVentesRecentes(baseDvfFictive(), { codeInsee: '99101', apres: '2025-12-31', base: BASE, typeReference: 'Maison' });
  assert.equal(b.evolution?.type, 'Maison');
  assert.equal(b.segment_demande, null);
});
