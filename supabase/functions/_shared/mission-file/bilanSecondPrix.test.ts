// supabase/functions/_shared/mission-file/bilanSecondPrix.test.ts
// =============================================================================
// BILAN-SECOND-PRIX-1 (décision D-B5-3) — le second bilan de M07 reprend le prix de vente RETENU PAR M13, source dite.
// Interrupteur COPILOT_SECOND_BILAN_PRIX_M13=actif (éteint par défaut ; éteint : sortie d'avant, à l'octet près).
//
// Chaîne de MISSION-M07-1 (missionM07.test.ts), en tâche de fond, sur Ascain AP0350 :
//   M01, M03, M04, M06 : SORTIES RÉELLES FIGÉES de l'essai PARCOURS-COMPLET-1 (+ `chiffres` réels de PARCOURS-INTEGRATION-2) ;
//   M05 : sortie de l'outil réel SANS vente neuve (`prixNeufM2: null`, 0 vente : situation constatée par PARCOURS-BANC-5 ;
//         la fixture PARCOURS-COMPLET-1 portait 4 804 € « lot manquant simulé », retiré ici) ;
//   M13 : VRAI exécutant + VRAI préalable (mission-carte-reels.ts / mission-carte-saisie.ts) ; DVF non rejoué (outil
//         get_dvf_comparables « non rejoué hors ligne ») → repli ECLN (fichier SDES du dépôt) ou prix saisi ;
//   M07 : VRAI exécutant (dossierMoteur.ts) + moteur SIMULÉ = sortie figée de PARCOURS-MOTEUR-1.
// Aucun réseau, aucune base, aucun modèle. Seule donnée simulée : le prix SAISI 5 200 € HT/m² (même valeur que
// parcours-mission-1.test.ts), marqué comme tel.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/mission-file/bilanSecondPrix.test.ts
// =============================================================================
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import type { CodeModule } from '../billing/catalogue.ts';
import { grilleM07 } from '../billing/grille-m07.ts';
import { devisDeSelection, type ValidationMission } from '../mission-carte/configurateur.ts';
import { PortFacturationMemoire, type Executeurs, type ResultatModule } from '../mission-carte/execution.ts';
import type { ClientMissionCarte } from '../mission-carte/port-supabase.ts';
import { validerMessageBlocs, type Bloc } from '../conversation/blocs.ts';
import type { SortiesMission } from '../projet/pontMission.ts';
import { DONNEES_ECLN } from '../marche/ecln.ts';
import { fauxClient, nouvelleBase } from '../../projet-core-v1/tests/faux-client.ts';
import { clientFictif, type Tables } from './__outils__/tablesFictives.ts';
import { identiteDeMission } from './identite.ts';
import { INTERRUPTEUR_SECOND_BILAN_PRIX_M13, executeurDossierProjet, prixRetenuParM13, secondBilanPrixM13Actif, sortiesAvecPrixM13 } from './dossierMoteur.ts';
import { lirePoint, nouveauPoint, type PointMission } from './point.ts';
import { avancerTranche, type DepotPoint } from './tranche.ts';
import { prealableM07 } from '../../copilot-chat/agent/mission-m07.ts';
import { executeursReels, type AppelerOutil } from '../../copilot-chat/agent/mission-carte-reels.ts';
import { CHAMP_PRIX_SAISI, prealableM13 } from '../../copilot-chat/agent/mission-carte-saisie.ts';

const ECLN: SortiesMission = JSON.parse(readFileSync(new URL('../projet/__fixtures__/parcours-complet-1/mission-ascain-AP0350-repli-ecln.json', import.meta.url), 'utf8'));
const URBA = JSON.parse(readFileSync(new URL('../urbanisme/fixtures/parcours-integration-2/synthese-ascain-AP0350.json', import.meta.url), 'utf8')) as { synthese: Record<string, unknown>; bloc: Record<string, unknown> };
const MOTEUR_FIGE = JSON.parse(readFileSync(new URL('./__fixtures__/mission-m07-1/moteur-ascain-parcours-moteur-1.json', import.meta.url), 'utf8')) as Record<string, unknown>;
const A = '00000000-0000-4000-8000-0000000000aa';
const M = '00000000-0000-4000-8000-00000000b5b3';
const CONV = '00000000-0000-4000-8000-00000000c5b3';
const PROJET = '3f0b1c2d-4e5f-4a6b-8c7d-9e0f1a2bb5b3';
const CLE = 'mc-ascain-second-prix';
const ADRESSE = 'Parcelle 64065000AP0350, Ascain (essai PARCOURS-COMPLET-1)';
const T0 = Date.UTC(2026, 11, 10, 14, 0, 0);
const SEL: CodeModule[] = ['M01', 'M03', 'M04', 'M05', 'M06', 'M07', 'M13'];
const BASE_ALLUME: Record<string, string> = {
  COPILOT_MISSION_M07: 'actif', COPILOT_MISSION_ASYNC: 'actif', COPILOT_MISSION_MOTEUR_DOSSIER: 'actif', PROJET_CORE_ACCEPTER_V2: '1',
  COPILOT_URBA_CHIFFRES: 'actif', COPILOT_MISSION_FOND_SECRET: 'x'.repeat(40),
};
const lireAvec = (prix: string | undefined) => (k: string) => (k === INTERRUPTEUR_SECOND_BILAN_PRIX_M13 ? prix : BASE_ALLUME[k]);
const REFUS = 'aucun prix de vente du neuf (M05 sans vente neuve, aucun prix retenu) : le bilan n’est pas calculé';
/** M05 réel sans vente neuve (forme de `m05`, mission-carte-reels.ts l. 288). */
const M05_SANS_NEUF = { prixNeufM2: null, refPrixNeuf: null, transactionsNeuf: 0 };
/** DVF non rejoué hors ligne : chaque palier du préalable de M13 est « indisponible » (aucune vente inventée). */
const appeler: AppelerOutil = (nom) => Promise.resolve(nom === 'get_dvf_comparables' ? { status: 'erreur', message: 'non rejoué hors ligne (test)' } : { status: 'erreur', message: `outil ${nom} non attendu` });

class DepotMemoire implements DepotPoint {
  json: string | null = null;
  lire(): Promise<PointMission | null> { return Promise.resolve(this.json ? lirePoint({ mission_file: JSON.parse(this.json) }) : null); }
  ecrire(json: string): Promise<void> { this.json = json; return Promise.resolve(); }
}

function monde() {
  const t: Tables = { agent_missions: [{ id: M, user_id: A, type: 'mission_carte', statut: 'en_cours', conversation_id: CONV, criteres: { cle_mission: CLE }, etat: {} }], moteur_jobs: [], agent_conceptions: [] };
  const base = nouvelleBase();
  const tf = clientFictif(t);
  const fc = fauxClient(base, A);
  const db = { rpc: tf.rpc, from: (n: string) => (['projects', 'projet_versions', 'projet_jalons'].includes(n) ? fc.from(n) : tf.from(n)) } as unknown as ClientMissionCarte;
  const identite = identiteDeMission({ id: M, user_id: A, conversation_id: CONV, projet_id: null, point: { cle_mission: CLE } as never });
  return { t, base, db, identite };
}

/** Modules amont : sorties figées ; M05 sans neuf ; M13 VRAI (repli ECLN) ou figé sans prix (`m13: 'fige'`). */
function executeurs(m13: 'reel' | 'fige'): Executeurs {
  const d = ECLN.donnees as Record<string, Record<string, unknown>>;
  const ex: Executeurs = {};
  for (const code of ['M01', 'M03', 'M04', 'M05', 'M06', ...(m13 === 'fige' ? ['M13'] : [])] as CodeModule[]) {
    ex[code] = () => Promise.resolve({
      blocs: code === 'M03' ? [URBA.bloc as unknown as Bloc] : [{ type: 'texte', markdown: `Sortie réelle figée de l’essai PARCOURS-COMPLET-1 — ${code}` } as Bloc],
      artefacts: [`fixture:parcours-complet-1:${code}`],
      donnees: code === 'M03' ? { ...d.M03, chiffres: URBA.synthese.chiffres } : code === 'M05' ? M05_SANS_NEUF : (d[code] ?? {}),
    } satisfies ResultatModule);
  }
  if (m13 === 'reel') ex.M13 = executeursReels({ appeler, adresse: ADRESSE }).M13;
  return ex;
}

/** Chaîne complète (3 tranches : chat, attente du moteur, moteur fini) ; rend le résultat de M07 et les données de M13. */
async function chaine(o: { prix: string | undefined; m13?: 'reel' | 'fige'; saisies?: Record<string, unknown>; repliEcln?: boolean }) {
  const w = monde();
  let now = T0;
  const horloge = () => now;
  const devis = devisDeSelection(SEL, { maintenant: T0, grille: grilleM07() });
  const validation: ValidationMission = { missionId: CLE, selection: SEL, totalJetons: devis.total_jetons, versionGrille: devis.version_grille, empreinteCatalogue: devis.empreinte_catalogue, adresse: ADRESSE };
  const port = new PortFacturationMemoire(5000, horloge);
  const depot = new DepotMemoire();
  const long = executeurDossierProjet({ db: w.db, identite: w.identite, lire: lireAvec(o.prix), horloge, nouvelUuid: () => PROJET });
  const prealables = { M07: prealableM07, ...(o.m13 === 'fige' ? {} : { M13: prealableM13({ appeler, ...(o.repliEcln === false ? {} : { repliEcln: true }) }) }) };
  const commun = { port, depot, executeurs: executeurs(o.m13 ?? 'reel'), longs: { M07: long }, prealables, horloge, budgetMs: 3_600_000 };
  const r1 = await avancerTranche({ ...commun, point: nouveauPoint({ cleMission: CLE, adresse: ADRESSE, devis, maintenant: T0, ...(o.saisies ? { saisies: o.saisies } : {}) }), lancement: { validation } });
  assert.equal(r1.rapport.statut, 'a_suivre', r1.point.journal.join('\n'));
  for (const c of ['M01', 'M03', 'M04', 'M05', 'M06', 'M13'] as CodeModule[]) assert.equal(port.etat(c)?.statut, 'livre', c);
  now = T0 + 60_000;
  await avancerTranche({ ...commun, point: (await depot.lire())! });
  const job = w.t.moteur_jobs[0];
  job.statut = 'termine';
  job.resultat = JSON.parse(JSON.stringify(MOTEUR_FIGE));
  now = T0 + 120_000;
  const r3 = await avancerTranche({ ...commun, point: (await depot.lire())! });
  assert.equal(r3.rapport.statut, 'terminee', r3.point.journal.join('\n'));
  assert.equal(port.etat('M07')?.statut, 'livre');
  const em = r3.point.emissions.filter((e) => e.code === 'M07' && !e.partiel);
  assert.equal(em.length, 1);
  const blocs = em[0].blocs as Bloc[];
  const v = validerMessageBlocs({ version: 1, blocs: JSON.parse(JSON.stringify(blocs)) });
  assert.ok(v.ok && v.message!.blocs.every((b) => b.type !== 'bloc_invalide'), JSON.stringify(v.erreurs));
  return {
    blocs, port, bilan: r3.rapport.bilan!,
    m07: r3.point.modules.M07!.resultat!.donnees as Record<string, unknown>,
    m13: r3.point.modules.M13!.resultat!.donnees as Record<string, unknown>,
  };
}

test('interrupteur : seule la valeur exacte « actif » l’allume', () => {
  assert.equal(INTERRUPTEUR_SECOND_BILAN_PRIX_M13, 'COPILOT_SECOND_BILAN_PRIX_M13');
  for (const v of [undefined, '', 'Actif', 'ACTIF', '1', 'oui', 'true', ' actif']) assert.equal(secondBilanPrixM13Actif(() => v), false, String(v));
  assert.equal(secondBilanPrixM13Actif((k) => (k === 'COPILOT_SECOND_BILAN_PRIX_M13' ? 'actif' : undefined)), true);
});

test('Ascain AP0350, interrupteur ÉTEINT : M13 livré par repli ECLN, M07 livre la DPGF, second bilan REFUSÉ (défaut constaté par PARCOURS-BANC-5, inchangé)', async () => {
  const x = await chaine({ prix: undefined });
  assert.equal(x.m13.prix_vente_provenance, 'ecln');
  assert.equal(x.m07.second_bilan, null);
  assert.deepEqual(x.m07.second_bilan_refus, [REFUS]);
  assert.equal((x.m07.dossier_projet as { total_ht: number }).total_ht, 2048570);
  assert.match(JSON.stringify(x.blocs), /Second bilan non calculé/);
});

test('Ascain AP0350, interrupteur ALLUMÉ : second bilan LIVRÉ avec le prix de M13 (ECLN 64, millésime dit) ; mêmes chiffres que le bilan de M13', async () => {
  const x = await chaine({ prix: 'actif' });
  const trimestre = DONNEES_ECLN.source.trimestre;
  const prixEcln = DONNEES_ECLN.departements['64'].collectif.prixM2;
  assert.equal(prixEcln, 4804, 'fichier SDES du dépôt');
  // M13 (vrai exécutant) : prix ECLN départemental, TTC.
  assert.equal(x.m13.prix_vente_provenance, 'ecln');
  assert.equal(x.m13.prix_vente_eur_m2, prixEcln);
  assert.equal(x.m13.prix_vente_base, 'TTC');
  // M07 : second bilan calculé, source du prix dans les données ET à l'écran.
  const sb = x.m07.second_bilan as { charge_fonciere_eur: number; resultat_eur: number; retenu: boolean; prix_vente: Record<string, unknown> };
  assert.ok(sb, 'second bilan calculé');
  assert.equal(x.m07.second_bilan_refus, undefined);
  assert.equal(sb.retenu, false, 'le bilan de M13 n’est pas remplacé');
  assert.deepEqual({ ...sb.prix_vente, source: undefined }, { eur_m2: prixEcln, base: 'TTC', origine: 'ecln_departemental', millesime: trimestre, source: undefined });
  assert.match(String(sb.prix_vente.source), new RegExp(`^ECLN départemental \\(SDES\\), millésime ${trimestre} — moyenne départementale ECLN ${trimestre}, département 64 : 4 804 €/m² TTC hors parking`));
  assert.deepEqual(x.blocs.map((b) => b.type), ['synthese_financiere', 'texte', 'action', 'contraintes_reglementaires']);
  const s = x.blocs[0] as unknown as { avertissements: string[] };
  assert.ok(s.avertissements.includes(`Prix de vente repris de M13 : ECLN départemental (SDES), millésime ${trimestre}, 4 804 €/m² TTC hors parking — repère départemental, pas une vente autour du terrain.`), s.avertissements.join('\n'));
  assert.ok(s.avertissements.every((a) => a.length <= 300));
  const md = (x.blocs[1] as { markdown: string }).markdown;
  assert.match(md, /\*\*Prix de vente\*\* \(le même que le bilan de M13\) : ECLN départemental \(SDES\), millésime/);
  // Le « bilan de M13 » recalculé par le second bilan EST celui que M13 a livré (même prix, même provenance).
  assert.match(md, /\| Charge foncière admissible \| 167 076 € \| 167 076 € \| 315 773 € \|/);
  assert.equal(Math.round(x.m13.charge_fonciere_admissible_eur as number), 167076);
  assert.equal(Math.round(sb.charge_fonciere_eur), 315773, 'même résultat que MISSION-M07-1 (prix 4 804 € TTC)');
  // Facturation inchangée : tout dû, rien remboursé, un débit par module.
  assert.equal(x.bilan.totalRembourse, 0);
  for (const c of SEL) assert.ok(x.port.operations.filter((o) => o.op === 'debiter' && o.code === c).length <= 1, c);
});

test('Ascain AP0350, prix SAISI par l’utilisateur (5 200 € HT, valeur SIMULÉE) : second bilan livré, source « saisi par l’utilisateur, non vérifié »', async () => {
  const off = await chaine({ prix: undefined, saisies: { [CHAMP_PRIX_SAISI]: 5200 } });
  assert.equal(off.m13.prix_vente_provenance, 'utilisateur');
  assert.deepEqual(off.m07.second_bilan_refus, [REFUS], 'éteint : refus d’avant, même avec un prix saisi');
  const x = await chaine({ prix: 'actif', saisies: { [CHAMP_PRIX_SAISI]: 5200 } });
  assert.equal(x.m13.prix_vente_provenance, 'utilisateur');
  assert.equal(x.m13.prix_vente_base, 'HT');
  const sb = x.m07.second_bilan as { charge_fonciere_eur: number; prix_vente: Record<string, unknown> };
  assert.ok(sb);
  assert.deepEqual(sb.prix_vente, { eur_m2: 5200, base: 'HT', origine: 'saisi_utilisateur', millesime: null, source: 'saisi par l’utilisateur, non vérifié : 5 200 €/m² SHAB HT (logements neufs)' });
  const s = x.blocs[0] as unknown as { avertissements: string[] };
  assert.ok(s.avertissements.includes('Prix de vente repris de M13 : saisi par l’utilisateur, non vérifié (5 200 €/m² SHAB HT).'), s.avertissements.join('\n'));
  // Colonne « Bilan de M13 » = bilan livré par M13 (prix HT saisi, même base).
  const md = (x.blocs[1] as { markdown: string }).markdown;
  const cf = Math.round(x.m13.charge_fonciere_admissible_eur as number).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  assert.match(md, new RegExp(`\\| Charge foncière admissible \\| ${cf} € \\| ${cf} € \\|`));
  assert.ok(!/ECLN/.test(JSON.stringify(sb)), 'jamais confondu avec le repère ECLN');
});

test('Ascain AP0350, AUCUN prix retenu par M13 (sortie figée de M13 sans prix) : refus motivé INCHANGÉ, même interrupteur allumé', async () => {
  const on = await chaine({ prix: 'actif', m13: 'fige' });
  const off = await chaine({ prix: undefined, m13: 'fige' });
  assert.equal(on.m13.prix_vente_eur_m2, undefined, 'M13 figé : aucun prix dans ses données');
  assert.equal(on.m07.second_bilan, null);
  assert.deepEqual(on.m07.second_bilan_refus, [REFUS]);
  assert.equal(JSON.stringify(on.m07), JSON.stringify(off.m07), 'données identiques allumé / éteint');
  assert.equal(JSON.stringify(on.blocs), JSON.stringify(off.blocs), 'blocs identiques allumé / éteint');
});

test('prixRetenuParM13 : ECLN, DVF neuf, saisie ; rien (null) si M13 non livré, prix absent / nul / non fini, base ou provenance incohérente', () => {
  const s = (m13: Record<string, unknown> | undefined, statut = 'livre'): SortiesMission => ({ lignes: [{ code: 'M13', statut }], donnees: m13 ? { M13: m13 } : {} } as unknown as SortiesMission);
  const ecln = { prix_vente_provenance: 'ecln', prix_vente_eur_m2: 4804, prix_vente_base: 'TTC', prix_vente_libelle: 'moyenne départementale ECLN 2026-T3, département 64' };
  assert.deepEqual({ ...prixRetenuParM13(s(ecln))!, source: '', court: '' }, { prixEurM2: 4804, base: 'TTC', origine: 'ecln_departemental', provenance: 'outil', millesime: '2026-T3', source: '', court: '' });
  assert.equal(prixRetenuParM13(s({ ...ecln, prix_vente_libelle: undefined }))!.millesime, null, 'millésime absent : jamais deviné');
  assert.match(prixRetenuParM13(s({ ...ecln, prix_vente_libelle: undefined }))!.source, /millésime non transmis par M13/);
  const dvf = prixRetenuParM13(s({ prix_vente_provenance: 'etude', prix_vente_eur_m2: 6727, prix_vente_base: 'TTC' }))!;
  assert.equal(dvf.origine, 'dvf_neuf');
  assert.equal(dvf.provenance, 'etude');
  assert.match(dvf.source, /^DVF neuf : médiane des ventes d’appartements neufs \(VEFA\) retenue par M13, 6 727 €\/m² SHAB/);
  const u = prixRetenuParM13(s({ prix_vente_provenance: 'utilisateur', prix_vente_eur_m2: 5200, prix_vente_base: 'HT' }))!;
  assert.equal(u.origine, 'saisi_utilisateur');
  assert.match(u.source, /non vérifié/);
  for (const m of [undefined, {}, { ...ecln, prix_vente_eur_m2: 0 }, { ...ecln, prix_vente_eur_m2: -1 }, { ...ecln, prix_vente_eur_m2: Number.NaN }, { ...ecln, prix_vente_eur_m2: '4804' },
    { ...ecln, prix_vente_base: 'HT' }, { ...ecln, prix_vente_base: undefined }, { ...ecln, prix_vente_provenance: 'inconnue' }, { prix_vente_provenance: 'utilisateur', prix_vente_eur_m2: 5200, prix_vente_base: 'TTC' }]) {
    assert.equal(prixRetenuParM13(s(m as Record<string, unknown> | undefined)), null, JSON.stringify(m));
  }
  assert.equal(prixRetenuParM13(s(ecln, 'rembourse')), null, 'M13 non livré');
  assert.equal(prixRetenuParM13({ lignes: [], donnees: { M13: ecln } } as unknown as SortiesMission), null);
  // Copie : l'entrée n'est pas modifiée ; `prix_retenu` porte provenance et source.
  const entree = s(ecln);
  const avec = sortiesAvecPrixM13(entree, prixRetenuParM13(entree)!);
  assert.equal((entree.donnees.M13 as Record<string, unknown>).prix_retenu, undefined);
  assert.deepEqual({ ...((avec.donnees.M13 as Record<string, unknown>).prix_retenu as Record<string, unknown>), source: '' }, { prixEurM2: 4804, base: 'TTC', provenance: 'outil', source: '' });
});
