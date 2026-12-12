// MISSION-CHAT-1 (manque 2) — branchement : éteint par défaut, et les trois points d'entrée passent par le module pur.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const lire = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8');

test('crochets : interrupteur lu une fois, aucun utilisateur (donc aucune lecture / écriture) quand il est éteint', () => {
  const h = lire('../hooks/useRepriseSession.ts');
  assert.match(h, /REPRISE_SESSION_ACTIVE = repriseSessionActive\(import\.meta\.env/);
  assert.match(h, /if \(!actif\) return;/);
  assert.match(h, /return actif \? id : null;/);
  assert.doesNotMatch(h, /localStorage\.(setItem|getItem)/, 'tout passe par le module pur');
});

test('accueil : brouillon conservé, conversation notée, bandeau affiché ; composeur : brouillon par conversation', () => {
  const page = lire('../MimmozIAPage.tsx');
  assert.match(page, /useBrouillonConserve\(CLE_ACCUEIL, draft, setDraft\)/);
  assert.match(page, /useNoterConversation\(/);
  assert.match(page, /<BandeauRepriseSession \/>/);
  const saisie = lire('../components/CopilotInput.tsx');
  assert.match(saisie, /useBrouillonConserve\(useCopilotStore\(\(s\) => s\.currentConversationId\) \?\? CLE_NOUVELLE, value, setValue\)/);
  const bandeau = lire('../accueil/BandeauRepriseSession.tsx');
  assert.match(bandeau, /usePropositionReprise\(conversations, courante\)/);
  assert.match(bandeau, /selectConversation\(proposition\.id\)/);
});
