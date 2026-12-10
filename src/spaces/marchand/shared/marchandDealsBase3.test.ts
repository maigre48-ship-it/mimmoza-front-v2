// src/spaces/marchand/shared/marchandDealsBase3.test.ts — DEALS-BASE-3 : pagination (> 1 000 lignes) et import de
// l'ancienne clé nue (D5), moteur seul, faux client Supabase (aucune requête réelle).
// Lancement : node --import ./scripts/crochets-tests.mjs --test src/spaces/marchand/shared/marchandDealsBase3.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import {
  creerSynchroDeals, lireParPages, TAILLE_PAGE_LECTURE,
  CLE_SNAPSHOT, CLE_FILE, CLE_IMPORT_NU, CLE_COPIE_NU, CLE_IMPORT_NU_NAVIGATEUR,
  type ClientDealsSync, type RequeteLecture, type StatutSynchro, type RepereImportNu,
} from "./marchandDealsSync";
import { fauxSupabase } from "./fauxSupabaseDeals.testutil";
import type { LigneDealLue } from "./marchandDealsBase";
import type { MarchandDeal, MarchandSnapshotV1 } from "./marchandSnapshot.store";

const A = "aaaaaaaa-0000-4000-8000-00000000000a";
const B = "bbbbbbbb-0000-4000-8000-00000000000b";
const PLAFOND_POSTGREST = 1000;

function horloge() {
  let t = Date.parse("2026-12-09T10:00:00.000Z");
  return { maintenant: () => new Date(t), avancer: (ms: number) => { t += ms; } };
}
const deal = (id: string, updatedAt = "2026-12-01T10:00:00.000Z"): MarchandDeal => ({
  id, title: `Deal ${id}`, status: "Nouveau", createdAt: "2026-12-01T09:00:00.000Z", updatedAt, city: "Lyon",
});
const vide = (): MarchandSnapshotV1 => ({
  version: 1, updatedAt: "2026-12-01T10:00:00.000Z", activeDealId: null, deals: [],
  rentabiliteByDeal: {}, executionByDeal: {}, sortieByDeal: {}, dueDiligenceByDeal: {}, marcheRisquesByDeal: {},
});
const idDeal = (i: number) => `D-${String(i).padStart(5, "0")}`;

/**
 * Faux PostgREST : enveloppe le faux client DEALS-BASE-2 et ajoute ce qu'il n'imitait pas — le PLAFOND de 1 000 lignes
 * par réponse (max-rows de Supabase), et order / range. `avecPagination = false` : client sans order / range, pour
 * montrer la troncature d'AVANT.
 */
function pagine(b: ReturnType<typeof fauxSupabase>, uid: string, avecPagination = true) {
  const brut = b.client(uid);
  const pages: Array<[number, number]> = [];
  let panneALaPage: number | null = null;
  const client = {
    from(t: string) {
      const f = brut.from(t);
      return {
        upsert: f.upsert.bind(f),
        update: f.update.bind(f),
        select(cols: string) {
          // l'id sert au tri : on le lit toujours, puis on le retire s'il n'était pas demandé
          const q0 = f.select(cols.split(",").includes("id") ? cols : cols + ",id");
          let q = q0;
          let tri = false;
          let plage: [number, number] | null = null;
          const constructeur: Record<string, unknown> = {
            eq(c: string, v: unknown) { q = q.eq(c, v); return constructeur; },
            then(ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) {
              return Promise.resolve(q).then((r: { data: LigneDealLue[] | null; error: unknown }) => {
                if (plage) pages.push(plage);
                if (plage && panneALaPage !== null && pages.length === panneALaPage)
                  return { data: null, error: { message: "TypeError: Failed to fetch" } };
                if (r.error || !r.data) return r;
                let lignes = r.data;
                if (tri) lignes = [...lignes].sort((x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
                if (plage) lignes = lignes.slice(plage[0], plage[1] + 1);
                lignes = lignes.slice(0, PLAFOND_POSTGREST); // PostgREST ne renvoie jamais plus de 1 000 lignes
                if (!cols.split(",").includes("id")) lignes = lignes.map(({ id: _id, ...reste }) => reste as LigneDealLue);
                return { data: lignes, error: null };
              }).then(ok, ko);
            },
          };
          if (avecPagination) {
            constructeur.order = (c: string) => { assert.equal(c, "id"); tri = true; return constructeur; };
            constructeur.range = (a: number, z: number) => { plage = [a, z]; return constructeur; };
          }
          return constructeur as unknown as RequeteLecture;
        },
      };
    },
  } as unknown as ClientDealsSync;
  return { client, pages, panneALaPage: (n: number | null) => { panneALaPage = n; } };
}

function poste(uid: string, client: ClientDealsSync, h: ReturnType<typeof horloge>, initial?: MarchandSnapshotV1, ls = new Map<string, string>()) {
  const stockage = { getItem: (k: string) => ls.get(k) ?? null, setItem: (k: string, v: string) => void ls.set(k, v), removeItem: (k: string) => void ls.delete(k) };
  const cleSnap = `u:${uid}:${CLE_SNAPSHOT}`;
  if (initial) ls.set(cleSnap, JSON.stringify(initial));
  let enLigne = true;
  const statuts: StatutSynchro[] = [];
  const deps = () => ({
    client, stockage,
    lireCache: () => (ls.get(cleSnap) ? (JSON.parse(ls.get(cleSnap)!) as MarchandSnapshotV1) : vide()),
    appliquerCache: (s: MarchandSnapshotV1) => void ls.set(cleSnap, JSON.stringify(s)),
    utilisateurCourant: () => uid,
    maintenant: h.maintenant,
    enLigne: () => enLigne,
    programmer: () => null,
    annulerProgramme: () => {},
    notifier: (s: StatutSynchro) => void statuts.push(s),
  });
  let s = creerSynchroDeals(deps());
  return {
    ls, statuts,
    get synchro() { return s; },
    cache: () => deps().lireCache(),
    hors: () => { enLigne = false; },
    en: () => { enLigne = true; },
    reconnecter: () => { s.arreter(); s = creerSynchroDeals(deps()); return s.demarrerSession(uid); },
  };
}

function grosSnapshot(n: number): MarchandSnapshotV1 {
  const s = vide();
  for (let i = 0; i < n; i++) s.deals.push(deal(idDeal(i)));
  s.sortieByDeal[idDeal(2400)] = { holdingMensuel: 777, scenarios: [] };
  return s;
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. Pagination
// ─────────────────────────────────────────────────────────────────────────────

test("lireParPages : 2 500 lignes lues par pages de 500 sous le plafond de 1 000, sans doublon ; page pleine finale → page vide de fin", async () => {
  const h = horloge(); const b = fauxSupabase(h.maintenant);
  const lignes = Array.from({ length: 2500 }, (_, i) => ({ user_id: A, client_deal_id: idDeal(i), deal: deal(idDeal(i)), rentabilite: null, execution: null, sortie: null, due_diligence: null, marche_risques: null, version_schema: 1, maj_client_le: null }));
  await b.client(A).from("marchand_deals").upsert(lignes, { onConflict: "user_id,client_deal_id", ignoreDuplicates: true });
  assert.equal(b.table.length, 2500);
  const p = pagine(b, A);
  const r = await lireParPages(() => p.client.from("marchand_deals").select("client_deal_id").eq("user_id", A));
  assert.equal(r.error, null);
  assert.equal(r.data.length, 2500);
  assert.equal(new Set(r.data.map((l) => l.client_deal_id)).size, 2500);
  assert.equal(TAILLE_PAGE_LECTURE, 500);
  assert.ok(TAILLE_PAGE_LECTURE <= PLAFOND_POSTGREST, "une page ne dépasse jamais le plafond de PostgREST");
  assert.equal(r.pages, 6);
  assert.deepEqual(p.pages, [[0, 499], [500, 999], [1000, 1499], [1500, 1999], [2000, 2499], [2500, 2999]]);
  // Pages de 1 000 (= le plafond) : 3 pages, 1 000 + 1 000 + 500.
  p.pages.length = 0;
  const r1000 = await lireParPages(() => p.client.from("marchand_deals").select("client_deal_id").eq("user_id", A), 1000);
  assert.equal(r1000.data.length, 2500);
  assert.deepEqual(p.pages, [[0, 999], [1000, 1999], [2000, 2999]]);
  // AVANT (client sans range) : la réponse s'arrête à 1 000 lignes.
  const sans = pagine(b, A, false);
  const tronque = await lireParPages(() => sans.client.from("marchand_deals").select("client_deal_id").eq("user_id", A));
  assert.equal(tronque.data.length, 1000, "sans pagination, PostgREST tronque à 1 000");
  // Exactement 2 000 lignes : la 3e page (vide) termine la lecture.
  b.table.splice(2000);
  p.pages.length = 0;
  const r2 = await lireParPages(() => p.client.from("marchand_deals").select("client_deal_id"), 1000);
  assert.equal(r2.data.length, 2000);
  assert.deepEqual(p.pages, [[0, 999], [1000, 1999], [2000, 2999]]);
  // Panne à la 2e page : erreur pour TOUTE la lecture, aucun résultat partiel.
  p.pages.length = 0; p.panneALaPage(2);
  const r3 = await lireParPages(() => p.client.from("marchand_deals").select("client_deal_id"));
  assert.ok(r3.error);
  assert.deepEqual(r3.data, []);
});

test("pagination : 2 500 deals simulés — reprise et lecture voient TOUTES les lignes (aucune réinsertion, suppression au-delà de la 1 000e vue)", async () => {
  const h = horloge(); const b = fauxSupabase(h.maintenant);
  const p = poste(A, pagine(b, A).client, h, grosSnapshot(2500));
  // 1. Première session : reprise de 2 500 deals (lots de 20), aucune erreur.
  const r1 = await p.synchro.demarrerSession(A);
  assert.deepEqual(r1.reprise?.erreurs, []);
  assert.equal(r1.reprise?.aInserer, 2500);
  assert.equal(b.table.length, 2500);
  assert.equal(r1.lecture?.lignes, 2500, "lecture complète, pas 1 000");
  assert.equal(r1.restant, 0);
  assert.deepEqual(JSON.parse(p.ls.get(`u:${A}:${CLE_FILE}`) ?? "{}"), {});
  // 2. Un autre poste supprime un deal situé APRÈS la 1 000e ligne et en crée un nouveau.
  const autre = b.table.find((r) => r.client_deal_id === idDeal(2400))!;
  autre.supprime_le = h.maintenant().toISOString(); autre.supprime_par = A; autre.revision += 1;
  await b.client(A).from("marchand_deals").upsert([{ user_id: A, client_deal_id: "D-99999", deal: deal("D-99999"), rentabilite: null, execution: null, sortie: { holdingMensuel: 5, scenarios: [] }, due_diligence: null, marche_risques: null, version_schema: 1, maj_client_le: null }], { onConflict: "user_id,client_deal_id", ignoreDuplicates: true });
  // 3. Rechargement : la reprise voit les 2 501 lignes (rien à insérer, la suppression est vue), la lecture aussi.
  const r2 = await p.reconnecter();
  assert.equal(r2.reprise?.aInserer, 0, "aucun deal au-delà de la 1 000e ligne pris pour absent");
  assert.equal(r2.reprise?.supprimesEnBase, 1);
  assert.equal(r2.lecture?.lignes, 2501);
  assert.equal(r2.lecture?.retires, 1);
  assert.equal(r2.lecture?.ajoutes, 1);
  const ids = new Set(p.cache().deals.map((d) => d.id));
  assert.equal(ids.size, 2500);
  assert.equal(ids.has(idDeal(2400)), false, "supprimé ailleurs : retiré (copie dans « retires »)");
  assert.equal(p.cache().sortieByDeal["D-99999"]?.holdingMensuel, 5);
  assert.equal(b.table.length, 2501, "aucun doublon");
  assert.equal(r2.restant, 0);
});

test("pagination : AVANT (client tronqué à 1 000, sans range) la reprise croyait les deals au-delà de la 1 000e ligne absents — c'est ce que corrige DEALS-BASE-3", async () => {
  // 1 100 deals suffisent à montrer la troncature (la file d'attente qui en résulte coûte cher à vider : voir le journal).
  const h = horloge(); const b = fauxSupabase(h.maintenant);
  const p = poste(A, pagine(b, A, false).client, h, grosSnapshot(1100));
  const r1 = await p.synchro.demarrerSession(A);
  assert.equal(r1.lecture?.lignes, 1000, "lecture tronquée à 1 000 lignes");
  const r2 = await p.reconnecter();
  assert.equal(r2.reprise?.aInserer, 100, "lecture tronquée : 100 deals pris pour absents (DO NOTHING évite le doublon)");
  assert.equal(b.table.length, 1100);
});

// ─────────────────────────────────────────────────────────────────────────────
// 1. D5 : ancienne clé nue
// ─────────────────────────────────────────────────────────────────────────────

function cleNue(deals: MarchandDeal[], extra?: (s: MarchandSnapshotV1) => void): string {
  const s = vide(); s.deals = deals; extra?.(s);
  return JSON.stringify(s);
}

test("D5 : proposition « Importer N deals » à la connexion, jamais d'import automatique ; « Plus tard » ; « Ne plus proposer »", async () => {
  const h = horloge(); const b = fauxSupabase(h.maintenant);
  const ls = new Map<string, string>();
  const nu = cleNue([deal("D-N1"), deal("D-N2"), deal("D-A1"), { id: "", title: "", status: "Nouveau" } as MarchandDeal]);
  ls.set(CLE_SNAPSHOT, nu);
  const local = vide(); local.deals = [deal("D-A1")];
  const p = poste(A, pagine(b, A).client, h, local, ls);
  await p.synchro.demarrerSession(A);
  // D-A1 est déjà chez A, la 4e entrée est invalide : 2 proposés.
  assert.deepEqual(p.synchro.propositionImportNu(), { n: 2 });
  assert.equal(p.synchro.statut().importNu, 2);
  assert.equal(ls.get(CLE_SNAPSHOT), nu, "clé nue intacte");
  assert.deepEqual(p.cache().deals.map((d) => d.id), ["D-A1"], "aucun import automatique");
  assert.deepEqual(b.table.map((r) => r.client_deal_id), ["D-A1"]);
  // « Plus tard » : masquée pour la session, revient à la connexion suivante.
  p.synchro.masquerImportNu();
  assert.equal(p.synchro.propositionImportNu(), null);
  assert.equal(p.synchro.statut().importNu, undefined);
  await p.reconnecter();
  assert.deepEqual(p.synchro.propositionImportNu(), { n: 2 });
  // « Ne plus proposer » : plus jamais pour CE contenu ; clé nue toujours intacte.
  p.synchro.refuserImportNu();
  assert.equal(p.synchro.propositionImportNu(), null);
  await p.reconnecter();
  assert.equal(p.synchro.propositionImportNu(), null);
  assert.equal(ls.get(CLE_SNAPSHOT), nu);
  // Contenu de la clé nue différent (nouveau deal écrit sans compte, interrupteur éteint entre-temps) → nouvelle proposition.
  ls.set(CLE_SNAPSHOT, cleNue([deal("D-N1"), deal("D-N2"), deal("D-N3")]));
  await p.reconnecter();
  assert.deepEqual(p.synchro.propositionImportNu(), { n: 3 });
});

test("D5 : import confirmé par la base → copie puis retrait de la clé nue ; un import fait ne se reproduit pas", async () => {
  const h = horloge(); const b = fauxSupabase(h.maintenant);
  const ls = new Map<string, string>();
  const nu = cleNue([deal("D-N1"), deal("D-N2")], (s) => {
    s.sortieByDeal["D-N1"] = { holdingMensuel: 640, scenarios: [{ prix: 210000 }] };
    s.rentabiliteByDeal["D-N2"] = { inputs: { travauxEstimes: 18000 } } as never;
  });
  ls.set(CLE_SNAPSHOT, nu);
  const p = poste(A, pagine(b, A).client, h, vide(), ls);
  await p.synchro.demarrerSession(A);
  const r = await p.synchro.importerNu();
  assert.deepEqual(r, { importes: 2, ignores: 0, confirme: true });
  // Cache et base : les 2 deals, avec leurs sections.
  assert.deepEqual(p.cache().deals.map((d) => d.id).sort(), ["D-N1", "D-N2"]);
  assert.equal(p.cache().sortieByDeal["D-N1"]?.holdingMensuel, 640);
  assert.equal((b.table.find((x) => x.client_deal_id === "D-N2")!.rentabilite as { inputs: { travauxEstimes: number } }).inputs.travauxEstimes, 18000);
  // Clé nue retirée APRÈS copie (texte brut identique) ; repères.
  assert.equal(ls.get(CLE_SNAPSHOT), undefined);
  assert.equal((JSON.parse(ls.get(`u:${A}:${CLE_COPIE_NU}`)!) as { snapshot: string }).snapshot, nu);
  assert.equal((JSON.parse(ls.get(`u:${A}:${CLE_IMPORT_NU}`)!) as RepereImportNu).etat, "fait");
  assert.equal(ls.get(CLE_IMPORT_NU_NAVIGATEUR), undefined);
  assert.equal(p.synchro.cleProtegee(CLE_COPIE_NU, A), true, "copie protégée de la purge");
  // Ne se reproduit pas : ni proposition, ni second import, ni doublon — même si la clé nue réapparaît à l'identique.
  await p.reconnecter();
  assert.equal(p.synchro.propositionImportNu(), null);
  ls.set(CLE_SNAPSHOT, nu);
  await p.reconnecter();
  assert.equal(p.synchro.propositionImportNu(), null);
  const r2 = await p.synchro.importerNu();
  assert.equal(r2.importes, 0);
  assert.equal(b.table.length, 2);
});

test("D5 : base indisponible → la clé nue n'est PAS retirée ; confirmation à la session suivante ; aucun double import", async () => {
  const h = horloge(); const b = fauxSupabase(h.maintenant);
  const ls = new Map<string, string>();
  const nu = cleNue([deal("D-N1"), deal("D-N2")]);
  ls.set(CLE_SNAPSHOT, nu);
  const p = poste(A, pagine(b, A).client, h, vide(), ls);
  await p.synchro.demarrerSession(A);
  // Hors ligne : refus clair, rien touché.
  p.hors();
  const r0 = await p.synchro.importerNu();
  assert.equal(r0.importes, 0);
  assert.ok(r0.erreur);
  assert.equal(ls.get(CLE_SNAPSHOT), nu);
  p.en();
  // Migration non appliquée (table absente) : deals ajoutés au cache, PAS confirmés → clé nue gardée.
  b.base.panne = "table_absente";
  const r1 = await p.synchro.importerNu();
  assert.equal(r1.importes, 2);
  assert.equal(r1.confirme, false);
  assert.ok(r1.erreur);
  assert.equal(ls.get(CLE_SNAPSHOT), nu, "clé nue gardée tant que la base n'a pas confirmé");
  assert.equal((JSON.parse(ls.get(`u:${A}:${CLE_IMPORT_NU}`)!) as RepereImportNu).etat, "en_cours");
  assert.equal(p.synchro.propositionImportNu(), null, "pas de seconde proposition pendant la confirmation");
  // Un autre compte de ce navigateur ne se voit pas proposer les mêmes deals.
  const q = poste(B, pagine(b, B).client, h, vide(), ls);
  b.base.panne = false;
  await q.synchro.demarrerSession(B);
  assert.equal(q.synchro.propositionImportNu(), null);
  q.synchro.arreter();
  // Session suivante de A, base revenue : les deals partent, la confirmation se fait, la clé nue est retirée.
  const r2 = await p.reconnecter();
  assert.equal(r2.restant, 0);
  assert.deepEqual(b.table.filter((x) => x.user_id === A).map((x) => x.client_deal_id).sort(), ["D-N1", "D-N2"]);
  assert.equal(ls.get(CLE_SNAPSHOT), undefined);
  assert.equal((JSON.parse(ls.get(`u:${A}:${CLE_IMPORT_NU}`)!) as RepereImportNu).etat, "fait");
  assert.equal(b.table.length, 2, "aucun doublon");
});

test("D5 : clé nue illisible ou vide → aucune proposition, rien touché", async () => {
  const h = horloge(); const b = fauxSupabase(h.maintenant);
  for (const contenu of ["{illisible", JSON.stringify(vide()), JSON.stringify({ deals: "pas une liste" })]) {
    const ls = new Map<string, string>([[CLE_SNAPSHOT, contenu]]);
    const p = poste(A, pagine(b, A).client, h, vide(), ls);
    await p.synchro.demarrerSession(A);
    assert.equal(p.synchro.propositionImportNu(), null);
    assert.equal(ls.get(CLE_SNAPSHOT), contenu);
    p.synchro.arreter();
  }
});
