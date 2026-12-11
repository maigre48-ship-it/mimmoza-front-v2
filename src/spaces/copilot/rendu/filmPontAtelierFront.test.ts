// src/spaces/copilot/rendu/filmPontAtelierFront.test.ts
// FILM-PONT-ATELIER-1 (D-FM-2) — rendu (serveur React, sans réseau ni navigateur ni modèle) du configurateur avec le bloc
// RÉEL de l'outil `mission_carte` (COPILOT_MISSION_FILM allumé, versions et scénario d'ESSAI) :
//   1. versions de l'Atelier proposées : « Version de l'Atelier 3D à filmer (obligatoire) », la plus récente pré-choisie ;
//   2. aucune version : M15 « Impossible ici », raison + consigne vers l'Atelier, case désactivée ;
//   3. bloc sans versions (source non branchée) : rien de plus qu'avant.
// Lancement (Windows) : node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/filmPontAtelierFront.test.ts
// VM Linux : ESBUILD_MODULE=<esbuild Linux>/lib/main.js node --import ./scripts/crochets-tests.mjs --test <ce fichier>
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
const { CONSIGNE_ATELIER_FILM } = await import('../../../../supabase/functions/_shared/mission-carte/configurateur.ts');
const { executerOutilMissionCarte } = await import('../../../../supabase/functions/copilot-chat/agent/mission-carte.ts');
const { avecMissionM07 } = await import('../../../../supabase/functions/copilot-chat/agent/mission-m07.ts');
const { avecMissionFilm } = await import('../../../../supabase/functions/copilot-chat/agent/mission-film.ts');
const { scenarioEssai } = await import('../../../../supabase/functions/_shared/mission-file/__outils__/filmFictif.ts');
const { cleVersionAtelier } = await import('../../../../supabase/functions/_shared/mission-file/versionsAtelier.ts');
const { ConfigurateurMission } = await import('./composants/ConfigurateurMission.tsx');
const { ContexteRendu } = await import('./contexte.ts');

type Bloc = Record<string, unknown> & { type: string };
const T0 = Date.UTC(2026, 11, 11, 9, 0, 0);
const U = '00000000-0000-4000-8000-00000000ef01';
const C = '00000000-0000-4000-8000-00000000ef0c';
const TOUT: Record<string, string> = { COPILOT_MISSION_FILM: 'actif', COPILOT_MISSION_M07: 'actif', COPILOT_MISSION_ASYNC: 'actif', COPILOT_MISSION_MOTEUR_DOSSIER: 'actif', PROJET_CORE_ACCEPTER_V2: '1', COPILOT_MISSION_FOND_SECRET: 'v'.repeat(40) };
const lire = (k: string) => TOUT[k];
const texte = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, '\'').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
const rendreConfig = (b: Bloc) => renderToStaticMarkup(createElement(ContexteRendu.Provider,
  { value: { envoyer: () => undefined, resoudreMedia: async () => null } }, createElement(ConfigurateurMission as never, { bloc: b } as never)));
const VERSIONS = [
  { conceptionId: C, n: 3, modeleRef: `${U}/${C}/modele-v3.mstudio.json`, creeLe: '2026-12-10T15:00:00Z', idu: '00000000ZZ0001', commune: 'Essai', resume: null },
  { conceptionId: C, n: 2, modeleRef: `${U}/${C}/modele-v2.mstudio.json`, creeLe: '2026-12-02T15:00:00Z', idu: '00000000ZZ0001', commune: 'Essai', resume: null },
];

async function blocReel(o: { versions?: typeof VERSIONS } = {}): Promise<Bloc> {
  const reel = {
    userId: U, lireSolde: () => Promise.resolve(50_000), creerPort: () => new PortFacturationMemoire(50_000, () => T0),
    executeurs: () => ({}), impossibles: [], prealables: () => ({}),
    fond: { lancer: () => Promise.reject(new Error('non appelé')), reprendre: () => Promise.resolve(null) },
  };
  const deps = avecMissionFilm(avecMissionM07({ maintenant: () => T0, nouvelId: () => 'mc-front-pont', reel } as never, lire), lire, {
    scenarios: () => Promise.resolve({ carte: { propositions: [scenarioEssai()], choisi: 0 }, messages: [] }),
    ...(o.versions ? { versions: () => Promise.resolve(o.versions!) } : {}),
  });
  const s = await executerOutilMissionCarte({ operation: 'devis', modules: ['M07', 'M15'] }, {}, deps);
  const r = validerMessageBlocs(JSON.parse(JSON.stringify(s.data!.mimmoza_blocs)));
  na.ok(r.ok && !r.erreurs.length, JSON.stringify(r.erreurs));
  return r.message!.blocs.find((b) => b.type === 'configurateur_mission') as unknown as Bloc;
}

test('versions proposées : « Version de l’Atelier 3D à filmer (obligatoire) », la plus récente pré-choisie, validation possible', async () => {
  const html = rendreConfig(await blocReel({ versions: VERSIONS }));
  const t = texte(html);
  na.match(html, /<li class="mzr-config__module mzr-config__module--disponible"><input id="[^"]*-M15"/);
  na.match(t, /Version de l’Atelier 3D à filmer \(obligatoire\)/);
  na.match(t, /Version 3 · parcelle 00000000ZZ0001 \(Essai\) \(la plus récente, proposée par défaut\)/);
  na.match(t, /Version 2 · parcelle 00000000ZZ0001 \(Essai\)/);
  na.match(t, /enregistrée le 10\/12\/2026/);
  na.match(html, new RegExp(`<input id="[^"]*-version-${cleVersionAtelier(C, 3)}" type="radio"[^>]*name="[^"]*-version"[^>]*checked=""`));
  na.doesNotMatch(html, new RegExp(`-version-${cleVersionAtelier(C, 2)}" type="radio"[^>]*checked=""`));
  na.doesNotMatch(t, /Choisissez la version de l’Atelier 3D/, 'défaut pré-choisi : validation possible');
  na.match(html, /<button type="button" class="mzr-bouton mzr-bouton--principal">Valider la mission<\/button>/, 'bouton actif');
});

test('aucune version : M15 « Impossible ici », raison et consigne vers l’Atelier, case désactivée, aucun choix de version', async () => {
  const html = rendreConfig(await blocReel({ versions: [] }));
  const t = texte(html);
  na.match(html, /<li class="mzr-config__module mzr-config__module--impossible"><input id="[^"]*-M15" type="checkbox" disabled=""/);
  na.match(t, /aucune version enregistrée dans l’Atelier 3D pour ce projet : enregistrez d’abord une version dans l’Atelier 3D\./);
  na.ok(t.includes(CONSIGNE_ATELIER_FILM), 'consigne vers l’Atelier');
  na.doesNotMatch(t, /Version de l’Atelier 3D à filmer/);
});

test('source de versions non branchée : rien de plus qu’avant (ni choix de version, ni consigne)', async () => {
  const t = texte(rendreConfig(await blocReel()));
  na.match(t, /Scénario du film \(obligatoire\)/);
  na.doesNotMatch(t, /Atelier 3D à filmer|Enregistrer cette version/);
});

// ── Aperçu visuel FACULTATIF (essai d'Albé) : FILM_PONT_APERCU=<dossier> écrit une page HTML autonome par rendu du
// configurateur (versions proposées ; aucune version). Sans la variable : rien n'est écrit (test sauté). Données d'ESSAI.
test('aperçu visuel facultatif (FILM_PONT_APERCU)', { skip: !process.env.FILM_PONT_APERCU }, async () => {
  const { mkdirSync, readFileSync, writeFileSync } = await import('node:fs');
  const dossier = process.env.FILM_PONT_APERCU!;
  mkdirSync(dossier, { recursive: true });
  const css = ['./rendu.css', './composants/configurateur.css'].map((f) => readFileSync(new URL(f, import.meta.url), 'utf8')).join('\n');
  const pages: [string, string][] = [
    ['1-configurateur-versions-atelier', rendreConfig(await blocReel({ versions: VERSIONS }))],
    ['2-configurateur-sans-version', rendreConfig(await blocReel({ versions: [] }))],
  ];
  for (const [nom, html] of pages) {
    writeFileSync(`${dossier}/${nom}.html`, `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>FILM-PONT-ATELIER-1 — ${nom}</title><style>${css}\nbody{font-family:system-ui,sans-serif;max-width:860px;margin:24px auto;padding:0 16px}</style></head><body><p><em>Aperçu de test (rendu serveur React, données d’ESSAI) — ${nom}</em></p>${html}</body></html>`);
  }
});
