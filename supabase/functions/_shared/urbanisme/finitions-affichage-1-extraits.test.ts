// supabase/functions/_shared/urbanisme/finitions-affichage-1-extraits.test.ts
// FINITIONS-AFFICHAGE-1 — colonne « Extrait » du document de synthèse d'urbanisme (documentMarkdown) : coupée à la fin
// d'un mot (couper, _shared/texte/client.ts) au lieu du 160e caractère ; renvois au lexique du règlement (« voie* »)
// retirés à l'affichage, avec une note sous le tableau. Aucune règle, aucun chiffre changé. Sans réseau, sans modèle.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
import assert from 'node:assert/strict';
import test from 'node:test';
import { construireSynthese, documentMarkdown, NOTE_LEXIQUE, sansRenvoisLexique, type SyntheseUrbanisme } from './synthese.ts';
import { FICTIF, PAGES_GRANDE_VILLE_FICTIF, rectangle, texteMarque } from './fixtures/jeux.ts';
import { markdownToSafeHtml } from '../../../../src/spaces/copilot/utils/exportCopilotPdf.ts';

const URL_DOC = 'https://www.geoportail-urbanisme.gouv.fr/api/document/fictif/files/reglement.pdf';
function synthese(): SyntheseUrbanisme {
  return construireSynthese({
    dateConsultation: '2026-12-13T08:00:00.000Z', point: { lat: 48.85, lon: 2.35, idu: '99999000AB0001' },
    zonage: FICTIF.zonage('UG', '99999_PLU_20230101'), prescriptions: FICTIF.prescriptions([]),
    reglement: FICTIF.reglementLu(texteMarque(PAGES_GRANDE_VILLE_FICTIF), { zone: 'UG', idurba: '99999_PLU_20230101', du_type: 'PLU', date: '2023-01-01', url: URL_DOC }),
    servitudes: FICTIF.servitudes([]), risques: FICTIF.risques({}), ppr: FICTIF.ppr([]), monuments: FICTIF.monuments(false, null),
    parcelle: { surface_m2: 900, geometrie: rectangle(48.85, 2.35, 30, 30) },
  } as never);
}
const avecExtrait = (s: SyntheseUrbanisme, extrait: string): SyntheseUrbanisme =>
  ({ ...s, regles: s.regles.map((r, i) => (i === 0 ? { ...r, citation: { ...r.citation, extrait } } : r)) });
const ligneDe = (md: string, s: SyntheseUrbanisme) => md.split('\n').find((l) => l.startsWith(`| ${s.regles[0].libelle} |`))!;

test('sansRenvoisLexique : astérisque collé à la fin d’un mot seulement', () => {
  assert.equal(sansRenvoisLexique('En bordure de voie*, le nu extérieur de la façade* de toute construction*.'), 'En bordure de voie, le nu extérieur de la façade de toute construction.');
  assert.equal(sansRenvoisLexique('terrain* (voir lexique) ; voies*'), 'terrain (voir lexique) ; voies');
  for (const t of ['5 * 3 * 2', 'L*l', '(*)', '40 %*', 'note *1', '**gras**']) assert.equal(sansRenvoisLexique(t), t, t);
});

test('extrait long : coupé à la fin d’un mot avec « … », jamais au milieu d’un mot', () => {
  const s = synthese();
  assert.ok(s.regles.length > 0, 'au moins une règle extraite');
  const mots = 'Les constructions doivent être implantées en retrait des limites séparatives à une distance au moins égale à la moitié de la hauteur de la construction sans pouvoir être inférieure à quatre mètres';
  const ligne = ligneDe(documentMarkdown(avecExtrait(s, mots)), s);
  const cellule = ligne.split(' | ').at(-1)!.replace(/ \|$/, '');
  assert.ok(cellule.endsWith(' …'), cellule);
  assert.ok(cellule.length <= 161, `${cellule.length} caractères`);
  assert.ok(mots.startsWith(cellule.slice(0, -2)), 'début de l’extrait gardé mot pour mot');
  assert.ok(mots.split(' ').includes(cellule.slice(0, -2).split(' ').at(-1)!), 'dernier mot entier');
});

test('extrait court sans astérisque : ligne et document identiques à avant (pas de note)', () => {
  const s = synthese();
  const court = 'Hauteur maximale : 25 m.';
  const md = documentMarkdown(avecExtrait(s, court));
  assert.ok(ligneDe(md, s).endsWith(`| ${court} |`));
  assert.ok(!md.includes(NOTE_LEXIQUE));
});

test('renvois au lexique : retirés de l’extrait affiché, note sous le tableau, sans italique parasite au rendu', () => {
  const s = synthese();
  const md = documentMarkdown(avecExtrait(s, 'En bordure de voie*, le nu extérieur de la façade* de toute construction doit être implanté à l’alignement.'));
  assert.ok(ligneDe(md, s).includes('En bordure de voie, le nu extérieur de la façade de toute construction'), ligneDe(md, s));
  const lignes = md.split('\n');
  const iNote = lignes.indexOf(NOTE_LEXIQUE);
  assert.ok(iNote > 0, 'note présente');
  assert.equal(lignes[iNote - 1], '', 'ligne vide entre le tableau et la note');
  assert.ok(lignes[iNote - 2].startsWith('|'), 'la note suit le tableau des règles');
  const html = markdownToSafeHtml(md);
  assert.ok(!/<li[^>]*>[^<]*terme défini/.test(html), 'la note n’est pas lue comme une puce');
  assert.ok(html.includes('« * » : terme défini au lexique du règlement'), 'note affichée telle quelle');
  assert.doesNotMatch(html, /voie<em>/);
});
