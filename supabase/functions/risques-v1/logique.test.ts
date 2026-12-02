// supabase/functions/risques-v1/logique.test.ts — URBA-3 : plus aucun point d'accès mort ; lecture des réponses réelles.
import * as na from 'node:assert/strict';
import { buildV1Endpoints, fusionnerPpr, mapCount, mapPprFlags } from './logique.ts';
import { GASPAR_PPRN_POINT_ASCAIN, SSP_SIS_PARIS_11 } from '../_shared/urbanisme/fixtures/reel-urba3-20261202.ts';

Deno.test('points d’accès : ni /ppr, ni /sis, ni /infosols, ni /sites_sols_pollues (404 depuis la collecte réelle du 02/12/2026)', () => {
  const u = buildV1Endpoints({ lat: 43.3468, lon: -1.6245, commune_insee: '64065', radius_m: 500 });
  const tout = JSON.stringify(u);
  na.doesNotMatch(tout, /api\/v1\/(?:ppr|sis|infosols|sites_sols_pollues)\?/);
  na.equal(u.ppr_point.length, 3); na.match(u.ppr_point[0], /gaspar\/pprn\?latitude=43\.3468&longitude=-1\.6245/);
  na.match(u.sis_candidates[0], /ssp\/conclusions_sis\?latlon=-1\.6245,43\.3468&rayon=500/);
});

Deno.test('lecture : PPRN-I au point → PPRN + inondation ; SIS « results » ; toutes familles en échec → null', () => {
  const ppr = fusionnerPpr([GASPAR_PPRN_POINT_ASCAIN, { content: [] }, null]);
  na.deepEqual(mapPprFlags(ppr), { pprn: true, pprt: false, inond: true });
  na.equal(fusionnerPpr([null, null, null]), null);
  na.equal(mapCount(SSP_SIS_PARIS_11), 1);
  na.equal(mapCount({ results: 220, data: [{}, {}] }), 220);
});
