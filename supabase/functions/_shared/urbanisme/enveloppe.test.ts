// supabase/functions/_shared/urbanisme/enveloppe.test.ts — URBA-1 : enveloppe indicative et règles limitantes.
import * as na from 'node:assert/strict';
import { aire, anneauMetres, calculerEnveloppe, retraitParDemiPlans } from './enveloppe.ts';
import { extraireRegles } from './regles.ts';
import { pagesAscainUC, rectangle } from './fixtures/jeux.ts';

const reglesAscain = () => extraireRegles({ pages: pagesAscainUC(), zone: 'UC', document: { libelle: 'PLU Ascain', url: null } }).regles;

Deno.test('retrait par demi-plans : rectangle 40 × 30 m, 10 m → 20 × 10 m ; trop étroit → vide', () => {
  const r = anneauMetres(rectangle(43.35, -1.62, 40, 30))!;
  na.ok(Math.abs(aire(r) - 1200) < 1);
  na.ok(Math.abs(aire(retraitParDemiPlans(r, 10)) - 200) < 1);
  na.deepEqual(retraitParDemiPlans(r, 16), []);
});

Deno.test('Ascain UC (règles RÉELLES, terrain FICTIF 40 × 30 m) : emprise limitée par les reculs, hauteur par la règle de 7 m', () => {
  const e = calculerEnveloppe({ regles: reglesAscain(), surface_m2: 1200, geometrie: rectangle(43.35, -1.62, 40, 30) });
  na.equal(e.recul_applique_m, 10);                                   // voie ambiguë 5 / 10 m (alignement) → 10 m par prudence ; l'axe (20 m) n'est pas mélangé
  na.equal(e.emprise_max_m2, 200); na.match(e.emprise_limitante!, /^Reculs/);
  na.deepEqual(e.emprise_candidats.map((c) => c.valeur), [480, 780, 200]);
  na.equal(e.hauteur_max_m, 7); na.match(e.hauteur_limitante!, /UC 10, p\. 29/);
  na.equal(e.hauteur_candidats[1].valeur, 13);                        // prospect (H - 3) avec 10 m de recul
  na.equal(e.niveaux, 2); na.equal(e.surface_plancher_brute_m2, 400);
  na.ok(e.hypotheses.some((h) => /plus restrictive/.test(h)) && e.hypotheses.some((h) => /3 m par niveau/.test(h)));
  na.equal(e.statut, 'partielle');                                    // règle relative à l'alignement opposé non calculée
  na.ok(e.explications.every((x) => !/conforme/i.test(x)));
});

Deno.test('sans contour : reculs non appliqués et dit ; sans surface : impossible', () => {
  const e = calculerEnveloppe({ regles: reglesAscain(), surface_m2: 1200, geometrie: null });
  na.equal(e.emprise_max_m2, 480); na.ok(e.manquants.some((m) => /contour cadastral/.test(m)));
  na.equal(calculerEnveloppe({ regles: reglesAscain(), surface_m2: null, geometrie: null }).statut, 'impossible');
});
