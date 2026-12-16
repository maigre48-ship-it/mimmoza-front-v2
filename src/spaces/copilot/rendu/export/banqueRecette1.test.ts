// src/spaces/copilot/rendu/export/banqueRecette1.test.ts
// BANQUE-RECETTE-1 (11/12/2026, soir) — défauts de FORME relevés en lisant les livrables téléchargés dans un vrai
// navigateur (banc /tmp/bq-recette-banc) : pluriels « (s) » non accordés, apostrophes droites, encadrés coupés à la
// moitié de leur largeur, lignes de tableau coupées entre deux pages, petits tableaux à cheval sur deux pages, titre de
// section seul en bas de page, phrase « repris sans recalcul (sections 1, 7 et 8) » dans un pré-dossier sans bilan,
// valeurs d'hypothèses sans séparateur de milliers dans le classeur, décimale relue « 45.5 » dans le formulaire.
// Données FICTIVES uniquement.
// Sous Windows : node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/banqueRecette1.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { calculateChatBilan } from '../../../../../supabase/functions/_shared/finance/chatBilan.ts';
import { accordsPluriels, apostrophes, typoRendu, type DocumentExport, type ElementDocument } from './documentExport.ts';
import { construirePdfDocument } from './documentExportPdf.ts';
import { ficheComite, type EntreesFiche } from './ficheComite.ts';
import { donneesProjetDepuisConversation, type MessageProjet } from './donneesProjet.ts';
import { construireClasseurBilanTresorerie } from './bilanTresorerieExcel.ts';
import { PiecesBanque } from '../../components/PiecesBanque.tsx';

const NB = ' ';

test('accord des pluriels « (s) » au rendu : nombre de la proposition, sinon texte inchangé', () => {
  const cas: [string, string][] = [
    ['Synthèse indicative avec 1 point(s) non résolu(s) : à vérifier', 'Synthèse indicative avec 1 point non résolu : à vérifier'],
    ['Urbanisme : 1 règle(s) à vérifier ou ambiguë(s) sur 2 lue(s).', 'Urbanisme : 1 règle à vérifier ou ambiguë sur 2 lues.'],
    ['3 réservé(s) ou acté(s)', '3 réservés ou actés'],
    ['calcul Mimmoza : (réservés + actés) ÷ 4 lot(s) de la grille', 'calcul Mimmoza : (réservés + actés) ÷ 4 lots de la grille'],
    ['16 logement(s) (estimation), dont 0 logement(s) social(aux)', '16 logements (estimation), dont 0 logement social'],
    ['Sensibilités : 3 scénario(s) sur 4 donnent un résultat négatif', 'Sensibilités : 3 scénarios sur 4 donnent un résultat négatif'],
    ['1 020 vente(s)', '1 020 ventes'],
    // Sans nombre dans la proposition, ou genre inconnu : inchangé.
    ['état des opérations non renseigné(s)', 'état des opérations non renseigné(s)'],
    ['2 vendeur(e)(s)', '2 vendeur(e)(s)'],
    // Chiffres des identifiants (T1, dates) : sans effet.
    ['T1 à T5 : répartition non renseignée', 'T1 à T5 : répartition non renseignée'],
  ];
  for (const [a, b] of cas) assert.equal(accordsPluriels(a), b, a);
  for (const [, b] of cas) assert.equal(accordsPluriels(b), b, `idempotent : ${b}`);
  // Passe aussi par la typographie du rendu (PDF et Word), avec les espaces insécables.
  assert.equal(typoRendu('4 vente(s) sur 2 km', true), `4 ventes sur 2${NB}km`);
  // BANQUE-REPRISE-1 : hors dossier banque (défaut), rendu de main inchangé.
  assert.equal(typoRendu('4 vente(s) sur 2 km'), `4 vente(s) sur 2${NB}km`);
});

test('apostrophe droite entre deux lettres → apostrophe typographique (rendu PDF, Word, classeur)', () => {
  assert.equal(apostrophes("Prix d'acquisition"), 'Prix d’acquisition');
  assert.equal(apostrophes("Intérêts sur l'encours"), 'Intérêts sur l’encours');
  assert.equal(apostrophes("'cité'"), "'cité'");
  assert.equal(typoRendu("Durée d'acquisition 3 mois", true), 'Durée d’acquisition 3 mois');
  assert.equal(typoRendu("Durée d'acquisition 3 mois"), "Durée d'acquisition 3 mois"); // BANQUE-REPRISE-1 : hors dossier banque
  // Les adresses web restent intactes.
  assert.equal(typoRendu("https://exemple.invalid/l'a", true), "https://exemple.invalid/l'a");
});

/** Texte de chaque page d'un PDF jsPDF (flux non compressés). */
const pagesDe = (d: DocumentExport): string[] => {
  const pdf = construirePdfDocument(d);
  return Array.from({ length: pdf.getNumberOfPages() }, (_, i) => (pdf.internal as unknown as { pages: string[][] }).pages[i + 1].join('\n'));
};
const docEssai = (elements: ElementDocument[], titreSection = '1. Section FICTIVE'): DocumentExport => ({
  sujet: 'Essai', titre: 'Document FICTIF', sousTitre: 'recette', bandeau: [], manques: [], mention: 'Mention.', nomFichier: 'essai',
  typographieRecette: true, // BANQUE-REPRISE-1 : rendu du dossier banque
  sections: [{ titre: titreSection, elements }],
});
const remplissage = (n: number): ElementDocument[] => Array.from({ length: n }, (_, i) => ({ type: 'paragraphe', texte: `Paragraphe de remplissage FICTIF numéro ${i + 1}.` }));

test('PDF : un encadré est découpé à la taille de SON texte (9 pt), pas à celle du titre précédent', () => {
  const long = 'ENCADRE ' + 'mot '.repeat(80);
  const [p] = pagesDe(docEssai([{ type: 'encadre', ton: 'alerte', lignes: [long] }]));
  const premiere = p.split('\n').find((l) => l.includes('(ENCADRE'))!;
  assert.ok(premiere, 'ligne de l’encadré trouvée');
  const texte = premiere.slice(premiere.indexOf('(') + 1, premiere.lastIndexOf(')'));
  // Largeur utile 170 mm à 9 pt ≈ 105 caractères ; découpée à 12,5 pt (titre de section) elle n'en avait que ≈ 75.
  assert.ok(texte.length >= 90, `première ligne de l’encadré : ${texte.length} caractères`);
});

test('PDF : une ligne de tableau n’est jamais coupée entre deux pages ; un petit tableau reste entier, avec son titre et celui de la section', () => {
  const cellule = `DEBUTLIGNE ${'texte long FICTIF '.repeat(14)}FINLIGNE`;
  const petit: ElementDocument = { type: 'tableau', titre: 'Petit tableau FICTIF', tete: ['Élément', 'Valeur'], lignes: [1, 2, 3, 4, 5].map((k) => [`PETIT${k}`, `${k} €`]) };
  for (let n = 0; n <= 70; n += 2) {
    const d: DocumentExport = {
      ...docEssai([...remplissage(n), { type: 'tableau', tete: ['Élément', 'Valeur', 'Statut'], lignes: [['A', '1', 'court'], ['B', '2', cellule], ['C', '3', 'court']] }]),
    };
    const pages = pagesDe(d);
    const iDebut = pages.findIndex((p) => p.includes('DEBUTLIGNE')), iFin = pages.findIndex((p) => p.includes('FINLIGNE'));
    assert.ok(iDebut >= 0 && iDebut === iFin, `remplissage ${n} : ligne coupée (pages ${iDebut + 1} et ${iFin + 1})`);
    const avecPetit = pagesDe({ ...docEssai(remplissage(n)), sections: [{ titre: '1. Section FICTIVE', elements: remplissage(n) }, { titre: '2. Sensibilités FICTIVES', elements: [petit] }] });
    const ip = [1, 2, 3, 4, 5].map((k) => avecPetit.findIndex((p) => p.includes(`(PETIT${k})`)));
    assert.ok(ip.every((i) => i === ip[0] && i >= 0), `remplissage ${n} : petit tableau sur pages ${ip.map((i) => i + 1).join(', ')}`);
    assert.ok(avecPetit[ip[0]].includes('Petit tableau FICTIF') && avecPetit[ip[0]].includes('2. Sensibilit'), `remplissage ${n} : titres du tableau et de la section avec lui`);
  }
});

test('PDF : un grand tableau ne laisse jamais son titre et son en-tête seuls en bas de page', () => {
  const grand: ElementDocument = { type: 'tableau', titre: 'Grand tableau FICTIF', tete: ['Élément', 'Valeur'], lignes: Array.from({ length: 30 }, (_, k) => [`GRAND${k + 1}`, `${k} € ${'précision FICTIVE '.repeat(12)}`]) };
  for (let n = 0; n <= 70; n += 1) {
    const pages = pagesDe(docEssai([...remplissage(n), grand]));
    const i = pages.findIndex((p) => p.includes('Grand tableau FICTIF'));
    assert.ok(pages[i].includes('(GRAND1)'), `remplissage ${n} : la première ligne suit le titre (page ${i + 1})`);
  }
});

const entreesFiche = (indicateurs: EntreesFiche['indicateurs']): EntreesFiche => ({
  titreProjet: 'Opération FICTIVE', editeLe: '2026-12-11', preDossier: indicateurs === null, synthese: [['Surface de plancher (SDP)', '800 m²', 'calcul Mimmoza']], indicateurs,
  ecart: null, alerteEcart: null, prixRetenu: null, pieces: {}, vigilance: [], dateCalcul: '02/12/2026', annexes: false,
});
const derniereLigne = (indicateurs: EntreesFiche['indicateurs']) => {
  const el = ficheComite(entreesFiche(indicateurs)).elements;
  const l = el[el.length - 1];
  assert.equal(l.type, 'paragraphe');
  return (l as { texte: string }).texte;
};

test('fiche comité : sans bilan complet, la fiche ne renvoie pas à des montants des sections 7 et 8 qui n’existent pas', () => {
  const pre = derniereLigne(null);
  assert.match(pre, /^Montants : calcul Mimmoza non abouti, aucun montant avancé ; surfaces du calcul du 02\/12\/2026 \(sections 1 et 6\)\./);
  assert.doesNotMatch(pre, /repris sans recalcul|sections 1, 7 et 8/);
  // Bilan complet : phrase inchangée.
  assert.match(derniereLigne([]), /^Montants : calcul Mimmoza du 02\/12\/2026, repris sans recalcul \(sections 1, 7 et 8\)\./);
});

test('classeur : valeurs d’hypothèses écrites comme au dossier (milliers séparés) ; libellés et formules sans « Σ » ni apostrophe droite', async () => {
  const ENTREE = { titre: 'Résidence FICTIVE', sdp_m2: 1200, prix_vente_m2_eur: 5200, foncier_eur: 900000, cout_travaux_eur_m2_sdp: 1900 };
  const conv: MessageProjet[] = [{ id: 'recette-1', role: 'user', text: 'Dossier banque.' }, { role: 'assistant', text: 'Bilan.', status: 'complete', createdAt: '2026-12-02T10:10:00Z',
    toolCalls: [{ id: 'b', name: 'calculer_bilan_financier', status: 'success', output: JSON.parse(JSON.stringify(calculateChatBilan(ENTREE))) }] }];
  const { classeur } = construireClasseurBilanTresorerie(donneesProjetDepuisConversation(conv), '2026-12-11');
  const colonne = (onglet: string, col: number) => { const out: string[] = []; classeur.getWorksheet(onglet)!.eachRow((r) => { const v = r.getCell(col).value; if (typeof v === 'string') out.push(v); }); return out; };
  const valeurs = colonne('Hypothèses et sources', 2);
  assert.ok(valeurs.includes('1 200 m²'), valeurs.join(' | '));
  assert.ok(valeurs.includes('900 000 €'));
  assert.ok(!valeurs.some((v) => /\d{4,} (?:€|m²)/.test(v)), 'aucun nombre de 4 chiffres ou plus sans séparateur');
  // Libellés des postes et des hypothèses, formules des postes (les puces de réserves reprennent le texte du bilan tel quel).
  const bilan = [...colonne('Bilan', 1), ...colonne('Bilan', 3), ...colonne('Hypothèses et sources', 1).filter((t) => !t.startsWith('•'))].join('\n');
  assert.ok(bilan.includes('Prix d’acquisition'));
  assert.doesNotMatch(bilan, /Σ|\p{L}'\p{L}/u);
});

test('formulaire des pièces : une surface décimale relue du stockage s’affiche « 45,5 », pas « 45.5 »', () => {
  const html = renderToStaticMarkup(h(PiecesBanque, { pieces: { lots: [{ numero: 'A01', typologie: 'T2', surfaceM2: 45.5, prixTtc: 236600, statut: 'reserve' }] }, onChange: () => {}, aujourdhui: '2026-12-11' }));
  assert.match(html, /value="45,5"/);
  assert.doesNotMatch(html, /value="45\.5"/);
});
