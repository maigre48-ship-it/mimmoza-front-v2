// supabase/functions/_shared/documents/lectureCiblee-urba3.test.ts — URBA-3 : repérage du chapitre de zone dans les
// règlements réels de Lyon (PLU-H) et de Paris (PLU bioclimatique). Lignes d'en-tête et de sommaire RECOPIÉES des PDF
// collectés le 02/12/2026 (texte extrait par pdfjs-dist) ; corps de page abrégé (« … ») : la structure seule est testée.
import * as na from 'node:assert/strict';
import { chapitresZones, selectionnerPages } from './lectureCiblee.ts';
import { lectureDepuisPages, pagesThematiques } from './lectureReglementPages.ts';

const vide = (n: number) => Array.from({ length: n }, (_, i) => `page ${i + 1} ${'texte '.repeat(40)}`);

Deno.test('Lyon : la ligne de sommaire « Zones UPr1 à UPr7 ....... » (p. 115) n’ouvre pas UPr1 ; UPr mère trop longue → chapitre UPr1', () => {
  const p = vide(440);
  p[114] = 'METROPOLE DE LYON – PLU-H – REGLEMENT – PARTIE II\n\nZones UPr1 à UPr7 ....................................................';
  for (let n = 379; n <= 392; n++) p[n - 1] = `METROPOLE DE LYON – PLU-H – REGLEMENT – PARTIE II Zone UPr\n\nPLU-H – MODIFICATION N° 4 – APPROBATION 2024\n${n - 2}\n\n${'règle '.repeat(600)}`;
  p[378] = `METROPOLE DE LYON – PLU-H – REGLEMENT – PARTIE II Zone UPr\n\nZone UPr\nzone projet\n\n${'règle '.repeat(600)}`;
  for (let n = 401; n <= 420; n++) p[n - 1] = `METROPOLE DE LYON – PLU-H – REGLEMENT – PARTIE II Zone UPr1\n\nPLU-H – MODIFICATION N° 4 – APPROBATION 2024\n${n - 2}\n\n${n === 401 ? 'Zone UPr1\n\n' : ''}${'règle '.repeat(600)}`;
  for (let n = 421; n <= 440; n++) p[n - 1] = `METROPOLE DE LYON – PLU-H – REGLEMENT – PARTIE II Zone UPr2\n\n${n === 421 ? 'Zone UPr2\n\n' : ''}${'règle '.repeat(600)}`;
  const ch = chapitresZones(p);
  na.equal(ch.find((c) => c.zone === 'UPR1')?.debut, 401); na.equal(ch.find((c) => c.zone === 'UPR1')?.fin, 420);
  const sel = selectionnerPages(p, 'UPr1', 120_000);
  na.equal(sel.zoneRetenue, 'UPR1'); na.equal(sel.pagesZone[0], 401);
});

Deno.test('Paris : « ZONE URBAINE GÉNÉRALE (UG) » ; sommaires (p. 2-5) ignorés ; UGSU ferme UG ; chapitre trop long → pages thématiques', () => {
  const p = vide(200);
  p[1] = 'RÈGLEMENT TOME 1 SOMMAIRE\n\nSOMMAIRE\n\nZONE URBAINE GÉNÉRALE (UG) ..................... 38';
  for (let n = 38; n <= 124; n++) p[n - 1] = `RÈGLEMENT TOME 1 ZONE URBAINE GÉNÉRALE (UG) PLU DE PARIS ${n} / 250\n\n${n === 61 ? 'UG.3.1.1 Implantation des constructions par rapport aux voies*\n\n' : n === 69 ? 'UG.3.2.1 Limitation générale des hauteurs\n\n' : ''}${'disposition '.repeat(500)}`;
  for (let n = 125; n <= 170; n++) p[n - 1] = `RÈGLEMENT TOME 1 ZONE URBAINE DE GRANDS SERVICES URBAINS (UGSU)\n\n${'disposition '.repeat(100)}`;
  const ug = chapitresZones(p).find((c) => c.zone === 'UG')!;
  na.equal(ug.debut, 38); na.ok(ug.fin <= 124);
  na.deepEqual(pagesThematiques(p, ug.debut, ug.fin, 100_000), [61, 62, 69, 70]);
  const r = lectureDepuisPages({ pages: p, codeZone: 'UG', zone: null, maxCar: 120_000, base: {}, source: 's', nbPages: p.length, fichier: { nom: 'f.pdf', url: 'u' }, autresPieces: [] });
  na.equal(r.statut, 'pret'); na.equal(r.selection_thematique, true); na.match(String(r.message), /seules les pages/);
});
