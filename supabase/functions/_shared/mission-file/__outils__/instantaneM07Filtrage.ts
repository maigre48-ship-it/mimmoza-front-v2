// supabase/functions/_shared/mission-file/__outils__/instantaneM07Filtrage.ts
// M07-FILTRAGE-1 — INSTANTANÉ des sorties du moteur transmises au client (tests seulement ; aucune base, aucun réseau,
// aucun modèle).
// -----------------------------------------------------------------------------
// Écrit sur la base b43edaec (film-l5-1) AVANT tout changement de M07-FILTRAGE-1, puis rejoué après :
// `__fixtures__/m07-filtrage-1/eteint-avant.json` doit rester IDENTIQUE À L'OCTET PRÈS tant que
// COPILOT_M07_LIVRABLES_ACHETES est éteint. Contenu :
//   1. chaîne M07 en tâche de fond, exécutant long pris dans `construireMissionDeFond` (route planifiée), moteur SIMULÉ :
//      a. sortie RÉELLE FIGÉE de PARCOURS-MOTEUR-1 (Ascain AP0350, détail par lot absent) ;
//      b. même sortie avec un détail par lot SYNTHÉTIQUE (total réel réparti en 18 lots, libellés « SYNTHÉTIQUE, test »,
//         même procédé que parcoursIntegration.test.ts) pour exercer le détail de la DPGF ;
//      sérialisé : émission de M07, données de M07, récapitulatif de fin (blocsDeLIssue), bilan de facturation ;
//   2. bloc de contexte du modèle « travaux du service moteur » (blocSuiviMoteur) pour un dossier projet et une lecture
//      de plan.
// `grille` : grille du devis (par défaut 2026-12-c-m07) ; `selection` : modules commandés (par défaut M07 seul + prérequis).
import { readFileSync } from 'node:fs';
import type { CodeModule, GrilleMission } from '../../billing/catalogue.ts';
import { grilleM07 } from '../../billing/grille-m07.ts';
import { devisDeSelection, type ValidationMission } from '../../mission-carte/configurateur.ts';
import { PortFacturationMemoire, type Executeurs, type ResultatModule } from '../../mission-carte/execution.ts';
import type { ClientMissionCarte } from '../../mission-carte/port-supabase.ts';
import type { Bloc } from '../../conversation/blocs.ts';
import type { SortiesMission } from '../../projet/pontMission.ts';
import { blocSuiviMoteur, type TravailMoteurLu } from '../../moteur/fileMoteur.ts';
import { fauxClient, nouvelleBase } from '../../../projet-core-v1/tests/faux-client.ts';
import { clientFictif, type Tables } from './tablesFictives.ts';
import { blocsDeLIssue } from '../fond.ts';
import { lirePoint, nouveauPoint, type PointMission } from '../point.ts';
import { avancerTranche, type DepotPoint } from '../tranche.ts';
import { prealableM07 } from '../../../copilot-chat/agent/mission-m07.ts';
import { construireMissionDeFond } from '../../../copilot-chat/agent/mission-fond.ts';
import type { MissionDeFond } from '../supabase.ts';

const ECLN: SortiesMission = JSON.parse(readFileSync(new URL('../../projet/__fixtures__/parcours-complet-1/mission-ascain-AP0350-repli-ecln.json', import.meta.url), 'utf8'));
const URBA = JSON.parse(readFileSync(new URL('../../urbanisme/fixtures/parcours-integration-2/synthese-ascain-AP0350.json', import.meta.url), 'utf8')) as { synthese: Record<string, unknown>; bloc: Record<string, unknown> };
export const MOTEUR_FIGE = JSON.parse(readFileSync(new URL('../__fixtures__/mission-m07-1/moteur-ascain-parcours-moteur-1.json', import.meta.url), 'utf8')) as Record<string, unknown>;
const A = '00000000-0000-4000-8000-0000000000aa';
const M = '00000000-0000-4000-8000-00000000a007';
const CONV = '00000000-0000-4000-8000-00000000c007';
const CLE = 'mc-ascain-m07';
const ADRESSE = 'Parcelle 64065000AP0350, Ascain (essai PARCOURS-COMPLET-1)';
const T0 = Date.UTC(2026, 11, 9, 14, 0, 0);
export const SEL_M07: readonly CodeModule[] = ['M01', 'M03', 'M04', 'M05', 'M06', 'M07', 'M13'];
/** Interrupteurs d'aujourd'hui (M07, tâche de fond, moteur allumés) ; COPILOT_M07_LIVRABLES_ACHETES absent = éteint. */
export const ENV_M07: Readonly<Record<string, string>> = {
  COPILOT_MISSION_M07: 'actif', COPILOT_MISSION_ASYNC: 'actif', COPILOT_MISSION_MOTEUR_DOSSIER: 'actif', PROJET_CORE_ACCEPTER_V2: '1',
  COPILOT_URBA_CHIFFRES: 'actif', COPILOT_MISSION_FOND_SECRET: 'x'.repeat(40),
};

/** Sortie figée + détail par lot SYNTHÉTIQUE (total RÉEL réparti au prorata 1..18 ; libellés marqués « SYNTHÉTIQUE, test »). */
export function moteurAvecLotsSynthetiques(): Record<string, unknown> {
  const r = JSON.parse(JSON.stringify(MOTEUR_FIGE)) as { donnees: { chiffrage: Record<string, unknown> } };
  const total = Number(r.donnees.chiffrage.totalHT);
  const parts = Array.from({ length: 18 }, (_, i) => i + 1);
  const brut = parts.map((i) => Math.round((total * i) / parts.reduce((s, x) => s + x, 0)));
  brut[17] += total - brut.reduce((s, x) => s + x, 0);
  r.donnees.chiffrage.parLot = brut.map((m, i) => ({ lot: String(i + 1).padStart(2, '0'), libelle: `Corps d’état ${String(i + 1).padStart(2, '0')} (SYNTHÉTIQUE, test)`, montantHT: m }));
  r.donnees.chiffrage.nonChiffres = [];
  return r as unknown as Record<string, unknown>;
}

function rejeu(): Executeurs {
  const d = ECLN.donnees as Record<string, Record<string, unknown>>;
  const ex: Executeurs = {};
  for (const code of ['M01', 'M03', 'M04', 'M05', 'M06', 'M13'] as CodeModule[]) {
    ex[code] = () => Promise.resolve({
      blocs: code === 'M03' ? [URBA.bloc as unknown as Bloc] : [{ type: 'texte', markdown: `Sortie réelle figée de l’essai PARCOURS-COMPLET-1 — ${code}` } as Bloc],
      artefacts: [`fixture:parcours-complet-1:${code}`],
      donnees: code === 'M03' ? { ...d.M03, chiffres: URBA.synthese.chiffres } : (d[code] ?? {}),
    } satisfies ResultatModule);
  }
  return ex;
}

class DepotMemoire implements DepotPoint {
  json: string | null = null;
  lire(): Promise<PointMission | null> { return Promise.resolve(this.json ? lirePoint({ mission_file: JSON.parse(this.json) }) : null); }
  ecrire(json: string): Promise<void> { this.json = json; return Promise.resolve(); }
}

/** Chaîne complète : lancement, moteur fini (résultat `resultat`), reprise. Rend ce qui est transmis au client. */
export async function chaineM07(o: { lire: (k: string) => string | undefined; resultat: Record<string, unknown>; selection?: readonly CodeModule[]; grille?: GrilleMission }) {
  const sel = [...(o.selection ?? SEL_M07)];
  const t: Tables = { agent_missions: [{ id: M, user_id: A, type: 'mission_carte', statut: 'en_cours', conversation_id: CONV, criteres: { cle_mission: CLE }, etat: {} }], moteur_jobs: [], agent_conceptions: [] };
  const base = nouvelleBase();
  const tf = clientFictif(t);
  const fc = fauxClient(base, A);
  const db = { rpc: tf.rpc, from: (n: string) => (['projects', 'projet_versions', 'projet_jalons'].includes(n) ? fc.from(n) : tf.from(n)) } as unknown as ClientMissionCarte;
  let now = T0;
  const horloge = () => now;
  const devis = devisDeSelection(sel, { maintenant: T0, grille: o.grille ?? grilleM07() });
  const validation: ValidationMission = { missionId: CLE, selection: sel, totalJetons: devis.total_jetons, versionGrille: devis.version_grille, empreinteCatalogue: devis.empreinte_catalogue, adresse: ADRESSE };
  const port = new PortFacturationMemoire(50_000, horloge);
  const depot = new DepotMemoire();
  const point = nouveauPoint({ cleMission: CLE, adresse: ADRESSE, devis, maintenant: T0 });
  const m = { id: M, user_id: A, conversation_id: CONV, projet_id: null, point } as unknown as MissionDeFond;
  const cons = await construireMissionDeFond(m, { db, lire: o.lire, executer: () => Promise.resolve({ status: 'error', message: 'non appelé' }), horloge });
  const long = cons.longs?.M07;
  if (!long) throw new Error('exécutant long M07 absent');
  const commun = { port, depot, executeurs: rejeu(), longs: { M07: long }, prealables: { M07: prealableM07 }, horloge, budgetMs: 3_600_000 };
  await avancerTranche({ ...commun, point, lancement: { validation } });
  const job = t.moteur_jobs[0];
  job.statut = 'termine';
  job.resultat = JSON.parse(JSON.stringify(o.resultat));
  now = T0 + 120_000;
  const r = await avancerTranche({ ...commun, point: (await depot.lire())! });
  const res = r.point.modules.M07?.resultat ?? null;
  return {
    devis: { lignes: devis.lignes.map((l) => l.code), erreurs: devis.erreurs, indisponibles: devis.indisponibles },
    statut: r.rapport.statut,
    emission_m07: r.point.emissions.filter((e) => e.code === 'M07').map((e) => ({ partiel: e.partiel, blocs: e.blocs })),
    donnees_m07: res ? res.donnees ?? null : null,
    recapitulatif: blocsDeLIssue(r, port, CLE).blocs,
    bilan: r.rapport.bilan,
  };
}

const TRAVAUX: readonly TravailMoteurLu[] = [
  { id: 't-dossier', operation: 'dossier-projet', statut: 'termine', progression: 100, etape: null, erreur: null, resultat: null, params: {}, cree_le: '2026-12-09T14:00:00.000Z', maj_le: '2026-12-09T14:02:00.000Z' } as unknown as TravailMoteurLu,
  { id: 't-plan', operation: 'analyser-plan', statut: 'en_cours', progression: 40, etape: 'lecture', erreur: null, resultat: null, params: { pieces_jointes: ['u/20261209-140000-plan-rdc.pdf'] }, cree_le: '2026-12-09T14:00:00.000Z', maj_le: '2026-12-09T14:01:00.000Z' } as unknown as TravailMoteurLu,
];

/** Instantané complet. `suivi` : fabrique du bloc de contexte (crochet pour rejouer après le changement). */
export async function instantaneM07(o: { lire?: (k: string) => string | undefined; suivi?: (t: readonly TravailMoteurLu[]) => string } = {}): Promise<Record<string, unknown>> {
  const lire = o.lire ?? ((k: string) => ENV_M07[k]);
  return {
    m07_seul_fige: await chaineM07({ lire, resultat: MOTEUR_FIGE }),
    m07_seul_lots: await chaineM07({ lire, resultat: moteurAvecLotsSynthetiques() }),
    suivi_moteur: (o.suivi ?? blocSuiviMoteur)(TRAVAUX),
  };
}

export const CHEMIN_M07_ETEINT_AVANT = new URL('../__fixtures__/m07-filtrage-1/eteint-avant.json', import.meta.url);
