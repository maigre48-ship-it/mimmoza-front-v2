// MISSION-EXECUTANTS-1 — DOUBLES de test des exécutants M08 / M09 / M12 (aucun réseau, aucune base, aucun moteur).
//   · `resultatMoteurFictif` : ligne `moteur_jobs.resultat` d'un travail `dossier-projet` TERMINÉ. Les chiffres du
//     chiffrage et de la maquette sont la SORTIE RÉELLE FIGÉE d'Ascain (fixture mission-m07-1 : 2 048 570 € HT hors
//     aléas, 102 429 € d'aléas). Ce que ce journal n'a PAS conservé est un DOUBLE écrit d'après le contrat du Studio
//     (services/moteur/src/contrat.ts, `ResultatTravail.artefacts`, `DonneesPlans`, `DonneesIfc`) : la liste des fichiers
//     déposés, et un détail par lot FICTIF (3 lots dont la somme vaut le total réel) — données de test, jamais montrées
//     à un client.
//   · `grilleEssai` : grille 2026-12-c-m07 où M08, M09, M12a et M12b sont ouverts POUR LE TEST (prix inchangés). Cette
//     grille n'existe dans aucun chemin de production.
//   · `missionEssai` : mission exécutée par `executerMission` (règles de débit réelles, port en mémoire) ; M07 est livré
//     par le VRAI `finaliser` de dossierMoteur.ts sur le résultat fictif.
import { readFileSync } from 'node:fs';
import type { CodeModule, GrilleMission } from '../../billing/catalogue.ts';
import { grilleM07 } from '../../billing/grille-m07.ts';
import { devisDeSelection, type ValidationMission } from '../../mission-carte/configurateur.ts';
import { PortFacturationMemoire, executerMission, type ContexteExecution, type Executeur, type Executeurs, type ResultatModule } from '../../mission-carte/execution.ts';
import type { ClientMissionCarte } from '../../mission-carte/port-supabase.ts';
import type { PortMoteurServeur } from '../../moteur/fileMoteurServeur.ts';
import { executeurDossierProjet } from '../dossierMoteur.ts';
import { identiteDeMission } from '../identite.ts';

export const U = '00000000-0000-4000-8000-0000000000aa';
export const AUTRE = '00000000-0000-4000-8000-0000000000bb';
export const MISSION = '00000000-0000-4000-8000-00000000e001';
export const TRAVAIL = '11111111-2222-4333-8444-555555555555';
export const VERSION = '66666666-7777-4888-8999-aaaaaaaaaaaa';
export const PROJET = '3f0b1c2d-4e5f-4a6b-8c7d-9e0f1a2b3c08';
export const T0 = Date.UTC(2026, 11, 12, 10, 0, 0);
export const RE_CONFORME = /\bconformes?\b|\bconformité déclarée\b/i;
const FIGE = JSON.parse(readFileSync(new URL('../__fixtures__/mission-m07-1/moteur-ascain-parcours-moteur-1.json', import.meta.url), 'utf8')) as { donnees: Record<string, Record<string, unknown>> } & Record<string, unknown>;

export const PREFIXE = `${U}/${PROJET}/moteur/r2-${TRAVAIL.slice(0, 8)}`;
const sha = (c: string) => c.repeat(64);
type Art = { livrable: string; nature: string; seau: string; chemin: string; mime: string; octets: number; sha256: string; versionId: string | null };
export const art = (livrable: string, nature: string, nom: string, octets: number, c: string, o: Partial<Art> = {}): Art => ({ livrable, nature, seau: 'bim-livrables', chemin: `${PREFIXE}/${nom}`, mime: 'application/octet-stream', octets, sha256: sha(c), versionId: VERSION, ...o });
export const ARTEFACTS: readonly Art[] = [
  art('chiffrage', 'xlsx', 'dpgf.xlsx', 48_210, 'a'),
  art('ifc', 'ifc', 'maquette.ifc', 1_254_300, 'b'),
  art('plans', 'pdf', 'planches.pdf', 812_400, 'c'),
  art('plans', 'dxf', 'plan-rdc.dxf', 96_000, 'd'),
  art('plans', 'dxf', 'plan-r1.dxf', 94_500, 'e'),
];
/** Détail par lot FICTIF (double de test) : somme = total réel figé (2 048 570). */
export const LOTS_FICTIFS = [
  { lot: '02', libelle: 'Gros œuvre', montantHT: 1_000_000 },
  { lot: '03', libelle: 'Charpente, couverture', montantHT: 548_570 },
  { lot: '09', libelle: 'Plâtrerie, cloisons', montantHT: 500_000 },
];

export interface OptionsResultat { artefacts?: readonly Art[]; parLot?: readonly { lot: string; libelle: string; montantHT: number }[] | null; ifc?: Record<string, unknown>; plans?: Record<string, unknown> }
export function resultatMoteurFictif(o: OptionsResultat = {}): Record<string, unknown> {
  const d = FIGE.donnees;
  return {
    statut: 'applique', message: FIGE.message, versionSourceId: VERSION, versionProduite: { id: VERSION, n: 2, empreinte: 'x' },
    artefacts: o.artefacts ?? ARTEFACTS,
    donnees: {
      ...d,
      chiffrage: { ...d.chiffrage, ...(o.parLot === null ? {} : { parLot: o.parLot ?? LOTS_FICTIFS }), nonChiffres: ['Fondations spéciales (étude de sol absente)'], precision: '±10 %' },
      ifc: { nomFichier: 'maquette.ifc', octets: 1_254_300, entites: 18_432, valide: true, controlesEnEchec: [], ...(o.ifc ?? {}) },
      plans: { planches: 3, fichiers: ['planches.pdf', 'plan-rdc.dxf', 'plan-r1.dxf'], png: 'indisponible-hors-navigateur', avertissements: ['Cotations intérieures non tracées'], ...(o.plans ?? {}) },
    },
    blocs: null, avertissements: [], dureeMs: 1000,
  };
}

export const ALLUME: Record<string, string> = {
  COPILOT_MISSION_M07: 'actif', COPILOT_MISSION_ASYNC: 'actif', COPILOT_MISSION_MOTEUR_DOSSIER: 'actif',
  COPILOT_MISSION_M08: 'actif', COPILOT_MISSION_M09: 'actif', COPILOT_MISSION_M12: 'actif',
};
export const env = (sans: readonly string[] = [], plus: Record<string, string> = {}) => (k: string): string | undefined => (sans.includes(k) ? undefined : ({ ...ALLUME, ...plus })[k]);

/** Grille d'ESSAI : 2026-12-c-m07 + M08, M09, M12a, M12b ouverts (prix, dépendances et packs inchangés). */
export function grilleEssai(): GrilleMission {
  const g = grilleM07();
  return { ...g, version: 'essai-mission-executants-1', modules: g.modules.map((m) => (['M08', 'M09', 'M12a', 'M12b'].includes(m.code) ? { ...m, statutOffre: 'disponible' as const } : m)) };
}

const fictif = (code: CodeModule, donnees: Record<string, unknown> = {}): Executeur => () => Promise.resolve({ blocs: [{ type: 'texte', markdown: `Double de test — ${code}` }], artefacts: [`double:${code}`], donnees } satisfies ResultatModule);

/** M07 livré par le VRAI `finaliser` de dossierMoteur.ts (aucune base : le second bilan est refusé faute de données réelles). */
export function m07ParLeVraiFinaliser(lire: (k: string) => string | undefined, resultat: Record<string, unknown>, userId = U): Executeur {
  const port: PortMoteurServeur = { demander: () => Promise.reject(new Error('non utilisé')), lire: () => Promise.resolve({ id: TRAVAIL, operation: 'dossier-projet', statut: 'termine', resultat }) };
  const identite = identiteDeMission({ id: MISSION, user_id: userId, conversation_id: null, projet_id: null, point: { cle_mission: 'mc-essai-executants' } as never });
  const ex = executeurDossierProjet({ db: {} as ClientMissionCarte, identite, lire, horloge: () => T0, port });
  return async (c: ContexteExecution) => { await ex.lire(TRAVAIL); return await ex.finaliser(resultat, c); };
}

export interface Essai { selection: CodeModule[]; lire: (k: string) => string | undefined; resultat?: Record<string, unknown>; executeurs: Executeurs; m07?: Executeur }
/** Mission complète en mémoire : devis de la grille d'essai, validation, réservation, exécution, clôture. */
export async function missionEssai(e: Essai) {
  const devis = devisDeSelection(e.selection, { maintenant: T0, grille: grilleEssai() });
  const validation: ValidationMission = { missionId: 'mc-essai-executants', selection: e.selection, totalJetons: devis.total_jetons, versionGrille: devis.version_grille, empreinteCatalogue: devis.empreinte_catalogue };
  const port = new PortFacturationMemoire(100_000, () => T0);
  const executeurs: Executeurs = {
    M01: fictif('M01', { idu: '64065000AP0350' }), M03: fictif('M03'), M06: fictif('M06'),
    M07: e.m07 ?? m07ParLeVraiFinaliser(e.lire, e.resultat ?? resultatMoteurFictif()),
    ...e.executeurs,
  };
  const rapport = await executerMission({ devis, validation, executeurs, port, maintenant: T0 });
  return { devis, port, rapport, blocsDe: (c: CodeModule) => rapport.emissions.filter((x) => x.code === c).flatMap((x) => x.blocs) };
}
