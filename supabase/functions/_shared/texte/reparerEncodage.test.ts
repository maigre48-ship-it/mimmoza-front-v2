// supabase/functions/_shared/texte/reparerEncodage.test.ts — URBA-3 : accents remplacés par « ? » à la source.
import * as na from 'node:assert/strict';
import { accentsPerdus, reparerEncodage, reparerEncodageProfond } from './reparerEncodage.ts';
import { LIBELLE_GPU_SAINT_CLOUD_LIN } from '../urbanisme/fixtures/reel-urba3-20261202.ts';

Deno.test('libellé réel du GPU de Saint-Cloud : accents rétablis par lexique fermé', () => {
  na.equal(accentsPerdus(LIBELLE_GPU_SAINT_CLOUD_LIN), true);
  na.equal(reparerEncodage(LIBELLE_GPU_SAINT_CLOUD_LIN), "Linéaire de diversité commerciale au titre de l'article L123-1-5 II 5° du Code de l'urbanisme (remplacé par L. 151-16) : La transformation en logement de locaux commerciaux est interdite au rez de chaussée.");
  na.equal(reparerEncodage('Emplacement r?serv? n?3'), 'Emplacement réservé n°3');
});

Deno.test('rien d’inventé : URL, ponctuation, mot hors lexique inchangés ; mojibake toujours réparé', () => {
  const u = 'https://apicarto.ign.fr/api/cadastre/parcelle?code_insee=75056&code_arr=111';
  na.equal(reparerEncodage(u), u);
  na.equal(reparerEncodage('Qu?est-ce ?'), 'Qu?est-ce ?');
  na.equal(reparerEncodage('Zz?zz'), 'Zz?zz');
  na.equal(reparerEncodage('HÃ´pital de la Reine'), 'Hôpital de la Reine');
  na.deepEqual(reparerEncodageProfond({ libelle: 'Espace bois? class?', urlfic: u }), { libelle: 'Espace boisé classé', urlfic: u });
});
