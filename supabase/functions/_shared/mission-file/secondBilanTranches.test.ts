// supabase/functions/_shared/mission-file/secondBilanTranches.test.ts
// =============================================================================
// VARIANTE-M07-1 (point B, suite de M17-TRANCHES-1) — le SECOND BILAN recalculé de M07 (`recalculsApresLivraison`,
// tranche.ts) quand ses amonts ont été livrés dans une tranche ANTÉRIEURE.
//
// Question posée : `recalculsApresLivraison` construit `livres` avec `point.modules[x].resultat`, dont `bornerPoint` a
// retiré les blocs (ils restent dans `point.emissions`). Le recalcul reçoit-il donc des résultats aux blocs vides, et
// en a-t-il besoin ?
// Réponse MESURÉE ici (aucun code de production modifié pour ce point) :
//   · OUI, il reçoit des blocs vides pour M01 / M03 / M04 / M05 / M06 livrés à la tranche 1 (constat) ;
//   · NON, il n'en a pas besoin : `recalculer` (dossierMoteur.ts) ne lit que les DONNÉES des modules livrés
//     (`sortiesDepuisLivres`), jamais retirées du point. Rejoué avec les blocs relus dans `emissions` (même méthode que
//     M17-TRANCHES-1, `blocsLivres`), il rend EXACTEMENT le même complément (blocs, données, journal).
// Même chaîne que secondBilanRecalc.test.ts (Ascain AP0350, sorties réelles figées, moteur SIMULÉ, prix SAISI 5 200 € HT
// = valeur SIMULÉE de parcours-mission-1.test.ts), COPILOT_URBA_CHIFFRES allumé (contrôle du gabarit dans le recalcul).
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test supabase/functions/_shared/mission-file/secondBilanTranches.test.ts
// =============================================================================
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import type { CodeModule } from '../billing/catalogue.ts';
import { grilleM07 } from '../billing/grille-m07.ts';
import { devisDeSelection, type ValidationMission } from '../mission-carte/configurateur.ts';
import { PortFacturationMemoire, type Executeurs, type ResultatModule } from '../mission-carte/execution.ts';
import type { ClientMissionCarte } from '../mission-carte/port-supabase.ts';
import type { Bloc } from '../conversation/blocs.ts';
import type { SortiesMission } from '../projet/pontMission.ts';
import { fauxClient, nouvelleBase } from '../../projet-core-v1/tests/faux-client.ts';
import { clientFictif, type Tables } from './__outils__/tablesFictives.ts';
import { identiteDeMission } from './identite.ts';
import { executeurDossierProjet } from './dossierMoteur.ts';
import { TAILLE_MAX_POINT, blocsLivres, lirePoint, nouveauPoint, type PointMission } from './point.ts';
import { avancerTranche, type ComplementRecalcule, type DepotPoint, type ExecuteurLong } from './tranche.ts';
import { prealableM07 } from '../../copilot-chat/agent/mission-m07.ts';
import { executeursReels, type AppelerOutil } from '../../copilot-chat/agent/mission-carte-reels.ts';
import { CHAMP_PRIX_SAISI, prealableM13 } from '../../copilot-chat/agent/mission-carte-saisie.ts';

const ECLN: SortiesMission = JSON.parse(readFileSync(new URL('../projet/__fixtures__/parcours-complet-1/mission-ascain-AP0350-repli-ecln.json', import.meta.url), 'utf8'));
const URBA = JSON.parse(readFileSync(new URL('../urbanisme/fixtures/parcours-integration-2/synthese-ascain-AP0350.json', import.meta.url), 'utf8')) as { synthese: Record<string, unknown>; bloc: Record<string, unknown> };
const MOTEUR_FIGE = JSON.parse(readFileSync(new URL('./__fixtures__/mission-m07-1/moteur-ascain-parcours-moteur-1.json', import.meta.url), 'utf8')) as Record<string, unknown>;
// Identifiants d'ESSAI (données de test).
const A = '00000000-0000-4000-8000-0000000000ab';
const M = '00000000-0000-4000-8000-00000000b7c1';
const CONV = '00000000-0000-4000-8000-00000000c7c1';
const PROJET = '3f0b1c2d-4e5f-4a6b-8c7d-9e0f1a2bb7c1';
const CLE = 'mc-ascain-second-bilan-tranches';
const ADRESSE = 'Parcelle 64065000AP0350, Ascain (essai PARCOURS-COMPLET-1)';
const T0 = Date.UTC(2026, 11, 12, 9, 0, 0);
const SEL: CodeModule[] = ['M01', 'M03', 'M04', 'M05', 'M06', 'M07', 'M13'];
const AMONTS: CodeModule[] = ['M01', 'M03', 'M04', 'M05', 'M06'];
const ALLUME: Record<string, string> = {
  COPILOT_MISSION_M07: 'actif', COPILOT_MISSION_ASYNC: 'actif', COPILOT_MISSION_MOTEUR_DOSSIER: 'actif', PROJET_CORE_ACCEPTER_V2: '1',
  COPILOT_URBA_CHIFFRES: 'actif', COPILOT_MISSION_FOND_SECRET: 'x'.repeat(40), COPILOT_SECOND_BILAN_PRIX_M13: 'actif',
};
const lire = (k: string) => ALLUME[k];
const appeler: AppelerOutil = (nom) => Promise.resolve(nom === 'get_dvf_comparables' ? { status: 'erreur', message: 'non rejoué hors ligne (test)' } : { status: 'erreur', message: `outil ${nom} non attendu` });

class DepotMemoire implements DepotPoint {
  json: string | null = null;
  lire(): Promise<PointMission | null> { return Promise.resolve(this.json ? lirePoint({ mission_file: JSON.parse(this.json) }) : null); }
  ecrire(json: string): Promise<void> { this.json = json; return Promise.resolve(); }
}

function executeurs(): Executeurs {
  const d = ECLN.donnees as Record<string, Record<string, unknown>>;
  const ex: Executeurs = {};
  for (const code of AMONTS) {
    ex[code] = () => Promise.resolve({
      blocs: code === 'M03' ? [URBA.bloc as unknown as Bloc] : [{ type: 'texte', markdown: `Sortie réelle figée de l’essai PARCOURS-COMPLET-1 — ${code}` } as Bloc],
      artefacts: [`fixture:parcours-complet-1:${code}`],
      donnees: code === 'M03' ? { ...d.M03, chiffres: URBA.synthese.chiffres } : code === 'M05' ? { prixNeufM2: null, refPrixNeuf: null, transactionsNeuf: 0 } : (d[code] ?? {}),
    } satisfies ResultatModule);
  }
  ex.M13 = executeursReels({ appeler, adresse: ADRESSE }).M13;
  return ex;
}

type Appel = Parameters<NonNullable<ExecuteurLong['recalculer']>>[0];

test('second bilan de M07 recalculé dans une tranche POSTÉRIEURE à ses amonts : blocs vides reçus (constat), aucun besoin — même complément qu’avec les blocs relus dans emissions', async () => {
  const t: Tables = { agent_missions: [{ id: M, user_id: A, type: 'mission_carte', statut: 'en_cours', conversation_id: CONV, criteres: { cle_mission: CLE }, etat: {} }], moteur_jobs: [], agent_conceptions: [] };
  const tf = clientFictif(t);
  const fc = fauxClient(nouvelleBase(), A);
  const db = { rpc: tf.rpc, from: (n: string) => (['projects', 'projet_versions', 'projet_jalons'].includes(n) ? fc.from(n) : tf.from(n)) } as unknown as ClientMissionCarte;
  const identite = identiteDeMission({ id: M, user_id: A, conversation_id: CONV, projet_id: null, point: { cle_mission: CLE } as never });
  let now = T0;
  const horloge = () => now;
  const devis = devisDeSelection(SEL, { maintenant: T0, grille: grilleM07() });
  const validation: ValidationMission = { missionId: CLE, selection: SEL, totalJetons: devis.total_jetons, versionGrille: devis.version_grille, empreinteCatalogue: devis.empreinte_catalogue, adresse: ADRESSE };
  const port = new PortFacturationMemoire(5000, horloge);
  const depot = new DepotMemoire();
  const vrai = executeurDossierProjet({ db, identite, lire, horloge, nouvelUuid: () => PROJET });
  // Espion : garde ce que la tranche passe au recalcul et ce que le recalcul rend ; le point courant sert à relire les blocs.
  const appels: Array<{ recu: Appel; rendu: ComplementRecalcule | null }> = [];
  const long: ExecuteurLong = { ...vrai, recalculer: async (x) => { const rendu = await vrai.recalculer!(x); appels.push({ recu: x, rendu }); return rendu; } };
  const commun = { port, depot, executeurs: executeurs(), longs: { M07: long }, prealables: { M07: prealableM07, M13: prealableM13({ appeler }) }, horloge, budgetMs: 3_600_000 };

  // Tranche 1 : M01–M06 livrés, M07 déposé dans la file, M13 pose la question du prix.
  const r1 = await avancerTranche({ ...commun, point: nouveauPoint({ cleMission: CLE, adresse: ADRESSE, devis, maintenant: T0 }), lancement: { validation } });
  assert.equal(r1.rapport.statut, 'en_attente_saisie', r1.point.journal.join('\n'));
  for (const c of AMONTS) assert.equal(port.etat(c)?.statut, 'livre', c);
  const p1 = (await depot.lire())!;
  // Constat de départ (M17-TRANCHES-1) : le point de reprise ne porte plus les blocs des amonts dans `modules`.
  for (const c of AMONTS) {
    assert.equal(p1.modules[c]!.resultat!.blocs.length, 0, `${c} : blocs retirés de modules`);
    assert.ok(blocsLivres(p1, c).length > 0, `${c} : blocs présents dans emissions`);
    assert.ok(p1.modules[c]!.resultat!.donnees, `${c} : données gardées`);
  }
  const job = t.moteur_jobs[0];
  job.statut = 'termine';
  job.resultat = JSON.parse(JSON.stringify(MOTEUR_FIGE));

  // Tranche 2 (réponse 5 200 € HT, valeur SIMULÉE) : M07 finalisé avant M13 (refus), M13 livré, puis recalcul.
  now = T0 + 120_000;
  const point2 = (await depot.lire())!;
  const r2 = await avancerTranche({ ...commun, point: point2, saisies: { [CHAMP_PRIX_SAISI]: 5200 } });
  assert.equal(r2.rapport.statut, 'terminee', r2.point.journal.join('\n'));
  assert.equal(appels.length, 1, 'un seul recalcul');
  const { recu, rendu } = appels[0];
  assert.ok(rendu, 'second bilan recalculé');

  // (1) CONSTAT : les amonts livrés à la tranche 1 arrivent au recalcul avec des blocs VIDES, leurs données intactes.
  for (const c of AMONTS) {
    assert.equal(recu.livres.get(c)!.blocs.length, 0, `${c} : blocs vides reçus par le recalcul`);
    assert.deepEqual(recu.livres.get(c)!.donnees, p1.modules[c]!.resultat!.donnees, `${c} : données intactes`);
  }
  assert.ok(recu.livres.get('M13')!.blocs.length > 0, 'M13, livré dans cette tranche, porte encore ses blocs');

  // (2) AUCUN BESOIN : rejoué avec les blocs relus dans `emissions` (méthode de M17-TRANCHES-1), même complément.
  const p2 = (await depot.lire())!;
  const livresAvecBlocs = new Map<CodeModule, ResultatModule>();
  for (const [c, r] of recu.livres) livresAvecBlocs.set(c, r.blocs.length ? r : { ...r, blocs: blocsLivres(p2, c) as Bloc[] });
  for (const c of AMONTS) assert.ok(livresAvecBlocs.get(c)!.blocs.length > 0, `${c} : blocs relus pour la contre-épreuve`);
  const rejoue = await vrai.recalculer!({ ...recu, livres: livresAvecBlocs });
  assert.deepEqual(JSON.parse(JSON.stringify(rejoue)), JSON.parse(JSON.stringify(rendu)), 'complément identique avec ou sans les blocs des amonts');
  // Et sans AUCUN bloc (même M13) : identique aussi — le recalcul ne lit que les données.
  const livresSansBloc = new Map<CodeModule, ResultatModule>([...recu.livres].map(([c, r]) => [c, { ...r, blocs: [] }]));
  assert.deepEqual(JSON.parse(JSON.stringify(await vrai.recalculer!({ ...recu, livres: livresSansBloc }))), JSON.parse(JSON.stringify(rendu)));

  // (3) Le complément est complet : synthèse chiffrée, contrôle du gabarit (valeurs LUES de M03, dans ses DONNÉES), prix de M13.
  assert.deepEqual(rendu!.blocs.map((b) => b.type), ['synthese_financiere', 'texte', 'action']);
  const md = (rendu!.blocs[1] as { markdown: string }).markdown;
  assert.match(md, /Second bilan \(recalculé\)/);
  assert.match(md, /Prix de vente\*\* \(le même que le bilan de M13\) : saisi par l’utilisateur, non vérifié : 5 200 €\/m² SHAB HT/);
  assert.match(md, /gabarit/i, 'contrôle du gabarit présent dans le recalcul (lu dans les données de M03)');
  assert.ok(!/\bconforme\b/i.test(JSON.stringify(rendu)), 'jamais « conforme »');
  // (4) Point de reprise : une émission recalculée, aucun bloc d'amont revenu dans `modules`, taille sous le plafond.
  assert.equal(p2.emissions.filter((e) => e.code === 'M07' && !e.partiel).length, 2);
  for (const c of AMONTS) assert.equal(p2.modules[c]!.resultat!.blocs.length, 0, `${c} : toujours sans blocs dans modules`);
  assert.ok(depot.json!.length < TAILLE_MAX_POINT);
});
