// src/spaces/copilot/rendu/export/brochure.test.ts
// BROCHURE-2 — brochure commerciale de promoteur depuis une conversation SYNTHÉTIQUE (données FICTIVES) : version
// publique sans « non renseignée », rubriques vides masquées, récapitulatif des manques côté interface, typographie
// française, aucun chiffre financier interne, aucun superlatif, PDF et Word générés.
// npm test (node --import ./scripts/crochets-tests.mjs --test)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import JSZip from 'jszip';
import { Packer } from 'docx';
import { calculateChatBilan } from '../../../../../supabase/functions/_shared/finance/chatBilan.ts';
import { donneesProjetDepuisConversation, equipementsDepuisSortie, type MessageProjet } from './donneesProjet.ts';
import {
  brochureDepuisProjet, MENTIONS_BROCHURE, modeleBrochure, recapitulatifBrochure, superlatifDans, SUPERLATIFS_INTERDITS, typoFr,
  typologiesDepuisTexte, type ComplementsBrochure, type ModeleBrochure,
} from './brochure.ts';
import { textesDuDocument, type ImageResolue } from './documentExport.ts';
import { construirePdfBrochure, textePdfBrochure } from './brochurePdf.ts';
import { construireWordBrochure } from './brochureWord.ts';

const EDITE = '2026-12-03';
const NB = '\u00a0';
const urbanisme: MessageProjet = { role: 'assistant', text: 'Synthèse.', status: 'complete', toolCalls: [{ id: 'u', name: 'synthese_urbanisme', status: 'success',
  output: { status: 'ok', data: { parcelle: { idu: '64999000AB0123', commune: 'Villefictive', code_insee: '64999', surface_m2: 1450 } } } }] };
const bilan = (e: Record<string, unknown>): MessageProjet => ({ role: 'assistant', text: 'Bilan.', status: 'complete',
  toolCalls: [{ id: 'b', name: 'calculer_bilan_financier', status: 'success', output: JSON.parse(JSON.stringify(calculateChatBilan(e))) }] });
const sortieBpe = (precision: string) => ({ status: 'ok', data: { empty: false, precision, rayon_m: 1500, source: 'Base Permanente des Équipements (INSEE) via OpenDataSoft',
  plus_proche_par_categorie: { Enseignement: { nom: 'École (FICTIF)', distance_m: 343 }, Transports: { nom: 'Arrêt (FICTIF)', distance_m: 152 }, Santé: { nom: null, distance_m: 1240 } } } });
const bpe = (precision = 'parcelle'): MessageProjet => ({ role: 'assistant', text: 'BPE.', status: 'complete', toolCalls: [{ id: 'e', name: 'get_equipements_proches', status: 'success', output: sortieBpe(precision) }] });
const IMG = (n: string) => ({ seau: 'studio-rendus' as const, chemin: `fictif/${n}.png`, largeur: 1200, hauteur: 900 });
const visuels = (natures: readonly ('rendu_fidele' | 'inspiration_ia')[]): MessageProjet => ({ role: 'assistant', text: 'Rendus.', status: 'complete', blocs: { version: 1, blocs: [{ type: 'galerie_images',
  images: natures.map((n, i) => ({ id: `v${i + 1}`, media: IMG(`i${i}`), nature: n, legende: `Vue ${i + 1} (FICTIF)`, origine: { type: 'studio_job', id: `j${i}` } })) }] } });
const ENTREE = { titre: 'Résidence Les Tilleuls (FICTIF)', sdp_m2: 1200, prix_vente_m2_eur: 5200, foncier_eur: 900000, cout_travaux_eur_m2_sdp: 1900, nombre_logements: 16 };
const COMPLEMENTS: ComplementsBrochure = {
  adresse: '12 rue des Essais, 64999 Villefictive (FICTIF)', quartier: 'Quartier résidentiel (FICTIF)', livraison: '4e trimestre 2028',
  typologies: typologiesDepuisTexte('T3 : 7 logements, 62 à 68 m², à partir de 259 000 €\nT2 : 6 logements, 42 à 46 m², à partir de 189 000 €'),
  prestations: ['Balcon pour chaque logement (FICTIF)'], contact: { nom: 'Espace de vente (FICTIF)', telephone: '05 00 00 00 00', email: 'contact@exemple.invalid' },
};
const complet = () => donneesProjetDepuisConversation([urbanisme, bpe(), bilan(ENTREE), visuels(['rendu_fidele', 'rendu_fidele', 'inspiration_ia'])]);
const minimal = () => donneesProjetDepuisConversation([urbanisme, bilan({ sdp_m2: 800, foncier_eur: 400000 })]);
/** Tous les textes d'un modèle (publics). */
const textesModele = (m: ModeleBrochure): string[] => [m.nom, m.surTitre, m.accroche, ...m.chiffresCles.flatMap((c) => [c.valeur, c.libelle]), ...m.programme,
  ...m.typologies.flatMap((t) => [t.code, ...t.lignes, t.prix ?? '']), m.prixMoyen ?? '', ...m.situation.flatMap((l) => [l.libelle, l.valeur]),
  ...m.equipements.flatMap((l) => [l.libelle, l.valeur]), m.sourceEquipements ?? '', ...m.prestations, ...[m.couverture, ...m.galerie].flatMap((v) => (v ? [v.legende, v.mention] : [])),
  ...m.contact, ...m.mentions, m.piedDePage, m.colophon];
const INTERNE_FINANCIER = /marge|co[uû]ts?\b|prix de revient|r[ée]sultat|bilan|foncier|fonds propres|chiffre d.affaires|\bCA\b|TVA collect|seuil|900[\s\u00a0]?000|tr[ée]sorerie|sensibilit/i;

test('typographie française : élision, espaces insécables, milliers, guillemets ; idempotente', () => {
  assert.equal(typoFr('programme de environ 16 logements'), 'programme d’environ 16 logements');
  assert.equal(typoFr('Prix : 5200 € ; surface 1020 m² ?'), `Prix${NB}: 5${NB}200${NB}€${NB}; surface 1${NB}020${NB}m²${NB}?`);
  assert.equal(typoFr('dit "bonjour"'), `dit «${NB}bonjour${NB}»`);
  assert.equal(typoFr('l\'article L. 125-5'), `l’article L.${NB}125-5`);
  assert.equal(typoFr('taux 20 %'), `taux 20${NB}%`);
  const t = typoFr('Prix : 5 200 € par m² « ok »');
  assert.equal(typoFr(t), t);
  assert.equal(typoFr('https://exemple.invalid'), 'https://exemple.invalid');
});

test('version publique complète : rubriques remplies dans l’ordre, typologies en cartes, prix saisis, aucune mention « non renseignée »', () => {
  const m = modeleBrochure(complet(), EDITE, COMPLEMENTS);
  assert.equal(m.nom, 'Résidence Les Tilleuls (FICTIF)');
  assert.equal(m.accroche, typoFr('16 logements neufs du T2 au T3 à Villefictive.'));
  assert.deepEqual(m.chiffresCles.map((c) => c.libelle), ['logements', 'de surface habitable au total', 'typologies', 'livraison prévisionnelle']);
  assert.equal(m.chiffresCles[1].valeur, `env. 1${NB}020${NB}m²`);
  assert.deepEqual(m.typologies.map((t) => t.code), ['T2', 'T3']);
  assert.equal(m.typologies[0].prix, `à partir de 189${NB}000${NB}€`);
  assert.equal(m.typologies[0].lignes[1], `de 42 à 46${NB}m² habitables`);
  assert.equal(m.prixMoyen, null, 'une grille de prix saisie l’emporte sur le prix moyen du bilan');
  assert.equal(m.couverture?.id, 'v1');
  assert.deepEqual(m.galerie.map((v) => v.id), ['v2', 'v3']);
  assert.equal(m.galerie[1].mention, 'Image d’inspiration — non contractuelle');
  assert.equal(m.galerie[0].mention, 'Rendu du projet — non contractuel');
  assert.deepEqual(m.equipements.map((e) => e.libelle), ['Transports', 'Enseignement', 'Santé']);
  assert.equal(m.equipements[0].valeur, `Arrêt (FICTIF) — 150${NB}m`);
  assert.equal(m.equipements[2].valeur, `1,2${NB}km`);
  assert.match(m.sourceEquipements!, /vol d’oiseau/);
  assert.doesNotMatch(m.sourceEquipements!, /OpenDataSoft/);
  assert.deepEqual(m.manques, []);
  assert.equal(recapitulatifBrochure(m), null);
  const d = brochureDepuisProjet(complet(), EDITE, COMPLEMENTS);
  assert.deepEqual(d.sections.map((s) => s.titre), ['Le programme', 'Situation', 'Typologies et prix', 'Prestations', 'Visuels', 'Contact', 'Mentions légales']);
  for (const t of [...textesDuDocument(d), ...textesModele(m)]) assert.doesNotMatch(t, /non renseign|emplacement prévu/i, t);
});

test('version publique minimale : rubriques vides MASQUÉES ; manques listés pour l’interface seulement', () => {
  const m = modeleBrochure(minimal(), EDITE);
  const d = brochureDepuisProjet(minimal(), EDITE);
  assert.deepEqual(d.sections.map((s) => s.titre), ['Le programme', 'Situation', 'Mentions légales']);
  assert.equal(m.couverture, null);
  assert.deepEqual([m.galerie.length, m.typologies.length, m.prestations.length, m.contact.length, m.equipements.length], [0, 0, 0, 0, 0]);
  assert.equal(m.prixMoyen, null);
  assert.equal(m.nom, 'Logements neufs à Villefictive');
  assert.equal(m.accroche, 'Environ 10 logements neufs à Villefictive.');
  assert.deepEqual(m.manques.map((x) => x.cle).sort(), ['adresse', 'contact', 'equipements', 'livraison', 'nom', 'prestations', 'prix', 'quartier', 'typologies', 'visuels']);
  const recap = recapitulatifBrochure(m)!;
  assert.match(recap, /Pour une brochure complète, il manque l’adresse du programme|il manque .*l’adresse du programme/);
  for (const mot of ['typologies', 'prix de vente', 'rendu du projet', 'coordonnées du commercialisateur', 'livraison', 'prestations', 'Compléter la brochure']) assert.ok(recap.includes(mot), mot);
  const publics = [...textesDuDocument(d).filter((t) => !d.manques.includes(t)), ...textesModele(m)];
  for (const t of publics) {
    assert.doesNotMatch(t, /non renseign|emplacement prévu|il manque/i, t);
  }
  assert.ok(!publics.some((t) => t.includes(recap)));
});

test('aucun chiffre financier interne, aucun superlatif de la liste noire dans ce que Mimmoza écrit', () => {
  for (const [m, d] of [[modeleBrochure(complet(), EDITE, COMPLEMENTS), brochureDepuisProjet(complet(), EDITE, COMPLEMENTS)], [modeleBrochure(minimal(), EDITE), brochureDepuisProjet(minimal(), EDITE)]] as const) {
    const publics = [...textesModele(m), ...textesDuDocument(d).filter((t) => !d.manques.includes(t))].filter((t) => !MENTIONS_BROCHURE.map(typoFr).includes(t));
    for (const t of publics) {
      assert.doesNotMatch(t, INTERNE_FINANCIER, t);
      assert.equal(superlatifDans(t), null, t);
    }
    assert.deepEqual(m.alertes, []);
  }
  assert.ok(SUPERLATIFS_INTERDITS.includes('exceptionnel') && SUPERLATIFS_INTERDITS.includes('idéal'));
  // Un superlatif SAISI par l'utilisateur est signalé dans l'interface (jamais réécrit en silence).
  const m = modeleBrochure(minimal(), EDITE, { nomProgramme: 'Résidence exceptionnelle', quartier: 'Emplacement idéal' });
  assert.equal(m.alertes.length, 2);
  assert.match(recapitulatifBrochure(m)!, /« exceptionnelle » : superlatif invérifiable/);
});

test('visuels : couverture = rendu du projet seulement ; images d’inspiration marquées ; aucune image inventée', () => {
  const insp = modeleBrochure(donneesProjetDepuisConversation([urbanisme, bilan(ENTREE), visuels(['inspiration_ia'])]), EDITE);
  assert.equal(insp.couverture, null);
  assert.equal(insp.galerie.length, 1);
  assert.equal(insp.galerie[0].mention, 'Image d’inspiration — non contractuelle');
  assert.ok(insp.manques.some((x) => x.cle === 'visuels'));
  const seul = modeleBrochure(donneesProjetDepuisConversation([urbanisme, visuels(['rendu_fidele'])]), EDITE);
  assert.equal(seul.couverture?.id, 'v1');
  assert.deepEqual(seul.galerie.map((v) => v.id), ['v1']);
});

test('équipements : BPE autour de la parcelle repris ; recherche au centre de la commune ou erreur ignorée', () => {
  assert.equal(equipementsDepuisSortie(sortieBpe('parcelle'))?.plusProches.length, 3);
  assert.equal(equipementsDepuisSortie(sortieBpe('centre_commune')), null);
  assert.equal(equipementsDepuisSortie({ status: 'error', message: 'indisponible' }), null);
  assert.equal(donneesProjetDepuisConversation([urbanisme, bpe('centre_commune')]).equipements, null);
});

test('saisie des typologies : seuls les éléments écrits sont repris', () => {
  assert.deepEqual(typologiesDepuisTexte('T2 : 6 logements, 42 à 46 m², à partir de 189 000 €\nf3 65 m2\nStudio\nligne sans typologie'), [
    { code: 'T2', nombre: 6, surfaceMinM2: 42, surfaceMaxM2: 46, prixAPartirDeEur: 189000 },
    { code: 'T3', nombre: null, surfaceMinM2: 65, surfaceMaxM2: null, prixAPartirDeEur: null },
    { code: 'Studio', nombre: null, surfaceMinM2: null, surfaceMaxM2: null, prixAPartirDeEur: null },
  ]);
});

test('police du PDF : aucun caractère des textes de la brochure ne disparaît', () => {
  for (const m of [modeleBrochure(complet(), EDITE, COMPLEMENTS), modeleBrochure(minimal(), EDITE)]) {
    for (const t of textesModele(m)) assert.equal(textePdfBrochure(t).length, t.length, t);
  }
});

test('PDF et Word générés (complet avec images, minimal sans image)', async () => {
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const octets = Uint8Array.from(Buffer.from(png, 'base64'));
  const img: ImageResolue = { dataUrl: `data:image/png;base64,${png}`, format: 'PNG', largeur: 1, hauteur: 1, octets };
  const images = new Map([['v1', img], ['v2', img], ['v3', img]]);
  const mc = modeleBrochure(complet(), EDITE, COMPLEMENTS);
  const pdf = construirePdfBrochure(mc, images);
  assert.ok(pdf.getNumberOfPages() >= 4, `${pdf.getNumberOfPages()} pages`);
  assert.equal(String.fromCharCode(...new Uint8Array(pdf.output('arraybuffer')).slice(0, 5)), '%PDF-');
  const mm = modeleBrochure(minimal(), EDITE);
  const pdfMin = construirePdfBrochure(mm);
  assert.ok(pdfMin.getNumberOfPages() >= 2 && pdfMin.getNumberOfPages() <= 3, `${pdfMin.getNumberOfPages()} pages`);
  const zip = await JSZip.loadAsync(await Packer.toBuffer(construireWordBrochure(mc, images)));
  assert.ok(Object.keys(zip.files).some((f) => f.startsWith('word/media/')));
  const xml = await zip.file('word/document.xml')!.async('string');
  for (const t of ['Résidence Les Tilleuls (FICTIF)', 'Les logements', 'MENTIONS LÉGALES', 'Image d’inspiration — non contractuelle']) assert.ok(xml.includes(t), t);
  const zipMin = await JSZip.loadAsync(await Packer.toBuffer(construireWordBrochure(mm)));
  assert.ok(!Object.keys(zipMin.files).some((f) => f.startsWith('word/media/')));
  const xmlMin = await zipMin.file('word/document.xml')!.async('string');
  assert.doesNotMatch(xmlMin, /non renseign|Emplacement prévu|Les logements|Galerie/);
});

test('interface : récapitulatif et « Compléter la brochure » dans DocumentsProjet ; brochure rendue par brochurePdf / brochureWord', () => {
  const comp = readFileSync(new URL('../../components/DocumentsProjet.tsx', import.meta.url), 'utf8');
  for (const a of ['Compléter la brochure', 'recapitulatifBrochure', 'typologiesDepuisTexte', 'localStorage']) assert.ok(comp.includes(a), a);
  const exp = readFileSync(new URL('./exporterDossierProjet.ts', import.meta.url), 'utf8');
  for (const a of ["import('./brochurePdf')", "import('./brochureWord')", 'modeleBrochure(donnees, edite, complements)']) assert.ok(exp.includes(a), a);
});
