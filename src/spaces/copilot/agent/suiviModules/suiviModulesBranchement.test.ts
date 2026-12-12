// MISSION-CHAT-1 (manque 1) — branchement du suivi par module : éteint par défaut, lecture seule.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const lire = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8');

test('panneau Missions : carte affichée seulement interrupteur allumé et mission à la carte', () => {
  const p = lire('../PanneauMissions.tsx');
  assert.match(p, /SUIVI_MODULES_ACTIF = suiviModulesActif\(import\.meta\.env/);
  assert.match(p, /suiviModulesAffichable\(mission, SUIVI_MODULES_ACTIF\) && <CarteSuiviModules missionId=\{mission\.id\} relecture=\{mission\.maj_le\} \/>/);
});

test('API : lecture seule de agent_mission_modules, filtrée par mission', () => {
  const a = lire('./suiviModulesApi.ts');
  assert.match(a, /from\('agent_mission_modules'\)\.select\(COLONNES_SUIVI_MODULES\)/);
  assert.match(a, /\.eq\('mission_id', missionId\)/);
  assert.doesNotMatch(a, /\.(insert|update|upsert|delete|rpc)\(/);
});
