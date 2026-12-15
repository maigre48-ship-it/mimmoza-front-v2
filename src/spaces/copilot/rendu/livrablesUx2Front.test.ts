// src/spaces/copilot/rendu/livrablesUx2Front.test.ts
// LIVRABLES-UX-2 — constat d'Albé à 18:55 (15/12) sur la mission à la carte d'Ascain (agent_missions a4f9f4c4…) : aucun
// « Voir dans la réponse », aucun « Voir le résultat », pas de « Ouvrir la maquette 3D » ; « Détail » ne dit que
// « Livrable livré et vérifié. ».
// Fixtures RÉELLES (SELECT du 15/12, outil Supabase) : la sortie de l'outil mission_carte telle que l'historique la relit
// (copilot_tool_calls 1dcd4dab…, colonnes id / tool_name / status / tool_output, comme fetchToolCalls de copilotClient.ts),
// blocs « Avancement » et « Livrables » VERBATIM, carte data.maquette_3d RÉELLE. Le message est reconstruit comme
// fetchMessages le fait après un rechargement de la page (status « complete », toolCalls relus) puis rendu EN ENTIER
// (extraction → RenduRiche → registre), sans appeler les composants à la main.
// Lancement : node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/livrablesUx2Front.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as module from 'node:module';
import { readFileSync } from 'node:fs';

const RACINE_SHARED = new URL('../../../../supabase/functions/_shared/', import.meta.url).href;
const RACINE_SRC = new URL('../../../', import.meta.url).href;
// Client Supabase du site remplacé par un objet vide (aucun réseau : médias et bilan retenu sont fournis au rendu).
const CLIENT_VIDE = `data:text/javascript,${encodeURIComponent('export const supabase = {};')}`;
const aliasSrc = (s: string, c: unknown, next: (s: string, c: unknown) => unknown) => {
  for (const ext of ['.ts', '.tsx', '/index.ts', '/index.tsx']) {
    try { return next(`${RACINE_SRC}${s.slice(2)}${ext}`, c); } catch { /* suivant */ }
  }
  return next(s, c);
};
/** Import d'un dossier (`./visionneuseIfc`) : son index, comme Vite. */
const dossier = (s: string, c: unknown, next: (s: string, c: unknown) => unknown) => {
  try { return next(s, c); } catch (e) {
    if ((e as { code?: string }).code !== 'ERR_UNSUPPORTED_DIR_IMPORT') throw e;
    for (const ext of ['/index.ts', '/index.tsx']) { try { return next(s + ext, c); } catch { /* suivant */ } }
    throw e;
  }
};
module.registerHooks({
  resolve: (s, c, next) => (s.startsWith('@shared/') ? next(`${RACINE_SHARED}${s.slice('@shared/'.length)}.ts`, c)
    : s === '@/lib/supabaseClient' ? { url: CLIENT_VIDE, shortCircuit: true }
    : s.startsWith('@/') ? aliasSrc(s, c, next as never) as never
    : s.endsWith('.css') ? { url: 'data:text/javascript,', shortCircuit: true }
    : dossier(s, c, next as never) as never),
});

const { createElement } = await import('react');
const { renderToStaticMarkup } = await import('react-dom/server');
const S = await import('./sectionsMission.ts');
const { estLivrableMission } = await import('./livrablesMission.ts');
const { extraireRendus } = await import('./extraction.ts');
const { RenduRiche } = await import('./RenduRiche.tsx');
const { cartesMaquette3D } = await import('../studio3d/carteMaquette3D.ts');
const { Etape, gestesEtape } = await import('./composants/ProgressionTaches.tsx');
const { gesteLivrableMission } = await import('./composants/GrilleLivrables.tsx');
const { ContexteRendu } = await import('./contexte.ts');

const lire = (f: string) => JSON.parse(readFileSync(new URL(`./__fixtures__/${f}`, import.meta.url), 'utf8'));
const FX = lire('mission-ascain-a4f9f4c4-blocs-2026-12-15.json');
const CARTE_PROD = lire('maquette3d-mission-ascain-2026-12-15.json');
const MISSION: string = FX.mission_id;
const UUID_AGENT: string = FX.agent_mission_id;

/** Message assistant tel que fetchMessages le rend après rechargement (ids des blocs éventuellement réécrits). */
function messageRecharge(reecrire: (id: string) => string = (id) => id, avecMaquette = true) {
  const blocs = JSON.parse(JSON.stringify(FX.mimmoza_blocs.blocs).split(MISSION).join('§')) as Record<string, unknown>[];
  const ids = (o: unknown): unknown => (Array.isArray(o) ? o.map(ids) : o && typeof o === 'object'
    ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, k === 'id' && typeof v === 'string' && v.includes('§') ? reecrire(v.replace('§', MISSION)) : ids(v)])) : o);
  const output = { status: 'ok', source: 'mission-carte', data: { kind: 'mission_carte_v1', operation: 'valider', mission_id: MISSION,
    mimmoza_blocs: { version: FX.mimmoza_blocs.version, blocs: ids(blocs) }, ...(avecMaquette ? { maquette_3d: CARTE_PROD } : {}) } };
  return { id: FX.message_id, role: 'assistant' as const, status: 'complete', text: 'La mission est exécutée — **7 modules livrés**.',
    toolCalls: [{ id: FX.tool_call_id, name: 'mission_carte', status: 'success', output }] };
}
const texte = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, '\'').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
const compter = (html: string, re: RegExp) => (html.match(re) ?? []).length;

/** Rendu complet d'un message rechargé, comme CopilotMessage (cartes de maquette des toolCalls, rendu riche). */
function rendre(m: ReturnType<typeof messageRecharge>) {
  const r = extraireRendus(m);
  assert.equal(r.erreurs.length, 0, JSON.stringify(r.erreurs));
  const maquettes = cartesMaquette3D(m.toolCalls);
  return texte(renderToStaticMarkup(createElement(RenduRiche as never, { rendus: r.rendus, maquettes, resoudreMedia: async () => null, lireBilanRetenu: async () => null } as never)));
}

test('B1 — identifiants RÉELS : préfixe « mc- » en production (piste n° 1 infirmée), UUID nu accepté aussi', () => {
  assert.match(MISSION, /^mc-[0-9a-f-]{36}$/, 'mission_id de la sortie réelle');
  for (const code of ['M01', 'M03', 'M04', 'M05', 'M06', 'M07', 'M13']) {
    assert.equal(S.codeModuleMission(`${MISSION}-${code}`), code);
    assert.equal(S.codeModuleMission(`${UUID_AGENT}-${code}`), code, 'UUID nu de agent_missions');
    assert.equal(estLivrableMission(`${UUID_AGENT}-${code}`), true);
  }
  assert.equal(S.codeModuleMission('7d0f2a4e-1111-4222-8333-444455556666'), null, 'livrable de projet : geste d’avant');
  assert.equal(S.codeModuleMission(`document-navigateur:dossier_banque:${UUID_AGENT}`), null);
  assert.equal(estLivrableMission('7d0f2a4e-1111-4222-8333-444455556666'), false);
});

test('B2 — message RECHARGÉ (historique) : la carte de la maquette M07 est relue dans copilot_tool_calls', () => {
  const m = messageRecharge();
  const cartes = cartesMaquette3D(m.toolCalls);
  assert.equal(cartes.length, 1);
  assert.ok(cartes[0].proposition, 'proposition de M07 lue (piste n° 2 : la sortie relue la porte)');
  assert.equal(S.carteMaquetteEnLigne(extraireRendus(m).rendus, cartes), cartes[0], 'bouton placé sous le bloc de M07');
});

test('B3 — rendu ENTIER du message réel : 6 « Voir dans la réponse », M07 ouvre la maquette, 7 « Voir le résultat »', () => {
  const html = rendre(messageRecharge());
  assert.equal(compter(html, /Voir dans la réponse ›/g), 6, html);
  assert.equal(compter(html, /Ouvrir la maquette 3D ›/g), 1, 'carte de livrable M07');
  assert.equal(compter(html, /Voir le résultat/g), 7, 'une par étape terminée');
  // Bouton sous le bloc de M07 (CarteMaquette3D) + bouton de l'étape M07 + indication de la carte M07.
  assert.ok(compter(html, /Ouvrir la maquette 3D/g) >= 3, html);
  assert.equal(compter(html, /data-mzr-section/g), 0, 'attribut retiré par texte()');
});

test('B4 — identifiants au format UUID nu (agent_missions.id) : mêmes boutons', () => {
  const html = rendre(messageRecharge((id) => id.replace(MISSION, UUID_AGENT)));
  assert.equal(compter(html, /Voir dans la réponse ›/g), 6);
  assert.equal(compter(html, /Ouvrir la maquette 3D ›/g), 1);
  assert.equal(compter(html, /Voir le résultat/g), 7);
});

test('B5 — identifiant de forme inconnue : le TITRE de la section suffit (le geste ne dépend plus de l’identifiant)', () => {
  const html = rendre(messageRecharge((id) => id.replace(MISSION, 'mission_x')));
  assert.equal(compter(html, /Voir dans la réponse ›/g), 6, html);
  assert.equal(compter(html, /Ouvrir la maquette 3D ›/g), 1);
  assert.equal(compter(html, /Voir le résultat/g), 7);
  // Sans carte de maquette : M07 défile jusqu'à son bloc.
  const sans = rendre(messageRecharge((id) => id, false));
  assert.equal(compter(sans, /Voir dans la réponse ›/g), 7);
  assert.equal(compter(sans, /Ouvrir la maquette 3D/g), 0);
});

test('B6 — « Détail » d’une étape livrée : le même geste est proposé (plus seulement « Livrable livré et vérifié. »)', () => {
  const sections = S.titresSections([FX.mimmoza_blocs]);
  const [carte] = cartesMaquette3D(messageRecharge().toolCalls);
  const etapes = FX.mimmoza_blocs.blocs[0].etapes as { id: string; libelle: string; statut: 'termine'; detail: string }[];
  const valeur = { resoudreMedia: async () => null, sections, maquettes: [carte] };
  const ouvert = (e: unknown) => texte(renderToStaticMarkup(createElement(ContexteRendu.Provider, { value: valeur }, createElement(Etape as never, { e, ouvertInitial: true } as never))));
  const m01 = ouvert(etapes[0]);
  assert.match(m01, /Masquer le détail Livrable livré et vérifié\. Afficher le résultat dans la réponse ›/);
  assert.doesNotMatch(m01, /Ouvrir la maquette/);
  const m07 = ouvert(etapes.find((e) => e.id.endsWith('-M07')));
  assert.match(m07, /Afficher le résultat dans la réponse › Ouvrir la maquette 3D/);
  assert.deepEqual(gestesEtape(etapes[5], sections, true), { voir: true, maquette: true });
  assert.deepEqual(gestesEtape({ ...etapes[5], statut: 'en_cours' }, sections, true), { voir: false, maquette: false });
  assert.deepEqual(gestesEtape({ id: 'job-1', libelle: 'Risques', statut: 'termine', jobId: 'j1' }, sections, true), { voir: false, maquette: false }, 'travail v_jobs : geste d’avant');
});

test('B7 — livrable de PROJET (version ou aperçu) : jamais détourné vers la réponse, même titre que la section', () => {
  const sections = S.titresSections([FX.mimmoza_blocs]);
  assert.equal(gesteLivrableMission({ id: '7d0f2a4e-1111-4222-8333-444455556666', titre: 'Étude de marché', versionSource: 'v3' }, false, sections), null);
  assert.equal(gesteLivrableMission({ id: 'liv-1', titre: 'Étude de marché', versionSource: null }, false, sections), 'section');
  assert.equal(gesteLivrableMission({ id: 'liv-1', titre: 'Plans', versionSource: null }, false, sections), null);
  assert.equal(gesteLivrableMission({ id: 'liv-7', titre: 'Maquette 3D et volumétrie', versionSource: null }, true, sections), 'maquette');
});
