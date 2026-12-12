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
//        [--sans <INTERRUPTEUR,…>]       (PARCOURS-BANC-8 ; diagnostic : laisse ces interrupteurs éteints en « interrupteurs allumés »)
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
// branche lit cette couche (secteurCc.ts, URBA-SUITE-1). COPILOT_VARIANTES_PROGRAMME : NON
// exercé (voir INTERRUPTEURS_NON_EXERCES) ; COPILOT_URBA_RUPTURES : exercé depuis PARCOURS-BANC-8. Production actuelle : inchangée.
//
// PARCOURS-BANC-7 : en « interrupteurs allumés », les interrupteurs de parcours-integration-6 sont exercés quand la
// branche les porte : COPILOT_M07_LIVRABLES_ACHETES (sortie de M07 filtrée selon le devis, comme mission-fond.ts),
// COPILOT_M07_VERSION_ATELIER (M07 écrit sa maquette comme version de l'Atelier ; moteur SIMULÉ en contrat v2 comme les
// tests de la branche), COPILOT_MISSION_FILM (M15, entrée par adresse d'Ascain AP0350, grille 2026-12-f) et
// COPILOT_MISSION_IMAGES (M14, entrée par identifiant d'Ascain AP0350, grille 2026-12-g), sur « Maquette produite par M07
// (à venir) », worker de rendu SIMULÉ. Grille de notation v6 par défaut (GRILLE v6 À VALIDER PAR ALBÉ, D-B6-1).
//
// PARCOURS-BANC-8 : en « interrupteurs allumés », le banc exerce aussi, quand la branche mesurée les porte :
//   · COPILOT_URBA_RUPTURES, COPILOT_URBA_CHIFFRES, COPILOT_URBA_LECTURE_ELARGIE — lus par plu-reglement-v1 AVANT la synthèse :
//     le banc rejoue construireSynthese DE LA BRANCHE sur l'ENTRÉE figée de la synthèse (fixtures/urbanisme-entree/<idu>.json.gz,
//     produite par scripts/parcours/preparer-entrees-urba.ts depuis la collecte réelle, aucun interrupteur dedans) avec les
//     champs urbaRuptures / urbaChiffres / urbaLectureElargie ; le champ `chiffres` est transmis à la mission comme le fait
//     l'outil synthese_urbanisme (copilot-chat/agent/urbanisme.ts) quand COPILOT_URBA_CHIFFRES est allumé, retiré sinon ;
//   · COPILOT_URBA_CHIFFRES (côté mission), COPILOT_MISSION_PLAFOND_SAISI, COPILOT_URBA_FICHE_RELECTURE et
//     COPILOT_FAISA_GARDE_EMPRISE : options urbaChiffres / plafondSaisi / ficheRelecture / gardeEmprise de executeursReels et
//     prealablesReels, passées EXPLICITEMENT (éteintes en « production actuelle », allumées en « interrupteurs allumés ») : le
//     mode ne dépend plus de ces variables dans l'environnement du banc.
// « Production actuelle » : synthèses FIGÉES (interrupteurs éteints), comme avant — scores inchangés.
//
// MESURER UNE BRANCHE : ce script mesure le CODE DE LA COPIE OÙ IL TOURNE (il importe ../../supabase et ../../src). La
// variable BANC_BRANCHE ne choisit QUE les planchers lus par les tests (tests/parcours/planchers*.json), jamais le code
// mesuré. Pour mesurer une branche X : copie (worktree) de X, puis `git restore --source parcours-banc-8 -- scripts/parcours
// tests/parcours` dans cette copie, puis le banc et les tests avec BANC_BRANCHE = X (commandes : journal PARCOURS-BANC-7 § 5).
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
// ── PARCOURS-BANC-7 : interrupteurs de parcours-integration-6 exercés en « interrupteurs allumés » ─────────────────────
// · COPILOT_M07_LIVRABLES_ACHETES (M07-FILTRAGE-1) : l'exécutant de M07 est enveloppé par livrablesM07Filtres DE LA BRANCHE
//   avec les modules achetés lus dans le devis (acheteDansDevis), comme mission-fond.ts (route planifiée).
// · COPILOT_M07_VERSION_ATELIER (PONT-M07-ATELIER-1, PARCOURS-INTEGRATION-6) : allumé pour l'exécutant de M07 ; le MOTEUR
//   SIMULÉ rend alors le résultat en contrat v2, construit COMME DANS LES TESTS DE LA BRANCHE (pontM07Atelier.test.ts,
//   pi6VersionM07.test.ts) : sortie réelle figée de PARCOURS-MOTEUR-1 + champ `studio` RÉEL du moteur
//   pont-m07-atelier-studio-1 (__fixtures__/pont-m07-atelier-1, métriques et conformité réelles), dont le TEXTE
//   `.mstudio.json` est un petit projet Studio SIMULÉ (empreinte et taille recalculées). Stockage et versions de l'Atelier :
//   EN MÉMOIRE (mêmes règles que le test : n = dernier + 1, sinon 23505).
// · COPILOT_MISSION_FILM (M15) et COPILOT_MISSION_IMAGES (M14) : seulement pour Ascain AP0350 (seule sortie du moteur
//   figée : M14 / M15 exigent M07) et seulement si la branche porte « Maquette produite par M07 (à venir) » (versionM07.ts) :
//   sans version enregistrée, une mission neuve ne peut pas les vendre. Grille choisie comme grilleDe (mission-carte.ts) :
//   entrée par adresse (« dossier complet », M15 coché) → grille du film 2026-12-f (M14 y est « bientôt ») ; entrée par
//   identifiant → M14 coché sans M15 → grille des images 2026-12-g. La grille 2026-12-h, qui vend les deux ensemble, reste
//   INACTIVE (D-IM-4) : le banc ne l'allume pas. Choix au devis : ceux que propose la branche (scénario PAR DÉFAUT de
//   candidatsScenarioFilm, vues PAR DÉFAUT de vuesDefautImages) avec « Maquette produite par M07 (à venir) ». Worker de
//   rendu SIMULÉ en mémoire (comme studio() de pi6VersionM07.test.ts) : il finit le travail déposé à la tranche suivante.
const CHEMIN_FILTRAGE_M07 = 'supabase/functions/_shared/mission-file/livrablesM07.ts';
const CHEMIN_PONT_ATELIER = 'supabase/functions/_shared/mission-file/pontAtelier.ts';
const CHEMIN_VERSION_M07 = 'supabase/functions/_shared/mission-file/versionM07.ts';
const STUDIO_FIGE = 'supabase/functions/_shared/mission-file/__fixtures__/pont-m07-atelier-1/studio-ascain-sans-texte.json';
/** Petit projet Studio SIMULÉ (même texte que les tests de la branche) ; le vrai texte du moteur pèse 2,16 Mo. */
const TEXTE_STUDIO_SIMULE = JSON.stringify({ app: 'mimmozia-studio', version: 5, nom: 'Immeuble — 16 logements R+1 (projet SIMULÉ pour le test)' });
const UID_BANC = '00000000-0000-4000-8000-0000000000aa';
const MISSION_BANC = '00000000-0000-4000-8000-00000000b007';
/** Base en mémoire d'UNE mission (M07, puis M14 / M15 sur la version écrite par M07) et file du Studio simulée. */
interface MondeMission {
  readonly t: Record<string, Obj[]>;
  readonly db: { rpc: unknown; from: (n: string) => unknown; storage: unknown };
  readonly identite: unknown;
  readonly studio: { readonly port: Obj; readonly jobs: Obj[]; finir(): void };
}
/** Module de rendu exercé (M15 film ou M14 images) pour une entrée d'Ascain AP0350. */
interface OutilsRendu {
  readonly code: 'M14' | 'M15';
  readonly interrupteur: string;
  readonly modules: readonly ModuleCat[];
  readonly catalogue: { modules: readonly ModuleCat[]; packs: unknown; version: string };
  readonly version: string;
  readonly saisies: Readonly<Record<string, unknown>>;
  readonly prealable: unknown;
  readonly executeur: (monde: MondeMission, fond: boolean) => NonNullable<Executeurs[CodeModule]>;
}
interface OutilsM07 {
  modules: readonly ModuleCat[]; catalogue: { modules: readonly ModuleCat[]; packs: unknown; version: string }; version: string;
  executeur: (cas: string, fond: boolean, monde?: MondeMission | null, devis?: { lignes?: readonly { code: string }[] } | null) => NonNullable<Executeurs[CodeModule]>;
  prealable: unknown; secondBilanPrixM13: boolean;
  /** PARCOURS-BANC-7 */
  filtrage: boolean; versionAtelier: boolean; monde: () => MondeMission; film: OutilsRendu | null; images: OutilsRendu | null;
}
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
  // PARCOURS-BANC-7 : filtrage des livrables de M07 et version de l'Atelier écrite par M07, si la branche les porte.
  const lf = existsSync(join(racine, CHEMIN_FILTRAGE_M07)) ? await imp(CHEMIN_FILTRAGE_M07) : null;
  const filtrage = !!lf && typeof lf.livrablesM07Filtres === 'function' && typeof lf.acheteDansDevis === 'function';
  const pa = existsSync(join(racine, CHEMIN_PONT_ATELIER)) ? await imp(CHEMIN_PONT_ATELIER) : null;
  const versionAtelier = !!pa && typeof pa.m07VersionAtelierActive === 'function' && existsSync(join(racine, STUDIO_FIGE));
  const lireEnv = (k: string) => ({ COPILOT_MISSION_M07: 'actif', COPILOT_MISSION_ASYNC: 'actif', COPILOT_MISSION_MOTEUR_DOSSIER: 'actif', PROJET_CORE_ACCEPTER_V2: '1', COPILOT_SECOND_BILAN_PRIX_M13: 'actif',
    COPILOT_M07_LIVRABLES_ACHETES: 'actif', COPILOT_M07_VERSION_ATELIER: 'actif' } as Record<string, string>)[k] ?? process.env[k];
  // Moteur SIMULÉ : sortie réelle figée (contrat v1) ; avec la version de l'Atelier, contrat v2 comme dans les tests de la branche.
  const resultatMoteur = async (): Promise<Obj> => {
    const r = structuredClone(fige) as Obj;
    if (!versionAtelier) return r;
    const studio = obj(lireJson(join(racine, STUDIO_FIGE)).studio);
    const octets = Buffer.byteLength(TEXTE_STUDIO_SIMULE, 'utf8');
    const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(TEXTE_STUDIO_SIMULE));
    const sha256 = Array.from(new Uint8Array(h), (o) => o.toString(16).padStart(2, '0')).join('');
    const d = obj(r.donnees);
    return { ...r, donnees: { ...d, dossierProjet: { ...obj(d.dossierProjet), version: 2, studio: { ...studio, texte: TEXTE_STUDIO_SIMULE, octets, sha256 } } } };
  };
  // Base en mémoire d'une mission : tables du dossier (faux client), Project Core, stockage et versions de l'Atelier
  // (règles du trigger de la migration 20261031, recopiées de pontM07Atelier.test.ts), file du Studio SIMULÉE.
  const monde = (): MondeMission => {
    const t: Record<string, Obj[]> = { agent_missions: [{ id: MISSION_BANC, user_id: UID_BANC, type: 'mission_carte', statut: 'en_cours', conversation_id: null, criteres: { cle_mission: 'banc-m07' }, etat: {} }], moteur_jobs: [], agent_conceptions: [], agent_conception_versions: [] };
    const cf = (tf.clientFictif as (x: unknown) => { rpc: unknown; from: (n: string) => unknown })(t);
    const f = (fc.fauxClient as (b: unknown, u: string) => { from: (n: string) => unknown })((fc.nouvelleBase as () => unknown)(), UID_BANC);
    const objets = new Map<string, string>();
    const refus = (error: { code: string; message: string }) => {
      const q: Obj = {};
      for (const k of ['select', 'single', 'maybeSingle', 'eq', 'limit']) q[k] = () => q;
      q.then = (ok: (r: unknown) => unknown) => Promise.resolve({ data: null, error }).then(ok);
      return q;
    };
    const from = (n: string): unknown => {
      if (['projects', 'projet_versions', 'projet_jalons'].includes(n)) return f.from(n);
      const q = cf.from(n) as Obj;
      if (n === 'agent_conception_versions') {
        const inserer = q.insert as (v: Obj) => unknown;
        q.insert = (v: Obj) => {
          const c = t.agent_conceptions.find((x) => x.id === v.conception_id);
          if (!c || c.user_id !== v.user_id) return refus({ code: '42501', message: 'Conception introuvable.' });
          const dernier = Math.max(0, ...t.agent_conception_versions.filter((x) => x.conception_id === v.conception_id).map((x) => Number(x.n)));
          if (v.n !== dernier + 1) return refus({ code: '23505', message: `Numéro de version attendu : ${dernier + 1}` });
          c.version_courante = Math.max(Number(c.version_courante ?? 0), Number(v.n));
          return inserer({ ...v, cree_le: new Date(INSTANT_BANC + Number(v.n)).toISOString() });
        };
      }
      return q;
    };
    const storage = { from: (seau: string) => ({ upload: async (chemin: string, corps: Blob, opt: { upsert: boolean }) => {
      const cle = `${seau}/${chemin}`;
      if (objets.has(cle) && !opt.upsert) return { error: { statusCode: '409', message: 'The resource already exists' } };
      objets.set(cle, await corps.text());
      return { error: null };
    } }) };
    const db = { rpc: cf.rpc, from, storage };
    const identite = (id.identiteDeMission as (x: unknown) => unknown)({ id: MISSION_BANC, user_id: UID_BANC, conversation_id: null, projet_id: null, point: { cle_mission: 'banc-m07' } });
    // File du Studio SIMULÉE (worker de rendu) : dépôts idempotents par clé, versions relues dans les tables en mémoire.
    const jobs: Obj[] = [];
    const deposer = (type: string) => (d: { conception: Obj; options: unknown; cle: string }) => {
      const deja = jobs.find((j) => j.cle === d.cle);
      if (deja) return Promise.resolve({ deja: true, job: deja });
      const job: Obj = { id: `00000000-0000-4000-8000-0000000006${String(jobs.length + 10).padStart(2, '0')}`, type, cle: d.cle, user_id: UID_BANC, statut: 'en_attente', conception: { ...d.conception }, options: d.options, maj_le: null };
      jobs.push(job);
      return Promise.resolve({ deja: false, job });
    };
    const port: Obj = {
      derniereVersion: () => Promise.resolve(null), // jamais « dernière version » : la version écrite par M07, et elle seule
      versionEnregistree: (c: string, n: number) => {
        const v = t.agent_conception_versions.find((x) => x.conception_id === c && Number(x.n) === n && x.user_id === UID_BANC);
        return Promise.resolve(v ? { conception_id: c, n, modele_ref: String(v.modele_ref) } : null);
      },
      deposerFilm: deposer('film'), deposerImages: deposer('image'),
      lire: (jid: string) => Promise.resolve(jobs.find((j) => j.id === jid) ?? null),
      annuler: () => Promise.resolve(false),
    };
    // WORKER SIMULÉ : finit les travaux en définition finale (forme du résultat : studio() de pi6VersionM07.test.ts).
    const finir = () => {
      for (const j of jobs) {
        if (j.statut === 'termine') continue;
        const base = `${UID_BANC}/${String(j.id)}`;
        j.statut = 'termine';
        j.resultat = j.type === 'film' ? { video_path: `${base}/film.mp4`, poster_path: `${base}/poster.jpg`, duree_s: 60, avertissements: [] }
          : { qualite: 'finale', images: ((obj(j.options).vues ?? []) as unknown[]).map((v) => ({ vue: String(v), jpeg_path: `${base}/${String(v)}.jpg` })) };
      }
    };
    return { t, db, identite, studio: { port, jobs, finir } };
  };
  // PARCOURS-BANC-6 (D-BSP-2) : un exécutant PAR MISSION, en deux temps comme executeurDeFile (tranche.ts) quand la mission
  // est de fond : 1er appel = dépôt du travail (TravailEnFile → module « à suivre », les autres modules continuent) ;
  // appel suivant (tranche suivante) = relecture du travail fini puis finalisation, avec les modules livrés entre-temps
  // (M13). Sans mission de fond : dépôt et finalisation d'un trait, comme avant.
  type Long = { enfiler: (c: unknown, k: string) => Promise<{ travailId: string }>; lire: (t: string) => Promise<{ resultat?: Obj | null } | null>; finaliser: (r: Obj, c: unknown) => Promise<ResultatModule> };
  type TravailM07 = { ex: Long; travailId: string };
  const executeur = (cas: string, fond: boolean, monde0: MondeMission | null = null, devis: { lignes?: readonly { code: string }[] } | null = null): NonNullable<Executeurs[CodeModule]> => {
   let travail: TravailM07 | null = null;
   return async (ctx) => {
    if (cas !== CAS_M07_FIGE) throw new execution.PanneModule(`${NON_REJOUABLE} : aucune sortie réelle figée du service moteur pour cette parcelle (seule Ascain AP0350, PARCOURS-MOTEUR-1)`);
    if (travail) { // tranche suivante : le travail déposé est fini (moteur SIMULÉ) → finalisation
      const etat = await travail.ex.lire(travail.travailId);
      return await travail.ex.finaliser(etat?.resultat ?? {}, ctx);
    }
    const w = monde0 ?? monde();
    const ex0 = (dm.executeurDossierProjet as (x: unknown) => Long)(
      { db: w.db, identite: w.identite, lire: lireEnv, horloge: () => INSTANT_BANC, nouvelUuid: () => '3f0b1c2d-4e5f-4a6b-8c7d-9e0f1a2b3c99' });
    // PARCOURS-BANC-7 : COPILOT_M07_LIVRABLES_ACHETES — même enveloppe que mission-fond.ts (achats lus dans le devis).
    const ex = filtrage && lf ? (lf.livrablesM07Filtres as (e: Long, l: typeof lireEnv, a: unknown) => Long)(ex0, lireEnv, (lf.acheteDansDevis as (p: unknown) => unknown)({ devis })) : ex0;
    const { travailId } = await ex.enfiler(ctx, 'mission:banc-m07:M07');
    const job = w.t.moteur_jobs[0];
    job.statut = 'termine'; // MOTEUR SIMULÉ : sortie réelle figée de PARCOURS-MOTEUR-1 (+ studio en contrat v2, PARCOURS-BANC-7)
    job.resultat = await resultatMoteur();
    travail = { ex, travailId };
    const TEF = (execution as Obj).TravailEnFile as (new (a: unknown) => Error) | undefined;
    if (fond && TEF) throw new TEF({ code: 'M07', etat: 'en_file', libelle: 'travail déposé dans la file du service moteur (BANC : moteur SIMULÉ, finalisé à la tranche suivante)', travailId });
    const etat = await ex.lire(travailId);
    return await ex.finaliser(etat?.resultat ?? {}, ctx);
   };
  };
  // PARCOURS-BANC-7 : M15 (film) et M14 (images) sur la version écrite par M07, si la branche porte tout le nécessaire.
  const rendu = async (code: 'M14' | 'M15'): Promise<OutilsRendu | null> => {
    const f = code === 'M15'
      ? { grille: 'supabase/functions/_shared/billing/grille-film.ts', fnGrille: 'grilleFilm', mission: 'supabase/functions/_shared/mission-file/filmMission.ts', fnEx: 'executeurFilm', fnPre: 'prealableFilm', agent: 'supabase/functions/copilot-chat/agent/mission-film.ts', inter: 'COPILOT_MISSION_FILM' }
      : { grille: 'supabase/functions/_shared/billing/grille-images.ts', fnGrille: 'grilleImages', mission: 'supabase/functions/_shared/mission-file/imagesMission.ts', fnEx: 'executeurImages', fnPre: 'prealableImages', agent: 'supabase/functions/copilot-chat/agent/mission-images.ts', inter: 'COPILOT_MISSION_IMAGES' };
    if (!versionAtelier || ![f.grille, f.mission, f.agent, CHEMIN_VERSION_M07].every((x) => existsSync(join(racine, x)))) return null;
    const [gr, mi, ag, vm] = await Promise.all([imp(f.grille), imp(f.mission), imp(f.agent), imp(CHEMIN_VERSION_M07)]);
    const m07N = vm.VERSION_N_M07;
    if (typeof gr[f.fnGrille] !== 'function' || typeof mi[f.fnEx] !== 'function' || typeof mi[f.fnPre] !== 'function' || m07N !== 'm07') return null;
    let saisies: Obj;
    if (code === 'M15') {
      if (typeof ag.candidatsScenarioFilm !== 'function' || typeof ag.saisieDuScenario !== 'function') return null;
      const c0 = (ag.candidatsScenarioFilm as (s: unknown) => unknown[])(null)[0]; // scénario PAR DÉFAUT proposé au devis (aucun scénario dans la conversation)
      if (!c0) return null;
      saisies = (ag.saisieDuScenario as (c: unknown, v: unknown) => Obj)(c0, m07N);
    } else {
      if (typeof ag.choixVuesImages !== 'function' || typeof ag.vuesProposeesImages !== 'function' || typeof ag.vuesDefautImages !== 'function') return null;
      const ch = (ag.choixVuesImages as (p: unknown, v: unknown, x: unknown) => { ok: boolean; saisie?: Obj })((ag.vuesProposeesImages as () => unknown)(), { vuesImages: (ag.vuesDefautImages as () => string[])() }, m07N);
      if (!ch.ok || !ch.saisie) return null;
      saisies = ch.saisie;
    }
    const gg = (gr[f.fnGrille] as () => { modules: readonly ModuleCat[]; packs: unknown; version: string })();
    const fabrique = mi[f.fnEx] as (a: unknown) => Long;
    const ex = (w: MondeMission, fond: boolean): NonNullable<Executeurs[CodeModule]> => {
      let travail: { ex: Long; travailId: string } | null = null;
      return async (ctx) => {
        if (travail) { // tranche suivante : le worker SIMULÉ a fini → relecture puis finalisation
          w.studio.finir();
          const etat = await travail.ex.lire(travail.travailId);
          return await travail.ex.finaliser(etat?.resultat ?? {}, ctx);
        }
        const long = fabrique({ db: w.db, identite: w.identite, port: w.studio.port });
        const { travailId } = await long.enfiler(ctx, `mission:banc-m07:${code}`);
        travail = { ex: long, travailId };
        const TEF = (execution as Obj).TravailEnFile as (new (a: unknown) => Error) | undefined;
        if (fond && TEF) throw new TEF({ code, etat: 'en_file', libelle: `travail déposé dans la file du Studio (BANC : worker de rendu SIMULÉ, fini à la tranche suivante)`, travailId });
        w.studio.finir();
        const etat = await long.lire(travailId);
        return await long.finaliser(etat?.resultat ?? {}, ctx);
      };
    };
    return { code, interrupteur: f.inter, modules: gg.modules, catalogue: { modules: gg.modules, packs: gg.packs, version: gg.version }, version: gg.version, saisies, prealable: mi[f.fnPre], executeur: ex };
  };
  return (outilsM07 = { modules: grille.modules, catalogue: { modules: grille.modules, packs: grille.packs, version: grille.version }, version: grille.version, executeur, prealable: m7.prealableM07, secondBilanPrixM13,
    filtrage, versionAtelier, monde, film: await rendu('M15'), images: await rendu('M14') });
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

// ── PARCOURS-BANC-8 : interrupteurs d'urbanisme lus AVANT la synthèse, exercés en « interrupteurs allumés » ───────────
// En production, plu-reglement-v1 (actionSynthese) pose urbaChiffres / urbaRuptures / urbaLectureElargie dans l'entrée de
// construireSynthese selon COPILOT_URBA_CHIFFRES / COPILOT_URBA_RUPTURES / COPILOT_URBA_LECTURE_ELARGIE. Le banc fait de
// même avec l'ENTRÉE FIGÉE de la parcelle (fixtures/urbanisme-entree/<idu>.json.gz : rejeu hors ligne de la collecte réelle,
// preparer-entrees-urba.ts) et la fonction construireSynthese DE LA BRANCHE. Un interrupteur que la branche ne lit pas n'est
// pas posé ; une parcelle sans entrée figée garde sa synthèse figée. Limite dite : avec COPILOT_URBA_RUPTURES la production
// lit aussi les bâtiments BD TOPO (alerte « terrain déjà bâti ») ; ils ne sont dans l'entrée figée que s'ils ont été collectés
// (champ `batiments_bdtopo_collectes` de la fixture) — jamais inventés.
const CHEMIN_SYNTHESE = 'supabase/functions/_shared/urbanisme/synthese.ts';
const DOSSIER_ENTREES_URBA = 'urbanisme-entree';
export interface InterrupteursUrba { readonly ruptures: boolean; readonly chiffres: boolean; readonly lectureElargie: boolean }
export interface OutilsUrbaEntree {
  /** Interrupteurs que la branche lit dans l'entrée de la synthèse (cherchés dans SON synthese.ts). */
  readonly porte: InterrupteursUrba;
  /** Synthèse rejouée par la branche sur l'entrée figée de la parcelle ; null si aucune entrée figée. */
  readonly rejouer: (idu: string, i: InterrupteursUrba) => Record<string, unknown> | null;
  readonly parcelles: readonly string[];
}
let outilsUrbaEntree: OutilsUrbaEntree | null | undefined;
export async function chargerUrbaEntree(racine = RACINE): Promise<OutilsUrbaEntree | null> {
  if (outilsUrbaEntree !== undefined) return outilsUrbaEntree;
  const fichier = join(racine, CHEMIN_SYNTHESE);
  const dossier = join(FIXTURES, DOSSIER_ENTREES_URBA);
  if (!existsSync(fichier) || !existsSync(dossier)) return (outilsUrbaEntree = null);
  const src = readFileSync(fichier, 'utf8');
  const porte: InterrupteursUrba = { ruptures: /\burbaRuptures\b/.test(src), chiffres: /\burbaChiffres\b/.test(src), lectureElargie: /\burbaLectureElargie\b/.test(src) };
  const m = await import(pathToFileURL(fichier).href) as Obj;
  if (typeof m.construireSynthese !== 'function' || !(porte.ruptures || porte.chiffres || porte.lectureElargie)) return (outilsUrbaEntree = null);
  const parcelles = readdirSync(dossier).filter((f) => f.endsWith('.json.gz')).map((f) => f.slice(0, -'.json.gz'.length)).sort();
  const entrees = new Map<string, Obj>();
  const rejouer = (idu: string, i: InterrupteursUrba): Obj | null => {
    if (!parcelles.includes(idu)) return null;
    if (!entrees.has(idu)) entrees.set(idu, obj((JSON.parse(gunzipSync(readFileSync(join(dossier, `${idu}.json.gz`))).toString('utf8')) as Obj).entree));
    const entree = { ...structuredClone(entrees.get(idu)!), ...(i.chiffres && porte.chiffres ? { urbaChiffres: true } : {}), ...(i.ruptures && porte.ruptures ? { urbaRuptures: true } : {}),
      ...(i.lectureElargie && porte.lectureElargie ? { urbaLectureElargie: true } : {}) };
    // Passage par JSON : même forme que la réponse de plu-reglement-v1 lue par le chat (champs undefined absents).
    return JSON.parse(JSON.stringify((m.construireSynthese as (e: Obj) => unknown)(entree))) as Obj;
  };
  return (outilsUrbaEntree = { porte, rejouer, parcelles });
}

/** PARCOURS-BANC-6 : interrupteurs que le banc N'EXERCE PAS, et pourquoi (dit dans la sortie et le journal). */
export const INTERRUPTEURS_NON_EXERCES: Readonly<Record<string, string>> = {
  COPILOT_VARIANTES_PROGRAMME: 'outil du chat comparer_trois_programmes (orchestrateur copilot-chat/index.ts), jamais appelé par la mission à la carte que rejoue le banc ; mesuré par le banc de fiabilité (FAISA-VARIANTES-1)',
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

/** PARCOURS-BANC-8 : rejeu de la synthèse par la branche, interrupteurs d'urbanisme allumés (« interrupteurs allumés » seulement). */
export interface RejeuUrba { readonly outils: OutilsUrbaEntree; readonly interrupteurs: InterrupteursUrba; readonly note?: (x: UrbanismeMission) => void }
/** PARCOURS-BANC-8 : d'où vient la synthèse d'urbanisme d'une mission, et ce que les interrupteurs y ont changé. */
export interface UrbanismeMission {
  readonly source: 'figee' | 'rejouee_par_la_branche' | 'dossier_externe';
  readonly interrupteurs: readonly string[];
  readonly empriseM2: number | null; readonly sdpM2: number | null; readonly alertes: number; readonly chiffresTransmis: boolean;
}
export function outilsSimules(c: CasBanc, entree: 'parcours' | 'identifiant', appels: Appel[], urbaRejeu: string | null, rnu: OutilsRnu | null = null, urba: RejeuUrba | null = null): AppelerOutil {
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
      const externe = !!ext && existsSync(ext);
      const fige = externe ? obj(lireJson(ext!).synthese) : c.urbanisme && existsSync(fx) ? obj(lireJson(fx).synthese) : null;
      // PARCOURS-BANC-8 : synthèse rejouée par la branche sur l'entrée figée, interrupteurs d'urbanisme allumés (jamais si
      // --urba-rejeu fournit la synthèse, jamais pour une parcelle sans synthèse figée ni entrée figée).
      const rejouee = !externe && fige && urba ? urba.outils.rejouer(c.idu, urba.interrupteurs) : null;
      // `chiffres` : transmis seulement avec COPILOT_URBA_CHIFFRES (comme urbanisme.ts) ; sinon retiré (sortie d'avant).
      const avecChiffres = !!rejouee && urba!.interrupteurs.chiffres && !!rejouee.chiffres;
      const { chiffres: _chiffres, ...sansChiffres } = rejouee ?? {};
      const s0 = rejouee ? (avecChiffres ? rejouee : sansChiffres as Obj) : fige;
      const s = s0 && rnu ? rnu.joindre(s0) : s0; // PARCOURS-BANC-6 : COPILOT_URBA_RNU (« interrupteurs allumés »)
      if (s && urba?.note) {
        const p = urba.outils.porte, i = urba.interrupteurs;
        urba.note({ source: externe ? 'dossier_externe' : rejouee ? 'rejouee_par_la_branche' : 'figee',
          interrupteurs: rejouee ? [...(i.ruptures && p.ruptures ? ['COPILOT_URBA_RUPTURES'] : []), ...(i.chiffres && p.chiffres ? ['COPILOT_URBA_CHIFFRES'] : []), ...(i.lectureElargie && p.lectureElargie ? ['COPILOT_URBA_LECTURE_ELARGIE'] : [])] : [],
          empriseM2: nb(obj(s.enveloppe).emprise_max_m2), sdpM2: nb(obj(s.enveloppe).surface_plancher_brute_m2), alertes: Array.isArray(s.alertes) ? s.alertes.length : 0, chiffresTransmis: avecChiffres });
      }
      if (!s) return noter(nom, input, { status: 'error', source: 'synthese_urbanisme', message: `${NON_REJOUABLE} : aucune collecte GPU / règlement / Géorisques de cette parcelle.` });
      return noter(nom, input, {
        status: 'ok', source: `BANC — synthèse ${externe ? `rejouée par la branche (${ext})` : rejouee ? 'rejouée par la branche sur l’entrée figée de la collecte réelle, interrupteurs d’urbanisme allumés (PARCOURS-BANC-8)' : 'figée (rejeu hors ligne de la collecte réelle du 02/12/2026)'}${s !== s0 ? ' + bloc rnu de la branche (COPILOT_URBA_RNU, PARCOURS-BANC-6)' : ''}`,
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
  /** PARCOURS-BANC-8 : interrupteurs d'urbanisme que la branche lit dans l'entrée de la synthèse ET que le banc peut rejouer
   *  (entrées figées présentes) ; tous faux si synthese.ts ne les porte pas ou si fixtures/urbanisme-entree est absent. */
  readonly urba: InterrupteursUrba;
  /** PARCOURS-BANC-8 : options de executeursReels / prealablesReels portées par la branche (mission-carte-reels.ts). */
  readonly urbaChiffresMission: boolean;
  readonly plafondSaisi: boolean;
  readonly ficheRelecture: boolean;
  readonly gardeEmprise: boolean;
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
  // PARCOURS-BANC-8 : interrupteurs d'urbanisme (entrée de la synthèse) et options de la mission portées par la branche.
  const ue = await chargerUrbaEntree(racine);
  const urba: InterrupteursUrba = ue ? ue.porte : { ruptures: false, chiffres: false, lectureElargie: false };
  const optionReels = (nom: string) => new RegExp(`readonly ${nom}\\?: boolean`).test(srcReels);
  const urbaChiffresMission = optionReels('urbaChiffres'), plafondSaisi = optionReels('plafondSaisi'), ficheRelecture = optionReels('ficheRelecture'), gardeEmprise = optionReels('gardeEmprise');
  const rejeuDit = ue ? `synthèse rejouée par construireSynthese de la branche sur l’entrée figée de ${ue.parcelles.length} parcelle(s) en « interrupteurs allumés »` : 'aucun rejeu (synthese.ts de la branche ou fixtures/urbanisme-entree absents)';
  const interrupteurs = [
    `M07 dans l'ordre de la tâche de fond (D-BSP-2) : ${m07 ? (async ? 'oui — dépôt à la tranche 1, finalisation à la tranche suivante (M13 déjà livré)' : 'non — mission de fond absente : dépôt et finalisation d’un trait') : 'sans objet (grille 2026-12-c absente)'}`,
    `COPILOT_SECOND_BILAN_PRIX_M13 : ${m07?.secondBilanPrixM13 ? 'présent — allumé pour l’exécutant de M07 en « interrupteurs allumés »' : 'absent de la branche'}`,
    // PARCOURS-BANC-7 : interrupteurs de parcours-integration-6.
    `COPILOT_M07_LIVRABLES_ACHETES : ${m07?.filtrage ? 'présent — sortie de M07 filtrée selon les modules achetés du devis (livrablesM07Filtres de la branche, comme mission-fond.ts) en « interrupteurs allumés »' : 'absent de la branche'}`,
    `COPILOT_M07_VERSION_ATELIER : ${m07?.versionAtelier ? 'présent — allumé pour l’exécutant de M07 ; moteur SIMULÉ en contrat v2 (sortie figée + studio réel de pont-m07-atelier-1, texte Studio SIMULÉ, comme les tests de la branche) ; stockage et versions de l’Atelier en mémoire' : 'absent de la branche'}`,
    `COPILOT_MISSION_FILM : ${m07?.film ? `présent — M15 commandé sur « Maquette produite par M07 (à venir) » pour Ascain AP0350, entrée par adresse (grille ${m07.film.version}), scénario par défaut du devis, worker de rendu SIMULÉ ; ailleurs M07 n’est pas rejouable, M15 n’est pas commandé` : 'non exercé — la branche ne porte pas grille-film.ts, filmMission.ts et « Maquette produite par M07 (à venir) » (versionM07.ts, PARCOURS-INTEGRATION-6) : sans version enregistrée, une mission neuve ne peut pas vendre M15'}`,
    `COPILOT_MISSION_IMAGES : ${m07?.images ? `présent — M14 commandé sur « Maquette produite par M07 (à venir) » pour Ascain AP0350, entrée par identifiant (grille ${m07.images.version} : M14 sans M15), vues par défaut du devis, worker de rendu SIMULÉ ; non noté par B10, qui ne lit que les missions par adresse (la grille 2026-12-h, qui vend M14 et M15 ensemble, est INACTIVE)` : 'non exercé — la branche ne porte pas grille-images.ts, imagesMission.ts et « Maquette produite par M07 (à venir) » (versionM07.ts, PARCOURS-INTEGRATION-6)'}`,
    `COPILOT_URBA_RNU : ${rnu ? `présent — bloc rnu de la branche joint aux synthèses RNU / carte communale en « interrupteurs allumés »${rnu.secteurCc ? ' ; secteur de carte communale collecté le 02/12/2026 (lu par la branche : secteurCc.ts)' : ' ; secteur de carte communale non lu (secteurCc.ts absent de la branche)'}` : 'absent de la branche'}`,
    // PARCOURS-BANC-8 : interrupteurs d'urbanisme lus avant la synthèse, et options de la mission.
    `COPILOT_URBA_RUPTURES : ${urba.ruptures ? `présent — ${rejeuDit} (retraits ambigus, alertes, niveaux « R+n » des prescriptions) ; bâtiments BD TOPO : seulement s’ils sont dans la collecte figée (jamais inventés)` : 'absent de la branche (ou non rejouable : entrées figées absentes)'}`,
    `COPILOT_URBA_CHIFFRES : ${urba.chiffres || urbaChiffresMission ? `présent — ${urba.chiffres ? `${rejeuDit}, champ « chiffres » transmis à la mission comme par l’outil synthese_urbanisme` : 'synthèse non rejouée'} ; option urbaChiffres de la mission ${urbaChiffresMission ? 'allumée (M03, M06, préalable de M06)' : 'absente de la branche'}` : 'absent de la branche'}`,
    `COPILOT_URBA_LECTURE_ELARGIE : ${urba.lectureElargie ? `présent — ${rejeuDit} (CES en fraction, places de stationnement)` : 'absent de la branche (ou non rejouable : entrées figées absentes)'}`,
    `COPILOT_MISSION_PLAFOND_SAISI : ${plafondSaisi ? 'présent — option plafondSaisi de executeursReels allumée en « interrupteurs allumés » (M06 : plafond « emprise × niveaux » quand la hauteur est saisie)' : 'absent de la branche'}`,
    `COPILOT_URBA_FICHE_RELECTURE : ${ficheRelecture ? 'présent — option ficheRelecture de executeursReels allumée en « interrupteurs allumés » (fiche de relecture professionnelle dans M03)' : 'absent de la branche'}`,
    `COPILOT_FAISA_GARDE_EMPRISE : ${gardeEmprise ? 'présent — option gardeEmprise de executeursReels allumée en « interrupteurs allumés » (M06 : emprise bornée par les seuls reculs)' : 'absent de la branche'}`,
    ...Object.entries(INTERRUPTEURS_NON_EXERCES).map(([k, v]) => `${k} : NON exercé par le banc — ${v}`),
  ];
  return {
    cadastre, repliEcln, async, reponses: valeurDuChampBranche !== null, m06Question, pont, pontRaccorde, interrupteurs,
    urba, urbaChiffresMission, plafondSaisi, ficheRelecture, gardeEmprise,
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
  /** PARCOURS-BANC-8 : synthèse d'urbanisme servie à la mission (figée, ou rejouée par la branche interrupteurs allumés) ; null si jamais demandée. */
  readonly urbanisme: UrbanismeMission | null;
  /** PARCOURS-BANC-8 : ce que les interrupteurs de la mission ont produit dans les données livrées (null : module non livré). */
  readonly effets: {
    /** COPILOT_URBA_FICHE_RELECTURE : nombre de points de la fiche de relecture jointe à M03 (null : pas de fiche). */
    readonly ficheRelectureM03: number | null;
    /** COPILOT_URBA_CHIFFRES : valeurs chiffrées lues transmises par M03 ; contrôle du gabarit fait par M06. */
    readonly chiffresM03: boolean; readonly controleGabaritM06: boolean;
    /** COPILOT_MISSION_PLAFOND_SAISI : « au plus N logements » (hauteur saisie) ; null sinon. */
    readonly logementsAuPlusM06: number | null;
    /** COPILOT_FAISA_GARDE_EMPRISE : M06 signale une emprise bornée par les seuls reculs. */
    readonly empriseNonBorneeM06: boolean;
  };
}

/** Options de la mission selon le mode (les mêmes que dependancesReelles en production, interrupteurs éteints par défaut). */
export interface OptionsMode {
  readonly chercherCadastre: boolean; readonly repliEcln: boolean; readonly fond: boolean; readonly m06Question: boolean;
  /** PARCOURS-BANC-8 : interrupteurs d'urbanisme lus avant la synthèse (rejeu par la branche) et options de la mission. */
  readonly urbaRuptures: boolean; readonly urbaChiffres: boolean; readonly urbaLectureElargie: boolean;
  readonly urbaChiffresMission: boolean; readonly plafondSaisi: boolean; readonly ficheRelecture: boolean; readonly gardeEmprise: boolean;
}
/** PARCOURS-BANC-8 (--sans) : interrupteurs que l'on peut laisser ÉTEINTS en « interrupteurs allumés », pour isoler l'effet de chacun. */
export const OPTIONS_PAR_INTERRUPTEUR: Readonly<Record<string, readonly (keyof OptionsMode)[]>> = {
  COPILOT_MISSION_REPLI_ECLN: ['repliEcln'], COPILOT_MISSION_ASYNC: ['fond'], COPILOT_MISSION_M06_QUESTION: ['m06Question'],
  COPILOT_URBA_RUPTURES: ['urbaRuptures'], COPILOT_URBA_CHIFFRES: ['urbaChiffres', 'urbaChiffresMission'], COPILOT_URBA_LECTURE_ELARGIE: ['urbaLectureElargie'],
  COPILOT_MISSION_PLAFOND_SAISI: ['plafondSaisi'], COPILOT_URBA_FICHE_RELECTURE: ['ficheRelecture'], COPILOT_FAISA_GARDE_EMPRISE: ['gardeEmprise'],
};
/** PARCOURS-BANC-8 : interrupteurs exercés depuis PARCOURS-BANC-8 (leur effet est mesuré à part : avec / sans). */
export const INTERRUPTEURS_BANC_8: readonly string[] = ['COPILOT_URBA_RUPTURES', 'COPILOT_URBA_CHIFFRES', 'COPILOT_URBA_LECTURE_ELARGIE', 'COPILOT_MISSION_PLAFOND_SAISI', 'COPILOT_URBA_FICHE_RELECTURE', 'COPILOT_FAISA_GARDE_EMPRISE'];
/** PARCOURS-BANC-8 : score « interrupteurs allumés » avec et sans les interrupteurs de INTERRUPTEURS_BANC_8 (mêmes missions par ailleurs). */
export interface EffetInterrupteurs {
  readonly interrupteurs: readonly string[];
  readonly total: { readonly avec: number; readonly sans: number };
  readonly parCas: Readonly<Record<string, { readonly avec: number; readonly sans: number }>>;
  /** Parcelles dont le score BAISSE quand ces interrupteurs sont allumés (à regarder avant tout allumage). */
  readonly baisses: readonly string[];
}
export async function effetDesInterrupteurs(avec: ResultatBanc, o: { urbaRejeu?: string | null; jeu?: JeuBanc; grille?: VersionGrille } = {}): Promise<EffetInterrupteurs> {
  const sans = await lancerBanc({ ...o, mode: 'allumes', sans: INTERRUPTEURS_BANC_8 });
  const parCas = Object.fromEntries(Object.keys(avec.scoresParCas).map((k) => [k, { avec: avec.scoresParCas[k].total, sans: sans.scoresParCas[k].total }]));
  return { interrupteurs: INTERRUPTEURS_BANC_8, total: { avec: avec.score.total, sans: sans.score.total }, parCas, baisses: Object.keys(parCas).filter((k) => parCas[k].avec < parCas[k].sans) };
}
export function optionsDuMode(mode: ModeBanc, k: Capacites, sans: readonly string[] = []): OptionsMode {
  const o = optionsDuModeComplet(mode, k);
  const eteints = sans.flatMap((x) => OPTIONS_PAR_INTERRUPTEUR[x] ?? []);
  return eteints.length ? { ...o, ...Object.fromEntries(eteints.map((x) => [x, false])) } : o;
}
function optionsDuModeComplet(mode: ModeBanc, k: Capacites): OptionsMode {
  return {
    chercherCadastre: k.cadastre, // branché par défaut en production (dependancesReelles : chercherReseau)
    repliEcln: k.repliEcln && mode === 'allumes', // COPILOT_MISSION_REPLI_ECLN éteint par défaut
    fond: k.async && mode === 'allumes', // COPILOT_MISSION_ASYNC éteint par défaut
    m06Question: k.m06Question && mode === 'allumes', // COPILOT_MISSION_M06_QUESTION éteint par défaut (PARCOURS-BANC-5)
    // PARCOURS-BANC-8 : tous éteints par défaut en production.
    urbaRuptures: k.urba.ruptures && mode === 'allumes', // COPILOT_URBA_RUPTURES
    urbaChiffres: k.urba.chiffres && mode === 'allumes', // COPILOT_URBA_CHIFFRES (synthèse)
    urbaLectureElargie: k.urba.lectureElargie && mode === 'allumes', // COPILOT_URBA_LECTURE_ELARGIE
    urbaChiffresMission: k.urbaChiffresMission && mode === 'allumes', // COPILOT_URBA_CHIFFRES (mission)
    plafondSaisi: k.plafondSaisi && mode === 'allumes', // COPILOT_MISSION_PLAFOND_SAISI
    ficheRelecture: k.ficheRelecture && mode === 'allumes', // COPILOT_URBA_FICHE_RELECTURE
    gardeEmprise: k.gardeEmprise && mode === 'allumes', // COPILOT_FAISA_GARDE_EMPRISE
  };
}

async function rejouer(c: CasBanc, entree: 'parcours' | 'identifiant', surPc: readonly string[], urbaRejeu: string | null, mode: ModeBanc, k: Capacites, sans: readonly string[] = []): Promise<DetailMission> {
  const o = optionsDuMode(mode, k, sans);
  const m07 = mode === 'allumes' ? await chargerM07() : null; // PARCOURS-BANC-5 (D-M07-4)
  // PARCOURS-BANC-7 : M15 (adresse) ou M14 (identifiant) pour Ascain AP0350, mission de fond seulement (comme raisonFilmImpossible).
  const rendu = m07 && o.fond && c.cle === CAS_M07_FIGE ? (entree === 'parcours' ? m07.film : m07.images) : null;
  const grilleMission = rendu ?? m07;
  const modulesGrille = grilleMission ? grilleMission.modules : MODULES_MISSION;
  const selection = modulesGrille.filter((m) => m.statutOffre === 'disponible').map((m) => m.code) as CodeModule[];
  const devis = calculerDevisMission(selection.map((code) => ({ code })), { maintenant: INSTANT_BANC, ...(grilleMission ? { catalogue: grilleMission.catalogue as never } : {}) });
  const adresse = entree === 'parcours' ? (c.adresse_reelle ?? c.adresse_rejeu ?? c.idu) : c.idu;
  const missionId = `banc-${c.cle}-${entree}`;
  const validation = outilMission.actionMissionDuMessage(messageValidation({
    missionId, selection: devis.lignes.map((l) => l.code), totalJetons: devis.total_jetons, versionGrille: devis.version_grille, empreinteCatalogue: devis.empreinte_catalogue, adresse,
  }));
  const appels: Appel[] = [];
  const rnu = mode === 'allumes' ? await chargerRnu() : null; // PARCOURS-BANC-6 : COPILOT_URBA_RNU
  // PARCOURS-BANC-8 : interrupteurs d'urbanisme lus avant la synthèse (rejeu par la branche, « interrupteurs allumés » seulement).
  const ue = o.urbaRuptures || o.urbaChiffres || o.urbaLectureElargie ? await chargerUrbaEntree() : null;
  let urbanisme: UrbanismeMission | null = null;
  const appeler = outilsSimules(c, entree, appels, urbaRejeu, rnu, ue ? { outils: ue, interrupteurs: { ruptures: o.urbaRuptures, chiffres: o.urbaChiffres && o.urbaChiffresMission, lectureElargie: o.urbaLectureElargie }, note: (x) => { urbanisme = x; } } : null);
  // PARCOURS-BANC-8 : options de la mission passées EXPLICITEMENT quand la branche les porte (éteintes en production).
  const optionsMission = { ...(k.urbaChiffresMission ? { urbaChiffres: o.urbaChiffresMission } : {}), ...(k.plafondSaisi ? { plafondSaisi: o.plafondSaisi } : {}),
    ...(k.ficheRelecture ? { ficheRelecture: o.ficheRelecture } : {}), ...(k.gardeEmprise ? { gardeEmprise: o.gardeEmprise } : {}) };
  // Solde SIMULÉ du banc : 5 000 jetons, ou le total du devis s'il est plus haut (M15 seul vaut 14 900 jetons).
  const port = new PortFacturationMemoire(Math.max(5000, devis.total_jetons), () => INSTANT_BANC);
  const t0 = performance.now();
  const prealables0 = typeof (reels as Obj).prealablesReels === 'function'
    ? (reels.prealablesReels as (a: AppelerOutil, x?: { repliEcln?: boolean; m06Question?: boolean; urbaChiffres?: boolean }) => ReturnType<typeof reels.prealablesReels>)(appeler, { ...(o.repliEcln ? { repliEcln: true } : {}), ...(k.m06Question ? { m06Question: o.m06Question } : {}), ...(k.urbaChiffresMission ? { urbaChiffres: o.urbaChiffresMission } : {}) })
    : undefined;
  const prealables = m07 ? { ...(prealables0 ?? {}), M07: m07.prealable, ...(rendu ? { [rendu.code]: rendu.prealable } : {}) } : prealables0;
  const monde = m07 && c.cle === CAS_M07_FIGE ? m07.monde() : null; // PARCOURS-BANC-7 : base en mémoire partagée par M07 et M14 / M15
  // Résultats rendus par les exécutants : relus comme « données de reprise » si la mission attend une réponse.
  const rendus = new Map<CodeModule, ResultatModule>();
  // PARCOURS-BANC-5 : l'option m06Question est passée EXPLICITEMENT (éteinte en production, allumée en « interrupteurs
  // allumés ») : le mode ne dépend plus de COPILOT_MISSION_M06_QUESTION dans l'environnement du banc.
  const bruts0 = (reels.executeursReels as (x: Obj) => Executeurs)({ appeler, adresse, ...(o.chercherCadastre ? { chercherCadastre: chercherCadastreEnregistre(appels) } : {}), ...(k.m06Question ? { m06Question: o.m06Question } : {}), ...optionsMission });
  const bruts: Executeurs = m07 ? { ...bruts0, M07: m07.executeur(c.cle, o.fond, monde, devis), ...(rendu && monde ? { [rendu.code]: rendu.executeur(monde, o.fond) } : {}) } : bruts0; // PARCOURS-BANC-6 : en deux temps si de fond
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
    // PARCOURS-BANC-7 : choix du devis (scénario / vues + « Maquette produite par M07 (à venir) »), gardés à chaque tranche comme le point de reprise.
    ...(rendu ? { saisies: rendu.saisies } : {}),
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
      const rr = await execution.reprendreMission({ ...commun, saisies: { ...(rendu?.saisies ?? {}), [sim.champ]: valeur }, livres } as never);
      rapports.push({ r: rr, etiquette: `réponse SIMULÉE pour le banc (${sim.champ}) : « ${sim.texte} »`, apresReponse: true });
      r = await tranchesSuivantes(rr, true);
    }
  }
  const dureeMs = Math.round(performance.now() - t0);
  const etapes = noterEtapes(r, devis.lignes.map((l) => String(l.code)), surPc, modulesGrille, grilleMission ? grilleMission.version : VERSION_GRILLE);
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
      refusSecondBilanM07: Array.isArray(d.M07?.second_bilan_refus) ? (d.M07!.second_bilan_refus as unknown[]).map(String).join(' ; ') : null,
      // PARCOURS-BANC-7 : livrables de M07 non compris (filtrage), version de l'Atelier écrite par M07, rendu livré.
      livrablesNonCompris: d.M07?.livrables_m07 ? ((obj(d.M07.livrables_m07).non_compris ?? []) as unknown[]).map((x) => String(obj(x).module ?? '')).filter(Boolean) : null,
      versionAtelierM07: d.M07 ? (obj(d.M07.version_atelier).modele_ref ? 'ecrite' : d.M07.version_atelier_refus ? `refus : ${String(d.M07.version_atelier_refus)}` : 'absente') : null,
      rendu: rendu ? { code: rendu.code, grille: rendu.version, livre: !!d[rendu.code], conceptionRendue: monde ? obj(monde.studio.jobs[0]?.conception).modele_ref as string ?? null : null } : null },
    mode, adresseValidee: adresse, journal: rapports.flatMap((x) => [...(x.etiquette ? [x.etiquette] : []), ...x.r.journal]),
    appels, dureeMs, question: r.saisie?.question ?? null, reponseSimulee, urbanisme,
    effets: { ficheRelectureM03: nb(obj(d.M03?.fiche_relecture).points), chiffresM03: !!(d.M03 && d.M03.chiffres), controleGabaritM06: !!(d.M06 && d.M06.controle_gabarit),
      logementsAuPlusM06: d.M06?.hauteur_saisie === true ? nb(d.M06.logements_au_plus) : null, empriseNonBorneeM06: d.M06?.emprise_non_bornee === true },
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

export async function lancerBanc(o: { urbaRejeu?: string | null; mode?: ModeBanc; jeu?: JeuBanc; grille?: VersionGrille; sans?: readonly string[] } = {}): Promise<ResultatBanc> {
  const sans = o.sans ?? [];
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
      missions.push(await rejouer(c, 'parcours', surPc, o.urbaRejeu ?? null, mode, capacites, sans));
      missions.push(await rejouer(c, 'identifiant', surPc, o.urbaRejeu ?? null, mode, capacites, sans));
    }
  } finally { console.log = log; }
  const m07 = mode === 'allumes' ? await chargerM07() : null; // PARCOURS-BANC-5 (D-M07-4) : grille 2026-12-c si la branche la porte
  const ouverts = (m07 ? m07.modules : MODULES_MISSION).filter((m) => m.statutOffre === 'disponible').map((m) => String(m.code));
  const scoresParGrille = Object.fromEntries(VERSIONS_GRILLE.map((g) => [g, {
    score: calculerScore(missions, constats, ouverts, g),
    parCas: Object.fromEntries(cas.map((c) => [c.cle, calculerScore(missions.filter((m) => m.cas === c.cle), constats, ouverts, g)])),
  }])) as ResultatBanc['scoresParGrille'];
  return {
    banc: 'parcours-banc-8', mode, options: optionsDuMode(mode, capacites, sans), capacites, instant: new Date(INSTANT_BANC).toISOString(), grille: m07 ? m07.version : VERSION_GRILLE,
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
  console.log(`\n=== Mode « ${LIBELLE_MODE[r.mode]} » — options : cadastre ${r.options.chercherCadastre ? 'oui' : 'non'}, repli ECLN ${r.options.repliEcln ? 'oui' : 'non'}, mission de fond ${r.options.fond ? 'oui' : 'non'}, question de M06 ${r.options.m06Question ? 'oui' : 'non'}`);
  // PARCOURS-BANC-8
  const ouiNon = (b: boolean) => (b ? 'oui' : 'non');
  console.log(`    urbanisme (synthèse rejouée par la branche) : ruptures ${ouiNon(r.options.urbaRuptures)}, chiffres ${ouiNon(r.options.urbaChiffres && r.options.urbaChiffresMission)}, lecture élargie ${ouiNon(r.options.urbaLectureElargie)} ; mission : chiffres ${ouiNon(r.options.urbaChiffresMission)}, plafond saisi ${ouiNon(r.options.plafondSaisi)}, fiche de relecture ${ouiNon(r.options.ficheRelecture)}, garde d’emprise ${ouiNon(r.options.gardeEmprise)}\n`);
  console.log(tableauEtapes(r));
  console.log('\nRaisons (parcours par adresse) :');
  for (const m of r.missions.filter((x) => x.entree === 'parcours')) {
    for (const e of m.etapes.filter((x) => (MODULES_PARCOURS as readonly string[]).includes(x.code) && x.note !== 'reussi' && x.note !== 'hors_mission')) console.log(`  ${m.cas} ${e.code} [${LIBELLE_NOTE[e.note]}] ${String(e.raison ?? '').slice(0, 220)}`);
  }
  for (const m of r.missions.filter((x) => x.reponseSimulee)) console.log(`  ${m.cas}/${m.entree} : réponse SIMULÉE pour le banc « ${m.reponseSimulee!.texte} » à « ${m.reponseSimulee!.question.slice(0, 120)} »`);
  // PARCOURS-BANC-7 : ce que les interrupteurs de parcours-integration-6 ont produit (M07 livré seulement).
  for (const m of r.missions.filter((x) => x.mesures.versionAtelierM07 || x.mesures.livrablesNonCompris || x.mesures.rendu)) {
    const k = m.mesures;
    console.log(`  ${m.cas}/${m.entree} : livrables de M07 non compris (filtrage) ${k.livrablesNonCompris ? (k.livrablesNonCompris.join(', ') || 'aucun') : 'non filtré'} ; version de l’Atelier écrite par M07 : ${k.versionAtelierM07 ?? '—'}${k.rendu ? ` ; ${k.rendu.code} (grille ${k.rendu.grille}) ${k.rendu.livre ? 'livré' : 'NON livré'}, maquette rendue ${k.rendu.conceptionRendue ?? '—'}` : ''}`);
  }
  // PARCOURS-BANC-8 : synthèses rejouées par la branche, interrupteurs d'urbanisme allumés.
  for (const m of r.missions.filter((x) => x.entree === 'parcours' && x.urbanisme?.source === 'rejouee_par_la_branche')) {
    const u = m.urbanisme!;
    console.log(`  ${m.cas} : synthèse d’urbanisme rejouée par la branche (${u.interrupteurs.join(', ')}) — emprise plafond ${u.empriseM2 ?? '—'} m², SDP ${u.sdpM2 ?? '—'} m², ${u.alertes} alerte(s), chiffres ${u.chiffresTransmis ? 'transmis' : 'non transmis'}`);
  }
  for (const m of r.missions.filter((x) => x.entree === 'parcours' && (x.effets.ficheRelectureM03 !== null || x.effets.chiffresM03 || x.effets.controleGabaritM06 || x.effets.logementsAuPlusM06 !== null || x.effets.empriseNonBorneeM06))) {
    const e = m.effets;
    console.log(`  ${m.cas} : effets des interrupteurs de la mission — fiche de relecture M03 ${e.ficheRelectureM03 !== null ? `${e.ficheRelectureM03} point(s)` : 'absente'} ; chiffres lus transmis par M03 ${e.chiffresM03 ? 'oui' : 'non'} ; contrôle du gabarit M06 ${e.controleGabaritM06 ? 'oui' : 'non'} ; plafond saisi M06 ${e.logementsAuPlusM06 !== null ? `au plus ${e.logementsAuPlusM06} logements` : 'non'} ; emprise non bornée signalée ${e.empriseNonBorneeM06 ? 'oui' : 'non'}`);
  }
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
  // PARCOURS-BANC-8 : --sans <INTERRUPTEUR,…> laisse ces interrupteurs ÉTEINTS en « interrupteurs allumés » (diagnostic).
  const sans = (val('--sans') ?? '').split(',').map((x) => x.trim()).filter(Boolean);
  for (const x of sans) if (!(x in OPTIONS_PAR_INTERRUPTEUR)) throw new Error(`--sans ${x} inconnu (${Object.keys(OPTIONS_PAR_INTERRUPTEUR).join(' | ')})`);
  const resultats: ResultatBanc[] = [];
  for (const mode of modes) resultats.push(await lancerBanc({ urbaRejeu, mode, jeu, grille, sans }));
  if (sans.length) console.log(`ATTENTION — mesure de DIAGNOSTIC : interrupteurs laissés éteints en « interrupteurs allumés » : ${sans.join(', ')} (ne pas comparer aux planchers)`);
  // PARCOURS-BANC-8 : effet des interrupteurs exercés depuis PARCOURS-BANC-8 (« interrupteurs allumés » avec / sans eux).
  const allumes = resultats.find((r) => r.mode === 'allumes');
  const effet = allumes && !sans.length ? await effetDesInterrupteurs(allumes, { urbaRejeu, jeu, grille }) : null;
  const sortie = val('--sortie');
  const json = { banc: 'parcours-banc-8', jeu, grille: grille, ...(effet ? { effetInterrupteursBanc8: effet } : {}),
    scoresParGrille: Object.fromEntries(VERSIONS_GRILLE.map((g) => [g, Object.fromEntries(resultats.map((r) => [r.mode, { total: r.scoresParGrille[g].score.total, parCas: Object.fromEntries(Object.entries(r.scoresParGrille[g].parCas).map(([k, x]) => [k, x.total])) }]))])),
    capacites: resultats[0].capacites, scores: Object.fromEntries(resultats.map((r) => [r.mode, r.score.total])),
    scoresParCas: Object.fromEntries(resultats.map((r) => [r.mode, Object.fromEntries(Object.entries(r.scoresParCas).map(([k, x]) => [k, x.total]))])), resultats };
  if (sortie) writeFileSync(resolve(sortie), JSON.stringify(json, null, 1));
  if (argv.includes('--json')) { console.log(JSON.stringify(json, null, 1)); return; }
  console.log(`Banc « Parcours complet » (PARCOURS-BANC-2 … PARCOURS-BANC-8) — grille ${resultats[0].grille} — modules ouverts : ${resultats[0].modulesOuverts.join(', ')}`);
  if (resultats.some((r) => r.mode === 'allumes')) console.log(`Adaptation M07 (PARCOURS-BANC-5, D-M07-4) : ${(await chargerM07()) ? 'grille 2026-12-c présente — « interrupteurs allumés » chiffré dans 2026-12-c, M07 rejoué (moteur SIMULÉ, sortie figée d’Ascain AP0350)' : 'grille 2026-12-c absente de la branche — grille active seule'}`);
  console.log('\nCe que la branche mesurée sait faire :');
  for (const x of resultats[0].capacites.constats) console.log(`  · ${x}`);
  if (resultats.some((r) => r.mode === 'allumes')) {
    console.log('Interrupteurs de la seconde vague en « interrupteurs allumés » (PARCOURS-BANC-6, PARCOURS-BANC-7, PARCOURS-BANC-8) :');
    for (const x of resultats[0].capacites.interrupteurs) console.log(`  · ${x}`);
  }
  for (const r of resultats) afficher(r);
  console.log(`\nRésumé (grille ${NOM_GRILLE[grille]}) : ${resultats.map((r) => `${LIBELLE_MODE[r.mode]} ${String(r.score.total).replace('.', ',')} / 100`).join(' ; ')}`);
  if (effet) {
    const fr = (n: number) => String(n).replace('.', ',');
    const ecart = (a: number, b: number) => { const d = Math.round((a - b) * 100) / 100; return d === 0 ? 'inchangé' : `${d > 0 ? '+' : '−'}${fr(Math.abs(d))}`; };
    console.log(`Effet des interrupteurs exercés depuis PARCOURS-BANC-8 (${effet.interrupteurs.join(', ')}), « interrupteurs allumés » sans eux → avec eux : total ${fr(effet.total.sans)} → ${fr(effet.total.avec)} (${ecart(effet.total.avec, effet.total.sans)})`);
    console.log(`  par parcelle : ${Object.entries(effet.parCas).map(([k, x]) => `${k} ${fr(x.sans)} → ${fr(x.avec)} (${ecart(x.avec, x.sans)})`).join(' ; ')}`);
    if (effet.baisses.length) console.log(`  ATTENTION — BAISSE avec ces interrupteurs : ${effet.baisses.join(', ')} ; isoler l’interrupteur en cause avec --mode allumes --sans <INTERRUPTEUR>`);
  }
  for (const autre of VERSIONS_GRILLE.filter((g) => g !== grille).reverse()) {
    console.log(`Pour comparer (grille ${NOM_GRILLE[autre]}, mêmes missions) : ${resultats.map((r) => `${LIBELLE_MODE[r.mode]} ${String(r.scoresParGrille[autre].score.total).replace('.', ',')} / 100`).join(' ; ')}`);
  }
  if (sortie) console.log(`Détail JSON : ${resolve(sortie)}`);
}

if (process.argv[1] && import.meta.url.toLowerCase() === pathToFileURL(resolve(process.argv[1])).href.toLowerCase()) await principal();
