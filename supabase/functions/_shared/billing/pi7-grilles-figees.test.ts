// PARCOURS-INTEGRATION-7 — grilles FIGÉES et catalogue modifiable depuis l'administration (grilleDynamique.ts).
// Les copies figées (2026-12-b, 2026-12-c, et les grilles qui en dérivent : 2026-12-c-m07, 2026-12-f, 2026-12-g,
// 2026-12-h) ne partagent AUCUN objet avec le catalogue en mémoire : une publication depuis Administration › Tarifs
// (qui modifie MODULES_MISSION, PACKS_MISSION, ACTES_EUROS… EN PLACE) ne change ni leur contenu ni leur empreinte.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/billing/pi7-grilles-figees.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ACTES_2026_12_B, ACTES_2026_12_C, ACTES_EUROS, MODULES_MISSION, MODULES_MISSION_2026_12_B, MODULES_MISSION_2026_12_C,
  PACKS_MISSION, PACKS_MISSION_2026_12_B, PACKS_MISSION_2026_12_C, PRIX_FIGES_2026_12_B, VERSION_GRILLE,
  empreinteCatalogue, grilleH, lignesCatalogue,
} from './catalogue.ts';
import { ACTES_B, MODULES_BASE_B, PACKS_B, grilleB } from './grille-2026-12-b.ts';
import { empreinteGrilleM07, grilleM07 } from './grille-m07.ts';
import { grilleFilm } from './grille-film.ts';
import { grilleImages } from './grille-images.ts';
import { appliquerGrilleServeur, revenirAuCatalogueDuCode } from './grilleDynamique.ts';

test('copies figées de 2026-12-b : identiques à celles de grille-2026-12-b.ts (mêmes prix figés)', () => {
  assert.deepStrictEqual(MODULES_MISSION_2026_12_B, MODULES_BASE_B);
  assert.deepStrictEqual(PACKS_MISSION_2026_12_B, PACKS_B);
  assert.deepStrictEqual(ACTES_2026_12_B, ACTES_B);
  assert.deepEqual(PRIX_FIGES_2026_12_B, { actes: { film_60s: 1490, film_sup: 990, pack_lancement: 3290 }, modules: { M15: 1490 }, packs: { commercialisation: 3390 } });
  assert.equal(MODULES_MISSION_2026_12_B.find((m) => m.code === 'M15')!.prixHT, 1490);
  assert.equal(MODULES_MISSION_2026_12_C.find((m) => m.code === 'M15')!.prixHT, 149);
});

test('aucune grille figée ne partage un objet avec le catalogue en mémoire', () => {
  const vivants = new Set<object>([...MODULES_MISSION, ...PACKS_MISSION, ...ACTES_EUROS]);
  for (const [nom, l] of Object.entries({
    MODULES_MISSION_2026_12_B, MODULES_MISSION_2026_12_C, PACKS_MISSION_2026_12_B, PACKS_MISSION_2026_12_C, ACTES_2026_12_B, ACTES_2026_12_C,
    MODULES_BASE_B, PACKS_B, ACTES_B, m07: grilleM07().modules, film: grilleFilm().modules, images: grilleImages().modules,
    h: grilleH().modules, hPacks: grilleH().packs, hActes: grilleH().actes!,
  })) for (const o of l) assert.ok(!vivants.has(o as object), `${nom} : objet partagé avec le catalogue en mémoire`);
});

test('une grille publiée depuis l’administration (prix modifiés en place) ne change aucune grille figée', () => {
  const avant = {
    b: empreinteCatalogue(grilleB()), m07: empreinteGrilleM07(), film: empreinteCatalogue(grilleFilm()),
    images: empreinteCatalogue(grilleImages()), h: empreinteCatalogue(grilleH()),
  };
  assert.equal(avant.m07, 'dc82fd67');
  assert.equal(avant.film, '0dbc9c63');
  assert.equal(avant.images, 'b64a6d32');
  assert.equal(avant.h, '50943552');
  // Publication simulée : M15 à 199 €, film_60s à 199 €, pack Commercialisation à 1 999 € (lignes de la base, version 2026-12-d).
  const lignes = lignesCatalogue().map((l) => {
    if (l.genre === 'module_mission' && l.code === 'M15') return { ...l, prix_ht_eur: 199, prix_jetons: 1990 };
    if (l.genre === 'acte_euros' && l.code === 'film_60s') return { ...l, prix_ht_eur: 199, prix_jetons: 1990 };
    if (l.genre === 'pack_mission' && l.code === 'commercialisation') return { ...l, prix_ht_eur: 1999, prix_jetons: 19990 };
    return l;
  });
  // Empreinte attendue : celle du catalogue une fois ces prix posés (calculée sur une copie, sans toucher au catalogue).
  const attendue = empreinteCatalogue({
    version: '2026-12-d',
    modules: MODULES_MISSION_2026_12_C.map((m) => (m.code === 'M15' ? { ...m, prixHT: 199 } : m)),
    packs: PACKS_MISSION_2026_12_C.map((p) => (p.code === 'commercialisation' ? { ...p, prixHT: 1999 } : p)),
    actes: ACTES_2026_12_C.map((a) => (a.code === 'film_60s' ? { ...a, prixHT: 199 } : a)),
  });
  try {
    const r = appliquerGrilleServeur('2026-12-d', attendue, lignes);
    assert.deepEqual(r, { ok: true, version: '2026-12-d', deja: false });
    assert.equal(VERSION_GRILLE, '2026-12-d');
    assert.equal(MODULES_MISSION.find((m) => m.code === 'M15')!.prixHT, 199, 'catalogue en mémoire modifié');
    assert.deepEqual({
      b: empreinteCatalogue(grilleB()), m07: empreinteCatalogue(grilleM07()), film: empreinteCatalogue(grilleFilm()),
      images: empreinteCatalogue(grilleImages()), h: empreinteCatalogue(grilleH()),
    }, avant, 'grilles figées inchangées');
    assert.equal(MODULES_MISSION_2026_12_B.find((m) => m.code === 'M15')!.prixHT, 1490);
    assert.equal(MODULES_MISSION_2026_12_C.find((m) => m.code === 'M15')!.prixHT, 149);
  } finally {
    revenirAuCatalogueDuCode();
  }
  assert.equal(VERSION_GRILLE, '2026-12-c');
  assert.equal(empreinteCatalogue(), 'a52c885a');
});
