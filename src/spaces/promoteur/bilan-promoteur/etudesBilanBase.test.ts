// src/spaces/promoteur/bilan-promoteur/etudesBilanBase.test.ts
// BILAN-BASE-1 (09/12/2026) — études du bilan en base, derrière VITE_BILAN_ETUDES_EN_BASE (éteint par défaut).
// Faux client Supabase en mémoire (déclencheur « revision + 1 », RLS par user_id, unicité (user_id, client_etude_id),
// ON CONFLICT DO NOTHING). Aucun appel réseau, aucune base réelle.
// Lancement : node --import ./scripts/crochets-tests.mjs --test src/spaces/promoteur/bilan-promoteur/etudesBilanBase.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { computeProForma, type Assumptions } from '../../../../supabase/functions/_shared/finance/proForma.ts';
import { CAS_A, hypothesesProFormaTauxEgaux } from '../../../../supabase/functions/_shared/finance/bilan/__fixtures__/casEssai.ts';
import { baseAConfirmer, basePrixEtude, confirmerBasePrix, choisirTvaLot, hydraterSaisiePrix, tvaLotEtude } from './basePrixEtude.ts';
import { cleFondsPropres, hypothesesPrixHt, lireFondsPropresStockes } from './saisiesPageBilanUnique.ts';
import {
  COLONNES_ETUDE, TABLE_ETUDES_BILAN, cleHypotheses, cleRepere, cleSauvegarde, demarrerEtudesBilanSiActif,
  empreinteDistante, empreinteLocale, etudesBilanEnBaseActif, jsonStable, lireEtudeLocale,
  type ClientEtudesBilan, type DependancesEtudesBilan, type LigneEtudeAEcrire, type LigneEtudeLue, type StockageEtudes,
} from './etudesBilanBase.ts';

const lire = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');
const U = '11111111-1111-4111-8111-111111111111';
const AUTRE = '22222222-2222-4222-8222-222222222222';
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

/** Ce que fait la page : relire le navigateur (même code que l'hydratation de BilanPromoteurPage.tsx, mode « parallele »). */
function hydraterCommeLaPage(stockage: FauxStockage, etude: string): Assumptions {
  const raw = stockage.getItem(cleHypotheses(etude));
  if (!raw) return hydraterSaisiePrix(assAscain(), null);
  const saved = JSON.parse(raw) as Partial<Assumptions>;
  return hydraterSaisiePrix({ ...assAscain(), ...saved } as Assumptions, saved);
}
/** Ce que fait la page : persistance du navigateur (ligne inchangée de BilanPromoteurPage.tsx). */
const persisterCommeLaPage = (stockage: FauxStockage, etude: string, ass: Assumptions) => stockage.setItem(cleHypotheses(etude), JSON.stringify(ass));

// ── 1. Interrupteur ──────────────────────────────────────────────────────────

test('interrupteur éteint par défaut, allumé seulement par « 1 »', () => {
  assert.equal(etudesBilanEnBaseActif({}), false);
  assert.equal(etudesBilanEnBaseActif({ VITE_BILAN_ETUDES_EN_BASE: 'true' }), false);
  assert.equal(etudesBilanEnBaseActif({ VITE_BILAN_ETUDES_EN_BASE: '0' }), false);
  assert.equal(etudesBilanEnBaseActif({ VITE_BILAN_ETUDES_EN_BASE: '1' }), true);
  assert.equal(etudesBilanEnBaseActif(), false, 'hors Vite : import.meta.env absent');
});

// ── 2. Éteint : identique au caractère près ──────────────────────────────────

test('éteint : même navigateur au caractère près, aucune requête (séance de page simulée avec et sans la couche)', () => {
  const init = { [cleHypotheses(E1)]: JSON.stringify(assAscain()), [cleFondsPropres(E1)]: '150000' };
  const seance = (avecCouche: boolean) => {
    const stockage = new FauxStockage(init);
    const client = new FauxSupabase(U);
    const synchro = avecCouche ? demarrerEtudesBilanSiActif(deps(client, stockage)) : null; // env de Node : éteint
    const synchroEnvVide = avecCouche ? demarrerEtudesBilanSiActif(deps(client, stockage), {}) : null;
    assert.equal(synchro, null);
    assert.equal(synchroEnvVide, null);
    let ass = hydraterCommeLaPage(stockage, E1);
    persisterCommeLaPage(stockage, E1, ass);
    ass = confirmerBasePrix(ass, 'TTC', '2026-12-10');
    persisterCommeLaPage(stockage, E1, ass);
    ass = choisirTvaLot(ass, 10);
    persisterCommeLaPage(stockage, E1, ass);
    return { journal: stockage.journal.join('\n'), etat: stockage.instantane(), appels: client.appels.length, ass: JSON.stringify(ass) };
  };
  const sans = seance(false);
  const avec = seance(true);
  assert.equal(avec.journal, sans.journal);
  assert.equal(avec.etat, sans.etat);
  assert.equal(avec.ass, sans.ass);
  assert.equal(avec.appels, 0);
  assert.ok(!avec.etat.includes('etudes_base'), 'aucun repère, aucune sauvegarde');
  // Calcul inchangé (Ascain, mode éteint : objet tel quel).
  const a = hydraterCommeLaPage(new FauxStockage(init), E1);
  assert.equal(computeProForma(hypothesesPrixHt(a, 'eteint'), 350, 297.5, null, 1, 1, 6).caTotal, 1_636_250);
});

test('éteint : la page garde ses lignes de lecture / écriture ; tout l’ajout est derrière l’interrupteur', () => {
  const src = lire('./BilanPromoteurPage.tsx');
  // Lignes d'origine intactes (mêmes que les tests BILAN-BASCULE-3).
  assert.match(src, /userStorage\.setItem\(bilanAssumptionsKey\(studyId\), JSON\.stringify\(ass\)\);/);
  assert.match(src, /setAss\(saisiesTtcActives\(modeBilan\) \? hydraterSaisiePrix\(merged, saved\) : merged\);/);
  assert.match(src, /const rawAss = userStorage\.getItem\(bilanAssumptionsKey\(studyId\)\);/);
  assert.match(src, /else userStorage\.setItem\(cleFondsPropres\(studyId\), String\(fondsPropresSaisis\)\);/);
  // Seuls ajouts : l'appel du crochet, une dépendance de l'hydratation, le bandeau rendu si actif.
  assert.match(src, /const etudesEnBase = useEtudeBilanEnBase\(studyId, ass, fondsPropresSaisis\);/);
  assert.match(src, /hydratedRef\.current = true;\r?\n {2}\}, \[studyId, etudesEnBase\.rechargement\]\);/);
  assert.match(src, /\{etudesEnBase\.actif && <BandeauEtudesEnBase e=\{etudesEnBase\} \/>\}/);
  assert.equal(src.match(/etudesEnBase/g)!.length, 4);
  // Le crochet : éteint, chaque effet sort à sa première ligne ; rechargement ne bouge que sur réponse de la base.
  const crochet = lire('./useEtudeBilanEnBase.ts');
  const effets = crochet.split(/use(?:Layout)?Effect\(\(\) => \{\r?\n/).slice(1);
  assert.equal(effets.length, 3);
  for (const e of effets) assert.match(e, /^\s*if \(!synchro\) return;/);
  assert.match(crochet, /const \[rechargement, setRechargement\] = useState\(0\);/);
  for (const m of crochet.matchAll(/setRechargement\(/g)) assert.match(crochet.slice(m.index! - 60, m.index), /appliquee\)/);
  assert.match(crochet, /return demarrerEtudesBilanSiActif\(/);
  // Le bandeau ne rend rien si éteint.
  assert.match(lire('./BandeauEtudesEnBase.tsx'), /if \(!e\.actif\) return null;/);
});

// ── 3. Lecture : la base d'abord, sinon le navigateur ────────────────────────

test('lecture : étude en base absente du navigateur → recopiée sous la clé existante, la page la relit à l’identique', async () => {
  const client = new FauxSupabase(U);
  const ailleurs = new FauxStockage({ [cleHypotheses(E1)]: JSON.stringify(assConfirmee()), [cleFondsPropres(E1)]: '120000' });
  const rA = await synchroDe(client, ailleurs).envoyerReprise([E1]);
  assert.deepEqual(rA.envoyees, [E1]);
  const ici = new FauxStockage();
  const r = await synchroDe(client, ici).charger(E1, lireEtudeLocale(ici, E1));
  assert.equal(r.appliquee, true);
  assert.deepEqual(r.etat, { statut: 'synchro', revision: 1 });
  assert.deepEqual(JSON.parse(ici.getItem(cleHypotheses(E1))!), JSON.parse(ailleurs.getItem(cleHypotheses(E1))!));
  assert.equal(lireFondsPropresStockes(ici.getItem(cleFondsPropres(E1))), 120_000);
  const a = hydraterCommeLaPage(ici, E1);
  assert.equal(basePrixEtude(a), 'TTC');
  assert.equal(baseAConfirmer(a), false);
  assert.equal(tvaLotEtude(a), 5.5);
  assert.equal((a as unknown as Record<string, unknown>).base_prix_confirmee_le, '2026-12-10');
  assert.equal(jsonStable(a), jsonStable(hydraterCommeLaPage(ailleurs, E1)));
});

test('lecture : étude seulement dans le navigateur → « locale », rien écrit (ni base ni navigateur) avant la reprise', async () => {
  const client = new FauxSupabase(U);
  const ici = new FauxStockage({ [cleHypotheses(E1)]: JSON.stringify(assAscain()) });
  const avant = ici.instantane();
  const s = synchroDe(client, ici);
  const r = await s.charger(E1, lireEtudeLocale(ici, E1));
  assert.deepEqual(r, { etat: { statut: 'locale' }, appliquee: false });
  assert.deepEqual(await s.envoyer(E1, r.etat), { statut: 'locale' });
  assert.equal(ici.instantane(), avant);
  assert.ok(client.appels.every((a) => a.startsWith('select')));
  assert.equal(client.lignes.length, 0);
});

test('lecture : base injoignable (ou table absente) → repli sur le navigateur, rien n’est écrit', async () => {
  const client = new FauxSupabase(U);
  client.panne = 'relation "public.promoteur_bilan_etudes" does not exist';
  const ici = new FauxStockage({ [cleHypotheses(E1)]: JSON.stringify(assAscain()) });
  const avant = ici.instantane();
  const s = synchroDe(client, ici);
  const r = await s.charger(E1, lireEtudeLocale(ici, E1));
  assert.equal(r.etat.statut, 'erreur');
  assert.equal(r.appliquee, false);
  assert.deepEqual(await s.envoyer(E1, r.etat), r.etat);
  assert.equal(ici.instantane(), avant);
  assert.deepEqual(await s.propositionReprise(), []);
});

// ── 4. Écriture dans les deux ────────────────────────────────────────────────

test('écriture : étude nouvelle créée en base au premier envoi, puis mise à jour (revision + 1), même contenu que le navigateur', async () => {
  const client = new FauxSupabase(U);
  const ici = new FauxStockage();
  const s = synchroDe(client, ici);
  const c = await s.charger(E1, lireEtudeLocale(ici, E1));
  assert.deepEqual(c.etat, { statut: 'synchro', revision: null });
  let ass = hydraterCommeLaPage(ici, E1);
  persisterCommeLaPage(ici, E1, ass);
  ici.setItem(cleFondsPropres(E1), '200000');
  let etat = await s.envoyer(E1, c.etat);
  assert.deepEqual(etat, { statut: 'synchro', revision: 1 });
  assert.deepEqual(client.lignes[0].hypotheses, JSON.parse(ici.getItem(cleHypotheses(E1))!));
  assert.equal(client.lignes[0].fonds_propres_eur, 200_000);
  assert.equal(client.lignes[0].user_id, U);
  ass = choisirTvaLot(confirmerBasePrix(ass, 'HT', '2026-12-10'), 10);
  persisterCommeLaPage(ici, E1, ass);
  etat = await s.envoyer(E1, etat);
  assert.deepEqual(etat, { statut: 'synchro', revision: 2 });
  assert.deepEqual(client.lignes[0].hypotheses, JSON.parse(JSON.stringify(ass)));
  assert.equal(client.lignes[0].hypotheses.base_prix, 'HT');
  assert.deepEqual(client.lignes[0].hypotheses.tva_lots, { logements: 10 });
  // Rien de changé → aucune requête.
  const n = client.appels.length;
  assert.equal(await s.envoyer(E1, etat), etat);
  assert.equal(client.appels.length, n);
  // Toutes les requêtes portent sur le compte courant.
  for (const a of client.appels.filter((x) => !x.startsWith('upsert'))) assert.ok(a.includes(`["user_id","${U}"]`), a);
});

test('écriture : échec réseau → navigateur intact, état « synchro » avec echecEnvoi, réessai à la saisie suivante', async () => {
  const client = new FauxSupabase(U);
  const ici = new FauxStockage();
  const s = synchroDe(client, ici);
  const c = await s.charger(E1, lireEtudeLocale(ici, E1));
  persisterCommeLaPage(ici, E1, assAscain());
  client.panne = 'Failed to fetch';
  const e = await s.envoyer(E1, c.etat);
  assert.equal(e.statut, 'synchro');
  assert.equal((e as { echecEnvoi?: string }).echecEnvoi, 'Failed to fetch');
  assert.ok(ici.getItem(cleHypotheses(E1)));
  client.panne = null;
  assert.deepEqual(await s.envoyer(E1, e), { statut: 'synchro', revision: 1 });
});

// ── 5. base_prix et confirmation HT/TTC conservés à l'identique ──────────────

test('base_prix, base_prix_a_confirmer, base_prix_confirmee_le et tva_lots font l’aller-retour navigateur → base → navigateur sans changement', async () => {
  for (const ass of [
    assConfirmee(),
    confirmerBasePrix(assAscain(), 'HT', '2026-12-11'),
    hydraterSaisiePrix(assAscain(), JSON.parse(JSON.stringify(assAscain()))), // étude ancienne : HT à confirmer
  ]) {
    const client = new FauxSupabase(U);
    const texte = JSON.stringify(ass);
    const a = new FauxStockage({ [cleHypotheses(E1)]: texte });
    await synchroDe(client, a).envoyerReprise([E1]);
    assert.equal(a.getItem(cleHypotheses(E1)), texte, 'le navigateur d’origine n’est pas réécrit');
    const b = new FauxStockage();
    await synchroDe(client, b).charger(E1, lireEtudeLocale(b, E1));
    const relu = JSON.parse(b.getItem(cleHypotheses(E1))!);
    assert.deepEqual(relu, JSON.parse(texte));
    for (const k of ['base_prix', 'base_prix_a_confirmer', 'base_prix_confirmee_le', 'tva_lots']) {
      assert.deepEqual(relu[k], (JSON.parse(texte) as Record<string, unknown>)[k], k);
    }
    const ha = hydraterCommeLaPage(a, E1), hb = hydraterCommeLaPage(b, E1);
    assert.equal(jsonStable(hb), jsonStable(ha));
    assert.deepEqual([basePrixEtude(hb), baseAConfirmer(hb), tvaLotEtude(hb)], [basePrixEtude(ha), baseAConfirmer(ha), tvaLotEtude(ha)]);
    assert.equal(computeProForma(hypothesesPrixHt(hb, 'parallele'), 350, 297.5, null, 1, 1, 6).caTotal,
      computeProForma(hypothesesPrixHt(ha, 'parallele'), 350, 297.5, null, 1, 1, 6).caTotal);
  }
});

test('empreintes : l’ordre des clés (jsonb) est ignoré, une valeur différente ne l’est pas', () => {
  const h = { b: 1, a: { y: 2, x: 'TTC' } };
  const e1 = empreinteLocale({ hypotheses: JSON.stringify(h), fondsPropres: '10' });
  assert.equal(e1, empreinteDistante({ hypotheses: { a: { x: 'TTC', y: 2 }, b: 1 }, fonds_propres_eur: 10 }));
  assert.notEqual(e1, empreinteDistante({ hypotheses: { a: { x: 'HT', y: 2 }, b: 1 }, fonds_propres_eur: 10 }));
  assert.notEqual(e1, empreinteDistante({ hypotheses: h, fonds_propres_eur: null }));
});

// ── 6. Reprise douce ─────────────────────────────────────────────────────────

test('reprise : études du navigateur proposées (pas celles déjà en base), envoyées sans rien effacer, rejouable sans doublon', async () => {
  const client = new FauxSupabase(U);
  const dejaEnBase = { ...assAscain(), salePriceEurM2Hab: 6100 };
  const autreNav = new FauxStockage({ [cleHypotheses(E3)]: JSON.stringify(dejaEnBase) });
  await synchroDe(client, autreNav).envoyerReprise([E3]);
  const ici = new FauxStockage({
    [cleHypotheses(E1)]: JSON.stringify(assConfirmee()),
    [cleFondsPropres(E1)]: '150000',
    [cleHypotheses(E2)]: JSON.stringify(assAscain()),
    [cleHypotheses(E3)]: JSON.stringify(assAscain()), // même étude, contenu différent de la base
    'mimmoza.bilan.land_price_eur.x': '500100',
    'mimmoza.autre.cle': '1',
  });
  const avant = new Map(ici.m);
  const s = synchroDe(client, ici);
  assert.deepEqual(await s.propositionReprise(), [E1, E2]);
  const r = await s.envoyerReprise([E1, E2]);
  assert.deepEqual(r, { envoyees: [E1, E2], dejaEnBase: [], illisibles: [], erreurs: [] });
  for (const [k, v] of avant) assert.equal(ici.m.get(k), v, `navigateur intact : ${k}`);
  assert.ok(!ici.journal.some((j) => j.startsWith('remove')), 'aucune suppression');
  assert.ok(ici.journal.every((j) => j.startsWith(`set ${cleRepere('')}`)), 'seuls des repères sont ajoutés');
  assert.equal(client.lignes.find((l) => l.client_etude_id === E1)!.fonds_propres_eur, 150_000);
  // La ligne déjà en base n'est jamais remplacée par la reprise.
  const r2 = await s.envoyerReprise([E1, E2, E3]);
  assert.deepEqual(r2, { envoyees: [], dejaEnBase: [E1, E2, E3], illisibles: [], erreurs: [] });
  assert.equal(client.lignes.length, 3);
  assert.equal(client.lignes.find((l) => l.client_etude_id === E3)!.hypotheses.salePriceEurM2Hab, 6100);
  assert.deepEqual(await s.propositionReprise(), []);
  // E3 diffère des deux côtés sans repère commun : conflit au chargement, rien d'écrasé.
  const c = await s.charger(E3, lireEtudeLocale(ici, E3));
  assert.equal(c.etat.statut, 'conflit');
  assert.equal(JSON.parse(ici.getItem(cleHypotheses(E3))!).salePriceEurM2Hab, 5500);
});

test('reprise : hypothèses illisibles ni proposées ni inventées ; erreur d’envoi → rien marqué, à retenter', async () => {
  const client = new FauxSupabase(U);
  const ici = new FauxStockage({ [cleHypotheses(E1)]: '{pas du json', [cleHypotheses(E2)]: JSON.stringify(assAscain()) });
  const s = synchroDe(client, ici);
  assert.deepEqual(await s.propositionReprise(), [E2]);
  assert.deepEqual((await s.envoyerReprise([E1])).illisibles, [E1]);
  client.panne = 'timeout';
  const r = await s.envoyerReprise([E2]);
  assert.deepEqual(r.erreurs, ['timeout']);
  assert.equal(ici.getItem(cleRepere(E2)), null);
  client.panne = null;
  assert.deepEqual(await s.propositionReprise(), [E2]);
});

// ── 7. Deux appareils ────────────────────────────────────────────────────────

test('deux appareils : modifiée ailleurs, inchangée ici → la base est reprise, l’ancienne version gardée en sauvegarde', async () => {
  const client = new FauxSupabase(U);
  const a = new FauxStockage({ [cleHypotheses(E1)]: JSON.stringify(assAscain()) });
  const b = new FauxStockage();
  const sa = synchroDe(client, a), sb = synchroDe(client, b);
  await sa.envoyerReprise([E1]);
  await sb.charger(E1, lireEtudeLocale(b, E1));                   // B reçoit la révision 1
  const ca = await sa.charger(E1, lireEtudeLocale(a, E1));        // A : synchro, révision 1
  persisterCommeLaPage(a, E1, assConfirmee());
  assert.deepEqual(await sa.envoyer(E1, ca.etat), { statut: 'synchro', revision: 2 });
  const ancienB = b.getItem(cleHypotheses(E1));
  const rb = await sb.charger(E1, lireEtudeLocale(b, E1));
  assert.deepEqual(rb, { etat: { statut: 'synchro', revision: 2 }, appliquee: true });
  assert.equal(basePrixEtude(hydraterCommeLaPage(b, E1)), 'TTC');
  assert.equal(JSON.parse(b.getItem(cleSauvegarde(E1))!).hypotheses, ancienB);
});

test('deux appareils : modifiée ici hors ligne, inchangée en base → envoyée au chargement', async () => {
  const client = new FauxSupabase(U);
  const a = new FauxStockage({ [cleHypotheses(E1)]: JSON.stringify(assAscain()) });
  const s = synchroDe(client, a);
  await s.envoyerReprise([E1]);
  persisterCommeLaPage(a, E1, assConfirmee());
  const r = await s.charger(E1, lireEtudeLocale(a, E1));
  assert.deepEqual(r, { etat: { statut: 'synchro', revision: 2 }, appliquee: false });
  assert.equal(client.lignes[0].hypotheses.base_prix, 'TTC');
});

test('deux appareils : modifiée des deux côtés → conflit, rien d’écrasé ; « garder ce navigateur » puis « garder la base »', async () => {
  const client = new FauxSupabase(U);
  const a = new FauxStockage({ [cleHypotheses(E1)]: JSON.stringify(assAscain()) });
  const s = synchroDe(client, a);
  await s.envoyerReprise([E1]);
  const c = await s.charger(E1, lireEtudeLocale(a, E1));
  client.modifierAilleurs(E1, { ...assAscain(), salePriceEurM2Hab: 6000 });   // révision 2, autre appareil
  persisterCommeLaPage(a, E1, { ...assAscain(), salePriceEurM2Hab: 5800 });     // ici
  // L'envoi en cours de séance est refusé (révision 1 périmée) → conflit, aucun écrasement.
  const e = await s.envoyer(E1, c.etat);
  assert.equal(e.statut, 'conflit');
  assert.equal(client.lignes[0].hypotheses.salePriceEurM2Hab, 6000);
  assert.equal(JSON.parse(a.getItem(cleHypotheses(E1))!).salePriceEurM2Hab, 5800);
  // Au rechargement, toujours conflit.
  const r = await s.charger(E1, lireEtudeLocale(a, E1));
  assert.equal(r.etat.statut, 'conflit');
  const distante = (r.etat as { distante: LigneEtudeLue }).distante;
  assert.equal(distante.revision, 2);
  // Garder ce navigateur : UPDATE … WHERE revision = 2.
  assert.deepEqual(await s.garderNavigateur(E1, distante), { statut: 'synchro', revision: 3 });
  assert.equal(client.lignes[0].hypotheses.salePriceEurM2Hab, 5800);
  // Nouveau conflit, puis garder la base : la version du navigateur part en sauvegarde.
  client.modifierAilleurs(E1, { ...assAscain(), salePriceEurM2Hab: 6200 });
  persisterCommeLaPage(a, E1, { ...assAscain(), salePriceEurM2Hab: 5900 });
  const r2 = await s.charger(E1, lireEtudeLocale(a, E1));
  const g = await s.garderBase(E1, (r2.etat as { distante: LigneEtudeLue }).distante);
  assert.equal(g.appliquee, true);
  assert.equal(JSON.parse(a.getItem(cleHypotheses(E1))!).salePriceEurM2Hab, 6200);
  assert.equal(JSON.parse(JSON.parse(a.getItem(cleSauvegarde(E1))!).hypotheses).salePriceEurM2Hab, 5900);
});

test('RLS simulée : les lignes d’un autre compte ne sont ni lues ni proposées ni écrasées', async () => {
  const client = new FauxSupabase(AUTRE);
  const rAutre = await synchroDe(client, new FauxStockage({ [cleHypotheses(E1)]: JSON.stringify({ ...assAscain(), salePriceEurM2Hab: 9999 }) }), AUTRE).envoyerReprise([E1]);
  assert.deepEqual(rAutre.envoyees, [E1]);
  // Une ligne au nom d'un autre compte est refusée (WITH CHECK user_id = auth.uid()).
  assert.equal((await synchroDe(client, new FauxStockage({ [cleHypotheses(E2)]: '{}' }), U).envoyerReprise([E2])).erreurs.length, 1);
  client.uid = U;
  const ici = new FauxStockage({ [cleHypotheses(E1)]: JSON.stringify(assAscain()) });
  const s = synchroDe(client, ici);
  assert.deepEqual(await s.charger(E1, lireEtudeLocale(ici, E1)), { etat: { statut: 'locale' }, appliquee: false });
  assert.deepEqual(await s.envoyerReprise([E1]), { envoyees: [E1], dejaEnBase: [], illisibles: [], erreurs: [] });
  assert.equal(client.lignes.length, 2, 'une ligne par compte (unicité user_id + client_etude_id)');
  assert.equal(client.lignes.find((l) => l.user_id === AUTRE)!.hypotheses.salePriceEurM2Hab, 9999);
});

// ── 8. Migration (à décider, jamais appliquée ici) ───────────────────────────

test('migration : dans migrations_a_decider seulement, RLS par auth.uid(), pas de DELETE, horodatage et version', () => {
  const dossier = fileURLToPath(new URL('../../../../supabase/migrations_a_decider/', import.meta.url));
  const fichiers = readdirSync(dossier).filter((f) => f.includes('bilanbase1'));
  assert.deepEqual(fichiers.sort(), [
    '20261209210000_bilanbase1_promoteur_bilan_etudes.rollback.sql',
    '20261209210000_bilanbase1_promoteur_bilan_etudes.sql',
    '20261209210000_bilanbase1_promoteur_bilan_etudes.verification.sql',
  ]);
  const sql = readFileSync(dossier + '20261209210000_bilanbase1_promoteur_bilan_etudes.sql', 'utf8');
  assert.match(sql, /create table if not exists public\.promoteur_bilan_etudes/);
  assert.match(sql, /alter table public\.promoteur_bilan_etudes enable row level security;/);
  assert.equal((sql.match(/user_id = \(select auth\.uid\(\)\)/g) ?? []).length, 4);
  assert.match(sql, /revoke all on table public\.promoteur_bilan_etudes from public, anon, authenticated;/);
  assert.match(sql, /grant select, insert, update on table public\.promoteur_bilan_etudes to authenticated;/);
  assert.doesNotMatch(sql, /for delete/);
  for (const col of ['revision', 'version_schema', 'cree_le', 'maj_le', 'maj_client_le', 'hypotheses', 'fonds_propres_eur']) assert.match(sql, new RegExp(`\\n {2}${col} `));
  assert.match(sql, /unique \(user_id, client_etude_id\)/);
  // Colonnes lues par le front = colonnes de la table.
  for (const c of COLONNES_ETUDE.split(',')) assert.match(sql, new RegExp(`\\n {2}${c} `), c);
});
