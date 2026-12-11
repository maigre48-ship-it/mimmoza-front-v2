// scripts/parcours/banc.ts — PARCOURS-BANC-1 (lot PC-L de PARCOURS-COMPLET-1)
// =============================================================================
// PARCOURS-BANC-2 : le banc mesure la mission avec les MÊMES options que la production (accès cadastre par réponses API
// Carto ENREGISTRÉES, repli ECLN selon l'interrupteur) et dans un second mode « interrupteurs allumés »
// (COPILOT_MISSION_REPLI_ECLN, COPILOT_MISSION_ASYNC si la branche les porte) ; il DÉTECTE ce que la branche mesurée sait
// faire (exports présents) et le dit ; il rejoue les réponses de l'utilisateur SIMULÉES pour le banc
// (tests/parcours/fixtures/modele/reponses-utilisateur.json : hauteur « R+3 » pour Lyon 3e ; jamais de prix).
//
// Banc « Parcours complet » : rejoue la MISSION À LA CARTE avec ses VRAIS exécutants (executeursReels, prealablesReels,
// executerMission, devis de la grille active, port de facturation en mémoire) sur des parcelles réelles, note chaque
// étape (réussi / question / échec / hors mission / PC d'Albé requis / non rejouable) et CALCULE le score « Parcours
// complet » sur 100 (grille de 13 blocs : scripts/parcours/banc-grille.ts).
//
// Aucun réseau, aucun modèle, aucune base, aucune dépense :
//   · données figées dans tests/parcours/fixtures/ (sources et dates dans chaque fichier) ;
//   · DVF : le VRAI moteur dvf-comparables-v1 (getDvfComparables) sur les fichiers geo-dvf figés (fetch remplacé par
//     definirFetchPourTests) ; mise en forme du chat recopiée de summarizeDvfDedicated (copilot-chat/index.ts) ;
//   · urbanisme : synthèse figée (rejeu hors ligne de la collecte réelle), ou rejouée par la branche (--urba-rejeu) ;
//   · Géorisques : réponses brutes figées, mises en forme par le banc (comme l'essai PARCOURS-COMPLET-1) ;
//   · cadastre (API Carto) : réponses enregistrées (fixtures/cadastre-api/reponses.json), servies par URL ;
//   · décisions du modèle : SIMULÉES (tests/parcours/fixtures/modele/decisions.json) ; réponses de l'utilisateur :
//     SIMULÉES pour le banc et listées (modele/reponses-utilisateur.json) ; hors de cette liste, une question reste une
//     question (jamais de prix simulé).
//
// Usage (racine du dépôt, Node 22) :
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs \
//        --import ./scripts/crochets-tests.mjs scripts/parcours/banc.ts [--sortie <fichier.json>] [--urba-rejeu <dossier>] [--json]
//        [--mode production|allumes]   (par défaut : les deux modes)
//        [--jeu reference|elargi]        (PARCOURS-BANC-4 ; par défaut : reference = fixtures/parcelles.json)
//        [--grille v6|v5|v4]             (PARCOURS-BANC-7 ; par défaut : v6, GRILLE v6 À VALIDER PAR ALBÉ (D-B6-1) ; v5 validée par
//                                         Albé le 11/12 (D-B5-1) ; v4 = grille parcours-banc-3)
//
// PARCOURS-BANC-4 : second jeu de parcelles « élargi » (fixtures/parcelles-elargies.json : Paris 11e, Marseille 4e,
// Ladapeyre au RNU, Riguepeu en carte communale, Saint-Pierre-des-Corps en zone inondable, Castelnau-le-Lez), noté À PART
// (le jeu de référence et ses planchers ne changent pas) et PAR PARCELLE (scoresParCas). Une parcelle sans fichiers
// geo-dvf figés (`dvf: false`) rend M05 NON REJOUABLE (jamais de marché inventé).
//
// PARCOURS-BANC-5 (décisions d'Albé du 10/12, D-M07-4 et D-M06-5) : adaptation M07 versionnée (grille 2026-12-c + VRAI
// exécutant + moteur SIMULÉ, mode « interrupteurs allumés ») ; une étape sans donnée pour la rejouer est « non rejouable »
// (plus « PC d'Albé requis »). Question de M06 sans règle chiffrée (MISSION-M06-1) allumée en « interrupteurs allumés » ;
// réponses SIMULÉES « je ne sais pas » et, pour Castelnau seulement, « R+2, emprise 40 % » (modele/reponses-utilisateur.json).
//
// PARCOURS-BANC-6 (décisions d'Albé du 11/12, D-BSP-2) : en « interrupteurs allumés », M07 est rejoué dans l'ORDRE RÉEL de la
// tâche de fond (tranche.ts, executeurDeFile) : tranche 1, M07 DÉPOSE son travail (TravailEnFile, module « à suivre ») et
// les autres modules continuent (M13 livré) ; tranche suivante (reprendreMission), M07 relit le travail fini (moteur SIMULÉ)
// et FINALISE, M13 déjà livré. COPILOT_SECOND_BILAN_PRIX_M13 est allumé pour l'exécutant de M07 (si la branche le porte).
// COPILOT_URBA_RNU est allumé (si la branche porte rnu.ts) : le banc joint à la synthèse figée d'une commune au RNU ou en
// carte communale le bloc `rnu` que construireSynthese joint quand l'interrupteur est allumé (même fonction syntheseRnu de
// la branche), avec le secteur de carte communale COLLECTÉ le 02/12/2026 (fixtures/urbanisme-rnu/secteurs-cc.json) si la
// branche lit cette couche (secteurCc.ts, URBA-SUITE-1). COPILOT_VARIANTES_PROGRAMME et COPILOT_URBA_RUPTURES : NON
// exercés (voir INTERRUPTEURS_NON_EXERCES). Production actuelle : inchangée.
// =============================================================================

import './banc-horloge.ts';
import { INSTANT_BANC } from './banc-horloge.ts';
import { existsSync, readFileSync, writeFileSync, statSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { calculerDevisMission } from '../../supabase/functions/_shared/billing/mission.ts';
import { VERSION_GRILLE, MODULES_MISSION, type CodeModule } from '../../supabase/functions/_shared/billing/catalogue.ts';
import { messageValidation } from '../../supabase/functions/_shared/mission-carte/configurateur.ts';
import * as execution from '../../supabase/functions/_shared/mission-carte/execution.ts';
import { PortFacturationMemoire, executerMission, type RapportExecution, type ResultatModule, type Executeurs } from '../../supabase/functions/_shared/mission-carte/execution.ts';
import { blocsDuRapport } from '../../supabase/functions/_shared/mission-carte/recapitulatif.ts';
import { blocContraintes } from '../../supabase/functions/_shared/urbanisme/bloc.ts';
import { etudePourChat } from '../../supabase/functions/_shared/marche/blocEtudeMarche.ts';
import * as outilMission from '../../supabase/functions/copilot-chat/agent/mission-carte.ts';
import * as reels from '../../supabase/functions/copilot-chat/agent/mission-carte-reels.ts';
import { projetMissionDuRapport } from '../../supabase/functions/copilot-chat/agent/mission-carte-documents.ts';
import { getDvfComparables, definirFetchPourTests } from '../../supabase/functions/dvf-comparables-v1/handler.ts';
import { donneesProjetDepuisConversation, type MessageProjet } from '../../src/spaces/copilot/rendu/export/donneesProjet.ts';
import { dossierBanqueDepuisProjet } from '../../src/spaces/copilot/rendu/export/dossierBanque.ts';
import { textesDuDocument } from '../../src/spaces/copilot/rendu/export/documentExport.ts';
import { calculerScore, tableauScore, LIBELLE_NOTE, MODULES_PARCOURS, GRILLE_PAR_DEFAUT, NOM_GRILLE, VERSIONS_GRILLE, type Constats, type Etape, type MissionRejouee, type NoteEtape, type Score, type VersionGrille } from './banc-grille.ts';

// ── PARCOURS-BANC-5 (décision D-M07-4 d'Albé) : adaptation M07 reprise de MISSION-M07-1-banc-copie.patch, VERSIONNÉE ──
// En mode « interrupteurs allumés », si la branche mesurée porte la grille candidate 2026-12-c (grille-m07.ts,
// interrupteur COPILOT_MISSION_M07), le banc chiffre la mission dans CETTE grille (M07 ouvert) et rejoue M07 avec le VRAI
// exécutant long (dossierMoteur.ts : pont → version sans bâtiment → dépôt dans la file) sur un faux client, et un MOTEUR
// SIMULÉ qui rend la SORTIE RÉELLE FIGÉE de PARCOURS-MOTEUR-1 — pour Ascain AP0350 SEULEMENT (seule parcelle dont une sortie
// du moteur existe). Autres parcelles : « NON REJOUABLE » (aucune sortie du moteur figée ; jamais inventée) : l'étape est
// notée « non rejouable » (exclue du dénominateur), plus « PC d'Albé requis » (D-M07-4). Production actuelle : inchangé
// (interrupteur COPILOT_MISSION_M07 éteint par défaut). Branche sans grille-m07.ts : inchangé.
const CHEMIN_GRILLE_M07 = 'supabase/functions/_shared/billing/grille-m07.ts';
const M07_FIGE = 'supabase/functions/_shared/mission-file/__fixtures__/mission-m07-1/moteur-ascain-parcours-moteur-1.json';
const CAS_M07_FIGE = 'ascain-AP0350';
type ModuleCat = (typeof MODULES_MISSION)[number];
interface OutilsM07 { modules: readonly ModuleCat[]; catalogue: { modules: readonly ModuleCat[]; packs: unknown; version: string }; version: string; executeur: (cas: string, fond: boolean) => NonNullable<Executeurs[CodeModule]>; prealable: unknown; secondBilanPrixM13: boolean }
let outilsM07: OutilsM07 | null | undefined;
async function chargerM07(racine = RACINE): Promise<OutilsM07 | null> {
  if (outilsM07 !== undefined) return outilsM07;
  if (!existsSync(join(racine, CHEMIN_GRILLE_M07)) || !existsSync(join(racine, M07_FIGE))) return (outilsM07 = null);
  const imp = (rel: string) => import(pathToFileURL(join(racine, rel)).href) as Promise<Obj>;
  const g = await imp(CHEMIN_GRILLE_M07);
  const dm = await imp('supabase/functions/_shared/mission-file/dossierMoteur.ts');
  const id = await imp('supabase/functions/_shared/mission-file/identite.ts');
  const tf = await imp('supabase/functions/_shared/mission-file/__outils__/tablesFictives.ts');
  const fc = await imp('supabase/functions/projet-core-v1/tests/faux-client.ts');
  const m7 = await imp('supabase/functions/copilot-chat/agent/mission-m07.ts');
  const grille = (g.grilleM07 as () => { modules: readonly ModuleCat[]; packs: unknown; version: string })();
  const fige = lireJson(join(racine, M07_FIGE));
  // PARCOURS-BANC-6 (D-BSP-2) : COPILOT_SECOND_BILAN_PRIX_M13 allumé (BILAN-SECOND-PRIX-1 ; sans effet sur une branche qui ne le lit pas).
  const secondBilanPrixM13 = typeof dm.secondBilanPrixM13Actif === 'function';
  const lireEnv = (k: string) => ({ COPILOT_MISSION_M07: 'actif', COPILOT_MISSION_ASYNC: 'actif', COPILOT_MISSION_MOTEUR_DOSSIER: 'actif', PROJET_CORE_ACCEPTER_V2: '1', COPILOT_SECOND_BILAN_PRIX_M13: 'actif' } as Record<string, string>)[k] ?? process.env[k];
  // PARCOURS-BANC-6 (D-BSP-2) : un exécutant PAR MISSION, en deux temps comme executeurDeFile (tranche.ts) quand la mission
  // est de fond : 1er appel = dépôt du travail (TravailEnFile → module « à suivre », les autres modules continuent) ;
  // appel suivant (tranche suivante) = relecture du travail fini puis finalisation, avec les modules livrés entre-temps
  // (M13). Sans mission de fond : dépôt et finalisation d'un trait, comme avant.
  type TravailM07 = { ex: { lire: (t: string) => Promise<{ resultat?: Obj | null } | null>; finaliser: (r: Obj, c: unknown) => Promise<ResultatModule> }; travailId: string };
  const executeur = (cas: string, fond: boolean): NonNullable<Executeurs[CodeModule]> => {
   let travail: TravailM07 | null = null;
   return async (ctx) => {
    if (cas !== CAS_M07_FIGE) throw new execution.PanneModule(`${NON_REJOUABLE} : aucune sortie réelle figée du service moteur pour cette parcelle (seule Ascain AP0350, PARCOURS-MOTEUR-1)`);
    if (travail) { // tranche suivante : le travail déposé est fini (moteur SIMULÉ) → finalisation
      const etat = await travail.ex.lire(travail.travailId);
      return await travail.ex.finaliser(etat?.resultat ?? {}, ctx);
    }
    const A = '00000000-0000-4000-8000-0000000000aa', M = '00000000-0000-4000-8000-00000000b007';
    const t = { agent_missions: [{ id: M, user_id: A, type: 'mission_carte', statut: 'en_cours', conversation_id: null, criteres: { cle_mission: 'banc-m07' }, etat: {} }], moteur_jobs: [] as Obj[], agent_conceptions: [] };
    const cf = (tf.clientFictif as (x: unknown) => { rpc: unknown; from: (n: string) => unknown })(t);
    const f = (fc.fauxClient as (b: unknown, u: string) => { from: (n: string) => unknown })((fc.nouvelleBase as () => unknown)(), A);
    const db = { rpc: cf.rpc, from: (n: string) => (['projects', 'projet_versions', 'projet_jalons'].includes(n) ? f.from(n) : cf.from(n)) };
    const identite = (id.identiteDeMission as (x: unknown) => unknown)({ id: M, user_id: A, conversation_id: null, projet_id: null, point: { cle_mission: 'banc-m07' } });
    const ex = (dm.executeurDossierProjet as (x: unknown) => { enfiler: (c: unknown, k: string) => Promise<{ travailId: string }>; lire: (t: string) => Promise<{ resultat?: Obj | null } | null>; finaliser: (r: Obj, c: unknown) => Promise<ResultatModule> })(
      { db, identite, lire: lireEnv, horloge: () => INSTANT_BANC, nouvelUuid: () => '3f0b1c2d-4e5f-4a6b-8c7d-9e0f1a2b3c99' });
    const { travailId } = await ex.enfiler(ctx, 'mission:banc-m07:M07');
    const job = t.moteur_jobs[0];
    job.statut = 'termine'; // MOTEUR SIMULÉ : sortie réelle figée de PARCOURS-MOTEUR-1
    job.resultat = structuredClone(fige);
    travail = { ex, travailId };
    const TEF = (execution as Obj).TravailEnFile as (new (a: unknown) => Error) | undefined;
    if (fond && TEF) throw new TEF({ code: 'M07', etat: 'en_file', libelle: 'travail déposé dans la file du service moteur (BANC : moteur SIMULÉ, finalisé à la tranche suivante)', travailId });
    const etat = await ex.lire(travailId);
    return await ex.finaliser(etat?.resultat ?? {}, ctx);
   };
  };
  return (outilsM07 = { modules: grille.modules, catalogue: { modules: grille.modules, packs: grille.packs, version: grille.version }, version: grille.version, executeur, prealable: m7.prealableM07, secondBilanPrixM13 });
}

// ── PARCOURS-BANC-6 : COPILOT_URBA_RNU exercé en « interrupteurs allumés » ─────────────────────────────────────
// En production, plu-reglement-v1 appelle construireSynthese avec `urbaRnu` (interrupteur allumé) : pour une commune au
// RNU ou en carte communale, la synthèse reçoit le bloc `rnu` = syntheseRnu({ regime, idu, commune, date_consultation,
// secteurs_cc, interrogation_secteur }) (synthese.ts). Les synthèses du banc sont FIGÉES (interrupteur éteint) : le banc
// joint ce bloc avec la fonction syntheseRnu DE LA BRANCHE et les mêmes entrées, lues dans la synthèse figée. Secteur de
// carte communale : seulement si la branche lit la couche (secteurCc.ts : commune pas au RNU, zone-urba vide), depuis la
// collecte RÉELLE du 02/12/2026 (fixtures/urbanisme-rnu/secteurs-cc.json, interrogée au point) ; sinon « non lu » (null).
const CHEMIN_RNU = 'supabase/functions/_shared/urbanisme/rnu.ts';
const CHEMIN_SECTEUR_CC = 'supabase/functions/_shared/urbanisme/secteurCc.ts';
export interface OutilsRnu { readonly joindre: (s: Record<string, unknown>) => Record<string, unknown>; readonly secteurCc: boolean }
let outilsRnu: OutilsRnu | null | undefined;
export async function chargerRnu(racine = RACINE): Promise<OutilsRnu | null> {
  if (outilsRnu !== undefined) return outilsRnu;
  if (!existsSync(join(racine, CHEMIN_RNU))) return (outilsRnu = null);
  const r = await import(pathToFileURL(join(racine, CHEMIN_RNU)).href) as Obj;
  if (typeof r.syntheseRnu !== 'function') return (outilsRnu = null);
  const secteurCc = existsSync(join(racine, CHEMIN_SECTEUR_CC));
  const collecte = obj(lireJson(join(FIXTURES, 'urbanisme-rnu', 'secteurs-cc.json')).parcelles);
  const txt = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);
  const joindre = (s: Obj): Obj => {
    const regime = s.regime;
    if ((regime !== 'rnu' && regime !== 'carte_communale') || s.rnu) return s;
    const idu = txt(obj(s.parcelle).idu);
    const c = secteurCc && regime === 'carte_communale' && idu && collecte[idu] ? obj(collecte[idu]) : null;
    const secteurs = c && Array.isArray(c.secteurs) ? c.secteurs : null;
    const rnu = (r.syntheseRnu as (e: Obj) => Obj | null)({ regime, idu, commune: txt(obj(s.parcelle).commune), date_consultation: txt(s.date_consultation),
      secteurs_cc: secteurs, interrogation_secteur: secteurs ? (c!.interrogation === 'parcelle' ? 'parcelle' : 'point') : null });
    return rnu ? { ...s, rnu } : s;
  };
  return (outilsRnu = { joindre, secteurCc });
}

/** PARCOURS-BANC-6 : interrupteurs que le banc N'EXERCE PAS, et pourquoi (dit dans la sortie et le journal). */
export const INTERRUPTEURS_NON_EXERCES: Readonly<Record<string, string>> = {
  COPILOT_VARIANTES_PROGRAMME: 'outil du chat comparer_trois_programmes (orchestrateur copilot-chat/index.ts), jamais appelé par la mission à la carte que rejoue le banc ; mesuré par le banc de fiabilité (FAISA-VARIANTES-1)',
  COPILOT_URBA_RUPTURES: 'lu par plu-reglement-v1 AVANT la synthèse (bâtiments BD TOPO, informations surfaciques, retraits ambigus) : il faut rejouer construireSynthese sur la collecte brute, absente des fixtures du banc (synthèses figées, interrupteur éteint)',
};

type Obj = Record<string, unknown>;
type SortieOutilChat = reels.SortieOutilChat;
type AppelerOutil = reels.AppelerOutil;

const ICI = dirname(fileURLToPath(import.meta.url));
export const RACINE = resolve(ICI, '..', '..');
export const FIXTURES = join(RACINE, 'tests', 'parcours', 'fixtures');
/** Marque des sorties d'outil que le banc ne sait pas rejouer (aucune donnée réelle collectée). */
export const NON_REJOUABLE = 'NON REJOUABLE HORS LIGNE';

export interface CasBanc {
  cle: string; idu: string; insee: string; commune: string; code_postal: string; section: string; numero: string;
  contenance_m2: number | null; point: { lat: number; lon: number };
  adresse_reelle: string | null; adresse_rejeu: string | null; urbanisme: boolean; georisques: boolean; sources: Record<string, string>;
  /** PARCOURS-BANC-4 : fichiers geo-dvf figés pour la commune (absent = oui, comme le jeu de référence). */
  dvf?: boolean;
}

/** PARCOURS-BANC-4 : jeux de parcelles. `reference` : les 4 parcelles des planchers historiques ; `elargi` : 6 cas variés. */
export type JeuBanc = 'reference' | 'elargi';
export const FICHIER_JEU: Readonly<Record<JeuBanc, string>> = { reference: 'parcelles.json', elargi: 'parcelles-elargies.json' };

const lireJson = <T = Obj>(p: string): T => JSON.parse(readFileSync(p, 'utf8')) as T;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : {});
const nb = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const RE_IDU = /^(?:2[AB]\d{3}|\d{5})\d{3}[0-9A-Z]{2}\d{4}$/;

// ── DVF : vrai moteur, fichiers figés ─────────────────────────────────────────

let dvfBranche = false;
function brancherDvf(): void {
  if (dvfBranche) return;
  definirFetchPourTests((async (u: unknown) => {
    const url = String(u instanceof Request ? u.url : u);
    const m = /geo-dvf\/latest\/csv\/(\d{4})\/communes\/\d+\/(\w{5})\.csv$/.exec(url);
    const f = m ? join(FIXTURES, 'dvf', `${m[2]}-${m[1]}.csv.gz`) : null;
    if (f && existsSync(f)) return new Response(gunzipSync(readFileSync(f)).toString('utf8'), { status: 200 });
    // Millésime absent des fichiers figés (ou autre service : géocodeur, geo.api) : 404, comme un fichier inexistant.
    return new Response('absent du banc', { status: 404 });
  }) as typeof fetch);
  dvfBranche = true;
}

/** Recopie de summarizeDvfDedicated (copilot-chat/index.ts, non exporté) : même forme de sortie du chat. */
function sortieDvfDuChat(raw: unknown): SortieOutilChat {
  const root = obj(raw);
  const status = String(root.status ?? '');
  const summary = typeof root.summary === 'string' ? root.summary : null;
  const stats = obj(root.stats);
  const comps = Array.isArray(root.comps) ? root.comps as Obj[] : [];
  const pick = (o: Obj, k: string[]) => Object.fromEntries(k.filter((x) => x in o).map((x) => [x, o[x]]));
  if (status === 'ok' || status === 'no_data') {
    const etude = etudePourChat(root.etude);
    return {
      status: 'ok', source: 'dvf-comparables-v1 (BANC : moteur réel sur fichiers geo-dvf figés)',
      data: {
        summary, empty: status === 'no_data' || comps.length === 0,
        stats: root.stats ? pick(stats, ['transactions_count', 'price_median_eur_m2', 'price_mean_eur_m2', 'price_q1_eur_m2', 'price_q3_eur_m2', 'evolution_pct', 'surface_mean_m2']) : null,
        comparables: comps.slice(0, 10).map((c) => pick(c, ['date', 'price_m2', 'surface_m2', 'type_local', 'distance_m', 'commune', 'adresse'])),
        ...(etude ? { etude } : {}),
      },
    };
  }
  if (status === 'no_localization') return { status: 'not_found', message: summary ?? 'Localisation insuffisante pour interroger le DVF.' };
  return { status: 'error', message: summary ?? String(root.error ?? 'Erreur DVF.') };
}

// ── Outils du chat simulés (données réelles figées) ───────────────────────────

/** Sortie parcelle (forme de get_parcelle_depuis_adresse) ; `adresse` null pour une entrée par identifiant. */
function sortieParcelle(c: CasBanc, adresse: string | null, source: string): SortieOutilChat {
  return {
    status: 'ok', source,
    data: {
      adresse: adresse ? { libelle: adresse, precision: 'housenumber', score_confiance: null, code_insee: c.insee, commune: c.commune } : null,
      parcelle: { idu: c.idu, code_insee: c.insee, section: c.section, numero: c.numero, contenance_m2: c.contenance_m2 },
      a_utiliser_ensuite: { cadastral_ref: c.idu, lat: c.point.lat, lng: c.point.lon, code_insee: c.insee },
    },
  };
}

/** Outils qui prendraient un identifiant cadastral (noms du chat ; une branche « entrée par identifiant » peut les appeler). */
const OUTILS_PAR_IDENTIFIANT = new Set(['recuperer_parcelle', 'get_parcel_summary', 'get_parcelle', 'get_parcelle_par_identifiant', 'parcelle_par_identifiant']);

export interface Appel { readonly outil: string; readonly entree: string; readonly issue: string }

export function outilsSimules(c: CasBanc, entree: 'parcours' | 'identifiant', appels: Appel[], urbaRejeu: string | null, rnu: OutilsRnu | null = null): AppelerOutil {
  const noter = (outil: string, input: Obj, s: SortieOutilChat): SortieOutilChat => {
    appels.push({ outil, entree: JSON.stringify(input).slice(0, 160), issue: `${s.status}${s.message ? ` — ${String(s.message).slice(0, 160)}` : ''}` });
    return s;
  };
  return async (nom, input) => {
    if (nom === 'get_parcelle_depuis_adresse') {
      const a = String(input.adresse ?? input.address ?? input.query ?? '').trim();
      const seul = a.replace(/^parcelle\s+/i, '').replace(/\s+/g, '').toUpperCase();
      if (RE_IDU.test(seul)) {
        // OBSERVÉ (PARCOURS-COMPLET-1 § 4) : le géocodeur ne renvoie rien pour un identifiant cadastral.
        return noter(nom, input, { status: 'not_found', source: 'Base Adresse Nationale (BANC : comportement observé le 09/12/2026)', message: `Adresse introuvable : « ${a} ». Vérifie l'orthographe de la voie et la commune.` });
      }
      const attendue = entree === 'parcours' ? (c.adresse_reelle ?? c.adresse_rejeu) : null;
      if (attendue && a === attendue) {
        return noter(nom, input, sortieParcelle(c, a, c.adresse_reelle
          ? `BANC — adresse réelle (${c.sources.adresse ?? 'source du cas'}) résolue sur la parcelle ; contenance : ${c.sources.contenance}`
          : `BANC — SIMULÉ : adresse de rejeu résolue sur la parcelle (hypothèse de l'essai PARCOURS-COMPLET-1) ; contenance : ${c.sources.contenance}`));
      }
      return noter(nom, input, { status: 'error', source: 'banc', message: `${NON_REJOUABLE} : adresse inconnue du banc (« ${a} »).` });
    }
    if (OUTILS_PAR_IDENTIFIANT.has(nom)) {
      const idu = String(input.cadastral_ref ?? input.parcel_id ?? input.idu ?? input.parcelle ?? '').replace(/\s+/g, '').toUpperCase();
      if (idu === c.idu) return noter(nom, input, sortieParcelle(c, null, `BANC — parcelle par identifiant : ${c.sources.contenance}`));
      return noter(nom, input, { status: 'error', source: 'banc', message: `${NON_REJOUABLE} : parcelle ${idu || '(vide)'} inconnue du banc.` });
    }
    if (nom === 'synthese_urbanisme') {
      const ext = urbaRejeu ? join(urbaRejeu, c.idu, 'synthese.json') : null;
      const fx = join(FIXTURES, 'urbanisme', `${c.idu}.json`);
      const s0 = ext && existsSync(ext) ? obj(lireJson(ext).synthese) : c.urbanisme && existsSync(fx) ? obj(lireJson(fx).synthese) : null;
      const s = s0 && rnu ? rnu.joindre(s0) : s0; // PARCOURS-BANC-6 : COPILOT_URBA_RNU (« interrupteurs allumés »)
      if (!s) return noter(nom, input, { status: 'error', source: 'synthese_urbanisme', message: `${NON_REJOUABLE} : aucune collecte GPU / règlement / Géorisques de cette parcelle.` });
      return noter(nom, input, {
        status: 'ok', source: `BANC — synthèse ${ext && existsSync(ext) ? `rejouée par la branche (${ext})` : 'figée (rejeu hors ligne de la collecte réelle du 02/12/2026)'}${s !== s0 ? ' + bloc rnu de la branche (COPILOT_URBA_RNU, PARCOURS-BANC-6)' : ''}`,
        data: { ...s, summary: s.message_statut, bloc_affichage: blocContraintes(s as never) },
      });
    }
    if (nom === 'get_risks_georisques') {
      const fx = join(FIXTURES, 'georisques', `${c.idu}.json`);
      if (!c.georisques || !existsSync(fx)) return noter(nom, input, { status: 'error', source: 'risk-study', message: `${NON_REJOUABLE} : aucune réponse Géorisques collectée pour cette parcelle.` });
      const g = obj(lireJson(fx).reponses);
      const rep = (k: string) => obj(obj(g[k]).reponse);
      const sis = (rep('zonage_sismique').data as Obj[] | undefined)?.find((x) => x.code_insee === c.insee) ?? (rep('zonage_sismique').data as Obj[] | undefined)?.[0];
      const radon = (rep('radon').data as Obj[] | undefined)?.[0];
      const risques = ((obj((rep('gaspar_risques').data as Obj[] | undefined)?.[0]).risques_detail ?? []) as Obj[]).map((x) => String(x.libelle_risque_long));
      return noter(nom, input, {
        status: 'ok', source: 'BANC — réponses Géorisques collectées le 02/12/2026 (mise en forme par le banc, comme l’essai PARCOURS-COMPLET-1, pas par risk-study)',
        data: {
          point_origine: 'cadastre', categories: [],
          faits: { seisme: { zone: sis?.zone_sismicite ?? null }, radon: { classe_potentiel: radon?.classe_potentiel ?? null }, argiles: { exposition: rep('argiles').exposition ?? null }, risques_communaux_gaspar: { liste: risques.slice(0, 8).join(', ') || null } },
        },
      });
    }
    if (nom === 'get_dvf_comparables') {
      if (c.dvf === false) return noter(nom, input, { status: 'error', source: 'dvf-comparables-v1', message: `${NON_REJOUABLE} : aucun fichier geo-dvf figé pour la commune ${c.insee} (${c.sources.dvf ?? 'non collecté'}).` });
      brancherDvf();
      const rayon = nb(input.rayon_m);
      const lat = nb(input.lat), lon = nb(input.lng) ?? nb(input.lon);
      const raw = await getDvfComparables({
        lat, lon, commune_insee: typeof input.code_insee === 'string' ? input.code_insee : c.insee, parcel_id: typeof input.parcel_id === 'string' ? input.parcel_id : null,
        radius_km: rayon !== null ? rayon / 1000 : 2, horizon_months: nb(input.horizon_months) ?? 24,
      } as never);
      return noter(nom, input, sortieDvfDuChat(raw));
    }
    return noter(nom, input, { status: 'error', source: 'banc', message: `${NON_REJOUABLE} : outil « ${nom} » non simulé par le banc.` });
  };
}

// ── PARCOURS-BANC-2 : capacités de la branche mesurée, options de production, réponses simulées ─────────────────

export type ModeBanc = 'production' | 'allumes';
export const MODES: readonly ModeBanc[] = ['production', 'allumes'];
export const LIBELLE_MODE: Readonly<Record<ModeBanc, string>> = { production: 'production actuelle', allumes: 'interrupteurs allumés' };

/** Ce que la branche mesurée sait faire, lu dans SES fichiers et SES exports (rien n'est supposé). */
export interface Capacites {
  /** PARCOURS-MISSION-1 (PC-A) : M01 par référence cadastrale (option `chercherCadastre`, branchée en production par défaut). */
  readonly cadastre: boolean;
  /** PARCOURS-MISSION-1 (PC-B) : repli ECLN de M13 derrière COPILOT_MISSION_REPLI_ECLN (éteint par défaut). */
  readonly repliEcln: boolean;
  /** PARCOURS-ASYNC-1 : exécution de fond derrière COPILOT_MISSION_ASYNC (éteint par défaut). */
  readonly async: boolean;
  /** Lecture d'une réponse de l'utilisateur (valeurDuChamp) : permet de rejouer les réponses SIMULÉES pour le banc. */
  readonly reponses: boolean;
  /** MISSION-M06-1 (PARCOURS-BANC-5, D-M06-5) : M06 pose une question quand aucune règle chiffrée n'est lue
   *  (COPILOT_MISSION_M06_QUESTION, éteint par défaut ; option `m06Question` de executeursReels / prealablesReels). */
  readonly m06Question: boolean;
  /** PARCOURS-PONT-1 : pont mission → projet présent ; `pontRaccorde` : appelé par la mission. */
  readonly pont: boolean;
  readonly pontRaccorde: boolean;
  /** Phrases lisibles (« présent / absent », et pourquoi). */
  readonly constats: readonly string[];
  /** PARCOURS-BANC-6 : interrupteurs allumés par le banc en « interrupteurs allumés » (ou non exercés), en phrases. */
  readonly interrupteurs: readonly string[];
}

type FnValeurChamp = (champ: string, texte: string) => unknown;
let valeurDuChampBranche: FnValeurChamp | null = null;

const CHEMINS = {
  reels: 'supabase/functions/copilot-chat/agent/mission-carte-reels.ts',
  cadastre: 'supabase/functions/_shared/mission-carte/parcelle-cadastrale.ts',
  fond: 'supabase/functions/_shared/mission-file/fond.ts',
  saisie: 'supabase/functions/copilot-chat/agent/mission-carte-saisie.ts',
  pont: 'supabase/functions/_shared/projet/pontMission.ts',
  agent: 'supabase/functions/copilot-chat/agent',
} as const;

export async function detecterCapacites(racine = RACINE): Promise<Capacites> {
  const lire = (rel: string) => (existsSync(join(racine, rel)) ? readFileSync(join(racine, rel), 'utf8') : '');
  const srcReels = lire(CHEMINS.reels);
  const cadastre = existsSync(join(racine, CHEMINS.cadastre)) && /chercherCadastre/.test(srcReels);
  const repliEcln = typeof (reels as Obj).repliEclnActif === 'function';
  const m06Question = typeof (reels as Obj).m06QuestionActif === 'function' || /m06Question/.test(srcReels);
  const async = existsSync(join(racine, CHEMINS.fond)) && typeof (execution as Obj).TravailEnFile === 'function' && /COPILOT_MISSION_ASYNC/.test(lire(CHEMINS.fond));
  valeurDuChampBranche = null;
  if (existsSync(join(racine, CHEMINS.saisie))) {
    const m = await import(pathToFileURL(join(racine, CHEMINS.saisie)).href) as Obj;
    if (typeof m.valeurDuChamp === 'function') valeurDuChampBranche = m.valeurDuChamp as FnValeurChamp;
  }
  const pont = existsSync(join(racine, CHEMINS.pont));
  const dossierAgent = join(racine, CHEMINS.agent);
  const pontRaccorde = pont && existsSync(dossierAgent) && readdirSync(dossierAgent).filter((f) => /^mission-carte.*\.ts$/.test(f) && !f.endsWith('.test.ts'))
    .some((f) => /pontMission/.test(readFileSync(join(dossierAgent, f), 'utf8')));
  const c = (ok: boolean, oui: string, non: string) => (ok ? `présent — ${oui}` : `absent — ${non}`);
  // PARCOURS-BANC-6 (D-BSP-2) : interrupteurs de la seconde vague, dits à part (les 5 constats ci-dessous ne changent pas).
  const m07 = await chargerM07(racine);
  const rnu = await chargerRnu(racine);
  const interrupteurs = [
    `M07 dans l'ordre de la tâche de fond (D-BSP-2) : ${m07 ? (async ? 'oui — dépôt à la tranche 1, finalisation à la tranche suivante (M13 déjà livré)' : 'non — mission de fond absente : dépôt et finalisation d’un trait') : 'sans objet (grille 2026-12-c absente)'}`,
    `COPILOT_SECOND_BILAN_PRIX_M13 : ${m07?.secondBilanPrixM13 ? 'présent — allumé pour l’exécutant de M07 en « interrupteurs allumés »' : 'absent de la branche'}`,
    `COPILOT_URBA_RNU : ${rnu ? `présent — bloc rnu de la branche joint aux synthèses RNU / carte communale en « interrupteurs allumés »${rnu.secteurCc ? ' ; secteur de carte communale collecté le 02/12/2026 (lu par la branche : secteurCc.ts)' : ' ; secteur de carte communale non lu (secteurCc.ts absent de la branche)'}` : 'absent de la branche'}`,
    ...Object.entries(INTERRUPTEURS_NON_EXERCES).map(([k, v]) => `${k} : NON exercé par le banc — ${v}`),
  ];
  return {
    cadastre, repliEcln, async, reponses: valeurDuChampBranche !== null, m06Question, pont, pontRaccorde, interrupteurs,
    constats: [
      `Accès cadastre de la mission (chercherCadastre) : ${c(cadastre, 'branché en production par défaut : mesuré dans les deux modes (réponses API Carto enregistrées)', 'M01 passe par le géocodeur seul')}`,
      `Repli ECLN de M13 (COPILOT_MISSION_REPLI_ECLN) : ${c(repliEcln, 'éteint en « production actuelle », allumé en « interrupteurs allumés »', 'M13 demande le prix quand DVF ne donne pas de neuf')}`,
      `Mission de fond (COPILOT_MISSION_ASYNC) : ${c(async, 'option `fond` passée à executerMission en « interrupteurs allumés » ; sans effet tant que les modules moteur restent « bientôt » dans la grille', 'mission synchrone')}`,
      `Réponse de l'utilisateur (valeurDuChamp) : ${c(valeurDuChampBranche !== null, 'réponses SIMULÉES pour le banc rejouées (modele/reponses-utilisateur.json)', 'aucune réponse rejouée')} ; question de M06 sans règle chiffrée (COPILOT_MISSION_M06_QUESTION) : ${m06Question ? 'présente — éteinte en « production actuelle », allumée en « interrupteurs allumés »' : 'absente — M06 tombe en panne sans question'}`,
      `Pont mission → projet (pontMission.ts) : ${pont ? (pontRaccorde ? 'présent et raccordé à la mission' : 'présent mais NON raccordé à la mission (aucun effet mesurable)') : 'absent'}`,
    ],
  };
}

/** Réponses API Carto enregistrées, servies par URL (paramètres triés). Une URL absente : NON REJOUABLE (jamais inventée). */
const cleUrl = (url: string): string => {
  const u = new URL(url);
  const q = [...u.searchParams.entries()].sort(([a], [b]) => a.localeCompare(b));
  return `${u.origin}${u.pathname}?${q.map(([k, v]) => `${k}=${v}`).join('&')}`;
};
let cadastreEnregistre: Map<string, unknown> | null = null;
export function chercherCadastreEnregistre(appels: Appel[]): (url: string) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }> {
  if (!cadastreEnregistre) {
    const f = lireJson(join(FIXTURES, 'cadastre-api', 'reponses.json')) as { reponses: Record<string, { corps: unknown }> };
    cadastreEnregistre = new Map(Object.entries(f.reponses).map(([u, r]) => [cleUrl(u), r.corps]));
  }
  return async (url) => {
    const corps = cadastreEnregistre!.get(cleUrl(url));
    appels.push({ outil: 'api_carto_cadastre', entree: url.slice(0, 160), issue: corps !== undefined ? 'ok (réponse enregistrée)' : `${NON_REJOUABLE} : réponse non enregistrée` });
    if (corps === undefined) throw new Error(`${NON_REJOUABLE} : réponse API Carto non enregistrée (${url})`);
    return { ok: true, status: 200, json: async () => structuredClone(corps) };
  };
}

export interface ReponseSimulee { readonly cas: string; readonly champ: string; readonly texte: string; readonly statut: string }
const reponsesSimulees = (): ReponseSimulee[] => (lireJson(join(FIXTURES, 'modele', 'reponses-utilisateur.json')) as { reponses: ReponseSimulee[] }).reponses;

// ── Notation des étapes ──────────────────────────────────────────────────────

const executantDe = (code: string): string | null => (MODULES_MISSION.find((m) => m.code === code) as { executant?: string } | undefined)?.executant ?? null;
const dependancesObligatoires = (code: string): string[] =>
  ((MODULES_MISSION.find((m) => m.code === code)?.dependances ?? []) as readonly { code: string; sorte: string }[]).filter((d) => d.sorte === 'obligatoire').map((d) => d.code);

export function noterEtapes(r: RapportExecution, selection: readonly string[], surPc: readonly string[], modules: readonly ModuleCat[] = MODULES_MISSION, version = VERSION_GRILLE): Etape[] {
  const lignes = new Map((r.bilan?.lignes ?? []).map((l) => [String(l.code), l]));
  const notes = new Map<string, Etape>();
  for (const m of modules) {
    const code = String(m.code);
    const pc = surPc.includes(executantDe(code) ?? '');
    let e: Etape;
    if (m.statutOffre !== 'disponible') e = { code, note: 'hors_mission', raison: `module « ${m.statutOffre} » dans la grille ${version}` };
    else if (!selection.includes(code)) e = { code, note: 'echec', raison: 'module ouvert mais absent du devis' };
    else if (r.statut === 'refusee') e = { code, note: 'echec', raison: `mission refusée : ${r.raison ?? ''}` };
    else {
      const l = lignes.get(code);
      const statut = String(l?.statut ?? 'absent');
      const raison = l?.raison ?? null;
      let n: NoteEtape;
      if (statut === 'livre') n = pc ? 'pc_albe' : 'reussi';
      else if (statut === 'attente_utilisateur') n = 'question';
      // PARCOURS-BANC-5 (D-M07-4) : une donnée manque pour rejouer l'étape (ex. aucune sortie du moteur figée) → « non
      // rejouable », même si son exécutant tourne sur le PC d'Albé (avant : « PC d'Albé requis », compté comme atteint).
      else if (raison && raison.includes(NON_REJOUABLE)) n = 'non_rejouable';
      else if (['en_attente', 'en_cours'].includes(statut) && pc) n = 'pc_albe';
      else n = 'echec';
      e = { code, note: n, raison: statut === 'livre' ? null : `${statut}${raison ? ` — ${raison}` : ''}` };
    }
    notes.set(code, e);
  }
  // Un module retiré parce qu'un amont n'est pas rejouable n'est pas rejouable lui non plus (ordre du catalogue = amonts d'abord).
  for (const m of MODULES_MISSION) {
    const code = String(m.code);
    const e = notes.get(code)!;
    if (e.note !== 'echec') continue;
    const amontNr = dependancesObligatoires(code).find((d) => notes.get(d)?.note === 'non_rejouable');
    if (amontNr) notes.set(code, { code, note: 'non_rejouable', raison: `${e.raison ?? ''} (amont ${amontNr} non rejouable)` });
  }
  return MODULES_MISSION.map((m) => notes.get(String(m.code))!);
}

// ── Mission rejouée ──────────────────────────────────────────────────────────

export interface DetailMission extends MissionRejouee {
  readonly mode: ModeBanc;
  readonly adresseValidee: string;
  readonly journal: readonly string[];
  readonly appels: readonly Appel[];
  readonly dureeMs: number;
  readonly question: string | null;
  /** PARCOURS-BANC-2 : réponse SIMULÉE rejouée (la mission attendait ce champ) ; null sinon. */
  readonly reponseSimulee: { readonly champ: string; readonly texte: string; readonly question: string; readonly statutAvant: string } | null;
}

/** Options de la mission selon le mode (les mêmes que dependancesReelles en production, interrupteurs éteints par défaut). */
export interface OptionsMode { readonly chercherCadastre: boolean; readonly repliEcln: boolean; readonly fond: boolean; readonly m06Question: boolean }
export function optionsDuMode(mode: ModeBanc, k: Capacites): OptionsMode {
  return {
    chercherCadastre: k.cadastre, // branché par défaut en production (dependancesReelles : chercherReseau)
    repliEcln: k.repliEcln && mode === 'allumes', // COPILOT_MISSION_REPLI_ECLN éteint par défaut
    fond: k.async && mode === 'allumes', // COPILOT_MISSION_ASYNC éteint par défaut
    m06Question: k.m06Question && mode === 'allumes', // COPILOT_MISSION_M06_QUESTION éteint par défaut (PARCOURS-BANC-5)
  };
}

async function rejouer(c: CasBanc, entree: 'parcours' | 'identifiant', surPc: readonly string[], urbaRejeu: string | null, mode: ModeBanc, k: Capacites): Promise<DetailMission> {
  const o = optionsDuMode(mode, k);
  const m07 = mode === 'allumes' ? await chargerM07() : null; // PARCOURS-BANC-5 (D-M07-4)
  const modulesGrille = m07 ? m07.modules : MODULES_MISSION;
  const selection = modulesGrille.filter((m) => m.statutOffre === 'disponible').map((m) => m.code) as CodeModule[];
  const devis = calculerDevisMission(selection.map((code) => ({ code })), { maintenant: INSTANT_BANC, ...(m07 ? { catalogue: m07.catalogue as never } : {}) });
  const adresse = entree === 'parcours' ? (c.adresse_reelle ?? c.adresse_rejeu ?? c.idu) : c.idu;
  const missionId = `banc-${c.cle}-${entree}`;
  const validation = outilMission.actionMissionDuMessage(messageValidation({
    missionId, selection: devis.lignes.map((l) => l.code), totalJetons: devis.total_jetons, versionGrille: devis.version_grille, empreinteCatalogue: devis.empreinte_catalogue, adresse,
  }));
  const appels: Appel[] = [];
  const rnu = mode === 'allumes' ? await chargerRnu() : null; // PARCOURS-BANC-6 : COPILOT_URBA_RNU
  const appeler = outilsSimules(c, entree, appels, urbaRejeu, rnu);
  const port = new PortFacturationMemoire(5000, () => INSTANT_BANC);
  const t0 = performance.now();
  const prealables0 = typeof (reels as Obj).prealablesReels === 'function'
    ? (reels.prealablesReels as (a: AppelerOutil, x?: { repliEcln?: boolean; m06Question?: boolean }) => ReturnType<typeof reels.prealablesReels>)(appeler, { ...(o.repliEcln ? { repliEcln: true } : {}), ...(k.m06Question ? { m06Question: o.m06Question } : {}) })
    : undefined;
  const prealables = m07 ? { ...(prealables0 ?? {}), M07: m07.prealable } : prealables0;
  // Résultats rendus par les exécutants : relus comme « données de reprise » si la mission attend une réponse.
  const rendus = new Map<CodeModule, ResultatModule>();
  // PARCOURS-BANC-5 : l'option m06Question est passée EXPLICITEMENT (éteinte en production, allumée en « interrupteurs
  // allumés ») : le mode ne dépend plus de COPILOT_MISSION_M06_QUESTION dans l'environnement du banc.
  const bruts0 = (reels.executeursReels as (x: Obj) => Executeurs)({ appeler, adresse, ...(o.chercherCadastre ? { chercherCadastre: chercherCadastreEnregistre(appels) } : {}), ...(k.m06Question ? { m06Question: o.m06Question } : {}) });
  const bruts: Executeurs = m07 ? { ...bruts0, M07: m07.executeur(c.cle, o.fond) } : bruts0; // PARCOURS-BANC-6 : en deux temps si de fond
  const executeurs: Executeurs = Object.fromEntries(Object.entries(bruts).map(([code, ex]) => [code, async (ctx: Parameters<NonNullable<Executeurs[CodeModule]>>[0]) => {
    const r = await ex!(ctx);
    rendus.set(code as CodeModule, r);
    return r;
  }]));
  const commun = {
    devis, executeurs, port, maintenant: INSTANT_BANC,
    delaiModuleMs: outilMission.DELAI_MODULE_MS, echeance: INSTANT_BANC + outilMission.DUREE_MAX_MISSION_MS,
    horloge: () => INSTANT_BANC + (performance.now() - t0),
    ...(prealables ? { prealables } : {}),
    ...(o.fond ? { fond: { avantLivraison: async () => {} } } : {}),
  };
  const livresDuPort = () => new Map([...rendus].filter(([code]) => port.etat(code)?.statut === 'livre'));
  // PARCOURS-BANC-6 (D-BSP-2) : mission de fond « à suivre » (M07 déposé dans la file) → tranche(s) suivante(s), comme
  // tranche.ts (reprendreMission avec les modules déjà livrés). Au plus 3 tranches de plus (le moteur SIMULÉ est fini).
  // `rapports` : chaque rapport, dans l'ordre (premier passage, tranches, reprise après la réponse simulée, tranches).
  const rapports: { readonly r: RapportExecution; readonly etiquette: string | null; readonly apresReponse: boolean }[] = [];
  const tranchesSuivantes = async (x0: RapportExecution, apresReponse: boolean): Promise<RapportExecution> => {
    let x = x0;
    for (let i = 0; i < 3 && x.statut === 'a_suivre' && typeof (execution as Obj).reprendreMission === 'function'; i++) {
      const suite = x.journal.filter((l) => l.startsWith('à suivre : ')).map((l) => l.slice('à suivre : '.length)).join(', ');
      x = await execution.reprendreMission({ ...commun, livres: livresDuPort() } as never);
      rapports.push({ r: x, etiquette: `tranche suivante de la mission de fond (PARCOURS-BANC-6) : reprise de ${suite || 'la mission'}`, apresReponse });
    }
    return x;
  };
  const r0 = await executerMission({ ...commun, validation } as never);
  rapports.push({ r: r0, etiquette: null, apresReponse: false });
  const r1 = await tranchesSuivantes(r0, false);
  let r: RapportExecution = r1;
  let reponseSimulee: DetailMission['reponseSimulee'] = null;
  // PARCOURS-BANC-2 : réponse SIMULÉE pour le banc, seulement si la mission attend exactement ce champ.
  const sim = r1.statut === 'en_attente_saisie' && r1.saisie && valeurDuChampBranche && typeof (execution as Obj).reprendreMission === 'function'
    ? reponsesSimulees().find((x) => x.cas === c.cle && x.champ === r1.saisie!.champ) : undefined;
  if (sim && r1.saisie) {
    const valeur = valeurDuChampBranche!(sim.champ, sim.texte);
    if (valeur !== null && valeur !== undefined) {
      const livres = livresDuPort();
      reponseSimulee = { champ: sim.champ, texte: sim.texte, question: r1.saisie.question, statutAvant: r1.statut };
      const rr = await execution.reprendreMission({ ...commun, saisies: { [sim.champ]: valeur }, livres } as never);
      rapports.push({ r: rr, etiquette: `réponse SIMULÉE pour le banc (${sim.champ}) : « ${sim.texte} »`, apresReponse: true });
      r = await tranchesSuivantes(rr, true);
    }
  }
  const dureeMs = Math.round(performance.now() - t0);
  const etapes = noterEtapes(r, devis.lignes.map((l) => String(l.code)), surPc, modulesGrille, m07 ? m07.version : VERSION_GRILLE);
  const d = (r.donneesLivrees ?? {}) as Record<string, Obj | undefined>;

  // Dossier banque du site, depuis la conversation (comme le bouton « Dossier banque ») : statut de la page de garde.
  // PARCOURS-BANC-6 : un message du chat par rapport (tranches de fond comprises), la réponse simulée avant sa reprise.
  let garde: MissionRejouee['mesures']['gardeDossierBanque'] = null;
  try {
    const messageDe = (rap: RapportExecution, i: number): MessageProjet => {
      const blocs = blocsDuRapport(devis, rap, { fictif: false, missionId });
      const projet = projetMissionDuRapport(rap.donneesLivrees);
      const sortie = { status: 'ok', source: 'mission-carte', data: { kind: 'mission_carte_v1', operation: 'valider', simulation: false, ...(projet ? { projet_mission: projet } : {}), mimmoza_blocs: { version: 1, blocs } } };
      return { role: 'assistant', text: 'Mission exécutée.', status: 'complete', createdAt: `2026-12-09T10:0${i}:00Z`, blocs: { version: 1, blocs }, toolCalls: [{ id: `tc${i}`, name: 'mission_carte', status: 'success', output: sortie }] } as MessageProjet;
    };
    const conv: MessageProjet[] = [{ role: 'user', text: `Fais-moi le dossier complet de ${adresse}` }];
    let dejaRepondu = false;
    rapports.forEach((x, i) => {
      if (x.apresReponse && !dejaRepondu && reponseSimulee) { conv.push({ role: 'user', text: reponseSimulee.texte }); dejaRepondu = true; }
      conv.push(messageDe(x.r, i));
    });
    const textes = textesDuDocument(dossierBanqueDepuisProjet(donneesProjetDepuisConversation(conv), '2026-12-09')).join('\n');
    const m = /Statut du dossier : (bilan calculé|bilan à compléter|bilan non renseigné)/.exec(textes);
    garde = (m?.[1] ?? null) as typeof garde;
  } catch { garde = null; }

  return {
    cas: c.cle, entree, adresseReelle: entree === 'parcours' && !!c.adresse_reelle, statutMission: r.statut, etapes,
    repriseApresReponse: reponseSimulee !== null,
    mesures: { sdpM03: nb(d.M03?.sdp_brute_m2), prixNeufM05: nb(d.M05?.prixNeufM2), gardeDossierBanque: garde,
      secondBilanM07: !!(d.M07 && d.M07.second_bilan && typeof d.M07.second_bilan === 'object'),
      dpgfM07: (nb(obj(d.M07?.dossier_projet).total_ht) ?? 0) > 0,
      refusSecondBilanM07: Array.isArray(d.M07?.second_bilan_refus) ? (d.M07!.second_bilan_refus as unknown[]).map(String).join(' ; ') : null },
    mode, adresseValidee: adresse, journal: rapports.flatMap((x) => [...(x.etiquette ? [x.etiquette] : []), ...x.r.journal]),
    appels, dureeMs, question: r.saisie?.question ?? null, reponseSimulee,
  };
}

// ── Constats (preuves vérifiées) ─────────────────────────────────────────────

export function lireConstats(racine = RACINE): { constats: Constats; surPc: string[] } {
  const k = lireJson(join(FIXTURES, 'constats.json')) as Record<string, Obj>;
  const moteur = existsSync(join(FIXTURES, String(k.moteur_prouve.preuve))) ? lireJson(join(FIXTURES, String(k.moteur_prouve.preuve))) : {};
  const fichier = (rel: unknown, texte?: unknown) => {
    const p = join(racine, String(rel));
    return existsSync(p) && (typeof texte !== 'string' || readFileSync(p, 'utf8').includes(texte));
  };
  return {
    constats: {
      moteurProuve: moteur.statut === 'termine' && obj(moteur.ifc).valide === true && (nb(obj(moteur.chiffrage).totalHT) ?? 0) > 0,
      codeDpgfBilan: fichier(k.code_dpgf_bilan.preuve_fichier),
      codeRendus: fichier(k.code_rendus.preuve_fichier, k.code_rendus.preuve_texte),
    },
    surPc: (k.executants_sur_pc.valeur as string[]) ?? [],
  };
}

export function tailleFixtures(): number {
  const t = (p: string): number => statSync(p).isDirectory() ? readdirSync(p).reduce((s, x) => s + t(join(p, x)), 0) : statSync(p).size;
  return t(FIXTURES);
}

// ── Banc ─────────────────────────────────────────────────────────────────────

export interface ResultatBanc {
  readonly banc: string;
  readonly mode: ModeBanc;
  readonly options: OptionsMode;
  readonly capacites: Capacites;
  readonly instant: string;
  readonly grille: string;
  readonly modulesOuverts: readonly string[];
  readonly constats: Constats;
  readonly missions: readonly DetailMission[];
  readonly score: Score;
  /** PARCOURS-BANC-4 : jeu de parcelles mesuré et score de chaque parcelle (ses deux missions : adresse et identifiant). */
  readonly jeu: JeuBanc;
  readonly scoresParCas: Readonly<Record<string, Score>>;
  /** PARCOURS-BANC-5 : grille de notation de `score` / `scoresParCas` (v5 par défaut, v4 avec --grille v4). */
  readonly grilleNotation: VersionGrille;
  /** PARCOURS-BANC-5 : les MÊMES missions notées avec chaque grille (planchers v4 vérifiés en v4, planchers v5 en v5). */
  readonly scoresParGrille: Readonly<Record<VersionGrille, { readonly score: Score; readonly parCas: Readonly<Record<string, Score>> }>>;
}

export async function lancerBanc(o: { urbaRejeu?: string | null; mode?: ModeBanc; jeu?: JeuBanc; grille?: VersionGrille } = {}): Promise<ResultatBanc> {
  const grille = o.grille ?? GRILLE_PAR_DEFAUT;
  const mode = o.mode ?? 'production';
  const jeu = o.jeu ?? 'reference';
  const cas = (lireJson(join(FIXTURES, FICHIER_JEU[jeu])).cas as CasBanc[]);
  const { constats, surPc } = lireConstats();
  const capacites = await detecterCapacites();
  const log = console.log;
  console.log = () => {}; // le moteur DVF écrit une ligne par commune lue : sortie du banc lisible
  const missions: DetailMission[] = [];
  try {
    for (const c of cas) {
      missions.push(await rejouer(c, 'parcours', surPc, o.urbaRejeu ?? null, mode, capacites));
      missions.push(await rejouer(c, 'identifiant', surPc, o.urbaRejeu ?? null, mode, capacites));
    }
  } finally { console.log = log; }
  const m07 = mode === 'allumes' ? await chargerM07() : null; // PARCOURS-BANC-5 (D-M07-4) : grille 2026-12-c si la branche la porte
  const ouverts = (m07 ? m07.modules : MODULES_MISSION).filter((m) => m.statutOffre === 'disponible').map((m) => String(m.code));
  const scoresParGrille = Object.fromEntries(VERSIONS_GRILLE.map((g) => [g, {
    score: calculerScore(missions, constats, ouverts, g),
    parCas: Object.fromEntries(cas.map((c) => [c.cle, calculerScore(missions.filter((m) => m.cas === c.cle), constats, ouverts, g)])),
  }])) as ResultatBanc['scoresParGrille'];
  return {
    banc: 'parcours-banc-6', mode, options: optionsDuMode(mode, capacites), capacites, instant: new Date(INSTANT_BANC).toISOString(), grille: m07 ? m07.version : VERSION_GRILLE,
    modulesOuverts: ouverts, constats, missions, score: scoresParGrille[grille].score,
    jeu, scoresParCas: scoresParGrille[grille].parCas, grilleNotation: grille, scoresParGrille,
  };
}

const SIGLE: Record<NoteEtape, string> = { reussi: 'OK', question: '?', echec: 'X', hors_mission: '-', pc_albe: 'PC', non_rejouable: 'nr' };

export function tableauEtapes(r: ResultatBanc): string {
  const cols = r.missions.map((m) => `${m.cas}/${m.entree === 'parcours' ? 'adr' : 'idu'}`);
  const l = [`Module | ${cols.join(' | ')}`, `---|${cols.map(() => '---').join('|')}`];
  for (const code of MODULES_PARCOURS) l.push(`${code} | ${r.missions.map((m) => SIGLE[m.etapes.find((e) => e.code === code)?.note ?? 'hors_mission']).join(' | ')}`);
  l.push(`mission | ${r.missions.map((m) => m.statutMission).join(' | ')}`);
  return l.join('\n') + `\nLégende : ${Object.entries(SIGLE).map(([k, v]) => `${v} = ${LIBELLE_NOTE[k as NoteEtape]}`).join(' · ')}`;
}

function afficher(r: ResultatBanc): void {
  console.log(`\n=== Mode « ${LIBELLE_MODE[r.mode]} » — options : cadastre ${r.options.chercherCadastre ? 'oui' : 'non'}, repli ECLN ${r.options.repliEcln ? 'oui' : 'non'}, mission de fond ${r.options.fond ? 'oui' : 'non'}, question de M06 ${r.options.m06Question ? 'oui' : 'non'}\n`);
  console.log(tableauEtapes(r));
  console.log('\nRaisons (parcours par adresse) :');
  for (const m of r.missions.filter((x) => x.entree === 'parcours')) {
    for (const e of m.etapes.filter((x) => (MODULES_PARCOURS as readonly string[]).includes(x.code) && x.note !== 'reussi' && x.note !== 'hors_mission')) console.log(`  ${m.cas} ${e.code} [${LIBELLE_NOTE[e.note]}] ${String(e.raison ?? '').slice(0, 220)}`);
  }
  for (const m of r.missions.filter((x) => x.reponseSimulee)) console.log(`  ${m.cas}/${m.entree} : réponse SIMULÉE pour le banc « ${m.reponseSimulee!.texte} » à « ${m.reponseSimulee!.question.slice(0, 120)} »`);
  console.log(`\nScore « Parcours complet » (${LIBELLE_MODE[r.mode]}, jeu ${r.jeu}, grille ${NOM_GRILLE[r.grilleNotation]}) : ${String(r.score.total).replace('.', ',')} / 100\n`);
  console.log(tableauScore(r.score));
  console.log(`\nScore par parcelle (${LIBELLE_MODE[r.mode]}) : ${Object.entries(r.scoresParCas).map(([k, x]) => `${k} ${String(x.total).replace('.', ',')}`).join(' ; ')}`);
}

async function principal(): Promise<void> {
  const argv = process.argv.slice(2);
  const val = (k: string) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] ?? null : null; };
  const urbaRejeu = val('--urba-rejeu') ? resolve(val('--urba-rejeu')!) : null;
  const modes = val('--mode') ? [val('--mode') as ModeBanc] : [...MODES];
  const jeu = (val('--jeu') ?? 'reference') as JeuBanc;
  if (!(jeu in FICHIER_JEU)) throw new Error(`--jeu ${jeu} inconnu (reference | elargi)`);
  const grille = (val('--grille') ?? GRILLE_PAR_DEFAUT) as VersionGrille;
  if (!VERSIONS_GRILLE.includes(grille)) throw new Error(`--grille ${grille} inconnue (${VERSIONS_GRILLE.join(' | ')})`);
  const resultats: ResultatBanc[] = [];
  for (const mode of modes) resultats.push(await lancerBanc({ urbaRejeu, mode, jeu, grille }));
  const sortie = val('--sortie');
  const json = { banc: 'parcours-banc-6', jeu, grille: grille,
    scoresParGrille: Object.fromEntries(VERSIONS_GRILLE.map((g) => [g, Object.fromEntries(resultats.map((r) => [r.mode, { total: r.scoresParGrille[g].score.total, parCas: Object.fromEntries(Object.entries(r.scoresParGrille[g].parCas).map(([k, x]) => [k, x.total])) }]))])),
    capacites: resultats[0].capacites, scores: Object.fromEntries(resultats.map((r) => [r.mode, r.score.total])),
    scoresParCas: Object.fromEntries(resultats.map((r) => [r.mode, Object.fromEntries(Object.entries(r.scoresParCas).map(([k, x]) => [k, x.total]))])), resultats };
  if (sortie) writeFileSync(resolve(sortie), JSON.stringify(json, null, 1));
  if (argv.includes('--json')) { console.log(JSON.stringify(json, null, 1)); return; }
  console.log(`Banc « Parcours complet » (PARCOURS-BANC-2) — grille ${resultats[0].grille} — modules ouverts : ${resultats[0].modulesOuverts.join(', ')}`);
  if (resultats.some((r) => r.mode === 'allumes')) console.log(`Adaptation M07 (PARCOURS-BANC-5, D-M07-4) : ${(await chargerM07()) ? 'grille 2026-12-c présente — « interrupteurs allumés » chiffré dans 2026-12-c, M07 rejoué (moteur SIMULÉ, sortie figée d’Ascain AP0350)' : 'grille 2026-12-c absente de la branche — grille active seule'}`);
  console.log('\nCe que la branche mesurée sait faire :');
  for (const x of resultats[0].capacites.constats) console.log(`  · ${x}`);
  if (resultats.some((r) => r.mode === 'allumes')) {
    console.log('Interrupteurs de la seconde vague en « interrupteurs allumés » (PARCOURS-BANC-6) :');
    for (const x of resultats[0].capacites.interrupteurs) console.log(`  · ${x}`);
  }
  for (const r of resultats) afficher(r);
  console.log(`\nRésumé (grille ${NOM_GRILLE[grille]}) : ${resultats.map((r) => `${LIBELLE_MODE[r.mode]} ${String(r.score.total).replace('.', ',')} / 100`).join(' ; ')}`);
  for (const autre of VERSIONS_GRILLE.filter((g) => g !== grille).reverse()) {
    console.log(`Pour comparer (grille ${NOM_GRILLE[autre]}, mêmes missions) : ${resultats.map((r) => `${LIBELLE_MODE[r.mode]} ${String(r.scoresParGrille[autre].score.total).replace('.', ',')} / 100`).join(' ; ')}`);
  }
  if (sortie) console.log(`Détail JSON : ${resolve(sortie)}`);
}

if (process.argv[1] && import.meta.url.toLowerCase() === pathToFileURL(resolve(process.argv[1])).href.toLowerCase()) await principal();
