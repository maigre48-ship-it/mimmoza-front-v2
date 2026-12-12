// src/spaces/copilot/rendu/marcheUi2.test.ts
// MARCHE-UI-2 — la carte « étude de marché » et ses exports n'écrivent jamais deux versions d'un même prix : le prix
// affiché d'un segment est celui que la sélection retient (périmètre élargi → marqué « périmètre élargi : … » ; autre
// type → le libellé dit le type réellement mesuré et « ce n'est pas le type du projet »). Indicateurs, tableau « Neuf et
// ancien », synthèse, données manquantes, PDF / Word. Données : jeu FICTIF de la grande ville, par le vrai moteur.
// node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/marcheUi2.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import JSZip from 'jszip';
import { Packer } from 'docx';
import { construireEtudeMarche, type ParametresEtude, type TypeProjet } from '../../../../supabase/functions/_shared/marche/etudeMarche.ts';
import { blocDepuisEtude, etudePourChat } from '../../../../supabase/functions/_shared/marche/blocEtudeMarche.ts';
import { selectionParTypeProjet } from '../../../../supabase/functions/_shared/marche/typeProjetDvf.ts';
import { avecSelectionType, prixRetenus } from '../../../../supabase/functions/_shared/marche/selectionTypeBloc.ts';
import { validerBloc, type BlocEtudeMarche } from '../../../../supabase/functions/_shared/conversation/blocs.ts';
import { GRANDE_VILLE_FICTIVE, grandeVilleFictive, SOURCE_FICTIVE } from '../../../../supabase/functions/_shared/marche/__fixtures__/dvf-fictif.ts';
import { documentDepuisBloc } from './export/etudeMarcheDocument.ts';
import { construirePdfEtudeMarche } from './export/etudeMarchePdf.ts';
import { construireWordEtudeMarche } from './export/etudeMarcheWord.ts';

import * as nodeModule from 'node:module';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Alias Vite « @shared » résolu ici (module.registerHooks, Node ≥ 22.15), comme dans marcheUi1.test.ts ; sans cette
// API les contrôles du rendu sont SAUTÉS (dits comme tels) et selectionTypeBloc-ui2.test.ts couvre la logique.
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
type Composant = (p: { bloc: BlocEtudeMarche; voletInitial?: 'segments' }) => ReturnType<typeof createElement>;
const EtudeMarche: Composant | null = AVEC_RENDU ? ((await import('./composants/EtudeMarche.tsx')) as { EtudeMarche: Composant }).EtudeMarche : null;
const SAUT = AVEC_RENDU ? {} : { skip: 'module.registerHooks absent (Node < 22.15) : rendu du composant non contrôlé ici' };

const REF = 'dvf-comparables-v1:essai';
const gv = (rayonM: number, mois: number, typeProjet: TypeProjet | null) => JSON.parse(JSON.stringify(construireEtudeMarche(grandeVilleFictive(), {
  centre: { lat: GRANDE_VILLE_FICTIVE.lat, lon: GRANDE_VILLE_FICTIVE.lon }, centreOrigine: 'point', rayonM, mois, aujourdhui: '2026-12-02',
  moisDisponibles: 72, commune: { insee: GRANDE_VILLE_FICTIVE.insee, nom: GRANDE_VILLE_FICTIVE.nom }, source: SOURCE_FICTIVE, typeProjet,
} as ParametresEtude)));
/** Bloc reçu par le site (fabrication de copilot-chat puis contrat) et sélection MARCHE-TYPE-1 dont il vient. */
const carte = (e: unknown, typeProjet: 'collectif' | 'individuel') => {
  const compacte = etudePourChat(e);
  const sel = selectionParTypeProjet(compacte, typeProjet);
  const r = validerBloc(JSON.parse(JSON.stringify(avecSelectionType(blocDepuisEtude(compacte, { ref: REF })!, sel, REF))));
  assert.equal(r.erreur, null, JSON.stringify(r.erreur));
  return { b: r.bloc as BlocEtudeMarche, sel };
};
const propre = (h: string) => h.replace(/&#x27;/g, '’').replace(/&amp;/g, '&');
const html = (b: BlocEtudeMarche, tableau = false) => propre(renderToStaticMarkup(createElement(EtudeMarche!, tableau ? { bloc: b, voletInitial: 'segments' } : { bloc: b })));
/** Les indicateurs seuls (<dl class="mzr-kpis">) : « libellé = valeur ». */
const kpis = (h: string) => [...h.matchAll(/<div class="mzr-kpi"[^>]*><dt>(.*?)<\/dt><dd[^>]*>(.*?)<\/dd><\/div>/g)].map((m) => `${m[1]} = ${m[2].replace(/<[^>]+>/g, '')}`);
const lignesTableau = (h: string) => [...(/<tbody>(.*?)<\/tbody>/.exec(h)?.[1] ?? '').matchAll(/<tr[^>]*>(.*?)<\/tr>/g)].map((m) => m[1].replace(/<\/td>/g, ' | ').replace(/<[^>]+>/g, ''));
const eur = (n: number) => `${Math.round(n).toLocaleString('fr-FR')} €/m²`;
const sansEspaces = (s: string) => s.replace(/[   ]/g, '');
const texteWord = async (b: BlocEtudeMarche) => {
  const zip = await JSZip.loadAsync(await Packer.toBuffer(construireWordEtudeMarche(documentDepuisBloc(b, '2026-12-12'))));
  return (await zip.file('word/document.xml')!.async('string')).replace(/<[^>]+>/g, ' ').replace(/&apos;/g, '’');
};

test('MARCHE-UI-2 — collectif, 500 m, neuf sur périmètre élargi : la médiane élargie, marquée, partout (indicateur, tableau, synthèse, exports) — jamais « absent » à côté', SAUT, async () => {
  const { b, sel } = carte(gv(500, 24, 'collectif'), 'collectif');
  assert.equal(sel.neuf!.source, 'type_projet_perimetre_elargi', 'pré-condition : neuf retenu sur un périmètre élargi');
  const n = sel.neuf!.transactions, med = sel.neuf!.mediane!, perim = sel.neuf!.perimetre!;
  const libelle = `Prix médian — neuf (VEFA), appartements — périmètre élargi : ${perim} (${n} ventes)`;
  const h = html(b, true);
  const k = kpis(h);
  const neufs = k.filter((x) => x.startsWith('Prix médian — neuf (VEFA)'));
  assert.equal(neufs.length, 1, 'un seul indicateur du neuf');
  assert.ok(neufs[0].startsWith(`${libelle} = `), neufs[0]);
  assert.equal(sansEspaces(neufs[0].split(' = ')[1]), sansEspaces(eur(med)));
  assert.doesNotMatch(k.join('\n'), /Absent|Insuffisant|non estimé/);
  // Tableau : la ligne du périmètre de l'étude reste (4 ventes, sans médiane) et la ligne retenue la suit, marquée.
  const t = lignesTableau(h);
  const i = t.findIndex((l) => l.startsWith('Neuf (VEFA) — appartements | '));
  assert.ok(i >= 0 && t[i + 1].startsWith(`Neuf (VEFA) — appartements — périmètre élargi : ${perim} (prix retenu) | ${n} | `), t.join('\n'));
  assert.equal(sansEspaces(t[i + 1].split(' | ')[2]), sansEspaces(eur(med)));
  // Synthèse : la phrase du moteur (périmètre de l'étude) est suivie du prix retenu, dit élargi.
  const complement = `Prix retenu pour le neuf (VEFA), appartements : médiane ${Math.round(med).toLocaleString('fr-FR').replace(/[  ]/g, ' ')} €/m² sur ${n} ventes — périmètre élargi : ${perim} (les chiffres qui précèdent portent sur ${b.perimetre}).`;
  assert.ok(h.includes(`${b.synthese} ${complement}</p>`), 'synthèse complétée');
  assert.match(h, /<summary>Données manquantes \(\d+\)<\/summary><p class="mzr-secondaire">Ces manques portent sur le périmètre de l’étude/);
  // Phrase d'élargissement de MARCHE-TYPE-1 : toujours telle quelle.
  assert.ok(h.includes(sel.neuf!.elargissement!));

  const d = documentDepuisBloc(b, '2026-12-12');
  const ind = d.indicateurs.filter((x) => x.libelle.includes('neuf (VEFA)'));
  assert.equal(ind.length, 1);
  assert.equal(ind[0].libelle, `Prix médian au m² — neuf (VEFA), appartements — périmètre élargi : ${perim} (${n} ventes)`);
  assert.equal(sansEspaces(ind[0].valeur), sansEspaces(eur(med)));
  assert.doesNotMatch(d.indicateurs.map((x) => x.valeur).join('\n'), /insuffisant|absent|non estimé/);
  const j = d.segments.lignes.findIndex((l) => l[0] === 'Neuf (VEFA) — appartements');
  assert.deepEqual([...d.segments.lignes[j + 1]].map(sansEspaces), [`Neuf (VEFA) — appartements — périmètre élargi : ${perim}`, String(n), eur(med), '—', '—', 'prix retenu (périmètre élargi)'].map(sansEspaces));
  assert.equal(d.synthese, `${b.synthese} ${complement}`);
  assert.match(d.manques[0], /^Ces manques portent sur le périmètre de l’étude .*Pour le neuf \(VEFA\), le prix retenu vient d’un périmètre élargi/);
  assert.deepEqual(d.manques.slice(1), b.manques);
  const w = await texteWord(b);
  assert.ok(w.includes(ind[0].libelle) && w.includes(complement));
  assert.ok(construirePdfEtudeMarche(d).output('arraybuffer').byteLength > 1000);
});

test('MARCHE-UI-2 — individuel sans maison neuve : l’indicateur du neuf dit « appartements neufs — ce n’est pas le type du projet »', SAUT, async () => {
  const { b, sel } = carte(gv(1000, 24, 'individuel'), 'individuel');
  assert.equal(sel.neuf!.source, 'autre_type');
  const n = sel.neuf!.transactions, med = sel.neuf!.mediane!;
  const h = html(b, true);
  const neufs = kpis(h).filter((x) => x.startsWith('Prix médian — neuf (VEFA)'));
  assert.equal(neufs.length, 1);
  assert.ok(neufs[0].startsWith(`Prix médian — neuf (VEFA), appartements neufs — ce n’est pas le type du projet (${n} ventes) = `), neufs[0]);
  assert.equal(sansEspaces(neufs[0].split(' = ')[1]), sansEspaces(eur(med)));
  assert.ok(lignesTableau(h).some((l) => l.startsWith('Neuf (VEFA) — appartements — ce n’est pas le type du projet | ')));
  assert.match(h, /Les chiffres qui précèdent portent sur le type du projet \(maisons\) ; pour le neuf \(VEFA\), à défaut de maisons neuves : appartements neufs, médiane [^<]* — ce n’est pas le type du projet\.<\/p>/);
  const d = documentDepuisBloc(b, '2026-12-12');
  const ind = d.indicateurs.filter((x) => x.libelle.includes('neuf (VEFA)')).map((x) => `${x.libelle} = ${sansEspaces(x.valeur)}`);
  assert.deepEqual(ind, [
    'Prix médian au m² — neuf (VEFA), maisons = absentdesdonnées—nonestimé',
    `Prix médian au m² — neuf (VEFA), appartements neufs — ce n’est pas le type du projet (${n} ventes) = ${sansEspaces(eur(med))}`,
  ]);
  assert.equal(d.segments.lignes.find((l) => l[0] === 'Neuf (VEFA) — appartements')![5], 'ce n’est pas le type du projet');
  // « autre type de bien, non retenu comme référence » ne s'écrit plus à côté d'un autre type RETENU.
  assert.doesNotMatch(d.manques.join('\n'), /non retenu comme référence/);
  assert.match(await texteWord(b), /neuf \(VEFA\), appartements neufs — ce n’est pas le type du projet/);
});

test('MARCHE-UI-2 — neuf « insuffisant » sans aucune maison neuve : la médiane du neuf tous types (des appartements) n’est pas affichée comme prix du neuf', SAUT, () => {
  const { b, sel } = carte(gv(300, 12, 'individuel'), 'individuel');
  assert.equal(sel.neuf!.source, 'insuffisant');
  const total = b.segments!.find((s) => s.segment === 'neuf' && !s.typeBien)!;
  assert.ok(total.mediane && !b.segments!.some((s) => s.segment === 'neuf' && s.typeBien === 'Maison'), 'pré-condition : médiane « tous types » portée par le bloc, aucune ligne maisons neuves');
  const neufs = kpis(html(b)).filter((x) => x.startsWith('Prix médian — neuf (VEFA)'));
  assert.deepEqual(neufs, ['Prix médian — neuf (VEFA), maisons = Insuffisant — non estimé']);
  const d = documentDepuisBloc(b, '2026-12-12');
  assert.deepEqual(d.indicateurs.filter((x) => x.libelle.includes('neuf (VEFA)')).map((x) => `${x.libelle} = ${x.valeur}`), ['Prix médian au m² — neuf (VEFA), maisons = absent des données — non estimé']);
});

test('MARCHE-UI-2 — ancien du type de référence retenu sur un périmètre élargi : prix principal = médiane élargie, marquée ; moyenne, fourchette, évolution et courbe du périmètre de l’étude non affichées', SAUT, () => {
  // Étude sans type imposé (type de référence = appartements), projet collectif : 9 appartements anciens sur le périmètre.
  const { b, sel } = carte(gv(200, 24, null), 'collectif');
  assert.equal(sel.ancien!.source, 'type_projet_perimetre_elargi');
  assert.equal(b.typeReference, 'Appartement');
  assert.ok(b.prixM2 && b.prixM2.chiffre.valeur !== sel.ancien!.mediane, 'pré-condition : le bloc porte une autre médiane (périmètre de l’étude)');
  const n = sel.ancien!.transactions, med = sel.ancien!.mediane!, perim = sel.ancien!.perimetre!;
  const h = html(b, true);
  const k = kpis(h);
  const anciens = k.filter((x) => /^Prix (médian|moyen) — ancien, appartements/.test(x));
  assert.equal(anciens.length, 1, k.join('\n'));
  assert.ok(anciens[0].startsWith(`Prix médian — ancien, appartements — périmètre élargi : ${perim} (${n} ventes) = `));
  assert.equal(sansEspaces(anciens[0].split(' = ')[1]), sansEspaces(eur(med)));
  assert.doesNotMatch(k.join('\n'), /Fourchette|Évolution|Prix moyen — ancien, appartements/);
  assert.doesNotMatch(h, /mzr-courbe/);
  assert.ok(lignesTableau(h).some((l) => l.startsWith(`Ancien — appartements — périmètre élargi : ${perim} (prix retenu) | ${n} | `)));
  const d = documentDepuisBloc(b, '2026-12-12');
  const lib = d.indicateurs.map((x) => x.libelle);
  assert.ok(lib.includes(`Prix médian au m² — ancien, appartements — périmètre élargi : ${perim} (${n} ventes)`));
  assert.ok(!lib.some((l) => /^(Prix moyen au m² — ancien|Fourchette de prix — ancien)/.test(l)) && !lib.includes('Prix médian au m² — ancien, appartements'));
  assert.equal(d.indicateurs.find((x) => x.libelle.startsWith('Évolution des prix'))!.valeur, 'non calculée sur le périmètre élargi');
  assert.equal(d.serie, null);
  assert.match(d.synthese!, /Prix retenu pour l’ancien, appartements : médiane .* — périmètre élargi : /);
});

test('MARCHE-UI-2 — ancien du type du projet élargi alors que l’étude porte sur l’autre type : sa propre ligne, marquée ; le prix principal (autre type) reste', SAUT, () => {
  const { b, sel } = carte(gv(1000, 24, null), 'individuel');
  assert.equal(sel.ancien!.source, 'type_projet_perimetre_elargi');
  assert.equal(b.typeReference, 'Appartement');
  const k = kpis(html(b));
  const maisons = k.filter((x) => /^Prix (médian|moyen) — ancien, maisons/.test(x));
  assert.equal(maisons.length, 1, k.join('\n'));
  assert.ok(maisons[0].startsWith(`Prix médian — ancien, maisons — périmètre élargi : ${sel.ancien!.perimetre} (${sel.ancien!.transactions} ventes) = `));
  assert.ok(k.some((x) => x.startsWith('Prix médian — ancien, appartements (')), 'prix principal inchangé');
  const d = documentDepuisBloc(b, '2026-12-12');
  assert.ok(d.indicateurs.some((x) => x.libelle === `Prix médian au m² — ancien, maisons — périmètre élargi : ${sel.ancien!.perimetre} (${sel.ancien!.transactions} ventes)`));
  assert.ok(d.indicateurs.some((x) => x.libelle === 'Prix médian au m² — ancien, appartements'));
  assert.notEqual(d.serie, null);
});

test('MARCHE-UI-2 — ancien : autre type retenu → son indicateur dit « ce n’est pas le type du projet » (carte et document)', SAUT, () => {
  // Étude du projet individuel ; sélection FABRIQUÉE pour l'ancien (forme de MARCHE-TYPE-1) : appartements anciens retenus.
  const nu = carte(gv(1000, 24, 'individuel'), 'individuel').b;
  const appts = nu.segments!.find((s) => s.segment === 'ancien' && s.typeBien === 'Appartement')!;
  const { selectionType: _s, ...sansSelection } = nu;
  const b = avecSelectionType(sansSelection as BlocEtudeMarche, { typeProjet: 'individuel', statut: 'ok', substitutions: [],
    neuf: { typeDemande: 'Maison', typeRetenu: 'Maison', source: 'insuffisant', perimetre: nu.perimetre },
    ancien: { typeDemande: 'Maison', typeRetenu: 'Appartement', source: 'autre_type', perimetre: nu.perimetre, transactions: appts.transactions, mediane: appts.mediane!.valeur, elargissement: 'x' } }, REF);
  assert.equal(validerBloc(JSON.parse(JSON.stringify(b))).erreur, null);
  const k = kpis(html(b));
  assert.ok(k.some((x) => x.startsWith(`Prix médian — ancien, appartements anciens — ce n’est pas le type du projet (${appts.transactions} ventes) = `)), k.join('\n'));
  assert.ok(!k.some((x) => x.startsWith('Prix médian — ancien, appartements = ')));
  const d = documentDepuisBloc(b, '2026-12-12');
  assert.ok(d.indicateurs.some((x) => x.libelle === `Prix médian au m² — ancien, appartements anciens — ce n’est pas le type du projet (${appts.transactions} ventes)`));
});

test('MARCHE-UI-2 — sans selectionType, ou sélection sur le type du projet et le périmètre de l’étude : aucun prix retenu ailleurs, rien ne change', SAUT, () => {
  const compacte = etudePourChat(gv(1000, 24, null));
  const nu = blocDepuisEtude(compacte, { ref: REF })!;
  assert.equal(prixRetenus(nu), null);
  assert.equal(prixRetenus(carte(gv(1000, 24, 'collectif'), 'collectif').b), null);
  assert.equal(html(nu, false), propre(renderToStaticMarkup(createElement(EtudeMarche!, { bloc: nu, voletInitial: undefined }))));
  assert.doesNotMatch(html(nu, true), /prix retenu|périmètre élargi : |ce n’est pas le type du projet/);
});
