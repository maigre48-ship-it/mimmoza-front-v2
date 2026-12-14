// src/spaces/copilot/studio3d/parcoursTerrain1.test.ts — PARCOURS-TERRAIN-1 (14/12/2026)
// Rendu de l'étape 1 dans la carte « Votre parcours » du chat quand la conversation connaît déjà la parcelle.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { calculerParcours, sourcesVides } from '../../../lib/studio/parcours.ts';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.resolve(ICI, '../../../..');
async function charger() {
  const require = createRequire(import.meta.url);
  const esbuild = require('esbuild') as typeof import('esbuild');
  const souches = { name: 'souches', setup(b: { onResolve: Function; onLoad: Function }) {
    b.onResolve({ filter: /lib\/studio\/travaux$|\/PhotoClientRue$/ }, (a: { path: string }) => ({ path: a.path, namespace: 'souche' }));
    b.onLoad({ filter: /.*/, namespace: 'souche' }, () => ({ contents: 'export const demanderCouverturePhotoRue = async () => ({ ok: false, raison: "x" }); export const PhotoClientRue = () => null;', loader: 'js' }));
  } };
  const r = await esbuild.build({
    stdin: { contents: "export * from './ParcoursGuide.tsx'; export * from './ReglagesParcours.tsx';", resolveDir: ICI, loader: 'ts' },
    bundle: true, write: false, format: 'esm', platform: 'node', jsx: 'automatic', alias: { '@': path.join(RACINE, 'src') },
    external: ['react', 'react-dom', 'react/jsx-runtime', 'lucide-react'], loader: { '.css': 'empty' }, logLevel: 'silent', plugins: [souches as never],
  });
  const dossier = path.join(RACINE, 'node_modules', '.cache', 'parcours-terrain-1');
  mkdirSync(dossier, { recursive: true });
  const fichier = path.join(dossier, 'Etapes.mjs');
  writeFileSync(fichier, r.outputFiles[0].text);
  const m = await import(pathToFileURL(fichier).href) as typeof import('./ParcoursGuide.tsx') & typeof import('./ReglagesParcours.tsx');
  const react = await import('react');
  const serveur = await import('react-dom/server');
  return { m, h: react.createElement, rendre: serveur.renderToStaticMarkup };
}
const texte = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;|&#39;/g, '’').replace(/&amp;/g, '&').replace(/[  ]/g, ' ').replace(/\s+/g, ' ');

const filAscain = [
  { id: 'u1', role: 'user', text: 'Je veux étudier la faisabilité d’un projet de logements sur la parcelle AP0350 à Ascain (64310)' },
  { id: 'a1', role: 'assistant', text: 'Parcelle trouvée.', toolCalls: [
    { name: 'get_parcelle_depuis_adresse', status: 'success', output: { status: 'ok', data: { adresse: { commune: 'Ascain' }, parcelle: { idu: '64065000AP0350', code_insee: '64065', contenance_m2: 1487 } } } },
    { name: 'get_etude_parcelle', status: 'success', output: { status: 'ok', data: { parcelle: { idu: '64065000AP0350', commune: 'Ascain', surface_m2: 1487 }, evidences: [] } } },
  ] },
];

test('rendu : parcelle connue → champ pré-rempli + « Confirmer cette parcelle (…) » + carte gardée + avertissement ; sans clic, rien n’est envoyé', async () => {
  (globalThis as { window?: unknown }).window = { localStorage: { getItem: () => null, setItem() {} }, addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; } };
  try {
    const { m, h, rendre } = await charger();
    const envois: string[] = [];
    const vide = calculerParcours(sourcesVides());
    const html = rendre(h(m.CarteParcours, { parcours: vide, onAction: () => undefined, reglage: (e) => m.reglageDeLEtape(e, { conversationId: 'c', messages: filAscain as never, onSend: (t) => { envois.push(t); }, dansLeChat: true, onOuvrirCarte: () => undefined }) }));
    const t = texte(html);
    assert.match(html, /value="64065000AP0350"/);
    assert.match(t, /Confirmer cette parcelle \(64065000AP0350, 1 487 m²\)/);
    assert.match(t, /Choisir sur la carte/);
    assert.match(t, /ne prouve pas le périmètre de toute la propriété/);
    assert.match(t, /Parcelle trouvée dans la conversation \(Ascain\)/);
    assert.doesNotMatch(t, /Envoyer à Mimmo/);
    assert.match(t, /1\. Terrain À faire/);
    assert.deepEqual(envois, []);
  } finally { delete (globalThis as { window?: unknown }).window; }
});

test('rendu : sans parcelle connue → étape 1 inchangée (champ vide, « Envoyer à Mimmo ») ; terrain fait → rien proposé', async () => {
  (globalThis as { window?: unknown }).window = { localStorage: { getItem: () => null, setItem() {} }, addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; } };
  try {
    const { m, h, rendre } = await charger();
    const vide = calculerParcours(sourcesVides());
    const sans = rendre(h(m.CarteParcours, { parcours: vide, onAction: () => undefined, reglage: (e) => m.reglageDeLEtape(e, { conversationId: 'c', messages: [filAscain[0]] as never, onSend: () => undefined, dansLeChat: true }) }));
    assert.match(texte(sans), /Envoyer à Mimmo/);
    assert.doesNotMatch(texte(sans), /Confirmer cette parcelle/);
    assert.doesNotMatch(sans, /value="64065000AP0350"/);
    const fait = calculerParcours({ ...sourcesVides(), terrain: 'AP0350 · Ascain' });
    const html = texte(rendre(h(m.CarteParcours, { parcours: fait, onAction: () => undefined, reglage: (e) => m.reglageDeLEtape(e, { conversationId: 'c', messages: filAscain as never, onSend: () => undefined, dansLeChat: true }) })));
    assert.doesNotMatch(html, /Confirmer cette parcelle/);
    assert.match(html, /1\. Terrain Fait/);
  } finally { delete (globalThis as { window?: unknown }).window; }
});
