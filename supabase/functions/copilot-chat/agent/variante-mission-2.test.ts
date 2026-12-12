// supabase/functions/copilot-chat/agent/variante-mission-2.test.ts
// =============================================================================
// VARIANTE-MISSION-2 — la variante de programme RETENUE (FAISA-SUITE-1), gardée à la validation du devis
// (VARIANTE-M07-1), devient le programme de TOUTE la mission de fond : M06 présente le plafond calculé ET le programme
// retenu, M13 calcule son bilan sur le programme retenu, M17 (dossier banque), `projet_mission` et M07 le portent.
// Interrupteur DÉPENDANT COPILOT_VARIANTE_MISSION=actif (exige COPILOT_VARIANTE_RETENUE + COPILOT_VARIANTES_PROGRAMME).
//   · COPILOT_VARIANTE_RETENUE éteint : identique à l'octet, facturation comprise (quel que soit COPILOT_VARIANTE_MISSION) ;
//   · COPILOT_VARIANTE_RETENUE allumé, COPILOT_VARIANTE_MISSION éteint : comportement de VARIANTE-M07-1, inchangé.
//
// Données (les mêmes que variante-m07-1.test.ts) : Ascain AP0350 — variante B RÉELLE de `comparer_trois_programmes` ;
// sorties réelles figées de PARCOURS-COMPLET-1 pour M01–M06 ; VRAIS exécutants M13 et M17 ; prix de vente SAISI
// 5 200 € HT (valeur SIMULÉE de parcours-mission-1.test.ts) ; service moteur SIMULÉ (sortie figée : seule la DEMANDE
// est vérifiée). Aucun réseau, base ni modèle.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test supabase/functions/copilot-chat/agent/variante-mission-2.test.ts
// =============================================================================
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import type { CodeModule } from '../../_shared/billing/catalogue.ts';
import { grilleM07 } from '../../_shared/billing/grille-m07.ts';
import { devisDeSelection, type ValidationMission } from '../../_shared/mission-carte/configurateur.ts';
import { PortFacturationMemoire, type ContexteExecution, type Executeurs, type ResultatModule } from '../../_shared/mission-carte/execution.ts';
import type { ClientMissionCarte } from '../../_shared/mission-carte/port-supabase.ts';
import { validerMessageBlocs, type Bloc } from '../../_shared/conversation/blocs.ts';
import type { SortiesMission } from '../../_shared/projet/pontMission.ts';
import { fauxClient, nouvelleBase } from '../../projet-core-v1/tests/faux-client.ts';
import { clientFictif, type Tables } from '../../_shared/mission-file/__outils__/tablesFictives.ts';
import { lirePoint, type PointMission } from '../../_shared/mission-file/point.ts';
import { depotPointSupabase } from '../../_shared/mission-file/supabase.ts';
import { avancerTranche } from '../../_shared/mission-file/tranche.ts';
import { varianteDeLaMission } from '../../_shared/mission-file/dossierMoteur.ts';
import { prealableM07 } from './mission-m07.ts';
import { executeursReels, type AppelerOutil } from './mission-carte-reels.ts';
import { programmeRetenuDeM06, projetMissionDuRapport } from './mission-carte-documents.ts';
import { CHAMP_PRIX_SAISI, prealableM13 } from './mission-carte-saisie.ts';
import { avecMissionDeFond, construireMissionDeFond, projetMissionDeLIssue } from './mission-fond.ts';
import type { DependancesMissionCarte } from './mission-carte.ts';
import { CHAMP_SOURCES_TOUR, executerComparerProgrammesSources } from './variantes-sources.ts';
import { INTERRUPTEUR_VARIANTE_RETENUE, resoudreVarianteRetenue, type VarianteRetenue } from './variante-retenue.ts';
import { CHAMP_VARIANTE_MISSION, INTERRUPTEUR_VARIANTE_MISSION, avecVarianteMission, libelleColonneM13, varianteMissionActif } from './variante-mission.ts';

const ECLN: SortiesMission = JSON.parse(readFileSync(new URL('../../_shared/projet/__fixtures__/parcours-complet-1/mission-ascain-AP0350-repli-ecln.json', import.meta.url), 'utf8'));
const URBA = JSON.parse(readFileSync(new URL('../../_shared/urbanisme/fixtures/parcours-integration-2/synthese-ascain-AP0350.json', import.meta.url), 'utf8')) as { synthese: Record<string, unknown>; bloc: Record<string, unknown> };
const MOTEUR_FIGE = JSON.parse(readFileSync(new URL('../../_shared/mission-file/__fixtures__/mission-m07-1/moteur-ascain-parcours-moteur-1.json', import.meta.url), 'utf8')) as Record<string, unknown>;
const ASCAIN = JSON.parse(readFileSync(new URL('./__fixtures__/faisa-variantes-1/urbanisme-64065000AP0350.json', import.meta.url), 'utf8'));
// Identifiants d'ESSAI (données de test).
const A = '00000000-0000-4000-8000-0000000007b2';
const M = '00000000-0000-4000-8000-00000000f7b2';
const CONV = '00000000-0000-4000-8000-00000000c7b2';
const CLE = 'mc-ascain-variante-mission-2';
const ADRESSE = 'Parcelle 64065000AP0350, Ascain (essai PARCOURS-COMPLET-1)';
const T0 = Date.UTC(2026, 11, 12, 15, 0, 0);
const SEL: CodeModule[] = ['M01', 'M03', 'M04', 'M05', 'M06', 'M07', 'M13', 'M17'];
const PRIX_HT = 5200; // valeur SIMULÉE (parcours-mission-1.test.ts)
const BASE: Record<string, string> = {
  COPILOT_MISSION_M07: 'actif', COPILOT_MISSION_ASYNC: 'actif', COPILOT_MISSION_MOTEUR_DOSSIER: 'actif', PROJET_CORE_ACCEPTER_V2: '1',
  COPILOT_URBA_CHIFFRES: 'actif', COPILOT_MISSION_FOND_SECRET: 'x'.repeat(40), COPILOT_SECOND_BILAN_PRIX_M13: 'actif',
};
/** VARIANTE-M07-1 : seul M07 prend la variante. */
const M07_SEUL: Record<string, string> = { ...BASE, [INTERRUPTEUR_VARIANTE_RETENUE]: 'actif', COPILOT_VARIANTES_PROGRAMME: 'actif' };
/** VARIANTE-MISSION-2 : toute la mission. */
const ALLUME: Record<string, string> = { ...M07_SEUL, [INTERRUPTEUR_VARIANTE_MISSION]: 'actif' };
const env = (o: Record<string, string>) => (k: string) => o[k];
const appeler: AppelerOutil = (nom) => Promise.resolve(nom === 'get_dvf_comparables' ? { status: 'erreur', message: 'non rejoué hors ligne (test)' } : { status: 'erreur', message: `outil ${nom} non attendu` });
const BANNIS = /\bconforme\b/i;
const DEMANDE = 'Propose trois programmes et sélectionne le meilleur compromis entre rentabilité et qualité architecturale.';

/** Variante B RÉELLE retenue (« Je retiens la variante B ») — même construction que variante-m07-1.test.ts. */
function varianteB(): VarianteRetenue {
  const entree = { prix_vente_neuf_eur_m2: { valeur: 5500, source: 'utilisateur' }, foncier_eur: { valeur: 400_000, source: 'utilisateur' } };
  const sortie = executerComparerProgrammesSources({ ...entree, [CHAMP_SOURCES_TOUR]: {
    sorties: [{ name: 'synthese_urbanisme', output: { status: 'ok', source: 'synthese_urbanisme', data: ASCAIN.synthese } }],
    textes_utilisateur: [DEMANDE, 'Je vise 5 500 €/m² en vente, le terrain est proposé à 400 000 €.'],
  } }) as unknown as { status: string; data: { question_validation: string } };
  assert.equal(sortie.status, 'ok');
  const v = resoudreVarianteRetenue(sortie, [
    { role: 'user', texte: DEMANDE }, { role: 'assistant', texte: `Tableau…\n${sortie.data.question_validation}` }, { role: 'user', texte: 'Je retiens la variante B' },
  ], { ...entree, surface_terrain_m2: 1487 });
  assert.ok(v, 'variante B retenue');
  return v!;
}
const B = varianteB();

function monde() {
  const t: Tables = { agent_missions: [{ id: M, user_id: A, type: 'mission_carte', statut: 'en_cours', conversation_id: CONV, criteres: { cle_mission: CLE }, etat: {} }], moteur_jobs: [], agent_conceptions: [] };
  const fc = fauxClient(nouvelleBase(), A);
  const tf = clientFictif(t);
  const db = { rpc: tf.rpc, from: (n: string) => (['projects', 'projet_versions', 'projet_jalons'].includes(n) ? fc.from(n) : tf.from(n)) } as unknown as ClientMissionCarte;
  return { t, db };
}

/** M01–M06 : sorties réelles figées ; M13 et M17 : VRAIS exécutants. `m06Reel` : VRAI exécutant M06 (sur M03 figé). */
function executeurs(o: { m01?: Record<string, unknown>; m06?: Record<string, unknown>; m06Reel?: boolean } = {}): Executeurs {
  const d = ECLN.donnees as Record<string, Record<string, unknown>>;
  const ex: Executeurs = {};
  for (const code of ['M01', 'M03', 'M04', 'M05', 'M06'] as CodeModule[]) {
    ex[code] = () => Promise.resolve({
      blocs: code === 'M03' ? [URBA.bloc as unknown as Bloc] : [{ type: 'texte', markdown: `Sortie réelle figée de l’essai PARCOURS-COMPLET-1 — ${code}` } as Bloc],
      artefacts: [`fixture:parcours-complet-1:${code}`],
      donnees: code === 'M01' ? { ...d.M01, ...(o.m01 ?? {}) } : code === 'M03' ? { ...d.M03, chiffres: URBA.synthese.chiffres } : code === 'M05' ? { prixNeufM2: null, refPrixNeuf: null, transactionsNeuf: 0 } : code === 'M06' && o.m06 ? { ...d.M06, ...o.m06 } : (d[code] ?? {}),
    } satisfies ResultatModule);
  }
  const reels = executeursReels({ appeler, adresse: ADRESSE });
  if (o.m06Reel) ex.M06 = reels.M06;
  ex.M13 = reels.M13;
  ex.M17 = reels.M17;
  return ex;
}

const pointDe = (w: ReturnType<typeof monde>) => lirePoint((w.t.agent_missions[0] as { etat: unknown }).etat) as PointMission;
const emissions = (p: PointMission, code: string) => p.emissions.filter((e) => e.code === code && !e.partiel);
const blocsDe = (p: PointMission, code: string, n = 0) => emissions(p, code)[n].blocs as Bloc[];
const donneesDe = (p: PointMission, code: CodeModule) => p.modules[code]!.resultat!.donnees as Record<string, any>;
const md = (b: Bloc | undefined) => String((b as { markdown?: string } | undefined)?.markdown ?? '');
const valider = (blocs: readonly Bloc[]) => {
  const v = validerMessageBlocs({ version: 1, blocs: JSON.parse(JSON.stringify(blocs)) });
  assert.ok(v.ok && v.message!.blocs.every((b) => b.type !== 'bloc_invalide'), JSON.stringify(v.erreurs));
};
type Synthese = { titre: string; ca: { valeur: number }; prixRevient: { valeur: number }; marge: { valeur: number }; avertissements: string[] };
const synthese = (blocs: readonly Bloc[]) => blocs.find((b) => b.type === 'synthese_financiere') as unknown as Synthese;

/**
 * Mission de fond complète (même déroulé que variante-m07-1.test.ts) : tranche 1 = LANCEMENT PAR LE CHAT ; le moteur
 * finit ; tranche 2 = ROUTE PLANIFIÉE, ou REPRISE DANS LE CHAT quand M13 a posé la question du prix.
 */
async function mission(o: { lire: (k: string) => string | undefined; variante?: unknown; prixAuLancement?: boolean; sel?: CodeModule[]; ex?: Parameters<typeof executeurs>[0] }) {
  const w = monde();
  const sel = o.sel ?? SEL;
  let now = T0;
  const horloge = () => now;
  const devis = devisDeSelection(sel, { maintenant: T0, grille: grilleM07() });
  const validation: ValidationMission = { missionId: CLE, selection: sel, totalJetons: devis.total_jetons, versionGrille: devis.version_grille, empreinteCatalogue: devis.empreinte_catalogue, adresse: ADRESSE };
  const port = Object.assign(new PortFacturationMemoire(9000, horloge), { missionId: M });
  const prealables = { M07: prealableM07, M13: prealableM13({ appeler }) };
  const deps = { reel: { userId: A, creerPort: () => port, executeurs: () => executeurs(o.ex), prealables: () => prealables } } as unknown as DependancesMissionCarte;
  const chat = avecMissionDeFond(deps, { admin: () => w.db, lire: o.lire, horloge, conversationId: CONV, projetId: null, ...(o.variante !== undefined ? { varianteRetenue: o.variante } : {}) });
  const prix = o.prixAuLancement === false ? {} : { [CHAMP_PRIX_SAISI]: PRIX_HT };
  const i1 = await chat.reel!.fond!.lancer(validation, devis, prix);
  const p1 = pointDe(w);
  const json1 = JSON.stringify(p1);
  const job = w.t.moteur_jobs[0] as Record<string, unknown> | undefined;
  const demande = job ? JSON.parse(JSON.stringify(job.params)) as { entree: Record<string, unknown> } : null;
  if (!job) return { w, port, i1, i2: i1, p1, p2: p1, json1, demande };
  job.statut = 'termine';
  job.resultat = JSON.parse(JSON.stringify(MOTEUR_FIGE));
  now = T0 + 120_000;
  if (o.prixAuLancement === false) {
    assert.equal(i1.rapport.statut, 'en_attente_saisie', i1.point.journal.join('\n'));
    const reprise = (port.attente!.reprise.saisies ?? {}) as Record<string, unknown>;
    const i2 = await chat.reel!.fond!.reprendre({ port: port as never, executeurs: executeurs(o.ex), prealables, saisies: { ...reprise, [CHAMP_PRIX_SAISI]: PRIX_HT }, cle: CLE });
    return { w, port, i1, i2: i2!, p1, p2: pointDe(w), json1, demande };
  }
  assert.equal(i1.rapport.statut, 'a_suivre', i1.point.journal.join('\n'));
  const m = { id: M, user_id: A, conversation_id: CONV, projet_id: null, point: p1 } as never;
  const construction = await construireMissionDeFond(m, { db: w.db, lire: o.lire, executer: () => Promise.reject(new Error('aucun outil attendu')), horloge });
  const r2 = await avancerTranche({ port, depot: depotPointSupabase(w.db, () => M), point: p1, ...construction, horloge, budgetMs: 3_600_000 });
  return { w, port, i1, i2: r2, p1, p2: pointDe(w), json1, demande };
}

const euros = (n: number) => `${String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} €`;
/** Programme (logements, SHAB) porté par chaque module — pour le test de cohérence. */
function programmes(x: Awaited<ReturnType<typeof mission>>) {
  const d13 = donneesDe(x.p2, 'M13'), d17 = donneesDe(x.p2, 'M17'), d06 = donneesDe(x.p2, 'M06');
  const b13 = d13.bilan_programme?.data?.programme as { logements: number; shab_m2: number; sdp_m2: number };
  return {
    M06: { logements: d06.logements, shab_m2: d06.shab_m2, sdp_m2: d06.sdp_m2 },
    M13: { logements: b13.logements, shab_m2: b13.shab_m2, sdp_m2: b13.sdp_m2 },
    M17: { logements: d17.projet.programme.logements, shab_m2: d17.projet.programme.shab_m2, sdp_m2: d17.projet.programme.sdp_m2 },
    M07: x.demande ? { logements: (x.demande.entree.programme as any).logements, shab_m2: (x.demande.entree.programme as any).shab_m2, sdp_m2: (x.demande.entree.programme as any).sdp_m2 } : null,
  };
}

test('interrupteur : COPILOT_VARIANTE_MISSION exige COPILOT_VARIANTE_RETENUE et COPILOT_VARIANTES_PROGRAMME ; éteint ou sans variante, les exécutants sont rendus tels quels (même objet)', () => {
  assert.equal(varianteMissionActif(env(ALLUME)), true);
  assert.equal(varianteMissionActif(env(M07_SEUL)), false);
  assert.equal(varianteMissionActif(env({ ...BASE, [INTERRUPTEUR_VARIANTE_MISSION]: 'actif' })), false, 'sans COPILOT_VARIANTE_RETENUE');
  assert.equal(varianteMissionActif(env({ ...BASE, [INTERRUPTEUR_VARIANTE_MISSION]: 'actif', [INTERRUPTEUR_VARIANTE_RETENUE]: 'actif' })), false, 'sans COPILOT_VARIANTES_PROGRAMME');
  assert.equal(varianteMissionActif(env({ ...ALLUME, [INTERRUPTEUR_VARIANTE_MISSION]: 'oui' })), false, 'seule la valeur « actif »');
  const ex = executeurs();
  assert.equal(avecVarianteMission(ex, B, env(BASE)), ex);
  assert.equal(avecVarianteMission(ex, B, env(M07_SEUL)), ex);
  assert.equal(avecVarianteMission(ex, B, env({ ...BASE, [INTERRUPTEUR_VARIANTE_MISSION]: 'actif' })), ex);
  assert.equal(avecVarianteMission(ex, null, env(ALLUME)), ex);
  const enveloppe = avecVarianteMission(ex, B, env(ALLUME));
  assert.notEqual(enveloppe, ex);
  for (const c of ['M01', 'M03', 'M04', 'M05', 'M17'] as CodeModule[]) assert.equal(enveloppe[c], ex[c], `${c} : exécutant non enveloppé`);
});

test('éteint : identique À L’OCTET avec ou sans variante retenue (point de reprise, demande au moteur, émissions, journal, facturation), même si COPILOT_VARIANTE_MISSION est posé seul', async () => {
  const sans = await mission({ lire: env(BASE) });
  for (const lire of [env(BASE), env({ ...BASE, [INTERRUPTEUR_VARIANTE_MISSION]: 'actif' }), env({ ...BASE, [INTERRUPTEUR_VARIANTE_MISSION]: 'actif', [INTERRUPTEUR_VARIANTE_RETENUE]: 'actif' })]) {
    const avec = await mission({ lire, variante: B });
    assert.equal(avec.json1, sans.json1, 'point après le lancement : identique à l’octet');
    assert.equal(JSON.stringify(avec.p2), JSON.stringify(sans.p2), 'point final : identique à l’octet');
    assert.deepEqual(avec.demande, sans.demande);
    assert.deepEqual(avec.port.operations, sans.port.operations, 'facturation identique');
    assert.deepEqual(avec.i1.rapport.journal, sans.i1.rapport.journal);
    assert.deepEqual(avec.i2.rapport.journal, sans.i2.rapport.journal);
    assert.equal(JSON.stringify(projetMissionDeLIssue(avec.i2)), JSON.stringify(projetMissionDeLIssue(sans.i2)));
    assert.ok(!avec.json1.includes(CHAMP_VARIANTE_MISSION) && !JSON.stringify(avec.p2).includes('programme_variante') && !JSON.stringify(avec.p2).includes('programme_retenu'));
  }
  // Allumé SANS variante retenue dans la conversation : identique aussi.
  const allumeSans = await mission({ lire: env(ALLUME) });
  assert.equal(JSON.stringify(allumeSans.p2), JSON.stringify(sans.p2));
  assert.deepEqual(allumeSans.port.operations, sans.port.operations);
  // Référence : libellé de la colonne inchangé, toute la mission sur le plafond.
  assert.ok(md(blocsDe(sans.p2, 'M07').find((b) => md(b).includes('### Second bilan'))).includes('| | Bilan de M13 (ratio) | DPGF, foncier constant | DPGF, à rebours |'));
  assert.deepEqual(programmes(sans), { M06: { logements: 16, shab_m2: 1011.5, sdp_m2: 1190 }, M13: { logements: 16, shab_m2: 1011.5, sdp_m2: 1190 }, M17: { logements: 16, shab_m2: 1011.5, sdp_m2: 1190 }, M07: { logements: 16, shab_m2: 1011.5, sdp_m2: 1190 } });
});

test('COPILOT_VARIANTE_RETENUE allumé, COPILOT_VARIANTE_MISSION éteint : comportement de VARIANTE-M07-1 inchangé — seul M07 prend la variante ; M06, M13, M17 et le libellé de la colonne restent ceux d’avant', async () => {
  const off = await mission({ lire: env(BASE) });
  const on = await mission({ lire: env(M07_SEUL), variante: B });
  assert.deepEqual(on.demande!.entree.programme, { sdp_m2: 952, shab_m2: 745, logements: 11 });
  for (const c of ['M01', 'M03', 'M04', 'M05', 'M06', 'M13', 'M17'] as CodeModule[]) {
    assert.deepEqual(on.p2.modules[c]!.resultat!.donnees, off.p2.modules[c]!.resultat!.donnees, c);
    assert.deepEqual(on.p2.emissions.filter((e) => e.code === c), off.p2.emissions.filter((e) => e.code === c), c);
  }
  assert.deepEqual(on.port.operations, off.port.operations);
  assert.match(on.i1.rapport.journal.at(-1)!, /^M07 : la variante B retenue dans la conversation/);
  assert.ok(md(blocsDe(on.p2, 'M07').find((b) => md(b).includes('### Second bilan'))).includes('| | Bilan de M13 (ratio) | DPGF'));
  assert.equal(donneesDe(on.p2, 'M07').programme_variante.mission, undefined);
});

test('allumé : la variante B devient le programme de TOUTE la mission — M06 (plafond ET retenu), M13, M17, projet_mission et M07 ; facturation identique ; colonne du second bilan renommée', async () => {
  const off = await mission({ lire: env(BASE) });
  const on = await mission({ lire: env(ALLUME), variante: B });
  for (const x of [off, on]) {
    assert.equal(x.i2.rapport.statut, 'terminee', x.p2.journal.join('\n'));
    for (const c of SEL) assert.equal(x.port.etat(c)?.statut, 'livre', c);
  }
  assert.deepEqual(on.port.operations, off.port.operations, 'facturation identique (mêmes opérations, mêmes montants)');
  // Journal de la sortie de l'outil (dit au modèle).
  assert.match(on.i1.rapport.journal.at(-1)!, /^Programme de la mission : la variante B retenue dans la conversation \(11 logements, 952 m² de SDP, 745 m² de SHAB\) est gardée pour TOUTE la mission\./);
  // M01, M03, M04, M05 : inchangés (M05 ne reçoit pas le type du projet : l'outil DVF de cette branche ne le lit pas).
  for (const c of ['M01', 'M03', 'M04', 'M05'] as CodeModule[]) {
    assert.deepEqual(on.p2.modules[c]!.resultat!.donnees, off.p2.modules[c]!.resultat!.donnees, c);
    assert.deepEqual(on.p2.emissions.filter((e) => e.code === c), off.p2.emissions.filter((e) => e.code === c), c);
  }
  // ── M06 : plafond calculé ET programme retenu, distingués.
  const d06 = donneesDe(on.p2, 'M06');
  assert.deepEqual({ sdp: d06.sdp_m2, shab: d06.shab_m2, log: d06.logements, v: d06.variante_retenue }, { sdp: 952, shab: 745, log: 11, v: 'B' });
  assert.deepEqual(d06.programme_variante, { appliquee: true, code: 'B', nom: B.nom, sdp_m2: 952, shab_m2: 745, logements: 11, logements_sociaux: B.logements_sociaux, logements_sociaux_au_prix_bailleur: false, source: B.source, plafond: { sdp_m2: 1190, shab_m2: 1011.5, logements: 16 } });
  assert.deepEqual(d06.typologies, { T2: 3, T3: 5, T4: 3 });
  const b06 = blocsDe(on.p2, 'M06'), b06off = blocsDe(off.p2, 'M06');
  valider(b06);
  assert.deepEqual(b06.slice(0, -1), b06off, 'le résultat de M06 (plafond) est gardé tel quel, un bloc en plus');
  const retenu = md(b06.at(-1));
  assert.match(retenu, /^### Programme retenu pour la suite de la mission : variante B/);
  assert.match(retenu, /\| \| Plafond calculé \(M06\) \| Programme retenu \(variante B\) \|/);
  assert.match(retenu, /\| Surface de plancher \(SDP\) \| 1 190 m² \| 952 m² \|/);
  assert.match(retenu, /\| Surface habitable vendue \(SHAB\) \| 1 011,5 m² \| 745 m² \|/);
  assert.match(retenu, /\| Logements \| 16 \| 11 \(3 T2 \+ 5 T3 \+ 3 T4\) \|/);
  assert.match(retenu, /Le bilan \(M13\), le dossier banque \(M17\) et le dossier du service moteur \(M07\) de cette mission sont calculés sur le programme RETENU/);
  // ── M13 : bilan sur le programme retenu, « plafond » contre « retenu » visible.
  const s13 = synthese(blocsDe(on.p2, 'M13')), s13off = synthese(blocsDe(off.p2, 'M13'));
  valider(blocsDe(on.p2, 'M13'));
  assert.equal(s13.ca.valeur, 745 * PRIX_HT, 'CA HT = SHAB vendue de la variante × prix HT saisi');
  assert.equal(s13off.ca.valeur, 1011.5 * PRIX_HT);
  assert.equal(s13.titre, 'Bilan promoteur à rebours (charge foncière admissible) — programme retenu : variante B');
  assert.match(s13.avertissements[2], /^Programme du bilan : variante B RETENUE par vous \(11 logements, 952 m² de SDP, 745 m² de SHAB vendue\) — pas le plafond calculé par M06 \(16 logements, 1 190 m² de SDP\)\.$/);
  assert.ok(s13.avertissements.length <= 10 && s13.avertissements.every((a) => a.length <= 300));
  assert.equal(s13.avertissements.at(-1), s13off.avertissements.at(-1), 'mention du professionnel gardée en dernier');
  const hyp13 = md(blocsDe(on.p2, 'M13').find((b) => md(b).includes('### Hypothèses du bilan')));
  assert.match(hyp13, /^### Programme du bilan : retenu \(variante B\), pas le plafond/);
  assert.match(hyp13, /\| Logements \| 16 \| 11 \|/);
  assert.match(hyp13, /Aucun bilan n’est calculé sur le plafond dans cette mission\./);
  const d13 = donneesDe(on.p2, 'M13'), d13off = donneesDe(off.p2, 'M13');
  assert.deepEqual(d13.programme_retenu, { variante: 'B', sdp_m2: 952, shab_m2: 745, logements: 11, logements_sociaux: B.logements_sociaux, logements_sociaux_au_prix_bailleur: false });
  assert.deepEqual(d13.programme_plafond, { sdp_m2: 1190, shab_m2: 1011.5, logements: 16 });
  assert.ok(d13.charge_fonciere_admissible_eur < d13off.charge_fonciere_admissible_eur, 'moins de surface vendue : charge foncière admissible plus basse');
  assert.equal(d13.bilan_programme.data.recettes_eur, s13.ca.valeur, 'bilan programme transmis au site : mêmes montants que le bloc');
  // ── M17 : dossier banque sur le programme retenu.
  const d17 = donneesDe(on.p2, 'M17');
  assert.deepEqual({ sdp: d17.projet.programme.sdp_m2, shab: d17.projet.programme.shab_m2, log: d17.projet.programme.logements, libres: d17.projet.programme.logements_libres }, { sdp: 952, shab: 745, log: 11, libres: 11 });
  assert.deepEqual(d17.projet.variante, { code: 'B', nom: B.nom, source: B.source, logements_sociaux: B.logements_sociaux, logements_sociaux_au_prix_bailleur: false, plafond: { sdp_m2: 1190, shab_m2: 1011.5, logements: 16 } });
  const dossier = md(blocsDe(on.p2, 'M17')[0]);
  valider(blocsDe(on.p2, 'M17'));
  assert.match(dossier, /\| Programme retenu \| variante B \(« .+ »\) retenue par vous : 952 m² de SDP, 745 m² SHAB, 11 logements — plafond calculé par M06 : 1 190 m² de SDP, 16 logements \(non retenu\) \|/);
  assert.ok(!/\| Programme \|/.test(dossier), 'une seule ligne de programme');
  assert.ok(dossier.includes(`| Bilan à rebours | sur le programme retenu (variante B) : CA ${euros(745 * PRIX_HT)} HT`));
  // ── projet_mission (publication de fin de mission) : programme retenu + bilan de M13 sur ce programme.
  const pm = projetMissionDeLIssue(on.i2)!, pmOff = projetMissionDeLIssue(off.i2)!;
  assert.deepEqual({ shab: pm.programme!.shab_m2, log: pm.programme!.logements }, { shab: 745, log: 11 });
  assert.deepEqual({ shab: pmOff.programme!.shab_m2, log: pmOff.programme!.logements, v: pmOff.variante }, { shab: 1011.5, log: 16, v: undefined });
  assert.equal((pm.bilan as any).data.programme.logements, 11);
  assert.equal((pm.bilan as any).data.recettes_eur, 745 * PRIX_HT);
  assert.deepEqual(pm, projetMissionDuRapport(on.i2.rapport.donneesLivrees));
  // ── M07 : même programme envoyé au moteur ; le reste de la demande inchangé ; second bilan sur ce programme.
  assert.deepEqual(on.demande!.entree.programme, { sdp_m2: 952, shab_m2: 745, logements: 11 });
  assert.deepEqual({ ...on.demande!, entree: { ...on.demande!.entree, programme: null } }, { ...off.demande!, entree: { ...off.demande!.entree, programme: null } }, 'seul le programme change');
  const b07 = blocsDe(on.p2, 'M07');
  valider(b07);
  const tete = md(b07[0]);
  assert.match(tete, /^### Programme du dossier projet : variante B retenue\nLe dossier envoyé au service moteur reprend le programme RETENU de cette mission/);
  assert.match(tete, /C’est le même programme que celui du bilan de M13 et du dossier banque de cette mission\. Le plafond calculé par M06 \(16 logements, 1 190 m² de SDP\) reste un plafond théorique/);
  assert.ok(!tete.includes('reste calculé sur le programme de M06'), 'la phrase de VARIANTE-M07-1 (M13 au plafond) n’est plus dite');
  const d07 = donneesDe(on.p2, 'M07');
  assert.deepEqual(d07.programme_variante, { appliquee: true, code: 'B', nom: B.nom, sdp_m2: 952, shab_m2: 745, logements: 11, logements_sociaux: B.logements_sociaux, source: B.source, m06_sdp_m2: 1190, m06_logements: 16, mission: true });
  const s07 = synthese(b07);
  assert.equal(s07.ca.valeur, 745 * PRIX_HT);
  assert.match(s07.avertissements[0], /^Programme : variante B retenue pour toute la mission \(11 logements, 952 m² de SDP, 745 m² de SHAB\) ; le bilan de M13 comparé ici est calculé sur ce même programme\.$/);
  // Colonne renommée, et elle EST le bilan de M13 de la mission (même charge foncière admissible).
  const second = md(b07.find((b) => md(b).includes('### Second bilan')));
  assert.equal(libelleColonneM13('B'), 'Bilan de M13 (ratio, variante B)');
  assert.ok(second.includes('| | Bilan de M13 (ratio, variante B) | DPGF, foncier constant | DPGF, à rebours |'));
  assert.ok(!second.includes('| Bilan de M13 (ratio) |'));
  assert.ok(second.includes(`| Charge foncière admissible | ${euros(d13.charge_fonciere_admissible_eur)} |`), `colonne = bilan de M13 de la mission (${euros(d13.charge_fonciere_admissible_eur)})\n${second}`);
  assert.ok(tete.includes('la colonne « Bilan de M13 (ratio, variante B) » est le bilan de M13 de cette mission'));
  assert.equal(d07.second_bilan.retenu, false, 'jamais retenu automatiquement');
  // Jamais « conforme ».
  for (const c of SEL) assert.ok(!BANNIS.test(JSON.stringify(emissions(on.p2, c).filter(() => c !== 'M03'))), c);
  assert.ok(!BANNIS.test(on.i1.rapport.journal.join(' ')));
  // Taille du point : la variante gardée et ses traces ajoutent moins de 8 Ko.
  const ecart = JSON.stringify(on.p2).length - JSON.stringify(off.p2).length;
  assert.ok(ecart > 0 && ecart < 8000, `écart de taille du point : ${ecart} octets`);
});

test('COHÉRENCE : M06 (retenu), M07 (demande au moteur), M13 (bilan) et M17 (dossier banque) portent le MÊME nombre de logements et la MÊME SHAB — avec la variante comme sans', async () => {
  for (const [nom, x, attendu] of [
    ['éteint', await mission({ lire: env(BASE), variante: B }), { logements: 16, shab_m2: 1011.5, sdp_m2: 1190 }],
    ['allumé, variante B', await mission({ lire: env(ALLUME), variante: B }), { logements: 11, shab_m2: 745, sdp_m2: 952 }],
    ['allumé, variante B, question du prix puis reprise dans le chat', await mission({ lire: env(ALLUME), variante: B, prixAuLancement: false }), { logements: 11, shab_m2: 745, sdp_m2: 952 }],
    ['allumé, variante refusée (autre terrain)', await mission({ lire: env(ALLUME), variante: { ...B, surface_terrain_m2: 2283 } }), { logements: 16, shab_m2: 1011.5, sdp_m2: 1190 }],
  ] as const) {
    const p = programmes(x);
    for (const c of ['M06', 'M07', 'M13', 'M17'] as const) assert.deepEqual(p[c], attendu, `${nom} — ${c}`);
    const pm = projetMissionDeLIssue(x.i2)!;
    assert.deepEqual({ logements: pm.programme!.logements, shab_m2: pm.programme!.shab_m2 }, { logements: attendu.logements, shab_m2: attendu.shab_m2 }, `${nom} — projet_mission`);
    assert.equal((pm.bilan as any).data.programme.logements, attendu.logements, `${nom} — bilan de projet_mission`);
    assert.equal((pm.bilan as any).data.surface_vendable_m2, attendu.shab_m2, `${nom} — SHAB du bilan de projet_mission`);
    // Le CA de M13 et celui du second bilan de M07 sortent de la même SHAB.
    assert.equal(synthese(blocsDe(x.p2, 'M13')).ca.valeur, attendu.shab_m2 * PRIX_HT, `${nom} — CA de M13`);
    assert.equal(synthese(blocsDe(x.p2, 'M07', emissions(x.p2, 'M07').length - 1)).ca.valeur, attendu.shab_m2 * PRIX_HT, `${nom} — CA du second bilan`);
  }
});

test('garde-fous pour TOUTE la mission (raison dite dans M06) : autre terrain, terrain inconnu, SDP au-dessus du plafond → mission identique à une mission sans variante, à la raison près', async () => {
  const cas: Array<{ nom: string; variante: unknown; ex?: Parameters<typeof executeurs>[0]; raison: RegExp }> = [
    { nom: 'autre terrain', variante: { ...B, surface_terrain_m2: 2283 }, raison: /calculée pour un terrain de 2 283 m², la parcelle de cette mission en mesure 1 487/ },
    { nom: 'terrain de la variante inconnu', variante: { ...B, surface_terrain_m2: null }, raison: /surface du terrain de la variante n’est pas connue/ },
    { nom: 'terrain de la mission inconnu', variante: B, ex: { m01: { contenance_m2: null } }, raison: /surface du terrain de la parcelle de la mission \(M01\) n’est pas connue/ },
    { nom: 'SDP au-dessus du plafond', variante: B, ex: { m06: { sdp_m2: 600, shab_m2: 510, logements: 8 } }, raison: /952 m²\) dépasse le plafond calculé par M06 dans cette mission \(600 m²\)/ },
  ];
  for (const k of cas) {
    const off = await mission({ lire: env(BASE), ...(k.ex ? { ex: k.ex } : {}) });
    const on = await mission({ lire: env(ALLUME), variante: k.variante, ...(k.ex ? { ex: k.ex } : {}) });
    assert.equal(on.i2.rapport.statut, 'terminee', `${k.nom}\n${on.p2.journal.join('\n')}`);
    assert.deepEqual(on.port.operations, off.port.operations, k.nom);
    assert.deepEqual(on.demande, off.demande, `${k.nom} : demande au moteur sur le programme de M06`);
    // M06 : résultat d'avant + un bloc qui dit la raison ; programme inchangé, aucune marque de variante.
    const d06 = donneesDe(on.p2, 'M06');
    assert.deepEqual({ ...d06, programme_variante: undefined }, { ...donneesDe(off.p2, 'M06'), programme_variante: undefined }, k.nom);
    assert.equal(d06.programme_variante.appliquee, false);
    assert.match(d06.programme_variante.raison, k.raison, k.nom);
    assert.equal(d06.variante_retenue, undefined);
    assert.equal(programmeRetenuDeM06(d06), null);
    const b06 = blocsDe(on.p2, 'M06');
    valider(b06);
    assert.deepEqual(b06.slice(0, -1), blocsDe(off.p2, 'M06'));
    assert.match(md(b06.at(-1)), /^### Variante B retenue : non appliquée à cette mission\nVous aviez retenu la variante B/);
    assert.match(md(b06.at(-1)), k.raison);
    assert.match(md(b06.at(-1)), /Toute la mission \(bilan de M13, dossier banque, dossier du service moteur\) reste donc sur le programme calculé ci-dessus/);
    // M13, M17 et les autres : strictement identiques à la mission sans variante.
    for (const c of ['M01', 'M03', 'M04', 'M05', 'M13', 'M17'] as CodeModule[]) {
      assert.deepEqual(on.p2.modules[c]!.resultat!.donnees, off.p2.modules[c]!.resultat!.donnees, `${k.nom} — ${c}`);
      assert.deepEqual(on.p2.emissions.filter((e) => e.code === c), off.p2.emissions.filter((e) => e.code === c), `${k.nom} — ${c}`);
    }
    // M07 : raison dite en tête (VARIANTE-M07-1), le reste identique, colonne non renommée.
    const b07 = blocsDe(on.p2, 'M07');
    assert.match(md(b07[0]), /^### Variante B retenue : non appliquée à ce dossier/);
    assert.deepEqual(b07.slice(1), blocsDe(off.p2, 'M07'), k.nom);
    assert.equal(varianteDeLaMission(new Map([['M06', on.p2.modules.M06!.resultat!], ['M13', on.p2.modules.M13!.resultat!]])), null);
  }
});

test('garde-fou « programme confirmé dans la mission » : M06 confirmé n’est pas remplacé ; s’il n’est pas passé par l’exécutant (remplacement à la reprise), c’est M13 qui dit la raison, sans changer son calcul', async () => {
  const d = ECLN.donnees as Record<string, Record<string, unknown>>;
  const confirme: ResultatModule = { blocs: [{ type: 'texte', markdown: 'Programme confirmé (test)' } as Bloc], artefacts: [], donnees: { ...d.M06, programme_confirme: true, projet_libelle: 'programme saisi (test)' } };
  const ctx = (livres: Map<CodeModule, ResultatModule>): ContexteExecution => ({ ligne: { code: 'M06' } as never, livres, montrerPartiel: () => Promise.resolve() });
  const m01: ResultatModule = { blocs: [], artefacts: [], donnees: d.M01 };
  // 1. M06 exécuté qui rend un programme confirmé : refusé, raison dite, programme gardé.
  const ex = avecVarianteMission({ M06: () => Promise.resolve(confirme) }, B, env(ALLUME));
  const r06 = await ex.M06!(ctx(new Map([['M01', m01]])));
  assert.equal((r06.donnees as any).programme_variante.appliquee, false);
  assert.match((r06.donnees as any).programme_variante.raison, /confirmé par vous dans la mission/);
  assert.equal((r06.donnees as any).logements, 16);
  assert.equal(r06.blocs.length, 2);
  // 2. M06 remplacé à la reprise (jamais passé par l'exécutant) : M13 calcule comme sans variante et dit la raison.
  const reels = executeursReels({ appeler, adresse: ADRESSE });
  const livres = new Map<CodeModule, ResultatModule>([['M01', m01], ['M05', { blocs: [], artefacts: [], donnees: { prixNeufM2: null } }], ['M06', confirme]]);
  const c13 = { ...ctx(livres), prealable: { prix: { prixEurM2: PRIX_HT, base: 'HT', provenance: 'utilisateur', source: 'saisi par l’utilisateur (test)', perimetre: 'saisi' } } } as ContexteExecution;
  const sans = await reels.M13!(c13);
  const avec = await avecVarianteMission({ M06: reels.M06, M13: reels.M13 }, B, env(ALLUME)).M13!(c13);
  assert.deepEqual(avec.blocs.slice(0, -1), sans.blocs, 'bilan de M13 : inchangé');
  assert.match(md(avec.blocs.at(-1)), /^### Variante B retenue : non appliquée à cette mission\n.*confirmé par vous dans la mission/);
  assert.deepEqual({ ...(avec.donnees as object), programme_variante: undefined }, { ...(sans.donnees as object), programme_variante: undefined });
  assert.equal((avec.donnees as any).programme_variante.appliquee, false);
  // 3. M06 qui a déjà dit sa décision (appliquée ou non) : M13 n'ajoute rien.
  const dejaDit = new Map(livres); dejaDit.set('M06', { ...confirme, donnees: { ...confirme.donnees, programme_variante: { appliquee: false, code: 'B', raison: 'x' } } });
  const muet = await avecVarianteMission({ M06: reels.M06, M13: reels.M13 }, B, env(ALLUME)).M13!({ ...c13, livres: dejaDit });
  assert.deepEqual(muet.blocs, sans.blocs);
});

test('logements sociaux exigés par la variante : dit clairement (M06, M13, M17, M07, journal) qu’ils ne sont PAS comptés au prix d’un bailleur ; aucun prix bailleur fabriqué (CA = toute la SHAB au prix du libre)', async () => {
  assert.equal(B.logements_sociaux, 0, 'variante B réelle d’Ascain : aucun logement social exigé (rien n’est dit)');
  const sansSociaux = await mission({ lire: env(ALLUME), variante: B });
  for (const c of ['M06', 'M13', 'M17', 'M07'] as const) assert.ok(!/bailleur/.test(JSON.stringify(blocsDe(sansSociaux.p2, c))), `${c} : rien sur le bailleur sans logement social exigé`);
  // Nombre de logements sociaux d'ESSAI (3 sur 11) : la variante réelle d'Ascain n'en exige pas.
  const on = await mission({ lire: env(ALLUME), variante: { ...B, logements_sociaux: 3 } });
  assert.equal(on.i2.rapport.statut, 'terminee', on.p2.journal.join('\n'));
  const dit = /3 logement\(s\) social\(aux\), qui ne sont PAS comptés au prix d’un bailleur/;
  assert.match(md(blocsDe(on.p2, 'M06').at(-1)), dit);
  assert.match(md(blocsDe(on.p2, 'M06').at(-1)), /n’en invente pas\. Tous les logements y sont comptés au prix du libre : le chiffre d’affaires est donc surestimé/);
  const s13 = synthese(blocsDe(on.p2, 'M13'));
  assert.match(s13.avertissements[3], /^Logements sociaux : la variante B en exige 3, NON comptés au prix d’un bailleur \(aucun prix bailleur connu, aucun inventé\)/);
  assert.ok(s13.avertissements.length <= 10 && s13.avertissements.every((a) => a.length <= 300), JSON.stringify(s13.avertissements.map((a) => a.length)));
  assert.match(md(blocsDe(on.p2, 'M13').find((b) => md(b).includes('### Hypothèses du bilan'))), /\*\*Logements sociaux : la variante B en exige 3, NON comptés au prix d’un bailleur/);
  assert.match(md(blocsDe(on.p2, 'M17')[0]), /\*\*Logements sociaux : la variante B en exige 3, NON comptés au prix d’un bailleur/);
  assert.match(md(blocsDe(on.p2, 'M07')[0]), dit);
  assert.match(on.i1.rapport.journal.at(-1)!, /Les 3 logements sociaux exigés par cette variante ne sont PAS comptés au prix d’un bailleur \(aucun prix bailleur connu\)/);
  // Aucun prix bailleur : même CA que sans logement social, aucun logement compté « social » dans le programme du bilan.
  assert.equal(s13.ca.valeur, 745 * PRIX_HT);
  const d13 = donneesDe(on.p2, 'M13'), d17 = donneesDe(on.p2, 'M17');
  assert.deepEqual({ lls: d13.bilan_programme.data.programme.logements_lls, shab_lls: d13.bilan_programme.data.programme.shab_lls_m2 }, { lls: 0, shab_lls: 0 });
  assert.deepEqual({ n: d13.programme_retenu.logements_sociaux, bailleur: d13.programme_retenu.logements_sociaux_au_prix_bailleur }, { n: 3, bailleur: false });
  assert.deepEqual({ n: d17.projet.variante.logements_sociaux, bailleur: d17.projet.variante.logements_sociaux_au_prix_bailleur }, { n: 3, bailleur: false });
  assert.ok(!/prix (du |d’un )?bailleur (de|à|:) ?\d/i.test(JSON.stringify(on.p2)), 'aucun prix bailleur chiffré');
  assert.deepEqual(on.port.operations, sansSociaux.port.operations);
});

test('M13 pose la question du prix : la variante gardée survit à la question et à la REPRISE DANS LE CHAT ; M13 et M17 sont calculés sur le programme retenu ; second bilan recalculé avec la colonne renommée, sans débit de plus', async () => {
  const off = await mission({ lire: env(BASE), prixAuLancement: false });
  const on = await mission({ lire: env(ALLUME), variante: B, prixAuLancement: false });
  assert.deepEqual((on.port.attente!.reprise.saisies as Record<string, unknown>)[CHAMP_VARIANTE_MISSION], JSON.parse(JSON.stringify(B)));
  for (const x of [off, on]) {
    assert.equal(x.i2.rapport.statut, 'terminee', x.p2.journal.join('\n'));
    for (const c of SEL) assert.equal(x.port.etat(c)?.statut, 'livre', c);
    assert.equal(emissions(x.p2, 'M07').length, 2, 'une émission recalculée');
  }
  assert.deepEqual(on.port.operations, off.port.operations, 'aucun débit de plus');
  // M06 livré AVANT la question : il porte déjà le programme retenu (relu dans le point de reprise).
  assert.equal(donneesDe(on.p1, 'M06').variante_retenue, 'B');
  assert.equal(synthese(blocsDe(on.p2, 'M13')).ca.valeur, 745 * PRIX_HT);
  assert.equal(donneesDe(on.p2, 'M17').projet.programme.logements, 11);
  const rec = blocsDe(on.p2, 'M07', 1), recOff = blocsDe(off.p2, 'M07', 1);
  valider(rec);
  assert.match(md(rec[0]), /Dans le second bilan recalculé ci-dessous, la colonne « Bilan de M13 \(ratio, variante B\) » est le bilan de M13 de cette mission/);
  assert.ok(md(rec.find((b) => md(b).includes('### Second bilan (recalculé)'))).includes('| | Bilan de M13 (ratio, variante B) | DPGF'));
  assert.ok(md(recOff.find((b) => md(b).includes('### Second bilan (recalculé)'))).includes('| | Bilan de M13 (ratio) | DPGF'));
  assert.equal(synthese(rec).ca.valeur, 745 * PRIX_HT);
});

test('mission SANS M07 (M01–M06, M13, M17) : la variante est gardée dès que M06 est au devis et devient le programme du bilan et du dossier banque ; M07 seul (VARIANTE-M07-1) ne la gardait pas', async () => {
  const sel = SEL.filter((c) => c !== 'M07');
  const off = await mission({ lire: env(BASE), sel });
  const m07seul = await mission({ lire: env(M07_SEUL), variante: B, sel });
  assert.equal(JSON.stringify(m07seul.p2), JSON.stringify(off.p2), 'VARIANTE-M07-1 sans M07 au devis : rien de gardé, identique');
  const on = await mission({ lire: env(ALLUME), variante: B, sel });
  assert.equal(on.i2.rapport.statut, 'terminee', on.p2.journal.join('\n'));
  assert.deepEqual(on.port.operations, off.port.operations);
  assert.deepEqual(on.p2.saisies[CHAMP_VARIANTE_MISSION], JSON.parse(JSON.stringify(B)));
  assert.equal(synthese(blocsDe(on.p2, 'M13')).ca.valeur, 745 * PRIX_HT);
  assert.deepEqual({ shab: donneesDe(on.p2, 'M17').projet.programme.shab_m2, log: donneesDe(on.p2, 'M17').projet.programme.logements }, { shab: 745, log: 11 });
  const pm = projetMissionDeLIssue(on.i2)!;
  assert.deepEqual({ shab: pm.programme!.shab_m2, log: pm.programme!.logements, v: pm.variante?.code }, { shab: 745, log: 11, v: 'B' });
  // Sans M06 au devis : rien de gardé.
  const sansM06 = await mission({ lire: env(ALLUME), variante: B, sel: ['M01', 'M03', 'M04'] });
  assert.ok(!JSON.stringify(sansM06.p2).includes(CHAMP_VARIANTE_MISSION));
});

test('route planifiée et VRAI exécutant M06 : `construireMissionDeFond` relit la variante dans le point de reprise ; le plafond est celui que M06 calcule (1 190 m², 16 logements), le programme retenu celui de la variante', async () => {
  const d = ECLN.donnees as Record<string, Record<string, unknown>>;
  const w = monde();
  const point = { adresse: ADRESSE, saisies: { [CHAMP_VARIANTE_MISSION]: JSON.parse(JSON.stringify(B)) }, devis: { lignes: SEL.map((code, ordre) => ({ code, ordre })) }, cle_mission: CLE } as unknown as PointMission;
  const m = { id: M, user_id: A, conversation_id: CONV, projet_id: null, point } as never;
  const livres = new Map<CodeModule, ResultatModule>([
    ['M01', { blocs: [], artefacts: [], donnees: d.M01 }],
    ['M03', { blocs: [URBA.bloc as unknown as Bloc], artefacts: [], donnees: { ...d.M03, chiffres: URBA.synthese.chiffres } }],
  ]);
  const ctx: ContexteExecution = { ligne: { code: 'M06' } as never, livres, montrerPartiel: () => Promise.resolve() };
  const sorties = async (lire: (k: string) => string | undefined) => {
    const c = await construireMissionDeFond(m, { db: w.db, lire, executer: () => Promise.reject(new Error('aucun outil attendu')) });
    return await c.executeurs.M06!(ctx);
  };
  const off = await sorties(env(BASE)), m07seul = await sorties(env(M07_SEUL)), on = await sorties(env(ALLUME));
  assert.deepEqual(m07seul, off, 'VARIANTE-M07-1 : M06 inchangé');
  assert.deepEqual({ sdp: (off.donnees as any).sdp_m2, shab: (off.donnees as any).shab_m2, log: (off.donnees as any).logements }, { sdp: 1190, shab: 1011.5, log: 16 }, 'plafond calculé par le VRAI M06');
  const dOn = on.donnees as Record<string, any>;
  assert.deepEqual(dOn.programme_variante.plafond, { sdp_m2: 1190, shab_m2: 1011.5, logements: 16 });
  assert.deepEqual({ sdp: dOn.sdp_m2, shab: dOn.shab_m2, log: dOn.logements }, { sdp: 952, shab: 745, log: 11 });
  assert.deepEqual(on.blocs.slice(0, -1), off.blocs, 'blocs du plafond gardés tels quels');
  assert.deepEqual(on.artefacts, off.artefacts);
  for (const k of Object.keys(off.donnees as object)) if (!['sdp_m2', 'shab_m2', 'logements', 'logements_trace'].includes(k)) assert.deepEqual(dOn[k], (off.donnees as any)[k], `donnée de M06 gardée : ${k}`);
  assert.deepEqual(programmeRetenuDeM06(dOn)?.plafond, { sdp_m2: 1190, shab_m2: 1011.5, logements: 16 });
});

test('raccordement : chemin synchrone (mission-carte.ts) et index.ts NON touchés ; mission-fond.ts enveloppe les exécutants aux trois endroits ; liste blanche des outils inchangée', () => {
  const carte = readFileSync(new URL('./mission-carte.ts', import.meta.url), 'utf8');
  assert.ok(!carte.includes('variante'), 'mission-carte.ts (chemin synchrone) ne connaît pas la variante');
  const fond = readFileSync(new URL('./mission-fond.ts', import.meta.url), 'utf8');
  assert.equal(fond.split('avecVarianteMission(').length - 1, 3, 'lancement, reprise dans le chat, route planifiée');
  assert.match(fond, /export const OUTILS_MISSION_CARTE_FOND: readonly string\[\] = \['get_parcelle_depuis_adresse', 'synthese_urbanisme', 'get_risks_georisques', 'get_dvf_comparables'\];/);
  const index = readFileSync(new URL('../index.ts', import.meta.url), 'utf8');
  assert.ok(!index.includes(INTERRUPTEUR_VARIANTE_MISSION) && !index.includes('avecVarianteMission'));
  const moteur = readFileSync(new URL('../../_shared/mission-file/dossierMoteur.ts', import.meta.url), 'utf8');
  assert.ok(moteur.includes("o.varianteMission ? `Bilan de M13 (ratio, variante ${o.varianteMission})` : 'Bilan de M13 (ratio)'"), 'libellé d’avant gardé tel quel sans variante de mission');
});
