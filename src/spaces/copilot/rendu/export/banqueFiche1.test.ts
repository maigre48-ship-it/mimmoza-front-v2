// src/spaces/copilot/rendu/export/banqueFiche1.test.ts
// BANQUE-FICHE-1 (lot BANQUE-002, 08/12/2026) — fiche de synthèse du comité en tête du dossier de financement (une page,
// non numérotée), questions ouvertes devenues constats, renvoi en tête de la section 10, pré-dossier, sommaire.
// Données FICTIVES (urbanisme, marché DVF « Ville-Moyenne », bilan = vraie sortie du moteur unique, pièces déclarées).
// Sous Windows : node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/banqueFiche1.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { Packer } from 'docx';
import { calculateChatBilan } from '../../../../../supabase/functions/_shared/finance/chatBilan.ts';
import { construireEtudeMarche } from '../../../../../supabase/functions/_shared/marche/etudeMarche.ts';
import { SOURCE_FICTIVE, VILLE_MOYENNE_FICTIVE, villeMoyenneFictive } from '../../../../../supabase/functions/_shared/marche/__fixtures__/dvf-fictif.ts';
import type { BlocContraintesReglementaires } from '../../../../../supabase/functions/_shared/conversation/blocs.ts';
import { donneesProjetDepuisConversation, type DonneesProjet, type MessageProjet } from './donneesProjet.ts';
import { CONSTAT_BASE_PRIX_MARCHE, CONSTAT_BASE_PRIX_VIGILANCE, constatDepuisQuestion, DECISION_CONSTAT_BASE_PRIX, DECISION_ECLN_PAR_DEFAUT, dossierBanqueDepuisProjet, RENVOI_HYPOTHESES, TITRE_PRE_DOSSIER } from './dossierBanque.ts';
// BANQUE-REPRISE-1 : chaque décision « À VALIDER PAR ALBÉ » est vérifiée allumée ET éteinte (sortie d'avant).
import { DECISION_RAPPROCHEMENT_CREDIT } from './dossierBanqueFinancement.ts';
import { ficheComite, pointsDeVigilanceFiche, POINTS_FICHE_MAX, sansQuestionOuverte, textesFiche, TITRE_FICHE_COMITE } from './ficheComite.ts';
import { textesDuDocument, textesDuDocumentComplet, type DocumentExport, type SectionDocument } from './documentExport.ts';
import { construirePdfDocument, MARQUE_FICHE } from './documentExportPdf.ts';
import { construireWordDocument } from './documentExportWord.ts';
import { TITRE_COUVERTURE } from './couverture.ts';
import { PIECES, type PiecesDeclarees } from './piecesDeclarees.ts';

const EDITE = '2026-12-08';
const URBA: BlocContraintesReglementaires = {
  type: 'contraintes_reglementaires', titre: 'Urbanisme — 64999000AB0123, Villefictive', zone: 'UB', document: 'PLU de Villefictive (FICTIF), approuvé le 01/01/2020',
  statutGlobal: 'a_verifier_professionnel', messageStatut: 'Synthèse indicative avec 1 point(s) non résolu(s) : à vérifier par un professionnel avant toute décision.',
  regles: [
    { libelle: 'Hauteur maximale', valeur: '12 m à l’égout', statut: 'lue', source: 'Règlement du PLU (FICTIF)', reference: 'Article UB 10, p. 29' },
    { libelle: 'Recul sur voie', valeur: '5 m ou alignement', statut: 'ambigue', source: 'Règlement du PLU (FICTIF)', reference: 'Article UB 6, p. 26' },
  ],
  risques: [
    { libelle: 'Retrait-gonflement des argiles', valeur: 'Exposition moyenne', statut: 'constate', source: 'Géorisques', date: 'consulté le 02/12/2026' },
    { libelle: 'Radon', valeur: 'Donnée non renvoyée', statut: 'non_verifie', source: 'Géorisques', date: null },
  ],
  enveloppe: { empriseMax: { valeur: 725, unite: 'M2', source: 'calcule', ref: 'x#e' }, hauteurMaxM: 12, niveaux: 4, surfacePlancherBrute: { valeur: 2900, unite: 'M2', source: 'calcule', ref: 'x#sdp' }, limitantes: ['Emprise limitée à 50 % du terrain.'] },
  nonResolues: ['Recul sur voie : deux valeurs selon la voie.'], lienCarte: null, dateConsultation: '02/12/2026',
};
const urbanisme = (): MessageProjet => ({ role: 'assistant', text: 'Synthèse.', status: 'complete', createdAt: '2026-12-02T10:00:00Z', toolCalls: [{ id: 'u', name: 'synthese_urbanisme', status: 'success', output: { status: 'ok', source: 'synthese_urbanisme', data: {
  version: 'urba-2', parcelle: { idu: '64999000AB0123', commune: 'Villefictive', code_insee: '64999', surface_m2: 1450, lat: 43.3, lon: -1.5 },
  sources: [{ nom: 'Géoportail de l’urbanisme (FICTIF)', date: '2026-11-30', url: null }], mention: 'Synthèse indicative.', bloc_affichage: URBA } } }] });
const marche = (): MessageProjet => {
  const c = VILLE_MOYENNE_FICTIVE;
  const etude = construireEtudeMarche(villeMoyenneFictive(), { centre: { lat: c.lat, lon: c.lon }, centreOrigine: 'point', rayonM: 1000, mois: 24, aujourdhui: '2026-12-02', moisDisponibles: 72,
    commune: { insee: c.insee, nom: c.nom }, source: SOURCE_FICTIVE });
  return { role: 'assistant', text: 'Marché.', status: 'complete', createdAt: '2026-12-02T10:05:00Z', toolCalls: [{ id: 'm', name: 'get_dvf_comparables', status: 'success',
    output: { status: 'ok', source: 'dvf-comparables-v1', data: { empty: false, etude: JSON.parse(JSON.stringify(etude)) } } }] };
};
const ENTREE = { titre: 'Résidence des Tilleuls (FICTIF)', sdp_m2: 1200, prix_vente_m2_eur: 5200, foncier_eur: 900000, cout_travaux_eur_m2_sdp: 1900 };
const bilan = (e: Record<string, unknown> = ENTREE): MessageProjet => ({ role: 'assistant', text: 'Bilan.', status: 'complete', createdAt: '2026-12-02T10:10:00Z',
  toolCalls: [{ id: 'b', name: 'calculer_bilan_financier', status: 'success', output: JSON.parse(JSON.stringify(calculateChatBilan(e))) }] });
const Q: MessageProjet = { role: 'user', text: 'Prépare le dossier banque.' };
const complet = (): DonneesProjet => donneesProjetDepuisConversation([Q, urbanisme(), marche(), bilan()]);
const partiel = (): DonneesProjet => donneesProjetDepuisConversation([Q, bilan({ sdp_m2: 800, foncier_eur: 400000 })]);
const TOUTES: PiecesDeclarees = {
  foncierNature: 'compromis', foncierDateSignature: '2026-10-15', foncierPrix: 913579, foncierConditions: 'Obtention du permis de construire définitif ; financement', foncierDateLimite: '2027-06-30',
  permisStatut: 'obtenu', permisDateDepot: '2026-06-01', permisDateObtention: '2026-11-02', permisNumero: 'PC 064 999 26 X0042', permisDateAffichage: '2026-11-05', recoursStatut: 'aucun_recours_connu',
  reservationsNombre: 7, reservationsMontant: 1357911, gfaStatut: 'demandee', gfaGarant: 'Banque Fictive du Sud',
  promoteurSociete: 'Promotion Fictive SAS', promoteurForme: 'SAS', promoteurAnnees: 12, promoteurDirigeants: 'Paul Exemple (président)',
  sccvNom: 'SCCV Les Tilleuls Fictifs', contactNom: 'Jeanne Exemple', contactTelephone: '05 00 00 00 00', contactEmail: 'contact@exemple.invalid',
  dateDemarrage: '2027-03-01', apportFondsPropres: 802468, creditSollicite: 3197531, declareLe: Object.fromEntries(PIECES.map((p) => [p.cle, EDITE])),
};
type Tableau = Extract<DocumentExport['sections'][number]['elements'][number], { type: 'tableau' }>;
const section = (d: DocumentExport, re: RegExp) => { const s = d.sections.find((x) => re.test(x.titre)); assert.ok(s, String(re)); return s!; };
const tab = (s: SectionDocument, titre?: string): Tableau => { const t = s.elements.find((e) => e.type === 'tableau' && (titre === undefined || e.titre === titre)); assert.ok(t && t.type === 'tableau', titre); return t as Tableau; };
const ligne = (t: { lignes: readonly (readonly string[])[] }, debut: string) => { const l = t.lignes.find((x) => x[0].startsWith(debut)); assert.ok(l, debut); return l!; };
const vigilance = (d: DocumentExport) => section(d, /^11\./).elements.flatMap((e) => (e.type === 'puces' ? [...e.items] : []));
const puces = (s: SectionDocument) => s.elements.flatMap((e) => (e.type === 'puces' ? [...e.items] : []));
// « purge des recours » (nom) existe dans des libellés verrouillés des lots précédents (phase du moteur, pièce non produite) :
// le dossier ne dit jamais « purgé » ; la fiche ne contient même pas « purge ».
const INTERDITS = /\bconformes?\b|\bpurgée?s?\b|norme bancaire/i;
const pagesPdf = (d: DocumentExport) => { const pdf = construirePdfDocument(d); return { pdf, pages: Array.from({ length: pdf.getNumberOfPages() }, (_, i) => (pdf.internal as unknown as { pages: string[][] }).pages[i + 1].join('\n')) }; };

test('fiche complète (avec pièces) : demande et porteur déclarés, chiffres repris de la synthèse, feux, pièces, 3 à 5 points repris de la section 11', () => {
  const d = dossierBanqueDepuisProjet(complet(), EDITE, { pieces: TOUTES, dateDemarrage: TOUTES.dateDemarrage });
  const f = d.fiche!;
  assert.ok(f);
  assert.equal(f.titre, TITRE_FICHE_COMITE);
  assert.equal(d.sections.length, 15, 'fiche hors des sections numérotées (12 + annexes A, B et C — BANQUE-GARANTIES-1)');
  assert.ok(!d.sections.some((s) => s.titre === TITRE_FICHE_COMITE));
  const dem = tab(f, 'Demande et porteur');
  assert.deepEqual(dem.lignes[0], ['Crédit sollicité', '3 197 531 € (déclaré)', 'Société de promotion', 'Promotion Fictive SAS (déclarée)'], 'forme SAS déjà dans la raison sociale : non répétée');
  assert.deepEqual(dem.lignes[1], ['Apport en fonds propres', '802 468 € (déclaré)', 'SCCV de l’opération', 'SCCV Les Tilleuls Fictifs (déclarée)']);
  // BANQUE-DECISIONS-1 (À VALIDER PAR ALBÉ) : 3e ligne = encours maximal CALCULÉ (section 7) et écart au crédit sollicité.
  if (DECISION_RAPPROCHEMENT_CREDIT) {
    assert.deepEqual(dem.lignes[2], ['Encours maximal calculé', `${ligne(tab(section(d, /^7\./), 'Plan de financement — ressources et besoin de trésorerie'), 'Crédit d’accompagnement — encours maximal')[1]} (section 7)`, 'Écart au crédit sollicité', '+136,9 %, au-delà du seuil de 20 %']);
    assert.equal(dem.lignes.length, 3, 'aucune durée déclarée : pas de ligne de durée');
  } else assert.equal(dem.lignes.length, 2, 'aucune durée déclarée : pas de ligne');
  // Opération et chiffres clés : valeurs IDENTIQUES au tableau de synthèse (section 1) et au résultat de la section 7.
  const op = tab(f, 'Opération et chiffres clés'), syn = tab(section(d, /^1\./)), res = tab(section(d, /^7\./), 'Résultat');
  assert.deepEqual(op.lignes.map((l) => l[1]), ['Villefictive', '64999000AB0123', '1 200 m²', '1 020 m²', ligne(syn, 'Nombre de logements')[1]]);
  assert.equal(ligne(op, 'Commune')[3], ligne(res, 'Chiffre d’affaires HT')[1]);
  assert.equal(ligne(op, 'Parcelle')[3], ligne(res, 'Chiffre d’affaires TTC')[1]);
  assert.equal(ligne(op, 'Surface de plancher')[3], ligne(res, 'Coût total HT')[1]);
  assert.equal(ligne(op, 'Surface habitable')[3], ligne(res, 'Résultat avant impôt')[1]);
  assert.equal(ligne(op, 'Nombre de logements')[3], ligne(syn, 'Marge sur chiffre')[1]);
  assert.equal(ligne(op, 'Nombre de logements')[3], '4,8 %');
  // Indicateurs : valeurs de la section 7, feux selon les seuils de vigilance Mimmoza.
  const ind = tab(f, 'Indicateurs du comité'), ind7 = tab(section(d, /^7\./), 'Indicateurs du comité de crédit');
  assert.equal(ind.colonneFeu, 3);
  assert.deepEqual(ligne(ind, 'Marge').slice(1), [ligne(ind7, 'Marge')[1], '8 % minimum', 'sous le seuil de vigilance Mimmoza']);
  assert.deepEqual(ligne(ind, 'Fonds propres').slice(1), [ligne(ind7, 'Fonds propres')[1], '10 % minimum', 'au-dessus du seuil de vigilance Mimmoza']);
  assert.deepEqual(ligne(ind, 'Pré-commercialisation').slice(1), [ligne(ind7, 'Pré-commercialisation')[1], '40 % minimum', 'sous le seuil de vigilance Mimmoza']);
  // BANQUE-DECISIONS-1 (À VALIDER PAR ALBÉ) : repère ECLN par défaut — parcelle FICTIVE dans les Pyrénées-Atlantiques (64999),
  // pas de neuf DVF : l'écart se lit au repère départemental du neuf, seuil +15 %. Fusion avec BANQUE-COHERENCE-1 : le repère
  // est lu pour le type du PROGRAMME (collectif → appartements, ECLN 64) et non plus pour le type majoritaire des ventes
  // (maisons : « +29,4 % … maisons neuves réservées », au-dessus du seuil) → +8,2 %, sous le seuil de +15 %.
  const indEcln = DECISION_ECLN_PAR_DEFAUT ? ind : tab(dossierBanqueDepuisProjet(complet(), EDITE, { pieces: TOUTES, dateDemarrage: TOUTES.dateDemarrage, repereEcln: true }).fiche!, 'Indicateurs du comité');
  assert.equal(ligne(indEcln, 'Prix de sortie')[1], '+8,2 % par rapport à la moyenne départementale ECLN 2026-T3, appartements neufs réservés — repère moins précis que des ventes autour de la parcelle, base du prix non précisée');
  assert.deepEqual(ligne(indEcln, 'Prix de sortie').slice(2), ['+15 % maximum (neuf)', 'sous le seuil de vigilance Mimmoza']);
  // Ancienne sortie (repère désactivé) : écart à l'ancien, seuil +30 %. BANQUE-COHERENCE-1 : programme collectif comparé aux
  // maisons faute d'appartements publiés → substitution DITE (AVANT : « +106,8 % par rapport à l’ancien (neuf non
  // disponible), base du prix non précisée », type de bien tu).
  const indSans = tab(dossierBanqueDepuisProjet(complet(), EDITE, { pieces: TOUTES, dateDemarrage: TOUTES.dateDemarrage, repereEcln: false }).fiche!, 'Indicateurs du comité');
  assert.equal(ligne(indSans, 'Prix de sortie')[1], '+106,8 % par rapport à l’ancien, maisons faute de ventes d’appartements (neuf non disponible), base du prix non précisée');
  assert.deepEqual(ligne(indSans, 'Prix de sortie').slice(2), ['+30 % maximum (ancien)', 'au-dessus du seuil de vigilance Mimmoza']);
  // BANQUE-COHERENCE-1 : ligne ajoutée (avant le prix de sortie) — hypothèse de rythme de ventes du calcul face aux réservations
  // constatées (7 réservations, 25,6 % du CA TTC) : 54,2 % supposés au démarrage des travaux, écart de 28,6 points > 10.
  assert.deepEqual(ligne(ind, 'Ventes supposées').slice(1), ['54,2 %', 'constaté + 10 points maximum', 'écart de 28,6 points : au-dessus du seuil de vigilance Mimmoza']);
  assert.deepEqual(indEcln.feux, ['vigilance', 'favorable', 'vigilance', 'vigilance', 'favorable']);
  if (!DECISION_ECLN_PAR_DEFAUT) assert.deepEqual(ind, indSans, 'défaut = sans repère ECLN (décision non allumée)');
  assert.deepEqual(indSans.feux, ['vigilance', 'favorable', 'vigilance', 'vigilance', 'vigilance']);
  // Pièces : déclaré ; date indicative de fin des délais (affichage 05/11 + 2 mois ; obtention 02/11 + 3 mois → 02/02/2027).
  const pc = tab(f, 'État des pièces');
  assert.deepEqual(pc.lignes.map((l) => l[1]), ['déclarée', 'déclaré', 'déclarée', 'déclarées']);
  assert.equal(ligne(pc, 'Permis')[2], 'Obtenu le 02/11/2026 ; date indicative de fin des délais de recours et de retrait : 02/02/2027 (attestation de non-recours à joindre)');
  assert.equal(ligne(pc, 'Maîtrise')[2], 'Compromis (promesse synallagmatique) de vente, signé le 15/10/2026');
  assert.equal(ligne(pc, 'Garantie')[2], 'Demandée — Banque Fictive du Sud');
  assert.equal(ligne(pc, 'Préventes')[2], '7 réservations, 1 357 911 € TTC');
  // Points de vigilance : 3 à 5, tous REPRIS de la section 11 (aucun créé).
  const pts = puces(f), v11 = vigilance(d);
  assert.ok(pts.length >= 3 && pts.length <= POINTS_FICHE_MAX, `${pts.length} points`);
  for (const p of pts) assert.ok(v11.map(sansQuestionOuverte).includes(p), p);
  assert.match(pts[0], /^Prix de vente \(5 200 €\/m² SHAB\) : base de prix non précisée — à confirmer avant envoi/);
  assert.ok(pts.some((p) => /^Indicateurs : marge de 4,8 %/.test(p)));
  // Sommaire : fiche, 12 sections, annexes.
  assert.deepEqual(d.sommaire, [TITRE_FICHE_COMITE, ...d.sections.map((s) => s.titre)]);
  assert.equal(d.sommaire!.length, 16); // BANQUE-GARANTIES-1 : + annexe C « Garanties »
});

test('fiche sans pièces : tout « non déclaré », indicateurs non renseignés au gris, aucune annexe citée ; sortie stable', () => {
  const d = dossierBanqueDepuisProjet(complet(), EDITE);
  const f = d.fiche!;
  assert.equal(d.sections.length, 12);
  assert.deepEqual(tab(f, 'Demande et porteur').lignes, [['Crédit sollicité', 'non déclaré', 'Société de promotion', 'non déclarée'], ['Apport en fonds propres', 'non déclaré', 'SCCV de l’opération', 'non déclarée']]);
  const pc = tab(f, 'État des pièces');
  assert.deepEqual(pc.lignes.map((l) => l.slice(1)), [['non déclarée', '—'], ['non déclaré', '—'], ['non déclarée', '—'], ['non déclarées', '—']]);
  assert.deepEqual(pc.feux, ['vigilance', 'vigilance', 'vigilance', 'vigilance']);
  const ind = tab(f, 'Indicateurs du comité');
  assert.deepEqual(ligne(ind, 'Fonds propres').slice(1), ['non renseignés', '10 % minimum', 'non renseigné']);
  assert.deepEqual(ligne(ind, 'Pré-commercialisation').slice(1), ['non renseignée', '40 % minimum', 'non renseigné']);
  // Fusion BANQUE-DECISIONS-1 × BANQUE-COHERENCE-1 : repère ECLN par défaut lu pour le type du programme (appartements) →
  // écart de +8,2 %, sous le seuil de +15 % (AVANT : écart à l'ancien au-dessus du seuil, feu « vigilance »).
  assert.deepEqual(ind.feux, DECISION_ECLN_PAR_DEFAUT ? ['vigilance', 'neutre', 'neutre', 'favorable'] : ['vigilance', 'neutre', 'neutre', 'vigilance']);
  assert.deepEqual(tab(dossierBanqueDepuisProjet(complet(), EDITE, { repereEcln: false }).fiche!, 'Indicateurs du comité').feux, ['vigilance', 'neutre', 'neutre', 'vigilance']);
  const t = textesFiche(f).join('\n');
  assert.doesNotMatch(t, /annexe/i);
  assert.doesNotMatch(t, /\(déclaré/);
  assert.equal(d.sommaire!.at(-1), '12. Données manquantes');
  const avant = JSON.stringify(d);
  for (const o of [{ pieces: {} }, { pieces: null }, { dateDemarrage: null }, { dateDemarrage: 'mars 2027' }]) assert.equal(JSON.stringify(dossierBanqueDepuisProjet(complet(), EDITE, o)), avant);
});

test('projet incomplet (bilan partiel, sans parcelle) : « Pré-dossier de financement » en titre et sur la couverture, fiche sans montant', () => {
  const p = partiel();
  assert.equal(p.bilan?.etat, 'partiel');
  const d = dossierBanqueDepuisProjet(p, EDITE);
  assert.match(d.titre, /^Pré-dossier de financement — /);
  assert.equal(d.couverture!.titre, TITRE_PRE_DOSSIER);
  assert.equal(d.sujet, 'Dossier de financement', 'le reste ne change pas');
  assert.match(d.nomFichier, /^dossier-financement-/);
  assert.equal(d.sections.length, 12);
  const f = d.fiche!;
  assert.match(textesFiche(f)[1], /pré-dossier de financement · édition du 08\/12\/2026$/);
  const op = tab(f, 'Opération et chiffres clés');
  assert.deepEqual(op.lignes.map((l) => l[3]), ['non renseigné', 'non renseigné', 'non renseigné', 'non renseigné', 'non renseignée']);
  assert.deepEqual(op.lignes.map((l) => l[1]).slice(0, 2), ['non renseignée', 'non renseignée']);
  assert.deepEqual(tab(f, 'Indicateurs du comité').feux, ['neutre', 'neutre', 'neutre', 'neutre']);
  assert.doesNotMatch(textesFiche(f).join('\n'), /\d\s?€/, 'aucun montant inventé');
  // Constat « à compléter avant envoi » (question du moteur) en section 11 et en tête des points de la fiche.
  assert.match(vigilance(d)[0], /^Bilan : calcul non abouti, donnée\(s\) à fournir \(.+\) — à compléter avant envoi\.$/);
  assert.equal(puces(f)[0], vigilance(d)[0]);
  // Pré-dossier seulement quand NI bilan complet NI parcelle.
  assert.match(dossierBanqueDepuisProjet(donneesProjetDepuisConversation([Q, urbanisme(), bilan({ sdp_m2: 800, foncier_eur: 400000 })]), EDITE).titre, /^Dossier de financement — /, 'parcelle connue');
  assert.match(dossierBanqueDepuisProjet(donneesProjetDepuisConversation([Q, bilan()]), EDITE).titre, /^Dossier de financement — /, 'bilan complet');
  assert.equal(dossierBanqueDepuisProjet(complet(), EDITE).couverture!.titre, TITRE_COUVERTURE);
  assert.match(pagesPdf(d).pages[0], /PR\S*-DOSSIER DE FINANCEMENT/, 'couverture PDF');
});

test('aucune question ouverte : ni « Point à confirmer » en synthèse, ni question du moteur ; constat en section 11 et dans la fiche', () => {
  const p = complet();
  assert.match(p.bilan!.question!, /TTC .* ou HT \?$/, 'le moteur pose bien la question');
  const d = dossierBanqueDepuisProjet(p, EDITE, { pieces: TOUTES });
  const tout = textesDuDocumentComplet(d);
  assert.ok(!tout.some((t) => t.includes(p.bilan!.question!)), 'question du moteur jamais reprise');
  assert.ok(!tout.some((t) => /Point à confirmer|Question en attente/.test(t)));
  assert.ok(!section(d, /^1\./).elements.some((e) => e.type === 'encadre'), 'synthèse sans encadré de question');
  for (const re of [/^1\./, /^7\./]) assert.doesNotMatch(textesDuDocument({ ...d, sections: [section(d, re)], manques: [], legende: undefined }).join('\n'), /\?/, String(re));
  assert.doesNotMatch(textesFiche(d.fiche!).join('\n'), /\?/);
  assert.equal(vigilance(d)[0], 'Prix de vente (5 200 €/m² SHAB) : base de prix non précisée — à confirmer avant envoi (le calcul le retient TTC, TVA 20 %).');
  assert.equal(constatDepuisQuestion(p.bilan!), vigilance(d)[0]);
  // BANQUE-DECISIONS-1 (À VALIDER PAR ALBÉ) : l'ancien seul « ? » restant (écart de prix de sortie, « TTC ou HT ? ») est
  // devenu un constat dans les sections 5 et 11 : plus AUCUN « ? » dans tout le dossier (sections, fiche, annexes), hors
  // adresses web (un « ? » d'adresse, ex. la source SDES citée en section 5, n'est pas une question).
  if (!DECISION_CONSTAT_BASE_PRIX) {
    // Décision non allumée (sortie d'avant) : seul « ? » restant, la phrase de l'écart de prix de sortie (« TTC ou HT ? »).
    for (const t of textesDuDocument(d).filter((x) => x.replace(/https?:\/\/\S+/g, '').includes('?'))) assert.match(t, /TTC ou HT \?/, t);
  } else {
    assert.ok(!textesDuDocumentComplet(d).some((t) => t.replace(/https?:\/\/\S+/g, '').includes('?')), 'aucun « ? » dans le dossier (hors adresses web)');
    assert.ok(textesDuDocument(d).some((t) => t.includes(`(${CONSTAT_BASE_PRIX_MARCHE})`)), 'section 5 : constat');
    // Fusion avec BANQUE-COHERENCE-1 : par défaut (repère ECLN des appartements) l'écart est sous le seuil, il n'y a pas de point
    // de vigilance « prix de sortie » ; le constat de base s'y lit quand l'écart dépasse le seuil (repère désactivé : ancien).
    const dAncien = dossierBanqueDepuisProjet(p, EDITE, { pieces: TOUTES, repereEcln: false });
    assert.ok(vigilance(dAncien).some((t) => t.includes(`(${CONSTAT_BASE_PRIX_VIGILANCE})`)), 'section 11 : constat');
    assert.ok(!textesDuDocumentComplet(dAncien).some((t) => t.replace(/https?:\/\/\S+/g, '').includes('?')), 'aucun « ? » (repère désactivé)');
  }
  const dp = dossierBanqueDepuisProjet(partiel(), EDITE);
  assert.ok(!textesDuDocumentComplet(dp).some((t) => t.includes(partiel().bilan!.question!) || /\?/.test(t)));
  assert.ok(section(dp, /^7\./).elements.some((e) => e.type === 'encadre' && e.lignes.includes('Données à compléter avant envoi du dossier (section 11).')));
  assert.equal(constatDepuisQuestion({ ...p.bilan!, question: 'Quel taux de TVA retenez-vous ?' }), 'Bilan : une précision demandée par le calcul est restée sans réponse dans la conversation — à confirmer avant envoi.');
  assert.equal(constatDepuisQuestion({ ...p.bilan!, question: null }), null);
  assert.equal(sansQuestionOuverte('base du prix retenu non précisée : TTC ou HT ? comparé tel quel'), 'base du prix retenu non précisée, comparé tel quel');
});

test('section 10 gardée (test DOSSIER-BANQUE-1) avec un renvoi court en tête ; points de la fiche : 5 au plus, par priorité, jamais créés', () => {
  const d = dossierBanqueDepuisProjet(complet(), EDITE);
  const s10 = section(d, /^10\./);
  assert.equal(s10.titre, '10. Hypothèses et provenance des données');
  assert.deepEqual(s10.elements[0], { type: 'paragraphe', ton: 'discret', texte: RENVOI_HYPOTHESES });
  assert.ok(s10.elements.some((e) => e.type === 'tableau'));
  const v = ['Urbanisme : 2 point(s) non résolu(s).', 'Risque constaté : argiles', 'Hypothèses : 26 valeur(s)', 'Indicateurs : marge de 4,8 %', 'Sensibilités : 3 scénario(s)', 'Bilan : Frais bancaires — poste à 0 € dans le bilan — à chiffrer.', 'Divers'];
  assert.deepEqual(pointsDeVigilanceFiche(v), ['Indicateurs : marge de 4,8 %', 'Sensibilités : 3 scénario(s)', 'Risque constaté : argiles', 'Bilan : Frais bancaires — poste à 0 € dans le bilan — à chiffrer.', 'Urbanisme : 2 point(s) non résolu(s).']);
  assert.deepEqual(pointsDeVigilanceFiche(v.slice(0, 2)), ['Risque constaté : argiles', 'Urbanisme : 2 point(s) non résolu(s).']);
  const f = ficheComite({ titreProjet: 'Essai', editeLe: EDITE, synthese: [], indicateurs: null, ecart: null, alerteEcart: null, prixRetenu: null, pieces: {}, vigilance: ['Urbanisme : avis conforme de l’ABF'], dateCalcul: null, annexes: false });
  assert.deepEqual(puces(f), ['Urbanisme : accord de l’ABF']);
});

test('aucun mot interdit ni nom interne dans la fiche, le sommaire et le dossier (5 variantes)', () => {
  const variantes = [
    dossierBanqueDepuisProjet(complet(), EDITE), dossierBanqueDepuisProjet(complet(), EDITE, { pieces: TOUTES }), dossierBanqueDepuisProjet(partiel(), EDITE),
    dossierBanqueDepuisProjet(partiel(), EDITE, { pieces: { ...TOUTES, reservationsPctCa: 30, recoursStatut: 'recours' } }), dossierBanqueDepuisProjet(donneesProjetDepuisConversation([Q, marche()]), EDITE),
  ];
  for (const d of variantes) {
    assert.doesNotMatch(textesDuDocumentComplet(d).join('\n'), INTERDITS);
    assert.doesNotMatch(textesFiche(d.fiche!).join('\n'), /purg|\.(?:tsx?|mjs|json)\b|\b[a-z]+_[a-z0-9_]+\b|moteur de bilan|\bAlb[ée]\b/);
  }
  const f4 = variantes[3].fiche!;
  assert.match(ligne(tab(f4, 'État des pièces'), 'Permis')[2], /Recours déposé$/);
  assert.deepEqual(ligne(tab(f4, 'Indicateurs du comité'), 'Pré-commercialisation').slice(1), ['30 % (déclaré, taux non calculé)', '40 % minimum', 'sous le seuil de vigilance Mimmoza']);
});

test('PDF : la fiche tient sur UNE page, juste après la couverture et avant le titre et la section 1 ; Word : fiche en tête avec feux', async () => {
  for (const [nom, d] of [['avec pièces', dossierBanqueDepuisProjet(complet(), EDITE, { pieces: TOUTES, dateDemarrage: TOUTES.dateDemarrage })],
    ['sans pièces', dossierBanqueDepuisProjet(complet(), EDITE)], ['pré-dossier', dossierBanqueDepuisProjet(partiel(), EDITE)]] as const) {
    const { pdf, pages } = pagesPdf(d);
    assert.equal(pdf.getNumberOfPages(), construirePdfDocument({ ...d, fiche: undefined }).getNumberOfPages() + 1, `${nom} : une page de plus exactement`);
    const marque = (p: string) => p.includes(MARQUE_FICHE.slice(0, 7)) && /FICHE COMIT/.test(p);
    assert.ok(marque(pages[1]) && /Fiche de synth/.test(pages[1]), `${nom} : fiche en page 2`);
    assert.match(pages[1], /Montants : calcul Mimmoza/, `${nom} : dernière ligne de la fiche sur la même page (aucun débordement)`);
    assert.doesNotMatch(pages[1], /Lecture du document|Sommaire/, `${nom} : rien du corps sur la page de la fiche`);
    assert.ok(!marque(pages[2]) && !/Montants : calcul Mimmoza|Principaux points de vigilance/.test(pages[2]), `${nom} : rien de la fiche en page 3`);
    assert.ok(pages[2].indexOf('Sommaire') > pages[2].indexOf('Lecture du document') && pages[2].indexOf('Lecture du document') > 0, `${nom} : légende puis sommaire en page 3`);
  }
  const d = dossierBanqueDepuisProjet(complet(), EDITE, { pieces: TOUTES });
  assert.match(pagesPdf({ ...d, couverture: undefined }).pages[0], /Fiche de synth/, 'sans couverture : fiche en page 1');
  const xml = await (await JSZip.loadAsync(await Packer.toBuffer(construireWordDocument(d)))).file('word/document.xml')!.async('string');
  const iFiche = xml.indexOf('Fiche de synthèse pour le comité de crédit'), iTitre = xml.indexOf('Dossier de financement — '), iS1 = xml.lastIndexOf('1. Synthèse');
  assert.ok(iFiche > 0 && iFiche < iTitre && iTitre < iS1, `${iFiche} ${iTitre} ${iS1}`);
  assert.match(xml, /<w:pageBreakBefore\/>/);
  assert.ok(xml.includes('w:val="B45309"') && xml.includes('w:val="15803D"'), 'feux colorés');
  assert.ok(xml.includes('Sommaire'));
});
