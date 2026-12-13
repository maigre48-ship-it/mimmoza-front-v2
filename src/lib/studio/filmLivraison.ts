// src/lib/studio/filmLivraison.ts
// =============================================================================
// IMAGES-FILM-1 (12/12/2026) — CE QUI EST RÉELLEMENT LIVRÉ pour un film : définition du fichier et qualité du rendu,
// lues dans le résultat du worker (`studio_jobs.resultat`), jamais supposées.
//
// Constats (AUDIT-MODULES-3 § 3.5, ESSAI-FILM-L0 § 0, FILM-ESSAI-1) :
//   · le catalogue annonce « Film 60 s 4K » ; le film livré est en 1080p (worker sans la 4K, `WORKER_VIDEO_4K` éteint) ;
//   · `WORKER_QUALITE_FILM=apercu` ferait rendre le film COMPLET en basse qualité : le résultat du worker ne le dit pas
//     (`qualite: 'apercu'` n'est écrit que pour un aperçu DEMANDÉ), le site l'afficherait comme un film final.
//
// Ce module ne change NI le libellé NI le prix du catalogue (décision d'Albé en attente). Il prépare le changement :
//   · DEFINITION_FILM_ANNONCEE : constante UNIQUE du site pour la définition annoncée (aujourd'hui « 4K », comme le
//     libellé du catalogue). Le jour où Albé tranche pour « 1080p », c'est la seule valeur à changer ici (le libellé du
//     catalogue, lui, se change dans Administration › Tarifs) ; la note d'écart disparaît alors d'elle-même.
//   · champs LUS s'ils existent (à ajouter côté worker, voir le rapport IMAGES-FILM-1) :
//       `video_largeur`, `video_hauteur` (pixels mesurés sur film.mp4), `video_taille_mo`,
//       `qualite_rendu` (« finale » | « apercu » : réglage réellement appliqué au rendu complet).
//     Absents : « non indiquée par la machine de rendu » — aucune définition n'est inventée.
// Interrupteur du site : FILM_LIVRAISON_REELLE_SITE_ACTIF (filmSite.ts), ÉTEINT par défaut.
// Pur : aucun réseau, aucune horloge, aucun import.
// =============================================================================

/** Définition annoncée par le catalogue pour le film (libellé « Film 60 s 4K »). CONSTANTE UNIQUE du site. */
export const DEFINITION_FILM_ANNONCEE: '4K' | '1080p' = '4K';

/** Côté court (pixels) de la définition annoncée. */
export const COTE_COURT_ANNONCE: Record<'4K' | '1080p', number> = { '4K': 2160, '1080p': 1080 };

export type QualiteRenduFilm = 'finale' | 'apercu';

/** Ce que le résultat du worker dit du fichier livré (null = non indiqué). */
export interface LivraisonFilm {
  readonly largeur: number | null;
  readonly hauteur: number | null;
  readonly tailleMo: number | null;
  /** Qualité du rendu dite par le worker : `qualite_rendu`, sinon `qualite: 'apercu'` (aperçu demandé) ; null : non dite. */
  readonly qualiteRendu: QualiteRenduFilm | null;
}

const estObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const pixels = (v: unknown): number | null => (typeof v === 'number' && Number.isInteger(v) && v >= 16 && v <= 16384 ? v : null);

/** Lecture tolérante du résultat d'un film ; jamais de valeur complétée. */
export function lireLivraisonFilm(resultat: unknown): LivraisonFilm {
  const r = estObj(resultat) ? resultat : {};
  const l = pixels(r.video_largeur);
  const h = pixels(r.video_hauteur);
  const t = r.video_taille_mo;
  const q = r.qualite_rendu === 'finale' || r.qualite_rendu === 'apercu' ? r.qualite_rendu : r.qualite === 'apercu' ? 'apercu' : null;
  return {
    // Une seule des deux cotes ne dit pas la définition : les deux ou rien.
    largeur: l !== null && h !== null ? l : null,
    hauteur: l !== null && h !== null ? h : null,
    tailleMo: typeof t === 'number' && Number.isFinite(t) && t > 0 ? t : null,
    qualiteRendu: q,
  };
}

/** Nom courant d'une définition d'après son côté court (« 1080p », « 4K (2160p) »). */
export function nomDefinition(largeur: number, hauteur: number): string {
  const court = Math.min(largeur, hauteur);
  return court >= 2160 ? `4K (${court}p)` : `${court}p`;
}

export const PHRASE_DEFINITION_NON_INDIQUEE = 'Définition du fichier : non indiquée par la machine de rendu.';

/** « Définition du fichier : 1920 × 1080 (1080p) · 38,4 Mo. » — ou la phrase « non indiquée ». */
export function phraseDefinitionFilm(l: LivraisonFilm): string {
  if (l.largeur === null || l.hauteur === null) return PHRASE_DEFINITION_NON_INDIQUEE;
  const taille = l.tailleMo !== null ? ` · ${l.tailleMo.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Mo` : '';
  return `Définition du fichier : ${l.largeur} × ${l.hauteur} (${nomDefinition(l.largeur, l.hauteur)})${taille}.`;
}

/**
 * Note d'écart avec le catalogue : seulement si la définition du fichier est CONNUE, inférieure à la définition annoncée
 * et qu'aucune copie à la définition annoncée n'accompagne le film (`copie4k`). Inconnue : rien n'est affirmé.
 */
export function noteEcartCatalogue(l: LivraisonFilm, copie4k: boolean, annoncee: '4K' | '1080p' = DEFINITION_FILM_ANNONCEE): string | null {
  if (l.largeur === null || l.hauteur === null || copie4k) return null;
  const court = Math.min(l.largeur, l.hauteur);
  if (court >= COTE_COURT_ANNONCE[annoncee]) return null;
  return `Le catalogue annonce un film ${annoncee} : ce fichier est en ${nomDefinition(l.largeur, l.hauteur)}, sans copie ${annoncee}.`;
}

export const ALERTE_APERCU_NON_DEMANDE =
  'Ce film a été rendu en qualité APERÇU par la machine de rendu (basse définition), alors qu’un film final était demandé. ' +
  'Ce n’est pas le film final : demandez à Mimmo de relancer le rendu.';
export const NOTE_APERCU_DEMANDE = 'Aperçu du film (court, basse définition, sans musique) : ce n’est pas le film final.';

export interface VueLivraisonFilm {
  /** Titre de remplacement de la carte quand le film n'est PAS final ; null : titre habituel. */
  readonly titre: string | null;
  readonly definition: string;
  /** Aperçu demandé (note) ou aperçu NON demandé (alerte) ; null : rendu final ou qualité non dite. */
  readonly note: string | null;
  readonly alerte: string | null;
  readonly ecart: string | null;
  /** Vrai si le film peut être présenté comme le film final (qualité « finale » dite, ou non dite et aperçu non demandé). */
  readonly final: boolean;
}

/**
 * Vue de la livraison d'un film TERMINÉ. `livraison` : lecture du résultat du worker (`lireLivraisonFilm`) ; `options` :
 * options du travail (`qualite: 'apercu'` = aperçu demandé par le client) ; `copie4k` : une copie 4K accompagne le film.
 */
export function vueLivraisonFilm(o: { readonly livraison: LivraisonFilm; readonly options?: unknown; readonly copie4k?: boolean }): VueLivraisonFilm {
  const l = o.livraison;
  const demande = estObj(o.options) && o.options.qualite === 'apercu';
  const apercu = l.qualiteRendu === 'apercu' || demande;
  const nonDemande = l.qualiteRendu === 'apercu' && !demande;
  return {
    titre: nonDemande ? 'Film — rendu en qualité aperçu (pas le film final)' : apercu ? 'Aperçu du film — prêt' : null,
    definition: phraseDefinitionFilm(l),
    note: apercu && !nonDemande ? NOTE_APERCU_DEMANDE : null,
    alerte: nonDemande ? ALERTE_APERCU_NON_DEMANDE : null,
    // Un aperçu n'est pas le produit du catalogue : aucun écart n'est dit pour lui.
    ecart: apercu ? null : noteEcartCatalogue(l, o.copie4k === true),
    final: !apercu,
  };
}
