// src/spaces/copilot/rendu/export/banqueCoherence1.test.ts
// BANQUE-COHERENCE-1 (nuit du 11 au 12/12/2026) — incohérences relevées par la recette navigateur du dossier banque sur le
// projet FICTIF « Résidence des Tilleuls » : (1) deux taux de commercialisation (17,2 % constaté, 54,2 % supposés par le
// calcul) ; (2) planning qui démarre en mars 2026 alors que le compromis est signé le 15/10/2026 ; (3) prix d'un collectif
// comparé à la médiane des MAISONS ; (4) une même donnée sourcée différemment dans le PDF et le classeur ; (5) prix
// d'équilibre des libres sans base. Données FICTIVES (bilan = vraie sortie du moteur unique, marché « Ville-Moyenne » FICTIF).
// Sous Windows : node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/banqueCoherence1.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateChatBilan } from '../../../../../supabase/functions/_shared/finance/chatBilan.ts';
import { construireEtudeMarche } from '../../../../../supabase/functions/_shared/marche/etudeMarche.ts';
import { blocDepuisEtude } from '../../../../../supabase/functions/_shared/marche/blocEtudeMarche.ts';
import { SOURCE_FICTIVE, VILLE_MOYENNE_FICTIVE, villeMoyenneFictive } from '../../../../../supabase/functions/_shared/marche/__fixtures__/dvf-fictif.ts';
import { ASCAIN, extraitReel, SOURCE_REELLE } from '../../../../../supabase/functions/_shared/marche/__fixtures__/dvf-reel.ts';
import type { MoisTresorerie } from '../../../../../supabase/functions/_shared/finance/bilan/types.ts';
import { donneesProjetDepuisConversation, provenancesDepuisTextes, type DonneesProjet, type MessageProjet } from './donneesProjet.ts';
import { dossierBanqueDepuisProjet, libellePrixEquilibreLibres, typeProgrammeDuBilan } from './dossierBanque.ts';
import {
  calendrierOperation, comparaisonRythmeVentes, HYPOTHESE_BILAN_DU_MOTEUR, LIB_VENTES_SUPPOSEES, rangMois, SEUIL_ECART_RYTHME_VENTES_POINTS, sourceTresorerie,
  tresorerieMensuelle, vigilanceRythmeVentes, type OptionsFinancement,
} from './dossierBanqueFinancement.ts';
import { documentDepuisBloc, blocPourTypeProgramme } from './etudeMarcheDocument.ts';
import { construireClasseurBilanTresorerie, ONGLETS } from './bilanTresorerieExcel.ts';
import type { DocumentExport, SectionDocument } from './documentExport.ts';
import type { PiecesDeclarees } from './piecesDeclarees.ts';

const EDITE = '2026-12-11';
const ENTREE = { titre: 'Résidence des Tilleuls (FICTIF)', sdp_m2: 1200, prix_vente_m2_eur: 5200, foncier_eur: 900000, cout_travaux_eur_m2_sdp: 1900 };
const etudeVilleMoyenne = () => {
  const c = VILLE_MOYENNE_FICTIVE;
  return construireEtudeMarche(villeMoyenneFictive(), { centre: { lat: c.lat, lon: c.lon }, centreOrigine: 'point', rayonM: 1000, mois: 24, aujourdhui: '2026-12-02', moisDisponibles: 72,
    commune: { insee: c.insee, nom: c.nom }, source: SOURCE_FICTIVE });
};
const etudeAscain = () => construireEtudeMarche(extraitReel('ascain-64065-extrait.csv'), { centre: { lat: ASCAIN.lat, lon: ASCAIN.lon }, centreOrigine: 'point', rayonM: 1000, mois: 24,
  aujourdhui: '2026-12-02', moisDisponibles: 60, commune: { insee: ASCAIN.insee, nom: ASCAIN.nom }, source: SOURCE_REELLE });
const marche = (etude: unknown): MessageProjet => ({ role: 'assistant', text: 'Marché.', status: 'complete', createdAt: '2026-12-02T10:05:00Z', toolCalls: [{ id: 'm', name: 'get_dvf_comparables', status: 'success',
  output: { status: 'ok', source: 'dvf-comparables-v1', data: { empty: false, etude: JSON.parse(JSON.stringify(etude)) } } }] });
const bilan = (e: Record<string, unknown> = ENTREE): MessageProjet => ({ role: 'assistant', text: 'Bilan.', status: 'complete', createdAt: '2026-12-02T10:10:00Z',
  toolCalls: [{ id: 'b', name: 'calculer_bilan_financier', status: 'success', output: JSON.parse(JSON.stringify(calculateChatBilan(e))) }] });
const Q: MessageProjet = { id: 'conv-coherence-1', role: 'user', text: 'Prépare le dossier banque.' };
const tilleuls = (e: Record<string, unknown> = ENTREE, etude: unknown = etudeVilleMoyenne()): DonneesProjet => donneesProjetDepuisConversation([Q, marche(etude), bilan(e)]);

/** Saisie de la recette navigateur (« Compléter le dossier banque », FICTIVE) : dates, apport, crédit, grille de 4 lots. */
const SAISIE: PiecesDeclarees = {
  foncierNature: 'compromis', foncierDateSignature: '2026-10-15', foncierPrix: 900000, foncierConditions: 'Obtention du permis de construire définitif ; financement', foncierDateLimite: '2027-06-30',
  permisStatut: 'obtenu', permisDateDepot: '2026-06-01', permisDateObtention: '2026-11-02', permisNumero: 'PC 064 999 26 X0042', permisDateAffichage: '2026-11-05', recoursStatut: 'aucun_recours_connu',
  gfaStatut: 'demandee', gfaGarant: 'Banque Fictive du Sud', dateDemarrage: '2027-03-01', apportFondsPropres: 800000, creditSollicite: 3200000, creditDureeMois: 30,
  lots: [
    { numero: 'A01', typologie: 'T2', etage: 'RDC', surfaceM2: 45.5, prixTtc: 236600, statut: 'reserve', dateReservation: '2026-10-01', financementAcquereur: 'oui' },
    { numero: 'A02', typologie: 'T3', etage: 'R+1', surfaceM2: 64, prixTtc: 332800, statut: 'acte', dateReservation: '2026-09-15', financementAcquereur: 'oui' },
    { numero: 'A03', typologie: 'T3', etage: 'R+1', surfaceM2: 66, prixTtc: 343200, statut: 'reserve', dateReservation: '2026-11-20', financementAcquereur: 'inconnu' },
    { numero: 'A04', typologie: 'T4', etage: 'R+2', surfaceM2: 82, prixTtc: 426400, statut: 'libre' },
  ],
} as PiecesDeclarees;
const opts = (p: PiecesDeclarees = SAISIE): OptionsFinancement => ({ pieces: p, dateDemarrage: p.dateDemarrage ?? null });

const section = (d: DocumentExport, re: RegExp): SectionDocument => { const s = d.sections.find((x) => re.test(x.titre)); assert.ok(s, String(re)); return s!; };
const tableau = (s: SectionDocument, titre?: string) => {
  const t = s.elements.find((e) => e.type === 'tableau' && (titre === undefined || e.titre === titre));
  assert.ok(t && t.type === 'tableau', titre ?? s.titre);
  return t as Extract<typeof t, { type: 'tableau' }>;
};
const ligne = (t: { lignes: readonly (readonly string[])[] }, debut: string) => { const l = t.lignes.find((x) => x[0].startsWith(debut)); assert.ok(l, debut); return l!; };
const vigilance = (d: DocumentExport) => section(d, /^11\./).elements.flatMap((e) => (e.type === 'puces' ? [...e.items] : []));
const paragraphes = (s: SectionDocument) => s.elements.flatMap((e) => (e.type === 'paragraphe' ? [e.texte] : []));
const lignesFeuille = (wb: import('exceljs').Workbook, nom: string): string[][] => {
  const rows: string[][] = [];
  wb.getWorksheet(nom)!.eachRow((r) => { const v: string[] = []; r.eachCell({ includeEmpty: true }, (c) => { const x = c.value as unknown; v.push(x && typeof x === 'object' && 'result' in (x as object) ? String((x as { result: unknown }).result) : x == null ? '' : String(x)); }); rows.push(v); });
  return rows;
};

/* ───────────────────────── 1. Rythme de ventes du calcul / pré-commercialisation constatée ───────────────────────── */

test('1. rythme de ventes : hypothèse du calcul (54,2 %) et constaté (17,2 %) nommés différemment, vigilance chiffrée, même lecture partout', async () => {
  const p = tilleuls();
  const d = dossierBanqueDepuisProjet(p, EDITE, opts());
  const s7 = section(d, /^7\./);
  // Ressources (indépendantes des pièces) : l'ancienne ligne « Ventes réservées au démarrage des travaux » a disparu.
  const res = tableau(s7, 'Plan de financement — ressources et besoin de trésorerie');
  assert.ok(!res.lignes.some((l) => /^Ventes réservées/.test(l[0])), 'libellé trompeur retiré');
  assert.deepEqual(ligne(res, LIB_VENTES_SUPPOSEES).slice(0, 2), [LIB_VENTES_SUPPOSEES, '54,2 %']);
  assert.match(ligne(res, LIB_VENTES_SUPPOSEES)[2], /^hypothèse de rythme de ventes du calcul \(24 mois de commercialisation\), non constatée/);
  // Indicateurs : constaté puis hypothèse, avec le seuil en points.
  const ind = tableau(s7, 'Indicateurs du comité de crédit');
  assert.equal(ligne(ind, 'Pré-commercialisation / CA TTC')[1], '17,2 %');
  assert.deepEqual(ligne(ind, LIB_VENTES_SUPPOSEES).slice(1), ['54,2 %', 'ventes cumulées du calcul au premier mois des travaux (mars 2027) ; hypothèse, non constatée',
    'seuil de vigilance Mimmoza : alerte si plus de 10 points au-dessus des réservations constatées', 'écart de 37 points : au-delà du seuil de vigilance']);
  // Vigilance : même texte section 11, classeur ; fiche : ligne d'indicateur.
  const attendu = 'Commercialisation : le calcul suppose 54,2 % du chiffre d’affaires vendu au démarrage des travaux (mars 2027), hypothèse de rythme de ventes sur 24 mois [H], alors que les réservations constatées représentent 17,2 % du CA TTC (grille de prix déclarée) — écart de 37 points, au-delà du seuil de vigilance Mimmoza de 10 points : encaissements et besoin de trésorerie du calcul à confirmer par le rythme réel des réservations.';
  assert.ok(vigilance(d).includes(attendu));
  const indFiche = d.fiche!.elements.find((e) => e.type === 'tableau' && e.titre === 'Indicateurs du comité');
  assert.ok(indFiche && indFiche.type === 'tableau');
  assert.deepEqual(ligne(indFiche, 'Ventes supposées').slice(1), ['54,2 %', 'constaté + 10 points maximum', 'écart de 37 points : au-dessus du seuil de vigilance Mimmoza']);
  // Section 9 : la ligne « Commercialisation (rythme de vente) » est expliquée.
  assert.ok(paragraphes(section(d, /^9\./)).includes('Commercialisation (rythme de vente) : Ventes supposées par le calcul au démarrage des travaux (mars 2027) : 54,2 % du chiffre d’affaires — hypothèse de rythme de ventes (24 mois de commercialisation), à ne pas confondre avec les réservations constatées : 17,2 % du CA TTC (grille de prix déclarée) ; écart de 37 points.'));
  // Classeur : même ligne et même vigilance.
  const { classeur } = construireClasseurBilanTresorerie(p, EDITE, opts());
  const syn = lignesFeuille(classeur, ONGLETS.synthese);
  const lr = syn.find((l) => l[0] === LIB_VENTES_SUPPOSEES);
  assert.ok(lr, 'ligne du classeur');
  assert.equal(Number(lr![1]), 0.542);
  assert.equal(lr![4], 'écart de 37 points : au-delà du seuil de vigilance');
  assert.ok(syn.some((l) => l[0] === `• ${attendu}`));
});

test('1. seuil du rythme de ventes : strictement au-delà de 10 points ; sans constaté ou sans hypothèse, aucun point', () => {
  assert.equal(SEUIL_ECART_RYTHME_VENTES_POINTS, 10);
  const mois = (pctTravaux: number): MoisTresorerie[] => [0, 1, 2].map((t) => ({ mois: t, avancementTravauxPct: t >= 1 ? 50 : 0, ventesCumuleesPct: t >= 1 ? pctTravaux : 0 } as unknown as MoisTresorerie));
  const piecesPart = (pctCa: number) => ({ reservationsPctCa: pctCa } as PiecesDeclarees);
  const a = comparaisonRythmeVentes(mois(50), '2027-01', null, piecesPart(40), null);
  assert.deepEqual([a.hypothesePct, a.constatePct, a.origineConstate, a.ecartPoints, a.auDelaDuSeuil, a.moisTravaux], [50, 40, 'part_declaree', 10, false, 'février 2027']);
  assert.equal(vigilanceRythmeVentes(a), null, '10 points tout juste : pas de point');
  const b = comparaisonRythmeVentes(mois(50.1), '2027-01', null, piecesPart(40), null);
  assert.equal(b.auDelaDuSeuil, true);
  assert.match(vigilanceRythmeVentes(b)!, /réservations constatées représentent 40 % du CA \(part du chiffre d’affaires déclarée\) — écart de 10,1 points/);
  assert.equal(comparaisonRythmeVentes(mois(90), null, null, {}, null).ecartPoints, null, 'aucune réservation déclarée');
  assert.equal(vigilanceRythmeVentes(comparaisonRythmeVentes(mois(90), null, null, {}, null)), null);
  // Hypothèse inférieure au constaté : écart négatif, aucun point.
  assert.equal(comparaisonRythmeVentes(mois(10), null, null, piecesPart(40), null).auDelaDuSeuil, false);
});

/* ───────────────────────── 2. Calendrier et dates déclarées ───────────────────────── */

test('2. Tilleuls : compromis signé le 15/10/2026 après la phase d’acquisition du calcul (mars à mai 2026) — contradiction dite, aucun décalage possible', () => {
  const p = tilleuls();
  const d = dossierBanqueDepuisProjet(p, EDITE, opts());
  const s9 = section(d, /^9\./);
  const rap = tableau(s9, 'Rapprochement avec les dates déclarées (annexe A)');
  assert.deepEqual(rap.lignes.map((l) => [l[0], l[1], l[3], l[4]]), [
    ['Signature de la promesse ou du compromis', '15/10/2026', 'mars 2026 à mai 2026', 'en contradiction : signée après la phase d’acquisition du calcul'],
    ['Dépôt du permis de construire', '01/06/2026', 'juin 2026 à novembre 2026', 'cohérente avec le calendrier du calcul'],
    ['Obtention du permis de construire', '02/11/2026', 'juin 2026 à novembre 2026', 'cohérente avec le calendrier du calcul'],
    ['Affichage du permis', '05/11/2026', 'juin 2026 à décembre 2026', 'cohérente avec le calendrier du calcul'],
    ['Date limite de réalisation (promesse ou compromis)', '30/06/2027', 'mars 2027', 'cohérente avec le calendrier du calcul'],
  ]);
  const t9 = paragraphes(s9).join('\n');
  assert.match(t9, /Rapprochement : dates déclarées en contradiction avec le calendrier du calcul : signature de la promesse ou du compromis le 15\/10\/2026 \(phase d’acquisition du calcul : mars 2026 à mai 2026\)\. Aucun décalage des mois \(mêmes durées\) ne concilie toutes les dates déclarées/);
  assert.match(t9, /un nouveau calcul avec les durées réelles est nécessaire — l’outil de bilan du chat ne reçoit pas aujourd’hui ces durées/);
  assert.doesNotMatch(t9, /purg/i);
  assert.ok(vigilance(d).some((v) => /^Planning : .* dates déclarées en contradiction avec le calendrier du calcul : signature de la promesse ou du compromis le 15\/10\/2026/.test(v)));
  const b = p.bilan!;
  const src = sourceTresorerie(b);
  const cal = calendrierOperation(opts(), src.mois!, src.resultat);
  assert.deepEqual([cal.debutOp, cal.origine, cal.conclusion, cal.decalageMois], ['2026-03', 'declaree', 'recalcul_necessaire', null]);
});

test('2. dates cohérentes : aucune contradiction, constat discret ; mêmes mois et mêmes montants qu’avant', () => {
  const p = tilleuls();
  const pieces = { ...SAISIE, foncierDateSignature: '2026-04-20' };
  const d = dossierBanqueDepuisProjet(p, EDITE, opts(pieces));
  const rap = tableau(section(d, /^9\./), 'Rapprochement avec les dates déclarées (annexe A)');
  assert.ok(rap.lignes.every((l) => l[4] === 'cohérente avec le calendrier du calcul'));
  assert.ok(vigilance(d).includes('Planning : les phases du calcul antérieures aux travaux (acquisition, permis, délais de recours) sont remontées depuis la date prévue de démarrage des travaux avec les durées par défaut [H] ; les dates déclarées du foncier et du permis (annexe A) tombent dans les phases correspondantes (section 9).'));
  assert.equal(ligne(tableau(section(d, /^9\./), 'Phases de l’opération'), 'Acquisition')[2], 'mars 2026 à mai 2026');
});

test('2. dates qui se concilient par un décalage, mais démarrage déclaré : décalage chiffré, démarrage non déplacé', () => {
  const p = tilleuls();
  // Tout le calendrier déclaré 3 mois plus tard que le calcul (signature, dépôt, obtention, affichage) ; démarrage gardé.
  const pieces = { ...SAISIE, foncierDateSignature: '2026-07-10', permisDateDepot: '2026-09-01', permisDateObtention: '2027-02-10', permisDateAffichage: '2027-02-12', foncierDateLimite: '2027-12-31' };
  const src = sourceTresorerie(p.bilan!);
  const cal = calendrierOperation(opts(pieces), src.mois!, src.resultat);
  assert.deepEqual([cal.conclusion, cal.decalageMois, cal.debutOp], ['decalage_deplacerait_demarrage', 3, '2026-03']);
  const d = dossierBanqueDepuisProjet(p, EDITE, opts(pieces));
  assert.ok(paragraphes(section(d, /^9\./)).some((x) => /Un décalage de 3 mois plus tard \(mêmes durées\) concilierait les dates du foncier et du permis, mais déplacerait le démarrage des travaux déclaré \(mars 2027\)/.test(x)));
});

test('2. sans date de démarrage : calendrier placé sur les dates déclarées (affichage) — dossier et classeur, totaux mensuels inchangés', () => {
  const p = tilleuls();
  const pieces: PiecesDeclarees = { ...SAISIE, dateDemarrage: undefined, foncierDateSignature: '2026-05-10', permisDateDepot: '2026-09-01', permisDateObtention: '2027-02-10', permisDateAffichage: '2027-02-12', foncierDateLimite: '2027-12-31' };
  const o: OptionsFinancement = { pieces };
  const src = sourceTresorerie(p.bilan!);
  const cal = calendrierOperation(o, src.mois!, src.resultat);
  // Dépôt du permis (09/2026) = premier mois de l'instruction (mois 4) → mois 1 = juin 2026.
  assert.deepEqual([cal.origine, cal.conclusion, cal.debutOp], ['dates_declarees', 'decalage_affiche', '2026-06']);
  assert.ok(cal.rapprochement.every((x) => x.coherente === true));
  const d = dossierBanqueDepuisProjet(p, EDITE, o);
  const s9 = section(d, /^9\./);
  assert.equal(ligne(tableau(s9, 'Phases de l’opération'), 'Travaux')[2], 'juin 2027 à novembre 2028');
  assert.match(paragraphes(s9)[0], /^Dates placées à partir des dates déclarées du foncier et du permis \(annexe A\) : calendrier placé .* affichage seulement \(mêmes durées du calcul, mois translatés, aucun montant recalculé\), mois 1 = juin 2026\. Premier mois des travaux = juin 2027 ; date prévue de démarrage des travaux : non déclarée/);
  // Échéancier : mêmes montants que sans date (seuls les libellés changent).
  const sans = dossierBanqueDepuisProjet(p, EDITE);
  const ech = tableau(s9, 'Échéancier de trésorerie par trimestre (HT)'), echSans = tableau(section(sans, /^9\./), 'Échéancier de trésorerie par trimestre (HT)');
  assert.equal(ech.lignes[0][0], 'T1 (06/2026 à 08/2026)');
  assert.deepEqual(ech.lignes.map((l) => l.slice(1)), echSans.lignes.map((l) => l.slice(1)));
  // Classeur : mêmes mois translatés, totaux et contrôles identiques à l'euro.
  const t = tresorerieMensuelle(p.bilan, o), t0 = tresorerieMensuelle(p.bilan, {});
  assert.ok(t.etat === 'ok' && t0.etat === 'ok');
  if (t.etat !== 'ok' || t0.etat !== 'ok') return;
  assert.equal(t.debutOperation, '2026-06');
  assert.equal(t.origineDate, 'dates_declarees');
  assert.equal(t.mois[12].date, '2027-06');
  assert.ok(t.controle.ok);
  assert.deepEqual(t.cibles, t0.cibles);
  assert.deepEqual(t.mois.map((m) => ({ ...m, date: null, libelle: '' })), t0.mois.map((m) => ({ ...m, date: null, libelle: '' })));
  const { classeur } = construireClasseurBilanTresorerie(p, EDITE, o);
  assert.match(lignesFeuille(classeur, ONGLETS.tresorerie)[1][0], /^Mois réels placés à partir des dates déclarées du foncier et du permis/);
});

test('2. rangMois : dates lues au mois près', () => {
  assert.equal(rangMois('2026-10-15'), 2026 * 12 + 9);
  assert.equal(rangMois('2026-10'), 2026 * 12 + 9);
  assert.equal(rangMois('15/10/2026'), null);
});

/* ───────────────────────── 3. Marché : typologie du programme ───────────────────────── */

test('3. collectif (Tilleuls) : aucune vente d’appartements publiée → comparaison aux maisons DITE partout (jamais silencieuse)', () => {
  const p = tilleuls();
  assert.equal(typeProgrammeDuBilan(p.bilan), 'Appartement');
  const d = dossierBanqueDepuisProjet(p, EDITE, opts());
  const s1 = tableau(section(d, /^1\./));
  assert.equal(ligne(s1, 'Prix de marché — ancien')[1], '2 514 €/m² (maisons, faute de ventes d’appartements)');
  assert.equal(ligne(s1, 'Écart prix de sortie / marché')[1], '+106,8 % par rapport à l’ancien, maisons faute de ventes d’appartements (neuf non disponible) — base du prix retenu non précisée');
  const enc = section(d, /^5\./).elements.find((e) => e.type === 'encadre' && e.lignes[0].startsWith('Écart prix de sortie'));
  assert.ok(enc && enc.type === 'encadre');
  assert.match(enc.lignes[0], /Type de bien : comparaison faite aux maisons faute de ventes d’appartements en nombre suffisant \(programme : appartements ; ancien, appartements : 4 ventes, médiane non publiée ; neuf \(VEFA\), appartements : aucune vente\)\./);
  assert.ok(vigilance(d).some((v) => v.startsWith('Marché : prix de sortie retenu au bilan supérieur de 106,8 % à la médiane de l’ancien des maisons, faute de ventes d’appartements (neuf non disponible), au-delà du seuil de vigilance Mimmoza de +30 %')));
});

test('3. collectif (Ascain réel) : appartements publiés → comparaison aux APPARTEMENTS (4 458 €/m², +16,6 %) au lieu des maisons (+9,2 %)', () => {
  const p = tilleuls(ENTREE, etudeAscain());
  assert.equal(p.marche!.typeReference, 'Maison', 'type majoritaire des ventes de l’étude');
  const d = dossierBanqueDepuisProjet(p, EDITE);
  const s1 = tableau(section(d, /^1\./));
  assert.equal(ligne(s1, 'Prix de marché — ancien')[1], '4 458 €/m²');
  assert.equal(ligne(s1, 'Écart prix de sortie / marché')[1], '+16,6 % par rapport à l’ancien (neuf non disponible) — base du prix retenu non précisée');
  const ind5 = tableau(section(d, /^5\./), 'Indicateurs de prix');
  assert.ok(ind5.lignes.some((l) => l[0] === 'Prix médian au m² — ancien, appartements'));
});

test('3. étude de marché seule (sans type de programme) : sortie strictement identique', () => {
  const bloc = blocDepuisEtude(JSON.parse(JSON.stringify(etudeAscain())), { ref: 'dvf-comparables-v1:essai' })!;
  const prixSortie = { valeurEurM2: 5200, base: 'TTC' as const };
  assert.deepEqual(documentDepuisBloc(bloc, EDITE, { prixSortie, typeProgramme: null }), documentDepuisBloc(bloc, EDITE, { prixSortie }));
  assert.deepEqual(documentDepuisBloc(bloc, EDITE, { prixSortie, typeProgramme: 'Maison' }).indicateurs, documentDepuisBloc(bloc, EDITE, { prixSortie }).indicateurs, 'même type que l’étude');
  assert.equal(blocPourTypeProgramme(bloc, undefined).bloc, bloc);
});

/* ───────────────────────── 4. Sources : une même donnée, une même source (PDF et classeur) ───────────────────────── */

/** Classe de provenance d'un texte de source : [H] / porteur de projet / valeur réglementaire / calcul. */
const classe = (t: string): string => (/\[H\]/.test(t) ? 'H' : /porteur de projet|donnée de l’utilisateur|déclar/.test(t) ? 'porteur' : /réglementaire/.test(t) ? 'reglementaire' : 'calcul');
const norm = (t: string) => t.replace(/'/g, '’').trim();

test('4. cohérence des sources entre le dossier (PDF / Word) et le classeur : chaque hypothèse commune a la même provenance', () => {
  const p = tilleuls();
  const d = dossierBanqueDepuisProjet(p, EDITE, opts());
  // Dossier, section 10 : [hypothèse, valeur, provenance, source].
  const s10 = tableau(section(d, /^10\./));
  const dossier = new Map(s10.lignes.map((l) => [norm(l[0]), classe(`${l[2]} ${l[3]}`)]));
  // Libellés du calcul qui reprennent une hypothèse du bilan (HYPOTHESE_BILAN_DU_MOTEUR) : comparés à l'hypothèse du bilan.
  const r = sourceTresorerie(p.bilan!).resultat!;
  const libBilan = new Map(r.hypotheses.filter((h) => HYPOTHESE_BILAN_DU_MOTEUR[h.cle]).flatMap((h) => {
    const hb = p.bilan!.hypotheses.find((x) => x.cle === HYPOTHESE_BILAN_DU_MOTEUR[h.cle]);
    return hb ? [[norm(h.libelle), norm(hb.libelle)] as const] : [];
  }));
  assert.ok(libBilan.has('Frais d’acquisition (notaire)'), 'frais de notaire : hypothèse du calcul reprise du bilan');
  const { classeur } = construireClasseurBilanTresorerie(p, EDITE, opts());
  let communs = 0;
  const ecarts: string[] = [];
  for (const l of lignesFeuille(classeur, ONGLETS.hypotheses)) {
    if (l.length < 4 || !l[2]) continue;
    const cle = libBilan.get(norm(l[0])) ?? norm(l[0]);
    const attendu = dossier.get(cle);
    if (!attendu) continue;
    communs++;
    const vu = classe(`${l[2]} ${l[3]}`);
    if (vu !== attendu) ecarts.push(`${l[0]} : classeur « ${l[2]} », dossier ${attendu}`);
  }
  assert.ok(communs >= 15, `valeurs communes comparées : ${communs}`);
  assert.deepEqual(ecarts, []);
  // Cas relevé par la recette : frais de notaire 1 % [H] (AVANT : « donnée du porteur de projet » dans le classeur).
  const fn = lignesFeuille(classeur, ONGLETS.hypotheses).find((l) => l[0] === 'Frais d’acquisition (notaire)');
  assert.ok(fn && fn[2] === '[H] hypothèse par défaut', fn?.join(' | '));
  // Même donnée en section 1, 6 et 10 : SDP saisie.
  assert.equal(ligne(tableau(section(d, /^1\./)), 'Surface de plancher (SDP)')[2], 'donnée du porteur de projet');
  assert.equal(ligne(tableau(section(d, /^6\./)), 'Surface de plancher (SDP)')[2], 'donnée du porteur de projet');
  assert.equal(classe(ligne(s10, 'Surface de plancher (SDP)')[2]), 'porteur');
});

test('4. pré-dossier (bilan partiel) : SDP saisie sourcée « donnée du porteur de projet » (AVANT : « calcul Mimmoza »)', () => {
  const p = donneesProjetDepuisConversation([Q, bilan({ sdp_m2: 800, foncier_eur: 400000 })]);
  assert.equal(p.bilan!.etat, 'partiel');
  assert.equal(p.bilan!.provenancesTexte?.['Surface de plancher (SDP)'], 'utilisateur');
  const d = dossierBanqueDepuisProjet(p, EDITE);
  assert.equal(ligne(tableau(section(d, /^1\./)), 'Surface de plancher (SDP)')[2], 'donnée du porteur de projet');
  assert.equal(ligne(tableau(section(d, /^6\./)), 'Surface de plancher (SDP)')[2], 'donnée du porteur de projet');
  assert.deepEqual(provenancesDepuisTextes(['Surface de plancher (SDP) : 800 m² — donnée utilisateur', 'Ratio SHAB / SDP (collectif) : 0,85 × — [H] borne basse', 'Droit fixe : 125 € — CGI art. 1594-0 G A', 42]),
    { 'Surface de plancher (SDP)': 'utilisateur', 'Ratio SHAB / SDP (collectif)': 'defaut' });
});

/* ───────────────────────── 5. Prix d'équilibre des logements libres : base dite ───────────────────────── */

test('5. prix d’équilibre des libres : base dite (TTC [H] par défaut ; HT si le prix de vente est donné HT), valeur inchangée', () => {
  const p = tilleuls();
  const d = dossierBanqueDepuisProjet(p, EDITE);
  const res = tableau(section(d, /^7\./), 'Résultat');
  assert.deepEqual(ligne(res, 'Prix d’équilibre des logements libres'), ['Prix d’équilibre des logements libres au m² SHAB (TTC, base du prix de vente [H])', '4 938 €/m²']);
  assert.deepEqual(ligne(res, 'Prix d’équilibre au m² SHAB (HT)'), ['Prix d’équilibre au m² SHAB (HT)', '4 115 €/m²']);
  const ht = tilleuls({ ...ENTREE, base_prix_vente: 'HT' });
  assert.equal(libellePrixEquilibreLibres(ht.bilan!), 'Prix d’équilibre des logements libres au m² SHAB (HT, base du prix de vente)');
  const resHt = tableau(section(dossierBanqueDepuisProjet(ht, EDITE), /^7\./), 'Résultat');
  assert.equal(ligne(resHt, 'Prix d’équilibre des logements libres')[1], `${String(ht.bilan!.prixEquilibreLibreM2).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} €/m²`);
});
