// supabase/functions/_shared/urbanisme/rnu.test.ts — URBA-RNU-1 : règles nationales (RNU, carte communale).
// Fixtures RÉELLES : synthèses rejouées du banc PARCOURS-BANC-4 (Ladapeyre 23102000AW0034 au RNU, Riguepeu 323430000D0002 en
// carte communale) et secteurs de carte communale relevés au GPU le 02/12/2026 (fixtures/urba-rnu-1/).
import * as na from 'node:assert/strict';
import { construireSynthese, documentMarkdown, type EntreeSynthese } from './synthese.ts';
import { entreeDepuisDossier } from './rejeu.ts';
import { dossierAscainReel, dossierLadapeyreReel, dossierRiguepeuReel } from './fixtures/reel-20261202.ts';
import {
  A_VERIFIER_EN_MAIRIE, CONSTRUCTIBILITE_LIMITEE, INTERRUPTEUR_URBA_RNU, REGLES_R111, SOURCES_RNU, documentRnuMarkdown,
  lireSecteurCarteCommunale, syntheseRnu, urbaRnuActif, type SecteurCarteCommunale,
} from './rnu.ts';

const lire = (n: string) => JSON.parse(Deno.readTextFileSync(new URL(`./fixtures/urba-rnu-1/${n}`, import.meta.url)));
const LADAPEYRE = lire('ladapeyre-23102000AW0034.json');
const RIGUEPEU = lire('riguepeu-323430000D0002.json');
const SECTEURS = lire('secteurs-cc-reel-20261202.json');
const secteursRiguepeu: SecteurCarteCommunale[] = SECTEURS['323430000D0002'].secteurs.map((s: Record<string, string | null>) => ({ libelle: s.libelle, libelong: s.libelong, typesect: s.typesect }));
const INTERDITS = /conforme|purg[ée]|norme bancaire/i;

/** Dossier réel de Riguepeu + réponse « gpu-secteur-cc » relevée le 02/12/2026 (propriétés seules). */
function dossierRiguepeuAvecSecteur() {
  const d = dossierRiguepeuReel();
  d.json['gpu-secteur-cc'] = { type: 'FeatureCollection', features: secteursRiguepeu.map((p) => ({ type: 'Feature', geometry: null, properties: p })) };
  (d.manifeste.reponses as Array<Record<string, unknown>>).push({ nom: 'gpu-secteur-cc', fichier: 'gpu-secteur-cc.json', erreur: null });
  return d;
}

Deno.test('interrupteur COPILOT_URBA_RNU : actif seulement sur « actif »', () => {
  na.equal(INTERRUPTEUR_URBA_RNU, 'COPILOT_URBA_RNU');
  na.equal(urbaRnuActif((k) => (k === 'COPILOT_URBA_RNU' ? 'actif' : undefined)), true);
  for (const v of [undefined, '', '1', 'true', 'oui', 'ACTIF']) na.equal(urbaRnuActif(() => v), false);
});

Deno.test('interrupteur ÉTEINT : synthèse identique à aujourd’hui (Ladapeyre, Riguepeu avec et sans secteur, Ascain)', () => {
  const entrees: EntreeSynthese[] = [
    entreeDepuisDossier(dossierLadapeyreReel()).entree,
    entreeDepuisDossier(dossierRiguepeuReel()).entree,
    entreeDepuisDossier(dossierRiguepeuAvecSecteur()).entree,
    entreeDepuisDossier(dossierAscainReel()).entree,
  ];
  for (const e of entrees) {
    const avant = construireSynthese(e);
    for (const eteint of [{ ...e }, { ...e, urbaRnu: false }]) {
      const apres = construireSynthese(eteint);
      na.ok(!('rnu' in apres));
      na.deepEqual(apres, avant);
      na.equal(documentMarkdown(apres), documentMarkdown(avant));
    }
    // Allumé : seul le champ `rnu` s'ajoute (rien d'autre ne change, statut toujours « insuffisant » au RNU / carte communale).
    const { rnu, ...reste } = construireSynthese({ ...e, urbaRnu: true });
    na.deepEqual(reste, avant);
    na.equal(!!rnu, avant.regime === 'rnu' || avant.regime === 'carte_communale');
  }
});

Deno.test('Ladapeyre 23102000AW0034 (RNU, fixture réelle du banc) : constructibilité limitée L111-3, exceptions L111-4, rien de chiffré hors R111-17', () => {
  const s = LADAPEYRE.synthese;
  na.equal(s.regime, 'rnu'); na.equal(s.document.type, 'RNU');
  const r = syntheseRnu({ regime: s.regime, idu: s.parcelle.idu, commune: s.parcelle.commune, date_consultation: s.date_consultation })!;
  na.equal(r.version, 'urba-rnu-1'); na.equal(r.regime, 'rnu'); na.equal(r.parcelle.idu, '23102000AW0034');
  na.equal(r.constructibilite.statut, 'limitee_aux_parties_urbanisees'); na.equal(r.constructibilite.secteur, null);
  na.deepEqual(r.constructibilite.articles.map((a) => a.article), ['L111-3', 'L111-4, 1°', 'L111-4, 2°', 'L111-4, 2° bis', 'L111-4, 3°', 'L111-4, 4°', 'L111-5']);
  na.ok(r.constructibilite.articles.every((a) => a.texte_lu === 'integral' && a.url.startsWith('https://www.legifrance.gouv.fr/')));
  na.match(r.constructibilite.articles[0].objet!, /que dans les parties urbanisées de la commune/);
  // Rien d'autre que le minimum de 3 m de R111-17 n'est chiffré ; ni hauteur ni emprise.
  na.equal(r.hauteur.chiffree, false); na.equal(r.emprise.chiffree, false);
  na.match(r.hauteur.mention, /non chiffré, à vérifier en mairie/); na.match(r.emprise.mention, /non chiffré, à vérifier en mairie/);
  const chiffres = r.regles_nationales.filter((a) => a.valeurs.length);
  na.deepEqual(chiffres.map((a) => [a.article, a.valeurs.map((v) => `${v.valeur} ${v.unite}`)]), [['R111-17', ['3 m']]]);
  na.equal(r.regles_nationales.find((a) => a.article === 'R111-16')!.statut, 'formule_nationale');
  // R111-2 à R111-27 tous présents ; chaque article non chiffré figure dans « à vérifier en mairie », avec son numéro.
  const numeros = r.regles_nationales.map((a) => a.article);
  for (let n = 2; n <= 27; n++) na.ok(numeros.includes(`R111-${n}`), `R111-${n}`);
  for (const a of r.regles_nationales.filter((x) => x.statut === 'non_chiffre_a_verifier_en_mairie')) {
    na.ok(r.a_verifier_en_mairie.some((p) => p.article === a.article && p.raison === A_VERIFIER_EN_MAIRIE), a.article);
  }
  na.ok(r.a_verifier_en_mairie.some((p) => p.article === 'L111-3'));
  // Aucun objet affiché pour un texte non relu (sauf R111-2, signalé comme tel).
  for (const a of r.regles_nationales.filter((x) => x.texte_lu === 'non_relu' && x.article !== 'R111-2')) na.equal(a.objet, null, a.article);
  // Sources : URL et date de lecture pour toutes.
  na.ok(r.sources.length >= 5 && r.sources.every((x) => /^https:\/\//.test(x.url) && x.lu_le === '2026-12-09'));
  na.ok(r.sources.some((x) => x.cle === 'NOTAIRES_2024' && !x.officielle));
  const md = documentRnuMarkdown(r);
  na.match(md, /commune au RNU/); na.match(md, /L111-4, 4°/); na.match(md, /R111-17/);
  na.ok(!INTERDITS.test(JSON.stringify(r)) && !INTERDITS.test(md));
});

Deno.test('Riguepeu 323430000D0002 (carte communale, fixture réelle) : secteur ZN, TYPESECT 03 lu au GPU, puis RNU', () => {
  const s = RIGUEPEU.synthese;
  na.equal(s.regime, 'carte_communale'); na.equal(s.document.idurba, '32343_CC_20161219');
  na.equal(s.zone.code, null);   // la synthèse du banc n'avait pas lu le secteur
  const fx = SECTEURS['323430000D0002'];
  na.equal(fx.statut_http, 200); na.equal(fx.numberReturned, 1); na.equal(fx.interrogation, 'point');
  na.deepEqual(fx.controle_contour && [fx.controle_contour.sommets, fx.controle_contour.sommets_dans_le_secteur], [23, 23]);
  const r = syntheseRnu({ regime: s.regime, idu: s.parcelle.idu, commune: s.parcelle.commune, date_consultation: s.date_consultation, secteurs_cc: secteursRiguepeu, interrogation_secteur: 'point' })!;
  na.equal(r.regime, 'carte_communale');
  na.equal(r.constructibilite.statut, 'non_ouvert_a_la_construction');
  na.match(r.constructibilite.explication, /ZN \(TYPESECT 03 : Secteur non ouvert à la construction, sauf exceptions prévues par la loi\)/);
  na.match(r.constructibilite.explication, /au point interrogé/);
  na.deepEqual(r.constructibilite.articles, []);   // L111-3 ne vise pas les communes à carte communale
  na.ok(r.a_verifier_en_mairie.some((p) => p.article === 'carte communale (plan de zonage)'));
  na.equal(r.regles_nationales, REGLES_R111);     // puis RNU
  na.ok(r.sources.some((x) => x.cle === 'CNIG_CC') && r.sources.some((x) => x.cle === 'COLLECTIVITES_CC'));
  na.ok(!INTERDITS.test(JSON.stringify(r)) && !INTERDITS.test(documentRnuMarkdown(r)));
});

Deno.test('Ladapeyre (RNU, secteur-cc réel vide) : le secteur n’est pas lu au RNU', () => {
  na.equal(SECTEURS['23102000AW0034'].numberReturned, 0);
  const r = syntheseRnu({ regime: 'rnu', secteurs_cc: [], interrogation_secteur: 'point' })!;
  na.equal(r.constructibilite.statut, 'limitee_aux_parties_urbanisees'); na.equal(r.constructibilite.secteur, null);
});

Deno.test('chaîne complète, interrupteur ALLUMÉ : rejeu réel → construireSynthese → champ rnu + section Markdown', () => {
  const cc = construireSynthese({ ...entreeDepuisDossier(dossierRiguepeuAvecSecteur()).entree, urbaRnu: true });
  na.equal(cc.statut_global, 'insuffisant');
  na.equal(cc.rnu!.constructibilite.statut, 'non_ouvert_a_la_construction');
  na.equal(cc.rnu!.parcelle.idu, '323430000D0002'); na.equal(cc.rnu!.parcelle.commune, 'RIGUEPEU');
  const md = documentMarkdown(cc);
  na.ok(md.indexOf("## Règles nationales d'urbanisme (carte communale + RNU)") > 0 && md.indexOf("## Règles nationales d'urbanisme") < md.indexOf('## 6. Points non résolus'));
  // Sans réponse secteur-cc dans le dossier (rejeu : liste vide) → « aucun secteur renvoyé », à vérifier en mairie.
  const sans = construireSynthese({ ...entreeDepuisDossier(dossierRiguepeuReel()).entree, urbaRnu: true });
  na.equal(sans.rnu!.constructibilite.statut, 'aucun_secteur_renvoye');
  const rnu = construireSynthese({ ...entreeDepuisDossier(dossierLadapeyreReel()).entree, urbaRnu: true });
  na.equal(rnu.rnu!.regime, 'rnu'); na.equal(rnu.rnu!.parcelle.commune, 'LADAPEYRE');
  // PLU : aucun champ rnu, même allumé.
  na.ok(!('rnu' in construireSynthese({ ...entreeDepuisDossier(dossierAscainReel()).entree, urbaRnu: true })));
  na.equal(syntheseRnu({ regime: 'reglement' }), null); na.equal(syntheseRnu({ regime: null }), null);
});

Deno.test('lecture du secteur de carte communale : non lu, 01, 02, 99, mélange, type inconnu, parcelle', () => {
  na.equal(lireSecteurCarteCommunale(null).statut, 'non_lu');
  na.equal(lireSecteurCarteCommunale([]).statut, 'aucun_secteur_renvoye');
  const ouvert = lireSecteurCarteCommunale([{ libelle: 'ZC', libelong: null, typesect: '01' }], 'point');
  na.equal(ouvert.statut, 'ouvert_a_la_construction'); na.ok(ouvert.sources.includes('L111_3'));
  na.equal(lireSecteurCarteCommunale([{ libelle: 'ZA', libelong: null, typesect: '02' }]).statut, 'reserve_aux_activites');
  na.equal(lireSecteurCarteCommunale([{ libelle: null, libelong: null, typesect: '99' }]).statut, 'hors_carte_communale');
  na.equal(lireSecteurCarteCommunale([{ libelle: 'ZC', libelong: null, typesect: '01' }, { libelle: 'ZN', libelong: null, typesect: '03' }]).statut, 'plusieurs_secteurs');
  na.equal(lireSecteurCarteCommunale([{ libelle: 'X', libelong: null, typesect: '07' }]).statut, 'type_inconnu');
  // Constructible lu au point : la couverture de toute la parcelle reste à vérifier ; lu sur la parcelle : non.
  const auPoint = syntheseRnu({ regime: 'carte_communale', secteurs_cc: [{ libelle: 'ZC', libelong: null, typesect: '01' }], interrogation_secteur: 'point' })!;
  na.ok(auPoint.a_verifier_en_mairie.some((p) => /lu au point seulement/.test(p.sujet)));
  const surParcelle = syntheseRnu({ regime: 'carte_communale', secteurs_cc: [{ libelle: 'ZC', libelong: null, typesect: '01' }], interrogation_secteur: 'parcelle' })!;
  na.ok(!surParcelle.a_verifier_en_mairie.some((p) => p.article === 'carte communale (plan de zonage)'));
});

Deno.test('textes : chaque article cité renvoie à une source connue, datée', () => {
  for (const a of [...CONSTRUCTIBILITE_LIMITEE, ...REGLES_R111]) for (const k of a.sources) na.ok(SOURCES_RNU[k], `${a.article} → ${k}`);
  na.match(REGLES_R111.find((a) => a.article === 'R111-17')!.objet!, /sans pouvoir être inférieure à trois mètres/);
  na.match(REGLES_R111.find((a) => a.article === 'R111-16')!.objet!, /alignement opposé/);
  na.ok(Object.values(SOURCES_RNU).every((x) => x.lu_le === '2026-12-09'));
});
