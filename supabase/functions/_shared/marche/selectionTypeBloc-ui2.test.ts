// supabase/functions/_shared/marche/selectionTypeBloc-ui2.test.ts — MARCHE-UI-2
// Prix RETENUS par la sélection (périmètre élargi, autre type) : ce que la carte et les exports affichent à la place des
// prix du périmètre de l'étude / du type du projet. Module pur ; blocs fabriqués à la main (forme du contrat).
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
import test from 'node:test';
import assert from 'node:assert/strict';
import { ligneElargieApres, ligneHorsTypeProjet, prixRetenus, syntheseAffichee, typeNeufInsuffisant } from './selectionTypeBloc.ts';
import type { BlocEtudeMarche, LigneSelectionMarche, SelectionTypeMarche } from '../conversation/blocs.ts';

const med = (valeur: number) => ({ valeur, unite: 'EUR_M2' as const, source: 'calcule' as const, ref: 'r#x' });
const ligne = (l: Partial<LigneSelectionMarche> & Pick<LigneSelectionMarche, 'segment' | 'source'>): LigneSelectionMarche => ({
  typeDemande: 'Appartement', typeRetenu: 'Appartement', perimetre: '500 m, 24 mois', transactions: 20, mediane: med(4000), elargissement: null, ...l,
});
const bloc = (lignes: LigneSelectionMarche[] | undefined, typeProjet: SelectionTypeMarche['typeProjet'] = 'collectif'): Pick<BlocEtudeMarche, 'selectionType' | 'perimetre' | 'synthese'> => ({
  perimetre: '500 m, 24 mois, ventes du 01/01/2024 au 31/12/2025', synthese: 'Phrase du moteur.',
  selectionType: { typeProjet, statut: 'ok', ...(lignes ? { lignes } : {}), substitutions: [] },
});

test('aucun prix retenu ailleurs : sans selectionType, projet mixte (sans lignes), type du projet sur le périmètre, insuffisant → null, synthèse inchangée', () => {
  assert.equal(prixRetenus({ perimetre: 'x' }), null);
  assert.equal(prixRetenus(bloc(undefined, 'mixte')), null);
  const b = bloc([ligne({ segment: 'neuf', source: 'type_projet' }), ligne({ segment: 'ancien', source: 'type_projet' })]);
  assert.equal(prixRetenus(b), null);
  assert.equal(prixRetenus(bloc([ligne({ segment: 'neuf', source: 'insuffisant', transactions: null, mediane: null })])), null);
  assert.equal(syntheseAffichee(b, null), 'Phrase du moteur.');
  assert.equal(syntheseAffichee({}, null), undefined);
});

test('périmètre élargi (neuf) : mention, suffixe de libellé, phrase ajoutée à la synthèse, note des manques', () => {
  const b = bloc([ligne({ segment: 'neuf', source: 'type_projet_perimetre_elargi', perimetre: '1 km, 24 mois', transactions: 13, mediane: med(5672) }), ligne({ segment: 'ancien', source: 'type_projet' })]);
  const r = prixRetenus(b)!;
  assert.equal(r.ancien, null);
  assert.equal(r.neuf!.nature, 'perimetre_elargi');
  assert.equal(r.neuf!.mention, 'périmètre élargi : 1 km, 24 mois');
  assert.equal(r.neuf!.suffixe, ', appartements — périmètre élargi : 1 km, 24 mois (13 ventes)');
  assert.deepEqual(r.complements, ['Prix retenu pour le neuf (VEFA), appartements : médiane 5 672 €/m² sur 13 ventes — périmètre élargi : 1 km, 24 mois (les chiffres qui précèdent portent sur 500 m, 24 mois, ventes du 01/01/2024 au 31/12/2025).']);
  assert.equal(r.noteManques, 'Ces manques portent sur le périmètre de l’étude (500 m, 24 mois, ventes du 01/01/2024 au 31/12/2025). Pour le neuf (VEFA), le prix retenu vient d’un périmètre élargi (1 km, 24 mois).');
  assert.equal(syntheseAffichee(b, r), `Phrase du moteur. ${r.complements[0]}`);
  assert.equal(syntheseAffichee({}, r), r.complements[0], 'sans synthèse du moteur : la phrase du prix retenu seule');
});

test('autre type (neuf d’un projet individuel) : le libellé dit le type mesuré et « ce n’est pas le type du projet » ; aucune note sur les manques', () => {
  const r = prixRetenus(bloc([ligne({ segment: 'neuf', source: 'autre_type', typeDemande: 'Maison', typeRetenu: 'Appartement', transactions: 21, mediane: med(5602) })], 'individuel'))!;
  assert.equal(r.neuf!.suffixe, ', appartements neufs — ce n’est pas le type du projet (21 ventes)');
  assert.deepEqual(r.complements, ['Les chiffres qui précèdent portent sur le type du projet (maisons) ; pour le neuf (VEFA), à défaut de maisons neuves : appartements neufs, médiane 5 602 €/m² sur 21 ventes — ce n’est pas le type du projet.']);
  assert.equal(r.noteManques, null);
  const anc = prixRetenus(bloc([ligne({ segment: 'ancien', source: 'autre_type', typeDemande: 'Appartement', typeRetenu: 'Maison', transactions: 12, mediane: med(3000) })]))!;
  assert.equal(anc.ancien!.suffixe, ', maisons anciennes — ce n’est pas le type du projet (12 ventes)');
  assert.match(anc.complements[0], /pour l’ancien, à défaut d’appartements anciens : maisons anciennes, médiane 3 000 €\/m² sur 12 ventes/);
});

test('prix retenu sans médiane ni effectif : aucun chiffre inventé (pas de phrase, suffixe sans effectif)', () => {
  const r = prixRetenus(bloc([ligne({ segment: 'neuf', source: 'type_projet_perimetre_elargi', perimetre: null, transactions: null, mediane: null })]))!;
  assert.equal(r.neuf!.suffixe, ', appartements — périmètre élargi');
  assert.deepEqual(r.complements, []);
  assert.doesNotMatch(r.noteManques!, /\d{2,} ventes|€/);
});

test('tableau « Neuf et ancien » : la ligne élargie suit la ligne du type retenu, ou la ligne « tous types » à défaut ; la ligne de l’autre type retenu est marquée', () => {
  const r = prixRetenus(bloc([ligne({ segment: 'neuf', source: 'type_projet_perimetre_elargi' }), ligne({ segment: 'ancien', source: 'autre_type', typeRetenu: 'Maison' })]))!;
  const segs = [{ segment: 'ancien' as const }, { segment: 'neuf' as const }, { segment: 'ancien' as const, typeBien: 'Maison' as const }, { segment: 'neuf' as const, typeBien: 'Appartement' as const }, { segment: 'neuf' as const, typeBien: 'Maison' as const }];
  assert.deepEqual(segs.map((s) => !!ligneElargieApres(r, s, segs)), [false, false, false, true, false]);
  const sansLigneDuType = segs.filter((s) => s.typeBien !== 'Appartement');
  assert.deepEqual(sansLigneDuType.map((s) => !!ligneElargieApres(r, s, sansLigneDuType)), [false, true, false, false]);
  assert.deepEqual(segs.map((s) => ligneHorsTypeProjet(r, s)), [false, false, true, false, false]);
  assert.equal(ligneElargieApres(null, segs[3], segs), null);
  assert.equal(ligneHorsTypeProjet(null, segs[2]), false);
});

test('typeNeufInsuffisant : le type du projet quand le neuf est « insuffisant », sinon null', () => {
  assert.equal(typeNeufInsuffisant(bloc([ligne({ segment: 'neuf', source: 'insuffisant', typeDemande: 'Maison', typeRetenu: 'Maison', transactions: null, mediane: null })], 'individuel')), 'Maison');
  assert.equal(typeNeufInsuffisant(bloc([ligne({ segment: 'neuf', source: 'type_projet' })])), null);
  assert.equal(typeNeufInsuffisant({}), null);
});
