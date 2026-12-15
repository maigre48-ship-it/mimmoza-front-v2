// src/spaces/copilot/rendu/imagesMissionFront.test.ts
// IMAGES-MISSION-1 — rendu (serveur React, sans réseau ni navigateur ni modèle) :
//   1. configurateur du chat avec le bloc RÉEL de l'outil `mission_carte` (COPILOT_MISSION_IMAGES allumé) : M14 disponible,
//      « Vues des images (obligatoire) », vue par défaut cochée, prix par vue ; même bloc SANS vues : rien de plus ;
//   2. section « Images du projet » du rapport de mission : livrées, partielles (vues non livrées remboursées avec leur
//      raison), en attente (7 jours), remboursées, échec, aperçu / chemin illisible, absent ; interrupteur du site éteint.
// Lancement (Windows) : node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/imagesMissionFront.test.ts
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
const { executerOutilMissionCarte } = await import('../../../../supabase/functions/copilot-chat/agent/mission-carte.ts');
const { avecMissionM07 } = await import('../../../../supabase/functions/copilot-chat/agent/mission-m07.ts');
const { avecMissionImages } = await import('../../../../supabase/functions/copilot-chat/agent/mission-images.ts');
const { ConfigurateurMission } = await import('./composants/ConfigurateurMission.tsx');
const { ContexteRendu } = await import('./contexte.ts');
const { SectionImagesMission } = await import('../agent/images/VueImagesMission.tsx');
const { PHRASE_ATTENTE_IMAGES, imagesMissionAffichable, vueImagesMission } = await import('../agent/images/imagesMissionLogique.ts');
const { MISSION_IMAGES_SITE_ACTIF, essaiLocalImagesActif, missionImagesSiteActif } = await import('../../../lib/studio/imagesSite.ts');

type Bloc = Record<string, unknown> & { type: string };
const T0 = Date.UTC(2026, 11, 11, 18, 0, 0);
const U = '00000000-0000-4000-8000-00000000ffff';
const TOUT: Record<string, string> = { COPILOT_MISSION_IMAGES: 'actif', COPILOT_MISSION_M07: 'actif', COPILOT_MISSION_ASYNC: 'actif', COPILOT_MISSION_MOTEUR_DOSSIER: 'actif', PROJET_CORE_ACCEPTER_V2: '1', COPILOT_MISSION_FOND_SECRET: 'v'.repeat(40) };
const lire = (k: string) => TOUT[k];
const texte = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, '\'').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
const rendreConfig = (b: Bloc) => renderToStaticMarkup(createElement(ContexteRendu.Provider,
  { value: { envoyer: () => undefined, resoudreMedia: async () => null } }, createElement(ConfigurateurMission as never, { bloc: b } as never)));

async function blocReel(): Promise<Bloc> {
  const reel = {
    userId: U, lireSolde: () => Promise.resolve(50_000), creerPort: () => new PortFacturationMemoire(50_000, () => T0),
    executeurs: () => ({}), impossibles: [], prealables: () => ({}),
    fond: { lancer: () => Promise.reject(new Error('non appelé')), reprendre: () => Promise.resolve(null) },
  };
  const deps = avecMissionImages(avecMissionM07({ maintenant: () => T0, nouvelId: () => 'mc-front-im', reel } as never, lire), lire);
  const s = await executerOutilMissionCarte({ operation: 'devis', modules: ['M07', 'M14'] }, {}, deps);
  const r = validerMessageBlocs(JSON.parse(JSON.stringify(s.data!.mimmoza_blocs)));
  na.ok(r.ok, JSON.stringify(r.erreurs));
  return r.message!.blocs.find((b) => b.type === 'configurateur_mission') as unknown as Bloc;
}

test('configurateur : M14 coché → « Vues des images (obligatoire) », 3/4 gauche cochée, prix par vue ; bloc sans vues : rien de plus', async () => {
  const b = await blocReel();
  const html = rendreConfig(b);
  const t = texte(html);
  na.match(html, /<li class="mzr-config__module mzr-config__module--disponible"><input id="[^"]*-M14"/);
  na.match(t, /Vues des images \(obligatoire, 6 au plus\)/);
  na.match(html, /<input id="[^"]*-vue-trois_quarts_gauche" type="checkbox" checked=""/);
  na.doesNotMatch(html, /-vue-hall"/, 'vue « bientôt » jamais proposée');
  na.match(t, /Balcon Produite si le projet a des balcons ou des loggias ; sinon refusée par la machine de rendu et remboursée\./);
  na.match(t, /Prix par vue ; seules les vues livrées en définition finale sont débitées\./);
  na.doesNotMatch(t, /Choisissez au moins une vue/);
  na.doesNotMatch(html, /disabled="">Valider la mission/);
  const sans: Bloc = { ...b };
  delete sans.vuesImages;
  delete sans.vuesImagesDefaut;
  na.doesNotMatch(rendreConfig(sans), /Vues des images/);
  // Aucune vue par défaut : alerte et bouton « Valider » inactif.
  const vide = rendreConfig({ ...b, vuesImagesDefaut: [] });
  na.match(texte(vide), /Choisissez au moins une vue pour pouvoir valider la mission\./);
  na.match(vide, /disabled="">Valider la mission/);
});

const A = U, J = '11111111-2222-4333-8444-666666666666';
const ligne = (o: Record<string, unknown> = {}) => ({ statut: 'livre', raison: null, jetons_rembourses: 0, jetons_debites: 4470, prix_jetons: 4470, ...o });
const suivi = (images: Record<string, unknown>) => ({ resultat: { donnees: { images: { travail_id: J, qualite: 'finale', livrees: [
  { vue: 'face', libelle: 'Face', jpeg_path: `${A}/${J}/image-face.jpg` }, { vue: 'aerienne', libelle: 'Vue aérienne', jpeg_path: `${A}/${J}/image-aerienne.jpg` },
], non_livrees: [], ...images } } } });
const LIENS = { [`${A}/${J}/image-face.jpg`]: 'https://essai.invalid/face.jpg?signe', [`${A}/${J}/image-aerienne.jpg`]: 'https://essai.invalid/aerienne.jpg?signe' };
const rendre = (vue: unknown, liens: unknown = LIENS) => renderToStaticMarkup(createElement(SectionImagesMission as never, { vue, liens } as never));

test('rapport : vues livrées en définition finale (URL signées, légende « Rendu du projet — non contractuel »)', () => {
  const v = vueImagesMission(ligne(), suivi({}));
  na.equal(v.etat, 'livre');
  const html = rendre(v);
  na.match(html, /<img src="https:\/\/essai\.invalid\/face\.jpg\?signe" alt="Face — Rendu du projet — non contractuel"/);
  na.match(texte(html), /Images du projet — prêtes/);
  na.match(texte(html), /Vue aérienne — Rendu du projet — non contractuel/);
  na.doesNotMatch(texte(html), /non livrées/);
  na.match(texte(rendre(v, null)), /Préparation du lien…/);
});

test('rapport : livraison PARTIELLE — vue non livrée remboursée avec sa raison et les jetons non débités', () => {
  const v = vueImagesMission(ligne({ jetons_debites: 2980, prix_jetons: 4470 }), suivi({ non_livrees: [{ vue: 'balcon', libelle: 'Balcon', raison: 'le projet n’a ni balcon ni loggia' }] }));
  na.ok(v.etat === 'livre' && v.jetonsRendus === 1490);
  const t = texte(rendre(v));
  na.match(t, /Vues non livrées, remboursées \(1\s490 jetons non débités\) : Balcon : le projet n’a ni balcon ni loggia/);
});

test('rapport : en attente (7 jours), remboursé motivé, échec, aperçu / chemin illisible : aucune image, absent : rien', () => {
  const enFile = vueImagesMission(ligne({ statut: 'en_cours' }), { travail: { id: J, etat: 'attente_moteur', libelle: 'en attente' } });
  na.ok(enFile.etat === 'attente' && enFile.phrase === PHRASE_ATTENTE_IMAGES);
  const t1 = texte(rendre(enFile, null));
  na.match(t1, /Images du projet — rendu en cours/);
  na.match(t1, /jusqu’à 7 jours/);
  na.match(t1, /chaque vue non livrée sous 7 jours vous est remboursée automatiquement/);
  na.match(texte(rendre(vueImagesMission(ligne({ statut: 'en_cours' }), { travail: { etat: 'en_cours', libelle: 'Rendu de l’image 2/3', progression: 40 } }), null)), /Rendu de l’image 2\/3 \(40 %\)/);
  const r = vueImagesMission(ligne({ statut: 'rembourse', raison: 'non livré en 7 jours (jamais pris par la machine de rendu)', jetons_rembourses: 4470, jetons_debites: 0 }), null);
  na.match(texte(rendre(r, null)), /Les images n’ont pas pu être livrées : non livré en 7 jours \(jamais pris par la machine de rendu\)\. Elles vous sont remboursées \(4\s470 jetons\)\./);
  na.equal(vueImagesMission(ligne({ statut: 'echec', raison: 'panne', jetons_rembourses: 0 }), null).etat, 'echec');
  na.equal(vueImagesMission(ligne(), suivi({ qualite: 'apercu' })).etat, 'livre_sans_lien');
  na.equal(vueImagesMission(ligne(), suivi({ livrees: [{ vue: 'face', jpeg_path: `${A}/${J}/../x.jpg` }] })).etat, 'livre_sans_lien');
  na.doesNotMatch(rendre(vueImagesMission(ligne(), null)), /<img/);
  na.equal(rendre(vueImagesMission(null, null)), '');
});

// TOUT-EN-LIGNE-1 (À VALIDER PAR ALBÉ) : hors essai local, la CONSTANTE seule décide.
test('interrupteur du site : la constante décide en production ; essai local seulement en développement', () => {
  na.equal(typeof MISSION_IMAGES_SITE_ACTIF, 'boolean');
  na.equal(missionImagesSiteActif(undefined), MISSION_IMAGES_SITE_ACTIF);
  na.equal(missionImagesSiteActif({ DEV: true, PROD: false, VITE_IMAGES_SITE_ESSAI_LOCAL: '1' }), true);
  na.equal(essaiLocalImagesActif({ DEV: true, PROD: true, VITE_IMAGES_SITE_ESSAI_LOCAL: '1' }), false);
  na.equal(essaiLocalImagesActif({ DEV: true, PROD: false, VITE_IMAGES_SITE_ESSAI_LOCAL: 'oui' }), false);
  na.equal(imagesMissionAffichable({ type: 'mission_carte' }, false), false);
  na.equal(imagesMissionAffichable({ type: 'mission_carte' }, true), true);
  na.equal(imagesMissionAffichable({ type: 'conception' }, true), false);
});
