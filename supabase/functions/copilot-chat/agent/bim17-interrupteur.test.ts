// supabase/functions/copilot-chat/agent/bim17-interrupteur.test.ts
// Intégration MPP — le nouveau Mimmo (BIM-17) ne part en production qu'avec l'interrupteur COPILOT_MIMMO_BIM17=actif.
// Test statique du câblage dans index.ts (le serveur n'est pas démarré dans les tests).
import * as na from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const index = readFileSync(new URL('../index.ts', import.meta.url), 'utf8');

Deno.test('Interrupteur BIM-17 — désactivé par défaut, activé seulement par « actif »', () => {
  const m = /function mimmoBim17Actif\(lire[\s\S]{0,120}?\): boolean \{\s*return lire\('COPILOT_MIMMO_BIM17'\) === 'actif';\s*\}/.exec(index);
  na.ok(m, 'fonction mimmoBim17Actif attendue, comparaison stricte à « actif »');
});

Deno.test('Interrupteur BIM-17 — filtre posé dans la liste des outils disponibles du tour, avant la sélection', () => {
  const debut = index.indexOf('const availableTools = toolsForMode(mode)');
  const fin = index.indexOf(';', debut);
  na.ok(debut > 0);
  const chaine = index.slice(debut, fin);
  na.match(chaine, /\.filter\(\(tool\) => mimmoBim17Actif\(\) \|\| !NOMS_OUTILS_BIM17\.has\(tool\.name\)\)/);
  // agentAuTour (boucle, plafonds, consigne, réflexion) se déduit des outils RETENUS : sans eux, comportement d'avant.
  na.match(index, /const agentAuTour = tools\.some\(\(tool\) => NOMS_OUTILS_BIM17\.has\(tool\.name\)\);/);
  na.ok(index.indexOf('const agentAuTour') > fin);
});
