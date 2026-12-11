// supabase/functions/copilot-chat/agent/parcours-integration-2.test.ts
// PARCOURS-INTEGRATION-2 — chiffres d'urbanisme LUS dans le chat et la mission (interrupteur COPILOT_URBA_CHIFFRES) :
//   · outil synthese_urbanisme : `chiffres` RETIRÉ sans l'interrupteur (sortie d'avant), transmis avec + consigne courte ;
//   · M03 transmet `chiffres` ; M06 calcule avec la hauteur / les niveaux LUS, questionne seulement si la hauteur est dans
//     `non_chiffres` (Lyon : « valeur reportée au document graphique », § 2.5 p. 411) ; contrôle du programme M06.
// Synthèses RÉELLES rejouées (fixtures/parcours-integration-2 : Ascain AP0350, Lyon EM0156, collecte du 02/12/2026) ;
// « H ≤ 9 m » : phrase FICTIVE (marquée). Aucun réseau, aucun modèle, aucune base.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/agent/parcours-integration-2.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { validerMessageBlocs } from '../../_shared/conversation/blocs.ts';
import { SaisieRequise, type ResultatModule } from '../../_shared/mission-carte/execution.ts';
import type { CodeModule } from '../../_shared/billing/catalogue.ts';
import type { LigneDevis } from '../../_shared/billing/mission.ts';
import type { SyntheseUrbanisme } from '../../_shared/urbanisme/synthese.ts';
import { chiffresUrbanisme } from '../../_shared/urbanisme/chiffres.ts';
import { extraireRegles } from '../../_shared/urbanisme/regles.ts';
import { CONSIGNE_CHIFFRES, INTERRUPTEUR_URBA_CHIFFRES, executerSyntheseUrbanisme, urbaChiffresActif, type SourcesUrbanisme } from './urbanisme.ts';
import { executeursReels, prealablesReels, type AppelerOutil } from './mission-carte-reels.ts';
import { CHAMP_HAUTEUR_SAISIE, QUESTION_HAUTEUR } from './mission-carte-saisie.ts';

const FX = new URL('../../_shared/urbanisme/fixtures/parcours-integration-2/', import.meta.url);
const lire = (n: string) => JSON.parse(readFileSync(new URL(n, FX), 'utf8')) as { synthese: SyntheseUrbanisme; bloc: unknown };
const ASCAIN = lire('synthese-ascain-AP0350.json');
const LYON = lire('synthese-lyon-EM0156.json');
const T0 = new Date(Date.UTC(2026, 11, 9, 18, 0, 0));
const RE_CONFORME = /\bconformes?\b/i;

const echec = (): Promise<never> => Promise.reject(new Error('non utilisé'));
function sources(f: { synthese: SyntheseUrbanisme; bloc: unknown }): SourcesUrbanisme {
  const s = { status: 'ok', data: {} } as never;
  return {
    point: () => Promise.resolve({ lat: 43.3468, lon: -1.6245, idu: String(f.synthese.parcelle?.idu ?? '64065000AP0350') }),
    zonage: () => Promise.resolve(s), prescriptions: () => Promise.resolve(s), reglement: () => Promise.resolve(null), servitudes: () => Promise.resolve(s),
    risques: () => Promise.resolve(s), ppr: () => Promise.resolve(s), monuments: () => Promise.resolve(s), parcelle: () => echec(),
    synthetiser: () => Promise.resolve({ synthese: JSON.parse(JSON.stringify(f.synthese)), bloc: JSON.parse(JSON.stringify(f.bloc)) }),
  };
}
const appeler = (f: { synthese: SyntheseUrbanisme; bloc: unknown }, chiffres: boolean): AppelerOutil => (nom, input) => (nom === 'synthese_urbanisme'
  ? executerSyntheseUrbanisme(input, sources(f), T0, { chiffres }) : Promise.resolve({ status: 'error', message: `outil inattendu ${nom}` }));
const ligne = (code: CodeModule) => ({ code } as LigneDevis);
const m01 = (idu: string, contenance: number): ResultatModule => ({ blocs: [], artefacts: [], donnees: { idu, lat: 43.3468, lng: -1.6245, code_insee: idu.slice(0, 5), contenance_m2: contenance, commune: 'test' } });
async function jusquaM03(f: { synthese: SyntheseUrbanisme; bloc: unknown }, chiffres: boolean, idu: string, contenance: number) {
  const ex = executeursReels({ appeler: appeler(f, chiffres), adresse: idu, urbaChiffres: chiffres });
  const livres = new Map<CodeModule, ResultatModule>([['M01', m01(idu, contenance)]]);
  livres.set('M03', await ex.M03!({ ligne: ligne('M03'), livres, montrerPartiel: async () => {} }));
  return { ex, livres };
}

test('interrupteur COPILOT_URBA_CHIFFRES : seule la valeur exacte « actif » l’allume (éteint par défaut)', () => {
  assert.equal(INTERRUPTEUR_URBA_CHIFFRES, 'COPILOT_URBA_CHIFFRES');
  assert.equal(urbaChiffresActif(() => undefined), false);
  assert.equal(urbaChiffresActif(() => 'oui'), false);
  assert.equal(urbaChiffresActif((k) => (k === 'COPILOT_URBA_CHIFFRES' ? 'actif' : undefined)), true);
});

test('outil synthese_urbanisme : éteint → `chiffres` retiré, sortie IDENTIQUE à celle d’avant ; allumé → `chiffres` + consigne (citer, questionner)', async () => {
  const off = await executerSyntheseUrbanisme({}, sources(ASCAIN), T0, { chiffres: false });
  const parDefaut = await executerSyntheseUrbanisme({}, sources(ASCAIN), T0);
  assert.deepEqual(parDefaut, off, 'défaut = interrupteur éteint');
  const { chiffres: _c, ...avant } = JSON.parse(JSON.stringify(ASCAIN.synthese)) as Record<string, unknown>;
  const d = off.data as Record<string, unknown>;
  assert.equal('chiffres' in d, false);
  assert.deepEqual(Object.keys(d), [...Object.keys(avant), 'summary', 'consignes', 'bloc_affichage'], 'mêmes clés, même ordre qu’avant la fusion');
  assert.ok(!String(d.consignes).includes('non_chiffres'));
  const on = await executerSyntheseUrbanisme({}, sources(ASCAIN), T0, { chiffres: true });
  const e = on.data as Record<string, Record<string, unknown>>;
  assert.equal(e.chiffres.version, 'urba-chiffres-1');
  assert.equal((e.chiffres.hauteur_max_m as Record<string, unknown>).valeur, 7);
  assert.equal(String(e.consignes), `${String(d.consignes)}${CONSIGNE_CHIFFRES}`);
  assert.match(CONSIGNE_CHIFFRES, /article et sa page/); assert.match(CONSIGNE_CHIFFRES, /non_chiffres/); assert.match(CONSIGNE_CHIFFRES, /questionne l'utilisateur/);
});

test('M03 : `chiffres` dans ses données seulement avec l’interrupteur ; sinon données d’avant', async () => {
  const on = (await jusquaM03(ASCAIN, true, '64065000AP0350', 1487)).livres.get('M03')!;
  const off = (await jusquaM03(ASCAIN, false, '64065000AP0350', 1487)).livres.get('M03')!;
  assert.equal((on.donnees!.chiffres as Record<string, unknown>).version, 'urba-chiffres-1');
  assert.equal('chiffres' in off.donnees!, false);
  const { chiffres: _c, ...reste } = on.donnees as Record<string, unknown>;
  assert.deepEqual(reste, off.donnees, 'le reste des données M03 est inchangé');
  assert.deepEqual(on.blocs, off.blocs);
});

test('Ascain (réel, interrupteur allumé) : M06 sur l’enveloppe (594 m² × 2 niveaux) + contrôle du programme contre les valeurs lues, bloc validé, jamais « conforme »', async () => {
  const { ex, livres } = await jusquaM03(ASCAIN, true, '64065000AP0350', 1487);
  const pre = await prealablesReels(appeler(ASCAIN, true), { urbaChiffres: true }).M06!({ ligne: ligne('M06'), livres, saisies: {} });
  assert.equal(pre, undefined, 'SDP calculée par l’enveloppe : aucun préalable');
  const r = await ex.M06!({ ligne: ligne('M06'), livres, montrerPartiel: async () => {} });
  assert.equal(r.donnees?.sdp_m2, 1188);
  const cg = r.donnees?.controle_gabarit as { depassements: number; alertes: Array<{ champ: string; nature: string; message: string }> };
  assert.equal(cg.depassements, 0, 'R+1 × 3 m = 6 m ≤ 7 m (UC 10) ; 594 m² ≤ 40 % (arrondi bas)');
  assert.ok(cg.alertes.some((a) => a.champ === 'recul_limites_m' && a.nature === 'non_controle' && /\(H - 3\)/.test(a.message)), 'prospect : retrait non fourni par le programme, exigence dite');
  assert.deepEqual(r.blocs.map((b) => b.type), ['contraintes_reglementaires', 'texte']);
  const v = validerMessageBlocs({ version: 1, blocs: JSON.parse(JSON.stringify(r.blocs)) });
  assert.ok(v.ok && v.message!.blocs.every((b) => b.type !== 'bloc_invalide'), JSON.stringify(v.erreurs));
  const md = (r.blocs[1] as { markdown: string }).markdown;
  assert.match(md, /Contrôle — programme M06, contre les valeurs LUES du règlement/);
  assert.ok(!RE_CONFORME.test(JSON.stringify(r.blocs)));
  // Éteint : M06 d'avant (un seul bloc texte, aucune donnée de contrôle).
  const off = await jusquaM03(ASCAIN, false, '64065000AP0350', 1487);
  const r0 = await off.ex.M06!({ ligne: ligne('M06'), livres: off.livres, montrerPartiel: async () => {} });
  assert.deepEqual(r0.blocs.map((b) => b.type), ['texte']);
  assert.equal('controle_gabarit' in r0.donnees!, false);
  assert.ok(!/Contrôle —/.test((r0.blocs[0] as { markdown: string }).markdown));
});

test('Lyon 3e (réel) : hauteur dans `non_chiffres` → la question porte le motif lu (document graphique, § 2.5, p. 411) ; éteint → question d’avant', async () => {
  const on = await jusquaM03(LYON, true, '69383000EM0156', 4696);
  assert.equal(on.livres.get('M03')!.donnees!.sdp_brute_m2, null);
  await assert.rejects(prealablesReels(appeler(LYON, true), { urbaChiffres: true }).M06!({ ligne: ligne('M06'), livres: on.livres, saisies: {} }), (e: unknown) => {
    assert.ok(e instanceof SaisieRequise);
    assert.equal(e.demande.champ, CHAMP_HAUTEUR_SAISIE);
    assert.match(e.demande.question, /document graphique/); assert.match(e.demande.question, /p\. 411/);
    assert.match(String(e.demande.explication), /Motif lu : valeur reportée au document graphique/);
    assert.match(String(e.demande.explication), /Aucune hauteur n’est supposée/);
    return true;
  });
  const off = await jusquaM03(LYON, false, '69383000EM0156', 4696);
  await assert.rejects(prealablesReels(appeler(LYON, false), { urbaChiffres: false }).M06!({ ligne: ligne('M06'), livres: off.livres, saisies: {} }), (e: unknown) => {
    assert.ok(e instanceof SaisieRequise);
    assert.equal(e.demande.question, QUESTION_HAUTEUR, 'éteint : question d’avant');
    assert.ok(!/Motif lu/.test(String(e.demande.explication)));
    return true;
  });
  // Réponse de l'utilisateur (« R+4 ») : programme saisi, comme avant ; implantation sur limite lue → aucune alerte de retrait.
  const pre = await prealablesReels(appeler(LYON, true), { urbaChiffres: true }).M06!({ ligne: ligne('M06'), livres: on.livres, saisies: { [CHAMP_HAUTEUR_SAISIE]: { hauteurM: null, niveaux: 5, lu: 'R+4, soit 5 niveau(x)' } } });
  const r = await on.ex.M06!({ ligne: ligne('M06'), livres: on.livres, prealable: pre, montrerPartiel: async () => {} });
  assert.equal(r.donnees?.hauteur_saisie, true);
  const cg = r.donnees?.controle_gabarit as { alertes: Array<{ champ: string; nature: string }> };
  assert.ok(cg.alertes.some((a) => a.champ === 'hauteur_max_m' && a.nature === 'non_controle'), 'hauteur non lue : non contrôlée, à demander');
  assert.ok(!cg.alertes.some((a) => a.champ === 'recul_limites_m' && a.nature === 'depassement_a_verifier'));
});

test('hauteur LUE hors enveloppe (« H ≤ 9 m », FICTIF) : M06 calcule sans rien demander (9 m ÷ 3 m → 3 niveaux), marqué « lue au règlement » ; éteint → question d’avant', async () => {
  const pages = [{ page: 12, texte: 'ARTICLE UB 10 - Hauteur des constructions\n\nLa hauteur des constructions se mesure à partir du terrain naturel avant travaux, les ouvrages techniques, cheminées et autres superstructures étant exclus du calcul. H ≤ 9 m.\n' }];
  const doc = { libelle: 'règlement FICTIF (test)', url: null };
  const ex = extraireRegles({ pages, zone: 'UB', document: doc });
  const chiffres = chiffresUrbanisme({ regles: ex.regles, non_resolues: ex.non_resolues, pages, document: doc });
  assert.equal(chiffres.hauteur_max_m?.origine, 'lecture_complementaire');
  const donneesM03 = { statut_global: 'a_verifier_professionnel', zone: 'UB', sdp_brute_m2: null, enveloppe_statut: 'partielle', niveaux: null, emprise_max_m2: 500, surface_terrain_m2: 1250, hauteur_max_m: null, limites: [], manquants: ['hauteur maximale'], chiffres };
  const livres = new Map<CodeModule, ResultatModule>([['M01', m01('64065000AB0001', 1250)], ['M03', { blocs: [], artefacts: [], donnees: donneesM03 }]]);
  const pre = await prealablesReels(appeler(ASCAIN, true), { urbaChiffres: true }).M06!({ ligne: ligne('M06'), livres, saisies: {} });
  const lu = (pre as { programme_lu: { sdp_m2: number; niveaux: number; references: string[] } }).programme_lu;
  assert.equal(lu.niveaux, 3); assert.equal(lu.sdp_m2, 1500); assert.deepEqual(lu.references, ['Article UB 10, p. 12']);
  const exs = executeursReels({ appeler: appeler(ASCAIN, true), adresse: 'x', urbaChiffres: true });
  const r = await exs.M06!({ ligne: ligne('M06'), livres, prealable: pre, montrerPartiel: async () => {} });
  assert.equal(r.donnees?.sdp_m2, 1500); assert.equal(r.donnees?.hauteur_lue, true); assert.equal(r.donnees?.niveaux_lus, 3);
  assert.match(JSON.stringify(r.blocs), /lue au règlement/);
  assert.ok(!/saisi par l’utilisateur/.test(JSON.stringify(r.blocs)));
  await assert.rejects(prealablesReels(appeler(ASCAIN, false), { urbaChiffres: false }).M06!({ ligne: ligne('M06'), livres, saisies: {} }), (e: unknown) => e instanceof SaisieRequise && e.demande.question === QUESTION_HAUTEUR);
});
