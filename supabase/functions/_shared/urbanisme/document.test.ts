// supabase/functions/_shared/urbanisme/document.test.ts — URBA-1 : nature du document, liens, indices de procédure.
import * as na from 'node:assert/strict';
import { documentDepuisSources, indicesProcedure, lienCarteGpu, lienPage, regimeDe, typeDocument } from './document.ts';

Deno.test('type du document : du_type, sinon idurba (convention CNIG), RNU prioritaire', () => {
  na.equal(typeDocument({ idurba: '64065_PLU_20170712' }), 'PLU');
  na.equal(typeDocument({ idurba: '200057875_PLUi_20260223' }), 'PLUi');
  na.equal(typeDocument({ idurba: '12345_CC_20100101' }), 'CC');
  na.equal(typeDocument({ idurba: '75056_PSMV_20130101' }), 'PSMV');
  na.equal(typeDocument({ du_type: 'POS' }), 'POS');
  na.equal(typeDocument({ du_type: 'PLU', au_rnu: true }), 'RNU');
  na.equal(typeDocument({}), 'inconnu');
  na.deepEqual(['PLU', 'PLUi', 'CC', 'RNU', 'inconnu'].map((t) => regimeDe(t as never)), ['reglement', 'reglement', 'carte_communale', 'rnu', 'inconnu']);
});

Deno.test('liens : carte publique du GPU et page du règlement ; rien sans donnée valide', () => {
  na.equal(lienCarteGpu(43.35, -1.62), 'https://www.geoportail-urbanisme.gouv.fr/map/#tile=1&lon=-1.620000&lat=43.350000&zoom=18');
  na.equal(lienCarteGpu(null, 2), null); na.equal(lienCarteGpu(95, 2), null);
  na.equal(lienPage('https://www.geoportail-urbanisme.gouv.fr/api/document/x/files/r.pdf', 12), 'https://www.geoportail-urbanisme.gouv.fr/api/document/x/files/r.pdf#page=12');
  na.equal(lienPage('http://exemple/r.pdf', 1), null);
});

Deno.test('document assemblé depuis le règlement lu (date de l’idurba à défaut) et le zonage', () => {
  const d = documentDepuisSources({ reglement: { fichier: 'r.pdf', url_source: 'https://www.geoportail-urbanisme.gouv.fr/api/document/x/files/r.pdf', document: { idurba: '64065_PLU_20170712', gpu_id: 'x' } }, zonage: { commune: { nom: 'Ascain' } }, lat: 43.35, lon: -1.62 });
  na.deepEqual([d.type, d.date_approbation, d.territoire, d.gpu_id, d.fichier_reglement], ['PLU', '2017-07-12', 'Ascain', 'x', 'r.pdf']);
  na.ok(d.lien_carte_gpu?.startsWith('https://www.geoportail-urbanisme.gouv.fr/map/'));
});

Deno.test('procédure : plusieurs documents, statut non « production », mention dans le texte → « à vérifier », jamais une affirmation', () => {
  na.deepEqual(indicesProcedure({ zones: [{ document_urbanisme: 'A_PLU_20200101', statut_gpu: 'production' }] }), { suspecte: false, motifs: [] });
  const i = indicesProcedure({ zones: [{ document_urbanisme: 'A_PLU_20200101' }, { document_urbanisme: 'A_PLU_20250101', statut_gpu: 'en attente' }], texte: 'Le règlement fait l’objet d’une modification n° 3 approuvée.' });
  na.equal(i.suspecte, true); na.equal(i.motifs.length, 3);
  na.ok(i.motifs.every((m) => !/est en cours de modification/.test(m)));
});
