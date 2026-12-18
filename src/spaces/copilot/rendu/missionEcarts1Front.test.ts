// src/spaces/copilot/rendu/missionEcarts1Front.test.ts
// MISSION-ECARTS-1 (point 1, site) — un configurateur déjà validé dans le fil se réaffiche VALIDÉ, avec la sélection et le
// total réellement réservés (constat du 18/12 : après rechargement, « Total : 1 190 jetons · Pack Faisabilité » et un bouton
// « Valider la mission » sous une validation de 14 modules / 11 830 jetons). Sans validation dans le fil : HTML d'avant.
// Lancement : node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/missionEcarts1Front.test.ts
import { test } from 'node:test';
import * as na from 'node:assert/strict';
import * as module from 'node:module';

const RACINE_SHARED = new URL('../../../../supabase/functions/_shared/', import.meta.url).href;
module.registerHooks({
  resolve: (s, c, next) => (s.startsWith('@shared/') ? next(`${RACINE_SHARED}${s.slice('@shared/'.length)}.ts`, c)
    : s.endsWith('.css') ? { url: 'data:text/javascript,', shortCircuit: true } : next(s, c)),
});
// @ts-expect-error -- adaptateur .mjs sans déclaration de types (effet de bord seulement).
await import('../../../../supabase/functions/copilot-chat/__outils__/deno-node.mjs');

const { createElement } = await import('react');
const { renderToStaticMarkup } = await import('react-dom/server');
const { blocConfigurateur, devisDeSelection, messageValidation } = await import('../../../../supabase/functions/_shared/mission-carte/configurateur.ts');
const { ConfigurateurMission } = await import('./composants/ConfigurateurMission.tsx');
const { ContexteRendu } = await import('./contexte.ts');
const { ValidationsMissionDuFil, validationsMissionDuFil } = await import('./validationsMission.ts');

const texte = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/[\u00a0\u202f]/g, ' ').replace(/\s+/g, ' ');
const bloc = blocConfigurateur({ missionId: 'mc-ecarts-1', titre: 'Votre dossier pour Ascain', soldeJetons: 107003 });
const rendre = (validations: ReadonlyMap<string, unknown>) => renderToStaticMarkup(createElement(ValidationsMissionDuFil.Provider, { value: validations as never },
  createElement(ContexteRendu.Provider, { value: { envoyer: () => {}, resoudreMedia: async () => null } },
    createElement(ConfigurateurMission as never, { bloc } as never))));

const validation = (selection: string[]) => {
  const d = devisDeSelection(selection, { maintenant: Date.UTC(2026, 11, 18) });
  return messageValidation({ missionId: 'mc-ecarts-1', selection: d.lignes.map((l) => l.code) as never, totalJetons: d.total_jetons, versionGrille: d.version_grille, empreinteCatalogue: d.empreinte_catalogue });
};

test('validations du fil : lues dans les messages de l’utilisateur (bloc mimmoza-action), par mission ; le reste ignoré', () => {
  const m = validationsMissionDuFil([
    { role: 'assistant', text: validation(['M01', 'M04']) },
    { role: 'user', text: 'Bonjour' },
    { role: 'user', text: validation(['M01', 'M04']) },
    { role: 'user', text: validation(['M01']) },
  ]);
  na.equal(m.size, 1);
  na.deepEqual(m.get('mc-ecarts-1')!.selection, ['M01', 'M04'], 'la première validation de la mission l’emporte');
});

test('sans validation dans le fil : affichage d’avant (sélection du bloc, bouton « Valider la mission »)', () => {
  const html = rendre(new Map());
  na.equal(html, renderToStaticMarkup(createElement(ContexteRendu.Provider, { value: { envoyer: () => {}, resoudreMedia: async () => null } },
    createElement(ConfigurateurMission as never, { bloc } as never))), 'HTML identique au rendu sans fournisseur');
  na.match(texte(html), /Total : 1 190 jetons/);
  na.match(html, /Valider la mission/);
});

test('validation dans le fil : configurateur VALIDÉ, total RÉSERVÉ (jamais la sélection de départ), plus de bouton', () => {
  const v = validationsMissionDuFil([{ role: 'user', text: validation(['M01', 'M04']) }]);
  const t = texte(rendre(v));
  na.match(t, /Total réservé : 140 jetons/);
  na.ok(!/1 190 jetons \(/.test(t.replace(/Pack Faisabilité : 1 190 jetons au lieu/, '')), 'le total de départ n’est plus affiché');
  na.ok(!/>Valider la mission</.test(rendre(v)), 'plus de bouton « Valider la mission »');
  na.match(t, /Mission validée : 2 module\(s\), 140 jetons \(14 € HT\) réservés — Identification foncière et cadastre 90 jetons · Risques 50 jetons\./);
});
