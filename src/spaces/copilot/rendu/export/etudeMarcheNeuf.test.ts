// src/spaces/copilot/rendu/export/etudeMarcheNeuf.test.ts
// BANQUE-007 — côté FRONT : indicateur du neuf (VEFA) et écart du prix de sortie dans l'adaptateur `get_dvf_comparables`
// et dans le document d'étude de marché. Données FICTIVES (jeu Grande-Ville du moteur) et extrait RÉEL d'Ascain.
// npm test (node --import ./scripts/crochets-tests.mjs --test)
import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { Packer } from 'docx';
import { construireEtudeMarche, type ParametresEtude } from '../../../../../supabase/functions/_shared/marche/etudeMarche.ts';
import { blocDepuisEtude } from '../../../../../supabase/functions/_shared/marche/blocEtudeMarche.ts';
import { indicateurNeufDepuisEtude } from '../../../../../supabase/functions/_shared/marche/prixNeuf.ts';
import { validerBloc, type BlocEtudeMarche } from '../../../../../supabase/functions/_shared/conversation/blocs.ts';
import { GRANDE_VILLE_FICTIVE, grandeVilleFictive, SOURCE_FICTIVE } from '../../../../../supabase/functions/_shared/marche/__fixtures__/dvf-fictif.ts';
import { ASCAIN, extraitReel, SOURCE_REELLE } from '../../../../../supabase/functions/_shared/marche/__fixtures__/dvf-reel.ts';
import { documentDepuisBloc } from './etudeMarcheDocument.ts';
import { construirePdfEtudeMarche } from './etudeMarchePdf.ts';
import { construireWordEtudeMarche } from './etudeMarcheWord.ts';
import { confrontationMarcheDepuisDvf, etudeMarcheDepuisDvf } from '../adaptateurs/marche.ts';

const gv = (o: Partial<ParametresEtude> = {}) => construireEtudeMarche(grandeVilleFictive(), {
  centre: { lat: GRANDE_VILLE_FICTIVE.lat, lon: GRANDE_VILLE_FICTIVE.lon }, centreOrigine: 'point', rayonM: 1000, mois: 24, aujourdhui: '2026-12-02',
  moisDisponibles: 72, commune: { insee: GRANDE_VILLE_FICTIVE.insee, nom: GRANDE_VILLE_FICTIVE.nom }, source: SOURCE_FICTIVE, typeProjet: 'collectif', ...o,
});
const ascain = () => construireEtudeMarche(extraitReel('ascain-64065-extrait.csv'), {
  centre: { lat: ASCAIN.lat, lon: ASCAIN.lon }, centreOrigine: 'point', rayonM: 1000, mois: 24, aujourdhui: '2026-12-02', moisDisponibles: 60,
  commune: { insee: ASCAIN.insee, nom: ASCAIN.nom }, source: SOURCE_REELLE,
});
const bloc = (e: unknown): BlocEtudeMarche => {
  const b = blocDepuisEtude(JSON.parse(JSON.stringify(e)), { ref: 'dvf-comparables-v1:essai' })!;
  assert.equal(validerBloc(b).erreur, null);
  return b;
};
const appel = (e: unknown) => ({ id: 'tc-n', name: 'get_dvf_comparables', status: 'success' as const, output: { status: 'ok', source: 'dvf-comparables-v1', data: { empty: false, etude: JSON.parse(JSON.stringify(e)) } } });
const ind = (d: ReturnType<typeof documentDepuisBloc>, re: RegExp) => d.indicateurs.find((i) => re.test(i.libelle));
const g = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

test('document sans prix de sortie : aucun écart ajouté, indicateur neuf calculé', () => {
  const d = documentDepuisBloc(bloc(gv()), '2026-12-08');
  assert.equal(d.confrontation.ecart, null);
  assert.equal(ind(d, /^Écart du prix de sortie/), undefined);
  assert.equal(d.confrontation.neuf.statut, 'disponible');
  const n = indicateurNeufDepuisEtude(gv());
  assert.equal(ind(d, /^Prix médian au m² — neuf \(VEFA\), appartements$/)?.valeur, `${g(n.valeurEurM2!)} €/m²`);
  assert.ok(d.methode.some((m) => /3 écarts interquartiles/.test(m)) && !d.methode.some((m) => /1,5 écart interquartile/.test(m)));
  assert.ok(d.methode.some((m) => /TVA incluse, hors frais de notaire/.test(m)));
});

test('document avec prix de sortie TTC : écart au NEUF, source et date, texte complet en avertissement', () => {
  const n = indicateurNeufDepuisEtude(gv());
  const d = documentDepuisBloc(bloc(gv()), '2026-12-08', { prixSortie: { valeurEurM2: 6000, base: 'TTC' } });
  const attendu = Math.round(((6000 - n.valeurEurM2!) / n.valeurEurM2!) * 1000) / 10;
  const l = ind(d, /^Écart du prix de sortie retenu au marché$/)!;
  assert.equal(l.valeur, `+${String(attendu).replace('.', ',')} % par rapport au neuf (VEFA)`);
  assert.match(l.source, /données jusqu’au \d{2}\/\d{2}\/\d{4} ; prix de sortie : bilan du projet$/);
  assert.equal(d.confrontation.ecart?.ecartPct, attendu);
  assert.ok(d.avertissements.some((a) => a.startsWith('Écart prix de sortie / marché : prix retenu 6 000 €/m² TTC')));
  assert.ok(d.avertissements.some((a) => /^Surfaces non homogènes/.test(a)));
  // HT sans taux : non calculé, dit.
  const ht = documentDepuisBloc(bloc(gv()), '2026-12-08', { prixSortie: { valeurEurM2: 6000, base: 'HT' } });
  assert.equal(ind(ht, /^Écart du prix/)?.valeur, 'non calculé : prix retenu HT, prix DVF TTC (aucune conversion implicite)');
  // Base inconnue : calculé, marqué.
  assert.match(ind(documentDepuisBloc(bloc(gv()), '2026-12-08', { prixSortie: { valeurEurM2: 6000, base: null } }), /^Écart du prix/)!.valeur, /base du prix retenu non précisée$/);
});

test('document, projet de maisons : la médiane des APPARTEMENTS neufs n’est plus affichée comme prix du neuf', () => {
  const e = gv({ typeProjet: 'individuel' });
  assert.ok(e.parType.neuf.Appartement.transactions > 0 && e.parType.neuf.Maison.transactions === 0, 'pré-condition du jeu fictif');
  const d = documentDepuisBloc(bloc(e), '2026-12-08', { prixSortie: { valeurEurM2: 5200, base: 'TTC' } });
  assert.equal(ind(d, /^Prix médian au m² — neuf/)?.libelle, 'Prix médian au m² — neuf (VEFA), maisons');
  assert.equal(ind(d, /^Prix médian au m² — neuf/)?.valeur, 'absent des données — non estimé');
  assert.ok(d.manques.some((m) => /^Neuf \(VEFA\), maisons : aucune vente en VEFA exploitable/.test(m)));
  assert.match(ind(d, /^Écart du prix/)!.valeur, /par rapport à l’ancien \(neuf non disponible\)$/);
});

test('document, Ascain réel : neuf absent, écart à l’ancien des maisons (+9,2 %) dit comme tel', () => {
  const d = documentDepuisBloc(bloc(ascain()), '2026-12-08', { prixSortie: { valeurEurM2: 5200, base: 'TTC' } });
  assert.equal(ind(d, /^Écart du prix/)?.valeur, '+9,2 % par rapport à l’ancien (neuf non disponible)');
  assert.ok(d.avertissements.some((a) => /Référence de l’ANCIEN : neuf \(VEFA\) absent des données/.test(a)));
});

test('adaptateur : confrontation au marché et écart ajouté au bloc (toujours valide) ; sans prix : bloc inchangé', () => {
  const sans = etudeMarcheDepuisDvf(appel(gv()), 'Grande-Ville-FICTIF')!;
  assert.deepEqual(sans, blocDepuisEtude(JSON.parse(JSON.stringify(gv())), { ref: 'dvf-comparables-v1:tc-n', zone: 'Grande-Ville-FICTIF' }), 'sans prix de sortie : bloc identique à celui d’avant BANQUE-007');
  assert.ok(!(sans.avertissements ?? []).some((a) => a.startsWith('Écart prix de sortie')));
  const avec = etudeMarcheDepuisDvf(appel(gv()), 'Grande-Ville-FICTIF', { prixSortie: { valeurEurM2: 6000, base: 'TTC' } })!;
  assert.equal(validerBloc(avec).erreur, null);
  assert.ok((avec.avertissements ?? []).some((a) => /^Écart prix de sortie \/ marché : prix retenu 6 000 €\/m² TTC, \+[\d,]+ % \(au-dessus\) par rapport à la médiane du neuf \(VEFA\)/.test(a)));
  const c = confrontationMarcheDepuisDvf(appel(gv()), { valeurEurM2: 6000, base: 'TTC' })!;
  assert.equal(c.neuf.statut, 'disponible');
  assert.equal(c.ecart?.referenceUtilisee, 'neuf');
  assert.equal(confrontationMarcheDepuisDvf({ id: 'x', name: 'get_dvf_comparables', status: 'success', output: { status: 'ok', data: { stats: {} } } }), null);
  // Projet de maisons : neuf des maisons absent alors que des appartements neufs existent → dit dans les données manquantes.
  const maisons = etudeMarcheDepuisDvf(appel(gv({ typeProjet: 'individuel' })), 'Grande-Ville-FICTIF')!;
  assert.equal(validerBloc(maisons).erreur, null);
  assert.ok((maisons.manques ?? []).some((m) => /^Neuf \(VEFA\), maisons : aucune vente/.test(m)));
});

test('PDF et Word : l’écart du prix de sortie figure dans les indicateurs', async () => {
  const d = documentDepuisBloc(bloc(gv()), '2026-12-08', { prixSortie: { valeurEurM2: 6000, base: 'TTC' } });
  assert.ok(construirePdfEtudeMarche(d).getNumberOfPages() >= 2);
  const xml = await (await JSZip.loadAsync(await Packer.toBuffer(construireWordEtudeMarche(d)))).file('word/document.xml')!.async('string');
  assert.ok(xml.includes('Écart du prix de sortie retenu au marché'));
});
