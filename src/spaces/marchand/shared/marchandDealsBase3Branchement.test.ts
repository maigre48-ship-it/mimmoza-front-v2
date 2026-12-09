// src/spaces/marchand/shared/marchandDealsBase3Branchement.test.ts — DEALS-BASE-3
// Avec le VRAI store (marchandSnapshot.store.ts), le branchement et l'indicateur :
//   · interrupteur ÉTEINT : STRICTEMENT identique — les ajouts de DEALS-BASE-3 (import de la clé nue, pagination,
//     indicateur) ne lisent, n'écrivent et n'appellent RIEN ; la clé nue reste lue / écrite comme avant ;
//   · interrupteur ALLUMÉ : D5 de bout en bout (deals écrits sans compte → connexion → proposition → import → base).
// Lancement : node --import ./scripts/crochets-tests.mjs --test src/spaces/marchand/shared/marchandDealsBase3Branchement.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// ── Alias « @/ » (Vite) et faux client Supabase (le vrai lit import.meta.env) ────────────────────────────────────
const racine = new URL("../../../../", import.meta.url);
const appelsSupabase: string[] = [];
(globalThis as Record<string, unknown>).__fauxSupabaseDeals3 = {
  auth: {
    onAuthStateChange: () => { appelsSupabase.push("onAuthStateChange"); return { data: { subscription: { unsubscribe() {} } } }; },
    getSession: async () => { appelsSupabase.push("getSession"); return { data: { session: null } }; },
    getUser: async () => { appelsSupabase.push("getUser"); return { data: { user: null }, error: null }; },
  },
  from: () => { appelsSupabase.push("from"); throw new Error("aucune requête attendue"); },
  rpc: () => { appelsSupabase.push("rpc"); throw new Error("aucune requête attendue"); },
};
const STUB = "data:text/javascript," + encodeURIComponent("export const supabase = globalThis.__fauxSupabaseDeals3;");
registerHooks({
  resolve(spec, ctx, next) {
    if (spec === "@/lib/supabase" || /\/lib\/supabase(\.ts)?$/.test(spec)) return { url: STUB, shortCircuit: true };
    if (spec.startsWith("@/")) {
      const base = new URL("src/" + spec.slice(2), racine).href;
      for (const suffixe of ["", ".ts", ".tsx", "/index.ts"]) {
        try { return next(base + suffixe, ctx); } catch { /* suivant */ }
      }
    }
    return next(spec, ctx);
  },
});

// ── Faux navigateur ──────────────────────────────────────────────────────────────────────────────────────────────
class FauxStockage {
  m = new Map<string, string>();
  get length() { return this.m.size; }
  key(i: number) { return [...this.m.keys()][i] ?? null; }
  getItem(k: string) { return this.m.has(k) ? this.m.get(k)! : null; }
  setItem(k: string, v: string) { this.m.set(k, String(v)); }
  removeItem(k: string) { this.m.delete(k); }
  clear() { this.m.clear(); }
}
const ls = new FauxStockage();
const lsProxy = new Proxy(ls, {
  ownKeys: (t) => [...t.m.keys()],
  getOwnPropertyDescriptor: (t, k) => (typeof k === "string" && t.m.has(k) ? { enumerable: true, configurable: true, value: t.m.get(k) } : undefined),
  get: (t, k) => { const v = (t as unknown as Record<string | symbol, unknown>)[k]; return typeof v === "function" ? (v as Function).bind(t) : v; },
});
const fenetre = new EventTarget() as EventTarget & Record<string, unknown>;
const evenements: string[] = [];
const dispatchOrig = fenetre.dispatchEvent.bind(fenetre);
fenetre.dispatchEvent = (e: Event) => { evenements.push(e.type); return dispatchOrig(e); };
fenetre.localStorage = lsProxy;
fenetre.setInterval = () => 0;
fenetre.confirm = () => true;
Object.defineProperty(globalThis, "window", { value: fenetre, configurable: true, writable: true });
Object.defineProperty(globalThis, "localStorage", { value: lsProxy, configurable: true, writable: true });
(globalThis as Record<string, unknown>).fetch = undefined;

const store = await import("./marchandSnapshot.store");
const { setCurrentUserId } = await import("@/lib/auth/currentUser" as string) as typeof import("../../../lib/auth/currentUser");
const { forcerDealsEnBasePourTests } = await import("./marchandDealsBase");
const { creerSynchroDeals, CLE_IMPORT_NU, CLE_COPIE_NU } = await import("./marchandDealsSync");
const branchement = await import("./marchandDealsSync.branchement");
const { fauxSupabase } = await import("./fauxSupabaseDeals.testutil");
const { createElement } = await import("react");
const { renderToStaticMarkup } = await import("react-dom/server");
const { default: IndicateurSynchroDeals } = await import("./ui/IndicateurSynchroDeals");

const A = "aaaaaaaa-0000-4000-8000-00000000000a";
const CLE = store.LS_MARCHAND_SNAPSHOT_V1;
const deal = (id: string) => ({ id, title: `Deal ${id}`, status: "Nouveau" as const, createdAt: "2026-12-01T09:00:00.000Z", updatedAt: "2026-12-01T09:00:00.000Z", city: "Lyon" });
const photo = () => JSON.stringify([...ls.m.entries()].sort());

test("interrupteur ÉTEINT : STRICTEMENT identique — clé nue lue et écrite comme avant, aucun ajout DEALS-BASE-3 actif", async () => {
  forcerDealsEnBasePourTests(null); // hors Vite : import.meta.env absent → éteint, comme en production sans la variable
  ls.clear(); evenements.length = 0; appelsSupabase.length = 0;
  // Sans compte : écriture dans la clé NUE, lecture de la clé nue (comportement d'avant).
  setCurrentUserId(null);
  store.upsertDeal(deal("D-N1"));
  store.patchSortieForDeal("D-N1", { holdingMensuel: 640, scenarios: [] });
  assert.deepEqual(store.readMarchandSnapshot().deals.map((d) => d.id), ["D-N1"]);
  assert.ok(ls.getItem(CLE));
  // Avec compte : la clé préfixée, la clé nue n'est ni lue ni touchée.
  setCurrentUserId(A);
  store.upsertDeal(deal("D-A1"));
  assert.deepEqual(store.readMarchandSnapshot().deals.map((d) => d.id), ["D-A1"]);
  const avant = photo();
  const nuAvant = ls.getItem(CLE);
  // Branchement : rien ne démarre ; l'import de la clé nue n'existe pas (null), « Plus tard » / « Ne plus proposer »
  // ne font rien ; l'indicateur ne rend rien.
  branchement.demarrerSynchroDealsSiActive();
  assert.equal(branchement.synchroDealsDemarree(), false);
  assert.equal(branchement.propositionImportDealsNavigateur(), null);
  assert.equal(await branchement.importerDealsNavigateur(), null);
  branchement.masquerImportDealsNavigateur();
  branchement.refuserImportDealsNavigateur();
  assert.equal(branchement.statutSynchroDeals(), null);
  assert.equal(await branchement.viderDealsAvantDeconnexion(), true);
  assert.equal(renderToStaticMarkup(createElement(IndicateurSynchroDeals)), "");
  assert.equal(photo(), avant, "localStorage strictement inchangé");
  assert.equal(ls.getItem(CLE), nuAvant, "clé nue intacte");
  assert.deepEqual([...ls.m.keys()].filter((k) => k.includes("deals.") || k.includes("import-nu") || k.includes("nu-importe")), []);
  // Déconnexion : la clé nue réapparaît à l'écran, comme avant.
  setCurrentUserId(null);
  assert.deepEqual(store.readMarchandSnapshot().deals.map((d) => d.id), ["D-N1"]);
  assert.deepEqual(appelsSupabase, [], "aucun appel Supabase");
});

test("interrupteur ALLUMÉ : D5 de bout en bout avec le vrai store — proposition, import sur demande, clé nue retirée après confirmation", async () => {
  // 1. Deals écrits SANS compte quand l'interrupteur était éteint (clé nue).
  forcerDealsEnBasePourTests(null);
  ls.clear();
  setCurrentUserId(null);
  store.upsertDeal(deal("D-N1"));
  store.upsertDeal(deal("D-N2"));
  store.patchRentabiliteForDeal("D-N2", { inputs: { travauxEstimes: 18000 } });
  const nu = ls.getItem(CLE)!;
  assert.ok(nu);
  // 2. Interrupteur allumé, connexion de A.
  forcerDealsEnBasePourTests(true);
  let t = Date.parse("2026-12-09T10:00:00.000Z");
  const b = fauxSupabase(() => new Date(t));
  setCurrentUserId(A);
  const s = creerSynchroDeals({
    client: b.client(A), stockage: ls,
    lireCache: store.readMarchandSnapshot,
    appliquerCache: store.appliquerSnapshotMarchandDepuisBase,
    utilisateurCourant: () => A,
    maintenant: () => new Date(t),
    programmer: () => null, annulerProgramme: () => {},
  });
  store.definirObservateurEcritureMarchand((av, ap) => s.noterEcriture(av, ap));
  await s.demarrerSession(A);
  // 3. Proposition, rien d'automatique.
  assert.deepEqual(s.propositionImportNu(), { n: 2 });
  assert.deepEqual(store.readMarchandSnapshot().deals, []);
  assert.equal(b.table.length, 0);
  assert.equal(ls.getItem(CLE), nu);
  // 4. « Importer » : deals dans le compte (vrai store), en base, clé nue copiée puis retirée.
  t += 1000;
  const r = await s.importerNu();
  assert.deepEqual(r, { importes: 2, ignores: 0, confirme: true });
  assert.deepEqual(store.readMarchandSnapshot().deals.map((d) => d.id).sort(), ["D-N1", "D-N2"]);
  assert.equal(store.readMarchandSnapshot().rentabiliteByDeal["D-N2"]?.inputs.travauxEstimes, 18000);
  assert.deepEqual(b.table.map((x) => x.client_deal_id).sort(), ["D-N1", "D-N2"]);
  assert.equal(ls.getItem(CLE), null, "clé nue retirée après confirmation");
  assert.equal((JSON.parse(ls.getItem(`u:${A}:${CLE_COPIE_NU}`)!) as { snapshot: string }).snapshot, nu);
  assert.equal((JSON.parse(ls.getItem(`u:${A}:${CLE_IMPORT_NU}`)!) as { etat: string }).etat, "fait");
  // 5. Une modification ensuite suit le chemin normal (file → base).
  t += 1000;
  store.patchSortieForDeal("D-N1", { holdingMensuel: 700, scenarios: [] });
  await s.vider();
  assert.equal((b.table.find((x) => x.client_deal_id === "D-N1")!.sortie as { holdingMensuel: number }).holdingMensuel, 700);
  store.definirObservateurEcritureMarchand(null);
  forcerDealsEnBasePourTests(null);
});
