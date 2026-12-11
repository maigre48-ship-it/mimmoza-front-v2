// PARCOURS-INTEGRATION-1 — pont et exécutant moteur « dossier projet » d'une mission de fond, sur les SORTIES RÉELLES de
// l'essai PARCOURS-COMPLET-1 (Ascain AP0350, repli ECLN — prix SIMULÉ par l'essai, dit dans la source) :
//   · demande `dossier-projet` au contrat de PARCOURS-MOTEUR-1 (programme, aucun gabarit côté site) ;
//   · état du projet écrit par la logique de projet-core-v1 (secret PROJET_CORE_ACCEPTER_V2 exigé) au nom du propriétaire ;
//   · dépôt dans la file par la variante serveur ; second bilan avec bouton « Retenir ce bilan » (pas de remplacement) ;
//   · clic retenu pour le propriétaire seulement ; conception fille (agent_conceptions) sans migration.
// La DPGF par lot du test 3 est SYNTHÉTIQUE (marquée) : totaux réels du journal PARCOURS-MOTEUR-1 (2 048 570 € HT hors
// aléas + 102 429 € d'aléas, 18 lots), répartition entre lots inventée POUR LE TEST seulement.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/mission-file/parcoursIntegration.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import type { CodeModule } from '../billing/catalogue.ts';
import type { ContexteExecution, ResultatModule } from '../mission-carte/execution.ts';
import { PanneModule } from '../mission-carte/execution.ts';
import type { ClientMissionCarte } from '../mission-carte/port-supabase.ts';
import { encoderAction, validerActionUtilisateur, validerMessageBlocs } from '../conversation/blocs.ts';
import { demandeDossierProjetDepuisMission, noteVrdExterieursDpgf, retourMoteurDossierProjet, type SortiesMission } from '../projet/pontMission.ts';
import { fauxClient, nouvelleBase } from '../../projet-core-v1/tests/faux-client.ts';
import { clientFictif, type Tables } from './__outils__/tablesFictives.ts';
import { identiteDeMission } from './identite.ts';
import { executeurDossierProjet, LIBELLE_RETENIR_BILAN, RETENIR_BILAN } from './dossierMoteur.ts';
import { assurerConceptionFille, lirePont, sortiesDepuisLivres } from './pontProjet.ts';
import { retenirBilanMoteur } from '../../copilot-chat/agent/mission-fond.ts';

const FX = new URL('../projet/__fixtures__/parcours-complet-1/', import.meta.url);
const ECLN: SortiesMission = JSON.parse(readFileSync(new URL('mission-ascain-AP0350-repli-ecln.json', FX), 'utf8'));
const A = '00000000-0000-4000-8000-0000000000aa';
const B = '00000000-0000-4000-8000-0000000000bb';
const M = '00000000-0000-4000-8000-00000000a001';
const CONV = '00000000-0000-4000-8000-00000000c001';
const PROJET = '3f0b1c2d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
const T0 = Date.UTC(2026, 11, 9, 12, 0, 0);
const ALLUME = (k: string) => ({ COPILOT_MISSION_ASYNC: 'actif', PROJET_CORE_ACCEPTER_V2: '1' } as Record<string, string>)[k];

const livres = (): Map<CodeModule, ResultatModule> => new Map(ECLN.lignes.filter((l) => l.statut === 'livre')
  .map((l) => [l.code as CodeModule, { blocs: [], artefacts: [], donnees: (ECLN.donnees as Record<string, Record<string, unknown>>)[l.code] ?? {} }]));
const ctx = (): ContexteExecution => ({ ligne: { code: 'M07' } as never, livres: livres(), montrerPartiel: () => Promise.resolve() } as unknown as ContexteExecution);

function monde() {
  const t: Tables = { agent_missions: [{ id: M, user_id: A, type: 'mission_carte', statut: 'en_cours', conversation_id: CONV, criteres: { cle_mission: 'mc-ascain' }, etat: {} }], moteur_jobs: [], agent_conceptions: [] };
  const base = nouvelleBase();
  const tf = clientFictif(t);
  const fc = fauxClient(base, A);
  const db = { rpc: tf.rpc, from: (n: string) => (['projects', 'projet_versions', 'projet_jalons'].includes(n) ? fc.from(n) : tf.from(n)) } as unknown as ClientMissionCarte;
  const identite = identiteDeMission({ id: M, user_id: A, conversation_id: CONV, projet_id: null, point: { cle_mission: 'mc-ascain' } as never });
  return { t, base, db, identite };
}

/** Résultat `moteur_jobs.resultat` au contrat final de PARCOURS-MOTEUR-1 — répartition par lot SYNTHÉTIQUE (test). */
function resultatMoteurSynthetique() {
  const total = 2048570;
  const parts = Array.from({ length: 18 }, (_, i) => i + 1);
  const brut = parts.map((i) => Math.round((total * i) / parts.reduce((s, x) => s + x, 0)));
  brut[17] += total - brut.reduce((s, x) => s + x, 0);
  const parLot = brut.map((m, i) => ({ lot: String(i + 1).padStart(2, '0'), libelle: `Lot ${String(i + 1).padStart(2, '0')} (SYNTHÉTIQUE, test)`, montantHT: m }));
  return {
    statut: 'termine', message: 'Dossier projet (test).',
    donnees: {
      maquette: { sdpM2: 1190, shabM2: 944.95, logements: 16 },
      chiffrage: { niveau: 'dpgf', totalHT: total, totalTTC: null, aleasHT: 102429, aleasTaux: 5, totalAvecAleasHT: total + 102429, parLot, nonChiffres: [], precision: '±15 %' },
      dossierProjet: {
        contrat: 'mimmoza.moteur.dossier-projet', version: 1, empreinteEntree: 'entree:test', resume: 'Dossier projet : test, R+1.',
        hypotheses: [{ cle: 'epaisseur', enonce: '[H] épaisseur 14 m (Studio)', valeur: 14, unite: 'm', source: 'Studio' }],
        controles: [{ cle: 'hauteur-maquette', ok: false, detail: 'Hauteur MESURÉE sur la maquette 7,44 m pour 6 m au PLU.' }],
        maquette: { sdp: 1190, logementsEstimes: 16 }, logements: { explication: ['16 au programme, 16 à la maquette.'] },
      },
    },
  };
}

test('demande « dossier-projet » : programme M06 + parcelle M01 + enveloppe M03, AUCUN gabarit calculé côté site', () => {
  const d = demandeDossierProjetDepuisMission(ECLN);
  assert.ok(d.ok);
  if (!d.ok) return;
  assert.equal(d.demande.operation, 'dossier-projet');
  assert.equal(d.demande.params.contrat, 'mimmoza.moteur.dossier-projet');
  assert.equal(d.demande.params.version, 1);
  const e = d.demande.params.entree as Record<string, Record<string, unknown>>;
  // Clés admises par validerEntreeProgramme du Studio (programmeVersGabarit.ts, 081dee1), recopiées ici.
  for (const k of Object.keys(e)) assert.ok(['contrat', 'version', 'programme', 'urbanisme', 'parcelle', 'nom', 'options'].includes(k), k);
  for (const k of Object.keys(e.programme)) assert.ok(['sdp_m2', 'ratio_shab_sdp', 'shab_m2', 'logements', 'surface_moyenne_logement_m2', 'logements_lls', 'part_lls_pct', 'typologies'].includes(k), k);
  for (const k of Object.keys(e.urbanisme)) assert.ok(['zone', 'statut', 'niveaux', 'emprise_max_m2', 'hauteur_max_m', 'sdp_brute_m2', 'surface_terrain_m2', 'reculs'].includes(k), k);
  assert.equal(e.contrat as unknown, 'mimmoza.programme-mission');
  assert.deepEqual(e.programme, { sdp_m2: 1190, shab_m2: 1011.5, logements: 16 });
  assert.deepEqual(e.urbanisme, { zone: 'UC', statut: 'a_verifier_professionnel', emprise_max_m2: 595, sdp_brute_m2: 1190, surface_terrain_m2: 1487, niveaux: 2 });
  assert.deepEqual(e.parcelle, { idu: '64065000AP0350', commune: 'Ascain', insee: '64065', surface_m2: 1487 });
  assert.equal(JSON.stringify(e).includes('longueur'), false);
  assert.deepEqual(d.demande.livrables, { chiffrage: { niveau: 'dpgf', departement: '64' }, ifc: {}, plans: {} });
  // Sans M06 : refus motivé.
  const sansM06 = { ...ECLN, lignes: ECLN.lignes.filter((l) => l.code !== 'M06') } as SortiesMission;
  assert.equal(demandeDossierProjetDepuisMission(sansM06).ok, false);
});

test('exécutant moteur : sans PROJET_CORE_ACCEPTER_V2 → panne dite (remboursé), rien enfilé', async () => {
  const w = monde();
  const ex = executeurDossierProjet({ db: w.db, identite: w.identite, lire: (k) => (k === 'PROJET_CORE_ACCEPTER_V2' ? undefined : ALLUME(k)), horloge: () => T0, nouvelUuid: () => PROJET });
  await assert.rejects(ex.enfiler(ctx(), 'mission:mc-ascain:M07'), (e: unknown) => e instanceof PanneModule && /PROJET_CORE_ACCEPTER_V2/.test(e.message));
  assert.equal(w.t.moteur_jobs.length, 0);
  assert.equal(w.base.projects.length, 0);
  assert.match(String((await lirePont(w.db, w.identite)).refus), /PROJET_CORE_ACCEPTER_V2/);
});

test('bout en bout : projet écrit (v2, propriétaire), travail enfilé au nom de la mission, second bilan + « Retenir ce bilan »', async () => {
  const w = monde();
  const ex = executeurDossierProjet({ db: w.db, identite: w.identite, lire: ALLUME, horloge: () => T0, nouvelUuid: () => PROJET });
  const { travailId } = await ex.enfiler(ctx(), 'mission:mc-ascain:M07');
  assert.equal(w.base.projects.length, 1);
  assert.equal(w.base.projects[0].user_id, A);
  assert.equal(w.base.projet_versions.length, 1);
  assert.equal(w.base.projet_versions[0].schema_version, '2.0');
  const job = w.t.moteur_jobs[0];
  assert.equal(job.id, travailId);
  assert.equal(job.user_id, A);
  assert.equal(job.operation, 'dossier-projet');
  assert.equal(job.projet_id, PROJET);
  assert.equal(job.conversation_id, CONV);
  // Idempotent : une seconde demande (coupure) ne crée ni projet ni travail.
  await ex.enfiler(ctx(), 'mission:mc-ascain:M07');
  assert.equal(w.t.moteur_jobs.length, 1);
  assert.equal(w.base.projects.length, 1);
  // Retour du moteur.
  job.statut = 'termine';
  job.resultat = resultatMoteurSynthetique();
  const etat = await ex.lire(travailId);
  assert.equal(etat?.statut, 'termine');
  const r = await ex.finaliser(etat!.resultat!, ctx());
  const v = validerMessageBlocs({ version: 1, blocs: r.blocs });
  assert.ok(v.ok, JSON.stringify(v));
  assert.deepEqual(r.blocs.map((b) => b.type), ['synthese_financiere', 'texte', 'action']);
  const action = (r.blocs[2] as unknown as { actions: Array<{ libelle: string; contexte: Record<string, unknown> }> }).actions[0];
  assert.equal(action.libelle, LIBELLE_RETENIR_BILAN);
  assert.equal(action.contexte.retenir_bilan, RETENIR_BILAN);
  const texte = (r.blocs[1] as { markdown: string }).markdown;
  assert.match(texte, /Aucun remplacement automatique/);
  assert.match(JSON.stringify(r.blocs[0]), /plus de double compte/);
  assert.match(texte, /Hauteur MESURÉE/);
  assert.equal((r.donnees as { second_bilan: { retenu: boolean } }).second_bilan.retenu, false, 'le bilan de M13 n’est pas remplacé');
  const pont = await lirePont(w.db, w.identite);
  assert.equal(pont.projetId, PROJET);
  assert.ok(pont.secondBilan && pont.secondBilan.travailId === travailId);
  assert.equal(pont.bilanRetenu, undefined);

  // Clic « Retenir ce bilan » : B (autre compte) → rien ; A → enregistré.
  const a = validerActionUtilisateur({ action: 'afficher_bilan', projetId: 'mission-sans-projet', objet: { type: 'bilan', id: 'dpgf-moteur-mc-ascain' }, contexte: { retenir_bilan: RETENIR_BILAN, mission: 'mc-ascain' } });
  assert.ok(a.ok);
  if (!a.ok) return;
  const message = encoderAction(a.action, LIBELLE_RETENIR_BILAN);
  const pourB = await retenirBilanMoteur(w.db, B, message, ALLUME, () => T0);
  assert.match(String(pourB), /aucune mission de ce compte/);
  assert.equal((await lirePont(w.db, w.identite)).bilanRetenu, undefined);
  assert.equal(await retenirBilanMoteur(w.db, A, message, () => undefined, () => T0), null, 'interrupteur éteint : non lu');
  const pourA = await retenirBilanMoteur(w.db, A, message, ALLUME, () => T0);
  assert.match(String(pourA), /ENREGISTRÉ/);
  assert.equal((await lirePont(w.db, w.identite)).bilanRetenu?.source, 'dpgf_moteur');
});

test('VRD / extérieurs : dit selon les lots présents dans la DPGF ; retour lu sans confiance', () => {
  const r = retourMoteurDossierProjet(resultatMoteurSynthetique(), 'test');
  assert.ok(!('erreur' in r));
  if ('erreur' in r) return;
  assert.equal(r.dossier.aleasTaux, 5);
  assert.match(String(noteVrdExterieursDpgf(r.retour)), /plus de double compte/);
  const sans18 = { ...r.retour, chiffrage: { ...r.retour.chiffrage, parLot: r.retour.chiffrage.parLot.map((l) => (l.lot === '18' ? { ...l, lot: '17b' } : l)) } };
  assert.match(String(noteVrdExterieursDpgf(sans18)), /lot 18\) absents/);
  assert.ok('erreur' in retourMoteurDossierProjet({ donnees: {} }, 'x'));
});

test('conception fille : mission « conception » au statut devis (inerte) + ligne agent_conceptions, une seule fois', async () => {
  const w = monde();
  const s = sortiesDepuisLivres(livres());
  const c1 = await assurerConceptionFille({ db: w.db, identite: w.identite, sorties: s });
  assert.ok(c1.ok);
  const c2 = await assurerConceptionFille({ db: w.db, identite: w.identite, sorties: s });
  assert.ok(c2.ok);
  const filles = w.t.agent_missions.filter((m) => m.type === 'conception');
  assert.equal(filles.length, 1);
  assert.equal(filles[0].statut, 'devis');
  assert.equal(filles[0].user_id, A);
  assert.equal((filles[0].criteres as Record<string, unknown>).mission_origine_id, M);
  assert.equal(w.t.agent_conceptions.length, 1);
  assert.equal(w.t.agent_conceptions[0].mission_origine_id, M);
  assert.equal(w.t.agent_conceptions[0].idu, '64065000AP0350');
});
