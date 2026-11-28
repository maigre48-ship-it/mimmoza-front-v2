// VIS-84 — revue collaborative : ancrages, fils, conversions écran ↔ panorama, liens, synthèse pour Mimmo, dépôt.
// npx tsx --test src/lib/revue/revue.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import {
  compter, construireFils, directionDepuisEcran, filtrerFils, formatTemps, jetonValide, libelleAncrage, lienRelecture, lireCommentaire,
  mediasDuResultat, modeRevue, nettoyerTexte, pointCardinal, validerAncrage, type Commentaire, type LigneCommentaire,
} from "./modele";
import { syntheseRevue, themeDe } from "./synthese";
import { depotMemoire } from "./depotMemoire";
import type { ContexteRevue } from "./depot";
import { directionVue } from "../../pages/visite/manifeste";

const JOB = "10000000-0000-0000-0000-000000000001";
const ligne = (o: Partial<LigneCommentaire>): LigneCommentaire => ({
  id: "c1", job_id: JOB, parent_id: null, auteur_id: "u1", lien_id: null, auteur_nom: "Promoteur", support: "visite360",
  ancrage: { type: "panorama", panorama: "sdb", cap_deg: 90, inclinaison_deg: -40 }, texte: "Changer la faïence", statut: "ouvert",
  cree_le: "2026-11-28T10:00:00Z", ...o,
});

test("ancrages : panorama, image, film validés et arrondis ; le reste refusé", () => {
  assert.deepEqual(validerAncrage("visite360", { type: "panorama", panorama: "sejour", cap_deg: -30, inclinaison_deg: 10.123456 }),
    { type: "panorama", panorama: "sejour", cap_deg: 330, inclinaison_deg: 10.12, ambiance: "jour" });
  assert.equal(validerAncrage("visite360", { type: "panorama", panorama: "s", cap_deg: 1, inclinaison_deg: 95 }), null);
  assert.equal(validerAncrage("visite360", { type: "panorama", panorama: "s", cap_deg: 1, inclinaison_deg: 0, ambiance: "aube" }), null);
  assert.deepEqual(validerAncrage("image", { type: "image", vue: "face", x: 0.123456, y: 1 }), { type: "image", vue: "face", x: 0.1235, y: 1 });
  assert.equal(validerAncrage("image", { type: "image", vue: "face", x: 1.2, y: 0 }), null);
  assert.equal(validerAncrage("image", { type: "panorama", panorama: "s", cap_deg: 0, inclinaison_deg: 0 }), null, "support croisé");
  assert.deepEqual(validerAncrage("film", { type: "film", temps_s: 42.4 }), { type: "film", temps_s: 42.4 });
  assert.deepEqual(validerAncrage("film", { type: "film", temps_s: 3, x: 0.5, y: 0.25 }), { type: "film", temps_s: 3, x: 0.5, y: 0.25 });
  assert.equal(validerAncrage("film", { type: "film", temps_s: 3, x: 0.5 }), null, "x sans y");
  assert.equal(validerAncrage("film", { type: "film", temps_s: -1 }), null);
  assert.equal(validerAncrage("film", null), null);
  assert.equal(nettoyerTexte("  a   b \n\n\n\n c "), "a b \n\n c");
  assert.equal(nettoyerTexte("   "), null);
  assert.equal(nettoyerTexte("x".repeat(2001)), null);
});

test("fils : racines numérotées par ordre de création, réponses rattachées, filtres et compteurs", () => {
  const cs = [
    ligne({ id: "a", cree_le: "2026-11-28T10:00:00Z" }),
    ligne({ id: "b", cree_le: "2026-11-28T09:00:00Z", texte: "Éclaircir le séjour", lien_id: "l1", auteur_id: null, auteur_nom: "Architecte", ancrage: { type: "panorama", panorama: "sejour", cap_deg: 180, inclinaison_deg: 0 } }),
    ligne({ id: "r1", parent_id: "a", ancrage: {}, texte: "Plutôt un grès clair", cree_le: "2026-11-28T11:00:00Z" }),
    ligne({ id: "c", statut: "traite", cree_le: "2026-11-28T12:00:00Z" }),
    ligne({ id: "illisible", ancrage: { type: "panorama" } }),
  ].map(lireCommentaire).filter((c): c is Commentaire => c !== null);
  assert.equal(cs.length, 4, "ligne racine sans ancrage valide écartée");
  const fils = construireFils(cs);
  assert.deepEqual(fils.map((f) => [f.numero, f.racine.id, f.reponses.map((r) => r.id)]), [[1, "b", []], [2, "a", ["r1"]], [3, "c", []]]);
  assert.equal(fils[0].racine.role, "relecteur");
  assert.deepEqual(compter(fils), { ouverts: 2, traites: 1 });
  assert.deepEqual(filtrerFils(fils, "ouvert").map((f) => f.racine.id), ["b", "a"]);
  assert.deepEqual(filtrerFils(fils, "tous", "sdb").map((f) => f.racine.id), ["a", "c"]);
});

test("épingle à l'écran : directionDepuisEcran est l'inverse exact de la projection three.js de la visionneuse", () => {
  const cam = new THREE.PerspectiveCamera(75, 16 / 9, 0.1, 400);
  const [w, h] = [1600, 900];
  for (const [cap, incl] of [[0, 0], [123, -8], [300, 40], [45, -60]]) {
    const d = directionVue(cap, incl);
    cam.up.set(0, 1, 0);
    cam.lookAt(d[0], d[1], d[2]);
    cam.updateMatrixWorld();
    for (const [px, py] of [[800, 450], [100, 120], [1500, 800]]) {
      const r = directionDepuisEcran(px, py, w, h, cap, incl, 75);
      const v = new THREE.Vector3(...directionVue(r.cap_deg, r.inclinaison_deg)).multiplyScalar(90).project(cam);
      assert.ok(Math.abs((v.x + 1) / 2 * w - px) < 1.5 && Math.abs((1 - v.y) / 2 * h - py) < 1.5, `cap ${cap} incl ${incl} point ${px},${py}`);
    }
  }
  const centre = directionDepuisEcran(800, 450, w, h, 210, -12, 75);
  assert.ok(Math.abs(centre.cap_deg - 210) < 0.01 && Math.abs(centre.inclinaison_deg + 12) < 0.01);
});

test("libellés : lieu en mots, temps du film, points cardinaux", () => {
  assert.equal(pointCardinal(0), "nord");
  assert.equal(pointCardinal(359), "nord");
  assert.equal(pointCardinal(135), "sud-est");
  assert.equal(libelleAncrage({ type: "panorama", panorama: "sdb", cap_deg: 90, inclinaison_deg: -40, ambiance: "nuit" }, { sdb: "Salle de bain" }), "Salle de bain, regard vers l'est, au sol (nuit)");
  assert.equal(libelleAncrage({ type: "panorama", panorama: "x", cap_deg: 180, inclinaison_deg: 0 }), "x, regard vers le sud");
  assert.equal(libelleAncrage({ type: "image", vue: "face", x: 0, y: 0 }, { face: "Façade" }), "vue Façade");
  assert.equal(libelleAncrage({ type: "film", temps_s: 72.4 }), "film à 1:12");
  assert.equal(formatTemps(5), "0:05");
});

test("liens de relecture : jeton 48 hex, mode lu dans l'adresse (démo réservée à la visite de démonstration)", () => {
  const j = "a".repeat(48);
  assert.equal(jetonValide(j), true);
  assert.equal(jetonValide("A".repeat(48)), false);
  assert.equal(jetonValide("a".repeat(47)), false);
  assert.deepEqual(modeRevue(j, false), { type: "relecteur", jeton: j });
  assert.deepEqual(modeRevue("1", false), { type: "proprietaire" });
  assert.deepEqual(modeRevue("demo", true), { type: "demo" });
  assert.equal(modeRevue("demo", false), null);
  assert.equal(modeRevue(null, true), null);
  assert.equal(modeRevue("<script>", false), null);
  assert.equal(lienRelecture("https://mimmoza.fr/", j, "visite360", "db89eff4"), `https://mimmoza.fr/visite/db89eff4?revue=${j}`);
  assert.equal(lienRelecture("https://mimmoza.fr", j, "film", null), `https://mimmoza.fr/revue/${j}`);
});

test("médias à relire tirés du résultat du rendu (vues JPEG, film et affiche) ; chemins suspects écartés", () => {
  assert.deepEqual(mediasDuResultat("film", { video_path: "u/j/film.mp4", poster_path: "u/j/poster.jpg" }), [{ cle: "film", libelle: "Film", chemin: "u/j/film.mp4", poster: "u/j/poster.jpg" }]);
  assert.deepEqual(mediasDuResultat("image", { images: [{ vue: "face", libelle: "Face", jpeg_path: "u/j/a.jpg" }, { vue: "x", png_path: "../x.png" }, { vue: "aerienne", png_path: "u/j/b.png" }] }),
    [{ cle: "face", libelle: "Face", chemin: "u/j/a.jpg" }, { cle: "aerienne", libelle: "aerienne", chemin: "u/j/b.png" }]);
  assert.deepEqual(mediasDuResultat("film", null), []);
});

test("synthèse pour Mimmo : « 3 remarques ouvertes : changer la faïence… », thèmes et propositions", () => {
  const cs = [
    ligne({ id: "a", texte: "Changer la faïence de la douche", cree_le: "2026-11-28T08:00:00Z" }),
    ligne({ id: "b", texte: "Éclaircir le séjour, il paraît sombre", ancrage: { type: "panorama", panorama: "sejour", cap_deg: 180, inclinaison_deg: 0 }, cree_le: "2026-11-28T09:00:00Z" }),
    ligne({ id: "c", texte: "Ajouter une haie le long de la clôture", ancrage: { type: "panorama", panorama: "jardin", cap_deg: 10, inclinaison_deg: -5 }, cree_le: "2026-11-28T10:00:00Z" }),
    ligne({ id: "d", texte: "Déjà corrigé", statut: "traite", cree_le: "2026-11-28T11:00:00Z" }),
    ligne({ id: "e", texte: "Hmm ?", cree_le: "2026-11-28T12:00:00Z", ancrage: { type: "panorama", panorama: "sejour", cap_deg: 0, inclinaison_deg: 0 } }),
  ].map(lireCommentaire).filter((c): c is Commentaire => c !== null);
  const s = syntheseRevue(construireFils(cs), { sdb: "Salle de bain", sejour: "Séjour", jardin: "Jardin" });
  assert.equal(s.ouverts, 4);
  assert.equal(s.traites, 1);
  assert.match(s.phrase, /^4 remarques ouvertes : changer la faïence de la douche \(Salle de bain\), éclaircir le séjour, il paraît sombre \(Séjour\), ajouter une haie/);
  assert.deepEqual(s.propositions.map((p) => [p.theme, p.remarques]), [["materiaux", [1]], ["lumiere", [2]], ["exterieurs", [3]], ["autre", [5]]]);
  assert.equal(themeDe("Le canapé est trop grand")?.id, "mobilier");
  assert.equal(themeDe("Agrandir la baie vitrée")?.id, "ouvertures");
  assert.equal(syntheseRevue([]).phrase, "Aucune remarque pour l'instant.");
});

test("dépôt mémoire = règles de la RLS : relecteur limité à SES textes, pas de statut ; fils à un niveau", async () => {
  const ctxR: ContexteRevue = { jobId: JOB, support: "visite360", visiteId: "v", role: "relecteur", lienId: "l1", libelleLien: "Architecte", peutCommenter: true, userId: null, expireLe: null };
  const proprio = lireCommentaire(ligne({ id: "p1" }))!;
  const d = depotMemoire(ctxR, [proprio], () => new Date("2026-11-28T12:00:00Z"));
  const c = await d.ajouter({ jobId: JOB, support: "visite360", parentId: null, ancrage: { type: "panorama", panorama: "sejour", cap_deg: 5, inclinaison_deg: 0 }, texte: "Plus de lumière", auteur: "Archi" }, ctxR);
  assert.equal(c.role, "relecteur");
  await d.modifierTexte(c.id, "Beaucoup plus de lumière");
  await assert.rejects(d.modifierTexte("p1", "piraté"), /propres commentaires/);
  await assert.rejects(d.changerStatut(c.id, "traite"), /propriétaire/);
  const r = await d.ajouter({ jobId: JOB, support: "visite360", parentId: "p1", ancrage: null, texte: "D'accord", auteur: "Archi" }, ctxR);
  await assert.rejects(d.ajouter({ jobId: JOB, support: "visite360", parentId: r.id, ancrage: null, texte: "x", auteur: "Archi" }, ctxR), /Fil/);
  await assert.rejects(d.ajouter({ jobId: JOB, support: "visite360", parentId: null, ancrage: { type: "image", vue: "a", x: 0, y: 0 }, texte: "x", auteur: "Archi" }, ctxR), /Endroit/);
  await assert.rejects(d.ajouter({ jobId: JOB, support: "visite360", parentId: null, ancrage: null, texte: "x", auteur: "A" }, { ...ctxR, peutCommenter: false }), /lecture seule/);
  assert.equal((await d.lister(JOB)).length, 3);
});
