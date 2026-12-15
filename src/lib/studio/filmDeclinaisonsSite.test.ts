// src/lib/studio/filmDeclinaisonsSite.test.ts
// FILM-DECLINAISONS-1 (12/12/2026) — raccord des déclinaisons du film (9:16, affiche verticale, teaser) et libellé exact
// du film selon ce qui est livré (décision D2). Pur : aucun réseau, aucun navigateur.
// Lancement : node --test src/lib/studio/filmDeclinaisonsSite.test.ts
import { test } from 'node:test';
import * as na from 'node:assert/strict';
import {
  essaiLocalFilmActif, filmDeclinaisonsSiteActif, libelleFilmSelonLivraison, libelleLienDeclinaison, FILM_4K_SITE_ACTIF, FILM_DECLINAISONS_SITE_ACTIF,
} from './filmSite.ts';
import { lireFilmDeclinaisons, lireTravail } from './travauxLogique.ts';

const A = '11111111-1111-4111-8111-111111111111';
const J = '66666666-6666-4666-8666-666666666666';
const RESULTAT = {
  video_path: `${A}/${J}/film.mp4`, poster_path: `${A}/${J}/poster.jpg`, duree_s: 60, avertissements: [],
  video_9x16_path: `${A}/${J}/film-9x16.mp4`, video_9x16_taille_mo: 38.2, cadrage_9x16: 'camera', poster_9x16_path: `${A}/${J}/poster-9x16.jpg`,
  teaser_path: `${A}/${J}/teaser-15s.mp4`, teaser_duree_s: 15, teaser_taille_mo: 10.1,
};

// TOUT-EN-LIGNE-1 (À VALIDER PAR ALBÉ) : en production (build), la CONSTANTE seule décide.
test('interrupteurs : la constante décide en production ; essai local seulement en développement', () => {
  na.equal(typeof FILM_DECLINAISONS_SITE_ACTIF, 'boolean');
  na.equal(typeof FILM_4K_SITE_ACTIF, 'boolean');
  na.equal(filmDeclinaisonsSiteActif(undefined), FILM_DECLINAISONS_SITE_ACTIF);
  na.equal(filmDeclinaisonsSiteActif({ DEV: true, PROD: false, VITE_FILM_SITE_ESSAI_LOCAL: '1' }), true);
  na.equal(filmDeclinaisonsSiteActif({ DEV: false, PROD: true, VITE_FILM_SITE_ESSAI_LOCAL: '1' }), FILM_DECLINAISONS_SITE_ACTIF);
  na.equal(essaiLocalFilmActif({ DEV: true, PROD: false, VITE_FILM_SITE_ESSAI_LOCAL: '0' }), false);
});

test('lecture : éteint ⇒ rien ; allumé ⇒ chemins présents seulement, nombres lisibles ou null', () => {
  na.deepEqual(lireFilmDeclinaisons(RESULTAT, false), {});
  na.deepEqual(lireFilmDeclinaisons(RESULTAT, true), {
    video_9x16_path: `${A}/${J}/film-9x16.mp4`, video_9x16_taille_mo: 38.2, poster_9x16_path: `${A}/${J}/poster-9x16.jpg`,
    teaser_path: `${A}/${J}/teaser-15s.mp4`, teaser_duree_s: 15, teaser_taille_mo: 10.1,
  });
  // Teaser seul (9:16 refusé à l'envoi : clés retirées par le worker) ; affiche verticale sans vidéo verticale : ignorée.
  na.deepEqual(lireFilmDeclinaisons({ video_path: 'v', poster_9x16_path: 'p', teaser_path: 't', teaser_taille_mo: 'x' }, true), { teaser_path: 't', teaser_duree_s: null, teaser_taille_mo: null });
  // Jamais de lien qui pointe vers le film principal ; résultat d'avant : rien.
  na.deepEqual(lireFilmDeclinaisons({ video_path: 'v', video_9x16_path: 'v' }, true), {});
  na.deepEqual(lireFilmDeclinaisons({ video_path: 'v', poster_path: 'p', duree_s: 60 }, true), {});
});

// TOUT-EN-LIGNE-1 (À VALIDER PAR ALBÉ) : constante éteinte → résultat d'avant ; allumée → déclinaisons lues.
test('lireTravail (hors Vite, la constante décide) : résultat du film d’avant si éteinte, déclinaisons lues si allumée', () => {
  const t = lireTravail({ id: J, user_id: A, type: 'film', statut: 'termine', progression: 100, etape: 'Terminé', options: { duree_s: 60 }, resultat: RESULTAT, cree_le: '2026-12-12T10:00:00Z', maj_le: '2026-12-12T12:00:00Z' });
  na.ok(t);
  const r = t!.resultat as unknown as Record<string, unknown>;
  na.equal(r['video_path'], `${A}/${J}/film.mp4`);
  na.equal('video_9x16_path' in r, FILM_DECLINAISONS_SITE_ACTIF);
  na.equal('teaser_path' in r, FILM_DECLINAISONS_SITE_ACTIF);
});

test('libellés des liens', () => {
  na.equal(libelleLienDeclinaison('vertical', { tailleMo: 38.2 }), 'Format vertical 9:16 (38,2 Mo)');
  na.equal(libelleLienDeclinaison('vertical'), 'Format vertical 9:16');
  na.equal(libelleLienDeclinaison('teaser', { tailleMo: 10.1, dureeS: 15 }), 'Teaser 15 s (10,1 Mo)');
  na.equal(libelleLienDeclinaison('teaser', { tailleMo: null, dureeS: null }), 'Teaser');
  na.equal(libelleLienDeclinaison('affiche'), 'Affiche verticale');
});

test('D2 — libellé exact selon ce qui est livré : « 4K » retiré tant que la 4K n’est pas livrée', () => {
  na.equal(libelleFilmSelonLivraison('Film 60 s 4K', false), 'Film 60 s Full HD 1080p');
  na.equal(libelleFilmSelonLivraison('Film 60 s 4K', true), 'Film 60 s 4K');
  na.equal(libelleFilmSelonLivraison('Film 60 s supplémentaire (abonnés)', false), 'Film 60 s supplémentaire (abonnés)');
  na.equal(libelleFilmSelonLivraison('Film 4K 60 s', false), 'Film 60 s Full HD 1080p');
});
