// supabase/functions/copilot-chat/agent/arret-dependants-1.test.ts
// ARRET-DEPENDANTS-1 (14/12/2026) — interrupteur COPILOT_MISSION_ARRET_DEPENDANTS (ÉTEINT par défaut).
// En REPRISE d'une mission après une attente de l'utilisateur, la panne d'un module (exécutant ou préalable : exception,
// délai, panne métier) arrête et rembourse ses dépendants restés « attente_utilisateur » (hors de la cascade du port et
// de mission_module_terminer), au lieu de faire rejeter toute la mission (« AMONT_NON_LIVRE »).
// Cas MS2-A1…A4 repris de MIXITE-SUITE-2 (branche mixite-suite-2 fbdeee15), adaptés sans le code mixité : allumés, ils
// sont verts ; éteints, ils restent `todo` (même échec qu'avant). Données FICTIVES, aucun réseau, aucune base réelle.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- lecture libre des sorties dans les assertions */
// deno-lint-ignore-file no-explicit-any
import * as na from 'node:assert/strict';
import { test } from 'node:test';
import { executeursReels, prealablesReels } from './mission-carte-reels.ts';
import { CHAMP_HAUTEUR_SAISIE, programmeConfirme } from './mission-carte-saisie.ts';
import type { CodeModule } from '../../_shared/billing/catalogue.ts';
import {
  INTERRUPTEUR_ARRET_DEPENDANTS, PanneModule, PortFacturationMemoire, SaisieRequise, arretDependantsActif, executerMission, reprendreMission,
  type ContexteExecution, type Executeurs, type Prealable, type ResultatModule,
} from '../../_shared/mission-carte/execution.ts';
import { basculerModule, devisDeSelection, selectionDuPack } from '../../_shared/mission-carte/configurateur.ts';
import { blocsDuRapport } from '../../_shared/mission-carte/recapitulatif.ts';
import { PortFacturationSupabase } from '../../_shared/mission-carte/port-supabase.ts';
import { BaseFictive } from '../../_shared/mission-carte/__outils__/baseFictive.ts';

const T0 = Date.UTC(2026, 11, 14, 10, 0, 0);
const AP0350 = '64065000AP0350';
const SEL = basculerModule(selectionDuPack('faisabilite'), 'M17', true).selection as CodeModule[];
const DEVIS = devisDeSelection(SEL, { maintenant: T0 });
const V = { missionId: 'mc-fictif-ad1', selection: SEL, totalJetons: DEVIS.total_jetons, versionGrille: DEVIS.version_grille, empreinteCatalogue: DEVIS.empreinte_catalogue, adresse: '1 rue FICTIVE, 64310 Ascain' };
const livre = (donnees: Record<string, unknown>): ResultatModule => ({ blocs: [], artefacts: ['double'], donnees });
const appelerAucun = (() => Promise.reject(new Error('aucun outil'))) as never;
const DONNEES: Record<string, Record<string, unknown>> = {
  M01: { idu: AP0350, code_insee: '64065', lat: null, lng: null }, M03: {}, M04: {}, M05: {}, M06: { sdp_m2: 1190, shab_m2: 1011.5, logements: 16 },
};
/** DVF sans vente de neuf (statut d'erreur) : le préalable de M13 finit par DEMANDER le prix (attente). */
const dvfVide = (() => Promise.resolve({ status: 'error', message: 'aucune étude (double de test)' })) as never;
const m13Reel = () => executeursReels({ appeler: appelerAucun, adresse: null, m13Chiffrage: false, urbaMixite: false }).M13!;
function executeurs(m06: Record<string, unknown>, m13?: Executeurs['M13'], m01?: Record<string, unknown>): Executeurs {
  const ex: Executeurs = Object.fromEntries(SEL.map((code) => [code, (_c: ContexteExecution) => Promise.resolve(livre(code === 'M06' ? m06 : code === 'M01' && m01 ? m01 : DONNEES[code] ?? {}))]));
  ex.M13 = m13 ?? m13Reel();
  return ex;
}
type Reprise = { m06: Record<string, unknown>; saisies: Record<string, unknown>; remplacerM06?: Record<string, unknown>; appelerReprise?: unknown; m13?: Executeurs['M13']; m01?: Record<string, unknown>; delaiModuleMs?: number; arret?: boolean };
/** Premier passage jusqu'à l'attente de M13 (M13 et M17 non démarrés), puis reprise avec `saisies`. */
async function repriseApresAttente(o: Reprise) {
  const port = new PortFacturationMemoire(5000, () => T0);
  const r1 = await executerMission({ devis: DEVIS, validation: V, executeurs: executeurs(o.m06, o.m13, o.m01), prealables: prealablesReels(dvfVide), port, maintenant: T0, ...(o.arret !== undefined ? { arretDependants: o.arret } : {}) });
  na.equal(r1.statut, 'en_attente_saisie', r1.journal.join('\n'));
  na.deepEqual(r1.enAttente, ['M13', 'M17']);
  const livres = new Map(Object.entries(port.attente!.reprise.livres as Record<string, ResultatModule>)) as Map<CodeModule, ResultatModule>;
  if (o.remplacerM06) livres.set('M06', livre(o.remplacerM06));
  const r = reprendreMission({
    devis: DEVIS, livres, executeurs: executeurs(o.remplacerM06 ?? o.m06, o.m13, o.m01), prealables: prealablesReels((o.appelerReprise ?? dvfVide) as never),
    port, maintenant: T0, saisies: o.saisies, ...(o.delaiModuleMs ? { delaiModuleMs: o.delaiModuleMs } : {}), ...(o.arret !== undefined ? { arretDependants: o.arret } : {}),
  });
  return { port, r };
}
/** Opérations « rembourser » par module (un module n'est jamais remboursé deux fois). */
const remboursements = (port: PortFacturationMemoire, code: CodeModule) => port.operations.filter((x) => x.op === 'rembourser' && x.code === code).length;
/** Comportement souhaité : la reprise se clôt, M13 en panne remboursé, M17 arrêté (non démarré) et remboursé, une seule fois. */
async function m17Arrete(m: { port: PortFacturationMemoire; r: Promise<any> }, raisonM13: RegExp) {
  const r = await m.r; // éteint : rejette « AMONT_NON_LIVRE M17 »
  na.equal(r.statut, 'terminee');
  na.equal(m.port.etat('M13')?.statut, 'rembourse'); na.match(String(m.port.etat('M13')?.raison), raisonM13);
  na.equal(m.port.etat('M17')?.statut, 'rembourse'); na.equal(m.port.etat('M17')?.jetonsDebites, 0);
  na.match(String(m.port.etat('M17')?.raison), /^Dépend de M13, arrêté : non démarré — Aucun résultat visible : remboursé\./);
  na.equal(remboursements(m.port, 'M13'), 1); na.equal(remboursements(m.port, 'M17'), 1);
  na.ok(!m.port.operations.some((x) => x.op === 'demarrer' && x.code === 'M17'), 'M17 jamais démarré');
  na.ok(!m.port.operations.some((x) => x.op === 'debiter' && (x.code === 'M13' || x.code === 'M17')), 'aucun débit pour M13 ni M17');
  na.deepEqual(r.arretes, [{ code: 'M17', amont: 'M13', origine: 'M13', jetonsRembourses: m.port.etat('M17')!.prixJetons, jetonsDebites: 0 }]);
  na.match(r.journal.join('\n'), /M17 : arrêté \(dépend de M13\), aucun débit, remboursé/);
  // Solde : réservation rendue sauf les modules livrés (aucun débit de plus que les livrés).
  const livresDebites = r.bilan.lignes.filter((l: any) => l.statut === 'livre').reduce((s: number, l: any) => s + l.jetonsDebites, 0);
  na.equal(r.bilan.totalDebite, livresDebites); na.equal(m.port.soldeRestant, 5000 - livresDebites);
  return r;
}
const TODO = { todo: 'interrupteur COPILOT_MISSION_ARRET_DEPENDANTS éteint : comportement d’avant (AMONT_NON_LIVRE M17)' };
const BATI = { ...DONNEES.M06, terrain_bati: true };
const BATI_CONFIRME = () => programmeConfirme(livre(BATI), { type: 'demolition_reconstruction' })!.donnees!;

/** Les 4 cas de MIXITE-SUITE-2 (MS2-A1…A4). */
const CAS: { id: string; nom: string; o: () => Omit<Reprise, 'arret'>; raison: RegExp; lent?: boolean }[] = [
  { id: 'A1', nom: 'reprise après le prix du neuf : M13 « programme absent » (M06 livré sans SDP)', o: () => ({ m06: { sdp_m2: null }, saisies: { prix_vente_neuf_ht_m2: 5200 } }), raison: /programme absent/ },
  { id: 'A2', nom: 'reprise après le projet du terrain bâti : préalable M13, outil DVF en exception (réseau)', o: () => ({ m06: BATI, remplacerM06: BATI_CONFIRME(), saisies: {}, appelerReprise: () => Promise.reject(new Error('réseau coupé (double de test)')) }), raison: /réseau coupé/ },
  { id: 'A3', nom: 'reprise après le projet du terrain bâti : préalable M13 hors délai', o: () => ({ m06: BATI, remplacerM06: BATI_CONFIRME(), saisies: {}, appelerReprise: () => new Promise(() => {}), delaiModuleMs: 50 }), raison: /délai dépassé/ },
  { id: 'A4', nom: 'reprise après le prix du neuf : exécutant M13 hors délai', o: () => ({ m06: DONNEES.M06, saisies: { prix_vente_neuf_ht_m2: 5200 }, delaiModuleMs: 50 }), raison: /délai dépassé/, lent: true },
];
/** A4 : exécutant réel au premier passage (jamais atteint : attente), qui ne répond plus à la reprise. */
function avecLent(c: (typeof CAS)[number], arret?: boolean) {
  const o = c.o();
  if (!c.lent) return repriseApresAttente({ ...o, ...(arret !== undefined ? { arret } : {}) });
  const reel = m13Reel();
  let lent = false;
  const m13: Executeurs['M13'] = (x) => (lent ? new Promise(() => {}) : reel(x));
  return repriseApresAttente({ ...o, m13, ...(arret !== undefined ? { arret } : {}) }).then((m) => { lent = true; return m; });
}

// ── Interrupteur ──
Deno.test('AD1-0 — interrupteur : seule la valeur exacte « actif » allume ; absent (environnement de test) : éteint', () => {
  na.equal(INTERRUPTEUR_ARRET_DEPENDANTS, 'COPILOT_MISSION_ARRET_DEPENDANTS');
  na.equal(arretDependantsActif((k) => (k === 'COPILOT_MISSION_ARRET_DEPENDANTS' ? 'actif' : undefined)), true);
  for (const v of [undefined, '', 'Actif', 'true', '1', 'actif ']) na.equal(arretDependantsActif(() => v), false, String(v));
  // Défaut : l'environnement (Deno.env) ; vérifié seulement quand la variable n'est pas posée pour ce lancement.
  if (!(INTERRUPTEUR_ARRET_DEPENDANTS in process.env)) na.equal(arretDependantsActif(), false, 'environnement sans la variable');
  else na.equal(arretDependantsActif(), process.env[INTERRUPTEUR_ARRET_DEPENDANTS] === 'actif');
});

// ── Éteint : comportement d'avant, à l'identique (constat MS2-A0) ──
Deno.test('AD1-E0 — éteint (défaut et false explicite) : premier passage, la panne de M13 retire M17 ; en reprise, la même panne rejette toute la mission', async () => {
  for (const arret of (INTERRUPTEUR_ARRET_DEPENDANTS in process.env ? [false] : [undefined, false]) as (boolean | undefined)[]) {
    const port = new PortFacturationMemoire(5000, () => T0);
    const r = await executerMission({ devis: DEVIS, validation: V, executeurs: executeurs({ sdp_m2: null }), port, maintenant: T0, ...(arret !== undefined ? { arretDependants: arret } : {}) });
    na.equal(r.statut, 'terminee'); na.equal(port.etat('M13')?.statut, 'rembourse'); na.equal(port.etat('M17')?.statut, 'retire');
    na.equal('arretes' in r, false, 'aucun champ nouveau éteint');
    const m = await repriseApresAttente({ m06: { sdp_m2: null }, saisies: { prix_vente_neuf_ht_m2: 5200 }, ...(arret !== undefined ? { arret } : {}) });
    await na.rejects(m.r, /AMONT_NON_LIVRE M17/);
    na.equal(m.port.etat('M13')?.statut, 'rembourse'); na.equal(m.port.etat('M17')?.statut, 'attente_utilisateur');
  }
});

// ── Les 4 cas : allumés verts, éteints `todo` ──
for (const c of CAS) {
  Deno.test(`AD1-${c.id} — allumé : ${c.nom} → M17 arrêté et remboursé, mission close`, async () => {
    await m17Arrete(await avecLent(c, true), c.raison);
  });
  test(`AD1-${c.id} (éteint, todo) — ${c.nom} → M17 devrait être arrêté`, TODO, async () => {
    await m17Arrete(await avecLent(c), c.raison);
  });
}

// ── Premier passage allumé : rien ne change (la cascade du port retire déjà M17) ──
Deno.test('AD1-P — allumé, premier passage : panne de M13 → M17 retiré par la cascade du port, comme éteint (pas d’arrêt en double)', async () => {
  const sortie = async (arret: boolean) => {
    const port = new PortFacturationMemoire(5000, () => T0);
    const r = await executerMission({ devis: DEVIS, validation: V, executeurs: executeurs({ sdp_m2: null }), port, maintenant: T0, arretDependants: arret });
    return { r, ops: port.operations, solde: port.soldeRestant };
  };
  const [eteint, allume] = [await sortie(false), await sortie(true)];
  na.deepEqual(allume, eteint);
});

// ── Cas lus dans le code (panne de M13 en reprise après le prix du neuf), mêmes messages que mission-carte-reels.ts ──
const PANNES_M13: [string, () => Promise<ResultatModule>, RegExp][] = [
  ['aucune vente neuve', () => Promise.reject(new PanneModule('aucune vente d’appartement NEUF dans l’étude de marché DVF : le prix de vente n’est pas estimé depuis l’ancien, le bilan n’est pas calculé')), /aucune vente d’appartement NEUF/],
  ['bilan incomplet', () => Promise.reject(new PanneModule('bilan incomplet : surface de plancher')), /bilan incomplet/],
  ['charge foncière non calculable', () => Promise.reject(new PanneModule('charge foncière non calculable : bilan incomplet')), /charge foncière non calculable/],
  ['chiffre d’affaires nul', () => Promise.reject(new PanneModule('chiffre d’affaires nul')), /chiffre d’affaires nul/],
  ['livrable sans artefact vérifié', () => Promise.resolve({ blocs: [], artefacts: [] }), /livrable sans artefact vérifié/],
  ['exception du moteur', () => Promise.reject(new TypeError('x is not a function (double de test)')), /x is not a function/],
];
for (const [nom, panne, raison] of PANNES_M13) {
  Deno.test(`AD1-C — allumé, reprise après le prix du neuf, M13 en panne (${nom}) → M17 arrêté et remboursé`, async () => {
    let reprise = false;
    const reel = m13Reel();
    const m13: Executeurs['M13'] = (x) => (reprise ? panne() : reel(x));
    const m = await repriseApresAttente({ m06: DONNEES.M06, saisies: { prix_vente_neuf_ht_m2: 5200 }, m13, arret: true }).then((x) => { reprise = true; return x; });
    await m17Arrete(m, raison);
  });
}
Deno.test('AD1-C — allumé, reprise après le projet du terrain bâti, préalable M13 « parcelle non identifiée » (M01 sans IDU) → M17 arrêté et remboursé', async () => {
  const m01 = { idu: null, code_insee: '64065' };
  await m17Arrete(await repriseApresAttente({ m06: BATI, remplacerM06: BATI_CONFIRME(), saisies: {}, m01, arret: true }), /parcelle non identifiée/);
});
Deno.test('AD1-C — éteint, même cas « parcelle non identifiée » : rejet AMONT_NON_LIVRE M17 (comportement d’avant)', async () => {
  const m = await repriseApresAttente({ m06: BATI, remplacerM06: BATI_CONFIRME(), saisies: {}, m01: { idu: null }, arret: false });
  await na.rejects(m.r, /AMONT_NON_LIVRE M17/);
});

// ── Panne de M06 en reprise (après la hauteur saisie) : M13 et M17 en attente → arrêtés en chaîne et remboursés ──
const DEMANDE_HAUTEUR = { code: 'M06' as const, champ: CHAMP_HAUTEUR_SAISIE, question: 'Quelle hauteur (ou combien de niveaux) ?', explication: 'double de test' };
async function m06EnPanneApresHauteur(arret?: boolean) {
  const prealables = (): Partial<Record<CodeModule, Prealable>> => ({
    ...prealablesReels(dvfVide),
    M06: (c) => (CHAMP_HAUTEUR_SAISIE in c.saisies ? Promise.resolve(undefined) : Promise.reject(new SaisieRequise(DEMANDE_HAUTEUR))),
  });
  const ex = executeurs(DONNEES.M06);
  let reprise = false;
  ex.M06 = () => (reprise ? Promise.reject(new PanneModule('emprise non lue (double de test)')) : Promise.resolve(livre(DONNEES.M06)));
  const port = new PortFacturationMemoire(5000, () => T0);
  const opt = arret !== undefined ? { arretDependants: arret } : {};
  const r1 = await executerMission({ devis: DEVIS, validation: V, executeurs: ex, prealables: prealables(), port, maintenant: T0, ...opt });
  na.equal(r1.statut, 'en_attente_saisie'); na.deepEqual(r1.enAttente, ['M06', 'M13', 'M17']);
  reprise = true;
  const livres = new Map(Object.entries(port.attente!.reprise.livres as Record<string, ResultatModule>)) as Map<CodeModule, ResultatModule>;
  const r = reprendreMission({ devis: DEVIS, livres, executeurs: ex, prealables: prealables(), port, maintenant: T0, saisies: { [CHAMP_HAUTEUR_SAISIE]: { lu: 'R+3' } }, ...opt });
  return { port, r };
}
Deno.test('AD1-M06 — allumé : panne de M06 en reprise → M13 puis M17 arrêtés en chaîne, remboursés une fois, texte rendu', async () => {
  const { port, r: rp } = await m06EnPanneApresHauteur(true);
  const r = await rp;
  na.equal(r.statut, 'terminee');
  na.equal(port.etat('M06')?.statut, 'rembourse'); na.match(String(port.etat('M06')?.raison), /emprise non lue/);
  for (const c of ['M13', 'M17'] as const) {
    na.equal(port.etat(c)?.statut, 'rembourse', c); na.equal(port.etat(c)?.jetonsDebites, 0); na.equal(port.etat(c)?.jetonsRembourses, port.etat(c)?.prixJetons);
    na.equal(remboursements(port, c), 1, `${c} remboursé une seule fois`);
  }
  na.ok(port.etat('M13')!.prixJetons > 0, 'M13 a un prix : remboursement réel');
  na.deepEqual(r.arretes!.map((a) => [a.code, a.amont, a.origine]), [['M13', 'M06', 'M06'], ['M17', 'M13', 'M06']]);
  const livresDebites = r.bilan!.lignes.filter((l) => l.statut === 'livre').reduce((s, l) => s + l.jetonsDebites, 0);
  na.equal(r.bilan!.totalDebite, livresDebites); na.equal(port.soldeRestant, 5000 - livresDebites);
  // Clôture répétée : aucun remboursement de plus.
  const avant = port.operations.length; await port.cloturer(); na.equal(port.operations.length, avant);
  // Texte rendu : quel module a échoué, quels dépendants sont arrêtés et remboursés.
  const md = blocsDuRapport(DEVIS, r, { fictif: false, missionId: 'mc-ad1' }).map((b: any) => b.markdown ?? '').join('\n');
  na.match(md, /\*\*Modules arrêtés après une panne \(non démarrés, rien n’a été produit\)\*\*/);
  na.match(md, /- « Programme et faisabilité » n’a pas été livré \(Panne : emprise non lue \(double de test\)\) : les modules qui en dépendent sont arrêtés sans démarrer — « Bilan promoteur » \(\d+ jetons \([\d,]+ € HT\) remboursés\), « Dossier banque » \((\d+ jetons \([\d,]+ € HT\) remboursés|aucun débit)\)\./);
  na.doesNotMatch(md, /\bconforme\b/i);
});
test('AD1-M06 (éteint, todo) — panne de M06 en reprise → M13 devrait être arrêté', TODO, async () => {
  const { r } = await m06EnPanneApresHauteur();
  na.equal((await r).statut, 'terminee');
});
Deno.test('AD1-M06 — éteint : panne de M06 en reprise → M13 redemande le prix du neuf pour un programme absent (comportement d’avant, constat)', async () => {
  const { port, r: rp } = await m06EnPanneApresHauteur(false);
  const r = await rp;
  // Sans DVF : le préalable de M13 (exécuté avant demarrer) remet la mission en attente du prix — programme M06 remboursé.
  // Avec un prix connu, demarrer(M13) rejetterait « AMONT_NON_LIVRE M13 » (même mécanisme que M17 ci-dessus).
  na.equal(r.statut, 'en_attente_saisie'); na.equal(r.saisie?.champ, 'prix_vente_neuf_ht_m2'); na.deepEqual(r.enAttente, ['M13', 'M17']);
  na.equal(port.etat('M06')?.statut, 'rembourse'); na.equal(port.etat('M13')?.statut, 'attente_utilisateur');
});
Deno.test('AD1-M06 — éteint, prix déjà donné : panne de M06 en reprise → AMONT_NON_LIVRE M13 ; allumé : M13 et M17 arrêtés', async () => {
  for (const arret of [false, true]) {
    const prealables = (): Partial<Record<CodeModule, Prealable>> => ({
      ...prealablesReels(dvfVide),
      M06: (c) => (CHAMP_HAUTEUR_SAISIE in c.saisies ? Promise.resolve(undefined) : Promise.reject(new SaisieRequise(DEMANDE_HAUTEUR))),
    });
    const ex = executeurs(DONNEES.M06);
    let reprise = false;
    ex.M06 = () => (reprise ? Promise.reject(new PanneModule('emprise non lue (double de test)')) : Promise.resolve(livre(DONNEES.M06)));
    const port = new PortFacturationMemoire(5000, () => T0);
    await executerMission({ devis: DEVIS, validation: V, executeurs: ex, prealables: prealables(), port, maintenant: T0, arretDependants: arret });
    reprise = true;
    const livres = new Map(Object.entries(port.attente!.reprise.livres as Record<string, ResultatModule>)) as Map<CodeModule, ResultatModule>;
    const r = reprendreMission({ devis: DEVIS, livres, executeurs: ex, prealables: prealables(), port, maintenant: T0, saisies: { [CHAMP_HAUTEUR_SAISIE]: { lu: 'R+3' }, prix_vente_neuf_ht_m2: 5200 }, arretDependants: arret });
    if (!arret) await na.rejects(r, /AMONT_NON_LIVRE M13/);
    else { na.equal((await r).statut, 'terminee'); na.equal(port.etat('M13')?.statut, 'rembourse'); na.equal(port.etat('M17')?.statut, 'rembourse'); }
  }
});

Deno.test('AD1-T — texte : un seul dépendant (A1) ; sans arrêt (éteint), aucun paragraphe nouveau', async () => {
  const r = await m17Arrete(await avecLent(CAS[0], true), /programme absent/);
  const md = blocsDuRapport(DEVIS, r, { fictif: false, missionId: 'mc-ad1' }).map((b: any) => b.markdown ?? '').join('\n');
  na.match(md, /- « Bilan promoteur » n’a pas été livré \(Panne : programme absent\) : le module qui en dépend est arrêté sans démarrer — « Dossier banque »/);
  const { arretes: _a, ...sans } = r;
  const md0 = blocsDuRapport(DEVIS, sans, { fictif: false, missionId: 'mc-ad1' }).map((b: any) => b.markdown ?? '').join('\n');
  na.doesNotMatch(md0, /Modules arrêtés après une panne/);
  na.equal(md0, md.replace(/\n\n\*\*Modules arrêtés après une panne[^]*?\n(?=\n|$)/, '\n').replace(/\n\n\*\*Modules arrêtés après une panne[^\n]*\n[^\n]*/, ''));
});

// ── Chemin réel : port Supabase (mission_module_terminer, fonction SQL APPLIQUÉE ; mission_module_attendre appliquée en MEP 18) ──
const U = '00000000-0000-4000-8000-00000000ad01';
class BaseAvecAttente extends BaseFictive {
  override rpc(fn: string, a: Record<string, unknown> = {}) {
    if (fn === 'mission_module_attendre') {
      this.appels.push(`rpc:${fn}`);
      const r = this.modules.find((x) => x.id === a.p_module_id)!;
      if (String(r.statut) === 'attente_utilisateur') return Promise.resolve({ data: r, error: null });
      if (!['devis', 'en_attente'].includes(String(r.statut))) return Promise.resolve({ data: null, error: { message: 'MODULE_DEJA_DEMARRE' } });
      Object.assign(r, { statut: 'attente_utilisateur', raison: a.p_question });
      return Promise.resolve({ data: r, error: null });
    }
    if (fn === 'mission_module_demarrer') {
      // MC-0 : mission_module_demarrer accepte aussi attente_utilisateur (la base fictive ne le sait pas).
      const r = this.modules.find((x) => x.id === a.p_module_id);
      if (r && String(r.statut) === 'attente_utilisateur') { r.statut = 'en_attente'; }
    }
    return super.rpc(fn, a);
  }
}
async function repriseSupabase(arret?: boolean) {
  const db = new BaseAvecAttente({ soldes: { [U]: 5000 }, maintenant: () => T0 });
  const opt = arret !== undefined ? { arretDependants: arret } : {};
  const port = new PortFacturationSupabase(db as never, { userId: U, cleMission: V.missionId, objectif: 'test', adresse: V.adresse, horloge: () => T0 });
  const r1 = await executerMission({ devis: DEVIS, validation: V, executeurs: executeurs({ sdp_m2: null }), prealables: prealablesReels(dvfVide), port, maintenant: T0, ...opt });
  na.equal(r1.statut, 'en_attente_saisie', r1.journal.join('\n'));
  na.equal(port.attenteModules, 'posee');
  const st = (c: string) => db.modules.find((m) => m.module_code === c)!;
  na.equal(String(st('M17').statut), 'attente_utilisateur');
  const rt = await PortFacturationSupabase.rattacher(db as never, { userId: U, horloge: () => T0 });
  na.ok(rt);
  const livres = new Map(Object.entries((rt!.reprise.livres ?? {}) as Record<string, ResultatModule>)) as Map<CodeModule, ResultatModule>;
  const r = reprendreMission({ devis: DEVIS, livres, executeurs: executeurs({ sdp_m2: null }), prealables: prealablesReels(dvfVide), port: rt!.port, maintenant: T0, saisies: { prix_vente_neuf_ht_m2: 5200 }, ...opt });
  return { db, st, r, solde: () => db.comptes.get(U) };
}
Deno.test('AD1-S — allumé, port Supabase : M13 en panne en reprise → M17 arrêté par mission_module_terminer(annule), remboursé une fois, mission close', async () => {
  const { db, st, r: rp, solde } = await repriseSupabase(true);
  const r = await rp;
  na.equal(r.statut, 'terminee');
  na.equal(String(st('M13').statut), 'rembourse'); na.equal(String(st('M17').statut), 'rembourse');
  na.equal(Number(st('M17').jetons_debites), 0); na.equal(Number(st('M17').jetons_rembourses), Number(st('M17').prix_jetons));
  na.match(String(st('M17').raison), /^Dépend de M13, arrêté : non démarré — Aucun résultat visible : remboursé\./);
  const terminerM17 = db.appels.filter((x) => x === 'rpc:mission_module_terminer').length;
  na.ok(terminerM17 >= 2);
  na.equal(String(db.missions[0].statut), 'terminee');
  const consommes = Number(db.missions[0].jetons_consommes);
  const livresDebites = db.modules.filter((m) => m.statut === 'livre').reduce((s, m) => s + Number(m.jetons_debites), 0);
  na.equal(consommes, livresDebites); na.equal(solde(), 5000 - livresDebites);
  na.deepEqual(r.arretes!.map((a) => a.code), ['M17']);
});
Deno.test('AD1-S — éteint, port Supabase : même reprise → AMONT_NON_LIVRE M17 (comportement d’avant)', async () => {
  const { r } = await repriseSupabase(false);
  await na.rejects(r, /AMONT_NON_LIVRE M17/);
});
