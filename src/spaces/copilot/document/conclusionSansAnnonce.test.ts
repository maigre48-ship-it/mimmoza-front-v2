// src/spaces/copilot/document/conclusionSansAnnonce.test.ts — BANQUE-DECLENCHEMENT-1 (09/12/2026).
// Constat de production : « Prépare-moi un dossier banque pour… » → la « Conclusion » en tête du document montrait
// « Je commence par résoudre l'adresse en parcelle cadastrale, puis j'enchaîne avec… ». La conclusion n'est jamais une
// annonce de travail ; sans conclusion de tête, « Ce qu'il faut retenir » (même règle que la bulle).
// Textes FICTIFS reproduisant la structure du message réel (titres identiques, données inventées).
import assert from 'node:assert/strict';
import test from 'node:test';
import { conclusionSansAnnonce, construireDocumentReponse, resumeChat } from './documentModele.ts';

const ANNONCE = "Je commence par résoudre l'adresse en parcelle cadastrale, puis j'enchaîne avec l'étude complète et l'analyse de marché.";
const RETENIR = "La parcelle **99999000AB0001** est en zone UA ; le marché local est actif (120 ventes DVF, médiane 5 000 €/m²).";
const TITRES = ['Périmètre de l’étude', '1. Identité et ancrage', '2. Contraintes réglementaires et risques', '4. Données économiques', '5. Verdict, limites et première action'];
const CORPS = TITRES.map((t) => `## ${t}\n- **Potentiel — niveau attribué par le moteur** : intermediaire\n- **Commune** : Villefictive`).join('\n\n')
  + `\n\n## Ce qu'il faut retenir\n\n${RETENIR}\n\n## La prochaine action\n\nDemander un certificat d'urbanisme.`;
const doc = (texte: string) => construireDocumentReponse({ texte, question: 'Prépare-moi un dossier banque pour le 12 rue des Essais, 99999 Villefictive' });

test('structure du message du 09/12 : Conclusion = « Ce qu’il faut retenir », ni annonce ni liste brute du moteur', () => {
  for (const sep of ['\n\n', '\n', '']) {
    const d = doc(ANNONCE + sep + CORPS);
    assert.equal(d.conclusion, RETENIR, JSON.stringify(sep));
    assert.ok(!d.sections.some((s) => /retenir/i.test(s.titre)), 'section reprise en conclusion, pas répétée');
    assert.ok(d.sections.some((s) => /Verdict/.test(s.titre)), 'le verdict du moteur reste une section');
    assert.equal(resumeChat(d), RETENIR);
  }
});

test('annonces que l’ancien filtre de tête laissait passer : jamais en Conclusion', () => {
  for (const tete of [
    `${ANNONCE} Voici le rapport :`,
    "Parcelle trouvée. Je passe maintenant à l'étude de marché.",
    "Je lance les analyses suivantes : cadastre, PLU et marché.",
    `${ANNONCE}\n\nJe m'occupe ensuite du marché.`,
  ]) {
    const d = doc(`${tete}\n\n${CORPS}`);
    assert.doesNotMatch(d.conclusion, /^(?:Je |J['’]|Parcelle trouvée)/, tete);
    assert.doesNotMatch(d.conclusion, /je (?:commence|passe|lance|m'occupe)/i, tete);
  }
});

test('conclusionSansAnnonce : phrases de tête retirées, contenu gardé ; rien que des annonces → vide', () => {
  assert.equal(conclusionSansAnnonce(`${ANNONCE} La zone UA autorise R+4.`), 'La zone UA autorise R+4.');
  assert.equal(conclusionSansAnnonce(ANNONCE), '');
  assert.equal(conclusionSansAnnonce(`${ANNONCE}\n\nJe complète avec le détail des PPR.`), '');
  assert.equal(conclusionSansAnnonce('- Je lance : non\n- Zone UA'), '- Je lance : non\n- Zone UA', 'liste gardée telle quelle');
  // « Voici… » présente la réponse : gardé (tests CHAT-QUALITE-1 inchangés).
  assert.equal(conclusionSansAnnonce("Voici l'analyse des risques. Aléa moyen."), "Voici l'analyse des risques. Aléa moyen.");
  assert.equal(conclusionSansAnnonce('Le terrain est constructible. Je recommande un géomètre.'), 'Le terrain est constructible. Je recommande un géomètre.');
});

test('rien que des annonces et aucune section « Ce qu’il faut retenir » : pas d’encadré Conclusion', () => {
  const d = doc(`${ANNONCE}\n\n## Détail\n\n${'Texte de contenu. '.repeat(60)}`);
  assert.equal(d.conclusion, '');
});

test('comportement d’avant quand la tête porte une vraie conclusion', () => {
  const d = doc(`Le terrain est constructible en R+3.\n\n${CORPS}`);
  assert.equal(d.conclusion, 'Le terrain est constructible en R+3.');
  assert.ok(d.sections.some((s) => /retenir/i.test(s.titre)), '« Ce qu’il faut retenir » reste une section');
});
