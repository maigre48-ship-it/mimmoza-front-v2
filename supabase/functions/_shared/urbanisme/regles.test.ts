// supabase/functions/_shared/urbanisme/regles.test.ts
// URBA-1 — extraction déterministe des règles. Jeux : Ascain UC et PLUi Est Ensemble (RÉELS, voir fixtures/jeux.ts),
// « grande ville » (FICTIF). Sans réseau, sans modèle.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/urbanisme/regles.test.ts
import * as na from 'node:assert/strict';
import { extraireRegles, pagesDepuisTexte, segmentIndice, themeDuTitre, tronconsArticles } from './regles.ts';
import { DECOUPAGE_EST_ENSEMBLE, PAGES_EST_ENSEMBLE, PAGES_GRANDE_VILLE_FICTIF, pagesAscainUC, texteMarque } from './fixtures/jeux.ts';

const URL_DOC = 'https://www.geoportail-urbanisme.gouv.fr/api/document/fictif/files/reglement.pdf';
const doc = { libelle: 'PLU (essai)', url: URL_DOC };
const regle = (r: ReturnType<typeof extraireRegles>, cle: string) => r.regles.find((x) => x.cle === cle);

Deno.test('pages « [Page N] » relues telles que plu-reglement-v1 les assemble', () => {
  const p = pagesDepuisTexte('[en-tête]\n[Page 12]\nA\n\n[Page 13]\nB');
  na.deepEqual(p, [{ page: 12, texte: 'A' }, { page: 13, texte: 'B' }]);
  na.deepEqual(pagesDepuisTexte(texteMarque(pagesAscainUC())).map((x) => x.page), [27, 28, 29, 30, 31, 32, 33]);
});

Deno.test('thème : titre d’article, sinon numérotation R.123-9 seulement pour un article préfixé d’une zone', () => {
  na.equal(themeDuTitre('Hauteur maximale des constructions'), 'hauteur');
  na.equal(themeDuTitre('Implantation par rapport aux limites séparatives'), 'limites');
  const t = tronconsArticles([{ page: 1, texte: 'Article 7 - Adaptations mineures\nTexte.\nARTICLE UC 10\nLa hauteur…' }]);
  na.deepEqual(t.map((x) => [x.article, x.theme, x.origine]), [['Article 7', null, 'titre'], ['Article UC 10', 'hauteur', 'numerotation']]);
});

Deno.test('Ascain UC (RÉEL) : hauteur 7 m à l’égout ou l’acrotère, art. UC 10 p. 29, secteur UCa à part, règle relative non calculée', () => {
  const r = extraireRegles({ pages: pagesAscainUC(), zone: 'UC', document: doc });
  const h = regle(r, 'hauteur_max_m')!;
  na.equal(h.statut, 'extraite'); na.equal(h.valeur, 7); na.equal(h.mesure, 'égout ou acrotère');
  na.equal(h.citation.article, 'Article UC 10'); na.equal(h.citation.page, 29); na.equal(h.citation.lien, `${URL_DOC}#page=29`);
  na.match(h.citation.extrait, /ne peut excéder/);
  na.deepEqual(h.autres_secteurs.map((v) => [v.valeur, v.secteur]), [[9, 'UCA']]);
  na.ok(h.conditions.some((c) => c.type === 'alternative' && /hauteurs supérieures/i.test(c.texte)));
  na.ok(r.non_resolues.some((n) => /règle relative/.test(n.sujet)));
  // 1,5 m d'affouillement, 3,50 m d'annexe et 3 m en limite séparative ne sont PAS des hauteurs maximales.
  na.ok(!h.valeurs.some((v) => [1.5, 3.5, 3].includes(v.valeur)));
});

Deno.test('Ascain UCa (RÉEL) : la valeur du sous-secteur s’applique (9 m)', () => {
  const h = regle(extraireRegles({ pages: pagesAscainUC(), zone: 'UCa', document: doc }), 'hauteur_max_m')!;
  na.equal(h.valeur, 9); na.equal(h.valeurs[0].secteur, 'UCA'); na.match(h.citation.extrait, /En secteur Uca/);
});

Deno.test('Ascain UC (RÉEL) : emprise 40 %, pleine terre 35 %, limites (H - 3) mini 3 m, voie ambiguë 20 m (axe) / 5 m / 10 m', () => {
  const r = extraireRegles({ pages: pagesAscainUC(), zone: 'UC', document: doc });
  na.deepEqual([regle(r, 'emprise_sol_max_pct')!.valeur, regle(r, 'emprise_sol_max_pct')!.citation.article], [40, 'Article UC 9']);
  na.equal(regle(r, 'pleine_terre_min_pct')!.valeur, 35);           // ni 32 % ni 27 % (exemple), ni 5 % (coefficient futur)
  const l = regle(r, 'recul_limites_m')!;
  na.deepEqual([l.valeur, l.formule, l.citation.page], [3, '(H - 3)', 28]);
  const v = regle(r, 'recul_voie_m')!;
  na.equal(v.statut, 'ambigue'); na.equal(v.valeur, null);
  na.deepEqual(v.valeurs.map((x) => [x.valeur, x.mesure]), [[20, 'axe de la voie'], [5, 'alignement'], [10, 'alignement']]);
  na.ok(!v.valeurs.some((x) => x.valeur === 2));                   // « bande de 2 m » des saillies exclue
  na.ok(r.non_resolues.some((n) => n.sujet.startsWith('Recul par rapport aux voies') && /plusieurs valeurs/.test(n.raison)));
  na.ok(r.non_resolues.some((n) => /Document graphique/.test(n.sujet) && /UC 1/.test(n.raison)));   // secteur inondable indicé au plan
});

Deno.test('PLUi Est Ensemble UC91Jb2 (RÉEL) : indices lus dans leurs fiches, valeurs par bande, voie non réglementée', () => {
  const pages = Object.entries(PAGES_EST_ENSEMBLE).map(([n, t]) => ({ page: Number(n), texte: t }));
  const r = extraireRegles({ pages, zone: 'UC91Jb2', indices: DECOUPAGE_EST_ENSEMBLE, document: { libelle: 'PLUi Est Ensemble', url: null } });
  const h = regle(r, 'hauteur_max_m')!;
  na.equal(h.statut, 'a_verifier'); na.equal(h.valeur, null);
  na.deepEqual(h.valeurs.map((v) => [v.valeur, v.bande]), [[19.5, 'principale'], [13.5, 'secondaire']]);
  na.equal(h.theme_origine, 'fiche_indices');
  na.deepEqual(regle(r, 'emprise_sol_max_pct')!.valeurs.map((v) => [v.valeur, v.bande]), [[80, 'principale'], [20, 'secondaire']]);
  na.equal(regle(r, 'recul_voie_m')!.statut, 'non_reglementee');
  const l = regle(r, 'recul_limites_m')!;
  na.deepEqual([l.valeur, l.formule], [3, 'H/2']);                 // indice 1 (et non 0 : H/2 et 6 m si vues)
  na.equal(h.citation.lien, null);                                 // pas d'URL connue : aucun lien inventé
  na.ok(segmentIndice(PAGES_EST_ENSEMBLE[258], 'b2')!.startsWith('b2 BP : 19,5 BS : 13,5 BP : R+5 BS : R+3'));
});

Deno.test('« Grande ville » (FICTIF) : alignement (0 m) et exception 4 m, plan des hauteurs + OAP → à vérifier, sous-secteur UGb', () => {
  const r = extraireRegles({ pages: PAGES_GRANDE_VILLE_FICTIF, zone: 'UG', document: doc });
  const v = regle(r, 'recul_voie_m')!;
  na.deepEqual([v.valeur, v.mesure], [0, 'à l’alignement']);
  na.ok(v.conditions.some((c) => c.type === 'alternative' && /Exception chiffrée : 4 m/.test(c.texte)));
  const h = regle(r, 'hauteur_max_m')!;
  na.equal(h.statut, 'a_verifier'); na.equal(h.valeur, 31);
  na.ok(h.conditions.some((c) => c.type === 'graphique') && h.conditions.some((c) => c.type === 'oap') && h.conditions.some((c) => c.type === 'renvoi'));
  na.ok(r.non_resolues.some((n) => /^OAP/.test(n.sujet)));
  na.equal(regle(r, 'emprise_sol_max_pct')!.valeur, 75);
  na.equal(regle(extraireRegles({ pages: PAGES_GRANDE_VILLE_FICTIF, zone: 'UGb', document: doc }), 'emprise_sol_max_pct')!.valeur, 60);
  na.ok(r.non_resolues.some((n) => n.sujet.startsWith('Stationnement') && n.raison === 'non trouvée dans les pages lues'));
});

Deno.test('rien n’est inventé : pages vides → aucune règle, tout « non trouvé dans les pages lues »', () => {
  const r = extraireRegles({ pages: [{ page: 1, texte: 'Sommaire du règlement.' }], zone: 'UA', document: doc });
  na.equal(r.regles.length, 0);
  na.ok(r.non_resolues.every((n) => n.raison === 'non trouvée dans les pages lues'));
});
