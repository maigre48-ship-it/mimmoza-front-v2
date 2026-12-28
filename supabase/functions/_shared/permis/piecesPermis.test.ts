// supabase/functions/_shared/permis/piecesPermis.test.ts — M10-M19-PERMIS-1 : dossier préparatoire au permis (M19).
// Entrées SYNTHÉTIQUES. Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test <ce fichier>
import assert from 'node:assert/strict';
import test from 'node:test';
import { MENTION_PERMIS, preparerPiecesPermis, type EntreePiecesPermis } from './piecesPermis.ts';
import { couperLignes, coupeDePrincipe, pagesTexte } from './pagesPermis.ts';
import { pdfDesPlanches } from '../fichiers/pdfPlanches.ts';

const entree = (o: Partial<EntreePiecesPermis> = {}): EntreePiecesPermis => ({
  titre: 'Essai', commune: 'Commune d’essai', parcelles: ['64065000AI0002'],
  bilan: { logements: 12, niveaux: 2, hauteur_egout_m: 5.4, emprise_m2: 605, emprise_pct: 25.76, surface_parcelle_m2: 2349, sdp_approchee_m2: 1095, shab_m2: 855, recul_min_mesure_m: 5.82 },
  urbanisme: { zone: 'UC', hauteur_max_m: 7, emprise_max_m2: 939 },
  situations: { abords_mh: 'non_constate', site: 'non_constate', spr: 'non_constate', ppr: 'non_constate' },
  pmr: { conformes: 9, non_conformes: 2, non_controlables: 6, points_non_conformes: ['Escalier commun — giron : ≈ 27 cm'] },
  perspective: false, ...o,
});
const piece = (d: ReturnType<typeof preparerPiecesPermis>, code: string) => d.pieces.find((p) => p.code === code)!;

test('pièces du Cerfa : PC1 à PC8 et attestations, chacune préparée ou à fournir, article cité par numéro', () => {
  const d = preparerPiecesPermis(entree());
  for (const c of ['PC1', 'PC2', 'PC3', 'PC4', 'PC5', 'PC6', 'PC7', 'PC8', 'PC16-1', 'Étude PPR', 'Secteur protégé', 'Accessibilité']) assert.ok(piece(d, c), c);
  assert.deepEqual(d.pieces.filter((p) => p.statut === 'preparee').map((p) => p.code), ['PC2', 'PC3', 'PC4']);
  assert.equal(piece(d, 'PC1').article, 'R.431-7 a)');
  assert.equal(piece(d, 'PC4').article, 'R.431-8');
  assert.equal(piece(d, 'PC16-1').statut, 'requise');
  assert.equal(piece(d, 'PC5').prepare, null, 'les plans de principe n’ont pas de façades');
  assert.ok(d.mentions.includes(MENTION_PERMIS));
  assert.match(MENTION_PERMIS, /aucun formulaire Cerfa n’est rempli au nom du demandeur/);
  assert.ok(d.sources.some((s) => s.url === 'https://www.service-public.gouv.fr/particuliers/vosdroits/F1986'));
  const notice = Object.fromEntries(d.notice.map((l) => [l.libelle, l.valeur]));
  assert.match(notice['Zonage du PLU'], /zone UC/);
  // À VALIDER PAR ALBÉ (TEXTES-PERMIS-1) : « maximum lu au PLU : 939 m² » / « : 7 m » avant. `emprise_max_m2` et
  // `hauteur_max_m` sont les plafonds CALCULÉS de l'enveloppe M03 : sans valeur lue transmise, ils ne sont plus dits « lus ».
  assert.match(notice['Emprise au sol'], /605 m².*plafond calculé par Mimmoza : 939 m²/);
  assert.match(notice['Hauteur'], /R\+1.*plafond calculé par Mimmoza : 7 m/);
  assert.match(notice['Stationnement'], /5 %/);
});

test('architecte : obligatoire au-delà de 150 m² ; en dessous, rappel « personne morale : toujours »', () => {
  const grand = preparerPiecesPermis(entree());
  assert.equal(grand.architecte.obligatoire, true);
  assert.match(grand.architecte.texte, /R\.431-2/);
  const petit = preparerPiecesPermis(entree({ bilan: { ...entree().bilan, sdp_approchee_m2: 120 } }));
  assert.equal(petit.architecte.obligatoire, false);
  assert.match(petit.architecte.texte, /personne morale.*TOUJOURS obligatoire \(loi n° 77-2/);
});

test('cumul PPRI + abords de monument historique (AC1) + site (AC2) : avis de l’ABF et PPR signalés en tête', () => {
  const d = preparerPiecesPermis(entree({ situations: { abords_mh: 'constate', site: 'constate', spr: 'non_constate', ppr: 'constate' } }));
  assert.match(d.alertes[0], /AC1.*AC2.*architecte des Bâtiments de France/);
  assert.match(d.alertes[1], /prévention des risques.*R\.431-16 f/);
  assert.equal(piece(d, 'Secteur protégé').statut, 'requise');
  assert.match(piece(d, 'Secteur protégé').a_faire, /R\.423-24/);
  assert.equal(piece(d, 'Étude PPR').statut, 'a_verifier');
  assert.match(d.notice.find((l) => l.libelle === 'À rédiger par l’architecte')!.valeur, /R\.431-14/);
  // Sans relevé (service muet) : jamais « sans objet ».
  const muet = preparerPiecesPermis(entree({ situations: { abords_mh: 'non_verifie', site: 'non_verifie', spr: 'non_verifie', ppr: 'non_verifie' } }));
  assert.equal(piece(muet, 'Secteur protégé').statut, 'a_verifier');
  assert.equal(piece(muet, 'Étude PPR').statut, 'a_verifier');
});

test('pages : coupure aux mots, pagination, coupe de principe et PDF lisibles', () => {
  const l = couperLignes('mot '.repeat(200), 3, 50);
  assert.ok(l.length > 5 && l.every((x) => x.length > 0));
  const pages = pagesTexte(Array.from({ length: 120 }, (_, i) => ({ style: 'texte' as const, texte: `Paragraphe ${i} — ${'texte '.repeat(20)}` })), { titre: 'Essai', pied: 'pied' });
  assert.ok(pages.length >= 3);
  const coupe = coupeDePrincipe({ titre: 'Essai', niveaux: [{ libelle: 'RDC', altitude_m: 0, hauteur_etage_m: 2.7 }, { libelle: 'R+1', altitude_m: 2.7, hauteur_etage_m: 2.7 }], profondeur_m: 12, hauteur_max_plu_m: 7, pied: 'pied', numero: 4 });
  assert.match(coupe, /hauteur maximale lue au PLU : 7,00 m/);
  assert.match(coupe, /5,40 m à l’égout/);
  const pdf = pdfDesPlanches([...pages, coupe].map((svg) => ({ svg })), { titre: 'Essai' });
  assert.equal(pdf.pages, pages.length + 1);
  assert.deepEqual(pdf.ignores, {});
  assert.equal(new TextDecoder().decode(pdf.octets.slice(0, 5)), '%PDF-');
});
