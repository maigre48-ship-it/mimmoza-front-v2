// src/spaces/marchand/shared/marchandDealsSync.test.ts — DEALS-BASE-2 : moteur de synchronisation, faux client Supabase.
// Lancement : node --import ./scripts/crochets-tests.mjs --test src/spaces/marchand/shared/marchandDealsSync.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import {
  creerSynchroDeals, empreinte, jsonCanonique, differences,
  CLE_FILE, CLE_CONFLITS, CLE_RETIRES, CLE_REPRISE, CLE_SAUVEGARDE, CLE_SNAPSHOT,
  type FileDeals, type Conflit, type StatutSynchro,
} from "./marchandDealsSync";
import { fauxSupabase } from "./fauxSupabaseDeals.testutil";
import type { MarchandDeal, MarchandSnapshotV1 } from "./marchandSnapshot.store";

const A = "aaaaaaaa-0000-4000-8000-00000000000a";
const B = "bbbbbbbb-0000-4000-8000-00000000000b";
const cloner = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

function horloge() {
  let t = Date.parse("2026-12-08T10:00:00.000Z");
  return { maintenant: () => new Date(t), avancer: (ms: number) => { t += ms; } };
}

const deal = (id: string, updatedAt = "2026-12-01T10:00:00.000Z"): MarchandDeal => ({
  id, title: `Deal ${id}`, status: "Nouveau", createdAt: "2026-12-01T09:00:00.000Z", updatedAt, city: "Lyon", zipCode: "69003", country: "FR",
});
const vide = (): MarchandSnapshotV1 => ({
  version: 1, updatedAt: "2026-12-01T10:00:00.000Z", activeDealId: null, deals: [],
  rentabiliteByDeal: {}, executionByDeal: {}, sortieByDeal: {}, dueDiligenceByDeal: {}, marcheRisquesByDeal: {},
});

/** Un « poste » : un navigateur (localStorage + cache) et son moteur, pour un compte. */
function poste(nom: string, uid: string, base: ReturnType<typeof fauxSupabase>, h: ReturnType<typeof horloge>, initial?: MarchandSnapshotV1) {
  const ls = new Map<string, string>();
  const stockage = { getItem: (k: string) => ls.get(k) ?? null, setItem: (k: string, v: string) => void ls.set(k, v), removeItem: (k: string) => void ls.delete(k) };
  const cleSnap = `u:${uid}:${CLE_SNAPSHOT}`;
  if (initial) ls.set(cleSnap, JSON.stringify(initial));
  let connecte: string | null = uid;
  const statuts: StatutSynchro[] = [];
  let enLigne = true;
  const deps = () => ({
    client: base.client(uid),
    stockage,
    lireCache: () => (ls.get(cleSnap) ? (JSON.parse(ls.get(cleSnap)!) as MarchandSnapshotV1) : vide()),
    appliquerCache: (s: MarchandSnapshotV1) => void ls.set(cleSnap, JSON.stringify(s)),
    utilisateurCourant: () => connecte,
    maintenant: h.maintenant,
    enLigne: () => enLigne,
    programmer: () => null, // les tests appellent vider() eux-mêmes
    annulerProgramme: () => {},
    notifier: (s: StatutSynchro) => void statuts.push(s),
  });
  let s = creerSynchroDeals(deps());
  return {
    nom, ls, statuts,
    get synchro() { return s; },
    cache: () => deps().lireCache(),
    /** Écriture comme le store : avant / après, puis observateur. */
    ecrire(f: (snap: MarchandSnapshotV1) => void) {
      const avant = deps().lireCache();
      const apres = cloner(avant);
      f(apres);
      ls.set(cleSnap, JSON.stringify(apres));
      s.noterEcriture(avant, apres);
    },
    file: () => JSON.parse(ls.get(`u:${uid}:${CLE_FILE}`) ?? "{}") as FileDeals,
    conflits: () => JSON.parse(ls.get(`u:${uid}:${CLE_CONFLITS}`) ?? "[]") as Conflit[],
    retires: () => JSON.parse(ls.get(`u:${uid}:${CLE_RETIRES}`) ?? "[]") as Array<{ deal_id: string; local: Record<string, unknown> }>,
    hors: () => { enLigne = false; },
    en: () => { enLigne = true; },
    deconnecter: () => { s.arreter(); connecte = null; },
    reconnecter: () => { connecte = uid; s = creerSynchroDeals(deps()); return s.demarrerSession(uid); },
  };
}

const lignesDe = (b: ReturnType<typeof fauxSupabase>, uid: string) => b.table.filter((r) => r.user_id === uid);

test("canonique : même empreinte quel que soit l'ordre des clés (jsonb), différente si une valeur change", () => {
  assert.equal(jsonCanonique({ b: 1, a: { d: [1, { y: 2, x: 1 }], c: null } }), '{"a":{"c":null,"d":[1,{"x":1,"y":2}]},"b":1}');
  assert.equal(empreinte({ a: 1, b: 2 }), empreinte({ b: 2, a: 1 }));
  assert.notEqual(empreinte({ a: 1, b: 2 }), empreinte({ a: 1, b: 3 }));
  assert.equal(empreinte({ a: 1, u: undefined }), empreinte({ a: 1 }));
});

test("differences : sections changées par deal, deals créés et supprimés", () => {
  const a = vide(); a.deals = [deal("D-1"), deal("D-2")]; a.sortieByDeal["D-1"] = { holdingMensuel: 1, scenarios: [] };
  const b = cloner(a); b.deals = [deal("D-1"), deal("D-3")]; b.sortieByDeal["D-1"] = { holdingMensuel: 2, scenarios: [] };
  b.activeDealId = "D-1"; // état d'écran : jamais envoyé
  const d = differences(a, b);
  assert.deepEqual(d.modifies, { "D-1": ["sortie"], "D-3": ["deal", "rentabilite", "execution", "sortie", "due_diligence", "marche_risques"] });
  assert.deepEqual(d.supprimes, ["D-2"]);
});

test("reprise : aucun doublon (deux connexions), aucun deal supprimé ailleurs ressuscité, rien d'effacé sans copie", async () => {
  const h = horloge(); const b = fauxSupabase(h.maintenant);
  const local = vide();
  local.deals = [deal("D-1"), deal("D-2"), deal("D-3"), deal("D-9")];
  local.sortieByDeal["D-2"] = { holdingMensuel: 900, scenarios: [{ prix: 250000 }] };
  local.activeDealId = "D-2";
  // D-1 déjà en base (identique), D-9 supprimé en base depuis un autre poste.
  await b.client(A).from("marchand_deals").upsert([{ user_id: A, client_deal_id: "D-1", deal: deal("D-1"), rentabilite: null, execution: null, sortie: null, due_diligence: null, marche_risques: null, version_schema: 1, maj_client_le: "2026-12-01T10:00:00.000Z" }], { onConflict: "user_id,client_deal_id", ignoreDuplicates: true });
  await b.client(A).from("marchand_deals").upsert([{ user_id: A, client_deal_id: "D-9", deal: deal("D-9"), rentabilite: null, execution: null, sortie: null, due_diligence: null, marche_risques: null, version_schema: 1, maj_client_le: "2026-12-01T10:00:00.000Z" }], { onConflict: "user_id,client_deal_id", ignoreDuplicates: true });
  b.table.find((r) => r.client_deal_id === "D-9")!.supprime_le = "2026-12-05T10:00:00.000Z";

  const p = poste("P1", A, b, h, local);
  const r1 = await p.synchro.demarrerSession(A);
  assert.equal(r1.reprise?.aInserer, 2); // D-2, D-3
  assert.equal(r1.reprise?.supprimesEnBase, 1);
  assert.deepEqual(r1.reprise?.erreurs, []);
  // Deuxième ouverture (rechargement) : la reprise repasse, sans rien insérer de plus.
  const r2 = await p.reconnecter();
  assert.equal(r2.reprise?.aInserer, 0);
  const ids = lignesDe(b, A).map((r) => r.client_deal_id).sort();
  assert.deepEqual(ids, ["D-1", "D-2", "D-3", "D-9"], "une seule ligne par deal");
  assert.ok(b.table.find((r) => r.client_deal_id === "D-9")!.supprime_le, "D-9 reste supprimé en base");
  assert.deepEqual((b.table.find((r) => r.client_deal_id === "D-2")!.sortie as { holdingMensuel: number }).holdingMensuel, 900);
  // Cache : D-1..D-3 intacts, activeDealId local gardé ; D-9 quitte l'écran mais sa version locale est copiée.
  assert.deepEqual(p.cache().deals.map((d) => d.id), ["D-1", "D-2", "D-3"]);
  assert.equal(p.cache().activeDealId, "D-2");
  assert.equal(p.retires()[0].deal_id, "D-9");
  // Copie de sécurité du snapshot d'avant la reprise (4 deals) et repère de reprise.
  const sauvegarde = JSON.parse(p.ls.get(`u:${A}:${CLE_SAUVEGARDE}`)!) as { snapshot: string };
  assert.equal((JSON.parse(sauvegarde.snapshot) as MarchandSnapshotV1).deals.length, 4);
  assert.ok(p.ls.get(`u:${A}:${CLE_REPRISE}`));
  assert.deepEqual(p.file(), {});
  assert.equal(p.synchro.statut().etat, "a_jour");
});

test("reprise en échec (table absente : migration non appliquée) : rien d'effacé, rien de marqué, réessai plus tard", async () => {
  const h = horloge(); const b = fauxSupabase(h.maintenant);
  const local = vide(); local.deals = [deal("D-1")];
  const p = poste("P1", A, b, h, local);
  b.base.panne = "table_absente";
  const r = await p.synchro.demarrerSession(A);
  assert.equal(r.reprise?.erreurs.length, 1);
  assert.equal(p.ls.get(`u:${A}:${CLE_REPRISE}`), undefined, "reprise non marquée faite");
  assert.deepEqual(p.cache().deals.map((d) => d.id), ["D-1"], "cache intact");
  b.base.panne = false;
  await p.reconnecter();
  assert.deepEqual(lignesDe(b, A).map((x) => x.client_deal_id), ["D-1"]);
});

async function deuxDealsSynchronises() {
  const h = horloge(); const b = fauxSupabase(h.maintenant);
  const local = vide(); local.deals = [deal("D-1"), deal("D-2")];
  const p = poste("P1", A, b, h, local);
  await p.synchro.demarrerSession(A);
  return { h, b, p };
}

test("file d'attente : par deal et par section, seules les colonnes changées partent, regroupées", async () => {
  const { b, p } = await deuxDealsSynchronises();
  b.base.patchs.length = 0;
  p.ecrire((s) => { s.sortieByDeal["D-1"] = { holdingMensuel: 1200, scenarios: [] }; });
  p.ecrire((s) => { s.rentabiliteByDeal["D-1"] = { inputs: { travauxEstimes: 30000 }, taxRegime: "marchand", taxConfig: {} as never }; });
  p.ecrire((s) => { s.deals[1] = { ...s.deals[1], title: "Deal deux renommé", updatedAt: "2026-12-08T10:00:00.000Z" }; });
  p.ecrire((s) => { s.activeDealId = "D-2"; }); // état d'écran : rien en file
  assert.deepEqual(p.file()["D-1"].sections, ["rentabilite", "sortie"]);
  assert.deepEqual(p.file()["D-2"].sections, ["deal"]);
  await p.synchro.vider();
  assert.deepEqual(b.base.patchs, [["rentabilite", "sortie"], ["deal", "maj_client_le"]]);
  assert.deepEqual(p.file(), {});
  const d1 = b.table.find((r) => r.client_deal_id === "D-1")!;
  assert.equal(d1.revision, 2);
  assert.equal((d1.sortie as { holdingMensuel: number }).holdingMensuel, 1200);
  assert.equal((b.table.find((r) => r.client_deal_id === "D-2")!.deal as MarchandDeal).title, "Deal deux renommé");
});

test("file d'attente : hors ligne puis panne réseau → rien de perdu, recul entre essais, envoi au retour", async () => {
  const { h, b, p } = await deuxDealsSynchronises();
  p.hors();
  p.ecrire((s) => { s.sortieByDeal["D-1"] = { holdingMensuel: 1, scenarios: [] }; });
  const appels = b.base.appels.length;
  await p.synchro.vider();
  assert.equal(b.base.appels.length, appels, "aucun appel hors ligne");
  assert.equal(p.synchro.statut().etat, "hors_ligne");
  assert.equal(p.synchro.statut().enAttente, 1);
  p.en();
  b.base.panne = "reseau";
  await p.synchro.vider();
  const e = p.file()["D-1"];
  assert.equal(e.essais, 1);
  assert.ok(e.prochain_essai && e.prochain_essai > h.maintenant().getTime());
  assert.equal(p.synchro.statut().etat, "en_attente");
  b.base.panne = false;
  await p.synchro.vider(); // recul pas écoulé : rien
  assert.ok(p.file()["D-1"]);
  h.avancer(31_000);
  await p.synchro.vider();
  assert.deepEqual(p.file(), {});
  assert.equal((b.table.find((r) => r.client_deal_id === "D-1")!.sortie as { holdingMensuel: number }).holdingMensuel, 1);
});

test("file d'attente : création et suppression (logique) d'un deal", async () => {
  const { b, p } = await deuxDealsSynchronises();
  p.ecrire((s) => { s.deals.push(deal("D-3", "2026-12-08T10:00:00.000Z")); });
  p.ecrire((s) => { s.deals = s.deals.filter((d) => d.id !== "D-2"); });
  assert.equal(p.file()["D-2"].suppression, true);
  await p.synchro.vider();
  assert.ok(b.table.find((r) => r.client_deal_id === "D-3"));
  const d2 = b.table.find((r) => r.client_deal_id === "D-2")!;
  assert.ok(d2.supprime_le);
  assert.equal(d2.supprime_par, A);
  assert.equal(b.table.length, 3, "aucune suppression physique");
  // Créé puis supprimé avant tout envoi : rien en base, entrée retirée.
  p.ecrire((s) => { s.deals.push(deal("D-4")); });
  p.ecrire((s) => { s.deals = s.deals.filter((d) => d.id !== "D-4"); });
  await p.synchro.vider();
  assert.equal(b.table.some((r) => r.client_deal_id === "D-4"), false);
  assert.deepEqual(p.file(), {});
});

test("déconnexion : la file part avant signOut ; si elle ne peut pas partir, rien n'est purgé et tout part à la reconnexion", async () => {
  const { b, p } = await deuxDealsSynchronises();
  p.ecrire((s) => { s.sortieByDeal["D-1"] = { holdingMensuel: 10, scenarios: [] }; });
  assert.deepEqual(await p.synchro.viderAvantDeconnexion(5000), { restant: 0 });
  assert.equal((b.table.find((r) => r.client_deal_id === "D-1")!.sortie as { holdingMensuel: number }).holdingMensuel, 10);

  b.base.panne = "reseau";
  p.ecrire((s) => { s.sortieByDeal["D-1"] = { holdingMensuel: 20, scenarios: [] }; });
  assert.deepEqual(await p.synchro.viderAvantDeconnexion(5000), { restant: 1 }, "l'appelant doit avertir");
  assert.equal(p.synchro.cleProtegee(CLE_SNAPSHOT), true, "snapshot protégé de la purge");
  assert.equal(p.synchro.cleProtegee(CLE_FILE), true, "file protégée de la purge");
  p.deconnecter();
  assert.ok(p.ls.get(`u:${A}:${CLE_SNAPSHOT}`));
  assert.ok(p.file()["D-1"], "file gardée après déconnexion");
  b.base.panne = false;
  const r = await p.reconnecter();
  assert.equal(r.restant, 0);
  assert.equal((b.table.find((x) => x.client_deal_id === "D-1")!.sortie as { holdingMensuel: number }).holdingMensuel, 20);
  assert.equal(p.synchro.cleProtegee(CLE_SNAPSHOT), false, "plus rien à protéger une fois confirmé");
});

test("déconnexion : délai maximum respecté si la base ne répond pas", async () => {
  const h = horloge(); const b = fauxSupabase(h.maintenant);
  const local = vide(); local.deals = [deal("D-1")];
  const ls = new Map<string, string>([[`u:${A}:${CLE_SNAPSHOT}`, JSON.stringify(local)]]);
  const s = creerSynchroDeals({
    client: b.client(A),
    stockage: { getItem: (k) => ls.get(k) ?? null, setItem: (k, v) => void ls.set(k, v), removeItem: (k) => void ls.delete(k) },
    lireCache: () => JSON.parse(ls.get(`u:${A}:${CLE_SNAPSHOT}`)!) as MarchandSnapshotV1,
    appliquerCache: (x) => void ls.set(`u:${A}:${CLE_SNAPSHOT}`, JSON.stringify(x)),
    utilisateurCourant: () => A,
  });
  b.base.panne = "suspendue";
  void s.demarrerSession(A);
  const t0 = Date.now();
  const r = await s.viderAvantDeconnexion(50);
  assert.ok(Date.now() - t0 < 2000);
  assert.ok(r.restant >= 0);
  s.arreter();
});

test("conflit : sections différentes sur deux postes → les deux modifications restent, sans conflit", async () => {
  const { h, b, p } = await deuxDealsSynchronises();
  const q = poste("P2", A, b, h);
  await q.synchro.demarrerSession(A);
  assert.deepEqual(q.cache().deals.map((d) => d.id), ["D-1", "D-2"], "le 2e poste retrouve les deals");
  h.avancer(1000); p.ecrire((s) => { s.sortieByDeal["D-1"] = { holdingMensuel: 111, scenarios: [] }; });
  h.avancer(1000); q.ecrire((s) => { s.rentabiliteByDeal["D-1"] = { inputs: { travauxEstimes: 222 }, taxRegime: "marchand", taxConfig: {} as never }; });
  await p.synchro.vider();
  await q.synchro.vider(); // révision périmée → relecture, fusion par section, renvoi
  await p.synchro.rafraichir();
  const d1 = b.table.find((r) => r.client_deal_id === "D-1")!;
  assert.equal((d1.sortie as { holdingMensuel: number }).holdingMensuel, 111);
  assert.equal((d1.rentabilite as { inputs: { travauxEstimes: number } }).inputs.travauxEstimes, 222);
  for (const x of [p, q]) {
    assert.equal(x.cache().sortieByDeal["D-1"]?.holdingMensuel, 111, x.nom);
    assert.equal(x.cache().rentabiliteByDeal["D-1"]?.inputs.travauxEstimes, 222, x.nom);
    assert.deepEqual(x.conflits(), [], x.nom);
    assert.deepEqual(x.file(), {}, x.nom);
  }
});

test("conflit : même section → la plus récente gagne, l'autre version est gardée, avis à l'écran (D3)", async () => {
  const { h, b, p } = await deuxDealsSynchronises();
  const q = poste("P2", A, b, h);
  await q.synchro.demarrerSession(A);
  // Cas 1 : P2 modifie APRÈS l'enregistrement de P1 → P2 gagne.
  p.ecrire((s) => { s.sortieByDeal["D-1"] = { holdingMensuel: 1, scenarios: [] }; });
  h.avancer(1000); await p.synchro.vider();
  h.avancer(1000); q.ecrire((s) => { s.sortieByDeal["D-1"] = { holdingMensuel: 2, scenarios: [] }; });
  h.avancer(1000); await q.synchro.vider();
  assert.equal((b.table.find((r) => r.client_deal_id === "D-1")!.sortie as { holdingMensuel: number }).holdingMensuel, 2);
  assert.equal(q.conflits().length, 1);
  assert.equal(q.conflits()[0].gardee, "locale");
  assert.deepEqual(q.conflits()[0].valeur_ecartee, { holdingMensuel: 1, scenarios: [] });
  await p.synchro.rafraichir();
  assert.equal(p.cache().sortieByDeal["D-1"]?.holdingMensuel, 2);
  assert.deepEqual(p.conflits(), [], "P1 n'avait rien en attente : pas de conflit chez lui");
  // Cas 2 : P2 modifie AVANT l'enregistrement de P1 mais envoie après → la base (plus récente) gagne.
  h.avancer(1000); q.ecrire((s) => { s.sortieByDeal["D-1"] = { holdingMensuel: 3, scenarios: [] }; });
  h.avancer(1000); p.ecrire((s) => { s.sortieByDeal["D-1"] = { holdingMensuel: 4, scenarios: [] }; });
  h.avancer(1000); await p.synchro.vider();
  h.avancer(1000); await q.synchro.vider();
  assert.equal((b.table.find((r) => r.client_deal_id === "D-1")!.sortie as { holdingMensuel: number }).holdingMensuel, 4);
  assert.equal(q.cache().sortieByDeal["D-1"]?.holdingMensuel, 4);
  const c = q.conflits()[1];
  assert.equal(c.gardee, "distante");
  assert.deepEqual(c.valeur_ecartee, { holdingMensuel: 3, scenarios: [] }, "la version d'ici est gardée, pas perdue");
  assert.equal(q.synchro.statut().conflitsNonVus, 2);
  q.synchro.marquerConflitsVus();
  assert.equal(q.synchro.statut().conflitsNonVus, 0);
  assert.equal(q.conflits().length, 2, "« vu » ne supprime rien");
});

test("suppression sur un poste → retirée de l'autre (copie gardée), jamais recréée par sa reprise", async () => {
  const { h, b, p } = await deuxDealsSynchronises();
  const q = poste("P2", A, b, h);
  await q.synchro.demarrerSession(A);
  p.ecrire((s) => { s.deals = s.deals.filter((d) => d.id !== "D-2"); });
  await p.synchro.vider();
  await q.reconnecter();
  assert.deepEqual(q.cache().deals.map((d) => d.id), ["D-1"]);
  assert.equal(q.retires()[0].deal_id, "D-2");
  assert.equal(lignesDe(b, A).filter((r) => !r.supprime_le).length, 1);
});

test("organisation : un membre lit sans pouvoir enregistrer (refus affiché, pas de boucle) ; un admin enregistre", async () => {
  const { h, b } = await deuxDealsSynchronises();
  b.table.find((r) => r.client_deal_id === "D-1")!.organisation_id = "org-1";
  b.base.roles.set(`org-1|${B}`, "member");
  const m = poste("membre", B, b, h);
  await m.synchro.demarrerSession(B);
  assert.deepEqual(m.cache().deals.map((d) => d.id), ["D-1"], "le membre voit le deal partagé");
  m.ecrire((s) => { s.sortieByDeal["D-1"] = { holdingMensuel: 5, scenarios: [] }; });
  const avant = b.base.appels.length;
  await m.synchro.vider();
  await m.synchro.vider();
  assert.ok(b.base.appels.length - avant <= 3, "pas de boucle");
  assert.equal(m.file()["D-1"].definitive, true);
  assert.equal(m.synchro.statut().etat, "erreur");
  assert.equal(m.cache().sortieByDeal["D-1"]?.holdingMensuel, 5, "la saisie locale est gardée");
  assert.equal(b.table.find((r) => r.client_deal_id === "D-1")!.revision, 1);
  b.base.roles.set(`org-1|${B}`, "admin");
  await m.reconnecter(); // les refus « définitifs » sont retentés une fois par session
  assert.equal((b.table.find((r) => r.client_deal_id === "D-1")!.sortie as { holdingMensuel: number }).holdingMensuel, 5);
  assert.equal(b.table.filter((r) => r.client_deal_id === "D-1").length, 1, "aucune copie créée au nom du membre");
});

test("marché / risques : la base reçoit le RÉSUMÉ (D7), le cache garde l'étude complète, sans renvoi perpétuel", async () => {
  const h = horloge(); const b = fauxSupabase(h.maintenant);
  const local = vide(); local.deals = [deal("D-1")];
  local.marcheRisquesByDeal["D-1"] = {
    scoreGlobal: 71, updatedAt: "2026-12-07T08:00:00.000Z",
    data: { scores: { global: 71 }, core: { dvf: { mediane: 4200, transactions: Array.from({ length: 4000 }, (_, i) => ({ i, prix: 100000 + i })) } }, debug: { brut: "x".repeat(10000) } },
  };
  const p = poste("P1", A, b, h, local);
  await p.synchro.demarrerSession(A);
  const enBase = b.table[0].marche_risques as { data: { core: { dvf: { transactions: unknown[]; mediane: number } }; debug?: unknown }; resume: unknown };
  assert.deepEqual(enBase.data.core.dvf.transactions, []);
  assert.equal(enBase.data.core.dvf.mediane, 4200);
  assert.equal(enBase.data.debug, undefined);
  assert.ok(enBase.resume);
  assert.equal((p.cache().marcheRisquesByDeal["D-1"]?.data as { core: { dvf: { transactions: unknown[] } } }).core.dvf.transactions.length, 4000);
  const n = b.base.appels.length;
  await p.synchro.rafraichir();
  await p.synchro.vider();
  assert.deepEqual(p.file(), {});
  assert.equal(b.base.appels.filter((x, i) => i >= n && x !== "select").length, 0, "aucun renvoi");
});

test("écriture faite sans observateur (avant le démarrage de la synchro) : rattrapée à la lecture suivante", async () => {
  const { b, p } = await deuxDealsSynchronises();
  const cle = `u:${A}:${CLE_SNAPSHOT}`;
  const s = JSON.parse(p.ls.get(cle)!) as MarchandSnapshotV1;
  s.sortieByDeal["D-2"] = { holdingMensuel: 77, scenarios: [] };
  p.ls.set(cle, JSON.stringify(s)); // pas de noterEcriture
  await p.synchro.rafraichir();
  await p.synchro.vider();
  assert.equal((b.table.find((r) => r.client_deal_id === "D-2")!.sortie as { holdingMensuel: number }).holdingMensuel, 77);
  assert.deepEqual(p.file(), {});
});
