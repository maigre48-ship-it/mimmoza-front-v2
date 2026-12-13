// supabase/functions/copilot-chat/agent/mixite-suite-2.test.ts
// MIXITE-SUITE-2 (13/12/2026) — suite de MIXITE-SUITE-1, même interrupteur COPILOT_URBA_MIXITE (ÉTEINT par défaut) :
//   1. bilan du chat : synthèse d'un tour PRÉCÉDENT reprise seulement sur la MÊME parcelle (IDU, ou ensemble d'IDU) ;
//   2. M13 : « réhabilitation / construction neuve » demandé au préalable quand la règle lue a un cas de réhabilitation et
//      que le terrain est déjà bâti ;
//   3. pannes de M13 qui font encore échouer une mission avec M17 coché (listées, tests `todo`).
// Texte RÉEL : Ascain UC 2 (`_data/ascain-uc-articles.json`). IDU et unité foncière de la parcelle voisine : FICTIFS.
// Prix, foncier et coûts : nombres de TEST. Aucun réseau, aucun modèle, aucune base réelle.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- lecture libre des sorties dans les assertions */
// deno-lint-ignore-file no-explicit-any
import * as na from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { bilanAvecMixite } from './mixite-bilan.ts';
import { calculateChatBilan } from '../../_shared/finance/chatBilan.ts';
import { extraireRegles } from '../../_shared/urbanisme/regles.ts';
import { pagesAscainUC } from '../../_shared/urbanisme/fixtures/jeux.ts';
import { executeursReels, prealableMixiteM13, prealablesReels } from './mission-carte-reels.ts';
import {
  CHAMP_PRIX_BAILLEUR, CHAMP_PROJET_BATI, QUESTION_PRIX_BAILLEUR, QUESTION_PROJET_BATI, QUESTION_PROJET_BATI_MIXITE, lireProjetBati, lireProjetBatiMixite,
  prealableM13, programmeConfirme, repriseDuTour, valeurDuChamp,
} from './mission-carte-saisie.ts';
import { logementsRehabilitation } from './mixite-suite.ts';
import type { CodeModule } from '../../_shared/billing/catalogue.ts';
import { PortFacturationMemoire, SaisieRequise, executerMission, reprendreMission, type ContexteExecution, type Executeurs, type ResultatModule } from '../../_shared/mission-carte/execution.ts';
import { basculerModule, devisDeSelection, selectionDuPack } from '../../_shared/mission-carte/configurateur.ts';
import { iduNormalise, memesParcelles, MIXITE_PRECEDENTE_NON_REPRISE, parcellesDeLaSynthese, parcellesDuContexte } from './mixite-suite-2.ts';

const F = new URL('./__fixtures__/faisa-variantes-1/', import.meta.url);
const ASCAIN = JSON.parse(readFileSync(new URL('urbanisme-64065000AP0350.json', F), 'utf8'));
const DOC = { libelle: 'PLU Ascain', url: ASCAIN.synthese.document?.url_reglement ?? null };
const MIXITE_UC2 = extraireRegles({ pages: pagesAscainUC(), zone: 'UC', document: DOC, lectureMixite: true }).mixite!;
const BILAN: any = { sdp_m2: 1200, prix_vente_m2_eur: 5200, foncier_eur: 350000, cout_travaux_eur_m2_sdp: 2100 }; // valeurs de TEST
const sources = (textes: string[] = ['Fais le bilan.']) => ({ sorties: [], textes_utilisateur: textes });
const moteur = (i: any) => calculateChatBilan(i, null, {}) as any;
const AP0350 = '64065000AP0350';
const VOISINE = '64065000AP0351'; // FICTIVE
const PREC = { ...ASCAIN.synthese, mixite: MIXITE_UC2 };
const prec = (d: any) => () => Promise.resolve(d);

// ── 1. Même parcelle ──
Deno.test('MS2-P1 — IDU normalisé ; parcelles de la synthèse (point ou unité appliquée) ; égalité d’ensembles ; contexte', () => {
  na.equal(iduNormalise(' 64065 000 ap 0350 '), AP0350);
  na.equal(iduNormalise('AP 350'), null);
  na.deepEqual(parcellesDeLaSynthese(PREC), [AP0350]);
  na.equal(parcellesDeLaSynthese({ ...PREC, parcelle: { ...PREC.parcelle, idu: null } }), null, 'parcelle non identifiée');
  const unite = (appliquee: boolean) => ({ ...PREC, unite_fonciere: { appliquee, parcelles: [VOISINE, AP0350] } });
  na.deepEqual(parcellesDeLaSynthese(unite(true)), [AP0350, VOISINE]);
  na.deepEqual(parcellesDeLaSynthese(unite(false)), [AP0350], 'unité non appliquée : la synthèse reste celle du point');
  na.equal(memesParcelles([AP0350, VOISINE], [VOISINE, '64065000ap0350']), true);
  na.equal(memesParcelles([AP0350], [AP0350, VOISINE]), false);
  na.equal(memesParcelles([AP0350], null), false);
  na.equal(memesParcelles([], []), false);
  na.deepEqual(parcellesDuContexte({ parcel: { id: 'uuid-x', cadastral_ref: '64065 000 AP 0350' } }), [AP0350]);
  na.deepEqual(parcellesDuContexte({ parcel: { id: AP0350 } }), [AP0350]);
  na.equal(parcellesDuContexte({ parcel: { id: 'uuid-x' } }), null);
  na.equal(parcellesDuContexte({}), null);
});

Deno.test('MS2-P2 — bilan : synthèse précédente reprise sur la MÊME parcelle, jamais sur une autre ni sans parcelle (dit en une phrase)', async () => {
  const meme: any = await bilanAvecMixite({ ...BILAN, nombre_logements: 16 }, sources(), moteur, { precedente: prec(PREC), parcelles: ['64065 000 AP 0350'] });
  na.equal(meme.data.programme.logements_lls, 10);
  na.match(meme.data.mixite_sociale.texte, /lue au règlement lors de la synthèse précédente, Article UC 2, p\. 27/);
  for (const parcelles of [[VOISINE], null]) {
    const r: any = await bilanAvecMixite({ ...BILAN, nombre_logements: 16 }, sources(), moteur, { precedente: prec(PREC), parcelles });
    na.equal(r.data.mixite_sociale.texte, `Mixité sociale : ${MIXITE_PRECEDENTE_NON_REPRISE}.`);
    na.equal(r.data.mixite_sociale.origine, 'aucune');
    na.deepEqual(r.data.programme, moteur({ ...BILAN, nombre_logements: 16 }).data.programme, 'aucune part appliquée');
    na.doesNotMatch(JSON.stringify(r), /conforme/i);
  }
  // Part passée par le modèle, non écrite par l'utilisateur : refusée comme avant, et la non-reprise est dite.
  const q: any = await bilanAvecMixite({ ...BILAN, part_lls_pct: 60 }, sources(), moteur, { precedente: prec(PREC), parcelles: [VOISINE] });
  na.equal(q.status, 'partial');
  na.match(q.data.mixite_sociale.texte, /ni écrit\(s\) par l’utilisateur — non appliqué\(s\), aucun bilan calculé dessus ; synthèse précédente sur une autre parcelle ou parcelle non identifiée : mixité non reprise\.$/);
  // Unité foncière : égalité d'ensembles.
  const pu = { ...PREC, unite_fonciere: { appliquee: true, parcelles: [AP0350, VOISINE] } };
  const u1: any = await bilanAvecMixite({ ...BILAN, nombre_logements: 16 }, sources(), moteur, { precedente: prec(pu), parcelles: [VOISINE, AP0350] });
  na.equal(u1.data.programme.logements_lls, 10);
  const u2: any = await bilanAvecMixite({ ...BILAN, nombre_logements: 16 }, sources(), moteur, { precedente: prec(pu), parcelles: [AP0350] });
  na.equal(u2.data.mixite_sociale.texte, `Mixité sociale : ${MIXITE_PRECEDENTE_NON_REPRISE}.`);
  // Aucune synthèse précédente avec mixité : rien n'est dit, sortie d'avant.
  na.deepEqual(await bilanAvecMixite({ ...BILAN }, sources(), moteur, { precedente: prec(null), parcelles: null }), moteur({ ...BILAN }));
  na.deepEqual(await bilanAvecMixite({ ...BILAN }, sources(), moteur, { precedente: prec(ASCAIN.synthese), parcelles: null }), moteur({ ...BILAN }), 'synthèse sans mixité');
});

Deno.test('MS2-P3 — index.ts : parcelle du bilan prise dans le contexte de la conversation, derrière le même interrupteur', () => {
  const src = readFileSync(new URL('../index.ts', import.meta.url), 'utf8');
  na.match(src, /mixiteLls && tu\.name === 'calculer_bilan_financier'[\s\S]{0,700}parcelles: parcellesDuContexte\(ctx\) \}\)/);
});

// ── 2. Réhabilitation dans M13 ──
const MIXITE_SDP = extraireRegles({ pages: [{ page: 18, texte: 'ARTICLE UD 2\nToute opération de plus de 800 m² de surface de plancher affecte au moins 30 % de la surface de plancher à des logements locatifs sociaux.' }], zone: 'UD', document: DOC, lectureMixite: true }).mixite!; // FICTIF
const avecMixite = async <T>(valeur: string | undefined, f: () => Promise<T>): Promise<T> => {
  const avant = process.env.COPILOT_URBA_MIXITE;
  if (valeur === undefined) delete process.env.COPILOT_URBA_MIXITE; else process.env.COPILOT_URBA_MIXITE = valeur;
  try { return await f(); } finally { if (avant === undefined) delete process.env.COPILOT_URBA_MIXITE; else process.env.COPILOT_URBA_MIXITE = avant; }
};

Deno.test('MS2-R1 — réponse « réhabilitation / construction neuve » lue (allumé seulement) ; négation ; les deux : reposée', async () => {
  na.deepEqual(lireProjetBatiMixite('Réhabilitation de 600 m² de SDP'), { type: 'rehabilitation', sdpM2: 600, logements: null });
  na.deepEqual(lireProjetBatiMixite('réhabilitation en 8 logements'), { type: 'rehabilitation', sdpM2: null, logements: 8 });
  na.deepEqual(lireProjetBatiMixite('Transformation du bâtiment existant, 450 m²'), { type: 'rehabilitation', sdpM2: 450, logements: null });
  na.deepEqual(lireProjetBatiMixite('construction neuve'), { type: 'construction_neuve', sdpM2: null, logements: null });
  na.deepEqual(lireProjetBatiMixite('Ce n’est pas une réhabilitation : construction neuve de 40 logements'), { type: 'construction_neuve', sdpM2: null, logements: 40 });
  na.equal(lireProjetBatiMixite('réhabilitation et construction neuve'), null, 'les deux : question reposée');
  na.deepEqual(lireProjetBatiMixite('surélévation de 600 m² de SDP'), lireProjetBati('surélévation de 600 m² de SDP'), 'autres réponses : lecture d’avant');
  na.equal(lireProjetBati('réhabilitation'), null, 'lecture d’avant inchangée');
  // Interrupteur : éteint, « réhabilitation » n'est pas lu (valeurDuChamp et reprise du chat).
  na.deepEqual(await avecMixite(undefined, async () => valeurDuChamp(CHAMP_PROJET_BATI, 'réhabilitation de 600 m²')), lireProjetBati('réhabilitation de 600 m²'));
  na.deepEqual(await avecMixite('actif', async () => valeurDuChamp(CHAMP_PROJET_BATI, 'réhabilitation de 600 m²')), { type: 'rehabilitation', sdpM2: 600, logements: null });
  const reprise = (on: boolean) => repriseDuTour({ message: 'construction neuve', outilsDisponibles: ['mission_carte'], lire: (k) => (k === 'COPILOT_MISSION_CARTE' ? 'actif' : k === 'COPILOT_URBA_MIXITE' && on ? 'actif' : undefined), lireAttente: () => Promise.resolve({ champ: CHAMP_PROJET_BATI }) });
  na.equal(await reprise(false), null);
  na.deepEqual(await reprise(true), { champ: CHAMP_PROJET_BATI, valeur: { type: 'construction_neuve', sdpM2: null, logements: null }, origine: 'chat' });
});

const livre = (donnees: Record<string, unknown>): ResultatModule => ({ blocs: [], artefacts: ['double'], donnees });
const M06_BATI = { sdp_m2: 1190, shab_m2: 1011.5, logements: 16, terrain_bati: true };
const livres = (m03: Record<string, unknown>, m06: Record<string, unknown>) => new Map<CodeModule, ResultatModule>([
  ['M01', livre({ idu: AP0350, code_insee: '64065', lat: null, lng: null, terrain_bati: true, bati: { empriseBatieM2: 320, surfaceParcelleM2: 1487, tauxOccupation: 0.22, source: 'double de test' } })],
  ['M03', livre(m03)], ['M05', livre({ prixNeufM2: 5200, refPrixNeuf: 'double de test', transactionsNeuf: 12 })], ['M06', livre(m06)],
]);
const PRIX_NEUF = { prix: { prixEurM2: 5200, base: 'TTC', provenance: 'etude', ventes: 12, perimetre: '2 km, 24 mois', source: 'double de test' } };
const appelerAucun = (() => Promise.reject(new Error('aucun outil'))) as never;
// Préalable d'avant RÉEL (prealableM13) : sur un terrain bâti non confirmé, il pose la question du projet ; ensuite le prix
// du neuf est pris dans les saisies (CHAMP_PRIX_SAISI, valeur de TEST) : aucun outil appelé.
const preReel = (on: boolean, m03: Record<string, unknown>, m06: Record<string, unknown>, saisies: Record<string, unknown> = {}) =>
  prealablesReels(appelerAucun, { urbaMixite: on }).M13!({ ligne: { code: 'M13' } as never, livres: livres(m03, m06), saisies: { prix_vente_neuf_ht_m2: 5200, ...saisies } });
const confirme = (projet: any) => programmeConfirme(livre(M06_BATI), projet)!.donnees!;
const m13 = (on: boolean) => executeursReels({ appeler: appelerAucun, adresse: null, m13Chiffrage: false, urbaMixite: on }).M13!;
const ctx = (m03: Record<string, unknown>, m06: Record<string, unknown>, prealable?: Record<string, unknown>): ContexteExecution => ({ ligne: { code: 'M13' } as never, montrerPartiel: () => Promise.resolve(), livres: livres(m03, m06), ...(prealable ? { prealable } : {}) });

Deno.test('MS2-R2 — préalable M13 : terrain bâti + cas de la réhabilitation lu → question unique avec « réhabilitation / construction neuve » ; sinon question d’avant', async () => {
  await na.rejects(preReel(true, { mixite: MIXITE_UC2 }, M06_BATI), (e: any) => e instanceof SaisieRequise && e.demande.champ === CHAMP_PROJET_BATI && e.demande.question === QUESTION_PROJET_BATI_MIXITE
    && /Article UC 2, p\. 27/.test(e.demande.explication) && /« réhabilitation » ou « construction neuve »/.test(e.demande.explication));
  // Éteint, ou règle sans cas de réhabilitation, ou règle non trouvée : question d'avant, mot pour mot.
  const avant = await prealableM13({ appeler: appelerAucun })({ ligne: { code: 'M13' } as never, livres: livres({ mixite: MIXITE_UC2 }, M06_BATI), saisies: { prix_vente_neuf_ht_m2: 5200 } }).catch((e) => e.demande);
  na.equal(avant.question, QUESTION_PROJET_BATI);
  for (const [on, m03] of [[false, { mixite: MIXITE_UC2 }], [true, { mixite: MIXITE_SDP }], [true, {}]] as const) {
    const d = await preReel(on, m03, M06_BATI).catch((e) => e.demande);
    na.deepEqual(d, avant, `question d’avant (${on ? 'allumé' : 'éteint'})`);
  }
  // Réhabilitation sans chiffre : précision demandée, même question.
  await na.rejects(preReel(true, { mixite: MIXITE_UC2 }, M06_BATI, { [CHAMP_PROJET_BATI]: 'rehabilitation' }), (e: any) => e.demande.question === QUESTION_PROJET_BATI_MIXITE && /Pour une réhabilitation, indiquez la surface de plancher réhabilitée/.test(e.demande.explication));
  na.equal(programmeConfirme(livre(M06_BATI), { type: 'rehabilitation', sdpM2: null, logements: null }), null, 'réhabilitation sans chiffre : non confirmée');
  // Réhabilitation confirmée (600 m² de SDP) : la mission attend le prix bailleur, nombre exigé par les TRANCHES.
  const rh = confirme({ type: 'rehabilitation', sdpM2: 600, logements: null });
  const tr = logementsRehabilitation(MIXITE_UC2.rehabilitation ? { logements_sociaux: 1, par_tranche_logements: 3, par_tranche_sdp_m2: 200, reference: 'Article UC 2, p. 27', texte: '' } : null as never, rh.logements as number, 600);
  await na.rejects(preReel(true, { mixite: MIXITE_UC2 }, rh), (e: any) => e.demande.champ === CHAMP_PRIX_BAILLEUR && e.demande.question === QUESTION_PRIX_BAILLEUR
    && new RegExp(`Le cas de la réhabilitation lu au règlement \\(Article UC 2, p\\. 27, appliqué sur votre réponse « réhabilitation »\\) exige ${tr.exiges} logement\\(s\\) social\\(aux\\) sur ${rh.logements}`).test(e.demande.explication));
  // Construction neuve : part générale lue (60 %), comme MIXITE-SUITE-1.
  const neuve = confirme({ type: 'construction_neuve', sdpM2: null, logements: null });
  na.equal(neuve.sdp_m2, M06_BATI.sdp_m2, 'construction neuve sans chiffre : plafond (comme démolition-reconstruction)');
  await na.rejects(preReel(true, { mixite: MIXITE_UC2 }, neuve), (e: any) => e.demande.champ === CHAMP_PRIX_BAILLEUR && /La règle de mixité sociale lue au règlement \(Article UC 2, p\. 27 : 60 %/.test(e.demande.explication));
});

Deno.test('MS2-R3 — M13 : « réhabilitation » → tranches (le plus exigeant, [H] dit) ; « construction neuve » → part lue ; éteint identique', async () => {
  const prix = { ...PRIX_NEUF, [CHAMP_PRIX_BAILLEUR]: 2100, prix_bailleur_source: 'prix HT/m² SHAB saisi par l’utilisateur (2 100 € HT/m² SHAB)' };
  const rh = confirme({ type: 'rehabilitation', sdpM2: 600, logements: null });
  const r: any = await m13(true)(ctx({ mixite: MIXITE_UC2 }, rh, prix));
  const tr = logementsRehabilitation({ logements_sociaux: 1, par_tranche_logements: 3, par_tranche_sdp_m2: 200, reference: '', texte: '' }, rh.logements as number, 600);
  na.ok(tr.exiges! > 0);
  na.match(String(r.donnees.mixite_sociale), new RegExp(`cas de la réhabilitation lu au règlement \\(Article UC 2, p\\. 27\\), appliqué sur votre réponse « réhabilitation » : .*\\[H\\] le plus exigeant des deux retenu.* → ${tr.exiges} logement\\(s\\) social\\(aux\\) vendus au bailleur à 2100 € HT/m² SHAB`));
  na.doesNotMatch(String(r.donnees.mixite_sociale), /non appliqué/);
  await na.rejects(m13(true)(ctx({ mixite: MIXITE_UC2 }, rh, PRIX_NEUF)), /exigé\(s\) par le cas de la réhabilitation lu au règlement .* n’est jamais supposé/);
  // Tranche non atteinte (2 logements, 150 m²) : aucun logement social, dit.
  const petit = confirme({ type: 'rehabilitation', sdpM2: 150, logements: null });
  const p: any = await m13(true)(ctx({ mixite: MIXITE_UC2 }, petit, PRIX_NEUF));
  na.match(String(p.donnees.mixite_sociale), /→ aucun logement social \(tranche non atteinte\)/);
  // Construction neuve : part lue (60 %), réhabilitation dite non appliquée par la réponse.
  const neuve = confirme({ type: 'construction_neuve', sdpM2: null, logements: null });
  const n: any = await m13(true)(ctx({ mixite: MIXITE_UC2 }, neuve, prix));
  na.match(String(n.donnees.mixite_sociale), /^Mixité sociale lue au règlement \(Article UC 2, p\. 27\) : 10 logement\(s\) social\(aux\)/);
  na.match(String(n.donnees.mixite_sociale), /cas de la réhabilitation lu \(Article UC 2, p\. 27\) — non appliqué, construction neuve \(réponse de l’utilisateur\)/);
  // Éteint : M13 identique avec ou sans réponse de réhabilitation.
  na.deepEqual(await m13(false)(ctx({ mixite: MIXITE_UC2 }, rh, prix)), await m13(false)(ctx({}, rh, PRIX_NEUF)));
  for (const x of [r, p, n]) na.doesNotMatch(JSON.stringify(x), /conforme/i);
});

Deno.test('MS2-R4 — mission (port en mémoire) : terrain bâti → question avec « réhabilitation » → réponse → prix bailleur → M13 (tranches) et M17 livrés', async () => {
  const T = Date.UTC(2026, 11, 13, 10, 0, 0);
  const sel = basculerModule(selectionDuPack('faisabilite'), 'M17', true).selection as CodeModule[];
  const devis = devisDeSelection(sel, { maintenant: T });
  const v = { missionId: 'mc-fictif-ms2-r4', selection: sel, totalJetons: devis.total_jetons, versionGrille: devis.version_grille, empreinteCatalogue: devis.empreinte_catalogue, adresse: 'FICTIVE' };
  const dvfVide = (() => Promise.resolve({ status: 'error', message: 'aucune étude (double de test)' })) as never;
  const don = (m06: Record<string, unknown>): Record<string, Record<string, unknown>> => ({
    M01: { idu: AP0350, code_insee: '64065', lat: null, lng: null, terrain_bati: true }, M03: { mixite: MIXITE_UC2 }, M04: {}, M05: {}, M06: m06,
  });
  const ex = (m06: Record<string, unknown>) => ({ ...Object.fromEntries(sel.map((code) => [code, () => Promise.resolve(livre(don(m06)[code] ?? {}))])), M13: m13(true) });
  const pre = prealablesReels(dvfVide, { urbaMixite: true });
  const port = new PortFacturationMemoire(5000, () => T);
  const r1 = await executerMission({ devis, validation: v, executeurs: ex(M06_BATI), prealables: pre, port, maintenant: T });
  na.equal(r1.statut, 'en_attente_saisie'); na.equal(r1.saisie!.champ, CHAMP_PROJET_BATI); na.equal(r1.saisie!.question, QUESTION_PROJET_BATI_MIXITE);
  // Réponse « réhabilitation de 600 m² de SDP » (lue par valeurDuChamp allumé), programme confirmé comme dans reprendreReel.
  const projet = await avecMixite('actif', async () => valeurDuChamp(CHAMP_PROJET_BATI, 'Réhabilitation de 600 m² de SDP')) as any;
  const rh = confirme(projet);
  const livres = () => { const l = new Map(Object.entries(port.attente!.reprise.livres as Record<string, ResultatModule>)) as Map<CodeModule, ResultatModule>; l.set('M06', livre(rh)); return l; };
  const saisies = { prix_vente_neuf_ht_m2: 5200 }; // prix du neuf : valeur de TEST (sinon demandé avant)
  const r2 = await reprendreMission({ devis, livres: livres(), executeurs: ex(rh), prealables: pre, port, maintenant: T, saisies });
  na.equal(r2.statut, 'en_attente_saisie'); na.equal(r2.saisie!.champ, CHAMP_PRIX_BAILLEUR);
  na.match(r2.saisie!.explication, /Le cas de la réhabilitation lu au règlement \(Article UC 2, p\. 27, appliqué sur votre réponse « réhabilitation »\)/);
  const r3 = await reprendreMission({ devis, livres: livres(), executeurs: ex(rh), prealables: pre, port, maintenant: T, saisies: { ...saisies, [CHAMP_PRIX_BAILLEUR]: { valeur: 2100, unite: 'm2_shab', lu: '2 100 € HT/m² SHAB' } } });
  na.equal(r3.statut, 'terminee', r3.journal.join('\n'));
  na.equal(port.etat('M13')?.statut, 'livre'); na.equal(port.etat('M17')?.statut, 'livre');
  na.match(String(r3.donneesLivrees!.M13!.mixite_sociale), /appliqué sur votre réponse « réhabilitation » : .*\[H\] le plus exigeant/);
  na.doesNotMatch(JSON.stringify(r3), /\bconforme\b/i);
});

// ── 3. Arrêt des dépendants : NON généralisé (décision d'Albé en attente) — pannes de M13 qui font encore échouer une
// mission avec M17 coché. Premier passage : une panne de M13 retire M17 (cascade du port, test vert MS2-A0). En REPRISE
// après une attente (M13 et M17 « attente_utilisateur », hors cascade), toute panne de M13 sans clé d'arrêt dans les
// saisies fait rejeter la mission entière (« AMONT_NON_LIVRE M17 »). Chaque test `todo` décrit le comportement SOUHAITÉ
// (mission close, M13 remboursé, M17 arrêté et remboursé) : il échoue aujourd'hui sans être rouge.
const T0 = Date.UTC(2026, 11, 13, 10, 0, 0);
const SEL = basculerModule(selectionDuPack('faisabilite'), 'M17', true).selection as CodeModule[];
const DEVIS = devisDeSelection(SEL, { maintenant: T0 });
const V = { missionId: 'mc-fictif-ms2', selection: SEL, totalJetons: DEVIS.total_jetons, versionGrille: DEVIS.version_grille, empreinteCatalogue: DEVIS.empreinte_catalogue, adresse: '1 rue FICTIVE, 64310 Ascain' };
const DONNEES: Record<string, Record<string, unknown>> = {
  M01: { idu: AP0350, code_insee: '64065', lat: null, lng: null }, M03: {}, M04: {}, M05: {}, M06: { sdp_m2: 1190, shab_m2: 1011.5, logements: 16 },
};
/** DVF sans vente de neuf (statut d'erreur) : le préalable de M13 finit par DEMANDER le prix (attente). */
const dvfVide = (() => Promise.resolve({ status: 'error', message: 'aucune étude (double de test)' })) as never;
/** Doubles pour M01…M06 et M17 ; M13 = exécutant RÉEL (urbaMixite éteint) ; préalables RÉELS. */
function executeurs(m06: Record<string, unknown>, m13?: Executeurs['M13']): Executeurs {
  const ex: Executeurs = Object.fromEntries(SEL.map((code) => [code, (_c: ContexteExecution) => Promise.resolve(livre(code === 'M06' ? m06 : DONNEES[code] ?? {}))]));
  ex.M13 = m13 ?? executeursReels({ appeler: appelerAucun, adresse: null, m13Chiffrage: false, urbaMixite: false }).M13!;
  return ex;
}
/** Premier passage jusqu'à l'attente de M13 (M13 et M17 non démarrés), puis reprise avec `saisies`. */
async function repriseApresAttente(o: { m06: Record<string, unknown>; saisies: Record<string, unknown>; remplacerM06?: Record<string, unknown>; appelerReprise?: unknown; m13?: Executeurs['M13']; delaiModuleMs?: number }) {
  const port = new PortFacturationMemoire(5000, () => T0);
  const r1 = await executerMission({ devis: DEVIS, validation: V, executeurs: executeurs(o.m06, o.m13), prealables: prealablesReels(dvfVide), port, maintenant: T0 });
  na.equal(r1.statut, 'en_attente_saisie', r1.journal.join('\n'));
  na.deepEqual(r1.enAttente, ['M13', 'M17']);
  const livres = new Map(Object.entries(port.attente!.reprise.livres as Record<string, ResultatModule>)) as Map<CodeModule, ResultatModule>;
  if (o.remplacerM06) livres.set('M06', livre(o.remplacerM06));
  const r = reprendreMission({ devis: DEVIS, livres, executeurs: executeurs(o.remplacerM06 ?? o.m06, o.m13), prealables: prealablesReels((o.appelerReprise ?? dvfVide) as never), port, maintenant: T0, saisies: o.saisies, ...(o.delaiModuleMs ? { delaiModuleMs: o.delaiModuleMs } : {}) });
  return { port, r };
}
/** Comportement souhaité : la reprise se clôt, M13 en panne remboursée, M17 arrêté (non démarré) et remboursé. */
async function m17Arrete(m: { port: PortFacturationMemoire; r: Promise<any> }, raisonM13: RegExp) {
  const r = await m.r; // aujourd'hui : rejette « AMONT_NON_LIVRE M17 »
  na.equal(r.statut, 'terminee');
  na.equal(m.port.etat('M13')?.statut, 'rembourse'); na.match(String(m.port.etat('M13')?.raison), raisonM13);
  na.ok(['rembourse', 'retire'].includes(String(m.port.etat('M17')?.statut))); na.equal(m.port.etat('M17')?.jetonsDebites, 0);
}
const TODO = { todo: 'arrêt des dépendants non généralisé (décision d’Albé en attente)' };
const BATI = { ...DONNEES.M06, terrain_bati: true };
const BATI_CONFIRME = () => programmeConfirme(livre(BATI), { type: 'demolition_reconstruction' })!.donnees!;

Deno.test('MS2-A0 — constats (verts) : premier passage, la panne de M13 retire M17 ; en reprise, la même panne rejette toute la mission', async () => {
  const port = new PortFacturationMemoire(5000, () => T0);
  const r = await executerMission({ devis: DEVIS, validation: V, executeurs: executeurs({ sdp_m2: null }), port, maintenant: T0 });
  na.equal(r.statut, 'terminee'); na.equal(port.etat('M13')?.statut, 'rembourse'); na.equal(port.etat('M17')?.statut, 'retire');
  const m = await repriseApresAttente({ m06: { sdp_m2: null }, saisies: { prix_vente_neuf_ht_m2: 5200 } });
  await na.rejects(m.r, /AMONT_NON_LIVRE M17/);
  na.equal(m.port.etat('M13')?.statut, 'rembourse', 'M13 lui-même est remboursé'); na.equal(m.port.etat('M17')?.statut, 'attente_utilisateur');
});
test('MS2-A1 — reprise après le prix du neuf : M13 « programme absent » (M06 livré sans SDP) → M17 devrait être arrêté', TODO, async () => {
  await m17Arrete(await repriseApresAttente({ m06: { sdp_m2: null }, saisies: { prix_vente_neuf_ht_m2: 5200 } }), /programme absent/);
});
test('MS2-A2 — reprise après le projet du terrain bâti : préalable M13, outil DVF en exception (réseau) → M17 devrait être arrêté', TODO, async () => {
  await m17Arrete(await repriseApresAttente({ m06: BATI, remplacerM06: BATI_CONFIRME(), saisies: {}, appelerReprise: () => Promise.reject(new Error('réseau coupé (double de test)')) }), /réseau coupé/);
});
test('MS2-A3 — reprise après le projet du terrain bâti : préalable M13 hors délai → M17 devrait être arrêté', TODO, async () => {
  await m17Arrete(await repriseApresAttente({ m06: BATI, remplacerM06: BATI_CONFIRME(), saisies: {}, appelerReprise: () => new Promise(() => {}), delaiModuleMs: 50 }), /délai dépassé/);
});
test('MS2-A4 — reprise après le prix du neuf : exécutant M13 hors délai → M17 devrait être arrêté', TODO, async () => {
  const reel = executeursReels({ appeler: appelerAucun, adresse: null, m13Chiffrage: false, urbaMixite: false }).M13!;
  let lent = false;
  const m13: Executeurs['M13'] = (c) => (lent ? new Promise(() => {}) : reel(c));
  const m = await repriseApresAttente({ m06: DONNEES.M06, saisies: { prix_vente_neuf_ht_m2: 5200 }, m13, delaiModuleMs: 50 });
  lent = true;
  await m17Arrete(m, /délai dépassé/);
});
