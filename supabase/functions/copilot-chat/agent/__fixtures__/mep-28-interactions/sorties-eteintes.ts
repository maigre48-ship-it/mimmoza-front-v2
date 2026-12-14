// supabase/functions/copilot-chat/agent/__fixtures__/mep-28-interactions/sorties-eteintes.ts
// =============================================================================
// MEP 28 — sorties du serveur et du site touchées par les branches de la MEP 28 (constats-mep27-1, arret-dependants-1,
// mixite-suite-2 avec mixite-suite-1, garde-chiffres-2, marche-melanges-4 avec marche-melanges-3 et cadastre-marche-2),
// calculées TOUS LES INTERRUPTEURS ÉTEINTS (COPILOT_MISSION_ARRET_DEPENDANTS, COPILOT_GARDE_CHIFFRES_LIBELLE nouveaux ;
// COPILOT_URBA_MIXITE, COPILOT_ETUDE_MARCHE_SEGMENTS, COPILOT_CADASTRE_CACHE, COPILOT_GARDE_CHIFFRES,
// COPILOT_VARIANTES_PRIX_NEUF_STRICT dont le comportement allumé change ; VITE_ETUDE_MARCHE_SEGMENTS côté site).
// N'utilise QUE des fonctions qui existent déjà dans mep-27-essai (085bc8d0) : le même fichier, lancé sur mep-27-essai, a
// produit `eteint-mep27.json` (empreinte SHA-256 et taille du JSON de chaque sortie) ; mep-28-interactions.test.ts
// recalcule et compare. Aucun réseau (fetch et Supabase simulés), aucune base, aucun modèle.
// Données : synthèse RÉELLE d'Ascain (banc), texte RÉEL d'UC 2, réponse réelle de l'essai d'Ascain (GARDE-CHIFFRES-1),
// extrait DVF RÉEL d'Ascain ; prix, coûts, foncier, IDU de mission : nombres et valeurs de TEST.
// Régénérer la référence (sur mep-27-essai seulement, jamais sur la branche testée) :
//   MEP28_ECRIRE=1 node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs supabase/functions/copilot-chat/agent/__fixtures__/mep-28-interactions/sorties-eteintes.ts
// =============================================================================
/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/ban-ts-comment -- sorties libres, comparées en JSON ; modules .mjs du banc */
// deno-lint-ignore-file no-explicit-any
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { calculerVariantesSourcees, type SortieDuTour } from '../../variantes-sources.ts';
import { gardeChiffres } from '../../garde-chiffres.ts';
import { executeursReels, prealablesReels } from '../../mission-carte-reels.ts';
import { CHAMP_PROJET_BATI, programmeConfirme, valeurDuChamp } from '../../mission-carte-saisie.ts';
import { extraireRegles } from '../../../../_shared/urbanisme/regles.ts';
import { pagesAscainUC } from '../../../../_shared/urbanisme/fixtures/jeux.ts';
import type { CodeModule } from '../../../../_shared/billing/catalogue.ts';
import {
  PortFacturationMemoire, executerMission, reprendreMission, type Executeurs, type ResultatModule,
} from '../../../../_shared/mission-carte/execution.ts';
import { basculerModule, devisDeSelection, selectionDuPack } from '../../../../_shared/mission-carte/configurateur.ts';
import { blocsDuRapport } from '../../../../_shared/mission-carte/recapitulatif.ts';
import { chercherReseau } from '../../../../_shared/mission-carte/parcelle-cadastrale.ts';
// @ts-ignore module .mjs du banc
import { appeler as appelerHandler, chargerHandler, fauxFetch, fauxSupabase, REVERSE } from '../../../../_shared/commune/__banc__/banc.mjs';
// @ts-ignore module .mjs
import { servir } from '../../../../market-study-investisseur-v1/marche-donnees-1.faux.mjs';
import { extraitReel, ASCAIN as ASCAIN_DVF } from '../../../../_shared/marche/__fixtures__/dvf-reel.ts';
import { versVueDvf } from '../../../../_shared/marche/__fixtures__/vue-dvf.ts';
import { generatePromoteurSynthese } from '../../../../../../src/spaces/promoteur/services/generatePromoteurSynthese.ts';

/** Interrupteurs retirés de l'environnement pendant le calcul (tous éteints). */
export const INTERRUPTEURS_MEP28 = [
  'COPILOT_MISSION_ARRET_DEPENDANTS', 'COPILOT_GARDE_CHIFFRES_LIBELLE', 'COPILOT_URBA_MIXITE', 'COPILOT_ETUDE_MARCHE_SEGMENTS',
  'COPILOT_CADASTRE_CACHE', 'COPILOT_GARDE_CHIFFRES', 'COPILOT_VARIANTES_PRIX_NEUF_STRICT', 'VITE_ETUDE_MARCHE_SEGMENTS',
] as const;

type Obj = Record<string, unknown>;
const lire = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');
const ASCAIN = JSON.parse(lire('../faisa-variantes-1/urbanisme-64065000AP0350.json'));
const TEXTE_ASCAIN = lire('../garde-chiffres-1/ascain-essai-1.txt');
// Règle d'UC 2 telle que plu-reglement-v1 la rend ALLUMÉ, SANS le cas de la réhabilitation (ajouté par mixite-suite-1 à la
// lecture) : l'entrée de M03 est ainsi la même sur les deux branches ; seules les sorties calculées sont comparées.
const MIXITE_UC2 = () => { const m = { ...((extraireRegles({ pages: pagesAscainUC(), zone: 'UC', document: { libelle: 'PLU Ascain', url: null }, lectureMixite: true } as never).mixite ?? {}) as Obj) }; delete m.rehabilitation; return m; };
const syn = (data: unknown): SortieDuTour => ({ name: 'synthese_urbanisme', output: { status: 'ok', source: 'synthese_urbanisme', data } });
const DEMANDE = 'Propose trois programmes possibles et dis-moi lequel tu recommandes.';
const MARCHE: SortieDuTour = { name: 'get_etude_marche', output: { status: 'ok', source: 'market-study', data: { marche_dvf: { nb_transactions: 128, prix_m2_median: 4931, perimetre: 'commune', segments: 'neuf_et_ancien_melanges' } } } }; // TEST
const COUT: SortieDuTour = { name: 'get_couts_construction', output: { status: 'ok', source: 'couts', data: { cout_eur_m2_sdp: 2145 } } }; // TEST
const LLS: SortieDuTour = { name: 'get_besoin_logements_sociaux', output: { status: 'ok', source: 'besoin-logements-sociaux', data: { taux_lls_pct: 9.59, taux_cible_pct: 25, deficit_logements: 358 } } }; // TEST

// ── Mission à la carte (port en mémoire) : M13 en panne, premier passage et reprise ──
const T0 = Date.UTC(2026, 11, 14, 10, 0, 0);
const AP0350 = '64065000AP0350';
const SEL = basculerModule(selectionDuPack('faisabilite'), 'M17', true).selection as CodeModule[];
const DEVIS = devisDeSelection(SEL, { maintenant: T0 });
const V = { missionId: 'mc-fictif-mep28', selection: SEL, totalJetons: DEVIS.total_jetons, versionGrille: DEVIS.version_grille, empreinteCatalogue: DEVIS.empreinte_catalogue, adresse: '1 rue FICTIVE, 64310 Ascain' };
const livre = (donnees: Obj): ResultatModule => ({ blocs: [], artefacts: ['double'], donnees });
const appelerAucun = (() => Promise.reject(new Error('aucun outil'))) as never;
const dvfVide = (() => Promise.resolve({ status: 'error', message: 'aucune étude (double de test)' })) as never;
const m06Base: Obj = { sdp_m2: 1190, shab_m2: 1011.5, logements: 16 };
const donnees = (m03: Obj): Record<string, Obj> => ({ M01: { idu: AP0350, code_insee: '64065', lat: null, lng: null }, M03: m03, M04: {}, M05: {} });
function executeurs(m06: Obj, m03: Obj = {}): Executeurs {
  const ex: Executeurs = Object.fromEntries(SEL.map((code) => [code, () => Promise.resolve(livre(code === 'M06' ? m06 : donnees(m03)[code] ?? {}))]));
  ex.M13 = executeursReels({ appeler: appelerAucun, adresse: null, m13Chiffrage: false } as never).M13!;
  return ex;
}
const etats = (port: PortFacturationMemoire) => Object.fromEntries((['M13', 'M17'] as CodeModule[]).map((c) => [c, port.etat(c) ?? null]));
async function reprise(o: { m06: Obj; m03?: Obj; saisies: Obj; remplacerM06?: Obj; appelerReprise?: unknown }) {
  const port = new PortFacturationMemoire(5000, () => T0);
  const r1 = await executerMission({ devis: DEVIS, validation: V, executeurs: executeurs(o.m06, o.m03), prealables: prealablesReels(dvfVide), port, maintenant: T0 });
  const livres = new Map(Object.entries((port.attente?.reprise.livres ?? {}) as Record<string, ResultatModule>)) as Map<CodeModule, ResultatModule>;
  if (o.remplacerM06) livres.set('M06', livre(o.remplacerM06));
  let r2: unknown;
  try {
    r2 = await reprendreMission({ devis: DEVIS, livres, executeurs: executeurs(o.remplacerM06 ?? o.m06, o.m03), prealables: prealablesReels((o.appelerReprise ?? dvfVide) as never), port, maintenant: T0, saisies: o.saisies });
  } catch (e) { r2 = { rejet: String((e as Error).message) }; }
  return { r1: { statut: r1.statut, enAttente: r1.enAttente, saisie: r1.saisie ?? null }, r2, etats: etats(port), operations: port.operations, solde: port.soldeRestant };
}
async function premierPassagePanne() {
  const port = new PortFacturationMemoire(5000, () => T0);
  const r = await executerMission({ devis: DEVIS, validation: V, executeurs: executeurs({ sdp_m2: null }), port, maintenant: T0 });
  return { r, recap: blocsDuRapport(DEVIS, r, { fictif: false, missionId: 'mc-mep28' }), etats: etats(port), operations: port.operations };
}
const BATI = { ...m06Base, terrain_bati: true };

// ── Garde des chiffres (essai d'Ascain, sorties reconstituées comme dans garde-chiffres-2.test.ts) ──
const ENTREE_60: any = {
  surface_terrain_m2: 1487,
  prix_vente_neuf_eur_m2: { valeur: 4931, base: 'TTC', source: 'get_etude_marche' },
  cout_travaux_eur_m2_sdp: { valeur: 2145, source: 'get_couts_construction' },
  mixite_sociale: { part_lls_pct: 60, a_partir_de_logements: 4, article: 'UC 2', page: 24 },
};
const sortiesGarde = () => {
  const comparer = { name: 'comparer_trois_programmes', output: { status: 'ok', data: calculerVariantesSourcees(ENTREE_60, { sorties: [syn(ASCAIN.synthese), MARCHE, COUT], textes_utilisateur: [DEMANDE] } as never) } };
  return [syn(ASCAIN.synthese), MARCHE, COUT, LLS, comparer].map((s) => ({ output: s.output }));
};

// ── market-study (promoteur, investisseur) : handler complet, Supabase simulé, extrait DVF RÉEL d'Ascain ──
const VENTES = versVueDvf(extraitReel('ascain-64065-extrait.csv'));
const sansHorloge = (c: unknown) => JSON.parse(JSON.stringify(c, (k, v) => (['generated_at', 'timings', 'duration_ms', 'elapsed_ms'].includes(k) ? undefined : v)));
const handlers = new Map<string, unknown>(); // un import par fonction (le banc capture le handler au premier import)
/** Handler d'une fonction market-study chargé une seule fois (partagé avec mep-28-interactions.test.ts). */
export async function handlerDe(fonction: string): Promise<unknown> {
  if (!handlers.has(fonction)) handlers.set(fonction, await chargerHandler(new URL(`../../../../${fonction}/index.ts`, import.meta.url).href));
  return handlers.get(fonction);
}
async function marketStudy(fonction: string, extra: Obj = {}) {
  const handler = await handlerDe(fonction);
  const sb = fauxSupabase((q: any) => {
    if (q.table !== 'dvf') return { data: [] };
    const r = servir(q, VENTES, { maxRows: 1000 });
    const cols = String(q.select ?? '*').split(',').map((c: string) => c.trim());
    return { ...r, data: r.data && !cols.includes('*') ? r.data.map((l: any) => Object.fromEntries(cols.map((c: string) => [c, l[c]]))) : r.data };
  });
  (globalThis as any).__bancSupabase = () => sb.client;
  const r = await appelerHandler(handler, { commune_insee: ASCAIN_DVF.insee, lat: ASCAIN_DVF.lat, lon: ASCAIN_DVF.lon, project_type: 'logement', ...extra }, fauxFetch({ reverse: REVERSE.ascain }));
  return { statut: r.statut ?? r.status ?? null, corps: sansHorloge(r.corps), requetes: sb.requetes };
}

// ── Cadastre : M01 par référence (chercherReseau), fetch simulé ──
async function cadastreEteint() {
  const avant = globalThis.fetch;
  let n = 0;
  (globalThis as any).fetch = (url: string) => { n++; return Promise.resolve(new Response(JSON.stringify({ type: 'FeatureCollection', features: [{ properties: { idu: AP0350 }, url }] }), { status: 200 })); };
  try {
    const url = 'https://apicarto.ign.fr/api/cadastre/parcelle?code_insee=64065&section=AP&numero=0350';
    const a = await (await chercherReseau(url) as Response).text();
    const b = await (await chercherReseau(url) as Response).text();
    return { appels: n, a, b };
  } finally { (globalThis as any).fetch = avant; }
}

// ── Synthèse promoteur (site) sans détail de prix ancien : texte d'avant ──
const brut = (prixAncienM2: number | undefined) => ({
  foncier: { commune: '64065', surfaceTerrain: 1200, prixAcquisition: 300000 },
  conception: { surfacePlancher: 900, nbLogements: 12, nbNiveaux: 3, hauteurProjet: 10 },
  marche: { prixNeufM2: 5200, nbTransactionsDvf: 44, prixMoyenDvf: 5000, absorptionMensuelle: 2, ...(prixAncienM2 !== undefined ? { prixAncienM2 } : {}) },
  evaluation: { prixVenteM2: 5200 },
  bilan: { coutFoncier: 300000, coutTravaux: 1800000, chiffreAffaires: 4300000, margeNette: 400000, margeNettePercent: 9.3 },
});
const syntheseStable = (s: unknown) => JSON.parse(JSON.stringify(s, (k, v) => (['id', 'generatedAt', 'createdAt', 'updatedAt', 'dateEtude', 'dateGeneration', 'date', 'horodatage'].includes(k) ? undefined : v)));

/** Toutes les sorties comparées, dans un ordre fixe. */
export async function sortiesEteintes(): Promise<Obj> {
  const mixite = MIXITE_UC2();
  return {
    mission_premier_passage_panne_m13: await premierPassagePanne(),
    mission_reprise_panne_m13_prix_neuf: await reprise({ m06: { sdp_m2: null }, saisies: { prix_vente_neuf_ht_m2: 5200 } }),
    mission_reprise_bati_dvf_en_panne: await reprise({ m06: BATI, remplacerM06: programmeConfirme(livre(BATI), { type: 'demolition_reconstruction' } as never)!.donnees as Obj, saisies: {}, appelerReprise: () => Promise.reject(new Error('réseau coupé (double de test)')) }),
    mission_reprise_m03_mixite_bati: await reprise({ m06: BATI, m03: { mixite }, saisies: { prix_vente_neuf_ht_m2: 5200 } }),
    mission_reprise_m03_mixite_livree: await reprise({ m06: m06Base, m03: { mixite }, saisies: { prix_vente_neuf_ht_m2: 5200 } }),
    saisie_projet_bati_rehabilitation: valeurDuChamp(CHAMP_PROJET_BATI, 'Réhabilitation de 600 m² de SDP'),
    saisie_projet_bati_construction_neuve: valeurDuChamp(CHAMP_PROJET_BATI, 'construction neuve'),
    saisie_projet_bati_demolition: valeurDuChamp(CHAMP_PROJET_BATI, 'démolition-reconstruction de 1 200 m² de SDP'),
    regles_ascain_uc_sans_mixite: extraireRegles({ pages: pagesAscainUC(), zone: 'UC', document: { libelle: 'PLU Ascain', url: null } }),
    variantes_ascain_mixite_lue: calculerVariantesSourcees(ENTREE_60, { sorties: [syn({ ...ASCAIN.synthese, mixite }), MARCHE, COUT], textes_utilisateur: [DEMANDE, 'Réhabilitation du bâtiment existant.'] } as never),
    garde_ascain_essai: gardeChiffres({ texteModele: TEXTE_ASCAIN, sortiesOutils: sortiesGarde(), messages: [{ role: 'user', content: DEMANDE }] } as never),
    garde_ascain_sans_affirmation: gardeChiffres({ texteModele: TEXTE_ASCAIN.replace(/Mixité sociale 60 % LLS confirmée[^\n]*\n/, ''), sortiesOutils: sortiesGarde(), messages: [{ role: 'user', content: DEMANDE }] } as never),
    market_study_promoteur_ascain: await marketStudy('market-study-promoteur-v1'),
    market_study_promoteur_ascain_collectif: await marketStudy('market-study-promoteur-v1', { type_projet: 'collectif' }),
    market_study_investisseur_ascain: await marketStudy('market-study-investisseur-v1'),
    cadastre_m01_reference: await cadastreEteint(),
    synthese_promoteur_prix_ancien: syntheseStable(generatePromoteurSynthese(brut(4911) as never)),
    synthese_promoteur_sans_prix_ancien: syntheseStable(generatePromoteurSynthese(brut(undefined) as never)),
  };
}

/** Empreinte de chaque sortie : SHA-256 et taille de son JSON. */
export function empreintes(s: Obj): Record<string, { sha256: string; octets: number }> {
  return Object.fromEntries(Object.entries(s).map(([k, v]) => {
    const j = JSON.stringify(v);
    return [k, { sha256: createHash('sha256').update(j).digest('hex'), octets: Buffer.byteLength(j) }];
  }));
}

if (process.env.MEP28_ECRIRE === '1') {
  for (const k of INTERRUPTEURS_MEP28) delete process.env[k];
  const s = await sortiesEteintes();
  const e = empreintes(s);
  writeFileSync(new URL('./eteint-mep27.json', import.meta.url), JSON.stringify({ origine: 'mep-27-essai 085bc8d0, sorties-eteintes.ts', empreintes: e }, null, 1) + '\n');
  if (process.env.MEP28_DETAIL) writeFileSync(process.env.MEP28_DETAIL, JSON.stringify(s, null, 1));
  console.log('eteint-mep27.json écrit :', Object.keys(e).length, 'sorties');
}
