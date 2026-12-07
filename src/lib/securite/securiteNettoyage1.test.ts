// src/lib/securite/securiteNettoyage1.test.ts — node --test (npm test)
// =============================================================================
// SÉCURITÉ-NETTOYAGE-1 (07/12/2026)
//  1. Les pages qui appellent risk-study-v1 par `fetch` passent le JWT de la session (la fonction
//     refuse désormais la clé anon seule).
//  2. Taux sans risque : `.maybeSingle()` (plus de 406 quand macro_rates est vide) et affichage
//     « non disponible » au lieu d'un taux de repli présenté comme un taux BCE du jour.
// =============================================================================
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { entetesAppelFonction } from "../supabase/entetesFonction.ts";
import { affichageTauxSansRisque, SOURCE_TAUX_REPLI } from "../../spaces/investisseur/services/macroRatesAffichage.ts";

const racine = process.cwd();
const lire = (p: string) => readFileSync(join(racine, p), "utf8");
const ANON = "cle-anon-factice";
const JWT = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1In0.signature-factice";

test("entetesAppelFonction : JWT de session en Bearer, clé anon en apikey", async () => {
  assert.deepEqual(await entetesAppelFonction(ANON, async () => JWT), {
    "Content-Type": "application/json", Authorization: `Bearer ${JWT}`, apikey: ANON,
  });
});

test("entetesAppelFonction : sans session (ou lecture en échec), ancien comportement (clé anon) → la fonction répondra 401", async () => {
  for (const lecteur of [async () => null, async () => "", async () => undefined, async () => { throw new Error("hors ligne"); }]) {
    const h = await entetesAppelFonction(ANON, lecteur);
    assert.equal(h.Authorization, `Bearer ${ANON}`);
    assert.equal(h.apikey, ANON);
  }
});

const APPELANTS_RISK_STUDY = [
  "src/spaces/investisseur/pages/analyse/InvestisseurRisquesPanel.tsx",
  "src/spaces/investisseur/pages/deal-center/DealCenterPage.tsx",
  "src/spaces/promoteur/etudes/risques/RisquesPage.tsx",
];

test("Les 3 pages qui appellent risk-study-v1 par fetch n'envoient plus la clé anon comme Bearer", () => {
  for (const f of APPELANTS_RISK_STUDY) {
    const src = lire(f);
    const i = src.indexOf("/functions/v1/risk-study-v1");
    assert.ok(i > 0, f);
    const appel = src.slice(i, i + 400);
    assert.equal(/Authorization:\s*`Bearer \$\{SUPABASE_ANON_KEY\}`/.test(appel), false, `${f} : clé anon en Bearer`);
    assert.match(appel, /headers: await entetesAppelFonction\(SUPABASE_ANON_KEY\)/, f);
    assert.match(src, /import \{ entetesAppelFonction \} from "@\/lib\/supabase\/entetesFonction";/, f);
  }
});

test("Aucun autre appel direct à risk-study-v1 ou dvf-comparables-v1 avec la clé anon dans src/", () => {
  // Les autres appelants du site passent par supabase.functions.invoke (JWT de session automatique).
  const invoke = ["src/spaces/shared/pages/quick-analysis/useValuationEngine.ts", "src/services/knowledgeGraph/knowledgeGraph.providers.ts"];
  assert.match(lire(invoke[0]), /supabase\.functions\.invoke\("risk-study-v1"/);
  assert.match(lire(invoke[1]), /supabase\.functions\.invoke\(name, \{ body \}\)/);
});

test("macroRates.service : .maybeSingle() (0 ligne n'est plus un 406) et plus de date du jour inventée", () => {
  const src = lire("src/spaces/investisseur/services/macroRates.service.ts");
  assert.match(src, /\.eq\("series_key", seriesKey\)[\s\S]{0,300}\.maybeSingle\(\);/);
  assert.equal(/^\s*\.single\(\)/m.test(src), false); // appel en début de ligne (le commentaire peut citer .single())
  assert.equal(src.includes("new Date().toISOString().slice(0, 10)"), false);
  assert.match(src, /source: SOURCE_TAUX_REPLI/);
});

test("Affichage du taux sans risque : mesuré → valeur + date ; repli → « non disponible » + hypothèse de calcul", () => {
  const pct = (v: number) => `${v.toFixed(2).replace(".", ",")} %`;
  assert.deepEqual(affichageTauxSansRisque({ seriesKey: "ESTR", valuePct: 1.93, rateDate: "2026-12-04", source: "ECB Data Portal" }, pct),
    { disponible: true, principal: "1,93 %", detail: "2026-12-04" });
  assert.deepEqual(affichageTauxSansRisque({ seriesKey: "ESTR", valuePct: 3.15, rateDate: "", source: SOURCE_TAUX_REPLI }, pct),
    { disponible: false, principal: "non disponible", detail: "hypothèse de calcul : 3,15 %" });
  assert.deepEqual(affichageTauxSansRisque({ seriesKey: "ESTR", valuePct: Number.NaN, rateDate: "", source: "ECB Data Portal" }, pct),
    { disponible: false, principal: "non disponible", detail: null });
  const panneau = lire("src/spaces/investisseur/components/analyse/RentabilitePanel.tsx");
  assert.match(panneau, /affichageTauxSansRisque\(riskFreeRate, formatPct\)/);
  assert.equal(panneau.includes('"(fallback)"'), false);
});
