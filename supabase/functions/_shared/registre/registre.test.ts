// supabase/functions/_shared/registre/registre.test.ts
// T1.4 — tests du registre : validation, confirmation, idempotence, retry, journal, catalogue Studio, MCP.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/registre/registre.test.ts
//   deno test --no-lock --no-check -A supabase/functions/_shared/registre/registre.test.ts
import * as na from 'node:assert/strict';
import {
  construireRegistre, depuisOutilMcp, exporterRegistre, IDEMPOTENCE_LECTURE, Registre, RETRY_AUCUN, RETRY_LECTURE,
  schemaSortieDe, validerEntree, versOutilMcp, type DefinitionOutil, type ResultatOutil,
} from './mod.ts';
import { classerException, classerResultat, type LigneJournal } from './executer.ts';
import { META_COPILOT } from './meta-copilot.ts';
import CATALOGUE from '../../../../src/spaces/promoteur/shared/echangeStudio/catalogueCommandesStudio.json' with { type: 'json' };

const base = (p: Partial<DefinitionOutil> & { id: string }): DefinitionOutil => ({
  version: 't', description: 'd', schemaEntree: { type: 'object', properties: { n: { type: 'integer', minimum: 1 }, confirmer: { type: 'boolean' } }, required: ['n'] },
  schemaSortie: schemaSortieDe(null), modes: ['quick'], visibleDuModele: true, origine: 'copilot-chat', famille: 'test', executant: 'edge',
  effet: 'lecture', permissions: { portee: 'public', sessionRequise: false }, preconditions: [], dependances: { lit: [], ecrit: [] },
  cout: { jetonsMimmoza: 'inconnu', eurFournisseur: 'inconnu', gpu: 'inconnu' }, duree: { typiqueS: 'inconnu', maxS: 'inconnu' },
  risque: 'faible', confirmation: 'jamais', validationEntree: 'signalee', retry: RETRY_AUCUN, journalisation: 'complete',
  idempotence: 'non-idempotent', schemaDonnees: null, ...p,
});
const fabrique = (defs: DefinitionOutil[]) => {
  const journal: LigneJournal[] = [];
  const pauses: number[] = [];
  const r = new Registre(defs, 'test', { journal: (l) => journal.push(l), dormir: async (ms) => { pauses.push(ms); }, maintenant: () => 1_000 });
  return { r, journal, pauses };
};
const OK: ResultatOutil = { status: 'ok', source: 's', data: { v: 1 } };

Deno.test('registre — validation : signalée (exécute et journalise) ou bloquante (refus motivé, rien exécuté)', async () => {
  na.deepEqual(validerEntree({ type: 'object', required: ['a'], properties: { a: { type: 'string', enum: ['x'] } } }, { a: 'y' }).ok, false);
  na.ok(validerEntree({ type: 'object', properties: { a: { type: 'number' } } }, { a: 2, __appel_id: 'serveur' }).ok, 'champs __ ignorés');
  const { r, journal } = fabrique([base({ id: 'sig' }), base({ id: 'blq', validationEntree: 'bloquante' })]);
  let appels = 0;
  const impl = async () => { appels++; return OK; };
  na.equal((await r.executer('sig', { n: 0 }, { portee: {} }, impl)).status, 'ok');
  na.equal(journal.at(-1)!.validation, 'signalee');
  na.ok(journal.at(-1)!.erreursValidation![0].includes('minimum'));
  const refus = await r.executer('blq', { n: 'deux' }, { portee: {} }, impl);
  na.equal(refus.status, 'error');
  na.match(refus.message!, /Entrée refusée/);
  na.equal(appels, 1, 'le mode bloquant n’exécute pas');
  na.equal(journal.at(-1)!.code, 'entree-invalide');
});

Deno.test('registre — confirmation (§ 25) : `registre` exige confirmer: true ; les protocoles des outils ne sont pas doublés', async () => {
  const { r, journal } = fabrique([
    base({ id: 'publier', effet: 'production', risque: 'eleve', confirmation: 'registre' }),
    base({ id: 'deux_temps', effet: 'modification', risque: 'moyen', confirmation: 'outil-deux-temps' }),
  ]);
  let appels = 0;
  const impl = async () => { appels++; return OK; };
  const sans = await r.executer('publier', { n: 1 }, { portee: {} }, impl);
  na.equal(sans.status, 'confirmation_requise');
  na.equal(appels, 0, 'rien n’est exécuté sans accord');
  na.equal(journal.at(-1)!.code, 'confirmation-requise');
  na.equal((await r.executer('publier', { n: 1, confirmer: true }, { portee: {} }, impl)).status, 'ok');
  na.equal(appels, 1);
  na.equal((await r.executer('deux_temps', { n: 1 }, { portee: {} }, impl)).status, 'ok', 'l’outil applique son propre aperçu');
  na.equal(appels, 2);
});

Deno.test('registre — idempotence : lecture identique servie dans la requête ; écriture, autre requête, autre compte, erreur : non', async () => {
  const { r, journal } = fabrique([
    base({ id: 'lire', idempotence: IDEMPOTENCE_LECTURE }),
    base({ id: 'ecrire', effet: 'modification', risque: 'moyen' }),
  ]);
  let n = 0;
  const impl = async () => ({ status: 'ok', source: 's', data: { appel: ++n } });
  const req = {};
  const a = await r.executer('lire', { n: 1, __reste_ms: 5 }, { portee: req, userId: 'u1' }, impl);
  const b = await r.executer('lire', { n: 1, __reste_ms: 9 }, { portee: req, userId: 'u1' }, impl);
  na.deepEqual(b, a, 'même résultat');
  na.equal(n, 1, 'un seul appel réel');
  na.equal(journal.at(-1)!.idempotence, 'servie');
  b.data!.appel = 99;
  na.equal((await r.executer('lire', { n: 1 }, { portee: req, userId: 'u1' }, impl)).data!.appel, 1, 'copie : le cache n’est pas altéré');
  await r.executer('lire', { n: 1 }, { portee: req, userId: 'u2' }, impl);
  na.equal(n, 2, 'jamais partagé entre comptes');
  await r.executer('lire', { n: 1 }, { portee: {}, userId: 'u1' }, impl);
  na.equal(n, 3, 'jamais partagé entre requêtes');
  await r.executer('ecrire', { n: 1 }, { portee: req, userId: 'u1' }, impl);
  await r.executer('lire', { n: 1 }, { portee: req, userId: 'u1' }, impl);
  na.equal(n, 5, 'une écriture vide la mémoire de la requête');
  const { r: r2 } = fabrique([base({ id: 'lire', idempotence: IDEMPOTENCE_LECTURE })]);
  let m = 0;
  const echec = async () => { m++; return { status: 'not_found', source: 's' }; };
  await r2.executer('lire', { n: 1 }, { portee: req }, echec);
  await r2.executer('lire', { n: 1 }, { portee: req }, echec);
  na.equal(m, 2, 'un échec n’est pas mémorisé');
});

Deno.test('registre — retry : panne transitoire relancée une fois (lecture) ; délai, budget de trace, métier, écriture : jamais', async () => {
  na.equal(classerResultat({ status: 'error', source: 's', message: 'HTTP 503 Service Unavailable' }), 'indisponible');
  na.equal(classerResultat({ status: 'error', source: 's', message: 'Timeout (25000ms dépassés)' }), 'delai');
  na.equal(classerResultat({ status: 'error', source: 's', message: 'Rate limit exceeded for trace abc' }), 'budget-trace');
  na.equal(classerResultat({ status: 'not_found', source: 's' }), 'metier');
  na.equal(classerResultat({ status: 'confirmation_requise', source: 's' }), null);
  na.equal(classerException(new TypeError('fetch failed')), 'indisponible');
  const { r, journal, pauses } = fabrique([
    base({ id: 'lire', retry: RETRY_LECTURE }),
    base({ id: 'ecrire', effet: 'modification', retry: RETRY_AUCUN }),
  ]);
  let n = 0;
  const pannepuisOk = async (): Promise<ResultatOutil> => (++n === 1 ? { status: 'error', source: 's', message: 'fetch failed' } : OK);
  na.equal((await r.executer('lire', { n: 1 }, { portee: {} }, pannepuisOk)).status, 'ok');
  na.equal(n, 2);
  na.equal(journal.at(-1)!.tentatives, 2);
  na.deepEqual(pauses, [400]);
  n = 0;
  const delai = async (): Promise<ResultatOutil> => { n++; return { status: 'error', source: 's', message: 'Timeout Anthropic (25000ms)' }; };
  na.equal((await r.executer('lire', { n: 1 }, { portee: {} }, delai)).status, 'error');
  na.equal(n, 1, 'un délai n’est pas relancé');
  n = 0;
  await r.executer('ecrire', { n: 1 }, { portee: {} }, panneuse());
  na.equal(n, 1, 'écriture en panne : une seule tentative');
  function panneuse() { return async (): Promise<ResultatOutil> => { n++; return { status: 'error', source: 's', message: '503' }; }; }
  na.equal(journal.at(-1)!.tentatives, 1, 'écriture : une seule tentative');
  // Exception transitoire relancée puis levée si elle persiste.
  let k = 0;
  await na.rejects(() => r.executer('lire', { n: 1 }, { portee: {} }, async () => { k++; throw new TypeError('fetch failed'); }), /fetch failed/);
  na.equal(k, 2);
});

Deno.test('registre — journal : une ligne par exécution ; entrées masquées si sensibles ; outil hors registre exécuté et signalé', async () => {
  const { r, journal } = fabrique([base({ id: 'secret', journalisation: 'sans-entrees-sensibles' })]);
  await r.executer('secret', { n: 1, siren: '123' }, { portee: {} }, async () => OK);
  na.equal(journal.at(-1)!.entree, '[masquée]');
  na.equal((await r.executer('inconnu', {}, { portee: {} }, async () => OK)).status, 'ok');
  na.equal(journal.at(-1)!.idempotence, 'hors-registre');
});

Deno.test('registre — métadonnées copilot-chat : cohérence § 8 (coût et durée : nombre sourcé ou « inconnu »)', () => {
  for (const [id, m] of Object.entries(META_COPILOT)) {
    if (m.risque === 'eleve') na.notEqual(m.confirmation, 'jamais', `${id} : risque élevé sans confirmation`);
    if (m.effet !== 'lecture') na.equal(m.idempotence, 'non-idempotent', `${id} : écriture mémorisée`);
    if (m.effet !== 'lecture') na.deepEqual(m.retry.surCodes, [], `${id} : écriture relancée`);
    for (const v of [m.cout.jetonsMimmoza, m.cout.eurFournisseur]) if (typeof v === 'number') na.ok(m.cout.source, `${id} : coût chiffré sans source`);
    for (const v of [m.duree.typiqueS, m.duree.maxS]) if (typeof v === 'number') na.ok(m.duree.source, `${id} : durée chiffrée sans source`);
    for (const v of [m.cout.jetonsMimmoza, m.cout.eurFournisseur, m.duree.typiqueS, m.duree.maxS]) {
      na.ok(typeof v === 'number' || v === 'inconnu' || v === 'devis', `${id} : valeur ${v}`);
    }
  }
});

Deno.test('registre — catalogue Studio : 176 commandes importées telles quelles, invisibles du modèle, destructions à risque élevé', () => {
  const r = construireRegistre({ outils: [], catalogue: CATALOGUE as never, options: { journal: () => {} } });
  na.equal(r.taille, (CATALOGUE as { nombre: number }).nombre);
  na.equal(r.taille, 176); // INTEGRATION-11 (D2, décision d'Albé du 07/12) : 175 → 176 (« montrer-plan-visite », lecture, chat: false)
  for (const d of r.liste()) {
    na.equal(d.visibleDuModele, false);
    na.equal(d.executant, 'studio-onglet');
    if (d.effet === 'destruction') { na.equal(d.risque, 'eleve', d.id); na.notEqual(d.confirmation, 'jamais', d.id); }
  }
  const creer = r.obtenir('studio:creer-batiment');
  na.ok(creer, 'studio:creer-batiment');
});

Deno.test('registre — MCP : import d’un outil tiers (confirmation du registre hors lecture) et export au format MCP', async () => {
  const tiers = depuisOutilMcp({ name: 'envoyer_dossier', description: 'Envoie le dossier au notaire', inputSchema: { type: 'object', properties: { email: { type: 'string' } }, required: ['email'] } }, 'notaires');
  na.equal(tiers.id, 'mcp:notaires:envoyer_dossier');
  na.equal(tiers.confirmation, 'registre');
  na.equal(tiers.cout.eurFournisseur, 'inconnu');
  na.equal(tiers.visibleDuModele, false);
  const lecture = depuisOutilMcp({ name: 'lire', inputSchema: { type: 'object' }, annotations: { readOnlyHint: true } }, 'x');
  na.equal(lecture.confirmation, 'jamais');
  const { r } = fabrique([tiers]);
  na.equal((await r.executer(tiers.id, { email: 'a@b.fr' }, { portee: {} }, async () => OK)).status, 'confirmation_requise');
  na.equal((await r.executer(tiers.id, { confirmer: true }, { portee: {} }, async () => OK)).status, 'error', 'entrée tierce validée (bloquante)');
  const mcp = versOutilMcp(base({ id: 'get_x', effet: 'lecture', idempotence: IDEMPOTENCE_LECTURE }));
  na.deepEqual(mcp.annotations, { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false });
  na.equal(mcp.inputSchema.type, 'object');
});

Deno.test('registre — export sérialisable (instantané versionné)', () => {
  const r = construireRegistre({ outils: [], catalogue: CATALOGUE as never, options: { journal: () => {} } });
  const e = exporterRegistre(r) as { nombre: number; outils: unknown[] };
  na.equal(e.nombre, e.outils.length);
  JSON.parse(JSON.stringify(e));
});
