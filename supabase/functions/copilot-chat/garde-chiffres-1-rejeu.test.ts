// supabase/functions/copilot-chat/garde-chiffres-1-rejeu.test.ts
// GARDE-CHIFFRES-1 (13/12/2026) — appels au cadastre ÉCONOMISÉS par COPILOT_CADASTRE_CACHE sur un parcours rejoué avec des
// doubles : outils de la mission à la carte en tâche de fond (OUTILS_MISSION_CARTE_FOND, hors get_parcelle_depuis_adresse :
// parcelle désignée par son identifiant) — synthese_urbanisme (avec ses lectures : point, zonage, prescriptions,
// servitudes, risques, PPR, monuments, contour), get_risks_georisques, get_dvf_comparables — sur Ascain 64065000AP0350.
// Réseau : AUCUN. API Carto cadastre servie par les réponses ENREGISTRÉES du banc (tests/parcours/fixtures/cadastre-api) ;
// parcelles voisines : une voisine FICTIVE ; tout autre service : réponse vide (double). Fonctions internes : adresses
// factices (aucun appel ne sort, fetch est remplacé).
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- index.ts est importé dynamiquement, sans types (test) */
// deno-lint-ignore-file no-explicit-any
import * as na from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { avecCacheCadastre, compteursCadastre } from '../_shared/geo/cadastreCache.ts';
import { executerSyntheseUrbanisme } from './agent/urbanisme.ts';
import { OUTILS_MISSION_CARTE_FOND } from './agent/mission-fond.ts';

// Fonctions internes « branchées » sur des adresses factices AVANT l'import (INTERNAL_FUNCTIONS est lu à l'import).
for (const k of ['GPU', 'RISKS', 'PPR', 'MERIMEE', 'SERVITUDES', 'DVF', 'PLU_REGLEMENT', 'SMARTSCORE', 'PLU']) Deno.env.set(`COPILOT_FN_${k}`, `double-${k.toLowerCase()}`);
if (!Deno.env.get('SUPABASE_URL')) Deno.env.set('SUPABASE_URL', 'https://double.supabase.invalid');
if (!Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')) Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', 'double');
const D = Deno as any;
const servir = D.serve;
D.serve = () => ({ finished: Promise.resolve(), shutdown: async () => {}, ref() {}, unref() {} });
let index: any;
try { index = await import('./index.ts'); } finally { D.serve = servir; }

const REPONSES = JSON.parse(readFileSync(new URL('../../../tests/parcours/fixtures/cadastre-api/reponses.json', import.meta.url), 'utf8')).reponses;
const cleUrl = (u: string) => { const x = new URL(u); return `${x.origin}${x.pathname}?${['code_insee', 'section', 'numero', 'code_arr', 'com_abs'].filter((k) => x.searchParams.has(k)).map((k) => `${k}=${x.searchParams.get(k)}`).join('&')}`; };
const appels: string[] = [];
const voisineFictive = { type: 'Feature', properties: { idu: 'FICTIF' }, geometry: { type: 'Polygon', coordinates: [[[-1.6251, 43.3463], [-1.6249, 43.3463], [-1.6249, 43.3465], [-1.6251, 43.3465], [-1.6251, 43.3463]]] } };
const fetchOrigine = globalThis.fetch;
globalThis.fetch = (async (u: unknown) => {
  const url = String(u instanceof Request ? u.url : u);
  appels.push(url);
  if (url.startsWith('https://apicarto.ign.fr/api/cadastre/parcelle')) {
    const p = new URL(url).searchParams;
    const corps = p.has('section') ? REPONSES[cleUrl(url)]?.corps : { type: 'FeatureCollection', features: [voisineFictive] };
    return new Response(JSON.stringify(corps ?? { type: 'FeatureCollection', features: [] }), { status: 200 });
  }
  return new Response(JSON.stringify({ type: 'FeatureCollection', features: [] }), { status: 200 });
}) as typeof fetch;

const IDU = '64065000AP0350';
const ctx: any = { vertical: 'promoteur', route: '/mimmozia', parcel: { id: IDU, cadastral_ref: IDU } };
async function parcours() {
  const s = index.sourcesUrbanisme({ cadastral_ref: IDU }, ctx);
  return {
    synthese_urbanisme: await executerSyntheseUrbanisme({ cadastral_ref: IDU }, s, new Date('2026-12-13T10:00:00Z')),
    get_risks_georisques: await s.risques(),
    get_dvf_comparables: await index.toolDvfComparables({ cadastral_ref: IDU }, ctx),
  };
}
const cadastreParIdu = () => appels.filter((u) => u.includes('/api/cadastre/parcelle') && new URL(u).searchParams.has('section')).length;
const cadastre = () => appels.filter((u) => u.includes('/api/cadastre/parcelle')).length;
const sansHorodatage = (x: unknown) => JSON.stringify(x, (k, v) => (/duree|_ms$|date|horodat|genere/i.test(k) ? undefined : v));

Deno.test('GC1 rejeu — parcours de mission (outils de fond) : 11 lectures du cadastre éteint, 3 allumé, sorties identiques', async () => {
  for (const o of ['synthese_urbanisme', 'get_risks_georisques', 'get_dvf_comparables']) na.ok(OUTILS_MISSION_CARTE_FOND.includes(o), o);
  try {
    appels.length = 0;
    const eteint = await avecCacheCadastre(parcours, { actif: false });
    const [nEteint, iduEteint] = [cadastre(), cadastreParIdu()];
    appels.length = 0;
    let compteurs: any = null;
    const allume = await avecCacheCadastre(async () => { const r = await parcours(); compteurs = compteursCadastre(); return r; }, { actif: true });
    const [nAllume, iduAllume] = [cadastre(), cadastreParIdu()];
    console.log(`[GC1 rejeu] lectures du cadastre : éteint ${nEteint} (dont ${iduEteint} par IDU), allumé ${nAllume} (dont ${iduAllume} par IDU) ; compteurs ${JSON.stringify(compteurs)}`);
    na.equal(sansHorodatage(allume), sansHorodatage(eteint), 'mêmes sorties d’outils');
    na.deepEqual([nEteint, iduEteint], [11, 10], 'éteint : 9 centroïdes + 1 contour par IDU, + 1 demande des voisines');
    na.deepEqual([nAllume, iduAllume], [3, 2], 'allumé : 1 centroïde + 1 contour par IDU, + 1 demande des voisines');
    na.deepEqual(compteurs, { lectures: 2, economisees: 8 });
  } finally {
    globalThis.fetch = fetchOrigine;
  }
});
