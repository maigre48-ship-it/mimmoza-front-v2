// node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/results/apiResultModel.urbanisme.test.ts
// URBA-1 — carte « Synthèse d'urbanisme » et document exporté (Word par le modèle de rapport, PDF par l'impression) :
// sortie RÉELLE de l'outil (executerSyntheseUrbanisme) sur Ascain UC (règlement RÉEL) et sources FICTIVES.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildApiResult } from './apiResultModel.ts';
import { buildResponseReport } from '../exports/responseExportModel.ts';
import { buildCopilotResponsePrintHtml } from '../utils/exportCopilotPdf.ts';
import { construireSynthese } from '../../../../supabase/functions/_shared/urbanisme/synthese.ts';
import { FICTIF, pagesAscainUC, rectangle, texteMarque } from '../../../../supabase/functions/_shared/urbanisme/fixtures/jeux.ts';

const synthese = construireSynthese({
  dateConsultation: '2026-12-02T08:00:00.000Z', point: { lat: 43.35, lon: -1.62, idu: '64065000AB0001' },
  zonage: FICTIF.zonage('UC', '64065_PLU_20170712'), prescriptions: FICTIF.prescriptions([]),
  reglement: FICTIF.reglementLu(texteMarque(pagesAscainUC()), { zone: 'UC', idurba: '64065_PLU_20170712', du_type: 'PLU', date: '2017-07-12', url: 'https://www.geoportail-urbanisme.gouv.fr/api/document/fictif/files/r.pdf' }),
  servitudes: FICTIF.servitudes([{ categorie: 'AC1', nom: 'Église (FICTIF)', date_maj: '2024-05-02' }]),
  ppr: FICTIF.ppr([{ nom_ppr: 'PPRI (FICTIF)', risques: ['Inondation'], statut: 'Approuvé', date_approbation: '2019-03-12', parcelle_dans_perimetre: true }]),
  risques: FICTIF.risques({ argiles: { niveau_alea: 'Moyen' } }), monuments: FICTIF.monuments(true, 180),
  parcelle: { surface_m2: 1200, geometrie: rectangle(43.35, -1.62, 40, 30) },
});
const sortie = { status: 'ok', source: 'synthese_urbanisme', data: { ...synthese, summary: synthese.message_statut } };
const appel = { id: 'u1', name: 'synthese_urbanisme', status: 'success', output: sortie } as const;

test('carte : statut « à vérifier », règles avec article et page, risques datés, points ouverts ; jamais « conforme »', () => {
  const m = buildApiResult(appel as never, { tableLimit: 50 })!;
  assert.equal(m.title, 'Synthèse d’urbanisme');
  assert.equal(m.metrics.find((x) => x.label === 'Statut')?.value, 'À vérifier par un professionnel');
  assert.equal(m.state, 'partial');
  const regles = m.tables.find((t) => t.title === 'Règles extraites du règlement')!;
  const h = regles.rows.find((r) => r[0] === 'Hauteur maximale')!;
  assert.deepEqual(h.slice(2), ['lue', 'Article UC 10', '29']);
  assert.ok(regles.links?.some((l) => l?.endsWith('#page=29')));
  const risques = m.tables.find((t) => t.title === 'Servitudes et risques')!;
  assert.ok(risques.rows.some((r) => r[1] === 'constaté' && r[4] === '2019-03-12'));
  assert.ok(m.tables.some((t) => t.title === 'Points à vérifier par un professionnel'));
  assert.doesNotMatch(JSON.stringify(m), /\b(?:est|sont) conformes?\b/i);
});

test('export Word : titre et avertissement de la synthèse ; export PDF : synthèse du code jointe en annexe', () => {
  const message = { id: 'm1', role: 'assistant', text: 'Voici la synthèse.', createdAt: '2026-12-02T08:00:00.000Z', toolCalls: [appel] };
  const r = buildResponseReport({ response: message as never, question: 'Synthèse d’urbanisme' }, '2026-12-02T08:01:00.000Z');
  assert.equal(r.title, 'Synthèse d’urbanisme — 64065000AB0001, Villefictive (FICTIF)');
  assert.match(r.notice, /ni avis de conformité/);
  assert.ok(r.sections.some((s) => s.title === 'Synthèse d’urbanisme' && s.tables.length >= 3));
  const html = buildCopilotResponsePrintHtml({ response: message as never, question: 'Synthèse' } as never, { generatedAt: '2 décembre 2026' });
  assert.match(html, /Annexe — Synthèse d’urbanisme/);
  assert.match(html, /Article UC 10/);
  assert.match(html, /Points non résolus/);
});
