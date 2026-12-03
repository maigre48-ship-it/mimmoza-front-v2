// supabase/functions/ppr-detail-v1/logique.test.ts — URBA-3 : points d'accès GASPAR v1 actuels et lecture des réponses
// RÉELLES d'Ascain (64065), appels du 02/12/2026 (fixtures/reel-urba3-20261202.ts).
import * as na from 'node:assert/strict';
import { itemsPpr, normaliserPprGaspar, urlPprCommune, urlPprDetail, urlPprPoint } from './logique.ts';
import { GASPAR_PPRN_COMMUNE_64065, GASPAR_PPRN_DETAIL_64DDTM19870003, GASPAR_PPRN_POINT_ASCAIN } from '../_shared/urbanisme/fixtures/reel-urba3-20261202.ts';

Deno.test('URL : /api/v1/gaspar/pprn|pprt|pprm (sans jeton), jamais /api/v1/ppr ni /api/v2', () => {
  for (const u of [urlPprCommune('pprn', '64065'), urlPprPoint('pprt', 43.3468, -1.6245), urlPprDetail('pprm', 'X1')]) {
    na.match(u, /^https:\/\/georisques\.gouv\.fr\/api\/v1\/gaspar\/ppr[ntm]/); na.doesNotMatch(u, /api\/v1\/ppr\?|api\/v2/);
  }
  na.match(urlPprCommune('pprn', '64065'), /codeInsee=64065/); na.match(urlPprPoint('pprn', 43.3468, -1.6245), /latitude=43\.3468&longitude=-1\.6245/);
});

Deno.test('Ascain (réel) : PPR de 1997 approuvé (fiche), révision au point ; absence au point ≠ hors périmètre', () => {
  const items = itemsPpr({ commune: { pprn: GASPAR_PPRN_COMMUNE_64065 }, point: { pprn: GASPAR_PPRN_POINT_ASCAIN, pprt: { content: [] }, pprm: { content: [] } }, details: { '64DDTM19870003': GASPAR_PPRN_DETAIL_64DDTM19870003 }, insee: '64065' });
  na.equal(items.length, 2);
  const ancien = items.find((i) => i.id_gaspar === '64DDTM19870003')!;
  na.equal(ancien.statut, 'approuvé'); na.equal(ancien.opposable, true); na.equal(ancien.date_approbation, '1997-03-26');
  na.deepEqual(ancien.risques, ['Inondation']); na.equal(ancien.parcelle_dans_perimetre, null); na.equal(ancien.recherche_au_point, 'non_retourne');
  const rev = items.find((i) => i.id_gaspar === '64DDTM20160015')!;
  na.equal(rev.parcelle_dans_perimetre, true); na.equal(rev.revision_en_cours, true); na.equal(rev.opposable, false);
  na.match(rev.statut!, /révision/); na.deepEqual(rev.revise, ['64DDTM19870003']);
  // Sans recherche au point : jamais « false ».
  na.ok(itemsPpr({ commune: { pprn: GASPAR_PPRN_COMMUNE_64065 }, point: null }).every((i) => i.parcelle_dans_perimetre === null && i.recherche_au_point === 'non_testee'));
  // Sans fiche détaillée : statut non publié (null), jamais « approuvé » deviné.
  na.equal(normaliserPprGaspar(GASPAR_PPRN_COMMUNE_64065.content[0], 'pprn').statut, null);
});

// Correctif MEP-5 (02/12, journaux de production) : GASPAR v1 refuse « page=0 » (400) ; la première page est 1.
Deno.test('MEP-5 — URL GASPAR : première page = 1, jamais 0 (commune et point)', () => {
  for (const f of ['pprn', 'pprt', 'pprm'] as const) {
    const c = urlPprCommune(f, '64065'), p = urlPprPoint(f, 43.3484, -1.6214);
    if (!c.includes('&page=1&') || c.includes('page=0')) throw new Error(c);
    if (!p.includes('&page=1&') || p.includes('page=0')) throw new Error(p);
  }
});
