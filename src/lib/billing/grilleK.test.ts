// GRILLE-K-1 (17/12/2026) — côté SITE : la grille 2026-12-k (M12b dépend de M07) lue en base est appliquée au démarrage
// (grilleActiveNavigateur.ts → appliquerGrilleServeur) ; le configurateur de mission (grille du bloc) affiche alors les
// mêmes dépendances que le serveur. 2026-12-i reste applicable (même code, aucune divergence pendant la bascule).
// Lancé par npm test (node --test).
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import {
  VERSION_GRILLE, empreinteCatalogue, fnv1a, jsonCanonique, lignesCatalogue,
} from '../../../supabase/functions/_shared/billing/catalogue.ts';
import {
  appliquerGrilleServeur, calculerNouvelleGrille, revenirAuCatalogueDuCode, validerChangements, type LigneServeur,
} from '../../../supabase/functions/_shared/billing/grilleDynamique.ts';
import { VERSION_GRILLE_K, lignesGrilleK } from '../../../supabase/functions/_shared/billing/grille-2026-12-k.ts';
import { grilleAJour, grilleDuBloc, phrasePrerequis } from '../../../supabase/functions/_shared/mission-carte/configurateur.ts';

const commeEnBase = (l: readonly object[]) => l.map((x) => ({ ...x, prix_ht_eur: String((x as { prix_ht_eur: number }).prix_ht_eur) })) as LigneServeur[];
function publier(changements: readonly object[], version: string) {
  const n = calculerNouvelleGrille({ version: VERSION_GRILLE, empreinte: empreinteCatalogue(), lignes: commeEnBase(lignesCatalogue()) }, validerChangements(changements), version);
  assert.equal(appliquerGrilleServeur(n.version, n.empreinte, commeEnBase(n.lignes)).ok, true);
  return n;
}
/** Production du 17/12 : 2026-12-i (ffabbe20). */
function productionI() {
  publier([{ genre: 'module_mission', code: 'M07', champ: 'statut', valeur: 'disponible' }], '2026-12-e');
  return publier([
    { genre: 'module_mission', code: 'M14', champ: 'statut', valeur: 'disponible' },
    { genre: 'module_mission', code: 'M15', champ: 'libelle', valeur: 'Film 60 s Full HD 1080p' },
    { genre: 'module_mission', code: 'M15', champ: 'statut', valeur: 'disponible' },
  ], '2026-12-i');
}

afterEach(() => revenirAuCatalogueDuCode());

test('site : 2026-12-i puis 2026-12-k appliquées par le même code ; le configurateur suit la grille du bloc', () => {
  const i = productionI();
  assert.equal(i.empreinte, 'ffabbe20');
  const blocI = { versionGrille: '2026-12-i', empreinteCatalogue: 'ffabbe20' };
  assert.equal(grilleAJour(blocI), true);
  assert.match(phrasePrerequis('M12b', grilleDuBloc(blocI))!, /^Exige : Maquette BIM \(IFC\)/);

  const lignes = lignesGrilleK(i.lignes);
  const empreinte = fnv1a(jsonCanonique({ version: VERSION_GRILLE_K, jeton_valeur_eur: 0.1, lignes }));
  assert.equal(empreinte, 'af8ca24c');
  assert.equal(appliquerGrilleServeur(VERSION_GRILLE_K, empreinte, commeEnBase(lignes)).ok, true);
  const blocK = { versionGrille: VERSION_GRILLE_K, empreinteCatalogue: empreinte };
  assert.equal(grilleAJour(blocK), true);
  assert.equal(grilleAJour(blocI), false, 'un bloc de 2026-12-i est périmé : nouveau devis');
  assert.match(phrasePrerequis('M12b', grilleDuBloc(blocK))!, /^Exige : Maquette 3D et volumétrie/);
});
