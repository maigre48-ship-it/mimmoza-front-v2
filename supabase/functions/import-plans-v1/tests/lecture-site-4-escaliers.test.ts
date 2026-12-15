// supabase/functions/import-plans-v1/tests/lecture-site-4-escaliers.test.ts
// LECTURE-SITE-4 — compléments FACULTATIFS du format mimmoza.plan-reconnu.escalier/1 (demandes A–D de la conversation
// « Visite virtuelle »), appliqués par `completerEscaliers` (_shared/plansNavigateur/escaliersComplements.ts) au
// PlanReconnu lu par le paquet importPlans DU SITE, puis contrôlés par `erreursPlanReconnu`.
//
// FIXTURES (fixtures/corpus-studio/) : fichiers du CORPUS DE LECTURE du Studio (mimmozia-studio b94263c2,
// scripts/corpusPlans/corpus.ts → genererCas), recopiés tels que générés — PAS des plans d'architecte réels : modèles
// du Studio dessinés par son moteur de plans. Vérité de terrain : `maquette.escaliers` du générateur (rappelée ci-dessous).
//   · C07-immeuble-r2-pdf-plans-50-A1 (PDF 1/50, 69 164 o) : demi-tournant au RDC et au R+1 ; vérité : la volée qui
//     descend en y (départ x −2,05 du modèle) monte EN PREMIER, palier côté y bas ; chaque volée part de son niveau.
//   · C11-maison-r1-projet-dxf-plans (2 DXF) : une volée droite au RDC, qui part du RDC.
// Cas SYNTHÉTIQUES (aucune fixture du dépôt n'en contient) : DXF minimaux écrits ici, nommés « SYNTHÉTIQUE » :
// hélice (C), deux volées parallèles décalées (D, droite-a-palier), quart tournant (B), volées en ligne (D, murs).
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- lecture libre des sorties dans les assertions */
// deno-lint-ignore-file no-explicit-any
import * as na from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import * as paquet from '../../_shared/importPlans/importPlans.mjs';
import { erreursPlanReconnu } from '../../_shared/plansNavigateur/contrat.ts';
import { completerEscaliers, estCalqueEscalier } from '../../_shared/plansNavigateur/escaliersComplements.ts';
import { validerCartePlan } from '../../../../src/spaces/copilot/rendu/cartePlan.ts';

const g = globalThis as any;
// pdf.js 6.2 (version du site) crée un DOMMatrix au chargement (rendu canvas, inutilisé par la lecture vectorielle).
if (typeof g.DOMMatrix === 'undefined') g.DOMMatrix = class { a = 1; b = 0; c = 0; d = 1; e = 0; f = 0; };
const pdfjs: any = await import('../../../../node_modules/pdfjs-dist/legacy/build/pdf.mjs');
const P = paquet as any;
const FIX = new URL('./fixtures/corpus-studio/', import.meta.url);

async function lireCorpus(cas: string): Promise<{ plan: any; dxf: { niveauId: string; texte: string }[] }> {
  const dossier = new URL(`${cas}/`, FIX);
  const fichiers = readdirSync(dossier).sort().map((nom) => ({ nom, octets: new Uint8Array(readFileSync(new URL(nom, dossier))) }));
  const plan = JSON.parse(JSON.stringify(await P.analyserPlan(fichiers, { adresse: null, pdfjs, lectureRaster: false })));
  // Fichiers DXF dans l'ordre donné au paquet : vue « p1 », « p2 »… (identifiants des niveaux du PlanReconnu).
  const dxf = fichiers.filter((f) => f.nom.endsWith('.dxf')).map((f, i) => ({ niveauId: `p${i + 1}`, texte: new TextDecoder().decode(f.octets) }));
  return { plan, dxf };
}
/** Plan JSON libre dans les assertions. */
const completer = (plan: any, o?: Parameters<typeof completerEscaliers>[1]): { plan: any; notes: string[] } => completerEscaliers(plan, o);
const escaliers = (plan: any): any[] => plan.niveaux.flatMap((n: any) => n.escaliers ?? []);

/* ───────────── DXF SYNTHÉTIQUES ───────────── */
type Dessin = { ligne(c: string, x0: number, y0: number, x1: number, y1: number): void; poly(c: string, p: [number, number][], f?: boolean): void; cercle(c: string, x: number, y: number, r: number): void };
function dxfSynthetique(dessin: (d: Dessin) => void): Uint8Array {
  const L: string[] = [];
  const gg = (c: number, v: string | number): void => { L.push(String(c), String(v)); };
  gg(0, 'SECTION'); gg(2, 'HEADER'); gg(9, '$ACADVER'); gg(1, 'AC1015'); gg(9, '$INSUNITS'); gg(70, 6); gg(0, 'ENDSEC');
  gg(0, 'SECTION'); gg(2, 'ENTITIES');
  let h = 0x100;
  const d: Dessin = {
    ligne: (c, x0, y0, x1, y1) => { gg(0, 'LINE'); gg(5, (h++).toString(16)); gg(8, c); gg(10, x0); gg(20, y0); gg(11, x1); gg(21, y1); },
    poly: (c, p, f = false) => { gg(0, 'LWPOLYLINE'); gg(5, (h++).toString(16)); gg(8, c); gg(90, p.length); gg(70, f ? 1 : 0); for (const [x, y] of p) { gg(10, x); gg(20, y); } },
    cercle: (c, x, y, r) => { gg(0, 'CIRCLE'); gg(5, (h++).toString(16)); gg(8, c); gg(10, x); gg(20, y); gg(40, r); },
  };
  d.poly('A-MUR', [[0, 0], [10, 0], [10, 8], [0, 8]], true);
  d.poly('A-MUR', [[0.2, 0.2], [9.8, 0.2], [9.8, 7.8], [0.2, 7.8]], true);
  dessin(d);
  gg(0, 'ENDSEC'); gg(0, 'EOF');
  return new TextEncoder().encode(L.join('\n') + '\n');
}
/** Volée 1,1 m de large, `n` girons de 0,25 m, montée selon +y (sens 1) ou −y (sens −1), limons, nez, flèche. */
function voleeY(d: Dessin, x0: number, y0: number, n: number, sens: 1 | -1): void {
  const x1 = x0 + 1.1, y1 = y0 + sens * n * 0.25, xm = x0 + 0.55;
  d.ligne('A-ESCALIER', x0, y0, x0, y1); d.ligne('A-ESCALIER', x1, y0, x1, y1);
  d.ligne('A-ESCALIER', x0, y0, x1, y0); d.ligne('A-ESCALIER', x0, y1, x1, y1);
  for (let i = 1; i < n; i++) d.ligne('A-ESCALIER', x0, y0 + sens * i * 0.25, x1, y0 + sens * i * 0.25);
  d.poly('A-ESCALIER', [[xm, y0 + sens * 0.1], [xm, y1 - sens * 0.1]]);
  d.poly('A-ESCALIER', [[xm - 0.15, y1 - sens * 0.35], [xm, y1 - sens * 0.1], [xm + 0.15, y1 - sens * 0.35]]);
}
/** Hélice : cercle R 1 m, noyau 0,1 m, 12 lignes rayonnantes ; avec `fleche`, ligne de foulée (r 0,6 m) de 0° à 270° et pointe. */
function helice(d: Dessin, cx: number, cy: number, fleche: 'trigo' | 'horaire' | null): void {
  d.cercle('A-ESCALIER', cx, cy, 1); d.cercle('A-ESCALIER', cx, cy, 0.1);
  for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6; d.ligne('A-ESCALIER', cx + 0.1 * Math.cos(a), cy + 0.1 * Math.sin(a), cx + Math.cos(a), cy + Math.sin(a)); }
  if (!fleche) return;
  const s = fleche === 'trigo' ? 1 : -1;
  const pts: [number, number][] = [];
  for (let k = 0; k <= 9; k++) { const a = s * k * Math.PI / 6; pts.push([cx + 0.6 * Math.cos(a), cy + 0.6 * Math.sin(a)]); }
  d.poly('A-ESCALIER', pts);
  const at = s * 9 * Math.PI / 6, tip: [number, number] = [cx + 0.6 * Math.cos(at), cy + 0.6 * Math.sin(at)];
  const t = [-s * Math.sin(at), s * Math.cos(at)], nn = [Math.cos(at), Math.sin(at)];
  d.poly('A-ESCALIER', [[tip[0] - 0.25 * t[0]! + 0.1 * nn[0]!, tip[1] - 0.25 * t[1]! + 0.1 * nn[1]!], tip, [tip[0] - 0.25 * t[0]! - 0.1 * nn[0]!, tip[1] - 0.25 * t[1]! - 0.1 * nn[1]!]]);
}
async function lireSynthetique(nom: string, dessin: (d: Dessin) => void): Promise<{ plan: any; dxf: { niveauId: string; texte: string }[] }> {
  const octets = dxfSynthetique(dessin);
  return { plan: JSON.parse(JSON.stringify(await P.analyserPlan({ nom: `${nom}.dxf`, octets }))), dxf: [{ niveauId: 'p1', texte: new TextDecoder().decode(octets) }] };
}

/* ───────────── Fixtures du corpus ───────────── */

Deno.test('LECTURE-SITE-4 — C07 (corpus, PDF 1/50) : demi-tournant, ordre des volées, palier, versNiveau ; contrat et carte valides', async () => {
  const { plan } = await lireCorpus('C07-immeuble-r2-pdf-plans-50-A1');
  const { plan: p } = completer(plan);
  na.deepEqual(erreursPlanReconnu(p), []);
  na.ok(validerCartePlan(P.donneesCarte(p)));
  for (const nid of ['p1', 'p2']) {
    const n = p.niveaux.find((x: any) => x.id === nid);
    const [a, b] = n.escaliers;
    na.equal(a.forme.valeur, 'demi-tournant', 'montées opposées : demi-tournant gardé');
    // Vérité du générateur : la volée qui monte vers −y monte en premier, palier côté y bas.
    na.deepEqual([a.montee, a.ordre, b.ordre], [{ x: 0, y: -1 }, 1, 2]);
    na.ok(a.preuves.some((x: string) => /SUPPOSÉ/.test(x)), 'ordre dit supposé (deux sens possibles d\'après le dessin)');
    na.equal(b.palier, undefined, 'la dernière volée n\'a pas de palier d\'arrivée');
    na.equal(a.palier.nature, 'hypothese');
    na.deepEqual(a.palier.contour, [{ x: 18.681, y: 16.071 }, { x: 18.681, y: 14.971 }, { x: 21.081, y: 14.971 }, { x: 21.081, y: 16.071 }]);
    // Chaque volée part de son niveau (vérité) ; RDC et R+1 ne sont pas le dernier niveau (R+2).
    na.deepEqual([a.versNiveau, b.versNiveau], ['superieur', 'superieur']);
  }
  na.equal(p.niveaux.find((x: any) => x.id === 'p3').escaliers, undefined, 'R+2 : aucune volée, champ toujours absent');
});

Deno.test('LECTURE-SITE-4 — C11 (corpus, 2 DXF) : volée droite du RDC vers le niveau supérieur, murs inchangés, idempotent', async () => {
  const { plan, dxf } = await lireCorpus('C11-maison-r1-projet-dxf-plans');
  const { plan: p, notes } = completer(plan, { dxf });
  na.deepEqual(notes, [], 'aucun mur du calque d\'escalier, aucune hélice');
  na.deepEqual(p.niveaux.map((n: any) => n.murs.length), plan.niveaux.map((n: any) => n.murs.length));
  const e = escaliers(p);
  na.equal(e.length, 1);
  na.equal(e[0].forme.valeur, 'droite');
  na.equal(e[0].versNiveau, 'superieur');
  na.equal(e[0].ordre, undefined, 'volée seule : pas d\'ordre');
  na.deepEqual(erreursPlanReconnu(p), []);
  na.equal(JSON.stringify(completer(p, { dxf }).plan), JSON.stringify(p), 'idempotent');
});

/* ───────────── Cas SYNTHÉTIQUES ───────────── */

Deno.test('LECTURE-SITE-4 — SYNTHÉTIQUE hélice (C) : centre, rayon, rotation lue sur la flèche, dans les deux sens', async () => {
  for (const sens of ['trigo', 'horaire'] as const) {
    const { plan, dxf } = await lireSynthetique(`helice-${sens}`, (d) => helice(d, 5, 4, sens));
    na.equal(escaliers(plan).length, 0, 'le paquet ne lit pas d\'hélice');
    const { plan: p } = completer(plan, { dxf });
    const [h] = escaliers(p);
    na.equal(h.forme.valeur, 'helicoidale');
    na.deepEqual(h.centre, { x: 5, y: 4 });
    na.equal(h.rayon, 1);
    na.equal(h.largeur.valeur, 0.9);
    na.equal(h.marches.valeur, 12);
    na.equal(h.rotation, sens === 'trigo' ? 'anti-horaire' : 'horaire');
    na.deepEqual(h.depart, { x: 5.6, y: 4 }, 'départ : début de la ligne de foulée');
    na.equal(h.sens.nature, 'lu');
    na.deepEqual(h.montee, sens === 'trigo' ? { x: 0, y: 1 } : { x: 0, y: -1 });
    na.equal(h.versNiveau, 'superieur');
    na.deepEqual(erreursPlanReconnu(p), []);
  }
  const { plan, dxf } = await lireSynthetique('helice-sans-fleche', (d) => helice(d, 5, 4, null));
  const [h] = escaliers(completer(plan, { dxf }).plan);
  na.equal(h.rotation, undefined, 'sans flèche : rotation ABSENTE (non déductible)');
  na.equal(h.sens.nature, 'hypothese');
  na.equal(h.versNiveau, undefined, 'plan d\'un seul niveau, sens non lu : versNiveau absent');
  na.equal(escaliers(completer(plan).plan).length, 0, 'sans le texte DXF : aucune hélice');
});

Deno.test('LECTURE-SITE-4 — SYNTHÉTIQUE deux volées parallèles décalées (D) : « droite-a-palier », ordre déduit, palier', async () => {
  const { plan } = await lireSynthetique('droite-a-palier', (d) => { voleeY(d, 2, 1, 8, 1); voleeY(d, 3.3, 3.2, 8, 1); });
  na.deepEqual(escaliers(plan).map((e) => e.forme.valeur), ['demi-tournant', 'demi-tournant'], 'étiquette du paquet');
  const { plan: p } = completer(plan);
  const [a, b] = escaliers(p);
  na.deepEqual([a.forme.valeur, b.forme.valeur], ['droite-a-palier', 'droite-a-palier']);
  na.equal(a.forme.nature, 'deduit');
  na.deepEqual([a.ordre, b.ordre], [1, 2]);
  na.ok(a.preuves.some((x: string) => /déduit : arrivée/.test(x)));
  na.equal(a.palier.nature, 'deduit');
  na.deepEqual(a.palier.contour, [{ x: 4.4, y: 3 }, { x: 4.4, y: 3.2 }, { x: 2, y: 3.2 }, { x: 2, y: 3 }]);
  na.deepEqual(erreursPlanReconnu(p), []);
});

Deno.test('LECTURE-SITE-4 — SYNTHÉTIQUE quart tournant (B) : ordre déduit et palier d\'angle', async () => {
  const { plan } = await lireSynthetique('quart-tournant', (d) => {
    voleeY(d, 8.4, 1, 8, 1);
    for (let i = 0; i <= 6; i++) d.ligne('A-ESCALIER', 8.4 - i * 0.25, 3, 8.4 - i * 0.25, 4.1);
    d.ligne('A-ESCALIER', 8.4, 3, 6.9, 3); d.ligne('A-ESCALIER', 8.4, 4.1, 6.9, 4.1);
    d.poly('A-ESCALIER', [[8.3, 3.55], [7, 3.55]]); d.poly('A-ESCALIER', [[7.25, 3.4], [7, 3.55], [7.25, 3.7]]);
  });
  const { plan: p } = completer(plan);
  const [a, b] = escaliers(p);
  na.deepEqual([a.forme.valeur, a.ordre, b.ordre], ['quart-tournant', 1, 2]);
  na.equal(a.palier.nature, 'deduit');
  na.ok(/palier d'angle/.test(a.palier.source));
  na.equal(a.palier.contour.length, 4);
  na.deepEqual(erreursPlanReconnu(p), []);
});

Deno.test('LECTURE-SITE-4 — SYNTHÉTIQUE volées en ligne (D) : aucun mur issu du calque A-ESCALIER', async () => {
  const { plan } = await lireSynthetique('volees-en-ligne', (d) => { voleeY(d, 2, 1, 8, 1); voleeY(d, 2, 4.2, 8, 1); });
  const avant = plan.niveaux[0].murs.filter((m: any) => estCalqueEscalier(m.calque)).length;
  na.ok(avant > 0, `le paquet lit des murs sur le calque d'escalier (${avant})`);
  const { plan: p, notes } = completer(plan);
  na.equal(p.niveaux[0].murs.filter((m: any) => estCalqueEscalier(m.calque)).length, 0);
  na.equal(p.niveaux[0].murs.length, plan.niveaux[0].murs.length - avant, 'les autres murs restent');
  na.ok(notes.some((x) => /trait\(s\) du calque d'escalier/.test(x)));
  na.ok(p.diagnostic.lignes.some((x: string) => /LECTURE-SITE-4/.test(x)));
  na.deepEqual(erreursPlanReconnu(p), []);
  na.ok(validerCartePlan(P.donneesCarte(p)));
  na.ok(['A-ESCALIER', '600 - Escaliers', 'STAIRS', 'Escalier béton'].every(estCalqueEscalier));
  na.ok(!['A-MUR', 'ASCENSEUR', 'A-CLOISON'].some(estCalqueEscalier));
});

Deno.test('LECTURE-SITE-4 — contrat : champs facultatifs contrôlés, absents acceptés', async () => {
  const { plan } = await lireSynthetique('volee', (d) => voleeY(d, 2, 1, 8, 1));
  const avec = (modif: (e: any) => any): any => ({ ...plan, niveaux: [{ ...plan.niveaux[0], escaliers: [modif({ ...plan.niveaux[0].escaliers[0] })] }] });
  const MSG = 'niveau 1 : escaliers inattendus';
  na.deepEqual(erreursPlanReconnu(plan), [], 'sans les nouveaux champs');
  const bon = { versNiveau: 'inferieur', ordre: 2, palier: { contour: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }] }, centre: { x: 1, y: 1 }, rayon: 0.9, rotation: 'horaire' };
  na.deepEqual(erreursPlanReconnu(avec((e) => ({ ...e, ...bon, forme: { ...e.forme, valeur: 'droite-a-palier' } }))), []);
  for (const mauvais of [{ versNiveau: 'haut' }, { ordre: 0 }, { ordre: 1.5 }, { palier: { contour: [{ x: 0, y: 0 }] } }, { palier: { contour: bon.palier.contour, nature: 'certain' } },
    { centre: { x: 'a', y: 0 } }, { rayon: -1 }, { rotation: 'trigo' }]) {
    na.ok(erreursPlanReconnu(avec((e) => ({ ...e, ...mauvais }))).includes(MSG), JSON.stringify(mauvais));
  }
});
