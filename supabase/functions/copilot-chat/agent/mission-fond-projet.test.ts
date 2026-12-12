// supabase/functions/copilot-chat/agent/mission-fond-projet.test.ts
// MISSION-FOND-PROJET-1 — une mission à la carte TERMINÉE EN TÂCHE DE FOND (COPILOT_MISSION_ASYNC) publie, en plus du
// message, une ligne `copilot_tool_calls` « mission_carte » qui porte `projet_mission` (même forme que le chemin
// synchrone) : le « Dossier banque » du site (donneesProjet.ts) y retrouve parcelle, programme et bilan de M13.
// Avant : seul le message (texte + blocs) était publié ; donneesProjet ne trouvait ni parcelle, ni programme, ni bilan.
// Chaîne réelle : moteur des tranches (avancerTranche, 2 tranches, point de reprise relu en JSON), exécutants réels sur
// les sorties d'outils FICTIVES de mission-carte-documents.test.ts (grille candidate 2026-12-b, M17 ouvert), faux client
// Supabase en mémoire. Aucune base, aucun réseau, aucun modèle.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs \
//        --import ./scripts/crochets-tests.mjs --test supabase/functions/copilot-chat/agent/mission-fond-projet.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import type { CodeModule } from '../../_shared/billing/catalogue.ts';
import { calculerDevisMission } from '../../_shared/billing/mission.ts';
import { grilleB } from '../../_shared/billing/grille-2026-12-b.ts';
import { grilleM07 } from '../../_shared/billing/grille-m07.ts';
import { messageValidation, type ValidationMission } from '../../_shared/mission-carte/configurateur.ts';
import { PortFacturationMemoire } from '../../_shared/mission-carte/execution.ts';
import type { ClientMissionCarte } from '../../_shared/mission-carte/port-supabase.ts';
import { clientFictif, type Tables } from '../../_shared/mission-file/__outils__/tablesFictives.ts';
import { blocsDeLIssue, type IssueFond } from '../../_shared/mission-file/fond.ts';
import { lirePoint, nouveauPoint, type PointMission } from '../../_shared/mission-file/point.ts';
import type { MissionDeFond } from '../../_shared/mission-file/supabase.ts';
import { avancerTranche, type DepotPoint, type EtatTravail, type ExecuteurLong } from '../../_shared/mission-file/tranche.ts';
import { executerSyntheseUrbanisme, type SourcesUrbanisme } from './urbanisme.ts';
import { FICTIF, pagesAscainUC, rectangle, texteMarque } from '../../_shared/urbanisme/fixtures/jeux.ts';
import { construireSynthese } from '../../_shared/urbanisme/synthese.ts';
import { blocContraintes } from '../../_shared/urbanisme/bloc.ts';
import { construireEtudeMarche } from '../../_shared/marche/etudeMarche.ts';
import { GRANDE_VILLE_FICTIVE, SOURCE_FICTIVE, grandeVilleFictive } from '../../_shared/marche/__fixtures__/dvf-fictif.ts';
import { actionMissionDuMessage } from './mission-carte.ts';
import { executeursReels, type AppelerOutil, type SortieOutilChat } from './mission-carte-reels.ts';
import type { ProjetMission } from './mission-carte-documents.ts';
import { ligneOutilProjetMission, projetMissionDeLIssue, publierDansConversation } from './mission-fond.ts';
import { donneesProjetDepuisConversation, type MessageProjet } from '../../../../src/spaces/copilot/rendu/export/donneesProjet.ts';
import { dossierBanqueDepuisProjet } from '../../../../src/spaces/copilot/rendu/export/dossierBanque.ts';
import { textesDuDocument } from '../../../../src/spaces/copilot/rendu/export/documentExport.ts';

const T0 = Date.UTC(2026, 11, 12, 9, 0, 0);
const A = '00000000-0000-4000-8000-0000000000aa';
const MA = '00000000-0000-4000-8000-00000000f001';
const CONV = '00000000-0000-4000-8000-00000000c0f1';
const ADRESSE = '1 rue FICTIVE, 64310 Ascain';
const IDU = '64065000AB0001';

// ── Sorties d'outils FICTIVES (mêmes jeux que mission-carte-documents.test.ts) ─────────────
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
const etude = () => construireEtudeMarche(grandeVilleFictive(), {
  centre: { lat: GRANDE_VILLE_FICTIVE.lat, lon: GRANDE_VILLE_FICTIVE.lon }, centreOrigine: 'point', rayonM: 1000, mois: 24,
  aujourdhui: '2026-12-02', moisDisponibles: 72, commune: { insee: GRANDE_VILLE_FICTIVE.insee, nom: 'FICTIF' }, source: SOURCE_FICTIVE, typeProjet: 'collectif',
});
/** `apresDvf` : appelé après la sortie DVF (M05) — sert à épuiser la première tranche (fin de tranche réelle). */
function outils(apresDvf: () => void = () => {}): AppelerOutil {
  return async (nom, input): Promise<SortieOutilChat> => {
    switch (nom) {
      case 'get_parcelle_depuis_adresse':
        return {
          status: 'ok', source: 'Base Adresse Nationale + API Carto cadastre (IGN) — FICTIF',
          data: {
            adresse: { libelle: ADRESSE, precision: 'housenumber', score_confiance: 96, code_insee: '64065', commune: 'Ascain (FICTIF)' },
            parcelle: { idu: IDU, code_insee: '64065', section: 'AB', numero: '0001', contenance_m2: 1200 },
            a_utiliser_ensuite: { cadastral_ref: IDU, lat: 43.35, lng: -1.62, code_insee: '64065' },
          },
        };
      case 'synthese_urbanisme': return executerSyntheseUrbanisme(input, sourcesUrba(), new Date(T0));
      case 'get_risks_georisques':
        return { status: 'ok', source: 'risk-study (FICTIF)', data: { point_origine: 'cadastre', categories: [{ nom: 'Naturels', niveau_risque: 'faible', criteres_mesures: 5, criteres_total: 6 }], faits: { seisme: { zone: 3 } } } };
      case 'get_dvf_comparables': { const s = { status: 'ok', source: 'dvf-comparables-v1', data: { etude: etude() } }; apresDvf(); return s; }
      default: return { status: 'error', message: `outil inattendu ${nom}` };
    }
  };
}

class DepotMemoire implements DepotPoint {
  json: string | null = null;
  lire(): Promise<PointMission | null> { return Promise.resolve(this.json ? lirePoint({ mission_file: JSON.parse(this.json) }) : null); }
  ecrire(json: string): Promise<void> { this.json = json; return Promise.resolve(); }
}

/** Module long FICTIF (M07, « moteur ») : déposé à la 1re tranche, terminé avant la 2e (aucune donnée réelle). */
function m07Fictif() {
  let etat: EtatTravail = { statut: 'en_attente' };
  const ex: ExecuteurLong = {
    enfiler: () => Promise.resolve({ travailId: 'travail-m07-fictif' }),
    lire: () => Promise.resolve(etat),
    finaliser: () => Promise.resolve({ blocs: [{ type: 'texte', markdown: 'Maquette FICTIVE (test MISSION-FOND-PROJET-1).', resume: 'Maquette fictive.' }], artefacts: ['fictif:m07'] }),
  };
  return { ex, terminer: () => { etat = { statut: 'termine', resultat: { fictif: true } }; } };
}

/**
 * Mission de fond réelle en 2 tranches, cas visé : la 1re tranche (chat) livre M01…M13 et M17 et dépose M07 au moteur
 * (« à suivre ») ; la 2e tranche (route planifiée, point de reprise relu en JSON) reçoit M07 et CLÔT la mission : c'est
 * elle qui publie (publierDansConversation). Grille M07 (candidate) : M07 et M17 ouverts.
 */
async function missionDeFondTerminee(sel: CodeModule[]) {
  const g = grilleM07();
  const devis = calculerDevisMission(sel.map((code) => ({ code })), { maintenant: T0, catalogue: { modules: g.modules, packs: g.packs, version: g.version } });
  const cle = `mfp1-${sel.join('')}`;
  const validation = actionMissionDuMessage(messageValidation({
    missionId: cle, selection: devis.lignes.map((l) => l.code), totalJetons: devis.total_jetons, versionGrille: devis.version_grille, empreinteCatalogue: devis.empreinte_catalogue, adresse: ADRESSE,
  })) as unknown as ValidationMission;
  let now = T0;
  const horloge = () => now;
  const port = new PortFacturationMemoire(10_000, horloge);
  const depot = new DepotMemoire();
  const m07 = m07Fictif();
  const commun = { port, depot, executeurs: executeursReels({ appeler: outils(), adresse: ADRESSE }), longs: { M07: m07.ex }, horloge, budgetMs: 600_000 };
  const r1 = await avancerTranche({ ...commun, point: nouveauPoint({ cleMission: cle, adresse: ADRESSE, devis, maintenant: T0 }), lancement: { validation } });
  assert.equal(r1.rapport.statut, 'a_suivre', r1.point.journal.join('\n'));
  assert.notEqual(port.etat('M07')?.statut, 'livre', 'M07 attend le moteur');
  m07.terminer();
  now = T0 + 120_000;
  const r2 = await avancerTranche({ ...commun, point: (await depot.lire())! });
  assert.equal(r2.rapport.statut, 'terminee', r2.point.journal.join('\n'));
  assert.equal(port.etat('M07')?.statut, 'livre');
  // Issue de fin, construite EXACTEMENT comme avancerMissionsDeFond (fond.ts) avant `publier`.
  const issue: IssueFond = { rapport: r2.rapport, point: r2.point, ...blocsDeLIssue(r2, port, cle) };
  const m: MissionDeFond = { id: MA, user_id: A, worker: null, bail_jusqu_a: null, conversation_id: CONV, projet_id: null, criteres: { cle_mission: cle }, point: r2.point };
  return { issue, m, port };
}

/**
 * CONSTAT (hors du correctif, décision d'Albé) : quand M03 / M04 / M05 / M13 sont livrés dans une tranche ANTÉRIEURE à
 * celle de M17, le point de reprise ne garde pas leurs blocs (bornerPoint) et M17 tombe en panne (remboursé).
 */
async function missionSepareeDeM17() {
  const g = grilleB();
  const devis = calculerDevisMission([{ code: 'M17' as CodeModule }], { maintenant: T0, catalogue: { modules: g.modules, packs: g.packs, version: g.version } });
  const validation = actionMissionDuMessage(messageValidation({
    missionId: 'mfp1-separee', selection: devis.lignes.map((l) => l.code), totalJetons: devis.total_jetons, versionGrille: devis.version_grille, empreinteCatalogue: devis.empreinte_catalogue, adresse: ADRESSE,
  })) as unknown as ValidationMission;
  let now = T0;
  const BUDGET = 600_000;
  const horloge = () => now;
  const port = new PortFacturationMemoire(10_000, horloge);
  const depot = new DepotMemoire();
  // La 1re tranche s'épuise juste après M05 (DVF) : M06, M13 et M17 passent à la tranche planifiée.
  const commun = { port, depot, executeurs: executeursReels({ appeler: outils(() => { now = T0 + BUDGET; }), adresse: ADRESSE }), horloge, budgetMs: BUDGET };
  const r1 = await avancerTranche({ ...commun, point: nouveauPoint({ cleMission: 'mfp1-separee', adresse: ADRESSE, devis, maintenant: T0 }), lancement: { validation } });
  assert.equal(r1.rapport.statut, 'a_suivre');
  now = T0 + 10 * BUDGET;
  const r2 = await avancerTranche({ ...commun, point: (await depot.lire())! });
  return { r2, port };
}

/** Relecture du site (copilotClient.fetchMessages) : messages + appels d'outils groupés par message_id. */
function conversationRelue(t: Tables): MessageProjet[] {
  return (t.copilot_messages ?? []).map((row) => ({
    id: String(row.id), role: row.role as 'assistant', status: 'complete', createdAt: '2026-12-12T09:20:00Z',
    text: String(((row.content as Array<{ text?: string }>)[0] ?? {}).text ?? ''),
    toolCalls: (t.copilot_tool_calls ?? []).filter((tc) => tc.message_id === row.id).map((tc) => ({ id: String(tc.id), name: String(tc.tool_name), status: String(tc.status), output: tc.tool_output })),
  } as MessageProjet));
}
const statutDossier = (msgs: MessageProjet[]) => /Statut du dossier : (bilan calculé|bilan à compléter|bilan non renseigné)/.exec(textesDuDocument(dossierBanqueDepuisProjet(donneesProjetDepuisConversation(msgs), '2026-12-12')).join('\n'))?.[1];

test('mission de fond terminée (M17 livré) : le dossier banque du site retrouve parcelle, programme et bilan de M13', async () => {
  const { issue, m } = await missionDeFondTerminee(['M07', 'M17']);
  const d13 = issue.rapport.donneesLivrees!.M13!;
  assert.ok(d13.bilan_programme, 'M13 a rendu son bilan programme (sinon le test ne prouve rien)');
  const t: Tables = { copilot_conversations: [{ id: CONV, user_id: A }] };
  const journal = { appels: [] as string[] };
  await publierDansConversation(clientFictif(t, journal) as unknown as ClientMissionCarte, m, issue);
  assert.deepEqual(journal.appels, ['copilot_conversations.select', 'copilot_messages.insert', 'copilot_tool_calls.insert']);
  assert.equal(t.copilot_messages.length, 1);
  assert.equal(t.copilot_tool_calls.length, 1);
  const tc = t.copilot_tool_calls[0];
  assert.equal(tc.message_id, t.copilot_messages[0].id, 'rattachée au message publié');
  assert.equal(tc.conversation_id, CONV);
  assert.equal(tc.user_id, A);
  assert.equal(tc.tool_name, 'mission_carte');
  assert.equal(tc.status, 'success');
  const out = tc.tool_output as { status: string; data: Record<string, unknown> };
  assert.equal(out.status, 'ok');
  assert.equal('mimmoza_blocs' in out.data, false, 'blocs déjà dans le texte du message : jamais deux fois');
  const pm = out.data.projet_mission as ProjetMission;
  assert.deepEqual(pm, projetMissionDeLIssue(issue), 'même projet_mission que le chemin synchrone (projetMissionDuRapport)');
  assert.deepEqual(pm.documents, ['dossier_banque']);
  assert.ok(!JSON.stringify(tc).match(/\bconforme\b/i));

  // Côté site : avant le correctif, aucune ligne d'outil → rien ; après → parcelle, programme et bilan.
  const avant = donneesProjetDepuisConversation(conversationRelue({ ...t, copilot_tool_calls: [] }));
  assert.equal(avant.parcelle, null);
  assert.equal(avant.programme, undefined);
  assert.equal(avant.bilan, null);
  const msgs = conversationRelue(t);
  const d = donneesProjetDepuisConversation(msgs);
  assert.equal(d.parcelle?.idu, IDU);
  assert.equal(d.parcelle?.insee, pm.parcelle.insee);
  assert.ok(d.programme, 'programme de M06 retrouvé');
  assert.equal(d.programme!.sdp_m2, pm.programme!.sdp_m2);
  assert.equal(d.programme!.logements, issue.rapport.donneesLivrees!.M06!.logements, 'même programme que M06');
  assert.equal(d.bilan?.etat, 'complet');
  const b = d13.bilan_programme as { data: Record<string, unknown> };
  assert.equal(d.bilan!.resultat, b.data.resultat_eur, 'mêmes montants que M13');
  assert.equal(d.bilan!.caHt, b.data.recettes_eur);
  assert.equal(statutDossier(msgs), 'bilan calculé');
  assert.equal(statutDossier(conversationRelue({ ...t, copilot_tool_calls: [] })), 'bilan non renseigné', 'avant le correctif');
});

test('sans M17 / M18 livré : publication STRICTEMENT inchangée (pas de select, aucune ligne d’outil)', async () => {
  const { issue, m } = await missionDeFondTerminee(['M07', 'M13']);
  assert.equal(projetMissionDeLIssue(issue), null);
  const t: Tables = { copilot_conversations: [{ id: CONV, user_id: A }] };
  const journal = { appels: [] as string[] };
  let select = 0;
  const base = clientFictif(t, journal);
  const db = { rpc: base.rpc, from: (n: string) => { const q = base.from(n) as Record<string, unknown>; const ins = q.insert as (v: unknown) => Record<string, unknown>; q.insert = (v: unknown) => { const r = ins(v); const s = r.select as (...a: unknown[]) => unknown; r.select = (...a: unknown[]) => { select++; return s(...a); }; return r; }; return q; } };
  await publierDansConversation(db as unknown as ClientMissionCarte, m, issue);
  assert.deepEqual(journal.appels, ['copilot_conversations.select', 'copilot_messages.insert']);
  assert.equal(select, 0, 'insertion du message identique à avant');
  assert.equal(t.copilot_tool_calls, undefined);
});

test('mission en question (non terminée) : aucun projet_mission ; erreur d’écriture de la ligne d’outil : jamais bloquante', async () => {
  const { issue, m } = await missionDeFondTerminee(['M07', 'M17']);
  assert.equal(projetMissionDeLIssue({ rapport: { ...issue.rapport, statut: 'en_attente_saisie' } }), null);
  assert.equal(projetMissionDeLIssue({ rapport: { ...issue.rapport, statut: 'a_suivre' } }), null);
  // Panne de copilot_tool_calls : le message reste publié, aucune exception (sinon il serait republié au tick suivant).
  const t: Tables = { copilot_conversations: [{ id: CONV, user_id: A }] };
  const base = clientFictif(t);
  const db = { rpc: base.rpc, from: (n: string) => (n === 'copilot_tool_calls' ? { insert: () => Promise.resolve({ data: null, error: { message: 'panne simulée' } }) } : base.from(n)) };
  const err = console.error; console.error = () => {};
  try { await publierDansConversation(db as unknown as ClientMissionCarte, m, issue); } finally { console.error = err; }
  assert.equal(t.copilot_messages.length, 1);
  // Conversation d'un autre utilisateur : rien n'est écrit.
  const t2: Tables = { copilot_conversations: [{ id: CONV, user_id: '00000000-0000-4000-8000-0000000000bb' }] };
  await publierDansConversation(clientFictif(t2) as unknown as ClientMissionCarte, m, issue);
  assert.equal(t2.copilot_messages, undefined);
  assert.equal(t2.copilot_tool_calls, undefined);
});

test('ligne d’outil : mêmes colonnes que saveAssistantMessage (index.ts), aucune nouvelle colonne', () => {
  const l = ligneOutilProjetMission({ id: MA, user_id: A, conversation_id: CONV }, '00000000-0000-4000-8000-00000000e001', { version: 1, parcelle: { idu: IDU, commune: null, insee: null, surfaceM2: null }, adresse: null, programme: null, documents: ['dossier_banque'] });
  assert.deepEqual(Object.keys(l).sort(), ['conversation_id', 'duration_ms', 'error', 'message_id', 'status', 'tool_input', 'tool_name', 'tool_output', 'user_id']);
});

test('CONSTAT (décision d’Albé, hors correctif) : M17 dans une tranche postérieure à M03/M04/M05 → panne, aucun projet_mission', { todo: 'M17 relit les blocs des modules livrés, que le point de reprise ne garde pas (bornerPoint)' }, async () => {
  const { r2, port } = await missionSepareeDeM17();
  assert.equal(port.etat('M17')?.statut, 'livre', r2.rapport.journal.join('\n'));
});
