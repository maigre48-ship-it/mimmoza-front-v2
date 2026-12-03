// supabase/functions/risk-study-v1/georisques.test.ts — RISQUES-2 : adresses Géorisques v1 et lecture des réponses.
// Réponses RÉELLES enregistrées le 02/12/2026 (URBA-3) ; aucune requête réseau.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
import * as na from 'node:assert/strict';
import { alea_rga, listeV1, pprDepuisGaspar, urlsRiskStudy } from './georisques.ts';
import { GASPAR_PPRN_COMMUNE_64065, SSP_SIS_PARIS_11 } from '../_shared/urbanisme/fixtures/reel-urba3-20261202.ts';

Deno.test('RISQUES-2 — aucune adresse morte (/gaspar/ppr, /sis, /argiles), aucun bbox, pages à partir de 1', () => {
  const urls = [
    ...urlsRiskStudy.ppr('64065').map((x) => x.url),
    urlsRiskStudy.sis(43.3484, -1.6214), urlsRiskStudy.rga(43.3484, -1.6214),
    urlsRiskStudy.cavites(43.3484, -1.6214, 1, 50), urlsRiskStudy.mvt(43.3484, -1.6214, 3, 50), urlsRiskStudy.icpe(43.3484, -1.6214, 2, 100),
  ];
  for (const u of urls) {
    na.doesNotMatch(u, /\/gaspar\/ppr\?|\/api\/v1\/sis\?|\/argiles\?|bbox=|page=0/, u);
    na.match(u, /^https:\/\/georisques\.gouv\.fr\/api\/v1\//);
  }
  na.deepEqual(urlsRiskStudy.ppr('64065').map((x) => x.famille), ['pprn', 'pprt', 'pprm']);
  na.match(urlsRiskStudy.cavites(43.3484, -1.6214, 1, 50), /latlon=-1\.6214,43\.3484&rayon=1000&/);
  na.match(urlsRiskStudy.sis(43.3484, -1.6214), /\/ssp\/conclusions_sis\?latlon=-1\.6214,43\.3484&rayon=1000/);
});

Deno.test('RISQUES-2 — PPR d’Ascain (GASPAR réel) : deux plans, la révision signalée, pas de doublon', () => {
  const r = pprDepuisGaspar([
    { famille: 'pprn', json: GASPAR_PPRN_COMMUNE_64065 },
    { famille: 'pprt', json: { totalElements: 0, content: [] } },
    { famille: 'pprm', json: null },
  ]);
  na.equal(r.ok, true);
  na.deepEqual(r.liste.map((p) => p.code), ['64DDTM19870003', '64DDTM20160015']);
  na.equal(r.liste[0].libelle, 'PPR - ASCAIN');
  na.equal(r.liste[1].etat, 'révision en cours');
  na.equal(pprDepuisGaspar([{ famille: 'pprn', json: null }]).ok, false);
});

Deno.test('RISQUES-2 — SIS (SSP réel, Paris 11e) lu dans `data` ; argiles lues objet ou liste', () => {
  const sis = listeV1(SSP_SIS_PARIS_11);
  na.equal(sis.length, 1); na.equal(sis[0].id_sis, '75SIS05452');
  na.equal(alea_rga({ exposition: 'Exposition moyenne', code: '2' }), 'Exposition moyenne');
  na.equal(alea_rga({ data: [{ niveau_alea: 'Fort' }] }), 'Fort');
  na.equal(alea_rga({}), null);
});
