// INTÉGRATION 14 — cohérence des packs de mission après l'ouverture de la grille 2026-12-b (M17 / M18 inclus, 0 €).
// Un pack ne s'applique qu'à des lignes au tarif plein (mission.ts, et la base : un module d'un pack doit être « plein »).
// Un module inclus (0 €) ne peut donc pas figurer dans un pack ouvert, et un pack ouvert doit coûter MOINS que ses modules.
// Les packs Dossier banque et Commercialisation restent « bientôt » : leur contenu et leur prix sont à revoir par Albé
// avant toute ouverture (journal INTEGRATION-14). Ce test empêche de les ouvrir tels quels.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/billing/integration14-packs.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { MODULES_MISSION, PACKS_MISSION, VERSION_GRILLE, sommeModulesPackHT } from './catalogue.ts';
import { calculerDevisMission } from './mission.ts';

const prix = (code: string) => MODULES_MISSION.find((m) => m.code === code)!.prixHT;

test('packs ouverts : aucun module inclus (0 €) et prix du pack inférieur à la somme de ses modules', () => {
  const ouverts = PACKS_MISSION.filter((p) => p.statutOffre === 'disponible');
  assert.deepEqual(ouverts.map((p) => p.code), ['express', 'faisabilite']);
  for (const p of ouverts) {
    for (const l of p.modules) assert.ok(prix(l.code) > 0, `${p.code} : ${l.code} inclus`);
    assert.ok(p.prixHT < sommeModulesPackHT(p), `${p.code} : ${p.prixHT} € ≥ ${sommeModulesPackHT(p)} €`);
  }
});

test('packs Dossier banque et Commercialisation : fermés, et pas ouvrables tels quels (module inclus, prix à revoir)', () => {
  const db = PACKS_MISSION.find((p) => p.code === 'dossier_banque')!;
  const co = PACKS_MISSION.find((p) => p.code === 'commercialisation')!;
  assert.equal(db.statutOffre, 'bientot');
  assert.equal(co.statutOffre, 'bientot');
  assert.ok(db.modules.some((l) => l.code === 'M17') && prix('M17') === 0);
  assert.ok(co.modules.some((l) => l.code === 'M18') && prix('M18') === 0);
  // Prix actuel du pack Dossier banque (479 €) au-dessus de la somme de ses modules (456 €) : à refixer avant ouverture.
  assert.ok(db.prixHT > sommeModulesPackHT(db));
});

test('grille active : le devis M17 seul = pack Faisabilité + dossier inclus (1 190 jetons), jamais de pack fermé', () => {
  const d = calculerDevisMission([{ code: 'M17' }], { maintenant: Date.UTC(2026, 11, 7, 12) });
  assert.equal(d.version_grille, VERSION_GRILLE);
  assert.deepEqual(d.packs_appliques.map((p) => p.code), ['faisabilite']);
  assert.equal(d.total_jetons, 1190);
  assert.equal(d.lignes.find((l) => l.code === 'M17')!.tarif, 'inclus');
  const b = calculerDevisMission([{ code: 'M18' }], { maintenant: Date.UTC(2026, 11, 7, 12) });
  assert.equal(b.total_jetons, 770);
  assert.equal(b.lignes.find((l) => l.code === 'M18')!.prix_jetons, 0);
});
