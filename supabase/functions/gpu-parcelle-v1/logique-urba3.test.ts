// supabase/functions/gpu-parcelle-v1/logique-urba3.test.ts — URBA-3 : IDU d'arrondissement (Paris, Lyon, Marseille).
import * as na from 'node:assert/strict';
import { communeEtArrondissement, urlsCadastre } from './logique.ts';

Deno.test('PLM : commune globale + code_arr d’abord (vérifié le 02/12/2026 : 75111000BL0012 et 69383000EM0156 trouvées ainsi)', () => {
  na.deepEqual(urlsCadastre('75111000BL0012'), [
    'https://apicarto.ign.fr/api/cadastre/parcelle?code_insee=75056&code_arr=111&section=BL&numero=0012',
    'https://apicarto.ign.fr/api/cadastre/parcelle?code_insee=75111&section=BL&numero=0012',
  ]);
  na.match(urlsCadastre('69383000EM0156')[0], /code_insee=69123&code_arr=383&section=EM&numero=0156$/);
  na.deepEqual(communeEtArrondissement('13205'), { commune: '13055', arr: '205' });
  na.equal(communeEtArrondissement('75056'), null); na.equal(communeEtArrondissement('64065'), null);
  na.equal(urlsCadastre('64065000AP0350').length, 1);
});
