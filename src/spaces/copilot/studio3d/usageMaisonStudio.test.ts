// FACADE-PMR-3 (décision d'Albé du 07/12/2026) — usage de la maison choisi dans le brief du projet (carte « Habiller le
// projet ») et envoyé au Studio avec le dessin (`usageMaison`, à côté de `styleFacadeBrief`). Choisi > « vente ou
// location » par défaut pour un projet de promoteur > rien (le Studio dit « à vérifier selon l'usage »).
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { etudeDuChat } from './projetChat';
import {
  CHAMP_USAGE_MAISON, ORIGINE_TRACE_USAGE_MAISON, USAGES_MAISON, complementUsageMaison, estProjetPromoteur, paramsTraceUsageMaison,
  usageChoisiDesTraces, usageMaisonRetenu,
} from './usageMaisonStudio';

const stockage = (init: Record<string, string> = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); } };
};

test('FP3-1 · traces : le dernier usage choisi l’emporte ; les autres traces sont ignorées', () => {
  const runs = [
    { params: paramsTraceUsageMaison('propre-usage', '2026-12-07T10:00:00.000Z') },
    { params: { origine: 'mimmoza-habillage', theme: 'matieres' } },
    { params: paramsTraceUsageMaison('vente-location', '2026-12-07T11:00:00.000Z') },
    { params: { origine: ORIGINE_TRACE_USAGE_MAISON, usage: 'n’importe quoi', le: '2026-12-07T12:00:00.000Z' } },
  ];
  assert.equal(usageChoisiDesTraces(runs), 'vente-location');
  assert.equal(usageChoisiDesTraces(runs.slice(0, 2)), 'propre-usage');
  assert.equal(usageChoisiDesTraces([]), null);
});

test('FP3-2 · projet de promoteur : étude rattachée (même clé que etudeDuChat) ou étude active', () => {
  const st = stockage();
  assert.equal(estProjetPromoteur('conv-1', null, st), false);
  etudeDuChat('conv-1', 'etude-42', st); // rattache l'étude à la conversation (projetChat.ts)
  assert.equal(estProjetPromoteur('conv-1', null, st), true);
  assert.equal(estProjetPromoteur('conv-2', null, st), false);
  assert.equal(estProjetPromoteur('conv-2', 'etude-7', st), true);
  assert.equal(estProjetPromoteur(null, null, null), false);
});

test('FP3-3 · usage retenu : choisi > « vente ou location » par défaut (promoteur) > inconnu', () => {
  assert.deepEqual(usageMaisonRetenu('propre-usage', true), { usage: 'propre-usage', source: 'choisi' });
  assert.deepEqual(usageMaisonRetenu(null, true), { usage: 'vente-location', source: 'defaut-promoteur' });
  assert.deepEqual(usageMaisonRetenu(null, false), { usage: null, source: 'inconnu' });
});

test('FP3-4 · complément du message : champ de premier niveau `usageMaison`, valeurs lues par le Studio ; inconnu : rien', () => {
  assert.equal(CHAMP_USAGE_MAISON, 'usageMaison');
  assert.deepEqual(complementUsageMaison(null), {});
  const envoye = { ...{ modeleBatiment: { v: 1 }, styleFacadeBrief: 'neo_basque', ...complementUsageMaison('vente-location') }, ...{ type: 'projet', version: 1 } } as Record<string, unknown>; // transportStudio.ts : { ...complements, ...m }
  assert.equal(envoye.usageMaison, 'vente-location');
  // mimmozia-studio › src/core/accessibilite/usageMaison.ts n'accepte que ces deux valeurs.
  assert.deepEqual(USAGES_MAISON.map((u) => u.id), ['vente-location', 'propre-usage']);
});

test('FP3-5 · MimmozIAPage : usage envoyé à côté du dessin seulement, ligne du style inchangée', () => {
  const src = readFileSync(new URL('../MimmozIAPage.tsx', import.meta.url), 'utf8');
  assert.match(src, /\.\.\.complementsDessin\(dessin\), \.\.\.complementStyleFacade\(style\) \}/);
  assert.match(src, /if \(dessin && st\.currentConversationId === conversationId\) \{/);
  assert.match(src, /usageMaisonRetenu\(usageChoisiDesTraces\(st\.actionRuns\), estProjetPromoteur\(conversationId, options\?\.mission \? null : getActiveStudyId\(\), stockage\)\)\.usage/);
  assert.match(src, /\.\.\.complementUsageMaison\(usage\) \} \};/);
});

test('FP3-6 · carte « Habiller le projet » : choix de l’usage à côté du style, défaut promoteur affiché', () => {
  const src = readFileSync(new URL('./CarteHabillageProjet.tsx', import.meta.url), 'utf8');
  assert.match(src, /aria-label="Usage de la maison"/);
  assert.match(src, /params: paramsTraceUsageMaison\(u, le\)/);
  assert.match(src, /\(par défaut : projet de promoteur\)/);
  assert.match(src, /à vérifier selon l’usage \(vente\/location : obligatoire\)/);
});
