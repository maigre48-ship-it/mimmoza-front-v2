// supabase/functions/copilot-chat/agent/vis85-integration.test.ts
// VIS-85 (28/11/2026) — LOT D'INTÉGRATION dans copilot-chat : branchement dans index.ts des outils `variantes_facade`,
// `configurateur_lot` (VIS-83) et `revue_commentaires` (VIS-84), et dégradation propre de la revue tant que la
// migration 20261128230000 n'est pas appliquée. Chaque test échoue sans son branchement.
import * as na from 'node:assert/strict';
import { executerOutilConfigurateurLot, executerOutilVariantesFacade, OUTIL_CONFIGURATEUR_LOT, OUTIL_VARIANTES_FACADE, configurateurPertinent, variantesPertinentes } from './variantes-configurateur.ts';
import { executerOutilRevueCommentaires, lecteurRevueSupabase, OUTIL_REVUE_COMMENTAIRES, revueCommentairesPertinente } from './revue-commentaires.ts';
// TESTS-ROUGES-1 : fins de ligne Windows (CRLF, conversion de Git) neutralisées À LA LECTURE ; ce qui est vérifié ne change pas.
const sansCR = (s: string): string => s.replace(/\r\n/g, '\n');

globalThis.fetch = (() => { throw new Error('RÉSEAU INTERDIT EN TEST'); }) as typeof fetch;
const ok = (v: unknown, m?: string) => na.ok(v, m);
const eq = (a: unknown, b: unknown, m?: string) => na.deepStrictEqual(a, b, m);
const USER = '0d6f1a2b-0000-4000-8000-000000000001';

Deno.test('BRANCHEMENT index.ts — variantes_facade, configurateur_lot, revue_commentaires : import, liste, case, filtre du vertical, proposition au tour', () => {
  const idx = sansCR(Deno.readTextFileSync(new URL('../index.ts', import.meta.url)));
  for (const [def, nom, garde, executer, module] of [
    ['OUTIL_VARIANTES_FACADE_DEF', 'OUTIL_VARIANTES_FACADE', 'variantesAuTour', 'executerOutilVariantesFacade', './agent/variantes-configurateur.ts'],
    ['OUTIL_CONFIGURATEUR_LOT_DEF', 'OUTIL_CONFIGURATEUR_LOT', 'configurateurAuTour', 'executerOutilConfigurateurLot', './agent/variantes-configurateur.ts'],
    ['OUTIL_REVUE_COMMENTAIRES_DEF', 'OUTIL_REVUE_COMMENTAIRES', 'revueAuTour', 'executerOutilRevueCommentaires', './agent/revue-commentaires.ts'],
  ]) {
    ok(idx.includes(`from '${module}'`), `import de ${module}`);
    ok(new RegExp(`\\n  ${def},\\n`).test(idx), `${def} dans la liste des outils`);
    ok(idx.includes(`case ${nom}: {`), `case ${nom}`);
    ok(new RegExp(`case ${nom}: \\{[\\s\\S]{0,900}?${executer}\\(input, `).test(idx), `${executer} appelé dans son case`);
    ok(idx.includes(`tool.name === ${nom}`), `${nom} réservé au vertical agent`);
    ok(idx.includes(`...(${garde} ? [${nom}] : []),`), `${nom} proposé au tour`);
  }
  ok(/const variantesAuTour = agentDisponible\(ctx\.vertical\) && !filmAuTour && variantesPertinentes\(\[userText\]\);/.test(idx), 'pertinence des variantes');
  ok(/const configurateurAuTour = agentDisponible\(ctx\.vertical\) && !filmAuTour && configurateurPertinent\(\[userText\]\);/.test(idx), 'pertinence du configurateur');
  ok(/const revueAuTour = agentDisponible\(ctx\.vertical\) && revueCommentairesPertinente\(\[userText\]\);/.test(idx), 'pertinence de la revue');
  // La revue lit avec le client service filtré par propriétaire, et les titres des pièces dans le seau public des visites.
  ok(idx.includes("lire: lecteurRevueSupabase(getAdmin(), base ? (chemin) => `${base}/storage/v1/object/public/visites/${chemin}` : null),"), 'lecteur de la revue');
  ok(/case OUTIL_REVUE_COMMENTAIRES: \{[\s\S]{0,700}?userId: auth\?\.userId \?\? null/.test(idx), 'utilisateur du JWT, jamais celui du contexte');
});

Deno.test('Les noms branchés sont ceux des modules, et les phrases attendues les proposent', () => {
  eq([OUTIL_VARIANTES_FACADE, OUTIL_CONFIGURATEUR_LOT, OUTIL_REVUE_COMMENTAIRES], ['variantes_facade', 'configurateur_lot', 'revue_commentaires']);
  ok(variantesPertinentes(['montre-moi la façade en bois et zinc et en néo-basque côte à côte']));
  ok(variantesPertinentes(['je retiens la B']));
  ok(!variantesPertinentes(['quel est le prix au m² à Ascain ?']));
  ok(configurateurPertinent(['pour le A305 : parquet foncé et cuisine chêne']));
  ok(!configurateurPertinent(['fais-moi un film de 30 secondes']));
  ok(revueCommentairesPertinente(['quels sont les commentaires du client sur la visite ?']));
  ok(!revueCommentairesPertinente(['dessine une maison de 120 m²']));
});

Deno.test('variantes_facade / configurateur_lot : carte commande-studio validée, lue dans le message reçu', () => {
  const v = executerOutilVariantesFacade({}, { texteRecu: 'je retiens la B', maintenant: () => 1 });
  eq(v.status, 'ok');
  const dv = v.data as { carte: string; commande: { id: string; params: Record<string, unknown> } };
  eq(dv.carte, 'commande-studio'); eq(dv.commande.id, 'variantes-facade'); eq(dv.commande.params.action, 'retenir'); eq(dv.commande.params.variante, 'B');
  const c = executerOutilConfigurateurLot({}, { texteRecu: 'la fiche PDF des finitions du A305', maintenant: () => 1 });
  eq(c.status, 'ok');
  const dc = c.data as { carte: string; commande: { id: string; params: Record<string, unknown> }; configurateur_lot: { lot: string; action: string } };
  eq(dc.commande.id, 'configurateur-lot'); eq(dc.configurateur_lot.lot, 'A305'); eq(dc.configurateur_lot.action, 'pdf');
});

Deno.test('revue_commentaires — migration NON appliquée : message clair, aucune remarque inventée, aucune erreur', async () => {
  // Base où `studio_jobs` répond et où la table `revue_commentaires` n'existe pas (erreur PostgREST 42P01).
  const requete = (table: string) => {
    const q: Record<string, unknown> = {};
    for (const m of ['select', 'eq', 'in', 'order']) q[m] = () => q;
    q.limit = () => (table === 'studio_jobs'
      ? Object.assign(Promise.resolve({ data: [{ id: '11111111-1111-4111-8111-111111111111', type: 'visite360', conversation_id: null, resultat: {}, termine_le: '2026-11-28T10:00:00Z' }], error: null }), q)
      : Promise.resolve({ data: null, error: { code: '42P01', message: 'relation "public.revue_commentaires" does not exist' } }));
    return q;
  };
  const lire = lecteurRevueSupabase({ from: requete });
  ok(lire, 'lecteur construit');
  const r = await executerOutilRevueCommentaires({}, { userId: USER, conversationId: null, lire });
  eq(r.status, 'ok');
  ok(/pas encore activée/.test(r.message ?? ''), r.message);
  ok(/Ne cite AUCUNE remarque/.test(r.message ?? ''));
  eq((r.data as { livrables: unknown[] }).livrables, []);
  // Sans client service (configuration absente) : erreur dite, jamais d'exception.
  const sans = await executerOutilRevueCommentaires({}, { userId: USER, conversationId: null, lire: lecteurRevueSupabase(null) });
  eq(sans.status, 'error'); ok(/indisponible/.test(sans.message ?? ''));
  // Sans utilisateur authentifié : refus.
  eq((await executerOutilRevueCommentaires({}, { userId: null, conversationId: null, lire })).status, 'error');
});
