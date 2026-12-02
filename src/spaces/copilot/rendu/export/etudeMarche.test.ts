// src/spaces/copilot/rendu/export/etudeMarche.test.ts
// MARCHE-1 — côté FRONT : adaptateur de la sortie get_dvf_comparables, document d'étude (modèle pur), PDF et Word
// générés sans navigateur, carte des ventes (rendu serveur). Données FICTIVES (moteur + jeux _shared/marche/__fixtures__).
// npm test (node --import ./scripts/crochets-tests.mjs --test)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import JSZip from 'jszip';
import { Packer } from 'docx';
import { construireEtudeMarche } from '../../../../../supabase/functions/_shared/marche/etudeMarche.ts';
import { blocDepuisEtude } from '../../../../../supabase/functions/_shared/marche/blocEtudeMarche.ts';
import { validerBloc, type BlocEtudeMarche } from '../../../../../supabase/functions/_shared/conversation/blocs.ts';
import {
  GRANDE_VILLE_FICTIVE, grandeVilleFictive, SOURCE_FICTIVE, VILLAGE_FICTIF, villageFictif, VILLE_MOYENNE_FICTIVE, villeMoyenneFictive,
} from '../../../../../supabase/functions/_shared/marche/__fixtures__/dvf-fictif.ts';
import { documentDepuisBloc, projeter } from './etudeMarcheDocument.ts';
import { construirePdfEtudeMarche } from './etudeMarchePdf.ts';
import { construireWordEtudeMarche } from './etudeMarcheWord.ts';
import { etudeMarcheDepuisDvf } from '../adaptateurs/marche.ts';
import { CarteVentes } from '../composants/CarteVentes.tsx';

type C = { insee: string; nom: string; lat: number; lon: number };
const SOURCE = { ...SOURCE_FICTIVE, licence: 'Licence Ouverte 2.0 (libellé d’essai)' };
const etude = (lignes: Parameters<typeof construireEtudeMarche>[0], c: C) => construireEtudeMarche(lignes, {
  centre: { lat: c.lat, lon: c.lon }, centreOrigine: 'point', rayonM: 1000, mois: 24, aujourdhui: '2026-12-02', moisDisponibles: 72,
  commune: { insee: c.insee, nom: c.nom }, source: SOURCE,
});
const bloc = (lignes: Parameters<typeof construireEtudeMarche>[0], c: C): BlocEtudeMarche => {
  const b = blocDepuisEtude(JSON.parse(JSON.stringify(etude(lignes, c))), { ref: `dvf-comparables-v1:${c.insee}` });
  assert.ok(b);
  assert.equal(validerBloc(b).erreur, null);
  return b!;
};

test('adaptateur : sortie get_dvf_comparables avec `etude` → bloc enrichi ; sans `etude` → ancien bloc inchangé', () => {
  const e = JSON.parse(JSON.stringify(etude(grandeVilleFictive(), GRANDE_VILLE_FICTIVE)));
  const b = etudeMarcheDepuisDvf({ id: 'tc-1', name: 'get_dvf_comparables', status: 'success', output: { status: 'ok', source: 'dvf-comparables-v1', data: { empty: false, etude: e } } }, 'Grande-Ville-FICTIF');
  assert.ok(b && b.segments && b.carte && b.typologies);
  assert.equal(b!.prixM2?.chiffre.ref, 'dvf-comparables-v1:tc-1#parType.ancien.Appartement.mediane'); // MARCHE-2 : type de référence
  const ancien = etudeMarcheDepuisDvf({ id: 'tc-2', name: 'get_dvf_comparables', status: 'success', output: { status: 'ok', source: 'dvf-comparables-v1', data: { empty: false, stats: { transactions_count: 12, price_median_eur_m2: 4000 }, comparables: [] } } });
  assert.equal(ancien?.segments, undefined);
  assert.equal(ancien?.prixM2?.chiffre.valeur, 4000);
});

test('document : chaque indicateur porte sa source ET sa date ; neuf absent écrit « non estimé »', () => {
  const d = documentDepuisBloc(bloc(villeMoyenneFictive(), VILLE_MOYENNE_FICTIVE), '2026-12-02');
  assert.equal(d.titre, 'Étude de marché — Ville-Moyenne-FICTIF');
  assert.match(d.sousTitre, /^Édition du 02\/12\/2026 · Données DVF jusqu’au \d{2}\/\d{2}\/\d{4}$/);
  for (const i of d.indicateurs) assert.match(i.source, /données jusqu’au \d{2}\/\d{2}\/\d{4}/, i.libelle);
  const neuf = d.indicateurs.find((i) => i.libelle === 'Prix médian au m² — neuf (VEFA)');
  assert.equal(neuf?.valeur, 'absent des données — non estimé');
  assert.ok(d.manques.some((m) => /ne l’estime pas/.test(m)));
  assert.ok(d.avertissements.some((a) => /périmètre élargi/.test(a)));
  assert.ok(d.sources[0].includes('licence Licence Ouverte 2.0'));
  assert.ok(d.methode.some((m) => /n’est pas estimé/.test(m)));
  assert.equal(d.nomFichier, 'etude-marche-Ville-Moyenne-FICTIF-2026-12-02');
});

test('document : mêmes chiffres que le bloc (aucun recalcul)', () => {
  const b = bloc(grandeVilleFictive(), GRANDE_VILLE_FICTIVE);
  const d = documentDepuisBloc(b, '2026-12-02');
  const med = d.indicateurs.find((i) => i.libelle.startsWith('Prix médian au m² — ancien'))!;
  assert.equal(med.valeur, `${String(b.prixM2!.chiffre.valeur).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} €/m²`);
  assert.equal(d.typologies?.lignes.length, b.typologies?.length);
  assert.equal(d.comparables?.lignes.length, b.comparables?.length);
  assert.equal(d.carte?.points.length, b.carte?.points.length);
  // Projection : un point 1 km au nord du centre est à y ≈ 1000 m.
  const p = projeter({ lat: 45, lon: 4 }, { lat: 45 + 1000 / 111_195, lon: 4 });
  assert.ok(Math.abs(p.y - 1000) < 2 && Math.abs(p.x) < 0.01);
});

test('PDF : généré sans navigateur, plusieurs pages', () => {
  const doc = construirePdfEtudeMarche(documentDepuisBloc(bloc(grandeVilleFictive(), GRANDE_VILLE_FICTIVE), '2026-12-02'));
  assert.ok(doc.getNumberOfPages() >= 2);
  const octets = new Uint8Array(doc.output('arraybuffer'));
  assert.equal(String.fromCharCode(...octets.slice(0, 5)), '%PDF-');
  // Village : un seul segment exploitable, pas de quartiles, pas d'évolution — le PDF se construit quand même.
  assert.ok(construirePdfEtudeMarche(documentDepuisBloc(bloc(villageFictif(), VILLAGE_FICTIF), '2026-12-02')).getNumberOfPages() >= 1);
});

test('Word : sections, absence du neuf, sources et méthode', async () => {
  const zip = await JSZip.loadAsync(await Packer.toBuffer(construireWordEtudeMarche(documentDepuisBloc(bloc(villeMoyenneFictive(), VILLE_MOYENNE_FICTIVE), '2026-12-02'))));
  const xml = await zip.file('word/document.xml')!.async('string');
  for (const attendu of ['Étude de marché — Ville-Moyenne-FICTIF', 'Indicateurs clés', 'Neuf et ancien', 'Répartition des typologies', 'Carte des ventes',
    'Ventes comparables', 'Données manquantes', 'absent des données — non estimé', 'Licence Ouverte 2.0', 'Méthode']) {
    assert.ok(xml.includes(attendu.replace(/’/g, '’')), attendu);
  }
});

test('carte des ventes (rendu serveur) : un point par vente géolocalisée, rayon, légende accessible', () => {
  const b = bloc(grandeVilleFictive(), GRANDE_VILLE_FICTIVE);
  const html = renderToStaticMarkup(createElement(CarteVentes, { carte: b.carte! }));
  assert.equal((html.match(/<circle /g) ?? []).length, b.carte!.points.length + 1, 'points + cercle du rayon');
  assert.match(html, /aria-label="Carte de \d+ ventes \(\d+ dans l’ancien, \d+ dans le neuf\), rayon de 1000 m"/);
  assert.match(html, /Neuf \(VEFA\) — [\d\s\u202f]+ €\/m²/);
});

test('composant : neuf absent « Absent — non estimé », volets, export PDF / Word (source)', () => {
  const src = readFileSync(new URL('../composants/EtudeMarche.tsx', import.meta.url), 'utf8');
  for (const attendu of ['Absent — non estimé', 'Télécharger l’étude (PDF)', 'Télécharger l’étude (Word)', "import('../export/exporterEtudeMarche')",
    'Données manquantes', 'mzr-avertissements', 'CarteVentes', 'Prix moyen — ancien']) assert.ok(src.includes(attendu), attendu);
});
