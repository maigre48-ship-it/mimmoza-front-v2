// supabase/functions/copilot-chat/agent/chat-qualite-1.test.ts — CHAT-QUALITE-1 (constats de production du 04/12)
// deno test --no-check supabase/functions/copilot-chat/agent/chat-qualite-1.test.ts
// (sans Deno : node --experimental-transform-types --no-warnings
//    --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>)
import * as na from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { emetteurDeTour, joindreSegment, separateurSegments } from './segments-texte.ts';
import {
  CONSIGNE_FINANCEMENT_BANCAIRE, demandeFinancementBancaire, DUREE_MAX_HCSF_ANS, TAUX_EFFORT_MAX_HCSF_PCT,
} from './financement-bancaire.ts';
import {
  contientRevenusNonDeclares, neutraliserFormulationsBancaires,
} from '../../_shared/conversation/formulations-bancaires.ts';

const index = readFileSync(new URL('../index.ts', import.meta.url), 'utf8');

// Les trois cas réels : [texte écrit avant les appels d'outils, réponse finale].
const CAS_REELS: [string, string][] = [
  ['Je commence par résoudre l\'adresse en parcelle cadastrale, puis j\'interroge les risques en parallèle.',
    'Voici l\'analyse des risques pour le 29 avenue Georges Mandel.'],
  ['Le géocodage n\'a pas trouvé la bonne parcelle (il a renvoyé une voie à Urrugne, pas la parcelle AI 0001 d\'Ascain). Je connais déjà l\'identifiant cadastral. Je l\'interroge directement.',
    'Voici l\'analyse complète de la parcelle AI 0001.'],
  ['Pour constituer votre dossier banque, je vais d\'abord récupérer les données de marché nécessaires (prix, loyers) pour compléter le dossier.',
    'Voici votre dossier banque.'],
];

/** Simule le flux d'une réponse en deux tours (texte → outil → texte), comme runOrchestrator. */
function simulerDeuxTours(avant: string, apres: string): { flux: string; enregistre: string } {
  let flux = '';
  let enregistre = '';
  for (const segment of [avant, apres]) {
    const jeton = emetteurDeTour((d) => { flux += d; }, () => flux);
    // Le modèle diffuse son texte en plusieurs jetons.
    for (const morceau of segment.match(/.{1,7}/gs) ?? []) jeton(morceau);
    enregistre = joindreSegment(enregistre, segment);
  }
  return { flux, enregistre };
}

Deno.test('CHAT-QUALITE-1 · cas réels : le texte d’avant-outils et la réponse finale ne sont plus collés (flux et message)', () => {
  for (const [avant, apres] of CAS_REELS) {
    const { flux, enregistre } = simulerDeuxTours(avant, apres);
    na.equal(flux, `${avant}\n\n${apres}`);
    na.equal(enregistre, `${avant}\n\n${apres}`);
    na.ok(!/\.Voici/.test(flux) && !/\.Voici/.test(enregistre));
  }
});

Deno.test('CHAT-QUALITE-1 · séparateur : rien au début, rien après une ligne vide, une ligne après un retour à la ligne', () => {
  na.equal(separateurSegments(''), '');
  na.equal(separateurSegments('Texte.\n\n'), '');
  na.equal(separateurSegments('Texte.\n'), '\n');
  na.equal(separateurSegments('Texte.'), '\n\n');
  na.equal(joindreSegment('Texte.', ''), 'Texte.');
  na.equal(joindreSegment('', 'Voici.'), 'Voici.');
  // Un tour sans texte n'émet rien (pas de paragraphe vide).
  let flux = 'Déjà.';
  const jeton = emetteurDeTour((d) => { flux += d; }, () => flux);
  jeton('');
  na.equal(flux, 'Déjà.');
});

Deno.test('CHAT-QUALITE-1 · index.ts : les tours sont joints par joindreSegment et diffusés par emetteurDeTour', () => {
  na.ok(!index.includes("finalText += turn.textBlocks.join('\\n');"), 'concaténation brute des tours encore présente');
  na.ok(!index.includes("finalText += (finalText ? '\\n' : '') + finalTurn.textBlocks.join('\\n');"));
  na.ok(index.includes("finalText = joindreSegment(finalText, turn.textBlocks.join('\\n'));"));
  na.ok(index.includes("finalText = joindreSegment(finalText, finalTurn.textBlocks.join('\\n'));"));
  na.equal(index.split("onToken: emetteurDeTour((delta) => sse.send({ type: 'token', delta }), () => sse.texteDiffuse)").length - 1, 2);
  na.ok(!index.includes("onToken: (delta) => sse.send({ type: 'token', delta }),"), 'un tour diffuse encore sans séparateur');
});

// ── Dossier banque : formulation interdite « non déclarés » ──────────────────────────────────────────────────────
const PHRASE_REELLE = 'Le financement de 878 750 € nécessite soit des co-emprunteurs, soit des revenus complémentaires non déclarés (loyers, dividendes), soit un apport plus important.';

Deno.test('CHAT-QUALITE-1 · dossier banque : « revenus … non déclarés » devient « non mentionnés ici » (cas réel)', () => {
  na.ok(contientRevenusNonDeclares(PHRASE_REELLE));
  const neutre = neutraliserFormulationsBancaires(PHRASE_REELLE);
  na.ok(!/non\s+d[ée]clar/i.test(neutre), neutre);
  na.equal(neutre, 'Le financement de 878 750 € nécessite soit des co-emprunteurs, soit des revenus complémentaires non mentionnés ici (loyers, dividendes), soit un apport plus important.');
  na.equal(neutraliserFormulationsBancaires('des ressources non déclarée'), 'des ressources non mentionnée ici');
  na.equal(neutraliserFormulationsBancaires('Loyers non-déclarées'), 'Loyers non mentionnées ici');
});

Deno.test('CHAT-QUALITE-1 · « non déclaré » hors revenus est laissé tel quel', () => {
  for (const t of ['aucun logement social déclaré', 'Type non déclaré par le vendeur.', 'Surface non déclarée au cadastre.']) {
    na.equal(neutraliserFormulationsBancaires(t), t);
    na.ok(!contientRevenusNonDeclares(t));
  }
});

Deno.test('CHAT-QUALITE-1 · le message enregistré passe par le filet ; la consigne du tour s’ajoute aux demandes de financement', () => {
  na.ok(index.includes('finalText = neutraliserFormulationsBancaires(finalText);'));
  na.ok(index.includes('if (demandeFinancementBancaire(userText)) system = `${system}\\n\\n${CONSIGNE_FINANCEMENT_BANCAIRE}`;'));
  for (const q of ['Prépare-moi le dossier banque', 'Quel taux d’effort pour un prêt immobilier de 878 750 € ?', 'Ma capacité d\'emprunt ?',
    'Monte un dossier de financement', 'quelle mensualité sur 20 ans ?']) na.ok(demandeFinancementBancaire(q), q);
  for (const q of ['Analyse la parcelle AI 0001 à Ascain', 'Quels risques au 29 avenue Georges Mandel ?']) na.ok(!demandeFinancementBancaire(q), q);
});

Deno.test('CHAT-QUALITE-1 · consigne : jamais « non déclarés », formulation neutre, assurance explicite, norme HCSF', () => {
  const c = CONSIGNE_FINANCEMENT_BANCAIRE;
  na.ok(c.includes('N’écris jamais « revenus non déclarés »'));
  na.ok(c.includes('revenus non mentionnés ici (loyers, dividendes…)'));
  na.ok(c.includes('« hors assurance emprunteur »'));
  na.ok(c.includes('hypothèse'));
  na.equal(TAUX_EFFORT_MAX_HCSF_PCT, 35);
  na.equal(DUREE_MAX_HCSF_ANS, 25);
  na.ok(c.includes('35 % ASSURANCE COMPRISE') && c.includes('25 ans'));
});
