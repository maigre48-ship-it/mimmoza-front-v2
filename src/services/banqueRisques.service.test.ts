// src/services/banqueRisques.service.test.ts — node --test (npm test)
// BANQUE-RISQUES-1 (08/12/2026) : forme de l'appel à banque-risques-v1 depuis les pages Risques.
// AVANT : sans dossier, les pages envoyaient `{ lat, lon }` avec la clé anon en Bearer → 400 « Missing dossierId ».
// APRÈS : `{ lat, lng, commune_insee }` (jamais `lon`) avec le JWT de la session ; avec dossier : `{ dossierId }` seul.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { corpsAppelBanqueRisques } from "./banqueRisques.service.ts";

test("Sans dossier : lat + lng (lon converti), commune_insee ; jamais de clé `lon`", () => {
  const c = corpsAppelBanqueRisques({ dossierId: null, lat: 48.8638, lon: 2.2797, commune_insee: "75116" });
  assert.deepEqual(c, { lat: 48.8638, lng: 2.2797, commune_insee: "75116" });
  assert.equal(Object.hasOwn(c ?? {}, "lon"), false);
  assert.deepEqual(corpsAppelBanqueRisques({ lat: 1, lng: 2, lon: 3 }), { lat: 1, lng: 2 });
});

test("Avec dossier : { dossierId } seul (comme avant)", () => {
  assert.deepEqual(corpsAppelBanqueRisques({ dossierId: "abc", lat: 1, lon: 2, commune_insee: "64065" }), { dossierId: "abc" });
  assert.deepEqual(corpsAppelBanqueRisques({ dossierId: "  ", lat: 1, lon: 2 }), { lat: 1, lng: 2 });
});

test("Coordonnées manquantes ou NaN : pas de point ; rien du tout → null (appel non lancé)", () => {
  assert.deepEqual(corpsAppelBanqueRisques({ lat: NaN, lon: 2, commune_insee: "64065" }), { commune_insee: "64065" });
  assert.deepEqual(corpsAppelBanqueRisques({ lat: 1, commune_insee: "64065" }), { commune_insee: "64065" });
  assert.equal(corpsAppelBanqueRisques({ lat: NaN, lon: NaN }), null);
  assert.equal(corpsAppelBanqueRisques({}), null);
  assert.equal(corpsAppelBanqueRisques({ commune_insee: "  " }), null);
});

const PAGES = [
  "src/spaces/promoteur/etudes/risques/RisquesPage.tsx",
  "src/spaces/investisseur/pages/analyse/InvestisseurRisquesPanel.tsx",
];

test("Les 2 pages Risques : corps du service et JWT de session pour banque-risques-v1 (plus de `lon`, plus de clé anon en Bearer)", () => {
  for (const f of PAGES) {
    const src = readFileSync(join(process.cwd(), f), "utf8");
    const debut = src.indexOf("const fetchBankScoring");
    assert.ok(debut > 0, f);
    const fin = src.indexOf("const handleSubmit", debut);
    const bloc = src.slice(debut, fin);
    assert.match(bloc, /const payload = corpsAppelBanqueRisques\(params\);/, f);
    assert.match(bloc, /\/functions\/v1\/banque-risques-v1`, \{\s*method: "POST",\s*headers: await entetesAppelFonction\(SUPABASE_ANON_KEY\)/, f);
    assert.doesNotMatch(bloc, /payload\.lon\b/, f);
    assert.doesNotMatch(bloc, /Bearer \$\{SUPABASE_ANON_KEY\}/, f);
    assert.match(src, /import \{ corpsAppelBanqueRisques \} from "@\/services\/banqueRisques\.service";/, f);
  }
});
