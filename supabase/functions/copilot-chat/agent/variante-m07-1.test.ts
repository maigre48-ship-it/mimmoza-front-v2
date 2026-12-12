// supabase/functions/copilot-chat/agent/variante-m07-1.test.ts
// =============================================================================
// VARIANTE-M07-1 (point A) — la variante de programme RETENUE dans la conversation (FAISA-SUITE-1) est gardée à la
// validation du devis et passée à M07 (dossier envoyé au service moteur, second bilan) dans la mission de fond,
// derrière COPILOT_VARIANTE_RETENUE (+ COPILOT_VARIANTES_PROGRAMME). Éteint : strictement identique.
//
// Données : Ascain AP0350 — variante B RÉELLE de `comparer_trois_programmes` (synthèse d'urbanisme figée ; prix
// 5 500 €/m² et foncier 400 000 € = valeurs d'essai de faisa-suite-1.test.ts, non vérifiées) ; mission : sorties
// réelles figées de PARCOURS-COMPLET-1 pour M01–M06, VRAI exécutant M13, prix de vente SAISI 5 200 € HT (valeur
// SIMULÉE de parcours-mission-1.test.ts) ; service moteur SIMULÉ (sortie figée PARCOURS-MOTEUR-1 : c'est la maquette
// du programme de M06, le moteur n'est pas rejoué — seule la DEMANDE qui lui est envoyée est vérifiée, pas sa maquette).
// Aucun réseau, base ni modèle (tables fictives en mémoire).
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test supabase/functions/copilot-chat/agent/variante-m07-1.test.ts
// =============================================================================
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import type { CodeModule } from '../../_shared/billing/catalogue.ts';
import { grilleM07 } from '../../_shared/billing/grille-m07.ts';
import { devisDeSelection, type ValidationMission } from '../../_shared/mission-carte/configurateur.ts';
import { PortFacturationMemoire, type Executeurs, type ResultatModule } from '../../_shared/mission-carte/execution.ts';
import type { ClientMissionCarte } from '../../_shared/mission-carte/port-supabase.ts';
import { validerMessageBlocs, type Bloc } from '../../_shared/conversation/blocs.ts';
import { demandeDossierProjetDepuisMission, entreesBilanMission, type SortiesMission } from '../../_shared/projet/pontMission.ts';
import { fauxClient, nouvelleBase } from '../../projet-core-v1/tests/faux-client.ts';
import { clientFictif, type Tables } from '../../_shared/mission-file/__outils__/tablesFictives.ts';
import { lirePoint, type PointMission } from '../../_shared/mission-file/point.ts';
import { sortiesDepuisLivres } from '../../_shared/mission-file/pontProjet.ts';
import { depotPointSupabase } from '../../_shared/mission-file/supabase.ts';
import { avancerTranche, type ExecuteurLong } from '../../_shared/mission-file/tranche.ts';
import { prealableM07 } from './mission-m07.ts';
import { executeursReels, type AppelerOutil } from './mission-carte-reels.ts';
import { CHAMP_PRIX_SAISI, prealableM13 } from './mission-carte-saisie.ts';
import { avecMissionDeFond, construireMissionDeFond } from './mission-fond.ts';
import type { DependancesMissionCarte } from './mission-carte.ts';
import { CHAMP_SOURCES_TOUR, executerComparerProgrammesSources } from './variantes-sources.ts';
import { INTERRUPTEUR_VARIANTE_RETENUE, resoudreVarianteRetenue, sortiesMissionAvecVariante, type VarianteRetenue } from './variante-retenue.ts';
import { CHAMP_VARIANTE_MISSION, avecVarianteM07, blocProgrammeVariante, lireVarianteMission, livresAvecVariante, saisieVarianteMission } from './variante-mission.ts';

const ECLN: SortiesMission = JSON.parse(readFileSync(new URL('../../_shared/projet/__fixtures__/parcours-complet-1/mission-ascain-AP0350-repli-ecln.json', import.meta.url), 'utf8'));
const URBA = JSON.parse(readFileSync(new URL('../../_shared/urbanisme/fixtures/parcours-integration-2/synthese-ascain-AP0350.json', import.meta.url), 'utf8')) as { synthese: Record<string, unknown>; bloc: Record<string, unknown> };
const MOTEUR_FIGE = JSON.parse(readFileSync(new URL('../../_shared/mission-file/__fixtures__/mission-m07-1/moteur-ascain-parcours-moteur-1.json', import.meta.url), 'utf8')) as Record<string, unknown>;
const ASCAIN = JSON.parse(readFileSync(new URL('./__fixtures__/faisa-variantes-1/urbanisme-64065000AP0350.json', import.meta.url), 'utf8'));
// Identifiants d'ESSAI (données de test).
const A = '00000000-0000-4000-8000-0000000007a1';
const M = '00000000-0000-4000-8000-00000000f7a1';
const CONV = '00000000-0000-4000-8000-00000000c7a1';
const CLE = 'mc-ascain-variante-m07';
const ADRESSE = 'Parcelle 64065000AP0350, Ascain (essai PARCOURS-COMPLET-1)';
const T0 = Date.UTC(2026, 11, 12, 10, 0, 0);
const SEL: CodeModule[] = ['M01', 'M03', 'M04', 'M05', 'M06', 'M07', 'M13'];
const PRIX_HT = 5200; // valeur SIMULÉE (parcours-mission-1.test.ts)
const BASE: Record<string, string> = {
  COPILOT_MISSION_M07: 'actif', COPILOT_MISSION_ASYNC: 'actif', COPILOT_MISSION_MOTEUR_DOSSIER: 'actif', PROJET_CORE_ACCEPTER_V2: '1',
  COPILOT_URBA_CHIFFRES: 'actif', COPILOT_MISSION_FOND_SECRET: 'x'.repeat(40), COPILOT_SECOND_BILAN_PRIX_M13: 'actif',
};
const ALLUME: Record<string, string> = { ...BASE, [INTERRUPTEUR_VARIANTE_RETENUE]: 'actif', COPILOT_VARIANTES_PROGRAMME: 'actif' };
const env = (o: Record<string, string>) => (k: string) => o[k];
const appeler: AppelerOutil = (nom) => Promise.resolve(nom === 'get_dvf_comparables' ? { status: 'erreur', message: 'non rejoué hors ligne (test)' } : { status: 'erreur', message: `outil ${nom} non attendu` });
const BANNIS = /\bconforme\b/i;
const DEMANDE = 'Propose trois programmes et sélectionne le meilleur compromis entre rentabilité et qualité architecturale.';

/** Variante B RÉELLE retenue (« Je retiens la variante B ») — même construction que faisa-suite-1.test.ts. */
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

function executeurs(m06?: Record<string, unknown>): Executeurs {
  const d = ECLN.donnees as Record<string, Record<string, unknown>>;
  const ex: Executeurs = {};
  for (const code of ['M01', 'M03', 'M04', 'M05', 'M06'] as CodeModule[]) {
    ex[code] = () => Promise.resolve({
      blocs: code === 'M03' ? [URBA.bloc as unknown as Bloc] : [{ type: 'texte', markdown: `Sortie réelle figée de l’essai PARCOURS-COMPLET-1 — ${code}` } as Bloc],
      artefacts: [`fixture:parcours-complet-1:${code}`],
      donnees: code === 'M03' ? { ...d.M03, chiffres: URBA.synthese.chiffres } : code === 'M05' ? { prixNeufM2: null, refPrixNeuf: null, transactionsNeuf: 0 } : code === 'M06' && m06 ? { ...d.M06, ...m06 } : (d[code] ?? {}),
    } satisfies ResultatModule);
  }
  ex.M13 = executeursReels({ appeler, adresse: ADRESSE }).M13;
  return ex;
}

const pointDe = (w: ReturnType<typeof monde>) => lirePoint((w.t.agent_missions[0] as { etat: unknown }).etat) as PointMission;
const emissionsM07 = (p: PointMission) => p.emissions.filter((e) => e.code === 'M07' && !e.partiel);
const valider = (blocs: readonly Bloc[]) => {
  const v = validerMessageBlocs({ version: 1, blocs: JSON.parse(JSON.stringify(blocs)) });
  assert.ok(v.ok && v.message!.blocs.every((b) => b.type !== 'bloc_invalide'), JSON.stringify(v.erreurs));
};

/**
 * Mission de fond complète : tranche 1 = LANCEMENT PAR LE CHAT (`avecMissionDeFond(...).reel.fond.lancer`, comme
 * l'opération « valider ») ; le moteur finit ; tranche 2 = ROUTE PLANIFIÉE (`construireMissionDeFond`) ou REPRISE DANS
 * LE CHAT (`fond.reprendre`, quand M13 a posé la question du prix).
 */
async function mission(o: { lire: (k: string) => string | undefined; variante?: unknown; prixAuLancement?: boolean; m06?: Record<string, unknown> }) {
  const w = monde();
  let now = T0;
  const horloge = () => now;
  const devis = devisDeSelection(SEL, { maintenant: T0, grille: grilleM07() });
  const validation: ValidationMission = { missionId: CLE, selection: SEL, totalJetons: devis.total_jetons, versionGrille: devis.version_grille, empreinteCatalogue: devis.empreinte_catalogue, adresse: ADRESSE };
  const port = Object.assign(new PortFacturationMemoire(5000, horloge), { missionId: M });
  const prealables = { M07: prealableM07, M13: prealableM13({ appeler }) };
  const deps = { reel: { userId: A, creerPort: () => port, executeurs: () => executeurs(o.m06), prealables: () => prealables } } as unknown as DependancesMissionCarte;
  const chat = avecMissionDeFond(deps, { admin: () => w.db, lire: o.lire, horloge, conversationId: CONV, projetId: null, ...(o.variante !== undefined ? { varianteRetenue: o.variante } : {}) });
  const prix = o.prixAuLancement === false ? {} : { [CHAMP_PRIX_SAISI]: PRIX_HT };
  const i1 = await chat.reel!.fond!.lancer(validation, devis, prix);
  const p1 = pointDe(w);
  const json1 = JSON.stringify(p1);
  const job = w.t.moteur_jobs[0] as Record<string, unknown>;
  const demande = JSON.parse(JSON.stringify(job.params)) as { entree: Record<string, unknown> };
  job.statut = 'termine';
  job.resultat = JSON.parse(JSON.stringify(MOTEUR_FIGE));
  now = T0 + 120_000;
  if (o.prixAuLancement === false) {
    // M13 attendait le prix : réponse DANS LE CHAT ; les réponses de la mission viennent des données de reprise (comme reprendreReel).
    assert.equal(i1.rapport.statut, 'en_attente_saisie', i1.point.journal.join('\n'));
    const reprise = (port.attente!.reprise.saisies ?? {}) as Record<string, unknown>;
    const i2 = await chat.reel!.fond!.reprendre({ port: port as never, executeurs: executeurs(o.m06), prealables, saisies: { ...reprise, [CHAMP_PRIX_SAISI]: PRIX_HT }, cle: CLE });
    return { w, port, i1, i2: i2!, p1, p2: pointDe(w), json1, demande };
  }
  assert.equal(i1.rapport.statut, 'a_suivre', i1.point.journal.join('\n'));
  // Route planifiée : exécutants construits depuis la mission relue en base (identité de mission, point de reprise).
  const m = { id: M, user_id: A, conversation_id: CONV, projet_id: null, point: p1 } as never;
  const construction = await construireMissionDeFond(m, { db: w.db, lire: o.lire, executer: () => Promise.reject(new Error('aucun outil attendu')), horloge });
  const r2 = await avancerTranche({ port, depot: depotPointSupabase(w.db, () => M), point: p1, ...construction, horloge, budgetMs: 3_600_000 });
  return { w, port, i1, i2: r2, p1, p2: pointDe(w), json1, demande };
}

test('variante gardée : relue champ par champ ; rien sans interrupteur, sans M07 au devis, ou si elle est illisible', () => {
  const s = saisieVarianteMission(B, SEL, env(ALLUME));
  assert.ok(s);
  const relue = lireVarianteMission(JSON.parse(JSON.stringify(s)));
  assert.deepEqual(relue, JSON.parse(JSON.stringify(B)), 'aller-retour par le jsonb de la base : même variante');
  assert.deepEqual(relue!.programme, { nb_logements: 11, typologies: { T2: 3, T3: 5, T4: 3 }, shab_cible_m2: 745, sdp_cible_m2: 952, gabarit: relue!.programme.gabarit, stationnement: relue!.programme.stationnement });
  assert.equal(relue!.surface_terrain_m2, 1487);
  assert.equal(saisieVarianteMission(B, SEL, env(BASE)), null, 'interrupteur éteint');
  assert.equal(saisieVarianteMission(B, SEL, env({ ...BASE, [INTERRUPTEUR_VARIANTE_RETENUE]: 'actif' })), null, 'outil des variantes éteint');
  assert.equal(saisieVarianteMission(B, SEL.filter((c) => c !== 'M07'), env(ALLUME)), null, 'devis sans M07');
  assert.equal(saisieVarianteMission(null, SEL, env(ALLUME)), null);
  for (const casse of [{ ...B, code: 'D' }, { ...B, programme: { ...B.programme, sdp_cible_m2: 0 } }, { ...B, programme: { ...B.programme, nb_logements: 12 } }, { ...B, logements: null }, 'B', { code: 'B' }]) {
    assert.equal(saisieVarianteMission(casse, SEL, env(ALLUME)), null, JSON.stringify(casse).slice(0, 80));
  }
  assert.equal(lireVarianteMission({}), null);
  assert.equal(lireVarianteMission(null), null);
});

test('garde-fous : la variante n’est PAS appliquée (raison dite) pour un autre terrain, un terrain inconnu, un programme confirmé dans la mission, une SDP au-dessus du plafond de M06', () => {
  const d = ECLN.donnees as Record<string, Record<string, unknown>>;
  const livres = (m01: Record<string, unknown> = d.M01, m06: Record<string, unknown> = d.M06) => new Map<CodeModule, ResultatModule>([
    ['M01', { blocs: [], artefacts: [], donnees: m01 }], ['M06', { blocs: [], artefacts: [], donnees: m06 }],
  ]);
  const ok = livresAvecVariante(livres(), B);
  assert.equal(ok.appliquee, true);
  assert.deepEqual(ok.m06, { sdp_m2: 1190, logements: 16 });
  const m06 = ok.livres.get('M06')!.donnees as Record<string, unknown>;
  assert.deepEqual({ sdp: m06.sdp_m2, shab: m06.shab_m2, log: m06.logements, v: m06.variante_retenue }, { sdp: 952, shab: 745, log: 11, v: 'B' });
  // Même résultat que la fonction du pont de FAISA-SUITE-1 (c'est elle qui est appelée).
  const base = livres();
  assert.deepEqual(m06, sortiesMissionAvecVariante(sortiesDepuisLivres(base), B).donnees.M06);
  assert.equal((base.get('M06')!.donnees as Record<string, unknown>).logements, 16, 'résultats de la mission non modifiés');
  const autre = livresAvecVariante(livres({ ...d.M01, contenance_m2: 2283 }), B);
  assert.equal(autre.appliquee, false);
  assert.match(String(autre.raison), /calculée pour un terrain de 1 487 m², la parcelle de cette mission en mesure 2 283/);
  assert.equal(autre.livres.get('M06')!.donnees, d.M06, 'programme de M06 conservé (même objet)');
  assert.match(String(livresAvecVariante(livres({ ...d.M01, contenance_m2: undefined }), B).raison), /surface du terrain de la parcelle de la mission \(M01\) n’est pas connue/);
  assert.match(String(livresAvecVariante(livres(), { ...B, surface_terrain_m2: null }).raison), /surface du terrain de la variante n’est pas connue/);
  assert.match(String(livresAvecVariante(livres(d.M01, { ...d.M06, programme_confirme: true }), B).raison), /confirmé par vous dans la mission/);
  assert.match(String(livresAvecVariante(livres(d.M01, { sdp_m2: 600, shab_m2: 510, logements: 8 }), B).raison), /952 m²\) dépasse le plafond calculé par M06 dans cette mission \(600 m²\)/);
  // 2 % de tolérance sur le terrain (comme la 3D du chat).
  assert.equal(livresAvecVariante(livres({ ...d.M01, contenance_m2: 1487 * 1.019 }), B).appliquee, true);
  // M06 non livré : rien à faire, rien à dire.
  const sans = new Map<CodeModule, ResultatModule>([['M01', { blocs: [], artefacts: [], donnees: d.M01 }]]);
  const r = livresAvecVariante(sans, B);
  assert.deepEqual({ a: r.appliquee, raison: r.raison, meme: r.livres === sans }, { a: false, raison: null, meme: true });
  assert.equal(blocProgrammeVariante(B, r, { secondBilan: false }), null);
});

test('éteint : exécutant de M07 rendu tel quel (même objet), rien de gardé — point de reprise, demande au moteur, émissions et opérations de facturation IDENTIQUES avec ou sans variante retenue', async () => {
  const ex = { enfiler: () => Promise.reject(new Error('x')), lire: () => Promise.resolve(null), finaliser: () => Promise.reject(new Error('x')) } as ExecuteurLong;
  assert.equal(avecVarianteM07(ex, B, env(BASE)), ex);
  assert.equal(avecVarianteM07(ex, null, env(ALLUME)), ex);
  assert.notEqual(avecVarianteM07(ex, B, env(ALLUME)), ex);
  const sans = await mission({ lire: env(BASE) });
  const avec = await mission({ lire: env(BASE), variante: B });
  assert.equal(avec.json1, sans.json1, 'point après le lancement : identique à l’octet');
  assert.equal(JSON.stringify(avec.p2), JSON.stringify(sans.p2), 'point final : identique à l’octet');
  assert.deepEqual(avec.demande, sans.demande);
  assert.deepEqual(avec.port.operations, sans.port.operations);
  assert.deepEqual(avec.i1.rapport.journal, sans.i1.rapport.journal);
  assert.ok(!avec.json1.includes(CHAMP_VARIANTE_MISSION) && !JSON.stringify(avec.p2).includes('programme_variante'));
  // Allumé SANS variante retenue dans la conversation : identique aussi.
  const allumeSans = await mission({ lire: env(ALLUME) });
  assert.equal(JSON.stringify(allumeSans.p2), JSON.stringify(sans.p2));
  assert.deepEqual(allumeSans.demande, sans.demande);
  // Référence : le dossier part du programme de M06 (plafond).
  assert.deepEqual(sans.demande.entree.programme, { sdp_m2: 1190, shab_m2: 1011.5, logements: 16 });
});

test('allumé : la variante B retenue à la validation est gardée dans la mission, envoyée au moteur par M07 (seul le programme change) et reprise par le second bilan ; M06, M13 et la facturation inchangés', async () => {
  const off = await mission({ lire: env(BASE) });
  const on = await mission({ lire: env(ALLUME), variante: B });
  // 1. Gardée au lancement (réponses de la mission), dite dans le journal de la sortie de l'outil.
  assert.deepEqual(on.p1.saisies[CHAMP_VARIANTE_MISSION], JSON.parse(JSON.stringify(B)));
  assert.equal(on.p1.saisies[CHAMP_PRIX_SAISI], PRIX_HT);
  assert.match(on.i1.rapport.journal.at(-1)!, /^M07 : la variante B retenue dans la conversation \(11 logements, 952 m² de SDP\) est gardée pour le dossier du service moteur/);
  // 2. Demande au moteur : programme de la variante, tout le reste identique.
  assert.deepEqual(on.demande.entree.programme, { sdp_m2: 952, shab_m2: 745, logements: 11 });
  assert.deepEqual({ ...on.demande, entree: { ...on.demande.entree, programme: null } }, { ...off.demande, entree: { ...off.demande.entree, programme: null } }, 'seul le programme change');
  // 3. Mission terminée par la route planifiée (variante relue dans le point de reprise).
  for (const x of [off, on]) {
    assert.equal(x.i2.rapport.statut, 'terminee', x.p2.journal.join('\n'));
    for (const c of SEL) assert.equal(x.port.etat(c)?.statut, 'livre', c);
  }
  assert.deepEqual(on.port.operations, off.port.operations, 'facturation identique (mêmes opérations, mêmes montants)');
  // 4. Les autres modules ne sont pas modifiés : M06 et M13 (données et émissions) identiques à la mission sans variante.
  for (const c of ['M01', 'M03', 'M04', 'M05', 'M06', 'M13'] as CodeModule[]) {
    assert.deepEqual(on.p2.modules[c]!.resultat!.donnees, off.p2.modules[c]!.resultat!.donnees, c);
    assert.deepEqual(on.p2.emissions.filter((e) => e.code === c), off.p2.emissions.filter((e) => e.code === c), c);
  }
  assert.equal((on.p2.modules.M06!.resultat!.donnees as Record<string, unknown>).logements, 16);
  // 5. Résultat de M07 : dit en tête, donnée tracée, second bilan sur la SHAB VENDUE de la variante.
  const dOn = on.p2.modules.M07!.resultat!.donnees as Record<string, any>;
  const dOff = off.p2.modules.M07!.resultat!.donnees as Record<string, any>;
  assert.equal(dOff.programme_variante, undefined);
  assert.deepEqual(dOn.programme_variante, { appliquee: true, code: 'B', nom: B.nom, sdp_m2: 952, shab_m2: 745, logements: 11, logements_sociaux: B.logements_sociaux, source: B.source, m06_sdp_m2: 1190, m06_logements: 16 });
  const blocsOn = emissionsM07(on.p2)[0].blocs as Bloc[];
  const blocsOff = emissionsM07(off.p2)[0].blocs as Bloc[];
  valider(blocsOn);
  assert.deepEqual(blocsOn.map((b) => b.type), ['texte', ...blocsOff.map((b) => b.type)], 'un bloc de tête en plus, le reste dans le même ordre');
  const tete = (blocsOn[0] as { markdown: string }).markdown;
  assert.match(tete, /^### Programme du dossier projet : variante B retenue/);
  assert.match(tete, /11 logements \(3 T2 \+ 5 T3 \+ 3 T4\), 952 m² de SDP, 745 m² de SHAB — et non le programme de M06 de cette mission \(16 logements, 1 190 m² de SDP\)/);
  assert.match(tete, /Le bilan de M13 de cette mission reste calculé sur le programme de M06\./);
  assert.match(tete, /la colonne « Bilan de M13 \(ratio\) » sont calculés sur le programme de la variante B/);
  const sOn = blocsOn.find((b) => b.type === 'synthese_financiere') as unknown as { ca: { valeur: number }; avertissements: string[] };
  const sOff = blocsOff.find((b) => b.type === 'synthese_financiere') as unknown as { ca: { valeur: number }; avertissements: string[] };
  assert.ok(sOn && sOff, 'second bilan calculé dans les deux cas (prix saisi retenu par M13)');
  // CA HT = SHAB vendue × prix HT saisi (aucun logement social compté) : 745 m² (variante) contre 1 011,5 m² (M06).
  assert.equal(sOn.ca.valeur, 745 * PRIX_HT);
  assert.equal(sOff.ca.valeur, 1011.5 * PRIX_HT);
  assert.match(sOn.avertissements[0], /^Programme : variante B retenue \(11 logements, 952 m² de SDP, 745 m² de SHAB\) ; le « bilan de M13 » comparé ici est recalculé au ratio sur ce programme/);
  assert.ok(sOn.avertissements.length <= 10 && sOn.avertissements.every((a) => a.length <= 300));
  assert.deepEqual(sOn.avertissements.slice(1, 1 + Math.min(9, sOff.avertissements.length)).map((a) => a.replace(/[\d\s ,−-]+€/g, '€')), sOff.avertissements.slice(0, 9).map((a) => a.replace(/[\d\s ,−-]+€/g, '€')), 'mêmes avertissements ensuite (montants à part)');
  assert.equal(dOn.second_bilan.retenu, false, 'jamais retenu automatiquement');
  assert.ok(!BANNIS.test(JSON.stringify(blocsOn)) && !BANNIS.test(on.i1.rapport.journal.join(' ')));
  // 6. Taille du point : la variante gardée et la trace ajoutent moins de 4 Ko.
  const ecart = JSON.stringify(on.p2).length - JSON.stringify(off.p2).length;
  assert.ok(ecart > 0 && ecart < 4000, `écart de taille du point : ${ecart} octets`);
});

test('second bilan : SHAB et logements de la variante repris par `entreesBilanMission` (source dite) ; sans marque de variante, appel d’avant à l’identique', () => {
  const d = ECLN.donnees as Record<string, Record<string, unknown>>;
  const lignes = ['M01', 'M05', 'M06', 'M13'].map((code) => ({ code, statut: 'livre' }));
  const m13 = { prix_retenu: { prixEurM2: PRIX_HT, base: 'HT', provenance: 'utilisateur', source: 'saisi par l’utilisateur (test)' } };
  const s: SortiesMission = { lignes, donnees: { M01: d.M01, M05: { prixNeufM2: null }, M06: d.M06, M13: m13 } };
  const avant = entreesBilanMission(s);
  assert.ok(avant.ok); if (!avant.ok) return;
  const hyp = (r: typeof avant, cle: string) => r.resolues.hypotheses.find((h) => h.cle === cle);
  assert.equal(avant.resolues.programme.shab_m2, 1011.5);
  assert.equal(avant.resolues.programme.logements, 16);
  // Variante posée par la fonction du pont de FAISA-SUITE-1.
  const apres = entreesBilanMission(sortiesMissionAvecVariante(s, B));
  assert.ok(apres.ok); if (!apres.ok) return;
  assert.deepEqual({ sdp: apres.resolues.programme.sdp_m2, shab: apres.resolues.programme.shab_m2, log: apres.resolues.programme.logements }, { sdp: 952, shab: 745, log: 11 });
  assert.equal(hyp(apres, 'shabM2')?.provenance, 'outil');
  assert.equal(hyp(apres, 'nombreLogements')?.provenance, 'outil');
  assert.equal(hyp(apres, 'shabM2')?.source, B.logements.source);
  assert.equal(hyp(apres, 'prixVenteEurM2')?.provenance, hyp(avant, 'prixVenteEurM2')?.provenance, 'provenance du prix inchangée');
  assert.equal(hyp(apres, 'prixVenteEurM2')?.source, hyp(avant, 'prixVenteEurM2')?.source);
  // Un M06 qui porterait la SDP de la variante SANS la marque : ratio et surface moyenne par défaut, comme avant.
  const sansMarque = entreesBilanMission({ ...s, donnees: { ...s.donnees, M06: { sdp_m2: 952, shab_m2: 745, logements: 11 } } });
  assert.ok(sansMarque.ok); if (!sansMarque.ok) return;
  assert.equal(Math.round(sansMarque.resolues.programme.shab_m2 * 100) / 100, 809.2);
  assert.equal(sansMarque.resolues.programme.logements, 13);
  // Demande au moteur : identique à celle vérifiée par faisa-suite-1.test.ts.
  const dem = demandeDossierProjetDepuisMission(sortiesMissionAvecVariante({ lignes: ['M01', 'M03', 'M06'].map((code) => ({ code, statut: 'livre' })), donnees: { M01: d.M01, M03: d.M03, M06: d.M06 } }, B));
  assert.ok(dem.ok); if (dem.ok) assert.deepEqual((dem.demande.params.entree as Record<string, unknown>).programme, { sdp_m2: 952, shab_m2: 745, logements: 11 });
});

test('allumé, variante d’un AUTRE terrain : gardée mais NON appliquée — dossier sur le programme de M06, raison dite en tête du résultat de M07, second bilan identique à la mission sans variante', async () => {
  const off = await mission({ lire: env(BASE) });
  const on = await mission({ lire: env(ALLUME), variante: { ...B, surface_terrain_m2: 2283 } });
  assert.deepEqual(on.demande, off.demande, 'demande au moteur : programme de M06, identique');
  assert.equal(on.i2.rapport.statut, 'terminee');
  assert.deepEqual(on.port.operations, off.port.operations);
  const d = on.p2.modules.M07!.resultat!.donnees as Record<string, any>;
  assert.equal(d.programme_variante.appliquee, false);
  assert.match(d.programme_variante.raison, /calculée pour un terrain de 2 283 m², la parcelle de cette mission en mesure 1 487/);
  const blocs = emissionsM07(on.p2)[0].blocs as Bloc[];
  valider(blocs);
  assert.match((blocs[0] as { markdown: string }).markdown, /^### Variante B retenue : non appliquée à ce dossier\nVous aviez retenu la variante B .* mais elle a été calculée pour un terrain de 2 283 m²/);
  assert.match((blocs[0] as { markdown: string }).markdown, /reprend donc le programme de M06 de cette mission \(16 logements, 1 190 m² de SDP\)/);
  assert.deepEqual(blocs.slice(1), emissionsM07(off.p2)[0].blocs, 'le reste du résultat de M07 : identique à la mission sans variante');
  assert.deepEqual({ ...d, programme_variante: undefined }, { ...(off.p2.modules.M07!.resultat!.donnees as object), programme_variante: undefined });
});

test('allumé, M13 pose la question du prix : la variante gardée survit à la question et à la REPRISE DANS LE CHAT ; le second bilan RECALCULÉ la reprend (une fois, sans débit)', async () => {
  const off = await mission({ lire: env(BASE), prixAuLancement: false });
  const on = await mission({ lire: env(ALLUME), variante: B, prixAuLancement: false });
  assert.deepEqual(on.demande.entree.programme, { sdp_m2: 952, shab_m2: 745, logements: 11 });
  // La variante est dans les données de reprise de la question (réponses de la mission), une seule fois.
  assert.deepEqual((on.port.attente!.reprise.saisies as Record<string, unknown>)[CHAMP_VARIANTE_MISSION], JSON.parse(JSON.stringify(B)));
  for (const x of [off, on]) {
    assert.equal(x.i2.rapport.statut, 'terminee', x.p2.journal.join('\n'));
    assert.equal(x.port.etat('M07')?.statut, 'livre');
    assert.equal(x.port.etat('M13')?.statut, 'livre');
    assert.equal((x.p2.modules.M07!.resultat!.donnees as Record<string, unknown>).second_bilan, null, 'M07 finalisé AVANT M13 : second bilan refusé à la finalisation');
    assert.equal(emissionsM07(x.p2).length, 2, 'une émission recalculée');
    assert.equal(x.p2.journal.filter((l) => l.startsWith('M07 : second bilan recalculé')).length, 1);
  }
  assert.deepEqual(on.port.operations, off.port.operations, 'aucun débit de plus');
  // Finalisation (refus du second bilan) : bloc de tête sans la phrase sur la colonne du second bilan.
  const fin = emissionsM07(on.p2)[0].blocs as Bloc[];
  assert.match((fin[0] as { markdown: string }).markdown, /^### Programme du dossier projet : variante B retenue/);
  assert.ok(!(fin[0] as { markdown: string }).markdown.includes('Dans le second bilan'));
  assert.deepEqual(fin.slice(1).map((b) => b.type), (emissionsM07(off.p2)[0].blocs as Bloc[]).map((b) => b.type));
  // Recalcul : programme de la variante (CA = 745 m² × 5 200 € HT), dit en tête.
  const rec = emissionsM07(on.p2)[1].blocs as Bloc[];
  const recOff = emissionsM07(off.p2)[1].blocs as Bloc[];
  valider(rec);
  assert.deepEqual(rec.map((b) => b.type), ['texte', ...recOff.map((b) => b.type)]);
  assert.match((rec[0] as { markdown: string }).markdown, /Dans le second bilan recalculé ci-dessous/);
  const s = rec.find((b) => b.type === 'synthese_financiere') as unknown as { titre: string; ca: { valeur: number }; avertissements: string[] };
  assert.match(s.titre, /^Second bilan \(recalculé\)/);
  assert.equal(s.ca.valeur, 745 * PRIX_HT);
  assert.equal((recOff.find((b) => b.type === 'synthese_financiere') as unknown as { ca: { valeur: number } }).ca.valeur, 1011.5 * PRIX_HT);
  assert.match(s.avertissements[0], /^Programme : variante B retenue/);
  assert.ok(!BANNIS.test(JSON.stringify(rec)));
  // M06 et M13 de la mission : inchangés.
  for (const c of ['M06', 'M13'] as CodeModule[]) assert.deepEqual(on.p2.modules[c]!.resultat!.donnees, off.p2.modules[c]!.resultat!.donnees, c);
});

test('raccordement : index.ts ne passe à mission_carte qu’une variante résolue par le SERVEUR ; mission-fond.ts garde l’enveloppe M07 d’avant et la passe à `avecVarianteM07` ; chemin synchrone non touché', () => {
  const index = readFileSync(new URL('../index.ts', import.meta.url), 'utf8');
  assert.match(index, /if \(varianteDuFil\) \(ctx as unknown as Record<string, unknown>\)\.variante_retenue_tour = varianteDuFil;\n\s*else delete \(ctx as unknown as Record<string, unknown>\)\.variante_retenue_tour;/);
  assert.match(index, /varianteRetenue: \(ctx as unknown as Record<string, unknown>\)\.variante_retenue_tour \?\? null,/);
  assert.equal(index.split('variante_retenue_tour').length - 1, 3, 'trois mentions : pose, retrait, lecture');
  const fond = readFileSync(new URL('./mission-fond.ts', import.meta.url), 'utf8');
  assert.match(fond, /avecVarianteM07\(livrablesM07Filtres\(executeurDossierProjet\(/);
  assert.match(fond, /return m07Variante === m07 \? sans : \{ \.\.\.sans, \[MODULE_DOSSIER_PROJET\]: m07Variante \};/);
  assert.match(fond, /const saisiesMission = gardee \? \{ \.\.\.saisies, \.\.\.gardee \} : saisies;/);
  const carte = readFileSync(new URL('./mission-carte.ts', import.meta.url), 'utf8');
  assert.ok(!carte.includes('variante'), 'mission-carte.ts (chemin synchrone) ne connaît pas la variante');
});
