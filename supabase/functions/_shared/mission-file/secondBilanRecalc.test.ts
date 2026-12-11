// supabase/functions/_shared/mission-file/secondBilanRecalc.test.ts
// =============================================================================
// SECOND-BILAN-RECALC-1 (décision D-BSP-3) — M13 livré APRÈS M07 : le second bilan, refusé à la finalisation de M07
// faute de prix, est recalculé UNE fois à la livraison de M13 (même interrupteur COPILOT_SECOND_BILAN_PRIX_M13),
// sans nouveau débit, sans remplacer le bilan de M13, bouton « Retenir ce bilan » toujours offert.
//
// Chaîne de BILAN-SECOND-PRIX-1 (bilanSecondPrix.test.ts), en tâche de fond, sur Ascain AP0350 :
//   M01, M03, M04, M06 : sorties réelles figées (PARCOURS-COMPLET-1, + `chiffres` de PARCOURS-INTEGRATION-2) ;
//   M05 : sortie réelle SANS vente neuve ; M07 : VRAI exécutant + moteur SIMULÉ (sortie figée PARCOURS-MOTEUR-1) ;
//   M13 : VRAI exécutant + VRAI préalable, qui POSE UNE QUESTION à la tranche 1 :
//     · « saisi » : vraie question du prix (DVF non rejoué hors ligne, repli ECLN non branché), réponse 5 200 € HT
//       (valeur SIMULÉE, la même que parcours-mission-1.test.ts) ;
//     · « ecln »  : question SIMULÉE (champ et texte réels de la question « terrain déjà bâti » ; le terrain d'Ascain
//       n'est pas bâti), puis le vrai préalable avec repli ECLN (fichier SDES du dépôt) ;
//     · « ne_sait_pas » / « rembourse » : réponse SIMULÉE qui arrête M13 en panne → M13 remboursé.
// Tranche 1 : M01–M06 livrés, M07 déposé dans la file, M13 en question. Le moteur finit. Tranche 2 (réponse) : M07
// finalisé AVANT M13 (ordre du devis) → second bilan refusé ; puis M13 livré → recalcul. Aucun réseau, base ni modèle.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/mission-file/secondBilanRecalc.test.ts
// =============================================================================
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import type { CodeModule } from '../billing/catalogue.ts';
import { grilleM07 } from '../billing/grille-m07.ts';
import { devisDeSelection, type ValidationMission } from '../mission-carte/configurateur.ts';
import { PanneModule, PortFacturationMemoire, SaisieRequise, type Executeurs, type Prealable, type ResultatModule } from '../mission-carte/execution.ts';
import type { ClientMissionCarte } from '../mission-carte/port-supabase.ts';
import { validerMessageBlocs, type Bloc } from '../conversation/blocs.ts';
import type { SortiesMission } from '../projet/pontMission.ts';
import { fauxClient, nouvelleBase } from '../../projet-core-v1/tests/faux-client.ts';
import { clientFictif, type Tables } from './__outils__/tablesFictives.ts';
import { identiteDeMission } from './identite.ts';
import { INTERRUPTEUR_SECOND_BILAN_PRIX_M13, LIBELLE_RETENIR_BILAN, RETENIR_BILAN, dateRecalcul, executeurDossierProjet } from './dossierMoteur.ts';
import { lirePoint, nouveauPoint, type PointMission } from './point.ts';
import { lirePont } from './pontProjet.ts';
import { avancerTranche, type DepotPoint } from './tranche.ts';
import { prealableM07 } from '../../copilot-chat/agent/mission-m07.ts';
import { executeursReels, type AppelerOutil } from '../../copilot-chat/agent/mission-carte-reels.ts';
import { CHAMP_PRIX_SAISI, CHAMP_PROJET_BATI, QUESTION_PROJET_BATI, prealableM13 } from '../../copilot-chat/agent/mission-carte-saisie.ts';

const ECLN: SortiesMission = JSON.parse(readFileSync(new URL('../projet/__fixtures__/parcours-complet-1/mission-ascain-AP0350-repli-ecln.json', import.meta.url), 'utf8'));
const URBA = JSON.parse(readFileSync(new URL('../urbanisme/fixtures/parcours-integration-2/synthese-ascain-AP0350.json', import.meta.url), 'utf8')) as { synthese: Record<string, unknown>; bloc: Record<string, unknown> };
const MOTEUR_FIGE = JSON.parse(readFileSync(new URL('./__fixtures__/mission-m07-1/moteur-ascain-parcours-moteur-1.json', import.meta.url), 'utf8')) as Record<string, unknown>;
const A = '00000000-0000-4000-8000-0000000000aa';
const M = '00000000-0000-4000-8000-00000000b5c3';
const CONV = '00000000-0000-4000-8000-00000000c5c3';
const PROJET = '3f0b1c2d-4e5f-4a6b-8c7d-9e0f1a2bb5c3';
const CLE = 'mc-ascain-second-recalc';
const ADRESSE = 'Parcelle 64065000AP0350, Ascain (essai PARCOURS-COMPLET-1)';
const T0 = Date.UTC(2026, 11, 10, 14, 0, 0);
const SEL: CodeModule[] = ['M01', 'M03', 'M04', 'M05', 'M06', 'M07', 'M13'];
const BASE_ALLUME: Record<string, string> = {
  COPILOT_MISSION_M07: 'actif', COPILOT_MISSION_ASYNC: 'actif', COPILOT_MISSION_MOTEUR_DOSSIER: 'actif', PROJET_CORE_ACCEPTER_V2: '1',
  COPILOT_URBA_CHIFFRES: 'actif', COPILOT_MISSION_FOND_SECRET: 'x'.repeat(40),
};
const lireAvec = (prix: string | undefined) => (k: string) => (k === INTERRUPTEUR_SECOND_BILAN_PRIX_M13 ? prix : BASE_ALLUME[k]);
const M05_SANS_NEUF = { prixNeufM2: null, refPrixNeuf: null, transactionsNeuf: 0 };
const appeler: AppelerOutil = (nom) => Promise.resolve(nom === 'get_dvf_comparables' ? { status: 'erreur', message: 'non rejoué hors ligne (test)' } : { status: 'erreur', message: `outil ${nom} non attendu` });
const TITRE_RECALC = 'Second bilan (recalculé) — travaux chiffrés par la DPGF du moteur (à retenir d’un clic)';

type Reponse = 'saisi' | 'ecln' | 'ne_sait_pas' | 'rembourse';

/** Dépôt du point en mémoire ; `couper` : la sauvegarde qui porte pour la première fois la marque de recalcul échoue (coupure). */
class DepotMemoire implements DepotPoint {
  json: string | null = null;
  coupures = 0;
  constructor(private couper = false) {}
  lire(): Promise<PointMission | null> { return Promise.resolve(this.json ? lirePoint({ mission_file: JSON.parse(this.json) }) : null); }
  ecrire(json: string): Promise<void> {
    if (this.couper && this.coupures === 0 && json.includes('"recalcul"')) { this.coupures += 1; return Promise.reject(new Error('coupure simulée du serveur')); }
    this.json = json;
    return Promise.resolve();
  }
}

function monde() {
  const t: Tables = { agent_missions: [{ id: M, user_id: A, type: 'mission_carte', statut: 'en_cours', conversation_id: CONV, criteres: { cle_mission: CLE }, etat: {} }], moteur_jobs: [], agent_conceptions: [] };
  const base = nouvelleBase();
  const tf = clientFictif(t);
  const fc = fauxClient(base, A);
  const db = { rpc: tf.rpc, from: (n: string) => (['projects', 'projet_versions', 'projet_jalons'].includes(n) ? fc.from(n) : tf.from(n)) } as unknown as ClientMissionCarte;
  const identite = identiteDeMission({ id: M, user_id: A, conversation_id: CONV, projet_id: null, point: { cle_mission: CLE } as never });
  return { t, db, identite };
}

function executeurs(): Executeurs {
  const d = ECLN.donnees as Record<string, Record<string, unknown>>;
  const ex: Executeurs = {};
  for (const code of ['M01', 'M03', 'M04', 'M05', 'M06'] as CodeModule[]) {
    ex[code] = () => Promise.resolve({
      blocs: code === 'M03' ? [URBA.bloc as unknown as Bloc] : [{ type: 'texte', markdown: `Sortie réelle figée de l’essai PARCOURS-COMPLET-1 — ${code}` } as Bloc],
      artefacts: [`fixture:parcours-complet-1:${code}`],
      donnees: code === 'M03' ? { ...d.M03, chiffres: URBA.synthese.chiffres } : code === 'M05' ? M05_SANS_NEUF : (d[code] ?? {}),
    } satisfies ResultatModule);
  }
  ex.M13 = executeursReels({ appeler, adresse: ADRESSE }).M13;
  return ex;
}

/** Préalable de M13 : question à la tranche 1, puis issue selon la réponse (voir l'en-tête). */
function prealableM13Question(r: Reponse): Prealable {
  if (r === 'saisi') return prealableM13({ appeler }); // vraie question du prix (repli ECLN non branché)
  const ecln = prealableM13({ appeler, repliEcln: true });
  return async (c) => {
    if (!(CHAMP_PROJET_BATI in c.saisies)) throw new SaisieRequise({ code: c.ligne.code, champ: CHAMP_PROJET_BATI, question: QUESTION_PROJET_BATI, explication: 'question SIMULÉE (test)' });
    if (r === 'ecln') return await ecln(c);
    throw new PanneModule(r === 'ne_sait_pas' ? 'projet non précisé (« je ne sais pas », réponse SIMULÉE) : aucun bilan calculé' : 'M13 arrêté (panne SIMULÉE) : remboursé');
  };
}
const REPONSE: Record<Reponse, Record<string, unknown>> = {
  saisi: { [CHAMP_PRIX_SAISI]: 5200 }, ecln: { [CHAMP_PROJET_BATI]: 'démolition-reconstruction' },
  ne_sait_pas: { [CHAMP_PROJET_BATI]: 'je ne sais pas' }, rembourse: { [CHAMP_PROJET_BATI]: 'surélévation' },
};

async function chaine(o: { prix: string | undefined; reponse: Reponse; coupure?: boolean }) {
  const w = monde();
  let now = T0;
  const horloge = () => now;
  const devis = devisDeSelection(SEL, { maintenant: T0, grille: grilleM07() });
  const validation: ValidationMission = { missionId: CLE, selection: SEL, totalJetons: devis.total_jetons, versionGrille: devis.version_grille, empreinteCatalogue: devis.empreinte_catalogue, adresse: ADRESSE };
  const port = new PortFacturationMemoire(5000, horloge);
  const depot = new DepotMemoire(o.coupure);
  const long = executeurDossierProjet({ db: w.db, identite: w.identite, lire: lireAvec(o.prix), horloge, nouvelUuid: () => PROJET });
  const commun = { port, depot, executeurs: executeurs(), longs: { M07: long }, prealables: { M07: prealableM07, M13: prealableM13Question(o.reponse) }, horloge, budgetMs: 3_600_000 };
  // Tranche 1 (chat) : M07 déposé dans la file, M13 pose sa question.
  const r1 = await avancerTranche({ ...commun, point: nouveauPoint({ cleMission: CLE, adresse: ADRESSE, devis, maintenant: T0 }), lancement: { validation } });
  assert.equal(r1.rapport.statut, 'en_attente_saisie', r1.point.journal.join('\n'));
  assert.deepEqual(r1.rapport.enAttente, ['M13']);
  assert.equal(port.etat('M07')?.statut, 'en_cours');
  // Le moteur finit pendant que M13 attend la réponse.
  const job = w.t.moteur_jobs[0];
  job.statut = 'termine';
  job.resultat = JSON.parse(JSON.stringify(MOTEUR_FIGE));
  // Tranche 2 (réponse de l'utilisateur) : M07 finalisé AVANT M13 (refus), puis M13.
  now = T0 + 120_000;
  let coupe = false;
  try {
    await avancerTranche({ ...commun, point: (await depot.lire())!, saisies: REPONSE[o.reponse] });
  } catch (e) {
    assert.ok(o.coupure, String(e));
    coupe = true;
  }
  // Reprise après la coupure (route planifiée) : même horloge, point relu.
  if (coupe) { now = T0 + 180_000; await avancerTranche({ ...commun, point: (await depot.lire())! }); }
  const p2 = (await depot.lire())!;
  const ops2 = JSON.stringify(port.operations);
  const pont2 = await lirePont(w.db, w.identite);
  // Tranche supplémentaire sur le point final (reprise en double, tenue reprise) : rien ne doit changer.
  now = T0 + 240_000;
  const r3 = await avancerTranche({ ...commun, point: (await depot.lire())! });
  const p3 = (await depot.lire())!;
  return { w, port, long, depot, coupe, p2, p3, r3, ops2, pont2, pont3: await lirePont(w.db, w.identite) };
}

const emissionsM07 = (p: PointMission) => p.emissions.filter((e) => e.code === 'M07' && !e.partiel);
const valider = (blocs: readonly Bloc[]) => {
  const v = validerMessageBlocs({ version: 1, blocs: JSON.parse(JSON.stringify(blocs)) });
  assert.ok(v.ok && v.message!.blocs.every((b) => b.type !== 'bloc_invalide'), JSON.stringify(v.erreurs));
};

for (const reponse of ['ecln', 'saisi'] as const) {
  test(`M13 livré APRÈS M07 (${reponse === 'ecln' ? 'repli ECLN après une question' : 'prix SAISI 5 200 € HT'}) : second bilan refusé à M07, puis recalculé UNE fois à la livraison de M13, sans débit`, async () => {
    const off = await chaine({ prix: undefined, reponse });
    const on = await chaine({ prix: 'actif', reponse });
    assert.equal(off.long.recalculer, undefined, 'éteint : aucun recalcul branché');
    assert.equal(typeof on.long.recalculer, 'function');
    for (const x of [off, on]) {
      assert.equal(x.r3.rapport.statut, 'terminee');
      assert.equal(x.port.etat('M07')?.statut, 'livre');
      assert.equal(x.port.etat('M13')?.statut, 'livre');
      // M07 a bien été finalisé AVANT la livraison de M13 (refus d'avant, inchangé).
      const d = x.p2.modules.M07!.resultat!.donnees as Record<string, unknown>;
      assert.equal(d.second_bilan, null);
      assert.ok(Array.isArray(d.second_bilan_refus) && (d.second_bilan_refus as string[]).length > 0);
    }
    const m13 = on.p2.modules.M13!.resultat!.donnees as Record<string, unknown>;
    assert.equal(m13.prix_vente_provenance, reponse === 'ecln' ? 'ecln' : 'utilisateur');
    // Refus de M07 identique allumé / éteint ; le premier bloc de M07 aussi.
    assert.deepEqual((on.p2.modules.M07!.resultat!.donnees as Record<string, unknown>).second_bilan_refus, (off.p2.modules.M07!.resultat!.donnees as Record<string, unknown>).second_bilan_refus);
    assert.equal(JSON.stringify(emissionsM07(on.p2)[0]), JSON.stringify(emissionsM07(off.p2)[0]));
    // Éteint : aucune marque, aucune donnée, une seule émission de M07.
    assert.equal(emissionsM07(off.p3).length, 1);
    assert.ok(!off.depot.json!.includes('"recalcul"') && !off.depot.json!.includes('second_bilan_recalcule'));
    assert.equal(off.pont3.secondBilan ?? null, null);
    // Allumé : une seule émission recalculée, même après une tranche de plus.
    assert.equal(emissionsM07(on.p2).length, 2);
    assert.equal(emissionsM07(on.p3).length, 2, 'pas de second recalcul');
    assert.deepEqual(on.p2.modules.M07!.recalcul, { le: new Date(T0 + 120_000).toISOString(), declencheur: 'M13' });
    assert.deepEqual(on.p3.modules.M07!.recalcul, on.p2.modules.M07!.recalcul);
    assert.equal(on.p3.journal.filter((l) => l.startsWith('M07 : second bilan recalculé')).length, 1);
    const blocs = emissionsM07(on.p2)[1].blocs as Bloc[];
    valider(blocs);
    assert.deepEqual(blocs.map((b) => b.type), ['synthese_financiere', 'texte', 'action']);
    const s = blocs[0] as unknown as { titre: string; avertissements: string[] };
    assert.equal(s.titre, TITRE_RECALC);
    assert.equal(dateRecalcul(new Date(T0 + 120_000).toISOString()), '10/12/2026 à 15:02 (heure de Paris)');
    assert.ok(s.avertissements.includes('Recalculé le 10/12/2026 à 15:02 (heure de Paris), à la livraison du bilan de M13 (prix de vente connu après la DPGF) ; aucun nouveau débit.'), s.avertissements.join('\n'));
    assert.ok(s.avertissements.includes('Le bilan de M13 reste celui de la mission tant que vous ne retenez pas celui-ci.'));
    assert.ok(s.avertissements.some((a) => a.startsWith(`Prix de vente repris de M13 : ${reponse === 'ecln' ? 'ECLN départemental (SDES), millésime ' : 'saisi par l’utilisateur, non vérifié (5 200 €/m² SHAB HT)'}`)), s.avertissements.join('\n'));
    const md = (blocs[1] as { markdown: string }).markdown;
    assert.match(md, /^### Second bilan \(recalculé\) : avec la DPGF du service moteur\n_Recalculé le 10\/12\/2026 à 15:02 \(heure de Paris\), à la livraison du bilan de M13/);
    assert.match(md, reponse === 'ecln' ? /\*\*Prix de vente\*\* \(le même que le bilan de M13\) : ECLN départemental \(SDES\)/ : /\*\*Prix de vente\*\* \(le même que le bilan de M13\) : saisi par l’utilisateur, non vérifié : 5 200 €\/m² SHAB HT/);
    const cf = Math.round(m13.charge_fonciere_admissible_eur as number).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    assert.match(md, new RegExp(`\\| Charge foncière admissible \\| ${cf} € \\| ${cf} € \\|`), 'colonne « Bilan de M13 » = bilan livré par M13');
    // Bouton « Retenir ce bilan » toujours offert ; le bilan de M13 n'est pas remplacé.
    const act = (blocs[2] as unknown as { actions: Array<{ libelle: string; contexte: Record<string, unknown> }> }).actions[0];
    assert.equal(act.libelle, LIBELLE_RETENIR_BILAN);
    assert.equal(act.contexte.retenir_bilan, RETENIR_BILAN);
    const d = on.p3.modules.M07!.resultat!.donnees as Record<string, unknown>;
    assert.equal(d.second_bilan, null, 'le refus d’origine reste dans les données');
    const sr = d.second_bilan_recalcule as { charge_fonciere_eur: number; retenu: boolean; recalcule_le: string; declencheur: string; prix_vente: Record<string, unknown> };
    assert.equal(sr.retenu, false);
    assert.equal(sr.declencheur, 'M13');
    assert.equal(sr.recalcule_le, new Date(T0 + 120_000).toISOString());
    assert.equal(sr.prix_vente.origine, reponse === 'ecln' ? 'ecln_departemental' : 'saisi_utilisateur');
    if (reponse === 'ecln') assert.equal(Math.round(sr.charge_fonciere_eur), 315773, 'même résultat que BILAN-SECOND-PRIX-1 (ECLN 4 804 € TTC)');
    else assert.equal(Math.round(sr.charge_fonciere_eur), 1214937, 'même résultat que BILAN-SECOND-PRIX-1 (5 200 € HT saisi)');
    // Le pont porte le second bilan recalculé (lu par le clic « Retenir ce bilan »), jamais retenu automatiquement.
    assert.equal(on.pont3.secondBilan?.chargeFonciereEur, sr.charge_fonciere_eur);
    assert.equal(on.pont3.bilanRetenu ?? null, null);
    // AUCUN débit supplémentaire : opérations de facturation identiques allumé / éteint, et inchangées par la tranche de plus.
    assert.equal(on.ops2, off.ops2);
    assert.equal(JSON.stringify(on.port.operations), on.ops2);
    for (const c of SEL) assert.equal(on.port.operations.filter((x) => x.op === 'debiter' && x.code === c).length, 1, c);
    assert.equal(on.port.soldeRestant, off.port.soldeRestant);
  });
}

test('coupure APRÈS le recalcul et AVANT la sauvegarde, puis reprise : recalcul refait une seule fois (une émission, une marque), aucun débit de plus', async () => {
  const ref = await chaine({ prix: 'actif', reponse: 'ecln' });
  const x = await chaine({ prix: 'actif', reponse: 'ecln', coupure: true });
  assert.equal(x.coupe, true, 'la coupure a bien eu lieu');
  assert.equal(x.depot.coupures, 1);
  assert.equal(emissionsM07(x.p2).length, 2);
  assert.equal(emissionsM07(x.p3).length, 2);
  assert.equal(x.p3.journal.filter((l) => l.startsWith('M07 : second bilan recalculé')).length, 1);
  // Recalculé à la reprise (horloge de la reprise), mêmes chiffres que sans coupure.
  assert.equal(x.p3.modules.M07!.recalcul!.le, new Date(T0 + 180_000).toISOString());
  const a = (x.p3.modules.M07!.resultat!.donnees as Record<string, Record<string, unknown>>).second_bilan_recalcule;
  const b = (ref.p3.modules.M07!.resultat!.donnees as Record<string, Record<string, unknown>>).second_bilan_recalcule;
  assert.deepEqual({ ...a, recalcule_le: null }, { ...b, recalcule_le: null });
  assert.equal(x.pont3.secondBilan?.chargeFonciereEur, b.charge_fonciere_eur);
  // Facturation : exactement les mêmes opérations que sans coupure (clôture idempotente, rien débité deux fois).
  assert.equal(JSON.stringify(x.port.operations), JSON.stringify(ref.port.operations));
});

for (const reponse of ['ne_sait_pas', 'rembourse'] as const) {
  test(`M13 ${reponse === 'ne_sait_pas' ? '« je ne sais pas »' : 'remboursé (panne)'} : aucun recalcul, refus motivé inchangé, aucun débit de plus`, async () => {
    const off = await chaine({ prix: undefined, reponse });
    const on = await chaine({ prix: 'actif', reponse });
    for (const x of [off, on]) {
      assert.equal(x.port.etat('M13')?.statut, 'rembourse');
      assert.equal(x.port.etat('M07')?.statut, 'livre');
      assert.equal(emissionsM07(x.p3).length, 1);
      assert.equal(x.p3.modules.M07!.recalcul, undefined);
      assert.ok(!x.depot.json!.includes('second_bilan_recalcule'));
      assert.equal(x.pont3.secondBilan ?? null, null);
    }
    // Allumé = éteint : données, blocs et opérations identiques.
    assert.equal(JSON.stringify(on.p3.modules.M07), JSON.stringify(off.p3.modules.M07));
    assert.equal(JSON.stringify(on.p3.emissions), JSON.stringify(off.p3.emissions));
    assert.equal(JSON.stringify(on.port.operations), JSON.stringify(off.port.operations));
    assert.ok(Array.isArray((on.p3.modules.M07!.resultat!.donnees as Record<string, unknown>).second_bilan_refus));
  });
}

test('recalculer : rien si le second bilan était déjà calculé, déjà recalculé, sans travail, ou si M13 n’est pas livré', async () => {
  const w = monde();
  const long = executeurDossierProjet({ db: w.db, identite: w.identite, lire: lireAvec('actif'), horloge: () => T0 });
  const livresM13 = new Map<CodeModule, ResultatModule>([['M13', { blocs: [], artefacts: ['x'], donnees: { prix_vente_provenance: 'ecln', prix_vente_eur_m2: 4804, prix_vente_base: 'TTC' } }]]);
  const refus = { blocs: [], artefacts: ['x'], donnees: { dossier_projet: {}, second_bilan: null, second_bilan_refus: ['r'] } } satisfies ResultatModule;
  assert.equal(await long.recalculer!({ resultat: { ...refus, donnees: { dossier_projet: {}, second_bilan: { charge_fonciere_eur: 1 } } }, travailId: 't', livres: livresM13 }), null, 'déjà calculé');
  assert.equal(await long.recalculer!({ resultat: { ...refus, donnees: { ...refus.donnees, second_bilan_recalcule: {} } }, travailId: 't', livres: livresM13 }), null, 'déjà recalculé');
  assert.equal(await long.recalculer!({ resultat: refus, travailId: null, livres: livresM13 }), null, 'sans travail');
  assert.equal(await long.recalculer!({ resultat: refus, travailId: 't', livres: new Map() }), null, 'M13 non livré');
  assert.equal(await long.recalculer!({ resultat: refus, travailId: 't-introuvable', livres: livresM13 }), null, 'travail du moteur introuvable');
  assert.equal(dateRecalcul('pas une date'), 'date non transmise');
  // DÉCISION ALBÉ 11/12 (D-SBR-4) : heure de Paris, heure d'été comprise.
  assert.equal(dateRecalcul('2026-07-01T12:05:00.000Z'), '01/07/2026 à 14:05 (heure de Paris)');
  assert.equal(dateRecalcul('2026-12-31T23:30:00.000Z'), '01/01/2027 à 00:30 (heure de Paris)');
});
