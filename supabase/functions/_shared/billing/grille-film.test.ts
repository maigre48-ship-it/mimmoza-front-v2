// FILM-MISSION-1 — grille candidate 2026-12-f : M15 (et M07, dont il dépend) ouverts, AUCUN prix changé, packs intouchés.
//   node --experimental-transform-types --no-warnings --test supabase/functions/_shared/billing/grille-film.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { MODULES_MISSION, PACKS_MISSION, VERSION_GRILLE, grilleActive, lignesCatalogue } from './catalogue.ts';
import { VERSION_GRILLE_M07, grilleM07 } from './grille-m07.ts';
import { CODE_M15, VERSION_GRILLE_FILM, empreinteGrilleFilm, grilleFilm, grilleFilmDeVersion, modulesGrilleFilm } from './grille-film.ts';

test('2026-12-f = 2026-12-c sauf le statut de M15 ; prix (euros ET jetons) identiques à la grille active pour TOUTES les lignes', () => {
  const g = grilleFilm();
  assert.equal(g.version, VERSION_GRILLE_FILM);
  assert.match(g.version, /^[0-9]{4}-[0-9]{2}-[a-z]$/, 'format imposé par billing_catalogue_versions');
  for (const v of [VERSION_GRILLE, VERSION_GRILLE_M07, '2026-12-d']) assert.notEqual(g.version, v);
  assert.equal(g.packs, PACKS_MISSION, 'packs : ceux de la grille active, même objet (catalogue des packs non touché)');
  const c = grilleM07();
  assert.equal(g.modules.length, c.modules.length);
  for (const [i, m] of g.modules.entries()) {
    if (m.code !== CODE_M15) { assert.deepEqual(m, c.modules[i], `${m.code} : identique à 2026-12-c`); continue; }
    const a = MODULES_MISSION[i];
    assert.equal(a.statutOffre, 'bientot', 'M15 fermé dans la grille active');
    assert.deepEqual({ ...m, statutOffre: a.statutOffre }, a, 'M15 : seul le statut change');
    assert.equal(m.statutOffre, 'disponible');
    assert.equal(m.prixHT, 1490);
  }
  const la = lignesCatalogue(grilleActive()), lf = lignesCatalogue(g);
  assert.equal(la.length, lf.length);
  for (const [i, l] of lf.entries()) { assert.equal(l.prix_ht_eur, la[i].prix_ht_eur, l.code); assert.equal(l.prix_jetons, la[i].prix_jetons, l.code); }
  const diff = lf.filter((l, i) => JSON.stringify(l) !== JSON.stringify(la[i]));
  assert.deepEqual(diff.map((l) => l.code).sort(), ['M07', 'M15'], 'seules M07 (MISSION-M07-1) et M15 diffèrent, hors prix');
  assert.equal(lf.find((l) => l.code === 'M15')!.prix_jetons, 14_900);
  assert.deepEqual(modulesGrilleFilm(modulesGrilleFilm()), modulesGrilleFilm(), 'idempotent');
  assert.equal(MODULES_MISSION.find((m) => m.code === 'M15')!.statutOffre, 'bientot', 'grille active intouchée');
});

test('grilleFilmDeVersion : 2026-12-f seulement autorisée ET avec la bonne empreinte', () => {
  assert.equal(grilleFilmDeVersion(VERSION_GRILLE_FILM, empreinteGrilleFilm(), true), grilleFilm());
  assert.equal(grilleFilmDeVersion(VERSION_GRILLE_FILM, empreinteGrilleFilm(), false), null);
  assert.equal(grilleFilmDeVersion(VERSION_GRILLE_FILM, 'autre', true), null);
  assert.equal(grilleFilmDeVersion(VERSION_GRILLE_M07, empreinteGrilleFilm(), true), null);
});
