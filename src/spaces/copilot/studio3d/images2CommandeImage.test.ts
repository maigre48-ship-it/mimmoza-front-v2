// IMAGES-2 — carte « Commander en 4K » (rendu serveur, sans navigateur) et bouton de l'historique des rendus.
// ESBUILD_MODULE=… node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/studio3d/images2CommandeImage.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { CarteCommandeImage } from './CarteCommandeImage.tsx';
import { HistoriqueRendus } from './HistoriqueRendus.tsx';
import { clientCommandeImage, type EtatCommande } from '../../../lib/studio/commandeImageLogique.ts';
import type { TravailStudio } from '../../../lib/studio/travauxLogique.ts';

const apercu = (maj: Partial<TravailStudio> = {}, qualite = 'apercu'): TravailStudio => ({
  id: 'a1', conversation_id: 'c1', type: 'image', statut: 'termine', progression: 100, etape: null,
  options: { vues: ['trois_quarts_gauche', 'face'], ambiance: 'fin_de_journee', qualite },
  resultat: {
    image_path: 'u/a1/0.jpg', qualite, avertissements: [], photomontage: null,
    images: [{ vue: 'trois_quarts_gauche', libelle: '3/4 gauche', jpeg_path: 'u/a1/0.jpg' }, { vue: 'face', libelle: 'Face', jpeg_path: 'u/a1/1.jpg' }],
  } as unknown as TravailStudio['resultat'],
  elements_omis: [], erreur: null, cree_le: '2026-12-03T09:00:00Z', maj_le: '2026-12-03T09:07:00Z', demarre_le: null, termine_le: null,
  ...maj,
});

const appels: Record<string, unknown>[] = [];
const client = clientCommandeImage(async (c) => { appels.push(c); return { ok: false, code: 'x', message: 'x' }; });
const carte = (initial?: Parameters<typeof CarteCommandeImage>[0]['initial']) => renderToStaticMarkup(createElement(CarteCommandeImage, {
  source: apercu(), client, lireSolde: async () => 5000, onFermer: () => {}, initial,
}));
const etat = (maj: Partial<EtatCommande>): EtatCommande => ({
  commandeId: '11111111-1111-4111-8111-111111111111', statut: 'soumise', final: false, texte: '', progression: null,
  jetonsFactures: null, jetonsRembourses: null, images: [], nature: null, ...maj,
});

test('choix : vues produites par l’aperçu cochées, ambiance de l’aperçu, aucun prix inventé, aucun appel au rendu', () => {
  const h = carte();
  assert.match(h, /Version 4K pour la commercialisation/);
  assert.equal((h.match(/type="checkbox" checked=""/g) ?? []).length, 2);
  assert.match(h, /3\/4 gauche/); assert.match(h, /Face/);
  assert.match(h, /aria-pressed="true" class="is-actif">Fin de journée/);
  assert.match(h, /Voir le devis/);
  assert.doesNotMatch(h, /jetons/, 'aucun prix avant le devis du serveur');
  assert.equal(appels.length, 0, 'le rendu de la carte n’appelle pas le serveur');
  assert.doesNotMatch(h, /RunPod|Supabase|Unreal|Blender|BFL/);
});

test('devis : prix en jetons et € HT, solde après réservation, règles de débit, légende, accord explicite exigé', () => {
  const devis = { jetonDevis: 'j.s', jetons: 2980, prixHtEur: 298, vues: ['trois_quarts_gauche', 'face'], ambiance: 'fin_de_journee' as const, expireLe: '2026-12-04T10:00:00.000Z', texte: '', note: null };
  const h = carte({ devis, solde: 5000 });
  assert.match(h, /<b>2 980 jetons<\/b> <span>\(298 € HT\)<\/span>/);
  assert.match(h, /Votre solde : 5 000 jetons\. Après réservation : 2 020 jetons\./);
  assert.match(h, /seules les vues livrées sont débitées/);
  assert.match(h, /tous les jetons vous sont rendus/);
  assert.match(h, /« Rendu du projet — non contractuel »/);
  assert.match(h, /J’accepte que 2 980 jetons soient réservés/);
  assert.match(h, /<button type="button" class="is-primaire" disabled="">Confirmer et réserver 2 980 jetons<\/button>/, 'désactivé tant que la case n’est pas cochée');
  const pauvre = carte({ devis, solde: 1000 });
  assert.match(pauvre, /class="mzia-commande__alerte">Votre solde : 1 000 jetons\. Il manque 1 980 jetons/);
});

test('suivi : avancement, réservation rappelée, annulation proposée ; fin : images légendées, nature, débit et remboursement', () => {
  const s = carte({ etat: etat({ texte: 'Rendu en cours (40 %).', progression: 40, jetonsReserves: 2980, soldeRestant: 2020 }) });
  assert.match(s, /Rendu en cours \(40 %\)\./);
  assert.match(s, /<progress max="100" value="40">/);
  assert.match(s, /2 980 jetons réservés · solde restant : 2 020 jetons/);
  assert.match(s, /Annuler la commande/);
  assert.doesNotMatch(s, /Voir le devis/);

  const img = { vue: 'face', libelle: 'Face', url: 'https://stockage.example/signe/face.jpg', legende: 'Rendu du projet — non contractuel' };
  const f = carte({ etat: etat({ statut: 'livree', final: true, jetonsFactures: 1490, jetonsRembourses: 1490, images: [img], nature: 'Image de synthèse calculée à partir de la maquette 3D du projet : ce n’est pas une photographie.' }) });
  assert.match(f, /Image livrée/);
  assert.match(f, /alt="Face — Rendu du projet — non contractuel"/);
  assert.match(f, /<figcaption>Face — Rendu du projet — non contractuel<\/figcaption>/);
  assert.match(f, /ce n’est pas une photographie/);
  assert.match(f, /1 490 jetons débités pour 1 image livrée\./);
  assert.match(f, /1 490 jetons vous ont été rendus \(vues non produites\)\./);
  assert.equal((f.match(/<img /g) ?? []).length, 1, 'seules les images de la livraison sont montrées');
  assert.doesNotMatch(f, /Annuler la commande/);

  const e = carte({ etat: etat({ statut: 'echec', final: true, jetonsFactures: 0, jetonsRembourses: 2980 }) });
  assert.match(e, /Aucune image livrée/);
  assert.match(e, /Vos 2 980 jetons vous ont été rendus\./);
  assert.doesNotMatch(e, /<img /);
  assert.match(e, /Nouvelle commande/);
});

test('historique : « Commander en 4K » seulement sur un aperçu d’image terminé, et seulement si l’action est branchée', () => {
  const actions = { onVoirFilm: () => {}, onVoirImage: () => {}, onCopierLien: () => {} };
  const avec = renderToStaticMarkup(createElement(HistoriqueRendus, { ...actions, travaux: [apercu()], onCommanderImage: () => {} }));
  assert.match(avec, /Commander en 4K/);
  const finale = renderToStaticMarkup(createElement(HistoriqueRendus, { ...actions, travaux: [apercu({ id: 'f1' }, 'finale')], onCommanderImage: () => {} }));
  assert.doesNotMatch(finale, /Commander en 4K/);
  const sans = renderToStaticMarkup(createElement(HistoriqueRendus, { ...actions, travaux: [apercu()] }));
  assert.doesNotMatch(sans, /Commander en 4K/, 'sans branchement : historique inchangé');
});
