// src/spaces/promoteur/bilan-promoteur/bilanBase2.test.ts
// BILAN-BASE-2 (10/12/2026) — (1) correctif ESLint de hydraterSaisiePrix (comportement identique, prouvé ici) ;
// (2) prix du foncier (clé à part `mimmoza.bilan.land_price_eur.<étude>`) copié en base dans `hypotheses`, derrière
// VITE_BILAN_ETUDES_EN_BASE (éteint par défaut). Faux client Supabase en mémoire (copie de etudesBilanBase.test.ts),
// aucun appel réseau, aucune base réelle.
// Lancement : node --import ./scripts/crochets-tests.mjs --test src/spaces/promoteur/bilan-promoteur/bilanBase2.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { type Assumptions } from '../../../../supabase/functions/_shared/finance/proForma.ts';
import { CAS_A, hypothesesProFormaTauxEgaux } from '../../../../supabase/functions/_shared/finance/bilan/__fixtures__/casEssai.ts';
import { baseDeclaree, confirmerBasePrix, choisirTvaLot, hydraterSaisiePrix, tvaDeclaree, type SaisiePrixEtude } from './basePrixEtude.ts';
import { cleFondsPropres } from './saisiesPageBilanUnique.ts';
import {
  CLE_HYPOTHESES_PRIX_FONCIER, COLONNES_ETUDE, TABLE_ETUDES_BILAN, cleHypotheses, clePrixFoncierEtude, cleRepere, cleSauvegarde,
  demarrerEtudesBilanSiActif, empreinteDistante, empreinteLocale, jsonStable, ligneDepuisLocal, lireEtudeLocale, prixFoncierDepuisTexte,
  separerPrixFoncier, type ClientEtudesBilan, type DependancesEtudesBilan, type LigneEtudeAEcrire, type LigneEtudeLue, type StockageEtudes,
} from './etudesBilanBase.ts';

const lire = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');
const U = '11111111-1111-4111-8111-111111111111';
const E1 = 'aaaaaaaa-0000-4000-8000-000000000001';
const E2 = 'aaaaaaaa-0000-4000-8000-000000000002';
const E3 = 'aaaaaaaa-0000-4000-8000-000000000003';

// Hypothèses d'Ascain (mêmes que bilanBascule3.test.ts : message réel du 02/12).
const assAscain = (): Assumptions => hypothesesProFormaTauxEgaux(CAS_A, 500_100, {
  salePriceEurM2Hab: 5500, notaryFeesPct: 7.5, worksCostEurM2Sdp: 2145, vrdPct: 6, extPct: 3, contingencyPct: 3, surveyorEur: 6000, geotechEur: 12000,
  moePct: 10, betPct: 3, spsCtOpcEur: 15000, insuranceDoPct: 2, miscEur: 8000, marketingPctCa: 5, financingRatePct: 4, financingFeesEur: 8000,
  taxeAmenagementEurM2Sdp: 80, targetMarginPct: 18,
});
/** Étude confirmée TTC, TVA 5,5 % (BILAN-BASCULE-3) : les champs de base_prix doivent survivre au voyage. */
const assConfirmee = () => choisirTvaLot(confirmerBasePrix(assAscain(), 'TTC', '2026-12-10'), 5.5);

// ── Faux navigateur (localStorage vu par clés de base) avec journal des opérations ─────────────────────────────
class FauxStockage implements StockageEtudes {
  m = new Map<string, string>();
  journal: string[] = [];
  constructor(init: Record<string, string> = {}) { for (const [k, v] of Object.entries(init)) this.m.set(k, v); }
  getItem(c: string) { return this.m.has(c) ? this.m.get(c)! : null; }
  setItem(c: string, v: string) { this.journal.push(`set ${c}=${v}`); this.m.set(c, v); }
  removeItem(c: string) { this.journal.push(`remove ${c}`); this.m.delete(c); }
  cles() { return [...this.m.keys()]; }
  instantane() { return JSON.stringify([...this.m.entries()].sort()); }
}

// ── Faux client Supabase ─────────────────────────────────────────────────────
type Filtre = [string, unknown];
class FauxSupabase {
  lignes: (LigneEtudeLue & { cree_le: string })[] = [];
  appels: string[] = [];
  panne: string | null = null;
  n = 0;
  suivant() { return ++this.n; }
  uid: string;
  constructor(uid: string) { this.uid = uid; }
  /** RLS : using (user_id = auth.uid()). */
  visibles(filtres: Filtre[]) {
    return this.lignes.filter((l) => l.user_id === this.uid && filtres.every(([c, v]) => (l as unknown as Record<string, unknown>)[c] === v));
  }
  copie<T>(x: T): T { return JSON.parse(JSON.stringify(x)) as T; }
  from(table: string) { return tableFaux(this, table); }
  /** Écriture « depuis un autre appareil » (même compte), comme le ferait le déclencheur. */
  modifierAilleurs(etude: string, hypotheses: Record<string, unknown>) {
    const l = this.lignes.find((x) => x.client_etude_id === etude)!;
    l.hypotheses = JSON.parse(JSON.stringify(hypotheses)); l.revision += 1; l.maj_le = `t${this.suivant()}`;
  }
}

function tableFaux(moi: FauxSupabase, table: string) {
  assert.equal(table, TABLE_ETUDES_BILAN);
  return {
    select(colonnes: string) {
      const filtres: Filtre[] = [];
      const q = {
        eq(c: string, v: unknown) { filtres.push([c, v]); return q; },
        then<R1, R2>(ok?: ((v: unknown) => R1) | null, ko?: ((e: unknown) => R2) | null) {
          moi.appels.push(`select ${colonnes} ${JSON.stringify(filtres)}`);
          const r = moi.panne ? { data: null, error: { message: moi.panne } } : { data: moi.copie(moi.visibles(filtres)), error: null };
          return Promise.resolve(r).then(ok, ko);
        },
      };
      return q;
    },
    upsert(lignes: LigneEtudeAEcrire[], options: { onConflict: string; ignoreDuplicates: boolean }) {
      return {
        async select(colonnes: string) {
          moi.appels.push(`upsert ${lignes.map((l) => l.client_etude_id).join(',')} ${JSON.stringify(options)}`);
          assert.equal(colonnes, COLONNES_ETUDE);
          assert.deepEqual(options, { onConflict: 'user_id,client_etude_id', ignoreDuplicates: true }, 'jamais de remplacement');
          if (moi.panne) return { data: null, error: { message: moi.panne } };
          const inserees = [];
          for (const l of lignes) {
            if (l.user_id !== moi.uid) return { data: null, error: { message: 'new row violates row-level security policy' } };
            if (moi.lignes.some((x) => x.user_id === l.user_id && x.client_etude_id === l.client_etude_id)) continue; // DO NOTHING
            const k = moi.suivant();
            const nouvelle = { ...moi.copie(l), id: `id-${k}`, revision: 1, maj_le: `t${k}`, cree_le: `t${k}` };
            moi.lignes.push(nouvelle);
            inserees.push(moi.copie(nouvelle));
          }
          return { data: inserees, error: null };
        },
      };
    },
    update(patch: Record<string, unknown>) {
      const filtres: Filtre[] = [];
      const q = {
        eq(c: string, v: unknown) { filtres.push([c, v]); return q; },
        async select(colonnes: string) {
          moi.appels.push(`update ${JSON.stringify(filtres)}`);
          assert.equal(colonnes, COLONNES_ETUDE);
          assert.ok(!('user_id' in patch) && !('client_etude_id' in patch), 'champs immuables jamais envoyés');
          if (moi.panne) return { data: null, error: { message: moi.panne } };
          const cibles = moi.visibles(filtres);
          for (const l of cibles) { Object.assign(l, moi.copie(patch)); l.revision += 1; l.maj_le = `t${moi.suivant()}`; } // déclencheur
          return { data: moi.copie(cibles), error: null };
        },
      };
      return q;
    },
  };
}

const deps = (client: FauxSupabase, stockage: FauxStockage, userId = U): DependancesEtudesBilan =>
  ({ client: client as unknown as ClientEtudesBilan, stockage, userId, maintenant: () => '2026-12-09T12:00:00.000Z' });
const synchroDe = (client: FauxSupabase, stockage: FauxStockage, userId = U) => demarrerEtudesBilanSiActif(deps(client, stockage, userId), { VITE_BILAN_ETUDES_EN_BASE: '1' })!;

// ════════════════════════════════════════════════════════════════════════════
// 1. Correctif ESLint de hydraterSaisiePrix : comportement identique au caractère près
// ════════════════════════════════════════════════════════════════════════════

/** Copie conforme de la version BILAN-BASCULE-3 (déstructuration), gardée ici comme référence. */
function hydraterSaisiePrixAvant<A extends object>(merged: A, saved: object | null): A & SaisiePrixEtude {
  const { base_prix: _b, base_prix_a_confirmer: _c, base_prix_confirmee_le: _d, tva_lots: _t, ...reste } = merged as A & SaisiePrixEtude;
  void [_b, _c, _d, _t];
  const sortie: Record<string, unknown> = { ...reste };
  const s = saved ? (saved as SaisiePrixEtude) : null;
  const base = s ? baseDeclaree(s) : null;
  if (!s) sortie.base_prix = 'TTC';
  else if (base === null) { sortie.base_prix = 'HT'; sortie.base_prix_a_confirmer = true; }
  else {
    sortie.base_prix = base;
    if (s.base_prix_a_confirmer === true) sortie.base_prix_a_confirmer = true;
    if (typeof s.base_prix_confirmee_le === 'string') sortie.base_prix_confirmee_le = s.base_prix_confirmee_le;
  }
  const tva = s ? tvaDeclaree(s) : null;
  if (tva !== null) sortie.tva_lots = { logements: tva };
  return sortie as A & SaisiePrixEtude;
}

test('hydraterSaisiePrix : même sortie qu’avant le correctif (JSON et ordre des clés), entrée jamais modifiée', () => {
  const asc = assAscain();
  const conf = assConfirmee();
  const avecCles = { ...asc, base_prix: 'HT', base_prix_a_confirmer: true, base_prix_confirmee_le: '2026-01-01', tva_lots: { logements: 10 } };
  const saveds: (object | null)[] = [
    null, {}, { salePriceEurM2Hab: 5500 }, { base_prix: 'HT' }, { base_prix: 'TTC' }, { base_prix: 'ttc' }, { base_prix: 42 },
    { base_prix: 'HT', base_prix_a_confirmer: true }, { base_prix: 'TTC', base_prix_confirmee_le: '2026-12-10' },
    { base_prix: 'TTC', base_prix_a_confirmer: false, base_prix_confirmee_le: 20261210 }, { tva_lots: { logements: 5.5 } },
    { base_prix: 'TTC', tva_lots: { logements: 7 } }, { base_prix: 'HT', tva_lots: { logements: 10, commerces: 20 } }, conf,
  ];
  let n = 0;
  for (const merged of [asc, conf, avecCles, {}, { base_prix: 'TTC' }]) {
    for (const saved of saveds) {
      const copie = JSON.stringify(merged);
      const avant = hydraterSaisiePrixAvant(merged, saved);
      const apres = hydraterSaisiePrix(merged, saved);
      assert.equal(JSON.stringify(apres), JSON.stringify(avant));
      assert.deepEqual(Object.keys(apres), Object.keys(avant));
      assert.notEqual(apres, merged, 'nouvel objet');
      assert.equal(JSON.stringify(merged), copie, 'entrée intacte');
      n++;
    }
  }
  assert.equal(n, 70);
  // Le correctif : plus de déstructuration à variables inutilisées, copie puis suppression des 4 clés.
  const src = lire('./basePrixEtude.ts');
  assert.doesNotMatch(src, /_b, base_prix_a_confirmer: _c/);
  assert.match(src, /const CLES_SAISIE_PRIX = \['base_prix', 'base_prix_a_confirmer', 'base_prix_confirmee_le', 'tva_lots'\] as const;/);
  assert.match(src, /for \(const cle of CLES_SAISIE_PRIX\) delete sortie\[cle\];/);
});

// ════════════════════════════════════════════════════════════════════════════
// 2. Prix du foncier en base (clé à part du navigateur)
// ════════════════════════════════════════════════════════════════════════════

/** Étude dont le foncier des hypothèses est vide (NaN → null en JSON) : la page relit alors la clé à part. */
const assSansFoncier = (): Assumptions => ({ ...assAscain(), landPriceEur: NaN });

/** Ce que fait la page pour le foncier (mêmes règles que l'hydratation de BilanPromoteurPage.tsx). */
function foncierCommeLaPage(stockage: FauxStockage, etude: string): number {
  const raw = stockage.getItem(cleHypotheses(etude));
  const lirePrix = () => { const r = stockage.getItem(clePrixFoncierEtude(etude)); const p = r ? Number(r) : NaN; return Number.isFinite(p) && p > 0 ? p : NaN; };
  if (!raw) return lirePrix();
  const merged = { ...assAscain(), ...(JSON.parse(raw) as Partial<Assumptions>) } as Assumptions;
  if (merged.landPriceEur === null || merged.landPriceEur === undefined) return lirePrix();
  return Number.isFinite(merged.landPriceEur) ? merged.landPriceEur : NaN;
}
/** Ce que fait la page à chaque saisie (persistance : hypothèses, puis clé à part si le foncier est > 0). */
function persisterCommeLaPage(stockage: FauxStockage, etude: string, ass: Assumptions) {
  stockage.setItem(cleHypotheses(etude), JSON.stringify(ass));
  if (Number.isFinite(ass.landPriceEur) && ass.landPriceEur > 0) stockage.setItem(clePrixFoncierEtude(etude), String(ass.landPriceEur));
}

test('foncier : la clé est la même chaîne que la page et que la Synthèse', () => {
  assert.equal(clePrixFoncierEtude(E1), `mimmoza.bilan.land_price_eur.${E1}`);
  assert.match(lire('./BilanPromoteurPage.tsx'), /function bilanLandPriceKey\(id: string\) {3}\{ return `mimmoza\.bilan\.land_price_eur\.\$\{id\}`; \}/);
  assert.equal(CLE_HYPOTHESES_PRIX_FONCIER, 'prix_foncier_eur_navigateur');
  for (const [t, v] of [[null, null], [undefined, null], ['', null], ['abc', null], ['0', null], ['-5', null], ['NaN', null], ['500100', 500_100], ['450000.5', 450_000.5]] as const) {
    assert.equal(prixFoncierDepuisTexte(t), v, String(t));
  }
});

test('foncier, interrupteur éteint : séance de page avec et sans la couche identique au caractère près, 0 requête', () => {
  const init = { [cleHypotheses(E1)]: JSON.stringify(assSansFoncier()), [cleFondsPropres(E1)]: '150000', [clePrixFoncierEtude(E1)]: '500100' };
  const seance = (avecCouche: boolean) => {
    const stockage = new FauxStockage(init);
    const client = new FauxSupabase(U);
    if (avecCouche) {
      assert.equal(demarrerEtudesBilanSiActif(deps(client, stockage)), null, 'env de Node : éteint');
      assert.equal(demarrerEtudesBilanSiActif(deps(client, stockage), {}), null);
      assert.equal(demarrerEtudesBilanSiActif(deps(client, stockage), { VITE_BILAN_ETUDES_EN_BASE: 'true' }), null);
    }
    const foncierLu = foncierCommeLaPage(stockage, E1);
    let ass = { ...hydraterSaisiePrix({ ...assAscain(), ...JSON.parse(stockage.getItem(cleHypotheses(E1))!) } as Assumptions, JSON.parse(stockage.getItem(cleHypotheses(E1))!)), landPriceEur: foncierLu };
    persisterCommeLaPage(stockage, E1, ass);
    ass = { ...ass, landPriceEur: 480_000 };
    persisterCommeLaPage(stockage, E1, ass);
    return { journal: stockage.journal.join('\n'), etat: stockage.instantane(), appels: client.appels.length, foncierLu, ass: JSON.stringify(ass) };
  };
  const sans = seance(false);
  const avec = seance(true);
  assert.equal(avec.journal, sans.journal);
  assert.equal(avec.etat, sans.etat);
  assert.equal(avec.ass, sans.ass);
  assert.equal(avec.foncierLu, 500_100);
  assert.equal(avec.appels, 0);
  assert.ok(!avec.etat.includes('etudes_base'), 'aucun repère, aucune sauvegarde');
  assert.equal(new FauxStockage(init).getItem(clePrixFoncierEtude(E1)), '500100');
});

test('foncier absent ou illisible : ligne et empreintes de BILAN-BASE-1 à l’identique (au caractère près)', () => {
  const raw = JSON.stringify(assConfirmee());
  const quand = '2026-12-10T08:00:00.000Z';
  const avantBase2 = JSON.stringify({ user_id: U, client_etude_id: E1, hypotheses: JSON.parse(raw), fonds_propres_eur: 150_000, version_schema: 1, maj_client_le: quand });
  for (const prixFoncier of [undefined, null, '', 'abc', '0', '-1']) {
    const l = { hypotheses: raw, fondsPropres: '150000', ...(prixFoncier === undefined ? {} : { prixFoncier }) };
    assert.equal(JSON.stringify(ligneDepuisLocal(E1, l, U, quand)), avantBase2, String(prixFoncier));
    assert.equal(empreinteLocale(l), jsonStable({ h: JSON.parse(raw), fp: 150_000 }));
  }
  assert.equal(empreinteDistante({ hypotheses: JSON.parse(raw), fonds_propres_eur: 150_000 }), jsonStable({ h: JSON.parse(raw), fp: 150_000 }));
  // Sans clé dédiée, l'objet n'est même pas recopié.
  const h = JSON.parse(raw) as Record<string, unknown>;
  assert.equal(separerPrixFoncier(h).hypotheses, h);
  // Lecture du navigateur sans clé à part : même objet qu'avant (pas de champ prixFoncier).
  assert.deepEqual(lireEtudeLocale(new FauxStockage({ [cleHypotheses(E1)]: raw }), E1), { hypotheses: raw, fondsPropres: null });
});

test('foncier, envoi initial (reprise) : clé dédiée dans hypotheses, reste identique, navigateur intact', async () => {
  const client = new FauxSupabase(U);
  const ici = new FauxStockage({
    [cleHypotheses(E1)]: JSON.stringify(assSansFoncier()), [clePrixFoncierEtude(E1)]: '500100',
    [cleHypotheses(E2)]: JSON.stringify(assConfirmee()), [clePrixFoncierEtude(E2)]: 'illisible',
    [clePrixFoncierEtude(E3)]: '300000', // prix sans hypothèses : rien n'est proposé ni inventé
  });
  const avant = new Map(ici.m);
  const s = synchroDe(client, ici);
  assert.deepEqual(await s.propositionReprise(), [E1, E2]);
  assert.deepEqual(await s.envoyerReprise([E1, E2, E3]), { envoyees: [E1, E2], dejaEnBase: [], illisibles: [E3], erreurs: [] });
  const l1 = client.lignes.find((l) => l.client_etude_id === E1)!;
  assert.equal(l1.hypotheses[CLE_HYPOTHESES_PRIX_FONCIER], 500_100);
  assert.deepEqual(separerPrixFoncier(l1.hypotheses).hypotheses, JSON.parse(ici.getItem(cleHypotheses(E1))!));
  assert.equal(l1.hypotheses.landPriceEur, null, 'le foncier des hypothèses reste tel quel');
  const l2 = client.lignes.find((l) => l.client_etude_id === E2)!;
  assert.ok(!(CLE_HYPOTHESES_PRIX_FONCIER in l2.hypotheses), 'valeur illisible non envoyée');
  assert.deepEqual(l2.hypotheses, JSON.parse(ici.getItem(cleHypotheses(E2))!));
  for (const [k, v] of avant) assert.equal(ici.m.get(k), v, `navigateur intact : ${k}`);
  assert.ok(ici.journal.every((j) => j.startsWith(`set ${cleRepere('')}`)), 'seuls des repères sont ajoutés');
  // Rechargement : empreintes égales des deux côtés (pas de faux conflit).
  assert.deepEqual(await s.charger(E1, lireEtudeLocale(ici, E1)), { etat: { statut: 'synchro', revision: 1 }, appliquee: false });
});

test('foncier, lecture : base recopiée dans un autre navigateur — hypothèses sans la clé dédiée, clé à part reposée, la page relit 500 100', async () => {
  const client = new FauxSupabase(U);
  const ailleurs = new FauxStockage({ [cleHypotheses(E1)]: JSON.stringify(assSansFoncier()), [clePrixFoncierEtude(E1)]: '500100' });
  await synchroDe(client, ailleurs).envoyerReprise([E1]);
  const ici = new FauxStockage();
  assert.ok(Number.isNaN(foncierCommeLaPage(ici, E1)), 'avant : aucun foncier dans ce navigateur');
  const r = await synchroDe(client, ici).charger(E1, lireEtudeLocale(ici, E1));
  assert.deepEqual(r, { etat: { statut: 'synchro', revision: 1 }, appliquee: true });
  assert.equal(ici.getItem(cleHypotheses(E1)), ailleurs.getItem(cleHypotheses(E1)), 'hypothèses au caractère près');
  assert.ok(!ici.getItem(cleHypotheses(E1))!.includes(CLE_HYPOTHESES_PRIX_FONCIER));
  assert.equal(ici.getItem(clePrixFoncierEtude(E1)), '500100');
  assert.equal(foncierCommeLaPage(ici, E1), 500_100);
  assert.equal(ici.getItem(cleSauvegarde(E1)), null, 'rien à sauvegarder (navigateur vide)');
});

test('foncier, écriture : nouvelle valeur envoyée (révision + 1) ; même valeur → aucune requête', async () => {
  const client = new FauxSupabase(U);
  const ici = new FauxStockage({ [cleHypotheses(E1)]: JSON.stringify(assSansFoncier()), [clePrixFoncierEtude(E1)]: '500100' });
  const s = synchroDe(client, ici);
  assert.deepEqual((await s.charger(E1, lireEtudeLocale(ici, E1))).etat, { statut: 'locale' }, 'seulement ici : reprise proposée');
  await s.envoyerReprise([E1]);
  let etat = (await s.charger(E1, lireEtudeLocale(ici, E1))).etat;
  assert.deepEqual(etat, { statut: 'synchro', revision: 1 });
  const appels = client.appels.length;
  assert.equal(await s.envoyer(E1, etat), etat, 'rien de changé : pas d’envoi');
  assert.equal(client.appels.length, appels);
  persisterCommeLaPage(ici, E1, { ...assAscain(), landPriceEur: 480_000 });
  etat = await s.envoyer(E1, etat);
  assert.deepEqual(etat, { statut: 'synchro', revision: 2 });
  assert.equal(client.lignes[0].hypotheses[CLE_HYPOTHESES_PRIX_FONCIER], 480_000);
  assert.equal(client.lignes[0].hypotheses.landPriceEur, 480_000);
});

test('foncier, ligne BILAN-BASE-1 (sans clé dédiée) et navigateur inchangé depuis : envoyé au chargement, sans conflit', async () => {
  const client = new FauxSupabase(U);
  const raw = JSON.stringify(assSansFoncier());
  const ici = new FauxStockage({ [cleHypotheses(E1)]: raw });
  const s = synchroDe(client, ici);
  await s.envoyerReprise([E1]); // comme BILAN-BASE-1 : pas de clé à part, repère sans « pf »
  assert.equal(JSON.parse(ici.getItem(cleRepere(E1))!).empreinte, empreinteLocale({ hypotheses: raw, fondsPropres: null }));
  ici.setItem(clePrixFoncierEtude(E1), '500100'); // la clé à part existait déjà dans ce navigateur
  const r = await s.charger(E1, lireEtudeLocale(ici, E1));
  assert.deepEqual(r, { etat: { statut: 'synchro', revision: 2 }, appliquee: false });
  assert.equal(client.lignes[0].hypotheses[CLE_HYPOTHESES_PRIX_FONCIER], 500_100);
  assert.equal(ici.getItem(cleHypotheses(E1)), raw, 'navigateur intact');
});

test('foncier, deux appareils : conflit sur le seul prix du foncier — rien d’écrasé, puis chacun des deux choix', async () => {
  const prep = async () => {
    const client = new FauxSupabase(U);
    const a = new FauxStockage({ [cleHypotheses(E1)]: JSON.stringify(assSansFoncier()), [clePrixFoncierEtude(E1)]: '500100' });
    const b = new FauxStockage();
    const sa = synchroDe(client, a);
    const sb = synchroDe(client, b);
    await sa.envoyerReprise([E1]);
    await sb.charger(E1, lireEtudeLocale(b, E1));                   // B reçoit la révision 1 (500 100)
    const ea = (await sa.charger(E1, lireEtudeLocale(a, E1))).etat;
    persisterCommeLaPage(a, E1, { ...assSansFoncier(), landPriceEur: 470_000 });
    a.setItem(cleHypotheses(E1), JSON.stringify(assSansFoncier())); // A ne change QUE la clé à part
    assert.deepEqual(await sa.envoyer(E1, ea), { statut: 'synchro', revision: 2 });
    b.setItem(clePrixFoncierEtude(E1), '520000');                  // B, hors ligne, autre prix
    const c = await sb.charger(E1, lireEtudeLocale(b, E1));
    return { client, a, b, sb, c };
  };
  const { client, b, sb, c } = await prep();
  assert.equal(c.etat.statut, 'conflit');
  assert.equal(b.getItem(clePrixFoncierEtude(E1)), '520000', 'rien d’écrasé');
  assert.equal(client.lignes[0].hypotheses[CLE_HYPOTHESES_PRIX_FONCIER], 470_000);
  // « Garder la version en base » : B reprend 470 000, son 520 000 reste dans la sauvegarde.
  if (c.etat.statut !== 'conflit') return;
  const g = await sb.garderBase(E1, c.etat.distante);
  assert.deepEqual(g, { etat: { statut: 'synchro', revision: 2 }, appliquee: true });
  assert.equal(b.getItem(clePrixFoncierEtude(E1)), '470000');
  assert.equal(JSON.parse(b.getItem(cleSauvegarde(E1))!).prix_foncier, '520000');
  assert.ok(!b.getItem(cleHypotheses(E1))!.includes(CLE_HYPOTHESES_PRIX_FONCIER));
  // « Garder celle de ce navigateur » : 520 000 part en base sur la révision lue.
  const p2 = await prep();
  if (p2.c.etat.statut !== 'conflit') return assert.fail('conflit attendu');
  assert.deepEqual(await p2.sb.garderNavigateur(E1, p2.c.etat.distante), { statut: 'synchro', revision: 3 });
  assert.equal(p2.client.lignes[0].hypotheses[CLE_HYPOTHESES_PRIX_FONCIER], 520_000);
});

test('foncier : la base sans prix fait foi (clé à part retirée, gardée dans la sauvegarde), comme les fonds propres', async () => {
  const client = new FauxSupabase(U);
  const a = new FauxStockage({ [cleHypotheses(E1)]: JSON.stringify(assSansFoncier()), [clePrixFoncierEtude(E1)]: '500100' });
  const s = synchroDe(client, a);
  await s.envoyerReprise([E1]);
  // Ailleurs, l'étude est réécrite sans prix du foncier (ex. appareil resté en BILAN-BASE-1).
  client.modifierAilleurs(E1, separerPrixFoncier(client.lignes[0].hypotheses).hypotheses!);
  const r = await s.charger(E1, lireEtudeLocale(a, E1));
  assert.deepEqual(r, { etat: { statut: 'synchro', revision: 2 }, appliquee: true });
  assert.equal(a.getItem(clePrixFoncierEtude(E1)), null);
  assert.equal(JSON.parse(a.getItem(cleSauvegarde(E1))!).prix_foncier, '500100');
});

test('foncier : clé dédiée illisible en base ignorée, jamais recopiée ; crochet et migration', async () => {
  assert.deepEqual(separerPrixFoncier({ a: 1, [CLE_HYPOTHESES_PRIX_FONCIER]: 'x' }), { hypotheses: { a: 1 }, prixFoncier: null });
  assert.deepEqual(separerPrixFoncier({ a: 1, [CLE_HYPOTHESES_PRIX_FONCIER]: -3 }), { hypotheses: { a: 1 }, prixFoncier: null });
  assert.deepEqual(separerPrixFoncier({ a: 1, [CLE_HYPOTHESES_PRIX_FONCIER]: '450000' }), { hypotheses: { a: 1 }, prixFoncier: 450_000 });
  assert.deepEqual(separerPrixFoncier(null), { hypotheses: null, prixFoncier: null });
  // Crochet : la clé à part est protégée de la purge seulement quand l'interrupteur est allumé (effet derrière `if (!synchro)`).
  const crochet = lire('./useEtudeBilanEnBase.ts');
  assert.match(crochet, /cle\.startsWith\(PREFIXE_PRIX_FONCIER\)/);
  // Pas de nouvelle migration : la colonne jsonb `hypotheses` suffit.
  const dossier = fileURLToPath(new URL('../../../../supabase/migrations_a_decider/', import.meta.url));
  assert.deepEqual(readdirSync(dossier).filter((f) => /bilanbase2/i.test(f)), []);
  assert.equal(COLONNES_ETUDE, 'id,user_id,client_etude_id,hypotheses,fonds_propres_eur,version_schema,revision,maj_le,maj_client_le');
  assert.equal(TABLE_ETUDES_BILAN, 'promoteur_bilan_etudes');
});
