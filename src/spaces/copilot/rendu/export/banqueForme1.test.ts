// src/spaces/copilot/rendu/export/banqueForme1.test.ts
// BANQUE-FORME-1 — défauts de forme GÉNÉRIQUES du modèle et des rendus (PDF, Word) relevés par l'audit AUDIT-BANQUE-1
// § 3 : accords de « non renseigné », formules à Σ, typographie française (espaces insécables), source courte
// « calcul Mimmoza » et légende en tête, colonnes « Valeur » trop étroites, couverture avec porteur et sans
// illustration générique. Données FICTIVES. Le contenu du dossier banque n'est pas modifié.
// npm test (node --import ./scripts/crochets-tests.mjs --test)
import test from 'node:test';
import assert from 'node:assert/strict';
import { inflateSync } from 'node:zlib';
import JSZip from 'jszip';
import { Packer } from 'docx';
import { jsPDF } from 'jspdf';
import { calculateChatBilan } from '../../../../../supabase/functions/_shared/finance/chatBilan.ts';
import type { ImageProjet } from '../../../../../supabase/functions/_shared/conversation/blocs.ts';
import { donneesProjetDepuisConversation, PROJET_VIDE, type DonneesProjet, type MessageProjet } from './donneesProjet.ts';
import { dossierBanqueDepuisProjet } from './dossierBanque.ts';
import {
  estNonRenseigne, INSECABLE, legendeSources, NON_RENSEIGNE, NON_RENSEIGNE_F, NON_RENSEIGNE_M, NON_RENSEIGNEES_F, NON_RENSEIGNES_M,
  nonRenseigne, nonRenseignePour, sansSigma, SOURCE_CALCUL_MIMMOZA, sourceLisible, texteRendu, textesDuDocument, typoRendu, type DocumentExport,
} from './documentExport.ts';
import { alignerLargeurInsecable, construirePdfDocument, LARGEUR_MIN_VALEUR, textePdfDocument } from './documentExportPdf.ts';
import { construireWordDocument } from './documentExportWord.ts';
import { couvertureDossierBanque, couvertureSansVisuel, MENTION_ILLUSTRATION, PRESENTE_PAR, textesCouverture } from './couverture.ts';

const NB = INSECABLE;
const EDITE = '2026-12-08';

/** Texte des flux d'un PDF jsPDF (flux décompressés, chaînes « (…) » déséchappées). */
function texteDuPdf(doc: jsPDF): string {
  const brut = Buffer.from(doc.output('arraybuffer')).toString('latin1');
  let out = '';
  for (const m of brut.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)) {
    try { out += inflateSync(Buffer.from(m[1], 'latin1')).toString('latin1'); } catch { out += m[1]; }
  }
  return out.replace(/\\([()\\])/g, '$1');
}
const wordXml = async (d: DocumentExport) => (await JSZip.loadAsync(await Packer.toBuffer(construireWordDocument(d)))).file('word/document.xml')!.async('string');

const docMinimal = (p: Partial<DocumentExport> = {}): DocumentExport => ({
  sujet: 'Dossier de financement', titre: 'Dossier de financement — Essai (FICTIF)', sousTitre: 'Essai', bandeau: [], manques: [], mention: 'Mention.', nomFichier: 'essai',
  sections: [{ titre: '1. Coûts', elements: [
    { type: 'tableau', tete: ['Poste', 'Montant HT', 'Calcul'], lignes: [['VRD / raccordements', '136 800 €', '6 % × base travaux (Σ lignes ci-dessus)'], ['Taxes', '84 562 €', '2%'], ['Base', '0€', '5%/an']] },
    { type: 'paragraphe', texte: 'Contrôle : Σ postes = coût total.' },
  ] }],
  ...p,
});

const bilanMsg = (): MessageProjet => ({ role: 'assistant', text: 'Bilan.', status: 'complete', createdAt: '2026-12-02T10:10:00Z',
  toolCalls: [{ id: 'tc-b', name: 'calculer_bilan_financier', status: 'success', output: JSON.parse(JSON.stringify(calculateChatBilan({ titre: 'Résidence des Tilleuls (FICTIF)', sdp_m2: 1200, prix_vente_m2_eur: 5200, foncier_eur: 900000, cout_travaux_eur_m2_sdp: 1900 }))) }] });

test('accords : nonRenseigne(genre, nombre), variantes nommées, constante historique inchangée', () => {
  assert.equal(NON_RENSEIGNE, 'non renseignée');
  assert.equal(nonRenseigne(), NON_RENSEIGNE);
  assert.deepEqual([nonRenseigne('m'), nonRenseigne('f'), nonRenseigne('m', 'p'), nonRenseigne('f', 'p')], ['non renseigné', 'non renseignée', 'non renseignés', 'non renseignées']);
  assert.deepEqual([NON_RENSEIGNE_M, NON_RENSEIGNE_F, NON_RENSEIGNES_M, NON_RENSEIGNEES_F], ['non renseigné', 'non renseignée', 'non renseignés', 'non renseignées']);
  for (const v of ['non renseigné', 'non renseignée', 'non renseignés', 'non renseignées']) assert.ok(estNonRenseigne(v), v);
  assert.equal(estNonRenseigne('Typologies : non renseignées'), false);
  assert.equal(estNonRenseigne('0 €'), false);
  // Libellés du dossier : premier nom du libellé, lexique fermé ; inconnu → forme historique.
  assert.equal(nonRenseignePour('Nombre de logements'), 'non renseigné');
  assert.equal(nonRenseignePour('Chiffre d’affaires TTC'), 'non renseigné');
  assert.equal(nonRenseignePour('Coût total HT'), 'non renseigné');
  assert.equal(nonRenseignePour('Résultat avant impôt'), 'non renseigné');
  assert.equal(nonRenseignePour('Prix de marché — neuf (VEFA)'), 'non renseigné');
  assert.equal(nonRenseignePour('Fonds propres'), 'non renseignés');
  assert.equal(nonRenseignePour('Commune'), 'non renseignée');
  assert.equal(nonRenseignePour('Marge sur chiffre d’affaires HT'), 'non renseignée');
  assert.equal(nonRenseignePour('Typologies'), 'non renseignées');
  assert.equal(nonRenseignePour('Libellé inconnu'), NON_RENSEIGNE);
});

test('Σ : écrit en toutes lettres avant le nettoyage de police (PDF et Word), formule juste, aucune parenthèse orpheline', async () => {
  assert.equal(sansSigma('6 % × base travaux (Σ lignes ci-dessus)'), '6 % × base travaux (somme des lignes ci-dessus)');
  assert.equal(sansSigma('Σ encours de crédit en début de mois × 4 % / 12'), 'somme des encours de crédit en début de mois × 4 % / 12');
  assert.equal(sansSigma('Σ section foncier'), 'somme de la section foncier');
  assert.equal(sansSigma('TVA : taux × (Σ prix − prix du foncier)'), 'TVA : taux × (somme des prix − prix du foncier)');
  assert.equal(sansSigma('max sur les mois de −Σ (flux)'), 'max sur les mois de −somme (flux)');
  assert.equal(sansSigma('aucun sigma'), 'aucun sigma');
  assert.equal(sansSigma(sansSigma('Σ lignes')), sansSigma('Σ lignes'));
  assert.equal(textePdfDocument('6 % × base travaux (Σ lignes ci-dessus)'), `6${NB}% × base travaux (somme des lignes ci-dessus)`);
  const d = docMinimal();
  const pdf = texteDuPdf(construirePdfDocument(d));
  assert.ok(pdf.includes('somme des lignes ci-dessus'));
  assert.ok(pdf.includes('somme des postes'));
  assert.ok(!pdf.includes('( lignes') && !pdf.includes('Σ'));
  const xml = await wordXml(d);
  assert.ok(xml.includes('somme des lignes ci-dessus') && !xml.includes('Σ'));
});

test('typographie : espace insécable avant % et €, entre chiffres groupés et unité ; chiffres et identifiants intacts', () => {
  assert.equal(NB, '\u00a0');
  assert.equal(typoRendu('2%'), `2${NB}%`);
  assert.equal(typoRendu('0€'), `0${NB}€`);
  assert.equal(typoRendu('5%/an'), `5${NB}%/an`);
  assert.equal(typoRendu('4,8 %'), `4,8${NB}%`);
  assert.equal(typoRendu('16 (1 020 m²)'), `16 (1${NB}020${NB}m²)`);
  assert.equal(typoRendu('4 208 204 €'), `4${NB}208${NB}204${NB}€`);
  assert.equal(typoRendu('1 200 €/m²'), `1${NB}200${NB}€/m²`);
  assert.equal(typoRendu('12 m à l’égout'), `12${NB}m à l’égout`);
  // Identifiants, dates, références et adresses web : inchangés.
  for (const t of ['64999000AB0123', '02/12/2026', 'Article UB 10, p. 29', 'CGI art. 1594-0 G A', 'https://exemple.invalid/a%20b', 'SDP × 0,85 [H]', '12 mois']) assert.equal(typoRendu(t), t, t);
  // Seules des espaces changent : mêmes caractères une fois les espaces retirées ; idempotente.
  for (const t of ['Taxes 84 562 € 2%', 'Base 4 420 000 € 0€ 5%/an', '1 020 m² × 5 200 €/m² TTC ÷ (1 + 20 %)']) {
    const r = typoRendu(t);
    assert.equal(r.replace(/[\s\u00a0]/g, ''), t.replace(/\s/g, ''), t);
    assert.equal(typoRendu(r), r);
  }
  // Word : même règle (texteRendu = Σ puis typographie).
  assert.equal(texteRendu('(Σ lignes) 2%'), `(somme des lignes) 2${NB}%`);
});

test('insécables dans le PDF : police standard (WinAnsi 0xA0), largeur d’une espace, aucune coupure dans « 1 020 m² »', () => {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.3);
  alignerLargeurInsecable(doc);
  assert.equal(doc.getTextWidth(`1${NB}020`), doc.getTextWidth('1 020'));
  const t = textePdfDocument('16 (1 020 m²)');
  assert.ok(t.includes(`1${NB}020${NB}m²`));
  // Coupure possible entre « 16 » et « (1 020 m²) », jamais à l'intérieur du nombre et de son unité.
  const lignes = doc.splitTextToSize(t, doc.getTextWidth(`(1${NB}020${NB}m²)`) + 0.5) as string[];
  assert.deepEqual(lignes.map((l) => l.trim()), ['16', `(1${NB}020${NB}m²)`]);
  // Le flux du PDF porte l'octet 0xA0 (espace insécable du jeu WinAnsi) et non un caractère hors police.
  const pdf = texteDuPdf(construirePdfDocument(docMinimal()));
  assert.ok(pdf.includes(`136${NB}800${NB}\x80`), 'montant + € insécables (€ = 0x80 en WinAnsi)');
  assert.ok(pdf.includes(`2${NB}%`) && pdf.includes(`5${NB}%/an`) && pdf.includes(`0${NB}\x80`));
});

test('colonnes « Valeur / Montant » : largeur minimale, la valeur « 16 (1 020 m²) » tient sur une ligne', () => {
  const longue = 'Bilan promoteur — source longue répétée qui occupe toute la largeur disponible de la colonne de droite, '.repeat(3);
  const d = docMinimal({ sections: [{ titre: '6. Programme', elements: [{ type: 'tableau', tete: ['Élément', 'Valeur', 'Source'], lignes: [['Logements libres', '16 (1 020 m²)', longue], ['Surface habitable vendable (SHAB)', '1 020 m²', longue]] }] }] });
  const doc = construirePdfDocument(d);
  const at = (doc as unknown as { lastAutoTable: { columns: { width: number }[]; body: { cells: Record<number, { text: string[] }> }[] } }).lastAutoTable;
  assert.ok(at.columns[1].width >= LARGEUR_MIN_VALEUR, `largeur ${at.columns[1].width}`);
  assert.equal(at.body[0].cells[1].text.length, 1, JSON.stringify(at.body[0].cells[1].text));
});

test('jargon : « moteur de bilan Mimmoza » → « calcul Mimmoza » ; légende facultative rendue en tête (PDF et Word)', async () => {
  assert.equal(SOURCE_CALCUL_MIMMOZA, 'calcul Mimmoza');
  assert.equal(sourceLisible('Bilan promoteur — moteur de bilan Mimmoza, calcul du 02/12/2026'), 'calcul Mimmoza');
  assert.equal(sourceLisible('SDP × 0,85 [H] — Bilan promoteur — moteur de bilan Mimmoza, calcul du 02/12/2026'), 'SDP × 0,85 [H] — calcul Mimmoza');
  assert.equal(sourceLisible('[H] SHAB ÷ 62 m² par logement — Bilan promoteur — moteur de bilan Mimmoza, date du calcul non précisée'), '[H] SHAB ÷ 62 m² par logement — calcul Mimmoza');
  assert.equal(sourceLisible('Bilan Mimmoza (moteur de bilan), 02/12/2026'), 'calcul Mimmoza');
  // Comportements existants gardés.
  assert.equal(sourceLisible('[H] défaut du moteur (BilanPromoteurPage.tsx, DEFAULT_ASSUMPTIONS marketingPctCa)'), '[H] valeur par défaut du bilan Mimmoza');
  assert.equal(sourceLisible('get_couts_construction, barème Mimmoza indexé BT01'), 'barème Mimmoza indexé BT01');
  const leg = legendeSources({ dateCalcul: '02/12/2026' });
  assert.equal(leg.titre, 'Lecture du document');
  assert.match(leg.lignes[0], /^\[H\] = hypothèse par défaut/);
  assert.match(leg.lignes[1], /^calcul Mimmoza = .*calcul du 02\/12\/2026/);
  assert.deepEqual(legendeSources({ hypotheses: false }).lignes.length, 1);
  assert.match(legendeSources().lignes[1], /date du calcul non précisée/);
  // Sans légende : rendu inchangé (aucun texte ajouté) ; avec : en tête, avant la première section.
  const sans = docMinimal();
  assert.ok(!texteDuPdf(construirePdfDocument(sans)).includes('Lecture du document'));
  const avec = docMinimal({ legende: leg });
  assert.ok(textesDuDocument(avec).includes(leg.lignes[0]));
  const pdf = texteDuPdf(construirePdfDocument(avec));
  const iLeg = pdf.indexOf('Lecture du document'), iSec = pdf.indexOf('1. Co');
  assert.ok(iLeg > 0 && iSec > iLeg, `légende ${iLeg} avant section ${iSec}`);
  assert.ok(pdf.includes('[H] = hypoth'));
  const xml = await wordXml(avec);
  assert.ok(xml.indexOf('Lecture du document') > 0 && xml.indexOf('Lecture du document') < xml.indexOf('1. Coûts'));
  assert.ok(!(await wordXml(sans)).includes('Lecture du document'));
});

const IMG = (id: string, nature: ImageProjet['nature']): ImageProjet =>
  ({ id, media: { seau: 'studio-rendus', chemin: `synthetique/${id}.jpg`, largeur: 1600, hauteur: 1000 }, nature, legende: 'Perspective', origine: { type: 'studio_job', id: 'job-1' } });
const projet = (visuels: ImageProjet[] = []): DonneesProjet => ({ ...PROJET_VIDE, titre: 'Résidence des Tilleuls (FICTIF)', parcelle: { idu: '64999000AB0123', commune: 'Villefictive', insee: '64999', surfaceM2: 1450 }, visuels });

test('couverture : porteur affiché quand il est fourni ; sans illustration générique sur option ; défaut inchangé', async () => {
  // Défaut inchangé : illustration générique avec sa mention, aucun porteur.
  const defaut = couvertureDossierBanque(projet(), EDITE);
  assert.equal(defaut.image.source, 'illustration');
  assert.equal(defaut.porteur, undefined);
  assert.equal(defaut.sansIllustration, undefined);
  assert.ok(textesCouverture(defaut).includes(MENTION_ILLUSTRATION));
  assert.ok(!textesCouverture(defaut).some((t) => t.startsWith(PRESENTE_PAR)));
  // Porteur : affiché (espaces normalisées) ; vide = absent.
  const c = couvertureDossierBanque(projet(), EDITE, { porteur: '  SCCV  Les Tilleuls (FICTIVE) ', sansIllustration: true });
  assert.equal(c.porteur, 'SCCV Les Tilleuls (FICTIVE)');
  assert.equal(couvertureDossierBanque(projet(), EDITE, { porteur: '   ' }).porteur, undefined);
  // Sans illustration : aucune image, aucune mention imprimée, même en repli.
  assert.equal(c.image.source, 'aucune');
  assert.deepEqual(textesCouverture(c).filter((t) => /Illustration|non contractuel/.test(t)), []);
  assert.ok(textesCouverture(c).includes('Présenté par SCCV Les Tilleuls (FICTIVE)'));
  // Un visuel RÉEL du projet reste utilisé ; s'il est illisible, repli SANS illustration.
  const reel = couvertureDossierBanque(projet([IMG('r1', 'rendu_fidele')]), EDITE, { sansIllustration: true });
  assert.equal(reel.image.source, 'projet');
  assert.equal(couvertureSansVisuel(reel).image.source, 'aucune');
  assert.equal(couvertureSansVisuel(couvertureDossierBanque(projet([IMG('r1', 'rendu_fidele')]), EDITE)).image.source, 'illustration');
  // Rendus : porteur sur la couverture PDF (page 1) et Word, sans mention d'image.
  const d = { ...dossierBanqueDepuisProjet(projet(), EDITE), couverture: c };
  const pdf = texteDuPdf(construirePdfDocument(d));
  assert.ok(pdf.includes('Pr\xe9sent\xe9 par SCCV Les Tilleuls (FICTIVE)'));
  assert.ok(!pdf.includes('ne repr\xe9sente pas le projet'));
  const xml = (await JSZip.loadAsync(await Packer.toBuffer(construireWordDocument(d)))).file('word/document.xml')!.async('string');
  const x = await xml;
  assert.ok(x.includes('Présenté par SCCV Les Tilleuls (FICTIVE)'));
  assert.ok(!x.includes(MENTION_ILLUSTRATION));
});

test('dossier synthétique (bilan du moteur) : formules « somme des … » en PDF et Word, contenu du modèle inchangé', async () => {
  const p = donneesProjetDepuisConversation([{ role: 'user', text: 'Prépare le dossier.' }, bilanMsg()]);
  const d = dossierBanqueDepuisProjet(p, EDITE);
  // Le modèle garde ses textes (aucun changement de contenu) : le Σ du moteur y est toujours.
  assert.ok(textesDuDocument(d).some((t) => t.includes('(Σ lignes ci-dessus)')));
  const pdf = texteDuPdf(construirePdfDocument(d));
  assert.ok(pdf.includes('base travaux (somme des lignes ci-dessus)'));
  assert.ok(!pdf.includes('( lignes ci-dessus)'));
  const xml = await wordXml(d);
  assert.ok(xml.includes('base travaux (somme des lignes ci-dessus)'));
  assert.ok(!/\d[ ]?(%|€)/.test(xml.replace(/<[^>]+>/g, '').replace(/\d{4}-\d{2}/g, '')), 'aucun « 2 % » ni « 0 € » avec espace sécable dans le Word');
});
