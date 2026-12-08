// MISSION-CARTE-2 — mission à la carte en MODE RÉEL, de bout en bout, sans réseau ni base ni modèle :
//   · exécutants branchés sur les moteurs EXISTANTS (agent/mission-carte-reels.ts), avec des SORTIES D'OUTILS FICTIVES
//     au format exact des outils (adresse, cadastre, Géorisques) ou produites par les vrais moteurs sur des jeux FICTIFS
//     (synthèse d'urbanisme URBA : fixtures/jeux.ts ; étude DVF MARCHE : __fixtures__/dvf-fictif.ts) ;
//   · port de facturation réel (PortFacturationSupabase) sur un FAUX client Supabase (baseFictive.ts).
// Aucune de ces données n'est réelle (commune 99101, parcelle 64065000AB0001 des fixtures).
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/agent/mission-carte-reel.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { validerMessageBlocs, type BlocConfigurateurMission, type BlocSyntheseFinanciere } from '../../_shared/conversation/blocs.ts';
import { messageValidation, devisDeSelection } from '../../_shared/mission-carte/configurateur.ts';
import { executerMission } from '../../_shared/mission-carte/execution.ts';
import { PortFacturationMemoire } from '../../_shared/mission-carte/execution.ts';
import { BaseFictive } from '../../_shared/mission-carte/__outils__/baseFictive.ts';
import { executerSyntheseUrbanisme, type SourcesUrbanisme } from './urbanisme.ts';
import { FICTIF, pagesAscainUC, rectangle, texteMarque } from '../../_shared/urbanisme/fixtures/jeux.ts';
import { construireSynthese } from '../../_shared/urbanisme/synthese.ts';
import { blocContraintes } from '../../_shared/urbanisme/bloc.ts';
import { construireEtudeMarche } from '../../_shared/marche/etudeMarche.ts';
import { GRANDE_VILLE_FICTIVE, SOURCE_FICTIVE, grandeVilleFictive } from '../../_shared/marche/__fixtures__/dvf-fictif.ts';
import { actionMissionDuMessage, executerOutilMissionCarte } from './mission-carte.ts';
import { dependancesReelles, executeursReels, modulesImpossiblesServeur, MODULES_BRANCHES, type AppelerOutil, type SortieOutilChat } from './mission-carte-reels.ts';
import type { CodeModule } from '../../_shared/billing/catalogue.ts';

const T0 = Date.UTC(2026, 11, 3, 9, 0, 0);
const U = '00000000-0000-4000-8000-00000000bbbb';
const ADRESSE = '1 rue FICTIVE, 64310 Ascain';
const IDU = '64065000AB0001';
const TOUS = { urbanisme: true, risques: true, dvf: true };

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
/** Étude DVF du moteur MARCHE sur la grande ville FICTIVE ; `sansNeuf` : ventes en VEFA retirées (aucune vente de neuf). */
const etude = (sansNeuf = false) => construireEtudeMarche(
  grandeVilleFictive().filter((l) => !sansNeuf || !/futur d.achèvement/i.test(String((l as unknown as Record<string, unknown>).nature_mutation ?? ''))), {
    centre: { lat: GRANDE_VILLE_FICTIVE.lat, lon: GRANDE_VILLE_FICTIVE.lon }, centreOrigine: 'point', rayonM: 1000, mois: 24,
    aujourdhui: '2026-12-02', moisDisponibles: 72, commune: { insee: GRANDE_VILLE_FICTIVE.insee, nom: 'FICTIF' }, source: SOURCE_FICTIVE, typeProjet: 'collectif',
  });

/** Outils du chat FICTIFS (formes exactes des sorties). `o` : pannes et variantes. */
function outils(o: { adresseIntrouvable?: boolean; marcheSansNeuf?: boolean; journal?: string[] } = {}): AppelerOutil {
  return async (nom, input): Promise<SortieOutilChat> => {
    o.journal?.push(`${nom}:${JSON.stringify(input)}`);
    switch (nom) {
      case 'get_parcelle_depuis_adresse':
        if (o.adresseIntrouvable) return { status: 'not_found', source: 'Base Adresse Nationale', message: 'Adresse introuvable (FICTIF).' };
        return {
          status: 'ok', source: 'Base Adresse Nationale + API Carto cadastre (IGN) — FICTIF',
          data: {
            adresse: { libelle: ADRESSE, precision: 'housenumber', score_confiance: 96, code_insee: '64065', commune: 'Ascain (FICTIF)' },
            parcelle: { idu: IDU, code_insee: '64065', section: 'AB', numero: '0001', contenance_m2: 1200 },
            a_utiliser_ensuite: { cadastral_ref: IDU, lat: 43.35, lng: -1.62, code_insee: '64065' },
            avertissement: 'La parcelle retournée contient le point d’adresse (FICTIF).',
          },
        };
      case 'synthese_urbanisme': return executerSyntheseUrbanisme(input, sourcesUrba(), new Date(T0));
      case 'get_risks_georisques':
        return { status: 'ok', source: 'risk-study (FICTIF)', data: { point_origine: 'cadastre', categories: [{ nom: 'Naturels', niveau_risque: 'faible', criteres_mesures: 5, criteres_total: 6 }], faits: { inondation: { zone_inondable: false, ppri: null }, seisme: { zone: 3 } } } };
      case 'get_dvf_comparables':
        return { status: 'ok', source: 'dvf-comparables-v1', data: { etude: etude(o.marcheSansNeuf) } };
      default: return { status: 'error', message: `outil inattendu ${nom}` };
    }
  };
}
const FAISA: CodeModule[] = ['M01', 'M03', 'M04', 'M05', 'M06', 'M13'];
const AUTH = { userId: U, authHeader: 'Bearer FICTIF' };
/** executeTool FICTIF : vérifie qu'il reçoit exactement (outil, entrée, contexte, identité JWT) — jamais d'identité de mission. */
const executerFictif = (appeler: AppelerOutil) => (nom: string, input: Record<string, unknown>, ctx: object, auth: typeof AUTH, ...reste: unknown[]) => {
  assert.equal(reste.length, 0, 'aucun 5e argument (identité de mission)');
  assert.equal(auth, AUTH, 'identité = JWT vérifié du chat');
  assert.ok(ctx && typeof ctx === 'object');
  return appeler(nom, input);
};
const valider = (sel: CodeModule[], cle: string, adresse: string = ADRESSE) => {
  const d = devisDeSelection(sel, { maintenant: T0 });
  return actionMissionDuMessage(messageValidation({ missionId: cle, selection: sel, totalJetons: d.total_jetons, versionGrille: d.version_grille, empreinteCatalogue: d.empreinte_catalogue, adresse }));
};
const blocsDe = (s: { data?: Record<string, unknown> }) => {
  const r = validerMessageBlocs(s.data?.mimmoza_blocs);
  assert.deepEqual(r.erreurs, []);
  return r.message!.blocs;
};

test('pré-vol : un service non branché rend son module ET ses dépendants impossibles (devis identique des deux côtés)', () => {
  assert.deepEqual(modulesImpossiblesServeur(TOUS), []);
  // INTÉGRATION 14 (grille 2026-12-b ouverte) : M17 (exige M03, M13) et M18 (exige M06) deviennent impossibles aussi.
  assert.deepEqual(modulesImpossiblesServeur({ ...TOUS, urbanisme: false }).map((i) => i.code), ['M03', 'M06', 'M13', 'M17', 'M18']);
  assert.deepEqual(modulesImpossiblesServeur({ ...TOUS, dvf: false }).map((i) => i.code), ['M05', 'M17']); // M17 exige M05
  assert.deepEqual(MODULES_BRANCHES, ['M01', 'M03', 'M04', 'M05', 'M06', 'M13']);
});

test('exécutants RÉELS du pack Faisabilité : chaque module produit un résultat sourcé, le bilan est calculé par le moteur unique', async () => {
  const journal: string[] = [];
  const port = new PortFacturationMemoire(5000, () => T0);
  const d = devisDeSelection(FAISA, { maintenant: T0 });
  const r = await executerMission({ devis: d, validation: valider(FAISA, 'mc-r1'), executeurs: executeursReels({ appeler: outils({ journal }), adresse: ADRESSE }), port, maintenant: T0 });
  assert.equal(r.statut, 'terminee');
  assert.deepEqual(r.bilan!.lignes.map((l) => `${l.code}:${l.statut}`), FAISA.map((c) => `${c}:livre`), r.journal.join('\n'));
  assert.equal(r.bilan!.totalDebite, 1190);
  // Les outils suivants reçoivent la parcelle VÉRIFIÉE de M01 (jamais des coordonnées écrites par le modèle).
  assert.ok(journal.slice(1).every((j) => j.includes(IDU)), journal.join('\n'));
  const blocs = r.emissions.flatMap((e) => e.blocs);
  const types = blocs.map((b) => b.type);
  assert.ok(types.includes('contraintes_reglementaires') && types.includes('etude_marche') && types.includes('synthese_financiere'));
  const bilan = blocs.find((b) => b.type === 'synthese_financiere') as BlocSyntheseFinanciere;
  assert.equal(bilan.reference.moteur, 'bilan-unique');
  assert.ok(Math.abs(bilan.ca.valeur - bilan.prixRevient.valeur - bilan.marge.valeur) <= 1);
  assert.match(bilan.avertissements!.join(' '), /Charge foncière admissible/);
  const tout = JSON.stringify(blocs);
  assert.doesNotMatch(tout, /\bconforme\b/i, 'jamais « conforme »');
  assert.match(tout, /à valider par un professionnel/);
  assert.doesNotMatch(tout, /DONNÉES FICTIVES — démonstration CONFIG-1/, 'aucun résultat de la simulation');
});

test('marché sans vente de NEUF : le bilan n’est pas calculé depuis l’ancien → remboursé, le reste est livré', async () => {
  const port = new PortFacturationMemoire(5000, () => T0);
  const d = devisDeSelection(FAISA, { maintenant: T0 });
  const r = await executerMission({ devis: d, validation: valider(FAISA, 'mc-r2'), executeurs: executeursReels({ appeler: outils({ marcheSansNeuf: true }), adresse: ADRESSE }), port, maintenant: T0 });
  const l = (c: string) => r.bilan!.lignes.find((x) => x.code === c)!;
  assert.equal(l('M05').statut, 'livre');
  assert.equal(l('M13').statut, 'rembourse');
  assert.match(l('M13').raison ?? '', /NEUF/);
  assert.equal(l('M13').jetonsDebites, 0);
  assert.ok(!r.emissions.some((e) => e.code === 'M13'), 'rien du bilan n’est montré');
});

test('adresse introuvable : M01 remboursé, tous les modules qui en dépendent retirés et remboursés, 0 débit', async () => {
  const port = new PortFacturationMemoire(5000, () => T0);
  const d = devisDeSelection(FAISA, { maintenant: T0 });
  const r = await executerMission({ devis: d, validation: valider(FAISA, 'mc-r3'), executeurs: executeursReels({ appeler: outils({ adresseIntrouvable: true }), adresse: ADRESSE }), port, maintenant: T0 });
  assert.equal(r.bilan!.totalDebite, 0);
  assert.equal(r.bilan!.totalRembourse, 1190);
  assert.equal(r.emissions.length, 0);
});

test('point d’extension : un exécutant fourni pour un module non branché est pris, jamais pour un module branché', () => {
  const faux = () => Promise.reject(new Error('ne doit pas remplacer'));
  const ok = () => Promise.resolve({ blocs: [], artefacts: ['x'] });
  const ex = executeursReels({ appeler: outils(), adresse: ADRESSE, extensions: { M17: ok, M01: faux } });
  assert.equal(ex.M17, ok);
  assert.notEqual(ex.M01, faux);
});

test('OUTIL EN MODE RÉEL de bout en bout : adresse → configurateur (solde réel) → validation → débit réel → rendu ; rejeu sans double débit', async () => {
  const db = new BaseFictive({ soldes: { [U]: 2000 }, maintenant: () => T0 });
  let n = 0;
  const deps = { maintenant: () => T0, nouvelId: () => `mc-reel-${++n}`, ...dependancesReelles({ userId: U, admin: () => db, executer: executerFictif(outils()), auth: AUTH, ctx: {}, services: TOUS }) };
  const p = await executerOutilMissionCarte({ operation: 'proposer', adresse: ADRESSE }, {}, deps);
  assert.equal(p.status, 'ok', p.message);
  const [conf] = blocsDe(p) as BlocConfigurateurMission[];
  assert.equal(conf.fictif, undefined, 'pas de marque « fictif » en mode réel');
  assert.equal(conf.soldeJetons, 2000, 'solde lu dans credit_accounts');
  assert.equal(conf.adresse, ADRESSE);
  assert.equal(p.data!.simulation, false);
  const v = valider(conf.selection as CodeModule[], conf.missionId);
  assert.equal(v!.adresse, ADRESSE, 'l’adresse voyage avec la validation');
  const s = await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_action: v }, deps);
  assert.equal(s.status, 'ok', s.message);
  assert.equal(s.data!.total_debite_jetons, 1190);
  assert.equal(db.comptes.get(U), 810);
  const blocs = blocsDe(s);
  assert.equal(blocs[0].type, 'progression_taches');
  const recap = JSON.stringify(blocs.at(-1));
  assert.doesNotMatch(recap, /SIMULATION|FICTIVES/);
  assert.match(recap, /Débité : 1190 jetons/);
  // Rejeu exact de la même validation : refus, nouveau configurateur, aucun débit.
  const s2 = await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_action: v }, deps);
  assert.equal(s2.status, 'error');
  assert.match(s2.message!, /déjà été lancée/);
  assert.equal(db.comptes.get(U), 810);
  assert.ok(blocsDe(s2).some((b) => b.type === 'configurateur_mission'));
});

test('mode réel : sans identité, sans adresse, ou sans validation explicite → refus, rien n’est réservé', async () => {
  const db = new BaseFictive({ soldes: { [U]: 2000 }, maintenant: () => T0 });
  const avec = (userId: string | null) => ({ maintenant: () => T0, nouvelId: () => 'mc-x', ...dependancesReelles({ userId, admin: () => db, executer: executerFictif(outils()), auth: AUTH, ctx: {}, services: TOUS }) });
  assert.match((await executerOutilMissionCarte({ operation: 'proposer', adresse: ADRESSE }, {}, avec(null))).message!, /Identité non vérifiée/);
  assert.match((await executerOutilMissionCarte({ operation: 'proposer' }, {}, avec(U))).message!, /manque l’adresse/);
  assert.match((await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_action: null }, avec(U))).message!, /Aucune validation explicite/);
  const sansAdresse = await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_action: valider(FAISA, 'mc-y', '') }, avec(U));
  assert.match(sansAdresse.message!, /ne porte pas l’adresse/);
  assert.equal(db.missions.length, 0);
  assert.equal(db.comptes.get(U), 2000);
});

test('mode réel, urbanisme non ouvert : PLU, programme et bilan « impossibles » au configurateur et retirés du devis validé', async () => {
  const db = new BaseFictive({ soldes: { [U]: 2000 }, maintenant: () => T0 });
  const deps = { maintenant: () => T0, nouvelId: () => 'mc-z', ...dependancesReelles({ userId: U, admin: () => db, executer: executerFictif(outils()), auth: AUTH, ctx: {}, services: { ...TOUS, urbanisme: false } }) };
  const p = await executerOutilMissionCarte({ operation: 'proposer', adresse: ADRESSE }, {}, deps);
  const [conf] = blocsDe(p) as BlocConfigurateurMission[];
  // INTÉGRATION 14 (grille 2026-12-b ouverte) : M17 et M18 dépendent de modules impossibles.
  assert.deepEqual(conf.impossibles!.map((i) => i.code), ['M03', 'M06', 'M13', 'M17', 'M18']);
  assert.ok(!conf.selection.includes('M03'));
  const d = devisDeSelection(conf.selection, { maintenant: T0, impossibles: conf.impossibles });
  const v = actionMissionDuMessage(messageValidation({ missionId: conf.missionId, selection: conf.selection as CodeModule[], totalJetons: d.total_jetons, versionGrille: d.version_grille, empreinteCatalogue: d.empreinte_catalogue, adresse: ADRESSE }));
  const s = await executerOutilMissionCarte({ operation: 'valider' }, { mission_carte_action: v }, deps);
  assert.equal(s.status, 'ok', s.message);
  assert.equal(s.data!.total_debite_jetons, d.total_jetons);
});
