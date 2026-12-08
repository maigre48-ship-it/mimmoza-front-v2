// src/spaces/marchand/shared/marchandDealsBranchement.test.ts — DEALS-BASE-2
// Le VRAI store (marchandSnapshot.store.ts), dealUnlock.ts, userScopedStorage.ts et le branchement, avec un faux
// localStorage, un faux client Supabase et l'interrupteur forcé :
//   · interrupteur ÉTEINT = comportement identique (aucune clé nouvelle, écriture sans compte inchangée, aucune requête) ;
//   · interrupteur ALLUMÉ : refus sans compte, file d'attente, protection contre la purge ;
//   · ESSAI N° 0 de l'étude (non-perte) : 2 deals → déconnexion → données du site effacées → reconnexion → 2 deals.
// Lancement : node --import ./scripts/crochets-tests.mjs --test src/spaces/marchand/shared/marchandDealsBranchement.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// ── Résolution de l'alias « @/ » (Vite) et faux client Supabase (le vrai lit import.meta.env) ────────────────────
const racine = new URL("../../../../", import.meta.url);
const appelsSupabase: string[] = [];
(globalThis as Record<string, unknown>).__fauxSupabaseDeals = {
  auth: {
    onAuthStateChange: () => { appelsSupabase.push("onAuthStateChange"); return { data: { subscription: { unsubscribe() {} } } }; },
    getSession: async () => { appelsSupabase.push("getSession"); return { data: { session: null } }; },
    getUser: async () => { appelsSupabase.push("getUser"); return { data: { user: null }, error: null }; },
  },
  from: () => { appelsSupabase.push("from"); throw new Error("aucune requête attendue"); },
  rpc: () => { appelsSupabase.push("rpc"); throw new Error("aucune requête attendue"); },
};
const STUB = "data:text/javascript," + encodeURIComponent("export const supabase = globalThis.__fauxSupabaseDeals;");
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
// Object.keys(localStorage) (purgeCurrentUserStorage) : on expose les clés comme propriétés énumérables.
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
(globalThis as Record<string, unknown>).fetch = undefined; // pas de géocodage pendant les tests

const store = await import("./marchandSnapshot.store");
const { setCurrentUserId } = await import("@/lib/auth/currentUser" as string) as typeof import("../../../lib/auth/currentUser");
const { purgeCurrentUserStorage, enregistrerProtectionPurge } = await import("@/lib/storage/userScopedStorage" as string) as typeof import("../../../lib/storage/userScopedStorage");
const { forcerDealsEnBasePourTests } = await import("./marchandDealsBase");
const { creerSynchroDeals, CLE_FILE } = await import("./marchandDealsSync");
const branchement = await import("./marchandDealsSync.branchement");
const { isDealPremiumUnlocked } = await import("../services/dealUnlock");
const { fauxSupabase } = await import("./fauxSupabaseDeals.testutil");

const A = "aaaaaaaa-0000-4000-8000-00000000000a";
const CLE = store.LS_MARCHAND_SNAPSHOT_V1;
const deal = (id: string) => ({ id, title: `Deal ${id}`, status: "Nouveau" as const, createdAt: "2026-12-01T09:00:00.000Z", updatedAt: "2026-12-01T09:00:00.000Z", city: "Lyon" });

function scenario() {
  store.upsertDeal(deal("D-1"));
  store.upsertDeal(deal("D-2"));
  store.patchSortieForDeal("D-1", { holdingMensuel: 800, scenarios: [{ prix: 1 }] });
  store.patchRentabiliteForDeal("D-2", { inputs: { travauxEstimes: 15000 } });
  store.patchDeal("D-2", { status: "Visite" });
  store.setActiveDeal("D-2");
  store.deleteDeal("D-1");
}

test("interrupteur ÉTEINT : comportement identique (clés, écriture sans compte, dealUnlock, purge, déconnexion)", async () => {
  forcerDealsEnBasePourTests(null); // hors Vite : import.meta.env absent → éteint, comme en production sans la variable
  ls.clear(); evenements.length = 0; appelsSupabase.length = 0;
  // Sans compte : l'écriture part dans la clé NUE, comme avant (pas de refus).
  setCurrentUserId(null);
  scenario();
  assert.deepEqual([...ls.m.keys()].sort(), [CLE, "mimmoza.marchand.dealContext.v1"].sort());
  assert.equal(evenements.includes(store.MARCHAND_ECRITURE_REFUSEE_EVENT), false);
  // Avec compte : seulement la clé préfixée habituelle, aucune clé de synchronisation.
  ls.clear();
  setCurrentUserId(A);
  scenario();
  assert.deepEqual([...ls.m.keys()].filter((k) => k.includes("deals.")), []);
  assert.deepEqual(store.readMarchandSnapshot().deals.map((d) => d.id), ["D-2"]);
  // dealUnlock par le module : écriture BRUTE à l'identique (aucune normalisation), lecture par le module.
  const brut = { ...store.readMarchandSnapshot(), champInconnu: 42 } as unknown as Parameters<typeof store.ecrireSnapshotMarchandBrut>[0];
  brut.deals[0].premiumUnlocked = true;
  evenements.length = 0;
  store.ecrireSnapshotMarchandBrut(brut);
  assert.equal(ls.getItem(`u:${A}:${CLE}`), JSON.stringify(brut));
  assert.deepEqual(evenements, [store.MARCHAND_SNAPSHOT_EVENT]);
  assert.equal(store.lireSnapshotMarchandJson(), JSON.stringify(brut));
  assert.equal((store.lireSnapshotMarchandBrut() as { champInconnu: number }).champInconnu, 42);
  assert.equal(isDealPremiumUnlocked("D-2"), true);
  ls.setItem(`u:${A}:${CLE}`, "{illisible");
  assert.equal(store.lireSnapshotMarchandBrut(), null);
  assert.equal(isDealPremiumUnlocked("D-2"), false);
  // Purge : inchangée (aucune protection enregistrée).
  purgeCurrentUserStorage();
  assert.deepEqual([...ls.m.keys()].filter((k) => k.startsWith(`u:${A}:`)), []);
  // Branchement : rien ne démarre, la déconnexion ne passe par rien.
  branchement.demarrerSynchroDealsSiActive();
  assert.equal(branchement.synchroDealsDemarree(), false);
  assert.equal(await branchement.viderDealsAvantDeconnexion(), true);
  assert.equal(branchement.statutSynchroDeals(), null);
  assert.deepEqual(appelsSupabase, [], "aucun appel Supabase");
});

test("interrupteur ALLUMÉ : rien n'est écrit sans compte (refus + avis) ; avec compte, l'écriture part en file", () => {
  forcerDealsEnBasePourTests(true);
  ls.clear(); evenements.length = 0;
  setCurrentUserId(null);
  store.upsertDeal(deal("D-1"));
  assert.equal(ls.getItem(CLE), null, "rien dans la clé nue");
  assert.ok(evenements.includes(store.MARCHAND_ECRITURE_REFUSEE_EVENT));
  const notes: number[] = [];
  store.definirObservateurEcritureMarchand((avant, apres) => notes.push(apres.deals.length - avant.deals.length));
  setCurrentUserId(A);
  store.upsertDeal(deal("D-1"));
  store.setActiveDeal("D-1");
  assert.deepEqual(notes, [1, 0]);
  store.definirObservateurEcritureMarchand(null);
  forcerDealsEnBasePourTests(null);
});

test("ESSAI N° 0 (non-perte) : 2 deals → déconnexion → données du site effacées → reconnexion → les 2 deals reviennent", async () => {
  forcerDealsEnBasePourTests(true);
  ls.clear();
  let t = Date.parse("2026-12-08T22:00:00.000Z");
  const b = fauxSupabase(() => new Date(t));
  let enLigne = true;
  const nouvelleSynchro = () => {
    const s = creerSynchroDeals({
      client: b.client(A),
      stockage: ls,
      lireCache: store.readMarchandSnapshot,
      appliquerCache: store.appliquerSnapshotMarchandDepuisBase,
      utilisateurCourant: () => uidCourant,
      maintenant: () => new Date(t),
      enLigne: () => enLigne,
      programmer: () => null,
      annulerProgramme: () => {},
    });
    store.definirObservateurEcritureMarchand((avant, apres) => s.noterEcriture(avant, apres));
    return s;
  };
  let uidCourant: string | null = A;
  const connecter = async () => { uidCourant = A; setCurrentUserId(A); const s = nouvelleSynchro(); await s.demarrerSession(A); return s; };
  const deconnecter = async (s: ReturnType<typeof nouvelleSynchro>) => {
    const r = await s.viderAvantDeconnexion(5000);
    s.arreter(); uidCourant = null; setCurrentUserId(null);
    return r;
  };

  // 1. Connexion, création de 2 deals avec bilan et sortie.
  let s = await connecter();
  store.upsertDeal(deal("D-1"));
  store.upsertDeal(deal("D-2"));
  t += 1000; store.patchSortieForDeal("D-1", { holdingMensuel: 950, scenarios: [{ prix: 310000 }] });
  t += 1000; store.patchRentabiliteForDeal("D-2", { inputs: { travauxEstimes: 42000 } });
  // 2. Déconnexion (la file part avant signOut).
  assert.deepEqual(await deconnecter(s), { restant: 0 });
  // 3. Données du site effacées (autre navigateur, cookies et données supprimés…).
  ls.clear();
  // 4. Reconnexion : tout revient depuis la base.
  s = await connecter();
  let snap = store.readMarchandSnapshot();
  assert.deepEqual(snap.deals.map((d) => d.id).sort(), ["D-1", "D-2"]);
  assert.equal(snap.sortieByDeal["D-1"]?.holdingMensuel, 950);
  assert.equal(snap.rentabiliteByDeal["D-2"]?.inputs.travauxEstimes, 42000);

  // Variante : modification faite HORS LIGNE juste avant la déconnexion.
  enLigne = false;
  t += 1000; store.patchSortieForDeal("D-1", { holdingMensuel: 1234 });
  const r = await deconnecter(s);
  assert.equal(r.restant, 1, "la déconnexion avertit : 1 deal pas encore en ligne");
  // Rien n'est purgé, même si quelqu'un appelle la purge du compte : protections actives.
  setCurrentUserId(A);
  const sProtection = nouvelleSynchro();
  enregistrerProtectionPurge((cle) => sProtection.cleProtegee(cle, A));
  purgeCurrentUserStorage();
  assert.ok(ls.getItem(`u:${A}:${CLE}`), "snapshot épargné");
  assert.ok(ls.getItem(`u:${A}:${CLE_FILE}`), "file épargnée");
  setCurrentUserId(null);
  // Reconnexion dans CE navigateur, de nouveau en ligne : la modification part.
  enLigne = true;
  s = await connecter();
  assert.equal((b.table.find((x) => x.client_deal_id === "D-1")!.sortie as { holdingMensuel: number }).holdingMensuel, 1234);
  await deconnecter(s);
  // Puis données effacées et reconnexion : la modification hors ligne est bien là.
  ls.clear();
  s = await connecter();
  snap = store.readMarchandSnapshot();
  assert.deepEqual(snap.deals.map((d) => d.id).sort(), ["D-1", "D-2"]);
  assert.equal(snap.sortieByDeal["D-1"]?.holdingMensuel, 1234);
  assert.equal(b.table.length, 2, "aucun doublon en base");
  store.definirObservateurEcritureMarchand(null);
  forcerDealsEnBasePourTests(null);
});

test("interrupteur ALLUMÉ : le branchement démarre une seule fois et s'abonne à la session (dernier test : état global)", () => {
  forcerDealsEnBasePourTests(true);
  appelsSupabase.length = 0;
  branchement.demarrerSynchroDealsSiActive();
  branchement.demarrerSynchroDealsSiActive();
  assert.equal(branchement.synchroDealsDemarree(), true);
  assert.deepEqual(appelsSupabase, ["onAuthStateChange"]);
  assert.equal(branchement.statutSynchroDeals()?.etat, "sans_compte");
  forcerDealsEnBasePourTests(null);
});
