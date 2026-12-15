// supabase/functions/copilot-chat/agent/mission-images-1.test.ts
// MISSION-IMAGES-1 (15/12/2026) — M14 (images) et M15 (film) EXÉCUTABLES EN MISSION à partir de la maquette proposée par M07,
// sans service moteur, sans Atelier, sans tâche de fond (interrupteur COPILOT_MISSION_RENDUS_MAQUETTE), de bout en bout :
//   grille 2026-12-i (production du 15/12 reconstruite) → configurateur (M14 / M15 vendables) → validation → la mission ne
//   débite RIEN pour M14 / M15 (lignes rendues) → la carte de M07 porte deux bons signés → commande-image-v1 (handler réel,
//   exécutants simulés) : devis du bon au prix de la mission, UNE commande par bon, règlement à la livraison, remboursement
//   si rien n'est livré. Interrupteur éteint : comportement d'avant (« impossibles ici », raison de la tâche de fond).
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test supabase/functions/copilot-chat/agent/mission-images-1.test.ts
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { VERSION_GRILLE, empreinteCatalogue, lignesCatalogue, type CodeModule } from '../../_shared/billing/catalogue.ts';
import {
  appliquerGrilleServeur, calculerNouvelleGrille, revenirAuCatalogueDuCode, validerChangements, versionSuivante, type LigneServeur, type NouvelleGrille,
} from '../../_shared/billing/grilleDynamique.ts';
import { oublierCacheGrille } from '../../_shared/billing/grilleServeur.ts';
import { validerMessageBlocs, type Bloc, type BlocConfigurateurMission } from '../../_shared/conversation/blocs.ts';
import { devisDeSelection, grilleDuBloc, messageValidation } from '../../_shared/mission-carte/configurateur.ts';
import { BaseFictive } from '../../_shared/mission-carte/__outils__/baseFictive.ts';
import type { Chercher } from '../../_shared/mission-carte/parcelle-cadastrale.ts';
import { ExecuteurPcAlbe, ExecuteurRunPod, type LigneStudioJob, type PortFileStudio } from '../../_shared/rendu/executeurs.ts';
import type { CommandeLue, DependancesCommande, EntreeReglement, PortCommandes } from '../../_shared/rendu/commande.ts';
import { contenuBon, lireBon } from '../../_shared/rendu/bonMission.ts';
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
import { bonsDuRapport, type BonRenduCarte } from './mission-rendus-maquette.ts';
import { construireMaquetteArchitecte } from '../../../../src/lib/studio/maquetteArchitecte.ts';
import { lireBonsCarte } from '../../../../src/lib/studio/bonsRenduMission.ts';

const T0 = Date.UTC(2026, 11, 15, 21, 30, 0);
const U = '00000000-0000-4000-8000-0000000014a1';
const AUTRE = '00000000-0000-4000-8000-0000000014b2';
const ADRESSE = '1 rue FICTIVE, 64310 Ascain';
const IDU = '64065000AB0001';
const AUTH = { userId: U, authHeader: 'Bearer FICTIF' };
const SECRET = 'secret-des-devis-de-test-assez-long';
const EN_BASE = ['2026-12-a', '2026-12-b', '2026-12-c', '2026-12-d', '2026-12-e'];

// ── Monde de la mission (copie du harnais de grille-h-1.test.ts) ─────────────
const commeEnBase = (l: readonly object[]) => l.map((x) => ({ ...x, prix_ht_eur: String((x as { prix_ht_eur: number }).prix_ht_eur) })) as LigneServeur[];
const actuelle = () => ({ version: VERSION_GRILLE, empreinte: empreinteCatalogue(), lignes: commeEnBase(lignesCatalogue()) });
function publier(changements: readonly object[], version: string): NouvelleGrille {
  const n = calculerNouvelleGrille(actuelle(), validerChangements(changements), version);
  assert.equal(appliquerGrilleServeur(n.version, n.empreinte, commeEnBase(n.lignes)).ok, true);
  return n;
}
/** Production du 15/12 au soir : 2026-12-e puis 2026-12-i (M07, M14 149 €/vue, M15 149 € « disponibles »). */
const grilleI = () => {
  publier([{ genre: 'module_mission', code: 'M07', champ: 'statut', valeur: 'disponible' }], '2026-12-e');
  return publier([
    { genre: 'module_mission', code: 'M14', champ: 'statut', valeur: 'disponible' },
    { genre: 'module_mission', code: 'M15', champ: 'statut', valeur: 'disponible' },
  ], versionSuivante(EN_BASE, new Date(T0)));
};
afterEach(() => { revenirAuCatalogueDuCode(); oublierCacheGrille(); });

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
/** Interrupteurs de production du 15/12 (extrait utile) ; + celui de ce lot et le secret des devis. */
const PROD = {
  COPILOT_MAQUETTE_3D: 'actif', COPILOT_M07_MAQUETTE: 'actif', COPILOT_MISSION_FILM: 'actif', COPILOT_MISSION_IMAGES: 'actif',
  COPILOT_COMMANDE_IMAGES: 'actif', COPILOT_FILM_QUALITE_EXIGEE: 'actif',
} as Record<string, string>;
const ALLUME = { ...PROD, COPILOT_MISSION_RENDUS_MAQUETTE: 'actif', RENDU_DEVIS_SECRET: SECRET } as Record<string, string>;
const deps = (db: BaseFictive, env: Record<string, string>) => {
  const lire = (k: string) => env[k];
  let i = 0;
  const base = avecMissionM07(dependancesReelles({ userId: U, admin: () => db, executer: executerFictif(outils()), auth: AUTH, ctx: {}, services: { urbanisme: true, risques: true, dvf: true }, chercherCadastre: cadastre }), lire);
  return { maintenant: () => T0, nouvelId: () => `mc-mi1-${++i}`, ...avecMissionImages(avecMissionFilm(base, lire), lire) };
};
async function avecEnv<T>(env: Record<string, string>, f: () => Promise<T>): Promise<T> {
  const avant = Object.keys(env).map((k) => [k, process.env[k]] as const);
  Object.assign(process.env, env);
  try { return await f(); } finally { for (const [k, v] of avant) if (v === undefined) delete process.env[k]; else process.env[k] = v; }
}

interface LigneModule { code: string; statut: string; jetons_debites: number; jetons_rembourses: number; raison: string | null }

/** Mission complète M01 M03 M06 M07 M14 (1 vue) M15, validée ; rend la sortie et le configurateur. */
async function missionComplete(db: BaseFictive, env: Record<string, string>) {
  const d0 = deps(db, env);
  const p = await executerOutilMissionCarte({ operation: 'proposer', adresse: ADRESSE }, {}, d0);
  assert.equal(p.status, 'ok', p.message);
  const conf = blocsDe(p).find((b) => b.type === 'configurateur_mission') as BlocConfigurateurMission;
  const g = grilleDuBloc(conf);
  const sel: CodeModule[] = ['M01', 'M03', 'M06', 'M07', 'M14', 'M15'];
  const dv = devisDeSelection(sel, { maintenant: T0, grille: g, quantites: { M14: 1 }, impossibles: conf.impossibles });
  const v = actionMissionDuMessage(messageValidation({
    missionId: conf.missionId, selection: dv.lignes.map((l) => l.code), totalJetons: dv.total_jetons, versionGrille: dv.version_grille,
    empreinteCatalogue: dv.empreinte_catalogue, adresse: ADRESSE, vuesImages: ['trois_quarts_gauche'],
  }))!;
  const s = await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_action: v }, d0);
  return { conf, dv, s };
}

test('interrupteur ÉTEINT : M14 / M15 « impossibles ici » avec la raison d’avant (tâche de fond) — rien ne change', async () => {
  grilleI();
  await avecEnv({ ...PROD, RENDU_DEVIS_SECRET: SECRET }, async () => {
    const db = new BaseFictive({ soldes: { [U]: 30000 }, maintenant: () => T0 });
    const p = await executerOutilMissionCarte({ operation: 'proposer', adresse: ADRESSE }, {}, deps(db, { ...PROD, RENDU_DEVIS_SECRET: SECRET }));
    const conf = blocsDe(p).find((b) => b.type === 'configurateur_mission') as BlocConfigurateurMission;
    const imp = Object.fromEntries((conf.impossibles ?? []).map((x) => [x.code, x.raison]));
    assert.match(imp.M14 ?? '', /tâche de fond/);
    assert.match(imp.M15 ?? '', /tâche de fond/);
  });
});

test('allumé SANS secret de signature : M14 / M15 « impossibles ici » (commande depuis la maquette non configurée) — jamais vendus', async () => {
  grilleI();
  const env = { ...PROD, COPILOT_MISSION_RENDUS_MAQUETTE: 'actif' };
  await avecEnv(env, async () => {
    const db = new BaseFictive({ soldes: { [U]: 30000 }, maintenant: () => T0 });
    const p = await executerOutilMissionCarte({ operation: 'proposer', adresse: ADRESSE }, {}, deps(db, env));
    const conf = blocsDe(p).find((b) => b.type === 'configurateur_mission') as BlocConfigurateurMission;
    const imp = Object.fromEntries((conf.impossibles ?? []).map((x) => [x.code, x.raison]));
    assert.match(imp.M14 ?? '', /maquette 3D non configurée/);
    assert.match(imp.M15 ?? '', /maquette 3D non configurée/);
  });
});

test('allumé, M07 maquette inerte (COPILOT_M07_MAQUETTE éteint) : chemin d’avant, M14 / M15 restent « impossibles ici »', async () => {
  grilleI();
  const env = { ...ALLUME, COPILOT_M07_MAQUETTE: '' };
  await avecEnv(env, async () => {
    const db = new BaseFictive({ soldes: { [U]: 30000 }, maintenant: () => T0 });
    const p = await executerOutilMissionCarte({ operation: 'proposer', adresse: ADRESSE }, {}, deps(db, env));
    const conf = blocsDe(p).find((b) => b.type === 'configurateur_mission') as BlocConfigurateurMission;
    const imp = Object.fromEntries((conf.impossibles ?? []).map((x) => [x.code, x.raison]));
    assert.ok(imp.M14 && imp.M15, JSON.stringify(imp));
  });
});

test('allumé : configurateur → validation → M07 débité, M14 / M15 NON débités (bons remis) → carte de M07 avec deux bons signés', async () => {
  const n = grilleI();
  await avecEnv(ALLUME, async () => {
    const db = new BaseFictive({ soldes: { [U]: 30000 }, maintenant: () => T0 });
    const { conf, dv, s } = await missionComplete(db, ALLUME);
    assert.equal(conf.versionGrille, n.version);
    assert.deepEqual((conf.impossibles ?? []).filter((x) => ['M07', 'M14', 'M15'].includes(x.code)), [], 'M07, M14, M15 vendables');
    assert.deepEqual(conf.vuesImages?.length ? 'vues proposées' : 'aucune vue', 'vues proposées');
    assert.equal(conf.scenariosFilm, undefined, 'aucun scénario exigé (film de la maquette)');
    const prix = Object.fromEntries(dv.lignes.map((l) => [l.code, l.prix_jetons]));
    assert.deepEqual([prix.M07, prix.M14, prix.M15], [490, 1490, 1490]);
    assert.equal(s.status, 'ok', s.message);
    const m = s.data!.modules as LigneModule[];
    const ligne = (c: string) => m.find((x) => x.code === c)!;
    assert.deepEqual([ligne('M07').statut, ligne('M07').jetons_debites], ['livre', 490]);
    for (const c of ['M14', 'M15']) {
      assert.equal(ligne(c).statut, 'rembourse', `${c} : ${JSON.stringify(ligne(c))}`);
      assert.equal(ligne(c).jetons_debites, 0, `${c} : jamais débité dans la mission`);
      assert.match(ligne(c).raison ?? '', /hors de la mission, à la livraison/);
    }
    // Total débité = modules livrés seulement ; M14 + M15 rendus (2 980 jetons).
    const debite = m.reduce((t, x) => t + x.jetons_debites, 0);
    assert.equal(s.data!.total_debite_jetons, debite);
    assert.ok((s.data!.rendu_jetons as number) >= 2980, 'M14 et M15 rendus à la clôture');
    assert.match(s.message ?? '', /NON débité\(s\) dans la mission/);
    // Carte de M07 : bons signés, ouverte sur « Images & film pro ».
    const carte = s.data!.maquette_3d as { panneau?: string; rendus?: BonRenduCarte[]; module: string };
    assert.equal(carte.module, 'M07');
    assert.equal(carte.panneau, 'pro');
    assert.deepEqual(carte.rendus!.map((b) => b.module), ['M14', 'M15']);
    const b14 = await lireBon(carte.rendus![0].bon, SECRET, U, T0);
    assert.ok(b14.ok);
    assert.deepEqual([b14.bon.k, b14.bon.vues, b14.bon.j, b14.bon.m], ['M14', ['trois_quarts_gauche'], 1490, conf.missionId]);
    const b15 = contenuBon(carte.rendus![1].bon)!;
    assert.deepEqual([b15.k, b15.vues, b15.j], ['M15', [], 1490]);
    // Le site relit les bons de la carte (lecture sans confiance).
    assert.deepEqual(lireBonsCarte(carte.rendus).map((b) => [b.module, b.jetons]), [['M14', 1490], ['M15', 1490]]);
    // Les blocs du chat disent comment lancer, sans rien prétendre livré.
    const texte = JSON.stringify(s.data!.mimmoza_blocs);
    assert.match(texte, /Rien n’est débité dans la mission/);
  });
});

test('M07 en panne (cadastre illisible) : aucun bon, M14 / M15 arrêtés et remboursés — jamais de bon sans maquette', async () => {
  grilleI();
  await avecEnv(ALLUME, async () => {
    const db = new BaseFictive({ soldes: { [U]: 30000 }, maintenant: () => T0 });
    const lire = (k: string) => ALLUME[k];
    const panne: Chercher = async () => ({ ok: false, status: 503, json: async () => ({}) });
    const base = avecMissionM07(dependancesReelles({ userId: U, admin: () => db, executer: executerFictif(outils()), auth: AUTH, ctx: {}, services: { urbanisme: true, risques: true, dvf: true }, chercherCadastre: panne }), lire);
    let i = 0;
    const d0 = { maintenant: () => T0, nouvelId: () => `mc-mi1p-${++i}`, ...avecMissionImages(avecMissionFilm(base, lire), lire) };
    const p = await executerOutilMissionCarte({ operation: 'proposer', adresse: ADRESSE }, {}, d0);
    const conf = blocsDe(p).find((b) => b.type === 'configurateur_mission') as BlocConfigurateurMission;
    const dv = devisDeSelection(['M01', 'M03', 'M06', 'M07', 'M14', 'M15'], { maintenant: T0, grille: grilleDuBloc(conf), quantites: { M14: 1 }, impossibles: conf.impossibles });
    const v = actionMissionDuMessage(messageValidation({ missionId: conf.missionId, selection: dv.lignes.map((l) => l.code), totalJetons: dv.total_jetons, versionGrille: dv.version_grille, empreinteCatalogue: dv.empreinte_catalogue, adresse: ADRESSE, vuesImages: ['trois_quarts_gauche'] }))!;
    const s = await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_action: v }, d0);
    if (s.status === 'ok') {
      const m = s.data!.modules as LigneModule[];
      for (const c of ['M07', 'M14', 'M15']) assert.equal(m.find((x) => x.code === c)?.jetons_debites ?? 0, 0, c);
      assert.equal((s.data!.maquette_3d as { rendus?: unknown } | undefined)?.rendus, undefined);
    }
    assert.deepEqual(bonsDuRapport(undefined), []);
  });
});

// ── commande-image-v1 : du bon à la livraison ───────────────────────────────

function mondeCommande(env: { bonsActifs?: boolean; filmPayant?: boolean } = { bonsActifs: true }) {
  const commandes = new Map<string, CommandeLue & { cle: string }>();
  const jobs = new Map<string, LigneStudioJob & { type: string; fiche: Record<string, unknown>; options: Record<string, unknown> }>();
  const operations: string[] = [];
  let n = 0;
  let solde = 30000;
  const port: PortCommandes = {
    async lireTravailSource() { return null; },
    async reserver({ userId, devis, cle, options }) {
      const deja = [...commandes.values()].find((c) => c.user_id === userId && c.cle === cle);
      if (deja) return { ok: true, commandeId: deja.id, deja: true, soldeRestant: solde };
      if (devis.jetons > solde) return { ok: false, raison: 'solde_insuffisant', message: 'Solde insuffisant.' };
      solde -= devis.jetons;
      operations.push(`reserver ${devis.jetons}`);
      const cid = `30000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
      commandes.set(cid, { id: cid, cle, user_id: userId, executeur: devis.exe, ref_executeur: null, statut: 'reservee', vues: devis.vues, options, jetons_devis: devis.jetons,
        jetons_factures: null, jetons_rembourses: null, resultat: null, erreur: null, cree_le: new Date(T0).toISOString() });
      return { ok: true, commandeId: cid, deja: false, soldeRestant: solde };
    },
    async marquerSoumise(cid, ref) { const c = commandes.get(cid)!; c.statut = 'soumise'; c.ref_executeur = ref; },
    async lireCommande(u, cid) { const c = commandes.get(cid); return c && c.user_id === u ? { ...c } : null; },
    async regler(cid, r: EntreeReglement) {
      const c = commandes.get(cid)!;
      if (c.jetons_factures !== null) return { dejaRegle: true, jetonsFactures: c.jetons_factures, jetonsRembourses: c.jetons_rembourses ?? 0 };
      const f = r.statut === 'livree' ? Math.min(r.jetonsFactures, c.jetons_devis) : 0;
      solde += c.jetons_devis - f;
      operations.push(`regler ${f}/${c.jetons_devis}`);
      Object.assign(c, { statut: f > 0 ? 'livree' : r.statut === 'livree' ? 'echec' : r.statut, jetons_factures: f, jetons_rembourses: c.jetons_devis - f, resultat: r.resultat, erreur: r.erreur });
      return { dejaRegle: false, jetonsFactures: f, jetonsRembourses: c.jetons_devis - f };
    },
    async urlSignee(chemin) { return `https://stockage.fictif/${chemin}`; },
    async maquetteDeposee() { return true; },
  };
  const file: PortFileStudio = {
    async inserer(l) {
      const jid = `40000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
      jobs.set(jid, { id: jid, user_id: l.user_id, type: l.type, statut: 'en_attente', progression: 0, etape: null, resultat: null, erreur: null, fiche: l.fiche, options: l.options });
      return jid;
    },
    async lire(jid, u) { const j = jobs.get(jid); return j && j.user_id === u ? j : null; },
    async annuler(jid) { const j = jobs.get(jid); if (j) j.statut = 'annule'; },
  };
  let horloge = T0;
  const d: DependancesCommande = {
    port,
    executeurs: { pc_albe: new ExecuteurPcAlbe(file), runpod: new ExecuteurRunPod({ apiKey: null, endpointId: null, usdParSeconde: 0.0004, usdVersEur: 0.95 }, (async () => { throw new Error('aucun réseau'); }) as unknown as typeof fetch) },
    secretDevis: SECRET, maintenant: () => horloge, bonsActifs: env.bonsActifs === true, filmPayant: env.filmPayant === true, exigerQualiteFilm: true,
  };
  const appel = async (u: string, corps: Record<string, unknown>) => {
    const r = await traiterCommandeImageVerrouillee(new Request('https://x/', { method: 'POST', body: JSON.stringify(corps) }), u, d, { comptesEssai: [] });
    return { statut: r.status, corps: await r.json() as Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  return { d, jobs, commandes, operations, appel, solde: () => solde, avancer: (ms: number) => { horloge += ms; } };
}
const fiche = (u = U) => JSON.parse(JSON.stringify(construireMaquetteArchitecte({
  chemin: `${u}/plan-1/20261215T213000Z-ab12cd34.glb`, json: `${u}/plan-1/20261215T213000Z-ab12cd34/maquette-complete.json`,
  empreinte: `sha256:ab12cd34${'0'.repeat(56)}`, maquetteId: 'plan-1', titre: 'Proposition Mimmoza — Ascain', site: { parcelle: IDU, insee: '64065' },
})));

async function bonsDeMission(): Promise<BonRenduCarte[]> {
  grilleI();
  return await avecEnv(ALLUME, async () => {
    const db = new BaseFictive({ soldes: { [U]: 30000 }, maintenant: () => T0 });
    const { s } = await missionComplete(db, ALLUME);
    return (s.data!.maquette_3d as { rendus: BonRenduCarte[] }).rendus;
  });
}

test('bon M14 → devis au prix de la mission (vues du bon, jamais celles du corps) → UNE commande (2e confirmation : la même) → débit à la livraison', async () => {
  const [b14] = await bonsDeMission();
  const w = mondeCommande();
  const dv = await w.appel(U, { action: 'devis', bon_mission: b14.bon, maquette_architecte: fiche(), vues: ['aerienne', 'face'], ambiance: 'jour' });
  assert.equal(dv.statut, 200, JSON.stringify(dv.corps));
  assert.deepEqual([dv.corps.devis.jetons, dv.corps.devis.vues, dv.corps.mission.module, dv.corps.mission.forfait], [1490, ['trois_quarts_gauche'], 'M14', 1490]);
  const c1 = await w.appel(U, { action: 'confirmer', jeton_devis: dv.corps.jeton_devis });
  assert.equal(c1.statut, 200, JSON.stringify(c1.corps));
  // Nouveau devis du MÊME bon, nouvelle confirmation : la même commande, aucune deuxième réservation.
  const dv2 = await w.appel(U, { action: 'devis', bon_mission: b14.bon, maquette_architecte: fiche(), ambiance: 'crepuscule' });
  const c2 = await w.appel(U, { action: 'confirmer', jeton_devis: dv2.corps.jeton_devis });
  assert.equal(c2.corps.commande_id, c1.corps.commande_id);
  assert.deepEqual(w.operations, ['reserver 1490']);
  const job = [...w.jobs.values()][0]!;
  assert.equal(job.type, 'image');
  assert.equal(job.options.bon_mission, undefined, 'clé de la commande jamais envoyée à studio_jobs (options validées par la base)');
  assert.deepEqual(Object.keys(job.options).sort(), ['ambiance', 'livraison', 'qualite', 'vues']);
  assert.deepEqual(w.commandes.get(c1.corps.commande_id)!.options.bon_mission, { mission: contenuBon(b14.bon)!.m, module: 'M14', forfait: 1490 });
  // Rendu terminé, la vue livrée : débit du forfait, une seule fois.
  Object.assign(job, { statut: 'termine', resultat: { images: [{ vue: 'trois_quarts_gauche', jpeg_path: `${U}/${job.id}/tql.jpg` }] } });
  const f = await w.appel(U, { action: 'suivre', commande_id: c1.corps.commande_id });
  assert.deepEqual([f.corps.statut, f.corps.jetons_factures, f.corps.jetons_rembourses], ['livree', 1490, 0]);
  await w.appel(U, { action: 'suivre', commande_id: c1.corps.commande_id });
  assert.deepEqual(w.operations, ['reserver 1490', 'regler 1490/1490']);
});

test('bon M15 → film commandé (travail « film », options de la maquette) ; APERÇU rendu → rien de débité, tout rendu', async () => {
  const [, b15] = await bonsDeMission();
  const w = mondeCommande();
  const dv = await w.appel(U, { action: 'devis', bon_mission: b15.bon, maquette_architecte: fiche(), ambiance: 'crepuscule', interieurs: true });
  assert.equal(dv.statut, 200, JSON.stringify(dv.corps));
  assert.deepEqual([dv.corps.devis.jetons, dv.corps.devis.vues, dv.corps.devis.film], [1490, ['film_60s'], true]);
  const c = await w.appel(U, { action: 'confirmer', jeton_devis: dv.corps.jeton_devis });
  assert.equal(c.statut, 200, JSON.stringify(c.corps));
  const job = [...w.jobs.values()][0]!;
  assert.equal(job.type, 'film');
  assert.deepEqual(job.options, { duree_s: 60, ambiance: 'fin_de_journee', format: '16:9', interieurs: true, musique: true, qualite: 'finale' });
  assert.equal(job.fiche.titre, 'Proposition Mimmoza — Ascain');
  Object.assign(job, { statut: 'termine', resultat: { video_path: `${U}/${job.id}/film.mp4`, qualite_rendu: 'apercu' } });
  const f = await w.appel(U, { action: 'suivre', commande_id: c.corps.commande_id });
  assert.deepEqual([f.corps.statut, f.corps.jetons_factures, f.corps.jetons_rembourses], ['echec', 0, 1490]);
  assert.match(f.corps.livraison.texte, /intégralement rendus/);
  assert.equal(w.solde(), 30000, 'rien de débité');
});

test('bon M15 → film FINAL livré → forfait débité une fois, lien signé du MP4 ; qualité non déclarée (worker d’avant) → non livré', async () => {
  const [, b15] = await bonsDeMission();
  for (const [resultat, attendu] of [[{ qualite_rendu: 'finale' }, ['livree', 1490]], [{}, ['echec', 0]]] as const) {
    const w = mondeCommande();
    const dv = await w.appel(U, { action: 'devis', bon_mission: b15.bon, maquette_architecte: fiche() });
    const c = await w.appel(U, { action: 'confirmer', jeton_devis: dv.corps.jeton_devis });
    const job = [...w.jobs.values()][0]!;
    Object.assign(job, { statut: 'termine', resultat: { ...resultat, video_path: `${U}/${job.id}/film.mp4`, poster_path: `${U}/${job.id}/affiche.jpg` } });
    const f = await w.appel(U, { action: 'suivre', commande_id: c.corps.commande_id });
    assert.deepEqual([f.corps.statut, f.corps.jetons_factures], attendu, JSON.stringify(f.corps));
    if (attendu[0] === 'livree') assert.equal(f.corps.livraison.film.url, `https://stockage.fictif/${U}/${job.id}/film.mp4`);
  }
});

test('7 jours sans livraison (PC éteint) : travail annulé, tout rendu — jamais de réserve bloquée sans fin', async () => {
  const [b14] = await bonsDeMission();
  const w = mondeCommande();
  const dv = await w.appel(U, { action: 'devis', bon_mission: b14.bon, maquette_architecte: fiche() });
  const c = await w.appel(U, { action: 'confirmer', jeton_devis: dv.corps.jeton_devis });
  w.avancer(6 * 24 * 3600_000);
  assert.equal((await w.appel(U, { action: 'suivre', commande_id: c.corps.commande_id })).corps.etape, 'suivi');
  w.avancer(2 * 24 * 3600_000);
  const f = await w.appel(U, { action: 'suivre', commande_id: c.corps.commande_id });
  assert.deepEqual([f.corps.statut, f.corps.jetons_factures, f.corps.jetons_rembourses], ['echec', 0, 1490]);
  assert.equal([...w.jobs.values()][0]!.statut, 'annule');
});

test('refus sans réservation : bons fermés (interrupteur éteint), bon d’un autre compte, bon falsifié, film payant hors mission éteint', async () => {
  const [b14] = await bonsDeMission();
  const ferme = mondeCommande({ bonsActifs: false });
  assert.equal((await ferme.appel(U, { action: 'devis', bon_mission: b14.bon, maquette_architecte: fiche() })).corps.code, 'bons_fermes');
  const w = mondeCommande();
  assert.equal((await w.appel(AUTRE, { action: 'devis', bon_mission: b14.bon, maquette_architecte: fiche(AUTRE) })).corps.code, 'bon_autre_compte');
  const falsifie = b14.bon.replace(/\.([^.]+)$/, '.AAAA');
  assert.equal((await w.appel(U, { action: 'devis', bon_mission: falsifie, maquette_architecte: fiche() })).corps.code, 'bon_invalide');
  const film = await w.appel(U, { action: 'devis_film', maquette_architecte: fiche() });
  assert.deepEqual([film.statut, film.corps.code], [403, 'film_payant_ferme']);
  assert.deepEqual(w.operations, [], 'rien n’est réservé');
});

test('COPILOT_FILM_MAQUETTE_PAYANT (option documentée, ÉTEINTE en production) : allumé, film hors mission au prix M15 (1 490 jetons), débité à la livraison', async () => {
  grilleI();
  const w = mondeCommande({ filmPayant: true });
  const dv = await w.appel(U, { action: 'devis_film', maquette_architecte: fiche(), ambiance: 'jour' });
  assert.equal(dv.statut, 200, JSON.stringify(dv.corps));
  assert.deepEqual([dv.corps.devis.jetons, dv.corps.mission], [1490, undefined]);
});

test('interrupteurs lus dans la liste COPILOT_INTERRUPTEURS (secret unique) ; seule la valeur « actif » allume', async () => {
  const { rendusMaquetteActifs, filmMaquettePayant } = await import('../../_shared/rendu/bonMission.ts');
  const { rendusMaquetteMission } = await import('./mission-rendus-maquette.ts');
  const liste = (t: string) => (k: string) => (k === 'COPILOT_INTERRUPTEURS' ? t : undefined);
  assert.equal(rendusMaquetteActifs(liste('COPILOT_MISSION_RENDUS_MAQUETTE')), true);
  assert.equal(rendusMaquetteActifs(liste('COPILOT_MISSION_RENDUS_MAQUETTE=oui')), false);
  assert.equal(rendusMaquetteActifs(liste('')), false);
  assert.equal(filmMaquettePayant(liste('COPILOT_FILM_MAQUETTE_PAYANT')), true);
  assert.equal(filmMaquettePayant(liste('COPILOT_MISSION_RENDUS_MAQUETTE')), false, 'film payant hors mission : interrupteur à part');
  assert.equal(rendusMaquetteMission(liste('COPILOT_MISSION_RENDUS_MAQUETTE')), false, 'inerte sans M07 « maquette proposée »');
  assert.equal(rendusMaquetteMission(liste('COPILOT_MISSION_RENDUS_MAQUETTE,COPILOT_M07_MAQUETTE,COPILOT_MAQUETTE_3D')), true);
});
