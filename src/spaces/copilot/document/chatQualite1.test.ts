// src/spaces/copilot/document/chatQualite1.test.ts — CHAT-QUALITE-1 (constats de production du 04/12).
// Le document (« Analyse de parcelle », « Note d'analyse ») ne garde que la réponse finale : le texte écrit par le
// modèle AVANT ses appels d'outils, collé à la réponse (« …en parallèle.Voici… »), n'entre plus dans la Conclusion.
// node --test (npm test) : fonctions pures.
import assert from 'node:assert/strict';
import test from 'node:test';
import { construireDocumentReponse, estAnnonceAction, resumeChat, sansBrouillonOutils } from './documentModele.ts';

const SUITE = [
  '',
  '## 1. Risques naturels',
  '- Retrait-gonflement des argiles : aléa moyen.',
  '- Inondation : hors zone.',
  '',
  '## 2. Urbanisme',
  'Zone UC, emprise au sol 50 %.',
].join('\n');

// Textes réels copiés par Albé (exports du 04/12), tels qu'enregistrés : sans aucun séparateur.
const REEL_1 = 'Je commence par résoudre l\'adresse en parcelle cadastrale, puis j\'interroge les risques en parallèle.Voici l\'analyse des risques pour le 29 avenue Georges Mandel : le terrain est exposé à un aléa moyen de retrait-gonflement des argiles.';
const REEL_2 = 'Le géocodage n\'a pas trouvé la bonne parcelle (il a renvoyé une voie à Urrugne, pas la parcelle AI 0001 d\'Ascain). Je connais déjà l\'identifiant cadastral… Je l\'interroge directement.Voici l\'analyse complète de la parcelle AI 0001 à Ascain : constructible sous conditions.';
const REEL_3 = 'Pour constituer votre dossier banque, je vais d\'abord récupérer les données de marché nécessaires (prix au m², loyers) pour compléter le dossier.Voici votre dossier banque pour l\'acquisition : le financement de 878 750 € nécessite soit des co-emprunteurs, soit des revenus complémentaires non déclarés (loyers, dividendes).';

test('CHAT-QUALITE-1 · cas réel 1 (risques, avenue Georges Mandel) : la Conclusion commence par « Voici »', () => {
  const doc = construireDocumentReponse({ texte: REEL_1 + SUITE, question: 'Analyse les risques du 29 avenue Georges Mandel' });
  assert.ok(doc.conclusion.startsWith('Voici l\'analyse des risques pour le 29 avenue Georges Mandel'), doc.conclusion);
  assert.ok(!doc.conclusion.includes('Je commence par'));
  assert.ok(doc.conclusion.includes('aléa moyen de retrait-gonflement'));
  assert.equal(doc.sections.length, 2);
});

test('CHAT-QUALITE-1 · cas réel 2 (parcelle AI 0001 d’Ascain) : le brouillon du géocodage disparaît du document', () => {
  const doc = construireDocumentReponse({ texte: REEL_2 + SUITE, question: 'Analyse la parcelle AI 0001 à Ascain' });
  assert.equal(doc.type, 'Analyse de parcelle');
  assert.ok(doc.conclusion.startsWith('Voici l\'analyse complète de la parcelle AI 0001'), doc.conclusion);
  assert.ok(!/géocodage|Je l'interroge/.test(doc.conclusion));
  assert.ok(doc.conclusion.includes('constructible sous conditions'));
});

test('CHAT-QUALITE-1 · cas réel 3 (dossier banque) : réponse finale seule et formulation neutre', () => {
  const doc = construireDocumentReponse({ texte: REEL_3 + SUITE, question: 'Prépare mon dossier banque' });
  assert.ok(doc.conclusion.startsWith('Voici votre dossier banque'), doc.conclusion);
  assert.ok(!doc.conclusion.includes('je vais d\'abord récupérer'));
  assert.ok(!/non\s+d[ée]clar/i.test(doc.conclusion), doc.conclusion);
  assert.ok(doc.conclusion.includes('revenus complémentaires non mentionnés ici (loyers, dividendes)'));
  assert.ok(resumeChat(doc).startsWith('Voici votre dossier banque'));
});

test('CHAT-QUALITE-1 · messages séparés par le serveur (paragraphe) : même résultat', () => {
  const texte = 'Je commence par résoudre l\'adresse en parcelle cadastrale, puis j\'interroge les risques en parallèle.\n\nVoici l\'analyse des risques.' + SUITE;
  assert.ok(construireDocumentReponse({ texte }).conclusion.startsWith('Voici l\'analyse des risques.'));
});

test('CHAT-QUALITE-1 · aucun contenu utile perdu : réponse sans annonce, annonce seule, annonce de contenu', () => {
  const normal = 'Le terrain est constructible en R+3. La marge estimée est de **14 %**.' + SUITE;
  assert.equal(sansBrouillonOutils(normal), normal);
  // Rien d'autre qu'une annonce : le texte est gardé tel quel.
  const seul = 'Je vais récupérer les données de marché.';
  assert.equal(sansBrouillonOutils(seul), seul);
  // « Je détaille ci-dessous… » annonce le contenu de la réponse, pas un appel d'outil.
  const intro = 'Le terrain est constructible sous conditions. Je vérifie ci-dessous chaque règle du PLU.\n\nZone UC.' + SUITE;
  assert.equal(sansBrouillonOutils(intro), intro);
  // Une jonction sans annonce (« M.Dupont ») ne retire rien.
  const abrev = 'Rendez-vous chez M.Dupont demain.Voici le détail.' + SUITE;
  assert.equal(sansBrouillonOutils(abrev), abrev);
  // Une annonce dans une SECTION reste dans la section.
  const section = 'Voici la synthèse.\n\n## Détail\nJe vais récupérer les données.\nRésultat : 5 357 €/m².';
  assert.equal(sansBrouillonOutils(section), section);
});

test('CHAT-QUALITE-1 · estAnnonceAction : annonces d’outils reconnues, faits non', () => {
  assert.ok(estAnnonceAction('Je consulte la base des risques.'));
  assert.ok(estAnnonceAction('Laissez-moi vérifier le zonage.'));
  assert.ok(!estAnnonceAction('Voici l\'analyse.'));
  assert.ok(!estAnnonceAction('- Je vais récupérer les données.'));
  assert.ok(!estAnnonceAction('Le prix médian ressort à 5 357 €/m².'));
});
