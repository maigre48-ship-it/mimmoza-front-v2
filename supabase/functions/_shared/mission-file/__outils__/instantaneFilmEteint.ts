// supabase/functions/_shared/mission-file/__outils__/instantaneFilmEteint.ts
// FILM-MISSION-1 — INSTANTANÉ « interrupteur éteint » (tests seulement ; aucune base, aucun réseau, aucun modèle).
// -----------------------------------------------------------------------------
// Écrit sur la base d1affe6c (parcours-integration-3) AVANT tout changement de FILM-MISSION-1, puis rejoué après :
// `__fixtures__/film-mission-1/eteint-avant.json` doit rester IDENTIQUE À L'OCTET PRÈS (COPILOT_MISSION_FILM éteint).
// Contenu (tout est sérialisé : rapports, points de reprise, opérations de facturation, sorties de l'outil) :
//   1. chaîne M07 complète en tâche de fond (moteur SIMULÉ, sortie figée de MISSION-M07-1) ;
//   2. M07 resté « en cours » sur le moteur pendant 30 jours (comportement d'avant : jamais arrêté) ;
//   3. M07 jamais pris 25 h (remboursé, 24 h codées) ;
//   4. outil `mission_carte` (devis M15, M07 + M15, M07, proposer) avec M07 ouvert ;
//   5. construction d'une mission de fond (clés des exécutants longs et des préalables).
// `envelopper` / `lire` : crochets pour rejouer après le changement (enveloppe du film ÉTEINTE) ; absents à la base.
import { readFileSync } from 'node:fs';
import type { CodeModule } from '../../billing/catalogue.ts';
import { grilleM07 } from '../../billing/grille-m07.ts';
import { devisDeSelection, type ValidationMission } from '../../mission-carte/configurateur.ts';
import { PortFacturationMemoire, type Executeurs, type ResultatModule } from '../../mission-carte/execution.ts';
import type { ClientMissionCarte } from '../../mission-carte/port-supabase.ts';
import type { Bloc } from '../../conversation/blocs.ts';
import type { SortiesMission } from '../../projet/pontMission.ts';
import { fauxClient, nouvelleBase } from '../../../projet-core-v1/tests/faux-client.ts';
import { clientFictif, type Tables } from './tablesFictives.ts';
import { identiteDeMission } from '../identite.ts';
import { executeurDossierProjet } from '../dossierMoteur.ts';
import { lirePoint, nouveauPoint, type PointMission } from '../point.ts';
import { avancerTranche, type DepotPoint } from '../tranche.ts';
import { prealableM07, avecMissionM07 } from '../../../copilot-chat/agent/mission-m07.ts';
import { executerOutilMissionCarte, type DependancesMissionCarte, type ModeReelMissionCarte } from '../../../copilot-chat/agent/mission-carte.ts';
import { construireMissionDeFond } from '../../../copilot-chat/agent/mission-fond.ts';
import type { MissionDeFond } from '../supabase.ts';

const ECLN: SortiesMission = JSON.parse(readFileSync(new URL('../../projet/__fixtures__/parcours-complet-1/mission-ascain-AP0350-repli-ecln.json', import.meta.url), 'utf8'));
const URBA = JSON.parse(readFileSync(new URL('../../urbanisme/fixtures/parcours-integration-2/synthese-ascain-AP0350.json', import.meta.url), 'utf8')) as { synthese: Record<string, unknown>; bloc: Record<string, unknown> };
const MOTEUR_FIGE = JSON.parse(readFileSync(new URL('../__fixtures__/mission-m07-1/moteur-ascain-parcours-moteur-1.json', import.meta.url), 'utf8')) as Record<string, unknown>;
const A = '00000000-0000-4000-8000-0000000000aa';
const M = '00000000-0000-4000-8000-00000000a007';
const CONV = '00000000-0000-4000-8000-00000000c007';
const PROJET = '3f0b1c2d-4e5f-4a6b-8c7d-9e0f1a2b3c07';
const CLE = 'mc-ascain-m07';
const ADRESSE = 'Parcelle 64065000AP0350, Ascain (essai PARCOURS-COMPLET-1)';
const T0 = Date.UTC(2026, 11, 9, 14, 0, 0);
const SEL: CodeModule[] = ['M01', 'M03', 'M04', 'M05', 'M06', 'M07', 'M13'];
const H = 3600_000;
/** Interrupteurs d'aujourd'hui (M07 et tâche de fond allumés) ; COPILOT_MISSION_FILM absent = éteint. */
export const ENV_ETEINT: Readonly<Record<string, string>> = {
  COPILOT_MISSION_M07: 'actif', COPILOT_MISSION_ASYNC: 'actif', COPILOT_MISSION_MOTEUR_DOSSIER: 'actif', PROJET_CORE_ACCEPTER_V2: '1',
  COPILOT_URBA_CHIFFRES: 'actif', COPILOT_MISSION_FOND_SECRET: 'x'.repeat(40),
};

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

function mission(lire: (k: string) => string | undefined) {
  const t: Tables = { agent_missions: [{ id: M, user_id: A, type: 'mission_carte', statut: 'en_cours', conversation_id: CONV, criteres: { cle_mission: CLE }, etat: {} }], moteur_jobs: [], agent_conceptions: [] };
  const base = nouvelleBase();
  const tf = clientFictif(t);
  const fc = fauxClient(base, A);
  const db = { rpc: tf.rpc, from: (n: string) => (['projects', 'projet_versions', 'projet_jalons'].includes(n) ? fc.from(n) : tf.from(n)) } as unknown as ClientMissionCarte;
  const identite = identiteDeMission({ id: M, user_id: A, conversation_id: CONV, projet_id: null, point: { cle_mission: CLE } as never });
  let now = T0;
  const horloge = () => now;
  const devis = devisDeSelection(SEL, { maintenant: T0, grille: grilleM07() });
  const validation: ValidationMission = { missionId: CLE, selection: SEL, totalJetons: devis.total_jetons, versionGrille: devis.version_grille, empreinteCatalogue: devis.empreinte_catalogue, adresse: ADRESSE };
  const port = new PortFacturationMemoire(5000, horloge);
  const depot = new DepotMemoire();
  const long = executeurDossierProjet({ db, identite, lire, horloge, nouvelUuid: () => PROJET });
  const commun = { port, depot, executeurs: rejeu(), longs: { M07: long }, prealables: { M07: prealableM07 }, horloge, budgetMs: 3_600_000 };
  const traces: unknown[] = [];
  const noter = (etiquette: string, r: { rapport: unknown; point: PointMission }) => traces.push({ etiquette, rapport: r.rapport, point: JSON.parse(JSON.stringify(r.point)) });
  return {
    t, port, traces,
    avancer: (n: number) => { now = n; },
    lancer: async () => noter('lancement', await avancerTranche({ ...commun, point: nouveauPoint({ cleMission: CLE, adresse: ADRESSE, devis, maintenant: T0 }), lancement: { validation } })),
    reprendre: async (etiquette: string) => noter(etiquette, await avancerTranche({ ...commun, point: (await depot.lire())! })),
    fin: () => ({ traces, operations: port.operations, moteur_jobs: t.moteur_jobs }),
  };
}

function depsOutil(): DependancesMissionCarte {
  let n = 0;
  const reel: ModeReelMissionCarte = {
    userId: 'u-eteint-0000', lireSolde: () => Promise.resolve(50_000), creerPort: () => new PortFacturationMemoire(50_000, () => T0),
    executeurs: () => ({}), impossibles: [], prealables: () => ({}),
    fond: {
      lancer: () => Promise.resolve({ rapport: { statut: 'refusee', raison: 'arrêt après le devis', emissions: [], bilan: null, journal: [] }, point: null as never, etats: [], blocs: [] }),
      reprendre: () => Promise.resolve(null),
    },
  };
  return { maintenant: () => T0, nouvelId: () => `mc-eteint-${++n}`, reel };
}

/** Instantané complet (objet JSON) ; `envelopper` = enveloppes ajoutées après la base (éteintes), `lire` = environnement. */
export async function instantaneEteint(o: {
  readonly envelopper?: (d: DependancesMissionCarte, lire: (k: string) => string | undefined) => DependancesMissionCarte;
  readonly lire?: (k: string) => string | undefined;
} = {}): Promise<Record<string, unknown>> {
  const lire = o.lire ?? ((k: string) => ENV_ETEINT[k]);
  const out: Record<string, unknown> = {};

  // 1. Chaîne M07 complète.
  const a = mission(lire);
  await a.lancer();
  a.avancer(T0 + 60_000); await a.reprendre('attente moteur');
  a.t.moteur_jobs[0].statut = 'termine'; a.t.moteur_jobs[0].resultat = JSON.parse(JSON.stringify(MOTEUR_FIGE));
  a.avancer(T0 + 120_000); await a.reprendre('moteur fini');
  out.chaine_m07 = a.fin();

  // 2. M07 « en cours » pendant 30 jours (pas de plafond aujourd'hui).
  const b = mission(lire);
  await b.lancer();
  Object.assign(b.t.moteur_jobs[0], { statut: 'en_cours', progression: 40, etape: 'maquette', maj_le: new Date(T0 + 60_000).toISOString() });
  for (const [i, d] of [[1, H], [2, 2 * 24 * H], [3, 8 * 24 * H], [4, 30 * 24 * H]] as const) { b.avancer(T0 + d); await b.reprendre(`en cours ${i}`); }
  out.m07_en_cours_30_jours = b.fin();

  // 3. M07 jamais pris pendant 25 h.
  const c = mission(lire);
  await c.lancer();
  c.avancer(T0 + 25 * H); await c.reprendre('25 h sans prise');
  out.m07_jamais_pris = c.fin();

  // 4. Outil mission_carte (mode réel, M07 ouvert).
  const env = (d: DependancesMissionCarte) => { const m07 = avecMissionM07(d, lire); return o.envelopper ? o.envelopper(m07, lire) : m07; };
  const outil: Record<string, unknown> = {};
  for (const [nom, input] of [
    ['devis M15', { operation: 'devis', modules: ['M15'] }],
    ['devis M07 + M15', { operation: 'devis', modules: ['M07', 'M15'] }],
    ['devis M07', { operation: 'devis', modules: ['M07'] }],
    ['devis pack visuels', { operation: 'devis', modules: ['M07', 'M14', 'M15', 'M16', 'M18'] }],
    ['proposer', { operation: 'proposer', adresse: ADRESSE }],
  ] as const) outil[nom] = await executerOutilMissionCarte(input as Record<string, unknown>, {}, env(depsOutil()));
  out.outil_mission_carte = outil;

  // 5. Construction d'une mission de fond (route planifiée).
  const t: Tables = { agent_missions: [{ id: M, user_id: A, type: 'mission_carte', statut: 'en_cours', conversation_id: CONV, criteres: { cle_mission: CLE }, etat: {} }] };
  const db = clientFictif(t) as unknown as ClientMissionCarte;
  const m = { id: M, user_id: A, conversation_id: CONV, projet_id: null, point: { cle_mission: CLE, adresse: ADRESSE } } as unknown as MissionDeFond;
  const cons = await construireMissionDeFond(m, { db, lire, executer: () => Promise.resolve({ status: 'error', message: 'non appelé' }), horloge: () => T0 });
  out.construction_fond = { executeurs: Object.keys(cons.executeurs).sort(), longs: Object.keys(cons.longs ?? {}).sort(), prealables: Object.keys(cons.prealables ?? {}).sort() };
  return out;
}

export const CHEMIN_ETEINT_AVANT = new URL('../__fixtures__/film-mission-1/eteint-avant.json', import.meta.url);
