// src/spaces/copilot/rendu/export/banqueIntegration3.test.ts
// BANQUE-INTEGRATION-3 (08/12/2026, nuit) — dossier de financement après fusion de BANQUE-FICHE-1, BANQUE-LOTS-1,
// BANQUE-TABLEUR-1 et BANQUE-PJ-1 et leurs raccordements : projet complet FICTIF (urbanisme, marché DVF « Ville-Moyenne »
// FICTIF, bilan = vraie sortie du moteur unique) avec pièces déclarées, grille de prix par lot et 2 pièces jointes
// FICTIVES (un PDF jsPDF, une image PNG). Contrôles : UN SEUL taux de pré-commercialisation (fiche, section 7, section 11,
// annexe A, classeur Excel), fiche sur une page, table des annexes dans le PDF, le Word et l'archive, classeur dans
// l'archive, titre « Pré-dossier » gardé à l'export, même vigilance VEFA (fiche, section 11, classeur), aucun mot interdit.
// Sous Windows : node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/banqueIntegration3.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import JSZip from 'jszip';
import ExcelJS from 'exceljs';
import { jsPDF } from 'jspdf';
import { Packer } from 'docx';
import { calculateChatBilan } from '../../../../../supabase/functions/_shared/finance/chatBilan.ts';
import { construireEtudeMarche } from '../../../../../supabase/functions/_shared/marche/etudeMarche.ts';
import { SOURCE_FICTIVE, VILLE_MOYENNE_FICTIVE, villeMoyenneFictive } from '../../../../../supabase/functions/_shared/marche/__fixtures__/dvf-fictif.ts';
import type { BlocContraintesReglementaires } from '../../../../../supabase/functions/_shared/conversation/blocs.ts';
import { donneesProjetDepuisConversation, type DonneesProjet, type MessageProjet } from './donneesProjet.ts';
import { dossierBanqueDepuisProjet, TITRE_PRE_DOSSIER } from './dossierBanque.ts';
import { montantPrecommercialisationRetenu, tauxPrecommercialisation, VIGILANCE_VEFA_JALONS, vigilanceVefaOutil, type OptionsFinancement } from './dossierBanqueFinancement.ts';
import { TITRE_SECTION_PIECES } from './dossierBanquePieces.ts';
import { pct, textesDuDocumentComplet, type DocumentExport, type SectionDocument } from './documentExport.ts';
import { construirePdfDocument, MARQUE_FICHE } from './documentExportPdf.ts';
import { construireWordDocument } from './documentExportWord.ts';
import { couvertureAvecOptionsBanque, couvertureDossierBanque, optionsCouvertureBanque, TITRE_COUVERTURE } from './couverture.ts';
import { textesFiche, TITRE_FICHE_COMITE } from './ficheComite.ts';
import { CHAMPS_PIECES, etatCommercialisation, PIECES, validerChamp, type LotDeclare, type PiecesDeclarees } from './piecesDeclarees.ts';
import {
  clePiecesJointesConversation, etatPiecesJointes, joindreFichier, stockageMemoire, tableDesAnnexes, TITRE_SECTION_PIECES_JOINTES, type FichierRecu,
} from './piecesJointes.ts';
import { assemblerDossierComplet, NOM_FICHIER_EMPREINTES } from './dossierComplet.ts';
import { construireClasseurBilanTresorerie, nomFichierBilanTresorerie, ONGLETS } from './bilanTresorerieExcel.ts';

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
  toolCalls: [{ id: 'b', name: 'calculer_bilan_financier', status: 'success', output: JSON.parse(JSON.stringify(calculateChatBilan(e, null, { tresorerie: true }))) }] }); // BANQUE-REPRISE-1 : interrupteur COPILOT_BILAN_TRESORERIE allumé
const Q: MessageProjet = { id: 'conv-integ-3', role: 'user', text: 'Prépare le dossier banque.' };
const complet = (): DonneesProjet => donneesProjetDepuisConversation([Q, urbanisme(), marche(), bilan()]);
/** BANQUE-FUSION-5 : sortie RÉELLE du moteur de main b82db0de pour ENTREE (forme sans trésorerie transmise, celle des
 *  conversations déjà enregistrées) ; égalité avec la sortie actuelle dépouillée vérifiée dans banqueMoteur1-sorties (banqueMoteurFront1). */
const SORTIE_MAIN = (JSON.parse(readFileSync(new URL('./__fixtures__/moteurMain-sortie-reference.json', import.meta.url), 'utf8')) as { reference_sans_option: { entree: unknown; sortie: unknown } }).reference_sans_option;
const completMain = (): DonneesProjet => { assert.deepEqual(SORTIE_MAIN.entree, ENTREE); const b = bilan(); return donneesProjetDepuisConversation([Q, urbanisme(), marche(), { ...b, toolCalls: [{ ...b.toolCalls![0], output: structuredClone(SORTIE_MAIN.sortie) }] }]); };
const partiel = (): DonneesProjet => donneesProjetDepuisConversation([Q, bilan({ sdp_m2: 800, foncier_eur: 400000 })]);
const TOUTES: PiecesDeclarees = {
  foncierNature: 'compromis', foncierDateSignature: '2026-10-15', foncierPrix: 913579, foncierConditions: 'Obtention du permis de construire définitif ; financement', foncierDateLimite: '2027-06-30',
  permisStatut: 'obtenu', permisDateDepot: '2026-06-01', permisDateObtention: '2026-11-02', permisNumero: 'PC 064 999 26 X0042', permisDateAffichage: '2026-11-05', recoursStatut: 'aucun_recours_connu',
  reservationsNombre: 7, reservationsMontant: 1357911, gfaStatut: 'demandee', gfaGarant: 'Banque Fictive du Sud',
  promoteurSociete: 'Promotion Fictive SAS', promoteurForme: 'SAS', promoteurAnnees: 12, promoteurDirigeants: 'Paul Exemple (président)',
  sccvNom: 'SCCV Les Tilleuls Fictifs', contactNom: 'Jeanne Exemple', contactTelephone: '05 00 00 00 00', contactEmail: 'contact@exemple.invalid',
  dateDemarrage: '2027-03-01', apportFondsPropres: 802468, creditSollicite: 3197531, declareLe: Object.fromEntries(PIECES.map((p) => [p.cle, EDITE])),
};
/** Grille FICTIVE : 4 lots ; 2 réservés, 1 acté, 1 libre (prix et surfaces inventés pour le test seulement). */
const LOTS: LotDeclare[] = [
  { numero: 'A01', typologie: 'T2', etage: 'RDC', surfaceM2: 45.5, annexes: 'parking P01', prixTtc: 236600, statut: 'reserve', dateReservation: '2026-10-01', financementAcquereur: 'oui' },
  { numero: 'A02', typologie: 'T3', etage: 'R+1', surfaceM2: 64, prixTtc: 332800, statut: 'acte', dateReservation: '2026-09-15', financementAcquereur: 'oui' },
  { numero: 'A03', typologie: 'T3', etage: 'R+1', surfaceM2: 66, prixTtc: 343200, statut: 'reserve', dateReservation: '2026-11-20', financementAcquereur: 'inconnu' },
  { numero: 'A04', typologie: 'T4', etage: 'R+2', surfaceM2: 82, prixTtc: 426400, statut: 'libre' },
];
const AVEC_GRILLE: PiecesDeclarees = { ...TOUTES, lots: LOTS };
const conversation = (): MessageProjet[] => [Q, urbanisme(), marche(), bilan()];
const CONV = clePiecesJointesConversation(conversation());
const fichier = (nom: string, octets: Uint8Array): FichierRecu => ({ nom, taille: octets.byteLength, lire: async () => octets });
/** PDF fictif généré par jsPDF. */
const pdfFictif = (texte: string) => { const d = new jsPDF(); d.text(texte, 20, 20); return new Uint8Array(d.output('arraybuffer')); };
/** Image PNG fictive 1 × 1 pixel. */
const PNG = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'));
const PROMESSE = pdfFictif('Compromis de vente FICTIF');
/** 2 pièces jointes fictives dans un stockage en mémoire (même interface que celui du navigateur). */
async function piecesJointes() {
  const s = stockageMemoire();
  await joindreFichier(s, CONV, 'promesse_compromis', fichier('compromis.pdf', PROMESSE), '2026-12-08T09:00:00Z');
  await joindreFichier(s, CONV, 'plans', fichier('plan masse.png', PNG), '2026-12-08T09:05:00Z');
  const pj = await s.lister(CONV);
  assert.equal(pj.length, 2);
  const annexesJointes: OptionsFinancement['annexesJointes'] = { table: tableDesAnnexes(pj), nonJointes: etatPiecesJointes(pj).nonJointes };
  const avecContenu = await Promise.all(pj.map(async (piece) => ({ piece, contenu: await s.lireContenu(CONV, piece.id) })));
  return { annexesJointes, avecContenu };
}
const options = (annexesJointes?: OptionsFinancement['annexesJointes']) => ({ pieces: AVEC_GRILLE, dateDemarrage: AVEC_GRILLE.dateDemarrage, ...(annexesJointes ? { annexesJointes } : {}) });

type Tableau = Extract<SectionDocument['elements'][number], { type: 'tableau' }>;
const section = (d: DocumentExport, re: RegExp) => { const s = d.sections.find((x) => re.test(x.titre)); assert.ok(s, String(re)); return s!; };
const tab = (s: SectionDocument, titre?: string): Tableau => { const t = s.elements.find((e) => e.type === 'tableau' && (titre === undefined || e.titre === titre)); assert.ok(t && t.type === 'tableau', titre); return t as Tableau; };
const ligne = (t: { lignes: readonly (readonly string[])[] }, debut: string) => { const l = t.lignes.find((x) => x[0].startsWith(debut)); assert.ok(l, debut); return l!; };
const puces = (s: SectionDocument) => s.elements.flatMap((e) => (e.type === 'puces' ? [...e.items] : []));
/** Lignes lisibles d'une section : une ligne de tableau par ligne (cellules jointes par « | »), chaque puce, chaque paragraphe. */
const lignesSection = (s: SectionDocument): string[] => [s.titre, ...s.elements.flatMap((e) => (e.type === 'tableau' ? [e.titre ?? '', ...e.lignes.map((l) => l.join(' | '))]
  : e.type === 'paragraphe' ? [e.texte] : e.type === 'puces' ? [...e.items] : e.type === 'encadre' ? [...e.lignes] : [e.legende]))];
/** Texte lisible d'un PDF jsPDF (flux décompressés le cas échéant). */
function textePdf(o: Uint8Array): string {
  const brut = Buffer.from(o).toString('latin1');
  let t = brut;
  for (const m of brut.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)) { try { t += inflateSync(Buffer.from(m[1], 'latin1')).toString('latin1'); } catch { /* flux non compressé */ } }
  return t;
}
const pagesPdf = (d: DocumentExport) => { const pdf = construirePdfDocument(d); return { pdf, pages: Array.from({ length: pdf.getNumberOfPages() }, (_, i) => (pdf.internal as unknown as { pages: string[][] }).pages[i + 1].join('\n')) }; };
async function xmlWord(d: DocumentExport): Promise<string> {
  return (await JSZip.loadAsync(await Packer.toBuffer(construireWordDocument(d)))).file('word/document.xml')!.async('string');
}
async function classeurRelu(d: DonneesProjet, o: OptionsFinancement) {
  const { classeur } = construireClasseurBilanTresorerie(d, EDITE, o);
  const octets = new Uint8Array(await classeur.xlsx.writeBuffer() as ArrayBuffer);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(octets.buffer.slice(octets.byteOffset, octets.byteOffset + octets.byteLength) as ArrayBuffer);
  return { wb, octets };
}
function textesClasseur(wb: ExcelJS.Workbook): string[] {
  const t: string[] = [];
  wb.eachSheet((s) => s.eachRow((r) => r.eachCell((c) => { if (typeof c.value === 'string') t.push(c.value); })));
  return t;
}
const INTERDITS = /\bconformes?\b|\bconformité\b|\bpurgée?s?\b|norme bancaire/i;

test('un seul taux de pré-commercialisation (grille de prix) : fiche, section 7, section 11, annexe A et classeur Excel', async () => {
  const p = complet();
  const d = dossierBanqueDepuisProjet(p, EDITE, options());
  const caTtc = p.bilan!.caTtc!;
  const montant = etatCommercialisation(LOTS).montantReserveTtc!;
  assert.equal(montant, 236600 + 332800 + 343200);
  assert.deepEqual(montantPrecommercialisationRetenu(AVEC_GRILLE), { montant, origine: 'grille' });
  const taux = tauxPrecommercialisation(montant, caTtc)!;
  const attendu = pct(taux);
  // Le montant global déclaré (1 357 911 €) donnerait un autre taux : la grille fait foi.
  assert.notEqual(pct(tauxPrecommercialisation(TOUTES.reservationsMontant, caTtc)), attendu);
  // Section 7 et fiche (qui la reprend).
  const l7 = ligne(tab(section(d, /^7\./), 'Indicateurs du comité de crédit'), 'Pré-commercialisation');
  assert.equal(l7[1], attendu);
  assert.match(l7[2], /grille de prix DÉCLARÉE/);
  assert.equal(ligne(tab(d.fiche!, 'Indicateurs du comité'), 'Pré-commercialisation')[1], attendu);
  // Section 11 : point de vigilance au même taux.
  const v11 = puces(section(d, /^11\./));
  const p11 = v11.find((x) => /^Indicateurs : pré-commercialisation/.test(x));
  assert.ok(p11 && p11.includes(`de ${attendu} du CA TTC (grille de prix déclarée)`), p11);
  // Annexe A : taux de la grille.
  const a = section(d, new RegExp(`^${TITRE_SECTION_PIECES.slice(0, 8)}`));
  assert.equal(ligne(tab(a, 'Pré-commercialisation'), 'Taux de pré-commercialisation calculé (grille de prix)')[1], attendu);
  assert.equal(ligne(tab(a, 'État de commercialisation (calcul Mimmoza sur la grille déclarée)'), 'Taux de pré-commercialisation')[1], attendu);
  // Tout le dossier (fiche comprise) : chaque ligne qui parle de pré-commercialisation ne porte que CE taux, hors le seuil
  // (40 %) et hors la ligne « repli, non retenu » de l'annexe A et son constat d'écart (exigés par banqueLots1.test.ts).
  const toutes = [...lignesSection(d.fiche!), ...d.sections.flatMap(lignesSection)].filter((x) => /pré-commercialisation/i.test(x) && !/repli, non retenu|différent de plus de/.test(x));
  assert.ok(toutes.length >= 6, String(toutes.length));
  for (const x of toutes) for (const m of x.matchAll(/(\d+(?:,\d+)?) %/g)) if (m[0] !== '40 %') assert.equal(m[0], attendu, x);
  // Classeur Excel : même taux (cellule en pourcentage) et même point de vigilance.
  const { wb } = await classeurRelu(p, options());
  const syn = wb.getWorksheet(ONGLETS.synthese)!;
  let valeur: number | null = null, calcul = '';
  syn.eachRow((r) => { if (r.getCell(1).value === 'Pré-commercialisation / CA TTC') { valeur = r.getCell(2).value as number; calcul = String(r.getCell(3).value); } });
  assert.equal(typeof valeur, 'number');
  assert.equal(Math.round(valeur! * 1000) / 10, taux);
  assert.equal(calcul, l7[2]);
  assert.ok(textesClasseur(wb).includes(`• ${p11}`));
});

test('même vigilance VEFA dans la fiche, la section 11 et le classeur', async () => {
  // BANQUE-FUSION-5 : sortie actuelle de l'outil (contrôle VEFA transmis, BANQUE-MOTEUR-1) → texte du contrôle ; sortie du
  // moteur de main (conversations enregistrées) → texte générique d'avant. Chaque fois : le même texte aux trois endroits.
  const actuel = complet();
  const cas: [string, DonneesProjet, string, string][] = [
    ['sortie actuelle', actuel, vigilanceVefaOutil(actuel.bilan!.appelsFondsVefa!), VIGILANCE_VEFA_JALONS],
    ['sortie du moteur de main', completMain(), VIGILANCE_VEFA_JALONS, vigilanceVefaOutil(actuel.bilan!.appelsFondsVefa!)],
  ];
  for (const [nom, p, attendu, autre] of cas) {
    const d = dossierBanqueDepuisProjet(p, EDITE, options());
    assert.ok(puces(section(d, /^11\./)).includes(attendu), nom);
    assert.ok(puces(d.fiche!).includes(attendu), `${nom} : point VEFA repris dans la fiche`);
    const { wb } = await classeurRelu(p, options());
    assert.ok(textesClasseur(wb).includes(`• ${attendu}`), nom);
    assert.ok(![...puces(section(d, /^11\./)), ...puces(d.fiche!)].includes(autre), `${nom} : un seul texte VEFA`);
  }
});

test('fiche sur UNE page (projet complet, pièces, grille, pièces jointes) ; préventes de la fiche = grille', async () => {
  const { annexesJointes } = await piecesJointes();
  const d = dossierBanqueDepuisProjet(complet(), EDITE, options(annexesJointes));
  assert.equal(ligne(tab(d.fiche!, 'État des pièces'), 'Préventes')[2], '3 lots réservés ou actés sur 4 (grille de prix), 912 600 € TTC');
  const { pdf, pages } = pagesPdf(d);
  assert.equal(pdf.getNumberOfPages(), construirePdfDocument({ ...d, fiche: undefined }).getNumberOfPages() + 1, 'une page de plus exactement');
  const marque = (x: string) => x.includes(MARQUE_FICHE.slice(0, 7)) && /FICHE COMIT/.test(x);
  assert.ok(marque(pages[1]) && /Fiche de synth/.test(pages[1]), 'fiche en page 2');
  assert.match(pages[1], /Montants : calcul Mimmoza/, 'dernière ligne de la fiche sur la même page');
  assert.doesNotMatch(pages[1], /Lecture du document|Sommaire/);
  assert.ok(!marque(pages[2]) && !/Montants : calcul Mimmoza|Principaux points de vigilance/.test(pages[2]), 'rien de la fiche en page 3');
});

test('table des annexes : dans le dossier (PDF simple et Word) avec l’option, au sommaire ; dossier inchangé sans pièce jointe', async () => {
  const { annexesJointes } = await piecesJointes();
  const p = complet();
  const sans = dossierBanqueDepuisProjet(p, EDITE, options());
  assert.equal(JSON.stringify(dossierBanqueDepuisProjet(p, EDITE, { ...options(), annexesJointes: null })), JSON.stringify(sans));
  const d = dossierBanqueDepuisProjet(p, EDITE, options(annexesJointes));
  assert.equal(d.sections.length, sans.sections.length + 1);
  assert.deepEqual(d.sections.slice(0, -1), sans.sections);
  assert.equal(d.sections.at(-1)!.titre, TITRE_SECTION_PIECES_JOINTES);
  assert.equal(d.sommaire!.at(-1), TITRE_SECTION_PIECES_JOINTES);
  assert.deepEqual(d.sommaire, [TITRE_FICHE_COMITE, ...d.sections.map((s) => s.titre)]);
  const pdf = textePdf(new Uint8Array(construirePdfDocument(d).output('arraybuffer')));
  for (const t of ['Table des annexes', 'Annexe 1', 'Annexe 2', 'compromis.pdf']) assert.ok(pdf.includes(t), `PDF : ${t}`);
  const xml = await xmlWord(d);
  for (const t of ['Table des annexes — pièces jointes', 'Annexe 1', 'Annexe 2', 'compromis.pdf', 'plan masse.png']) assert.ok(xml.includes(t), `Word : ${t}`);
});

test('dossier complet (.zip) : table des annexes une seule fois, classeur Excel joint, pièces intactes, empreintes', async () => {
  const { annexesJointes, avecContenu } = await piecesJointes();
  const p = complet();
  const d = dossierBanqueDepuisProjet(p, EDITE, options(annexesJointes));
  const { octets: classeur } = await classeurRelu(p, options());
  const nomClasseur = nomFichierBilanTresorerie(p, EDITE);
  assert.match(nomClasseur, /\.xlsx$/);
  const r = await assemblerDossierComplet(d, new Map(), avecContenu, EDITE, new Date(2026, 11, 8, 22, 0, 0), { classeur: { nom: nomClasseur, octets: classeur } });
  assert.deepEqual(r.ecartees, []);
  assert.equal(r.document.sections.length, d.sections.length, 'table déjà présente : remplacée, pas ajoutée une seconde fois');
  assert.equal(r.document.sections.filter((s) => s.titre === TITRE_SECTION_PIECES_JOINTES).length, 1);
  assert.deepEqual(r.document.sommaire, d.sommaire);
  const z = await JSZip.loadAsync(r.octets);
  const noms = Object.keys(z.files);
  assert.deepEqual(noms, [`${d.nomFichier}.pdf`, 'table-des-annexes.pdf', nomClasseur, 'annexe-01-promesse-compromis-compromis.pdf', 'annexe-02-plans-plan-masse.png', NOM_FICHIER_EMPREINTES]);
  assert.deepEqual(await z.file(nomClasseur)!.async('uint8array'), classeur);
  assert.deepEqual(await z.file('annexe-01-promesse-compromis-compromis.pdf')!.async('uint8array'), PROMESSE);
  assert.deepEqual(await z.file('annexe-02-plans-plan-masse.png')!.async('uint8array'), PNG);
  const relu = new ExcelJS.Workbook();
  await relu.xlsx.load((await z.file(nomClasseur)!.async('uint8array')).buffer as ArrayBuffer);
  assert.ok(relu.getWorksheet(ONGLETS.synthese) && relu.getWorksheet(ONGLETS.tresorerie));
  const dossierPdf = textePdf(await z.file(`${d.nomFichier}.pdf`)!.async('uint8array'));
  assert.equal(dossierPdf.split('Table des annexes').length - 1 >= 1, true);
  assert.match(await z.file(NOM_FICHIER_EMPREINTES)!.async('string'), new RegExp(`^[0-9a-f]{64}  ${nomClasseur.replace(/[.]/g, '\\.')}$`, 'm'));
  // Sans classeur : archive de BANQUE-PJ-1 inchangée (aucun fichier en plus).
  const r2 = await assemblerDossierComplet(d, new Map(), avecContenu, EDITE, new Date(2026, 11, 8, 22, 0, 0));
  assert.ok(!Object.keys((await JSZip.loadAsync(r2.octets)).files).includes(nomClasseur));
  // L'export du navigateur assemble bien le classeur et la table du dossier (code source).
  const exp = readFileSync(new URL('./exporterDossierProjet.ts', import.meta.url), 'utf8');
  for (const a of ["import('./bilanTresorerieExcel')", 'construireClasseurBilanTresorerie(donnees, edite, { pieces, dateDemarrage: pieces.dateDemarrage ?? null })',
    '{ classeur: { nom: nomFichierBilanTresorerie(donnees, edite), octets: octetsClasseur } }', 'annexesDesPieces(pj)',
    "nature === 'dossier_banque' ? annexesDesPieces(await piecesJointesListees(messages)) : null"]) assert.ok(exp.includes(a), a);
});

test('titre « Pré-dossier de financement » gardé par la couverture reconstruite à l’export (simple et complet)', async () => {
  const p = partiel();
  const d = dossierBanqueDepuisProjet(p, EDITE, { pieces: TOUTES });
  assert.equal(d.couverture!.titre, TITRE_PRE_DOSSIER);
  // Ce que fait exporterDossierProjet.ts (preparerDocument, commun à l'export simple et au « Dossier complet ») :
  let c = couvertureDossierBanque(p, EDITE, { adresse: undefined, illustration: null });
  c = couvertureAvecOptionsBanque(c, optionsCouvertureBanque(TOUTES, null, undefined));
  assert.equal(c.titre, TITRE_COUVERTURE, 'la couverture reconstruite porte le titre générique…');
  const exporte: DocumentExport = { ...d, couverture: { ...c, titre: d.couverture!.titre } };
  assert.equal(exporte.couverture!.titre, TITRE_PRE_DOSSIER, '… et garde le titre du document');
  const exp = readFileSync(new URL('./exporterDossierProjet.ts', import.meta.url), 'utf8');
  assert.ok(exp.includes('d = { ...d, couverture: { ...c, titre: d.couverture.titre } };'));
  assert.ok(!exp.includes('d = { ...d, couverture: c };'));
  // Couverture du PDF (export simple) et du dossier de l'archive.
  const pdf = pagesPdf(exporte).pages[0];
  assert.match(pdf, /PR\S*-DOSSIER DE FINANCEMENT/);
  const r = await assemblerDossierComplet(exporte, new Map(), [], EDITE, new Date(2026, 11, 8, 22, 0, 0));
  assert.equal(r.document.couverture!.titre, TITRE_PRE_DOSSIER);
});

test('raccords d’écran et de formulaire : programme et pièces jointes sous « Compléter le dossier banque » ; durée du crédit ; SHAB transmise', () => {
  const comp = readFileSync(new URL('../../components/DocumentsProjet.tsx', import.meta.url), 'utf8');
  const iP = comp.indexOf('<PiecesBanque key={clePieces}'), iJ = comp.indexOf('<PiecesJointesBanque key={`pj:${clePieces}`}');
  assert.ok(iP > 0 && iJ > iP, 'pièces jointes sous les pièces déclarées');
  assert.ok(comp.includes('programme={donnees.bilan?.programme ?? donnees.programme ?? null}'));
  assert.ok(comp.includes("import { PiecesJointesBanque } from './PiecesJointesBanque';"));
  // Durée du crédit : champ déclaratif entier, repris par la fiche.
  const def = CHAMPS_PIECES.find((c) => c.cle === 'creditDureeMois');
  assert.ok(def && def.piece === 'credit' && def.libelle === 'Durée du crédit sollicité (mois)');
  assert.deepEqual(validerChamp('creditDureeMois', '24'), { valeur: 24 });
  assert.ok('erreur' in validerChamp('creditDureeMois', '24,5'));
  const d = dossierBanqueDepuisProjet(complet(), EDITE, { pieces: { ...AVEC_GRILLE, creditDureeMois: 24 } });
  assert.deepEqual(ligne(tab(d.fiche!, 'Demande et porteur'), 'Durée du crédit').slice(0, 2), ['Durée du crédit', '24 mois (déclarée)']);
  // SHAB du bilan transmise à l'annexe A : la grille est comparée au bilan.
  const a = lignesSection(section(dossierBanqueDepuisProjet(complet(), EDITE, options()), /^Annexe A/)).join('\n');
  assert.doesNotMatch(a, /SHAB du bilan non renseignée/);
});

test('aucun mot interdit : dossier complet, pré-dossier, fiche, table des annexes, classeur', async () => {
  const { annexesJointes } = await piecesJointes();
  const docs = [dossierBanqueDepuisProjet(complet(), EDITE, options(annexesJointes)), dossierBanqueDepuisProjet(partiel(), EDITE), dossierBanqueDepuisProjet(partiel(), EDITE, { pieces: AVEC_GRILLE })];
  for (const d of docs) {
    assert.doesNotMatch(textesDuDocumentComplet(d).join('\n'), INTERDITS);
    assert.doesNotMatch(textesFiche(d.fiche!).join('\n'), /purg|undefined|NaN/);
  }
  const { wb } = await classeurRelu(complet(), options());
  assert.doesNotMatch(textesClasseur(wb).join('\n'), INTERDITS);
});
