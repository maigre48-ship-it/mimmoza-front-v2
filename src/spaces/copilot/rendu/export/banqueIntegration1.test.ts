// src/spaces/copilot/rendu/export/banqueIntegration1.test.ts
// BANQUE-INTEGRATION-1 — fusion de BANQUE-TRESORERIE-1 (plan de financement, échéancier, indicateurs du comité) et de
// BANQUE-PIECES-1 (pièces déclarées, annexes A et B) dans le dossier de financement. Données FICTIVES ; le bilan est la
// VRAIE sortie de l'outil de bilan (moteur unique) : aucun montant écrit à la main.
// Sous Windows : node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/banqueIntegration1.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { calculateChatBilan } from '../../../../../supabase/functions/_shared/finance/chatBilan.ts';
import { donneesProjetDepuisConversation, type DonneesProjet, type MessageProjet } from './donneesProjet.ts';
import { PIECES_BANCAIRES_NON_PRODUITES, dossierBanqueDepuisProjet } from './dossierBanque.ts';
import { DECISION_RAPPROCHEMENT_CREDIT } from './dossierBanqueFinancement.ts'; // BANQUE-REPRISE-1 : décision vérifiée allumée et éteinte
import {
  demarrageEffectif, planFinancement, SEUIL_PRECOMMERCIALISATION_PCT as SEUIL_FIN, SEUILS_COMITE, tauxPrecommercialisation as tauxFin, tresorerieDuBilan,
} from './dossierBanqueFinancement.ts';
import { SEUIL_PRECOMMERCIALISATION_PCT, TITRE_SECTION_GARANTIES, TITRE_SECTION_PIECES, TITRE_SECTION_PORTEUR, tauxPrecommercialisation } from './dossierBanquePieces.ts';
import { textesDuDocument, type DocumentExport } from './documentExport.ts';
import { construirePdfDocument } from './documentExportPdf.ts';
import { PIECES, type PiecesDeclarees } from './piecesDeclarees.ts';

const EDITE = '2026-12-08';
const ENTREE = { titre: 'Résidence des Tilleuls (FICTIF)', sdp_m2: 1200, prix_vente_m2_eur: 5200, foncier_eur: 900000, cout_travaux_eur_m2_sdp: 1900 };
const conv = (e: Record<string, unknown>): DonneesProjet => donneesProjetDepuisConversation([{ role: 'user', text: 'Dossier banque.' },
  { role: 'assistant', text: 'Bilan.', status: 'complete', createdAt: '2026-12-02T10:10:00Z', toolCalls: [{ id: 'tc-b', name: 'calculer_bilan_financier', status: 'success',
    output: JSON.parse(JSON.stringify(calculateChatBilan(e, null, { tresorerie: true }))) }] } as MessageProjet]); // BANQUE-REPRISE-1 : interrupteur COPILOT_BILAN_TRESORERIE allumé
/** Toutes les pièces, cohérentes (valeurs FICTIVES, choisies pour ne coïncider avec aucun montant du bilan). */
/** BANQUE-FUSION-5 : sortie RÉELLE du moteur de main b82db0de pour ENTREE (forme sans trésorerie transmise, celle des
 *  conversations déjà enregistrées) ; égalité avec la sortie actuelle dépouillée vérifiée dans banqueMoteur1-sorties (banqueMoteurFront1). */
const SORTIE_MAIN = (JSON.parse(readFileSync(new URL('./__fixtures__/moteurMain-sortie-reference.json', import.meta.url), 'utf8')) as { reference_sans_option: { entree: unknown; sortie: unknown } }).reference_sans_option;
const convSortie = (output: unknown): DonneesProjet => donneesProjetDepuisConversation([{ role: 'user', text: 'Dossier banque.' },
  { role: 'assistant', text: 'Bilan.', status: 'complete', createdAt: '2026-12-02T10:10:00Z', toolCalls: [{ id: 'tc-b', name: 'calculer_bilan_financier', status: 'success', output: structuredClone(output) }] } as MessageProjet]);
const TOUTES: PiecesDeclarees = {
  foncierNature: 'compromis', foncierDateSignature: '2026-10-15', foncierPrix: 913579, foncierConditions: 'Obtention du permis de construire définitif ; financement', foncierDateLimite: '2027-06-30',
  permisStatut: 'obtenu', permisDateDepot: '2026-06-01', permisDateObtention: '2026-11-02', permisNumero: 'PC 064 999 26 X0042', permisDateAffichage: '2026-11-05', recoursStatut: 'aucun_recours_connu',
  reservationsNombre: 7, reservationsMontant: 1357911, gfaStatut: 'demandee', gfaGarant: 'Banque Fictive du Sud',
  promoteurSociete: 'Promotion Fictive SAS', promoteurForme: 'SAS', promoteurAnnees: 12, promoteurDirigeants: 'Paul Exemple (président)',
  sccvNom: 'SCCV Les Tilleuls Fictifs', sccvAssocies: [{ nom: 'Promotion Fictive SAS', partsPct: 80 }, { nom: 'Investisseur Fictif', partsPct: 20 }],
  operations: [{ nom: 'Le Clos Fictif', commune: 'Villefictive', logements: 24, caEur: 6420000, anneeLivraison: 2022, statut: 'realise' }],
  garanties: { hypotheque: true, cautionDirigeants: true },
  contactNom: 'Jeanne Exemple', contactTelephone: '05 00 00 00 00', contactEmail: 'contact@exemple.invalid',
  dateDemarrage: '2027-03-01', apportFondsPropres: 802468, creditSollicite: 3197531,
  declareLe: Object.fromEntries(PIECES.map((p) => [p.cle, EDITE])),
};
const section = (d: DocumentExport, re: RegExp) => { const s = d.sections.find((x) => re.test(x.titre)); assert.ok(s, String(re)); return s!; };
const tableau = (d: DocumentExport, re: RegExp, titre: string) => {
  const t = section(d, re).elements.find((e) => e.type === 'tableau' && e.titre === titre);
  assert.ok(t && t.type === 'tableau', titre);
  return t as Extract<typeof t, { type: 'tableau' }>;
};
const ligne = (t: { lignes: readonly (readonly string[])[] }, debut: string) => { const l = t.lignes.find((x) => x[0].startsWith(debut)); assert.ok(l, debut); return l!; };
const vigilance = (d: DocumentExport) => section(d, /^11\./).elements.flatMap((e) => (e.type === 'puces' ? [...e.items] : []));
const puces12 = (d: DocumentExport) => section(d, /^12\./).elements.flatMap((e) => (e.type === 'puces' ? [...e.items] : []));
const pct1 = (v: number) => `${String(v).replace('.', ',')} %`;
const texteSections = (d: DocumentExport, de: number, a: number) => textesDuDocument({ ...d, sections: d.sections.slice(de, a), manques: [] }).join('\n');

test('une seule constante de seuil de pré-commercialisation et une seule formule (réexports)', () => {
  assert.equal(SEUIL_PRECOMMERCIALISATION_PCT, 40);
  assert.equal(SEUIL_PRECOMMERCIALISATION_PCT, SEUILS_COMITE.preCommercialisationSurCaTtcMinPct);
  assert.equal(SEUIL_FIN, SEUILS_COMITE.preCommercialisationSurCaTtcMinPct);
  assert.equal(tauxPrecommercialisation, tauxFin, 'même fonction');
  // Date de démarrage : explicite d'abord, sinon déclarée ; illisible = absente.
  assert.deepEqual(demarrageEffectif({ pieces: TOUTES }), { debut: '2027-03', origine: 'declaree' });
  assert.deepEqual(demarrageEffectif({ pieces: TOUTES, dateDemarrage: '2027-06' }), { debut: '2027-06', origine: 'parametre' });
  assert.deepEqual(demarrageEffectif({ pieces: TOUTES, dateDemarrage: 'mars 2027' }), { debut: '2027-03', origine: 'declaree' });
  assert.deepEqual(demarrageEffectif({}), { debut: null, origine: null });
});

test('projet complet + pièces complètes : indicateurs, préventes vs 40 %, apport déclaré, dates déclarées, section 12, annexes A et B', () => {
  const p = conv(ENTREE);
  const b = p.bilan!;
  assert.equal(b.etat, 'complet');
  const sans = dossierBanqueDepuisProjet(p, EDITE);
  const d = dossierBanqueDepuisProjet(p, EDITE, { pieces: TOUTES });
  // Annexes non numérotées après la section 12, dans l'ordre A puis B ; 12 sections numérotées.
  // BANQUE-GARANTIES-1 : + annexe C « Garanties » (GFA déclarée).
  assert.deepEqual(d.sections.map((s) => s.titre).slice(11), ['12. Données manquantes', 'Annexe A — Maîtrise foncière, autorisations et commercialisation', 'Annexe B — Porteur et références', 'Annexe C — Garanties']);
  assert.deepEqual([TITRE_SECTION_PIECES, TITRE_SECTION_PORTEUR, TITRE_SECTION_GARANTIES], d.sections.slice(12).map((s) => s.titre));
  assert.equal(d.sections.filter((s) => /^\d+\. /.test(s.titre)).length, 12);
  // Indicateurs du comité : pré-commercialisation calculée (réservations déclarées ÷ CA TTC du bilan) vs 40 %.
  const ind = tableau(d, /^7\./, 'Indicateurs du comité de crédit');
  const taux = Math.round(1357911 / b.caTtc! * 1000) / 10;
  assert.ok(taux < 40, 'cas fictif sous le seuil');
  assert.deepEqual(ligne(ind, 'Pré-commercialisation / CA TTC').slice(1), [pct1(taux), 'montant des réservations DÉCLARÉ (annexe A) ÷ CA TTC du bilan',
    'seuil de vigilance Mimmoza : alerte en dessous de 40 %', 'sous le seuil de vigilance']);
  // Fonds propres : apport DÉCLARÉ (bilan sans apport), marqué « déclaré », montant jamais repris en section 7.
  const rFp = Math.round(802468 / b.coutTotal! * 1000) / 10;
  assert.equal(ligne(ind, 'Fonds propres / prix de revient')[1], `${pct1(rFp)} (déclaré)`);
  assert.match(ligne(ind, 'Fonds propres / prix de revient')[2], /apport DÉCLARÉ par l’utilisateur \(annexe A\)/);
  const res = tableau(d, /^7\./, 'Plan de financement — ressources et besoin de trésorerie');
  assert.equal(ligne(res, 'Fonds propres apportés')[1], 'apport déclaré par l’utilisateur (montant en annexe A)');
  for (const m of ['802 468', '1 357 911', '3 197 531', '913 579']) assert.ok(!texteSections(d, 0, 11).includes(m), `montant déclaré hors annexe : ${m}`);
  // Trésorerie rejouée inchangée : toutes les autres lignes des ressources et l'échéancier (montants) identiques.
  const resSans = tableau(sans, /^7\./, 'Plan de financement — ressources et besoin de trésorerie');
  // BANQUE-DECISIONS-1 (À VALIDER PAR ALBÉ) : ligne « Crédit sollicité » (montant en annexe A, rapproché de l'encours calculé) en plus.
  if (DECISION_RAPPROCHEMENT_CREDIT) assert.deepEqual(ligne(res, 'Crédit sollicité'), ['Crédit sollicité', 'déclaré par l’utilisateur (montant en annexe A)', `rapproché de l’encours maximal calculé (${ligne(res, 'Crédit d’accompagnement — encours maximal')[1]}) : écart de +136,9 %`]);
  else assert.ok(!res.lignes.some((l) => l[0] === 'Crédit sollicité'), 'décision non allumée : pas de ligne');
  assert.ok(!resSans.lignes.some((l) => l[0] === 'Crédit sollicité'), 'sans pièces : pas de ligne');
  const horsDeclare = (l: readonly string[]) => l[0] !== 'Fonds propres apportés' && l[0] !== 'Crédit sollicité';
  assert.deepEqual(res.lignes.filter(horsDeclare), resSans.lignes.filter(horsDeclare));
  const ech = tableau(d, /^9\./, 'Échéancier de trésorerie par trimestre (HT)'), echSans = tableau(sans, /^9\./, 'Échéancier de trésorerie par trimestre (HT)');
  assert.deepEqual(ech.lignes.map((l) => l.slice(1)), echSans.lignes.map((l) => l.slice(1)), 'mêmes montants');
  assert.deepEqual(planFinancement(b, 's', { pieces: TOUTES }).echeancier!.totaux, planFinancement(b, 's', {}).echeancier!.totaux);
  assert.equal(tresorerieDuBilan(b).etat, 'ok');
  assert.deepEqual(section(d, /^7\./).elements.filter((e) => e.type === 'tableau' && e.titre !== 'Indicateurs du comité de crédit' && !/ressources/.test(e.titre ?? '')),
    section(sans, /^7\./).elements.filter((e) => e.type === 'tableau' && e.titre !== 'Indicateurs du comité de crédit' && !/ressources/.test(e.titre ?? '')));
  // Dates calendaires : la date de démarrage DÉCLARÉE (01/03/2027) date l'échéancier et les phases.
  // D3 (08/12/2026) : c'est le démarrage des TRAVAUX (mois 13 du calcul) ; le mois 1 de l'opération est mars 2026.
  assert.equal(ech.lignes[0][0], 'T1 (03/2026 à 05/2026)');
  assert.equal(echSans.lignes[0][0], 'T1 (mois 1 à 3)');
  assert.equal(ligne(tableau(d, /^9\./, 'Phases de l’opération'), 'Travaux')[2], 'mars 2027 à août 2028');
  assert.match(texteSections(d, 8, 9), /date prévue de démarrage des travaux déclarée par l’utilisateur \(annexe A\) : premier mois des travaux = mars 2027 ; .* \(mois 1 = mars 2026, premier mois de l’opération\)/);
  const explicite = dossierBanqueDepuisProjet(p, EDITE, { pieces: TOUTES, dateDemarrage: '2027-06' });
  assert.equal(tableau(explicite, /^9\./, 'Échéancier de trésorerie par trimestre (HT)').lignes[0][0], 'T1 (06/2026 à 08/2026)', 'paramètre explicite prioritaire');
  // Vigilance : préventes sous 40 %, plus de « aucun apport saisi », calendrier à rapprocher des dates déclarées.
  const vig = vigilance(d);
  assert.ok(vig.includes(`Indicateurs : pré-commercialisation de ${pct1(taux)} du CA TTC (réservations déclarées), en dessous du seuil de vigilance Mimmoza de 40 %.`));
  assert.ok(!vig.some((v) => /aucun apport en fonds propres saisi/.test(v)));
  assert.ok(vigilance(sans).some((v) => /aucun apport en fonds propres saisi/.test(v)));
  assert.equal(vig.some((v) => /^Indicateurs : fonds propres de .* \(apport déclaré\) du prix de revient, en dessous/.test(v)), rFp < 10);
  // BANQUE-COHERENCE-1 : le rapprochement avec les dates déclarées est FAIT (section 9) ; AVANT : « … ne reprennent pas les
  // dates déclarées du foncier et du permis (annexe A) — calendrier à rapprocher ». Signature du 15/10/2026 après la phase
  // d'acquisition du calcul (mars à mai 2026) : contradiction dite, dates à l'appui.
  assert.ok(vig.some((v) => /^Planning : les phases du calcul .* remontées .* dates déclarées en contradiction avec le calendrier du calcul : signature de la promesse ou du compromis le 15\/10\/2026 \(phase d’acquisition du calcul : mars 2026 à mai 2026\)/.test(v)));
  assert.ok(!vig.some((v) => /aucune date d’acte ni de permis fournie/.test(v)), 'pas de contradiction avec les dates déclarées');
  assert.ok(vigilance(sans).some((v) => /aucune date d’acte ni de permis fournie/.test(v)));
  assert.ok(!vig.some((v) => /différente de plus d’un point/.test(v)), 'aucune part déclarée');
  // Section 12 : aucune ligne en double, plus aucune des pièces non produites, rien sur l'apport (déclaré).
  const s12 = puces12(d);
  assert.equal(new Set(s12).size, s12.length, 'aucun doublon');
  for (const l of PIECES_BANCAIRES_NON_PRODUITES) assert.ok(!s12.includes(l), l);
  assert.ok(!s12.some((l) => /^Apport en fonds propres.*non renseigné|plafond du crédit/.test(l)));
  assert.ok(s12.some((l) => /^Fonds propres : un apport est déclaré/.test(l)));
  assert.ok(!s12.includes('Planning de l’opération : non renseigné'), 'planning daté en section 9');
  // Annexe A : le paragraphe des montants déclarés dit l'exception du ratio.
  assert.match(texteSections(d, 12, 13), /à une exception près : faute d’apport saisi dans le bilan, l’apport déclaré sert au seul ratio « fonds propres \/ prix de revient »/);
  const t = textesDuDocument(d).join('\n');
  assert.doesNotMatch(t, /\bconformes?\b/i);
  assert.doesNotMatch(t, /norme bancaire/i);
  assert.doesNotMatch(t, /\bpurgée?s?\b/i);
  assert.ok(construirePdfDocument(d).getNumberOfPages() >= 6);
});

test('part du CA déclarée : le taux calculé fait foi ; écart > 1 point signalé ; repli « déclaré » sans bilan complet', () => {
  const p = conv(ENTREE);
  const b = p.bilan!;
  const taux = Math.round(1357911 / b.caTtc! * 1000) / 10;
  const base: PiecesDeclarees = { reservationsNombre: 7, reservationsMontant: 1357911, declareLe: { precommercialisation: EDITE } };
  const proche = dossierBanqueDepuisProjet(p, EDITE, { pieces: { ...base, reservationsPctCa: Math.round(taux) } });
  assert.ok(!vigilance(proche).some((v) => /différente de plus d’un point/.test(v)));
  assert.equal(ligne(tableau(proche, /^7\./, 'Indicateurs du comité de crédit'), 'Pré-commercialisation')[1], pct1(taux), 'taux calculé, pas la part déclarée');
  const ecart = dossierBanqueDepuisProjet(p, EDITE, { pieces: { ...base, reservationsPctCa: 45 } });
  assert.ok(vigilance(ecart).includes(`Indicateurs : part du chiffre d’affaires déclarée pour la pré-commercialisation (45 %) différente de plus d’un point du taux calculé sur le bilan (${pct1(taux)}) — le taux calculé fait foi.`));
  // Sans montant réservé : la part déclarée sert de repli, marquée « déclaré ».
  const repli = dossierBanqueDepuisProjet(p, EDITE, { pieces: { reservationsNombre: 7, reservationsPctCa: 25, declareLe: { precommercialisation: EDITE } } });
  assert.deepEqual(ligne(tableau(repli, /^7\./, 'Indicateurs du comité de crédit'), 'Pré-commercialisation').slice(0, 2), ['Pré-commercialisation / CA TTC', '25 % (déclaré)']);
  assert.ok(vigilance(repli).some((v) => /^Indicateurs : pré-commercialisation de 25 % du CA \(déclaré par l’utilisateur ; taux non calculable\), en dessous/.test(v)));
  // Pièces sans apport : la vigilance « aucun apport saisi » reste et la section 12 ne double pas l'apport.
  const s12 = puces12(dossierBanqueDepuisProjet(p, EDITE, { pieces: base }));
  assert.ok(vigilance(dossierBanqueDepuisProjet(p, EDITE, { pieces: base })).some((v) => /aucun apport en fonds propres saisi/.test(v)));
  assert.equal(new Set(s12).size, s12.length);
  assert.equal(s12.filter((l) => /^Apport en fonds propres/.test(l)).length, 1);
  assert.ok(!s12.some((l) => /plafond du crédit/.test(l)));
});

test('projet complet SANS pièces : sortie identique à BANQUE-TRESORERIE-1 seule (12 sections, section 12 d’origine)', () => {
  const p = conv(ENTREE);
  const d = dossierBanqueDepuisProjet(p, EDITE);
  const avant = JSON.stringify(d);
  for (const o of [{}, { pieces: {} }, { pieces: null }, { dateDemarrage: null }]) assert.equal(JSON.stringify(dossierBanqueDepuisProjet(p, EDITE, o)), avant, JSON.stringify(o));
  assert.equal(d.sections.length, 12);
  assert.deepEqual(puces12(d).slice(-PIECES_BANCAIRES_NON_PRODUITES.length), [...PIECES_BANCAIRES_NON_PRODUITES]);
  assert.ok(!d.manques.some((m) => /Plan de financement|Trésorerie de l’opération|Apport en fonds propres et plafond/.test(m)));
  assert.deepEqual(ligne(tableau(d, /^7\./, 'Indicateurs du comité de crédit'), 'Pré-commercialisation').slice(1, 3), ['non renseignée', 'non modélisée par le moteur ; taux déclaré non renseigné']);
  assert.equal(ligne(tableau(d, /^7\./, 'Indicateurs du comité de crédit'), 'Fonds propres / prix de revient')[1], 'non renseignés'); // accord autorisé par Albé (08/12, 18 h 20)
  assert.doesNotMatch(textesDuDocument(d).join('\n'), /Annexe A|déclaré par l’utilisateur/);
});

test('projet incomplet + pièces : aucun montant calculé inventé ; manques du financement en section 12 ; repli « déclaré »', () => {
  const p = conv({ sdp_m2: 800, foncier_eur: 400000 });
  assert.equal(p.bilan?.etat, 'partiel');
  const d = dossierBanqueDepuisProjet(p, EDITE, { pieces: { ...TOUTES, reservationsPctCa: 30 } });
  // Sections 1 à 11 : aucun montant en euros (ni calculé, ni déclaré).
  assert.doesNotMatch(texteSections(d, 0, 11), /\d\s?€/);
  assert.match(texteSections(d, 6, 7), /Plan de financement \(fonds propres, crédit, besoin de trésorerie, TRI\) : non renseigné/);
  assert.ok(section(d, /^9\./).elements.some((e) => e.type === 'paragraphe' && e.texte === 'Planning : non renseigné.'));
  assert.ok(vigilance(d).includes('Pré-commercialisation : part du chiffre d’affaires de 30 % (déclaré par l’utilisateur, annexe A ; taux non calculable sans bilan complet), en dessous du seuil de vigilance Mimmoza de 40 %.'));
  const s12 = puces12(d);
  assert.equal(new Set(s12).size, s12.length);
  assert.ok(s12.includes('Plan de financement et trésorerie : non renseignés (bilan détaillé non calculé)'));
  // Annexe A : montants DÉCLARÉS seulement, taux non calculé, repli sur la part déclarée.
  const a = texteSections(d, 12, 13);
  assert.match(a, /802 468 €/);
  assert.match(a, /Taux de pré-commercialisation calculé\nnon calculé/);
  assert.match(a, /appliqué à la part du chiffre d’affaires déclarée \(déclaré, taux non calculé\) : inférieure au seuil/);
  assert.doesNotMatch(a, /à une exception près/);
  assert.deepEqual(d.sections.slice(12).map((s) => s.titre), [TITRE_SECTION_PIECES, TITRE_SECTION_PORTEUR, TITRE_SECTION_GARANTIES]); // BANQUE-GARANTIES-1
  // Bilan complet sans données d'entrée transmises + pièces : trésorerie non renseignée, dite une fois en section 12.
  // BANQUE-FUSION-5 : cas d'une sortie SANS trésorerie transmise = moteur de main (conversations enregistrées).
  assert.deepEqual(SORTIE_MAIN.entree, ENTREE);
  const sansEntrees = convSortie(SORTIE_MAIN.sortie);
  const d2 = dossierBanqueDepuisProjet({ ...sansEntrees, bilan: { ...sansEntrees.bilan!, chiffresEntree: null } }, EDITE, { pieces: TOUTES });
  assert.equal(puces12(d2).filter((l) => /^Trésorerie de l’opération .* non renseignée \(données d’entrée du bilan non transmises\)$/.test(l)).length, 1);
  assert.equal(ligne(tableau(d2, /^7\./, 'Indicateurs du comité de crédit'), 'Fonds propres / prix de revient')[1], 'non renseignés', 'pas de ratio sans trésorerie rejouée'); // accord autorisé par Albé (08/12, 18 h 20)
  // BANQUE-FUSION-5 : sortie actuelle (trésorerie TRANSMISE par l'outil), données d'entrée absentes : valeurs transmises,
  // dites non contrôlées par recalcul ; aucune ligne « trésorerie non renseignée » en section 12.
  const avecT = conv(ENTREE);
  const d3 = dossierBanqueDepuisProjet({ ...avecT, bilan: { ...avecT.bilan!, chiffresEntree: null } }, EDITE, { pieces: TOUTES });
  assert.equal(puces12(d3).filter((l) => /^Trésorerie de l’opération .* non renseignée/.test(l)).length, 0);
  assert.ok(textesDuDocument(d3).some((x) => /contrôle par recalcul non effectué \(données d’entrée du bilan non transmises\)/.test(x)));
});
