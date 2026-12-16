// src/spaces/copilot/rendu/export/banqueMarcheRaccord1.test.ts
// BANQUE-MARCHE-RACCORD-1 (09/12/2026) — raccordement du repère départemental du NEUF (SDES, enquête ECLN, 2026-T3,
// publié le 24/11/2026 ; lot BANQUE-ECLN-1) dans l'adaptateur du chat, le document d'étude de marché et le dossier banque
// (section 5, synthèse, alerte de la section 11, fiche comité). Ordre : neuf DVF autour du projet > ECLN du département,
// même type > ancien DVF. Seuil +15 % appliqué à l'ECLN (décision d'Albé).
// Ventes : extraits RÉELS DVF (Ascain 64065, Lyon 3e 69383) et communes FICTIVES (Grande-Ville). Parcelles, PLU et
// bilans : FICTIFS. Valeurs ECLN attendues = valeurs réelles du fichier versionné (64 collectif 4 804 €/m², 170
// réservations ; 69 collectif 4 441 €/m², 511 ; 14 maisons « secret »).
// Sous Windows : node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/banqueMarcheRaccord1.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateChatBilan } from '../../../../../supabase/functions/_shared/finance/chatBilan.ts';
import { construireEtudeMarche, etudeDepuisVentes, ventesDepuisLignes, type ParametresEtude } from '../../../../../supabase/functions/_shared/marche/etudeMarche.ts';
import { ASCAIN, extraitReel, SOURCE_REELLE } from '../../../../../supabase/functions/_shared/marche/__fixtures__/dvf-reel.ts';
import { GRANDE_VILLE_FICTIVE, grandeVilleFictive, SOURCE_FICTIVE } from '../../../../../supabase/functions/_shared/marche/__fixtures__/dvf-fictif.ts';
import { referenceEcln } from '../../../../../supabase/functions/_shared/marche/ecln.ts';
import type { BlocContraintesReglementaires } from '../../../../../supabase/functions/_shared/conversation/blocs.ts';
import { confrontationMarcheDepuisDvf, etudeMarcheDepuisDvf } from '../adaptateurs/marche.ts';
import { documentDepuisBloc, libelleReferenceEcart, nomRepereEcln } from './etudeMarcheDocument.ts';
import { donneesProjetDepuisConversation, type DonneesProjet, type MessageProjet } from './donneesProjet.ts';
import { alerteEcartPrixSortie, DECISION_CONSTAT_BASE_PRIX, DECISION_ECLN_PAR_DEFAUT, dossierBanqueDepuisProjet } from './dossierBanque.ts'; // BANQUE-REPRISE-1 : décisions vérifiées allumées et éteintes
import { textesDuDocument, type DocumentExport, type SectionDocument } from './documentExport.ts';

const EDITE = '2026-12-09';
const NOM_APPART = 'moyenne départementale ECLN 2026-T3, appartements neufs réservés — repère moins précis que des ventes autour de la parcelle';
const INTERDITS = /\bconformes?\b|\bpurgée?s?\b|norme bancaire/i;

const params = (o: Partial<ParametresEtude> = {}): ParametresEtude => ({
  centre: { lat: ASCAIN.lat, lon: ASCAIN.lon }, centreOrigine: 'point', rayonM: 1000, mois: 24, aujourdhui: '2026-12-02',
  moisDisponibles: 60, commune: { insee: ASCAIN.insee, nom: ASCAIN.nom }, source: SOURCE_REELLE, ...o,
});
const ascain = (typeProjet?: 'collectif') => construireEtudeMarche(extraitReel('ascain-64065-extrait.csv'), params(typeProjet ? { typeProjet } : {}));
const lyon3 = () => etudeDepuisVentes(ventesDepuisLignes(extraitReel('lyon3-69383-extrait.csv')),
  params({ centre: null, centreOrigine: null, mois: 60, typeProjet: 'collectif', commune: { insee: '69383', nom: 'Lyon 3e' } }));
const grandeVille = () => construireEtudeMarche(grandeVilleFictive(), {
  centre: { lat: GRANDE_VILLE_FICTIVE.lat, lon: GRANDE_VILLE_FICTIVE.lon }, centreOrigine: 'point', rayonM: 1000, mois: 24, aujourdhui: '2026-12-02',
  moisDisponibles: 72, commune: { insee: GRANDE_VILLE_FICTIVE.insee, nom: GRANDE_VILLE_FICTIVE.nom }, source: SOURCE_FICTIVE, typeProjet: 'collectif',
});
const appel = (etude: unknown) => ({ id: 'm', name: 'get_dvf_comparables', status: 'success' as const,
  output: { status: 'ok', source: 'dvf-comparables-v1', data: { empty: false, etude: JSON.parse(JSON.stringify(etude)) } } });

// Parcelle FICTIVE (numéro inventé pour le test) dans la commune donnée ; urbanisme FICTIF.
const URBA = (commune: string): BlocContraintesReglementaires => ({
  type: 'contraintes_reglementaires', titre: `Urbanisme — ${commune} (FICTIF)`, zone: 'UB', document: 'PLU (FICTIF)',
  statutGlobal: 'a_verifier_professionnel', messageStatut: 'Synthèse indicative : à vérifier par un professionnel avant toute décision.',
  regles: [{ libelle: 'Hauteur maximale', valeur: '12 m à l’égout', statut: 'lue', source: 'Règlement du PLU (FICTIF)', reference: 'Article UB 10, p. 29' }],
  risques: [], enveloppe: null, nonResolues: [], lienCarte: null, dateConsultation: '02/12/2026',
} as unknown as BlocContraintesReglementaires);
const urbanisme = (insee: string, commune: string): MessageProjet => ({ role: 'assistant', text: 'Synthèse.', status: 'complete', createdAt: '2026-12-02T10:00:00Z',
  toolCalls: [{ id: 'u', name: 'synthese_urbanisme', status: 'success', output: { status: 'ok', data: { source: 'synthese_urbanisme', version: 'urba-2',
    parcelle: { idu: `${insee}000ZZ9999`, commune, code_insee: insee, surface_m2: 1450, lat: 45, lon: 4 },
    sources: [{ nom: 'Géoportail de l’urbanisme (FICTIF)', date: '2026-11-30', url: null }], mention: 'Synthèse indicative.', bloc_affichage: URBA(commune) } } }] });
const marche = (etude: unknown): MessageProjet => ({ role: 'assistant', text: 'Marché.', status: 'complete', createdAt: '2026-12-02T10:05:00Z', toolCalls: [appel(etude)] });
const ENTREE = { titre: 'Opération FICTIVE', sdp_m2: 1200, prix_vente_m2_eur: 5200, foncier_eur: 900000, cout_travaux_eur_m2_sdp: 1900 };
const bilan = (): MessageProjet => ({ role: 'assistant', text: 'Bilan.', status: 'complete', createdAt: '2026-12-02T10:10:00Z',
  toolCalls: [{ id: 'b', name: 'calculer_bilan_financier', status: 'success', output: JSON.parse(JSON.stringify(calculateChatBilan(ENTREE))) }] });
const projet = (insee: string, commune: string, etude: unknown): DonneesProjet =>
  donneesProjetDepuisConversation([{ role: 'user', text: 'Prépare le dossier banque.' }, urbanisme(insee, commune), marche(etude), bilan()]);

type Tableau = Extract<DocumentExport['sections'][number]['elements'][number], { type: 'tableau' }>;
const section = (d: DocumentExport, re: RegExp) => { const s = d.sections.find((x) => re.test(x.titre)); assert.ok(s, String(re)); return s!; };
const tab = (s: SectionDocument, titre?: string): Tableau => { const t = s.elements.find((e) => e.type === 'tableau' && (titre === undefined || e.titre === titre)); assert.ok(t && t.type === 'tableau', titre); return t as Tableau; };
const ligne = (t: { lignes: readonly (readonly string[])[] }, debut: string) => { const l = t.lignes.find((x) => x[0].startsWith(debut)); assert.ok(l, debut); return l!; };
const vigilance = (d: DocumentExport) => section(d, /^11\./).elements.flatMap((e) => (e.type === 'puces' ? [...e.items] : []));
const puces = (s: SectionDocument) => s.elements.flatMap((e) => (e.type === 'puces' ? [...e.items] : []));
const encadres = (s: SectionDocument) => s.elements.flatMap((e) => (e.type === 'encadre' ? [e] : []));

test('libellés : référence de l’écart selon origineReference (ECLN, neuf DVF et ancien inchangés)', () => {
  const e64 = referenceEcln('64065', 'Appartement'), m64 = referenceEcln('64065', 'Maison');
  assert.equal(nomRepereEcln(e64), NOM_APPART);
  assert.equal(nomRepereEcln(m64), 'moyenne départementale ECLN 2026-T3, maisons neuves réservées — repère moins précis que des ventes autour de la parcelle');
  assert.equal(libelleReferenceEcart({ referenceUtilisee: 'neuf', origineReference: 'ecln_departemental' }, e64), `à la ${NOM_APPART}`);
  assert.equal(libelleReferenceEcart({ referenceUtilisee: 'neuf', origineReference: 'dvf_neuf' }, e64), 'au neuf (VEFA)');
  assert.equal(libelleReferenceEcart({ referenceUtilisee: 'ancien', origineReference: 'dvf_ancien' }, e64), 'à l’ancien (neuf non disponible)');
  for (const t of [nomRepereEcln(e64), nomRepereEcln(m64)]) assert.doesNotMatch(t, INTERDITS);
});

test('adaptateur du chat : Ascain projet collectif → ECLN 64 appartements (+8,2 %), dit dans les avertissements du bloc', () => {
  const c = confrontationMarcheDepuisDvf(appel(ascain('collectif')), { valeurEurM2: 5200, base: 'TTC' })!;
  assert.deepEqual([c.ecln.statut, c.ecln.type, c.ecln.valeurEurM2, c.ecln.departement?.code], ['disponible', 'Appartement', 4804, '64']);
  assert.deepEqual([c.ecart!.statut, c.ecart!.origineReference, c.ecart!.referenceUtilisee, c.ecart!.valeurReferenceEurM2, c.ecart!.ecartPct], ['calcule', 'ecln_departemental', 'neuf', 4804, 8.2]);
  const bloc = etudeMarcheDepuisDvf(appel(ascain('collectif')), 'Ascain', { prixSortie: { valeurEurM2: 5200, base: 'TTC' } })!;
  assert.equal(bloc.avertissements![0], c.ecart!.texte.length > 400 ? `${c.ecart!.texte.slice(0, 399)}…` : c.ecart!.texte);
  assert.match(bloc.avertissements![0], /repère départemental ECLN 2026-T3, appartements neufs réservés — moins précis que des ventes autour de la parcelle/);
});

test('document d’étude de marché : option ecln → ligne du repère, écart libellé, source SDES ; sans option : inchangé', () => {
  const bloc = etudeMarcheDepuisDvf(appel(ascain('collectif')), 'Ascain')!;
  const prixSortie = { valeurEurM2: 5200, base: 'TTC' as const };
  const avant = documentDepuisBloc(bloc, EDITE, { prixSortie });
  assert.equal(avant.indicateurs.find((i) => /^Écart du prix/.test(i.libelle))!.valeur, '+16,6 % par rapport à l’ancien (neuf non disponible)');
  assert.equal(avant.confrontation.ecln, undefined);
  const ecln = referenceEcln('64065', bloc.typeReference);
  const d = documentDepuisBloc(bloc, EDITE, { prixSortie, ecln });
  assert.equal(d.indicateurs.find((i) => /^Écart du prix/.test(i.libelle))!.valeur, `+8,2 % par rapport à la ${NOM_APPART}`);
  const rep = d.indicateurs.find((i) => /^Prix moyen au m² — neuf, moyenne départementale ECLN/.test(i.libelle))!;
  assert.equal(rep.valeur, '4 804 €/m² TTC hors parking — Pyrénées-Atlantiques (64), 170 réservation(s) au trimestre');
  assert.match(rep.source, /^SDES, enquête ECLN, données départementales 2026-T3/);
  assert.ok(d.sources.some((s) => /^SDES, enquête ECLN/.test(s)));
  assert.equal(d.confrontation.ecln, ecln);
});

test('maisons sans ECLN publié (Calvados « secret ») → référence à l’ancien, libellé inchangé, ECLN dit non retenu', () => {
  const bloc = etudeMarcheDepuisDvf(appel(ascain()), 'Ascain')!;
  assert.equal(bloc.typeReference, 'Maison');
  const ecln = referenceEcln('14', 'Maison');
  assert.equal(ecln.statut, 'secret');
  const d = documentDepuisBloc(bloc, EDITE, { prixSortie: { valeurEurM2: 5200, base: 'TTC' }, ecln });
  assert.equal(d.indicateurs.find((i) => /^Écart du prix/.test(i.libelle))!.valeur, '+9,2 % par rapport à l’ancien (neuf non disponible)');
  assert.equal(d.confrontation.ecart!.origineReference, 'dvf_ancien');
  assert.ok(!d.indicateurs.some((i) => /ECLN/.test(i.libelle)));
  assert.match(d.confrontation.ecart!.texte, /Repère départemental ECLN : ECLN 2026-T3, maisons neuves réservées, Calvados \(14\) : prix couvert par le secret statistique/);
  // Même chaîne par le dossier banque (parcelle FICTIVE dans le Calvados, ventes d'Ascain). BANQUE-COHERENCE-1 : le bilan
  // programme est COLLECTIF → repère ECLN des APPARTEMENTS du Calvados (publié), plus celui des maisons (secret) ; AVANT :
  // « +9,2 % par rapport à l’ancien (neuf non disponible) » (maisons, type majoritaire des ventes) et aucun ECLN.
  const dos = dossierBanqueDepuisProjet(projet('14118', 'Caen (FICTIF)', ascain()), EDITE, { repereEcln: true });
  const ecln14 = referenceEcln('14', 'Appartement');
  const fr1 = (v: number) => `${v > 0 ? '+' : ''}${v.toFixed(1).replace('.', ',')} %`;
  assert.equal(ecln14.statut, 'disponible');
  assert.equal(ligne(tab(section(dos, /^1\./)), 'Écart prix de sortie / marché')[1], `${fr1(Math.round((5200 - ecln14.valeurEurM2!) / ecln14.valeurEurM2! * 1000) / 10)} par rapport à la ${nomRepereEcln(ecln14)} — base du prix retenu non précisée`);
  assert.ok(puces(section(dos, /^5\./)).some((p) => /ECLN/.test(p)));
});

test('dossier banque, Ascain collectif → ECLN 64 : section 5, synthèse, fiche ; sous le seuil +15 % : aucune alerte', () => {
  const p = projet('64065', 'Ascain', ascain('collectif'));
  // BANQUE-DECISIONS-1 (À VALIDER PAR ALBÉ) : le repère ECLN est activé par défaut ; l'ancienne sortie se demande par repereEcln: false.
  const sans = dossierBanqueDepuisProjet(p, EDITE, { repereEcln: false });
  assert.deepEqual(dossierBanqueDepuisProjet(p, EDITE).sections, dossierBanqueDepuisProjet(p, EDITE, { repereEcln: DECISION_ECLN_PAR_DEFAUT }).sections, 'défaut = décision DECISION_ECLN_PAR_DEFAUT');
  assert.equal(ligne(tab(section(sans, /^1\./)), 'Écart prix de sortie / marché')[1], '+16,6 % par rapport à l’ancien (neuf non disponible) — base du prix retenu non précisée');
  const d = dossierBanqueDepuisProjet(p, EDITE, { repereEcln: true });
  const attendu = `+8,2 % par rapport à la ${NOM_APPART} — base du prix retenu non précisée`;
  assert.equal(ligne(tab(section(d, /^1\./)), 'Écart prix de sortie / marché')[1], attendu);
  const s5 = section(d, /^5\./);
  const ind = tab(s5, 'Indicateurs de prix');
  assert.equal(ligne(ind, 'Écart du prix de sortie retenu au marché')[1], attendu);
  assert.equal(ligne(ind, 'Prix moyen au m² — neuf, moyenne départementale ECLN')[1], '4 804 €/m² TTC hors parking — Pyrénées-Atlantiques (64), 170 réservation(s) au trimestre');
  assert.ok(puces(s5).some((x) => /SDES, enquête ECLN, données départementales 2026-T3/.test(x)), 'source ECLN citée en section 5');
  const enc = encadres(s5)[0];
  assert.equal(enc.ton, 'info');
  assert.equal(enc.lignes.length, 1, 'aucune alerte sous +15 %');
  assert.ok(!vigilance(d).some((v) => /^Marché : prix de sortie retenu/.test(v)));
  const fiche = tab(d.fiche!, 'Indicateurs du comité');
  assert.deepEqual(ligne(fiche, 'Prix de sortie').slice(1), [`+8,2 % par rapport à la ${NOM_APPART}, base du prix non précisée`, '+15 % maximum (neuf)', 'sous le seuil de vigilance Mimmoza']);
  for (const t of textesDuDocument(d)) assert.doesNotMatch(t, INTERDITS);
});

test('dossier banque, Lyon 3e → ECLN 69 : +17,1 %, alerte section 11 et fiche (seuil +15 % appliqué à l’ECLN)', () => {
  const d = dossierBanqueDepuisProjet(projet('69383', 'Lyon 3e', lyon3()), EDITE, { repereEcln: true });
  const ec = /\+17,1 %/;
  assert.match(ligne(tab(section(d, /^1\./)), 'Écart prix de sortie / marché')[1], ec);
  const alerte = `Marché : prix de sortie retenu au bilan supérieur de 17,1 % à la moyenne départementale ECLN 2026-T3, appartements neufs réservés — repère moins précis que des ventes autour de la parcelle, au-delà du seuil de vigilance Mimmoza de +15 % (${DECISION_CONSTAT_BASE_PRIX ? 'base HT ou TTC du prix retenu non précisée, comparé tel quel' : 'base du prix retenu non précisée : TTC ou HT ? comparé tel quel'}) — prix de sortie à justifier.`; // BANQUE-DECISIONS-1 (À VALIDER PAR ALBÉ) : constat, plus de question
  assert.ok(vigilance(d).includes(alerte), 'alerte en section 11');
  const enc = encadres(section(d, /^5\./))[0];
  assert.equal(enc.ton, 'alerte');
  assert.equal(enc.lignes[1], alerte);
  const fiche = tab(d.fiche!, 'Indicateurs du comité');
  assert.deepEqual(ligne(fiche, 'Prix de sortie').slice(1), [`+17,1 % par rapport à la ${NOM_APPART}, base du prix non précisée`, '+15 % maximum (neuf)', 'au-dessus du seuil de vigilance Mimmoza']);
  // Sans le repère (repereEcln: false — BANQUE-DECISIONS-1 : activé par défaut) : aucune référence (ni neuf DVF suffisant, ni ancien) → écart non renseigné, comme avant.
  const sans = dossierBanqueDepuisProjet(projet('69383', 'Lyon 3e', lyon3()), EDITE, { repereEcln: false });
  assert.equal(vigilance(dossierBanqueDepuisProjet(projet('69383', 'Lyon 3e', lyon3()), EDITE)).includes(alerte), DECISION_ECLN_PAR_DEFAUT, 'défaut = décision DECISION_ECLN_PAR_DEFAUT');
  assert.ok(!vigilance(sans).some((v) => /^Marché : prix de sortie retenu/.test(v)));
});

test('alerteEcartPrixSortie sans repère transmis : libellé ECLN sans trimestre ni type (rien d’inventé)', () => {
  const e = confrontationMarcheDepuisDvf(appel(lyon3()), { valeurEurM2: 5200, base: 'TTC' })!.ecart!;
  assert.equal(alerteEcartPrixSortie(e), 'Marché : prix de sortie retenu au bilan supérieur de 17,1 % à la moyenne départementale ECLN, logements neufs réservés — repère moins précis que des ventes autour de la parcelle, au-delà du seuil de vigilance Mimmoza de +15 % — prix de sortie à justifier.');
});

test('neuf DVF suffisant (Grande-Ville fictive, parcelle FICTIVE dans le Rhône) : dossier strictement inchangé avec ou sans ECLN', () => {
  const p = projet('69383', 'Grande-Ville (FICTIF)', grandeVille());
  const avec = dossierBanqueDepuisProjet(p, EDITE, { repereEcln: true }), sans = dossierBanqueDepuisProjet(p, EDITE, { repereEcln: false });
  assert.deepEqual(dossierBanqueDepuisProjet(p, EDITE).sections, avec.sections, 'neuf DVF suffisant : même dossier quel que soit le défaut du repère ECLN');
  assert.match(ligne(tab(section(avec, /^1\./)), 'Écart prix de sortie / marché')[1], /par rapport au neuf \(VEFA\)/);
  assert.deepEqual(avec.sections, sans.sections);
  assert.deepEqual(avec.fiche, sans.fiche);
  const bloc = etudeMarcheDepuisDvf(appel(grandeVille()), 'Grande-Ville')!;
  const o = { prixSortie: { valeurEurM2: 6000, base: 'TTC' as const } };
  const a = documentDepuisBloc(bloc, EDITE, { ...o, ecln: referenceEcln('69383', 'Appartement') }), b = documentDepuisBloc(bloc, EDITE, o);
  assert.deepEqual([a.indicateurs, a.sources, a.avertissements, a.confrontation.ecart], [b.indicateurs, b.sources, b.avertissements, b.confrontation.ecart]);
  assert.equal(a.confrontation.ecart!.origineReference, 'dvf_neuf');
});
