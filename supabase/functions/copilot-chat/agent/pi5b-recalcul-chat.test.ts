// PARCOURS-INTEGRATION-5B (D-PI5-4) — second bilan RECALCULÉ aussi lors d'une REPRISE DANS LE CHAT.
// Avant ce lot, `avecMissionDeFond` (chat) enveloppait l'exécutant M07 par { enfiler, lire, finaliser } seulement : la
// méthode facultative `recalculer` (SECOND-BILAN-RECALC-1) ne passait pas, et le second bilan n'était recalculé que dans
// la route planifiée. Ici, même chaîne que secondBilanRecalc.test.ts (Ascain AP0350, sorties figées, moteur SIMULÉ,
// prix SAISI 5 200 € HT = valeur SIMULÉE déjà utilisée par parcours-mission-1.test.ts), mais la tranche 2 (réponse de
// l'utilisateur à la question de M13) passe par `deps.reel.fond.reprendre` du chat : exécutant M07 construit par le chat.
// Aucun réseau, base ni modèle (tables fictives en mémoire).
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/agent/pi5b-recalcul-chat.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import type { CodeModule } from '../../_shared/billing/catalogue.ts';
import { grilleM07 } from '../../_shared/billing/grille-m07.ts';
import { devisDeSelection, type ValidationMission } from '../../_shared/mission-carte/configurateur.ts';
import { PortFacturationMemoire, type Executeurs, type ResultatModule } from '../../_shared/mission-carte/execution.ts';
import type { ClientMissionCarte } from '../../_shared/mission-carte/port-supabase.ts';
import type { Bloc } from '../../_shared/conversation/blocs.ts';
import type { SortiesMission } from '../../_shared/projet/pontMission.ts';
import { fauxClient, nouvelleBase } from '../../projet-core-v1/tests/faux-client.ts';
import { clientFictif, type Tables } from '../../_shared/mission-file/__outils__/tablesFictives.ts';
import { identiteDeMission } from '../../_shared/mission-file/identite.ts';
import { INTERRUPTEUR_SECOND_BILAN_PRIX_M13, executeurDossierProjet } from '../../_shared/mission-file/dossierMoteur.ts';
import { lirePoint, nouveauPoint, type PointMission } from '../../_shared/mission-file/point.ts';
import { depotPointSupabase } from '../../_shared/mission-file/supabase.ts';
import { avancerTranche } from '../../_shared/mission-file/tranche.ts';
import { prealableM07 } from './mission-m07.ts';
import { executeursReels, type AppelerOutil } from './mission-carte-reels.ts';
import { CHAMP_PRIX_SAISI, prealableM13 } from './mission-carte-saisie.ts';
import { avecMissionDeFond } from './mission-fond.ts';
import type { DependancesMissionCarte } from './mission-carte.ts';

const ECLN: SortiesMission = JSON.parse(readFileSync(new URL('../../_shared/projet/__fixtures__/parcours-complet-1/mission-ascain-AP0350-repli-ecln.json', import.meta.url), 'utf8'));
const URBA = JSON.parse(readFileSync(new URL('../../_shared/urbanisme/fixtures/parcours-integration-2/synthese-ascain-AP0350.json', import.meta.url), 'utf8')) as { synthese: Record<string, unknown>; bloc: Record<string, unknown> };
const MOTEUR_FIGE = JSON.parse(readFileSync(new URL('../../_shared/mission-file/__fixtures__/mission-m07-1/moteur-ascain-parcours-moteur-1.json', import.meta.url), 'utf8')) as Record<string, unknown>;
// Identifiants d'ESSAI (données de test, nommées comme telles).
const A = '00000000-0000-4000-8000-0000000005b1';
const M = '00000000-0000-4000-8000-00000000f5b1';
const CONV = '00000000-0000-4000-8000-00000000c5b1';
const CLE = 'mc-ascain-pi5b-recalc-chat';
const ADRESSE = 'Parcelle 64065000AP0350, Ascain (essai PARCOURS-COMPLET-1)';
const T0 = Date.UTC(2026, 11, 11, 14, 0, 0);
const SEL: CodeModule[] = ['M01', 'M03', 'M04', 'M05', 'M06', 'M07', 'M13'];
const BASE_ALLUME: Record<string, string> = {
  COPILOT_MISSION_M07: 'actif', COPILOT_MISSION_ASYNC: 'actif', COPILOT_MISSION_MOTEUR_DOSSIER: 'actif', PROJET_CORE_ACCEPTER_V2: '1',
  COPILOT_URBA_CHIFFRES: 'actif', COPILOT_MISSION_FOND_SECRET: 'x'.repeat(40),
};
const lireAvec = (prix: string | undefined) => (k: string) => (k === INTERRUPTEUR_SECOND_BILAN_PRIX_M13 ? prix : BASE_ALLUME[k]);
const appeler: AppelerOutil = (nom) => Promise.resolve(nom === 'get_dvf_comparables' ? { status: 'erreur', message: 'non rejoué hors ligne (test)' } : { status: 'erreur', message: `outil ${nom} non attendu` });
const TITRE_RECALC = 'Second bilan (recalculé) — travaux chiffrés par la DPGF du moteur (à retenir d’un clic)';

function monde() {
  const t: Tables = { agent_missions: [{ id: M, user_id: A, type: 'mission_carte', statut: 'en_cours', conversation_id: CONV, criteres: { cle_mission: CLE }, etat: {} }], moteur_jobs: [], agent_conceptions: [] };
  const fc = fauxClient(nouvelleBase(), A);
  const tf = clientFictif(t);
  const db = { rpc: tf.rpc, from: (n: string) => (['projects', 'projet_versions', 'projet_jalons'].includes(n) ? fc.from(n) : tf.from(n)) } as unknown as ClientMissionCarte;
  return { t, db, identite: identiteDeMission({ id: M, user_id: A, conversation_id: CONV, projet_id: null, point: { cle_mission: CLE } as never }) };
}

function executeurs(): Executeurs {
  const d = ECLN.donnees as Record<string, Record<string, unknown>>;
  const ex: Executeurs = {};
  for (const code of ['M01', 'M03', 'M04', 'M05', 'M06'] as CodeModule[]) {
    ex[code] = () => Promise.resolve({
      blocs: code === 'M03' ? [URBA.bloc as unknown as Bloc] : [{ type: 'texte', markdown: `Sortie réelle figée de l’essai PARCOURS-COMPLET-1 — ${code}` } as Bloc],
      artefacts: [`fixture:parcours-complet-1:${code}`],
      donnees: code === 'M03' ? { ...d.M03, chiffres: URBA.synthese.chiffres } : code === 'M05' ? { prixNeufM2: null, refPrixNeuf: null, transactionsNeuf: 0 } : (d[code] ?? {}),
    } satisfies ResultatModule);
  }
  ex.M13 = executeursReels({ appeler, adresse: ADRESSE }).M13;
  return ex;
}

/** Tranche 1 comme le lancement (M07 déposé, M13 en question), puis tranche 2 = REPRISE DANS LE CHAT (`fond.reprendre`). */
async function repriseDansLeChat(prix: string | undefined) {
  const w = monde();
  let now = T0;
  const horloge = () => now;
  const lire = lireAvec(prix);
  const devis = devisDeSelection(SEL, { maintenant: T0, grille: grilleM07() });
  const validation: ValidationMission = { missionId: CLE, selection: SEL, totalJetons: devis.total_jetons, versionGrille: devis.version_grille, empreinteCatalogue: devis.empreinte_catalogue, adresse: ADRESSE };
  const port = Object.assign(new PortFacturationMemoire(5000, horloge), { missionId: M });
  const depot = depotPointSupabase(w.db, () => M);
  const prealables = { M07: prealableM07, M13: prealableM13({ appeler }) };
  // Tranche 1 : exécutant M07 complet (celui de la route planifiée), comme dans secondBilanRecalc.test.ts.
  const long = executeurDossierProjet({ db: w.db, identite: w.identite, lire, horloge });
  const r1 = await avancerTranche({ port, depot, executeurs: executeurs(), longs: { M07: long }, prealables, horloge, budgetMs: 3_600_000, point: nouveauPoint({ cleMission: CLE, adresse: ADRESSE, devis, maintenant: T0 }), lancement: { validation } });
  assert.equal(r1.rapport.statut, 'en_attente_saisie', r1.point.journal.join('\n'));
  assert.deepEqual(r1.rapport.enAttente, ['M13']);
  // Le moteur finit pendant que M13 attend la réponse.
  const job = w.t.moteur_jobs[0];
  job.statut = 'termine';
  job.resultat = JSON.parse(JSON.stringify(MOTEUR_FIGE));
  // Tranche 2 : réponse de l'utilisateur DANS LE CHAT → enveloppe du chat (avecMissionDeFond), exécutant M07 du chat.
  now = T0 + 120_000;
  const deps = { reel: { userId: A } } as unknown as DependancesMissionCarte;
  const chat = avecMissionDeFond(deps, { admin: () => w.db, lire, horloge, conversationId: CONV, projetId: null });
  assert.notEqual(chat, deps);
  const issue = await chat.reel!.fond!.reprendre({ port: port as never, executeurs: executeurs(), prealables, saisies: { [CHAMP_PRIX_SAISI]: 5200 }, cle: CLE });
  assert.ok(issue, 'mission de fond reprise');
  const p = lirePoint((w.t.agent_missions[0] as { etat: unknown }).etat) as PointMission;
  return { issue: issue!, p, port, long };
}

const emissionsM07 = (p: PointMission) => p.emissions.filter((e) => e.code === 'M07' && !e.partiel);

test('D-PI5-4 : reprise DANS LE CHAT (réponse à la question de M13) → second bilan recalculé une fois, sans débit', async () => {
  const on = await repriseDansLeChat('actif');
  assert.equal(on.issue.rapport.statut, 'terminee', on.p.journal.join('\n'));
  assert.equal(on.port.etat('M07')?.statut, 'livre');
  assert.equal(on.port.etat('M13')?.statut, 'livre');
  const d = on.p.modules.M07!.resultat!.donnees as Record<string, unknown>;
  assert.equal(d.second_bilan, null, 'M07 finalisé AVANT M13 : refus d’avant');
  assert.deepEqual(on.p.modules.M07!.recalcul, { le: new Date(T0 + 120_000).toISOString(), declencheur: 'M13' }, 'recalcul fait dans la reprise du chat');
  assert.equal(emissionsM07(on.p).length, 2, 'une émission recalculée de plus');
  const s = emissionsM07(on.p)[1].blocs[0] as unknown as { titre: string; avertissements: string[] };
  assert.equal(s.titre, TITRE_RECALC);
  assert.ok(s.avertissements.includes('Recalculé le 11/12/2026 à 15:02 (heure de Paris), à la livraison du bilan de M13 (prix de vente connu après la DPGF) ; aucun nouveau débit.'), s.avertissements.join('\n'));
  assert.equal(on.p.journal.filter((l) => l.startsWith('M07 : second bilan recalculé')).length, 1);
  // Aucun débit de plus : seules les opérations de M07 et M13 « livré », comme dans la route planifiée.
  assert.ok(!JSON.stringify(on.port.operations).includes('recalcul'));
});

test('D-PI5-4 : interrupteur COPILOT_SECOND_BILAN_PRIX_M13 éteint → enveloppe du chat d’avant (pas de `recalculer`), aucun recalcul', async () => {
  const off = await repriseDansLeChat(undefined);
  assert.equal(off.issue.rapport.statut, 'terminee', off.p.journal.join('\n'));
  assert.equal(off.long.recalculer, undefined);
  assert.equal(off.p.modules.M07!.recalcul, undefined);
  assert.equal(emissionsM07(off.p).length, 1);
  assert.ok(!JSON.stringify(off.p).includes('second_bilan_recalcule'));
});

test('D-PI5-4 : forme de l’enveloppe M07 du chat — `recalculer` présent seulement interrupteur allumé', () => {
  const src = readFileSync(new URL('./mission-fond.ts', import.meta.url), 'utf8');
  const ligne = src.split('\n').find((l) => l.includes('[MODULE_DOSSIER_PROJET]: { enfiler'))!;
  assert.ok(ligne.includes('secondBilanPrixM13Actif(o.lire) ? { recalculer'), ligne);
});
