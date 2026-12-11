// src/spaces/copilot/rendu/pi5VersionImagesFront.test.ts
// PARCOURS-INTEGRATION-5 — DÉCISION ALBÉ 11/12 (D-FPA-3) : rendu (serveur React, sans réseau ni navigateur ni modèle) du
// configurateur avec le bloc RÉEL de l'outil `mission_carte` pour M14 seul (COPILOT_MISSION_IMAGES et COPILOT_MISSION_FILM
// allumés, versions d'ESSAI) : le choix de la version de l'Atelier est demandé « à rendre en images » ; textes du film
// inchangés quand M15 est coché (filmPontAtelierFront.test.ts).
// Lancement (Windows) : node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/pi5VersionImagesFront.test.ts
import { test } from 'node:test';
import * as na from 'node:assert/strict';
import * as module from 'node:module';

const RACINE_SHARED = new URL('../../../../supabase/functions/_shared/', import.meta.url).href;
module.registerHooks({
  resolve: (s, c, next) => (s.startsWith('@shared/') ? next(`${RACINE_SHARED}${s.slice('@shared/'.length)}.ts`, c)
    : s.endsWith('.css') ? { url: 'data:text/javascript,', shortCircuit: true }
    : next(s, c)),
});
// @ts-expect-error -- adaptateur .mjs sans déclaration de types (effet de bord seulement : Deno.*, npm:/jsr:/https:).
await import('../../../../supabase/functions/copilot-chat/__outils__/deno-node.mjs');

const { createElement } = await import('react');
const { renderToStaticMarkup } = await import('react-dom/server');
const { validerMessageBlocs } = await import('../../../../supabase/functions/_shared/conversation/blocs.ts');
const { PortFacturationMemoire } = await import('../../../../supabase/functions/_shared/mission-carte/execution.ts');
const { executerOutilMissionCarte } = await import('../../../../supabase/functions/copilot-chat/agent/mission-carte.ts');
const { avecMissionM07 } = await import('../../../../supabase/functions/copilot-chat/agent/mission-m07.ts');
const { avecMissionFilm } = await import('../../../../supabase/functions/copilot-chat/agent/mission-film.ts');
const { avecMissionImages } = await import('../../../../supabase/functions/copilot-chat/agent/mission-images.ts');
const { scenarioEssai } = await import('../../../../supabase/functions/_shared/mission-file/__outils__/filmFictif.ts');
const { cleVersionAtelier } = await import('../../../../supabase/functions/_shared/mission-file/versionsAtelier.ts');
const { ConfigurateurMission } = await import('./composants/ConfigurateurMission.tsx');
const { ContexteRendu } = await import('./contexte.ts');

type Bloc = Record<string, unknown> & { type: string };
const T0 = Date.UTC(2026, 11, 11, 9, 0, 0);
const U = '00000000-0000-4000-8000-0000000005f1';
const C = '00000000-0000-4000-8000-0000000005fc';
const TOUT: Record<string, string> = { COPILOT_MISSION_IMAGES: 'actif', COPILOT_MISSION_FILM: 'actif', COPILOT_MISSION_M07: 'actif', COPILOT_MISSION_ASYNC: 'actif', COPILOT_MISSION_MOTEUR_DOSSIER: 'actif', PROJET_CORE_ACCEPTER_V2: '1', COPILOT_MISSION_FOND_SECRET: 'v'.repeat(40) };
const lire = (k: string) => TOUT[k];
const texte = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, '\'').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
const rendreConfig = (b: Bloc) => renderToStaticMarkup(createElement(ContexteRendu.Provider,
  { value: { envoyer: () => undefined, resoudreMedia: async () => null } }, createElement(ConfigurateurMission as never, { bloc: b } as never)));
const VERSIONS = [
  { conceptionId: C, n: 3, modeleRef: `${U}/${C}/modele-v3.mstudio.json`, creeLe: '2026-12-10T15:00:00Z', idu: '00000000ZZ0001', commune: 'Essai', resume: null },
  { conceptionId: C, n: 2, modeleRef: `${U}/${C}/modele-v2.mstudio.json`, creeLe: '2026-12-02T15:00:00Z', idu: '00000000ZZ0001', commune: 'Essai', resume: null },
];

async function blocReel(modules: string[], versions?: typeof VERSIONS): Promise<Bloc> {
  const reel = {
    userId: U, lireSolde: () => Promise.resolve(50_000), creerPort: () => new PortFacturationMemoire(50_000, () => T0),
    executeurs: () => ({}), impossibles: [], prealables: () => ({}),
    fond: { lancer: () => Promise.reject(new Error('non appelé')), reprendre: () => Promise.resolve(null) },
  };
  const deps = avecMissionImages(avecMissionFilm(avecMissionM07({ maintenant: () => T0, nouvelId: () => 'mc-front-pi5', reel } as never, lire), lire, {
    scenarios: () => Promise.resolve({ carte: { propositions: [scenarioEssai()], choisi: 0 }, messages: [] }),
    ...(versions ? { versions: () => Promise.resolve(versions) } : {}),
  }), lire);
  const s = await executerOutilMissionCarte({ operation: 'devis', modules }, {}, deps);
  const r = validerMessageBlocs(JSON.parse(JSON.stringify(s.data!.mimmoza_blocs)));
  na.ok(r.ok && !r.erreurs.length, JSON.stringify(r.erreurs));
  return r.message!.blocs.find((b) => b.type === 'configurateur_mission') as unknown as Bloc;
}

test('M14 seul avec versions : « Version de l’Atelier 3D à rendre en images (obligatoire) », la plus récente pré-choisie, vues et validation possibles', async () => {
  const html = rendreConfig(await blocReel(['M07', 'M14'], VERSIONS));
  const t = texte(html);
  na.match(t, /Version de l’Atelier 3D à rendre en images \(obligatoire\)/);
  na.doesNotMatch(t, /à filmer/);
  na.match(t, /Vues des images \(obligatoire, 6 au plus\)/);
  na.match(html, new RegExp(`<input id="[^"]*-version-${cleVersionAtelier(C, 3)}" type="radio"[^>]*checked=""`));
  na.doesNotMatch(t, /Choisissez la version de l’Atelier 3D/);
  na.match(html, /<button type="button" class="mzr-bouton mzr-bouton--principal">Valider la mission<\/button>/, 'bouton actif');
});

test('M14 seul, source non branchée : aucun choix de version (affichage d’avant), vues seulement', async () => {
  const t = texte(rendreConfig(await blocReel(['M07', 'M14'])));
  na.match(t, /Vues des images/);
  na.doesNotMatch(t, /Version de l’Atelier 3D/);
});
