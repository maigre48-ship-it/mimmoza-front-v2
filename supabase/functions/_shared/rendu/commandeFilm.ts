// supabase/functions/_shared/rendu/commandeFilm.ts
// =============================================================================
// MISSION-IMAGES-1 (15/12/2026) — FILM 60 s COMMANDÉ (payant) depuis la maquette 3D : règles PURES.
// -----------------------------------------------------------------------------
// Le film de la maquette passe aujourd'hui par `creerTravail` (studio_jobs, AUCUN débit). Ce module ajoute un film PAYANT,
// par le même circuit que les images (commande-image-v1, table rendu_commandes : réservation, PC d'Albé, règlement) :
//   · avec un BON de mission M15 (bonMission.ts) — interrupteur COPILOT_MISSION_RENDUS_MAQUETTE ;
//   · sans bon, SEULEMENT interrupteur COPILOT_FILM_MAQUETTE_PAYANT allumé (ÉTEINT : le film hors mission reste gratuit).
// Règles (celles de M15 en mission, FILM-MISSION-1) :
//   · « livré » = le MP4 FINAL de CE travail, dans le dossier du client ; un APERÇU n'est jamais livré ni débité ;
//     qualité non déclarée par le worker : refusée si COPILOT_FILM_QUALITE_EXIGEE est allumé (comme en mission) ;
//   · débit UNIQUE au livrable (forfait réservé) ; rien de livré → remboursement intégral ;
//   · 7 jours sans livraison → travail annulé et remboursé (D-F3), constaté au suivi.
// Une commande de film est une ligne rendu_commandes avec vues = ['film_60s'] et options.livrable = 'film'.
// =============================================================================
import { jetonsDepuisEur, moduleMission, prixModuleHT } from '../billing/catalogue.ts';
import { definitionDeclaree, qualiteRenduDeclaree, type QualiteRenduFilm } from './qualiteRenduFilm.ts';
import { valeurInterrupteur } from '../config/interrupteurs.ts';

type Obj = Record<string, unknown>;

export const CODE_MODULE_FILM = 'M15';
export const LIVRABLE_FILM = 'film';
/** Délai de livraison d'un rendu commandé par bon ou d'un film payant : 7 jours, puis remboursement (D-F3). */
export const DELAI_LIVRAISON_RENDU_MS = 7 * 24 * 3600_000;

/** Prix du film au catalogue en vigueur (M15, une unité), en jetons ; 0 si M15 est absent. */
export function jetonsFilm(): number {
  const m = moduleMission(CODE_MODULE_FILM);
  return m ? jetonsDepuisEur(prixModuleHT(m, 1)) : 0;
}
export function htFilm(): number {
  const m = moduleMission(CODE_MODULE_FILM);
  return m ? prixModuleHT(m, 1) : 0;
}

/** Ambiance du film (la file des films connaît « jour » et « fin de journée » ; le crépuscule devient fin de journée). */
export const ambianceFilmCommande = (a: string): 'jour' | 'fin_de_journee' => (a === 'jour' ? 'jour' : 'fin_de_journee');

/** Options du travail « film » commandé (mêmes valeurs que optionsFilmPro du site ; qualité finale imposée). */
export function optionsFilmCommande(p: { ambiance: string; interieurs: boolean }): Obj {
  return { livrable: LIVRABLE_FILM, duree_s: 60, ambiance: ambianceFilmCommande(p.ambiance), format: '16:9', interieurs: p.interieurs, musique: true, qualite: 'finale' };
}

export const estCommandeFilm = (options: Obj | null | undefined): boolean => options?.['livrable'] === LIVRABLE_FILM;

const dansDossier = (c: unknown, userId: string, dossier: string): c is string =>
  typeof c === 'string' && c.startsWith(`${userId}/`) && c.startsWith(dossier) && !c.includes('..') && c.length <= 400;

/**
 * Le résultat du worker est-il le FILM FINAL de ce travail ? (même règle que filmFinalDuTravail de M15 en mission :
 * aperçu refusé, qualité exigée selon l'interrupteur, MP4 dans le dossier du travail du client). Pur.
 */
export function filmLivreDuTravail(resultat: unknown, userId: string, travailId: string, o: { readonly exigerQualite?: boolean } = {}):
  { ok: true; video: string; affiche: string | null; qualiteRendu: QualiteRenduFilm; definition: string | null } | { ok: false; raison: string } {
  const r = resultat && typeof resultat === 'object' && !Array.isArray(resultat) ? resultat as Obj : {};
  if (r['qualite'] === 'apercu') return { ok: false, raison: 'la machine de rendu a rendu un aperçu, pas le film final : rien n’est livré ni débité' };
  const q = qualiteRenduDeclaree(r);
  if (q === 'apercu') return { ok: false, raison: 'film rendu en qualité aperçu (réglage de la machine), pas le film final : rien n’est livré ni débité' };
  if (o.exigerQualite && q !== 'finale') return { ok: false, raison: 'la machine de rendu n’a pas indiqué la qualité du film : le film final n’est pas garanti, rien n’est débité' };
  const dossier = `${userId}/${travailId}/`;
  const video = r['video_path'];
  if (!dansDossier(video, userId, dossier) || !/\.mp4$/i.test(video)) return { ok: false, raison: 'film final introuvable dans le dossier du travail' };
  const a = r['poster_path'];
  const d = definitionDeclaree(r);
  return { ok: true, video, affiche: dansDossier(a, userId, dossier) ? a : null, qualiteRendu: q, definition: d ? `${d.largeur}×${d.hauteur}` : null };
}

/** Règlement d'une commande de film : forfait réservé si le film final est livré, sinon 0 (remboursement intégral). */
export function reglementFilm(p: { statut: 'termine' | 'echec' | 'annule'; livre: boolean; jetonsReserves: number }): { statut: 'livree' | 'echec' | 'annulee'; jetonsFactures: number } {
  if (p.statut === 'termine' && p.livre) return { statut: 'livree', jetonsFactures: p.jetonsReserves };
  return { statut: p.statut === 'annule' ? 'annulee' : 'echec', jetonsFactures: 0 };
}

export interface LivraisonFilm {
  texte: string;
  legende: string;
  nature: string;
  images: { vue: string; libelle: string; url: string; legende: string }[];
  film: { url: string; affiche: string | null } | null;
}

export const LEGENDE_FILM = 'Film du projet — rendu non contractuel';
export const NATURE_FILM = 'Film de synthèse calculé à partir de la maquette 3D du projet : ce n’est pas une prise de vue réelle.';

/** Message de livraison d'un film commandé (markdown, sans nom d'outil interne). */
export function messageLivraisonFilm(p: { statut: 'livree' | 'echec' | 'annulee'; url: string | null; affiche: string | null; jetonsFactures: number; jetonsReserves: number; raison?: string | null }): LivraisonFilm {
  const lignes: string[] = [];
  if (p.statut === 'livree' && p.url) {
    lignes.push('Votre film de 60 s est prêt.', '', `[Télécharger le film (MP4)](${p.url})`, '', NATURE_FILM, `${p.jetonsFactures} jetons débités.`);
  } else {
    lignes.push(p.statut === 'annulee' ? 'La commande du film a été annulée avant livraison.' : `Le film n’a pas été livré${p.raison ? ` : ${p.raison}` : ''}.`,
      `Les ${p.jetonsReserves} jetons réservés vous ont été intégralement rendus.`);
  }
  return { texte: lignes.join('\n'), legende: LEGENDE_FILM, nature: NATURE_FILM, images: [], film: p.statut === 'livree' && p.url ? { url: p.url, affiche: p.affiche } : null };
}

/** Interrupteur COPILOT_FILM_QUALITE_EXIGEE lu par commande-image-v1 (même nom que filmMission.ts, sans l'importer). */
export const filmQualiteExigeeServeur = (lire: (k: string) => string | undefined): boolean => valeurInterrupteur(lire, 'COPILOT_FILM_QUALITE_EXIGEE') === 'actif';
