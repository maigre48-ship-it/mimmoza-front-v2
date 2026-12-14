// src/spaces/investisseur/services/predictive/sitadelPredictive.marche-melanges-4.test.ts — MARCHE-MELANGES-4 (14/12/2026)
// Lancement : node --import ./scripts/crochets-tests.mjs --test src/spaces/investisseur/services/predictive/sitadelPredictive.marche-melanges-4.test.ts
// sitadelPredictive lit `specific.marche_immobilier.prix_m2_ancien` (réponse de market-study-investisseur-v1) pour son
// score SYNTHÉTIQUE (repli) : ratio prix neuf / prix ancien (+6 / +12 / +18). Allumé (CADASTRE-MARCHE-2), ce champ peut
// valoir null (« insuffisant », « par type ») : le ratio est alors sauté, sans erreur. Module non modifié par MM4.
// Ici : AUCUN réseau (ni code INSEE ni code postal → la cascade va droit au score synthétique ; fetch interdit),
// client Supabase remplacé par un module vide, `import.meta.env` (Vite) remplacé par { DEV: false } pour ce fichier seul.
import test from "node:test";
import assert from "node:assert/strict";
import * as nodeModule from "node:module";

type Crochets = {
  registerHooks?: (h: {
    resolve?: (s: string, c: unknown, suivant: (s: string, c: unknown) => unknown) => unknown;
    load?: (u: string, c: unknown, suivant: (u: string, c: unknown) => { source?: unknown; format?: string }) => unknown;
  }) => void;
};
const { registerHooks } = nodeModule as unknown as Crochets;
const AVEC = typeof registerHooks === "function";
const SAUT = AVEC ? {} : { skip: "module.registerHooks absent (Node < 22.15)" };
if (AVEC) {
  registerHooks!({
    resolve: (s, c, suivant) => (/\/lib\/supabaseClient$/.test(s)
      ? { url: "data:text/javascript,export const supabase = {};", shortCircuit: true }
      : suivant(s, c)),
    load: (u, c, suivant) => {
      const r = suivant(u, c);
      if (!u.includes("sitadelPredictive.service")) return r;
      const brut = typeof r.source === "string" ? r.source : new TextDecoder().decode(r.source as Uint8Array);
      const source = brut.replaceAll("import.meta.env", "({ DEV: false })");
      return { ...r, source };
    },
  });
}
const fetchInterdit = () => { throw new Error("réseau interdit dans ce test"); };
globalThis.fetch = fetchInterdit as unknown as typeof fetch;

// Entrées synthétiques de test (pas des données de marché) : forme de `specific` renvoyée par market-study-investisseur-v1.
const specific = (marche: Record<string, unknown>) => ({ indicateurs_marche: { tension_locative: "forte", attractivite_familiale: "faible" }, marche_immobilier: marche });

test("sitadelPredictive — prix_m2_ancien null (allumé, insuffisant / par type) : pas d'erreur, ratio sauté", SAUT, async () => {
  const { getPredictiveSitadelScore } = await import("./sitadelPredictive.service");
  const base = await getPredictiveSitadelScore({ mrSpecific: specific({ prix_m2_neuf: 5000 }) });
  assert.equal(base.available, true);
  assert.equal(base.source, "synthetic:mrSpecific");
  for (const st of ["insuffisant", "par_type", "non_disponible"]) {
    const r = await getPredictiveSitadelScore({ mrSpecific: specific({ prix_m2_neuf: 5000, prix_m2_ancien: null, prix_m2_ancien_statut: st }) });
    assert.deepEqual(r, base, `statut ${st} : même score que sans prix ancien`);
  }
  // Ni neuf ni ancien (prix_m2_neuf absent_non_estime, MARCHE-ETUDE-NEUF-1) : idem.
  const rien = await getPredictiveSitadelScore({ mrSpecific: specific({ prix_m2_neuf: null, prix_m2_ancien: null }) });
  assert.deepEqual(rien, base);
});

test("sitadelPredictive — dépendance réelle à prix_m2_ancien : ratio neuf/ancien ajouté quand les deux sont des nombres", SAUT, async () => {
  const { getPredictiveSitadelScore } = await import("./sitadelPredictive.service");
  const sans = await getPredictiveSitadelScore({ mrSpecific: specific({ prix_m2_neuf: 5000, prix_m2_ancien: null }) });
  const avec = await getPredictiveSitadelScore({ mrSpecific: specific({ prix_m2_neuf: 5000, prix_m2_ancien: 4000 }) }); // ratio 1,25 → +12
  assert.equal((avec.score ?? 0) - (sans.score ?? 0), 12);
  // Aucun marche_immobilier ni indicateurs : indisponible (comportement d'avant).
  const vide = await getPredictiveSitadelScore({ mrSpecific: null });
  assert.deepEqual(vide, { available: false, detail: "Code INSEE non résolu" });
});
