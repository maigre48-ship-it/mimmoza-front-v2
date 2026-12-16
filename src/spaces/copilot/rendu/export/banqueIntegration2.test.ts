// src/spaces/copilot/rendu/export/banqueIntegration2.test.ts
// BANQUE-INTEGRATION-2 (agent BANQUE-RACCORD-1, 08/12/2026) — raccordement au dossier de financement de BANQUE-FORME-1
// (accords de « non renseigné », source « calcul Mimmoza », légende, couverture avec porteur et sans illustration) et de
// BANQUE-MARCHE-NEUF-1 (prix du neuf du type du projet, écart du prix de sortie, seuils de vigilance Mimmoza D2) ;
// date prévue de démarrage des TRAVAUX (D3) ; titre de section jamais seul en bas de page du PDF. Données FICTIVES
// (jeux Grande-Ville et Ville-Moyenne du moteur) et extraits RÉELS DVF (Ascain, Bayonne) ; bilan = vraie sortie du moteur.
// Sous Windows : node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/banqueIntegration2.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { calculateChatBilan } from '../../../../../supabase/functions/_shared/finance/chatBilan.ts';
import { construireEtudeMarche, etudeDepuisVentes, ventesDepuisLignes, type ParametresEtude } from '../../../../../supabase/functions/_shared/marche/etudeMarche.ts';
import { blocDepuisEtude } from '../../../../../supabase/functions/_shared/marche/blocEtudeMarche.ts';
import { indicateurNeufDepuisEtude, type EcartPrixSortie } from '../../../../../supabase/functions/_shared/marche/prixNeuf.ts';
import { validerBloc, type BlocEtudeMarche } from '../../../../../supabase/functions/_shared/conversation/blocs.ts';
import { GRANDE_VILLE_FICTIVE, grandeVilleFictive, SOURCE_FICTIVE } from '../../../../../supabase/functions/_shared/marche/__fixtures__/dvf-fictif.ts';
import { ASCAIN, extraitReel, SOURCE_REELLE } from '../../../../../supabase/functions/_shared/marche/__fixtures__/dvf-reel.ts';
import { donneesProjetDepuisConversation, PROJET_VIDE, type DonneesProjet, type MessageProjet } from './donneesProjet.ts';
import { alerteEcartPrixSortie, DECISION_CONSTAT_BASE_PRIX, dossierBanqueDepuisProjet } from './dossierBanque.ts';
import { libelleRecours } from './documentExport.ts'; // BANQUE-REPRISE-1 : décisions vérifiées allumées et éteintes
import { demarrageEffectif, moisUnOperation, SEUILS_ECART_PRIX_SORTIE } from './dossierBanqueFinancement.ts';
import { brochureDepuisProjet } from './brochure.ts';
import { couvertureAvecOptionsBanque, couvertureDossierBanque, couvertureSansVisuel, MENTION_ILLUSTRATION, NOTE_SANS_ILLUSTRATION, optionsCouvertureBanque, PRESENTE_PAR, textesCouverture } from './couverture.ts';
import { textesDuDocument, type DocumentExport } from './documentExport.ts';
import { construirePdfDocument } from './documentExportPdf.ts';
import { CHAMPS_PIECES, incoherences, PIECES, type PiecesDeclarees } from './piecesDeclarees.ts';

const EDITE = '2026-12-08';
const ENTREE = { titre: 'Résidence des Tilleuls (FICTIF)', sdp_m2: 1200, prix_vente_m2_eur: 5200, foncier_eur: 900000, cout_travaux_eur_m2_sdp: 1900 };
const conv = (e: Record<string, unknown>): DonneesProjet => donneesProjetDepuisConversation([{ role: 'user', text: 'Dossier banque.' },
  { role: 'assistant', text: 'Bilan.', status: 'complete', createdAt: '2026-12-02T10:10:00Z', toolCalls: [{ id: 'tc-b', name: 'calculer_bilan_financier', status: 'success',
    output: JSON.parse(JSON.stringify(calculateChatBilan(e))) }] } as MessageProjet]);
const TOUTES: PiecesDeclarees = {
  foncierNature: 'compromis', foncierDateSignature: '2026-10-15', foncierPrix: 913579, foncierConditions: 'Obtention du permis de construire définitif ; financement', foncierDateLimite: '2027-06-30',
  permisStatut: 'obtenu', permisDateDepot: '2026-06-01', permisDateObtention: '2026-11-02', permisNumero: 'PC 064 999 26 X0042', permisDateAffichage: '2026-11-05', recoursStatut: 'aucun_recours_connu',
  reservationsNombre: 7, reservationsMontant: 1357911, gfaStatut: 'demandee', gfaGarant: 'Banque Fictive du Sud',
  promoteurSociete: 'Promotion Fictive SAS', promoteurForme: 'SAS', promoteurAnnees: 12, promoteurDirigeants: 'Paul Exemple (président)',
  sccvNom: 'SCCV Les Tilleuls Fictifs', contactNom: 'Jeanne Exemple', contactTelephone: '05 00 00 00 00', contactEmail: 'contact@exemple.invalid',
  dateDemarrage: '2027-03-01', apportFondsPropres: 802468, creditSollicite: 3197531,
  declareLe: Object.fromEntries(PIECES.map((p) => [p.cle, EDITE])),
};
const gv = () => construireEtudeMarche(grandeVilleFictive(), {
  centre: { lat: GRANDE_VILLE_FICTIVE.lat, lon: GRANDE_VILLE_FICTIVE.lon }, centreOrigine: 'point', rayonM: 1000, mois: 24, aujourdhui: '2026-12-02',
  moisDisponibles: 72, commune: { insee: GRANDE_VILLE_FICTIVE.insee, nom: GRANDE_VILLE_FICTIVE.nom }, source: SOURCE_FICTIVE, typeProjet: 'collectif',
});
const params = (o: Partial<ParametresEtude> = {}): ParametresEtude => ({
  centre: { lat: ASCAIN.lat, lon: ASCAIN.lon }, centreOrigine: 'point', rayonM: 1000, mois: 24, aujourdhui: '2026-12-02',
  moisDisponibles: 60, commune: { insee: ASCAIN.insee, nom: ASCAIN.nom }, source: SOURCE_REELLE, ...o,
});
const ascain = () => construireEtudeMarche(extraitReel('ascain-64065-extrait.csv'), params());
const bayonne = () => etudeDepuisVentes(ventesDepuisLignes(extraitReel('bayonne-64102-extrait.csv')),
  params({ centre: null, centreOrigine: null, mois: 60, typeProjet: 'collectif', commune: { insee: '64102', nom: 'Bayonne' } }));
const bloc = (e: unknown): BlocEtudeMarche => {
  const b = blocDepuisEtude(JSON.parse(JSON.stringify(e)), { ref: 'dvf-comparables-v1:essai' })!;
  assert.equal(validerBloc(b).erreur, null);
  return b;
};
/** Projet = bilan du moteur (prix de sortie `prix`, base facultative) + étude de marché donnée. */
const projet = (etude: unknown, prix: number, base?: 'TTC' | 'HT'): DonneesProjet => ({ ...conv({ ...ENTREE, prix_vente_m2_eur: prix, ...(base ? { base_prix_vente: base } : {}) }), marche: bloc(etude) });
const section = (d: DocumentExport, re: RegExp) => { const s = d.sections.find((x) => re.test(x.titre)); assert.ok(s, String(re)); return s!; };
const tableau = (d: DocumentExport, re: RegExp, titre?: string) => {
  const t = section(d, re).elements.find((e) => e.type === 'tableau' && (titre === undefined || e.titre === titre));
  assert.ok(t && t.type === 'tableau', titre ?? String(re));
  return t as Extract<typeof t, { type: 'tableau' }>;
};
const ligne = (t: { lignes: readonly (readonly string[])[] }, debut: string) => { const l = t.lignes.find((x) => x[0].startsWith(debut)); assert.ok(l, debut); return l!; };
const vigilance = (d: DocumentExport) => section(d, /^11\./).elements.flatMap((e) => (e.type === 'puces' ? [...e.items] : []));
const encadres5 = (d: DocumentExport) => section(d, /^5\./).elements.filter((e): e is Extract<typeof e, { type: 'encadre' }> => e.type === 'encadre');
const ecartAttendu = (prix: number, ref: number) => Math.round(((prix - ref) / ref) * 1000) / 10;
const fr1 = (v: number) => `${v > 0 ? '+' : ''}${v.toFixed(1).replace('.', ',')} %`;
const g = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const INTERDITS = /\bconformes?\b|purgée?s?\b|norme bancaire/i;

test('accords de « non renseigné » (synthèse, présentation, résultat) et source « — »', () => {
  const vide = dossierBanqueDepuisProjet({ ...PROJET_VIDE, parcelle: { idu: '64999000AB0123', commune: null, insee: null, surfaceM2: null } }, EDITE);
  const cles = tableau(vide, /^1\./);
  for (const [k, v] of [['Commune', 'non renseignée'], ['Surface du terrain', 'non renseignée'], ['Nombre de logements', 'non renseigné'], ['Chiffre d’affaires TTC', 'non renseigné'],
    ['Coût total HT', 'non renseigné'], ['Résultat avant impôt', 'non renseigné'], ['Marge sur chiffre d’affaires HT', 'non renseignée'], ['Prix de marché — ancien', 'non renseigné'],
    ['Prix de marché — neuf (VEFA)', 'non renseigné'], ['Écart prix de sortie / marché', 'non renseigné']] as const) {
    assert.equal(ligne(cles, k)[1], v, k);
    assert.equal(ligne(cles, k)[2], '—', `source de « ${k} »`);
  }
  const pres = tableau(vide, /^2\./);
  assert.equal(ligne(pres, 'Commune (code INSEE)')[1], 'non renseignée');
  assert.equal(ligne(pres, 'Document d’urbanisme')[1], 'non renseigné');
  // Bilan complet sans apport saisi : « Fonds propres » (masculin pluriel) dans le tableau « Résultat ».
  const d = dossierBanqueDepuisProjet(conv(ENTREE), EDITE);
  assert.equal(ligne(tableau(d, /^7\./, 'Résultat'), 'Fonds propres')[1], 'non renseignés');
});

test('légende en tête, source courte « calcul Mimmoza », « moteur de bilan » seulement dans la phrase datée des montants', () => {
  const d = dossierBanqueDepuisProjet(conv(ENTREE), EDITE);
  assert.deepEqual(d.legende, { titre: 'Lecture du document', lignes: ['[H] = hypothèse par défaut ou non officielle, à remplacer par une donnée de l’opération.',
    'calcul Mimmoza = montant ou surface issu du bilan promoteur calculé par Mimmoza (calcul du 02/12/2026).'] });
  const cles = tableau(d, /^1\./);
  assert.equal(ligne(cles, 'Chiffre d’affaires TTC')[2], 'calcul Mimmoza');
  assert.match(ligne(cles, 'Surface habitable vendable')[2], /^SDP × 0,85 \[H\] — calcul Mimmoza$/);
  const textes = textesDuDocument(d);
  const moteur = textes.filter((t) => /moteur de bilan/.test(t));
  assert.ok(moteur.every((t) => /^(Source de tous les montants|Chaque scénario est un calcul complet)/.test(t)), moteur.join(' | '));
  assert.ok(moteur.some((t) => /moteur de bilan Mimmoza, calcul du 02\/12\/2026/.test(t)), 'date du calcul gardée dans la phrase');
  for (const s of d.sections) for (const e of s.elements) if (e.type === 'tableau') for (const l of e.lignes) for (const c of l) assert.doesNotMatch(c, /moteur de bilan/, c);
  // PDF : la légende précède la section 1.
  const pdf = construirePdfDocument(d);
  const flux = Array.from({ length: pdf.getNumberOfPages() }, (_, i) => (pdf.internal as unknown as { pages: string[][] }).pages[i + 1].join('\n')).join('\n');
  assert.ok(flux.indexOf('Lecture du document') > 0 && flux.indexOf('Lecture du document') < flux.indexOf('1. Synth'));
});

test('couverture du dossier banque : porteur déclaré, sans illustration sans visuel réel ; visuel réel gardé ; brochure et défaut inchangés', () => {
  const p = conv(ENTREE);
  const base = couvertureDossierBanque(p, EDITE, { adresse: '12 rue des Lilas (FICTIF)', illustration: null });
  assert.equal(base.image.source, 'illustration', 'défaut inchangé');
  assert.deepEqual(couvertureAvecOptionsBanque(base), base, 'sans option : inchangée');
  const c = couvertureAvecOptionsBanque(base, { porteur: '  Promotion   Fictive SAS ', sansIllustration: true });
  assert.equal(c.porteur, 'Promotion Fictive SAS');
  assert.equal(c.image.source, 'aucune');
  assert.ok(textesCouverture(c).includes(`${PRESENTE_PAR} Promotion Fictive SAS`));
  assert.ok(!textesCouverture(c).includes(MENTION_ILLUSTRATION));
  assert.equal(couvertureAvecOptionsBanque(base, { porteur: '   ' }).porteur, undefined, 'porteur vide : rien');
  // Visuel RÉEL du projet : gardé même avec sansIllustration.
  const IMG = { seau: 'studio-rendus' as const, chemin: 'synthetique/rue.jpg', largeur: 1600, hauteur: 1000 };
  const avecVisuel = { ...p, visuels: [{ id: 'r1', media: IMG, nature: 'rendu_fidele' as const, legende: 'Rue', origine: { type: 'studio_job' as const, id: 'j' } }] };
  assert.equal(couvertureAvecOptionsBanque(couvertureDossierBanque(avecVisuel, EDITE), { sansIllustration: true }).image.source, 'projet');
  // PDF : « Présenté par … », aucune mention d'illustration.
  const d = { ...dossierBanqueDepuisProjet(p, EDITE, { pieces: TOUTES }), couverture: c };
  const page1 = (construirePdfDocument(d).internal as unknown as { pages: string[][] }).pages[1].join('\n');
  assert.match(page1, /Pr\S*sent\S* par Promotion Fictive SAS/);
  assert.doesNotMatch(page1, /Illustration/);
  // Câblage : export (dossier banque seulement) et note de l'écran.
  const exp = readFileSync(new URL('./exporterDossierProjet.ts', import.meta.url), 'utf8');
  assert.ok(exp.includes("if (nature === 'dossier_banque') c = couvertureAvecOptionsBanque(c, optionsCouvertureBanque(pieces, options.illustration, options.sansIllustration));"));
  const comp = readFileSync(new URL('../../components/DocumentsProjet.tsx', import.meta.url), 'utf8');
  assert.ok(comp.includes('NOTE_SANS_ILLUSTRATION'));
  assert.match(NOTE_SANS_ILLUSTRATION, /^Couverture sans illustration : le projet n’a pas de visuel\./);
  assert.equal(brochureDepuisProjet(p, EDITE).couverture, undefined, 'brochure : pas de couverture de dossier banque');
});

test('autorisation du 08/12 (18 h 20) : porteur = société, à défaut SCCV ; illustration CHOISIE gardée, « Automatique » sans illustration', () => {
  assert.deepEqual(optionsCouvertureBanque(TOUTES, null), { porteur: 'Promotion Fictive SAS', sansIllustration: true });
  assert.deepEqual(optionsCouvertureBanque({ sccvNom: '  SCCV  Les Tilleuls Fictifs ' }, null), { porteur: 'SCCV Les Tilleuls Fictifs', sansIllustration: true });
  assert.deepEqual(optionsCouvertureBanque({ promoteurSociete: '  ', sccvNom: '' }, null), { porteur: null, sansIllustration: true });
  assert.deepEqual(optionsCouvertureBanque(null, 'maisons_mitoyennes'), { porteur: null, sansIllustration: false });
  assert.equal(optionsCouvertureBanque(null, 'maisons_mitoyennes', true).sansIllustration, true, 'valeur explicite prioritaire');
  // Chaîne complète de l'export (projet sans visuel ; image non lue → couvertureSansVisuel).
  const p = conv(ENTREE);
  const exporter = (pieces: PiecesDeclarees | null, choix: 'maisons_mitoyennes' | null) => couvertureSansVisuel(couvertureAvecOptionsBanque(
    couvertureDossierBanque(p, EDITE, { illustration: choix }), optionsCouvertureBanque(pieces, choix)));
  const choisie = exporter(TOUTES, 'maisons_mitoyennes');
  assert.ok(choisie.image.source === 'illustration' && choisie.image.cle === 'maisons_mitoyennes' && choisie.image.legende === MENTION_ILLUSTRATION);
  assert.equal(exporter(TOUTES, null).image.source, 'aucune');
  assert.equal(exporter({ sccvNom: 'SCCV Les Tilleuls Fictifs' }, null).porteur, 'SCCV Les Tilleuls Fictifs');
  const sansPorteur = exporter(null, null);
  assert.equal(sansPorteur.porteur, undefined);
  assert.ok(!textesCouverture(sansPorteur).some((t) => t.startsWith(PRESENTE_PAR)), 'aucune ligne « Présenté par »');
});

test('autorisation du 08/12 (18 h 20) : plan de financement accordé ; pièce « Date prévue de démarrage des travaux »', () => {
  const d = dossierBanqueDepuisProjet(conv(ENTREE), EDITE);
  const res = tableau(d, /^7\./, 'Plan de financement — ressources et besoin de trésorerie');
  assert.equal(ligne(res, 'Fonds propres apportés')[1], 'non renseignés (aucun apport saisi)');
  assert.equal(ligne(res, 'Préventes exigées')[1], 'non renseignées');
  const ind = tableau(d, /^7\./, 'Indicateurs du comité de crédit');
  assert.equal(ligne(ind, 'Fonds propres / prix de revient')[1], 'non renseignés');
  assert.equal(ligne(ind, 'Pré-commercialisation / CA TTC')[1], 'non renseignée');
  assert.ok(!textesDuDocument(d).some((t) => /^Fonds propres.*: non renseignée$/.test(t)));
  assert.equal(PIECES.find((x) => x.cle === 'demarrage')!.libelle, 'Date prévue de démarrage des travaux');
  assert.ok(incoherences({ ...TOUTES, dateDemarrage: '2026-10-01' }).includes('Date prévue de démarrage des travaux (01/10/2026) antérieure à l’obtention du permis (02/11/2026).'));
});

test('prix du neuf DISPONIBLE : valeur en synthèse et section 5, écart au neuf, seuil de vigilance Mimmoza +15 % (D2)', () => {
  assert.deepEqual(SEUILS_ECART_PRIX_SORTIE, { neufMaxPct: 15, ancienMaxPct: 30 });
  const n = indicateurNeufDepuisEtude(gv());
  assert.equal(n.statut, 'disponible');
  const N = n.valeurEurM2!;
  for (const [prix, alerte] of [[Math.round(N * 1.1), false], [Math.round(N * 1.25), true]] as const) {
    const d = dossierBanqueDepuisProjet(projet(gv(), prix, 'TTC'), EDITE);
    const cles = tableau(d, /^1\./);
    assert.match(ligne(cles, 'Prix de marché — neuf (VEFA)')[1], new RegExp(`^${g(N)} €/m²`));
    const e = ecartAttendu(prix, N);
    assert.equal(ligne(cles, 'Écart prix de sortie / marché')[1], `${fr1(e)} par rapport au neuf (VEFA)`);
    assert.match(ligne(cles, 'Écart prix de sortie / marché')[2], /prix de sortie : bilan du projet$/);
    assert.ok(ligne(tableau(d, /^5\./, 'Indicateurs de prix'), 'Écart du prix de sortie retenu au marché'));
    const enc = encadres5(d).find((x) => x.lignes[0].startsWith('Écart prix de sortie / marché'))!;
    assert.ok(enc, 'encadré de l’écart en section 5');
    assert.equal(enc.ton, alerte ? 'alerte' : 'info');
    const v = vigilance(d).filter((x) => /^Marché : prix de sortie retenu au bilan supérieur/.test(x));
    assert.equal(v.length, alerte ? 1 : 0, String(prix));
    if (alerte) assert.equal(v[0], `Marché : prix de sortie retenu au bilan supérieur de ${fr1(e).slice(1)} à la médiane du neuf (VEFA) du type du projet, au-delà du seuil de vigilance Mimmoza de +15 % — prix de sortie à justifier.`);
    assert.ok(!vigilance(d).some((x) => /prix du neuf \(VEFA\) non disponible/.test(x)));
  }
});

test('neuf en ÉCHANTILLON INSUFFISANT (Bayonne, réel) : aucune valeur, écart non calculé, aucun seuil appliqué', () => {
  const d = dossierBanqueDepuisProjet(projet(bayonne(), 5200, 'TTC'), EDITE);
  const cles = tableau(d, /^1\./);
  assert.equal(ligne(cles, 'Prix de marché — neuf (VEFA)')[1], 'échantillon insuffisant (3 vente(s), minimum 5) — non publié');
  assert.doesNotMatch(ligne(cles, 'Prix de marché — neuf (VEFA)')[1], /€/);
  assert.equal(ligne(cles, 'Écart prix de sortie / marché')[1], 'non calculé : aucune référence de marché publiée');
  assert.ok(vigilance(d).some((x) => /prix du neuf \(VEFA\) non disponible/.test(x)));
  assert.ok(!vigilance(d).some((x) => /au-delà du seuil de vigilance Mimmoza de \+/.test(x)));
});

test('ANCIEN seul (Ascain, réel ; neuf absent) : écart à l’ancien dit comme tel, seuil +30 % (D2)', () => {
  // BANQUE-COHERENCE-1 : le bilan programme est COLLECTIF → comparaison à l'ancien des APPARTEMENTS d'Ascain (17 ventes,
  // médiane 4 458 €/m²), publiée ; AVANT : maisons, type majoritaire des ventes (26 ventes, 4 760 €/m², +9,2 % à 5 200 €).
  for (const [prix, alerte] of [[5200, false], [6500, true]] as const) {
    const d = dossierBanqueDepuisProjet(projet(ascain(), prix, 'TTC'), EDITE);
    const e = ecartAttendu(prix, 4458);
    const cles = tableau(d, /^1\./);
    assert.equal(ligne(cles, 'Prix de marché — neuf (VEFA)')[1].startsWith('absent des données'), true);
    assert.equal(ligne(cles, 'Écart prix de sortie / marché')[1], `${fr1(e)} par rapport à l’ancien (neuf non disponible)`);
    assert.equal(encadres5(d).find((x) => x.lignes[0].startsWith('Écart prix de sortie'))!.ton, 'alerte', 'comparaison à l’ancien : toujours en alerte');
    const v = vigilance(d).filter((x) => /^Marché : prix de sortie retenu au bilan supérieur/.test(x));
    assert.deepEqual(v, alerte ? [`Marché : prix de sortie retenu au bilan supérieur de ${fr1(e).slice(1)} à la médiane de l’ancien (neuf non disponible), au-delà du seuil de vigilance Mimmoza de +30 % applicable à l’ancien — prix de sortie à justifier.`] : []);
  }
  assert.equal(ecartAttendu(5200, 4458), 16.6);
  assert.equal(ecartAttendu(5200, 4760), 9.2, 'référence des maisons d’avant, gardée pour mémoire');
});

test('base du prix non précisée (défaut [H]) : écart calculé tel quel et marqué ; base HT : TVA du bilan transmise et écrite', () => {
  const N = indicateurNeufDepuisEtude(gv()).valeurEurM2!;
  const prix = Math.round(N * 1.25);
  const d = dossierBanqueDepuisProjet(projet(gv(), prix), EDITE);
  const cles = tableau(d, /^1\./);
  assert.equal(ligne(cles, 'Écart prix de sortie / marché')[1], `${fr1(ecartAttendu(prix, N))} par rapport au neuf (VEFA) — base du prix retenu non précisée`);
  // BANQUE-DECISIONS-1 (À VALIDER PAR ALBÉ) : la question « TTC ou HT ? » devient un constat (sections 11 et 5).
  if (DECISION_CONSTAT_BASE_PRIX) {
    assert.ok(vigilance(d).some((x) => x.endsWith('au-delà du seuil de vigilance Mimmoza de +15 % (base HT ou TTC du prix retenu non précisée, comparé tel quel) — prix de sortie à justifier.')));
    assert.ok(encadres5(d).some((x) => x.lignes[0].includes('(base HT ou TTC non précisée — à confirmer avant envoi ; comparé tel quel, sans conversion)')));
    assert.ok(!vigilance(d).some((x) => x.includes('?')) && !encadres5(d).some((x) => x.lignes.some((l) => l.includes('?'))), 'aucune question au lecteur');
  } else {
    // Décision non allumée : sortie d'avant (question « TTC ou HT ? »).
    assert.ok(vigilance(d).some((x) => x.endsWith('au-delà du seuil de vigilance Mimmoza de +15 % (base du prix retenu non précisée : TTC ou HT ? comparé tel quel) — prix de sortie à justifier.')));
    assert.ok(encadres5(d).some((x) => /base non précisée : TTC ou HT \? comparé tel quel, sans conversion/.test(x.lignes[0])));
  }
  const ht = dossierBanqueDepuisProjet(projet(gv(), Math.round(N / 1.2), 'HT'), EDITE);
  assert.ok(encadres5(ht).some((x) => /HT, soit .* TTC au taux de TVA transmis de 20 %/.test(x.lignes[0])));
  // Seuils : strictement au-delà.
  const ec = (ecartPct: number, referenceUtilisee: 'neuf' | 'ancien', baseRetenue: 'TTC' | null = 'TTC') => ({ statut: 'calcule', ecartPct, referenceUtilisee, baseRetenue } as unknown as EcartPrixSortie);
  assert.equal(alerteEcartPrixSortie(ec(15, 'neuf')), null);
  assert.ok(alerteEcartPrixSortie(ec(15.1, 'neuf')));
  assert.equal(alerteEcartPrixSortie(ec(30, 'ancien')), null);
  assert.ok(alerteEcartPrixSortie(ec(30.1, 'ancien')));
  assert.equal(alerteEcartPrixSortie(ec(-40, 'neuf')), null, 'en dessous du marché : pas de seuil décidé');
  assert.equal(alerteEcartPrixSortie(null), null);
});

test('D3 : la date déclarée est le démarrage des TRAVAUX ; phases antérieures remontées, montants inchangés', () => {
  const p = conv(ENTREE);
  const sans = dossierBanqueDepuisProjet(p, EDITE);
  const d = dossierBanqueDepuisProjet(p, EDITE, { pieces: TOUTES });
  const ph = tableau(d, /^9\./, 'Phases de l’opération');
  assert.equal(ligne(ph, 'Acquisition')[2], 'mars 2026 à mai 2026');
  assert.equal(ligne(ph, 'Permis de construire')[2], 'juin 2026 à novembre 2026');
  assert.equal(ligne(ph, libelleRecours('Purge des recours'))[2], 'décembre 2026 à février 2027', 'phase du moteur, durée 3 mois [H] — libellé « Délais de recours » (BANQUE-DECISIONS-1, À VALIDER PAR ALBÉ ; avant « Purge des recours »)');
  assert.equal(ligne(ph, 'Acte d’acquisition et ouverture du chantier')[2], 'mars 2027', 'premier mois des travaux = date déclarée');
  assert.equal(ligne(ph, 'Travaux')[2], 'mars 2027 à août 2028');
  const ech = tableau(d, /^9\./, 'Échéancier de trésorerie par trimestre (HT)'), echSans = tableau(sans, /^9\./, 'Échéancier de trésorerie par trimestre (HT)');
  assert.equal(ech.lignes[0][0], 'T1 (03/2026 à 05/2026)');
  assert.deepEqual(ech.lignes.map((l) => l.slice(1)), echSans.lignes.map((l) => l.slice(1)), 'mêmes montants');
  const t9 = textesDuDocument({ ...d, sections: [section(d, /^9\./)], manques: [], legende: undefined }).join('\n');
  assert.match(t9, /date prévue de démarrage des travaux déclarée par l’utilisateur \(annexe A\) : premier mois des travaux = mars 2027 ; les phases antérieures du calcul \(acquisition, permis, délais de recours\) sont remontées avec leurs durées \(mois 1 = mars 2026, premier mois de l’opération\)/);
  assert.ok(vigilance(d).some((v) => /^Planning : les phases du calcul antérieures aux travaux .* sont remontées depuis la date prévue de démarrage des travaux/.test(v)));
  // Paramètre explicite : même sens.
  const ex = dossierBanqueDepuisProjet(p, EDITE, { dateDemarrage: '2027-06' });
  assert.equal(ligne(tableau(ex, /^9\./, 'Phases de l’opération'), 'Travaux')[2], 'juin 2027 à novembre 2028');
  assert.match(textesDuDocument(ex).join('\n'), /date prévue de démarrage des travaux fournie : premier mois des travaux = juin 2027/);
  // Sans date : mois relatifs.
  assert.equal(ligne(tableau(sans, /^9\./, 'Phases de l’opération'), 'Travaux')[2], 'mois 13 à mois 30');
  assert.match(textesDuDocument(sans).join('\n'), /date de démarrage non renseignée \(date prévue de démarrage des travaux\)/);
  // Export du navigateur : la date déclarée est AUSSI passée en paramètre → toujours dite « déclarée » (annexe A).
  assert.deepEqual(demarrageEffectif({ pieces: TOUTES, dateDemarrage: TOUTES.dateDemarrage }), { debut: '2027-03', origine: 'declaree' });
  const exporte = dossierBanqueDepuisProjet(p, EDITE, { pieces: TOUTES, dateDemarrage: TOUTES.dateDemarrage });
  assert.deepEqual(section(exporte, /^9\./), section(d, /^9\./));
  // Fonction pure.
  const mois = (n: number, debTrav: number) => Array.from({ length: n }, (_, i) => ({ avancementTravauxPct: i >= debTrav ? 10 : 0 })) as never;
  assert.equal(moisUnOperation('2027-03', mois(30, 12)), '2026-03');
  assert.equal(moisUnOperation('2027-01', mois(30, 1)), '2026-12');
  assert.equal(moisUnOperation(null, mois(30, 12)), null);
  assert.equal(moisUnOperation('2027-03', mois(30, 99)), null, 'aucun mois de travaux');
  // Champ du formulaire et contrôle de cohérence (démarrage des travaux avant l'obtention du permis).
  assert.equal(CHAMPS_PIECES.find((c) => c.cle === 'dateDemarrage')!.libelle, 'Date prévue de démarrage des travaux');
  assert.ok(incoherences({ ...TOUTES, dateDemarrage: '2026-10-01' }).some((x) => /antérieure à l’obtention du permis/.test(x)));
  assert.ok(!incoherences(TOUTES).some((x) => /antérieure à l’obtention du permis/.test(x)));
});

test('PDF : un titre de section n’est jamais seul en bas de page', () => {
  const titre = 'Annexe B - Porteur et references';
  for (let k = 0; k < 70; k++) {
    const d: DocumentExport = {
      sujet: 'Essai', titre: 'Essai de pagination', sousTitre: 'Essai', bandeau: [], manques: [], mention: 'Essai.', nomFichier: 'essai',
      sections: [
        { titre: '1. Remplissage', elements: Array.from({ length: k }, (_, i) => ({ type: 'paragraphe' as const, texte: `Ligne de remplissage ${i}.` })) },
        { titre, elements: [{ type: 'encadre', ton: 'info', lignes: ['Premiere ligne de l encadre', 'Deuxieme ligne', 'Troisieme ligne', 'Quatrieme ligne'] }] },
      ],
    };
    const pdf = construirePdfDocument(d);
    const pages = (pdf.internal as unknown as { pages: (string[] | null)[] }).pages.slice(1).map((p) => (p ?? []).join('\n'));
    const pTitre = pages.findIndex((p) => p.includes(titre)), pSuite = pages.findIndex((p) => p.includes('Premiere ligne de l encadre'));
    assert.ok(pTitre >= 0 && pTitre === pSuite, `remplissage ${k} : titre page ${pTitre + 1}, contenu page ${pSuite + 1}`);
  }
});

test('aucun mot interdit, « seuil de vigilance Mimmoza » seulement (toutes variantes)', () => {
  const N = indicateurNeufDepuisEtude(gv()).valeurEurM2!;
  const variantes = [
    dossierBanqueDepuisProjet(projet(gv(), Math.round(N * 1.25)), EDITE, { pieces: TOUTES }),
    dossierBanqueDepuisProjet(projet(ascain(), 6500, 'TTC'), EDITE),
    dossierBanqueDepuisProjet(projet(bayonne(), 5200, 'HT'), EDITE),
    dossierBanqueDepuisProjet(conv(ENTREE), EDITE),
    dossierBanqueDepuisProjet(PROJET_VIDE, EDITE),
  ];
  for (const d of variantes) {
    const t = textesDuDocument(d).join('\n');
    assert.doesNotMatch(t, INTERDITS);
    assert.doesNotMatch(t, /seuil bancaire|exigence bancaire/i);
  }
  assert.match(textesDuDocument(variantes[0]).join('\n'), /seuil de vigilance Mimmoza de \+15 %/);
});
