// supabase/functions/couts-renovation-v1/calcul.test.ts — BILAN-INDICES-2
// Lancement : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
// couts-renovation-v1 calcule sur le BARÈME UNIQUE (_shared/finance/marchand/travaux) : mêmes prix que le simulateur.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CATALOGUE, MARGE_FOURCHETTE, NIVEAUX_GLOBAUX, compute } from './calcul.ts';
import { PROFILS_NIVEAU, prixPoste } from '../_shared/finance/marchand/travaux/bareme.ts';
import { computeTravauxSimulation } from '../_shared/finance/marchand/travaux/simulateur.ts';

const r100 = (x: number) => Math.round(x / 100) * 100;

test('poste par poste : prix du barème unique × quantité × zone, fourchette ± 15 %', () => {
  const p = prixPoste('cuisine_pack')!.standard + prixPoste('cuisine_pose')!.standard;
  const a = compute({ postes: [{ poste: 'cuisine' }] }) as any;
  assert.equal(a.status, 'ok');
  assert.deepEqual([a.stats.postes[0].cout_bas, a.stats.postes[0].cout_haut], [r100(p * (1 - MARGE_FOURCHETTE)), r100(p * (1 + MARGE_FOURCHETTE))]);
  assert.equal(a.stats.region, 'province');
  const paris = compute({ postes: [{ poste: 'cuisine' }], code_commune: '75111' }) as any;
  assert.equal(paris.stats.postes[0].cout_haut, r100(p * 1.5 * (1 + MARGE_FOURCHETTE)));
  const eco = compute({ postes: [{ poste: 'peinture', quantite: 100 }], gamme: 'economique' }) as any;
  assert.equal(eco.stats.postes[0].cout_bas, r100(prixPoste('mur_peinture_simple')!.eco * 100 * (1 - MARGE_FOURCHETTE)));
});

test('chaque poste du catalogue pointe sur des postes du barème unique', () => {
  for (const [k, d] of Object.entries(CATALOGUE)) for (const [code] of d.composants) assert.ok(prixPoste(code), `${k} → ${code}`);
});

test('forfait global = simulateur, profil de référence du niveau, avant aléas ± 15 % ; clés du tchat inchangées', () => {
  assert.deepEqual(Object.keys(NIVEAUX_GLOBAUX).sort(), ['complete', 'lourde', 'moyenne', 'partielle', 'rafraichissement']);
  for (const [cle, niveau] of Object.entries(NIVEAUX_GLOBAUX)) {
    const sim = computeTravauxSimulation({ version: 1, mode: 'simple', range: 'standard', renovationLevel: niveau, surfaceTotalM2: 60, complexity: 1,
      codeCommune: '92012', options: PROFILS_NIVEAU[niveau], pieces: [], updatedAt: '' });
    const r = compute({ surface_habitable_m2: 60, niveau_global: cle, code_commune: '92012' }) as any;
    assert.equal(r.stats.sous_total_bas, r100(sim.total * (1 - MARGE_FOURCHETTE)), cle);
    assert.equal(r.stats.sous_total_haut, r100(sim.total * (1 + MARGE_FOURCHETTE)), cle);
    assert.equal(r.stats.region, 'idf');
  }
});

test('contrat de sortie conservé (champs lus par copilot-chat) ; no_data inchangé', () => {
  const r = compute({ surface_habitable_m2: 60, niveau_global: 'lourde' }) as any;
  for (const k of ['surface_habitable_m2', 'gamme', 'alea_pct', 'postes', 'sous_total_bas', 'sous_total_haut', 'alea_bas', 'alea_haut', 'maitrise_oeuvre', 'total_bas', 'total_haut', 'ratio_implicite_eur_m2', 'coherence', 'postes_inconnus', 'postes_ignores', 'avertissement']) assert.ok(k in r.stats, k);
  assert.equal(r.source, 'barème rénovation Mimmoza');
  assert.match(r.stats.avertissement, /validé par Albé le 08\/12\/2026/);
  assert.equal((compute({}) as any).status, 'no_data');
  assert.equal((compute({ postes: [{ poste: 'licorne' }] }) as any).status, 'no_data');
});
