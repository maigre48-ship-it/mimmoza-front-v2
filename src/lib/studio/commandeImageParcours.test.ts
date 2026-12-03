// IMAGES-2 — règles pures de la carte « Commander en 4K ».
// ESBUILD_MODULE=… node --import ./scripts/crochets-tests.mjs --test src/lib/studio/commandeImageParcours.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ambianceDeDepart, bilanCommande, commandeMemorisee, devisPerime, formaterJetons, memoriserCommande, noteAmbiance, oublierCommande,
  peutCommanderImage, phraseExpiration, phraseSolde, vuesProposees,
} from './commandeImageParcours.ts';
import type { EtatCommande } from './commandeImageLogique.ts';
import type { TravailStudio } from './travauxLogique.ts';

const apercu = (maj: Partial<TravailStudio> = {}, resultat: Record<string, unknown> = {}): TravailStudio => ({
  id: 'a1', conversation_id: 'c1', type: 'image', statut: 'termine', progression: 100, etape: null,
  options: { vues: ['trois_quarts_gauche', 'face', 'hall'], ambiance: 'crepuscule', qualite: 'apercu' },
  resultat: {
    image_path: 'u/a1/0.jpg', qualite: 'apercu', avertissements: [], photomontage: null,
    images: [{ vue: 'trois_quarts_gauche', libelle: '3/4 gauche', jpeg_path: 'u/a1/0.jpg' }, { vue: 'face', libelle: 'Face', jpeg_path: 'u/a1/1.jpg' }, { vue: 'face', libelle: 'Face', jpeg_path: 'u/a1/2.jpg' }, { vue: 'hall', libelle: 'Hall', jpeg_path: 'u/a1/3.jpg' }],
    ...resultat,
  } as unknown as TravailStudio['resultat'],
  elements_omis: [], erreur: null, cree_le: '2026-12-03T09:00:00Z', maj_le: '2026-12-03T09:07:00Z', demarre_le: null, termine_le: null,
  ...maj,
});

const etat = (maj: Partial<EtatCommande>): EtatCommande => ({
  commandeId: '11111111-1111-4111-8111-111111111111', statut: 'soumise', final: false, texte: '', progression: null,
  jetonsFactures: null, jetonsRembourses: null, images: [], nature: null, ...maj,
});

test('seul un aperçu d’image terminé avec des vues produites se commande', () => {
  assert.equal(peutCommanderImage(apercu()), true);
  assert.equal(peutCommanderImage(apercu({ statut: 'en_cours' })), false);
  assert.equal(peutCommanderImage(apercu({}, { qualite: 'finale' })), false, 'une image déjà finale ne se recommande pas ici');
  assert.equal(peutCommanderImage(apercu({ type: 'film' })), false);
  assert.equal(peutCommanderImage(apercu({}, { images: [] })), false, 'aucune image produite : rien à vendre');
  assert.equal(peutCommanderImage(apercu({}, { photo_requise: { texte: 'photo' } })), false);
  assert.equal(peutCommanderImage(apercu({}, { images: [{ vue: 'hall', libelle: 'Hall', jpeg_path: 'x' }] })), false, 'vue non produisible en 4K');
});

test('vues proposées = vues réellement produites et produisibles, sans doublon ; ambiance de départ', () => {
  assert.deepEqual(vuesProposees(apercu()), ['trois_quarts_gauche', 'face']);
  assert.equal(ambianceDeDepart(apercu()), 'crepuscule');
  assert.equal(noteAmbiance(apercu()), null);
  const nuit = apercu({ options: { ambiance: 'nuit' } });
  assert.equal(ambianceDeDepart(nuit), 'jour');
  assert.match(noteAmbiance(nuit) ?? '', /n’est pas proposée/);
  assert.equal(ambianceDeDepart(apercu({ options: {} })), 'jour');
});

test('jetons, solde, expiration, devis périmé', () => {
  assert.equal(formaterJetons(1490), '1 490');
  assert.equal(formaterJetons(5900), '5 900');
  assert.equal(formaterJetons(12), '12');
  assert.deepEqual(phraseSolde(2000, 1490), { texte: 'Votre solde : 2 000 jetons. Après réservation : 510 jetons.', suffisant: true });
  assert.deepEqual(phraseSolde(1000, 1490), { texte: 'Votre solde : 1 000 jetons. Il manque 490 jetons pour cette commande.', suffisant: false });
  assert.equal(phraseSolde(null, 1490).suffisant, null, 'solde inconnu : rien n’est affirmé, rien n’est bloqué');
  assert.match(phraseExpiration('2026-12-04T10:05:00.000Z'), /^Devis valable jusqu’au \d\d\/12 à \d\d h 05\.$/);
  assert.equal(phraseExpiration('n’importe quoi'), '');
  const d = { jetonDevis: 'j', jetons: 2980, prixHtEur: 298, vues: ['face', 'trois_quarts_gauche'], ambiance: 'jour' as const, expireLe: '', texte: '', note: null };
  assert.equal(devisPerime(d, ['trois_quarts_gauche', 'face'], 'jour'), false, 'ordre des vues indifférent');
  assert.equal(devisPerime(d, ['face'], 'jour'), true);
  assert.equal(devisPerime(d, ['face', 'trois_quarts_gauche'], 'crepuscule'), true);
  assert.equal(devisPerime(null, ['face'], 'jour'), true);
});

test('bilan : livraison partielle (débit + reste rendu), échec et annulation remboursés, rien tant que ce n’est pas fini', () => {
  assert.equal(bilanCommande(etat({})), null);
  const img = { vue: 'face', libelle: 'Face', url: 'https://x/1', legende: 'Rendu du projet — non contractuel' };
  const livree = bilanCommande(etat({ statut: 'livree', final: true, jetonsFactures: 1490, jetonsRembourses: 1490, images: [img] }));
  assert.deepEqual(livree, { titre: 'Image livrée', ton: 'succes', lignes: ['1 490 jetons débités pour 1 image livrée.', '1 490 jetons vous ont été rendus (vues non produites).'] });
  const echec = bilanCommande(etat({ statut: 'echec', final: true, jetonsFactures: 0, jetonsRembourses: 2980 }));
  assert.deepEqual(echec, { titre: 'Aucune image livrée', ton: 'erreur', lignes: ['Vos 2 980 jetons vous ont été rendus.'] });
  const annulee = bilanCommande(etat({ statut: 'annulee', final: true, jetonsFactures: 0, jetonsRembourses: 1490 }));
  assert.equal(annulee?.titre, 'Commande annulée');
  assert.deepEqual(annulee?.lignes, ['Aucune image livrée.', 'Vos 1 490 jetons vous ont été rendus.']);
  // « livrée » sans image : jamais annoncé comme une livraison.
  assert.equal(bilanCommande(etat({ statut: 'livree', final: true, jetonsFactures: 0, jetonsRembourses: 1490 }))?.ton, 'erreur');
});

test('mémoire de la commande en cours (par aperçu), stockage absent ou en panne toléré', () => {
  const m = new Map<string, string>();
  const s = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
  const id = '11111111-1111-4111-8111-111111111111';
  assert.equal(commandeMemorisee(s, 'a1'), null);
  memoriserCommande(s, 'a1', id);
  assert.equal(commandeMemorisee(s, 'a1'), id);
  assert.equal(commandeMemorisee(s, 'a2'), null);
  m.set('mzia-commande-image:a3', 'pas-un-identifiant');
  assert.equal(commandeMemorisee(s, 'a3'), null);
  oublierCommande(s, 'a1');
  assert.equal(commandeMemorisee(s, 'a1'), null);
  const panne = { getItem: () => { throw new Error('x'); }, setItem: () => { throw new Error('x'); }, removeItem: () => { throw new Error('x'); } };
  assert.doesNotThrow(() => { memoriserCommande(panne, 'a1', id); oublierCommande(panne, 'a1'); });
  assert.equal(commandeMemorisee(panne, 'a1'), null);
  assert.equal(commandeMemorisee(null, 'a1'), null);
});
