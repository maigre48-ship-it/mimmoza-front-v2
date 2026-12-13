// supabase/functions/copilot-chat/agent/essais-reels-1.test.ts
// ESSAIS-REELS-1 (13/12/2026) — défauts des premiers essais réels en production (Ascain AP0350, Paris 11e BL0012).
// Rejeux SANS MODÈLE ni réseau : synthèse d'Ascain du banc (fixture faisa-variantes-1) ; sorties de marché et réponses
// du cadastre écrites à la main (nombres de TEST, marqués comme tels, aucune donnée de marché réelle).
// Chaque interrupteur ÉTEINT : sortie identique à l'octet ; ALLUMÉ : le défaut constaté ne se reproduit pas.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- lecture libre des sorties dans les assertions */
// deno-lint-ignore-file no-explicit-any
import * as na from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  calculerVariantesSourcees, CHAMP_SOURCES_TOUR, INTERRUPTEUR_CHOIX_SANS_BILAN, INTERRUPTEUR_MIXITE_ECARTEE_DITE, INTERRUPTEUR_PRIX_NEUF_STRICT,
  optionsEssaisReels, prixNeufDansSortie, RAISON_PRIX_HORS_NEUF, sourcesDeLEntree, type SortieDuTour,
} from './variantes-sources.ts';
import { PHRASE_CHOIX_SANS_BILAN, suiteTroisProgrammes } from './variantes-programme.ts';
import { lireChoixVariante, resoudreVarianteRetenue } from './variante-retenue.ts';
import { chercherContourParcelle } from './conception.ts';
import { avecRelance, cadastreRelanceActif, communeEtArrondissement, INTERRUPTEUR_CADASTRE_RELANCE } from '../../_shared/geo/cadastreRelance.ts';

const F = new URL('./__fixtures__/faisa-variantes-1/', import.meta.url);
const ASCAIN = JSON.parse(readFileSync(new URL('urbanisme-64065000AP0350.json', F), 'utf8'));
const synthese: SortieDuTour = { name: 'synthese_urbanisme', output: { status: 'ok', source: 'synthese_urbanisme', data: ASCAIN.synthese } };
const DEMANDE = 'Propose trois programmes possibles et dis-moi lequel tu recommandes.';
// Forme de get_etude_marche (summarizeMarketStudy) : médiane DVF communale TOUS BIENS — valeur de TEST.
const MEDIANE_TOUS_BIENS = 4931;
const etudeMarche: SortieDuTour = { name: 'get_etude_marche', output: { status: 'ok', source: 'market-study', data: {
  marche_dvf: { nb_transactions: 128, prix_m2_median: MEDIANE_TOUS_BIENS, perimetre: 'commune', segments: 'neuf_et_ancien_melanges' },
} } };
// Forme de get_dvf_comparables avec selection_type (MARCHE-TYPE-1) — valeurs de TEST.
const dvfNeuf = (source: string, mediane: number, transactions: number): SortieDuTour => ({ name: 'get_dvf_comparables', output: { status: 'ok', source: 'dvf-comparables', data: {
  selection_type: { typeProjet: 'collectif', statut: 'ok', neuf: { segment: 'neuf', typeDemande: 'Appartement', typeRetenu: 'Appartement', source, transactions, mediane },
    ancien: { segment: 'ancien', typeDemande: 'Appartement', typeRetenu: 'Appartement', source: 'type_projet', transactions: 80, mediane: 3333 } },
} } });
const COUT: SortieDuTour = { name: 'get_couts_construction', output: { status: 'ok', source: 'couts', data: { cout_eur_m2_sdp: 2145 } } };
const ENTREE_ESSAI_1: any = {
  surface_terrain_m2: 1487,
  prix_vente_neuf_eur_m2: { valeur: MEDIANE_TOUS_BIENS, base: 'TTC', source: 'get_etude_marche' },
  cout_travaux_eur_m2_sdp: { valeur: 2145, source: 'get_couts_construction' },
  mixite_sociale: { part_lls_pct: 60, a_partir_de_logements: 4, article: 'UC 2', page: 24 },
};
const TOUS = { choix_sans_bilan: true, prix_neuf_strict: true, mixite_dite: true };
const AUCUN = { choix_sans_bilan: false, prix_neuf_strict: false, mixite_dite: false };
const calc = (entree: any, sorties: SortieDuTour[], essais_reels?: any, textes = [DEMANDE]) =>
  calculerVariantesSourcees(entree, { sorties, textes_utilisateur: textes, ...(essais_reels ? { essais_reels } : {}) }) as any;

Deno.test('ER1 — interrupteurs : lus seulement à la valeur exacte « actif » ; éteints par défaut', () => {
  na.deepEqual(optionsEssaisReels(() => undefined), AUCUN);
  na.deepEqual(optionsEssaisReels((k) => (k === INTERRUPTEUR_PRIX_NEUF_STRICT ? 'oui' : undefined)), AUCUN);
  na.deepEqual(optionsEssaisReels((k) => ({ [INTERRUPTEUR_CHOIX_SANS_BILAN]: 'actif', [INTERRUPTEUR_PRIX_NEUF_STRICT]: 'actif', [INTERRUPTEUR_MIXITE_ECARTEE_DITE]: 'actif' } as any)[k]), TOUS);
  na.equal(cadastreRelanceActif(() => undefined), false);
  na.equal(cadastreRelanceActif((k) => (k === INTERRUPTEUR_CADASTRE_RELANCE ? 'actif' : undefined)), true);
  // Le modèle ne peut pas allumer : le serveur écrase CHAMP_SOURCES_TOUR ; lu sans confiance (seul `true` compte).
  na.deepEqual(sourcesDeLEntree({ [CHAMP_SOURCES_TOUR]: { sorties: [], textes_utilisateur: [], essais_reels: { prix_neuf_strict: 'actif' } } }).essais_reels, AUCUN);
  na.equal(sourcesDeLEntree({ [CHAMP_SOURCES_TOUR]: { sorties: [], textes_utilisateur: [] } }).essais_reels, undefined);
});

Deno.test('ER1 — éteints : sortie IDENTIQUE à l’octet (options absentes ou toutes fausses), rejeu de l’essai 1', () => {
  const avant = calc(ENTREE_ESSAI_1, [synthese, etudeMarche, COUT]);
  const faux = calc(ENTREE_ESSAI_1, [synthese, etudeMarche, COUT], AUCUN);
  na.equal(JSON.stringify(faux), JSON.stringify(avant));
});

Deno.test('ER1 (défaut 3) — rejeu essai 1 : la médiane DVF « tous biens » de get_etude_marche est prise comme prix du NEUF interrupteur éteint, écartée allumé', () => {
  const avant = calc(ENTREE_ESSAI_1, [synthese, etudeMarche, COUT]);
  na.ok(avant.provenance.valeurs.some((v: any) => v.champ === 'prix_vente_neuf_eur_m2' && v.origine === 'lue_outil'), 'constat : médiane tous biens acceptée');
  na.ok(avant.variantes.some((v: any) => v.bilan?.ca_ht_eur > 0), 'constat : CA calculé sur la médiane tous biens');
  const apres = calc(ENTREE_ESSAI_1, [synthese, etudeMarche, COUT], { prix_neuf_strict: true });
  const e = apres.provenance.ecartees.find((x: any) => x.champ === 'prix_vente_neuf_eur_m2');
  na.ok(e && e.raison.startsWith(RAISON_PRIX_HORS_NEUF), 'prix écarté avec sa raison');
  for (const v of apres.variantes) na.equal(v.bilan, null, `${v.code} : aucun bilan sur un prix qui n’est pas celui du neuf`);
  na.ok(apres.contraintes_non_verifiees.some((c: string) => /Prix de vente du neuf : insuffisant/.test(c)));
  na.match(apres.question_validation, /appartements NEUFS lues ne suffisent pas/);
  na.doesNotMatch(apres.question_validation, /\b\d[\d  ]*\s?€/, 'aucun prix proposé par le code dans la question');
});

Deno.test('ER1 (défaut 3) — prix du neuf : accepté depuis selection_type.neuf suffisant ; refusé si insuffisant, autre type, ancien', () => {
  na.equal(prixNeufDansSortie(dvfNeuf('type_projet', 5555, 14).output, 5555), true);
  na.equal(prixNeufDansSortie(dvfNeuf('type_projet_perimetre_elargi', 5555, 12).output, 5555), true);
  na.equal(prixNeufDansSortie(dvfNeuf('insuffisant', 5555, 3).output, 5555), false);
  na.equal(prixNeufDansSortie(dvfNeuf('autre_type', 5555, 20).output, 5555), false);
  na.equal(prixNeufDansSortie(dvfNeuf('type_projet', 5555, 14).output, 3333), false, 'médiane de l’ANCIEN refusée');
  na.equal(prixNeufDansSortie(etudeMarche.output, MEDIANE_TOUS_BIENS), false);
  na.equal(prixNeufDansSortie({ data: { parType: { neuf: { Appartement: { transactions: 4, mediane: 5555 } } } } }, 5555), false, 'moins de 10 ventes');
  na.equal(prixNeufDansSortie({ data: { parType: { neuf: { Maison: { transactions: 40, mediane: 5555 } } } } }, 5555), false, 'maisons neuves');
  const ok = calc({ ...ENTREE_ESSAI_1, prix_vente_neuf_eur_m2: { valeur: 5555, base: 'TTC', source: 'get_dvf_comparables' } }, [synthese, etudeMarche, dvfNeuf('type_projet', 5555, 14), COUT], { prix_neuf_strict: true });
  na.ok(ok.provenance.valeurs.some((v: any) => v.champ === 'prix_vente_neuf_eur_m2' && v.origine === 'lue_outil' && /get_dvf_comparables/.test(v.reference)));
  // Un prix écrit par l'utilisateur reste accepté (déclaré, non vérifié), même s'il figure aussi dans une médiane tous biens.
  const dit = calc(ENTREE_ESSAI_1, [synthese, etudeMarche, COUT], { prix_neuf_strict: true }, [DEMANDE, 'Prix de sortie : 4 931 € TTC le m².']);
  na.ok(dit.provenance.valeurs.some((v: any) => v.champ === 'prix_vente_neuf_eur_m2' && v.origine === 'declaree_utilisateur'));
});

Deno.test('ER1 (défaut 1) — sans variante recommandée, aucune variante ne peut être retenue (éteint) ; allumé, la question l’offre et « je retiens la B » est lu', () => {
  // Prix du neuf écrit par l'utilisateur, aucun prix du terrain : aucune recommandation (charge foncière à la place).
  const textes = [DEMANDE, 'Prix de vente du neuf : 5 500 € TTC le m².'];
  const entree = { ...ENTREE_ESSAI_1, prix_vente_neuf_eur_m2: { valeur: 5500, base: 'TTC', source: 'utilisateur' } };
  const avant = calc(entree, [synthese, COUT], undefined, textes);
  na.equal(avant.recommandation.variante, null);
  na.equal(suiteTroisProgrammes(avant.question_validation), false, 'constat : la question ne permet pas de retenir une variante');
  const sortieAvant = { status: 'ok', data: avant };
  na.equal(resoudreVarianteRetenue(sortieAvant, [{ role: 'assistant', texte: `… ${avant.question_validation}` }, { role: 'user', texte: 'Je retiens la B.' }]), null, 'constat : le choix est perdu');

  const apres = calc(entree, [synthese, COUT], { choix_sans_bilan: true }, textes);
  na.ok(apres.question_validation.startsWith(avant.question_validation.trim()), 'la question de la donnée manquante est gardée, en tête');
  na.ok(apres.question_validation.includes(`${PHRASE_CHOIX_SANS_BILAN} (A, B ou C)`));
  na.equal(suiteTroisProgrammes(apres.question_validation), true);
  const tours = [{ role: 'assistant', texte: `Question de validation de l'outil : ${apres.question_validation}` }, { role: 'user', texte: 'Je retiens la B.' }];
  const v = resoudreVarianteRetenue({ status: 'ok', data: apres }, tours);
  na.ok(v, 'variante retenue');
  na.equal(v!.code, 'B');
  na.equal(v!.programme.nb_logements, apres.variantes.find((x: any) => x.code === 'B').surfaces.logements);
  // Un simple « oui » ne retient RIEN (aucune variante n'était proposée) ; un prix du terrain seul non plus.
  na.equal(lireChoixVariante('oui', apres.question_validation), null);
  na.equal(lireChoixVariante('Le terrain est à 400 000 €.', apres.question_validation), null);
});

Deno.test('ER1 (défaut 4) — mixité écartée : dite « non appliquée, jamais confirmée » allumé ; rien éteint', () => {
  const avant = calc(ENTREE_ESSAI_1, [synthese, etudeMarche, COUT]);
  na.ok(avant.provenance.ecartees.some((e: any) => e.champ === 'mixite_sociale'), 'constat : 60 % (UC 2) non lu → écarté');
  na.ok(!avant.contraintes_non_verifiees.some((c: string) => /jamais comme « confirmée »/.test(c)));
  const apres = calc(ENTREE_ESSAI_1, [synthese, etudeMarche, COUT], { mixite_dite: true });
  const c = apres.contraintes_non_verifiees.find((x: string) => /^Mixité sociale : la part proposée \(60 %\)/.test(x));
  na.ok(c, 'contrainte dite');
  na.match(c, /PAS appliquée/); na.match(c, /jamais comme « confirmée »/); na.match(c, /prix HT au m² payé par le bailleur/);
  na.doesNotMatch(c, /UC 2/, 'aucun article repris d’une valeur non lue');
  for (const v of apres.variantes) na.equal(v.surfaces?.logements_sociaux ?? 0, 0);
  // Écrite par l'utilisateur : appliquée (déclarée, non vérifiée), et le bilan bloque sans prix bailleur (chemin existant).
  const dite = calc(ENTREE_ESSAI_1, [synthese, etudeMarche, COUT], { mixite_dite: true }, [DEMANDE, 'Article UC 2 : 60 % de logements sociaux dès 4 logements.']);
  na.ok(dite.provenance.valeurs.some((v: any) => v.champ === 'mixite_sociale' && v.origine === 'declaree_utilisateur'));
  na.ok(dite.variantes.some((v: any) => (v.surfaces?.logements_sociaux ?? 0) > 0));
});

Deno.test('ER1 (défaut 5) — relance générique : une seule relance après panne, aucune après réponse négative', async () => {
  let n = 0; const attentes: number[] = [];
  const r = await avecRelance(async () => (++n === 1 ? 'panne' : 'ok'), (x) => x === 'panne', { attendre: async (ms) => { attentes.push(ms); } });
  na.equal(r, 'ok'); na.equal(n, 2); na.deepEqual(attentes, [1500]);
  n = 0;
  const r2 = await avecRelance(async () => { n++; return 'panne'; }, (x) => x === 'panne', { attendre: async () => {} });
  na.equal(r2, 'panne'); na.equal(n, 2, '2 essais au total');
  n = 0;
  await avecRelance(async () => { n++; return 'introuvable'; }, (x) => x === 'panne', { attendre: async () => {} });
  na.equal(n, 1);
  na.deepEqual(communeEtArrondissement('75111'), { commune: '75056', code_arr: '111' });
  na.equal(communeEtArrondissement('64065'), null);
});

const POLY = { type: 'Polygon', coordinates: [[[2.3789, 48.859], [2.379, 48.859], [2.379, 48.8591], [2.3789, 48.859]]] };
const reponse = (status: number, corps: unknown) => new Response(JSON.stringify(corps), { status, headers: { 'content-type': 'application/json' } });
/** Faux cadastre : `regle(url)` donne la réponse ; les parcelles voisines répondent vide. */
const fauxFetch = (regle: (u: URL) => Response | 'jette', appels: string[]) => (async (entree: any) => {
  const u = new URL(String(entree));
  if (!u.pathname.endsWith('/cadastre/parcelle') || !u.searchParams.get('numero')) return reponse(200, { features: [] });
  appels.push(u.search);
  const r = regle(u);
  if (r === 'jette') throw new Error('délai dépassé');
  return r;
}) as unknown as typeof fetch;

Deno.test('ER1 (défaut 5) — contour cadastral (surface de la synthèse) : panne → relance allumé ; repli arrondissement ; 404 non relancé', async () => {
  const sansAttente = { attendre: async () => {} };
  // Panne sur la première série (« 0350 » puis « 350 »), réponse ensuite.
  let passage = 0; let appels: string[] = [];
  const panneUneFois = fauxFetch(() => (passage++ < 2 ? reponse(503, {}) : reponse(200, { features: [{ geometry: POLY, properties: { contenance: 1487 } }] })), appels);
  na.equal(await chercherContourParcelle('64065000AP0350', panneUneFois), null, 'éteint : une tentative, échec');
  passage = 0; appels = [];
  const p = await chercherContourParcelle('64065000AP0350', panneUneFois, { relance: true, ...sansAttente });
  na.equal(p?.surface_m2, 1487, 'allumé : relance après la panne');
  // Paris 11e : 0 objet avec le code d'arrondissement, objet avec la commune + code_arr.
  appels = [];
  const paris = fauxFetch((u) => (u.searchParams.get('code_insee') === '75056' && u.searchParams.get('code_arr') === '111' ? reponse(200, { features: [{ geometry: POLY, properties: { contenance: 250 } }] }) : reponse(200, { features: [] })), appels);
  na.equal(await chercherContourParcelle('75111000BL0012', paris), null, 'éteint : pas de repli arrondissement pour le contour');
  na.equal((await chercherContourParcelle('75111000BL0012', paris, { relance: true, ...sansAttente }))?.surface_m2, 250);
  // Réponse négative (404) : jamais relancée.
  appels = [];
  const absent = fauxFetch(() => reponse(404, {}), appels);
  na.equal(await chercherContourParcelle('64065000AP0350', absent, { relance: true, ...sansAttente }), null);
  na.equal(appels.length, 2, '« 0350 » puis « 350 », une seule série');
  // Exception réseau à chaque essai : 2 séries, puis null.
  appels = [];
  const jette = fauxFetch(() => 'jette', appels);
  na.equal(await chercherContourParcelle('64065000AP0350', jette, { relance: true, ...sansAttente }), null);
  na.equal(appels.length, 4);
});
