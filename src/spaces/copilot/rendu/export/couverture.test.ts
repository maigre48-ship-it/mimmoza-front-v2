// src/spaces/copilot/rendu/export/couverture.test.ts
// COUVERTURE-1 — couverture du dossier de financement : choix déterministe de l'illustration générique selon le
// programme, préférence au visuel réel du projet, mention « Illustration — ne représente pas le projet » (jamais sur un
// visuel du projet), aucun chiffre sur la couverture, présence en PDF et en Word. Données FICTIVES.
// npm test (node --import ./scripts/crochets-tests.mjs --test)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import JSZip from 'jszip';
import { Packer } from 'docx';
import type { ImageProjet } from '../../../../../supabase/functions/_shared/conversation/blocs.ts';
import { PROJET_VIDE, type DonneesProjet } from './donneesProjet.ts';
import { dossierBanqueDepuisProjet } from './dossierBanque.ts';
import { brochureDepuisProjet } from './brochure.ts';
import type { ImageResolue } from './documentExport.ts';
import { construirePdfDocument } from './documentExportPdf.ts';
import { construireWordDocument } from './documentExportWord.ts';
import {
  choisirIllustration, CLES_ILLUSTRATION, couvertureDossierBanque, couvertureSansVisuel, ID_IMAGE_COUVERTURE, ILLUSTRATIONS_COUVERTURE,
  indicesProgramme, LEGENDE_INSPIRATION_PROJET, LEGENDE_RENDU_PROJET, MENTION_ILLUSTRATION, textesCouverture, type CleIllustration,
} from './couverture.ts';

const EDITE = '2026-12-04';
const choix = (textes: string[], logements: number | null = null, niveauxMax: number | null = null) => choisirIllustration({ textes, logements, niveauxMax }).cle;
const projet = (p: Partial<DonneesProjet> & { logements?: number; niveaux?: number } = {}): DonneesProjet => {
  const { logements, niveaux, ...reste } = p;
  return {
    ...PROJET_VIDE,
    parcelle: { idu: '64999000AB0123', commune: 'Villefictive', insee: '64999', surfaceM2: 1450 },
    ...(logements ? { bilan: { programme: { logements } } as unknown as DonneesProjet['bilan'] } : {}),
    ...(niveaux ? { urbanisme: { enveloppe: { niveaux } } as unknown as DonneesProjet['urbanisme'] } : {}),
    ...reste,
  };
};
const IMG = (id: string, nature: ImageProjet['nature']): ImageProjet =>
  ({ id, media: { seau: 'studio-rendus', chemin: `synthetique/${id}.jpg`, largeur: 1600, hauteur: 1000 }, nature, legende: 'Perspective depuis la rue', origine: { type: 'studio_job', id: 'job-1' } });

test('choix : chaque type de programme a son illustration', () => {
  const cas: [string, CleIllustration][] = [
    ['Réhabilitation d’un immeuble rue Victor-Hugo', 'immeuble_ville'],
    ['Immeuble de ville — 8 logements', 'immeuble_ville'],
    ['Restructuration d’un immeuble haussmannien', 'immeuble_ville'],
    ['Rénovation et surélévation', 'immeuble_ville'],
    ['3 maisons mitoyennes', 'maisons_mitoyennes'],
    ['Maisons de ville en bande', 'maisons_mitoyennes'],
    ['Maisons accolées (FICTIF)', 'maisons_mitoyennes'],
    ['Lotissement des Vignes', 'maisons_individuelles'],
    ['6 maisons individuelles', 'maisons_individuelles'],
    ['Maison et jardin', 'maisons_individuelles'],
    ['Résidence des Tilleuls', 'residence_jardin'],
    ['Programme de deux bâtiments sur un îlot', 'residence_jardin'],
    ['Petit collectif de 9 logements', 'petit_collectif_vegetalise'],
    ['Collectif R+2 de 10 logements', 'petit_collectif_vegetalise'],
    ['Collectif neuf de 30 logements', 'collectif_balcons'],
    ['Immeuble R+5', 'collectif_balcons'],
  ];
  for (const [t, attendu] of cas) assert.equal(choix([t]), attendu, t);
});

test('choix : programme de logements du bilan (collectif) et niveaux du règlement ; inconnu → collectif à balcons', () => {
  assert.equal(choix([]), 'collectif_balcons');
  assert.equal(choix(['Opération à Villefictive']), 'collectif_balcons');
  assert.equal(choisirIllustration({ textes: [], logements: null, niveauxMax: null }).raison, 'programme inconnu : illustration par défaut');
  assert.equal(choix([], 24, 6), 'collectif_balcons');
  assert.equal(choix([], 12, 3), 'petit_collectif_vegetalise');
  // Niveaux sans programme collectif connu : reste « inconnu » (aucune déduction).
  assert.equal(choix([], null, 3), 'collectif_balcons');
  // Un mot de maison l'emporte sur le programme de logements ; la réhabilitation l'emporte sur tout.
  assert.equal(choix(['Maisons groupées'], 4, 2), 'maisons_mitoyennes');
  assert.equal(choix(['Réhabilitation de maisons de ville'], 4, 2), 'immeuble_ville');
});

test('choix : déterministe (mêmes données → même image), indices relus dans le projet, texte saisi pris en compte', () => {
  const d = projet({ titre: 'Collectif des Acacias', logements: 14, niveaux: 3 });
  assert.deepEqual(indicesProgramme(d), { textes: ['Collectif des Acacias'], logements: 14, niveauxMax: 3 });
  const a = couvertureDossierBanque(d, EDITE), b = couvertureDossierBanque(d, EDITE);
  assert.deepEqual(a, b);
  assert.equal(a.choix.cle, 'petit_collectif_vegetalise');
  assert.equal(couvertureDossierBanque(projet(), EDITE, { programme: '4 maisons mitoyennes' }).choix.cle, 'maisons_mitoyennes');
  for (const k of CLES_ILLUSTRATION) assert.equal(couvertureDossierBanque(projet(), EDITE, { illustration: k }).choix.cle, k);
});

test('vrai visuel : préféré à toute illustration ; rendu avant inspiration ; légende habituelle, jamais la mention générique', () => {
  const rendu = couvertureDossierBanque(projet({ titre: 'Maisons accolées', visuels: [IMG('i1', 'inspiration_ia'), IMG('r1', 'rendu_fidele')] }), EDITE, { illustration: 'immeuble_ville' });
  assert.equal(rendu.image.source, 'projet');
  assert.equal(rendu.image.source === 'projet' && rendu.image.media.chemin, 'synthetique/r1.jpg');
  assert.equal(rendu.image.legende, LEGENDE_RENDU_PROJET);
  assert.ok(!textesCouverture(rendu).some((t) => t.includes(MENTION_ILLUSTRATION)));
  const insp = couvertureDossierBanque(projet({ visuels: [IMG('i1', 'inspiration_ia')] }), EDITE);
  assert.equal(insp.image.source, 'projet');
  assert.equal(insp.image.legende, LEGENDE_INSPIRATION_PROJET);
  assert.ok(!textesCouverture(insp).some((t) => t.includes(MENTION_ILLUSTRATION)));
  // Visuel illisible à l'export : repli sur l'illustration générique, AVEC la mention.
  const repli = couvertureSansVisuel(rendu);
  assert.equal(repli.image.source, 'illustration');
  assert.equal(repli.image.source === 'illustration' && repli.image.cle, 'immeuble_ville');
  assert.equal(repli.image.legende, MENTION_ILLUSTRATION);
});

test('illustration générique : mention « Illustration — ne représente pas le projet » ; fichier existant, JPEG ≤ 300 Ko', () => {
  const c = couvertureDossierBanque(projet({ titre: 'Lotissement des Vignes' }), EDITE);
  assert.equal(c.image.source, 'illustration');
  assert.equal(c.image.legende, 'Illustration — ne représente pas le projet');
  assert.ok(textesCouverture(c).includes(MENTION_ILLUSTRATION));
  for (const k of CLES_ILLUSTRATION) {
    const f = new URL(`../../../../../public${ILLUSTRATIONS_COUVERTURE[k].chemin}`, import.meta.url);
    const octets = readFileSync(f);
    assert.deepEqual([...octets.subarray(0, 3)], [0xff, 0xd8, 0xff], k);
    assert.ok(statSync(f).size <= 300 * 1024, `${k} : ${statSync(f).size} octets`);
    assert.match(ILLUSTRATIONS_COUVERTURE[k].chemin, /^\/illustrations\/couverture\/couverture-[a-z-]+\.jpg$/);
  }
});

test('textes : titre, nom, adresse, commune, référence cadastrale si connue, date, « Établi avec Mimmoza » ; aucun chiffre clé', () => {
  const c = couvertureDossierBanque(projet({ titre: 'Résidence des Tilleuls (FICTIF)' }), EDITE, { adresse: '12 rue des Lilas' });
  assert.deepEqual(textesCouverture(c).slice(0, 6), ['Dossier de financement', 'Résidence des Tilleuls (FICTIF)', 'Adresse : 12 rue des Lilas', 'Commune : Villefictive (64)', 'Référence cadastrale : 64999000AB0123', 'Édition du 04/12/2026']);
  assert.ok(textesCouverture(c).includes('Établi avec Mimmoza'));
  const sansParcelle = couvertureDossierBanque({ ...PROJET_VIDE }, EDITE);
  assert.equal(sansParcelle.nomProjet, 'Opération immobilière');
  assert.ok(!sansParcelle.lignes.some((l) => l.libelle === 'Référence cadastrale'));
  assert.ok(sansParcelle.lignes.some((l) => l.libelle === 'Adresse' && l.valeur === 'non renseignée'));
  for (const t of textesCouverture(c)) assert.doesNotMatch(t, /€|%|m²|marge|chiffre d’affaires|prix/i, t);
});

/** Textes des flux d'un PDF jsPDF (flux compressés décompressés). */
function textePdf(octets: Uint8Array): string {
  const brut = Buffer.from(octets).toString('latin1');
  let out = '';
  for (const m of brut.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)) {
    try { out += inflateSync(Buffer.from(m[1], 'latin1')).toString('latin1'); } catch { out += m[1]; }
  }
  return out;
}
const jpeg = (k: CleIllustration): ImageResolue => {
  const octets = new Uint8Array(readFileSync(new URL(`../../../../../public${ILLUSTRATIONS_COUVERTURE[k].chemin}`, import.meta.url)));
  return { dataUrl: `data:image/jpeg;base64,${Buffer.from(octets).toString('base64')}`, format: 'JPEG', largeur: 1055, hauteur: 1491, octets };
};

test('dossier banque : couverture en page 1 du PDF (mention générique) et en tête du Word ; brochure inchangée', async () => {
  const d = dossierBanqueDepuisProjet(projet({ titre: 'Immeuble de ville (FICTIF)' }), EDITE);
  assert.ok(d.couverture);
  assert.equal(d.couverture!.image.source === 'illustration' && d.couverture!.image.cle, 'immeuble_ville');
  const images = new Map([[ID_IMAGE_COUVERTURE, jpeg('immeuble_ville')]]);
  const pdf = construirePdfDocument(d, images);
  const sansCouv = construirePdfDocument({ ...d, couverture: undefined });
  assert.equal(pdf.getNumberOfPages(), sansCouv.getNumberOfPages() + 1);
  const t = textePdf(new Uint8Array(pdf.output('arraybuffer')));
  for (const a of ['DOSSIER DE FINANCEMENT', 'Illustration', 'ne repr', 'tabli avec Mimmoza', '/Subtype /Image']) assert.ok(t.includes(a) || Buffer.from(pdf.output('arraybuffer')).toString('latin1').includes(a), a);
  // Pied de page paginé absent de la couverture : « 1 / n » n'est jamais écrit.
  assert.ok(!t.includes(`(1 / ${pdf.getNumberOfPages()})`));
  assert.ok(t.includes(`(2 / ${pdf.getNumberOfPages()})`));
  const zip = await JSZip.loadAsync(await Packer.toBuffer(construireWordDocument(d, images)));
  const xml = await zip.file('word/document.xml')!.async('string');
  assert.ok(Object.keys(zip.files).some((f) => f.startsWith('word/media/')));
  for (const a of ['DOSSIER DE FINANCEMENT', 'Illustration — ne représente pas le projet', 'Établi avec Mimmoza', 'Référence cadastrale : ']) assert.ok(xml.includes(a), a);
  assert.ok(xml.indexOf('DOSSIER DE FINANCEMENT') < xml.indexOf('1. Synthèse'));
  assert.equal(brochureDepuisProjet(projet(), EDITE).couverture, undefined);
});

test('dossier banque avec vrai visuel : légende « Rendu du projet — non contractuel », jamais la mention générique', async () => {
  const d = dossierBanqueDepuisProjet(projet({ titre: 'Maisons mitoyennes (FICTIF)', visuels: [IMG('r1', 'rendu_fidele')] }), EDITE);
  assert.equal(d.couverture!.image.source, 'projet');
  const images = new Map([[ID_IMAGE_COUVERTURE, jpeg('collectif_balcons')]]);
  const t = textePdf(new Uint8Array(construirePdfDocument(d, images).output('arraybuffer')));
  assert.ok(t.includes('Rendu du projet'));
  assert.ok(!t.includes('Illustration'));
  const xml = await (await JSZip.loadAsync(await Packer.toBuffer(construireWordDocument(d, images)))).file('word/document.xml')!.async('string');
  assert.ok(xml.includes(LEGENDE_RENDU_PROJET));
  assert.ok(!xml.includes(MENTION_ILLUSTRATION));
  // Sans image résolue : couverture typographique, sans mention d'image.
  const xmlSans = await (await JSZip.loadAsync(await Packer.toBuffer(construireWordDocument(d)))).file('word/document.xml')!.async('string');
  assert.ok(xmlSans.includes('DOSSIER DE FINANCEMENT') && !xmlSans.includes(LEGENDE_RENDU_PROJET));
});

test('export navigateur : visuel du projet d’abord, repli sur l’illustration (avec mention), adresse saisie reprise', () => {
  const exp = readFileSync(new URL('./exporterDossierProjet.ts', import.meta.url), 'utf8');
  for (const a of ["c.image.source === 'projet' ? await lireImage(c.image.media)", 'couvertureSansVisuel(c)', 'lireImageUrl(c.image.chemin)', 'images.set(ID_IMAGE_COUVERTURE, img)', 'adresse: complements.adresse']) assert.ok(exp.includes(a), a);
});
