// src/lib/studio/commandeProMaquette.test.ts
// « Images & film pro » : fiche.maquette_architecte, choix des livrables, estimation, site, suivi d'état studio_jobs.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { construireMaquetteArchitecte, idSourceMaquette, validerMaquetteArchitecte } from "./maquetteArchitecte.ts";
import { CHOIX_DEPART, estimer, optionsFilmPro, siteDepuis, vuesCommandees, vuesEcartees } from "./commandeProMaquette.ts";
import { estEnCours, lireEtatTravail, phraseSuiviTravail } from "./suiviTravailRendu.ts";

const U = "11111111-1111-4111-8111-111111111111";
const E = `sha256:ab12cd34${"0".repeat(56)}`;
const fiche = () => construireMaquetteArchitecte({
  chemin: `${U}/demo/20261211T081500Z-ab12cd34.glb`, json: `${U}/demo/20261211T081500Z-ab12cd34/maquette-complete.json`,
  empreinte: E, maquetteId: "demo", titre: "Maison R+1", site: null,
});

describe("fiche.maquette_architecte", () => {
  it("bien formée (contrat VIS-81) et acceptée pour son propriétaire", () => {
    const f = fiche();
    assert.deepEqual(f, {
      v: 1, source: "maquette-3d", format: "glb", bucket: "maquettes",
      chemin: `${U}/demo/20261211T081500Z-ab12cd34.glb`, empreinte: E, json: `${U}/demo/20261211T081500Z-ab12cd34/maquette-complete.json`,
      maquette_id: "demo", titre: "Maison R+1", site: null,
    });
    const v = validerMaquetteArchitecte(JSON.parse(JSON.stringify(f)), U);
    assert.ok(v.ok);
    assert.deepEqual(v.valeur, f);
  });

  it("refuse le fichier d'un autre compte, un .json ailleurs, une empreinte incohérente, un site inconnu", () => {
    const f = fiche();
    assert.equal(validerMaquetteArchitecte(f, "22222222-2222-4222-8222-222222222222").ok, false);
    assert.equal(validerMaquetteArchitecte({ ...f, json: `${U}/autre/maquette-complete.json` }, U).ok, false);
    assert.equal(validerMaquetteArchitecte({ ...f, empreinte: `sha256:${"f".repeat(64)}` }, U).ok, false);
    assert.equal(validerMaquetteArchitecte({ ...f, chemin: `${U}/demo/../x.glb` }, U).ok, false);
    assert.equal(validerMaquetteArchitecte({ ...f, site: { gps: 1 } }, U).ok, false);
    assert.equal(validerMaquetteArchitecte({ ...f, bucket: "visites" }, U).ok, false);
    const s = validerMaquetteArchitecte({ ...f, site: { parcelle: "75056000AB0123", insee: "75056", orientation_nord_deg: 12.5 } }, U);
    assert.ok(s.ok);
    assert.deepEqual(s.valeur.site, { parcelle: "75056000AB0123", insee: "75056", orientation_nord_deg: 12.5 });
  });

  it("source de la commande : identifiant dérivé de l'empreinte, au format uuid", () => {
    assert.match(idSourceMaquette(E), /^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});

describe("choix des livrables", () => {
  it("une seule commande d'images : extérieures puis intérieures, 6 vues au plus, restreintes à l'exécutant", () => {
    assert.deepEqual(vuesCommandees(CHOIX_DEPART), ["trois_quarts_gauche", "angle_rue", "sejour", "chambre"]);
    const beaucoup = { ...CHOIX_DEPART, vuesExterieures: ["trois_quarts_gauche", "trois_quarts_droite", "face", "angle_rue", "aerienne"] as const, vuesInterieures: ["sejour", "chambre"] as const };
    assert.equal(vuesCommandees(beaucoup).length, 6);
    assert.deepEqual(vuesEcartees(beaucoup), ["chambre"]);
    assert.deepEqual(vuesCommandees(CHOIX_DEPART, { vues: ["face", "trois_quarts_gauche"] }), ["trois_quarts_gauche"]);
    assert.deepEqual(vuesCommandees({ ...CHOIX_DEPART, interieur: false }), ["trois_quarts_gauche", "angle_rue"]);
  });

  it("estimation en jetons (catalogue M14, palier de 5) et film non débité", () => {
    const e = estimer({ ...CHOIX_DEPART, film: true });
    assert.equal(e.jetonsImages, 5960, "4 vues × 149 € = 596 € HT");
    assert.equal(e.jetonsFilmCatalogue, 1490, "film 60 s à 149 € HT (grille 2026-12-c)");
    assert.match(e.lignes[1] ?? "", /aucun jeton débité/);
    const cinq = estimer({ ...CHOIX_DEPART, vuesExterieures: ["trois_quarts_gauche", "trois_quarts_droite", "face"], vuesInterieures: ["sejour", "chambre"] });
    assert.equal(cinq.jetonsImages, 5900, "palier : 5 vues = 590 € HT");
  });

  it("options du film admises par la file (qualite finale, crépuscule → fin de journée)", () => {
    assert.deepEqual(optionsFilmPro({ ...CHOIX_DEPART, ambiance: "crepuscule" }), { duree_s: 60, ambiance: "fin_de_journee", format: "16:9", interieurs: true, musique: true, qualite: "finale" });
  });

  it("site : parcelle et commune de Promoteur › Foncier, nord réel si le jardin suit la parcelle ; sinon null", () => {
    assert.equal(siteDepuis({ parcelleJardin: null, selection: null }), null);
    assert.equal(siteDepuis({ parcelleJardin: null, selection: { focusParcelId: null } }), null);
    assert.deepEqual(siteDepuis({ parcelleJardin: { source: "mimmoza", rot_deg: 33.33 }, selection: { focusParcelId: "64024000AB0012", communeInsee: null } }),
      { parcelle: "64024000AB0012", insee: "64024", orientation_nord_deg: 33.3 });
    assert.deepEqual(siteDepuis({ parcelleJardin: { source: "maquette", rot_deg: 0 }, selection: { focusParcelId: null, adresse: "1 rue de la Paix, Paris" } }), { adresse: "1 rue de la Paix, Paris" });
  });
});

describe("suivi de l'état réel (studio_jobs)", () => {
  it("défaut du 10/12 : un travail qui progresse n'« attend » plus une machine", () => {
    assert.equal(phraseSuiviTravail({ statut: "en_attente", progression: 0, etape: null }).texte, "Le rendu attend une machine de rendu.");
    assert.equal(estEnCours({ statut: "en_attente", progression: 12, etape: "Import" }), true);
    assert.equal(phraseSuiviTravail({ statut: "en_cours", progression: 40, etape: "Rendu des vues" }).texte, "Le rendu est en cours — Rendu des vues (40 %).");
    assert.equal(phraseSuiviTravail({ statut: "en_cours", progression: 0, etape: null }).pourcentage, null);
  });
  it("états finaux et lecture prudente", () => {
    assert.deepEqual(phraseSuiviTravail({ statut: "termine", progression: 100, etape: null }, "Le film"), { texte: "Le film est terminé.", pourcentage: 100, final: true, ton: "succes" });
    assert.equal(phraseSuiviTravail({ statut: "echec", progression: 30, etape: "x" }).final, true);
    assert.equal(lireEtatTravail({ statut: "pris" }), null);
    assert.deepEqual(lireEtatTravail({ statut: "en_cours", progression: 5, etape: "a", autre: 1 }), { statut: "en_cours", progression: 5, etape: "a" });
  });
});
