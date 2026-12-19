// src/lib/auth/recetteFix1.test.ts — RECETTE-FIX-1
// Correctifs des bugs relevés par RECETTE-SITE-1 (docs/mon-petit-promoteur/RECETTE-SITE-1.md, § 4) :
//   4.1 vercel.json : /api/keys, /api/playground, /api/developer, /api/billing servies par index.html (F5, lien partagé) ;
//   4.3 avatar de l'en-tête : initiales du compte connecté, icône neutre sinon (plus de « AM » codé en dur) ;
//   4.4 AdminGuard : /connexion?suite=<page admin demandée> ;
//   4.5 titre de l'onglet de la visite (redondance « visite 360° », vue maquette).
// Lancement : npm test (node --test).

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { initialesCompte } from "./initialesCompte.ts";
import { cheminConnexionAvecSuite } from "./redirectionConnexion.ts";
import { titreOngletVisite } from "../../pages/visite/titreOnglet.ts";

const RACINE = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const lire = (f: string) => readFileSync(join(RACINE, f), "utf8");

// ── 4.1 vercel.json ──────────────────────────────────────────────────────────
type Regle = { source: string; destination: string };
/** Les seules formes de « source » employées dans vercel.json, traduites en expression régulière JS (ancrée). */
function versRegex(source: string): RegExp {
  if (/^\/\(.*\)$/.test(source)) return new RegExp(`^${source}$`); // groupe d'expression régulière brut (path-to-regexp)
  if (source === "/studio/") return /^\/studio\/$/;
  if (source === "/studio/:chemin*") return /^\/studio(?:\/.*)?$/;
  throw new Error(`forme de source non prévue par ce test : ${source}`);
}
/** Vercel applique la PREMIÈRE réécriture qui correspond (après les fichiers statiques). */
function destination(chemin: string): string | null {
  const v = JSON.parse(lire("vercel.json")) as { rewrites: Regle[] };
  const r = v.rewrites.find((x) => versRegex(x.source).test(chemin));
  return r ? r.destination : null;
}

test("4.1 vercel.json : les pages React sous /api/ sont servies par index.html (rechargement, lien partagé)", () => {
  for (const p of ["/api/keys", "/api/playground", "/api/developer", "/api/billing", "/api/keys/x"]) {
    assert.equal(destination(p), "/index.html", p);
  }
});

test("4.1 vercel.json : le routage SPA et le Studio sont inchangés ; les autres /api/* ne sont pas réécrits", () => {
  for (const p of ["/", "/tarifs", "/api", "/admin/utilisateurs", "/visite/demo", "/mimmozia/catalogue-exterieur", "/page-inconnue"]) {
    assert.equal(destination(p), "/index.html", p);
  }
  assert.equal(destination("/studio/"), "https://mimmozia-studio.vercel.app/studio/");
  assert.equal(destination("/studio/assets/a.js"), "https://mimmozia-studio.vercel.app/studio/:chemin*");
  for (const p of ["/api/", "/api/runner/x", "/api/keysx", "/api/autre"]) assert.equal(destination(p), null, p);
  // La réécriture SPA générale reste la première vers index.html (vis31CatalogueMatieres.test.ts la lit ainsi).
  const v = JSON.parse(lire("vercel.json")) as { rewrites: Regle[] };
  assert.equal(v.rewrites.find((r) => r.destination === "/index.html")?.source, "/((?!api/|studio/).*)");
});

test("4.1 cohérence : les pages /api/* de vercel.json sont exactement celles de App.tsx et de vite.config.ts", () => {
  const app = lire("src/App.tsx");
  const routes = [...app.matchAll(/<Route\s+path="\/api\/([a-z-]+)"/g)].map((m) => m[1]).sort();
  assert.deepEqual(routes, ["billing", "developer", "keys", "playground"]);
  assert.match(lire("vercel.json"), /api\/\(\?:keys\|playground\|developer\|billing\)/);
  assert.match(lire("vite.config.ts"), /api\\\/\(\?:keys\|playground\|developer\|billing\)/);
});

// ── 4.3 initiales ────────────────────────────────────────────────────────────
test("4.3 initiales : nom complet, sinon e-mail, sinon null (icône neutre)", () => {
  assert.equal(initialesCompte("Albé Maigre", "x@y.fr"), "AM");
  assert.equal(initialesCompte("  jean-pierre  dupont ", null), "JD");
  assert.equal(initialesCompte("Élodie", null), "É");
  assert.equal(initialesCompte("", "albe.maigre@exemple.fr"), "AM");
  assert.equal(initialesCompte(undefined, "marie_curie@exemple.fr"), "MC");
  assert.equal(initialesCompte(null, "contact@exemple.fr"), "CO");
  assert.equal(initialesCompte("   ", "   "), null);
  assert.equal(initialesCompte(null, null), null);
  assert.equal(initialesCompte("", "@exemple.fr"), null);
  assert.equal(initialesCompte("!!!", "..@x.fr"), null);
});

test("4.3 AppShell : plus de « AM » codé en dur ; icône neutre pour un visiteur non connecté", () => {
  const src = lire("src/components/AppShell.tsx");
  assert.doesNotMatch(src, /"AM"/);
  assert.equal(src.match(/account && account\.isAuthenticated && account\.initials \? account\.initials : <UserRound /g)?.length, 2);
  assert.match(src, /initialesCompte\(fullName, email\)/);
});

// ── 4.4 AdminGuard ───────────────────────────────────────────────────────────
test("4.4 AdminGuard : /connexion?suite=<page demandée>, que ConnexionPage accepte et suit", () => {
  const cible = cheminConnexionAvecSuite({ pathname: "/admin/utilisateurs", search: "?q=albe&p=2" });
  assert.equal(cible, "/connexion?suite=%2Fadmin%2Futilisateurs%3Fq%3Dalbe%26p%3D2");
  const lu = new URL(cible, "https://exemple.fr").searchParams.get("suite");
  assert.equal(lu, "/admin/utilisateurs?q=albe&p=2");
  // ConnexionPage lit ?suite= par suiteInterne (chemin interne : commence par « / », ni « // » ni « :// ») puis y navigue.
  assert.ok(lu!.startsWith("/") && !lu!.startsWith("//") && !lu!.includes("://"));
  assert.match(lire("src/spaces/particulier/pages/ConnexionPage.tsx"), /suiteInterne\(searchParams\.get\("suite"\)\)/);
  assert.equal(cheminConnexionAvecSuite({ pathname: "/admin" }), "/connexion?suite=%2Fadmin");
  // Même forme que PrivateRoute.
  assert.match(lire("src/components/PrivateRoute.tsx"), /`\/connexion\?suite=\$\{suite\}`/);
  const garde = lire("src/spaces/admin/components/AdminGuard.tsx");
  assert.match(garde, /<Navigate to=\{cheminConnexionAvecSuite\(location\)\} replace/);
  assert.doesNotMatch(garde, /to="\/connexion"/);
});

// ── 4.5 titre de l'onglet de la visite ───────────────────────────────────────
test("4.5 titre de l'onglet : pas de « visite 360° » répété ; « Maquette 3D » en vue maquette", () => {
  const demo = (JSON.parse(lire("public/visite-demo/manifest.json")) as { titre: string }).titre;
  assert.equal(titreOngletVisite(demo, null), "Démonstration — Visite 360° · Mimmoza");
  assert.equal(titreOngletVisite(demo, "maquette"), "Démonstration — Maquette 3D · Mimmoza");
  assert.equal(titreOngletVisite("Maison Ascain", null), "Maison Ascain — Visite 360° · Mimmoza");
  assert.equal(titreOngletVisite(null, null), "Visite 360° · Mimmoza");
  assert.equal(titreOngletVisite(null, "maquette"), "Maquette 3D · Mimmoza");
  assert.equal(titreOngletVisite("Visite 360°", null), "Visite 360° · Mimmoza");
});
