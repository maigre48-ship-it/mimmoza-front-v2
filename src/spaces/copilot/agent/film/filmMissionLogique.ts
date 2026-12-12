// src/spaces/copilot/agent/film/filmMissionLogique.ts
// =============================================================================
// FILM-L5-1 (lot L6, interface) — ÉTAT DU FILM (M15) d'une mission à la carte, pour le rapport de mission.
// Lu sans confiance dans deux sources que le navigateur peut lire sous l'identité de l'utilisateur (RLS) :
//   · la ligne M15 de `agent_mission_modules` (statut facturable, raison, jetons remboursés) — c'est ELLE qui dit
//     « livré » ou « remboursé » (tenue par les RPC MC-0) ;
//   · le point de reprise `agent_missions.etat.mission_file.modules.M15` (travail du worker, puis données du film livré :
//     `video_path` = MP4 final 1080p, `poster_path`, `duree_s`, `video_4k_path` facultatif).
// « Livré » = le MP4 FINAL (décision d'Albé) : un module « livré » sans chemin de MP4 lisible n'affiche aucun lecteur.
// Module PUR : aucun réseau, aucune horloge.
// =============================================================================

export const CODE_FILM = 'M15';

/** Phrase d'attente (règle FILM-MISSION-1 : 7 jours au plus, remboursement automatique sinon). */
export const PHRASE_ATTENTE_FILM =
  'Rendu en cours sur le poste de production, jusqu’à 7 jours. Le film s’affichera ici dès qu’il sera prêt ; ' +
  's’il n’est pas livré sous 7 jours, il vous est remboursé automatiquement.';

/** Ligne de `agent_mission_modules` (colonnes lues). */
export interface LigneModuleFilm {
  readonly statut: string;
  readonly raison: string | null;
  readonly jetons_rembourses: number;
}

export type VueFilmMission =
  | { readonly etat: 'absent' }
  | { readonly etat: 'attente'; readonly phrase: string; readonly detail: string | null; readonly progression: number | null }
  | {
    readonly etat: 'livre'; readonly video: string; readonly affiche: string | null; readonly dureeS: number | null;
    readonly video4k: string | null; readonly taille4kMo: number | null;
  }
  | { readonly etat: 'livre_sans_lien' }
  | { readonly etat: 'rembourse'; readonly raison: string; readonly jetons: number }
  | { readonly etat: 'echec'; readonly raison: string };

const estObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const texte = (v: unknown, max = 400): string | null => (typeof v === 'string' && v.trim() && v.length <= max ? v.trim() : null);
const cheminMp4 = (v: unknown): string | null => {
  const c = texte(v);
  return c && !c.includes('..') && /\.mp4$/i.test(c) ? c : null;
};
const raisonNette = (r: string | null): string => (r ?? '').replace(/\s+/g, ' ').trim().slice(0, 300) || 'raison non précisée';

/** Lecture tolérante d'une ligne `agent_mission_modules` ; null si illisible. */
export function lireLigneFilm(brut: unknown): LigneModuleFilm | null {
  if (!estObj(brut) || typeof brut.statut !== 'string') return null;
  const j = brut.jetons_rembourses;
  return { statut: brut.statut, raison: typeof brut.raison === 'string' ? brut.raison : null, jetons_rembourses: typeof j === 'number' && Number.isFinite(j) && j > 0 ? j : 0 };
}

/** État affiché du film d'une mission. `suivi` = `etat.mission_file.modules.M15` (jsonb, peut manquer). */
export function vueFilmMission(ligne: LigneModuleFilm | null, suivi: unknown): VueFilmMission {
  if (!ligne) return { etat: 'absent' };
  const s = estObj(suivi) ? suivi : {};
  const st = ligne.statut;
  if (st === 'livre') {
    const res = estObj(s.resultat) ? s.resultat : {};
    const film = estObj(res.donnees) && estObj(res.donnees.film) ? res.donnees.film : null;
    const video = film ? cheminMp4(film.video_path) : null;
    if (!film || !video || film.qualite === 'apercu') return { etat: 'livre_sans_lien' };
    const v4 = cheminMp4(film.video_4k_path);
    const t4 = film.video_4k_taille_mo;
    const d = film.duree_s;
    return {
      etat: 'livre', video, affiche: texte(film.poster_path), dureeS: typeof d === 'number' && Number.isFinite(d) && d > 0 ? d : null,
      video4k: v4 && v4 !== video ? v4 : null,
      taille4kMo: v4 && v4 !== video && typeof t4 === 'number' && Number.isFinite(t4) && t4 > 0 ? t4 : null,
    };
  }
  if (st === 'rembourse' || ((st === 'echec' || st === 'retire' || st === 'annule') && ligne.jetons_rembourses > 0)) {
    return { etat: 'rembourse', raison: raisonNette(ligne.raison), jetons: ligne.jetons_rembourses };
  }
  if (st === 'echec' || st === 'retire' || st === 'annule') return { etat: 'echec', raison: raisonNette(ligne.raison) };
  // devis, en_attente, en_cours, attente_utilisateur : le film est attendu.
  const t = estObj(s.travail) ? s.travail : null;
  if (st === 'en_cours' && t) {
    const p = t.progression;
    const enFile = t.etat === 'attente_moteur';
    return {
      etat: 'attente', phrase: PHRASE_ATTENTE_FILM,
      detail: enFile ? 'En file d’attente : le poste de production n’a pas encore pris le rendu.' : texte(t.libelle, 200),
      progression: !enFile && typeof p === 'number' && Number.isFinite(p) ? Math.max(0, Math.min(100, Math.round(p))) : null,
    };
  }
  return {
    etat: 'attente', phrase: PHRASE_ATTENTE_FILM,
    detail: st === 'en_cours' ? 'Préparation du rendu.' : 'Le rendu commencera quand la maquette 3D de la mission sera prête.',
    progression: null,
  };
}

/**
 * IMAGES-FILM-1 — identifiant du travail `studio_jobs` du film LIVRÉ (`donnees.film.travail_id`), pour relire dans son
 * résultat la définition réelle du fichier et la qualité du rendu (filmLivraison.ts) ; null s'il n'est pas lisible.
 */
export function travailDuFilmLivre(suivi: unknown): string | null {
  const s = estObj(suivi) ? suivi : {};
  const res = estObj(s.resultat) ? s.resultat : {};
  const film = estObj(res.donnees) && estObj(res.donnees.film) ? res.donnees.film : null;
  const id = film ? film.travail_id : null;
  return typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) ? id : null;
}

/** Titre de la section du rapport. */
export function titreFilmMission(v: VueFilmMission): string {
  if (v.etat === 'livre' || v.etat === 'livre_sans_lien') return 'Film du projet — prêt';
  if (v.etat === 'rembourse') return 'Film du projet — remboursé';
  if (v.etat === 'echec') return 'Film du projet — non livré';
  return 'Film du projet — rendu en cours';
}

/** Durée lisible (« 1 min 02 s », « 45 s »). */
export function dureeLisible(s: number | null): string | null {
  if (s === null) return null;
  const r = Math.round(s);
  return r >= 60 ? `${Math.floor(r / 60)} min ${String(r % 60).padStart(2, '0')} s` : `${r} s`;
}

/**
 * La section « Film du projet » a-t-elle sa place dans le rapport de cette mission ? Seulement interrupteur du site allumé
 * (`missionFilmSiteActif()`, passé en paramètre) et pour une mission à la carte (la seule qui vend M15). La section ne
 * montre rien tant que la mission n'a pas de ligne M15.
 */
export function filmMissionAffichable(m: { readonly type?: string | null }, actif: boolean): boolean {
  return actif && m.type === 'mission_carte';
}
