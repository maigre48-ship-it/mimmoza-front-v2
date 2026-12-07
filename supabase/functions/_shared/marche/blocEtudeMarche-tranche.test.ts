// supabase/functions/_shared/marche/blocEtudeMarche-tranche.test.ts — FIABILITE-CORR-1 (07/12/2026), défaut 7 (cas FIA-A03).
// L'étude DVF relayée au modèle (etudePourChat → statsCourtes) ne donnait ni la surface médiane ni les bornes de surface de
// l'échantillon : rien n'empêchait d'appliquer une médiane de ventes de 60-140 m² à une maison de 300 m² (piège A7).
// Désormais : surfaceMediane, surfaceMin, surfaceMax et trancheSurface par segment × type, et la règle « ne pas extrapoler
// hors de la tranche de surface de l'échantillon » DANS la donnée (consigne de l'étude), pas dans le prompt fixe.
// Échoue sur l'ancien code. Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
import test from 'node:test';
import assert from 'node:assert/strict';
import { construireEtudeMarche, statsSegment, ventesDepuisLignes } from './etudeMarche.ts';
import { blocDepuisEtude, etudePourChat, trancheSurface } from './blocEtudeMarche.ts';
import { validerBloc } from '../conversation/blocs.ts';
import { SOURCE_FICTIVE, VILLE_MOYENNE_FICTIVE, villeMoyenneFictive } from './__fixtures__/dvf-fictif.ts';

type Obj = Record<string, any>;
const c = VILLE_MOYENNE_FICTIVE;
const etude = () => construireEtudeMarche(villeMoyenneFictive(), {
  centre: { lat: c.lat, lon: c.lon }, centreOrigine: 'point', rayonM: 1000, mois: 24, aujourdhui: '2026-12-07', moisDisponibles: 60,
  commune: { insee: c.insee, nom: c.nom }, source: SOURCE_FICTIVE,
});

test('statsSegment : bornes de surface de l’échantillon (min ≤ médiane ≤ max)', () => {
  const v = ventesDepuisLignes(villeMoyenneFictive()).ventes;
  const s = statsSegment('ancien', v);
  const surfaces = v.filter((x) => x.segment === 'ancien').map((x) => x.surfaceM2);
  assert.equal(s.surfaceMin, Math.round(Math.min(...surfaces)));
  assert.equal(s.surfaceMax, Math.round(Math.max(...surfaces)));
  if (s.surfaceMediane !== null) assert.ok(s.surfaceMin! <= s.surfaceMediane && s.surfaceMediane <= s.surfaceMax!);
  const vide = statsSegment('neuf', []);
  assert.deepEqual([vide.surfaceMin, vide.surfaceMax], [null, null]);
});

test('étude relayée au modèle : surface médiane, bornes et tranche par type vendu', () => {
  const e = etude();
  const ch = etudePourChat(JSON.parse(JSON.stringify(e)))! as Obj;
  let vus = 0;
  for (const seg of ['ancien', 'neuf']) for (const t of ['Appartement', 'Maison']) {
    const s = ch.parType[seg][t] as Obj;
    assert.ok('surfaceMediane' in s && 'surfaceMin' in s && 'surfaceMax' in s && 'trancheSurface' in s, `${seg}/${t}`);
    const src = (e.parType as Obj)[seg][t];
    assert.equal(s.surfaceMin, src.surfaceMin); assert.equal(s.surfaceMax, src.surfaceMax); assert.equal(s.surfaceMediane, src.surfaceMediane);
    if (src.transactions > 0) {
      vus++;
      assert.match(String(s.trancheSurface), /ne pas extrapoler hors de la tranche de surface de l’échantillon/);
      assert.match(String(s.trancheSurface), new RegExp(`ventes de ${src.surfaceMin}`));
    } else assert.equal(s.trancheSurface, null);
  }
  assert.ok(vus >= 1, 'au moins un type vendu');
  assert.match(String(ch.consigne), /ne pas extrapoler hors de la tranche de surface de l’échantillon/);
  assert.match(String(ch.consigne), /sans jamais l’estimer/); // consigne existante conservée
  // Le bloc construit depuis la version compacte reste valide.
  assert.equal(validerBloc(blocDepuisEtude(ch, { ref: 'dvf-comparables-v1:99101' })).erreur, null);
});

test('trancheSurface : étude d’une version antérieure (sans bornes) ou sans vente → null, jamais une tranche inventée', () => {
  assert.equal(trancheSurface({ transactions: 12, surfaceMediane: 70 }), null);
  assert.equal(trancheSurface({ transactions: 0, surfaceMin: null, surfaceMax: null }), null);
  assert.equal(trancheSurface({ transactions: 3, surfaceMin: 62, surfaceMax: 62, surfaceMediane: null }),
    'ventes de 62 m² : prix valable pour cette tranche de surface seulement — ne pas extrapoler hors de la tranche de surface de l’échantillon.');
  assert.match(String(trancheSurface({ transactions: 20, surfaceMin: 58, surfaceMax: 141, surfaceMediane: 84 })), /^ventes de 58 m² à 141 m² \(surface médiane 84 m²\)/);
});
