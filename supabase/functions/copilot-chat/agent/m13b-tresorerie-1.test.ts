// supabase/functions/copilot-chat/agent/m13b-tresorerie-1.test.ts
// M13B-TRESORERIE-1 — M13b « Trésorerie et TRI » livrable dans une mission à la carte (interrupteur
// COPILOT_MISSION_M13B_TRESORERIE, ÉTEINT par défaut ; grille : M13b « bientôt » tant qu'Albé ne l'ouvre pas dans Tarifs).
//   1. Cas Ascain de production (ff752070, 18/12/2026) : 12 logements, 875 m² SDP, CA 2 978 480 € HT, coût 2 792 871 € HT,
//      foncier saisi 100 000 € HT — calendrier, dépenses par période, financement, VAN, variante d'apport [H].
//   2. Saisies (apport, taux d'actualisation) ; VAN : convention.
//   3. Mission RÉELLE après ouverture de M13b dans une nouvelle grille (comme Albé dans Tarifs) : M13 → M13b → M17, M17 cite M13b ;
//      interrupteur éteint : M13b « impossible ici » (jamais vendu pour rien).
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test supabase/functions/copilot-chat/agent/m13b-tresorerie-1.test.ts
/* eslint-disable @typescript-eslint/no-explicit-any -- lecture libre des sorties dans les assertions */
// deno-lint-ignore-file no-explicit-any
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { VERSION_GRILLE, empreinteCatalogue, lignesCatalogue, moduleMission, type CodeModule } from '../../_shared/billing/catalogue.ts';
import { appliquerGrilleServeur, calculerNouvelleGrille, revenirAuCatalogueDuCode, validerChangements, type LigneServeur } from '../../_shared/billing/grilleDynamique.ts';
import { oublierCacheGrille } from '../../_shared/billing/grilleServeur.ts';
import { validerMessageBlocs, type Bloc } from '../../_shared/conversation/blocs.ts';
import { bilanProgramme, type EntreesProgramme } from '../../_shared/finance/bilan/programme.ts';
import { devisDeSelection, type ValidationMission } from '../../_shared/mission-carte/configurateur.ts';
import { PortFacturationMemoire, executerMission, type Executeurs, type ResultatModule } from '../../_shared/mission-carte/execution.ts';
import { INTERRUPTEUR_M13B_TRESORERIE, INTERRUPTEUR_M13_SANS_M06, INTERRUPTEUR_M17_SOUS_RESERVE, poursuiteM13SansM06 } from '../../_shared/mission-carte/sans-amont.ts';
import { CHAMP_LOGEMENTS_SOUHAITES } from './carte-programme.ts';
import { executeursReels, modulesImpossiblesServeur, prealablesReels, type AppelerOutil } from './mission-carte-reels.ts';
import { CHAMP_PRIX_SAISI } from './mission-carte-saisie.ts';
import { ligneTresorerieM13b } from './mission-carte-documents.ts';
import {
  PART_FONDS_PROPRES_A_VALIDER, TAUX_ACTUALISATION_FP_A_VALIDER, depensesParPeriode, entreesTresorerieDeM13, executeurM13b, prealableM13b, vanAnnuelle,
} from './mission-m13b.ts';

if (typeof process !== 'undefined') for (const k of [INTERRUPTEUR_M13_SANS_M06, INTERRUPTEUR_M17_SOUS_RESERVE, INTERRUPTEUR_M13B_TRESORERIE]) delete process.env[k];
afterEach(() => { revenirAuCatalogueDuCode(); oublierCacheGrille(); });

const T0 = Date.UTC(2026, 11, 18, 12, 0, 0);
const texteDe = (blocs: readonly Bloc[]) => blocs.map((b) => (b as any).markdown ?? JSON.stringify(b)).join('\n');
const X: Bloc = { type: 'texte', markdown: 'x' } as Bloc;

// ── 1. Cas Ascain de production ─────────────────────────────────────────────────────────────────────────────────────
/** Entrées du bilan M13 de ff752070 (programme souhaité 12 logements, prix ECLN 4 804 €/m² TTC, travaux au barème). */
const ASCAIN: EntreesProgramme = { sdpM2: 875.29, shabM2: 744, nombreLogements: 12, prixVenteEurM2: 4804, basePrixVente: 'TTC', foncierEur: null, coutTravauxEurM2Sdp: 2169.96, margeCiblePct: 10 };
function livresAscain(entrees: EntreesProgramme = ASCAIN, foncier = 100_000) {
  const b = bilanProgramme({ ...entrees, foncierEur: foncier }).bilan!;
  const d13 = { ...entreesTresorerieDeM13(entrees, foncier, true), bilan_programme: { data: { recettes_eur: b.ca_ht_eur, cout_total_eur: b.cout_total_eur, resultat_eur: b.resultat_eur } } };
  return new Map<CodeModule, ResultatModule>([['M13', { blocs: [X], artefacts: ['a'], donnees: d13 }], ['M01', { blocs: [X], artefacts: ['a'], donnees: { idu: '64065000AI0002' } }]]);
}
const ctx = (livres: Map<CodeModule, ResultatModule>, prealable?: unknown) => ({ ligne: {} as any, livres, ...(prealable ? { prealable } : {}), montrerPartiel: async () => {} }) as any;

test('Ascain (ff752070) : bilan de M13 rejoué à l’euro, puis besoin maximal, crédit, TRI et VAN, calendrier 3/6/3/18/24 mois', async () => {
  const b = bilanProgramme({ ...ASCAIN, foncierEur: 100_000 }).bilan!;
  assert.deepEqual([b.ca_ht_eur, b.cout_total_eur, b.resultat_eur], [2_978_480, 2_792_871, 185_609], 'montants de production');
  const res = await executeurM13b()(ctx(livresAscain()));
  assert.equal(validerMessageBlocs({ version: 1, blocs: res.blocs }).ok, true);
  const d = res.donnees as any;
  assert.equal(d.tresorerie.duree_operation_mois, 30);
  assert.equal(d.tresorerie.besoin_max_tresorerie_eur, 510_261);
  assert.equal(d.tresorerie.credit_max_encours_eur, 510_261);
  assert.equal(d.tresorerie.frais_financiers_eur, 27_976);
  assert.equal(d.tresorerie.tri_operation.valeur_pct, 37.2);
  assert.equal(d.tresorerie.tri_fonds_propres.valeur_pct, null, 'aucun apport saisi');
  // VAN de l'opération au taux du crédit du bilan (4 % [H]) ; aucune VAN des fonds propres sans apport.
  assert.deepEqual(d.van.operation, { taux_pct: 4, provenance: 'defaut_taux_credit', valeur_eur: 177_489 });
  assert.equal(d.van.fonds_propres, null);
  // Calendrier calé sur les durées du bilan : acte au mois 13 (3 + 6 + 3), livraison fin du mois 30.
  assert.deepEqual(d.calendrier.phases.map((x: any) => [x.cle, x.fin_mois - x.debut_mois, x.provenance]), [
    ['acquisition', 3, 'defaut'], ['permis', 6, 'defaut'], ['purge', 3, 'defaut'], ['travaux', 18, 'defaut'], ['commercialisation', 24, 'defaut'],
  ]);
  assert.equal(d.calendrier.mois_acte, 12);
  assert.equal(d.calendrier.livraison_mois, 30);
  // Dépenses par période : foncier payé à l'acte, rien d'encaissé avant les travaux, sommes = postes du bilan (à 2 € près, arrondis).
  const p = d.depenses_par_periode;
  assert.equal(p.length, 3);
  assert.equal(p[0].natures_eur.foncier, 0);
  assert.equal(p[0].encaissements_eur, 0);
  const tot = (k: string) => p.reduce((s: number, x: any) => s + x.natures_eur[k], 0);
  for (const [k, sec] of [['foncier', 'foncier'], ['travaux', 'travaux'], ['honoraires', 'honoraires'], ['taxes', 'taxes'], ['commercial', 'commercial']] as const) {
    assert.ok(Math.abs(tot(k) - b.totaux_sections_eur[sec]) <= 2, `${k} : ${tot(k)} / ${b.totaux_sections_eur[sec]}`);
  }
  assert.ok(Math.abs(p.reduce((s: number, x: any) => s + x.encaissements_eur, 0) - b.ca_ht_eur) <= 2, 'recettes = CA HT');
  assert.equal(d.financement.vefa_avant_livraison_eur, Math.round(b.ca_ht_eur * 0.95), '95 % au plus avant la livraison (R261-14)');
  assert.equal(d.financement.gfa_eur, null, 'GFA non saisie : à chiffrer, jamais supposée');
  // Variante d'apport [H] (bilan de M13 intact) : 10 % du coût total, TRI et VAN des fonds propres.
  assert.equal(PART_FONDS_PROPRES_A_VALIDER, 10);
  assert.equal(TAUX_ACTUALISATION_FP_A_VALIDER, 15);
  assert.equal(d.variante_fonds_propres.apport_eur, 279_287);
  assert.equal(d.variante_fonds_propres.tri_fonds_propres.valeur_pct, 32.01);
  assert.equal(d.variante_fonds_propres.van_fonds_propres.valeur_eur, 80_135);
  assert.ok(d.variante_fonds_propres.frais_financiers_eur < d.tresorerie.frais_financiers_eur);
  const md = texteDe(res.blocs);
  for (const re of [/VAN de l’opération \(à 4 % par an, taux du crédit du bilan \[H\]\) \| 177 489 €/, /\*\*Plan de financement\*\*/, /\| Crédit promoteur \(encours maximal\) \| 510 261 €/,
    /\| Garantie financière d’achèvement \(coût\) \| à chiffrer/, /\| Purge des recours des tiers et du retrait \| mois 10 à 12 \| 3 mois \| \[H\]/, /Acte d’acquisition \(foncier payé\) au mois 13/,
    /\*\*Dépenses et recettes par période\*\*/, /dont 3 929 € de portage du foncier/, /Variante indicative — apport de fonds propres de 10 % du coût total \[H\]/,
    /ce n’est PAS le bilan de M13/, /Plafond 70 % à la mise hors d’eau : non vérifiable/, /\| 31 \| 148 924 €/, /taux d’actualisation : valeurs \[H\] sauf saisie/]) assert.match(md, re);
  assert.ok(md.length <= 19_000);
});

test('saisies : apport 300 000 € et taux d’actualisation → VAN des fonds propres au taux saisi, pas de variante ; valeurs illisibles dites', async () => {
  const livres = livresAscain();
  const pre = await prealableM13b({ ligne: {} as any, livres, saisies: { fonds_propres_eur: 300_000, taux_actualisation_projet_pct: 8, taux_actualisation_fonds_propres_pct: 12, garantie_financiere_achevement_pct_ca_ht: 1 } });
  assert.equal((pre as any).tauxActualisationProjetPct, 8);
  assert.equal((pre as any).tauxActualisationFpPct, 12);
  const res = await executeurM13b()(ctx(livres, pre));
  const d = res.donnees as any;
  assert.equal(d.van.operation.taux_pct, 8);
  assert.equal(d.van.operation.provenance, 'utilisateur');
  assert.equal(d.van.fonds_propres.taux_pct, 12);
  assert.equal(d.van.fonds_propres.provenance, 'utilisateur');
  assert.equal(d.variante_fonds_propres, undefined, 'apport saisi : aucune variante');
  assert.ok(d.tresorerie.tri_fonds_propres.valeur_pct !== null);
  assert.equal(d.financement.gfa_eur, Math.round(2_978_480 * 0.01), 'GFA saisie 1 % du CA HT');
  const md = texteDe(res.blocs);
  assert.match(md, /VAN de l’opération \(à 8 % par an, taux saisi\)/);
  assert.match(md, /\(à 12 % par an, taux saisi\)/);
  assert.doesNotMatch(md, /Variante indicative/);
  assert.doesNotMatch(md, /Frais financiers expliqués/, 'explication du bilan sans saisies : pas montrée à côté d’un autre coût');
  const pre2 = await prealableM13b({ ligne: {} as any, livres, saisies: { taux_actualisation_projet_pct: 400 } });
  assert.deepEqual((pre2 as any).invalides, ['taux_actualisation_projet_pct']);
});

test('VAN : mois 0 non actualisé, taux mensuel équivalent au taux annuel (même convention que le TRI annualisé)', () => {
  const flux = [-100, ...new Array(11).fill(0), 110];
  assert.equal(vanAnnuelle(flux, 10), 0);
  assert.equal(vanAnnuelle([-100, 0, 0], 5), -100);
  assert.equal(vanAnnuelle([1000], 50), 1000);
  const p = depensesParPeriode([{ encaissements: 0, fraisFinanciers: 1, decaissementsParNature: { foncier: 5 } }, { encaissements: 7, fraisFinanciers: 0, decaissementsParNature: null }], 1, 2);
  assert.deepEqual(p.map((x) => [x.de, x.a, x.encaissements_eur, x.natures_eur.foncier, x.frais_financiers_eur]), [[0, 1, 0, 5, 1], [1, 2, 7, 0, 0]]);
});

// ── 3. Mission réelle, grille ouverte comme Albé dans Tarifs ───────────────────────────────────────────────────────────
const commeEnBase = (l: readonly object[]) => l.map((x) => ({ ...x, prix_ht_eur: String((x as { prix_ht_eur: number }).prix_ht_eur) })) as LigneServeur[];
function ouvrirM13b(): void {
  const n = calculerNouvelleGrille({ version: VERSION_GRILLE, empreinte: empreinteCatalogue(), lignes: commeEnBase(lignesCatalogue()) },
    validerChangements([{ genre: 'module_mission', code: 'M13b', champ: 'statut', valeur: 'disponible' }]), '2026-12-z');
  assert.equal(appliquerGrilleServeur(n.version, n.empreinte, commeEnBase(n.lignes)).ok, true);
}
const ACTIF = (...noms: string[]) => (k: string) => (noms.includes(k) ? 'actif' : undefined);
const aucunOutil: AppelerOutil = async (nom) => ({ status: 'error', message: `outil indisponible dans le test (${nom})` });
const R = (donnees: Record<string, unknown>): ResultatModule => ({ blocs: [X], artefacts: ['double'], donnees });
const M01 = { idu: '64065000AI0001', lat: 43.3484, lng: -1.6215, code_insee: '64065', contenance_m2: 66, commune: 'Ascain', adresse: '64065000AI0001' };
const M03 = { statut_global: 'a_verifier_professionnel', zone: 'UC', sdp_brute_m2: 0, enveloppe_statut: 'partielle', niveaux: 2, emprise_max_m2: 0, surface_terrain_m2: 66, hauteur_max_m: 7,
  limites: ['L\'emprise bâtie est plafonnée à 0 m² par la règle « Reculs ».'], manquants: ['règle de hauteur relative à la voie (alignement opposé) : non calculée'] };

test('grille ouverte (M13b « disponible ») + interrupteur ALLUMÉ : mission M13 → M13b → M17, M13b livré, M17 le cite', async () => {
  ouvrirM13b();
  assert.equal(moduleMission('M13b')?.statutOffre, 'disponible');
  assert.ok(!modulesImpossiblesServeur({ urbanisme: true, risques: true, dvf: true }, ACTIF(INTERRUPTEUR_M13B_TRESORERIE)).some((x) => x.code === 'M13b'));
  const reels = executeursReels({
    appeler: aucunOutil, adresse: null, lire: () => undefined, urbaChiffres: true, m06Question: true, plafondSaisi: true, gardeEmprise: true,
    carteProgramme: true, coherence: false, urbaMixite: false, m13Chiffrage: false, chiffrageControle: false, m06m13Robustes: false, m17SousReserve: true, m13bTresorerie: true,
  });
  assert.ok(reels.M13b, 'exécutant M13b branché');
  const ex: Executeurs = { M01: async () => R(M01), M03: async () => R(M03), M04: async () => R({}), M05: async () => R({}), M06: reels.M06, M13: reels.M13, M13b: reels.M13b, M17: reels.M17 };
  const pre = prealablesReels(aucunOutil, { repliEcln: false, urbaChiffres: true, m06Question: true, urbaMixite: false, prixFoncier: false, coherence: false, carteProgramme: true, m06m13Robustes: false, m13bTresorerie: true });
  const SEL: CodeModule[] = ['M01', 'M03', 'M04', 'M05', 'M06', 'M13', 'M13b', 'M17'];
  const devis = devisDeSelection(SEL, { maintenant: T0 });
  assert.ok(devis.lignes.some((l) => l.code === 'M13b'), 'M13b dans le devis');
  const ordre = devis.lignes.map((l) => l.code);
  assert.ok(ordre.indexOf('M13') < ordre.indexOf('M13b') && ordre.indexOf('M13b') < ordre.indexOf('M17'), ordre.join(','));
  const validation: ValidationMission = { missionId: 'mc-m13b-1', selection: SEL, totalJetons: devis.total_jetons, versionGrille: devis.version_grille, empreinteCatalogue: devis.empreinte_catalogue };
  const rapport = await executerMission({
    devis, validation, executeurs: ex, prealables: pre, port: new PortFacturationMemoire(100_000, () => T0), maintenant: T0,
    saisies: { [CHAMP_LOGEMENTS_SOUHAITES]: 12, [CHAMP_PRIX_SAISI]: 4200 }, sansAmont: poursuiteM13SansM06(ACTIF(INTERRUPTEUR_M13_SANS_M06)), sousReserve: ['M13b', 'M17'],
  } as any);
  const ligne = (c: string) => rapport.bilan!.lignes.find((x) => x.code === c)!;
  assert.equal(ligne('M13').statut, 'livre');
  assert.equal(ligne('M13b').statut, 'livre');
  assert.equal(ligne('M17').statut, 'livre');
  const d = rapport.donneesLivrees!.M13b as any;
  assert.ok(d.tresorerie.besoin_max_tresorerie_eur > 0);
  assert.ok(d.van.operation.valeur_eur !== undefined);
  assert.ok(d.programme_non_verifie, 'M13 sans M06 : même réserve que le dossier banque');
  const b13b = rapport.emissions.filter((x) => x.code === 'M13b').flatMap((x) => x.blocs);
  assert.match(texteDe(b13b), /Plan de trésorerie mensuel — SOUS RÉSERVE/);
  const m17 = texteDe(rapport.emissions.filter((x) => x.code === 'M17').flatMap((x) => x.blocs));
  assert.match(m17, /\| Trésorerie et TRI \| besoin maximal [\d  ]+ €, encours maximal du crédit/);
  assert.match(m17, /Trésorerie et TRI — calcul Mimmoza/);
});

test('grille ouverte mais interrupteur ÉTEINT : M13b « impossible ici » (jamais vendu pour rien) ; M17 sans M13b livré : aucune ligne', () => {
  ouvrirM13b();
  const imp = modulesImpossiblesServeur({ urbanisme: true, risques: true, dvf: true }, () => undefined);
  assert.equal(imp.find((x) => x.code === 'M13b')?.raison, 'plan de trésorerie pas encore ouvert sur le serveur');
  assert.equal(executeursReels({ appeler: aucunOutil, adresse: null, lire: () => undefined }).M13b, undefined);
  assert.deepEqual(ligneTresorerieM13b({ livres: new Map() }), []);
  assert.deepEqual(ligneTresorerieM13b({ livres: new Map([['M13b', { blocs: [], artefacts: [], donnees: { tresorerie: { besoin_max_tresorerie_eur: 1 } } }]]) as any }), [], 'non livré : rien');
});
