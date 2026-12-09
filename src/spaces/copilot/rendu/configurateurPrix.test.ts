// src/spaces/copilot/rendu/configurateurPrix.test.ts
// PARCOURS-MISSION-1 (PC-B, D-1 ; PC-C, D-2) — saisies côté site : prix de vente HT facultatif porté par la validation du
// configurateur, champ « hauteur / niveaux » de la carte d'une mission en attente. Module pur, aucun réseau.
//   node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/configurateurPrix.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import { devisDeSelection, lireValidation, messageValidation, prixSaisiNet, selectionDuPack } from '../../../../supabase/functions/_shared/mission-carte/configurateur.ts';
import { messageReponseMission } from './reponseMission.ts';
import type { ActionProposee } from '../../../../supabase/functions/_shared/conversation/blocs.ts';

const sel = selectionDuPack('faisabilite');
const d = devisDeSelection(sel, { maintenant: Date.UTC(2026, 11, 9) });
const base = { missionId: 'mc-site', selection: d.lignes.map((l) => l.code), totalJetons: d.total_jetons, versionGrille: d.version_grille, empreinteCatalogue: d.empreinte_catalogue, adresse: 'section AI n° 2 à Ascain' };

test('prix saisi : 1 000 à 50 000 € HT/m², espaces et virgule tolérés ; sinon ignoré (jamais corrigé)', () => {
  assert.equal(prixSaisiNet('5 200'), 5200);
  assert.equal(prixSaisiNet('5200,4'), 5200);
  assert.equal(prixSaisiNet(7500), 7500);
  for (const x of ['', '999', '60000', 'abc', null, undefined]) assert.equal(prixSaisiNet(x), undefined, String(x));
});

test('validation du configurateur : le prix saisi part avec la validation et revient au serveur ; absent → rien d’ajouté', () => {
  const avec = lireValidation(messageValidation({ ...base, prixVenteHtM2: 5200 }, 'p1'))!;
  assert.equal(avec.prixVenteHtM2, 5200);
  assert.equal(avec.adresse, 'section AI n° 2 à Ascain');
  const sans = messageValidation(base, 'p1');
  assert.doesNotMatch(sans, /prix_vente_ht_m2|Mon prix de vente/);
  assert.equal(lireValidation(sans)!.prixVenteHtM2, undefined);
});

test('carte d’une mission en attente de la hauteur : réponse texte « R+3 » envoyée telle quelle (lue par le serveur)', () => {
  const action: ActionProposee = { action: 'repondre_mission', objet: { type: 'mission', id: 'mc-site' }, libelle: 'Envoyer ma réponse', contexte: { champ: 'hauteur_ou_niveaux', saisie: 'texte', exemple: 'ex. 12 m ; 4 niveaux ; R+3' } };
  const m = messageReponseMission(action, 'R+3', 'p1');
  assert.ok(m);
  assert.match(m!, /Ma réponse : R\+3/);
  assert.match(m!, /"champ":\s*"hauteur_ou_niveaux"/);
});
