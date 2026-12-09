// supabase/functions/copilot-chat/bilan-indices-5-code-deal.test.ts — BILAN-INDICES-5
// Code commune du deal envoyé au tchat SEULEMENT sur la page d'un deal (pageContext.code_insee, origine « deal »),
// lu UNIQUEMENT par le barème rénovation, et JAMAIS quand l'utilisateur demande une autre adresse ou un autre lieu.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- index.ts est importé dynamiquement, sans types (test) */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  codeCommuneDuDealPourBareme, codeInseeDuContexteDeal, lieuAutreQueLeDeal, refusCodeDuDeal, retenirMessagesUtilisateur,
} from './agent/code-commune-deal.ts';
import { noterResultatOutil, retenirParcelleConversation } from './agent/parcelle-reference.ts';
import { mergeContexts } from '../_shared/copilot-context/snapshot.ts';

// deno-lint-ignore no-explicit-any
const D = (globalThis as any).Deno;
const servir = D.serve;
D.serve = () => ({ finished: Promise.resolve(), shutdown: async () => {}, ref() {}, unref() {} });
// deno-lint-ignore no-explicit-any
let index: any;
try { index = await import('./index.ts'); } finally { D.serve = servir; }

/** Contexte envoyé par le site sur le Deal Center d'un deal du 11e arrondissement de Paris. */
const ctxDeal = (extra: Record<string, unknown> = {}): any => ({
  vertical: 'marchand', route: '/marchand-de-bien/deal-center', city: 'Paris', zip_code: '75011',
  activeDeal: { id: 'd1', title: 'T2 Oberkampf', address: '12 rue Oberkampf' },
  pageContext: { pathname: '/marchand-de-bien/deal-center', space: 'marchand', tab: 'deal-center', code_insee: '75111', code_insee_origine: 'deal' },
  ...extra,
});
const avecMessages = (ctx: any, ...messages: string[]) => {
  const historique = messages.slice(0, -1).map((content) => ({ role: 'user', content }));
  retenirMessagesUtilisateur(ctx, messages[messages.length - 1], historique);
  return ctx;
};
const tb = { surface_m2: 60, gamme: 'standard', niveau: 'full' };
const sortieAdresse = (idu: string, insee: string, commune: string, cp: string, libelle: string) => ({
  status: 'ok',
  data: {
    adresse: { lat: 45.76, lon: 4.83, precision: 'housenumber', score_confiance: 92, code_insee: insee, commune, code_postal: cp, libelle },
    parcelle: { idu, code_insee: insee },
  },
});

test('origine « deal » obligatoire, forme INSEE valide', () => {
  assert.equal(codeInseeDuContexteDeal(ctxDeal()), '75111');
  assert.equal(codeInseeDuContexteDeal({ pageContext: { code_insee: '75111' } }), null);
  assert.equal(codeInseeDuContexteDeal({ pageContext: { code_insee: '75111', code_insee_origine: 'contexte' } }), null);
  assert.equal(codeInseeDuContexteDeal({ pageContext: { code_insee: '7511', code_insee_origine: 'deal' } }), null);
  assert.equal(codeInseeDuContexteDeal({ pageContext: { code_insee: '2a004', code_insee_origine: 'deal' } }), '2A004');
});

test('page du deal, question sur le deal → le barème reçoit le code du deal (calculer_bilan_marchand et get_couts_renovation)', () => {
  const ctx = avecMessages(ctxDeal(), 'Fais-moi le bilan avec une rénovation complète, budget 50000 € max, 60 m²');
  assert.equal(refusCodeDuDeal({ travaux_bareme: tb }, ctx), null);
  assert.equal(index.codeCommuneTravaux({ surface_habitable_m2: 60 }, ctx), '75111');
  assert.equal(index.avecCodeCommuneTravaux({ prix_achat_eur: 200000, travaux_bareme: tb }, ctx).travaux_bareme.code_commune, '75111');
  // Le lieu du deal nommé par l'utilisateur reste le deal.
  for (const m of ['Combien pour la rénovation à Paris ?', 'Le bien du 75011, rénovation partielle ?', 'Au 12 rue Oberkampf, quel budget ?']) {
    assert.equal(codeCommuneDuDealPourBareme({}, avecMessages(ctxDeal(), m)), '75111', m);
  }
});

test('autre lieu → code du deal NON utilisé (message, entrée de l’outil, adresse demandée dans le tchat)', () => {
  // 1. Le message de l'utilisateur nomme un autre lieu.
  for (const m of [
    'Et pour un appartement de 60 m² à Lyon ?',
    'Rénovation complète au 8 rue de la République, 69002 ?',
    'Et sur Saint-Cloud ?',
    'Combien coûterait une rénovation pour une autre adresse ?',
    'Et dans le 16e arrondissement ?',
    'Le même chiffrage en 33063 ?',
  ]) {
    const ctx = avecMessages(ctxDeal(), m);
    assert.match(String(refusCodeDuDeal({ travaux_bareme: tb }, ctx)), /message de l’utilisateur/, m);
    assert.equal(index.codeCommuneTravaux({ surface_habitable_m2: 60 }, ctx), undefined, m);
    assert.equal(index.avecCodeCommuneTravaux({ prix_achat_eur: 200000, travaux_bareme: tb }, ctx).travaux_bareme.code_commune, undefined, m);
  }
  // Un autre lieu demandé au tour précédent : la suite (« et en complète ? ») n'est pas le deal non plus.
  assert.equal(codeCommuneDuDealPourBareme({}, avecMessages(ctxDeal(), 'Chiffre 50 m² à Bordeaux', 'Et en rénovation complète ?')), undefined);
  // 2. L'entrée de l'outil désigne un autre lieu.
  const ctx = avecMessages(ctxDeal(), 'Et en rénovation complète ?');
  for (const e of [{ commune: 'Lyon' }, { zip_code: '69002' }, { travaux_bareme: { ...tb, commune: 'Nantes' } }, { cadastral_ref: '69382000AB0012' }, { lat: 45.7, lng: 4.8 }]) {
    assert.match(String(refusCodeDuDeal(e, ctx)), /entrée de l'outil/, JSON.stringify(e));
    assert.equal(codeCommuneDuDealPourBareme(e, ctx), undefined);
  }
  assert.equal(codeCommuneDuDealPourBareme({ commune: 'Paris' }, ctx), '75111');
  // 3. Une adresse demandée dans le tchat (outil d'adresse) : autre commune, non confirmée, ou tour précédent.
  const ceTour = avecMessages(ctxDeal(), 'Et ce bien-là ?');
  noterResultatOutil(ceTour, 'get_parcelle_depuis_adresse', sortieAdresse('69382000AB0012', '69382', 'Lyon 2e Arrondissement', '69002', '8 Rue de la République 69002 Lyon'));
  assert.match(String(refusCodeDuDeal({}, ceTour)), /autre commune/);
  const nonConfirmee = avecMessages(ctxDeal(), 'Et ce bien-là ?');
  noterResultatOutil(nonConfirmee, 'get_parcelle_depuis_adresse', { status: 'ok', data: { adresse: { precision: 'street' } } });
  assert.match(String(refusCodeDuDeal({}, nonConfirmee)), /non confirmée/);
  const precedent = avecMessages(ctxDeal(), 'Et le chiffrage ?');
  retenirParcelleConversation(precedent, [{ tool_name: 'get_parcelle_depuis_adresse', tool_input: {}, created_at: 't1',
    tool_output: sortieAdresse('69382000AB0012', '69382', 'Lyon 2e Arrondissement', '69002', '8 Rue de la République 69002 Lyon') }]);
  assert.equal(codeCommuneDuDealPourBareme({}, precedent), undefined);
  // L'adresse du deal lui-même, résolue dans le tchat, ne bloque pas.
  const memeLieu = avecMessages(ctxDeal(), 'Et le chiffrage ?');
  noterResultatOutil(memeLieu, 'get_parcelle_depuis_adresse', sortieAdresse('75111000AB0012', '75111', 'Paris 11e Arrondissement', '75011', '12 Rue Oberkampf 75011 Paris'));
  assert.equal(codeCommuneDuDealPourBareme({}, memeLieu), '75111');
});

test('sans messages de l’utilisateur (mission, appel hors tchat) ou hors page de deal : rien', () => {
  assert.match(String(refusCodeDuDeal({}, ctxDeal())), /inconnus/);
  const sansCode = avecMessages(ctxDeal({ pageContext: { pathname: '/marchand-de-bien', space: 'marchand' } }), 'Rénovation complète ?');
  assert.equal(index.codeCommuneTravaux({}, sansCode), undefined);
  // Le code_insee « à plat » ou celui de la parcelle gardent la priorité (comportement de BILAN-INDICES-3).
  const parcelle = avecMessages(ctxDeal({ parcel: { id: 'p', code_insee: '92012' } }), 'Rénovation complète ?');
  assert.equal(index.codeCommuneTravaux({}, parcelle), '92012');
});

test('détection d’un autre lieu dans le texte : pas de faux lieu sur les montants, surfaces et sigles', () => {
  const l = { code: '75111', codesPostaux: ['75011'], textes: ['paris', '12 rue oberkampf'] };
  for (const t of ['Budget 50000 € HT', 'Prix 12000 euros', 'Surface 45000 m2', 'Calcule en HT puis en TTC', 'Rénovation en cours de travaux', 'Une place de parking en plus', 'Rentabilité à 15 %', 'À combien revient la complète ?']) {
    assert.equal(lieuAutreQueLeDeal(t, l), null, t);
  }
  for (const t of ['à Marseille', '13 avenue Foch', 'boulevard Haussmann', '92100', 'un autre bien', 'ailleurs']) assert.ok(lieuAutreQueLeDeal(t, l), t);
});

test('aucun outil de lieu ne lit le code du deal ; contexte : code retiré quand la page ne le redonne plus', () => {
  const src = readFileSync(new URL('./index.ts', import.meta.url), 'utf8');
  // Seul le barème rénovation lit le code du deal.
  assert.equal(src.match(/codeCommuneDuDealPourBareme\(/g)?.length, 1);
  assert.ok(!/pageContext\??\.code_insee/.test(src));
  const avant = { route: '/marchand-de-bien/deal-center', pageContext: { pathname: '/marchand-de-bien/deal-center', space: 'marchand', code_insee: '75111', code_insee_origine: 'deal' } };
  const apres = mergeContexts(avant, { route: '/marchand-de-bien', pageContext: { pathname: '/marchand-de-bien', space: 'marchand' } }) as any;
  assert.equal(apres.pageContext.code_insee, undefined);
  assert.equal(apres.pageContext.code_insee_origine, undefined);
  assert.equal(apres.pageContext.pathname, '/marchand-de-bien');
  const garde = mergeContexts(avant, avant) as any;
  assert.equal(garde.pageContext.code_insee, '75111');
  const sansPage = mergeContexts(avant, { route: '/mimmozia' }) as any;
  assert.equal(sansPage.pageContext, undefined);
});
