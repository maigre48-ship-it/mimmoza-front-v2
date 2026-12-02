// supabase/functions/_shared/urbanisme/gabarit.test.ts — URBA-2 : bandes de constructibilité, hauteur relative à la voie.
import * as na from 'node:assert/strict';
import { extraireGabarit } from './gabarit.ts';
import { PAGES_EST_ENSEMBLE } from './fixtures/jeux.ts';

const DOC = { libelle: 'PLU FICTIF', url: 'https://www.geoportail-urbanisme.gouv.fr/api/document/x/files/reglement.pdf' };

Deno.test('PLUi Est Ensemble (texte RÉEL, fiches d’indices) : bande principale de 18 m, lue sur les pages thématiques', () => {
  const pages = [237, 263].map((p) => ({ page: p, texte: PAGES_EST_ENSEMBLE[p] }));
  const g = extraireGabarit({ pages, document: DOC, pagesThematiques: [237, 263] });
  na.equal(g.bandes.length, 1);
  na.deepEqual([g.bandes[0].nom, g.bandes[0].profondeur_m], ['principale', 18]);
  na.equal(g.bandes[0].citation.page, 237); na.match(g.bandes[0].citation.lien!, /#page=237$/);
  na.equal(g.hauteur_voie, null);
  // Sans pages thématiques (aucun titre d'article) : rien n'est lu — jamais deviné.
  na.equal(extraireGabarit({ pages, document: DOC }).bandes.length, 0);
});

Deno.test('hauteur relative à la voie (FICTIF) : formule « H ≤ L + 2 m » et forme rédigée ; exception listée', () => {
  const g = extraireGabarit({ document: DOC, pages: [
    { page: 30, texte: 'ARTICLE UA 10 - Hauteur maximale des constructions\nLa hauteur des constructions ne peut excéder 18 mètres. En bordure de voie, la hauteur de la façade est limitée : H ≤ L + 2 m.\nToutefois, à l’angle de deux voies, la hauteur peut être admise selon la voie la plus large : H ≤ 1,5 L.' },
  ] });
  na.deepEqual([g.hauteur_voie!.coefficient, g.hauteur_voie!.ajout_m], [1, 2]);
  na.equal(g.hauteur_voie!.citation.article, 'Article UA 10'); na.equal(g.hauteur_voie!.citation.page, 30);
  na.ok(g.alternatives.some((a) => /Toutefois/.test(a.texte)));
  const r = extraireGabarit({ document: DOC, pages: [
    { page: 12, texte: 'ARTICLE UB 10 - Hauteur\nLa hauteur de toute construction ne doit pas excéder la largeur de la voie, majorée de 3 m.' },
  ] });
  na.deepEqual([r.hauteur_voie!.coefficient, r.hauteur_voie!.ajout_m, r.hauteur_voie!.definition_l], [1, 3, 'largeur de la voie']);
});

Deno.test('bande de constructibilité rédigée (FICTIF) : profondeur et hauteur au-delà de la bande', () => {
  const g = extraireGabarit({ document: DOC, pages: [
    { page: 8, texte: 'ARTICLE UC 6 - Implantation par rapport aux voies et emprises publiques\nLes constructions principales sont implantées dans une bande de constructibilité de 20 mètres comptée à partir de l’alignement. Au-delà de cette bande, la hauteur des constructions est limitée à 4 mètres.' },
  ] });
  na.equal(g.bandes.length, 1);
  na.deepEqual([g.bandes[0].nom, g.bandes[0].profondeur_m, g.bandes[0].hauteur_au_dela_m], ['unique', 20, 4]);
});

Deno.test('article hors thème (stationnement) ignoré', () => {
  const g = extraireGabarit({ document: DOC, pages: [{ page: 3, texte: 'ARTICLE UC 12 - Stationnement\nDans une bande de 10 mètres, 2 places par logement. H ≤ L.' }] });
  na.deepEqual([g.bandes.length, g.hauteur_voie], [0, null]);
});
