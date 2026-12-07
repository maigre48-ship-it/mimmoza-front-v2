// src/spaces/copilot/document/chatFiabilite2.test.ts — CHAT-FIABILITE-2 (constat de production n° 5 du 07/12).
// Bulles Paris et Ascain : « Je commence par résoudre l'adresse… » / « Je lance l'étude des risques… » puis « Ouvrir le
// document ▸ 4 sections ». La réponse finale existait bien (document) ; le résumé de la bulle doit en montrer l'essentiel
// (« Ce qu'il faut retenir »), jamais l'annonce de travail ni la phrase de présentation « Voici l'analyse… ».
// node --test (npm test) : fonctions pures. Textes réels : evals/copilot/fiabilite/fixtures/production-0712.ts.
import assert from 'node:assert/strict';
import test from 'node:test';
import { construireDocumentReponse, estAnnonceAction, resumeChat, sansBrouillonOutils } from './documentModele.ts';
import { TETE_MONTREUIL, TEXTE_ASCAIN, TEXTE_PARIS } from '../../../../evals/copilot/fiabilite/fixtures/production-0712.ts';

const resume = (texte: string) => resumeChat(construireDocumentReponse({ texte, question: 'Quels sont les risques ?' }));

test('Paris (réel) : la bulle reprend « Ce qu’il faut retenir », pas « Je complète… »', () => {
  const r = resume(TEXTE_PARIS);
  assert.match(r, /^Aucun score global de sécurité n'est calculable/);
  assert.doesNotMatch(r, /^(?:Je |Voici )/);
});

test('Ascain (réel) : la bulle reprend le signal dominant, pas « Voici l’analyse complète… »', () => {
  const r = resume(TEXTE_ASCAIN);
  assert.match(r, /^Le signal dominant est l'\*\*inondation\*\*/);
});

test('annonces de travail reconnues : « Je complète… », « je dois d’abord résoudre… »', () => {
  assert.equal(estAnnonceAction('Je complète avec le détail des PPR applicables sur la commune.'), true);
  assert.equal(estAnnonceAction("Pour le 10 rue de Paris à Montreuil, je dois d'abord résoudre l'adresse en parcelle cadastrale, puis interroger les risques."), true);
  assert.doesNotMatch(sansBrouillonOutils(TETE_MONTREUIL), /Ascain/);
  assert.match(sansBrouillonOutils(TETE_MONTREUIL), /^La BAN ne reconnaît pas le numéro/);
});

test('sans changement quand la conclusion commence par du contenu (comportement d’avant)', () => {
  const t = "La parcelle est constructible sous conditions. Le PLU impose 50 % d'emprise.\n\n## Ce qu'il faut retenir\n\nAutre chose.\n\n## Détail\n\n" + 'x '.repeat(800);
  assert.match(resume(t), /^La parcelle est constructible sous conditions\./);
  // Sans section d'essentiel, la présentation « Voici… » est sautée au profit du paragraphe suivant.
  const v = "Voici l'analyse de la parcelle.\n\nLa zone UC autorise 12 m de hauteur.\n\n## Détail\n\n" + 'y '.repeat(800);
  assert.match(resume(v), /^La zone UC autorise 12 m de hauteur\./);
});
