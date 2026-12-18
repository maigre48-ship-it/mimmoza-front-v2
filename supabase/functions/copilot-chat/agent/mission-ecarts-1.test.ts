// supabase/functions/copilot-chat/agent/mission-ecarts-1.test.ts
// MISSION-ECARTS-1 — écarts de la mission d'essai d'Albé (production, 18/12/2026, Ascain AI0001 + AI0002, 12 logements R+1,
// foncier 100 000 €, marge 10 %). Sans réseau, base ni modèle.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs \
//        --import ./scripts/crochets-tests.mjs --test supabase/functions/copilot-chat/agent/mission-ecarts-1.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { grilleH, type CodeModule } from '../../_shared/billing/catalogue.ts';
import { validerMessageBlocs } from '../../_shared/conversation/blocs.ts';
import { devisDeSelection, lireValidation, messageValidation, verifierValidation } from '../../_shared/mission-carte/configurateur.ts';
import { INTERRUPTEUR_RECAP_REMISE_PACK, blocsDuRapport, ligneRemisePack, recapRemisePackActif } from '../../_shared/mission-carte/recapitulatif.ts';
import { construireEtudeMarche, moisEntre } from '../../_shared/marche/etudeMarche.ts';
import { etudeAuJour, etudeDvfAuJour, moisEntreJour } from '../../_shared/marche/etudeAuJour.ts';
import { GRANDE_VILLE_FICTIVE, SOURCE_FICTIVE, grandeVilleFictive } from '../../_shared/marche/__fixtures__/dvf-fictif.ts';
import { CODES_VISUELS, modulesNommesDansMessage, noteModulesNommes, selectionNommee } from './modules-demandes.ts';
import { TITRE_SYNTHESE_MAX, comparaisonPrixFoncier, titreSyntheseM13 } from './mission-carte-reels.ts';
import { SUFFIXE_TITRE_MIXITE, libelleLigneBareme, lireCoutBareme, precisionLigneBareme } from './mission-coherence-1.ts';

/** Message exact d'Albé (copilot_messages 08cf2455, 18/12 10:41 UTC). */
const MESSAGE_ALBE = 'Je voudrais une mission complète à la carte pour les parcelles AI0001 et AI0002 à Ascain : 12 logements collectifs en R+1, foncier 100 000 €, marge visée 10 %. Je veux l\'identification foncière, la lecture du plan, l\'urbanisme, les risques, l\'étude de marché, la faisabilité, la maquette 3D, les plans de principe cotés, le chiffrage par corps d\'état, la DPGF, le bilan promoteur, le dossier banque et la brochure.';
const T0 = Date.UTC(2026, 11, 18, 10, 41, 0);

// ── Point 1 : devis = ce que l'utilisateur a demandé ; total affiché = total réservé ──────────────────────────

test('point 1 — message d’Albé : les 13 modules nommés, AUCUN visuel', () => {
  const codes = modulesNommesDansMessage(MESSAGE_ALBE);
  assert.deepEqual(codes, ['M01', 'M02', 'M03', 'M04', 'M05', 'M06', 'M07', 'M08', 'M12a', 'M12b', 'M13', 'M17', 'M18']);
  assert.ok(!codes.some((c) => CODES_VISUELS.includes(c)), 'ni perspectives, ni film, ni visite');
});

test('point 1 — visuels seulement nommés ; refus, pack, un seul module, validation : sélection d’avant', () => {
  assert.ok(modulesNommesDansMessage('Je veux le bilan, la maquette 3D et 4 perspectives').includes('M14'));
  assert.ok(modulesNommesDansMessage('Je veux le bilan, la maquette 3D et le film').includes('M15'));
  assert.deepEqual(modulesNommesDansMessage('Je veux le bilan et la maquette 3D, sans film ni images'), ['M07', 'M13']);
  assert.deepEqual(modulesNommesDansMessage('Je veux le pack faisabilité avec la brochure'), [], 'pack nommé : sélection d’avant');
  assert.deepEqual(modulesNommesDansMessage('Je veux le bilan promoteur'), [], 'un seul module : sélection d’avant');
  assert.deepEqual(modulesNommesDansMessage('Je valide la mission : 3 module(s)\n\n```mimmoza-action\n{}\n```'), []);
  assert.deepEqual(modulesNommesDansMessage(null), []);
  assert.deepEqual(modulesNommesDansMessage('Quels sont les risques et le PLU ?'), [], 'question, pas une demande de mission');
});

test('point 1 — sélection cochée (grille unique 2026-12-h) : prérequis ajoutés, refus dits, aucun visuel ; total = total validé', () => {
  const g = grilleH();
  const impossibles = [{ code: 'M02', raison: 'aucun plan (PDF vectoriel ou DXF) joint à cette conversation' }];
  const s = selectionNommee(modulesNommesDansMessage(MESSAGE_ALBE), () => ({ impossibles, grille: g }))!;
  assert.ok(s, 'sélection construite');
  assert.ok(!s.selection.some((c) => CODES_VISUELS.includes(c)), JSON.stringify(s.selection));
  for (const c of ['M01', 'M03', 'M04', 'M05', 'M06', 'M13', 'M17', 'M18']) assert.ok(s.selection.includes(c), c);
  assert.ok(s.refus.some((r) => /Lecture du plan/.test(r)), 'M02 impossible ici : dit');
  // Le total du configurateur (aperçu du navigateur) est celui que la validation envoie et que le serveur recalcule.
  const devis = devisDeSelection(s.selection, { maintenant: T0, impossibles, grille: g });
  const v = lireValidation(messageValidation({ missionId: 'mc-e1', selection: devis.lignes.map((l) => l.code) as CodeModule[], totalJetons: devis.total_jetons, versionGrille: devis.version_grille, empreinteCatalogue: devis.empreinte_catalogue }))!;
  assert.equal(v.totalJetons, devis.total_jetons);
  assert.deepEqual(verifierValidation(v, devisDeSelection(v.selection, { maintenant: T0, impossibles, grille: g })), { ok: true });
  const note = noteModulesNommes({ nommes: s.nommes, libelle: (c) => c, refus: s.refus, visuelsNonDemandes: true });
  assert.match(note, /visuels .* ne sont PAS cochés/);
  assert.match(note, /jamais par un code/);
});

// ── Point 2 : synthèse financière affichée ─────────────────────────────────────────────────────────────────

/** Bloc M13 de production (copilot_tool_calls ff752070, montants réels) réduit à l'essentiel. */
const blocM13 = (titre: string) => ({
  type: 'synthese_financiere', titre, base: 'HT',
  ca: { valeur: 2978480, unite: 'EUR', source: 'calcule', ref: 'mission-carte:64065000AI0002#M13.ca_ht_eur' },
  prixRevient: { valeur: 2792871, unite: 'EUR', source: 'calcule', ref: 'mission-carte:64065000AI0002#M13.cout_total_eur' },
  marge: { valeur: 185609, unite: 'EUR', source: 'calcule', ref: 'mission-carte:64065000AI0002#M13.resultat_eur' },
  tauxMarge: { valeur: 6.23, unite: 'PCT', source: 'calcule', ref: 'mission-carte:64065000AI0002#M13.marge_sur_ca_pct' },
  repartitionCouts: [], reference: { moteur: 'bilan-unique', ref: 'mission-carte:64065000AI0002#M13', version: 1 }, statut: 'brouillon',
});

test('point 2 — titre de production (175 caractères) : bloc refusé AVANT, affiché APRÈS (≤ 120)', () => {
  const avant = `Bilan promoteur au prix d’acquisition saisi, comparé à la charge foncière admissible — 12 logements souhaités${SUFFIXE_TITRE_MIXITE}`;
  assert.equal(avant.length, 175);
  const refus = validerMessageBlocs({ version: 1, blocs: [blocM13(avant)] });
  assert.equal(refus.message!.blocs[0].type, 'bloc_invalide', 'constat de production reproduit');
  const apres = titreSyntheseM13(avant);
  assert.ok(apres.length <= TITRE_SYNTHESE_MAX, apres);
  assert.equal(apres, 'Bilan au prix d’acquisition saisi — 12 logements souhaités — mixité sociale à vérifier');
  const ok = validerMessageBlocs({ version: 1, blocs: [blocM13(apres)] });
  assert.equal(ok.message!.blocs[0].type, 'synthese_financiere');
  // Un titre qui tenait reste identique.
  const court = 'Bilan promoteur à rebours (charge foncière admissible)';
  assert.equal(titreSyntheseM13(court), court);
  assert.equal(titreSyntheseM13(`${court}${SUFFIXE_TITRE_MIXITE}`), `${court}${SUFFIXE_TITRE_MIXITE}`);
  assert.ok(titreSyntheseM13('x'.repeat(300)).length <= TITRE_SYNTHESE_MAX);
});

test('point 2 — marge cible inatteignable dite clairement (avertissement et résumé)', () => {
  const c = comparaisonPrixFoncier(100000, 0, 10, { ca_ht_eur: 2978480, cout_total_eur: 2792871, resultat_eur: 185609 }, true);
  assert.match(c.avertissement, /marge cible de 10 % du CA HT inatteignable même avec un terrain gratuit/);
  assert.match(c.avertissement, /185 609/);
  assert.match(c.resume, /marge cible de 10 % inatteignable même avec un terrain gratuit/);
  assert.ok(c.avertissement.length <= 300 && c.resume.length <= 500);
  const atteignable = comparaisonPrixFoncier(100000, 150000, 10, { ca_ht_eur: 1e6, cout_total_eur: 8e5, resultat_eur: 2e5 }, false);
  assert.ok(!/inatteignable/.test(atteignable.avertissement + atteignable.resume));
});

// ── Point 3 : ligne du barème suivant les niveaux ──────────────────────────────────────────────────────────

const sortieBareme = () => ({ status: 'ok', data: { stats: { cout_m2_sdp_ht: 2169.96, gamme: 'standard', calcul: { zone_abc: 'B1', coefficient_indexation: 1.08, indice: 'BT01' } } } });

test('point 3 — R+1 (2 niveaux) : ligne « collectif jusqu’à R+2 », dite la plus proche faute de ligne R+1', () => {
  const r1 = lireCoutBareme(sortieBareme() as never, 'collectif_r2', 2)!;
  assert.equal(r1.source, 'barème Mimmoza (get_couts_construction) : collectif R+2, gamme standard, zone B1, indexé BT01, ordre de grandeur à confirmer par devis — programme R+1 (2 niveaux) : ligne « collectif jusqu’à R+2 », la plus proche, le barème n’ayant pas de ligne collectif R+1');
  assert.ok(`Coût des travaux : 2170 €/m² SDP HT — ${r1.source}.`.length <= 300);
  assert.match(precisionLigneBareme('collectif_r2', 1), /plain-pied/);
  // 3 niveaux (R+2), 5 niveaux, niveaux inconnus : source d'avant, à l'identique.
  const avant = 'barème Mimmoza (get_couts_construction) : collectif R+2, gamme standard, zone B1, indexé BT01, ordre de grandeur à confirmer par devis';
  assert.equal(lireCoutBareme(sortieBareme() as never, 'collectif_r2')!.source, avant);
  assert.equal(lireCoutBareme(sortieBareme() as never, 'collectif_r2', 3)!.source, avant);
  assert.equal(precisionLigneBareme('collectif_r4', 5), '');
  assert.equal(libelleLigneBareme('collectif_r4'), 'collectif R+4');
});

// ── Point 4 : date de référence de l'étude de marché ───────────────────────────────────────────────────────

const etude = (aujourdhui: string) => construireEtudeMarche(grandeVilleFictive(), {
  centre: { lat: GRANDE_VILLE_FICTIVE.lat, lon: GRANDE_VILLE_FICTIVE.lon }, centreOrigine: 'point', rayonM: 1000, mois: 24,
  aujourdhui, moisDisponibles: 72, commune: { insee: GRANDE_VILLE_FICTIVE.insee, nom: 'FICTIF' }, source: SOURCE_FICTIVE, typeProjet: 'collectif',
});

test('point 4 — étude du cache (15/12) relue le 18/12 : « avant le 18/12/2026 », rien d’autre ne change', () => {
  const e15 = etude('2026-12-15');
  assert.ok(e15.decalage.mois >= 1, 'jeu fictif avec décalage');
  assert.ok(e15.avertissements.some((a) => a.includes('avant le 15/12/2026')));
  const e18 = etudeAuJour(e15, '2026-12-18');
  assert.ok(!JSON.stringify(e18).includes('15/12/2026'), 'plus aucune trace de la date figée');
  assert.ok(e18.avertissements.some((a) => a.includes('avant le 18/12/2026')));
  assert.equal(e18.decalage.aujourdhui, '2026-12-18');
  assert.deepEqual(e18.avertissements, etude('2026-12-18').avertissements, 'mêmes avertissements qu’une étude calculée le jour même');
  assert.equal(e18.synthese, etude('2026-12-18').synthese);
  assert.deepEqual(e18.segments, e15.segments, 'ventes et médianes inchangées');
  assert.equal(etudeAuJour(e15, '2026-12-15'), e15, 'même jour : même objet');
  assert.equal(etudeAuJour(e15, 'illisible'), e15);
  const r = { status: 'ok', etude: e15 };
  assert.equal(etudeDvfAuJour(r, '2026-12-18').etude.decalage.aujourdhui, '2026-12-18');
  for (const [a, b] of [['2025-12-22', '2026-12-18'], ['2026-01-31', '2026-03-01'], ['2026-12-18', '2026-12-18'], ['2024-02-29', '2026-12-15']]) {
    assert.equal(moisEntreJour(a, b), moisEntre(a, b), `${a} → ${b}`);
  }
  const sans = { status: 'error' };
  assert.equal(etudeDvfAuJour(sans, '2026-12-18'), sans);
});

// ── Point 5 : remise du pack expliquée dans le récapitulatif ───────────────────────────────────────────────

test('point 5 — récapitulatif : une ligne explique la remise du pack (90 → 71 jetons…)', () => {
  const g = grilleH();
  const devis = devisDeSelection(['M01', 'M03', 'M04', 'M05', 'M06', 'M13', 'M17', 'M18'], { maintenant: T0, grille: g });
  const l = ligneRemisePack(devis, (c) => devis.lignes.find((x) => x.code === c)?.libelle ?? c);
  assert.match(l, /^Remise du Pack Faisabilité : ses modules coûtent 1190 jetons au lieu de 1500/);
  assert.match(l, /Identification foncière et cadastre 90 → 71/);
  assert.match(l, /chaque module est compté une fois/);
  assert.match(l, /économie : 310 jetons/);
  assert.equal(ligneRemisePack(devisDeSelection(['M01', 'M04'], { maintenant: T0, grille: g })), '', 'sans pack : rien');
});

test('point 5 — interrupteur COPILOT_RECAP_REMISE_PACK : éteint = récapitulatif d’avant ; « actif » seul = ligne ajoutée', () => {
  assert.equal(recapRemisePackActif(() => undefined), false);
  assert.equal(recapRemisePackActif((k) => (k === INTERRUPTEUR_RECAP_REMISE_PACK ? 'oui' : undefined)), false);
  assert.equal(recapRemisePackActif((k) => (k === INTERRUPTEUR_RECAP_REMISE_PACK ? 'actif' : undefined)), true);
  assert.equal(recapRemisePackActif((k) => (k === 'COPILOT_INTERRUPTEURS' ? `${INTERRUPTEUR_RECAP_REMISE_PACK}=actif` : undefined)), true, 'liste COPILOT_INTERRUPTEURS admise');
  const devis = devisDeSelection(['M01', 'M03', 'M04', 'M05', 'M06', 'M13'], { maintenant: T0, grille: grilleH() });
  const rapport = { statut: 'terminee', emissions: [], bilan: { lignes: [], totalDebite: 0, totalRembourse: 0, rendu: devis.total_jetons, perteAbsorbee: 0 } };
  const recap = () => (blocsDuRapport(devis, rapport as never, { fictif: false, missionId: 'mc-e1' }).at(-1) as { markdown: string }).markdown;
  const avant = process.env[INTERRUPTEUR_RECAP_REMISE_PACK];
  try {
    delete process.env[INTERRUPTEUR_RECAP_REMISE_PACK];
    const eteint = recap();
    assert.ok(!/Remise du/.test(eteint));
    process.env[INTERRUPTEUR_RECAP_REMISE_PACK] = 'actif';
    const allume = recap();
    assert.match(allume, /Remise du Pack Faisabilité/);
    assert.equal(allume.replace(/\n\nRemise du [^\n]*/, ''), eteint, 'seule la ligne est ajoutée');
  } finally { if (avant === undefined) delete process.env[INTERRUPTEUR_RECAP_REMISE_PACK]; else process.env[INTERRUPTEUR_RECAP_REMISE_PACK] = avant; }
});

// ── Point 1, de bout en bout : outil `mission_carte` RÉEL (base de facturation fictive), opération « proposer » ─────────

import { BaseFictive } from '../../_shared/mission-carte/__outils__/baseFictive.ts';
import { executerOutilMissionCarte } from './mission-carte.ts';
import { dependancesReelles } from './mission-carte-reels.ts';

const U = '00000000-0000-4000-8000-00000000e001';
const depsReels = () => {
  const db = new BaseFictive({ soldes: { [U]: 107003 }, maintenant: () => T0 });
  let i = 0;
  return {
    maintenant: () => T0, nouvelId: () => `mc-e1-${++i}`,
    ...dependancesReelles({
      userId: U, admin: () => db, executer: async () => ({ status: 'error', message: 'aucun outil dans ce test' }), auth: { userId: U, authHeader: 'Bearer FICTIF' },
      ctx: {}, services: { urbanisme: true, risques: true, dvf: true }, chercherCadastre: () => Promise.reject(new Error('réseau interdit')),
    }),
  };
};
const blocConfig = (s: { data?: Record<string, unknown> }) => {
  const r = validerMessageBlocs(JSON.parse(JSON.stringify(s.data?.mimmoza_blocs)));
  return r.message!.blocs.find((b) => b.type === 'configurateur_mission') as unknown as { selection: string[] };
};

test('point 1 — outil réel : le message d’Albé coche ses modules (aucun visuel) ; sans liste de modules, sélection d’avant', async () => {
  const avec = await executerOutilMissionCarte({ operation: 'proposer', adresse: 'Ascain, parcelles AI0001 et AI0002' },
    { mission_carte_document: ['M17', 'M18'], message_utilisateur: MESSAGE_ALBE }, depsReels() as never);
  assert.equal(avec.status, 'ok', avec.message);
  const sel = blocConfig(avec).selection;
  assert.ok(!sel.some((c) => CODES_VISUELS.includes(c)), JSON.stringify(sel));
  for (const c of ['M01', 'M03', 'M04', 'M05', 'M06', 'M13', 'M17', 'M18']) assert.ok(sel.includes(c), c);
  assert.match(avec.message ?? '', /Modules cochés par le serveur d'après le message/);
  assert.match(avec.message ?? '', /ne sont PAS cochés/);
  // Total du devis de l'outil = devis de la sélection du bloc (celui qu'affiche le configurateur).
  const d = (avec.data as { devis: { total_jetons: number } }).devis;
  assert.equal(d.total_jetons, devisDeSelection(sel, { maintenant: T0 }).total_jetons);
  // Même demande de documents, message sans liste de modules : sélection et texte d'avant (pack + dossier banque + brochure).
  const sans = await executerOutilMissionCarte({ operation: 'proposer', adresse: 'Ascain, parcelles AI0001 et AI0002' },
    { mission_carte_document: ['M17', 'M18'], message_utilisateur: 'Prépare-moi un dossier banque et une brochure pour Ascain' }, depsReels() as never);
  assert.deepEqual([...blocConfig(sans).selection].sort(), ['M01', 'M03', 'M04', 'M05', 'M06', 'M13', 'M17', 'M18']);
  assert.ok(!/Modules cochés par le serveur/.test(sans.message ?? ''));
  const sansMessage = await executerOutilMissionCarte({ operation: 'proposer', adresse: 'Ascain' }, { mission_carte_document: ['M17', 'M18'] }, depsReels() as never);
  assert.deepEqual(blocConfig(sansMessage).selection, blocConfig(sans).selection, 'sans message : identique');
});
