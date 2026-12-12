// supabase/functions/copilot-chat/marche-type-1.test.ts — MARCHE-TYPE-1
// get_dvf_comparables : paramètre facultatif `typeProjet` (programme en cours) → corps `type_projet` vers
// dvf-comparables-v1 et `selection_type` (comparables du type du projet, élargissement DIT) dans la sortie relayée au
// modèle. Absent → corps et sortie identiques à avant. SANS réseau : fetch simulé (dvf-comparables-v1 rendue par le VRAI
// moteur sur le jeu FICTIF de la grande ville ; geo.api simulée).
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- index.ts est importé dynamiquement, sans types (test) */
import * as na from 'node:assert/strict';
import { construireEtudeMarche } from '../_shared/marche/etudeMarche.ts';
import { GRANDE_VILLE_FICTIVE, grandeVilleFictive, SOURCE_FICTIVE } from '../_shared/marche/__fixtures__/dvf-fictif.ts';
import { executerAvecParcelleReference } from './agent/parcelle-reference.ts';

// deno-lint-ignore no-explicit-any
const D = Deno as any;
D.env.set('COPILOT_FN_DVF', 'dvf-comparables-v1');
D.env.set('SUPABASE_URL', 'https://fictif.supabase.co');
D.env.set('SUPABASE_SERVICE_ROLE_KEY', 'cle-fictive');
const servir = D.serve;
D.serve = () => ({ finished: Promise.resolve(), shutdown: async () => {}, ref() {}, unref() {} });
// deno-lint-ignore no-explicit-any
let index: any;
try { index = await import('./index.ts'); } finally { D.serve = servir; }

const MONTREUIL = { code: '93048', nom: 'Montreuil', cp: '93100' };

/** dvf-comparables-v1 simulée : le type de projet reçu passe au moteur, comme dans handler.ts (v2.3.0). */
const etudeFonction = (body: any, rayonM: number) => JSON.parse(JSON.stringify(construireEtudeMarche(grandeVilleFictive(), {
  centre: { lat: GRANDE_VILLE_FICTIVE.lat, lon: GRANDE_VILLE_FICTIVE.lon }, centreOrigine: 'centre_commune', rayonM, mois: 24,
  aujourdhui: '2026-12-12', moisDisponibles: 72, commune: { insee: GRANDE_VILLE_FICTIVE.insee, nom: GRANDE_VILLE_FICTIVE.nom }, source: SOURCE_FICTIVE,
  ...(body.type_projet ? { typeProjet: body.type_projet } : {}),
})));

async function avecFetch<T>(f: (corps: any[]) => Promise<T>): Promise<T> {
  const corps: any[] = [];
  const avant = globalThis.fetch;
  globalThis.fetch = (async (url: any, init?: any) => {
    const u = String(url);
    if (u.includes('/functions/v1/dvf-comparables-v1')) {
      const body = JSON.parse(String(init?.body ?? '{}'));
      corps.push(body);
      const etude = etudeFonction(body, Math.round((body.radius_km ?? 2) * 1000));
      return new Response(JSON.stringify({ status: 'ok', summary: etude.synthese, stats: { transactions_count: etude.reference.ancien.transactions }, comps: [], etude }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (u.includes('geo.api.gouv.fr')) {
      const rep = { code: MONTREUIL.code, nom: MONTREUIL.nom, codesPostaux: [MONTREUIL.cp], codeDepartement: '93', population: 100000 };
      return new Response(JSON.stringify(u.includes('/communes?') ? [rep] : rep), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return new Response('[]', { status: 404 });
  }) as typeof fetch;
  try { return await f(corps); } finally { globalThis.fetch = avant; }
}

const outil = () => (index.TOOLS as any[]).find((t) => t.name === 'get_dvf_comparables');

Deno.test('MARCHE-TYPE-1 — schéma : typeProjet facultatif (collectif / individuel / mixte), consigne de remplissage depuis le programme', () => {
  const p = outil().input_schema.properties.typeProjet;
  na.deepEqual(p.enum, ['collectif', 'individuel', 'mixte']);
  na.match(p.description, /PROGRAMME EN COURS/);
  na.match(p.description, /pas assez de ventes d'appartements neufs, j'ai élargi à/);
  na.equal((outil().input_schema.required ?? []).includes('typeProjet'), false);
});

Deno.test('MARCHE-TYPE-1 — sans typeProjet : corps sans type_projet, sortie sans selection_type (comportement actuel)', async () => {
  await avecFetch(async (corps) => {
    const sortie: any = await index.toolDvfComparables({ commune: 'Montreuil', rayon_m: 500 }, {});
    na.equal(corps.length, 1);
    na.equal('type_projet' in corps[0], false);
    na.equal(sortie.status, 'ok');
    na.equal('selection_type' in sortie.data, false);
  });
});

Deno.test('MARCHE-TYPE-1 — collectif, 500 m : type_projet transmis, appartements neufs élargis et DITS', async () => {
  await avecFetch(async (corps) => {
    const props = Object.keys(outil().input_schema.properties);
    const sortie: any = await executerAvecParcelleReference('get_dvf_comparables', { commune: 'Montreuil', rayon_m: 500, typeProjet: 'collectif' }, {} as any, props,
      (entree) => index.toolDvfComparables(entree, {}));
    na.equal(corps[0].type_projet, 'collectif');
    na.equal(corps[0].type_local, undefined, 'pas de filtre dur : l’autre type reste lisible');
    const s = sortie.data.selection_type;
    na.equal(s.typeDemande, 'Appartement');
    na.equal(sortie.data.etude.reference.type, 'Appartement');
    na.equal(s.neuf.source, 'type_projet_perimetre_elargi');
    na.ok(s.substitutions.some((x: string) => /^Pas assez de ventes d’appartements neufs .*: j’ai élargi à /.test(x)));
    na.match(s.consigne, /répète CHAQUE phrase telle quelle/);
  });
});

Deno.test('MARCHE-TYPE-1 — individuel : aucune maison neuve → appartements neufs, annoncés comme autre type', async () => {
  await avecFetch(async (corps) => {
    const sortie: any = await index.toolDvfComparables({ commune: 'Montreuil', rayon_m: 1000, typeProjet: 'individuel' }, {});
    na.equal(corps[0].type_projet, 'individuel');
    const s = sortie.data.selection_type;
    na.equal(s.neuf.source, 'autre_type');
    na.equal(s.neuf.typeRetenu, 'Appartement');
    na.ok(s.substitutions.some((x: string) => /maisons neuves.*j’ai élargi aux appartements neufs/.test(x)));
  });
});

Deno.test('MARCHE-TYPE-1 — mixte (et synonyme « maisons ») : mixte sans type_projet transmis ; « maisons » → individuel', async () => {
  await avecFetch(async (corps) => {
    const m: any = await index.toolDvfComparables({ commune: 'Montreuil', typeProjet: 'mixte' }, {});
    na.equal('type_projet' in corps[0], false);
    na.equal(m.data.selection_type.typeDemande, null);
    await index.toolDvfComparables({ commune: 'Montreuil', type_projet: 'maisons' }, {});
    na.equal(corps[1].type_projet, 'individuel');
  });
});
