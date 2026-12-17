// supabase/functions/copilot-chat/agent/grille-h-1.test.ts
// GRILLE-H-1 (15/12/2026) — activation de la vente de M14 (images) et M15 (film à 149 € HT) PAR-DESSUS la grille réelle de
// production 2026-12-e (= 2026-12-c + M07 « disponible », publiée par Albé depuis Administration › Tarifs), SANS
// migration : publication de changements de statut (et du libellé de l'acte film) depuis l'administration.
//   1. la production est reconstruite à l'empreinte près (2026-12-d 9437faad, 2026-12-e 00769846, lues en base le 15/12) ;
//   2. la publication suivante s'appelle 2026-12-i (2026-12-f / -g / -h réservés par le code), M07 reste ouvert,
//      M08 / M09 / M12 restent « bientôt », M14 149 € la vue (590 € les 5), M15 149 € HT ;
//   3. grille publiée = grille UNIQUE du devis (GRILLE_PUBLIEE_UNIQUE) : configurateur → validation dans 2026-12-i ;
//      M14 / M15 « impossibles ici » tant que leur exécutant n'est pas ouvert, jamais vendus pour rien ;
//   4. exécution des rendus : PC d'Albé (file studio_jobs), JAMAIS RunPod sans clé ni souhait explicite — prouvé par le
//      code (graphe d'imports) et par la commande d'image de bout en bout (exécutants simulés, aucun réseau).
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test supabase/functions/copilot-chat/agent/grille-h-1.test.ts
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, test } from 'node:test';
import {
  GRILLE_2026_12_H_ACTIVE, GRILLE_PUBLIEE_UNIQUE, VERSION_GRILLE, empreinteCatalogue, grillePublieeEnVigueur, grilleUniqueActive,
  lignesCatalogue, moduleMission, type CodeModule,
} from '../../_shared/billing/catalogue.ts';
import { VERSION_GRILLE_FILM } from '../../_shared/billing/grille-film.ts';
import { VERSION_GRILLE_IMAGES } from '../../_shared/billing/grille-images.ts';
import { VERSION_GRILLE_H } from '../../_shared/billing/grille-2026-12-h.ts';
import {
  VERSIONS_RESERVEES, appliquerGrilleServeur, calculerNouvelleGrille, revenirAuCatalogueDuCode, validerChangements, versionSuivante,
  type LigneServeur, type NouvelleGrille,
} from '../../_shared/billing/grilleDynamique.ts';
import { oublierCacheGrille } from '../../_shared/billing/grilleServeur.ts';
import { validerMessageBlocs, type Bloc, type BlocConfigurateurMission } from '../../_shared/conversation/blocs.ts';
import { devisDeSelection, etatOffre, grilleDuBloc, messageValidation } from '../../_shared/mission-carte/configurateur.ts';
import { BaseFictive } from '../../_shared/mission-carte/__outils__/baseFictive.ts';
import type { Chercher } from '../../_shared/mission-carte/parcelle-cadastrale.ts';
import { ExecuteurPcAlbe, ExecuteurRunPod, choisirExecuteur, configRunPodDepuis } from '../../_shared/rendu/executeurs.ts';
import type { DependancesCommande, PortCommandes } from '../../_shared/rendu/commande.ts';
import { statutModuleImage } from '../../_shared/rendu/venteImages.ts';
import { traiterCommandeImageVerrouillee } from '../../commande-image-v1/handler.ts';
import { FICTIF, pagesAscainUC, rectangle, texteMarque } from '../../_shared/urbanisme/fixtures/jeux.ts';
import { construireSynthese } from '../../_shared/urbanisme/synthese.ts';
import { blocContraintes } from '../../_shared/urbanisme/bloc.ts';
import { executerSyntheseUrbanisme, type SourcesUrbanisme } from './urbanisme.ts';
import { actionMissionDuMessage, executerOutilMissionCarte } from './mission-carte.ts';
import { dependancesReelles, type AppelerOutil, type SortieOutilChat } from './mission-carte-reels.ts';
import { avecMissionM07 } from './mission-m07.ts';
import { avecMissionFilm } from './mission-film.ts';
import { avecMissionImages } from './mission-images.ts';
import { FONCTION_COMMANDE_IMAGE } from './commande-image.ts';

const ICI = dirname(fileURLToPath(import.meta.url));
const FONCTIONS = resolve(ICI, '../..');
const T0 = Date.UTC(2026, 11, 15, 18, 0, 0);
const U = '00000000-0000-4000-8000-0000000004a1';
const ADRESSE = '1 rue FICTIVE, 64310 Ascain';
const IDU = '64065000AB0001';
const AUTH = { userId: U, authHeader: 'Bearer FICTIF' };
/** Versions présentes en base le 15/12/2026 (SELECT de billing_catalogue_versions). */
const EN_BASE = ['2026-12-a', '2026-12-b', '2026-12-c', '2026-12-d', '2026-12-e'];
/** Empreintes lues en base le 15/12/2026 (publications d'Albé depuis Administration › Tarifs). */
const EMPREINTE_D = '9437faad';
const EMPREINTE_E = '00769846';
/** Publication proposée par GRILLE-H-1 (Administration › Tarifs, 3 changements, aucune migration). */
const LIBELLE_FILM_FULL_HD = 'Film 60 s Full HD 1080p';
const CHANGEMENTS_H1 = [
  { genre: 'module_mission', code: 'M14', champ: 'statut', valeur: 'disponible' },
  { genre: 'module_mission', code: 'M15', champ: 'statut', valeur: 'disponible' },
  { genre: 'acte_euros', code: 'film_60s', champ: 'libelle', valeur: LIBELLE_FILM_FULL_HD },
];

const commeEnBase = (l: readonly object[]) => l.map((x) => ({ ...x, prix_ht_eur: String((x as { prix_ht_eur: number }).prix_ht_eur) })) as LigneServeur[];
const actuelle = () => ({ version: VERSION_GRILLE, empreinte: empreinteCatalogue(), lignes: commeEnBase(lignesCatalogue()) });
/** Publication depuis Administration › Tarifs (calcul d'admin-tarifs-v1 + application par grilleServeur). */
function publier(changements: readonly object[], version: string): NouvelleGrille {
  const n = calculerNouvelleGrille(actuelle(), validerChangements(changements), version);
  assert.equal(appliquerGrilleServeur(n.version, n.empreinte, commeEnBase(n.lignes)).ok, true);
  return n;
}
const M07_OUVERT = [{ genre: 'module_mission', code: 'M07', champ: 'statut', valeur: 'disponible' }];
/** Production du 15/12 : 2026-12-e (même publication que 2026-12-d, refaite après « Réactiver 2026-12-c »). */
const productionE = () => publier(M07_OUVERT, '2026-12-e');
const grilleI = () => { productionE(); return publier(CHANGEMENTS_H1, versionSuivante(EN_BASE, new Date(T0))); };

afterEach(() => { revenirAuCatalogueDuCode(); oublierCacheGrille(); });

// ── 1. Versions ──────────────────────────────────────────────────────────────

test('versions réservées = grilles du code sans ligne en base (film, images, h) ; après 2026-12-e vient 2026-12-i', () => {
  // GRILLE-K-1 (À VALIDER PAR ALBÉ) : 2026-12-k, grille structurelle publiée par migration, est réservée À LA SUITE
  // (grille-2026-12-k.test.ts) ; les trois numéros de GRILLE-H-1 restent les trois premiers, inchangés.
  assert.deepEqual(VERSIONS_RESERVEES.slice(0, 3), [VERSION_GRILLE_FILM, VERSION_GRILLE_IMAGES, VERSION_GRILLE_H]);
  assert.deepEqual(VERSIONS_RESERVEES.slice(0, 3), ['2026-12-f', '2026-12-g', '2026-12-h']);
  const t = new Date(T0);
  assert.equal(versionSuivante(EN_BASE, t), '2026-12-i');
  // Calcul d'avant inchangé hors des numéros réservés.
  assert.equal(versionSuivante(EN_BASE.slice(0, 4), t), '2026-12-e');
  assert.equal(versionSuivante(EN_BASE.slice(0, 3), t), '2026-12-d');
  assert.equal(versionSuivante([...EN_BASE, '2026-12-i'], t), '2026-12-j');
  assert.equal(versionSuivante(EN_BASE, new Date(Date.UTC(2027, 0, 4, 9))), '2027-01-a');
});

// ── 2. Production reconstruite à l'empreinte près ────────────────────────────

test('production reconstruite : 2026-12-d (9437faad) et 2026-12-e (00769846), empreintes lues en base le 15/12', () => {
  assert.equal(GRILLE_2026_12_H_ACTIVE, false, 'structure de 2026-12-h NON livrée par ce lot');
  assert.equal(empreinteCatalogue(), 'a52c885a', 'code = grille 2026-12-c');
  assert.equal(calculerNouvelleGrille(actuelle(), validerChangements(M07_OUVERT), '2026-12-d').empreinte, EMPREINTE_D);
  const e = productionE();
  assert.equal(e.empreinte, EMPREINTE_E);
  assert.equal(VERSION_GRILLE, '2026-12-e');
  assert.equal(moduleMission('M07')!.statutOffre, 'disponible');
});

// ── 3. Publication GRILLE-H-1 ────────────────────────────────────────────────

test('publication GRILLE-H-1 sur 2026-12-e : 2026-12-i, 3 changements, M07 ouvert, M08/M09/M12 « bientôt », prix inchangés', () => {
  const e = productionE();
  const avant = new Map(e.lignes.map((l) => [`${l.genre}:${l.code}`, l]));
  const n = calculerNouvelleGrille(actuelle(), validerChangements(CHANGEMENTS_H1), versionSuivante(EN_BASE, new Date(T0)));
  assert.equal(n.version, '2026-12-i');
  assert.deepEqual(n.differences.map((d) => [d.code, d.champ, d.avant, d.apres]), [
    ['M14', 'statut', 'bientot', 'disponible'],
    ['M15', 'statut', 'bientot', 'disponible'],
    ['film_60s', 'libelle', 'Film 60 s 4K', LIBELLE_FILM_FULL_HD],
  ]);
  const l = (g: string, c: string) => n.lignes.find((x) => x.genre === g && x.code === c)!;
  assert.deepEqual([l('module_mission', 'M07').statut_offre, l('module_mission', 'M07').prix_jetons], ['disponible', 490]);
  assert.deepEqual([l('module_mission', 'M14').statut_offre, l('module_mission', 'M14').prix_ht_eur, l('module_mission', 'M14').prix_jetons], ['disponible', 149, 1490]);
  assert.deepEqual(l('module_mission', 'M14').details.paliers, [{ quantite: 5, prix_ht_eur: 590, prix_jetons: 5900 }]);
  assert.deepEqual([l('module_mission', 'M15').statut_offre, l('module_mission', 'M15').prix_ht_eur, l('module_mission', 'M15').prix_jetons], ['disponible', 149, 1490]);
  assert.deepEqual([l('acte_euros', 'film_60s').libelle, l('acte_euros', 'film_60s').prix_ht_eur], [LIBELLE_FILM_FULL_HD, 149]);
  for (const c of ['M08', 'M09', 'M10', 'M11', 'M12a', 'M12b', 'M13b', 'M16', 'M19']) assert.equal(l('module_mission', c).statut_offre, 'bientot', c);
  for (const c of ['dossier_banque', 'commercialisation']) assert.equal(l('pack_mission', c).statut_offre, 'bientot', c);
  // Rien d'autre ne change : toute autre ligne est identique à 2026-12-e (prix, statuts, libellés, détails).
  const touchees = new Set(['module_mission:M14', 'module_mission:M15', 'acte_euros:film_60s']);
  for (const x of n.lignes) {
    const k = `${x.genre}:${x.code}`;
    const a = avant.get(k)!;
    assert.ok(a, k);
    if (!touchees.has(k)) assert.deepEqual(x, a, k);
  }
  assert.equal(n.lignes.length, e.lignes.length);
});

test('grille publiée = grille UNIQUE du devis (GRILLE_PUBLIEE_UNIQUE) ; sans grille lue en base : calcul d’avant', () => {
  assert.equal(GRILLE_PUBLIEE_UNIQUE, true);
  assert.equal(grillePublieeEnVigueur(), false);
  assert.equal(grilleUniqueActive(), undefined, 'aucune grille publiée en mémoire : calcul d’avant à l’identique');
  const n = grilleI();
  assert.equal(grillePublieeEnVigueur(), true);
  assert.equal(grilleUniqueActive()!.version, n.version);
  assert.notEqual(grilleUniqueActive()!.version, VERSION_GRILLE_H);
  // Un calcul d'administration (instantané / restauration) ne laisse jamais l'état modifié.
  calculerNouvelleGrille(actuelle(), validerChangements([{ genre: 'module_mission', code: 'M15', champ: 'prix', valeur: 199 }]), '2026-12-j');
  assert.equal(grilleUniqueActive()!.version, '2026-12-i');
  assert.equal(moduleMission('M15')!.prixHT, 149);
  revenirAuCatalogueDuCode();
  assert.equal(grilleUniqueActive(), undefined);
});

// ── 4. Mission à la carte de bout en bout (mode réel, base fictive) ──────────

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
    synthetiser: (e) => { const synthese = construireSynthese(e); return Promise.resolve({ synthese, bloc: blocContraintes(synthese) }); },
  };
}
const outils = (): AppelerOutil => async (nom, input): Promise<SortieOutilChat> => {
  if (nom === 'get_parcelle_depuis_adresse') {
    return {
      status: 'ok', source: 'Base Adresse Nationale + API Carto cadastre (IGN) — FICTIF',
      data: {
        adresse: { libelle: ADRESSE, precision: 'housenumber', score_confiance: 96, code_insee: '64065', commune: 'Ascain (FICTIF)' },
        parcelle: { idu: IDU, code_insee: '64065', section: 'AB', numero: '0001', contenance_m2: 1200 },
        a_utiliser_ensuite: { cadastral_ref: IDU, lat: 43.35, lng: -1.62, code_insee: '64065' },
      },
    };
  }
  if (nom === 'synthese_urbanisme') return executerSyntheseUrbanisme(input, sourcesUrba(), new Date(T0));
  return { status: 'error', message: `outil inattendu ${nom}` };
};
const executerFictif = (appeler: AppelerOutil) => (nom: string, input: Record<string, unknown>, _ctx: object, _auth: typeof AUTH) => appeler(nom, input);
const cadastre: Chercher = async () => ({ ok: true, status: 200, json: async () => ({ features: [{ type: 'Feature', geometry: rectangle(43.35, -1.62, 40, 30), properties: { idu: IDU, nom_com: 'Ascain', contenance: 1200 } }] }) });
const blocsDe = (s: { data?: Record<string, unknown> }): Bloc[] => {
  const r = validerMessageBlocs(s.data?.mimmoza_blocs);
  assert.deepEqual(r.erreurs, []);
  return r.message!.blocs;
};
/** Interrupteurs de production (extrait utile) + ceux que GRILLE-H-1 propose d'ajouter. */
const PROD = { COPILOT_MAQUETTE_3D: 'actif', COPILOT_M07_MAQUETTE: 'actif' } as Record<string, string>;
const AJOUTS = { COPILOT_MISSION_FILM: 'actif', COPILOT_MISSION_IMAGES: 'actif', COPILOT_COMMANDE_IMAGES: 'actif', COPILOT_FILM_QUALITE_EXIGEE: 'actif' } as Record<string, string>;
const deps = (db: BaseFictive, env: Record<string, string>) => {
  const lire = (k: string) => env[k];
  let i = 0;
  const base = avecMissionM07(dependancesReelles({ userId: U, admin: () => db, executer: executerFictif(outils()), auth: AUTH, ctx: {}, services: { urbanisme: true, risques: true, dvf: true }, chercherCadastre: cadastre }), lire);
  return { maintenant: () => T0, nouvelId: () => `mc-gh1-${++i}`, ...avecMissionImages(avecMissionFilm(base, lire), lire) };
};
async function avecEnv<T>(env: Record<string, string>, f: () => Promise<T>): Promise<T> {
  const avant = Object.keys(env).map((k) => [k, process.env[k]] as const);
  Object.assign(process.env, env);
  try { return await f(); } finally { for (const [k, v] of avant) if (v === undefined) delete process.env[k]; else process.env[k] = v; }
}

test('2026-12-e (production) : M14 / M15 restent « bientôt » (jamais requalifiés « impossible ici »), M07 vendable', async () => {
  const e = productionE();
  await avecEnv(PROD, async () => {
    const db = new BaseFictive({ soldes: { [U]: 3000 }, maintenant: () => T0 });
    const p = await executerOutilMissionCarte({ operation: 'proposer', adresse: ADRESSE }, {}, deps(db, PROD));
    assert.equal(p.status, 'ok', p.message);
    const conf = blocsDe(p).find((b) => b.type === 'configurateur_mission') as BlocConfigurateurMission;
    assert.equal(conf.versionGrille, e.version);
    assert.deepEqual((conf.impossibles ?? []).map((x) => x.code).filter((c) => ['M07', 'M14', 'M15'].includes(c)), []);
    const g = grilleDuBloc(conf);
    for (const c of ['M14', 'M15', 'M08', 'M09', 'M12a', 'M12b'] as CodeModule[]) assert.equal(etatOffre(c, conf.impossibles ?? [], g).etat, 'bientot', c);
    assert.equal(etatOffre('M07', conf.impossibles ?? [], g).etat, 'disponible');
  });
});

test('2026-12-i, exécutants éteints : M14 / M15 « impossibles ici » avec leur raison, jamais vendus ; M07 vendu 490 jetons dans 2026-12-i', async () => {
  const n = grilleI();
  await avecEnv(PROD, async () => {
    const db = new BaseFictive({ soldes: { [U]: 3000 }, maintenant: () => T0 });
    const d0 = deps(db, PROD);
    const p = await executerOutilMissionCarte({ operation: 'proposer', adresse: ADRESSE }, {}, d0);
    const conf = blocsDe(p).find((b) => b.type === 'configurateur_mission') as BlocConfigurateurMission;
    assert.equal(conf.versionGrille, '2026-12-i');
    const imp = Object.fromEntries((conf.impossibles ?? []).map((x) => [x.code, x.raison]));
    assert.equal(imp.M15, 'film non ouvert sur ce serveur');
    assert.equal(imp.M14, 'perspectives non ouvertes sur ce serveur');
    assert.equal(imp.M07, undefined);
    const g = grilleDuBloc(conf);
    for (const c of ['M08', 'M09', 'M12a', 'M12b'] as CodeModule[]) assert.equal(etatOffre(c, conf.impossibles ?? [], g).etat, 'bientot', c);
    // Devis forcé avec M14 / M15 : retirés (indisponibles), rien n'est chiffré pour eux.
    const dvForce = devisDeSelection(['M01', 'M03', 'M06', 'M07', 'M14', 'M15'], { maintenant: T0, impossibles: conf.impossibles, grille: g });
    assert.deepEqual(dvForce.lignes.map((l) => l.code).filter((c) => c === 'M14' || c === 'M15'), []);
    // Validation de M07 seul dans 2026-12-i : 490 jetons débités (la base accepte : version et empreinte de la grille active).
    const dv = devisDeSelection(['M01', 'M03', 'M06', 'M07'], { maintenant: T0, grille: g });
    assert.equal(dv.version_grille, '2026-12-i');
    assert.equal(dv.empreinte_catalogue, n.empreinte);
    const v = actionMissionDuMessage(messageValidation({ missionId: conf.missionId, selection: dv.lignes.map((l) => l.code), totalJetons: dv.total_jetons, versionGrille: dv.version_grille, empreinteCatalogue: dv.empreinte_catalogue, adresse: ADRESSE }))!;
    const s = await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_action: v }, d0);
    assert.equal(s.status, 'ok', s.message);
    const m07 = (s.data!.modules as { code: string; statut: string; jetons_debites: number }[]).find((x) => x.code === 'M07')!;
    assert.deepEqual([m07.statut, m07.jetons_debites], ['livre', 490]);
  });
});

test('2026-12-i, interrupteurs film / images ajoutés SANS tâche de fond : M14 / M15 « impossibles ici » (raison dite), prix de la grille au devis', async () => {
  grilleI();
  const env = { ...PROD, ...AJOUTS };
  await avecEnv(env, async () => {
    const db = new BaseFictive({ soldes: { [U]: 30000 }, maintenant: () => T0 });
    const p = await executerOutilMissionCarte({ operation: 'proposer', adresse: ADRESSE }, {}, deps(db, env));
    const conf = blocsDe(p).find((b) => b.type === 'configurateur_mission') as BlocConfigurateurMission;
    assert.equal(conf.versionGrille, '2026-12-i');
    const imp = Object.fromEntries((conf.impossibles ?? []).map((x) => [x.code, x.raison]));
    assert.match(imp.M15 ?? '', /tâche de fond/);
    assert.match(imp.M14 ?? '', /tâche de fond/);
    // Prix vendus (grille publiée, sans « impossibles ») : M14 149 €/vue, 5 vues 590 € ; M15 149 € HT.
    const g = grilleDuBloc(conf);
    const dv = devisDeSelection(['M01', 'M03', 'M06', 'M07', 'M14', 'M15'], { maintenant: T0, grille: g, quantites: { M14: 5 } });
    const prix = Object.fromEntries(dv.lignes.map((l) => [l.code, l.prix_jetons]));
    assert.deepEqual([prix.M07, prix.M14, prix.M15], [490, 5900, 1490]);
    assert.equal(devisDeSelection(['M01', 'M03', 'M06', 'M07', 'M14'], { maintenant: T0, grille: g, quantites: { M14: 1 } }).lignes.find((l) => l.code === 'M14')!.prix_jetons, 1490);
    assert.equal(dv.version_grille, '2026-12-i');
  });
});

// ── 5. Exécution : PC d'Albé, jamais RunPod ──────────────────────────────────

/** Fermeture des imports relatifs d'un fichier (code de production : tests exclus). */
function fermeture(depart: string): Set<string> {
  const vus = new Set<string>();
  const pile = [depart];
  while (pile.length) {
    const f = pile.pop()!;
    if (vus.has(f) || !existsSync(f)) continue;
    vus.add(f);
    const src = readFileSync(f, 'utf8');
    for (const m of src.matchAll(/(?:import|export)\s[^'"]*?from\s+['"](\.{1,2}\/[^'"]+)['"]|import\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)/g)) {
      const cible = resolve(dirname(f), m[1] ?? m[2]);
      if (/\.tsx?$/.test(cible)) pile.push(cible);
    }
  }
  return vus;
}

test('code : film (M15) et images (M14) de mission passent par la file studio_jobs du PC — aucun exécutant RunPod dans leur graphe', () => {
  for (const f of ['_shared/mission-file/filmMission.ts', '_shared/mission-file/imagesMission.ts', 'copilot-chat/agent/mission-film.ts', 'copilot-chat/agent/mission-images.ts']) {
    const g = [...fermeture(join(FONCTIONS, f))];
    assert.ok(g.some((x) => x.endsWith('/_shared/rendu/fileStudioServeur.ts')) || !f.includes('mission-file'), `${f} : dépôt dans studio_jobs`);
    assert.equal(g.some((x) => x.endsWith('/_shared/rendu/executeurs.ts')), false, `${f} : aucun exécutant de rendu (RunPod) importé`);
    for (const x of g) assert.doesNotMatch(readFileSync(x, 'utf8'), /api\.runpod|RUNPOD_API_KEY|new ExecuteurRunPod/, `${f} → ${x}`);
  }
  // Commande d'images du chat : un seul appel, la fonction commande-image-v1 (même verrou, même choix d'exécutant).
  assert.equal(FONCTION_COMMANDE_IMAGE, 'commande-image-v1');
  const idx = readFileSync(join(FONCTIONS, 'commande-image-v1/index.ts'), 'utf8');
  assert.match(idx, /executeurSouhaite: env\('RENDU_EXECUTEUR'\)/);
  assert.match(idx, /runpod: new ExecuteurRunPod\(configRunPodDepuis\(env\)/);
});

test('choix de l’exécutant : PC d’Albé par défaut ; « runpod » sans clé → PC (repli dit) ; aucun appel réseau', () => {
  const appels: string[] = [];
  const fetchEspion = (async (u: string) => { appels.push(String(u)); throw new Error('aucun réseau'); }) as unknown as typeof fetch;
  const ex = {
    pc_albe: new ExecuteurPcAlbe({ inserer: async () => 'job', lire: async () => null, annuler: async () => {} }),
    runpod: new ExecuteurRunPod(configRunPodDepuis(() => undefined), fetchEspion),
  };
  assert.equal(choisirExecuteur(undefined, ex).executeur.nom, 'pc_albe');
  assert.equal(choisirExecuteur('', ex).executeur.nom, 'pc_albe');
  assert.equal(choisirExecuteur('pc_albe', ex).executeur.nom, 'pc_albe');
  const r = choisirExecuteur('runpod', ex);
  assert.equal(r.executeur.nom, 'pc_albe');
  assert.match(String(r.note), /indisponible/);
  assert.deepEqual(appels, []);
});

test('commande d’image de bout en bout dans 2026-12-i : vente ouverte par la grille publiée (M14 « disponible »), 1 490 jetons, soumise au PC d’Albé', async () => {
  const SRC = '10000000-0000-4000-8000-0000000004a1';
  const appels: string[] = [];
  const fetchEspion = (async (u: string) => { appels.push(String(u)); throw new Error('aucun réseau'); }) as unknown as typeof fetch;
  const post = (corps: unknown) => new Request('https://exemple.invalid/commande-image-v1', { method: 'POST', body: JSON.stringify(corps) });
  const faire = (souhait: string | undefined) => {
    const e = { reservations: 0, pc: 0 };
    const port: PortCommandes = {
      lireTravailSource: async (u, id) => (u === U && id === SRC ? { id, user_id: U, type: 'image', statut: 'termine', fiche: { b: 1 }, options: {} } : null),
      reserver: async () => { e.reservations++; return { ok: true, commandeId: '20000000-0000-4000-8000-0000000004a1', deja: false, soldeRestant: 1510 }; },
      marquerSoumise: async () => {},
      lireCommande: async () => null,
      regler: async () => ({ dejaRegle: false, jetonsFactures: 0, jetonsRembourses: 0 }),
      urlSignee: async () => null,
    };
    const d: DependancesCommande = {
      port,
      executeurs: {
        pc_albe: new ExecuteurPcAlbe({ inserer: async () => { e.pc++; return 'job-pc'; }, lire: async () => null, annuler: async () => {} }),
        runpod: new ExecuteurRunPod(configRunPodDepuis(() => undefined), fetchEspion),
      },
      executeurSouhaite: souhait, secretDevis: 'secret-de-test-assez-long', maintenant: () => T0,
    };
    return { d, e };
  };
  // Production 2026-12-e : M14 « bientôt » → vente fermée (comportement d'avant).
  productionE();
  assert.equal(statutModuleImage(), 'bientot');
  assert.equal((await traiterCommandeImageVerrouillee(post({ action: 'devis', source_travail_id: SRC, vues: ['face'] }), U, faire(undefined).d, { comptesEssai: [] })).status, 403);
  // 2026-12-i publiée : ouverte pour tout compte, prix de la grille, exécution sur le PC (RENDU_EXECUTEUR absent ou « runpod » sans clé).
  revenirAuCatalogueDuCode();
  grilleI();
  assert.equal(statutModuleImage(), 'disponible');
  for (const souhait of [undefined, 'runpod']) {
    const { d, e } = faire(souhait);
    const r1 = await traiterCommandeImageVerrouillee(post({ action: 'devis', source_travail_id: SRC, vues: ['face'] }), U, d, { comptesEssai: [] });
    assert.equal(r1.status, 200, String(souhait));
    const devis = await r1.json();
    assert.equal(devis.devis.jetons, 1490);
    const r2 = await traiterCommandeImageVerrouillee(post({ action: 'confirmer', jeton_devis: devis.jeton_devis }), U, d, { comptesEssai: [] });
    assert.equal(r2.status, 200, String(souhait));
    assert.deepEqual(e, { reservations: 1, pc: 1 }, `soumise au PC d’Albé (${String(souhait)})`);
  }
  assert.deepEqual(appels, [], 'aucun appel RunPod');
});

test('défense : une grille publiée qui porterait un numéro figé (2026-12-f, admin-tarifs-v1 pas encore redéployé) est relue telle quelle à la validation, jamais la grille figée du film', async () => {
  const n = publier(M07_OUVERT, VERSION_GRILLE_FILM);
  const env = { ...PROD, COPILOT_MISSION_FILM: 'actif' };
  await avecEnv(env, async () => {
    const db = new BaseFictive({ soldes: { [U]: 3000 }, maintenant: () => T0 });
    const d0 = deps(db, env);
    const p = await executerOutilMissionCarte({ operation: 'proposer', adresse: ADRESSE }, {}, d0);
    const conf = blocsDe(p).find((b) => b.type === 'configurateur_mission') as BlocConfigurateurMission;
    assert.equal(conf.versionGrille, VERSION_GRILLE_FILM);
    const dv = devisDeSelection(['M01', 'M03', 'M06', 'M07'], { maintenant: T0, grille: grilleDuBloc(conf) });
    assert.equal(dv.empreinte_catalogue, n.empreinte);
    const v = actionMissionDuMessage(messageValidation({ missionId: conf.missionId, selection: dv.lignes.map((l) => l.code), totalJetons: dv.total_jetons, versionGrille: dv.version_grille, empreinteCatalogue: dv.empreinte_catalogue, adresse: ADRESSE }))!;
    const s = await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_action: v }, d0);
    assert.equal(s.status, 'ok', s.message);
    const m07 = (s.data!.modules as { code: string; jetons_debites: number }[]).find((x) => x.code === 'M07')!;
    assert.equal(m07.jetons_debites, 490);
  });
});
