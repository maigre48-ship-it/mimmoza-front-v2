// supabase/functions/_shared/urbanisme/graphiques.test.ts — URBA-2 : valeur des règles graphiques (prescriptions GPU).
import * as na from 'node:assert/strict';
import { lirePrescriptions, natureDePrescription, piecesGraphiques, valeursPourCalcul } from './graphiques.ts';

// Attributs RÉELS relevés le 02/12/2026 (API Carto GPU, prescription-surf au point 2.3790, 48.8590 — Paris, 75056_PLU_20260616).
const PARIS_REEL = [
  { libelle: 'Hauteur plafond', txt: '', typepsc: '39', stypepsc: '02', nomfic: '', urlfic: '', portee: 'surfacique' },
  { libelle: "Secteur d'encadrement de l'hébergement touristique", txt: '', typepsc: '99', stypepsc: '01', nomfic: '', urlfic: '', portee: 'surfacique' },
  { libelle: 'Sous-secteur de maintien des constinuités écologiques', txt: '', typepsc: '42', stypepsc: '00', nomfic: '', urlfic: '', portee: 'surfacique' },
];

Deno.test('Paris (attributs RÉELS) : « Hauteur plafond » sans valeur publiée → reportée au plan, rien d’inventé', () => {
  const g = lirePrescriptions(PARIS_REEL, [{ nom: '75056_reglement_graphique_hauteurs_20260616.pdf', url: 'https://www.geoportail-urbanisme.gouv.fr/api/document/x/files/75056_reglement_graphique_hauteurs_20260616.pdf' }]);
  const h = g.find((x) => x.libelle === 'Hauteur plafond')!;
  na.equal(h.nature, 'Hauteur reportée au plan'); na.equal(h.statut, 'au_plan'); na.equal(h.valeur, null);
  na.match(h.renvoi, /valeur à lire sur le plan \(plan publié : 75056_reglement_graphique_hauteurs/);
  na.match(h.document.url!, /^https:\/\/www\.geoportail-urbanisme/);
  na.equal(h.codes, '39 / 02');
  na.equal(g.find((x) => /constinuit/.test(x.libelle))!.nature, 'Protection patrimoniale ou paysagère');
  na.deepEqual(valeursPourCalcul(g), []);
});

Deno.test('valeurs ÉCRITES dans libelle / txt (FICTIF) : hauteur en m, R+n, recul, cote NGF citée mais jamais convertie', () => {
  const g = lirePrescriptions([
    { libelle: 'Hauteur maximale 25 m', portee: 'surfacique', typepsc: '99' },
    { libelle: 'Secteur de hauteur', txt: 'R+4 maximum', portee: 'surfacique' },
    { libelle: 'Marge de recul', txt: 'recul de 5 mètres', portee: 'linéaire' },
    { libelle: 'Hauteur plafond', txt: 'cote 58 m NGF', portee: 'surfacique' },
  ]);
  na.deepEqual(g.map((x) => [x.statut, x.valeur?.cle ?? null, x.valeur?.valeur ?? null]), [
    ['valeur_lue', 'hauteur_max_m', 25], ['valeur_lue', 'niveaux_max', 5], ['valeur_lue', 'recul_voie_m', 5], ['valeur_lue', null, 58],
  ]);
  na.equal(g[3].valeur!.cote_ngf, true); na.match(g[3].renvoi, /cote NGF/);
  na.deepEqual(valeursPourCalcul(g).map((v) => v.cle), ['hauteur_max_m', 'niveaux_max', 'recul_voie_m']);
});

Deno.test('emplacement réservé, EBC, linéaire commercial : nature, numéro et bénéficiaire seulement s’ils sont écrits', () => {
  const g = lirePrescriptions([
    { libelle: 'Emplacement réservé n° 12', txt: 'Élargissement de voirie au bénéfice de la commune', portee: 'surfacique' },
    { libelle: 'Espace boisé classé', portee: 'surfacique' },
    { libelle: 'Linéaire commercial protégé', portee: 'linéaire' },
    { libelle: 'Emplacement réservé', portee: 'surfacique' },
  ]);
  na.equal(g[0].nature, 'Emplacement réservé'); na.equal(g[0].emplacement_reserve!.numero, '12'); na.match(g[0].emplacement_reserve!.beneficiaire!, /commune/);
  na.equal(g[1].nature, 'Espace boisé classé'); na.equal(g[1].statut, 'sans_valeur');
  na.equal(g[2].nature, 'Linéaire commercial ou artisanal');
  na.equal(g[3].emplacement_reserve!.numero, null); na.equal(g[3].emplacement_reserve!.beneficiaire, null);
  na.equal(natureDePrescription('Périmètre d’OAP n°3'), "Périmètre d'OAP");
});

Deno.test('pièces graphiques des détails GPU : plans seulement, URL https', () => {
  const p = piecesGraphiques({ writingMaterials: {
    '64065_reglement_20230204.pdf': 'https://www.geoportail-urbanisme.gouv.fr/api/document/8152f0266f862e0280dbea7f8e2a0794/files/64065_reglement_20230204.pdf',
    '64065_reglement_graphique_0_20230204.pdf': 'https://www.geoportail-urbanisme.gouv.fr/api/document/8152f0266f862e0280dbea7f8e2a0794/files/64065_reglement_graphique_0_20230204.pdf',
    'plan.pdf': 'http://exemple.test/plan_de_zonage.pdf',
  } });
  na.deepEqual(p.map((x) => x.nom), ['64065_reglement_graphique_0_20230204.pdf']);
});
