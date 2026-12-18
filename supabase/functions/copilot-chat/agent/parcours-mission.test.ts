// supabase/functions/copilot-chat/agent/parcours-mission.test.ts
// MISSION-ECARTS-1 (point 6) — le bloc « PARCOURS — FAIT FOI » hérite de la mission à la carte livrée (sortie de l'outil
// mission_carte relue dans copilot_tool_calls). Jeu : forme EXACTE de la sortie de production du 18/12 (Ascain, mission
// mc-ac2f695a-…, M01/M06/M07 livrés, M08/M12a/M12b/M14/M15 en échec dans la mission, bons M14 6 vues et M15).
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs \
//        --import ./scripts/crochets-tests.mjs --test supabase/functions/copilot-chat/agent/parcours-mission.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { blocParcoursServeur, sourcesServeur, type EntreeParcoursServeur } from './parcours-chat.ts';
import { consigneMissionLivree, heriterMissionServeur, missionDeLaSortie, missionLivreeDesSorties } from './parcours-mission.ts';

const MC = 'mc-ac2f695a-5efc-4f33-b4d0-0423b5ccd22b';
const STATUTS: Record<string, string> = { M01: 'termine', M03: 'termine', M04: 'termine', M05: 'termine', M06: 'termine', M07: 'termine', M13: 'termine', M18: 'termine', M08: 'echec', M12a: 'echec', M12b: 'echec', M14: 'echec', M15: 'echec', M17: 'termine' };
const sortieProduction = (avecMaquette = true) => ({
  status: 'ok', source: 'mission-carte',
  data: {
    kind: 'mission_carte_v1', operation: 'valider', mission_id: MC,
    mimmoza_blocs: { version: 1, blocs: [
      { type: 'progression_taches', titre: 'Avancement de la mission', origine: 'gestionnaire_taches', etapes: Object.entries(STATUTS).map(([c, s]) => ({ id: `${MC}-${c}`, libelle: c, statut: s })) },
      { type: 'texte', markdown: '### Récapitulatif de la mission' },
    ] },
    ...(avecMaquette ? { maquette_3d: {
      type: 'maquette_3d', module: 'M07', libelle: 'Ouvrir la maquette 3D', panneau: 'pro', evenement: 'mimmoza:ouvrir-maquette-3d',
      rendus: [
        { bon: 'bon1.xxx', vues: ['trois_quarts_gauche', 'face'], jetons: 7390, module: 'M14', libelle: '6 images de la mission', expire_le: '2027-01-17T10:43:22.768Z' },
        { bon: 'bon1.yyy', vues: [], jetons: 1490, module: 'M15', libelle: 'Film 60 s de la mission', expire_le: '2027-01-17T10:43:22.986Z' },
      ],
      proposition: { titre: 'Proposition Mimmoza — Ascain', commune: 'Ascain', parcelles: ['64065000AI0001', '64065000AI0002'], programme: { nb_logements: 12 } },
    } } : {}),
  },
});
const entree = (missionALaCarte?: ReturnType<typeof missionDeLaSortie>): EntreeParcoursServeur => ({
  instantane: null, mission: null, preparation: null, travaux: [], textesUtilisateur: [],
  messageCourant: 'Je voudrais maintenant les images de synthèse de mon projet', ...(missionALaCarte !== undefined ? { missionALaCarte } : {}),
});

test('lecture de la sortie de production : statuts par module, parcelles, commune, 12 logements, bons M14 / M15', () => {
  const m = missionDeLaSortie(sortieProduction())!;
  assert.equal(m.missionId, MC);
  assert.equal(m.modules.M12a, 'echec');
  assert.equal(m.modules.M07, 'termine');
  assert.deepEqual(m.parcelles, ['64065000AI0001', '64065000AI0002']);
  assert.equal(m.commune, 'Ascain');
  assert.equal(m.nbLogements, 12);
  assert.equal(m.maquette, true);
  assert.deepEqual(m.bons.map((b) => [b.module, b.jetons]), [['M14', 7390], ['M15', 1490]]);
  assert.equal(missionDeLaSortie({ status: 'ok', data: { mimmoza_blocs: { blocs: [] } } }), null, 'configurateur seul : rien');
  assert.equal(missionDeLaSortie(null), null);
  assert.equal(missionLivreeDesSorties([{ status: 'ok', data: {} }, sortieProduction()])?.missionId, MC, 'la plus récente lisible');
});

test('bloc FAIT FOI : terrain, programme et volume FAITS ; images → maquette 3D › Images & film pro, bons déjà commandés', () => {
  const m = missionDeLaSortie(sortieProduction());
  const s = sourcesServeur(entree(m));
  assert.equal(s.terrain, 'AI0001 + AI0002 · Ascain — terrain de la mission');
  assert.equal(s.conception?.statut, 'terminee');
  assert.match(s.conception?.resume ?? '', /12 logements retenus/);
  assert.equal(s.volume.pret, true);
  const { bloc, parcours } = blocParcoursServeur(entree(m));
  assert.ok(parcours);
  for (const n of [1, 2, 3]) assert.equal(parcours!.etapes.find((e) => e.numero === n)?.statut, 'fait', `étape ${n}`);
  assert.match(bloc, /MISSION À LA CARTE LIVRÉE/);
  assert.match(bloc, /Ne redemande JAMAIS le terrain/);
  assert.match(bloc, /« Ouvrir la maquette 3D » .* « Images & film pro »/);
  assert.match(bloc, /DÉJÀ COMMANDÉS dans la mission : 6 images de la mission \(7390 jetons au plus, débités à la livraison\), bon valable jusqu’au 17\/01\/2027 ; Film 60 s de la mission/);
});

test('sans mission (absente, null, illisible, M07 non livré) : bloc d’avant à l’identique', () => {
  const avant = blocParcoursServeur(entree());
  assert.equal(blocParcoursServeur(entree(null)).bloc, avant.bloc);
  assert.equal(blocParcoursServeur(entree(missionDeLaSortie({ data: {} }))).bloc, avant.bloc);
  assert.match(avant.bloc, /PARCOURS/);
  const sansMaquette = missionDeLaSortie(sortieProduction(false))!;
  assert.equal(sansMaquette.maquette, false);
  assert.equal(consigneMissionLivree(sansMaquette), '', 'pas de maquette dessinable : aucune consigne de rendu');
});

test('héritage : ne remplace jamais un terrain, une conception ou une 3D déjà connus (même objet sinon)', () => {
  const m = missionDeLaSortie(sortieProduction());
  const base = sourcesServeur(entree());
  const connu = { ...base, terrain: 'AI0002 · Ascain', conception: { statut: 'terminee', resume: 'conception réelle' }, volume: { pret: true, resume: '3D préparée' } };
  assert.equal(heriterMissionServeur(connu, m), connu);
  assert.equal(heriterMissionServeur(base, null), base);
});
