// supabase/functions/_shared/documents/lectureReglementPages.test.ts — URBA-2 : lecture ciblée déplacée de
// plu-reglement-v1 (même code) ; règlement FICTIF de 12 pages à la manière d'un PLU réel.
import * as na from 'node:assert/strict';
import { lectureDepuisPages } from './lectureReglementPages.ts';

const corps = (n: number) => `Les constructions doivent respecter les règles suivantes, paragraphe ${n}. `.repeat(12);
function reglement(): string[] {
  const p: string[] = [];
  p.push("PLAN LOCAL D'URBANISME DE TESTVILLE\nRèglement écrit");
  p.push('SOMMAIRE\nTITRE I – DISPOSITIONS GÉNÉRALES ........ 3\nCHAPITRE 1 – ZONE UA ........ 5\nCHAPITRE 2 – ZONE UC ........ 8\nCHAPITRE 3 – ZONE N ........ 11');
  p.push('TITRE I – DISPOSITIONS GÉNÉRALES\n' + corps(3));
  p.push(`PLU de Testville – Dispositions générales\n${corps(4)}`);
  p.push('CHAPITRE 1 – DISPOSITIONS APPLICABLES À LA ZONE UA\nArticle UA 1 ' + corps(5));
  for (let i = 6; i <= 7; i++) p.push(`PLU de Testville – Zone UA\nArticle UA ${i - 4}\n${corps(i)}`);
  p.push('CHAPITRE 2 – DISPOSITIONS APPLICABLES À LA ZONE UC\nArticle UC 1 – Occupations interdites\n' + corps(8));
  p.push(`PLU de Testville – Zone UC\nArticle UC 10 – Hauteur : la hauteur des constructions ne peut excéder 9 mètres.\n${corps(9)}`);
  p.push(`PLU de Testville – Zone UC\nArticle UC 12 – Stationnement : 2 places par logement.\n${corps(10)}`);
  p.push('CHAPITRE 3 – DISPOSITIONS APPLICABLES À LA ZONE N\n' + corps(11));
  p.push(`PLU de Testville – Zone N\n${corps(12)}`);
  return p;
}
const commun = (pages: string[], codeZone: string | null) => ({
  pages, codeZone, zone: null, maxCar: 120_000, base: { zone: codeZone, document: { idurba: '99999_PLU_20250101' } }, source: 'PLU FICTIF', nbPages: pages.length,
  fichier: { nom: '99999_reglement_20250101.pdf', url: 'https://www.geoportail-urbanisme.gouv.fr/api/document/x/files/99999_reglement_20250101.pdf' }, autresPieces: ['99999_reglement_annexe.pdf'],
});

Deno.test('PLU classique : zone UC trouvée, pages de la zone lues, texte paginé, pièces annexes citées', () => {
  const r = lectureDepuisPages(commun(reglement(), 'UC'));
  na.equal(r.statut, 'pret'); na.equal(r.zone_lue, 'UC');
  na.match(String(r.texte), /\[Page 9\][\s\S]*ne peut excéder 9 mètres/);
  na.deepEqual(r.autres_pieces_reglement, ['99999_reglement_annexe.pdf']);
  na.equal(r.fichier, '99999_reglement_20250101.pdf');
});

Deno.test('scanné → zonage_seul ; zone absente → zone_non_reperee ; pages demandées → lues telles quelles', () => {
  na.equal(lectureDepuisPages(commun(['', '', '', ''], 'UC')).statut, 'zonage_seul');
  na.equal(lectureDepuisPages(commun(reglement(), 'UX')).statut, 'zone_non_reperee');
  const r = lectureDepuisPages({ ...commun(reglement(), 'UC'), demandees: [9, 10, 99] });
  na.deepEqual(r.pages_retenues, [9, 10]); na.equal(r.pages_choisies_par_utilisateur, true);
});
