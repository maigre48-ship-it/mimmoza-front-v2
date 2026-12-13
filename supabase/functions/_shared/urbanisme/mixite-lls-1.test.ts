// supabase/functions/_shared/urbanisme/mixite-lls-1.test.ts
// MIXITE-LLS-1 (13/12/2026) — extraction DÉTERMINISTE de la règle de mixité sociale (interrupteur COPILOT_URBA_MIXITE).
// Texte RÉEL : Ascain (64) zone UC, article UC 2 (`_data/ascain-uc-articles.json`, pages reconstituées par jeux.ts :
// l'article UC 2 y est en p. 27 ; la conversation réelle du 02/12 citait la p. 24 du PDF publié).
// Cas SYNTHÉTIQUES (FICTIFS, rédigés pour le test, nommés) : secteur au plan, sous-secteur, parts par tranche, seuil en
// m² de surface de plancher, phrase de stationnement, prescription graphique.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- lecture libre des sorties dans les assertions */
// deno-lint-ignore-file no-explicit-any
import * as na from 'node:assert/strict';
import { extraireRegles, mixiteLisible, type PageLue } from './regles.ts';
import { construireSynthese, documentMarkdown, type EntreeSynthese } from './synthese.ts';
import { FICTIF, PAGES_GRANDE_VILLE_FICTIF, pagesAscainUC, texteMarque } from './fixtures/jeux.ts';

const DOC = { libelle: 'PLU Ascain (TEST)', url: 'https://www.geoportail-urbanisme.gouv.fr/api/document/test/files/reglement.pdf' };
const lire = (pages: PageLue[], zone: string | null, mixite = true) => extraireRegles({ pages, zone, document: DOC, ...(mixite ? { lectureMixite: true } : {}) });
const fictif = (page: number, texte: string): PageLue[] => [{ page, texte }];

Deno.test('MX1 — Ascain UC 2 (RÉEL) : 60 % des logements, plus de 3 logements (dès 4), arrondi supérieur, L.151-15, catégories PLS/PLSA/BRS au plus 30 %', () => {
  const r = lire(pagesAscainUC(), 'UC');
  const m = r.mixite!;
  na.equal(m.statut, 'extraite');
  na.equal(m.part_pct, 60);
  na.equal(m.assiette, 'logements');
  na.deepEqual({ valeur: m.seuil!.valeur, unite: m.seuil!.unite, comparaison: m.seuil!.comparaison, a_partir: m.seuil!.a_partir_de_logements }, { valeur: 3, unite: 'logements', comparaison: 'plus_de', a_partir: 4 });
  na.equal(m.arrondi, 'superieur');
  na.equal(m.fondement, 'L.151-15 du code de l’urbanisme');
  na.equal(m.citation!.article, 'Article UC 2');
  na.equal(m.citation!.page, 27);
  na.match(m.citation!.extrait, /de plus de 3 logements, il devra être consacré au minimum 60%/);
  na.match(m.citation!.lien!, /#page=27$/);
  na.deepEqual(m.categories.map((c) => ({ c: c.categories, p: c.part_pct, s: c.sens })), [{ c: ['PLS', 'PLSA', 'BRS'], p: 30, s: 'max' }]);
  na.ok(m.conditions.some((c) => c.type === 'alternative' && /réhabilitation/.test(c.texte)), 'cas de la réhabilitation cité, sans part');
  na.ok(!r.non_resolues.some((n) => /Mixité/.test(n.sujet)), 'règle lue : aucun point non résolu');
  na.equal(mixiteLisible(m), '60 % des logements, dès 4 logements (de plus de 3 logements), arrondi à l’entier supérieur ; au plus 30 % PLS/PLSA/BRS');
  na.ok(!/confirm[ée]e?\b(?! »)/.test(JSON.stringify(m).replace('ne la « confirment » jamais', '')), 'jamais « confirmée »');
});

Deno.test('MX2 — interrupteur éteint : aucun champ `mixite`, mêmes règles et points non résolus (octet identique)', () => {
  for (const [pages, zone] of [[pagesAscainUC(), 'UC'], [PAGES_GRANDE_VILLE_FICTIF, 'UG']] as const) {
    const off = lire([...pages], zone, false);
    na.ok(!('mixite' in off));
    na.equal(JSON.stringify(extraireRegles({ pages: [...pages], zone, document: DOC, lectureMixite: false })), JSON.stringify(off));
    const on = lire([...pages], zone);
    na.deepEqual(on.regles, off.regles, 'les règles chiffrées ne changent pas');
    na.deepEqual(on.non_resolues.slice(0, off.non_resolues.length), off.non_resolues, 'points d’avant inchangés, ceux de la mixité ajoutés APRÈS');
  }
});

Deno.test('MX3 — FICTIF « secteur de mixité sociale délimité au document graphique » : à vérifier, renvoi au plan en point non résolu', () => {
  const r = lire(fictif(31, 'ARTICLE UB 2 - Occupations et utilisations du sol soumises à conditions\nDans les secteurs de mixité sociale délimités au document graphique en application de l’article L.151-15 du code de l’urbanisme, tout programme de plus de 12 logements doit comporter au moins 30 % de logements locatifs sociaux.'), 'UB');
  na.equal(r.mixite!.statut, 'a_verifier');
  na.equal(r.mixite!.part_pct, 30);
  na.equal(r.mixite!.seuil!.a_partir_de_logements, 13);
  na.match(r.mixite!.raison!, /document graphique/);
  na.ok(r.non_resolues.some((n) => /Mixité/.test(n.sujet) && /document graphique/.test(n.raison) && n.page === 31));
});

Deno.test('MX4 — FICTIF sous-secteur : part propre à « UCa » pour une parcelle en « UC » → à vérifier, aucune part appliquée', () => {
  const r = lire(fictif(12, 'ARTICLE UC 2 - Occupations soumises à conditions\nEn secteur UCa, 25 % des logements de toute opération à partir de 10 logements sont des logements locatifs sociaux.'), 'UC');
  na.equal(r.mixite!.statut, 'a_verifier');
  na.equal(r.mixite!.part_pct, null);
  na.equal(r.mixite!.autres_secteurs[0].part_pct, 25);
  na.match(r.mixite!.raison!, /sous-secteur/);
  const ucA = lire(fictif(12, 'ARTICLE UC 2 - Occupations soumises à conditions\nEn secteur UCa, 25 % des logements de toute opération à partir de 10 logements sont des logements locatifs sociaux.'), 'UCa');
  na.equal(ucA.mixite!.statut, 'extraite', 'secteur exact de la parcelle : lue');
  na.equal(ucA.mixite!.seuil!.a_partir_de_logements, 10);
});

Deno.test('MX5 — FICTIF parts par tranche (25 % de 12 à 30 logements, 35 % au-delà) : ambiguë, les deux listées', () => {
  const r = lire(fictif(40, 'ARTICLE UA 2 - Mixité sociale\nPour les opérations de 12 à 30 logements, 25 % des logements doivent être des logements locatifs sociaux.\nAu-delà de 30 logements, 35 % des logements doivent être des logements locatifs sociaux.'), 'UA');
  na.equal(r.mixite!.statut, 'ambigue');
  na.equal(r.mixite!.part_pct, null);
  na.deepEqual(r.mixite!.valeurs.map((v) => v.part_pct), [25, 35]);
  na.ok(r.non_resolues.some((n) => /plusieurs parts applicables/.test(n.raison)));
});

Deno.test('MX6 — FICTIF seuil en m² de surface de plancher, assiette SDP ; FICTIF assiette non dite → à vérifier', () => {
  const r = lire(fictif(18, 'ARTICLE UD 2\nToute opération de plus de 800 m² de surface de plancher affecte au moins 30 % de la surface de plancher à des logements locatifs sociaux.'), 'UD');
  na.equal(r.mixite!.statut, 'extraite');
  na.equal(r.mixite!.assiette, 'surface_plancher');
  na.deepEqual({ v: r.mixite!.seuil!.valeur, u: r.mixite!.seuil!.unite, a: r.mixite!.seuil!.a_partir_de_logements }, { v: 800, u: 'm2_sdp', a: null });
  const sans = lire(fictif(18, 'ARTICLE UD 2\nTout programme d’au moins 20 logements comporte 30 % de logements locatifs sociaux.'), 'UD');
  na.equal(sans.mixite!.statut, 'a_verifier');
  na.match(sans.mixite!.raison!, /assiette/);
  na.equal(sans.mixite!.seuil!.a_partir_de_logements, 20);
});

Deno.test('MX7 — FICTIF non trouvée (« grande ville ») et phrase de stationnement des logements sociaux : jamais une part, jamais « non réglementée »', () => {
  const r = lire(PAGES_GRANDE_VILLE_FICTIF, 'UG');
  na.equal(r.mixite!.statut, 'non_trouvee');
  na.ok(r.non_resolues.some((n) => /Mixité/.test(n.sujet) && /pas une absence de règle/.test(n.raison)));
  const st = lire(fictif(50, 'ARTICLE UG 12 - Stationnement\nPour les logements locatifs sociaux, 50 % des places sont réalisées en sous-sol ; il est exigé 0,5 place par logement locatif social.'), 'UG');
  na.equal(st.mixite!.statut, 'non_trouvee');
});

const DC = '2026-12-13T08:00:00.000Z';
const entree = (prescriptions: string[], mixite: boolean): EntreeSynthese => ({
  dateConsultation: DC, point: { lat: 43.34, lon: -1.62, idu: '64065000AP0350' },
  zonage: FICTIF.zonage('UC', '64065_PLU_20230204'), prescriptions: FICTIF.prescriptions(prescriptions),
  reglement: FICTIF.reglementLu(texteMarque(pagesAscainUC()), { zone: 'UC', idurba: '64065_PLU_20230204', du_type: 'PLU', date: '2023-02-04', url: DOC.url }),
  ...(mixite ? { urbaMixite: true } : {}),
});

Deno.test('MX8 — synthèse : éteint = sortie et document identiques ; allumé = `mixite` lue et tableau « Mixité sociale »', () => {
  const off = construireSynthese(entree([], false));
  na.ok(!('mixite' in off));
  na.equal(JSON.stringify(construireSynthese({ ...entree([], false), urbaMixite: false })), JSON.stringify(off));
  na.ok(!/### Mixité sociale/.test(documentMarkdown(off)));
  const on = construireSynthese(entree([], true));
  na.equal(on.mixite!.statut, 'extraite');
  na.equal(on.mixite!.part_pct, 60);
  const md = documentMarkdown(on);
  na.match(md, /### Mixité sociale \(part de logements sociaux\)/);
  na.match(md, /\| 60 % des logements, dès 4 logements \(de plus de 3 logements\), arrondi à l’entier supérieur ; au plus 30 % PLS\/PLSA\/BRS \| lue \| Article UC 2 \| 27 \|/);
  const { mixite: _m, ...reste } = on;
  na.deepEqual(reste, off, 'hors `mixite`, la synthèse allumée est celle d’avant (aucun point non résolu ajouté pour une règle lue)');
});

Deno.test('MX9 — FICTIF prescription « Secteur de mixité sociale » au plan : la règle lue au texte devient « à vérifier » (plan d’abord)', () => {
  const on = construireSynthese(entree(['Secteur de mixité sociale (FICTIF)'], true));
  na.equal(on.mixite!.statut, 'a_verifier');
  na.match(on.mixite!.raison!, /prescription graphique de mixité sociale/);
  na.ok(on.non_resolues.some((n) => /prescription du plan/.test(n.sujet)));
  na.notEqual(on.statut_global, 'indicatif');
});
