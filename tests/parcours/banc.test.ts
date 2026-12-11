// tests/parcours/banc.test.ts — PARCOURS-BANC-1 (lot PC-L), étendu par PARCOURS-BANC-2 et PARCOURS-BANC-3
// Banc « Parcours complet » : le score ne doit pas BAISSER (planchers, pas objectifs : tests/parcours/planchers.json),
// ni en « production actuelle » (options de production, interrupteurs éteints) ni en « interrupteurs allumés ».
// Aucun réseau (fetch global interdit pendant le banc), aucun modèle, aucune base.
// Lancement (racine du dépôt) :
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs \
//        --import ./scripts/crochets-tests.mjs --test tests/parcours/banc.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { lancerBanc, tailleFixtures, FIXTURES, RACINE, MODES, type ModeBanc, type ResultatBanc } from '../../scripts/parcours/banc.ts';
import { GRILLE, GRILLE_V4, GRILLE_V6, calculerScore, type VersionGrille } from '../../scripts/parcours/banc-grille.ts';

type Planchers = { total: number; blocs: Record<string, number> };
type PlanchersModes = Planchers & { allumes?: Planchers };
type FichierPlanchers = PlanchersModes & { par_branche?: Record<string, PlanchersModes> };
// PARCOURS-BANC-5 (GRILLE À VALIDER PAR ALBÉ) : les planchers d'avant ont été mesurés avec la grille v4 et restent vérifiés
// AVEC ELLE (mêmes missions, notées en v4) ; les planchers de la grille v5 sont dans `grille_v5` (par branche seulement).
// PARCOURS-BANC-7 (GRILLE v6 À VALIDER PAR ALBÉ) : planchers de la grille v6 dans `grille_v6` (par branche seulement).
const fichierV4 = JSON.parse(readFileSync(join(RACINE, 'tests', 'parcours', 'planchers.json'), 'utf8')) as FichierPlanchers & { grille_v5?: { par_branche?: Record<string, PlanchersModes> }; grille_v6?: { par_branche?: Record<string, PlanchersModes> } };
const fichiers: Record<VersionGrille, FichierPlanchers | null> = { v4: fichierV4, v5: fichierV4.grille_v5 ? { ...(fichierV4.grille_v5 as FichierPlanchers), total: 0, blocs: {} } : null,
  v6: fichierV4.grille_v6 ? { ...(fichierV4.grille_v6 as FichierPlanchers), total: 0, blocs: {} } : null };
const fichier = fichierV4;
// PARCOURS-BANC-3 : planchers par branche, appliqués EN PLUS des planchers communs (le plus haut des deux, bloc par bloc).
// Branche DES PLANCHERS : variable BANC_BRANCHE, sinon branche courante du dépôt (worktree) ; inconnue = planchers communs seuls.
// PARCOURS-BANC-7 : BANC_BRANCHE choisit QUELS PLANCHERS sont vérifiés, PAS le code mesuré. Le banc mesure toujours le code
// de la copie où il tourne. Pour mesurer une branche X : copie (worktree) de X, `git restore --source parcours-banc-7 --
// scripts/parcours tests/parcours` dans cette copie, puis les tests avec BANC_BRANCHE = X (journal PARCOURS-BANC-7 § 5).
function brancheMesuree(): string | null {
  if (process.env.BANC_BRANCHE) return process.env.BANC_BRANCHE;
  try {
    const b = execFileSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: RACINE, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    return b && b !== 'HEAD' ? b : null;
  } catch { return null; }
}
const BRANCHE = brancheMesuree();
const duMode = (p: PlanchersModes | undefined, mode: ModeBanc): Planchers | undefined => (p ? (mode === 'allumes' ? p.allumes ?? p : p) : undefined);
const planchers = (mode: ModeBanc, g: VersionGrille = 'v4'): Planchers => {
  const f = fichiers[g] ?? { total: 0, blocs: {} };
  const commun = duMode(f, mode)!;
  const propre = duMode(BRANCHE ? f.par_branche?.[BRANCHE] : undefined, mode);
  if (!propre) return commun;
  const blocs: Record<string, number> = { ...commun.blocs };
  for (const [k, v] of Object.entries(propre.blocs)) blocs[k] = Math.max(blocs[k] ?? 0, v);
  return { total: Math.max(commun.total, propre.total), blocs };
};

const appelsReseau: string[] = [];
const fetchOrigine = globalThis.fetch;
const resultats = new Map<ModeBanc, ResultatBanc>();
async function banc(mode: ModeBanc): Promise<ResultatBanc> {
  if (resultats.has(mode)) return resultats.get(mode)!;
  globalThis.fetch = (async (u: unknown) => { appelsReseau.push(String(u)); throw new Error('réseau interdit dans le banc'); }) as typeof fetch;
  try { resultats.set(mode, await lancerBanc({ mode })); } finally { globalThis.fetch = fetchOrigine; }
  return resultats.get(mode)!;
}

test('la grille pèse 100 points en 13 blocs', () => {
  assert.equal(GRILLE.length, 13);
  assert.equal(GRILLE.reduce((s, b) => s + b.poids, 0), 100);
  // PARCOURS-BANC-5 : la grille v4 reste disponible, mêmes blocs et mêmes poids ; seuls B9 et B12 changent de critère.
  assert.deepEqual(GRILLE_V4.map((b) => [b.code, b.poids]), GRILLE.map((b) => [b.code, b.poids]));
  assert.deepEqual(GRILLE.filter((b, i) => b.critere !== GRILLE_V4[i].critere).map((b) => b.code), ['B9', 'B12']);
});

test('fixtures légères (< 5 Mo) et sourcées', () => {
  assert.ok(tailleFixtures() < 5 * 1024 * 1024, `fixtures : ${tailleFixtures()} octets`);
  const p = JSON.parse(readFileSync(join(FIXTURES, 'parcelles.json'), 'utf8')) as { cas: { sources: Record<string, string> }[] };
  assert.ok(p.cas.length >= 3 && p.cas.length <= 5);
  for (const c of p.cas) assert.ok(c.sources.contenance && c.sources.dvf, 'chaque parcelle porte ses sources');
  // PARCOURS-BANC-2 : chaque réponse API Carto enregistrée porte sa source et sa date.
  const api = JSON.parse(readFileSync(join(FIXTURES, 'cadastre-api', 'reponses.json'), 'utf8')) as { reponses: Record<string, { source: string; date: string }> };
  for (const [url, r] of Object.entries(api.reponses)) assert.ok(url.startsWith('https://apicarto.ign.fr/') && r.source && r.date, url);
});

for (const mode of MODES) {
  test(`[${mode}] le banc ne touche pas au réseau`, async () => {
    await banc(mode);
    assert.deepEqual(appelsReseau, []);
  });

  test(`[${mode}] score total au-dessus du plancher${BRANCHE && fichier.par_branche?.[BRANCHE] ? ` (planchers de ${BRANCHE})` : ''}`, async () => {
    const r = await banc(mode);
    for (const g of ['v4', 'v5', 'v6'] as const) {
      if (!fichiers[g]) continue;
      const s = r.scoresParGrille[g].score;
      assert.ok(s.total >= planchers(mode, g).total, `grille ${g} : score ${s.total} < plancher ${planchers(mode, g).total}`);
    }
  });

  test(`[${mode}] chaque bloc au-dessus de son plancher`, async () => {
    const r = await banc(mode);
    for (const g of ['v4', 'v5', 'v6'] as const) {
      if (!fichiers[g]) continue;
      for (const b of r.scoresParGrille[g].score.blocs) {
        const p = planchers(mode, g).blocs[b.code] ?? 0;
        assert.ok(b.points >= p, `grille ${g} : ${b.code} ${b.libelle} : ${b.points} < plancher ${p} (${b.detail})`);
      }
    }
  });

  test(`[${mode}] aucune donnée inventée : pas de bilan sans étude de marché, une question reste une question, jamais de prix simulé`, async () => {
    const r = await banc(mode);
    for (const m of r.missions) {
      const m13 = m.etapes.find((e) => e.code === 'M13');
      if (m13?.note === 'reussi') assert.ok((m.mesures.prixNeufM05 ?? 0) > 0 || m.appels.some((a) => a.outil === 'get_dvf_comparables'), `${m.cas} : bilan sans étude de marché`);
      if (m.statutMission === 'en_attente_saisie') assert.ok(m.question, `${m.cas} : mission en attente sans question`);
      if (m.reponseSimulee) assert.ok(!/prix/i.test(m.reponseSimulee.champ), `${m.cas} : prix simulé (${m.reponseSimulee.champ})`);
    }
  });
}

test('le banc dit ce que la branche sait faire, et les options suivent les interrupteurs', async () => {
  const p = await banc('production');
  const a = await banc('allumes');
  assert.equal(p.capacites.constats.length, 5);
  assert.equal(p.options.repliEcln, false, 'production : COPILOT_MISSION_REPLI_ECLN éteint par défaut');
  assert.equal(p.options.fond, false, 'production : COPILOT_MISSION_ASYNC éteint par défaut');
  assert.equal(a.options.repliEcln, a.capacites.repliEcln);
  assert.equal(a.options.fond, a.capacites.async);
  assert.equal(p.options.chercherCadastre, p.capacites.cadastre, 'accès cadastre : branché par défaut en production quand la branche le porte');
});

test('grille parcours-banc-3 : B12 ne compte que les interruptions dues à une question (décision d’Albé du 09/12, 21 h 55)', async () => {
  for (const mode of MODES) {
    const r = await banc(mode);
    const b12 = r.score.blocs.find((b) => b.code === 'B12')!;
    assert.match(b12.detail, /interrompues par une question|aucune question posée/);
    // Une mission close par une panne, sans question ni reprise, n'entre pas dans B12.
    for (const m of r.missions.filter((x) => x.entree === 'parcours' && !x.reponseSimulee && !x.etapes.some((e) => e.note === 'question'))) {
      assert.ok(!m.statutMission.startsWith('en_attente'), `${m.cas} : en attente sans question`);
    }
  }
});

test('PARCOURS-BANC-5 : --grille v4 redonne la grille précédente (mêmes missions), v6 par défaut (PARCOURS-BANC-7, GRILLE v6 À VALIDER PAR ALBÉ)', async () => {
  for (const mode of MODES) {
    const r = await banc(mode);
    assert.equal(r.grilleNotation, 'v6');
    assert.deepEqual(r.score, r.scoresParGrille.v6.score);
    assert.deepEqual(calculerScore(r.missions, r.constats, r.modulesOuverts, 'v4'), r.scoresParGrille.v4.score);
    // Seuls B9 et B12 peuvent différer entre v4 et v5.
    for (const b of r.scoresParGrille.v4.score.blocs.filter((x) => !['B9', 'B12'].includes(x.code))) {
      assert.deepEqual(r.scoresParGrille.v5.score.blocs.find((x) => x.code === b.code), b);
    }
  }
  const v4 = await lancerBanc({ mode: 'production', grille: 'v4' });
  assert.equal(v4.grilleNotation, 'v4');
  assert.deepEqual(v4.score, v4.scoresParGrille.v4.score);
});

test('PARCOURS-BANC-5 : grille v5 — B12 compte une question posée au lieu d’une panne ; B9 crédite la DPGF de M07', () => {
  const k = { moteurProuve: true, codeDpgfBilan: true, codeRendus: true };
  const etapes = (n: Record<string, string>, raisons: Record<string, string> = {}) => Object.entries(n).map(([code, note]) => ({ code, note: note as never, raison: raisons[code] ?? null }));
  const mesures = { sdpM03: null, prixNeufM05: null, gardeDossierBanque: null };
  const panne = { cas: 'a', entree: 'parcours' as const, adresseReelle: true, statutMission: 'terminee', etapes: etapes({ M06: 'echec' }, { M06: 'rembourse — Panne : aucune règle' }), mesures };
  const question = { cas: 'b', entree: 'parcours' as const, adresseReelle: true, statutMission: 'en_attente_saisie', etapes: etapes({ M06: 'question' }), mesures };
  const jnsp = { cas: 'c', entree: 'parcours' as const, adresseReelle: true, statutMission: 'terminee', repriseApresReponse: true, etapes: etapes({ M06: 'echec' }, { M06: 'rembourse — Panne : je ne sais pas' }), mesures };
  const retire = { cas: 'd', entree: 'parcours' as const, adresseReelle: true, statutMission: 'terminee', etapes: etapes({ M13: 'echec' }, { M13: 'retire — Dépend de M06' }), mesures };
  const b12 = (ms: never[], g: VersionGrille) => calculerScore(ms, k, [], g).blocs.find((b) => b.code === 'B12')!.points;
  assert.equal(b12([panne] as never[], 'v4'), 4, 'v4 : une panne sans question ne compte pas dans B12');
  assert.equal(b12([panne] as never[], 'v5'), 0, 'v5 : une panne sans question fait perdre le demi-bloc');
  assert.equal(b12([panne, question, jnsp] as never[], 'v5'), 2.67, '2 / 3 missions bloquées ont posé une question');
  assert.equal(b12([retire] as never[], 'v5'), 4, 'un module retiré (amont manquant) n’est pas une panne');
  const avecM07 = (n: string, sb: boolean) => ({ cas: 'e', entree: 'parcours' as const, adresseReelle: true, statutMission: 'terminee', etapes: etapes({ M07: n, M13: 'reussi' }), mesures: { ...mesures, secondBilanM07: sb } });
  const b9 = (m: unknown, g: VersionGrille) => calculerScore([m] as never[], k, [], g).blocs.find((b) => b.code === 'B9')!.points;
  assert.equal(b9(avecM07('pc_albe', true), 'v4'), 1);
  assert.equal(b9(avecM07('pc_albe', true), 'v5'), 2.5);
  assert.equal(b9(avecM07('reussi', true), 'v5'), 4);
  assert.equal(b9(avecM07('pc_albe', false), 'v5'), 1, 'sans second bilan, rien de plus');
});

test('PARCOURS-BANC-7 (GRILLE v6 À VALIDER PAR ALBÉ, D-B6-1) : un arrêt de M06 motivé par une règle lue n’est pas une panne sans question', () => {
  // Seul le critère de B12 change entre v5 et v6 ; mêmes blocs, mêmes poids.
  assert.deepEqual(GRILLE_V6.map((b) => [b.code, b.poids]), GRILLE.map((b) => [b.code, b.poids]));
  assert.deepEqual(GRILLE_V6.filter((b, i) => b.critere !== GRILLE[i].critere).map((b) => b.code), ['B12']);
  const k = { moteurProuve: true, codeDpgfBilan: true, codeRendus: true };
  const mesures = { sdpM03: null, prixNeufM05: null, gardeDossierBanque: null };
  const m06 = (raison: string) => ({ cas: 'r', entree: 'parcours' as const, adresseReelle: true, statutMission: 'terminee', etapes: [{ code: 'M06', note: 'echec' as const, raison }], mesures });
  // Raisons recopiées des deux arrêts de reglesDeclareesOuQuestion (mission-carte-saisie.ts), précédées de « rembourse — Panne : ».
  const ts03 = m06('rembourse — Panne : secteur de la carte communale non ouvert à la construction (ZN, TYPESECT 03), sauf exceptions prévues par la loi : aucun programme calculé ; à vérifier en mairie');
  const ts02 = m06('rembourse — Panne : secteur réservé aux activités : logement non admis, à vérifier en mairie (carte communale, ZA, TYPESECT 02 ; standard CNIG « Secteur réservé aux activités », art. R161-5 du code de l’urbanisme) : aucun programme de logements calculé');
  const sansSecteur = m06('rembourse — Panne : secteur de la carte communale non ouvert à la construction, sauf exceptions prévues par la loi : aucun programme calculé');
  const autre = m06('rembourse — Panne : aucune règle chiffrée lue par Mimmoza et règles non connues de l’utilisateur (« je ne sais pas »)');
  const b12 = (ms: unknown[], g: VersionGrille) => calculerScore(ms as never[], k, [], g).blocs.find((b) => b.code === 'B12')!;
  for (const x of [ts03, ts02]) {
    assert.equal(b12([x], 'v5').points, 0, 'v5 : compté comme une panne sans question');
    assert.equal(b12([x], 'v6').points, 4, 'v6 : pas une mission bloquée');
    assert.match(b12([x], 'v6').detail, /motivé\(s\) par une règle lue, non comptés comme bloqués \(v6\) : 1/);
  }
  assert.equal(b12([sansSecteur], 'v6').points, 0, 'sans secteur cité, l’arrêt reste une panne');
  assert.equal(b12([autre], 'v6').points, 0, 'une autre panne de M06 reste une panne');
  assert.equal(b12([ts03, autre], 'v6').points, 0, '1 bloquée (l’autre panne), 0 question');
  assert.equal(calculerScore([ts03] as never[], k, [], 'v6').total - calculerScore([ts03] as never[], k, [], 'v5').total, 4);
});

test('PARCOURS-BANC-7 : interrupteurs de parcours-integration-6 exercés en « interrupteurs allumés » seulement, quand la branche les porte', async () => {
  const p = await banc('production');
  const a = await banc('allumes');
  for (const k of ['COPILOT_M07_LIVRABLES_ACHETES', 'COPILOT_M07_VERSION_ATELIER', 'COPILOT_MISSION_FILM', 'COPILOT_MISSION_IMAGES']) {
    assert.ok(a.capacites.interrupteurs.some((x) => x.startsWith(`${k} : `)), `${k} : le banc dit s’il est exercé`);
  }
  // Production actuelle : rien de tout cela (interrupteurs éteints).
  for (const m of p.missions) {
    assert.ok(!m.mesures.rendu && !m.mesures.livrablesNonCompris && !m.mesures.versionAtelierM07, `${m.cas} : production inchangée`);
    for (const c of ['M14', 'M15']) assert.equal(m.etapes.find((e) => e.code === c)?.note, 'hors_mission');
  }
  const dit = (k: string) => a.capacites.interrupteurs.find((x) => x.startsWith(`${k} : `))!.includes('présent');
  for (const m of a.missions) {
    const fige = m.cas === 'ascain-AP0350';
    const k = m.mesures;
    const m07 = m.etapes.find((e) => e.code === 'M07')?.note;
    // Filtrage : M08, M09, M12b ne sont pas achetés (« bientôt ») → leurs livrables sont retirés ; le second bilan reste calculé.
    if (dit('COPILOT_M07_LIVRABLES_ACHETES') && m07 === 'pc_albe') {
      assert.deepEqual([...(k.livrablesNonCompris ?? [])].sort(), ['M08', 'M09', 'M12b'], `${m.cas} : livrables non achetés retirés`);
      assert.equal(k.secondBilanM07, true, `${m.cas} : second bilan toujours calculé`);
    }
    if (dit('COPILOT_M07_VERSION_ATELIER') && m07 === 'pc_albe') assert.equal(k.versionAtelierM07, 'ecrite', `${m.cas} : version de l’Atelier écrite par M07`);
    // Film (adresse) et images (identifiant) : Ascain AP0350 seulement, sur la version écrite par M07, jamais une autre.
    const code = m.entree === 'parcours' ? 'M15' : 'M14';
    const autre = m.entree === 'parcours' ? 'M14' : 'M15';
    if (fige && dit(code === 'M15' ? 'COPILOT_MISSION_FILM' : 'COPILOT_MISSION_IMAGES')) {
      assert.equal(m.etapes.find((e) => e.code === code)?.note, 'pc_albe', `${m.cas}/${m.entree} : ${code} livré (worker du PC, SIMULÉ)`);
      assert.equal(m.etapes.find((e) => e.code === autre)?.note, 'hors_mission', `${m.cas}/${m.entree} : ${autre} « bientôt » dans la grille de ${code}`);
      assert.equal(k.rendu?.code, code);
      assert.equal(k.rendu?.livre, true);
      assert.match(k.rendu?.conceptionRendue ?? '', /\/modele-v1-[a-f0-9]{8}\.mstudio\.json$/, 'la version 1, écrite par M07');
      assert.equal(m.statutMission, 'terminee');
    } else {
      assert.ok(!k.rendu, `${m.cas}/${m.entree} : aucun rendu commandé`);
      for (const c of ['M14', 'M15']) assert.equal(m.etapes.find((e) => e.code === c)?.note, 'hors_mission', `${m.cas}/${m.entree} ${c}`);
    }
  }
});
