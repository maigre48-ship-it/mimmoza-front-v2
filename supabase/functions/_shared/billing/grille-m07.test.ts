// MISSION-M07-1 — grille candidate 2026-12-c : M07 ouvert, AUCUN prix changé, rien d'autre ne bouge.
//   node --experimental-transform-types --no-warnings --test supabase/functions/_shared/billing/grille-m07.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { ACTES_2026_12_B, MODULES_MISSION, MODULES_MISSION_2026_12_B, PACKS_MISSION_2026_12_B, VERSION_GRILLE, empreinteCatalogue, grilleActive, lignesCatalogue, type GrilleMission } from './catalogue.ts';
// DÉCISION ALBÉ 11/12 : film 149 € (PARCOURS-INTEGRATION-7) — la grille active est la grille de production 2026-12-c (film à
// 149 €) ; cette grille figée est comparée à SA base, 2026-12-b FIGÉE (film à 1 490 €), et non plus à la grille active.
const B: GrilleMission = { version: '2026-12-b', modules: MODULES_MISSION_2026_12_B, packs: PACKS_MISSION_2026_12_B, actes: ACTES_2026_12_B, abonnements: [], parametres: [] };
import { CODE_M07, LIBELLE_M07_MOTEUR, VERSION_GRILLE_M07, empreinteGrilleM07, grilleDeVersion, grilleM07, missionM07Active, modulesGrilleM07 } from './grille-m07.ts';

test('interrupteur : seule la valeur exacte « actif » allume', () => {
  assert.equal(missionM07Active(() => undefined), false);
  for (const v of ['', 'Actif', 'actif ', '1', 'true', 'oui']) assert.equal(missionM07Active(() => v), false, v);
  assert.equal(missionM07Active((k) => (k === 'COPILOT_MISSION_M07' ? 'actif' : undefined)), true);
});

test('2026-12-c-m07 = 2026-12-b figée sauf M07 (statut, libellé, mention) ; prix de M07 et de TOUT le reste inchangés', () => {
  const g = grilleM07();
  assert.equal(g.version, VERSION_GRILLE_M07);
  assert.notEqual(g.version, VERSION_GRILLE);
  assert.equal(g.packs, PACKS_MISSION_2026_12_B, 'packs : ceux de 2026-12-b figée, même objet');
  assert.equal(g.modules.length, MODULES_MISSION_2026_12_B.length);
  for (const [i, m] of g.modules.entries()) {
    const a = MODULES_MISSION_2026_12_B[i];
    if (m.code !== CODE_M07) { assert.equal(m, a, `${m.code} : même objet`); continue; }
    assert.equal(a.statutOffre, 'bientot', 'M07 fermé dans 2026-12-b');
    assert.deepEqual({ ...m, statutOffre: a.statutOffre, libelle: a.libelle, mentionProfessionnel: a.mentionProfessionnel }, a, 'M07 : seuls statut, libellé et mention changent');
    assert.equal(m.statutOffre, 'disponible');
    assert.equal(m.libelle, LIBELLE_M07_MOTEUR);
    assert.equal(m.mentionProfessionnel, true);
    assert.equal(m.prixHT, a.prixHT);
    assert.equal(m.prixHT, 49);
  }
  // Lignes de catalogue : mêmes prix partout (euros et jetons) ; une seule ligne diffère (M07, hors prix).
  const la = lignesCatalogue(B), lc = lignesCatalogue(g);
  assert.equal(la.length, lc.length);
  const diff = lc.filter((l, i) => JSON.stringify(l) !== JSON.stringify(la[i]));
  assert.deepEqual(diff.map((l) => l.code), ['M07']);
  for (const [i, l] of lc.entries()) { assert.equal(l.prix_ht_eur, la[i].prix_ht_eur, l.code); assert.equal(l.prix_jetons, la[i].prix_jetons, l.code); }
  assert.equal(lc.find((l) => l.code === 'M07')!.prix_jetons, 490);
  // Idempotent, la grille active n'est pas touchée.
  assert.deepEqual(modulesGrilleM07(modulesGrilleM07()), modulesGrilleM07());
  assert.equal(MODULES_MISSION.find((m) => m.code === 'M07')!.statutOffre, 'bientot');
  assert.notEqual(empreinteGrilleM07(), empreinteCatalogue());
  assert.equal(empreinteGrilleM07(), empreinteCatalogue(g));
});

test('grilleDeVersion : 2026-12-c seulement si autorisée ET version + empreinte exactes ; sinon la grille active', () => {
  const e = empreinteGrilleM07();
  assert.equal(grilleDeVersion(VERSION_GRILLE_M07, e, true), grilleM07());
  assert.deepEqual(grilleDeVersion(VERSION_GRILLE_M07, e, false), grilleActive());
  assert.deepEqual(grilleDeVersion(VERSION_GRILLE_M07, 'deadbeef', true), grilleActive());
  assert.deepEqual(grilleDeVersion(VERSION_GRILLE, empreinteCatalogue(), true), grilleActive());
  assert.deepEqual(grilleDeVersion(undefined, undefined, true), grilleActive());
});
