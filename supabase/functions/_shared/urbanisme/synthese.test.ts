// supabase/functions/_shared/urbanisme/synthese.test.ts
// URBA-1 — synthèse complète sur les QUATRE cas exigés (sans réseau, sans modèle) :
//   1. grande ville, PLU complexe (règlement FICTIF) ; 2. PLUi intercommunal (Est Ensemble, extraits RÉELS) ;
//   3. RNU et carte communale (FICTIF) ; 4. PPRI + périmètre ABF (Ascain, règlement RÉEL ; SUP, PPR, Mérimée FICTIFS).
import * as na from 'node:assert/strict';
import { construireSynthese, documentMarkdown, type EntreeSynthese } from './synthese.ts';
import { blocContraintes } from './bloc.ts';
import { validerBloc } from '../conversation/blocs.ts';
import { DECOUPAGE_EST_ENSEMBLE, FICTIF, PAGES_EST_ENSEMBLE, PAGES_GRANDE_VILLE_FICTIF, pagesAscainUC, rectangle, texteMarque } from './fixtures/jeux.ts';

const DC = '2026-12-02T08:00:00.000Z';
const URL_DOC = 'https://www.geoportail-urbanisme.gouv.fr/api/document/fictif/files/reglement.pdf';
const RISQUES_CALMES = { servitudes: FICTIF.servitudes([]), risques: FICTIF.risques({ argiles: { niveau_alea: 'Faible' }, seisme: { zone: 1 }, radon: { classe: 1 }, sites_pollues_sis: { count: 0 } }), ppr: FICTIF.ppr([]), monuments: FICTIF.monuments(false, null) };
/** Aucune phrase ne déclare un projet ou un terrain conforme (seule « avis de conformité » est admise, dans la mention). */
const RE_CONFORME = /\b(?:est|sont|serait|semble|projet|terrain)\s+conformes?\b|\bconformes? au (?:PLU|règlement)\b/i;

function verifierHonnetete(e: EntreeSynthese) {
  const s = construireSynthese(e);
  const md = documentMarkdown(s);
  na.doesNotMatch(md, RE_CONFORME);
  na.doesNotMatch(JSON.stringify(s), RE_CONFORME);
  const b = validerBloc(blocContraintes(s));
  na.equal(b.erreur, null, JSON.stringify(b.erreur));
  return { s, md };
}

Deno.test('cas 1 — grande ville, PLU complexe (FICTIF) : à vérifier par un professionnel, OAP et plan des hauteurs non résolus, procédure signalée', () => {
  const { s, md } = verifierHonnetete({
    dateConsultation: DC, point: { lat: 48.85, lon: 2.35, idu: '99999000AB0001' },
    zonage: FICTIF.zonage('UG', '99999_PLU_20230101'), prescriptions: FICTIF.prescriptions(['Emplacement réservé n° 12 — élargissement de voie (FICTIF)', 'Hauteur plafond 25 m (FICTIF)']),
    reglement: FICTIF.reglementLu(texteMarque(PAGES_GRANDE_VILLE_FICTIF), { zone: 'UG', idurba: '99999_PLU_20230101', du_type: 'PLU', date: '2023-01-01', url: URL_DOC }),
    ...RISQUES_CALMES, parcelle: { surface_m2: 900, geometrie: rectangle(48.85, 2.35, 30, 30) },
  });
  na.equal(s.statut_global, 'a_verifier_professionnel'); na.match(s.message_statut, /à vérifier par un professionnel/);
  na.equal(s.document.type, 'PLU'); na.equal(s.zone.code, 'UG');
  na.ok(s.contraintes_graphiques.some((g) => g.nature === 'Emplacement réservé'));
  na.ok(s.contraintes_graphiques.some((g) => g.nature === 'Hauteur reportée au plan'));
  na.ok(s.non_resolues.some((n) => /^OAP/.test(n.sujet)));
  na.ok(s.procedure.suspecte && s.non_resolues.some((n) => n.sujet === 'Version du document'));
  na.ok(s.regles.every((r) => r.citation.page !== null && r.citation.lien?.startsWith(URL_DOC)));
  na.equal(s.enveloppe?.recul_applique_m, 6);                       // alignement 0 m, limites 6 m minimum
  na.match(md, /## 6\. Points non résolus/); na.match(md, /Emplacement réservé/);
});

Deno.test('cas 2 — PLUi intercommunal (Est Ensemble, extraits RÉELS) : règles par bande « à vérifier », indices cités', () => {
  const texte = `[en-tête de découpage]\n${Object.entries(PAGES_EST_ENSEMBLE).map(([n, t]) => `[Page ${n}]\n${t}`).join('\n\n')}`;
  const { s } = verifierHonnetete({
    dateConsultation: DC, point: { lat: 48.86, lon: 2.44, idu: null },
    zonage: FICTIF.zonage('UC91Jb2', '200057875_PLUi_20260223'), prescriptions: FICTIF.prescriptions([]),
    reglement: FICTIF.reglementLu(texte, { zone: 'UC91Jb2', idurba: '200057875_PLUi_20260223', du_type: 'PLUi', date: '2026-02-23', url: URL_DOC, decoupage: DECOUPAGE_EST_ENSEMBLE }),
    ...RISQUES_CALMES, parcelle: { surface_m2: 500, geometrie: null },
  });
  na.equal(s.document.type, 'PLUi'); na.equal(s.statut_global, 'a_verifier_professionnel');
  const h = s.regles.find((r) => r.cle === 'hauteur_max_m')!;
  na.deepEqual(h.valeurs.map((v) => v.valeur), [19.5, 13.5]); na.match(h.citation.article!, /indice b2/);
  na.equal(s.enveloppe?.hauteur_max_m, 13.5);                        // valeur par bande : la plus restrictive, par prudence
  na.ok(s.enveloppe?.hypotheses.some((x) => /plus restrictive/.test(x)));
  na.ok(s.enveloppe?.manquants.some((x) => /contour cadastral/.test(x)));   // sans contour : reculs non appliqués, et dit
});

Deno.test('cas 3 — RNU et carte communale (FICTIF) : « insuffisant », aucune règle, aucune enveloppe, à vérifier par un professionnel', () => {
  const rnu = verifierHonnetete({ dateConsultation: DC, point: { lat: 45, lon: 3, idu: null }, zonage: FICTIF.zonageRnu(), prescriptions: FICTIF.prescriptions([]), reglement: { statut: 'aucun_document', message: 'Aucun document (FICTIF).', document: {} }, ...RISQUES_CALMES }).s;
  na.equal(rnu.document.type, 'RNU'); na.equal(rnu.statut_global, 'insuffisant'); na.equal(rnu.regles.length, 0); na.equal(rnu.enveloppe, null);
  na.match(rnu.message_statut, /RNU.*à vérifier par un professionnel/i);
  const cc = verifierHonnetete({ dateConsultation: DC, point: { lat: 45, lon: 3, idu: null }, zonage: FICTIF.zonage('ZC', '99997_CC_20100101'), reglement: { statut: 'zonage_seul', message: 'Aucune pièce règlement (FICTIF).', document: { idurba: '99997_CC_20100101', du_type: 'CC' } }, ...RISQUES_CALMES }).s;
  na.equal(cc.document.type, 'CC'); na.equal(cc.statut_global, 'insuffisant'); na.match(cc.message_statut, /Carte communale/);
  na.ok(cc.non_resolues.some((n) => /carte communale/.test(n.raison)));
  // Règlement scanné (PLU) : insuffisant aussi.
  const scan = construireSynthese({ dateConsultation: DC, point: { lat: 45, lon: 3, idu: null }, zonage: FICTIF.zonage('UA', '99996_PLU_20200101'), reglement: { statut: 'zonage_seul', message: 'Règlement publié sous forme scannée (FICTIF).', document: { idurba: '99996_PLU_20200101' } } });
  na.equal(scan.statut_global, 'insuffisant'); na.ok(scan.non_resolues.some((n) => /scannée/.test(n.raison)));
});

Deno.test('cas 4 — PPRI et ABF (Ascain RÉEL + sources FICTIVES) : risque cité avec sa source et sa date ; enveloppe et limitantes', () => {
  const { s, md } = verifierHonnetete({
    dateConsultation: DC, point: { lat: 43.35, lon: -1.62, idu: '64065000AB0001' },
    zonage: FICTIF.zonage('UC', '64065_PLU_20170712'), prescriptions: FICTIF.prescriptions([]),
    reglement: FICTIF.reglementLu(texteMarque(pagesAscainUC()), { zone: 'UC', idurba: '64065_PLU_20170712', du_type: 'PLU', date: '2017-07-12', url: URL_DOC }),
    servitudes: FICTIF.servitudes([{ categorie: 'AC1', nom: 'Église (FICTIF) — abords', date_maj: '2024-05-02' }]),
    ppr: FICTIF.ppr([{ nom_ppr: 'PPRI de la Nivelle (FICTIF)', risques: ['Inondation'], statut: 'Approuvé', date_approbation: '2019-03-12', parcelle_dans_perimetre: true }]),
    risques: FICTIF.risques({ argiles: { niveau_alea: 'Moyen' }, seisme: { zone: 3 }, radon: { classe: 1 }, sites_pollues_sis: { count: 0 } }),
    monuments: FICTIF.monuments(true, 180), parcelle: { surface_m2: 1200, geometrie: rectangle(43.35, -1.62, 40, 30) },
  });
  const ppri = s.risques.find((r) => r.sujet === 'ppri')!;
  na.equal(ppri.statut, 'constate'); na.equal(ppri.date_donnee, '2019-03-12'); na.match(ppri.source, /GASPAR/);
  na.match(ppri.detail, /p\. 27/);                                   // le règlement réel cite le secteur inondable
  na.equal(s.risques.find((r) => r.sujet === 'abf_mh')!.statut, 'constate');
  na.match(md, /PPRI de la Nivelle \(FICTIF\).*Géorisques — BD GASPAR \| 12\/03\/2019/);
  na.equal(s.enveloppe?.emprise_max_m2, 200); na.equal(s.enveloppe?.hauteur_max_m, 7);
  na.equal(s.statut_global, 'a_verifier_professionnel');
  na.match(md, /Article UC 10 \| 29 \|/);
});
