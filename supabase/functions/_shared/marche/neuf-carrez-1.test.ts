// supabase/functions/_shared/marche/neuf-carrez-1.test.ts — NEUF-CARREZ-1 (14/12/2026)
// Segment neuf (VEFA) de l'étude de marché complété par la surface Carrez des lots. Extraits DVF RÉELS uniquement
// (__fixtures__/reel), aucun réseau (lecture geo-dvf injectée). Propriétés de la règle ; les chiffres attendus sont dans
// neuf-carrez-1-chiffres.test.ts (« À VALIDER PAR ALBÉ »).
import { assert, assertEquals, assertStrictEquals } from 'jsr:@std/assert';
import { extraitReel } from './__fixtures__/dvf-reel.ts';
import { filtreFonction, versVueDvf } from './__fixtures__/vue-dvf.ts';
import { ventesDepuisLignes, type LigneDvf } from './etudeMarche.ts';
import { LIMITE_VEFA_SANS_SURFACE, segmenterVentesDvf, type SegmentsDvf } from './segmentsDvf.ts';
import {
  completerSegmentsNeuf, INTERRUPTEUR_NEUF_CARREZ, neufCarrezActif, segmentNeufGeoDvf, segmentsAvecNeufCarrez,
  type SegmentsDvfAvecNeuf,
} from './neufCarrez.ts';
import { etudeMarcheSegmentee } from './etudeMarcheSegments.ts';
import { lireLignesGeoDvfCommune, type LectureCommuneGeoDvf } from '../dvf/lectureCommuneGeoDvf.ts';
import { prixNeufSegmenteEtude } from '../../../../src/spaces/promoteur/shared/prixNeufEtude.ts';

/** Oracle indépendant du moteur : lots (parcelle × numéro) portant une surface Carrez > 0, colonnes lot1 … lot5. */
function lotsCarrezPourTest(g: readonly LigneDvf[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const l of g) for (let i = 1; i <= 5; i++) {
    const num = String(l[`lot${i}_numero`] ?? '').trim(), s = Number(String(l[`lot${i}_surface_carrez`] ?? '').trim() || NaN);
    if (num && Number.isFinite(s) && s > 0) m.set(`${l.id_parcelle}|${num}`, s);
  }
  return m;
}
const EXTRAITS = ['ascain-64065-extrait.csv', 'bayonne-64102-extrait.csv', 'lyon3-69383-extrait.csv', 'bayonne-64102-vefa-2025.csv'] as const;
const ALLUME = (k: string) => (k === 'COPILOT_ETUDE_MARCHE_SEGMENTS' || k === INTERRUPTEUR_NEUF_CARREZ ? 'actif' : undefined);
const segmentsVue = (nom: (typeof EXTRAITS)[number]) =>
  segmenterVentesDvf(versVueDvf(extraitReel(nom)).filter(filtreFonction), { perimetreLibelle: 'commune', periodeLibelle: '24 derniers mois' });
/** Segments de vue « pleins » (Ascain : la seule vue réelle qui porte des ventes) pour les tests de complément. */
const SEG_ASCAIN = segmentsVue('ascain-64065-extrait.csv')!;
const lecture = (rows: Array<Record<string, string>>, o: Partial<LectureCommuneGeoDvf> = {}): LectureCommuneGeoDvf =>
  ({ rows, anneesLues: [2024, 2025], anneesVides: [2026], anneesEchouees: [], ...o });

Deno.test('NC1 — éteint (un des deux interrupteurs absent ou ≠ « actif ») : segments TELS QUELS, aucune lecture', async () => {
  for (const lire of [
    (_: string) => undefined,
    (k: string) => (k === 'COPILOT_ETUDE_MARCHE_SEGMENTS' ? 'actif' : undefined),
    (k: string) => (k === INTERRUPTEUR_NEUF_CARREZ ? 'actif' : undefined),
    (k: string) => (k === 'COPILOT_ETUDE_MARCHE_SEGMENTS' ? 'actif' : k === INTERRUPTEUR_NEUF_CARREZ ? 'oui' : undefined),
  ]) {
    let appels = 0;
    const r = await segmentsAvecNeufCarrez(SEG_ASCAIN, {
      lire, codeInsee: '64065', perimetreCommune: true, du: '2000-01-01', moisFenetre: 24,
      lireLignes: async () => { appels++; return lecture([]); },
    });
    assertStrictEquals(r, SEG_ASCAIN);
    assertEquals(appels, 0);
    assert(!neufCarrezActif(lire));
  }
  assertStrictEquals(await segmentsAvecNeufCarrez(null, { lire: ALLUME, codeInsee: '64065', perimetreCommune: true, du: '2000-01-01', moisFenetre: 24 }), null);
});

Deno.test('NC1 — règle de get_dvf_comparables : une vente par mutation, Carrez seulement sans surface bâtie, multi-lots écartés', () => {
  for (const nom of EXTRAITS) {
    const lignes = extraitReel(nom);
    const n = segmentNeufGeoDvf(lignes, { du: '2000-01-01' });
    const lu = ventesDepuisLignes(lignes);
    const neuf = lu.ventes.filter((v) => v.segment === 'neuf');
    // Aucune vente dédoublée : identifiants de mutation distincts.
    assertEquals(new Set(neuf.map((v) => v.id)).size, neuf.length, nom);
    // Bases : somme = total, par type et au global.
    assertEquals(n.ventes.surface_bati + n.ventes.carrez, n.ventes.total, nom);
    for (const t of ['Appartement', 'Maison'] as const) {
      assertEquals(n.parType[t].bases.surface_bati + n.parType[t].bases.carrez, n.parType[t].transactions, `${nom} ${t}`);
    }
    for (const v of neuf) {
      const g = lignes.filter((l) => l.id_mutation === v.id);
      const bati = g.some((l) => (l.type_local === 'Appartement' || l.type_local === 'Maison') && Number(l.surface_reelle_bati) > 0);
      // Carrez UNIQUEMENT quand la surface bâtie manque ; jamais de surface inventée (la surface vient d'une colonne lue).
      assertEquals(v.sourceSurface === 'carrez', !bati, `${nom} ${v.id}`);
      if (v.sourceSurface === 'carrez') {
        const lots = lotsCarrezPourTest(g);
        assertEquals(lots.size, 1, `${nom} ${v.id} : un seul lot Carrez`);
        assertEquals(v.surfaceM2, [...lots.values()][0]);
      } else {
        assert(g.some((l) => Number(l.surface_reelle_bati) === v.surfaceM2), `${nom} ${v.id}`);
      }
    }
    // Mutations VEFA à plusieurs lots Carrez (sans local) : jamais une vente.
    const ids = new Set(lignes.filter((l) => l.nature_mutation === "Vente en l'état futur d'achèvement").map((l) => l.id_mutation));
    for (const id of ids) {
      const g = lignes.filter((l) => l.id_mutation === id);
      if (g.every((l) => !l.type_local) && lotsCarrezPourTest(g).size > 1) assert(!neuf.some((v) => v.id === id), `${nom} ${id}`);
    }
  }
});

Deno.test('NC1 — période : seules les ventes datées à partir de `du` comptent', () => {
  const lignes = extraitReel('bayonne-64102-vefa-2025.csv');
  const tout = segmentNeufGeoDvf(lignes, { du: '2000-01-01' });
  const s2 = segmentNeufGeoDvf(lignes, { du: '2025-07-01' });
  const attendu = ventesDepuisLignes(lignes).ventes.filter((v) => v.segment === 'neuf' && v.date >= '2025-07-01').length;
  assertEquals(s2.ventes.total, attendu);
  assert(s2.ventes.total < tout.ventes.total);
  for (const t of ['Appartement', 'Maison'] as const) if (s2.parType[t].du) assert(s2.parType[t].du! >= '2025-07-01');
});

Deno.test('NC1 — complément : neuf ENTIER remplacé (jamais vue + geo-dvf additionnés), ancien et version inchangés, bases dites', () => {
  const n = segmentNeufGeoDvf(extraitReel('bayonne-64102-vefa-2025.csv'), { du: '2025-01-01' });
  const r = completerSegmentsNeuf(SEG_ASCAIN, { neuf: n, commune: '64102', millesimes: [2025, 2024], du: '2025-01-01' }) as SegmentsDvfAvecNeuf;
  assertEquals(r.version, 'segments-dvf-1');
  assertStrictEquals(r.parType.ancien, SEG_ASCAIN.parType.ancien);
  assertEquals(r.parType.neuf.Appartement.transactions, n.parType.Appartement.transactions);
  assertEquals(r.parType.neuf.Maison.transactions, n.parType.Maison.transactions);
  assertEquals(r.neuf_source.statut, 'applique');
  assertEquals(r.neuf_source.ventes, n.ventes);
  assertEquals(r.neuf_source.millesimes, [2024, 2025]);
  assert(!r.limites.includes(LIMITE_VEFA_SANS_SURFACE), 'la limite « VEFA sans surface non comptées » n’est plus vraie');
  assert(r.limites[0].includes(`dont ${n.ventes.surface_bati} par la surface bâtie et ${n.ventes.carrez} par la surface Carrez des lots`), r.limites[0]);
  // Rien d'autre ne bouge.
  const { parType: _a, limites: _b, neuf_source: _c, ...reste } = r;
  const { parType: _d, limites: _e, ...resteAvant } = SEG_ASCAIN;
  assertEquals(reste, resteAvant);
});

Deno.test('NC1 — non applicable : neuf de la vue INCHANGÉ, motif dit', async () => {
  const base = { lire: ALLUME, codeInsee: '64065', perimetreCommune: true, du: '2024-12-14', moisFenetre: 24 };
  const cas: Array<[string, Parameters<typeof segmentsAvecNeufCarrez>[1], RegExp]> = [
    ['département', { ...base, perimetreCommune: false }, /périmètre départemental/],
    ['historique', { ...base, du: null }, /tout l’historique/],
    ['insee', { ...base, codeInsee: null }, /INSEE/],
    ['échec', { ...base, lireLignes: async () => lecture([], { anneesEchouees: ['2025:HTTP 503'] }) }, /en échec \(2025:HTTP 503\)/],
    ['aucun fichier', { ...base, lireLignes: async () => lecture([], { anneesLues: [], anneesVides: [2023, 2024, 2025, 2026] }) }, /aucun fichier geo-dvf/],
    ['millésime', { ...base, lireLignes: async () => lecture([], { anneesLues: [2023] }) }, /aucun millésime/],
    ['exception', { ...base, lireLignes: async () => { throw new Error('source geo-dvf injoignable'); } }, /lecture geo-dvf impossible/],
    ['délai', { ...base, delaiMs: 20, lireLignes: () => new Promise(() => {}) }, /délai dépassé/],
  ];
  for (const [nom, o, motif] of cas) {
    const r = await segmentsAvecNeufCarrez(SEG_ASCAIN, o) as SegmentsDvfAvecNeuf;
    assertEquals(r.neuf_source.statut, 'non_applique', nom);
    assert(motif.test(r.neuf_source.motif ?? ''), `${nom} : ${r.neuf_source.motif}`);
    assertStrictEquals(r.parType, SEG_ASCAIN.parType, nom);
    assert(r.limites.includes(LIMITE_VEFA_SANS_SURFACE), nom);
    assert(r.limites.at(-1)!.startsWith('Complément du neuf par la surface Carrez des lots non appliqué'), nom);
  }
});

Deno.test('NC1 — lecture geo-dvf partagée (celle de dvf-comparables-v1) : URLs communales, 404 = millésime vide, panne dite', async () => {
  const urls: string[] = [];
  const csv = (nom: string) => Deno.readTextFileSync(new URL(`./__fixtures__/reel/${nom}`, import.meta.url));
  const fetchFn = (async (u: string) => {
    urls.push(String(u));
    return /\/2025\/communes\/64\/64102\.csv$/.test(String(u)) ? new Response(csv('bayonne-64102-vefa-2025.csv')) : new Response('', { status: 404 });
  }) as unknown as typeof fetch;
  const lu = await lireLignesGeoDvfCommune('64102', 24, { fetchFn, aujourdhui: new Date('2026-12-14T12:00:00Z') });
  assertEquals(urls, [2026, 2025, 2024, 2023].map((a) => `https://files.data.gouv.fr/geo-dvf/latest/csv/${a}/communes/64/64102.csv`));
  assertEquals([lu.anneesLues, lu.anneesVides, lu.anneesEchouees, lu.rows.length], [[2025], [2026, 2024, 2023], [], 328]);
  const panne = (async () => { throw new TypeError('fetch failed'); }) as unknown as typeof fetch;
  let erreur = '';
  try { await lireLignesGeoDvfCommune('64102', 24, { fetchFn: panne, aujourdhui: new Date('2026-12-14T12:00:00Z') }); } catch (e) { erreur = (e as Error).message; }
  assert(/source geo-dvf injoignable pour 64102/.test(erreur), erreur);
});

Deno.test('NC1 — le Bilan (prixNeufEtude) et le chat (etudeMarcheSegmentee) lisent le neuf complété sans autre changement', async () => {
  const geo = extraitReel('bayonne-64102-vefa-2025.csv');
  const r = await segmentsAvecNeufCarrez(SEG_ASCAIN, {
    lire: ALLUME, codeInsee: '64102', perimetreCommune: true, du: '2025-01-01', moisFenetre: 24,
    lireLignes: async () => lecture(geo as Array<Record<string, string>>, { anneesLues: [2025] }),
  }) as SegmentsDvfAvecNeuf;
  const app = r.parType.neuf.Appartement;
  // Bilan : la référence du neuf est la médiane du segment complété (si le seuil est atteint), sinon « insuffisant ».
  const etude = { raw_data: { specific: { marche_immobilier: { prix_m2_ancien_statut: 'ok', prix_m2_ancien_type_local: 'Appartement' } }, core: { dvf: { segments_dvf: r } } } };
  const b = prixNeufSegmenteEtude(etude);
  if (app.statut === 'ok') assertEquals(b.prix, app.mediane); else assertEquals([b.prix, b.detail.statut], [undefined, 'insuffisant']);
  assert(b.detail.texte.includes(`(${app.transactions} vente`), b.detail.texte);
  // Chat : par_segment.neuf et prix_de_sortie_neuf lus dans le segment complété ; limites relayées (surface Carrez dite).
  const chat = etudeMarcheSegmentee({ marche_dvf: { perimetre: 'commune', perimetre_label: 'commune 64102' } }, { core: { dvf: { segments_dvf: r } } }, 'collectif') as Record<string, any>;
  assertEquals(chat.marche_dvf.par_segment.neuf.Appartement.transactions, app.transactions);
  assertEquals(chat.marche_dvf.par_segment.neuf.Appartement.mediane_eur_m2, app.statut === 'ok' ? app.mediane : null);
  assertEquals(chat.marche_dvf.par_segment.ancien, (etudeMarcheSegmentee({ marche_dvf: { perimetre: 'commune' } }, { core: { dvf: { segments_dvf: SEG_ASCAIN } } }, 'collectif') as Record<string, any>).marche_dvf.par_segment.ancien);
  assert(chat.marche_dvf.limites.some((l: string) => l.includes('par la surface Carrez des lots')));
});
