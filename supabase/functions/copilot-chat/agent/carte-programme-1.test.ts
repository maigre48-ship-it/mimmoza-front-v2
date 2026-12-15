// supabase/functions/copilot-chat/agent/carte-programme-1.test.ts
// CARTE-PROGRAMME-1 — nombre de logements souhaité et marge cible dans la mission à la carte (interrupteur
// COPILOT_CARTE_PROGRAMME). Constat de production du 15/12 : « Fais-moi une faisabilité sur l'assiette AI0001+AI0002 à
// Ascain, 12 logements, prix du foncier 100 000 € » → M06 sortait le plafond (24 logements) et M07 / M13 le reprenaient ;
// marge cible toujours 18 % (défaut du moteur). Sans réseau, base ni modèle : sorties d'outils FICTIVES (mêmes jeux que
// carte-foncier-1), moteur de bilan réel, base de facturation fictive.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs \
//        --import ./scripts/crochets-tests.mjs --test supabase/functions/copilot-chat/agent/carte-programme-1.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { validerMessageBlocs, type Bloc, type BlocConfigurateurMission, type BlocSyntheseFinanciere } from '../../_shared/conversation/blocs.ts';
import type { CodeModule } from '../../_shared/billing/catalogue.ts';
import { basculerModule, devisDeSelection, lireValidation, logementsSouhaitesNet, margeCibleNet, messageValidation, prixFoncierNet } from '../../_shared/mission-carte/configurateur.ts';
import { PortFacturationMemoire, executerMission } from '../../_shared/mission-carte/execution.ts';
import { BaseFictive } from '../../_shared/mission-carte/__outils__/baseFictive.ts';
import { executerSyntheseUrbanisme, type SourcesUrbanisme } from './urbanisme.ts';
import { FICTIF, pagesAscainUC, rectangle, texteMarque } from '../../_shared/urbanisme/fixtures/jeux.ts';
import { construireSynthese } from '../../_shared/urbanisme/synthese.ts';
import { blocContraintes } from '../../_shared/urbanisme/bloc.ts';
import { construireEtudeMarche } from '../../_shared/marche/etudeMarche.ts';
import { GRANDE_VILLE_FICTIVE, SOURCE_FICTIVE, grandeVilleFictive } from '../../_shared/marche/__fixtures__/dvf-fictif.ts';
import { OUTIL_MISSION_CARTE_DEF, actionMissionDuMessage, executerOutilMissionCarte, outilsMissionCarte } from './mission-carte.ts';
import { dependancesReelles, executeursReels, prealablesReels, type AppelerOutil, type SortieOutilChat } from './mission-carte-reels.ts';
import { programmeRetenuDeM06 } from './mission-carte-documents.ts';
import { INTERRUPTEUR_CARTE_PRIX_FONCIER } from './carte-prix-foncier.ts';
import {
  CHAMP_LOGEMENTS_SOUHAITES, CHAMP_MARGE_CIBLE_SAISIE, CHAMP_SURFACE_MOYENNE_SOUHAITEE, INTERRUPTEUR_CARTE_PROGRAMME, appliquerProgrammeSouhaite,
  carteProgrammeActif, logementsDeLaDemande, margeCibleDeLaDemande, programmeSouhaitePrerempli, surfaceMoyenneDeLaDemande, typologiesParDefaut,
} from './carte-programme.ts';
import { propositionDepuisLivres } from './mission-m07-maquette.ts';
import type { ResultatModule } from '../../_shared/mission-carte/execution.ts';

// Message EXACT du constat (LIVRABLES-UX-1, § 0).
const MESSAGE = 'Fais-moi une faisabilité sur l\'assiette AI0001+AI0002 à Ascain, 12 logements, prix du foncier 100 000 €';
const TERRAIN = 'Ascain, parcelles AI0001 et AI0002';
const T0 = Date.UTC(2026, 11, 15, 15, 28, 0);
const U = '00000000-0000-4000-8000-00000000f00c';
const IDU = '64065000AI0002';
const TOUS = { urbanisme: true, risques: true, dvf: true };
const AUTH = { userId: U, authHeader: 'Bearer FICTIF' };
const FAISA: CodeModule[] = ['M01', 'M03', 'M04', 'M05', 'M06', 'M13'];
const SEUL_CARTE = (k: string) => (k === 'COPILOT_MISSION_CARTE' ? 'actif' : undefined);
const AVEC_PROGRAMME = (k: string) => (k === 'COPILOT_MISSION_CARTE' || k === INTERRUPTEUR_CARTE_PROGRAMME ? 'actif' : undefined);

// ── Sorties d'outils FICTIVES (jeux de mission-carte-documents.test.ts) ─────────────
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
    parcelle: () => Promise.resolve({ surface_m2: 2349, geometrie: rectangle(43.35, -1.62, 60, 39) }),
    synthetiser: (e) => { const synthese = construireSynthese(e); return Promise.resolve({ synthese, bloc: blocContraintes(synthese) }); },
  };
}
const etude = () => construireEtudeMarche(grandeVilleFictive(), {
  centre: { lat: GRANDE_VILLE_FICTIVE.lat, lon: GRANDE_VILLE_FICTIVE.lon }, centreOrigine: 'point', rayonM: 1000, mois: 24,
  aujourdhui: '2026-12-02', moisDisponibles: 72, commune: { insee: GRANDE_VILLE_FICTIVE.insee, nom: 'FICTIF' }, source: SOURCE_FICTIVE, typeProjet: 'collectif',
});
function outils(journal: string[] = []): AppelerOutil {
  return async (nom, input): Promise<SortieOutilChat> => {
    journal.push(nom);
    switch (nom) {
      case 'get_parcelle_depuis_adresse':
        return {
          status: 'ok', source: 'Base Adresse Nationale + API Carto cadastre (IGN) — FICTIF',
          data: {
            adresse: { libelle: 'Ascain (FICTIF)', precision: 'municipality', score_confiance: 90, code_insee: '64065', commune: 'Ascain' },
            parcelle: { idu: IDU, code_insee: '64065', section: 'AI', numero: '0002', contenance_m2: 2349 },
            a_utiliser_ensuite: { cadastral_ref: IDU, lat: 43.35, lng: -1.62, code_insee: '64065' },
          },
        };
      case 'synthese_urbanisme': return executerSyntheseUrbanisme(input, sourcesUrba(), new Date(T0));
      case 'get_risks_georisques':
        return { status: 'ok', source: 'risk-study (FICTIF)', data: { point_origine: 'cadastre', categories: [{ nom: 'Naturels', niveau_risque: 'faible', criteres_mesures: 5, criteres_total: 6 }], faits: { seisme: { zone: 3 } } } };
      case 'get_dvf_comparables': return { status: 'ok', source: 'dvf-comparables-v1', data: { etude: etude() } };
      default: return { status: 'error', message: `outil inattendu ${nom}` };
    }
  };
}
const executerFictif = (appeler: AppelerOutil) => (nom: string, input: Record<string, unknown>, _ctx: object, _auth: typeof AUTH) => appeler(nom, input);
/** Le cadastre n'est jamais interrogé ici (commune gardée éteinte) : tout appel réseau échoue. */
const sansReseau = () => Promise.reject(new Error('réseau interdit dans ce test'));
const blocsDe = (s: { data?: Record<string, unknown> }): Bloc[] => {
  const r = validerMessageBlocs(JSON.parse(JSON.stringify(s.data?.mimmoza_blocs)));
  assert.deepEqual(r.erreurs, []);
  return r.message!.blocs as Bloc[];
};
const deps = (actif: boolean, n = { i: 0 }) => {
  const db = new BaseFictive({ soldes: { [U]: 5000 }, maintenant: () => T0 });
  return {
    db,
    d: {
      maintenant: () => T0, nouvelId: () => `mc-cp1-${++n.i}`, prixFoncier: actif, carteProgramme: actif,
      ...dependancesReelles({ userId: U, admin: () => db, executer: executerFictif(outils()), auth: AUTH, ctx: {}, services: TOUS, chercherCadastre: sansReseau }),
    },
  };
};
/**
 * executeursReels / prealablesReels lisent les interrupteurs dans l'environnement (défaut de dependancesReelles) : posés
 * le temps d'un test (CARTE-PROGRAMME-1, et CARTE-FONCIER-1 avec lui : le message porte aussi le prix du foncier).
 */
async function avecEnv<T>(actif: boolean, f: () => Promise<T>): Promise<T> {
  const noms = [INTERRUPTEUR_CARTE_PROGRAMME, INTERRUPTEUR_CARTE_PRIX_FONCIER];
  const avant = noms.map((k) => process.env[k]);
  for (const k of noms) { if (actif) process.env[k] = 'actif'; else delete process.env[k]; }
  try { return await f(); } finally { noms.forEach((k, i) => { if (avant[i] === undefined) delete process.env[k]; else process.env[k] = avant[i]; }); }
}


const SAISIES_12 = { [CHAMP_LOGEMENTS_SOUHAITES]: 12, [CHAMP_MARGE_CIBLE_SAISIE]: 10 };
const confDe = (s: { data?: Record<string, unknown> }) => blocsDe(s).find((x) => x.type === 'configurateur_mission') as BlocConfigurateurMission;
const textesDe = (blocs: readonly Bloc[]) => blocs.filter((b) => b.type === 'texte').map((b) => (b as { markdown: string }).markdown).join('\n');
const livresDe = (r: { donneesLivrees?: Readonly<Partial<Record<CodeModule, Readonly<Record<string, unknown>>>>> }) =>
  new Map(Object.entries(r.donneesLivrees ?? {}).map(([k, v]) => [k as CodeModule, { blocs: [], artefacts: [], donnees: v } as ResultatModule]));

/** Dernier avertissement du bilan de M13 (mention « à valider par un professionnel »), pour vérifier qu'il reste gardé. */
const eteintM13Mention = (r: { emissions: readonly { code: string; blocs: readonly Bloc[] }[] }) =>
  (r.emissions.filter((e) => e.code === 'M13').flatMap((e) => e.blocs).find((b) => b.type === 'synthese_financiere') as BlocSyntheseFinanciere).avertissements!.at(-1);
/** Mission réelle (exécutants et préalables réels, sorties d'outils FICTIVES), interrupteur forcé. */
async function mission(saisies: Record<string, unknown> | undefined, actif: boolean, sel: CodeModule[] = FAISA) {
  const d = devisDeSelection(sel, { maintenant: T0 });
  const v = actionMissionDuMessage(messageValidation({ missionId: 'mc-cp1-m', selection: d.lignes.map((l) => l.code), totalJetons: d.total_jetons, versionGrille: d.version_grille, empreinteCatalogue: d.empreinte_catalogue, adresse: TERRAIN }))!;
  const appeler = outils();
  return await executerMission({
    devis: d, validation: v, executeurs: executeursReels({ appeler, adresse: TERRAIN, carteProgramme: actif }), port: new PortFacturationMemoire(5000, () => T0), maintenant: T0,
    prealables: prealablesReels(appeler, { carteProgramme: actif }), ...(saisies ? { saisies } : {}),
  });
}

// ── 1. Interrupteur et schéma ───────────────────────────────────────────────────

test('interrupteur : seule la valeur « actif » allume ; la liste COPILOT_INTERRUPTEURS suffit ; le secret individuel l’emporte', () => {
  assert.equal(carteProgrammeActif(() => undefined), false);
  assert.equal(carteProgrammeActif((k) => (k === INTERRUPTEUR_CARTE_PROGRAMME ? 'oui' : undefined)), false);
  assert.equal(carteProgrammeActif((k) => (k === INTERRUPTEUR_CARTE_PROGRAMME ? 'actif' : undefined)), true);
  assert.equal(carteProgrammeActif((k) => (k === 'COPILOT_INTERRUPTEURS' ? 'COPILOT_MISSION_CARTE, COPILOT_CARTE_PROGRAMME' : undefined)), true);
  assert.equal(carteProgrammeActif((k) => (k === INTERRUPTEUR_CARTE_PROGRAMME ? 'desactive' : k === 'COPILOT_INTERRUPTEURS' ? 'COPILOT_CARTE_PROGRAMME' : undefined)), false);
});

test('schéma de mission_carte : éteint = MÊME objet qu’avant ; allumé = 3 paramètres de plus et rien d’autre', () => {
  const [eteint] = outilsMissionCarte(SEUL_CARTE);
  assert.equal(eteint, OUTIL_MISSION_CARTE_DEF, 'éteint : définition d’avant (goldens inchangés)');
  const [allume] = outilsMissionCarte(AVEC_PROGRAMME);
  assert.deepEqual(Object.keys(allume.input_schema.properties).sort(),
    [...Object.keys(OUTIL_MISSION_CARTE_DEF.input_schema.properties), 'marge_cible_pct', 'nombre_logements', 'surface_moyenne_logement_m2'].sort());
  assert.deepEqual({ ...allume, input_schema: { ...allume.input_schema, properties: OUTIL_MISSION_CARTE_DEF.input_schema.properties } }, OUTIL_MISSION_CARTE_DEF);
});

// ── 2. Lecteurs ─────────────────────────────────────────────────────────────────

test('lecteurs : logements, surface moyenne et marge ÉCRITS par l’utilisateur ; règles citées ignorées ; jamais inventés', () => {
  assert.equal(logementsDeLaDemande(MESSAGE), 12);
  assert.equal(surfaceMoyenneDeLaDemande(MESSAGE), null);
  assert.equal(margeCibleDeLaDemande(MESSAGE), null, 'le message exact ne donne pas de marge');
  assert.equal(logementsDeLaDemande('Programme de 18 appartements R+2'), 18);
  assert.equal(logementsDeLaDemande('la mixité s’applique à plus de 3 logements'), null);
  assert.equal(logementsDeLaDemande('dont 4 logements sociaux'), null);
  assert.equal(logementsDeLaDemande('faisabilité AI0002 à Ascain, prix du foncier 100 000 €'), null);
  assert.equal(logementsDeLaDemande('```json\n{"logements": 40}\n``` 40 logements'), 40);
  assert.equal(surfaceMoyenneDeLaDemande('12 logements, surface moyenne de 70 m²'), 70);
  assert.equal(surfaceMoyenneDeLaDemande('12 logements de 65,5 m² en moyenne'), 65.5);
  assert.equal(margeCibleDeLaDemande('avec une marge 10 %'), 10);
  assert.equal(margeCibleDeLaDemande('marge cible de 12,5 % du CA'), 12.5);
  assert.equal(margeCibleDeLaDemande('je vise 15 % de marge'), 15);
  assert.equal(margeCibleDeLaDemande('emprise 40 %'), null);
  assert.deepEqual(programmeSouhaitePrerempli({}, MESSAGE), {
    logements: { valeur: 12, origine: 'message' }, surfaceMoyenneM2: { valeur: null, origine: null }, margeCiblePct: { valeur: null, origine: null },
  });
  assert.deepEqual(programmeSouhaitePrerempli({ nombre_logements: 9, marge_cible_pct: 10 }, MESSAGE).logements, { valeur: 12, origine: 'message' }, 'le texte de l’utilisateur prime');
  assert.deepEqual(programmeSouhaitePrerempli({ nombre_logements: 9, marge_cible_pct: 10 }, MESSAGE).margeCiblePct, { valeur: 10, origine: 'outil' }, 'marge citée plus haut dans la conversation');
  assert.deepEqual(programmeSouhaitePrerempli({ nombre_logements: 0, marge_cible_pct: 95 }, ''), {
    logements: { valeur: null, origine: null }, surfaceMoyenneM2: { valeur: null, origine: null }, margeCiblePct: { valeur: null, origine: null },
  }, 'hors bornes : ignorés');
  for (const [v, a] of [['12', 12], [12, 12], ['12 logements', 12], ['0', undefined], ['12,5', undefined], ['', undefined], ['douze', undefined]] as const) assert.equal(logementsSouhaitesNet(v), a, String(v));
  for (const [v, a] of [['10', 10], ['12,5', 12.5], ['10 %', 10], [18, 18], ['0', undefined], ['75', undefined], ['', undefined]] as const) assert.equal(margeCibleNet(v), a, String(v));
});

// ── 3. Rejeu du message exact ───────────────────────────────────────────────────

test('REJEU ÉTEINT : message exact → configurateur d’avant, sortie identique avec ou sans message et paramètres ; validation forgée ignorée', async () => {
  await avecEnv(false, async () => {
    const a = deps(false), b = deps(false);
    const s1 = await executerOutilMissionCarte({ operation: 'proposer', adresse: TERRAIN, nombre_logements: 12, marge_cible_pct: 10 }, { message_utilisateur: MESSAGE }, a.d);
    const s2 = await executerOutilMissionCarte({ operation: 'proposer', adresse: TERRAIN }, {}, b.d);
    assert.equal(s1.status, 'ok', s1.message);
    assert.equal(JSON.stringify(s1), JSON.stringify(s2), 'éteint : le message et les paramètres ne sont pas lus');
    const conf = confDe(s1);
    assert.equal('programmeSouhaite' in conf, false);
    assert.doesNotMatch(s1.message ?? '', /logements souhaité|Marge cible/);
    // Validation sans champ : message d'avant, à l'identique.
    const d = devisDeSelection(conf.selection, { maintenant: T0 });
    const v0 = { missionId: conf.missionId, selection: conf.selection as CodeModule[], totalJetons: d.total_jetons, versionGrille: d.version_grille, empreinteCatalogue: d.empreinte_catalogue, adresse: TERRAIN };
    const sans = messageValidation(v0);
    assert.equal(messageValidation({ ...v0, logementsSouhaites: logementsSouhaitesNet(''), margeCiblePct: margeCibleNet('') }), sans);
    assert.doesNotMatch(sans, /logements_souhaites|marge_cible_pct|Nombre de logements souhaité|Marge cible/);
    // Validation forgée (champs présents) : éteint, la mission est EXACTEMENT celle d'avant.
    const forgee = actionMissionDuMessage(messageValidation({ ...v0, logementsSouhaites: 12, margeCiblePct: 10 }))!;
    assert.equal(forgee.logementsSouhaites, 12);
    const r1 = await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_action: forgee }, deps(false).d);
    const r2 = await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_action: actionMissionDuMessage(sans) }, deps(false).d);
    assert.equal(r1.status, 'ok', r1.message);
    assert.equal(JSON.stringify(r1), JSON.stringify(r2), 'éteint : validation forgée sans effet');
  });
});

test('REJEU ALLUMÉ : message exact → 12 logements préremplis (et marge 10 % citée plus haut), repris par M06, M13 et la proposition M07', async () => {
  await avecEnv(true, async () => {
    const { d, db } = deps(true);
    // Le modèle passe la marge citée plus tôt dans la conversation (« marge 10 % ») ; le nombre vient du message.
    const p = await executerOutilMissionCarte({ operation: 'proposer', adresse: TERRAIN, marge_cible_pct: 10 }, { message_utilisateur: MESSAGE }, d);
    assert.equal(p.status, 'ok', p.message);
    const conf = confDe(p);
    assert.deepEqual(conf.programmeSouhaite, {
      logements: { valeur: 12, origine: 'message' }, surfaceMoyenneM2: { valeur: null, origine: null }, margeCiblePct: { valeur: 10, origine: 'outil' },
    });
    assert.deepEqual(conf.foncier, { valeurEur: 100000, origine: 'message' }, 'CARTE-FONCIER-1 inchangé');
    assert.match(p.message!, /Nombre de logements souhaité : 12, PRÉREMPLI dans le configurateur/);
    assert.match(p.message!, /Marge cible : 10 % du CA HT, PRÉREMPLIE/);
    assert.equal(db.missions.length, 0, 'rien de réservé avant la validation');
    // Site : la confirmation montre « 12 » et « 10 » ; l'utilisateur confirme sans y toucher.
    const dv = devisDeSelection(conf.selection, { maintenant: T0 });
    const msg = messageValidation({
      missionId: conf.missionId, selection: conf.selection as CodeModule[], totalJetons: dv.total_jetons, versionGrille: dv.version_grille,
      empreinteCatalogue: dv.empreinte_catalogue, adresse: conf.adresse ?? TERRAIN, prixAcquisitionEur: prixFoncierNet('100 000'),
      logementsSouhaites: logementsSouhaitesNet('12'), margeCiblePct: margeCibleNet('10'),
    }, 'p-cp1');
    assert.match(msg, /Nombre de logements souhaité : 12\. Marge cible : 10 % du CA HT\./);
    const v = actionMissionDuMessage(msg)!;
    assert.deepEqual([v.logementsSouhaites, v.margeCiblePct, v.surfaceMoyenneM2], [12, 10, undefined]);
    assert.deepEqual(lireValidation(msg), v);
    const s = await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_action: v }, d);
    assert.equal(s.status, 'ok', s.message);
    for (const code of FAISA) assert.equal((s.data!.modules as { code: string; statut: string }[]).find((l) => l.code === code)?.statut, 'livre', code);
    const blocs = blocsDe(s);
    const textes = textesDe(blocs);
    // M06 : plafond présenté, programme retenu = 12 logements × 62 m².
    assert.match(textes, /### Programme retenu pour la suite de la mission : programme souhaité \(12 logements\)/);
    assert.match(textes, /\| Logements \| 20 \| 12 \|/);
    assert.match(textes, /\| Surface habitable vendue \(SHAB\) \| 1 292 m² \| 744 m² \|/);
    assert.match(textes, /Typologies indicatives : 3 T2 \+ 6 T3 \+ 3 T4/);
    // M13 : bilan sur 12 logements, marge cible 10 %.
    const bilan = blocs.find((b) => b.type === 'synthese_financiere') as BlocSyntheseFinanciere;
    assert.equal(bilan.titre, 'Bilan promoteur au prix d’acquisition saisi, comparé à la charge foncière admissible — 12 logements souhaités');
    assert.match(bilan.avertissements![0], /^Foncier retenu : 100 000 € HT.*marge cible 10 % du CA HT/);
    assert.ok(bilan.avertissements!.some((a) => /^Programme du bilan : programme SOUHAITÉ par vous au configurateur \(12 logements, 875 m² de SDP, 744 m² de SHAB vendue\) — pas le plafond calculé par M06 \(20 logements, 1 520 m² de SDP\)\.$/.test(a)), bilan.avertissements!.join('\n'));
    assert.match(textes, /### Programme du bilan : retenu \(programme souhaité\), pas le plafond/);
    // M07 : la proposition de maquette, calculée sur les modules livrés avec les MÊMES saisies, dessine 12 logements.
    const r = await mission({ ...SAISIES_12, prix_acquisition_foncier_eur: 100000 }, true);
    const prop = propositionDepuisLivres(livresDe(r));
    assert.ok(prop.ok);
    assert.equal(prop.proposition.programme.nb_logements, 12);
    assert.match(prop.proposition.sources.at(-1)!, /^12 logement\(s\) du programme de M06 \(programme souhaité au configurateur, retenu par M06 dans l’enveloppe — plafond calculé : 20 logements\)$/);
    const m13 = r.donneesLivrees!.M13 as Record<string, unknown>;
    assert.deepEqual(m13.programme_retenu, { variante: 'PS', sdp_m2: 875.29, shab_m2: 744, logements: 12, logements_sociaux: 0, logements_sociaux_au_prix_bailleur: false });
    assert.deepEqual(m13.marge_cible_saisie, { pct_ca: 10, source: 'marge cible saisie par l’utilisateur (configurateur de la mission)' });
    const h = ((m13.bilan_programme as { data: Record<string, unknown> }).data.hypotheses_detail as { cle: string; valeur: number; provenance: string; source: string }[]);
    assert.deepEqual(h.filter((x) => ['nombreLogements', 'shabM2', 'margeCiblePct'].includes(x.cle)).map((x) => [x.cle, x.valeur, x.provenance]),
      [['shabM2', 744, 'utilisateur'], ['nombreLogements', 12, 'utilisateur'], ['margeCiblePct', 10, 'utilisateur']]);
  });
});

// ── 4. M06 / M13 : entrée et sortie ─────────────────────────────────────────────

test('M06 avec 12 logements : programme retenu dans l’enveloppe, plafond gardé à côté ; lu par programmeRetenuDeM06 (M07, M13, M17)', async () => {
  const r = await mission(SAISIES_12, true);
  const m06 = r.donneesLivrees!.M06 as Record<string, unknown>;
  assert.deepEqual([m06.sdp_m2, m06.shab_m2, m06.logements, m06.variante_retenue], [875.29, 744, 12, 'PS']);
  assert.deepEqual(m06.typologies, typologiesParDefaut(12));
  assert.deepEqual(typologiesParDefaut(12), { T2: 3, T3: 6, T4: 3 });
  const vr = programmeRetenuDeM06(m06)!;
  assert.deepEqual({ ...vr }, {
    code: 'PS', nom: 'Programme souhaité (12 logements)', sdp_m2: 875.29, shab_m2: 744, logements: 12, logements_sociaux: 0,
    source: 'nombre de logements souhaité par l’utilisateur (configurateur de la mission), dans l’enveloppe de M06',
    source_logements: 'nombre de logements souhaité par l’utilisateur (configurateur de la mission)',
    plafond: { sdp_m2: 1520, shab_m2: 1292, logements: 20 }, origine: 'souhaite',
  });
  // SHAB et typologies cohérentes : 12 × 62 m² ; SDP au ratio du plafond.
  assert.equal(744 / 12, 62);
  assert.equal(Math.round(744 / 0.85 * 100) / 100, 875.29);
});

test('surface moyenne citée (70 m²) : SHAB = 12 × 70 m², dite dans M06', async () => {
  const r = await mission({ [CHAMP_LOGEMENTS_SOUHAITES]: 12, [CHAMP_SURFACE_MOYENNE_SOUHAITEE]: 70 }, true);
  const m06 = r.donneesLivrees!.M06 as Record<string, unknown>;
  assert.deepEqual([m06.shab_m2, m06.logements], [840, 12]);
  assert.match(String((m06.logements_trace as Record<string, unknown>).hypothese), /surface moyenne 70 m² SHAB par logement \(surface moyenne indiquée dans la conversation\)/);
});

test('CAS PROGRAMME > ENVELOPPE : 30 logements → non retenu, dit et plafond proposé ; M13 et M07 restent sur le plafond', async () => {
  const r = await mission({ [CHAMP_LOGEMENTS_SOUHAITES]: 30 }, true);
  const eteint = await mission(undefined, false);
  const m06 = r.donneesLivrees!.M06 as Record<string, unknown>;
  const m06e = eteint.donneesLivrees!.M06 as Record<string, unknown>;
  assert.deepEqual([m06.sdp_m2, m06.shab_m2, m06.logements], [m06e.sdp_m2, m06e.shab_m2, m06e.logements], 'plafond retenu');
  assert.equal(programmeRetenuDeM06(m06), null);
  const ps = m06.programme_souhaite as Record<string, unknown>;
  assert.equal(ps.appliquee, false);
  assert.match(String(ps.raison), /C’est plus que l’enveloppe calculée ci-dessus \(1 292 m² de SHAB, soit au plus 20 logements de 62 m²\)/);
  // Le bloc de M06 le dit et propose le plafond (testé sur le résultat pur).
  const res = appliquerProgrammeSouhaite({ blocs: [], artefacts: [], donnees: m06e }, { logements: 30, surface_moyenne_m2: null });
  const md = (res.blocs[0] as { markdown: string }).markdown;
  assert.match(md, /^### Programme souhaité \(30 logements\) : non retenu/);
  assert.match(md, /soit 1 860 m² de SHAB/);
  assert.match(md, /\*\*Proposition\*\* : la suite de la mission \(bilan M13, maquette M07, dossiers\) reste sur le \*\*plafond calculé\*\* \(20 logements, 1 292 m² de SHAB, 1 520 m² de SDP\)\. Pour un programme plus petit, indiquez au plus 20 logements/);
  const m13 = r.donneesLivrees!.M13 as Record<string, unknown>;
  assert.equal('programme_retenu' in m13, false);
  assert.equal(m13.charge_fonciere_admissible_eur, (eteint.donneesLivrees!.M13 as Record<string, unknown>).charge_fonciere_admissible_eur, 'bilan sur le plafond');
  const prop = propositionDepuisLivres(livresDe(r));
  assert.ok(prop.ok);
  assert.equal(prop.proposition.programme.nb_logements, 20);
  // Avertissement du bilan (M13) : programme souhaité non retenu, bilan sur le plafond.
  const b13 = r.emissions.filter((e) => e.code === 'M13').flatMap((e) => e.blocs).find((b) => b.type === 'synthese_financiere') as BlocSyntheseFinanciere;
  assert.equal(b13.titre, 'Bilan promoteur à rebours (charge foncière admissible)');
  assert.ok(b13.avertissements!.some((x) => /^Programme souhaité \(30 logements\) NON retenu par M06 : C’est plus que l’enveloppe/.test(x)), b13.avertissements!.join('\n'));
  assert.equal(b13.avertissements!.at(-1), eteintM13Mention(eteint));
});

test('M06 / M13 sans saisie : interrupteur allumé = éteint (égalité JSON) ; éteint, une saisie forgée n’est pas lue', async () => {
  const allume = await mission(undefined, true);
  const eteint = await mission(undefined, false);
  assert.equal(JSON.stringify(allume.donneesLivrees), JSON.stringify(eteint.donneesLivrees));
  assert.equal(JSON.stringify(allume.journal), JSON.stringify(eteint.journal));
  const forge = await mission(SAISIES_12, false);
  assert.equal(JSON.stringify(forge.donneesLivrees), JSON.stringify(eteint.donneesLivrees));
});

test('marge cible saisie seule : charge foncière admissible à 10 % (plus haute qu’à 18 %), source dite ; vide = 18 % défaut dit', async () => {
  const a = await mission({ [CHAMP_MARGE_CIBLE_SAISIE]: 10 }, true);
  const e = await mission(undefined, true);
  const x10 = (a.donneesLivrees!.M13 as Record<string, number>).charge_fonciere_admissible_eur;
  const x18 = (e.donneesLivrees!.M13 as Record<string, number>).charge_fonciere_admissible_eur;
  assert.ok(x10 > x18, `${x10} > ${x18}`);
  const bilanDe = (r: typeof a) => r.emissions.filter((x) => x.code === 'M13').flatMap((x) => x.blocs).find((b) => b.type === 'synthese_financiere') as BlocSyntheseFinanciere;
  assert.match(bilanDe(a).avertissements![0], /^Charge foncière admissible : [\d  ]+ € HT pour une marge cible de 10 % du CA HT \(marge cible saisie par l’utilisateur \(configurateur de la mission\)\)\.$/);
  assert.match(bilanDe(e).avertissements![0], /^Charge foncière admissible : [\d  ]+ € HT pour une marge cible de 18 % du CA HT \(hypothèse par défaut \[H\]/);
  const b13 = a.donneesLivrees!.M13 as Record<string, unknown>;
  assert.deepEqual(b13.marge_cible_saisie, { pct_ca: 10, source: 'marge cible saisie par l’utilisateur (configurateur de la mission)' });
  assert.equal('marge_cible_saisie' in (e.donneesLivrees!.M13 as object), false);
});

test('dossier banque M17 : livré sur le programme souhaité (même programme que M13), ligne « Programme retenu » dite', async () => {
  const sel = basculerModule(FAISA, 'M17', true).selection as CodeModule[];
  const r = await mission(SAISIES_12, true, sel);
  assert.equal(r.bilan!.lignes.find((l) => l.code === 'M17')?.statut, 'livre', r.journal.join('\n'));
  const t = JSON.stringify(r);
  assert.match(t, /\| Programme retenu \| programme souhaité au configurateur : 875 m² de SDP, 744 m² SHAB, 12 logements — plafond calculé par M06 : 1 520 m² de SDP, 20 logements \(non retenu\)/);
  assert.match(t, /\| Bilan à rebours \| sur le programme retenu \(programme souhaité\) : CA /);
});
