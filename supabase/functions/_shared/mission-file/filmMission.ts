// supabase/functions/_shared/mission-file/filmMission.ts
// =============================================================================
// FILM-MISSION-1 (L3) — exécutant LONG du module M15 « Film 60 s » d'une mission de fond (worker Unreal du PC d'Albé).
// -----------------------------------------------------------------------------
// INTERRUPTEUR : COPILOT_MISSION_FILM=actif (ÉTEINT par défaut ; seule la valeur exacte « actif » l'allume). Éteint,
// aucun chemin ne lit ce fichier : M15 reste « bientôt », la mission est identique à l'octet près (eteint-avant.json).
//
// Décisions d'Albé (FILM-CHAT-1 § 6, retenues le 10/12/2026) :
//   · « livré » = le MP4 FINAL déposé par le worker ; l'aperçu ne compte JAMAIS (D-F4) : aucun appel à `montrerPartiel`,
//     aucun aperçu commandé (options validées « finale » seulement), un résultat marqué `qualite: apercu` est refusé ;
//   · remboursement automatique si le film n'est pas livré sous 7 jours (D-F3) : délais propres au module (tranche.ts,
//     `DelaisModuleLong`) — 7 jours au total, et 24 h « en cours » sans nouvelles (PC coupé, non redémarré) ;
//   · scénario choisi AU DEVIS (D-F8) : lu dans les saisies de la mission (`film_scenario`), jamais inventé en tâche de
//     fond ; absent → panne motivée AVANT tout dépôt (rien de montré → remboursé).
//
//   préalable  scénario du devis lisible (contrat ScenarioFilm v1, empreinte vérifiée) — `prealableFilm`, pur ;
//   enfiler    maquette à filmer = VERSION DE L'ATELIER 3D CHOISIE AU DEVIS (FILM-PONT-ATELIER-1, D-FM-2 : saisie
//              `film_scenario.conception_id` + `version_n`, relue chez le propriétaire, jamais remplacée par une autre) ;
//              saisie d'avant sans `version_n` : DERNIÈRE VERSION ENREGISTRÉE de la conception (celle du devis, sinon la
//              conception fille de la mission écrite par le pont) chez le propriétaire ; options = traduction du scénario (paliers
//              30/60/90 s, VIS-46) + scénario ; dépôt serveur (rendu/fileStudioServeur.ts, identité de mission) ;
//   lire       état du travail (propriétaire seulement), `maj_le` compris (plafond « sans nouvelles ») ;
//   finaliser  MP4 FINAL dans le dossier du travail (`<user>/<job>/film.mp4`) → bloc `video` (+ affiche) ; débit UNIQUE
//              au livrable (tranche.ts : résultat sauvé avant le débit, jamais recalculé) ;
//   abandonner travail retiré de la file (annulé) quand un délai arrête le module.
// PARCOURS-INTEGRATION-6 : `version_n: 'm07'` (sans `conception_id`) = « Maquette produite par M07 (à venir) » → enfiler lit
//              `etat.mission_pont.versionAtelier` (versionM07.ts) : M07 pas livré → attente dans la file (7 jours au plus),
//              refus d'écriture de la version → panne motivée → remboursé. Saisie sans cette valeur : code d'avant.
// =============================================================================

import { valeurInterrupteur } from '../config/interrupteurs.ts';
import type { Bloc, BlocVideo } from '../conversation/blocs.ts';
import { PanneModule, type ContexteExecution, type Prealable, type ResultatModule } from '../mission-carte/execution.ts';
import type { ClientMissionCarte } from '../mission-carte/port-supabase.ts';
import { portStudioServeur, type ClientStudioServeur, type PortStudioServeur } from '../rendu/fileStudioServeur.ts';
import { definitionDeclaree, qualiteRenduDeclaree, type DefinitionFilm, type QualiteRenduFilm } from '../rendu/qualiteRenduFilm.ts';
import { empreinteScenario, validerScenario, type ScenarioFilm } from '../../../../src/lib/studio/scenarioFilm.ts';
import { optionsFilmDepuisScenario } from '../../../../src/lib/studio/filmsChat.ts';
import type { IdentiteMission } from './identite.ts';
import { lirePont } from './pontProjet.ts';
import type { DelaisModuleLong, EtatTravail, ExecuteurLong } from './tranche.ts';
import { VERSION_N_M07, versionDeM07PourRendu } from './versionM07.ts';

export const INTERRUPTEUR_MISSION_FILM = 'COPILOT_MISSION_FILM';
/** Seule la valeur exacte « actif » allume le film en mission. */
export const missionFilmActive = (lire: (k: string) => string | undefined): boolean => valeurInterrupteur(lire, INTERRUPTEUR_MISSION_FILM) === 'actif';
export const MODULE_FILM = 'M15' as const;
/**
 * FILM-M15-QUALITE-1 — INTERRUPTEUR (ÉTEINT par défaut ; seule la valeur exacte « actif » l'allume) : M15 exige que le
 * worker DÉCLARE la qualité réelle du rendu (`qualite_rendu: 'finale'`). Allumé, un résultat sans `qualite_rendu`
 * (worker d'avant) est refusé (panne motivée → remboursé). Éteint : comportement d'avant pour un worker d'avant.
 * Indépendamment de l'interrupteur, `qualite_rendu: 'apercu'` est TOUJOURS refusé (film rendu en basse qualité par
 * réglage `WORKER_QUALITE_FILM=apercu`, jamais livré comme le film final ni débité).
 */
export const INTERRUPTEUR_FILM_QUALITE_EXIGEE = 'COPILOT_FILM_QUALITE_EXIGEE';
export const filmQualiteExigee = (lire: (k: string) => string | undefined): boolean => valeurInterrupteur(lire, INTERRUPTEUR_FILM_QUALITE_EXIGEE) === 'actif';
export { definitionDeclaree, qualiteRenduDeclaree, type QualiteRenduFilm } from '../rendu/qualiteRenduFilm.ts';
/**
 * Saisie de la mission qui porte le choix du devis : `{ empreinte: 'sf1-…', scenario: ScenarioFilm, conception_id?: uuid,
 * version_n?: entier ≥ 1 }` (FILM-PONT-ATELIER-1 : `version_n` = version de l'Atelier 3D choisie au devis, exige `conception_id`).
 */
export const CLE_SAISIE_FILM = 'film_scenario';

const JOUR = 24 * 3600_000;
/** Délais du film (D-F3) : 7 jours au total ; 24 h « en cours » sans nouvelles (le worker coupe lui-même un travail à 18 h). */
export const DELAIS_FILM: DelaisModuleLong = {
  livraisonMaxMs: 7 * JOUR,
  silenceMaxMs: JOUR,
  service: 'machine de rendu',
  phraseAttente: 'le film est calculé par la machine de rendu de Mimmoza (poste dédié) : il démarre dès qu’elle est allumée et libre ; aucun délai n’est garanti, remboursement automatique s’il n’est pas livré sous 7 jours.',
};

/** PARCOURS-INTEGRATION-6 : attente maximale de la version produite par M07 avant d'arrêter le film (délai propre : 7 jours, D-F3). */
export const ATTENTE_M07_FILM_MS = DELAIS_FILM.livraisonMaxMs;

const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/**
 * Même règle que `cheminDuClient` de rendu/executeurs.ts (recopiée pour ne pas embarquer les exécutants de rendu dans la
 * copie déployée de copilot-chat ; concordance testée) : chemin dans le dossier du client, sans remontée, ≤ 400 caractères.
 */
export function cheminDuClientFilm(chemin: unknown, userId: string): chemin is string {
  return typeof chemin === 'string' && chemin.startsWith(`${userId}/`) && !chemin.includes('..') && chemin.length <= 400;
}
const estObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

export interface ChoixFilm {
  readonly scenario: ScenarioFilm; readonly empreinte: string; readonly conceptionId: string | null;
  /** FILM-PONT-ATELIER-1 : numéro de la version de l'Atelier choisie au devis (null : saisie d'avant, dernière version). */
  readonly versionN: number | null;
  /** PARCOURS-INTEGRATION-6 : version choisie au devis = celle que M07 produira (`version_n: 'm07'`). Absent sinon. */
  readonly versionM07?: true;
}

/** Choix du devis lu SANS confiance dans les saisies de la mission. Pur. */
export function lireChoixFilm(saisies: Readonly<Record<string, unknown>> | undefined): { ok: true; choix: ChoixFilm } | { ok: false; raison: string } {
  const brut = saisies?.[CLE_SAISIE_FILM];
  if (!estObj(brut)) return { ok: false, raison: 'scénario du film non choisi au devis' };
  const v = validerScenario(brut.scenario);
  if (!v.ok) return { ok: false, raison: `scénario du devis illisible : ${v.erreurs.join(' ; ')}`.slice(0, 300) };
  if (v.corrections.length) return { ok: false, raison: 'scénario du devis modifié depuis le devis (corrections nécessaires)' };
  const empreinte = empreinteScenario(v.scenario);
  if (brut.empreinte !== empreinte) return { ok: false, raison: 'scénario du devis : empreinte différente de celle du devis' };
  const c = brut.conception_id;
  if (c !== undefined && c !== null && !(typeof c === 'string' && RE_UUID.test(c))) return { ok: false, raison: 'maquette du devis : identifiant de conception invalide' };
  // FILM-PONT-ATELIER-1 : version de l'Atelier choisie au devis (absente : comportement d'avant, à l'identique).
  const n = brut.version_n;
  // PARCOURS-INTEGRATION-6 : « Maquette produite par M07 (à venir) » — explicite, et sans conception (elle n'existe pas encore).
  if (n === VERSION_N_M07) {
    if (c !== undefined && c !== null) return { ok: false, raison: 'maquette du devis : « M07 (à venir) » ne porte pas de conception' };
    return { ok: true, choix: { scenario: v.scenario, empreinte, conceptionId: null, versionN: null, versionM07: true } };
  }
  if (n !== undefined && n !== null && !(Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 999_999 && typeof c === 'string')) {
    return { ok: false, raison: 'maquette du devis : version de l’Atelier 3D invalide' };
  }
  return { ok: true, choix: { scenario: v.scenario, empreinte, conceptionId: typeof c === 'string' ? c : null, versionN: typeof n === 'number' ? n : null } };
}

/**
 * Préalable de M15 (avant tout démarrage) : scénario choisi au devis, lisible et inchangé. Lève une PanneModule MOTIVÉE
 * (rien de montré → remboursé), sinon rend le choix à l'exécutant (`ContexteExecution.prealable.film`). Pur.
 */
export const prealableFilm: Prealable = ({ saisies }) => {
  const l = lireChoixFilm(saisies);
  if (!l.ok) return Promise.reject(new PanneModule(`préalable de M15 : ${l.raison}`));
  return Promise.resolve({ film: {
    scenario: l.choix.scenario, empreinte: l.choix.empreinte, conception_id: l.choix.conceptionId,
    ...(l.choix.versionN !== null ? { version_n: l.choix.versionN } : {}),
    ...(l.choix.versionM07 ? { version_n: VERSION_N_M07 } : {}),
  } });
};

const choixDuContexte = (c: ContexteExecution): ChoixFilm | null => {
  const f = c.prealable?.film;
  if (!estObj(f)) return null;
  const l = lireChoixFilm({ [CLE_SAISIE_FILM]: { scenario: f.scenario, empreinte: f.empreinte, conception_id: f.conception_id, version_n: f.version_n } });
  return l.ok ? l.choix : null;
};

/** Le résultat du worker est-il le FILM FINAL de CE travail ? (aperçu, chemin d'un autre travail ou d'un autre client → non) */
export function filmFinalDuTravail(resultat: Readonly<Record<string, unknown>>, userId: string, travailId: string, o: { readonly exigerQualite?: boolean } = {}): { ok: true; video: string; affiche: string | null; dureeS: number | null; avertissements: string[]; video4k: string | null; taille4kMo: number | null; qualiteRendu: QualiteRenduFilm; definition: DefinitionFilm | null } | { ok: false; raison: string } {
  if (resultat.qualite === 'apercu') return { ok: false, raison: 'la machine de rendu a rendu un APERÇU, pas le film final : rien n’est livré' };
  // FILM-M15-QUALITE-1 : qualité RÉELLE déclarée par le worker. « apercu » (réglage WORKER_QUALITE_FILM=apercu) : toujours
  // refusé ; non déclarée : refusée seulement interrupteur COPILOT_FILM_QUALITE_EXIGEE allumé (worker d'avant).
  const qualiteRendu = qualiteRenduDeclaree(resultat);
  if (qualiteRendu === 'apercu') return { ok: false, raison: 'la machine de rendu a rendu ce film en qualité APERÇU (basse définition, réglage de la machine), pas le film final : rien n’est livré' };
  if (o.exigerQualite && qualiteRendu !== 'finale') return { ok: false, raison: 'la machine de rendu n’a pas indiqué la qualité du film rendu (machine de rendu à mettre à jour) : le film final n’est pas garanti, rien n’est livré' };
  const dossier = `${userId}/${travailId}/`;
  const video = resultat.video_path;
  if (!cheminDuClientFilm(video, userId) || !video.startsWith(dossier) || !/\.mp4$/i.test(video)) return { ok: false, raison: 'film final introuvable dans le dossier du travail' };
  const a = resultat.poster_path;
  const affiche = cheminDuClientFilm(a, userId) && a.startsWith(dossier) ? a : null;
  const d = resultat.duree_s;
  const dureeS = typeof d === 'number' && Number.isFinite(d) && d >= 0 && d <= 36_000 ? d : null;
  const avertissements = Array.isArray(resultat.avertissements) ? resultat.avertissements.filter((x): x is string => typeof x === 'string').map((x) => x.slice(0, 300)).slice(0, 8) : [];
  // FILM-L5-1 — raccord FILM-WORKER-4K-1 : `video_path` reste le 1080p ; la 4K (`video_4k_path`, facultative) n'est gardée
  // que dans le dossier de CE travail, en .mp4, distincte du 1080p. Elle ne conditionne JAMAIS la livraison (le 1080p suffit).
  const v4 = resultat.video_4k_path;
  const video4k = cheminDuClientFilm(v4, userId) && v4.startsWith(dossier) && /\.mp4$/i.test(v4) && v4 !== video ? v4 : null;
  const t4 = resultat.video_4k_taille_mo;
  const taille4kMo = video4k && typeof t4 === 'number' && Number.isFinite(t4) && t4 > 0 && t4 <= 100_000 ? t4 : null;
  return { ok: true, video, affiche, dureeS, avertissements, video4k, taille4kMo, qualiteRendu, definition: definitionDeclaree(resultat) };
}

/** Exécutant long M15. Le port de la file est celui du serveur, au nom de l'identité de mission. */
export function executeurFilm(a: {
  readonly db: ClientMissionCarte; readonly identite: IdentiteMission; readonly port?: PortStudioServeur;
  /** FILM-M15-QUALITE-1 : lecture des interrupteurs (absente : tout éteint, comportement d'avant). */
  readonly lire?: (k: string) => string | undefined;
}): ExecuteurLong {
  const exigerQualite = a.lire ? filmQualiteExigee(a.lire) : false;
  const port = a.port ?? portStudioServeur(a.db as unknown as ClientStudioServeur, a.identite);
  let dernier: { id: string; empreinte: string | null } | null = null;
  return {
    delais: DELAIS_FILM,
    async enfiler(c: ContexteExecution, cle: string) {
      const choix = choixDuContexte(c);
      if (!choix) throw new PanneModule('scénario du devis non transmis à l’exécutant du film');
      // PARCOURS-INTEGRATION-6 : la version que M07 a écrite (pont), et elle seule ; attente / refus → versionM07.ts.
      if (choix.versionM07) {
        const choisie = await versionDeM07PourRendu({ db: a.db, identite: a.identite, port, c, module: 'M15', attenteMaxMs: ATTENTE_M07_FILM_MS });
        const options = { ...optionsFilmDepuisScenario(choix.scenario).options, scenario: choix.scenario };
        const r = await port.deposerFilm({ conception: choisie, options, cle, titre: choix.scenario.titre });
        return { travailId: r.job.id };
      }
      // Maquette à filmer : la conception du devis, sinon celle de la mission (pont), dans sa DERNIÈRE version enregistrée.
      const conceptionId = choix.conceptionId ?? (await lirePont(a.db, a.identite)).conceptionId ?? null;
      if (!conceptionId || !RE_UUID.test(conceptionId)) throw new PanneModule('aucune maquette à filmer : pas de conception rattachée à la mission');
      // FILM-PONT-ATELIER-1 (D-FM-2) : version CHOISIE au devis, relue chez le propriétaire ; introuvable → panne motivée
      // (rien de montré → remboursé), JAMAIS remplacée par une autre version.
      if (choix.versionN !== null) {
        const choisie = port.versionEnregistree ? await port.versionEnregistree(conceptionId, choix.versionN) : null;
        if (!choisie) throw new PanneModule(`la version ${choix.versionN} de l’Atelier 3D choisie au devis est introuvable chez le propriétaire : rien n’est filmé`);
        const options = { ...optionsFilmDepuisScenario(choix.scenario).options, scenario: choix.scenario };
        const r = await port.deposerFilm({ conception: choisie, options, cle, titre: choix.scenario.titre });
        return { travailId: r.job.id };
      }
      const version = await port.derniereVersion(conceptionId);
      if (!version) throw new PanneModule('aucune maquette à filmer : la conception n’a aucune version enregistrée dans l’Atelier 3D');
      const options = { ...optionsFilmDepuisScenario(choix.scenario).options, scenario: choix.scenario };
      const r = await port.deposerFilm({ conception: version, options, cle, titre: choix.scenario.titre });
      return { travailId: r.job.id };
    },
    async lire(travailId: string): Promise<EtatTravail | null> {
      const t = await port.lire(travailId);
      if (!t) return null;
      const sc = t.options && estObj(t.options.scenario) ? validerScenario(t.options.scenario) : null;
      dernier = { id: travailId, empreinte: sc && sc.ok ? empreinteScenario(sc.scenario) : null };
      return { statut: t.statut, progression: t.progression ?? null, etape: t.etape ?? null, erreur: t.erreur ?? null, resultat: t.resultat ?? null, majLe: t.maj_le ?? null };
    },
    finaliser(resultat) {
      if (!dernier) return Promise.reject(new PanneModule('travail du film inconnu à la livraison'));
      const f = filmFinalDuTravail(resultat, a.identite.userId, dernier.id, { exigerQualite });
      if (!f.ok) return Promise.reject(new PanneModule(f.raison));
      const video: BlocVideo = {
        type: 'video', livrableId: `film-${dernier.id}`.slice(0, 120), titre: 'Film du projet', statut: 'pret',
        media: { seau: 'studio-rendus', chemin: f.video }, ...(f.affiche ? { affiche: { seau: 'studio-rendus', chemin: f.affiche } } : {}),
        ...(f.dureeS !== null ? { dureeS: f.dureeS } : {}), origine: { type: 'studio_job', id: dernier.id }, resume: 'Film final du projet (MP4).',
      };
      const md = ['### Film du projet', 'Film final rendu par la machine de rendu de Mimmoza (MP4).',
        ...(f.avertissements.length ? ['', '**À savoir**', ...f.avertissements.map((x) => `- ${x}`)] : [])].join('\n');
      const blocs: Bloc[] = [video, { type: 'texte', markdown: md, resume: 'Film final livré.' }];
      return Promise.resolve({
        blocs, artefacts: [`studio-rendus:${f.video}`],
        donnees: { film: {
          // `qualite` = qualité COMMANDÉE (toujours le film final en mission ; lue par le site : 'apercu' → pas de lien). La
          // qualité RÉELLE du rendu est `qualite_rendu` (FILM-M15-QUALITE-1) : celle déclarée par le worker, sinon « non_indiquee ».
          travail_id: dernier.id, video_path: f.video, poster_path: f.affiche, duree_s: f.dureeS, empreinte_scenario: dernier.empreinte, qualite: 'finale',
          qualite_rendu: f.qualiteRendu,
          ...(f.definition ? { video_largeur: f.definition.largeur, video_hauteur: f.definition.hauteur, ...(f.definition.tailleMo !== null ? { video_taille_mo: f.definition.tailleMo } : {}) } : {}),
          // FILM-L5-1 : 4K livrée en plus (lue par le rapport de mission du site) ; absente : données d'avant, à l'identique.
          ...(f.video4k ? { video_4k_path: f.video4k, video_4k_taille_mo: f.taille4kMo } : {}),
        } },
      } satisfies ResultatModule);
    },
    async abandonner(travailId: string, raison: string) {
      return await port.annuler(travailId, raison);
    },
  };
}

