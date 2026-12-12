// supabase/functions/copilot-chat/agent/marche-ui-1.test.ts — MARCHE-UI-1
// Branchement SERVEUR : la sortie de get_dvf_comparables qui porte `selection_type` (MARCHE-TYPE-1) donne un composant
// `etude_marche` avec `selectionType` ; sans `selection_type`, le composant est IDENTIQUE à celui d'avant (blocDepuisEtude
// seul). SANS réseau : étude du jeu FICTIF par le vrai moteur ; index.ts n'est pas chargé.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
import test from 'node:test';
import assert from 'node:assert/strict';
import { composantsDeSortie, etudeMarcheDepuisDvf } from './reponse-blocs.ts';
import { validerBloc, type BlocEtudeMarche } from '../../_shared/conversation/blocs.ts';
import { construireEtudeMarche, type ParametresEtude, type TypeProjet } from '../../_shared/marche/etudeMarche.ts';
import { blocDepuisEtude, etudePourChat } from '../../_shared/marche/blocEtudeMarche.ts';
import { selectionParTypeProjet } from '../../_shared/marche/typeProjetDvf.ts';
import { GRANDE_VILLE_FICTIVE, grandeVilleFictive, SOURCE_FICTIVE } from '../../_shared/marche/__fixtures__/dvf-fictif.ts';

const compacte = (rayonM: number, typeProjet: TypeProjet | null) => etudePourChat(JSON.parse(JSON.stringify(construireEtudeMarche(grandeVilleFictive(), {
  centre: { lat: GRANDE_VILLE_FICTIVE.lat, lon: GRANDE_VILLE_FICTIVE.lon }, centreOrigine: 'point', rayonM, mois: 24, aujourdhui: '2026-12-12',
  moisDisponibles: 72, commune: { insee: GRANDE_VILLE_FICTIVE.insee, nom: GRANDE_VILLE_FICTIVE.nom }, source: SOURCE_FICTIVE, typeProjet,
} as ParametresEtude))));
const REF = `dvf-comparables-v1:${GRANDE_VILLE_FICTIVE.insee}`;

test('MARCHE-UI-1 — sans selection_type : composant identique à blocDepuisEtude (aucun champ ajouté)', () => {
  const etude = compacte(1000, null);
  const sortie = { status: 'ok', source: 'dvf-comparables-v1', data: { etude, point_origine: 'point' } };
  const [bloc] = composantsDeSortie('get_dvf_comparables', sortie);
  assert.deepEqual(bloc, blocDepuisEtude(etude, { ref: REF }));
  assert.equal('selectionType' in bloc, false);
});

test('MARCHE-UI-1 — avec selection_type : le composant porte selectionType et passe le contrat', () => {
  const etude = compacte(500, 'collectif');
  const selection_type = selectionParTypeProjet(etude, 'collectif');
  const sortie = { status: 'ok', source: 'dvf-comparables-v1', data: { etude, selection_type } };
  const blocs = composantsDeSortie('get_dvf_comparables', sortie);
  assert.equal(blocs.length, 1, 'le bloc enrichi n’est pas refusé par le contrat');
  const b = blocs[0] as BlocEtudeMarche;
  assert.equal(validerBloc(JSON.parse(JSON.stringify(b))).erreur, null);
  assert.equal(b.selectionType!.typeProjet, 'collectif');
  assert.equal(b.selectionType!.lignes!.find((l) => l.segment === 'neuf')!.source, selection_type.neuf!.source);
  assert.deepEqual(b.selectionType!.substitutions, selection_type.substitutions);
  // Tout le reste du bloc est celui d'avant.
  const { selectionType: _s, ...reste } = b;
  assert.deepEqual(reste, blocDepuisEtude(etude, { ref: REF }));
  // La consigne destinée au modèle ne passe jamais dans la carte.
  assert.doesNotMatch(JSON.stringify(b.selectionType), /consigne|Dis-le|prends selection_type/);
});

test('MARCHE-UI-1 — selection_type d’une forme inconnue ou sortie sans étude : rien n’est ajouté, rien n’est inventé', () => {
  const etude = compacte(1000, null);
  const avant = blocDepuisEtude(etude, { ref: REF });
  assert.deepEqual(etudeMarcheDepuisDvf({ status: 'ok', source: 'dvf-comparables-v1', data: { etude, selection_type: { typeProjet: 'bureaux' } } }), avant);
  assert.equal(etudeMarcheDepuisDvf({ status: 'ok', source: 'smartscore', data: { selection_type: { typeProjet: 'collectif', statut: 'non_disponible', substitutions: [] } } }), null);
});
