// supabase/functions/copilot-chat/agent/tout-en-ligne-1-bout-en-bout.test.ts
// TOUT-EN-LIGNE-1 — de bout en bout, outil mission_carte en MODE RÉEL (base fictive, outils FICTIFS, cadastre simulé) :
// M07 « Maquette 3D et volumétrie » ouvert par une publication depuis Administration › Tarifs (statut « disponible » ;
// grille 2026-12-h inactive), interrupteurs COPILOT_MAQUETTE_3D + COPILOT_M07_MAQUETTE allumés : configurateur → M07
// cochable au prix de la grille (490 jetons) → validation → débit réel → carte `maquette_3d` jointe à la sortie.
// Éteints : M07 « bientôt », non cochable (comportement d'avant).
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test supabase/functions/copilot-chat/agent/tout-en-ligne-1-bout-en-bout.test.ts
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { lignesCatalogue, empreinteCatalogue, grilleUniqueActive, VERSION_GRILLE, type CodeModule } from '../../_shared/billing/catalogue.ts';
import { appliquerGrilleServeur, calculerNouvelleGrille, revenirAuCatalogueDuCode, validerChangements, type LigneServeur } from '../../_shared/billing/grilleDynamique.ts';
import { oublierCacheGrille } from '../../_shared/billing/grilleServeur.ts';
import { validerMessageBlocs, type Bloc, type BlocConfigurateurMission } from '../../_shared/conversation/blocs.ts';
import { basculerModule, devisDeSelection, messageValidation } from '../../_shared/mission-carte/configurateur.ts';
import { BaseFictive } from '../../_shared/mission-carte/__outils__/baseFictive.ts';
import type { Chercher } from '../../_shared/mission-carte/parcelle-cadastrale.ts';
import { executerSyntheseUrbanisme, type SourcesUrbanisme } from './urbanisme.ts';
import { FICTIF, pagesAscainUC, rectangle, texteMarque } from '../../_shared/urbanisme/fixtures/jeux.ts';
import { construireSynthese } from '../../_shared/urbanisme/synthese.ts';
import { blocContraintes } from '../../_shared/urbanisme/bloc.ts';
import { actionMissionDuMessage, executerOutilMissionCarte } from './mission-carte.ts';
import { dependancesReelles, type AppelerOutil, type SortieOutilChat } from './mission-carte-reels.ts';
import { avecMissionM07 } from './mission-m07.ts';
import { lireCarteMaquette3D } from '../../../../src/spaces/copilot/studio3d/carteMaquette3D.ts';

const T0 = Date.UTC(2026, 11, 15, 17, 30, 0);
const U = '00000000-0000-4000-8000-00000000e7e1';
const ADRESSE = '1 rue FICTIVE, 64310 Ascain';
const IDU = '64065000AB0001';
const AUTH = { userId: U, authHeader: 'Bearer FICTIF' };
const NOMS = ['COPILOT_MAQUETTE_3D', 'COPILOT_M07_MAQUETTE'];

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
/** Cadastre simulé : la parcelle fictive (40 × 30 m). */
const cadastre: Chercher = async () => ({ ok: true, status: 200, json: async () => ({ features: [{ type: 'Feature', geometry: rectangle(43.35, -1.62, 40, 30), properties: { idu: IDU, nom_com: 'Ascain', contenance: 1200 } }] }) });
const blocsDe = (s: { data?: Record<string, unknown> }): Bloc[] => {
  const r = validerMessageBlocs(s.data?.mimmoza_blocs);
  assert.deepEqual(r.erreurs, []);
  return r.message!.blocs;
};
/** Publication depuis Administration › Tarifs (calcul + application, comme admin-tarifs-v1 puis grilleServeur). */
function publierM07Disponible() {
  const commeEnBase = (l: readonly object[]) => l.map((x) => ({ ...x, prix_ht_eur: String((x as { prix_ht_eur: number }).prix_ht_eur) })) as LigneServeur[];
  const C = { version: VERSION_GRILLE, empreinte: empreinteCatalogue(), lignes: commeEnBase(lignesCatalogue()) };
  const n = calculerNouvelleGrille(C, validerChangements([{ genre: 'module_mission', code: 'M07', champ: 'statut', valeur: 'disponible' }]), '2026-12-d');
  assert.equal(appliquerGrilleServeur(n.version, n.empreinte, commeEnBase(n.lignes)).ok, true);
  return n;
}
async function avecInterrupteurs<T>(f: () => Promise<T>): Promise<T> {
  const avant = NOMS.map((k) => process.env[k]);
  for (const k of NOMS) process.env[k] = 'actif';
  try { return await f(); } finally { NOMS.forEach((k, i) => { if (avant[i] === undefined) delete process.env[k]; else process.env[k] = avant[i]; }); }
}
const deps = (db: BaseFictive, n = { i: 0 }) => {
  const lire = (k: string) => process.env[k];
  return { maintenant: () => T0, nouvelId: () => `mc-tel1-${++n.i}`, ...avecMissionM07(dependancesReelles({ userId: U, admin: () => db, executer: executerFictif(outils()), auth: AUTH, ctx: {}, services: { urbanisme: true, risques: true, dvf: true }, chercherCadastre: cadastre }), lire) };
};

afterEach(() => { revenirAuCatalogueDuCode(); oublierCacheGrille(); });

test('grille de production (M07 « bientôt ») : interrupteurs allumés, M07 reste non cochable — rien n’est vendu sans décision de prix', async () => {
  await avecInterrupteurs(async () => {
    const r = basculerModule(['M01', 'M03', 'M06'], 'M07', true);
    assert.match(r.refus ?? '', /bientôt disponible/);
  });
});

test('M07 ouvert depuis Administration › Tarifs + interrupteurs : configurateur → validation → 490 jetons débités → carte « Ouvrir la maquette 3D »', async () => {
  const n = publierM07Disponible();
  await avecInterrupteurs(async () => {
    const db = new BaseFictive({ soldes: { [U]: 3000 }, maintenant: () => T0 });
    const d0 = deps(db);
    // GRILLE-H-1 (À VALIDER PAR ALBÉ) : grille publiée = grille unique → `m07` posé sans raison ; jamais la grille candidate
    // 2026-12-c-m07 (vérifié par la version du bloc ci-dessous, celle de la publication).
    assert.deepEqual(d0.reel!.m07, grilleUniqueActive() ? { raisonImpossible: null } : undefined, 'jamais la grille candidate 2026-12-c-m07');
    const p = await executerOutilMissionCarte({ operation: 'proposer', adresse: ADRESSE }, {}, d0);
    assert.equal(p.status, 'ok', p.message);
    const conf = blocsDe(p).find((b) => b.type === 'configurateur_mission') as BlocConfigurateurMission;
    assert.equal(conf.versionGrille, n.version);
    assert.equal((conf.impossibles ?? []).some((i) => i.code === 'M07'), false, 'M07 n’est pas « impossible ici »');
    assert.equal(basculerModule(conf.selection, 'M07', true, conf.impossibles ?? []).refus, null, 'M07 cochable au configurateur');
    const sel: CodeModule[] = ['M01', 'M03', 'M06', 'M07'];
    const dv = devisDeSelection(sel, { maintenant: T0 });
    assert.equal(dv.lignes.find((l) => l.code === 'M07')!.prix_jetons, 490);
    const v = actionMissionDuMessage(messageValidation({ missionId: conf.missionId, selection: dv.lignes.map((l) => l.code), totalJetons: dv.total_jetons, versionGrille: dv.version_grille, empreinteCatalogue: dv.empreinte_catalogue, adresse: ADRESSE }))!;
    const s = await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_action: v }, d0);
    assert.equal(s.status, 'ok', s.message);
    const m = (s.data!.modules as { code: string; statut: string; jetons_debites: number; raison: string | null }[]);
    const m07 = m.find((x) => x.code === 'M07')!;
    const m06 = m.find((x) => x.code === 'M06')!;
    assert.equal(m06.statut, 'livre', JSON.stringify(m06));
    assert.equal(m07.statut, 'livre', JSON.stringify(m07));
    assert.equal(m07.jetons_debites, 490);
    const carte = lireCarteMaquette3D({ id: 'tc', name: 'mission_carte', status: 'success', output: s });
    assert.ok(carte?.proposition, 'carte relue par le site');
    assert.deepEqual(carte!.proposition!.parcelles, [IDU]);
  });
});

test('interrupteurs éteints, M07 ouvert dans la grille : sortie sans carte maquette (exécutant non branché → remboursé)', async () => {
  publierM07Disponible();
  const db = new BaseFictive({ soldes: { [U]: 3000 }, maintenant: () => T0 });
  const d0 = deps(db);
  const sel: CodeModule[] = ['M01', 'M03', 'M06', 'M07'];
  const dv = devisDeSelection(sel, { maintenant: T0 });
  const p = await executerOutilMissionCarte({ operation: 'proposer', adresse: ADRESSE }, {}, d0);
  const conf = blocsDe(p).find((b) => b.type === 'configurateur_mission') as BlocConfigurateurMission;
  const v = actionMissionDuMessage(messageValidation({ missionId: conf.missionId, selection: dv.lignes.map((l) => l.code), totalJetons: dv.total_jetons, versionGrille: dv.version_grille, empreinteCatalogue: dv.empreinte_catalogue, adresse: ADRESSE }))!;
  const s = await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_action: v }, d0);
  assert.equal(s.data?.maquette_3d, undefined);
  const m07 = (s.data?.modules as { code: string; jetons_debites: number }[] | undefined)?.find((x) => x.code === 'M07');
  if (m07) assert.equal(m07.jetons_debites, 0, 'jamais débité sans exécutant');
});
