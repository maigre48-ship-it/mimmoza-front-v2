// supabase/functions/_shared/urbanisme/fixtures/jeux.ts
// =============================================================
// URBA-1 — jeux d'essai des quatre cas exigés. ORIGINE de chaque jeu indiquée ; tout ce qui n'est pas RÉEL est
// marqué FICTIF (le réseau de la VM et du conteneur refusait le Géoportail de l'urbanisme, l'API Carto et Géorisques
// le 02/12/2026 : aucun jeu réel nouveau n'a pu être enregistré — la validation sur données réelles reste à faire).
//
// RÉELS (déjà présents au dépôt, texte d'actes publiés ; réutilisation des documents d'urbanisme publiés : Licence
// Ouverte Etalab annoncée par le Géoportail de l'urbanisme — à confirmer par Albé) :
//   · Ascain (64) zone UC : `supabase/functions/_data/ascain-uc-articles.json` (articles UC 1 à UC 13 du règlement du
//     PLU, texte extrait par Mimmoza ; date d'extraction non documentée, antérieure à ce lot). Pages reconstituées à
//     partir des pieds de page du texte lui-même (« Zone UC 27 »…).
//   · PLUi Est Ensemble : extraits du règlement 200057875_reglement_20260223.pdf relevés par Mimmoza le 10/11/2026
//     (repris de `_shared/documents/reglementIndices.test.ts`, lot C5 ; pages 258 et 263 recomposées comme dans ce lot).
// FICTIFS : réponses des API (zonage, prescriptions, SUP, Géorisques, PPR, Mérimée), règlement « grande ville »,
//   commune au RNU, carte communale, contours de parcelle.
// =============================================================
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { PageLue } from '../regles.ts';

/** Ascain, zone UC (RÉEL) : pages reconstituées depuis les pieds de page « Zone UC NN ». */
export function pagesAscainUC(): PageLue[] {
  const brut = JSON.parse(readFileSync(fileURLToPath(new URL('../../../_data/ascain-uc-articles.json', import.meta.url)), 'utf8')) as Array<{ article_text: string }>;
  const tout = brut.map((x) => x.article_text).join('\n');
  const morceaux = tout.split(/Zone UC\s*\n\s*(\d{1,3})\s*\n?/);
  const pages: PageLue[] = [];
  for (let i = 0; i < morceaux.length; i += 2) {
    const n = morceaux[i + 1];
    pages.push({ page: n ? Number(n) : Number(morceaux[i - 1]) + 1, texte: morceaux[i] });
  }
  return pages;
}

/** Texte au format de plu-reglement-v1 (« [Page N] … »). */
export const texteMarque = (pages: readonly PageLue[]) => pages.map((p) => `[Page ${p.page}]\n${p.texte}`).join('\n\n');

/** PLUi Est Ensemble (RÉEL, extraits du 10/11/2026) : pages des fiches d'indices du code UC91Jb2. */
export const PAGES_EST_ENSEMBLE: Record<number, string> = {
  154: '154 I. Les constructions autorisées ou interdites : 1. Fonctionnement général du système d’indices IV DISPOSITIONS PARTICULIÈRES APPLICABLES AUX ZONES URBAINES (HORS ZONES DE PROJET) IV. Nom de la zone à laquelle le secteur appartient Numéro se rapportant : • à la règle d’implantation des constructions par rapport aux voies et emprises publiques Numéro se rapportant : • à la règle d’implantation sur les limites séparatives • à la règle de retrait entre deux constructions sur un même terrain Ces deux règles sont liées. Lettre se rapportant : • à la règle d’emprise au sol • à la règle de pleine terre',
  200: '200 a. Implantation des constructions par rapport aux voies et emprises publiques 3. Fiche d’indices : Nom De l’indice Dispositions qui s’appliquent aux secteurs régis par cet indice : 9 Il n’est pas fixé de règle. Vue 3D isométrique Règles particulières en zones UC et UM : L’implantation des constructions doit prendre en compte l’implantation des constructions voisines pour s’insérer de manière harmonieuse au sein du tissu existant.',
  208: 'b. Implantation par rapport aux limites séparatives et implantation des constructions les unes par rapport aux autres sur un même terrain 208 3. Fiche d’indices : IV DISPOSITIONS PARTICULIÈRES APPLICABLES AUX ZONES URBAINES (HORS ZONES DE PROJET) Nom de l’indice Règle générale d’implantation par rapport aux limites séparatives Règle générale d’implantation des constructions les unes par rapport aux autres sur un même terrain Communes ayant de dispositions spécifiques 0 Sur les limites séparatives ou en retrait. • Retrait minimum si vues : H/2 et 6 mètres • Retrait minimum si absence de vues : H/4 et 3 mètres • Distance minimum si vues : H/2 et 8 mètres • Distance minimum si absence de vues : H/4 et 6 mètres • Bondy • Les Lilas • Pantin 1 Sur les limites séparatives ou en retrait. • Retrait minimum : H/2 et 3 mètres • Distance minimum : H/2 et 6 mètres • Bagnolet • Les Lilas 2 Sur au moins une limite',
  231: '231 c. Emprise au sol des constructions et nature en ville 3. Fiche d’indices : L’emprise au sol des constructions est limitée à 80% maximum de la superficie du terrain. Emprise au sol des constructions : • Une part de 15% minimum de la superficie du terrain doit être traitée en espace de pleine terre. • En plus de la règle ci-dessus, une part de 20% minimum de la superficie du terrain doit être traitée en coefficient de biotope. A Nom De l’indice Dispositions qui s’appliquent aux secteurs régis par cet indice : Nature en ville : B L’emprise au sol des constructions est limitée à 70% maximum de la superficie du terrain.',
  237: '237 c. Emprise au sol des constructions et nature en ville 3. Fiche d’indices : Nom De l’indice Dispositions qui s’appliquent aux secteurs régis par cet indice : IV DISPOSITIONS PARTICULIÈRES APPLICABLES AUX ZONES URBAINES (HORS ZONES DE PROJET) IV. J Dans la bande principale d’une profondeur de 18 mètres, l’emprise au sol des constructions est limitée à 80% maximum de la superficie du terrain située dans cette bande. Dans la bande secondaire, l’emprise au sol des constructions est limitée à 20 % maximum de la superficie du terrain située dans cette bande.',
  258: '258 d. Hauteur des constructions 3. Fiche d’indices : Nom de l’indice (les largeurs des bandes principales peuvent varier, se référer au détail des indices pages suivantes) b1 BP : 25 BS : 19 BP : R+7 BS : R+5 b2 BP : 19,5 BS : 13,5 BP : R+5 BS : R+3 b3 BP : 20 BS : 6 BP : R+5 BS : R+1 b4 BP : 7 BS : 3 BP : R+1 BS : R',
  260: '260 d. Hauteur des constructions 3. Fiche d’indices : Nom de l’indice Dispositions qui s’appliquent aux secteurs régis par cet indice : • La hauteur des constructions est limitée à 13 mètres maximum ; • Le nombre de niveaux est limité à R+3 maximum. 13 IV DISPOSITIONS PARTICULIÈRES APPLICABLES AUX ZONES URBAINES (HORS ZONES DE PROJET) • La hauteur des constructions est limitée à 13,5 mètres maximum ; • Le nombre de niveaux est limité à R+3 maximum. Sur la commune de Montreuil',
  263: '263 d. Hauteur des constructions 3. Fiche d’indices : Nom de l’indice Dispositions qui s’appliquent aux secteurs régis par cet indice : b3 b2 Dans la bande principale d’une profondeur de 18 mètres : • La hauteur des constructions est limitée à 19,5 mètres maximum • Le nombre de niveaux est limité à R+5 maximum. Dans la bande secondaire : • La hauteur des constructions est limitée à 13,5 mètres maximum • Le nombre de niveaux est limité à R+3 maximum.',
};
export const DECOUPAGE_EST_ENSEMBLE = [
  { famille: 'voies' as const, indice: '9', pages: [200] }, { famille: 'limites' as const, indice: '1', pages: [208] },
  { famille: 'emprise' as const, indice: 'J', pages: [237] }, { famille: 'hauteur' as const, indice: 'b2', pages: [258, 263] },
];

/** « Grande ville » (FICTIF) : PLU modernisé, sous-secteurs, plan des hauteurs, renvoi d'article, OAP, alternative. */
export const PAGES_GRANDE_VILLE_FICTIF: PageLue[] = [
  { page: 41, texte: 'ARTICLE UG 6 - Implantation des constructions par rapport aux voies et emprises publiques\nLes constructions doivent être implantées à l’alignement. Toutefois, un retrait d’au moins 4 mètres peut être admis pour préserver une cour plantée.\nLes marges de recul portées au document graphique s’imposent.' },
  { page: 42, texte: 'ARTICLE UG 7 - Implantation par rapport aux limites séparatives\nEn cas de retrait, la distance à la limite doit être au moins égale à H/2 avec un minimum de 6 mètres (L ≥ H/2, minimum 6 m).' },
  { page: 43, texte: 'ARTICLE UG 9 - Emprise au sol\nL’emprise au sol des constructions ne doit pas excéder 75 % de la superficie du terrain.\nEn secteur UGb, l’emprise au sol des constructions ne doit pas excéder 60 % de la superficie du terrain.' },
  { page: 44, texte: 'ARTICLE UG 10 - Hauteur maximale des constructions\nLa hauteur des constructions ne peut excéder le plafond indiqué au plan des hauteurs, sans dépasser 31 mètres.\nDans le périmètre de l’orientation d’aménagement et de programmation « Gare » (OAP n° 3), les hauteurs sont celles fixées par l’OAP.\nLes règles de l’article UG 7 s’appliquent aux façades en vis-à-vis.' },
  { page: 45, texte: 'ARTICLE UG 13 - Espaces libres et plantations\nUne surface au moins égale à 20 % de la superficie du terrain doit être traitée en pleine terre.\nLe règlement fait l’objet d’une modification n° 3 approuvée en conseil.' },
];

/** Réponses FICTIVES des sources (même forme que les outils existants). */
export const FICTIF = {
  zonage: (zone: string, idurba: string, extra: Record<string, unknown> = {}) => ({ status: 'ok', source: 'gpu-parcelle-v1', data: {
    commune: { nom: 'Villefictive (FICTIF)', code_insee: '99999', au_rnu: false, commune_littorale: false },
    zone_principale: { zone, libelle_long: `Zone ${zone} (FICTIF)`, type_zone: 'U' }, zones: [{ zone, type_zone: 'U', document_urbanisme: idurba, statut_gpu: 'production' }], ...extra,
  } }),
  zonageRnu: () => ({ status: 'ok', source: 'gpu-parcelle-v1', data: { commune: { nom: 'Rnuville (FICTIF)', code_insee: '99998', au_rnu: true }, zones: [], empty: true } }),
  prescriptions: (libelles: string[]) => ({ status: 'ok', source: 'gpu-parcelle-v1', data: { prescriptions: libelles.map((l) => ({ libelle: l, portee: 'surfacique', typepsc: '99', stypepsc: '00' })) } }),
  servitudes: (items: Array<Record<string, unknown>>) => ({ status: 'ok', source: 'servitudes-gpu-v1', data: { servitudes: items, empty: items.length === 0, source: "Géoportail de l'Urbanisme (SUP) via API Carto IGN" } }),
  risques: (faits: Record<string, unknown>) => ({ status: 'ok', source: 'risques-v1', data: { faits } }),
  ppr: (items: Array<Record<string, unknown>>) => ({ status: 'ok', source: 'ppr-detail-v1', data: { ppr: items, empty: items.length === 0, source: 'Géorisques — BD GASPAR' } }),
  monuments: (dansAbords: boolean, distance: number | null) => ({ status: 'ok', source: 'patrimoine-merimee-v1', data: { stats: { dans_perimetre_abf_500m: dansAbords, distance_plus_proche_m: distance }, monuments: [] } }),
  reglementLu: (texte: string, p: { zone: string; idurba: string; du_type: string; date: string; url: string; decoupage?: unknown }) => ({
    statut: 'pret', zone: p.zone, zone_lue: p.zone, type_zone: 'U', texte, fichier: 'reglement-FICTIF.pdf', url_source: p.url, tronque: false, autres_pieces_reglement: [],
    document: { gpu_id: 'fictif', idurba: p.idurba, du_type: p.du_type, territoire: 'Villefictive (FICTIF)', date_approbation: p.date },
    ...(p.decoupage ? { decoupage_zone: p.decoupage, zone_complete: p.zone } : {}),
  }),
};

/** Rectangle FICTIF de `l` × `p` mètres (WGS84) autour d'un point. */
export function rectangle(lat0: number, lon0: number, l: number, p: number) {
  const kx = 111_320 * Math.cos((lat0 * Math.PI) / 180), ky = 110_574;
  const pt = (x: number, y: number) => [lon0 + x / kx, lat0 + y / ky];
  return { type: 'Polygon' as const, coordinates: [[pt(0, 0), pt(l, 0), pt(l, p), pt(0, p), pt(0, 0)]] };
}
