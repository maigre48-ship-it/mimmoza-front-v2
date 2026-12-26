// FACTURE-SOURCE-1 — module livré DÉGRADÉ par la panne d'une source externe : couverture mesurée (critères mesurés /
// attendus de M04), remboursement sous 50 % avec source injoignable, mention « couverture partielle » au-dessus, relance
// gratuite sous 7 jours, aval (M17) averti, cohérence du récapitulatif et des totaux. Interrupteur éteint : sortie d'avant.
// Fixtures : sorties M04 du 26/12 (panne Géorisques) et du 18/12 (normal), reconstruites depuis le texte des fiches.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test supabase/functions/copilot-chat/agent/facture-source-1.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import type { CodeModule } from '../../_shared/billing/catalogue.ts';
import { devisDeSelection, type ValidationMission } from '../../_shared/mission-carte/configurateur.ts';
import { PortFacturationMemoire, RelancesMemoire, executerMission, type BilanCloture, type Executeurs, type RapportExecution, type ResultatModule } from '../../_shared/mission-carte/execution.ts';
import { executeursFictifs } from '../../_shared/mission-carte/simulation.ts';
import { blocsDuRapport } from '../../_shared/mission-carte/recapitulatif.ts';
import {
  INTERRUPTEUR_RELANCE_COUVERTURE, INTERRUPTEUR_REMBOURSEMENT_COUVERTURE, SEUIL_COUVERTURE, couvertureGeorisques, dateHeureParis,
  evaluerCouverture, noteCouvertures, relanceCouvertureActive, remboursementCouvertureActif,
} from '../../_shared/mission-carte/couverture.ts';
import { contenuRisquesDossier } from './mission-carte-documents.ts';
import { executeursReels, type AppelerOutil, type SortieOutilChat } from './mission-carte-reels.ts';
import { IDU_ASCAIN, T_NORMAL, T_PANNE, sortieM04Complete, sortieM04Normale1812, sortieM04Panne2612 } from './__fixtures__/facture-source-1/m04-ascain.ts';

const JOUR = 86_400_000;
const m01: ResultatModule = {
  blocs: [{ type: 'texte', markdown: `Parcelle \`${IDU_ASCAIN}\` (FICTIF).`, resume: 'Parcelle.' }], artefacts: [`parcelle:${IDU_ASCAIN}`],
  donnees: { idu: IDU_ASCAIN, lat: 43.35, lng: -1.62, code_insee: '64065', contenance_m2: 1200, commune: 'Ascain', adresse: '1 rue FICTIVE, 64310 Ascain' },
};
const appelerAvec = (sortie: () => SortieOutilChat): AppelerOutil => (nom) => Promise.resolve(nom === 'get_risks_georisques' ? sortie() : { status: 'error', message: `outil inattendu ${nom}` });
const m04Reel = (sortie: () => SortieOutilChat, on: boolean) => executeursReels({ appeler: appelerAvec(sortie), adresse: null, lire: () => undefined, remboursementCouverture: on }).M04!;

const validation = (d: ReturnType<typeof devisDeSelection>, sel: CodeModule[]): ValidationMission =>
  ({ missionId: 'mc-fs1', selection: sel, totalJetons: d.total_jetons, versionGrille: d.version_grille, empreinteCatalogue: d.empreinte_catalogue });

async function mission(o: { sortie: () => SortieOutilChat; t: number; on: boolean; relances?: boolean; registre?: RelancesMemoire; sel?: CodeModule[]; executeurs?: Executeurs }) {
  const sel = o.sel ?? ['M01', 'M04'];
  const d = devisDeSelection(sel, { maintenant: o.t });
  const port = new PortFacturationMemoire(5000, () => o.t, o.registre);
  const executeurs: Executeurs = { ...(o.executeurs ?? {}), M01: () => Promise.resolve(m01), M04: m04Reel(o.sortie, o.on) };
  const r = await executerMission({
    devis: d, validation: validation(d, sel), executeurs, port, maintenant: o.t, horloge: () => o.t,
    remboursementCouverture: o.on, relancesCouverture: o.relances ?? o.on, arretDependants: false, sansAmont: null, ordreSubstituables: false,
  });
  return { d, port, r, recap: blocsDuRapport(d, r, { fictif: false, missionId: 'mc-fs1' }) };
}
const texteRecap = (b: ReturnType<typeof blocsDuRapport>) => b.map((x) => ('markdown' in x ? String(x.markdown) : '')).join('\n');
const prix = (d: ReturnType<typeof devisDeSelection>, c: CodeModule) => d.lignes.find((l) => l.code === c)!.prix_jetons;

/** Invariants du récapitulatif et des totaux (miroir des contraintes de agent_mission_modules / agent_mission_regler). */
function coherent(b: BilanCloture, d: ReturnType<typeof devisDeSelection>) {
  assert.equal(b.totalDebite, b.lignes.reduce((s, l) => s + l.jetonsDebites, 0), 'total débité = somme des lignes');
  assert.equal(b.reserve, d.total_jetons);
  assert.equal(b.rendu, b.reserve - b.totalDebite, 'rendu = réservé − débité');
  for (const l of b.lignes) {
    assert.ok(l.jetonsDebites === 0 || l.jetonsRembourses === 0, `${l.code} : débit OU remboursement`);
    assert.ok(l.jetonsDebites + l.jetonsRembourses <= l.prixJetons, `${l.code} : sous le forfait`);
    assert.ok(!(l.resultatVisibleLe && (l.jetonsRembourses > 0 || l.statut === 'rembourse')), `${l.code} : visible ⇒ jamais remboursé (MC-0)`);
  }
}

test('interrupteurs : éteints par défaut ; seule la valeur exacte « actif » allume', () => {
  assert.equal(remboursementCouvertureActif(() => undefined), false);
  assert.equal(remboursementCouvertureActif((k) => (k === INTERRUPTEUR_REMBOURSEMENT_COUVERTURE ? 'oui' : undefined)), false);
  assert.equal(remboursementCouvertureActif((k) => (k === INTERRUPTEUR_REMBOURSEMENT_COUVERTURE ? 'actif' : undefined)), true);
  assert.equal(remboursementCouvertureActif((k) => (k === 'COPILOT_INTERRUPTEURS' ? INTERRUPTEUR_REMBOURSEMENT_COUVERTURE : undefined)), true);
  assert.equal(relanceCouvertureActive(() => undefined), false);
  assert.equal(relanceCouvertureActive((k) => (k === INTERRUPTEUR_RELANCE_COUVERTURE ? 'actif' : undefined)), true);
});

test('couverture M04 lue dans la sortie Géorisques : 26/12 = 1/9 (Géorisques en panne), 18/12 = 8/9 (aucune panne)', () => {
  const p = couvertureGeorisques(sortieM04Panne2612().data)!;
  assert.deepEqual({ m: p.mesures, t: p.attendus, s: p.sources_en_panne }, { m: 1, t: 9, s: ['Géorisques'] });
  assert.deepEqual(p.detail_panne, ['GASPAR', 'ICPE', 'SIS', 'cavités', 'mouvements de terrain', 'argiles']);
  const n = couvertureGeorisques(sortieM04Normale1812().data)!;
  assert.deepEqual({ m: n.mesures, t: n.attendus, s: n.sources_en_panne }, { m: 8, t: 9, s: [] });
  // Repli sur `confiance` si les catégories n'ont pas de décompte ; rien de lisible → null (le module ne déclare rien).
  assert.deepEqual(couvertureGeorisques({ confiance: { criteres_mesures: 3, criteres_total: 9 } }), { mesures: 3, attendus: 9, sources_en_panne: [], detail_panne: [] });
  assert.equal(couvertureGeorisques({ faits: {} }), null);
});

test('décision [H] : < 50 % avec source en panne → remboursé ; ≥ 50 % → partielle ; 100 % → complète ; heure de Paris', () => {
  assert.equal(SEUIL_COUVERTURE, 0.5);
  const d = evaluerCouverture('M04', { couverture: couvertureGeorisques(sortieM04Panne2612().data) }, T_PANNE)!;
  assert.deepEqual({ i: d.issue, p: d.pourcent, le: d.constatLe, r: d.relanceJusquau }, { i: 'rembourse', p: 11, le: '26/12 à 10:42', r: '02/01' });
  const n = evaluerCouverture('M04', { couverture: couvertureGeorisques(sortieM04Normale1812().data) }, T_NORMAL)!;
  assert.deepEqual({ i: n.issue, p: n.pourcent, r: n.relanceJusquau }, { i: 'partielle', p: 88, r: null });
  const c = evaluerCouverture('M04', { couverture: couvertureGeorisques(sortieM04Complete().data) }, T_NORMAL)!;
  assert.equal(c.issue, 'complete');
  // Bornes : 4/9 (44 %) panne → remboursé ; 5/9 (55 %) panne → partielle ; 1/9 SANS panne → partielle (jamais remboursé).
  const x = (m: number, s: string[]) => evaluerCouverture('M04', { couverture: { mesures: m, attendus: 9, sources_en_panne: s } }, T_PANNE)!.issue;
  assert.equal(x(4, ['Géorisques']), 'rembourse');
  assert.equal(x(5, ['Géorisques']), 'partielle');
  assert.equal(x(1, []), 'partielle');
  assert.equal(evaluerCouverture('M04', undefined, T_PANNE), null);
  assert.equal(evaluerCouverture('M04', { couverture: { mesures: 3, attendus: 2, sources_en_panne: [] } }, T_PANNE), null);
  assert.equal(dateHeureParis(Date.UTC(2026, 6, 1, 8, 5)), '01/07 à 10:05'); // heure d'été
});

test('ÉTEINT : M04 du 26/12 livré et débité comme avant ; exécutant sans données ; rapport et récapitulatif sans couverture', async () => {
  const brut = await m04Reel(sortieM04Panne2612, false)({ ligne: devisDeSelection(['M01', 'M04'], { maintenant: T_PANNE }).lignes[1], livres: new Map([['M01', m01]]), montrerPartiel: () => Promise.resolve() });
  assert.deepEqual(Object.keys(brut).sort(), ['artefacts', 'blocs']);
  const { d, port, r, recap } = await mission({ sortie: sortieM04Panne2612, t: T_PANNE, on: false });
  assert.equal(port.etat('M04')!.statut, 'livre');
  assert.equal(port.etat('M04')!.jetonsDebites, prix(d, 'M04'));
  assert.equal('couvertures' in r, false);
  assert.deepEqual(r.emissions.find((e) => e.code === 'M04')!.blocs, brut.blocs);
  assert.doesNotMatch(texteRecap(recap), /Couverture|injoignable le/);
  assert.equal(port.operations.some((o) => o.op === 'rembourser'), false);
  coherent(r.bilan!, d);
});

test('ALLUMÉ, 26/12 (1/9, Géorisques injoignable) : M04 NON livré, jamais visible, remboursé intégralement ; avis et relance', async () => {
  const { d, port, r, recap } = await mission({ sortie: sortieM04Panne2612, t: T_PANNE, on: true });
  const e = port.etat('M04')!;
  assert.equal(e.statut, 'rembourse');
  assert.equal(e.jetonsDebites, 0);
  assert.equal(e.jetonsRembourses, prix(d, 'M04'));
  assert.equal(e.resultatVisibleLe, null);
  assert.equal(port.operations.some((o) => o.op === 'marquerVisible' && o.code === 'M04'), false);
  assert.match(e.raison!, /^Source Géorisques injoignable le 26\/12 à 10:42 : 1 critère mesuré sur 9 \(11 %\)/);
  assert.match(e.raison!, /Relancez le module plus tard : relance gratuite jusqu’au 02\/01\./);
  // Avis montré : aucune ligne de la fiche (ni tableau, ni niveau), la mention exigée.
  const avis = r.emissions.find((x) => x.code === 'M04')!.blocs;
  assert.equal(avis.length, 1);
  const md = (avis[0] as { markdown: string }).markdown;
  assert.match(md, /Source Géorisques \(GASPAR, ICPE, SIS, cavités, mouvements de terrain, argiles\) injoignable le 26\/12 à 10:42/);
  assert.match(md, /Relancez le module plus tard\*\* : la relance est gratuite jusqu’au 02\/01/);
  assert.doesNotMatch(md, /\| Catégorie \|/);
  // Récapitulatif : total débité = M01 seul ; M04 dans « Remboursés » avec la raison ; paragraphe de couverture.
  assert.equal(r.bilan!.totalDebite, prix(d, 'M01'));
  assert.equal(r.bilan!.totalRembourse, prix(d, 'M04'));
  const t = texteRecap(recap);
  assert.match(t, /\*\*Remboursés\*\*\n- Risques : \d+ jetons \([\d,]+ € HT\) remboursés — Source Géorisques injoignable le 26\/12 à 10:42/);
  assert.match(t, /\*\*Couverture des sources\*\*\n- « Risques » : remboursé — source Géorisques injoignable le 26\/12 à 10:42 \(1 critère mesuré sur 9 \(11 %\)\)/);
  assert.equal(r.couvertures?.[0]?.issue, 'rembourse');
  assert.match(noteCouvertures(r.couvertures!), /M04 n’a PAS été livré .* remboursé/);
  coherent(r.bilan!, d);
});

test('ALLUMÉ, 18/12 normal (8/9, aucune panne) : M04 livré et DÉBITÉ, mention « couverture partielle », aucune relance', async () => {
  const registre = new RelancesMemoire();
  const { d, port, r, recap } = await mission({ sortie: sortieM04Normale1812, t: T_NORMAL, on: true, registre });
  const e = port.etat('M04')!;
  assert.equal(e.statut, 'livre');
  assert.equal(e.jetonsDebites, prix(d, 'M04'));
  assert.ok(e.resultatVisibleLe);
  assert.match(e.raison!, /^Couverture partielle : 8 critères mesurés sur 9 \(88 %\)\. Module débité\.$/);
  const blocs = r.emissions.find((x) => x.code === 'M04')!.blocs;
  assert.match((blocs[0] as { markdown: string }).markdown, /\| Catégorie \| Niveau de risque \| Critères mesurés \|/);
  assert.match((blocs.at(-1) as { markdown: string }).markdown, /^> \*\*Couverture partielle\*\* : 8 critères mesurés sur 9 \(88 %\)\./);
  assert.equal(registre.ouvertes.size, 0);
  assert.match(texteRecap(recap), /« Risques » : couverture partielle \(8 critères mesurés sur 9 \(88 %\)\), débité\./);
  assert.equal(r.bilan!.totalDebite, prix(d, 'M01') + prix(d, 'M04'));
  coherent(r.bilan!, d);
});

test('relance gratuite : après le 26/12, une relance réussie sous 7 jours n’est pas débitée, une seule fois ; au-delà, prix plein', async () => {
  const registre = new RelancesMemoire();
  await mission({ sortie: sortieM04Panne2612, t: T_PANNE, on: true, registre });
  assert.equal(registre.ouvertes.size, 1);
  const r2 = await mission({ sortie: sortieM04Complete, t: T_PANNE + 2 * JOUR, on: true, registre });
  const e2 = r2.port.etat('M04')!;
  assert.deepEqual({ s: e2.statut, d: e2.jetonsDebites, r: e2.jetonsRembourses }, { s: 'livre', d: 0, r: 0 });
  assert.ok(e2.resultatVisibleLe);
  assert.equal(r2.r.bilan!.totalDebite, prix(r2.d, 'M01'));
  assert.equal(r2.r.bilan!.rendu, r2.d.total_jetons - prix(r2.d, 'M01'), 'le forfait de M04 est rendu à la clôture');
  assert.match(texteRecap(r2.recap), /« Risques » : livré sur une relance gratuite \(après une panne de source\) — 0 jeton débité\./);
  coherent(r2.r.bilan!, r2.d);
  // Consommée : la relance suivante est au prix plein.
  const r3 = await mission({ sortie: sortieM04Complete, t: T_PANNE + 3 * JOUR, on: true, registre });
  assert.equal(r3.port.etat('M04')!.jetonsDebites, prix(r3.d, 'M04'));
  // Expirée (8 jours) : prix plein.
  const reg2 = new RelancesMemoire();
  await mission({ sortie: sortieM04Panne2612, t: T_PANNE, on: true, registre: reg2 });
  const r4 = await mission({ sortie: sortieM04Complete, t: T_PANNE + 8 * JOUR, on: true, registre: reg2 });
  assert.equal(r4.port.etat('M04')!.jetonsDebites, prix(r4.d, 'M04'));
});

test('couverture partielle AVEC panne (5/9) : débité, relance ouverte ; relance éteinte : ni promesse ni relance', async () => {
  const s59 = () => {
    const s = sortieM04Panne2612();
    const d = s.data as { categories: { criteres_mesures: number }[] };
    d.categories[0].criteres_mesures = 4; d.categories[2].criteres_mesures = 1; // 4 + 0 + 1 + 0 = 5 / 9
    return s;
  };
  const registre = new RelancesMemoire();
  const a = await mission({ sortie: s59, t: T_PANNE, on: true, registre });
  assert.equal(a.port.etat('M04')!.jetonsDebites, prix(a.d, 'M04'));
  assert.match(a.port.etat('M04')!.raison!, /Couverture partielle : 5 critères mesurés sur 9 \(55 %\) ; source Géorisques .* injoignable le 26\/12 à 10:42\. Module débité\. Relance gratuite jusqu’au 02\/01 pour compléter\./);
  assert.equal(registre.ouvertes.size, 1);
  // Relances éteintes (migration non appliquée) : remboursement < 50 % conservé, mais aucune relance promise ni ouverte.
  const reg = new RelancesMemoire();
  const b = await mission({ sortie: sortieM04Panne2612, t: T_PANNE, on: true, relances: false, registre: reg });
  assert.equal(b.port.etat('M04')!.statut, 'rembourse');
  assert.doesNotMatch(b.port.etat('M04')!.raison!, /gratuite/);
  assert.match(b.port.etat('M04')!.raison!, /Relancez le module plus tard\./);
  assert.equal(reg.ouvertes.size, 0);
});

test('aval : M04 remboursé → M17 (dossier banque) non démarré, retiré par la cascade ; M04 partiel → M17 dit « risques incomplets »', async () => {
  const sel: CodeModule[] = ['M01', 'M03', 'M04', 'M05', 'M06', 'M13', 'M17'];
  const vus: string[] = [];
  const m17 = (c: Parameters<NonNullable<Executeurs['M17']>>[0]) => {
    vus.push(contenuRisquesDossier(c.livres.get('M04')));
    return Promise.resolve({ blocs: [{ type: 'texte' as const, markdown: 'Dossier (FICTIF).', resume: 'Dossier.' }], artefacts: ['dossier_banque:fictif'] });
  };
  const fict = executeursFictifs();
  const executeurs: Executeurs = { ...fict, M17: m17 };
  const a = await mission({ sortie: sortieM04Panne2612, t: T_PANNE, on: true, sel, executeurs });
  assert.equal(a.port.etat('M04')!.statut, 'rembourse');
  assert.equal(a.port.etat('M17')!.statut, 'retire');
  assert.equal(vus.length, 0);
  assert.equal(a.port.etat('M13')!.statut, 'livre', 'M13 ne dépend pas de M04 : poursuivi');
  coherent(a.r.bilan!, a.d);
  const b = await mission({ sortie: sortieM04Normale1812, t: T_NORMAL, on: true, sel, executeurs });
  assert.equal(b.port.etat('M17')!.statut, 'livre');
  assert.equal(vus[0], 'fiche Géorisques au point cadastral — **RISQUES INCOMPLETS** : 8 critères mesurés sur 9, à compléter avant tout envoi à une banque');
  coherent(b.r.bilan!, b.d);
  // Éteint (aucune couverture déclarée) : rubrique d'avant, à l'octet.
  assert.equal(contenuRisquesDossier({ blocs: [], artefacts: [] }), 'fiche Géorisques au point cadastral');
  assert.equal(contenuRisquesDossier(undefined), 'fiche Géorisques au point cadastral');
});

test('M04 déjà montré en partie avant la décision : jamais remboursé (règle MC-0), livré avec la mention', async () => {
  const d = devisDeSelection(['M01', 'M04'], { maintenant: T_PANNE });
  const port = new PortFacturationMemoire(5000, () => T_PANNE);
  const reel = m04Reel(sortieM04Panne2612, true);
  const r: RapportExecution = await executerMission({
    devis: d, validation: validation(d, ['M01', 'M04']), port, maintenant: T_PANNE, horloge: () => T_PANNE, remboursementCouverture: true, relancesCouverture: true,
    executeurs: { M01: () => Promise.resolve(m01), M04: async (c) => { await c.montrerPartiel([{ type: 'texte', markdown: 'aperçu', resume: 'aperçu' }]); return reel(c); } },
  });
  assert.equal(port.etat('M04')!.statut, 'livre');
  assert.equal(port.etat('M04')!.jetonsDebites, prix(d, 'M04'));
  coherent(r.bilan!, d);
});
