// supabase/functions/_shared/urbanisme/risques.test.ts — URBA-1 : fiche SUP et risques (réponses FICTIVES des sources).
import * as na from 'node:assert/strict';
import { ficheRisques, SUJETS_RISQUES } from './risques.ts';
import { FICTIF } from './fixtures/jeux.ts';

const DC = '2026-12-02T08:00:00.000Z';

Deno.test('les neuf sujets sont TOUJOURS présents, dans l’ordre, avec source et date de consultation', () => {
  const f = ficheRisques({ dateConsultation: DC });
  na.deepEqual(f.map((l) => l.sujet), SUJETS_RISQUES.map((s) => s.sujet));
  na.ok(f.every((l) => l.statut === 'non_verifie' && l.source && l.date_consultation === DC));
});

Deno.test('PPRI + ABF (FICTIF) : parcelle dans le périmètre d’un PPRI approuvé, SUP AC1 → constatés, avec dates', () => {
  const f = ficheRisques({
    dateConsultation: DC,
    servitudes: FICTIF.servitudes([{ categorie: 'AC1', nom: 'Église (FICTIF) — abords', date_maj: '2024-05-02' }, { categorie: 'PM1', nom: 'PPRI (FICTIF)', date_maj: '2023-01-10' }]),
    ppr: FICTIF.ppr([{ nom_ppr: 'PPRI de la Nivelle (FICTIF)', risques: ['Inondation'], statut: 'Approuvé', date_approbation: '2019-03-12', parcelle_dans_perimetre: true }]),
    risques: FICTIF.risques({ argiles: { niveau_alea: 'Moyen' }, seisme: { zone: 3, libelle: 'modérée' }, radon: { classe: 1 }, sites_pollues_sis: { count: 0 } }),
    monuments: FICTIF.monuments(true, 180),
  });
  const p = (s: string) => f.find((l) => l.sujet === s)!;
  na.equal(p('ppri').statut, 'constate'); na.equal(p('ppri').date_donnee, '2019-03-12'); na.match(p('ppri').detail, /DANS le périmètre/); na.match(p('ppri').source, /GASPAR/);
  na.equal(p('abf_mh').statut, 'constate'); na.match(p('abf_mh').detail, /AC1/); na.equal(p('abf_mh').date_donnee, '2024-05-02');
  na.equal(p('sup').statut, 'constate'); na.equal(p('sup').date_donnee, '2024-05-02');
  na.equal(p('pprt').statut, 'non_constate'); na.ok(p('pprt').avertissement);
  na.equal(p('sismicite').statut, 'constate'); na.match(p('sismicite').detail, /3/);
  na.equal(p('sols_pollues').statut, 'non_constate');
});

Deno.test('source en échec → « non vérifié » ; PPR communal sans test de périmètre → « à vérifier » ; mention PPRI du règlement', () => {
  const f = ficheRisques({
    dateConsultation: DC, risques: { status: 'error', message: 'Géorisques injoignable (FICTIF).' },
    ppr: FICTIF.ppr([{ nom_ppr: 'PPRI (FICTIF)', risques: ['Inondation'], statut: 'Prescrit' }]),
    mentionsReglement: [{ texte: 'En secteur inondable (repéré sur le plan de zonage par un indice « I »)', page: 27 }],
  });
  const p = (s: string) => f.find((l) => l.sujet === s)!;
  na.equal(p('argiles').statut, 'non_verifie'); na.match(p('argiles').detail, /injoignable/);
  na.equal(p('ppri').statut, 'a_verifier'); na.match(p('ppri').detail, /p\. 27/);
  na.equal(p('abf_mh').statut, 'non_verifie');
});
