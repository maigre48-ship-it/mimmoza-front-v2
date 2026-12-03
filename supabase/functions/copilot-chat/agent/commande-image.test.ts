// supabase/functions/copilot-chat/agent/commande-image.test.ts
// INTEGRATION-7 — commande d'images de commercialisation depuis le chat (interrupteur COPILOT_COMMANDE_IMAGES).
// Transport FICTIF (aucun réseau) : on vérifie le parcours devis → accord explicite dans une requête SUIVANTE →
// confirmation, l'identité (jamais dans le corps : seul le JWT transmis par index.ts fait foi) et l'interrupteur.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
import * as na from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  accordExplicite, commandeImagePertinente, commandeImagesActive, COUT_APERCU_AVEC_COMMANDE, executerOutilCommandeImage,
  OUTIL_COMMANDE_IMAGE, outilsCommandeImage,
} from './commande-image.ts';

const ALLUME = (k: string) => (k === 'COPILOT_COMMANDE_IMAGES' ? 'actif' : undefined);
const ETEINT = (_k: string) => undefined;
const SOURCE = '5b5b5b5b-0000-4000-8000-000000000001';

function transport() {
  const appels: Record<string, unknown>[] = [];
  const appeler = async (corps: Record<string, unknown>) => {
    appels.push(corps);
    if (corps.action === 'devis') return { statut: 200, corps: { ok: true, etape: 'devis', jeton_devis: 'JETON.SIGNE', devis: { jetons: 1490, prix_ht_eur: 149, vues: ['rue'], ambiance: 'jour', expire_le: '2026-12-04T10:00:00Z' }, texte: 'Devis : 1 vue, 1 490 jetons.' } };
    if (corps.action === 'confirmer') return { statut: 200, corps: { ok: true, etape: 'commande', commande_id: 'c1', statut: 'soumise', jetons_reserves: 1490, solde_restant: 10, texte: 'Commande enregistrée.' } };
    if (corps.action === 'suivre') return { statut: 200, corps: { ok: true, etape: 'suivi', commande_id: 'c1', statut: 'soumise', texte: 'Rendu en cours.' } };
    return { statut: 402, corps: { ok: false, code: 'solde_insuffisant', message: 'Solde insuffisant.' } };
  };
  return { appels, appeler };
}

Deno.test('interrupteur ÉTEINT : aucun outil, jamais pertinent ; allumé seulement avec « actif »', () => {
  na.deepEqual(outilsCommandeImage(ETEINT), []);
  na.equal(commandeImagesActive(ETEINT), false);
  na.equal(commandeImagesActive((k) => (k === 'COPILOT_COMMANDE_IMAGES' ? 'oui' : undefined)), false);
  na.equal(commandeImagePertinente(['je veux des images 4K'], ETEINT), false);
  na.equal(outilsCommandeImage(ALLUME)[0]!.name, OUTIL_COMMANDE_IMAGE);
  na.equal(commandeImagePertinente(['Je voudrais les images de commercialisation'], ALLUME), true);
  na.match(COUT_APERCU_AVEC_COMMANDE, /se commandent ensuite en jetons/);
  na.doesNotMatch(COUT_APERCU_AVEC_COMMANDE, /ne sont pas facturés/);
});

Deno.test('accord explicite : lu dans le message, sans question ni réserve', () => {
  for (const t of ['oui', 'Oui, je commande', 'ok go', 'je confirme', 'd’accord']) na.equal(accordExplicite(t), true, t);
  for (const t of ['', 'oui mais combien ?', 'non', 'ok pas maintenant', 'fais un devis', 'attends']) na.equal(accordExplicite(t), false, t);
});

Deno.test('devis puis confirmation dans la MÊME requête : refusée, rien réservé ; requête suivante sans accord : refusée', async () => {
  const t = transport();
  const tour1 = {};
  const d = await executerOutilCommandeImage({ operation: 'devis', source_travail_id: SOURCE, vues: ['rue'] }, { appeler: t.appeler, texteRecu: 'oui je veux une image', tour: tour1, conversationId: 'conv' });
  na.equal(d.status, 'confirmation_requise');
  na.equal(Object.keys(d.data!)[0], 'jeton_devis', 'jeton en tête');
  const c1 = await executerOutilCommandeImage({ operation: 'confirmer', jeton_devis: 'JETON.SIGNE' }, { appeler: t.appeler, texteRecu: 'oui je veux une image', tour: tour1, conversationId: 'conv' });
  na.equal(c1.status, 'error');
  na.match(c1.message!, /même message/);
  const c2 = await executerOutilCommandeImage({ operation: 'confirmer', jeton_devis: 'JETON.SIGNE' }, { appeler: t.appeler, texteRecu: 'combien de temps ?', tour: {}, conversationId: 'conv' });
  na.equal(c2.status, 'error');
  na.match(c2.message!, /pas d’accord explicite/);
  na.deepEqual(t.appels.map((a) => a.action), ['devis'], 'aucun appel de confirmation n’est parti');
});

Deno.test('accord explicite au message suivant : confirmation transmise, AUCUNE identité dans le corps', async () => {
  const t = transport();
  await executerOutilCommandeImage({ operation: 'devis', source_travail_id: SOURCE, vues: ['rue'], ambiance: 'jour' }, { appeler: t.appeler, texteRecu: 'une image de commercialisation', tour: {}, conversationId: 'conv' });
  const c = await executerOutilCommandeImage({ operation: 'confirmer', jeton_devis: 'JETON.SIGNE' }, { appeler: t.appeler, texteRecu: 'Oui, je commande', tour: {}, conversationId: 'conv' });
  na.equal(c.status, 'ok');
  na.equal(c.data!.commande_id, 'c1');
  for (const a of t.appels) for (const k of Object.keys(a)) na.ok(!/user|uid|utilisateur/i.test(k), `clé d’identité interdite dans le corps : ${k}`);
  na.deepEqual(t.appels[1], { action: 'confirmer', jeton_devis: 'JETON.SIGNE' });
});

Deno.test('sans session : aucun appel ; annulation seulement demandée par l’utilisateur ; refus 402 dit en français', async () => {
  const s = await executerOutilCommandeImage({ operation: 'devis', source_travail_id: SOURCE, vues: ['rue'] }, { appeler: null, texteRecu: 'image', tour: {}, conversationId: null });
  na.equal(s.status, 'error');
  na.match(s.message!, /Session requise/);
  const t = transport();
  const a = await executerOutilCommandeImage({ operation: 'annuler', commande_id: 'c1' }, { appeler: t.appeler, texteRecu: 'et alors ?', tour: {}, conversationId: null });
  na.match(a.message!, /Annulation refusée/);
  na.equal(t.appels.length, 0);
  const b = await executerOutilCommandeImage({ operation: 'annuler', commande_id: 'c1' }, { appeler: t.appeler, texteRecu: 'annule la commande', tour: {}, conversationId: null });
  na.equal(b.status, 'error');
  na.match(b.message!, /solde de jetons insuffisant/);
});

Deno.test('câblage index.ts : JWT de l’utilisateur transmis tel quel, interrupteur revérifié, aucun nouvel appel de executeTool', () => {
  const index = readFileSync(new URL('../index.ts', import.meta.url), 'utf8');
  const debut = index.indexOf('if (name === OUTIL_COMMANDE_IMAGE && commandeImagesActive((k) => Deno.env.get(k))) {');
  na.ok(debut > 0, 'point d’entrée unique, derrière l’interrupteur');
  const bloc = index.slice(debut, index.indexOf('// CONFIG-1 (interrupteur COPILOT_MISSION_CARTE)', debut));
  na.ok(bloc.length > 200);
  na.doesNotMatch(index, /case OUTIL_COMMANDE_IMAGE|case 'commander_image'/, 'aucun case nouveau (complétude du registre éteint inchangée)');
  na.match(bloc, /auth\?\.userId && auth\.authHeader/);
  na.match(bloc, /headers: \{ Authorization: authHeader, apikey: getSupabasePublishableKey\(\)/);
  na.doesNotMatch(bloc, /getSupabaseServiceRoleKey|getAdmin|executeTool\(|ctx\.user|missionUserId/);
  na.match(index, /\.\.\.outilsCommandeImage\(\(k\) => Deno\.env\.get\(k\)\),/);
});

Deno.test('devis d’aperçu (studio.ts) : phrase remplacée SEULEMENT interrupteur allumé et pour une image', () => {
  const studio = readFileSync(new URL('./studio.ts', import.meta.url), 'utf8');
  na.match(studio, /cout_jetons: env\.commandeImages && type === 'image' \? COUT_APERCU_AVEC_COMMANDE\s*: 'Aucun jeton débité pour ce rendu : les rendus ne sont pas facturés aujourd’hui/);
  const index = readFileSync(new URL('../index.ts', import.meta.url), 'utf8');
  na.match(index, /\.\.\.\(commandeImagesActive\(\(k\) => Deno\.env\.get\(k\)\) \? \{ commandeImages: true \} : \{\}\),/);
});
