// src/spaces/copilot/rendu/dvfAncrage1.test.ts
// DVF-ANCRAGE-1 (production du 09/12) — « médiane 5 893 €/m² sur 311 ventes » en tête, « Transactions analysées 314 »
// dans le tableau de l'étude : le total compte ancien + neuf (3 VEFA), la médiane l'ancien des appartements. Le composant
// dit désormais exactement ce que chaque nombre compte. Échoue sur l'ancien code (libelleVentesRetenues absente).
// node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/dvfAncrage1.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { construireEtudeMarche } from '../../../../supabase/functions/_shared/marche/etudeMarche.ts';
import { blocDepuisEtude } from '../../../../supabase/functions/_shared/marche/blocEtudeMarche.ts';
import { GRANDE_VILLE_FICTIVE, grandeVilleFictive, SOURCE_FICTIVE } from '../../../../supabase/functions/_shared/marche/__fixtures__/dvf-fictif.ts';
import { libelleVentesRetenues } from './adaptateurs/marche.ts';

type BlocLibelle = Parameters<typeof libelleVentesRetenues>[0];

const etude = () => JSON.parse(JSON.stringify(construireEtudeMarche(grandeVilleFictive(), {
  centre: { lat: GRANDE_VILLE_FICTIVE.lat, lon: GRANDE_VILLE_FICTIVE.lon }, centreOrigine: 'point', rayonM: 1000, mois: 24,
  aujourdhui: '2026-12-09', moisDisponibles: 72, typeBien: 'Appartement',
  commune: { insee: GRANDE_VILLE_FICTIVE.insee, nom: GRANDE_VILLE_FICTIVE.nom }, source: SOURCE_FICTIVE,
})));

test('DVF-ANCRAGE-1 — libellé exact du total (ancien + neuf, types vendus) ; ancienne sortie : libellé d’avant', () => {
  const e = etude();
  const bloc = blocDepuisEtude(e, { ref: 'dvf-comparables-v1:99101' }) as NonNullable<ReturnType<typeof blocDepuisEtude>>;
  assert.ok(e.parType.neuf.Appartement.transactions > 0);
  assert.equal(libelleVentesRetenues(bloc), 'Ventes retenues — ancien + neuf (VEFA), appartements');
  assert.equal(libelleVentesRetenues({ segments: [{ segment: 'ancien', transactions: 12, mediane: null, moyenne: null }] } as BlocLibelle), 'Ventes retenues — ancien');
  assert.equal(libelleVentesRetenues({} as BlocLibelle), 'Transactions analysées');
});

// Le composant importe l'alias Vite « @shared » (non résolu par le chargeur de tests node) : contrôle sur la source.
test('DVF-ANCRAGE-1 — composant : le prix dit son effectif, le total dit ce qu’il compte, plus de « Transactions analysées » nu', () => {
  const src = readFileSync(new URL('./composants/EtudeMarche.tsx', import.meta.url), 'utf8');
  assert.match(src, /<dt>\{libelleVentesRetenues\(bloc\)\}<\/dt>/);
  assert.doesNotMatch(src, /<dt>Transactions analysées<\/dt>/);
  assert.match(src, /enrichi && ancien \? ` \(\$\{ancien\.transactions\.toLocaleString\('fr-FR'\)\} ventes\)` : ''/);
});
