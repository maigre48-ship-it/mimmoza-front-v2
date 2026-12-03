// src/lib/studio/film/renduFilmSimule.ts
// =============================================================================
// FILM-1 (03/12/2026) — BOUCHON DU RENDU. Aucun service payant, aucune ferme de rendu, aucun appel réseau : le rendu
// du film est SIMULÉ. Le bouchon contrôle la séquence, compte les images qu'il FAUDRAIT calculer (donnée exacte, tirée
// de la séquence) et rend un résultat explicitement marqué `simule: true`, sans vidéo ni affiche (jamais de faux
// chemin, jamais de durée de calcul inventée).
//
// Point de branchement futur : implémenter `ExecuteurRenduFilm` (ex. dépôt d'un travail « film » dans la file
// `studio_jobs` lue par la machine de rendu du fondateur, contrat docs/studio/CONTRAT_FILM_VISITE.md). Tant que ce
// n'est pas décidé, seul `executeurSimule` existe.
// =============================================================================
import { verifierSequence, type SequenceFilm } from './sequenceUnreal.ts';
import type { ElementOmisFilm } from './photorealismeFilm.ts';

export interface ResultatRenduFilm {
  statut: 'simule';
  simule: true;
  video_path: null;
  poster_path: null;
  duree_s: number;
  images_a_calculer: number;
  plans: number;
  plans_places_par_le_studio: number;
  elements_omis: ElementOmisFilm[];
  avertissements: string[];
  message: string;
}

export interface ExecuteurRenduFilm { nom: string; lancer(sequence: SequenceFilm): ResultatRenduFilm }

export const executeurSimule: ExecuteurRenduFilm = {
  nom: 'simulation',
  lancer(sequence) {
    const studio = sequence.plans.filter((p) => p.calcul === 'studio').length;
    return {
      statut: 'simule', simule: true, video_path: null, poster_path: null, duree_s: sequence.duree_s, images_a_calculer: sequence.images_total,
      plans: sequence.plans.length, plans_places_par_le_studio: studio, elements_omis: sequence.photorealisme.elements_omis,
      avertissements: ['Rendu simulé : aucun calcul d’images n’a été lancé.'],
      message: `Rendu simulé : la séquence de ${sequence.plans.length} plans (${sequence.images_total} images à ${sequence.images_par_seconde} images/s) est prête, aucune vidéo n’a été calculée.`,
    };
  },
};

/** Contrôle la séquence puis la confie à l'exécuteur (par défaut : la simulation). */
export function lancerRenduFilm(sequence: SequenceFilm, executeur: ExecuteurRenduFilm = executeurSimule): { ok: true; resultat: ResultatRenduFilm } | { ok: false; erreurs: string[] } {
  const erreurs = verifierSequence(sequence);
  if (erreurs.length) return { ok: false, erreurs };
  return { ok: true, resultat: executeur.lancer(sequence) };
}
