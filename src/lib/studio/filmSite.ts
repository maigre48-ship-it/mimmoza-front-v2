// src/lib/studio/filmSite.ts
// =============================================================================
// FILM-L5-1 (10/12/2026) — INTERRUPTEURS DU SITE pour le film de la mission (M15) et pour la 4K du worker.
//
//   · FILM_4K_SITE_ACTIF   : raccord de la 4K livrée par le worker (branche Studio film-worker-4k-1 : `video_4k_path`,
//                            `video_4k_taille_mo` dans studio_jobs.resultat ; `video_path` reste le 1080p) — lecture du
//                            résultat (travauxLogique.ts), lien « Télécharger en 4K » de la carte de suivi
//                            (CarteSuiviRendu.tsx), film 4K dans le manifeste du Dossier 3D (dossierClientLogique.ts).
//   · MISSION_FILM_SITE_ACTIF : film de la mission à la carte dans le rapport de mission (RapportMission.tsx) : vidéo
//                            1080p par URL signée, lien 4K s'il existe, attente (jusqu'à 7 jours), remboursement motivé.
// ÉTEINTS (false) : le site se comporte exactement comme avant (aucune lecture, aucun affichage de plus).
// Allumage d'ESSAI en développement LOCAL seulement (même règle que FILM-VISITE-2, `chaineRendusOptionsActives`) : serveur
// de développement de Vite (`DEV === true`, `PROD !== true`, donc jamais dans un `vite build`) ET la valeur exacte « 1 » de
// `VITE_FILM_SITE_ESSAI_LOCAL` dans `.env.development.local`. Les constantes seules décident pour la production.
// Pur : aucun réseau, aucune horloge.
// =============================================================================

export const FILM_4K_SITE_ACTIF = false;
export const MISSION_FILM_SITE_ACTIF = false;
/**
 * IMAGES-FILM-1 (12/12/2026) — définition RÉELLE du fichier livré et qualité du rendu (aperçu signalé, jamais présenté
 * comme le film final) sur la carte de suivi du chat et dans le rapport de mission (filmLivraison.ts). ÉTEINT : rien de
 * plus n'est lu ni affiché. Même allumage d'essai local que les deux autres (`VITE_FILM_SITE_ESSAI_LOCAL=1`).
 */
export const FILM_LIVRAISON_REELLE_SITE_ACTIF = false;
/**
 * FILM-DECLINAISONS-1 (12/12/2026) — raccord des DÉCLINAISONS livrées par le worker (branche Studio film-declinaisons-1,
 * `WORKER_FILM_DECLINAISONS`) : `video_9x16_path` (+ `video_9x16_taille_mo`), `poster_9x16_path`, `teaser_path`
 * (+ `teaser_duree_s`, `teaser_taille_mo`) dans studio_jobs.resultat, fichiers dans le même dossier que film.mp4.
 * Lecture du résultat (travauxLogique.ts) et liens signés au clic dans la carte de suivi (CarteSuiviRendu.tsx).
 * ÉTEINT : aucune lecture, aucun lien de plus (le site se comporte exactement comme avant).
 */
export const FILM_DECLINAISONS_SITE_ACTIF = false;

/** Variables lues pour l'allumage d'essai (forme de `import.meta.env` de Vite ; champs lus seulement). */
export interface EnvEssaiFilm {
  readonly DEV?: unknown;
  readonly PROD?: unknown;
  readonly VITE_FILM_SITE_ESSAI_LOCAL?: unknown;
}

/** `import.meta.env` de Vite ; undefined hors Vite (tests `node --test`, Deno) : rien n'est allumé. */
function envVite(): EnvEssaiFilm | undefined {
  try {
    return (import.meta as unknown as { env?: EnvEssaiFilm }).env;
  } catch {
    return undefined;
  }
}

/** Essai local en développement (jamais en production). */
export function essaiLocalFilmActif(env: EnvEssaiFilm | undefined = envVite()): boolean {
  return !!env && env.DEV === true && env.PROD !== true && env.VITE_FILM_SITE_ESSAI_LOCAL === '1';
}

/** Raccord de la 4K actif : constante du code (production) OU essai local en développement. */
export function film4kSiteActif(env: EnvEssaiFilm | undefined = envVite()): boolean {
  return FILM_4K_SITE_ACTIF || essaiLocalFilmActif(env);
}

/** Film de la mission dans le rapport actif : constante du code (production) OU essai local en développement. */
export function missionFilmSiteActif(env: EnvEssaiFilm | undefined = envVite()): boolean {
  return MISSION_FILM_SITE_ACTIF || essaiLocalFilmActif(env);
}

/** Définition réelle et qualité du film livré affichées : constante du code (production) OU essai local en développement. */
export function filmLivraisonReelleSiteActif(env: EnvEssaiFilm | undefined = envVite()): boolean {
  return FILM_LIVRAISON_REELLE_SITE_ACTIF || essaiLocalFilmActif(env);
}

/** Raccord des déclinaisons (9:16, teaser) actif : constante du code (production) OU essai local en développement. */
export function filmDeclinaisonsSiteActif(env: EnvEssaiFilm | undefined = envVite()): boolean {
  return FILM_DECLINAISONS_SITE_ACTIF || essaiLocalFilmActif(env);
}

const mo = (t: number | null | undefined): string | null =>
  typeof t === 'number' && Number.isFinite(t) && t > 0 ? `${t.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Mo` : null;

/** Libellés des liens des déclinaisons (« Format vertical 9:16 (38,2 Mo) », « Teaser 15 s (10,1 Mo) », « Affiche verticale »). Pur. */
export function libelleLienDeclinaison(genre: 'vertical' | 'teaser' | 'affiche', o: { readonly tailleMo?: number | null; readonly dureeS?: number | null } = {}): string {
  const t = mo(o.tailleMo);
  if (genre === 'affiche') return 'Affiche verticale';
  if (genre === 'vertical') return `Format vertical 9:16${t ? ` (${t})` : ''}`;
  const d = typeof o.dureeS === 'number' && Number.isFinite(o.dureeS) && o.dureeS > 0 ? Math.round(o.dureeS) : null;
  return `Teaser${d ? ` ${d} s` : ''}${t ? ` (${t})` : ''}`;
}

/**
 * FILM-DECLINAISONS-1 — décision D2 (« Film 60 s 4K » alors que le client reçoit du 1080p). Libellé EXACT d'un acte de
 * film selon ce qui est réellement livré : 4K livrée (raccord allumé) ⇒ libellé du catalogue inchangé ; sinon la mention
 * « 4K » est retirée et remplacée par « Full HD 1080p ». Libellé sans « 4K » : inchangé. Pur. Pas branché : à appeler là où
 * le libellé est affiché (grille.ts, `aLActe` film_60s), au choix d'Albé (journal FILM-DECLINAISONS-1, D2).
 */
export function libelleFilmSelonLivraison(libelle: string, livre4k: boolean): string {
  if (livre4k || !/\b4K\b/.test(libelle)) return libelle;
  return `${libelle.replace(/\s*\b4K\b/g, '').replace(/\s{2,}/g, ' ').trim()} Full HD 1080p`;
}

/** Libellé du lien 4K (« Télécharger en 4K (312,4 Mo) » ; taille inconnue : sans taille). Pur. */
export function libelleLien4k(tailleMo: number | null | undefined): string {
  return typeof tailleMo === 'number' && Number.isFinite(tailleMo) && tailleMo > 0
    ? `Télécharger en 4K (${tailleMo.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Mo)`
    : 'Télécharger en 4K';
}
