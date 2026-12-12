import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BROUILLON_MAX, BROUILLONS_MAX, CLE_ACCUEIL, CLE_NOUVELLE, CLE_STOCKAGE_REPRISE, DUREE_REPRISE_MS,
  lireBrouillon, lireEtat, noterBrouillon, noterConversation, oublierConversation, propositionReprise,
  repriseSessionActive, texteApresChangement, type Stockage,
} from './repriseSession';

function memoire(): Stockage & { m: Map<string, string>; ecritures: number } {
  const m = new Map<string, string>();
  const s = {
    m, ecritures: 0,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => { s.ecritures += 1; m.set(k, v); },
    removeItem: (k: string) => { m.delete(k); },
  };
  return s;
}
const A = 'utilisateur-a', B = 'utilisateur-b';
const C1 = '11111111-1111-4111-8111-111111111111', C2 = '22222222-2222-4222-8222-222222222222';
const T0 = 1_800_000_000_000;

test('interrupteur éteint par défaut', () => {
  assert.equal(repriseSessionActive(undefined), false);
  assert.equal(repriseSessionActive({ VITE_CHAT_REPRISE_SESSION: 'true' }), false);
  assert.equal(repriseSessionActive({ VITE_CHAT_REPRISE_SESSION: 'actif' }), true);
});

test('brouillon : survit au rechargement, s’efface quand le champ est vidé (envoi)', () => {
  const s = memoire();
  noterBrouillon(s, A, CLE_ACCUEIL, 'Étudie le terrain 12 rue', T0);
  assert.equal(lireBrouillon(s, A, CLE_ACCUEIL, T0 + 1000), 'Étudie le terrain 12 rue');
  noterBrouillon(s, A, CLE_ACCUEIL, '', T0 + 2000);
  assert.equal(lireBrouillon(s, A, CLE_ACCUEIL, T0 + 3000), '');
  assert.equal(s.m.has(CLE_STOCKAGE_REPRISE), false, 'plus rien à garder → entrée retirée');
  const avant = s.ecritures;
  noterBrouillon(s, A, CLE_ACCUEIL, '', T0 + 4000);
  assert.equal(s.ecritures, avant, 'champ vide sans brouillon : aucune écriture');
});

test('ordinateur partagé : un autre utilisateur ne lit jamais le brouillon ni la conversation du précédent', () => {
  const s = memoire();
  noterBrouillon(s, A, CLE_ACCUEIL, 'secret de A', T0);
  noterConversation(s, A, C1, T0);
  assert.equal(lireBrouillon(s, B, CLE_ACCUEIL, T0), '');
  assert.equal(lireEtat(s, B, T0).derniere, null);
  noterBrouillon(s, B, CLE_ACCUEIL, 'texte de B', T0);
  assert.equal(lireBrouillon(s, A, CLE_ACCUEIL, T0), '', 'l’écriture de B a effacé les données de A');
  assert.equal(lireBrouillon(s, '', CLE_ACCUEIL, T0), '');
});

test('péremption 7 jours, longueur bornée, 20 brouillons au plus, clés inconnues ignorées', () => {
  const s = memoire();
  noterBrouillon(s, A, C1, 'x'.repeat(BROUILLON_MAX + 50), T0);
  assert.equal(lireBrouillon(s, A, C1, T0).length, BROUILLON_MAX);
  assert.equal(lireBrouillon(s, A, C1, T0 + DUREE_REPRISE_MS + 1), '');
  noterBrouillon(s, A, 'pas-une-cle', 'x', T0);
  assert.equal(lireBrouillon(s, A, 'pas-une-cle', T0), '');
  for (let i = 0; i < BROUILLONS_MAX + 5; i++) {
    noterBrouillon(s, A, `${String(i).padStart(8, '0')}-1111-4111-8111-111111111111`, `b${i}`, T0 + i);
  }
  assert.equal(Object.keys(lireEtat(s, A, T0 + 100).brouillons).length, BROUILLONS_MAX);
  assert.equal(lireBrouillon(s, A, `${String(0).padStart(8, '0')}-1111-4111-8111-111111111111`, T0 + 100), '', 'le plus ancien part');
});

test('stockage illisible ou absent : rien ne casse', () => {
  const s = memoire();
  s.m.set(CLE_STOCKAGE_REPRISE, '{pas du json');
  assert.equal(lireBrouillon(s, A, CLE_ACCUEIL, T0), '');
  assert.equal(lireBrouillon(null, A, CLE_ACCUEIL, T0), '');
  noterBrouillon(null, A, CLE_ACCUEIL, 'x', T0);
  const casse: Stockage = { getItem: () => null, setItem: () => { throw new Error('quota'); }, removeItem: () => undefined };
  assert.doesNotThrow(() => noterBrouillon(casse, A, CLE_ACCUEIL, 'x', T0));
});

test('proposition de reprise : seulement une conversation de la liste relue en base, non archivée, rien d’ouvert', () => {
  const s = memoire();
  noterConversation(s, A, C1, T0);
  const e = lireEtat(s, A, T0 + 1000);
  const liste = [{ id: C1, title: '  Ascain — faisabilité  ' }, { id: C2, title: '' }];
  assert.deepEqual(propositionReprise(e, liste, null), { id: C1, titre: 'Ascain — faisabilité' });
  assert.equal(propositionReprise(e, liste, C2), null, 'une conversation est déjà ouverte');
  assert.equal(propositionReprise(e, [{ id: C2, title: 'x' }], null), null, 'absente de la liste (supprimée, autre compte)');
  assert.equal(propositionReprise(e, [{ id: C1, title: 'x', archived: true }], null), null);
  noterConversation(s, A, C2, T0 + 2000);
  assert.deepEqual(propositionReprise(lireEtat(s, A, T0 + 3000), liste, null), { id: C2, titre: 'Conversation sans titre' });
  oublierConversation(s, A, T0 + 4000);
  assert.equal(propositionReprise(lireEtat(s, A, T0 + 5000), liste, null), null);
  noterConversation(s, A, 'pas-un-uuid', T0);
  assert.equal(lireEtat(s, A, T0).derniere, null);
});

test('changement de clé : nouvelle conversation → identifiant garde le texte ; sinon brouillon de la clé', () => {
  assert.equal(texteApresChangement(CLE_NOUVELLE, 'je tape encore', ''), 'je tape encore');
  assert.equal(texteApresChangement(CLE_NOUVELLE, 'je tape', 'brouillon stocké'), 'brouillon stocké');
  assert.equal(texteApresChangement(C1, 'texte de C1', ''), '', 'on change de conversation : le texte de C1 ne suit pas');
  assert.equal(texteApresChangement(C1, 'texte de C1', 'texte de C2'), 'texte de C2');
  assert.equal(texteApresChangement(null, '', 'restauré'), 'restauré');
  assert.equal(texteApresChangement(null, 'déjà là', 'restauré'), 'déjà là');
});
