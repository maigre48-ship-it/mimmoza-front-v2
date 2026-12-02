// supabase/functions/copilot-chat/agent/marche1-chat.test.ts
// MARCHE-1 — chaîne SERVEUR de l'étude de marché : sortie de dvf-comparables-v1 (jeu FICTIF) → summarizeDvfDedicated
// (index.ts) → composant `etude_marche` (reponse-blocs.ts, seulement si COPILOT_REPONSE_BLOCS=actif). Sans le champ
// `etude` (ancienne fonction), la sortie relayée au modèle est IDENTIQUE à avant et aucun composant n'est proposé.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- index.ts est importé dynamiquement, sans types (test) */
import * as na from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { composantsDeSortie, CONSIGNE_BLOCS, offreAuModele, ComposantsDuTour } from './reponse-blocs.ts';
import { validerBloc } from '../../_shared/conversation/blocs.ts';
import { construireEtudeMarche } from '../../_shared/marche/etudeMarche.ts';
import { GRANDE_VILLE_FICTIVE, grandeVilleFictive, SOURCE_FICTIVE, VILLAGE_FICTIF, villageFictif } from '../../_shared/marche/__fixtures__/dvf-fictif.ts';

// deno-lint-ignore no-explicit-any
const D = Deno as any;
const servir = D.serve;
D.serve = () => ({ finished: Promise.resolve(), shutdown: async () => {}, ref() {}, unref() {} });
// deno-lint-ignore no-explicit-any
let index: any;
try { index = await import('../index.ts'); } finally { D.serve = servir; }

const etude = (lignes = grandeVilleFictive(), c = GRANDE_VILLE_FICTIVE) => JSON.parse(JSON.stringify(construireEtudeMarche(lignes, {
  centre: { lat: c.lat, lon: c.lon }, centreOrigine: 'point', rayonM: 1000, mois: 24, aujourdhui: '2026-12-02', moisDisponibles: 72,
  commune: { insee: c.insee, nom: c.nom }, source: SOURCE_FICTIVE,
})));
const brutHistorique = {
  status: 'ok', summary: '12 transaction(s) DVF dans 2 km sur 24 mois. Prix médian 4 000 €/m² (Q1 3 500 €/m² – Q3 4 500 €/m²).',
  stats: { transactions_count: 12, price_median_eur_m2: 4000, price_mean_eur_m2: 4100, price_q1_eur_m2: 3500, price_q3_eur_m2: 4500, evolution_pct: null, surface_mean_m2: 60 },
  comps: [{ date: '2025-01-02', price_m2: 4000, surface_m2: 60, type_local: 'Appartement', distance_m: 120, commune: 'Commune-FICTIF', adresse: '1 RUE FICTIVE' }],
};

Deno.test('MARCHE-1 — sans champ etude (fonction < 2.1.0) : sortie relayée inchangée, aucun composant', () => {
  const s = index.summarizeDvfDedicated(brutHistorique);
  na.deepEqual(Object.keys(s.data).sort(), ['comparables', 'empty', 'stats', 'summary']);
  na.deepEqual(composantsDeSortie('get_dvf_comparables', { status: s.status, source: 'dvf-comparables-v1', data: s.data }), []);
});

Deno.test('MARCHE-1 — avec etude : relayée bornée, composant etude_marche valide (neuf / ancien, carte, sources datées)', () => {
  const e = etude();
  const s = index.summarizeDvfDedicated({ ...brutHistorique, etude: e });
  na.equal(s.status, 'ok');
  na.equal(s.data.etude.segments.ancien.mediane, e.segments.ancien.mediane);
  na.ok(s.data.etude.carte.points.length <= 40);
  const blocs = composantsDeSortie('get_dvf_comparables', { status: 'ok', source: 'dvf-comparables-v1', data: s.data });
  na.equal(blocs.length, 1);
  const b: any = blocs[0];
  na.equal(validerBloc(b).erreur, null);
  na.equal(b.type, 'etude_marche');
  na.equal(b.zone, 'Grande-Ville-FICTIF');
  na.equal(b.prixM2.chiffre.ref, 'dvf-comparables-v1:99101#parType.ancien.Appartement.mediane'); // MARCHE-2 : prix principal = ancien du type de référence
  na.equal(b.prixM2.chiffre.date, e.sources[0].donneesJusquau);
  na.deepEqual(b.segments.filter((x: any) => !x.typeBien).map((x: any) => x.segment), ['ancien', 'neuf']); // MARCHE-2 : + lignes par type
  // Offre au modèle : un marqueur, aucun chiffre recopié dans la description.
  const offre = offreAuModele(new ComposantsDuTour().ajouter('get_dvf_comparables', blocs));
  na.match(offre, /<!-- bloc:B1 --> → etude_marche : Étude de marché DVF — Grande-Ville-FICTIF/);
  na.doesNotMatch(offre, /€\/m²/);
});

Deno.test('MARCHE-1 — village FICTIF : composant marqué « confiance faible » avec l’avertissement d’échantillon', () => {
  const s = index.summarizeDvfDedicated({ ...brutHistorique, etude: etude(villageFictif(), VILLAGE_FICTIF) });
  const [b]: any[] = composantsDeSortie('get_dvf_comparables', { status: 'ok', source: 'dvf-comparables-v1', data: s.data });
  na.equal(b.confiance, 'faible');
  na.ok(b.avertissements.some((a: string) => a.startsWith('Échantillon faible')));
  na.ok(b.manques.some((m: string) => /ne l’estime pas/.test(m)));
});

Deno.test('MARCHE-1 — erreur, statut non ok ou étude illisible : aucun composant', () => {
  na.deepEqual(composantsDeSortie('get_dvf_comparables', { status: 'error', message: 'x' }), []);
  na.deepEqual(composantsDeSortie('get_dvf_comparables', { status: 'ok', data: { etude: { version: 'autre' } } }), []);
  na.deepEqual(composantsDeSortie('get_dvf_comparables', { status: 'ok', data: { etude: { ...etude(), transactions: 0 } } }), []);
});

Deno.test('MARCHE-1 — consigne (interrupteur allumé seulement) : neuf jamais estimé, avertissements répétés', () => {
  na.match(CONSIGNE_BLOCS, /prix du neuf absent : dis-le, ne l’estime jamais/);
  // Câblage : le seul changement d'index.ts dans le relais est conditionnel au champ `etude`.
  const src = readFileSync(new URL('../index.ts', import.meta.url), 'utf8');
  na.ok(src.includes('...(etudePourChat(root.etude) ? { etude: etudePourChat(root.etude) } : {}),'));
});

Deno.test('MARCHE-1 — graphe de copilot-chat : le moteur et les jeux FICTIFS n’y entrent pas (limite de 5 Mo)', () => {
  const bloc = readFileSync(new URL('../../_shared/marche/blocEtudeMarche.ts', import.meta.url), 'utf8');
  const imports = [...bloc.matchAll(/^import (?!type).*from '([^']+)'/gm)].map((m) => m[1]);
  na.deepEqual(imports, ['./version.ts'], 'seul import non typé : la version');
  for (const f of ['../index.ts', './reponse-blocs.ts']) {
    const src = readFileSync(new URL(f, import.meta.url), 'utf8');
    na.doesNotMatch(src, /marche\/etudeMarche\.ts|__fixtures__/, f);
  }
});
