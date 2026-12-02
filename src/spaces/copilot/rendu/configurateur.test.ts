// CONFIG-1 — bloc « configurateur de mission » côté front : registre fermé, prix et total par le code (jamais par le
// bloc), confirmation explicite, accessibilité clavier, jetons de design, mobile, démonstration à jour.
// DONNÉES FICTIVES (démonstration). Lancement : node --experimental-transform-types --no-warnings --test src/spaces/copilot/rendu/configurateur.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validerMessageBlocs, type BlocConfigurateurMission } from '../../../../supabase/functions/_shared/conversation/blocs.ts';
import { grilleAJour } from '../../../../supabase/functions/_shared/mission-carte/configurateur.ts';
import { COMPOSANT_PAR_TYPE } from './registreTypes.ts';
import { MESSAGES_SYNTHETIQUES } from './demo/donneesSynthetiques.ts';

const ICI = dirname(fileURLToPath(import.meta.url));
const composant = readFileSync(join(ICI, 'composants', 'ConfigurateurMission.tsx'), 'utf8');
const css = readFileSync(join(ICI, 'composants', 'configurateur.css'), 'utf8');

test('registre fermé : configurateur_mission → ConfigurateurMission', () => {
  assert.deepEqual(COMPOSANT_PAR_TYPE.configurateur_mission, { composant: 'ConfigurateurMission', fichier: 'composants/ConfigurateurMission.tsx' });
  assert.match(readFileSync(join(ICI, 'RegistreBlocs.tsx'), 'utf8'), /configurateur_mission: ConfigurateurMission,/);
});

test('prix et total : calculés par le code (catalogue + devisDeSelection), jamais lus dans le bloc', () => {
  assert.match(composant, /devisDeSelection\(selection/);
  assert.match(composant, /prixModuleJetons\(m\.code\)/);
  assert.doesNotMatch(composant, /bloc\.(prix|total|montant)/i);
  // La validation transmet le total CALCULÉ, que le serveur recompare à son propre recalcul.
  assert.match(composant, /totalJetons: devis\.total_jetons/);
});

test('validation : « Valider la mission » ouvre une confirmation ; SEULE la confirmation envoie au chat', () => {
  assert.match(composant, /onClick=\{\(\) => setPhase\('confirmation'\)\}>\s*Valider la mission/);
  assert.equal((composant.match(/ctx\.envoyer\(/g) ?? []).length, 1, 'un seul envoi');
  assert.match(composant, /const confirmer = \(\) => \{[\s\S]{0,120}ctx\.envoyer\(messageValidation/);
  assert.match(composant, />Confirmer et lancer</);
});

test('accessibilité : cases et libellés natifs, annonces polies, focus sur la confirmation, Échap pour revenir', () => {
  assert.match(composant, /type="checkbox"/);
  assert.match(composant, /<label htmlFor=\{idCase\}/);
  assert.match(composant, /aria-describedby=/);
  assert.match(composant, /aria-live="polite"/);
  assert.match(composant, /confirmationRef\.current\?\.focus\(\)/);
  assert.match(composant, /e\.key === 'Escape'/);
  assert.match(composant, /<fieldset[\s\S]{0,160}<legend/);
});

test('style : variables de rendu (jetons mpp) seulement, focus visible, mobile (liste verticale, total collé en bas)', () => {
  const sansReplis = css.replace(/var\([^)]*\)/g, '');
  assert.doesNotMatch(sansReplis, /#[0-9a-f]{3,8}\b/i, 'aucune couleur recodée hors repli de var()');
  assert.match(css, /focus-visible/);
  assert.match(css, /@media \(max-width: 560px\)/);
  assert.match(css, /position: sticky; bottom: 0;/);
});

test('démonstration : bloc valide, données fictives marquées, grille à jour du catalogue', () => {
  const m = MESSAGES_SYNTHETIQUES.find((x) => x.titre === 'Configurateur de mission');
  assert.ok(m);
  const r = validerMessageBlocs(JSON.parse(JSON.stringify(m.message)));
  assert.equal(r.ok, true);
  const b = r.message!.blocs.find((x) => x.type === 'configurateur_mission') as BlocConfigurateurMission;
  assert.equal(b.fictif, true);
  assert.ok(grilleAJour(b), 'empreinte de la démonstration = empreinte du catalogue');
});
