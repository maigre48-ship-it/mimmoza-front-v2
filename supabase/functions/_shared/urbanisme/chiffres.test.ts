// supabase/functions/_shared/urbanisme/chiffres.test.ts — URBA-CHIFFRES-1 : valeurs chiffrées sourcées de la synthèse
// d'urbanisme et contrôle d'un gabarit. Textes RÉELS : Ascain UC (`_data/ascain-uc-articles.json`, fixtures/jeux.ts) et
// Lyon UPr1 (fixtures/reel-urba3-20261202.ts). Formulations isolées : phrases FICTIVES marquées comme telles.
import * as na from 'node:assert/strict';
import { extraireRegles, type PageLue } from './regles.ts';
import { chiffresDepuisSynthese, chiffresUrbanisme, controlerGabarit, hauteurGabarit, lireNotationNiveaux, lireProspect, referenceHauteur } from './chiffres.ts';
import { construireSynthese } from './synthese.ts';
import { blocContraintes } from './bloc.ts';
import { validerBloc } from '../conversation/blocs.ts';
import { FICTIF, pagesAscainUC, rectangle, texteMarque } from './fixtures/jeux.ts';
import { PAGES_LYON_UPR1 } from './fixtures/reel-urba3-20261202.ts';

const doc = { libelle: 'règlement (extraits)', url: null };
const pages = (r: Record<number, string>): PageLue[] => Object.entries(r).map(([p, texte]) => ({ page: Number(p), texte }));
const chiffresDe = (p: PageLue[], zone: string) => { const r = extraireRegles({ pages: p, zone, document: doc }); return chiffresUrbanisme({ regles: r.regles, non_resolues: r.non_resolues, pages: p, document: doc }); };
/** Jamais « conforme » (seul « avis de conformité », dans une mention négative, est admis). */
const RE_CONFORME = /\bconformes?\b/i;

// Pages d'Ascain : numérotation de la RECONSTITUTION de `_data/ascain-uc-articles.json` (pieds de page « Zone UC NN »),
// décalée d'une page sur le PDF publié (UC 10 : p. 29 ici, p. 28 du PDF 64065_reglement_20230204.pdf, voir le journal).
Deno.test('Ascain UC (RÉEL) : hauteur 7 m à l’égout ou à l’acrotère lue (UC 10), prospect (H - 3) mini 3 m, recul sur voie non chiffré (3 valeurs)', () => {
  const c = chiffresDe(pagesAscainUC(), 'UC');
  na.equal(c.version, 'urba-chiffres-1');
  na.equal(c.hauteur_max_m?.valeur, 7); na.equal(c.hauteur_max_m?.reference, 'egout_ou_acrotere');
  na.equal(c.hauteur_max_m?.source.article, 'Article UC 10'); na.equal(c.hauteur_max_m?.source.page, 29); na.match(c.hauteur_max_m!.source.extrait, /7 mètres à l’égout/);
  na.ok(c.hauteur_max_m!.reserves.some((x) => /UCA.*9 m/.test(x)), 'les 9 m du secteur UCa sont une réserve, pas la valeur');
  na.ok(c.hauteur_max_m!.reserves.some((x) => /Règle relative/.test(x)), 'hauteur relative à l’alignement opposé signalée');
  na.equal(c.emprise_max_pct?.valeur, 40); na.equal(c.emprise_max_pct?.source.page, 29);
  const l = c.recul_limites_m!;
  na.equal(l.type, 'prospect'); na.equal(l.valeur, 3); na.equal(l.formule, '(H - 3)'); na.deepEqual(l.prospect, { diviseur: null, soustrait_m: 3 }); na.equal(l.source.page, 28);
  na.equal(c.pleine_terre_pct?.valeur, 35);
  na.equal(c.recul_voie_m, null);
  const v = c.non_chiffres.find((n) => n.champ === 'recul_voie_m')!;
  na.deepEqual([...v.valeurs_citees].sort((a, b) => a - b), [5, 10, 20]); na.match(v.raison, /plusieurs valeurs/);
  na.equal(c.niveaux_max, null); na.equal(c.cos, null);
  na.ok(c.non_chiffres.some((n) => n.champ === 'cos' && /aucun COS/.test(n.raison)), 'UC 14 absent de la reconstitution (articles UC 1 à UC 13)');
  // Extrait RÉEL d'Ascain, PDF p. 32 : « ARTICLE UC 14 - Coefficient d’occupation du sol / Sans objet. »
  const uc14 = chiffresDe([{ page: 32, texte: 'ARTICLE UC 14 - Coefficient d’occupation du sol\n\nSans objet.\n\nSECTION III - POSSIBILITES MAXIMALES D\'OCCUPATION DU SOL' }], 'UC');
  const cos = uc14.non_chiffres.find((n) => n.champ === 'cos')!;
  na.equal(uc14.cos, null); na.match(cos.raison, /sans objet/); na.equal(cos.article, 'Article UC 14'); na.equal(cos.page, 32);
});

Deno.test('Ascain : le R+1 de 7,44 m du Studio déclenche « dépassement à vérifier » (hauteur lue 7 m) ; à 3 m des limites, le prospect exige 4,44 m', () => {
  const c = chiffresDe(pagesAscainUC(), 'UC');
  const r = controlerGabarit(c, { niveaux: 2, hauteur_totale_m: 7.44, emprise_m2: 592, surface_terrain_m2: 1487, recul_limites_m: 3 });
  na.equal(r.hauteur_gabarit_m, 7.44);
  const h = r.alertes.find((a) => a.champ === 'hauteur_max_m')!;
  na.equal(h.nature, 'depassement_a_verifier'); na.equal(h.valeur_projet, 7.44); na.equal(h.valeur_reglement, 7); na.match(h.message, /Article UC 10, p\. 29/);
  const p = r.alertes.find((a) => a.champ === 'recul_limites_m')!;
  na.equal(p.nature, 'depassement_a_verifier'); na.equal(p.valeur_reglement, 4.44); na.match(p.message, /limite la hauteur à 6 m/);
  na.ok(!r.alertes.some((a) => a.champ === 'emprise_max_pct'), '592 m² < 40 % de 1 487 m²');
  na.equal(r.depassements, 2);
  na.match(r.message, /à vérifier par un professionnel/);
  na.doesNotMatch(JSON.stringify(r), RE_CONFORME);
  // Emprise : 40 % de 1 487 = 594,8 m² ; 600 m² dépasse.
  const e = controlerGabarit(c, { emprise_m2: 600, surface_terrain_m2: 1487 }).alertes.find((a) => a.champ === 'emprise_max_pct')!;
  na.equal(e.nature, 'depassement_a_verifier'); na.match(e.message, /594,8 m²/);
});

Deno.test('Ascain : gabarit sous les valeurs lues → aucun dépassement, mais jamais de validation ; données manquantes = « non contrôlé »', () => {
  const c = chiffresDe(pagesAscainUC(), 'UC');
  const r = controlerGabarit(c, { niveaux: 2, hauteur_par_niveau_m: 2.9, recul_limites_m: 3, emprise_m2: 500, surface_terrain_m2: 1487, recul_voie_m: 10 });
  na.equal(r.hauteur_gabarit_m, 5.8); na.equal(r.depassements, 0);
  na.match(r.message, /Aucun dépassement détecté.*ne vaut pas validation.*professionnel/);
  na.ok(r.alertes.some((a) => a.champ === 'recul_voie_m' && a.nature === 'non_controle'), 'recul sur voie ambigu : non contrôlé');
  na.doesNotMatch(JSON.stringify(r), RE_CONFORME);
  const vide = controlerGabarit(c, {});
  na.ok(vide.alertes.filter((a) => a.nature === 'non_controle').length >= 3); na.equal(vide.depassements, 0);
});

Deno.test('Lyon UPr1 (RÉEL, PLU-H) : hauteur reportée au document graphique → NON chiffrée avec la raison (§ 2.5, p. 411) ; aucune hauteur inventée', () => {
  const c = chiffresDe(pages(PAGES_LYON_UPR1), 'UPr1');
  na.equal(c.hauteur_max_m, null);
  const h = c.non_chiffres.find((n) => n.champ === 'hauteur_max_m')!;
  na.match(h.raison, /document graphique/); na.equal(h.page, 411);
  na.equal(c.recul_voie_m?.valeur, 0); na.equal(c.recul_limites_m?.type, 'implantation_sur_limite');
  na.equal(c.emprise_max_pct, null);
  const r = controlerGabarit(c, { niveaux: 5, hauteur_par_niveau_m: 3, recul_voie_m: 0, recul_limites_m: 0 });
  na.equal(r.depassements, 0);
  const a = r.alertes.find((x) => x.champ === 'hauteur_max_m')!;
  na.equal(a.nature, 'non_controle'); na.match(a.message, /document graphique.*p\. 411.*demander à l'utilisateur/);
});

Deno.test('Formulations usuelles (phrases FICTIVES) : « ne peut excéder 6 m à l’égout », « R+2+attique », « H ≤ 9 m », « L = H/2 avec un minimum de 3 m », COS', () => {
  const egout = chiffresDe([{ page: 40, texte: "ARTICLE UB 10 - Hauteur maximale des constructions\nLa hauteur des constructions ne peut excéder 6 m à l'égout du toit. (FICTIF)" }], 'UB');
  na.equal(egout.hauteur_max_m?.valeur, 6); na.equal(egout.hauteur_max_m?.reference, 'egout'); na.equal(egout.hauteur_max_m?.origine, 'regle_extraite');
  const r2 = chiffresDe([{ page: 41, texte: 'ARTICLE UB 10 - Hauteur maximale des constructions\nLa hauteur des constructions est limitée à R+2+attique. (FICTIF)' }], 'UB');
  na.equal(r2.niveaux_max?.valeur, 3); na.equal(r2.niveaux_max?.attique, true); na.equal(r2.niveaux_max?.notation, 'R+2+attique');
  na.equal(controlerGabarit(r2, { niveaux: 4, attique: true }).depassements, 0, 'attique admis en plus');
  na.equal(controlerGabarit(r2, { niveaux: 4 }).depassements, 1);
  const hle = chiffresDe([{ page: 42, texte: 'ARTICLE UB 10 - Hauteur des constructions\nH ≤ 9 m au faîtage. (FICTIF)' }], 'UB');
  na.equal(hle.hauteur_max_m?.valeur, 9); na.equal(hle.hauteur_max_m?.origine, 'lecture_complementaire'); na.equal(hle.hauteur_max_m?.reference, 'faitage'); na.equal(hle.hauteur_max_m?.source.page, 42);
  const hd = chiffresDe([{ page: 43, texte: "ARTICLE UB 7 - Implantation des constructions par rapport aux limites séparatives\nLes constructions doivent être implantées en retrait des limites séparatives : L = H/2 avec un minimum de 3 m. (FICTIF)" }], 'UB');
  na.equal(hd.recul_limites_m?.type, 'prospect'); na.equal(hd.recul_limites_m?.valeur, 3); na.deepEqual(hd.recul_limites_m?.prospect, { diviseur: 2, soustrait_m: null });
  const p = controlerGabarit(hd, { hauteur_totale_m: 10, recul_limites_m: 4 }).alertes.find((a) => a.champ === 'recul_limites_m')!;
  na.equal(p.nature, 'depassement_a_verifier'); na.equal(p.valeur_reglement, 5);
  const cos = chiffresDe([{ page: 44, texte: "ARTICLE UB 14 - Coefficient d'occupation du sol\nLe coefficient d'occupation du sol (C.O.S.) est fixé à 0,5. (FICTIF)" }], 'UB');
  na.equal(cos.cos?.valeur, 0.5); na.equal(cos.cos?.origine, 'lecture_complementaire'); na.ok(cos.cos!.reserves.some((x) => /ALUR/.test(x)));
  na.equal(controlerGabarit(cos, { surface_plancher_m2: 600, surface_terrain_m2: 1000 }).depassements, 1);
});

Deno.test('Cas ambigus (FICTIFS) : sous-secteurs, exception seule, symboles par sous-secteur → NON chiffrés avec la raison et les valeurs citées', () => {
  const sect = chiffresDe([{ page: 50, texte: "ARTICLE UC 10 - Hauteur maximale des constructions\nEn secteur UCa, la hauteur ne peut excéder 9 m à l'égout. En secteur UCb, la hauteur ne peut excéder 12 m à l'égout. (FICTIF)" }], 'UC');
  na.equal(sect.hauteur_max_m, null);
  na.ok(sect.non_chiffres.some((n) => n.champ === 'hauteur_max_m'));
  const exc = chiffresDe([{ page: 51, texte: "ARTICLE UC 10 - Hauteur maximale des constructions\nToutefois, une hauteur de 12 m maximum peut être admise pour les équipements publics. (FICTIF)" }], 'UC');
  na.equal(exc.hauteur_max_m, null); na.deepEqual(exc.non_chiffres.find((n) => n.champ === 'hauteur_max_m')!.valeurs_citees, [12]);
  const sym = chiffresDe([{ page: 52, texte: 'ARTICLE UC 10 - Hauteur des constructions\nEn secteur UCa : H ≤ 9 m. En secteur UCb : H ≤ 12 m. (FICTIF)' }], 'UC');
  na.equal(sym.hauteur_max_m, null);
  na.deepEqual([...sym.non_chiffres.find((n) => n.champ === 'hauteur_max_m')!.valeurs_citees].sort((a, b) => a - b), [9, 12]);
});

Deno.test('Règlement non lu (Bayonne UBe : PDF non collecté) : tout non chiffré, UNE alerte « non contrôlé »', () => {
  const c = chiffresDepuisSynthese({ regles: [], non_resolues: [], lecture_reglement: { statut: 'zonage_seul', message: 'Règlement « 64102_reglement_20250927.pdf » non collecté' }, regime: 'reglement' });
  na.equal(c.non_chiffres.length, 7); na.ok(c.non_chiffres.every((n) => /^règlement écrit non lu/.test(n.raison)));
  const r = controlerGabarit(c, { niveaux: 2, hauteur_totale_m: 7.44 });
  na.equal(r.alertes.length, 1); na.equal(r.alertes[0].champ, 'reglement'); na.equal(r.depassements, 0); na.match(r.message, /pas pu être contrôlé/);
});

Deno.test('Outils purs : référence de hauteur, prospect, notation R+n, hauteur du gabarit', () => {
  na.equal(referenceHauteur('égout ou acrotère'), 'egout_ou_acrotere'); na.equal(referenceHauteur('point le plus haut'), 'absolue'); na.equal(referenceHauteur(null), 'non_precisee');
  na.deepEqual(lireProspect('H/2'), { diviseur: 2, soustrait_m: null }); na.equal(lireProspect('—'), null);
  na.deepEqual(lireNotationNiveaux('limitée à R + 1 + combles'), { notation: 'R+1+combles', niveaux: 2, attique: false, combles: true });
  na.equal(hauteurGabarit({ hauteurs_niveaux_m: [3.2, 2.7, 2.7] }), 8.6); na.equal(hauteurGabarit({ niveaux: 2 }), null);
});

Deno.test('Synthèse (Ascain RÉEL, sources FICTIVES) : champ `chiffres` présent et sourcé ; bloc du chat toujours valide ; rien de « conforme »', () => {
  const s = construireSynthese({
    dateConsultation: '2026-12-09T08:00:00.000Z', point: { lat: 43.35, lon: -1.62, idu: '64065000AB0001' },
    zonage: FICTIF.zonage('UC', '64065_PLU_20170712'), prescriptions: FICTIF.prescriptions([]),
    reglement: FICTIF.reglementLu(texteMarque(pagesAscainUC()), { zone: 'UC', idurba: '64065_PLU_20170712', du_type: 'PLU', date: '2017-07-12', url: 'https://www.geoportail-urbanisme.gouv.fr/api/document/fictif/files/reglement.pdf' }),
    servitudes: FICTIF.servitudes([]), ppr: FICTIF.ppr([]), risques: FICTIF.risques({}), monuments: FICTIF.monuments(false, null),
    parcelle: { surface_m2: 1200, geometrie: rectangle(43.35, -1.62, 40, 30) },
  });
  na.equal(s.chiffres?.hauteur_max_m?.valeur, 7); na.equal(s.chiffres?.hauteur_max_m?.source.page, 29);
  na.match(s.chiffres!.hauteur_max_m!.source.lien!, /#page=29$/);
  na.equal(s.enveloppe?.hauteur_max_m, 7, 'enveloppe inchangée');
  na.equal(validerBloc(blocContraintes(s)).erreur, null);
  na.doesNotMatch(JSON.stringify(s.chiffres), RE_CONFORME);
  const rnu = construireSynthese({ dateConsultation: '2026-12-09T08:00:00.000Z', point: { lat: 45, lon: 3, idu: null }, zonage: FICTIF.zonageRnu(), prescriptions: FICTIF.prescriptions([]), reglement: { statut: 'aucun_document', message: 'Aucun document (FICTIF).', document: {} } });
  na.equal(rnu.chiffres!.hauteur_max_m, null); na.equal(rnu.chiffres!.non_chiffres.length, 7); na.match(rnu.chiffres!.non_chiffres[0].raison, /RNU/);
  const scan = construireSynthese({ dateConsultation: '2026-12-09T08:00:00.000Z', point: { lat: 45, lon: 3, idu: null }, zonage: FICTIF.zonage('UA', '99996_PLU_20200101'), reglement: { statut: 'zonage_seul', message: 'Règlement publié sous forme scannée (FICTIF).', document: { idurba: '99996_PLU_20200101' } } });
  na.match(scan.chiffres!.non_chiffres[0].raison, /règlement écrit non lu \(Règlement publié sous forme scannée/);
});
