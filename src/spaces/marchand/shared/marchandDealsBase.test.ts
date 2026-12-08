// src/spaces/marchand/shared/marchandDealsBase.test.ts — DEALS-BASE-1 (prototype, interrupteur éteint)
// Lancement : node --import ./scripts/crochets-tests.mjs --test src/spaces/marchand/shared/marchandDealsBase.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import {
  dealsEnBaseActif, snapshotVersLignes, lignesVersSnapshot, planReprise, envoyerReprise, TAILLE_LOT_REPRISE,
  resumerMarcheRisques, MARCHE_BUDGET_OCTETS,
  type LigneDealLue, type LigneDealAEcrire,
} from "./marchandDealsBase";
import type { MarchandSnapshotV1 } from "./marchandSnapshot.store";

const U = "11111111-1111-4111-8111-111111111111";
const deal = (id: string, updatedAt: string) => ({
  id, title: `Deal ${id}`, status: "Nouveau" as const, createdAt: "2026-12-01T10:00:00.000Z", updatedAt,
  zipCode: "75011", city: "Paris", codeCommune: "75111", codeCommuneAdresse: "1 rue X 75011 Paris", note: undefined,
});
const snap = (): MarchandSnapshotV1 => ({
  version: 1, updatedAt: "2026-12-08T00:00:00.000Z", activeDealId: "D-2",
  deals: [deal("D-1", "2026-12-02T00:00:00.000Z"), deal("D-2", "2026-12-05T00:00:00.000Z"), deal("D-3", "2026-12-06T00:00:00.000Z"), deal("D-4", "2026-12-07T00:00:00.000Z")],
  rentabiliteByDeal: { "D-1": { inputs: { travauxEstimes: 1000 }, taxRegime: "marchand", taxConfig: { vatMode: "none", vatRatePct: 20, vatRecoverablePct: 0, dmtoEnabled: true, dmtoRatePct: 5.8, dmtoFixed: 0, irRatePct: 0, socialRatePct: 0, isRatePct: 25 } } },
  executionByDeal: { "D-2": { planningMode: "auto", tasks: [{ a: 1 }] } },
  sortieByDeal: {}, dueDiligenceByDeal: {}, marcheRisquesByDeal: { "D-1": { scoreGlobal: 62 } },
});
const lue = (l: LigneDealAEcrire, extra: Partial<LigneDealLue> = {}): LigneDealLue => ({
  ...l, id: `uuid-${l.client_deal_id}`, organisation_id: null, revision: 1, maj_le: "2026-12-08T00:00:00Z", supprime_le: null, ...extra,
});

test("interrupteur éteint par défaut, allumé seulement par « 1 »", () => {
  assert.equal(dealsEnBaseActif({}), false);
  assert.equal(dealsEnBaseActif({ VITE_DEALS_EN_BASE: "true" }), false);
  assert.equal(dealsEnBaseActif({ VITE_DEALS_EN_BASE: "1" }), true);
  assert.equal(dealsEnBaseActif(), false); // hors Vite : import.meta.env absent
});

test("aller-retour snapshot → lignes → snapshot sans perte (codeCommune compris)", () => {
  const s = snap();
  const lignes = snapshotVersLignes(s, U);
  assert.equal(lignes.length, 4);
  assert.equal(lignes[0].client_deal_id, "D-1");
  assert.equal((lignes[0].deal as unknown as Record<string, unknown>).codeCommune, "75111");
  assert.equal(lignes[0].maj_client_le, "2026-12-02T00:00:00.000Z");
  assert.equal(lignes[2].rentabilite, null);
  assert.ok(!("note" in lignes[0].deal), "les undefined ne partent pas");
  const retour = lignesVersSnapshot(lignes.map((l) => lue(l)), "D-2");
  assert.deepEqual(retour.deals, JSON.parse(JSON.stringify(s.deals)));
  assert.deepEqual(retour.rentabiliteByDeal, s.rentabiliteByDeal);
  assert.deepEqual(retour.executionByDeal, s.executionByDeal);
  // D7 : la section marché / risques revient résumée (ici rien à retirer : seuls s'ajoutent les repères du résumé)
  assert.deepEqual(retour.marcheRisquesByDeal["D-1"], { scoreGlobal: 62, resume: { version: 1, retire: [] } });
  assert.equal(retour.activeDealId, "D-2");
});

test("lignesVersSnapshot écarte les supprimés et un activeDealId disparu", () => {
  const lignes = snapshotVersLignes(snap(), U).map((l) => lue(l, l.client_deal_id === "D-2" ? { supprime_le: "2026-12-08T01:00:00Z" } : {}));
  const s = lignesVersSnapshot(lignes, "D-2");
  assert.deepEqual(s.deals.map((d) => d.id), ["D-1", "D-3", "D-4"]);
  assert.equal(s.activeDealId, null);
  assert.equal(s.executionByDeal["D-2"], undefined);
});

test("plan de reprise : insère l'absent, ne ressuscite pas le supprimé, signale le plus récent ici", () => {
  const distants = [
    { client_deal_id: "D-2", maj_client_le: "2026-12-05T00:00:00.000Z", supprime_le: null },      // identique
    { client_deal_id: "D-3", maj_client_le: "2026-12-01T00:00:00.000Z", supprime_le: null },      // plus ancien en base
    { client_deal_id: "D-4", maj_client_le: "2026-12-07T00:00:00.000Z", supprime_le: "2026-12-08T00:00:00Z" },
  ];
  const p = planReprise(snap(), distants, U);
  assert.deepEqual(p.aInserer.map((l) => l.client_deal_id), ["D-1"]);
  assert.deepEqual(p.dejaEnBase, ["D-2"]);
  assert.deepEqual(p.plusRecentsIci, ["D-3"]);
  assert.deepEqual(p.supprimesEnBase, ["D-4"]);
  // rejouée après l'insertion : plus rien à insérer
  const p2 = planReprise(snap(), [...distants, { client_deal_id: "D-1", maj_client_le: "2026-12-02T00:00:00.000Z", supprime_le: null }], U);
  assert.equal(p2.aInserer.length, 0);
});

test("envoi par lots en ON CONFLICT DO NOTHING ; une erreur est rapportée, jamais avalée", async () => {
  const appels: { n: number; options: unknown }[] = [];
  let echec = false;
  const client = { from: (t: string) => { assert.equal(t, "marchand_deals"); return {
    upsert: async (l: LigneDealAEcrire[], options: unknown) => { appels.push({ n: l.length, options }); return { error: echec ? { message: "réseau" } : null }; },
  }; } };
  const base = snapshotVersLignes(snap(), U)[0];
  const lignes = Array.from({ length: TAILLE_LOT_REPRISE * 2 + 3 }, (_, i) => ({ ...base, client_deal_id: `D-${i}` }));
  const r = await envoyerReprise(client, lignes);
  assert.deepEqual(appels.map((a) => a.n), [20, 20, 3]);
  assert.deepEqual(appels[0].options, { onConflict: "user_id,client_deal_id", ignoreDuplicates: true });
  assert.deepEqual(r, { lotsEnvoyes: 3, lignesEnvoyees: 43, erreurs: [] });
  echec = true;
  const r2 = await envoyerReprise(client, lignes.slice(0, 5));
  assert.deepEqual(r2, { lotsEnvoyes: 1, lignesEnvoyees: 0, erreurs: ["réseau"] });
});

// ─── D7 : résumé des études marché / risques ─────────────────────────────────
const etudeBrute = () => ({
  scoreGlobal: 64,
  breakdown: { demande: 70, offre: 55, accessibilite: 80, environnement: 51 },
  updatedAt: "2026-12-08T09:00:00.000Z",
  data: {
    success: true, version: "v3",
    meta: { lat: 48.85, lon: 2.37, commune_insee: "75111", commune_nom: "Paris 11e", radius_km: 5, generated_at: "2026-12-08T09:00:00Z" },
    scores: { demande: 70, offre: 55, accessibilite: 80, environnement: 51, global: 64 },
    core: {
      dvf: { nb_transactions: 4200, prix_m2_median: 10350, prix_m2_moyen: 10800, prix_m2_min: 6000, prix_m2_max: 19000, evolution_prix_pct: -2.1,
             transactions: Array.from({ length: 4200 }, (_, i) => ({ id: i, prix: 300000 + i, surface: 30 + (i % 50), adresse: "x".repeat(40) })), coverage: "ok" },
      transport: { score: 90, stops: Array.from({ length: 300 }, (_, i) => ({ name: `Arrêt ${i}`, type: "bus", distance_m: i * 10 })), nearest_stop_m: 40, has_metro_train: true, has_tram: false, coverage: "ok" },
      bpe: { total_equipements: 900, score: 75, commerces: { count: 400, details: Array.from({ length: 400 }, (_, i) => ({ i })) }, nb_ecoles: 12, coverage: "ok" },
    },
    insights: [{ type: "positive", category: "prix", message: "Prix sous la médiane" }],
    dvf: { medianeM2: 10350 }, risques: { inondation: "Faible" },
    debug: { requete: "y".repeat(50000) },
    commentaire: "z".repeat(5000),
  },
});

test("D7 : le résumé garde ce que lisent pages et exports, retire le brut, et tient dans le budget", () => {
  const brut = etudeBrute();
  const r = resumerMarcheRisques(brut as never)!;
  const d = r.data as any;
  assert.equal(r.scoreGlobal, 64);
  assert.deepEqual(r.breakdown, brut.breakdown);
  assert.equal(r.updatedAt, "2026-12-08T09:00:00.000Z");
  assert.deepEqual(d.scores, brut.data.scores);
  assert.equal(d.meta.commune_insee, "75111");
  assert.equal(d.core.dvf.prix_m2_median, 10350);
  assert.equal(d.core.dvf.nb_transactions, 4200);
  assert.deepEqual(d.core.dvf.transactions, []);
  assert.equal(d.core.transport.stops.length, 10);
  assert.equal(d.core.transport.nearest_stop_m, 40);
  assert.equal(d.core.bpe.commerces.count, 400);
  assert.deepEqual(d.core.bpe.commerces.details, []);
  assert.equal(d.dvf.medianeM2, 10350);
  assert.equal(d.risques.inondation, "Faible");
  assert.equal(d.debug, undefined);
  assert.equal(d.commentaire.length, 2000);
  assert.ok(r.resume.retire.includes("data.debug"));
  assert.ok(r.resume.retire.includes("data.core.dvf.transactions (4200 → 0)"));
  assert.ok(r.resume.retire.includes("data.core.transport.stops (300 → 10)"));
  assert.equal(r.resume.reduitAuxScores, undefined);
  const avant = JSON.stringify(brut).length, apres = JSON.stringify(r).length;
  assert.ok(avant > 400_000 && apres < 8_000, `${avant} → ${apres} octets`);
  // rejouable : résumer un résumé ne change rien
  assert.deepEqual(resumerMarcheRisques(r), r);
  // la conversion snapshot → ligne applique le résumé
  const s = snap(); s.marcheRisquesByDeal["D-2"] = brut as never;
  const ligne = snapshotVersLignes(s, U).find((l) => l.client_deal_id === "D-2")!;
  assert.deepEqual(ligne.marche_risques, r);
  assert.equal(resumerMarcheRisques(null), null);
});

test("D7 : au-delà du budget malgré le résumé, seuls scores et meta restent (avec la date)", () => {
  const large = { scoreGlobal: 50, updatedAt: "2026-12-08T10:00:00.000Z",
    data: { scores: { global: 50 }, meta: { commune_insee: "69123" },
            blocs: Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`b${i}`, "w".repeat(1900)])) } };
  const r = resumerMarcheRisques(large as never)!;
  assert.equal(r.resume.reduitAuxScores, true);
  assert.deepEqual(r.data, { meta: { commune_insee: "69123" }, scores: { global: 50 } });
  assert.equal(r.updatedAt, "2026-12-08T10:00:00.000Z");
  assert.ok(JSON.stringify(r).length < MARCHE_BUDGET_OCTETS);
});
