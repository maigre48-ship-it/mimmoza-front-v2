// supabase/functions/_shared/urbanisme/mixite-entre-pages.test.ts
// LIVRABLES-UX-1 (15/12/2026) — constat d'Albé en production (mission à la carte Ascain AI0001 + AI0002, 17:52) : M13
// « Mixité sociale à vérifier (logements sociaux cités sans part minimale chiffrée reconnue) » → bilan 100 % libre, alors
// que l'article UC 2 impose 60 % de LLS. Cause relue en base (SELECT, synthèse du 15/12 9:07) : la citation de la règle
// commençait à « à la réalisation de logements sociaux, en application de l'article L.151-15 … » en p. 24 — la phrase est
// COUPÉE par le saut de page du PDF publié : « … consacré au minimum 60%, en nombre de logements (arrondi à l'entier
// supérieur), » en bas de la p. 23 (pas de « logements sociaux » : la part n'est pas reconnue), la suite en p. 24 (pas de
// « % » : « cités sans part chiffrée »). Texte RÉEL (`_data/ascain-uc-articles.json`) recoupé au même endroit que le PDF,
// avec un pied de page (« Zone UC », « 23 ») et un en-tête de page FICTIFS. Interrupteur COPILOT_MIXITE_ENTRE_PAGES.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
import * as na from 'node:assert/strict';
import { extraireRegles, phrasesEntrePages, tronconsArticles, type PageLue } from './regles.ts';
import { pagesAscainUC } from './fixtures/jeux.ts';

const DOC = { libelle: 'PLU Ascain (TEST)', url: 'https://www.geoportail-urbanisme.gouv.fr/api/document/test/files/reglement.pdf' };
const COUPURE = 'en nombre de logements (arrondi à l’entier supérieur), ';

/** Pages d'Ascain recoupées comme le PDF publié : saut de page au milieu de la phrase des 60 %. */
function pagesCoupees(): PageLue[] {
  const toutes = pagesAscainUC();
  const i = toutes.findIndex((p) => p.texte.includes('consacré au minimum 60%'));
  na.ok(i >= 0);
  const p = toutes[i];
  const k = p.texte.indexOf(COUPURE) + COUPURE.length;
  return [
    ...toutes.slice(0, i).map((x) => ({ ...x, page: x.page - 100 })),
    { page: 23, texte: `${p.texte.slice(0, k)}\nZone UC\n23` },
    { page: 24, texte: `PLU d’Ascain — Règlement\n${p.texte.slice(k)}` },
    ...toutes.slice(i + 1).map((x, n) => ({ ...x, page: 25 + n })),
  ];
}
const lire = (pages: PageLue[], entrePages: boolean) => extraireRegles({ pages, zone: 'UC', document: DOC, lectureMixite: true, ...(entrePages ? { mixiteEntrePages: true } : {}) });

Deno.test('MEP1 — éteint : la coupure de page reproduit le constat de production (« cités sans part chiffrée », extrait p. 24)', () => {
  const m = lire(pagesCoupees(), false).mixite!;
  na.equal(m.statut, 'a_verifier');
  na.equal(m.part_pct, null);
  na.match(m.raison!, /sans part minimale chiffrée reconnue/);
  na.equal(m.citation!.page, 24);
  na.match(m.citation!.extrait, /^à la réalisation de logements sociaux, en application de l’article L\.151-15/);
  na.ok(m.rehabilitation, 'le cas de la réhabilitation reste lu (seul lu en production)');
});

Deno.test('MEP2 — allumé : 60 % lus (dès 4 logements, arrondi supérieur), citée p. 23 où la phrase commence ; aucun point non résolu de mixité', () => {
  const r = lire(pagesCoupees(), true);
  const m = r.mixite!;
  na.equal(m.statut, 'extraite');
  na.equal(m.part_pct, 60);
  na.equal(m.seuil!.a_partir_de_logements, 4);
  na.equal(m.arrondi, 'superieur');
  na.equal(m.citation!.page, 23);
  na.match(m.citation!.extrait, /consacré au minimum 60%, en nombre de logements \(arrondi à l’entier supérieur\), à la réalisation de logements sociaux/);
  na.ok(!r.non_resolues.some((n) => /Mixité/.test(n.sujet)));
  na.ok(m.rehabilitation);
});

Deno.test('MEP3 — allumé, texte non coupé : résultat identique à éteint (aucune phrase recollée à tort)', () => {
  na.deepEqual(lire(pagesAscainUC(), true), lire(pagesAscainUC(), false));
});

Deno.test('MEP4 — recollage : seulement page suivante, fin sans ponctuation, suite en minuscule ; en-têtes et pieds sautés', () => {
  const tr = tronconsArticles([{ page: 5, texte: 'ARTICLE UA 2\nIl est imposé 25 % de\n12' }, { page: 6, texte: 'Zone UA\nlogements sociaux. Suite.' }, { page: 8, texte: 'pas recollé.' }]);
  const ph = phrasesEntrePages(tr);
  na.ok(ph.flat().includes('Il est imposé 25 % de logements sociaux.'), JSON.stringify(ph));
  na.ok(ph.flat().includes('Suite.'));
  na.ok(ph.flat().includes('pas recollé.'), 'page 8 ≠ page 7 : pas de recollage');
  const tr2 = tronconsArticles([{ page: 5, texte: 'ARTICLE UA 2\nPhrase finie.' }, { page: 6, texte: 'suite en minuscule.' }]);
  na.ok(phrasesEntrePages(tr2).flat().includes('suite en minuscule.'), 'phrase déjà finie : rien recollé');
});
