// IMAGES-4 — vente des images 4K FERMÉE : la carte « Commander en 4K » dit « Bientôt disponible » sans formulaire ni
// bouton de commande ; le panneau ne montre le bouton que vente OUVERTE ; client prudent (réponse explicite seulement).
// ESBUILD_MODULE=… node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/studio3d/images4VenteFermee.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { CarteCommandeImage } from './CarteCommandeImage.tsx';
import { clientCommandeImage, lireVente, type EtatCommande } from '../../../lib/studio/commandeImageLogique.ts';
import { memoriserCommande, type StockageSimple } from '../../../lib/studio/commandeImageParcours.ts';
import type { TravailStudio } from '../../../lib/studio/travauxLogique.ts';

const apercu = (): TravailStudio => ({
  id: 'a1', conversation_id: 'c1', type: 'image', statut: 'termine', progression: 100, etape: null,
  options: { vues: ['trois_quarts_gauche', 'face'], ambiance: 'jour', qualite: 'apercu' },
  resultat: {
    image_path: 'u/a1/0.jpg', qualite: 'apercu', avertissements: [], photomontage: null,
    images: [{ vue: 'trois_quarts_gauche', libelle: '3/4 gauche', jpeg_path: 'u/a1/0.jpg' }, { vue: 'face', libelle: 'Face', jpeg_path: 'u/a1/1.jpg' }],
  } as unknown as TravailStudio['resultat'],
  elements_omis: [], erreur: null, cree_le: '2026-12-03T09:00:00Z', maj_le: '2026-12-03T09:07:00Z', demarre_le: null, termine_le: null,
});
const RAISON = 'La commande d’images 4K pour la commercialisation sera bientôt disponible.';
const FERMEE = { ouverte: false, raison: RAISON, capacites: null };
const client = clientCommandeImage(async () => ({ ok: false, code: 'x', message: 'x' }));
const carte = (initial?: Parameters<typeof CarteCommandeImage>[0]['initial'], stockage: StockageSimple | null = null) => renderToStaticMarkup(createElement(CarteCommandeImage, {
  source: apercu(), client, lireSolde: async () => 5000, onFermer: () => {}, initial, stockage,
}));

test('lecture de la vente : seule une réponse explicite du serveur compte', () => {
  assert.deepEqual(lireVente({ ok: true, etape: 'capacites', ouverte: false, raison: RAISON, capacites: null }), FERMEE);
  assert.deepEqual(lireVente({ ok: true, ouverte: false }), { ouverte: false, raison: 'La commande d’images 4K sera bientôt disponible.', capacites: null });
  assert.deepEqual(lireVente({ ok: true, ouverte: true, capacites: null }), { ouverte: true, raison: null, capacites: null });
  assert.deepEqual(lireVente({ ok: true, ouverte: true, capacites: { vues: ['face'], ambiances: ['jour'] } })?.capacites, { vues: ['face'], ambiances: ['jour'] });
  assert.equal(lireVente({ ok: true, capacites: null }), null, 'fonction d’avant (sans « ouverte ») : inconnu');
  assert.equal(lireVente({ ok: false, code: 'reseau' }), null);
  assert.equal(lireVente(null), null);
});

test('client : vente() appelle l’action « capacites » ; panne réseau → inconnu', async () => {
  const recus: Record<string, unknown>[] = [];
  const c = clientCommandeImage(async (corps) => { recus.push(corps); return { ok: true, etape: 'capacites', ouverte: false, raison: RAISON, capacites: null }; });
  assert.deepEqual(await c.vente(), FERMEE);
  assert.deepEqual(recus, [{ action: 'capacites' }]);
  const panne = clientCommandeImage(async () => { throw new Error('hors ligne'); });
  assert.equal(await panne.vente(), null);
});

test('carte, vente fermée : « Bientôt disponible » + raison, AUCUN formulaire ni bouton de commande', () => {
  const h = carte({ vente: FERMEE });
  assert.match(h, /Bientôt disponible/);
  assert.ok(h.includes(RAISON));
  assert.doesNotMatch(h, /Voir le devis|Confirmer et réserver|type="checkbox"|Ambiance/);
  assert.equal((h.match(/<button/g) ?? []).length, 1, 'seul « Fermer » reste');
  assert.match(h, /aria-label="Fermer"/);
});

test('carte, vente ouverte : formulaire d’avant inchangé', () => {
  const h = carte({ vente: { ouverte: true, raison: null, capacites: null } });
  assert.doesNotMatch(h, /Bientôt disponible/);
  assert.match(h, /Voir le devis/);
});

test('carte, vente fermée mais commande déjà passée : elle reste suivie', () => {
  const etat: EtatCommande = { commandeId: '11111111-1111-4111-8111-111111111111', statut: 'soumise', final: false, texte: '', progression: null, jetonsFactures: null, jetonsRembourses: null, images: [], nature: null };
  const h = carte({ vente: FERMEE, etat });
  assert.doesNotMatch(h, /Bientôt disponible/);
  assert.match(h, /Annuler la commande/);
});

test('reprise d’une commande mémorisée : « suivre » dès le premier rendu (correctif ESLint set-state-in-effect)', () => {
  const m = new Map<string, string>();
  const stockage: StockageSimple = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, v); }, removeItem: (k) => { m.delete(k); } };
  assert.doesNotMatch(carte(undefined, stockage), /<fieldset[^>]*disabled/);
  memoriserCommande(stockage, 'a1', '11111111-1111-4111-8111-111111111111');
  assert.match(carte(undefined, stockage), /<fieldset[^>]*disabled/);
  const src = readFileSync(new URL('./CarteCommandeImage.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /setOccupe\('suivre'\)/);
});

test('panneau : « Commander en 4K » seulement si le serveur dit la vente ouverte', () => {
  const src = readFileSync(new URL('./FilmVisitePanel.tsx', import.meta.url), 'utf8');
  assert.match(src, /commandeImage\.vente\(\)\.then\(\(v\) => \{ if \(vivant\) setVenteOuverte\(v\?\.ouverte === true\); \}\)/);
  assert.match(src, /venteOuverte && peutCommanderImage\(t\)/);
  assert.match(src, /onCommanderImage=\{indispo \|\| !venteOuverte \? undefined : setCommandeSource\}/);
  assert.match(src, /useState\(false\);\n {2}useEffect/, 'fermé tant que le serveur n’a pas répondu');
});
