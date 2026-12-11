// IMAGES-MISSION-1 — grille candidate 2026-12-g : M14 (et M07, dont il dépend) ouverts, AUCUN prix changé, packs intouchés.
//   node --experimental-transform-types --no-warnings --test supabase/functions/_shared/billing/grille-images.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { ACTES_2026_12_B, MODULES_MISSION, MODULES_MISSION_2026_12_B, PACKS_MISSION_2026_12_B, VERSION_GRILLE, jetonsDepuisEur, lignesCatalogue, prixModuleHT, type GrilleMission } from './catalogue.ts';
// DÉCISION ALBÉ 11/12 : film 149 € (PARCOURS-INTEGRATION-7) — la grille active est la grille de production 2026-12-c (film à
// 149 €) ; cette grille figée est comparée à SA base, 2026-12-b FIGÉE (film à 1 490 €), et non plus à la grille active.
const B: GrilleMission = { version: '2026-12-b', modules: MODULES_MISSION_2026_12_B, packs: PACKS_MISSION_2026_12_B, actes: ACTES_2026_12_B, abonnements: [], parametres: [] };
import { VERSION_GRILLE_M07, grilleM07 } from './grille-m07.ts';
import { VERSION_GRILLE_FILM } from './grille-film.ts';
import { CODE_M14, VERSION_GRILLE_IMAGES, empreinteGrilleImages, grilleImages, grilleImagesDeVersion, modulesGrilleImages } from './grille-images.ts';

test('2026-12-g = 2026-12-c-m07 sauf le statut de M14 ; prix (euros ET jetons), unité et paliers identiques à 2026-12-b figée', () => {
  const g = grilleImages();
  assert.equal(g.version, VERSION_GRILLE_IMAGES);
  assert.match(g.version, /^[0-9]{4}-[0-9]{2}-[a-z]$/, 'format imposé par billing_catalogue_versions');
  for (const v of [VERSION_GRILLE, VERSION_GRILLE_M07, '2026-12-d', '2026-12-e', VERSION_GRILLE_FILM]) assert.notEqual(g.version, v);
  assert.equal(g.packs, PACKS_MISSION_2026_12_B, 'packs : ceux de 2026-12-b figée, même objet (catalogue des packs non touché)');
  const c = grilleM07();
  assert.equal(g.modules.length, c.modules.length);
  for (const [i, m] of g.modules.entries()) {
    if (m.code !== CODE_M14) { assert.deepEqual(m, c.modules[i], `${m.code} : identique à 2026-12-c`); continue; }
    const a = MODULES_MISSION_2026_12_B[i];
    assert.equal(a.statutOffre, 'bientot', 'M14 fermé dans 2026-12-b');
    assert.deepEqual({ ...m, statutOffre: a.statutOffre }, a, 'M14 : seul le statut change');
    assert.equal(m.statutOffre, 'disponible');
    assert.equal(m.prixHT, 149);
    assert.equal(m.unite, 'vue');
    assert.deepEqual(m.paliers, [{ quantite: 5, prixHT: 590 }]);
  }
  const la = lignesCatalogue(B), lg = lignesCatalogue(g);
  assert.equal(la.length, lg.length);
  for (const [i, l] of lg.entries()) { assert.equal(l.prix_ht_eur, la[i].prix_ht_eur, l.code); assert.equal(l.prix_jetons, la[i].prix_jetons, l.code); }
  const diff = lg.filter((l, i) => JSON.stringify(l) !== JSON.stringify(la[i]));
  assert.deepEqual(diff.map((l) => l.code).sort(), ['M07', 'M14'], 'seules M07 (MISSION-M07-1) et M14 diffèrent, hors prix');
  const m14 = g.modules.find((m) => m.code === CODE_M14)!;
  assert.deepEqual([1, 2, 4, 5, 6].map((n) => jetonsDepuisEur(prixModuleHT(m14, n))), [1490, 2980, 5960, 5900, 7390], 'prix par vue, palier de 5 vues');
  assert.deepEqual(modulesGrilleImages(modulesGrilleImages()), modulesGrilleImages(), 'idempotent');
  assert.equal(MODULES_MISSION.find((m) => m.code === 'M14')!.statutOffre, 'bientot', 'grille active intouchée');
});

test('grilleImagesDeVersion : 2026-12-g seulement autorisée ET avec la bonne empreinte', () => {
  assert.equal(grilleImagesDeVersion(VERSION_GRILLE_IMAGES, empreinteGrilleImages(), true), grilleImages());
  assert.equal(grilleImagesDeVersion(VERSION_GRILLE_IMAGES, empreinteGrilleImages(), false), null);
  assert.equal(grilleImagesDeVersion(VERSION_GRILLE_IMAGES, 'autre', true), null);
  assert.equal(grilleImagesDeVersion(VERSION_GRILLE_M07, empreinteGrilleImages(), true), null);
});
