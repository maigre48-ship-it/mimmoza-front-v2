// src/spaces/copilot/results/apiResultModel-segments.test.ts — MARCHE-ETUDE-NEUF-1
// Carte « Étude de marché » : sortie segmentée (interrupteur serveur allumé) → prix de sortie du neuf par type, tableau
// neuf / ancien × appartements / maisons, type comparé (affichage MARCHE-UI-1) ; « insuffisant » sans aucun prix ; la
// médiane tous biens n'est plus affichée. Sortie d'avant : carte identique. Données : extrait RÉEL d'Ascain, jeu FICTIF.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildApiResult } from './apiResultModel.ts';
import { etudeMarcheSegmentee } from '../../../../supabase/functions/_shared/marche/etudeMarcheSegments.ts';
import { segmenterVentesDvf } from '../../../../supabase/functions/_shared/marche/segmentsDvf.ts';
import { extraitReel } from '../../../../supabase/functions/_shared/marche/__fixtures__/dvf-reel.ts';
import { grandeVilleFictive } from '../../../../supabase/functions/_shared/marche/__fixtures__/dvf-fictif.ts';
import { filtreFonction, versVueDvf } from '../../../../supabase/functions/_shared/marche/__fixtures__/vue-dvf.ts';

const carte = (data: unknown) => buildApiResult({ id: 't', name: 'get_etude_marche', status: 'success', output: { status: 'ok', source: 'market-study-investisseur-v1', data } } as never)!;
const AVANT = { commune: { commune_nom: 'Ascain' }, marche_dvf: { nb_transactions: 62, prix_m2_median: 4631, perimetre: 'commune', perimetre_label: 'commune 64065', segments: 'neuf_et_ancien_melanges' }, scores: {} };
function segmentee(lignes: ReturnType<typeof versVueDvf>, typeProjet: string | undefined) {
  const brut = { core: { dvf: { segments_dvf: segmenterVentesDvf(lignes, { perimetreLibelle: 'commune 64065', periodeLibelle: '24 derniers mois' }) } } };
  return etudeMarcheSegmentee(structuredClone(AVANT) as Record<string, unknown>, brut, typeProjet);
}

test('sortie d’avant (interrupteur éteint) : carte inchangée, « Prix médian DVF »', () => {
  const c = carte(AVANT);
  assert.equal(c.metrics[0].label, 'Prix médian DVF');
  assert.equal(c.metrics[0].numericValue, 4631);
  assert.equal(c.tables.length, 0);
});

test('Ascain RÉEL, collectif : « Insuffisant » pour les appartements neufs, aucune médiane tous biens, type comparé affiché', () => {
  const c = carte(segmentee(versVueDvf(extraitReel('ascain-64065-extrait.csv')).filter(filtreFonction), 'collectif'));
  assert.equal(c.metrics.some((m) => m.label === 'Prix médian DVF'), false);
  const neuf = c.metrics.find((m) => m.label === 'Prix de sortie neuf · appartements neufs')!;
  assert.equal(neuf.value, 'Insuffisant');
  assert.equal(neuf.numericValue, undefined);
  assert.match(neuf.note!, /aucun prix retenu, rien n’est estimé/);
  assert.equal(JSON.stringify(c).includes('4631'), false);
  const t = c.tables.find((x) => x.title === 'Prix DVF par segment')!;
  assert.deepEqual(t.rows.filter((r) => r[0] === 'Neuf (VEFA)').map((r) => r[3]), ['Insuffisant', 'Insuffisant']);
  assert.ok(c.notes.some((n) => /^Type comparé : appartements \(projet collectif\)/.test(n)));
  assert.ok(c.notes.some((n) => /^Neuf \(VEFA\) : appartements neufs — insuffisant/.test(n)));
});

test('grande ville FICTIVE, collectif : prix de sortie = médiane des appartements neufs, avec ventes, périmètre et période', () => {
  const d = segmentee(versVueDvf(grandeVilleFictive()).filter(filtreFonction), 'collectif') as Record<string, any>;
  const c = carte(d);
  const neuf = c.metrics.find((m) => m.label === 'Prix de sortie neuf · appartements neufs')!;
  assert.equal(neuf.numericValue, d.marche_dvf.prix_de_sortie_neuf.lignes[0].mediane_eur_m2);
  assert.match(neuf.note!, /ventes VEFA · commune 64065 · 24 derniers mois$/);
});
