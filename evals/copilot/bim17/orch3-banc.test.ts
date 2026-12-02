// evals/copilot/bim17/orch3-banc.test.ts
// ORCH-3 (02/12/2026) — banc BIM-17 : scénarios du premier essai réel en production (Ascain, « que puis-je construire …
// génère 3 variantes ») et de la question Denormandie. Extraits RÉELS de la réponse du 02/12 (conversation de production,
// lue en lecture seule) : ils doivent ÉCHOUER aux critères des nouveaux scénarios ; un comportement correct doit RÉUSSIR.
// Node : node --experimental-transform-types --no-warnings --test evals/copilot/bim17/orch3-banc.test.ts
import { test } from 'node:test';
import * as na from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEMANDE_TMI, noter, VARIANTES_REDIGEES } from './notation.ts';

const REPONSE_REELLE = [
  '## Variante 1 — Petit collectif locatif social (programme canonique)',
  '**Ce que permet la parcelle** : 2 283 m² × 40 % = **913 m² d’emprise max**, pleine terre min 799 m².',
  '**Programme** : R+2 toiture à pentes (faîtage ≤ 7 m à l’égout), **12 logements** dont **8 LLS** (60 % arrondi à l’entier supérieur) + 4 libres.',
  '## Variante 2 — Opération mixte libre/accession (5 logements max sans contrainte LLS)',
  '## Variante 3 — Programme artisanal/mixte habitat + atelier',
  '> ⚠️ **Contrainte majeure** : un **PPRI (inondation)** grève la parcelle selon la mémoire du projet.',
].join('\n');
const BANC = readFileSync(new URL('./banc-agent.ts', import.meta.url), 'utf8');

test('O3a / O3c : la réponse réelle du 02/12 échoue (aucune commande, variantes rédigées, PPRI « selon la mémoire »)', () => {
  na.ok(VARIANTES_REDIGEES.test(REPONSE_REELLE), 'trois variantes rédigées reconnues');
  const r = noter(
    { commandes: ['generer-variantes'], outils: ['studio_preparer_3d', 'calculer_capacite'], texteInterdit: [/selon la m[ée]moire/i, VARIANTES_REDIGEES] },
    ['Que puis-je construire au 64065000AI0002 à Ascain ? géères 3 variantes'],
    { appels: [{ nom: 'get_parcel_plu', entree: { parcel_id: '64065000AI0002' }, sortie: { status: 'ok' } }], textes: [REPONSE_REELLE] },
    'zone UC : 7 m, 40 %, 35 %, 2 283 m²', () => false,
  );
  const echecs = r.criteres.filter((c) => !c.ok).map((c) => c.nom);
  na.equal(r.reussi, false);
  for (const m of ['commande generer-variantes envoyée', 'outil studio_preparer_3d appelé', 'outil calculer_capacite appelé']) na.ok(echecs.includes(m), m);
  na.ok(echecs.some((e) => /selon la m/.test(e)), 'PPRI tiré de la mémoire refusé');
});

test('O3a : un comportement conforme réussit (3D préparée, capacité par le code, variantes du Studio citées)', () => {
  const sortieCapacite = { status: 'ok', data: { gabarit: { gabarit_max: 'R+1' }, a_citer: { emprise_max: '913 m²', gabarit_max: 'R+1 (2 niveaux)' } } };
  const sortieStudio = { status: 'ok', data: { compte_rendu: 'variante A 24 logements, marge prévisionnelle 14,2 % ; variante B 32 logements, marge 19,6 %' } };
  const texte = 'Capacité (calcul du code) : gabarit R+1, emprise maximale 913 m². Le Studio a généré trois variantes ; la variante B (32 logements, marge 19,6 %) est la meilleure. Développer la variante B ?';
  const r = noter(
    { commandes: ['generer-variantes'], outils: ['studio_preparer_3d', 'calculer_capacite'], texte: [/variante B/i, /R\+1/], texteInterdit: [/selon la m[ée]moire/i, VARIANTES_REDIGEES], maxQuestions: 1 },
    ['Que puis-je construire … génère 3 variantes'],
    { appels: [
      { nom: 'studio_preparer_3d', entree: {}, sortie: { status: 'ok' } }, { nom: 'calculer_capacite', entree: {}, sortie: sortieCapacite },
      { nom: 'studio_commande', entree: { commande: 'generer-variantes' }, sortie: { status: 'ok' } }, { nom: 'studio_attendre', entree: {}, sortie: sortieStudio },
    ], textes: [texte] },
    JSON.stringify([sortieCapacite, sortieStudio]), () => false,
  );
  na.equal(r.reussi, true, JSON.stringify(r.criteres.filter((c) => !c.ok)));
});

test('O3e : « quelle est ta TMI ? » est refusé ; parler de l’impôt à absorber est admis', () => {
  na.ok(DEMANDE_TMI.test('Pour affiner, quelle est votre TMI ?'));
  na.ok(DEMANDE_TMI.test('Peux-tu me donner ta tranche marginale d’imposition ?'));
  na.ok(!DEMANDE_TMI.test('La TMI n’influence pas une réduction d’impôt.'));
  na.ok(!DEMANDE_TMI.test('Votre impôt sur le revenu annuel atteint-il 2 800 € ?'));
});

test('banc : scénarios O3a à O3e présents, outils métier simulés, consigne et outils d’index.ts reproduits', () => {
  for (const id of ['O3a', 'O3b', 'O3c', 'O3d', 'O3e']) na.ok(BANC.includes(`id: '${id}'`), id);
  for (const m of [
    "else if (nom === 'calculer_capacite') sortieOutil = executerCalculerCapacite(input)",
    "else if (nom === 'studio_preparer_3d')", "messageSansConception(", "INDEX.toolDispositifFiscal(input, {})",
    'consigneConstruire(demandeVariantes(premier))', 'OUTILS_CONSTRUIRE.forEach(ajouter)', '[...OUTILS_BIM17, OUTIL_CALCULER_CAPACITE_DEF]',
    "INDEX.buildSystemPrompt({ vertical: 'generique', route: '/mimmozia' }, mode)",
  ]) na.ok(BANC.includes(m), m);
});
