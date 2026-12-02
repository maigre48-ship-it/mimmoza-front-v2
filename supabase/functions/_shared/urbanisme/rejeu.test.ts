// supabase/functions/_shared/urbanisme/rejeu.test.ts — URBA-2 : rejeu hors ligne des réponses brutes → synthèse.
// Extraits RÉELS du 02/12/2026 (fixtures/reel-20261202.ts) ; le contour des parcelles y est FICTIF.
import * as na from 'node:assert/strict';
import { construireSynthese, documentMarkdown } from './synthese.ts';
import { entreeDepuisDossier, etatReponse, reglementDepuisBrut, servitudesDepuisBrut } from './rejeu.ts';
import { dossierAscainReel, dossierLadapeyreReel, dossierRiguepeuReel } from './fixtures/reel-20261202.ts';
import { pagesAscainUC } from './fixtures/jeux.ts';

Deno.test('Ascain (RÉEL, sans PDF) : PLU 64065_PLU_20230204 zone UC, abords MH constatés, inondation à vérifier, procédures lues ; règlement non collecté → insuffisant', () => {
  const d = dossierAscainReel();
  const { entree, ecarts } = entreeDepuisDossier(d);
  const s = construireSynthese(entree);
  na.equal(s.version, 'urba-2');
  na.equal(s.document.type, 'PLU'); na.equal(s.document.idurba, '64065_PLU_20230204'); na.equal(s.zone.code, 'UC');
  na.equal(s.lecture_reglement.statut, 'zonage_seul'); na.match(String(s.lecture_reglement.message), /non collecté/);
  na.equal(s.statut_global, 'insuffisant'); na.equal(s.enveloppe, null); na.equal(s.enveloppe_studio, null);
  const r = (k: string) => s.risques.find((x) => x.sujet === k)!;
  na.equal(r('abf_mh').statut, 'constate'); na.match(r('abf_mh').detail, /AC1 — Pont sur la Nivelle/);
  na.equal(r('ppri').statut, 'a_verifier'); na.match(r('ppri').detail, /Rapport Géorisques à l'adresse : inondation « Risque Existant »/);
  na.equal(r('pprn').statut, 'non_verifie');                                // GASPAR refusé : jamais « absent »
  na.match(r('argiles').detail, /Exposition moyenne/); na.match(r('sismicite').detail, /Zone de sismicité 3/); na.match(r('radon').detail, /catégorie 1/);
  na.equal(s.procedures.statut, 'lue'); na.equal(s.procedures.en_vigueur!.nom, '64065_PLU_20230204');
  na.equal(s.oap.length, 1); na.equal(s.oap[0].origine, 'piece_ecrite'); na.match(s.oap[0].lien!, /64065_orientations_amenagement_20230204\.pdf$/);
  na.ok(ecarts.some((x) => /risques-v1/.test(x)));
  na.ok(!/\bconforme\b/i.test(documentMarkdown(s).replace(/avis de conformité|conformité/gi, '')));
});

Deno.test('Ascain : pages RÉELLES de la zone UC (dépôt) dans un règlement complété de pages FICTIVES → même chemin que plu-reglement-v1, règles, enveloppe et enveloppe Studio', () => {
  const d = dossierAscainReel();
  // Le PDF n'est pas au dépôt : pages 1-26 FICTIVES (sommaire, dispositions générales, zone UA), 27-33 RÉELLES (zone UC).
  const remplissage = (n: number) => `Les constructions respectent les dispositions du présent règlement, paragraphe ${n}. `.repeat(10);
  const tout: string[] = [];
  tout.push("PLAN LOCAL D'URBANISME D'ASCAIN — Règlement écrit (pages 1 à 26 FICTIVES)");
  tout.push('SOMMAIRE\nTITRE I – DISPOSITIONS GÉNÉRALES ........ 3\nCHAPITRE 1 – ZONE UA ........ 10\nCHAPITRE 2 – ZONE UC ........ 27');
  for (let i = 3; i <= 9; i++) tout.push(`Dispositions générales\n${remplissage(i)}`);
  tout.push(`CHAPITRE 1 – DISPOSITIONS APPLICABLES À LA ZONE UA\nArticle UA 1\n${remplissage(10)}`);
  for (let i = 11; i <= 26; i++) tout.push(`PLU d'Ascain – Zone UA\nArticle UA ${i - 9}\n${remplissage(i)}`);
  for (const p of pagesAscainUC()) tout[p.page - 1] = p.page === 27 ? `CHAPITRE 2 – DISPOSITIONS APPLICABLES À LA ZONE UC\n${p.texte}` : p.texte;
  d.pdf['reglement--64065_reglement_20230204'] = tout;
  const { reglement } = reglementDepuisBrut(d, null);
  na.equal(reglement.statut, 'pret'); na.equal(reglement.fichier, '64065_reglement_20230204.pdf'); na.equal(reglement.zone_lue, 'UC');
  const s = construireSynthese(entreeDepuisDossier(d).entree);
  const h = s.regles.find((r) => r.cle === 'hauteur_max_m')!;
  na.equal(h.valeur, 7); na.equal(h.citation.page, 29);
  na.equal(s.regles.find((r) => r.cle === 'emprise_sol_max_pct')!.valeur, 40);
  na.equal(s.statut_global, 'a_verifier_professionnel');
  na.ok(s.enveloppe && s.enveloppe.statut !== 'impossible');
  na.ok(s.enveloppe_studio && s.enveloppe_studio.nature === 'estime' && s.enveloppe_studio.hauteurMaxM === 7);
  na.match(s.document.url_reglement ?? '', /^https:\/\/www\.geoportail-urbanisme\.gouv\.fr\/api\/document\/8152f0266f862e0280dbea7f8e2a0794\/files\/64065_reglement_20230204\.pdf$/);
});

Deno.test('Ladapeyre (RNU, RÉEL) et Riguepeu (carte communale, RÉEL) : insuffisant, aucune règle, aucune enveloppe', () => {
  const rnu = construireSynthese(entreeDepuisDossier(dossierLadapeyreReel()).entree);
  na.equal(rnu.regime, 'rnu'); na.equal(rnu.statut_global, 'insuffisant'); na.deepEqual(rnu.regles, []); na.equal(rnu.enveloppe_studio, null);
  na.equal(rnu.procedures.statut, 'non_lue');
  na.ok(!rnu.non_resolues.some((x) => x.sujet === 'Procédure ou version du document'));   // RNU : pas de liste à lire
  const cc = construireSynthese(entreeDepuisDossier(dossierRiguepeuReel()).entree);
  na.equal(cc.document.type, 'CC'); na.equal(cc.regime, 'carte_communale'); na.equal(cc.statut_global, 'insuffisant');
  na.equal(cc.procedures.en_vigueur!.nom, '32343_CC_20161219');
});

Deno.test('servitudes : catégorie lue dans idgen (même règle que servitudes-gpu-v1), dédoublonnage par idass', () => {
  const d = dossierAscainReel();
  const s = servitudesDepuisBrut(d);
  const items = (s.data as { servitudes: Array<Record<string, unknown>> }).servitudes;
  na.equal(items.length, 3); na.ok(items.every((x) => x.categorie === 'AC1' && x.categorie_deduite_de === 'idgen'));
  na.deepEqual(etatReponse(d, 'georisques-ppr'), { ok: false, message: 'georisques-ppr : HTTP 4xx' });
  na.equal(etatReponse(d, 'inexistante').ok, false);
});
