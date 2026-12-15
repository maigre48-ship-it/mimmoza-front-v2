// supabase/functions/copilot-chat/agent/mep-28-interactions.test.ts
// =============================================================================
// MEP 28 — interactions entre les interrupteurs des branches fusionnées dans mep-28-essai (constats-mep27-1,
// arret-dependants-1, mixite-suite-2 avec mixite-suite-1, garde-chiffres-2, marche-melanges-4 avec marche-melanges-3 et
// cadastre-marche-2). Chaque branche a testé son interrupteur seul ; ce fichier vérifie :
//   1. TOUS les interrupteurs ÉTEINTS : aucun ne s'allume, et 18 sorties (mission à la carte en panne au premier passage
//      et en reprise, saisies du terrain bâti, règles d'UC 2, variantes, garde des chiffres, market-study promoteur et
//      investisseur, cadastre de M01, synthèse promoteur du site) sont celles de mep-27-essai (empreintes calculées sur
//      085bc8d0 par __fixtures__/mep-28-interactions/sorties-eteintes.ts) ;
//   2. COPILOT_URBA_MIXITE (suite 2) + COPILOT_MISSION_ARRET_DEPENDANTS allumés ensemble, reprise de mission avec M13 en
//      panne : M17 arrêté et remboursé une seule fois, mission close, récapitulatif dit ; sans l'arrêt, la même reprise
//      rejette toute la mission ; « je ne sais pas » au prix bailleur : les deux arrêts ne se cumulent pas ;
//   3. COPILOT_GARDE_CHIFFRES (v1) + COPILOT_GARDE_CHIFFRES_LIBELLE sur Ascain : le « 60 % LLS » venu de la mémoire est
//      signalé (v1 ne le voyait pas) ; lu au règlement par la mixité allumée, il ne l'est plus ; la fourchette inventée l'est ;
//   4. COPILOT_ETUDE_MARCHE_SEGMENTS + VITE_ETUDE_MARCHE_SEGMENTS de bout en bout : market-study-promoteur-v1 (handler
//      complet, extrait DVF RÉEL d'Ascain) → étude enregistrée (MarchePage) → Bilan → Synthèse promoteur : jamais la
//      médiane DVF « tous biens » sous l'étiquette « ancien ».
// Aucun réseau (fetch et Supabase simulés), base ni modèle, aucune dépense. Prix, coûts, foncier : nombres de TEST.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test supabase/functions/copilot-chat/agent/mep-28-interactions.test.ts
// =============================================================================
/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/ban-ts-comment -- lecture libre des sorties ; modules .mjs du banc */
// deno-lint-ignore-file no-explicit-any
import * as na from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { empreintes, handlerDe, INTERRUPTEURS_MEP28, sortiesEteintes } from './__fixtures__/mep-28-interactions/sorties-eteintes.ts';
import { gardeChiffres, gardeChiffresActif } from './garde-chiffres.ts';
import { gardeChiffresLibelleActif } from './garde-chiffres-libelle.ts';
import { calculerVariantesSourcees, mixiteLlsActif, optionsEssaisReels, type SortieDuTour } from './variantes-sources.ts';
import { bilanAvecMixite } from './mixite-bilan.ts';
import { executeursReels, prealablesReels, urbaMixiteActif } from './mission-carte-reels.ts';
import { CHAMP_PRIX_BAILLEUR, CHAMP_PROJET_BATI, QUESTION_PROJET_BATI_MIXITE, lirePrixBailleur, programmeConfirme, valeurDuChamp } from './mission-carte-saisie.ts';
import { calculateChatBilan } from '../../_shared/finance/chatBilan.ts';
import { extraireRegles } from '../../_shared/urbanisme/regles.ts';
import { pagesAscainUC } from '../../_shared/urbanisme/fixtures/jeux.ts';
import { cadastreCacheActif } from '../../_shared/geo/cadastreCache.ts';
import { segmentsEtudeMarcheActifs } from '../../_shared/marche/etudeMarcheSegments.ts';
import type { CodeModule } from '../../_shared/billing/catalogue.ts';
import {
  PortFacturationMemoire, arretDependantsActif, executerMission, reprendreMission, type ResultatModule,
} from '../../_shared/mission-carte/execution.ts';
import { basculerModule, devisDeSelection, selectionDuPack } from '../../_shared/mission-carte/configurateur.ts';
import { blocsDuRapport } from '../../_shared/mission-carte/recapitulatif.ts';
// @ts-ignore module .mjs du banc
import { appeler as appelerHandler, fauxFetch, fauxSupabase, REVERSE } from '../../_shared/commune/__banc__/banc.mjs';
// @ts-ignore module .mjs
import { servir } from '../../market-study-investisseur-v1/marche-donnees-1.faux.mjs';
import { extraitReel, ASCAIN as ASCAIN_DVF } from '../../_shared/marche/__fixtures__/dvf-reel.ts';
import { versVueDvf } from '../../_shared/marche/__fixtures__/vue-dvf.ts';
import { etudeMarcheSegmentsActive, prixM2AncienPourEtude } from '../../../../src/spaces/promoteur/etudes/marche/utils/prixAncienMarche.ts';
import { prixAncienPourBilan, prixAncienPourSynthese } from '../../../../src/spaces/promoteur/shared/prixAncienEtude.ts';
import { generatePromoteurSynthese } from '../../../../src/spaces/promoteur/services/generatePromoteurSynthese.ts';

const lireEnv = (k: string) => Deno.env.get(k);
const avecEnv = async <T>(valeurs: Record<string, string | undefined>, f: () => Promise<T> | T): Promise<T> => {
  const avant: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(valeurs)) { avant[k] = Deno.env.get(k); if (v === undefined) Deno.env.delete(k); else Deno.env.set(k, v); }
  try { return await f(); } finally { for (const [k, v] of Object.entries(avant)) { if (v === undefined) Deno.env.delete(k); else Deno.env.set(k, v); } }
};
const ASCAIN = JSON.parse(readFileSync(new URL('./__fixtures__/faisa-variantes-1/urbanisme-64065000AP0350.json', import.meta.url), 'utf8'));
const MIXITE_UC2 = extraireRegles({ pages: pagesAscainUC(), zone: 'UC', document: { libelle: 'PLU Ascain', url: null }, lectureMixite: true }).mixite!;
const syn = (data: unknown): SortieDuTour => ({ name: 'synthese_urbanisme', output: { status: 'ok', source: 'synthese_urbanisme', data } });

// ---------------------------------------------------------------------------------------------------------------------
// 1. Tous les interrupteurs éteints = sorties de mep-27-essai
// ---------------------------------------------------------------------------------------------------------------------
// MENAGE-2 : horloge figée le temps d'un appel (`new Date()` sans argument et `Date.now()`), restaurée ensuite.
const HORLOGE_EMPREINTES = Date.UTC(2026, 11, 14, 10, 0, 0);
async function avecHorlogeFigee<T>(instant: number, f: () => Promise<T>): Promise<T> {
  const DateOrigine = globalThis.Date;
  class DateFigee extends DateOrigine {
    constructor(...a: unknown[]) {
      if (a.length) super(...(a as [string | number])); else super(instant);
    }
    static now(): number { return instant; }
  }
  globalThis.Date = DateFigee as unknown as DateConstructor;
  try { return await f(); } finally { globalThis.Date = DateOrigine; }
}

Deno.test('MEP 28 · tous les interrupteurs ÉTEINTS : aucun ne s’allume, et les sorties sont celles de mep-27-essai (18 empreintes)', async () => {
  const eteints = Object.fromEntries(INTERRUPTEURS_MEP28.map((k) => [k, undefined]));
  await avecEnv(eteints, async () => {
    na.equal(arretDependantsActif(), false);
    na.equal(gardeChiffresLibelleActif(), false);
    na.equal(gardeChiffresActif(), false);
    na.equal(urbaMixiteActif(), false);
    na.equal(mixiteLlsActif(lireEnv), false);
    na.equal(optionsEssaisReels(lireEnv).prix_neuf_strict, false);
    na.equal(cadastreCacheActif(), false);
    na.equal(segmentsEtudeMarcheActifs(lireEnv), false);
    na.equal(etudeMarcheSegmentsActive({}), false, 'site : VITE_ETUDE_MARCHE_SEGMENTS absent');
    na.equal(etudeMarcheSegmentsActive({ VITE_ETUDE_MARCHE_SEGMENTS: 'Actif' }), false);
    // Réponse « réhabilitation » : éteint, lue comme avant (aucune nature « rehabilitation »).
    na.notEqual((valeurDuChamp(CHAMP_PROJET_BATI, 'Réhabilitation de 600 m² de SDP') as any)?.type, 'rehabilitation');
    // Site, éteint : expressions d'avant du Bilan et de la Synthèse (médiane tous biens reprise, comme en production).
    const etude = { prix_m2_median: 4911, prix_m2_ancien: null, raw_data: { specific: { marche_immobilier: { prix_m2_ancien: null, prix_m2_ancien_statut: 'insuffisant' } } } };
    na.deepEqual(prixAncienPourBilan(false, etude, 4911), { prix: 4911 });
    na.deepEqual(prixAncienPourSynthese(false, undefined, 4911, etude), { prix: 4911 });
    const reference = JSON.parse(readFileSync(new URL('./__fixtures__/mep-28-interactions/eteint-mep27.json', import.meta.url), 'utf8')).empreintes;
    // MENAGE-2 (15/12/2026) : horloge figée pendant le calcul des sorties. market-study-promoteur-v1 borne ses
    // ventes « récentes » avec new Date() (- 1 an) : l'empreinte market_study_promoteur_ascain changeait avec la date
    // du jour (rouge depuis le 15/12). Référence calculée le 14/12/2026 → horloge au 14/12/2026 10:00 UTC.
    const actuelles = empreintes(await avecHorlogeFigee(HORLOGE_EMPREINTES, () => sortiesEteintes()));
    na.deepEqual(Object.keys(actuelles), Object.keys(reference));
    for (const k of Object.keys(reference)) na.deepEqual(actuelles[k], reference[k], `${k} : sortie différente de mep-27-essai`);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// 2. Mixité (suite 2) + arrêt des dépendants : reprise de mission avec M13 en panne
// ---------------------------------------------------------------------------------------------------------------------
const T0 = Date.UTC(2026, 11, 14, 10, 0, 0);
const AP0350 = '64065000AP0350';
const SEL = basculerModule(selectionDuPack('faisabilite'), 'M17', true).selection as CodeModule[];
const DEVIS = devisDeSelection(SEL, { maintenant: T0 });
const V = { missionId: 'mc-fictif-mep28-2', selection: SEL, totalJetons: DEVIS.total_jetons, versionGrille: DEVIS.version_grille, empreinteCatalogue: DEVIS.empreinte_catalogue, adresse: '1 rue FICTIVE, 64310 Ascain' };
const livre = (donnees: Record<string, unknown>): ResultatModule => ({ blocs: [], artefacts: ['double'], donnees });
const appelerAucun = (() => Promise.reject(new Error('aucun outil'))) as never;
const dvfVide = (() => Promise.resolve({ status: 'error', message: 'aucune étude (double de test)' })) as never;
const M06_BATI = { sdp_m2: 1190, shab_m2: 1011.5, logements: 16, terrain_bati: true };
const don = (m06: Record<string, unknown>): Record<string, Record<string, unknown>> => ({
  M01: { idu: AP0350, code_insee: '64065', lat: null, lng: null, terrain_bati: true }, M03: { mixite: MIXITE_UC2 }, M04: {}, M05: {}, M06: m06,
});
const ex = (m06: Record<string, unknown>) => ({
  ...Object.fromEntries(SEL.map((code) => [code, () => Promise.resolve(livre(don(m06)[code] ?? {}))])),
  M13: executeursReels({ appeler: appelerAucun, adresse: null, m13Chiffrage: false, urbaMixite: true }).M13!,
});
const remboursements = (port: PortFacturationMemoire, code: CodeModule) => port.operations.filter((x) => x.op === 'rembourser' && x.code === code).length;

/** Premier passage (terrain bâti → question mixité avec « réhabilitation ») puis réponse « réhabilitation » lue allumé. */
async function jusquaReponseRehabilitation(arret: boolean) {
  const pre = prealablesReels(dvfVide, { urbaMixite: true });
  const port = new PortFacturationMemoire(5000, () => T0);
  const r1 = await executerMission({ devis: DEVIS, validation: V, executeurs: ex(M06_BATI), prealables: pre, port, maintenant: T0, arretDependants: arret });
  na.equal(r1.statut, 'en_attente_saisie'); na.equal(r1.saisie!.champ, CHAMP_PROJET_BATI); na.equal(r1.saisie!.question, QUESTION_PROJET_BATI_MIXITE);
  const projet = await avecEnv({ COPILOT_URBA_MIXITE: 'actif' }, () => valeurDuChamp(CHAMP_PROJET_BATI, 'Réhabilitation de 600 m² de SDP')) as any;
  na.equal(projet.type, 'rehabilitation');
  const rh = programmeConfirme(livre(M06_BATI), projet)!.donnees!;
  const livres = () => { const l = new Map(Object.entries(port.attente!.reprise.livres as Record<string, ResultatModule>)) as Map<CodeModule, ResultatModule>; l.set('M06', livre(rh)); return l; };
  return { port, rh, livres };
}

Deno.test('MEP 28 · mixité (suite 2) + arrêt des dépendants allumés : reprise après « réhabilitation », M13 en panne → M17 arrêté et remboursé une fois, mission close ; sans l’arrêt, la mission entière rejette', async () => {
  // Panne du préalable de M13 à la reprise : prix du neuf non saisi, l'outil DVF tombe (réseau coupé, double de test).
  const enPanne = prealablesReels((() => Promise.reject(new Error('réseau coupé (double de test)'))) as never, { urbaMixite: true });
  const a = await jusquaReponseRehabilitation(true);
  const r = await reprendreMission({ devis: DEVIS, livres: a.livres(), executeurs: ex(a.rh), prealables: enPanne, port: a.port, maintenant: T0, saisies: {}, arretDependants: true });
  na.equal(r.statut, 'terminee', r.journal.join('\n'));
  na.equal(a.port.etat('M13')?.statut, 'rembourse'); na.match(String(a.port.etat('M13')?.raison), /réseau coupé/);
  na.equal(a.port.etat('M17')?.statut, 'rembourse'); na.equal(a.port.etat('M17')?.jetonsDebites, 0);
  na.equal(remboursements(a.port, 'M13'), 1); na.equal(remboursements(a.port, 'M17'), 1);
  na.ok(!a.port.operations.some((x) => x.op === 'demarrer' && x.code === 'M17'), 'M17 jamais démarré');
  na.deepEqual(r.arretes, [{ code: 'M17', amont: 'M13', origine: 'M13', jetonsRembourses: a.port.etat('M17')!.prixJetons, jetonsDebites: 0 }]);
  const md = blocsDuRapport(DEVIS, r, { fictif: false, missionId: 'mc-mep28' }).map((b: any) => b.markdown ?? '').join('\n');
  na.match(md, /\*\*Modules arrêtés après une panne \(non démarrés, rien n’a été produit\)\*\*/);
  na.doesNotMatch(JSON.stringify(r), /\bconforme\b/i);
  // Même reprise SANS l'arrêt des dépendants (mixité seule) : comportement d'avant, toute la mission rejette.
  const b = await jusquaReponseRehabilitation(false);
  await na.rejects(reprendreMission({ devis: DEVIS, livres: b.livres(), executeurs: ex(b.rh), prealables: enPanne, port: b.port, maintenant: T0, saisies: {}, arretDependants: false }), /AMONT_NON_LIVRE M17/);
});

Deno.test('MEP 28 · mixité + arrêt des dépendants : « je ne sais pas » au prix bailleur → M13 en panne ; les deux arrêts (clé bailleur, arrêt généralisé) ne se cumulent pas', async () => {
  const pre = prealablesReels(dvfVide, { urbaMixite: true });
  const saisies = { prix_vente_neuf_ht_m2: 5200, [CHAMP_PRIX_BAILLEUR]: lirePrixBailleur('je ne sais pas') };
  na.equal((saisies[CHAMP_PRIX_BAILLEUR] as any)?.inconnu, true);
  const sortie = async (arret: boolean) => {
    const c = await jusquaReponseRehabilitation(arret);
    const r = await reprendreMission({ devis: DEVIS, livres: c.livres(), executeurs: ex(c.rh), prealables: pre, port: c.port, maintenant: T0, saisies, arretDependants: arret });
    return { r, port: c.port };
  };
  const on = await sortie(true), off = await sortie(false);
  for (const { r, port } of [on, off]) {
    na.equal(r.statut, 'terminee', r.journal.join('\n'));
    na.equal(port.etat('M13')?.statut, 'rembourse'); na.equal(port.etat('M17')?.statut, 'rembourse');
    na.equal(remboursements(port, 'M13'), 1); na.equal(remboursements(port, 'M17'), 1, 'M17 remboursé une seule fois');
    na.ok(!port.operations.some((x) => x.op === 'debiter' && (x.code === 'M13' || x.code === 'M17')));
  }
  // Allumé : l'arrêt généralisé prend la main (rapport `arretes`) ; mêmes opérations de facturation qu'avec la seule clé bailleur.
  na.deepEqual(on.r.arretes?.map((x: any) => x.code), ['M17']);
  na.equal('arretes' in off.r, false);
  na.deepEqual(on.port.operations, off.port.operations);
  na.equal(on.port.soldeRestant, off.port.soldeRestant);
});

// ---------------------------------------------------------------------------------------------------------------------
// 3. Garde des chiffres v1 + libellé (Ascain)
// ---------------------------------------------------------------------------------------------------------------------
const TEXTE_ASCAIN = readFileSync(new URL('./__fixtures__/garde-chiffres-1/ascain-essai-1.txt', import.meta.url), 'utf8');
const DEMANDE = 'Propose trois programmes possibles et dis-moi lequel tu recommandes.';
const ETUDE: SortieDuTour = { name: 'get_etude_marche', output: { status: 'ok', source: 'market-study', data: { marche_dvf: { nb_transactions: 128, prix_m2_median: 4931, perimetre: 'commune', segments: 'neuf_et_ancien_melanges' } } } }; // TEST
const COUT: SortieDuTour = { name: 'get_couts_construction', output: { status: 'ok', source: 'couts', data: { cout_eur_m2_sdp: 2145 } } }; // TEST
const LLS: SortieDuTour = { name: 'get_besoin_logements_sociaux', output: { status: 'ok', source: 'besoin-logements-sociaux', data: { taux_lls_pct: 9.59, taux_cible_pct: 25, deficit_logements: 358 } } }; // TEST
const ENTREE_60: any = {
  surface_terrain_m2: 1487, prix_vente_neuf_eur_m2: { valeur: 4931, base: 'TTC', source: 'get_etude_marche' },
  cout_travaux_eur_m2_sdp: { valeur: 2145, source: 'get_couts_construction' }, mixite_sociale: { part_lls_pct: 60, a_partir_de_logements: 4, article: 'UC 2', page: 24 },
};

Deno.test('MEP 28 · garde des chiffres v1 + libellé allumés (Ascain) : « 60 % LLS » de mémoire signalé ; lu au règlement (mixité allumée), plus signalé ; fourchette inventée signalée', async () => {
  const MESSAGES = [{ role: 'user', content: DEMANDE }];
  const comparer = (synthese: SortieDuTour) => ({ output: { status: 'ok', data: calculerVariantesSourcees(ENTREE_60, { sorties: [synthese, ETUDE, COUT], textes_utilisateur: [DEMANDE] } as any) } });
  const sorties = (synthese: SortieDuTour) => [synthese, ETUDE, COUT, LLS].map((s) => ({ output: s.output })).concat([comparer(synthese)]);
  const garde = (sortiesOutils: any[]) => gardeChiffres({ texteModele: TEXTE_ASCAIN, sortiesOutils, messages: MESSAGES });
  // Interrupteurs lus dans l'environnement, comme en service.
  const v1 = await avecEnv({ COPILOT_GARDE_CHIFFRES: 'actif', COPILOT_GARDE_CHIFFRES_LIBELLE: undefined }, () => garde(sorties(syn(ASCAIN.synthese))));
  na.deepEqual(v1.sansSource, ['6 000–7 000 €/m² SHAB'], 'v1 : faux négatif « 60 % LLS »');
  const v2 = await avecEnv({ COPILOT_GARDE_CHIFFRES: 'actif', COPILOT_GARDE_CHIFFRES_LIBELLE: 'actif' }, () => garde(sorties(syn(ASCAIN.synthese))));
  na.deepEqual(v2.sansSource, ['6 000–7 000 €/m² SHAB', '60 % (LLS / logements sociaux)']);
  na.match(v2.avis, /« 60 % » \(LLS \/ logements sociaux\)/);
  // Mixité allumée : la synthèse porte la règle LUE d'UC 2 (60 %) → même valeur, même nature : sourcée, plus de note.
  const v2Lue = await avecEnv({ COPILOT_GARDE_CHIFFRES: 'actif', COPILOT_GARDE_CHIFFRES_LIBELLE: 'actif' }, () => garde(sorties(syn({ ...ASCAIN.synthese, mixite: MIXITE_UC2 }))));
  na.deepEqual(v2Lue.sansSource, ['6 000–7 000 €/m² SHAB']);
  // Scénario MEP 27 (bilan du chat entouré par bilanAvecMixite) repris avec le libellé : seule la fourchette inventée.
  const BILAN: any = { sdp_m2: 1200, prix_vente_m2_eur: 5200, foncier_eur: 350000, cout_travaux_eur_m2_sdp: 2100, nombre_logements: 16, part_lls_pct: 30 }; // TEST
  const SYN_LUE = syn({ ...ASCAIN.synthese, mixite: MIXITE_UC2 });
  const bilan: any = await bilanAvecMixite(BILAN, { sorties: [SYN_LUE], textes_utilisateur: ['Fais le bilan du programme de 16 logements.'] } as any, (i) => calculateChatBilan(i, null, {}) as any);
  na.equal(bilan.data.programme.logements_lls, 10);
  const eq = bilan.data.bloquant_lls?.prix_lls_equilibre_m2_ht_eur as number;
  const texte = [
    'La règle UC 2 impose 60 % de logements sociaux dès 4 logements : 10 logements sociaux sur 16, arrondis à l’entier supérieur.',
    `Le prix d’équilibre calculé est de ${String(Math.round(eq)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} € HT/m² SHAB.`,
    'Les bailleurs sociaux paient souvent entre 1 800 et 2 200 € HT/m² SHAB dans le secteur.',
  ].join('\n');
  const g = gardeChiffres({ texteModele: texte, sortiesOutils: [{ output: SYN_LUE.output }, { output: bilan }], messages: [{ role: 'user', content: 'Fais le bilan du programme de 16 logements.' }], libelle: true });
  na.ok(g.sansSource.some((c) => c.startsWith('entre 1 800 et 2 200 € HT/m² SHAB')), 'fourchette inventée signalée');
  na.ok(!g.sansSource.some((c) => c.startsWith('60 %')), '60 % lu au règlement : non signalé');
  // v1 (libellé éteint) : seule la fourchette, comme dans mep-27-interactions.
  na.deepEqual(gardeChiffres({ texteModele: texte, sortiesOutils: [{ output: SYN_LUE.output }, { output: bilan }], messages: [{ role: 'user', content: 'x' }], libelle: false }).sansSource, ['entre 1 800 et 2 200 € HT/m² SHAB']);
});

// CONSTAT MEP 28 (non corrigé, sous-interrupteur éteint par défaut) : avec le libellé, le prix d'équilibre CALCULÉ par le
// moteur (`bloquant_lls.prix_lls_equilibre_m2_ht_eur`, famille « LLS » dans la sortie) est lu « prix de vente / marché »
// dans le texte (« Le prix d’équilibre calculé est de … € HT/m² SHAB ») : familles différentes → faux positif signalé.
// Comportement voulu (todo) : non signalé, comme en v1.
test('MEP 28 · (todo) garde v2 : le prix d’équilibre calculé par le moteur n’est pas signalé', { todo: 'faux positif de GARDE-CHIFFRES-2 (famille LLS dans la sortie, prix de vente dans le texte) — décision d’Albé' }, async () => {
  const SYN_LUE = syn({ ...ASCAIN.synthese, mixite: MIXITE_UC2 });
  const bilan: any = await bilanAvecMixite({ sdp_m2: 1200, prix_vente_m2_eur: 5200, foncier_eur: 350000, cout_travaux_eur_m2_sdp: 2100, nombre_logements: 16, part_lls_pct: 30 } as any, { sorties: [SYN_LUE], textes_utilisateur: ['Fais le bilan.'] } as any, (i) => calculateChatBilan(i, null, {}) as any);
  const eq = String(Math.round(bilan.data.bloquant_lls.prix_lls_equilibre_m2_ht_eur)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  const g = gardeChiffres({ texteModele: `Le prix d’équilibre calculé est de ${eq} € HT/m² SHAB.`, sortiesOutils: [{ output: bilan }], messages: [{ role: 'user', content: 'Fais le bilan.' }], libelle: true });
  na.deepEqual(g.sansSource, []);
});

// ---------------------------------------------------------------------------------------------------------------------
// 4. Segments du marché de bout en bout : market-study-promoteur-v1 → étude enregistrée → Bilan → Synthèse
// ---------------------------------------------------------------------------------------------------------------------
const VENTES = versVueDvf(extraitReel('ascain-64065-extrait.csv'));
async function etudePromoteur(segments: boolean, extra: Record<string, unknown>) {
  const handlerPromoteur = await handlerDe('market-study-promoteur-v1');
  const sb = fauxSupabase((q: any) => {
    if (q.table !== 'dvf') return { data: [] };
    const r = servir(q, VENTES, { maxRows: 1000 });
    const cols = String(q.select ?? '*').split(',').map((c: string) => c.trim());
    return { ...r, data: r.data && !cols.includes('*') ? r.data.map((l: any) => Object.fromEntries(cols.map((c: string) => [c, l[c]]))) : r.data };
  });
  (globalThis as any).__bancSupabase = () => sb.client;
  return await avecEnv({ COPILOT_ETUDE_MARCHE_SEGMENTS: segments ? 'actif' : undefined }, async () =>
    (await appelerHandler(handlerPromoteur, { commune_insee: ASCAIN_DVF.insee, lat: ASCAIN_DVF.lat, lon: ASCAIN_DVF.lon, project_type: 'logement', ...extra }, fauxFetch({ reverse: REVERSE.ascain }))).corps);
}
/** Ce que MarchePage enregistre dans `study.marche` (prix_m2_ancien selon VITE_ETUDE_MARCHE_SEGMENTS). */
const etudeEnregistree = (corps: any, viteActif: boolean) => ({
  prix_m2_median: corps.core.dvf?.prix_m2_median ?? null,
  prix_m2_ancien: viteActif ? prixM2AncienPourEtude(corps, true) : corps.core.dvf?.prix_m2_median ?? null,
  raw_data: corps,
});
const brut = (prixAncienM2: number | undefined, detail: unknown) => ({
  foncier: { commune: '64065', surfaceTerrain: 1487, prixAcquisition: 300000 },
  conception: { surfacePlancher: 900, nbLogements: 12, nbNiveaux: 3, hauteurProjet: 10 },
  marche: { prixNeufM2: 5200, nbTransactionsDvf: 44, prixMoyenDvf: 5000, absorptionMensuelle: 2, prixAncienM2, ...(detail ? { prixAncienDetail: detail } : {}) },
  evaluation: { prixVenteM2: 5200 },
  bilan: { coutFoncier: 300000, coutTravaux: 1800000, chiffreAffaires: 4300000, margeNette: 400000, margeNettePercent: 9.3 },
});

Deno.test('MEP 28 · segments du marché allumés de bout en bout (Ascain) : market-study promoteur → étude → Bilan → Synthèse, jamais la médiane mêlée étiquetée « ancien »', async () => {
  const viteActif = etudeMarcheSegmentsActive({ VITE_ETUDE_MARCHE_SEGMENTS: 'actif' });
  na.equal(viteActif, true);
  // Contrôle, tout éteint : la médiane tous biens devient le « prix ancien » de la synthèse (production d'aujourd'hui).
  const off = await etudePromoteur(false, { type_projet: 'collectif' });
  const tous = off.core.dvf.prix_m2_median as number;
  na.ok(tous > 0);
  const tousFr = tous.toLocaleString('fr-FR');
  const eteint = etudeEnregistree(off, false);
  const sOff = JSON.stringify(generatePromoteurSynthese(brut(prixAncienPourSynthese(false, undefined, tous, eteint).prix, null) as any));
  na.ok(sOff.includes(`Prix médian DVF : ${tousFr} EUR/m².`), 'éteint : médiane mêlée affichée (comportement d’avant)');

  for (const [typeProjet, statut] of [['collectif', 'insuffisant'], ['maisons_groupees', 'ok'], [undefined, 'par_type']] as const) {
    const corps = await etudePromoteur(true, typeProjet ? { type_projet: typeProjet } : {});
    na.equal(corps.core.dvf.prix_m2_median, tous, 'même médiane, seule l’étiquette change');
    const constat = corps.insights.filter((i: any) => i.category === 'dvf').map((i: any) => i.message).join(' ');
    na.match(constat, /prix médian tous biens \(neuf et ancien mêlés\) — contexte/);
    const mi = corps.specific?.marche_immobilier ?? {};
    na.equal(mi.prix_m2_ancien_statut, statut, String(typeProjet));
    na.notEqual(mi.prix_m2_ancien, tous);
    // Étude enregistrée (MarchePage), puis Bilan (snapshot : médiane tous biens) et Synthèse (Évaluation et étude : médianes DVF).
    const etude = etudeEnregistree(corps, viteActif);
    na.notEqual(etude.prix_m2_ancien, tous);
    const pb = prixAncienPourBilan(viteActif, etude, tous);
    const ps = prixAncienPourSynthese(viteActif, tous, tous, etude);
    na.deepEqual(ps, pb);
    na.notEqual(pb.prix, tous, 'jamais la médiane tous biens');
    na.equal(pb.detail?.statut, statut);
    if (statut === 'ok') na.equal(pb.prix, mi.prix_m2_ancien); else na.equal(pb.prix, undefined);
    const s = generatePromoteurSynthese(brut(ps.prix, ps.detail) as any);
    const t = JSON.stringify(s);
    na.ok(!t.includes('Prix médian DVF'), `${typeProjet} : « Prix médian DVF » absent`);
    na.ok(!t.includes(`${tousFr} €/m²`) && !t.includes(`${tousFr} EUR/m²`), `${typeProjet} : médiane tous biens absente de la synthèse`);
    na.ok(!new RegExp(`[Aa]ncien[^"]{0,80}${tousFr.replace(/\s/g, '\\s')}`).test(t), `${typeProjet} : aucune médiane mêlée sous « ancien »`);
    na.ok(t.includes(pb.detail!.texte), `${typeProjet} : texte du segment repris`);
  }
});
