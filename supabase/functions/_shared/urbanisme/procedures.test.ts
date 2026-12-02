// supabase/functions/_shared/urbanisme/procedures.test.ts — URBA-2 : versions et procédures (liste officielle du GPU).
import * as na from 'node:assert/strict';
import { dateDuNom, dateFrVersIso, lireProcedures } from './procedures.ts';

// Liste RÉELLE de la partition DU_64065 (Ascain), relevée le 02/12/2026 sur l'API du Géoportail de l'urbanisme
// (/api/document?partition=DU_64065) — champs utiles recopiés, bbox omise.
const ASCAIN_REEL = [
  { id: '2eae359e0229dddf325c60f5bdc35e96', name: 'DU_64065', type: 'PLU', status: 'document.deleted', legalStatus: 'APPROVED', uploadDate: '28/12/2022 11:53:28', publicationDate: '28/12/2022 12:08:40', effectiveStatus: 'ARCHIVE', originalName: '64065_PLU_20160704' },
  { id: 'ba30fe9be631b48131d696a6196456e2', name: 'DU_64065', type: 'PLU', status: 'document.deleted', legalStatus: 'APPROVED', uploadDate: '21/02/2023 09:34:07', publicationDate: '21/02/2023 10:17:13', effectiveStatus: 'ARCHIVE', originalName: '64065_PLU_20230204' },
  { id: '709e992fe79afefcf5b431a61145fcae', name: 'DU_64065', type: 'PLU', status: 'document.deleted', legalStatus: 'APPROVED', uploadDate: '08/03/2023 13:26:22', publicationDate: '08/03/2023 13:53:02', effectiveStatus: 'ARCHIVE', originalName: '64065_PLU_20230204' },
  { id: '8152f0266f862e0280dbea7f8e2a0794', name: 'DU_64065', type: 'PLU', status: 'document.production', legalStatus: 'APPROVED', uploadDate: '04/05/2023 12:05:40', publicationDate: '04/05/2023 13:05:00', effectiveStatus: 'EN_VIGUEUR', originalName: '64065_PLU_20230204' },
];
const DETAILS_REEL = { id: '8152f0266f862e0280dbea7f8e2a0794', title: "Plan Local d'Urbanisme (PLU) de la commune de ASCAIN", producer: "Communauté d'Agglomération Pays Basque", typeproc: null, typeproc_title: null };

Deno.test('dates : nom CNIG et date française du GPU', () => {
  na.equal(dateDuNom('64065_PLU_20230204'), '2023-02-04');
  na.equal(dateFrVersIso('04/05/2023 13:05:00'), '2023-05-04');
  na.equal(dateDuNom(null), null);
});

Deno.test('Ascain (liste RÉELLE) : version en vigueur, historique par version, aucune procédure publiée en cours', () => {
  const p = lireProcedures(ASCAIN_REEL, DETAILS_REEL, '64065_PLU_20230204');
  na.equal(p.statut, 'lue');
  na.equal(p.en_vigueur!.nom, '64065_PLU_20230204'); na.equal(p.en_vigueur!.date_approbation, '2023-02-04');
  na.equal(p.en_vigueur!.mise_en_ligne, '2023-05-04'); na.equal(p.en_vigueur!.producteur, "Communauté d'Agglomération Pays Basque");
  na.deepEqual(p.historique.map((v) => v.nom), ['64065_PLU_20230204', '64065_PLU_20160704']);
  na.deepEqual(p.en_cours, []); na.deepEqual(p.alertes, []);
  na.match(p.informations[0], /Dernière évolution publiée : 64065_PLU_20230204.*version précédente : 64065_PLU_20160704/);
  na.match(p.limite, /prescrite mais pas encore publiée n'y figure pas/);
});

Deno.test('décalage de version et version publiée non approuvée (statuts FICTIFS) → alertes', () => {
  const docs = [...ASCAIN_REEL, { id: 'f', type: 'PLU', status: 'document.production', legalStatus: 'PROJECT', effectiveStatus: 'EN_COURS', originalName: '64065_PLU_20261015', uploadDate: '20/10/2026 10:00:00' }];
  const p = lireProcedures(docs, null, '64065_PLU_20160704');
  na.equal(p.en_cours.length, 1); na.match(p.alertes.join(' '), /64065_PLU_20261015.*procédure publiée en cours/);
  na.match(p.alertes.join(' '), /zonage lu au point vient de « 64065_PLU_20160704 »/);
});

Deno.test('liste absente → non lue, dit tel quel', () => {
  const p = lireProcedures(undefined);
  na.equal(p.statut, 'non_lue'); na.match(p.alertes[0], /non lue/);
});
