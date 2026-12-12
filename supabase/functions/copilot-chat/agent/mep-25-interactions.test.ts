// supabase/functions/copilot-chat/agent/mep-25-interactions.test.ts
// =============================================================================
// MEP 25 — interactions entre interrupteurs de branches DIFFÉRENTES, fusionnées dans mep-25-essai. Chaque branche a
// testé son interrupteur seul ; ce fichier les allume DEUX PAR DEUX. Aucun réseau, base ni modèle, aucune dépense.
//   1. COPILOT_BILAN_DUREES (bilan-durees-1) + COPILOT_BILAN_HYPOTHESES_COUT (chiffrage-1) : les deux sorties présentes.
//   2. COPILOT_VARIANTE_MISSION (variante-mission-2) + COPILOT_MISSION_M13_CHIFFRAGE (chiffrage-1) : M13 calcule sur le
//      programme RETENU et avec le chiffrage ; le bilan transmis au dossier banque (parcours-integration-8) suit.
//   3. COPILOT_MISSION_MULTI_PARCELLES (multi-parcelles-1 à 3) + question d'emprise de M06 (m06-niveaux-1).
// Doubles, dits comme tels : M01 / M05 / M06 du test 2 (les mêmes que mission-m13-chiffrage.test.ts) ; l'unité foncière
// du test 3 est FICTIVE (seconde parcelle inventée, 399 m²) et posée sur les livrables réels de Castelnau-le-Lez.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test supabase/functions/copilot-chat/agent/mep-25-interactions.test.ts
// =============================================================================
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { join, resolve } from 'node:path';
import { calculateChatBilan } from '../../_shared/finance/chatBilan.ts';
import { INTERRUPTEUR_BILAN_HYPOTHESES_COUT } from '../../_shared/finance/hypothesesCout.ts';
import type { CodeModule } from '../../_shared/billing/catalogue.ts';
import { calculerDevisMission } from '../../_shared/billing/mission.ts';
import { PortFacturationMemoire, executerMission, reprendreMission, type ContexteExecution, type ResultatModule } from '../../_shared/mission-carte/execution.ts';
import { LOTS_FICTIFS } from '../../_shared/mission-file/__outils__/livrablesMoteurFictif.ts';
import { construireSynthese } from '../../_shared/urbanisme/synthese.ts';
import { CAS, ICI, INSTANT, SELECTION, outils } from './__fixtures__/mission-m06-1/harnais.ts';
import { executeursReels, prealablesReels } from './mission-carte-reels.ts';
import { CHAMP_REGLES_DECLAREES, estQuestionEmpriseM06, lireEmpriseSeule } from './mission-carte-saisie.ts';

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : {});
// deno-lint-ignore no-explicit-any
const data = (r: unknown) => (r as any).data as Obj;

// ---------------------------------------------------------------------------------------------------------------------
// 1. COPILOT_BILAN_DUREES + COPILOT_BILAN_HYPOTHESES_COUT
// ---------------------------------------------------------------------------------------------------------------------
const E = { titre: 'Résidence d’essai (FICTIF)', sdp_m2: 1200, prix_vente_m2_eur: 5200, foncier_eur: 900_000, cout_travaux_eur_m2_sdp: 1900 };
const sans = (d: Obj, ...cles: string[]) => Object.fromEntries(Object.entries(d).filter(([k]) => !cles.includes(k)));

test('MEP 25 · durées + hypothèses de coût allumées ensemble : calendrier ET cout_travaux présents, chacun identique à sa sortie seule', () => {
  const rien = data(calculateChatBilan(E, null, { durees: false, hypothesesCout: false }));
  const durees = data(calculateChatBilan(E, null, { durees: true, hypothesesCout: false }));
  const cout = data(calculateChatBilan(E, null, { durees: false, hypothesesCout: true }));
  const deux = calculateChatBilan(E, null, { durees: true, hypothesesCout: true });
  const d = data(deux);
  assert.equal(deux.status, 'ok');
  assert.equal(rien.calendrier, undefined);
  assert.equal(rien.cout_travaux, undefined);
  // Les deux sorties sont là…
  assert.ok(d.calendrier && d.frais_financiers_detail && d.durees_supposees, 'calendrier, frais financiers et durées supposées');
  assert.ok(d.cout_travaux, 'cout_travaux');
  // … et aucune ne change l'autre : le calendrier est celui des durées seules, tous les montants aussi ; cout_travaux
  // n'ajoute que sa clé (aucun montant du bilan touché).
  assert.deepEqual(sans(d, 'cout_travaux'), durees);
  assert.deepEqual(d.calendrier, durees.calendrier);
  assert.equal(obj(d.cout_travaux).source, obj(cout.cout_travaux).source);
  // Le message au modèle porte les deux consignes.
  const message = String((deux as unknown as { message: string }).message);
  assert.match(message, /COÛT DES TRAVAUX/);
  assert.match(message, /CALENDRIER/);
});

test('MEP 25 · appel réel de copilot-chat/index.ts ({ durees: true }) : l’interrupteur des hypothèses de coût est lu dans l’environnement, pas éteint par l’option', () => {
  delete process.env[INTERRUPTEUR_BILAN_HYPOTHESES_COUT];
  const eteint = data(calculateChatBilan(E, null, { durees: true }));
  assert.ok(eteint.calendrier);
  assert.equal(eteint.cout_travaux, undefined, 'secret absent : pas de cout_travaux');
  process.env[INTERRUPTEUR_BILAN_HYPOTHESES_COUT] = 'actif';
  try {
    const allume = data(calculateChatBilan(E, null, { durees: true }));
    assert.ok(allume.calendrier && allume.cout_travaux, 'les deux sorties');
    assert.deepEqual(sans(allume, 'cout_travaux'), eteint);
    // Sans l'option des durées (interrupteur des durées éteint) : cout_travaux seul, toujours sans calendrier.
    const seul = data(calculateChatBilan(E));
    assert.ok(seul.cout_travaux);
    assert.equal(seul.calendrier, undefined);
  } finally { delete process.env[INTERRUPTEUR_BILAN_HYPOTHESES_COUT]; }
});

// ---------------------------------------------------------------------------------------------------------------------
// 2. COPILOT_VARIANTE_MISSION + COPILOT_MISSION_M13_CHIFFRAGE
// ---------------------------------------------------------------------------------------------------------------------
const SDP = 1190;
const D01 = { idu: '64065000AP0350', code_insee: '64065', lat: null, lng: null };
const D05 = { prixNeufM2: 5200, refPrixNeuf: 'double de test', transactionsNeuf: 12 };
/** M06 au plafond (comme mission-m13-chiffrage.test.ts). */
const D06 = { sdp_m2: SDP, shab_m2: 1011.5, logements: 16 };
/** M06 portant le programme RETENU : la marque posée par avecVarianteMission (variante-mission.ts). Valeurs de test. */
const D06_RETENU = {
  sdp_m2: 1100, shab_m2: 950, logements: 14, variante_retenue: 'B',
  programme_variante: { appliquee: true, code: 'B', nom: 'Compromis (essai)', logements_sociaux: 0, source: 'variante B retenue par l’utilisateur (essai)', plafond: { sdp_m2: SDP, shab_m2: 1011.5, logements: 16 } },
  logements_trace: { source: 'variante B retenue par l’utilisateur : 14 logements (essai)' },
};
const livre = (donnees: Obj): ResultatModule => ({ blocs: [], artefacts: ['double'], donnees });
const contexte = (livres: Map<CodeModule, ResultatModule>): ContexteExecution => ({ ligne: {} as never, livres, montrerPartiel: () => Promise.resolve() });
const chiffrage = () => ({
  travail_id: '11111111-2222-4333-8444-555555555555', niveau: 'dpgf', total_ht: 2_048_570, aleas_ht: 102_429, precision: '±10 %',
  corps_etat: LOTS_FICTIFS.map((l) => ({ lot: l.lot, libelle: l.libelle, montant_ht: l.montantHT })),
});
const m13De = (allume: boolean) => executeursReels({ appeler: () => Promise.reject(new Error('aucun outil dans ce test')), adresse: null, m13Chiffrage: allume }).M13!;
const livres = (m06: Obj, avecChiffrage: boolean) => new Map<CodeModule, ResultatModule>([
  ['M01', livre(D01)], ['M05', livre(D05)], ['M06', livre(m06)], ...(avecChiffrage ? [['M12a', livre({ chiffrage: chiffrage() })] as [CodeModule, ResultatModule]] : []),
]);
const d13 = async (m06: Obj, avecChiffrage: boolean, allume: boolean) => {
  const r = await m13De(allume)(contexte(livres(m06, avecChiffrage)));
  return { r, d: obj(r.donnees), t: JSON.stringify(r.blocs) };
};

test('MEP 25 · variante retenue + chiffrage par corps d’état : M13 calcule sur le programme RETENU avec les lots du chiffrage ; avertissements et données des deux', async () => {
  const plafondRatio = await d13(D06, false, true);
  const retenuRatio = await d13(D06_RETENU, false, true);
  const retenuChiffre = await d13(D06_RETENU, true, true);
  const d = retenuChiffre.d, t = retenuChiffre.t;
  // Programme : celui de la variante, pas le plafond.
  assert.deepEqual(sans(obj(d.programme_retenu), 'logements_sociaux', 'logements_sociaux_au_prix_bailleur'), { variante: 'B', sdp_m2: 1100, shab_m2: 950, logements: 14 });
  assert.deepEqual(d.programme_plafond, D06_RETENU.programme_variante.plafond);
  assert.match(t, /variante B RETENUE par vous \(14 logements/);
  // Coût : le chiffrage, pas le ratio.
  assert.equal(obj(d.cout_travaux).source, 'chiffrage_corps_etat');
  assert.equal(obj(d.cout_travaux).base_travaux_eur, 2_048_570);
  assert.match(t, /Coût des travaux : chiffrage par corps d’état \(M12a\) 2 048 570 € HT hors aléas/);
  // L'écart « au ratio » est mesuré sur le MÊME programme retenu (pas sur le plafond).
  assert.equal(obj(d.cout_travaux).charge_fonciere_au_ratio_eur, retenuRatio.d.charge_fonciere_admissible_eur);
  assert.notEqual(retenuRatio.d.charge_fonciere_admissible_eur, plafondRatio.d.charge_fonciere_admissible_eur);
  // Les avertissements des deux branches tiennent dans la limite de 10, mention finale gardée.
  const s = retenuChiffre.r.blocs.find((b) => b.type === 'synthese_financiere') as unknown as { avertissements: string[] };
  assert.ok(s.avertissements.length <= 10);
  assert.ok(s.avertissements.some((a) => /variante B RETENUE/.test(a)) && s.avertissements.some((a) => /chiffrage par corps d’état/.test(a)), s.avertissements.join(' | '));
});

test('MEP 25 · bilan transmis au dossier banque (bilan_programme) : calculé avec les MÊMES entrées que M13, chiffrage et variante compris', async () => {
  for (const [m06, avecChiffrage] of [[D06, false], [D06, true], [D06_RETENU, false], [D06_RETENU, true]] as const) {
    const { d } = await d13(m06, avecChiffrage, true);
    assert.ok((d.charge_fonciere_admissible_eur as number) > 0, 'marge cible atteignable dans ce jeu de test');
    const bp = obj(obj(d.bilan_programme).data);
    assert.equal(bp.kind, 'chat_bilan_vente_v1', `bilan_programme présent (variante ${m06 === D06_RETENU}, chiffrage ${avecChiffrage})`);
    assert.equal(obj(bp.programme).sdp_m2, m06.sdp_m2);
    assert.equal(obj(bp.programme).logements, m06.logements);
    // Chiffrage repris : plus aucun poste « Travaux (ratio) » dans le bilan du dossier banque.
    const postes = (bp.postes as { label: string }[]).map((p) => p.label);
    assert.equal(postes.some((l) => /^Lot \d\d — /.test(l)), avecChiffrage, postes.join(' | '));
  }
  // Interrupteur du chiffrage éteint : M12a livré n'est pas lu, bilan_programme identique à celui sans chiffrage.
  const off = await d13(D06_RETENU, true, false), ref = await d13(D06_RETENU, false, false);
  assert.deepEqual(off.r, ref.r);
});

// ---------------------------------------------------------------------------------------------------------------------
// 3. COPILOT_MISSION_MULTI_PARCELLES + question d'emprise de M06 (COPILOT_MISSION_M06_QUESTION + COPILOT_URBA_CHIFFRES)
// ---------------------------------------------------------------------------------------------------------------------
const RACINE = resolve(ICI, '../../../../../..');
const CASTELNAU = CAS().find((c) => c.cle === 'castelnau-CM0412')!;
const VOISINE = '34057000CM9999'; // parcelle FICTIVE, 399 m² : unité de 1 000 m² avec les 601 m² de CM0412
function synthese(): Obj {
  const entree = obj((JSON.parse(gunzipSync(readFileSync(join(RACINE, 'tests/parcours/fixtures/urbanisme-entree', `${CASTELNAU.idu}.json.gz`))).toString('utf8')) as Obj).entree);
  return JSON.parse(JSON.stringify((construireSynthese as unknown as (e: Obj) => unknown)({ ...structuredClone(entree), urbaChiffres: true, urbaRuptures: true }))) as Obj;
}
/**
 * Mission réelle sur Castelnau (comme mission-m06-niveaux-1.test.ts), hauteur lue sans emprise. `unite` : pose sur les
 * données de M01 et de M03 ce que la mission multi-parcelles y écrit quand l'unité est APPLIQUÉE (unite_fonciere).
 */
async function rejouer(o: { unite: boolean; reponse?: string }) {
  const c = CASTELNAU;
  const appeler = outils(c, () => synthese());
  const adresse = c.adresse_reelle ?? c.idu;
  const devis = calculerDevisMission(SELECTION.map((code) => ({ code })), { maintenant: INSTANT });
  const rendus = new Map<string, Obj>();
  const bruts = executeursReels({ appeler, adresse, urbaChiffres: true, plafondSaisi: false, m06Question: true, ficheRelecture: false, gardeEmprise: false, multiParcelles: true }) as unknown as Record<string, (x: unknown) => Promise<Obj>>;
  const parcelles = [{ idu: c.idu, lat: null, lng: null, contenance_m2: 601, commune: 'Castelnau-le-Lez', code_insee: '34057' }, { idu: VOISINE, lat: null, lng: null, contenance_m2: 399, commune: 'Castelnau-le-Lez', code_insee: '34057' }];
  const ajout: Record<string, Obj> = o.unite ? {
    M01: { unite_fonciere: { parcelles, reference: c.idu, verdict: 'un_seul_tenant', union_faite: true, surface_totale_m2: 1000, aire_contours_m2: 1000, groupes: [[c.idu, VOISINE]], distance_min_groupes_m: null } },
    M03: { unite_fonciere: { appliquee: true, motif: null, parcelles: [c.idu, VOISINE], zones: [] } },
  } : {};
  const executeurs = Object.fromEntries(Object.entries(bruts).map(([k, f]) => [k, async (x: unknown) => {
    const r = await f(x);
    const avec = ajout[k] ? { ...r, donnees: { ...obj(r.donnees), ...ajout[k] } } : r;
    rendus.set(k, avec);
    return avec;
  }]));
  const prealables = prealablesReels(appeler, { urbaChiffres: true, m06Question: true });
  const port = new PortFacturationMemoire(5000, () => INSTANT);
  const commun = { devis, executeurs, port, maintenant: INSTANT, prealables } as never as Obj;
  const validation = { missionId: 'mep25-castelnau', selection: devis.lignes.map((l) => l.code), totalJetons: devis.total_jetons, versionGrille: devis.version_grille, empreinteCatalogue: devis.empreinte_catalogue, adresse };
  const r1 = await (executerMission as unknown as (x: Obj) => Promise<Obj>)({ ...commun, validation });
  let r = r1;
  if (o.reponse !== undefined && r1.statut === 'en_attente_saisie') {
    const livresMap = new Map([...rendus].filter(([k]) => (port as unknown as { etat(k: string): { statut: string } | undefined }).etat(k)?.statut === 'livre'));
    const saisies = JSON.parse(JSON.stringify({ [String(obj(r1.saisie).champ)]: lireEmpriseSeule(o.reponse) }));
    r = await (reprendreMission as unknown as (x: Obj) => Promise<Obj>)({ ...commun, saisies, livres: livresMap });
  }
  const md06 = ((obj(rendus.get('M06')).blocs as Obj[] | undefined) ?? []).map((b) => String(b.markdown ?? b.type)).join('\n');
  return { premier: r1, m06: obj(obj(r.donneesLivrees).M06), md06, journal: [...(r1.journal as string[]), ...(r === r1 ? [] : r.journal as string[])] };
}

test('MEP 25 · unité foncière + hauteur lue sans emprise : M06 pose la MÊME question d’emprise, avec ou sans unité', async () => {
  const seule = await rejouer({ unite: false }), unite = await rejouer({ unite: true });
  for (const x of [seule, unite]) {
    assert.equal(x.premier.statut, 'en_attente_saisie', x.journal.join(' | '));
    assert.equal(obj(x.premier.saisie).code, 'M06');
    assert.equal(obj(x.premier.saisie).champ, CHAMP_REGLES_DECLAREES);
    assert.ok(estQuestionEmpriseM06(String(obj(x.premier.saisie).question)));
  }
  assert.equal(obj(unite.premier.saisie).question, obj(seule.premier.saisie).question);
});

test('MEP 25 · unité foncière + emprise répondue en m² : même programme qu’avec une seule parcelle (la surface du terrain ne joue pas)', async () => {
  const seule = await rejouer({ unite: false, reponse: 'emprise 240 m²' }), unite = await rejouer({ unite: true, reponse: 'emprise 240 m²' });
  assert.ok(unite.journal.some((l) => l.startsWith('M06 : livré')), unite.journal.join(' | '));
  assert.equal(unite.m06.emprise_declaree_m2, 240);
  assert.equal(unite.m06.sdp_m2, 720);
  assert.equal(unite.m06.sdp_m2, seule.m06.sdp_m2);
});

test('MEP 25 · CONSTAT (D-MEP25-1, non corrigé ici) : unité foncière + emprise répondue en % — le pourcentage porte sur la SEULE parcelle de référence, et le texte de M06 le dit', async () => {
  const r = await rejouer({ unite: true, reponse: 'emprise 40 %' });
  assert.ok(r.journal.some((l) => l.startsWith('M06 : livré')), r.journal.join(' | '));
  // Quand aucune emprise n'est lue, l'enveloppe n'a pas de surface de terrain : le préalable de M06 prend la contenance
  // de M01, c'est-à-dire celle de la parcelle de RÉFÉRENCE (601 m²), et non les 1 000 m² de l'unité.
  // 40 % × 601 m² = 240 m² (et non 400 m²) ; SDP 720 m² (et non 1 200 m²). Le plafond est donc MINORÉ, jamais majoré.
  // Ce test fige le comportement constaté pour qu'il ne change pas en silence : à corriger par une décision d'Albé
  // (quelle surface retenir pour une unité) AVANT d'allumer ensemble COPILOT_MISSION_MULTI_PARCELLES,
  // COPILOT_MISSION_M06_QUESTION et COPILOT_URBA_CHIFFRES. Si la correction est faite, ces trois valeurs sont à revoir.
  assert.equal(r.m06.emprise_declaree_m2, 240);
  assert.equal(r.m06.sdp_m2, 720);
  // La surface réellement utilisée est écrite en toutes lettres : l'utilisateur peut voir qu'il s'agit de 601 m².
  assert.match(r.md06, /40 % du terrain de 601 m², soit 240 m²/);
  // Le texte de M06 nomme la parcelle de référence, pas l'unité (aucune phrase ne dit « calcul sur l'ensemble »).
  assert.match(r.md06, new RegExp(`parcelle \`${CASTELNAU.idu}\``));
  assert.doesNotMatch(r.md06, /calcul sur l’ensemble/);
});
