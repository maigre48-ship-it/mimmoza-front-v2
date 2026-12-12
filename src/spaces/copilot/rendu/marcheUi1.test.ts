// src/spaces/copilot/rendu/marcheUi1.test.ts
// MARCHE-UI-1 — carte « étude de marché » du chat et exports (PDF, Word) : type comparé au projet, périmètre réellement
// utilisé, bandeau d'élargissement / de substitution de type, « insuffisant » sans aucun chiffre. Sans `selectionType`
// dans le bloc : rendu et document sans aucune trace de la sélection. Données : jeu FICTIF de la grande ville et extrait
// RÉEL d'Ascain, par le vrai moteur.
// node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/marcheUi1.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import JSZip from 'jszip';
import { Packer } from 'docx';
import { construireEtudeMarche, type ParametresEtude, type TypeProjet } from '../../../../supabase/functions/_shared/marche/etudeMarche.ts';
import { blocDepuisEtude, etudePourChat } from '../../../../supabase/functions/_shared/marche/blocEtudeMarche.ts';
import { selectionParTypeProjet } from '../../../../supabase/functions/_shared/marche/typeProjetDvf.ts';
import { avecSelectionType } from '../../../../supabase/functions/_shared/marche/selectionTypeBloc.ts';
import { validerBloc, type BlocEtudeMarche } from '../../../../supabase/functions/_shared/conversation/blocs.ts';
import { GRANDE_VILLE_FICTIVE, grandeVilleFictive, SOURCE_FICTIVE } from '../../../../supabase/functions/_shared/marche/__fixtures__/dvf-fictif.ts';
import { ASCAIN, extraitReel, SOURCE_REELLE } from '../../../../supabase/functions/_shared/marche/__fixtures__/dvf-reel.ts';
import { documentDepuisBloc } from './export/etudeMarcheDocument.ts';
import { construirePdfEtudeMarche } from './export/etudeMarchePdf.ts';
import { construireWordEtudeMarche } from './export/etudeMarcheWord.ts';

import * as nodeModule from 'node:module';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Le composant (et communs.tsx) importent l'alias Vite « @shared », que le chargeur de tests ne résout pas : il est
// résolu ICI, pour ce fichier seulement (module.registerHooks, Node ≥ 22.15). Sans cette API, les contrôles du rendu
// sont SAUTÉS (dits comme tels) ; la logique d'affichage reste couverte par selectionTypeBloc.test.ts.
type Crochets = { registerHooks?: (h: { resolve: (s: string, c: unknown, suivant: (s: string, c: unknown) => unknown) => unknown }) => void };
const { registerHooks } = nodeModule as unknown as Crochets;
const AVEC_RENDU = typeof registerHooks === 'function';
if (AVEC_RENDU) {
  registerHooks!({ resolve: (s, c, suivant) => {
    if (!s.startsWith('@shared/')) return suivant(s, c);
    const base = new URL(`../../../../supabase/functions/_shared/${s.slice('@shared/'.length)}`, import.meta.url);
    const url = ['', '.ts', '.tsx'].map((ext) => new URL(base.href + ext)).find((u) => existsSync(fileURLToPath(u)) && /\.tsx?$/.test(u.pathname));
    return suivant(url ? url.href : s, c);
  } });
}
type Composant = (p: { bloc: BlocEtudeMarche }) => ReturnType<typeof createElement>;
const EtudeMarche: Composant | null = AVEC_RENDU ? ((await import('./composants/EtudeMarche.tsx')) as { EtudeMarche: Composant }).EtudeMarche : null;
const SAUT = AVEC_RENDU ? {} : { skip: 'module.registerHooks absent (Node < 22.15) : rendu du composant non contrôlé ici' };

const REF = 'dvf-comparables-v1:essai';
const gv = (rayonM: number, typeProjet: TypeProjet | null) => JSON.parse(JSON.stringify(construireEtudeMarche(grandeVilleFictive(), {
  centre: { lat: GRANDE_VILLE_FICTIVE.lat, lon: GRANDE_VILLE_FICTIVE.lon }, centreOrigine: 'point', rayonM, mois: 24, aujourdhui: '2026-12-02',
  moisDisponibles: 72, commune: { insee: GRANDE_VILLE_FICTIVE.insee, nom: GRANDE_VILLE_FICTIVE.nom }, source: SOURCE_FICTIVE, typeProjet,
} as ParametresEtude)));
const ascain = (typeProjet: TypeProjet) => JSON.parse(JSON.stringify(construireEtudeMarche(extraitReel('ascain-64065-extrait.csv'), {
  centre: { lat: ASCAIN.lat, lon: ASCAIN.lon }, centreOrigine: 'point', rayonM: 1000, mois: 24, aujourdhui: '2026-12-02',
  moisDisponibles: 60, commune: { insee: ASCAIN.insee, nom: ASCAIN.nom }, source: SOURCE_REELLE, typeProjet,
})));
/** Bloc reçu par le site : fabriqué comme dans copilot-chat, puis passé par le contrat (comme rendu/extraction.ts). */
const carte = (e: unknown, typeProjet: 'collectif' | 'individuel' | null): BlocEtudeMarche => {
  const compacte = etudePourChat(e);
  const nu = blocDepuisEtude(compacte, { ref: REF })!;
  const b = typeProjet ? avecSelectionType(nu, selectionParTypeProjet(compacte, typeProjet), REF) : nu;
  const r = validerBloc(JSON.parse(JSON.stringify(b)));
  assert.equal(r.erreur, null, JSON.stringify(r.erreur));
  return r.bloc as BlocEtudeMarche;
};
const html = (b: BlocEtudeMarche) => renderToStaticMarkup(createElement(EtudeMarche!, { bloc: b })).replace(/&#x27;/g, '’');
const texteWord = async (b: BlocEtudeMarche) => {
  const zip = await JSZip.loadAsync(await Packer.toBuffer(construireWordEtudeMarche(documentDepuisBloc(b, '2026-12-12'))));
  return (await zip.file('word/document.xml')!.async('string')).replace(/<[^>]+>/g, ' ');
};

test('MARCHE-UI-1 — sans selectionType : carte et document sans aucune trace de la sélection', SAUT, async () => {
  const b = carte(gv(1000, null), null);
  const h = html(b);
  assert.doesNotMatch(h, /mzr-selection-type|Type comparé|Insuffisant/);
  const d = documentDepuisBloc(b, '2026-12-12');
  assert.equal('selection' in d, false);
  assert.deepEqual(d.avertissements, b.avertissements ?? []);
  assert.doesNotMatch(await texteWord(b), /Type comparé/);
});

test('MARCHE-UI-1 — collectif, 500 m : type comparé, périmètre élargi et bandeau « j’ai élargi à … » sur la carte et dans les exports', SAUT, async () => {
  const e = gv(500, 'collectif');
  const sel = selectionParTypeProjet(etudePourChat(e), 'collectif');
  const b = carte(e, 'collectif');
  const h = html(b);
  assert.match(h, /Type comparé : appartements \(projet collectif\)/);
  assert.ok(h.includes(`Neuf (VEFA) : appartements neufs — périmètre élargi : ${sel.neuf!.perimetre} (${sel.neuf!.transactions} ventes`));
  assert.match(h, /<ul class="mzr-selection-type__bandeau"[^>]*>.*Pas assez de ventes d’appartements neufs.*j’ai élargi à /);
  const d = documentDepuisBloc(b, '2026-12-12');
  assert.equal(d.selection![0], 'Type comparé : appartements (projet collectif)');
  assert.ok(d.selection![1].startsWith('Neuf (VEFA) : appartements neufs — périmètre élargi : '));
  assert.ok(d.avertissements.includes(sel.neuf!.elargissement!));
  const w = await texteWord(b);
  assert.match(w, /Type comparé : appartements \(projet collectif\)/);
  assert.ok(w.includes(sel.neuf!.elargissement!));
  assert.ok(construirePdfEtudeMarche(d).output('arraybuffer').byteLength > 1000);
});

test('MARCHE-UI-1 — individuel sans maison neuve : « ce n’est pas le type du projet » affiché', SAUT, () => {
  const h = html(carte(gv(1000, 'individuel'), 'individuel'));
  assert.match(h, /Type comparé : maisons \(projet individuel\)/);
  assert.match(h, /Neuf \(VEFA\) : appartements neufs \(à défaut de maisons neuves\)[^<]* — ce n’est pas le type du projet<\/li>/);
  assert.match(h, /mzr-selection-type__bandeau[^]*Ce n’est pas le type du projet/);
});

test('MARCHE-UI-1 — Ascain RÉEL, collectif : neuf « insuffisant », sans aucun chiffre sur sa ligne (carte, PDF / Word)', SAUT, async () => {
  const b = carte(ascain('collectif'), 'collectif');
  const h = html(b);
  const ligne = /<li class="mzr-selection-type__insuffisant">([^<]*)<\/li>/.exec(h);
  assert.ok(ligne, 'ligne « insuffisant » présente');
  assert.equal(ligne![1], 'Neuf (VEFA) : appartements neufs — insuffisant : aucun prix retenu, rien n’est estimé');
  assert.doesNotMatch(ligne![1], /\d/);
  assert.doesNotMatch(h, /médiane indicative/);
  const d = documentDepuisBloc(b, '2026-12-12');
  assert.equal(d.selection![1], 'Neuf (VEFA) : appartements neufs — insuffisant : aucun prix retenu, rien n’est estimé');
  assert.doesNotMatch((await texteWord(b)), /médiane indicative/);
});

test('MARCHE-UI-1 — « insuffisant » alors que le bloc porte une médiane (5 à 9 ventes) : le prix n’est écrit ni sur la carte ni dans le document', SAUT, () => {
  const nu = carte(gv(1000, 'collectif'), null);
  const neufAppt = nu.segments!.find((s) => s.segment === 'neuf' && s.typeBien === 'Appartement')!;
  assert.ok(neufAppt.mediane, 'pré-condition : le bloc reçu porte une médiane du neuf');
  const b = avecSelectionType(nu, { typeProjet: 'collectif', statut: 'ok', substitutions: [],
    neuf: { typeDemande: 'Appartement', typeRetenu: 'Appartement', source: 'insuffisant', perimetre: nu.perimetre, transactions: 7, mediane: neufAppt.mediane!.valeur, elargissement: 'x' },
    ancien: { typeDemande: 'Appartement', typeRetenu: 'Appartement', source: 'type_projet', perimetre: nu.perimetre, transactions: 40, mediane: 4000, elargissement: null } }, REF);
  const prix = Math.round(neufAppt.mediane!.valeur).toLocaleString('fr-FR');
  assert.ok(html(nu).includes(`${prix}`), 'pré-condition : sans sélection, la médiane du neuf est affichée');
  const h = html(b);
  assert.match(h, /Prix médian — neuf \(VEFA\), appartements<\/dt><dd[^>]*><span class="mzr-absent">Insuffisant — non estimé<\/span>/);
  const d = documentDepuisBloc(b, '2026-12-12');
  const ind = d.indicateurs.find((i) => i.libelle.startsWith('Prix médian au m² — neuf (VEFA)'))!;
  assert.equal(ind.valeur, 'insuffisant — non publié, non estimé');
  const ligneNeuf = d.segments.lignes.find((l) => l[0] === 'Neuf (VEFA) — appartements')!;
  assert.deepEqual(ligneNeuf.slice(2), ['—', '—', '—', 'insuffisant']);
});
