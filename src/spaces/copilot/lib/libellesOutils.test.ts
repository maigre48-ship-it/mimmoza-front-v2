// UX-IMAGES-1 — aucun nom d'outil interne visible dans le chat (défaut du 03/12 : puce « mission_carte »).
import test from 'node:test';
import assert from 'node:assert/strict';
import { LIBELLE_OUTIL_INCONNU, LIBELLES_OUTILS, libelleOutil, libelleStatutOutilInconnu } from './libellesOutils.ts';

const RE_NOM_INTERNE = /[a-z]+_[a-z_]+/;

test('défaut du 03/12 : la mission à la carte a un libellé français', () => {
  assert.equal(libelleOutil('mission_carte'), 'Mission à la carte');
});

test('tous les outils du serveur relevés le 03/12 ont un libellé français, sans nom interne', () => {
  const noms = ['commander_image', 'studio_lancer_rendu', 'studio_etat_rendu', 'proposer_mission', 'etat_mission', 'analyser_plan',
    'calculer_capacite', 'rechercher_parcelles', 'synthese_urbanisme', 'grille_vente', 'quartier_atouts', 'studio_dossier_client',
    'variantes_facade', 'configurateur_lot', 'revue_commentaires', 'projet_choisir', 'projet_bilan', 'bim_cout_travaux',
    'studio_proposer_film', 'studio_dessiner_batiment', 'extension_maison', 'maison_neuve', 'demander_utilisateur', 'memoriser'];
  for (const n of noms) {
    assert.ok(Object.prototype.hasOwnProperty.call(LIBELLES_OUTILS, n), `libellé manquant : ${n}`);
    assert.doesNotMatch(libelleOutil(n), RE_NOM_INTERNE, n);
  }
  for (const [n, l] of Object.entries(LIBELLES_OUTILS)) assert.doesNotMatch(l, RE_NOM_INTERNE, `${n} → ${l}`);
});

test('outil inconnu : repli français par famille, puis générique — jamais le nom brut', () => {
  assert.equal(libelleOutil('studio_nouvel_outil'), 'Travail dans le Studio');
  assert.equal(libelleOutil('get_nouvelle_source'), 'Consultation de données');
  assert.equal(libelleOutil('mission_nouvelle_chose'), 'Mission en cours');
  assert.equal(libelleOutil('outil_secret_xyz'), LIBELLE_OUTIL_INCONNU);
  assert.notEqual(libelleOutil('constructor'), undefined);
  assert.equal(libelleOutil('toString'), LIBELLE_OUTIL_INCONNU);
});

test('étapes d’agent détaillées conservées (BIM-17)', () => {
  assert.equal(libelleOutil('projet_etat', { sections: ['rendus'] }), 'Lecture de l’état du projet (rendus)');
});

test('statut inconnu jamais affiché brut', () => {
  assert.equal(libelleStatutOutilInconnu('pending'), 'En attente…');
  assert.equal(libelleStatutOutilInconnu('bizarre_interne'), 'Terminé');
});
