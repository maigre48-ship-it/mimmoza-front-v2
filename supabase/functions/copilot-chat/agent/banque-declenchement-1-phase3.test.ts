// supabase/functions/copilot-chat/agent/banque-declenchement-1-phase3.test.ts
// BANQUE-DECLENCHEMENT-1, phase 3 (décisions d'Albé du 09/12) — terrain bâti : M13 et M17 BLOQUÉS (en attente de la
// précision du projet, rien de débité) puis repris ; réponse déterministe (carte `repondre_mission` ou chat + mission en
// attente lue en base) ; état « en attente » des modules par la migration à décider, avec et sans elle.
// Données FICTIVES, faux client Supabase, aucun réseau ni modèle.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/agent/banque-declenchement-1-phase3.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { encoderAction, validerMessageBlocs } from '../../_shared/conversation/blocs.ts';
import { basculerModule, devisDeSelection, selectionDuPack } from '../../_shared/mission-carte/configurateur.ts';
import { PortFacturationMemoire, type ResultatModule } from '../../_shared/mission-carte/execution.ts';
import { PortFacturationSupabase } from '../../_shared/mission-carte/port-supabase.ts';
import { BaseFictive } from '../../_shared/mission-carte/__outils__/baseFictive.ts';
import { construireEtudeMarche } from '../../_shared/marche/etudeMarche.ts';
import { GRANDE_VILLE_FICTIVE, SOURCE_FICTIVE, grandeVilleFictive } from '../../_shared/marche/__fixtures__/dvf-fictif.ts';
import { executerSyntheseUrbanisme, type SourcesUrbanisme } from './urbanisme.ts';
import { FICTIF, pagesAscainUC, rectangle, texteMarque } from '../../_shared/urbanisme/fixtures/jeux.ts';
import { construireSynthese } from '../../_shared/urbanisme/synthese.ts';
import { blocContraintes } from '../../_shared/urbanisme/bloc.ts';
import { executeursReels, prealablesReels, type AppelerOutil, type SortieOutilChat } from './mission-carte-reels.ts';
import { executerOutilMissionCarte, type ModeReelMissionCarte } from './mission-carte.ts';
import { programmeDeLaMission } from './mission-carte-documents.ts';
import {
  CHAMP_PRIX_SAISI, CHAMP_PROJET_BATI, lireAttenteMission, lireProjetBati, programmeConfirme, reponseDeLaCarte, repriseDuTour,
  type BatiParcelle,
} from './mission-carte-saisie.ts';
import type { CodeModule } from '../../_shared/billing/catalogue.ts';

const T0 = Date.UTC(2026, 11, 9, 10, 0, 0);
const U = '00000000-0000-4000-8000-00000000dddd';
const ADRESSE = '1 rue FICTIVE, 64310 Ascain';
const IDU = '64065000AB0001';
const BATI: BatiParcelle = { surfaceParcelleM2: 36983, empriseBatieM2: 5424, tauxOccupation: 0.1467, source: 'cadastre (FICTIF)' };
const ALLUME = (k: string) => (k === 'COPILOT_MISSION_CARTE' ? 'actif' : undefined);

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
const etude = (sansNeuf: boolean) => construireEtudeMarche(
  grandeVilleFictive().filter((l) => !sansNeuf || !/futur d.achèvement/i.test(String((l as unknown as Record<string, unknown>).nature_mutation ?? ''))), {
    centre: { lat: GRANDE_VILLE_FICTIVE.lat, lon: GRANDE_VILLE_FICTIVE.lon }, centreOrigine: 'point', rayonM: 1000, mois: 24,
    aujourdhui: '2026-12-02', moisDisponibles: 72, commune: { insee: GRANDE_VILLE_FICTIVE.insee, nom: 'FICTIF' }, source: SOURCE_FICTIVE, typeProjet: 'collectif',
  });
function outils(avecNeuf: boolean): AppelerOutil {
  return async (nom, input): Promise<SortieOutilChat> => {
    switch (nom) {
      case 'get_parcelle_depuis_adresse':
        return { status: 'ok', source: 'FICTIF', data: {
          adresse: { libelle: ADRESSE, precision: 'housenumber', score_confiance: 96, code_insee: '64065', commune: 'Ascain (FICTIF)' },
          parcelle: { idu: IDU, code_insee: '64065', section: 'AB', numero: '0001', contenance_m2: 1200 },
          a_utiliser_ensuite: { cadastral_ref: IDU, lat: 43.35, lng: -1.62, code_insee: '64065' } } };
      case 'synthese_urbanisme': return executerSyntheseUrbanisme(input, sourcesUrba(), new Date(T0));
      case 'get_risks_georisques':
        return { status: 'ok', source: 'FICTIF', data: { point_origine: 'cadastre', categories: [{ nom: 'Naturels', niveau_risque: 'faible', criteres_mesures: 5, criteres_total: 6 }], faits: { inondation: { zone_inondable: false, ppri: null }, seisme: { zone: 3 } } } };
      case 'get_dvf_comparables': return { status: 'ok', source: 'dvf-comparables-v1', data: { etude: etude(!avecNeuf) } };
      default: return { status: 'error', message: `outil inattendu ${nom}` };
    }
  };
}
const selection = (): CodeModule[] => basculerModule(selectionDuPack('faisabilite'), 'M17', true).selection as CodeModule[];
function validation() {
  const sel = selection();
  const d = devisDeSelection(sel, { maintenant: T0 });
  return { missionId: 'mc-fictif-p3', selection: sel, totalJetons: d.total_jetons, versionGrille: d.version_grille, empreinteCatalogue: d.empreinte_catalogue, adresse: ADRESSE };
}
/** Mode réel de l'outil sur un port EN MÉMOIRE (mêmes règles que les RPC), rattachement simulé. */
function modeReel(port: PortFacturationMemoire, avecNeuf: boolean): ModeReelMissionCarte {
  const appeler = outils(avecNeuf);
  const ex = () => executeursReels({ appeler, adresse: ADRESSE, lireBati: () => Promise.resolve(BATI) });
  return {
    userId: U, impossibles: [], lireSolde: async () => 5000,
    creerPort: () => port, executeurs: ex, prealables: () => prealablesReels(appeler),
    rattacher: async (filtre) => {
      const a = port.attente;
      if (!a || (filtre?.champ !== undefined && a.demande.champ !== filtre.champ)) return null;
      port.attente = null;
      return { port, reprise: { ...a.reprise, cle_mission: 'mc-fictif-p3' }, executeurs: ex() };
    },
  };
}
const deps = (r: ModeReelMissionCarte) => ({ maintenant: () => T0, nouvelId: () => 'mc-fictif-x', reel: r });

// ── Lecture des réponses ─────────────────────────────────────────────────────

test('précision du projet lue : démolition, surélévation (avec ou sans surface), extension, programme saisi', () => {
  assert.deepEqual(lireProjetBati('démolition-reconstruction'), { type: 'demolition_reconstruction' });
  assert.deepEqual(lireProjetBati('Surélévation de 600 m² de SDP'), { type: 'surelevation', sdpM2: 600, logements: null });
  assert.deepEqual(lireProjetBati('surélévation'), { type: 'surelevation', sdpM2: null, logements: null });
  assert.deepEqual(lireProjetBati('extension de 1 200 m2'), { type: 'extension', sdpM2: 1200, logements: null });
  assert.deepEqual(lireProjetBati('40 logements'), { type: 'programme', sdpM2: null, logements: 40 });
  assert.equal(lireProjetBati('Quels sont les risques ?'), null);
});

test('programme confirmé : SDP du projet, logements par le MÊME moteur que M06 (cohérence vérifiée par M17)', () => {
  const m06: ResultatModule = { blocs: [], artefacts: ['p'], donnees: { sdp_m2: 60000, shab_m2: 51000, logements: 813, terrain_bati: true } };
  const c = programmeConfirme(m06, { type: 'programme', sdpM2: null, logements: 40 })!;
  assert.equal(c.donnees?.programme_confirme, true);
  assert.equal(c.donnees?.logements, 40);
  assert.ok(programmeDeLaMission({ livres: new Map([['M06', c]]) }), 'M17 retrouve le même programme');
  assert.equal(programmeConfirme(m06, { type: 'surelevation', sdpM2: null, logements: null }), null, 'surface manquante : question reposée');
  assert.equal(programmeConfirme(m06, { type: 'demolition_reconstruction' })!.donnees?.sdp_m2, 60000);
});

test('réponse saisie sur la carte : action repondre_mission lue par le serveur (prix et projet)', () => {
  const msg = (champ: string, valeur: string) => encoderAction({ action: 'repondre_mission', projetId: 'mission-sans-projet', objet: { type: 'mission', id: 'mc-fictif-p3' }, contexte: { champ, valeur } }, `Ma réponse : ${valeur}`);
  assert.deepEqual(reponseDeLaCarte(msg(CHAMP_PRIX_SAISI, '7500')), { champ: CHAMP_PRIX_SAISI, valeur: 7500, origine: 'carte', missionCle: 'mc-fictif-p3' });
  assert.deepEqual(reponseDeLaCarte(msg(CHAMP_PROJET_BATI, '40 logements'))?.valeur, { type: 'programme', sdpM2: null, logements: 40 });
  assert.equal(reponseDeLaCarte(msg(CHAMP_PRIX_SAISI, '12'))?.valeur, null, 'illisible : question reposée');
  assert.equal(reponseDeLaCarte('7 500 € HT/m²'), null);
});

test('réponse dans le chat DÉTERMINISTE : retenue seulement si une mission attend CE champ en base (lecture faite seulement si une valeur est lue)', async () => {
  let lectures = 0;
  const attente = (champ: string | null) => () => { lectures++; return Promise.resolve(champ ? { champ } : null); };
  const p = { outilsDisponibles: ['mission_carte'], lire: ALLUME };
  assert.deepEqual(await repriseDuTour({ ...p, message: '7 500 € HT/m²', lireAttente: attente(CHAMP_PRIX_SAISI) }), { champ: CHAMP_PRIX_SAISI, valeur: 7500, origine: 'chat' });
  assert.equal(await repriseDuTour({ ...p, message: '7 500 € HT/m²', lireAttente: attente(null) }), null, 'aucune mission en attente');
  assert.equal(await repriseDuTour({ ...p, message: '7 500 € HT/m²', lireAttente: attente(CHAMP_PROJET_BATI) }), null, 'autre champ attendu');
  assert.deepEqual((await repriseDuTour({ ...p, message: 'ce sera une démolition-reconstruction', lireAttente: attente(CHAMP_PROJET_BATI) }))?.valeur, { type: 'demolition_reconstruction' });
  lectures = 0;
  assert.equal(await repriseDuTour({ ...p, message: 'Quels sont les risques ?', lireAttente: attente(CHAMP_PRIX_SAISI) }), null);
  assert.equal(lectures, 0, 'aucune lecture en base sans valeur dans le message');
  assert.equal(await repriseDuTour({ ...p, lire: () => undefined, message: '7 500 € HT/m²', lireAttente: attente(CHAMP_PRIX_SAISI) }), null, 'interrupteur éteint');
});

test('lecture de la mission en attente (agent_missions.etat) : champ attendu ; rien sinon', async () => {
  const db = new BaseFictive();
  db.missions.push({ id: 'm1', user_id: U, type: 'mission_carte', statut: 'attente_utilisateur', etat: { mission_carte_reprise: { saisie: { champ: CHAMP_PROJET_BATI } } } });
  assert.deepEqual(await lireAttenteMission(db as never, U), { champ: CHAMP_PROJET_BATI });
  assert.equal(await lireAttenteMission(db as never, 'autre'), null);
  assert.equal(await lireAttenteMission(db as never, null), null);
});

// ── Terrain bâti : M13 et M17 bloqués, puis repris ────────────────────────────

test('terrain bâti : M13 et M17 en ATTENTE de la précision du projet (rien débité), carte avec champ de saisie ; reprise « surélévation » incomplète → reposée ; « 40 logements » → M13 et M17 livrés', async () => {
  const port = new PortFacturationMemoire(5000, () => T0);
  const r = modeReel(port, true);
  const s1 = await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_action: validation() }, deps(r));
  assert.equal(s1.data?.en_attente, true, s1.message);
  assert.equal((s1.data?.saisie as { champ: string }).champ, CHAMP_PROJET_BATI);
  assert.deepEqual(s1.data?.modules_en_attente, ['M13', 'M17']);
  for (const c of ['M13', 'M17'] as const) {
    assert.equal(port.etat(c)?.statut, 'attente_utilisateur');
    assert.equal(port.etat(c)?.jetonsDebites, 0);
    assert.equal(port.etat(c)?.jetonsRembourses, 0);
  }
  assert.ok(!port.operations.some((o) => o.code === 'M13' && o.op === 'demarrer'), 'M13 jamais démarré');
  const v = validerMessageBlocs(s1.data?.mimmoza_blocs);
  assert.equal(v.ok, true, JSON.stringify(v.erreurs));
  const action = v.message!.blocs.find((b) => b.type === 'action');
  assert.ok(action && action.type === 'action' && action.actions[0].action === 'repondre_mission' && action.actions[0].contexte?.champ === CHAMP_PROJET_BATI);
  assert.match(s1.message!, /précisez le projet/i);

  const s2 = await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_reprise: { champ: CHAMP_PROJET_BATI, valeur: { type: 'surelevation', sdpM2: null, logements: null }, origine: 'carte' } }, deps(r));
  assert.equal(s2.data?.en_attente, true, 'surface manquante : toujours en attente');
  assert.match(JSON.stringify(s2.data?.saisie), /surface de plancher créée/);

  const s3 = await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_reprise: { champ: CHAMP_PROJET_BATI, valeur: { type: 'programme', sdpM2: null, logements: 40 }, origine: 'chat' } }, deps(r));
  assert.equal(s3.status, 'ok', s3.message);
  assert.equal(s3.data?.reprise, true);
  assert.equal(port.etat('M13')?.statut, 'livre');
  assert.equal(port.etat('M17')?.statut, 'livre');
  assert.match(s3.message!, /projet confirmé : programme saisi/);
});

test('terrain bâti puis prix du neuf introuvable : deux attentes successives, réponses gardées, puis tout livré', async () => {
  const port = new PortFacturationMemoire(5000, () => T0);
  const r = modeReel(port, false);
  const s1 = await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_action: validation() }, deps(r));
  assert.equal((s1.data?.saisie as { champ: string }).champ, CHAMP_PROJET_BATI);
  const s2 = await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_reprise: { champ: CHAMP_PROJET_BATI, valeur: { type: 'demolition_reconstruction' }, origine: 'carte' } }, deps(r));
  assert.equal((s2.data?.saisie as { champ: string }).champ, CHAMP_PRIX_SAISI, 'projet confirmé, puis prix demandé');
  const s3 = await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_reprise: { champ: CHAMP_PRIX_SAISI, valeur: 7500, origine: 'carte' } }, deps(r));
  assert.equal(s3.status, 'ok', s3.message);
  assert.equal(port.etat('M17')?.statut, 'livre');
  assert.match(JSON.stringify(s3.data?.mimmoza_blocs), /démolition-reconstruction/);
});

test('réponse illisible : rien n’est repris, la question est reposée ; mauvaise mission / mauvais champ : refus propre', async () => {
  const port = new PortFacturationMemoire(5000, () => T0);
  const r = modeReel(port, true);
  await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_action: validation() }, deps(r));
  const s = await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_reprise: { champ: CHAMP_PROJET_BATI, valeur: null, origine: 'carte' } }, deps(r));
  assert.equal(s.status, 'error');
  assert.match(s.message!, /Réponse non comprise/);
  assert.ok(port.attente, 'mission toujours en attente');
  const t = await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_reprise: { champ: CHAMP_PRIX_SAISI, valeur: 7500, origine: 'chat' } }, deps(r));
  assert.equal(t.status, 'error');
  assert.match(t.message!, /n’attend de réponse/);
});

// ── Port Supabase : AVANT et APRÈS la migration mission_module_attendre ───────────────────────────────────────

class BaseAvecAttente extends BaseFictive {
  override rpc(fn: string, a: Record<string, unknown> = {}) {
    if (fn === 'mission_module_attendre') {
      this.appels.push(`rpc:${fn}`);
      const r = this.modules.find((x) => x.id === a.p_module_id)!;
      if (!['devis', 'en_attente'].includes(String(r.statut))) return Promise.resolve({ data: null, error: { message: 'MODULE_DEJA_DEMARRE' } });
      Object.assign(r, { statut: 'attente_utilisateur', raison: a.p_question });
      return Promise.resolve({ data: r, error: null });
    }
    return super.rpc(fn, a);
  }
}

for (const [nom, fabrique, attendu] of [
  ['AVANT la migration (fonction absente)', () => new BaseFictive({ soldes: { [U]: 5000 }, maintenant: () => T0 }), 'indisponible'],
  ['APRÈS la migration', () => new BaseAvecAttente({ soldes: { [U]: 5000 }, maintenant: () => T0 }), 'posee'],
] as const) {
  test(`port Supabase ${nom} : mise en attente sans erreur, modules ${attendu === 'posee' ? '« attente_utilisateur »' : 'laissés « en_attente »'}, reprise possible`, async () => {
    const db = fabrique();
    const v = validation();
    const d = devisDeSelection(v.selection, { maintenant: T0 });
    const port = new PortFacturationSupabase(db as never, { userId: U, cleMission: v.missionId, objectif: 'test', adresse: ADRESSE, horloge: () => T0 });
    await port.reserver(d);
    const demande = { code: 'M13' as const, champ: CHAMP_PROJET_BATI, question: 'Précisez le projet', explication: 'x' };
    await port.mettreEnAttente(demande, { devis: d, livres: {}, en_attente: ['M13', 'M17'], saisie: demande, saisies: {} });
    assert.equal(port.attenteModules, attendu);
    const st = (c: string) => String(db.modules.find((m) => m.module_code === c)!.statut);
    if (attendu === 'posee') { assert.equal(st('M13'), 'attente_utilisateur'); assert.equal(st('M17'), 'attente_utilisateur'); }
    else assert.ok(['devis', 'en_attente'].includes(st('M13')));
    assert.equal(String(db.missions[0].statut), 'attente_utilisateur');
    assert.equal(await PortFacturationSupabase.rattacher(db as never, { userId: U, champ: CHAMP_PRIX_SAISI }), null, 'autre champ : rien repris');
    assert.equal(await PortFacturationSupabase.rattacher(db as never, { userId: U, champ: CHAMP_PROJET_BATI, cle: 'mc-autre' }), null, 'autre mission (carte périmée) : rien repris');
    assert.equal(String(db.missions[0].statut), 'attente_utilisateur');
    assert.ok(await PortFacturationSupabase.rattacher(db as never, { userId: U, champ: CHAMP_PROJET_BATI, cle: v.missionId }));
    assert.equal(String(db.missions[0].statut), 'en_cours');
  });
}
