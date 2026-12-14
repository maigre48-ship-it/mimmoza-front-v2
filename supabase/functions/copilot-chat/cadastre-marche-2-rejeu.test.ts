// supabase/functions/copilot-chat/cadastre-marche-2-rejeu.test.ts
// CADASTRE-MARCHE-2 (13/12/2026) — demandes au cadastre ÉCONOMISÉES par COPILOT_CADASTRE_CACHE sur un PARCOURS DE MISSION
// COMPLET (M01 → M13, pack faisabilité + M17 / M18) rejoué avec des doubles, parcelle désignée par sa référence
// cadastrale (M01 par API Carto, `chercherReseau`). Modules exécutés par les exécuteurs RÉELS (executeursReels,
// prealablesReels) ; outils du chat appelés comme la mission les appelle : synthese_urbanisme (executerSyntheseUrbanisme +
// sourcesUrbanisme d'index.ts), get_risks_georisques (toolRisksGeorisques via sourcesUrbanisme), get_dvf_comparables
// (toolDvfComparables d'index.ts). Le passage par REGISTRE / executerAvecParcelleReference n'est pas rejoué.
// Réseau : AUCUN (fetch remplacé). API Carto cadastre : réponses ENREGISTRÉES du banc (tests/parcours/fixtures/cadastre-api) ;
// parcelles voisines : une voisine FICTIVE ; tout autre service : réponse vide (double).
// Trois passages : éteint ; « avant » = premier étage seul (périmètre de GARDE-CHIFFRES-1) ; « après » = deux étages.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- index.ts est importé dynamiquement, sans types (test) */
// deno-lint-ignore-file no-explicit-any
import * as na from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { avecCacheCadastre, compteursCadastre, compteursRequetesCadastre } from '../_shared/geo/cadastreCache.ts';
import { executerSyntheseUrbanisme } from './agent/urbanisme.ts';
import { executeursReels, prealablesReels, type AppelerOutil, type SortieOutilChat } from './agent/mission-carte-reels.ts';
import { chercherReseau } from '../_shared/mission-carte/parcelle-cadastrale.ts';
import { basculerModule, devisDeSelection, selectionDuPack } from '../_shared/mission-carte/configurateur.ts';
import { PortFacturationMemoire, executerMission } from '../_shared/mission-carte/execution.ts';
import type { CodeModule } from '../_shared/billing/catalogue.ts';
import { construireSynthese } from '../_shared/urbanisme/synthese.ts';
import { blocContraintes } from '../_shared/urbanisme/bloc.ts';
import { FICTIF, pagesAscainUC, texteMarque } from '../_shared/urbanisme/fixtures/jeux.ts';
import { construireEtudeMarche } from '../_shared/marche/etudeMarche.ts';
import { GRANDE_VILLE_FICTIVE, SOURCE_FICTIVE, grandeVilleFictive } from '../_shared/marche/__fixtures__/dvf-fictif.ts';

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
// Doubles des fonctions internes qui portent un CALCUL (et non une lecture du cadastre), pour que la mission aille au bout :
// plu-reglement-v1 « synthese » = même calcul pur (construireSynthese + blocContraintes) ; dvf-comparables-v1 = étude
// FICTIVE (jeu « grande ville fictive » du dépôt). Aucune donnée réelle inventée : ces chiffres ne sont pas comparés.
const etudeFictive = () => construireEtudeMarche(grandeVilleFictive(), {
  centre: { lat: GRANDE_VILLE_FICTIVE.lat, lon: GRANDE_VILLE_FICTIVE.lon }, centreOrigine: 'point', rayonM: 1000, mois: 24,
  aujourdhui: '2026-12-02', moisDisponibles: 72, commune: { insee: GRANDE_VILLE_FICTIVE.insee, nom: 'FICTIF' }, source: SOURCE_FICTIVE, typeProjet: 'collectif',
});
globalThis.fetch = (async (u: unknown, init?: RequestInit) => {
  const url = String(u instanceof Request ? u.url : u);
  appels.push(url);
  if (url.endsWith('/double-plu_reglement')) {
    const corps = JSON.parse(String(init?.body ?? '{}'));
    const synthese = construireSynthese(corps.entree);
    return new Response(JSON.stringify({ statut: 'pret', synthese, bloc: blocContraintes(synthese) }), { status: 200 });
  }
  if (url.endsWith('/double-dvf')) return new Response(JSON.stringify({ status: 'ok', etude: etudeFictive(), comps: [], stats: null }), { status: 200 });
  if (url.startsWith('https://apicarto.ign.fr/api/cadastre/parcelle')) {
    const p = new URL(url).searchParams;
    const corps = p.has('section') ? REPONSES[cleUrl(url)]?.corps : { type: 'FeatureCollection', features: [voisineFictive] };
    return new Response(JSON.stringify(corps ?? { type: 'FeatureCollection', features: [] }), { status: 200 });
  }
  return new Response(JSON.stringify({ type: 'FeatureCollection', features: [] }), { status: 200 });
}) as typeof fetch;

const IDU = '64065000AP0350';
const T0 = Date.UTC(2026, 11, 13, 10, 0, 0);
const ctx: any = { vertical: 'promoteur', route: '/mimmozia' };
const journalOutils: string[] = [];
const appeler: AppelerOutil = async (nom, input): Promise<SortieOutilChat> => {
  journalOutils.push(nom);
  switch (nom) {
    case 'synthese_urbanisme': {
      // Sources d'index.ts (toutes leurs lectures du cadastre ont lieu) ; zonage et règlement remplacés APRÈS la lecture
      // par le jeu FICTIF « Ascain UC » du dépôt, pour que M06 ait des règles chiffrées (le GPU est un double vide).
      const s = index.sourcesUrbanisme(input, ctx);
      const sources = {
        ...s,
        zonage: async () => { await s.zonage(); return FICTIF.zonage('UC', '64065_PLU_20170712'); },
        reglement: async (lat: number, lon: number, zone: string | null) => {
          await s.reglement(lat, lon, zone);
          return FICTIF.reglementLu(texteMarque(pagesAscainUC()), { zone: 'UC', idurba: '64065_PLU_20170712', du_type: 'PLU', date: '2017-07-12', url: 'https://www.geoportail-urbanisme.gouv.fr/api/document/fictif/files/r.pdf' });
        },
      };
      return await executerSyntheseUrbanisme(input, sources, new Date(T0)) as SortieOutilChat;
    }
    case 'get_risks_georisques': return await index.sourcesUrbanisme(input, ctx).risques() as SortieOutilChat;
    case 'get_dvf_comparables': return await index.toolDvfComparables(input, ctx) as SortieOutilChat;
    default: return { status: 'error', message: `outil non rejoué : ${nom}` };
  }
};
const selection = (): CodeModule[] => basculerModule(basculerModule(selectionDuPack('faisabilite'), 'M17', true).selection, 'M18', true).selection as CodeModule[];
async function mission() {
  const sel = selection();
  const devis = devisDeSelection(sel, { maintenant: T0 });
  const validation = { missionId: 'mc-cm2', selection: sel, totalJetons: devis.total_jetons, versionGrille: devis.version_grille, empreinteCatalogue: devis.empreinte_catalogue, adresse: IDU, prixVenteHtM2: 5200 };
  const port = new PortFacturationMemoire(5000, () => T0);
  const r = await executerMission({
    devis, validation, port, maintenant: T0,
    executeurs: executeursReels({ appeler, adresse: IDU, chercherCadastre: chercherReseau }),
    prealables: prealablesReels(appeler, { repliEcln: true }),
  } as any);
  return { r, etats: sel.map((c) => [c, port.etat(c)?.statut ?? null]) };
}
const cadastre = () => appels.filter((u) => u.startsWith('https://apicarto.ign.fr/api/cadastre/parcelle'));
const sansHorodatage = (x: unknown) => JSON.stringify(x, (k, v) => (/duree|_ms$|date|horodat|genere/i.test(k) ? undefined : v));

Deno.test('CM2 rejeu — mission M01 → M13 par référence cadastrale : demandes au cadastre éteint / premier étage / deux étages, sorties identiques', async () => {
  try {
    appels.length = 0; journalOutils.length = 0;
    const eteint = await avecCacheCadastre(mission, { actif: false });
    const nEteint = cadastre().length;
    const outilsEteint = [...journalOutils];
    appels.length = 0;
    let c1: any = null;
    const avant = await avecCacheCadastre(async () => { const r = await mission(); c1 = compteursCadastre(); return r; }, { actif: true });
    const nAvant = cadastre().length;
    appels.length = 0;
    let c2: any = null, r2: any = null;
    const apres = await avecCacheCadastre(async () => { const r = await mission(); c2 = compteursCadastre(); r2 = compteursRequetesCadastre(); return r; }, { actif: true, requetes: true });
    const nApres = cadastre().length;
    console.log(`[CM2 rejeu] statut ${eteint.r.statut} · modules ${JSON.stringify(eteint.etats)} · outils ${outilsEteint.join(', ')}`);
    console.log(`[CM2 rejeu] demandes API Carto cadastre : éteint ${nEteint}, avant (premier étage) ${nAvant}, après (deux étages) ${nApres} ; premier étage ${JSON.stringify(c1)} / ${JSON.stringify(c2)} ; second étage ${JSON.stringify(r2)}`);
    console.log(`[CM2 rejeu] journal : ${eteint.r.journal.join(" | ")}`);
    console.log(`[CM2 rejeu] autres appels : ${[...new Set(appels.filter((u) => !u.includes("apicarto.ign.fr/api/cadastre")).map((u) => u.slice(0, 70)))].join(" | ")}`);
    console.log(`[CM2 rejeu] demandes après : ${cadastre().map((u) => decodeURIComponent(u.slice(45, 120))).join(' | ')}`);
    na.equal(sansHorodatage(avant), sansHorodatage(eteint), 'premier étage : mêmes sorties');
    na.equal(sansHorodatage(apres), sansHorodatage(eteint), 'deux étages : mêmes sorties');
    na.ok(outilsEteint.includes('synthese_urbanisme') && outilsEteint.includes('get_risks_georisques') && outilsEteint.includes('get_dvf_comparables'), 'M03, M04, M05 exécutés');
    na.deepEqual(eteint.etats.map(([, e]) => e), ['livre', 'livre', 'livre', 'livre', 'livre', 'livre', 'livre', 'livre'], 'parcours complet : tous les modules livrés');
    // Éteint : M01 (référence) 1 + centroïdes 4 + contour 1 + voisines 1. Premier étage : M01 1 + centroïde 1 + contour 1 +
    // voisines 1. Deux étages : la réponse lue par M01 sert au centroïde et au contour → M01 1 + voisines 1.
    na.deepEqual([nEteint, nAvant, nApres], [7, 4, 2]);
    na.deepEqual(c1, { lectures: 2, economisees: 3 }, 'premier étage inchangé');
    na.deepEqual(c2, c1, 'premier étage inchangé avec le second');
    na.deepEqual(r2, { requetes: 2, evitees: 2 });
  } finally {
    globalThis.fetch = fetchOrigine;
  }
});
