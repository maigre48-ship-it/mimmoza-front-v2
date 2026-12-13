// supabase/functions/copilot-chat/agent/cadastre-marche-2.test.ts
// CADASTRE-MARCHE-2 (13/12/2026) — second étage du cache du cadastre (demandes HTTP à API Carto cadastre/parcelle,
// interrupteur COPILOT_CADASTRE_CACHE) : réussites seules, copie par appelant, rien entre requêtes ; branchements M01
// (chercherReseau), contour (conception.ts), voisines, extension (urlCadastre) et photo-projet. Aucun réseau (doubles).
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
import * as na from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  avecCacheCadastre, cleRequeteCadastre, compteursCadastre, compteursRequetesCadastre, fetchCadastre, requeteCadastre,
} from '../../_shared/geo/cadastreCache.ts';
import { chercherReseau, lireReferenceCadastrale, resoudreReferenceCadastrale } from '../../_shared/mission-carte/parcelle-cadastrale.ts';
import { chercherContourParcelle } from './conception.ts';
import { urlCadastre } from './extension.ts';
import { parcelleDepuisPhoto } from './photo-projet.ts';

const REEL = JSON.parse(readFileSync(new URL('../../_shared/mission-carte/__fixtures__/cadastre-reel.json', import.meta.url), 'utf8')) as Record<string, unknown>;
const AP0350 = REEL.ap0350_idu as { features: { geometry: unknown }[] };
const IDU = '64065000AP0350';
const URL_AP = 'https://apicarto.ign.fr/api/cadastre/parcelle?code_insee=64065&section=AP&numero=0350';
const voisine = { type: 'Feature', properties: { idu: 'FICTIF' }, geometry: { type: 'Polygon', coordinates: [[[-1.6251, 43.3463], [-1.6249, 43.3463], [-1.6249, 43.3465], [-1.6251, 43.3465], [-1.6251, 43.3463]]] } };

/** Double de fetch : parcelle AP0350 réelle (collecte du 02/12) par section, une voisine fictive par emprise, vide ailleurs. */
function double(o: { panne?: number } = {}) {
  const appels: string[] = [];
  let pannes = o.panne ?? 0;
  const f = (async (u: unknown) => {
    const url = String(u);
    appels.push(url);
    if (pannes > 0) { pannes--; return new Response('indisponible', { status: 503 }); }
    if (!url.startsWith('https://apicarto.ign.fr/api/cadastre/parcelle')) return new Response('[]', { status: 200 });
    const p = new URL(url).searchParams;
    const corps = p.has('geom') ? { type: 'FeatureCollection', features: [voisine] } : p.get('section') === 'AP' ? AP0350 : { type: 'FeatureCollection', features: [] };
    return new Response(JSON.stringify(corps), { status: 200, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  return { f, appels, cadastre: () => appels.filter((u) => u.includes('/api/cadastre/parcelle')).length };
}
const deuxEtages = <T>(fn: () => Promise<T>) => avecCacheCadastre(fn, { actif: true, requetes: true });

Deno.test('CM2 — clé : paramètres triés (M01, index.ts, extension : même demande = même clé) ; autres adresses non reconnues', () => {
  na.equal(cleRequeteCadastre(URL_AP), cleRequeteCadastre('https://apicarto.ign.fr/api/cadastre/parcelle?numero=0350&section=AP&code_insee=64065'));
  // Paris / Lyon / Marseille : extension (code_arr après code_insee) = M01 (code_arr après numero).
  na.equal(cleRequeteCadastre('https://apicarto.ign.fr/api/cadastre/parcelle?code_insee=69123&code_arr=383&section=EM&numero=0156'),
    cleRequeteCadastre('https://apicarto.ign.fr/api/cadastre/parcelle?code_insee=69123&section=EM&numero=0156&code_arr=383'));
  na.notEqual(cleRequeteCadastre(URL_AP), cleRequeteCadastre(URL_AP.replace('0350', '350')));
  na.equal(cleRequeteCadastre('https://geo.api.gouv.fr/communes?nom=ascain'), null);
  na.equal(cleRequeteCadastre('https://apicarto.ign.fr/api/gpu/zone-urba?geom=x'), null);
  na.equal(cleRequeteCadastre('pas une adresse'), null);
});

Deno.test('CM2 — éteint (ou premier étage seul) : chaque demande part, la réponse d’origine est rendue telle quelle', async () => {
  for (const o of [{ actif: false }, { actif: true }]) {
    const d = double();
    await avecCacheCadastre(async () => {
      const r1 = await d.f(URL_AP);
      const r2 = await requeteCadastre(URL_AP, () => Promise.resolve(r1));
      na.equal(r2, r1, 'même objet');
      await fetchCadastre(d.f)(URL_AP);
      await fetchCadastre(d.f)(URL_AP);
      na.equal(compteursRequetesCadastre(), null);
    }, o);
    na.equal(d.cadastre(), 3, JSON.stringify(o));
  }
  const d = double();
  await requeteCadastre(URL_AP, () => d.f(URL_AP)); await requeteCadastre(URL_AP, () => d.f(URL_AP));
  na.equal(d.cadastre(), 2, 'hors requête : demande directe');
});

Deno.test('CM2 — allumé : réussite gardée, Response neuve par appelant (copie), échecs jamais gardés, lecture en vol partagée', async () => {
  const d = double({ panne: 1 });
  await deuxEtages(async () => {
    const f = fetchCadastre(d.f);
    const panne = await f(URL_AP);
    na.equal(panne.status, 503, 'panne rendue telle quelle');
    const a = await f(URL_AP);
    const ja = await a.json() as { features: unknown[] };
    ja.features.length = 0;                                                  // retouche d'un appelant
    const b = await f(URL_AP.replace('code_insee=64065&section=AP&numero=0350', 'numero=0350&code_insee=64065&section=AP'));
    na.notEqual(b, a);
    na.equal(((await b.json()) as { features: unknown[] }).features.length, 1, 'la retouche n’atteint pas les autres');
    // Réponse vide (0 parcelle) : jamais gardée.
    const vide = URL_AP.replace('AP', 'ZZ');
    await f(vide); await f(vide);
    // Deux demandes simultanées : une seule part.
    const emprise = 'https://apicarto.ign.fr/api/cadastre/parcelle?geom=%7B%7D&_limit=50';
    const [x, y] = await Promise.all([f(emprise), f(emprise)]);
    na.deepEqual([x.status, y.status], [200, 200]);
    // Autre adresse : jamais par le magasin.
    await f('https://geo.api.gouv.fr/communes?nom=ascain'); await f('https://geo.api.gouv.fr/communes?nom=ascain');
    na.deepEqual(compteursRequetesCadastre(), { requetes: 5, evitees: 2 });
    na.deepEqual(compteursCadastre(), { lectures: 0, economisees: 0 }, 'compteurs du premier étage non touchés');
  });
  na.equal(d.cadastre(), 5, 'panne 1 + AP 1 + vide 2 + emprise 1');
  na.equal(d.appels.length, 7);
  // Exception (délai, réseau) : propagée, jamais gardée.
  let n = 0;
  await deuxEtages(async () => {
    await na.rejects(requeteCadastre(URL_AP, () => { n++; return Promise.reject(new Error('délai')); }));
    const r = await requeteCadastre(URL_AP, () => { n++; return Promise.resolve(new Response(JSON.stringify(AP0350), { status: 200 })); });
    na.equal(r.status, 200);
  });
  na.equal(n, 2);
});

Deno.test('CM2 — rien entre deux requêtes ni entre deux utilisateurs', async () => {
  const d = double();
  const lent = (async (u: unknown, i?: RequestInit) => { await new Promise((r) => setTimeout(r, 5)); return d.f(u as string, i); }) as typeof fetch;
  await Promise.all([1, 2].map(() => deuxEtages(async () => { await fetchCadastre(lent)(URL_AP); await fetchCadastre(lent)(URL_AP); })));
  na.equal(d.cadastre(), 2, 'une demande par requête');
  await deuxEtages(async () => { await fetchCadastre(d.f)(URL_AP); });
  na.equal(d.cadastre(), 3, 'requête suivante : nouvelle demande');
});

Deno.test('CM2 — M01 par référence (chercherReseau) puis contour puis extension : une seule demande de la parcelle, sorties identiques', async () => {
  const fetchOrigine = globalThis.fetch;
  const parcours = async (d: ReturnType<typeof double>) => {
    globalThis.fetch = d.f;
    try {
      const ref = lireReferenceCadastrale(`Étude de la parcelle ${IDU}`)!;
      const m01 = await resoudreReferenceCadastrale(ref, chercherReseau);
      const contour = await chercherContourParcelle(IDU, d.f);
      const ext = await (await fetchCadastre(d.f)(urlCadastre(IDU))).json();
      const photo = await parcelleDepuisPhoto({ lon: -1.62421, lat: 43.34669 }, null, d.f, 0);
      const photo2 = await parcelleDepuisPhoto({ lon: -1.62421, lat: 43.34669 }, null, d.f, 0);
      return JSON.stringify({ m01, contour, ext, photo, photo2 });
    } finally { globalThis.fetch = fetchOrigine; }
  };
  const e = double();
  const eteint = await avecCacheCadastre(() => parcours(e), { actif: false });
  const a = double();
  let c: unknown = null;
  const allume = await deuxEtages(async () => { const r = await parcours(a); c = compteursRequetesCadastre(); return r; });
  na.equal(allume, eteint, 'sorties identiques');
  console.log(`[CM2] M01 + contour + voisines + extension + photo ×2 : ${e.cadastre()} demandes éteint, ${a.cadastre()} allumé ; ${JSON.stringify(c)}`);
  // Éteint : M01 1 + contour 1 + voisines 1 + extension 1 + photo 2. Allumé : M01 1 + voisines 1 + photo 1.
  na.deepEqual([e.cadastre(), a.cadastre()], [6, 3]);
  na.deepEqual(c, { requetes: 3, evitees: 3 });
});
