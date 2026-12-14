// src/spaces/promoteur/etudes/marche/utils/marche-melanges-3.test.ts — MARCHE-MELANGES-3
// Lancement : node --import ./scripts/crochets-tests.mjs --test src/spaces/promoteur/etudes/marche/utils/marche-melanges-3.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  etudeMarcheSegmentsActive,
  lignesPrixAncien,
  prixAncienSegmenteDeReponse,
  prixM2AncienPourEtude,
  typeProjetDuProgramme,
} from "./prixAncienMarche";

// Réponses de market-study-promoteur-v1 (forme du handler ; chiffres de l'extrait réel d'Ascain du test serveur :
// tous biens 4 911, ancien maisons 4 110 sur 18 ventes, ancien appartements 9 ventes → insuffisant).
const SEG_APP = { segment: "ancien", type_local: "Appartement", statut: "insuffisant", transactions: 9, mediane: null, fourchette: null, du: null, au: null };
const SEG_MAI = { segment: "ancien", type_local: "Maison", statut: "ok", transactions: 18, mediane: 4110, fourchette: null, du: null, au: null };
const avant = { core: { dvf: { prix_m2_median: 4911 } }, specific: { marche_immobilier: { prix_m2_ancien: 4911, prix_m2_neuf: null, prix_m2_neuf_statut: "absent_non_estime", evolution_prix_pct: null } } };
const segmente = (mi: Record<string, unknown>) => ({ core: { dvf: { prix_m2_median: 4911 } }, specific: { marche_immobilier: { prix_m2_neuf: null, ...mi } } });
const collectif = segmente({ prix_m2_ancien: null, prix_m2_ancien_statut: "insuffisant", prix_m2_ancien_type_local: "Appartement", prix_m2_ancien_segments: [SEG_APP], prix_m2_ancien_source: "DVF" });
const individuel = segmente({ prix_m2_ancien: 4110, prix_m2_ancien_statut: "ok", prix_m2_ancien_type_local: "Maison", prix_m2_ancien_segments: [SEG_MAI], prix_m2_ancien_source: "DVF" });
const parType = segmente({ prix_m2_ancien: null, prix_m2_ancien_statut: "par_type", prix_m2_ancien_type_local: null, prix_m2_ancien_segments: [SEG_APP, SEG_MAI], prix_m2_ancien_source: "DVF" });
const nonDispo = segmente({ prix_m2_ancien: null, prix_m2_ancien_statut: "non_disponible", prix_m2_ancien_type_local: null, prix_m2_ancien_source: "DVF non lu" });

test("interrupteur VITE_ETUDE_MARCHE_SEGMENTS : « actif » seulement", () => {
  assert.equal(etudeMarcheSegmentsActive(undefined), false);
  assert.equal(etudeMarcheSegmentsActive({}), false);
  assert.equal(etudeMarcheSegmentsActive({ VITE_ETUDE_MARCHE_SEGMENTS: "true" }), false);
  assert.equal(etudeMarcheSegmentsActive({ VITE_ETUDE_MARCHE_SEGMENTS: "actif" }), true);
});

test("éteint : prix_m2_ancien = médiane d'avant, quelle que soit la réponse", () => {
  for (const r of [avant, collectif, individuel, parType, nonDispo]) assert.equal(prixM2AncienPourEtude(r, false), 4911);
  assert.equal(prixM2AncienPourEtude({ core: { dvf: null } }, false), null);
  assert.equal(prixM2AncienPourEtude({ core: { dvf: { prix_m2_median: undefined } } }, false), null);
});

test("allumé : prix du segment ancien du type, null sinon ; réponse sans segments → ancien comportement", () => {
  assert.equal(prixM2AncienPourEtude(individuel, true), 4110);
  assert.equal(prixM2AncienPourEtude(collectif, true), null);
  assert.equal(prixM2AncienPourEtude(parType, true), null);
  assert.equal(prixM2AncienPourEtude(nonDispo, true), null);
  // Fonction pas redéployée ou interrupteur serveur éteint : la réponse ne porte pas le statut.
  assert.equal(prixM2AncienPourEtude(avant, true), 4911);
});

test("affichage : « Ancien · appartements » / « insuffisant » sans chiffre", () => {
  assert.deepEqual(lignesPrixAncien(prixAncienSegmenteDeReponse(collectif)), [{ libelle: "Ancien · appartements", prix: null, mention: "insuffisant" }]);
  assert.deepEqual(lignesPrixAncien(prixAncienSegmenteDeReponse(individuel)), [{ libelle: "Ancien · maisons", prix: 4110, mention: null }]);
  assert.deepEqual(lignesPrixAncien(prixAncienSegmenteDeReponse(parType)), [
    { libelle: "Ancien · appartements", prix: null, mention: "insuffisant" },
    { libelle: "Ancien · maisons", prix: 4110, mention: null },
  ]);
  assert.deepEqual(lignesPrixAncien(prixAncienSegmenteDeReponse(nonDispo)), [{ libelle: "Ancien", prix: null, mention: "non disponible" }]);
  assert.equal(prixAncienSegmenteDeReponse(avant), null);
  assert.deepEqual(lignesPrixAncien(prixAncienSegmenteDeReponse(avant)), []);
  // Un chiffre sans statut « ok » n'est jamais affiché.
  assert.deepEqual(lignesPrixAncien(prixAncienSegmenteDeReponse(segmente({ prix_m2_ancien: 4911, prix_m2_ancien_statut: "insuffisant", prix_m2_ancien_type_local: "Appartement" }))), [{ libelle: "Ancien · appartements", prix: null, mention: "insuffisant" }]);
});

test("type du projet : seulement depuis un programme enregistré, rien n'est deviné", () => {
  assert.equal(typeProjetDuProgramme(null), null);
  assert.equal(typeProjetDuProgramme(""), null);
  assert.equal(typeProjetDuProgramme("{pas du json"), null);
  assert.equal(typeProjetDuProgramme(JSON.stringify({ envelope: null, version: 2 })), null);
  assert.equal(typeProjetDuProgramme(JSON.stringify({ mix: { typeProjet: "  " } })), null);
  assert.equal(typeProjetDuProgramme(JSON.stringify({ mix: { typeProjet: "maisons_groupees", batiments: [] }, version: 2 })), "maisons_groupees");
  assert.equal(typeProjetDuProgramme(JSON.stringify({ mix: { typeProjet: "collectif" } })), "collectif");
});

test("MarchePage : éteint → expressions d'avant ; type_projet et affichage derrière l'interrupteur", () => {
  const src = readFileSync(new URL("../MarchePage.tsx", import.meta.url), "utf8");
  assert.match(src, /const ETUDE_MARCHE_SEGMENTS_ACTIF = import\.meta\.env\.VITE_ETUDE_MARCHE_SEGMENTS === "actif";/);
  assert.match(src, /prix_m2_ancien: {3}ETUDE_MARCHE_SEGMENTS_ACTIF \? prixM2AncienPourEtude\(enriched, true\) : enriched\.core\.dvf\?\.prix_m2_median \?\? null,/);
  assert.match(src, /if \(ETUDE_MARCHE_SEGMENTS_ACTIF && studyId\) \{\s*const typeProjet = typeProjetDuProgramme\(userStorage\.getItem\(programmeKey\(studyId\)\)\);\s*if \(typeProjet\) payload\.type_projet = typeProjet;\s*\}/);
  assert.match(src, /<DvfCard dvf=\{core\.dvf\} prixAncien=\{ETUDE_MARCHE_SEGMENTS_ACTIF \? lignesPrixAncien\(prixAncienSegmenteDeReponse\(data\)\) : undefined\} \/>/);
  // Les blocs ajoutés à la carte ne s'affichent qu'avec des lignes (undefined éteint).
  assert.equal((src.match(/\{prixAncien && prixAncien\.length > 0 && \(/g) ?? []).length, 2);
  assert.equal((src.match(/payload\.type_projet/g) ?? []).length, 1);
  // prix_m2_median de l'étude : inchangé.
  assert.match(src, /prix_m2_median: {3}enriched\.core\.dvf\?\.prix_m2_median \?\? null,/);
});
