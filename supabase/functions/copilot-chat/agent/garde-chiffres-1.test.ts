// supabase/functions/copilot-chat/agent/garde-chiffres-1.test.ts
// GARDE-CHIFFRES-1 (13/12/2026) — garde de fin de tour des chiffres sans source (COPILOT_GARDE_CHIFFRES) et cache du
// cadastre le temps d'une requête (COPILOT_CADASTRE_CACHE). Les deux ÉTEINTS par défaut.
// Rejeux SANS MODÈLE ni réseau : réponse réelle de l'essai d'Ascain du 13/12 (fixture), sorties d'outils reconstituées
// (synthèse d'Ascain du banc, moteur des trois programmes du dépôt ; marché, coûts et logements sociaux : valeurs de TEST
// reprises du texte de l'essai) ; cadastre servi par les réponses API Carto ENREGISTRÉES du banc (tests/parcours).
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- lecture libre des sorties dans les assertions */
// deno-lint-ignore-file no-explicit-any
import * as na from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  avisChiffresSansSource, chiffresAControler, chiffresSansSource, gardeChiffres, gardeChiffresActif, INTERRUPTEUR_GARDE_CHIFFRES,
  sourcesDuTour, sourcesIllisibles,
} from './garde-chiffres.ts';
import { calculerVariantesSourcees, type SortieDuTour } from './variantes-sources.ts';
import { chercherContourParcelle } from './conception.ts';
import {
  avecCacheCadastre, cadastreCacheActif, compteursCadastre, INTERRUPTEUR_CADASTRE_CACHE, iduNormalise, lectureCadastre,
} from '../../_shared/geo/cadastreCache.ts';

// ── Rejeu de l'essai d'Ascain (13/12) ────────────────────────────────────────
const TEXTE_ASCAIN = readFileSync(new URL('./__fixtures__/garde-chiffres-1/ascain-essai-1.txt', import.meta.url), 'utf8');
const ASCAIN = JSON.parse(readFileSync(new URL('./__fixtures__/faisa-variantes-1/urbanisme-64065000AP0350.json', import.meta.url), 'utf8'));
const DEMANDE = 'Propose trois programmes possibles et dis-moi lequel tu recommandes.';
const synthese: SortieDuTour = { name: 'synthese_urbanisme', output: { status: 'ok', source: 'synthese_urbanisme', data: ASCAIN.synthese } };
// Valeurs de TEST reprises de l'essai (aucune donnée de marché réelle) : médiane DVF tous biens, 128 ventes ; coût ; SRU.
const etude: SortieDuTour = { name: 'get_etude_marche', output: { status: 'ok', source: 'market-study', data: { marche_dvf: { nb_transactions: 128, prix_m2_median: 4931, perimetre: 'commune', segments: 'neuf_et_ancien_melanges' } } } };
const cout: SortieDuTour = { name: 'get_couts_construction', output: { status: 'ok', source: 'couts', data: { cout_eur_m2_sdp: 2145 } } };
const lls: SortieDuTour = { name: 'get_besoin_logements_sociaux', output: { status: 'ok', source: 'besoin-logements-sociaux', data: { taux_lls_pct: 9.59, taux_cible_pct: 25, deficit_logements: 358 } } };
const ENTREE: any = {
  surface_terrain_m2: 1487,
  prix_vente_neuf_eur_m2: { valeur: 4931, base: 'TTC', source: 'get_etude_marche' },
  cout_travaux_eur_m2_sdp: { valeur: 2145, source: 'get_couts_construction' },
  mixite_sociale: { part_lls_pct: 60, a_partir_de_logements: 4, article: 'UC 2', page: 24 },
};
const comparer = { name: 'comparer_trois_programmes', output: { status: 'ok', data: calculerVariantesSourcees(ENTREE, { sorties: [synthese, etude, cout], textes_utilisateur: [DEMANDE] }) } };
const SORTIES = [synthese, etude, cout, lls, comparer];
const MESSAGES = [{ role: 'user', content: DEMANDE }];

Deno.test('GC1 — interrupteurs : lus seulement à la valeur exacte « actif » ; éteints par défaut', () => {
  na.equal(gardeChiffresActif(() => undefined), false);
  na.equal(gardeChiffresActif((k) => (k === INTERRUPTEUR_GARDE_CHIFFRES ? 'oui' : undefined)), false);
  na.equal(gardeChiffresActif((k) => (k === INTERRUPTEUR_GARDE_CHIFFRES ? 'actif' : undefined)), true);
  na.equal(cadastreCacheActif(() => undefined), false);
  na.equal(cadastreCacheActif((k) => (k === INTERRUPTEUR_CADASTRE_CACHE ? 'Actif' : undefined)), false);
  na.equal(cadastreCacheActif((k) => (k === INTERRUPTEUR_CADASTRE_CACHE ? 'actif' : undefined)), true);
});

Deno.test('GC1 — câblage : garde et magasin du cadastre seulement sous leur interrupteur ; texte du modèle seul contrôlé', () => {
  const src = readFileSync(new URL('../index.ts', import.meta.url), 'utf8');
  na.match(src, /if \(gardeChiffresActif\(\)\) \{\n\s+const g = gardeChiffres\(\{ texteModele: texteModeleTour\.join/);
  na.equal((src.match(/texteModeleTour\.push\(/g) ?? []).length, 2, 'les deux points où le texte du modèle entre dans la réponse');
  na.match(src, /avecBudgetTrace\(\(\) => avecCacheCadastre\(\(\) => traiterRequete\(req\)\)\)/);
  // Éteint : aucun magasin → lectureCadastre appelle la lecture telle quelle (vérifié plus bas).
});

Deno.test('GC1 (essai Ascain) — la fourchette « 6 000–7 000 €/m² » est signalée ; les chiffres sourcés du même texte ne le sont pas', () => {
  const reperes = chiffresAControler(TEXTE_ASCAIN).map((c) => c.texte);
  for (const attendu of ['6 000–7 000 €/m² SHAB', '2 318 k€', '3 061 k€', '4 031 k€', '4 931 €/m²', '76 %', '68 %', '9,59 %']) na.ok(reperes.includes(attendu), attendu);
  const g = gardeChiffres({ texteModele: TEXTE_ASCAIN, sortiesOutils: SORTIES.map((s) => ({ output: s.output })), messages: MESSAGES });
  na.deepEqual(g.sansSource, ['6 000–7 000 €/m² SHAB']);
  na.equal(g.avis, '\n\n_[Contrôle Mimmoza : le chiffre « 6 000–7 000 €/m² SHAB » n\'a pas de source dans cette réponse : ne pas le retenir sans vérification.]_');
  na.equal(g.abstention, false);
  // Sans la sortie de comparer_trois_programmes, le CA « 2 318 k€ » n'a plus de source (contrôle de la contre-épreuve).
  const sansComparer = gardeChiffres({ texteModele: TEXTE_ASCAIN, sortiesOutils: [synthese, etude, cout, lls].map((s) => ({ output: s.output })), messages: MESSAGES });
  na.ok(sansComparer.sansSource.includes('2 318 k€'));
});

Deno.test('GC1 — formats et arrondis français : k€, M€, fraction, espace insécable, arrondi écrit', () => {
  const src = [JSON.stringify({ ca_ht_eur: 2317620, part: 0.0959, prix: 4931.27, cout: 3320485, surface: 1012.4 })];
  for (const t of ['CA 2 318 k€.', 'Taux 9,59 %.', 'Médiane 4 931 €/m².', 'Coût 3,32 M€ HT.', 'Environ 5 000 €/m².', 'environ 1 012 m²']) {
    na.deepEqual(chiffresSansSource(t, src).map((c) => c.texte), [], t);
  }
  for (const t of ['Prix 6 500 €/m².', 'CA 2 500 k€.', 'Taux 12 %.', 'environ 2 000 m²', 'souvent 40 logements', 'entre 5 et 7 %']) {
    na.equal(chiffresSansSource(t, src).length, 1, t);
  }
});

Deno.test('GC1 — hors champ : dates, années, articles, pages, parcelles, INSEE, listes, nombres sans unité, 0, 100 %, taux légaux', () => {
  const texte = [
    '1. Le 13/12/2026, en 2024–2025, article UC 7 p. 27, parcelle 64065000AP0350 (INSEE 64065), zone UC 2.',
    '2. R+1, 7 m à l’égout, 2 niveaux, 22 places, 11 logements, 3 servitudes, séisme zone 3.',
    'Charge foncière 0 € ; 100 % du plafond ; TVA à 20 % (5,5 % en social) ; frais de notaire 7-8 % ; objectif SRU de 25 %.',
    'Coordonnées POINT(43.302755%205.39919).',
  ].join('\n');
  na.deepEqual(chiffresAControler(texte).map((c) => c.texte), []);
  // Deux unités différentes ne forment pas une fourchette.
  na.deepEqual(chiffresAControler('environ 3 776 € à 30 % de TMI').map((c) => c.texte), ['3 776 €', '30 %']);
});

Deno.test('GC1 — sources : messages de l’utilisateur et résultats d’outils, jamais le texte ni la réflexion du modèle', () => {
  const messages = [
    { role: 'user', content: [{ type: 'text', text: 'Mon budget : 450 000 €.' }] },
    { role: 'assistant', content: [{ type: 'text', text: 'Souvent 6 500 €/m² ici.' }, { type: 'thinking', thinking: '7 200 €/m²' }, { type: 'tool_use', id: 't', name: 'x', input: { prix: 8100 } }] },
    { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't', content: '{"mediane": 3 990}' }] },
    { role: 'assistant', content: [{ type: 'text', text: 'Selon la source', citations: [{ cited_text: 'prix moyen 5 120 €/m²' }] }] },
  ];
  const s = sourcesDuTour({ sortiesOutils: [], messages });
  const r = (t: string) => chiffresSansSource(t, s).map((c) => c.texte);
  na.deepEqual(r('Budget 450 000 €, médiane 3 990 €/m², prix cité 5 120 €/m².'), []);
  na.deepEqual(r('Souvent 6 500 €/m², 7 200 €/m², 8 100 €.'), ['6 500 €/m²', '7 200 €/m²', '8 100 €']);
  // Le rappel des données déjà obtenues et le contexte de la page font foi.
  na.deepEqual(chiffresSansSource('Loyer 14,2 €/m², prix 3 100 €/m².', sourcesDuTour({ sortiesOutils: [], messages: [], rappel: 'loyer_m2: 14.2', contexte: { predictive_snapshot: { prix_m2: 3100 } } })), []);
  // Pièce jointe illisible pour la garde (PDF, image) : abstention, aucune note.
  const pdf = [{ role: 'user', content: [{ type: 'document', source: { type: 'base64', data: 'JVBERi0' } }, { type: 'text', text: 'Analyse ce devis.' }] }];
  na.equal(sourcesIllisibles(pdf), true);
  const g = gardeChiffres({ texteModele: 'Le devis fait 48 000 € HT.', sortiesOutils: [], messages: pdf });
  na.deepEqual([g.avis, g.abstention], ['', true]);
});

Deno.test('GC1 — note : sobre, trois chiffres cités au plus, jamais de réécriture', () => {
  const c = chiffresSansSource('A 6 100 €/m², B 6 200 €/m², C 6 300 €/m², D 6 400 €/m².', ['rien']);
  const avis = avisChiffresSansSource(c);
  na.equal(avis, '\n\n_[Contrôle Mimmoza : les chiffres « 6 100 €/m² », « 6 200 €/m² » et « 6 300 €/m² » (et 1 autre) n\'ont pas de source dans cette réponse : ne pas les retenir sans vérification.]_');
  na.equal(avisChiffresSansSource([]), '');
  const g = gardeChiffres({ texteModele: 'Aucun chiffre ici.', sortiesOutils: [], messages: [] });
  na.deepEqual(g, { avis: '', sansSource: [], abstention: false });
});

// ── Cache du cadastre ────────────────────────────────────────────────────────
const ok = (n: number) => ({ lat: n, lon: n, echec: null as null | string });
const reussi = (r: { echec: unknown }) => r.echec === null;

Deno.test('GC1 cache — éteint : aucun magasin, chaque lecture part (comportement d’avant)', async () => {
  let n = 0;
  const lire = async () => ok(++n);
  const r = await avecCacheCadastre(async () => [await lectureCadastre('centroide', '64065000AP0350', lire, reussi), await lectureCadastre('centroide', '64065000AP0350', lire, reussi), compteursCadastre()], { actif: false });
  na.deepEqual(r, [ok(1), ok(2), null]);
  na.equal(await lectureCadastre('centroide', 'X', lire, reussi).then((x) => x.lat), 3, 'hors requête : lecture directe');
});

Deno.test('GC1 cache — allumé : réussite gardée par IDU normalisé, copie rendue, échec jamais gardé, requêtes isolées', async () => {
  na.equal(iduNormalise(' 64065 000 ap 0350 '), '64065000AP0350');
  let n = 0;
  const lire = async () => ok(++n);
  await avecCacheCadastre(async () => {
    const a = await lectureCadastre('centroide', '64065000AP0350', lire, reussi);
    const b = await lectureCadastre('centroide', '64065 000 ap0350', lire, reussi);
    na.deepEqual([a, b, n], [ok(1), ok(1), 1]);
    b.lat = 99; // une retouche par un outil n'atteint pas les autres
    na.equal((await lectureCadastre('centroide', '64065000AP0350', lire, reussi)).lat, 1);
    await lectureCadastre('contour', '64065000AP0350', lire, reussi);       // autre espace : autre lecture
    na.deepEqual(compteursCadastre(), { lectures: 2, economisees: 2 });
  }, { actif: true });
  // Échec (panne puis réussite) : jamais rendu comme une réponse.
  let essais = 0;
  const panneUneFois = async () => (++essais === 1 ? { lat: null, lon: null, echec: 'reseau' } : ok(7));
  await avecCacheCadastre(async () => {
    na.equal((await lectureCadastre('centroide', '75111000BL0012', panneUneFois, reussi)).echec, 'reseau');
    na.deepEqual(await lectureCadastre('centroide', '75111000BL0012', panneUneFois, reussi), ok(7));
    na.deepEqual(await lectureCadastre('centroide', '75111000BL0012', panneUneFois, reussi), ok(7));
    na.equal(essais, 2);
  }, { actif: true });
  // Deux requêtes simultanées (deux utilisateurs) : rien de partagé.
  let m = 0;
  const lent = async () => { const v = ++m; await new Promise((r) => setTimeout(r, 5)); return ok(v); };
  const [u1, u2] = await Promise.all([1, 2].map(() => avecCacheCadastre(async () => [await lectureCadastre('centroide', 'P', lent, reussi), await lectureCadastre('centroide', 'P', lent, reussi)], { actif: true })));
  na.equal(m, 2, 'une lecture par requête');
  na.notEqual(u1[0].lat, u2[0].lat);
  // Lectures simultanées dans une requête : une seule en vol ; si elle échoue, chaque appelant relit lui-même.
  let k = 0;
  const echoueLent = async () => { k++; await new Promise((r) => setTimeout(r, 5)); return k === 1 ? { lat: null, lon: null, echec: 'reseau' } : ok(k); };
  await avecCacheCadastre(async () => {
    const rs = await Promise.all([1, 2, 3].map(() => lectureCadastre('centroide', 'Q', echoueLent, reussi)));
    na.equal(rs[0].echec, 'reseau');
    na.ok(rs.slice(1).every((r) => r.echec === null), 'les appelants en attente ont relu');
  }, { actif: true });
});

// Réponses API Carto ENREGISTRÉES (banc des parcours) ; parcelles voisines : UNE voisine FICTIVE (double, carré de test).
const REPONSES = JSON.parse(readFileSync(new URL('../../../../tests/parcours/fixtures/cadastre-api/reponses.json', import.meta.url), 'utf8')).reponses;
const appels: string[] = [];
const cleUrl = (u: string) => { const x = new URL(u); return `${x.origin}${x.pathname}?${['code_insee', 'section', 'numero', 'code_arr', 'com_abs'].filter((k) => x.searchParams.has(k)).map((k) => `${k}=${x.searchParams.get(k)}`).join('&')}`; };
const fauxFetch = (async (u: unknown) => {
  const url = String(u instanceof Request ? u.url : u);
  appels.push(url);
  const enregistree = url.includes('/api/cadastre/parcelle') && new URL(url).searchParams.has('section') ? REPONSES[cleUrl(url)] : null;
  const voisineFictive = { type: 'Feature', properties: { idu: 'FICTIF' }, geometry: { type: 'Polygon', coordinates: [[[-1.6251, 43.3463], [-1.6249, 43.3463], [-1.6249, 43.3465], [-1.6251, 43.3465], [-1.6251, 43.3463]]] } };
  const corps = enregistree?.corps ?? { type: 'FeatureCollection', features: url.includes('geom=') ? [voisineFictive] : [] };
  return new Response(JSON.stringify(corps), { status: 200 });
}) as typeof fetch;

Deno.test('GC1 cache — contour : gardé seulement complet (voisines obtenues), sortie identique allumé / éteint', async () => {
  const lire = () => chercherContourParcelle('64065000AP0350', fauxFetch);
  appels.length = 0;
  const eteint = await avecCacheCadastre(async () => [await lire(), await lire()], { actif: false });
  const nEteint = appels.length;
  appels.length = 0;
  const allume = await avecCacheCadastre(async () => [await lire(), await lire()], { actif: true });
  na.equal(JSON.stringify(allume), JSON.stringify(eteint));
  na.equal(eteint[0]?.voisines?.statut, 'disponibles');
  na.deepEqual([nEteint, appels.length], [4, 2], 'contour + voisines lus une fois au lieu de deux');
  // Voisines indisponibles (refus du service) : le contour n'est pas gardé, la lecture suivante repart.
  const refusVoisines = (async (u: unknown) => (String(u).includes('geom=') ? new Response('{}', { status: 503 }) : fauxFetch(u as string))) as typeof fetch;
  let n = 0;
  const compte = (async (u: unknown) => { n++; return refusVoisines(u); }) as typeof fetch;
  await avecCacheCadastre(async () => { await chercherContourParcelle('64065000AP0350', compte); await chercherContourParcelle('64065000AP0350', compte); }, { actif: true });
  na.equal(n, 4);
});
