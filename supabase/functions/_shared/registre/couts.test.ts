// supabase/functions/_shared/registre/couts.test.ts
// T1.8 — coût en euros par appel IA (usage_couts) : lecture des jetons de cache, calcul sur la table des tarifs,
// écriture désactivée par défaut, coupure si la table manque, jamais d'exception, rattachement au compte.
import * as na from 'node:assert/strict';
import { avecContexteCouts, configurerCouts, contexteCoutsCourant, definirContexteCouts, ecritureCoutsActive, lireEntree, noterUsageAppel, type LigneUsageCout } from './couts.ts';
import { coutUsd, DATE_TARIFS_ANTHROPIC, SOURCE_TARIFS_ANTHROPIC, TARIFS_MODELES, tarifDe } from './tarifs.ts';
import { routageParTacheActif, routerModele } from './routage.ts';

const J = { entreeNonCachee: 1_000, cacheLu: 100_000, cacheEcrit5m: 0, cacheEcrit1h: 0, sortie: 2_000, recherchesWeb: 0 };
const attendre = () => new Promise((r) => setTimeout(r, 5));

Deno.test('T1.8 tarifs — table sourcée et datée, relevé du 01/12/2026, aucun modèle sans tarif inventé', () => {
  for (const t of Object.values(TARIFS_MODELES)) {
    na.ok(t.source.startsWith(SOURCE_TARIFS_ANTHROPIC));
    na.equal(t.releveLe, DATE_TARIFS_ANTHROPIC);
    // CORRECTIFS-PROD (règle changée par Anthropic) : lecture du cache = 0,05 × entrée pour les modèles 5.5, 0,1 × sinon.
    const facteurLecture = /-5-5$/.test(t.modele) ? 0.05 : 0.1;
    na.equal(t.cacheLecture, Math.round(t.entree * facteurLecture * 100) / 100, 'lecture du cache = 0,1 × entrée (0,05 × en 5.5)');
    na.equal(t.cacheEcriture5m, t.entree * 1.25, 'écriture 5 min = 1,25 × entrée');
  }
  na.deepEqual([TARIFS_MODELES['claude-sonnet-4-6'].entree, TARIFS_MODELES['claude-sonnet-4-6'].sortie], [3, 15]);
  na.equal(tarifDe('claude-haiku-4-5-20251001')?.modele, 'claude-haiku-4-5');
  na.equal(tarifDe('modele-inconnu'), null);
  na.equal(coutUsd('modele-inconnu', J), null);
});

Deno.test('T1.8 coûts — jetons de cache lus dans usage, total conservé pour la facturation', () => {
  na.deepEqual(lireEntree({ input_tokens: 50, cache_read_input_tokens: 1000, cache_creation_input_tokens: 200 }),
    { nonCachee: 50, cacheLu: 1000, cacheEcrit5m: 200, cacheEcrit1h: 0, total: 1250 });
  na.deepEqual(lireEntree({ input_tokens: 10, cache_creation_input_tokens: 30, cache_creation: { ephemeral_5m_input_tokens: 20, ephemeral_1h_input_tokens: 10 } }),
    { nonCachee: 10, cacheLu: 0, cacheEcrit5m: 20, cacheEcrit1h: 10, total: 40 });
  na.equal(lireEntree({ input_tokens: 117_000 }).total, 117_000, 'sans cache : inchangé');
  // Sonnet 4.6 : 1 000 × 3 + 100 000 × 0,30 + 2 000 × 15 = 63 000 µUSD = 0,063 USD.
  na.equal(Math.round(coutUsd('claude-sonnet-4-6', J)! * 1e6), 63_000);
});

Deno.test('T1.8 coûts — ligne usage_couts en euros, rattachée au compte et à la conversation', async () => {
  configurerCouts({ usdVersEur: 0.95, inserer: null });
  na.equal(ecritureCoutsActive(), false, 'écriture désactivée par défaut');
  await avecContexteCouts(async () => {
    definirContexteCouts({ userId: 'u1', conversationId: 'c1' });
    await attendre();
    const l = noterUsageAppel('claude-sonnet-4-6', J)!;
    na.equal(l.user_id, 'u1');
    na.deepEqual([l.ref_type, l.ref_id], ['conversation', 'c1']);
    na.equal(l.categorie, 'ia');
    na.equal(l.details.cout_usd, 0.063);
    na.equal(l.cout_eur, 0.05985);
    na.equal(l.jetons_entree, 1_000);
    na.equal(l.jetons_cache_lu, 100_000);
    na.equal(l.details.tarif_ref, 'anthropic@2026-12-01');
    // Colonnes de la migration M7 (équipe A) — rien d'autre n'est envoyé.
    na.deepEqual(Object.keys(l).sort(), ['categorie', 'cout_eur', 'details', 'fournisseur', 'jetons_cache_ecrit', 'jetons_cache_lu', 'jetons_entree',
      'jetons_mimmoza_debites', 'jetons_sortie', 'modele', 'projet_id', 'ref_id', 'ref_type', 'source', 'tarif_ids', 'user_id', 'version_id']);
    na.equal(contexteCoutsCourant()!.appels.length, 1);
  });
  // CORRECTIFS-PROD (règle changée) : modèle inconnu → tarif le plus haut connu (repli prudent), jamais null ni sous-estimé.
  const inconnu = noterUsageAppel('modele-inconnu', J)!;
  na.equal(inconnu.cout_eur, Math.round(coutUsd('claude-opus-4-8', J)! * 0.95 * 1e6) / 1e6, 'coût inconnu : repli au tarif le plus haut');
  na.equal(inconnu.details.tarif_ref, 'repli:claude-opus-4-8@anthropic@2026-12-01');
});

Deno.test('T1.8 coûts — écriture : coupée si la table manque (M7 non appliquée), jamais d’exception, jamais attendue', async () => {
  const ecrites: LigneUsageCout[] = [];
  let appels = 0;
  configurerCouts({ usdVersEur: 0.95, inserer: async (l) => { appels++; ecrites.push(l); return { error: { code: '42P01', message: 'relation "usage_couts" does not exist' } }; } });
  na.equal(ecritureCoutsActive(), true);
  noterUsageAppel('claude-sonnet-4-6', J);
  await attendre();
  na.equal(appels, 0, 'sans compte (user_id NOT NULL) : pas d’écriture');
  // CORRECTIFS-PROD (règle changée) : un modèle sans tarif relevé est ÉCRIT au tarif de repli (plus haut connu).
  await avecContexteCouts(async () => { definirContexteCouts({ userId: 'u1' }); noterUsageAppel('modele-inconnu', J); await attendre(); });
  na.equal(appels, 1, 'modèle inconnu : écrit au tarif de repli');
  na.equal(ecrites[0].details.tarif_ref, 'repli:claude-opus-4-8@anthropic@2026-12-01');
  na.equal(ecritureCoutsActive(), false, 'coupée après « table absente »');
  await avecContexteCouts(async () => { definirContexteCouts({ userId: 'u1' }); noterUsageAppel('claude-sonnet-4-6', J); await attendre(); });
  na.equal(appels, 1, 'plus aucune tentative');
  await avecContexteCouts(async () => {
    definirContexteCouts({ userId: 'u1' });
    configurerCouts({ usdVersEur: 0.95, inserer: () => { throw new Error('réseau'); } });
    na.doesNotThrow(() => noterUsageAppel('claude-sonnet-4-6', J));
    await attendre();
    configurerCouts({ usdVersEur: 0.95, inserer: () => new Promise(() => {}) });
    na.ok(noterUsageAppel('claude-sonnet-4-6', J), 'une écriture qui ne répond pas ne bloque pas');
  });
  configurerCouts({ usdVersEur: 0.95, inserer: null });
});

Deno.test('T1.8 routage — désactivé par défaut ; plafonné par la formule ; Opus seulement sur choix de l’utilisateur', () => {
  na.equal(routageParTacheActif(() => undefined), false);
  na.equal(routageParTacheActif((k) => (k === 'COPILOT_ROUTAGE' ? 'par-tache' : undefined)), true);
  const base = { palierActuel: 'sonnet' as const, piecesJointes: 0 };
  na.equal(routerModele({ ...base, paliersFormule: ['haiku'], palierActuel: 'haiku', texte: 'Compare trois variantes de programme et recommande' }).palier, 'haiku', 'Basique : jamais au-dessus de Haiku');
  na.equal(routerModele({ ...base, paliersFormule: ['sonnet'], texte: 'Quel est le zonage ABC de Nantes ?' }).palier, 'haiku');
  na.equal(routerModele({ ...base, paliersFormule: ['sonnet'], texte: 'Merci !' }).palier, 'haiku');
  na.equal(routerModele({ ...base, paliersFormule: ['sonnet'], texte: 'Quel bilan pour ce projet ?' }).palier, 'sonnet', 'mot de raisonnement');
  na.equal(routerModele({ ...base, paliersFormule: ['sonnet'], texte: 'Quel est le zonage ?', piecesJointes: 1 }).palier, 'sonnet');
  na.equal(routerModele({ ...base, paliersFormule: ['sonnet', 'opus'], texte: 'Compare les variantes A et B' }).palier, 'sonnet', 'Opus jamais sans choix');
  na.equal(routerModele({ ...base, paliersFormule: ['sonnet', 'opus'], palierDemande: 'opus', texte: 'Merci' }).palier, 'opus');
  const plafonne = routerModele({ ...base, paliersFormule: ['sonnet'], palierDemande: 'opus', texte: 'x' });
  na.equal(plafonne.palier, 'sonnet');
  na.match(plafonne.raison, /plafonné/);
});
