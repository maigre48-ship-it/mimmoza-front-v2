// supabase/functions/copilot-chat/agent/mixite-suite-1.test.ts
// MIXITE-SUITE-1 (13/12/2026) — suite de MIXITE-LLS-1, même interrupteur COPILOT_URBA_MIXITE (ÉTEINT par défaut) :
//   1. M13 : prix payé par le bailleur DEMANDÉ dans la reprise de mission (question unique, unité exigée, TTC refusé) ;
//   2. seuil en m² de SDP comparé à la SDP (variantes, bilan, M13) ; cas de la réhabilitation d'Ascain lu, appliqué
//      seulement si l'utilisateur dit « réhabilitation » ;
//   3. bilan du chat : règle lue dans la synthèse d'un tour PRÉCÉDENT, dite comme telle.
// Texte RÉEL : Ascain UC 2 (`_data/ascain-uc-articles.json`). Cas FICTIFS nommés (seuil de 800 m² de SDP, terrain de la
// mission). Prix, foncier et coûts : nombres de TEST. Aucun réseau, aucun modèle, aucune base réelle.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- lecture libre des sorties dans les assertions */
// deno-lint-ignore-file no-explicit-any
import * as na from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { calculerVariantesSourcees, type SortieDuTour } from './variantes-sources.ts';
import { bilanAvecMixite, derniereSyntheseUrbanisme, mixiteLueDuTour } from './mixite-bilan.ts';
import { calculerCapacite } from './capacite.ts';
import { calculateChatBilan } from '../../_shared/finance/chatBilan.ts';
import { extraireRegles } from '../../_shared/urbanisme/regles.ts';
import { pagesAscainUC } from '../../_shared/urbanisme/fixtures/jeux.ts';
import { executeursReels, prealableMixiteM13, prealablesReels, CHAMP_PRIX_BAILLEUR as CHAMP_REELS } from './mission-carte-reels.ts';
import {
  CHAMP_PRIX_BAILLEUR, QUESTION_PRIX_BAILLEUR, consigneRepriseMission, lirePrixBailleur, prixBailleurDesSaisies, repriseDuTour, valeurDuChamp,
} from './mission-carte-saisie.ts';
import { logementsRehabilitation, projetDitRehabilitation, seuilSdpAtteint } from './mixite-suite.ts';
import type { CodeModule } from '../../_shared/billing/catalogue.ts';
import { CLE_ARRET_DEPENDANTS_BAILLEUR, SaisieRequise, type ContexteExecution, type ResultatModule } from '../../_shared/mission-carte/execution.ts';

const F = new URL('./__fixtures__/faisa-variantes-1/', import.meta.url);
const ASCAIN = JSON.parse(readFileSync(new URL('urbanisme-64065000AP0350.json', F), 'utf8'));
const DOC = { libelle: 'PLU Ascain', url: ASCAIN.synthese.document?.url_reglement ?? null };
const MIXITE_UC2 = extraireRegles({ pages: pagesAscainUC(), zone: 'UC', document: DOC, lectureMixite: true }).mixite!;
// FICTIF (rédigé pour le test) : seuil en m² de surface de plancher.
const MIXITE_SDP = extraireRegles({ pages: [{ page: 18, texte: 'ARTICLE UD 2\nToute opération de plus de 800 m² de surface de plancher affecte au moins 30 % de la surface de plancher à des logements locatifs sociaux.' }], zone: 'UD', document: DOC, lectureMixite: true }).mixite!;
const syn = (data: any): SortieDuTour => ({ name: 'synthese_urbanisme', output: { status: 'ok', source: 'synthese_urbanisme', data } });
const SYN_LUE = syn({ ...ASCAIN.synthese, mixite: MIXITE_UC2 });
const SYN_SDP = syn({ ...ASCAIN.synthese, mixite: MIXITE_SDP });
const MARCHE: SortieDuTour = { name: 'get_etude_marche', output: { status: 'ok', source: 'market-study', data: { marche_dvf: { nb_transactions: 128, prix_m2_median: 4931 } } } }; // valeur de TEST
const COUT: SortieDuTour = { name: 'get_couts_construction', output: { status: 'ok', source: 'couts', data: { cout_eur_m2_sdp: 2145 } } }; // valeur de TEST
const ENTREE: any = {
  surface_terrain_m2: 1487,
  prix_vente_neuf_eur_m2: { valeur: 4931, base: 'TTC', source: 'get_etude_marche' },
  cout_travaux_eur_m2_sdp: { valeur: 2145, source: 'get_couts_construction' },
  foncier_eur: { valeur: 300000, source: 'utilisateur' },
};
const DEMANDE = 'Propose trois programmes possibles et dis-moi lequel tu recommandes.';
const TERRAIN = 'Le terrain est à 300 000 €.';
const calc = (sorties: SortieDuTour[], textes = [DEMANDE, TERRAIN], mixite = true) =>
  calculerVariantesSourcees(ENTREE, { sorties, textes_utilisateur: textes, ...(mixite ? { mixite_lls: true } : {}) }) as any;
const BILAN: any = { sdp_m2: 1200, prix_vente_m2_eur: 5200, foncier_eur: 350000, cout_travaux_eur_m2_sdp: 2100 }; // valeurs de TEST
const sources = (sorties: SortieDuTour[], textes: string[] = ['Fais le bilan.']) => ({ sorties, textes_utilisateur: textes });
const moteur = (i: any) => calculateChatBilan(i, null, {}) as any;

// ── 2. Extraction : cas de la réhabilitation (texte RÉEL) ──
Deno.test('MS-E1 — Ascain UC 2 (RÉEL) : cas de la réhabilitation lu (1 LLS par tranche de 3 logements ou 200 m² de SDP), article et page', () => {
  const r = MIXITE_UC2.rehabilitation!;
  na.deepEqual({ n: r.logements_sociaux, l: r.par_tranche_logements, s: r.par_tranche_sdp_m2 }, { n: 1, l: 3, s: 200 });
  na.equal(r.citation.article, 'Article UC 2'); na.equal(r.citation.page, 27);
  na.match(r.citation.extrait, /^Dans le cadre de la réhabilitation ou transformation d'un bâtiment existant/);
  na.equal(MIXITE_SDP.rehabilitation, undefined, 'texte sans réhabilitation : champ absent');
  na.equal(MIXITE_UC2.part_pct, 60, 'la part générale reste lue');
});

Deno.test('MS-E2 — « réhabilitation » DITE par l’utilisateur seulement (négation exclue) ; tranches : le plus exigeant ; SDP inconnue dite', () => {
  na.equal(projetDitRehabilitation(['C’est une réhabilitation d’un immeuble ancien.']), true);
  na.equal(projetDitRehabilitation(['Transformation d’un bâtiment existant en 6 logements.']), true);
  na.equal(projetDitRehabilitation(['Ce n’est pas une réhabilitation, c’est du neuf.']), false);
  na.equal(projetDitRehabilitation(['Fais le bilan.']), false);
  const t = { logements_sociaux: 1, par_tranche_logements: 3, par_tranche_sdp_m2: 200, reference: 'Article UC 2, p. 27', texte: 'x' };
  na.equal(logementsRehabilitation(t, 16, 1200).exiges, 6, '16 ÷ 3 → 5 ; 1 200 ÷ 200 → 6 : 6');
  na.equal(logementsRehabilitation(t, 7, 500).exiges, 2);
  const sansSdp = logementsRehabilitation(t, 7, null);
  na.equal(sansSdp.exiges, 2); na.match(sansSdp.calcul, /SDP non connue/);
  na.equal(seuilSdpAtteint({ valeur_m2: 800, comparaison: 'plus_de', texte: null }, 800), false);
  na.equal(seuilSdpAtteint({ valeur_m2: 800, comparaison: 'a_partir_de', texte: null }, 800), true);
  na.equal(seuilSdpAtteint({ valeur_m2: 800, comparaison: 'plus_de', texte: null }, null), null);
});

// ── 2. Variantes (comparer_trois_programmes) ──
Deno.test('MS-V1 — seuil en m² de SDP (FICTIF « plus de 800 m² ») comparé à la SDP de CHAQUE variante ; tracé « lu au règlement »', () => {
  const r = calc([SYN_SDP, MARCHE, COUT]);
  na.ok(r.provenance.valeurs.some((x: any) => x.champ === 'mixite_sociale' && x.origine === 'lue_reglement'));
  na.ok(r.provenance.valeurs.some((x: any) => x.champ === 'mixite_sociale.a_partir_de_sdp_m2'));
  const dispo = r.variantes.filter((v: any) => v.disponible);
  na.ok(dispo.length > 0);
  for (const v of dispo) na.equal(v.surfaces.logements_sociaux, v.surfaces.sdp_m2 > 800 ? Math.ceil(v.surfaces.logements * 0.3 - 1e-9) : 0, `${v.code} (${v.surfaces.sdp_m2} m²)`);
  na.ok(r.contraintes_non_verifiees.some((c: string) => /au-delà de 800 m² de SDP \(seuil comparé à la SDP de chaque variante\)/.test(c)));
  // Éteint : comportement d'avant (seuil en m² non comparé, part écartée).
  const off = calc([SYN_SDP, MARCHE, COUT], [DEMANDE, TERRAIN], false);
  for (const v of off.variantes) na.equal(v.surfaces?.logements_sociaux ?? 0, 0);
});

Deno.test('MS-V2 — Ascain : réhabilitation NON dite → 60 % appliqué, cas signalé ; DITE → tranches appliquées, part générale écartée', () => {
  const neuf = calc([SYN_LUE, MARCHE, COUT]);
  na.ok(neuf.contraintes_non_verifiees.some((c: string) => /cas de la réhabilitation lu \(Article UC 2, p\. 27 : « 1 logement social par tranche minimale de réhabilitation de 3 logements ou 200 m² de surface de plancher »\) — non appliqué/.test(c)));
  for (const v of neuf.variantes.filter((x: any) => x.disponible)) na.equal(v.surfaces.logements_sociaux, v.surfaces.logements < 4 ? 0 : Math.ceil(v.surfaces.logements * 0.6 - 1e-9));
  const rehab = calc([SYN_LUE, MARCHE, COUT], [DEMANDE, TERRAIN, 'Le projet est une réhabilitation du bâtiment existant.']);
  na.ok(rehab.provenance.valeurs.some((x: any) => x.champ === 'mixite_sociale.rehabilitation' && x.origine === 'lue_reglement'));
  for (const v of rehab.variantes.filter((x: any) => x.disponible)) {
    na.equal(v.surfaces.logements_sociaux, Math.max(Math.floor(v.surfaces.logements / 3), Math.floor(v.surfaces.sdp_m2 / 200)), `${v.code}`);
  }
  na.ok(rehab.contraintes_non_verifiees.some((c: string) => /cas de la réhabilitation LU au règlement \(Article UC 2, p\. 27\).*appliqué parce que vous dites que le projet est une réhabilitation/.test(c)));
});

Deno.test('MS-C1 — calculer_capacite : seuil en m², SDP du programme inconnue → exigés non calculés (à vérifier), jamais 0 en silence', () => {
  const regle: any = { part_lls_pct: 30, a_partir_de_sdp: { valeur_m2: 800, comparaison: 'plus_de', texte: 'plus de 800 m²' } };
  const c = calculerCapacite({ surface_terrain_m2: 1000, mixite_sociale: regle, programmes: [{ nom: 'P', nb_logements: 10 }, { nom: 'Q', nb_logements: 10, sdp_m2: 700 }, { nom: 'R', nb_logements: 10, sdp_m2: 900 }] } as any);
  na.deepEqual(c.programmes.map((p) => p.logements_sociaux_exiges), [null, 0, 3]);
  // Sans les clés MIXITE-SUITE-1 : calcul d'avant.
  na.equal(calculerCapacite({ surface_terrain_m2: 1000, mixite_sociale: { part_lls_pct: 30 }, programmes: [{ nom: 'P', nb_logements: 10, sdp_m2: 700 }] } as any).programmes[0].logements_sociaux_exiges, 3);
});

// ── 2 et 3. Bilan du chat ──
Deno.test('MS-B1 — bilan : seuil en m² de SDP (atteint / non atteint) ; réhabilitation dite → tranches', async () => {
  na.equal(mixiteLueDuTour(sources([SYN_SDP]))?.seuil_sdp?.valeur_m2, 800);
  const at: any = await bilanAvecMixite({ ...BILAN, nombre_logements: 16 }, sources([SYN_SDP]), moteur);
  na.equal(at.data.programme.logements_lls, 5, '16 × 30 % = 4,8 → 5');
  na.match(at.data.mixite_sociale.texte, /^Mixité sociale LUE au règlement \(Article UD 2, p\. 18\) : 30 % au-delà de 800 m² de SDP.*SDP du bilan 1200 m² : seuil atteint/);
  const non: any = await bilanAvecMixite({ ...BILAN, sdp_m2: 700, nombre_logements: 9, part_lls_pct: 30 }, sources([SYN_SDP]), moteur);
  na.equal(non.data.programme.logements_lls ?? 0, 0);
  na.match(non.data.mixite_sociale.texte, /seuil non atteint → 0 logement/);
  const rh: any = await bilanAvecMixite({ ...BILAN, nombre_logements: 16, part_lls_pct: 60 }, sources([SYN_LUE], ['C’est une réhabilitation.', 'Le bailleur social paie 2 100 € HT/m².']), moteur);
  na.equal(rh.data.programme.logements_lls, 6);
  na.match(rh.data.mixite_sociale.texte, /cas de la réhabilitation LU au règlement \(Article UC 2, p\. 27\).*appliqué parce que vous dites/);
  na.match(rh.data.mixite_sociale.texte, /\[H\] le plus exigeant/);
  const signale: any = await bilanAvecMixite({ ...BILAN, nombre_logements: 16 }, sources([SYN_LUE]), moteur);
  na.equal(signale.data.programme.logements_lls, 10);
  na.match(signale.data.mixite_sociale.texte, /cas de la réhabilitation lu .* non appliqué, le projet n’est pas dit « réhabilitation »/);
});

Deno.test('MS-B2 — bilan : règle lue dans la synthèse d’un tour PRÉCÉDENT, dite comme telle ; tour avec sa synthèse : précédente jamais lue', async () => {
  let lectures = 0;
  const prec = (d: any) => () => { lectures++; return Promise.resolve(d); };
  const r: any = await bilanAvecMixite({ ...BILAN, nombre_logements: 16, part_lls_pct: 30 }, sources([]), moteur, { precedente: prec({ ...ASCAIN.synthese, mixite: MIXITE_UC2 }) });
  na.equal(r.data.programme.logements_lls, 10);
  na.match(r.data.mixite_sociale.texte, /^Mixité sociale lue au règlement lors de la synthèse précédente, Article UC 2, p\. 27 \(parcelle 64065000AP0350/);
  na.match(r.data.mixite_sociale.texte, /part passée par l’assistant \(30 %\) remplacée/);
  lectures = 0;
  await bilanAvecMixite({ ...BILAN, nombre_logements: 16 }, sources([SYN_LUE]), moteur, { precedente: prec(null) });
  na.equal(lectures, 0, 'synthèse du tour : rien relu');
  // Précédente « à vérifier » ou absente : part du modèle refusée comme avant (aucun bilan, une question).
  const av: any = await bilanAvecMixite({ ...BILAN, part_lls_pct: 60 }, sources([]), moteur, { precedente: prec({ ...ASCAIN.synthese, mixite: { ...MIXITE_UC2, statut: 'a_verifier', rehabilitation: undefined } }) });
  na.equal(av.status, 'partial');
  const rien: any = await bilanAvecMixite({ ...BILAN }, sources([]), moteur, { precedente: () => Promise.reject(new Error('base indisponible')) });
  na.deepEqual(rien, moteur({ ...BILAN }), 'lecture en échec : jamais bloquante');
});

Deno.test('MS-B3 — lecture de la dernière synthèse (copilot_tool_calls, lecture seule) : mixité présente seulement', async () => {
  const appels: string[] = [];
  const db = (rows: any[]) => ({ from: (t: string) => { appels.push(t); const q: any = { select: () => q, eq: () => q, in: () => q, order: () => q, limit: () => Promise.resolve({ data: rows, error: null }) }; return q; } });
  const d = await derniereSyntheseUrbanisme(db([{ tool_output: { status: 'ok', data: { ...ASCAIN.synthese, mixite: MIXITE_UC2 } } }]), 'conv-1');
  na.equal((d as any).mixite.part_pct, 60);
  na.equal(await derniereSyntheseUrbanisme(db([{ tool_output: { status: 'ok', data: ASCAIN.synthese } }]), 'conv-1'), null, 'synthèse sans mixité : rien');
  na.equal(await derniereSyntheseUrbanisme(db([]), null), null);
  na.deepEqual(appels, ['copilot_tool_calls', 'copilot_tool_calls']);
});

// ── 1. Saisie du prix bailleur ──
const ALLUME = (k: string) => (k === 'COPILOT_MISSION_CARTE' || k === 'COPILOT_URBA_MIXITE' ? 'actif' : undefined);
Deno.test('MS-S1 — prix bailleur lu : unité exigée (€/m² SHAB ou €/logement), TTC refusé, bornes, « je ne sais pas »', () => {
  na.equal(CHAMP_PRIX_BAILLEUR, CHAMP_REELS, 'même clé que celle lue par M13');
  na.equal(CHAMP_PRIX_BAILLEUR, CLE_ARRET_DEPENDANTS_BAILLEUR, 'même clé que l’arrêt des dépendants');
  na.deepEqual(lirePrixBailleur('2 100 € HT/m²'), { valeur: 2100, unite: 'm2_shab', lu: '2 100 € HT/m² SHAB' });
  na.equal((lirePrixBailleur('le bailleur paiera 2100 €/m2 SHAB') as any)?.valeur, 2100);
  na.deepEqual(lirePrixBailleur('150 000 € HT par logement'), { valeur: 150000, unite: 'logement', lu: '150 000 € HT par logement' });
  na.equal((lirePrixBailleur('150 k€ le logement') as any)?.valeur, 150000);
  na.equal(lirePrixBailleur('2 100 € TTC/m²'), null, 'TTC refusé');
  na.equal(lirePrixBailleur('2 100 €'), null, 'unité absente');
  na.equal(lirePrixBailleur('2100'), null);
  na.equal(lirePrixBailleur('90 € HT/m²'), null, 'hors bornes');
  na.equal(lirePrixBailleur('5 000 € par logement'), null, 'hors bornes');
  na.deepEqual(lirePrixBailleur('Je ne sais pas'), { inconnu: true, lu: 'prix bailleur inconnu de l’utilisateur' });
  na.deepEqual(valeurDuChamp(CHAMP_PRIX_BAILLEUR, '2100 € HT/m²'), lirePrixBailleur('2100 € HT/m²'));
  na.deepEqual(prixBailleurDesSaisies(JSON.parse(JSON.stringify(lirePrixBailleur('150 000 € HT par logement')))), lirePrixBailleur('150 000 € HT par logement'), 'relu après persistance');
  na.match(QUESTION_PRIX_BAILLEUR, /€ HT par m² habitable \(SHAB\) ou en € HT par logement/);
  na.match(consigneRepriseMission({ champ: CHAMP_PRIX_BAILLEUR, valeur: lirePrixBailleur('2100 € HT/m²'), origine: 'chat' }), /prix de vente HT payé par le bailleur social/);
});

Deno.test('MS-S2 — reprise dans le chat : seulement interrupteur allumé ET mission en attente de CE champ', async () => {
  let lectures = 0;
  const attente = (champ: string | null) => () => { lectures++; return Promise.resolve(champ ? { champ } : null); };
  const p = { outilsDisponibles: ['mission_carte'], lire: ALLUME };
  na.deepEqual(await repriseDuTour({ ...p, message: 'Le bailleur paiera 150 000 € HT par logement.', lireAttente: attente(CHAMP_PRIX_BAILLEUR) }), { champ: CHAMP_PRIX_BAILLEUR, valeur: lirePrixBailleur('150 000 € HT par logement'), origine: 'chat' });
  na.deepEqual((await repriseDuTour({ ...p, message: 'je ne sais pas', lireAttente: attente(CHAMP_PRIX_BAILLEUR) }))?.valeur, { inconnu: true, lu: 'prix bailleur inconnu de l’utilisateur' });
  lectures = 0;
  const eteint = (k: string) => (k === 'COPILOT_MISSION_CARTE' ? 'actif' : undefined);
  na.equal(await repriseDuTour({ ...p, lire: eteint, message: '150 000 € HT par logement', lireAttente: attente(CHAMP_PRIX_BAILLEUR) }), null);
  na.equal(lectures, 0, 'éteint : aucune lecture en base (comportement d’avant)');
});

// ── 1. M13 : préalable et bilan ──
const livre = (donnees: Record<string, unknown>): ResultatModule => ({ blocs: [], artefacts: ['double'], donnees });
const livres = (m03: Record<string, unknown>, m06: Record<string, unknown> = { sdp_m2: 1190, shab_m2: 1011.5, logements: 16 }) => new Map<CodeModule, ResultatModule>([
  ['M01', livre({ idu: '64065000AP0350', code_insee: '64065', lat: null, lng: null })], ['M03', livre(m03)],
  ['M05', livre({ prixNeufM2: 5200, refPrixNeuf: 'double de test', transactionsNeuf: 12 })], ['M06', livre(m06)],
]);
const PRIX_NEUF = { prix: { prixEurM2: 5200, base: 'TTC', provenance: 'etude', ventes: 12, perimetre: '2 km, 24 mois', source: 'double de test' } };
const base = () => Promise.resolve(PRIX_NEUF);
const pre = (m03: Record<string, unknown>, saisies: Record<string, unknown> = {}, m06?: Record<string, unknown>) => prealableMixiteM13(base)({ ligne: { code: 'M13' } as never, livres: livres(m03, m06), saisies });
const m13 = (on: boolean) => executeursReels({ appeler: () => Promise.reject(new Error('aucun outil')), adresse: null, m13Chiffrage: false, urbaMixite: on }).M13!;
const ctx = (m03: Record<string, unknown>, prealable?: Record<string, unknown>): ContexteExecution => ({ ligne: { code: 'M13' } as never, montrerPartiel: () => Promise.resolve(), livres: livres(m03), ...(prealable ? { prealable } : {}) });

Deno.test('MS-M1 — préalable M13 : règle lue + seuil atteint → la mission ATTEND le prix bailleur (question unique, unité dite) ; éteint : préalable d’avant', async () => {
  await na.rejects(pre({ mixite: MIXITE_UC2 }), (e: any) => e instanceof SaisieRequise && e.demande.champ === CHAMP_PRIX_BAILLEUR && e.demande.question === QUESTION_PRIX_BAILLEUR
    && /exige \d+ logement\(s\) social\(aux\) sur \d+/.test(e.demande.explication) && /Article UC 2, p\. 27/.test(e.demande.explication) && /un prix TTC n’est pas repris/.test(e.demande.explication));
  na.deepEqual(await pre({}), PRIX_NEUF, 'M03 sans mixité : rien demandé');
  na.deepEqual(await pre({ mixite: { ...MIXITE_UC2, statut: 'a_verifier' } }), PRIX_NEUF, 'règle non lue : rien demandé (M13 avertit)');
  na.deepEqual(await pre({ mixite: MIXITE_UC2 }, {}, { sdp_m2: 180, shab_m2: 150, logements: 2 }), PRIX_NEUF, 'seuil non atteint (2 logements) : rien demandé');
  na.deepEqual(await pre({ mixite: MIXITE_SDP }, {}, { sdp_m2: 700, shab_m2: 595, logements: 9 }), PRIX_NEUF, 'FICTIF : 700 m² de SDP, seuil de plus de 800 m² non atteint');
  await na.rejects(pre({ mixite: MIXITE_SDP }, {}, { sdp_m2: 1190, shab_m2: 1011.5, logements: 16 }), SaisieRequise);
  const m2 = await pre({ mixite: MIXITE_UC2 }, { [CHAMP_PRIX_BAILLEUR]: lirePrixBailleur('2 100 € HT/m²') });
  na.equal((m2 as any)[CHAMP_PRIX_BAILLEUR], 2100);
  const lg: any = await pre({ mixite: MIXITE_UC2 }, { [CHAMP_PRIX_BAILLEUR]: lirePrixBailleur('150 000 € HT par logement') });
  na.ok(lg[CHAMP_PRIX_BAILLEUR] > 0); na.match(lg.prix_bailleur_source, /converti en € HT\/m² SHAB par la SHAB moyenne du programme/);
  na.deepEqual(await pre({ mixite: MIXITE_UC2 }, { [CHAMP_PRIX_BAILLEUR]: { inconnu: true } }), PRIX_NEUF, '« je ne sais pas » : rien rendu');
  // Interrupteur : préalable M13 d'avant (même fonction) éteint, enveloppé allumé.
  const appeler = () => Promise.reject(new Error('aucun outil'));
  na.notEqual(prealablesReels(appeler as never, { urbaMixite: true }).M13!.toString(), prealablesReels(appeler as never, { urbaMixite: false }).M13!.toString());
});

Deno.test('MS-M2 — M13 : avec le prix bailleur, bilan calculé avec la part LUE ; « je ne sais pas » → panne d’avant (remboursée) ; éteint identique', async () => {
  const sansMx = await m13(false)(ctx({}, PRIX_NEUF));
  na.deepEqual(await m13(false)(ctx({ mixite: MIXITE_UC2 }, { ...PRIX_NEUF, [CHAMP_PRIX_BAILLEUR]: 2100 })), sansMx, 'éteint : rien ne change');
  const avec = await m13(true)(ctx({ mixite: MIXITE_UC2 }, { ...PRIX_NEUF, [CHAMP_PRIX_BAILLEUR]: 2100, prix_bailleur_source: 'prix HT/m² SHAB saisi par l’utilisateur (2 100 € HT/m² SHAB)' }));
  na.match(String(avec.donnees!.mixite_sociale), /logement\(s\) social\(aux\) vendus au bailleur à 2100 € HT\/m² SHAB \(prix HT\/m² SHAB saisi par l’utilisateur/);
  na.match(String(avec.donnees!.mixite_sociale), /cas de la réhabilitation lu .* non appliqué/);
  na.notEqual(avec.donnees!.charge_fonciere_admissible_eur, sansMx.donnees!.charge_fonciere_admissible_eur, 'logements sociaux au prix bailleur, pas au prix du libre');
  await na.rejects(m13(true)(ctx({ mixite: MIXITE_UC2 }, PRIX_NEUF)), /n’est jamais supposé/);
  // Seuil en m² de SDP : 1 190 m² > 800 m² → part appliquée ; prix exigé.
  await na.rejects(m13(true)(ctx({ mixite: MIXITE_SDP }, PRIX_NEUF)), /Article UD 2, p\. 18 : 30 % au-delà de 800 m² de SDP/);
  na.doesNotMatch(JSON.stringify(avec), /conforme/);
});

// ── 1. Reprise de mission de bout en bout (port EN MÉMOIRE, outils FICTIFS, synthèse sur le texte RÉEL d'Ascain UC 2) ──
import { encoderAction } from '../../_shared/conversation/blocs.ts';
import { basculerModule, devisDeSelection, selectionDuPack } from '../../_shared/mission-carte/configurateur.ts';
import { PortFacturationMemoire } from '../../_shared/mission-carte/execution.ts';
import { construireEtudeMarche } from '../../_shared/marche/etudeMarche.ts';
import { GRANDE_VILLE_FICTIVE, SOURCE_FICTIVE, grandeVilleFictive } from '../../_shared/marche/__fixtures__/dvf-fictif.ts';
import { executerSyntheseUrbanisme, type SourcesUrbanisme } from './urbanisme.ts';
import { FICTIF, rectangle, texteMarque } from '../../_shared/urbanisme/fixtures/jeux.ts';
import { construireSynthese } from '../../_shared/urbanisme/synthese.ts';
import { blocContraintes } from '../../_shared/urbanisme/bloc.ts';
import type { AppelerOutil, SortieOutilChat } from './mission-carte-reels.ts';
import { executerOutilMissionCarte, type ModeReelMissionCarte } from './mission-carte.ts';
import { reponseDeLaCarte } from './mission-carte-saisie.ts';

const T0 = Date.UTC(2026, 11, 13, 10, 0, 0);
const U = '00000000-0000-4000-8000-00000000eeee';
const ADRESSE = '1 rue FICTIVE, 64310 Ascain';
const IDU = '64065000AB0001';
function sourcesUrba(): SourcesUrbanisme {
  return {
    point: () => Promise.resolve({ lat: 43.35, lon: -1.62, idu: IDU }),
    zonage: () => Promise.resolve(FICTIF.zonage('UC', '64065_PLU_20170712')),
    prescriptions: () => Promise.resolve(FICTIF.prescriptions([])),
    reglement: () => Promise.resolve(FICTIF.reglementLu(texteMarque(pagesAscainUC()), { zone: 'UC', idurba: '64065_PLU_20170712', du_type: 'PLU', date: '2017-07-12', url: 'https://www.geoportail-urbanisme.gouv.fr/api/document/fictif/files/r.pdf' })),
    servitudes: () => Promise.resolve(FICTIF.servitudes([])),
    risques: () => Promise.resolve(FICTIF.risques({ argiles: { niveau_alea: 'Faible' } })),
    ppr: () => Promise.resolve(FICTIF.ppr([])),
    monuments: () => Promise.resolve(FICTIF.monuments(false, null)),
    parcelle: () => Promise.resolve({ surface_m2: 1200, geometrie: rectangle(43.35, -1.62, 40, 30) }),
    // Comme plu-reglement-v1 interrupteur COPILOT_URBA_MIXITE allumé.
    synthetiser: (e) => { const synthese = construireSynthese({ ...e, urbaMixite: true }); return Promise.resolve({ synthese, bloc: blocContraintes(synthese) }); },
  };
}
const etude = () => construireEtudeMarche(grandeVilleFictive(), {
  centre: { lat: GRANDE_VILLE_FICTIVE.lat, lon: GRANDE_VILLE_FICTIVE.lon }, centreOrigine: 'point', rayonM: 1000, mois: 24,
  aujourdhui: '2026-12-02', moisDisponibles: 72, commune: { insee: GRANDE_VILLE_FICTIVE.insee, nom: 'FICTIF' }, source: SOURCE_FICTIVE, typeProjet: 'collectif',
});
const outils: AppelerOutil = async (nom, input): Promise<SortieOutilChat> => {
  switch (nom) {
    case 'get_parcelle_depuis_adresse':
      return { status: 'ok', source: 'FICTIF', data: {
        adresse: { libelle: ADRESSE, precision: 'housenumber', score_confiance: 96, code_insee: '64065', commune: 'Ascain (FICTIF)' },
        parcelle: { idu: IDU, code_insee: '64065', section: 'AB', numero: '0001', contenance_m2: 1200 },
        a_utiliser_ensuite: { cadastral_ref: IDU, lat: 43.35, lng: -1.62, code_insee: '64065' } } };
    case 'synthese_urbanisme': return executerSyntheseUrbanisme(input, sourcesUrba(), new Date(T0));
    case 'get_risks_georisques':
      return { status: 'ok', source: 'FICTIF', data: { point_origine: 'cadastre', categories: [{ nom: 'Naturels', niveau_risque: 'faible', criteres_mesures: 5, criteres_total: 6 }], faits: { inondation: { zone_inondable: false, ppri: null }, seisme: { zone: 3 } } } };
    case 'get_dvf_comparables': return { status: 'ok', source: 'dvf-comparables-v1', data: { etude: etude() } };
    default: return { status: 'error', message: `outil inattendu ${nom}` };
  }
};
function validation() {
  const sel = basculerModule(selectionDuPack('faisabilite'), 'M17', true).selection as CodeModule[];
  const d = devisDeSelection(sel, { maintenant: T0 });
  return { missionId: 'mc-fictif-mx', selection: sel, totalJetons: d.total_jetons, versionGrille: d.version_grille, empreinteCatalogue: d.empreinte_catalogue, adresse: ADRESSE };
}
function modeReel(port: PortFacturationMemoire, on: boolean): ModeReelMissionCarte {
  const ex = () => executeursReels({ appeler: outils, adresse: ADRESSE, lireBati: () => Promise.resolve(null), urbaMixite: on });
  return {
    userId: U, impossibles: [], lireSolde: async () => 5000,
    creerPort: () => port, executeurs: ex, prealables: () => prealablesReels(outils, { urbaMixite: on }),
    rattacher: async (filtre) => {
      const a = port.attente;
      if (!a || (filtre?.champ !== undefined && a.demande.champ !== filtre.champ)) return null;
      port.attente = null;
      return { port, reprise: { ...a.reprise, cle_mission: 'mc-fictif-mx' }, executeurs: ex() };
    },
  };
}
const deps = (r: ModeReelMissionCarte) => ({ maintenant: () => T0, nouvelId: () => 'mc-fictif-x', reel: r });
const avecInterrupteur = async (f: () => Promise<void>) => {
  const avant = process.env.COPILOT_URBA_MIXITE; process.env.COPILOT_URBA_MIXITE = 'actif';
  try { await f(); } finally { if (avant === undefined) delete process.env.COPILOT_URBA_MIXITE; else process.env.COPILOT_URBA_MIXITE = avant; }
};

Deno.test('MS-R1 — mission : M13 attend le prix bailleur (rien débité), réponse illisible reposée, prix saisi → M13 et M17 livrés avec la part lue', () => avecInterrupteur(async () => {
  const port = new PortFacturationMemoire(5000, () => T0);
  const r = modeReel(port, true);
  const s1 = await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_action: validation() }, deps(r));
  na.equal(s1.data?.en_attente, true, s1.message);
  na.equal((s1.data?.saisie as any).champ, CHAMP_PRIX_BAILLEUR);
  na.equal((s1.data?.saisie as any).question, QUESTION_PRIX_BAILLEUR);
  na.match((s1.data?.saisie as any).explication, /Article UC 2, p\. 27/);
  na.equal(port.etat('M13')?.jetonsDebites, 0);
  na.ok(!port.operations.some((o) => o.code === 'M13' && o.op === 'demarrer'), 'M13 jamais démarré');
  // Carte : valeur TTC → illisible, question reposée, mission toujours en attente.
  const carte = (valeur: string) => reponseDeLaCarte(encoderAction({ action: 'repondre_mission', projetId: 'mission-sans-projet', objet: { type: 'mission', id: 'mc-fictif-mx' }, contexte: { champ: CHAMP_PRIX_BAILLEUR, valeur } }, valeur));
  const ttc = carte('2 100 € TTC/m²')!;
  na.equal(ttc.valeur, null);
  const s2 = await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_reprise: ttc }, deps(r));
  na.equal(s2.status, 'error'); na.match(s2.message!, /Réponse non comprise.*€ HT par m² habitable \(SHAB\) ou en € HT par logement.*TTC ou sans unité n’est pas repris/);
  na.ok(port.attente, 'toujours en attente');
  const s3 = await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_reprise: carte('2 100 € HT/m²')! }, deps(r));
  na.equal(s3.status, 'ok', s3.message);
  na.match(s3.message!, /prix payé par le bailleur social saisi par l’utilisateur \(2 100 € HT\/m² SHAB\)/);
  na.equal(port.etat('M13')?.statut, 'livre');
  na.equal(port.etat('M17')?.statut, 'livre');
  na.match(JSON.stringify(s3.data?.mimmoza_blocs), /vendus au bailleur à 2100 € HT\/m² SHAB/);
  na.doesNotMatch(JSON.stringify(s3.data?.mimmoza_blocs), /\bconforme\b/);
}));

Deno.test('MS-R2 — mission : « je ne sais pas » → M13 en panne d’avant (remboursé, rien débité) ; éteint : aucune question bailleur', () => avecInterrupteur(async () => {
  const port = new PortFacturationMemoire(5000, () => T0);
  const r = modeReel(port, true);
  await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_action: validation() }, deps(r));
  const s = await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_reprise: { champ: CHAMP_PRIX_BAILLEUR, valeur: lirePrixBailleur('je ne sais pas'), origine: 'chat' } }, deps(r));
  na.equal(s.status, 'ok', s.message);
  na.equal(port.etat('M13')?.statut, 'rembourse');
  na.equal(port.etat('M13')?.jetonsDebites, 0);
  na.match(String(port.etat('M13')?.raison), /n’est jamais supposé/);
  na.equal(port.etat('M17')?.statut, 'rembourse', 'M17 arrêté, non démarré');
  na.equal(port.etat('M17')?.jetonsDebites, 0);
  // Éteint (mêmes outils) : aucune attente sur le prix bailleur.
  const port2 = new PortFacturationMemoire(5000, () => T0);
  const off = await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_action: validation() }, deps(modeReel(port2, false)));
  na.notEqual((off.data?.saisie as any)?.champ, CHAMP_PRIX_BAILLEUR);
}));
