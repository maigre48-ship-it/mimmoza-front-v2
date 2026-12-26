// supabase/functions/mission-plans-v1/plans-orientation-1.test.ts — PLANS-ORIENTATION-1 (19/12/2026) : plans de niveau
// REDRESSÉS selon l'axe des façades (flèche du nord tournée d'autant), derrière COPILOT_PLANS_REDRESSES (éteint).
// Fixtures SYNTHÉTIQUES (assiette d'Ascain du dépôt, tournée de 35° comme sur la capture du 18/12) : ni cadastre réel,
// ni plans d'un promoteur. Aucun réseau, dépôt simulé.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test <ce fichier>
import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { INTERRUPTEUR_PLANS_REDRESSES, traiterPlans } from './logique.ts';
import { produireLivrables } from './production.ts';
import { angleRedressement, plancheNiveauSvg, planMasseSvg } from '../../../src/lib/maquette3d-bim/plancheSvg.ts';
import { dossierDepuisProposition } from '../../../src/lib/maquette3d-bim/dossierProposition.ts';
import { pdfDesPlanches } from '../_shared/fichiers/pdfPlanches.ts';
import { lirePropositionMission } from '../../../src/lib/maquette3d/convergence.ts';
import { ASSIETTE_ASCAIN } from '../../../src/lib/maquette3d/__fixtures__/convergence-3d/ascain.ts';
import type { Maquette, Pt } from '../../../src/lib/maquette3d/modele.ts';

const USER = '0b6f1c2e-3d4a-4b5c-8d9e-0f1a2b3c4d5e';
const lon0 = -1.58, lat0 = 43.31, kx = 111_320 * Math.cos((lat0 * Math.PI) / 180), ky = 110_574;
const tourner = (deg: number) => (p: readonly number[]): [number, number] => {
  const a = (deg * Math.PI) / 180;
  return [p[0] * Math.cos(a) - p[1] * Math.sin(a), p[0] * Math.sin(a) + p[1] * Math.cos(a)];
};
const wgs = (pts: readonly (readonly number[])[]) => [...pts, pts[0]].map(([x, y]) => [lon0 + x / kx, lat0 + y / ky]);
const feature = (idu: string, pts: readonly (readonly number[])[]) => ({ type: 'Feature', properties: { idu }, geometry: { type: 'Polygon', coordinates: [wgs(pts)] } });
const proposition = (geo: unknown[], parcelles: string[]) => ({
  version: 'm07-maquette/1', titre: 'Ascain synthétique', parcelles, commune: 'Ascain', code_insee: '64065', parcelles_geo: geo,
  regles: { hauteur_max_m: 7, point_mesure: 'egout', niveaux_max: null, emprise_sol_max_pct: 40, recul_voie_m: null, recul_limites_m: 3, pleine_terre_min_pct: 35, mixite_sociale_pct: null },
  programme: { nb_logements: 12, typologies: null, niveaux: null, nb_lls: null }, sources: [],
});
/** Ascain d'une seule parcelle (fixture du dépôt, 1 599 341,19 € HT). */
const ASCAIN_1 = () => proposition([feature('64065000AI0002', ASSIETTE_ASCAIN)], ['64065000AI0002']);
/** Ascain sur 2 parcelles (AI0002 + AI0001 accolée à l'est), tout tourné de `deg` (cas de la capture d'Albé : ~35°). */
const AI0002: Pt[] = [[0, 0], [57.19, 0], [57.19, 41.14], [2.01, 40.14]];
const AI0001: Pt[] = [[57.19, 10], [63.19, 10], [63.19, 21], [57.19, 21]];
const ASCAIN_2 = (deg: number) => proposition([feature('64065000AI0002', AI0002.map(tourner(deg))), feature('64065000AI0001', AI0001.map(tourner(deg)))], ['64065000AI0002', '64065000AI0001']);
const sha = (o: Uint8Array) => createHash('sha256').update(o).digest('hex').slice(0, 16);
const empreintes = (r: ReturnType<typeof produireLivrables>) => (r.ok ? Object.fromEntries(r.production.fichiers.map((f) => [f.nom, sha(f.octets)])) : r.raison);
const requete = (corps: unknown) => new Request('https://x/functions/v1/mission-plans-v1', { method: 'POST', headers: { authorization: 'Bearer cle' }, body: JSON.stringify(corps) });

/** Maquette minimale : un bâtiment 20 × 12 m tourné de `deg` (une pièce, sa dalle). */
function bloc(deg: number): Maquette {
  const r = tourner(deg), poly = ([[0, 0], [20, 0], [20, 12], [0, 12]] as const).map(r);
  return {
    titre: 'Bloc', source: 'maquette', niveaux: [{ niveau: 0, libelle: 'RDC', altitude_m: 0, hauteur_m: 2.5 }],
    pieces: [{ id: 'p', titre: 'Séjour · L1 (T3)', fonction: 'sejour', niveau: 0, surface_m2: 240, polygone_m: poly }],
    ouvertures: [], escaliers: [], meubles: [], dalles: [{ niveau: 0, polygone_m: poly }],
  };
}

test('angle de redressement : axe dominant des façades, ramené dans ]−45°, 45°]', () => {
  assert.equal(angleRedressement(bloc(0)), 0);
  assert.equal(angleRedressement(bloc(35)), 35);
  assert.equal(angleRedressement(bloc(-20)), -20);
  assert.equal(angleRedressement(bloc(125)), 35, 'un bâtiment tourné de 125° a les mêmes axes qu’à 35°');
  assert.equal(angleRedressement(bloc(60)), -30, 'au plus court : −30° plutôt que +60°');
  // Deux bâtiments d'axes incompatibles (0° et 45°) : pas d'axe dominant → nord en haut, comme avant.
  const a = bloc(0), b = bloc(45);
  assert.equal(angleRedressement({ dalles: [...a.dalles!, ...b.dalles!] }), 0);
  // Sans dalle : murs de façade.
  assert.equal(angleRedressement({ murs: [{ niveau: 0, a: [0, 0], b: tourner(10)([10, 0]), epaisseur_m: 0.2, nature: 'facade' }] }), 10);
  assert.equal(angleRedressement({}), 0);
});

test('un bâtiment tourné de 35° : plan redressé, flèche du nord à −35°, façades horizontales, textes jamais à l’envers', () => {
  const m = bloc(35);
  const avant = plancheNiveauSvg(m, 0, { date: '2026-12-19' });
  const apres = plancheNiveauSvg(m, 0, { date: '2026-12-19', redresser: true });
  assert.equal('nordDeg' in avant, false);
  assert.equal(apres.nordDeg, -35);
  assert.match(apres.svg, /<g class="nord" data-angle="-35">/);
  assert.match(apres.svg, /plan redressé de 35,0°/);
  // Pointe de la flèche à droite de son centre (nord tourné dans le sens horaire sur la feuille) et vers le haut.
  const d = /<g class="nord"[^>]*><path d="M([\d.]+),([\d.]+) L/.exec(apres.svg)!;
  const x = apres.largeurMm - 10;
  assert.ok(Number(d[1]) > x + 1.5 && Number(d[2]) < 14 - 2.5, d[0]);
  // Façades horizontales / verticales sur la feuille (murs et lignes de cote).
  for (const l of apres.svg.matchAll(/<line x1="([-\d.]+)" y1="([-\d.]+)" x2="([-\d.]+)" y2="([-\d.]+)"/g)) {
    const [x1, y1, x2, y2] = l.slice(1).map(Number);
    assert.ok(Math.abs(x1 - x2) < 0.02 || Math.abs(y1 - y2) < 0.02, l[0]);
  }
  // Cotes : mêmes longueurs, textes à 0° ou −90° (lecture de bas en haut), jamais à l'envers.
  const cotes = (s: string) => [...s.matchAll(/<g class="cote">(.*?)<\/g>/g)].map((g) => [Number(/rotate\(([-\d.]+) /.exec(g[1])?.[1] ?? 0), /<text[^>]*>([^<]+)</.exec(g[1])![1]] as const);
  assert.deepEqual(cotes(apres.svg).map((c) => c[1]).sort(), cotes(avant.svg).map((c) => c[1]).sort());
  assert.deepEqual(cotes(apres.svg).map((c) => c[0]).sort(), [-90, 0].sort());
  // Échelle et cartouche : 1/100, mêmes lignes (le format papier est recalculé sur le dessin redressé).
  // (sa position suit la hauteur de la planche : seuls ses textes sont comparés)
  const cartouche = (s: string) => [.../<g class="cartouche">.*?<\/g>/.exec(s)![0].matchAll(/<text[^>]*>([^<]*)</g)].map((x) => x[1].replace(/format A\d/, 'format ?'));
  assert.deepEqual(cartouche(apres.svg), cartouche(avant.svg));
  assert.match(apres.svg, /échelle 1\/100/);
  // Planche plus petite une fois redressée (le cadre épouse le bâtiment).
  assert.ok(apres.largeurMm * apres.hauteurMm < avant.largeurMm * avant.hauteurMm);
  // Bâtiment droit : rien à redresser, planche identique à l'octet.
  assert.equal(plancheNiveauSvg(bloc(0), 0, { redresser: true }).svg, plancheNiveauSvg(bloc(0), 0).svg);
  // Le plan de masse n'a pas d'option de redressement : nord en haut, superposable au cadastre.
  assert.doesNotMatch(planMasseSvg({ ...m, parcelle_m: ([[-5, -5], [30, -5], [30, 30], [-5, 30]] as Pt[]) }).svg, /data-angle/);
});

test('interrupteur ÉTEINT : fichiers identiques à l’octet à ceux de mep-59 (Ascain 1 parcelle et 2 parcelles tournées de 35°)', async () => {
  const un = produireLivrables({ proposition: ASCAIN_1(), livrables: ['plans', 'chiffrage', 'dpgf'], emisLe: '2026-12-19' });
  assert.ok(un.ok && un.production.chiffrage.total_ht === 1_599_341.19);
  // Empreintes relevées sur la branche mep-59 (61cd179f), avant PLANS-ORIENTATION-1.
  // À VALIDER PAR ALBÉ (PMR-OUVERTURE-1) : chambre accessible « économe » par défaut — plan du RDC (A01, B01 « accessible
  // PMR », chambre 1 de 2,85 m), PDF et DPGF (feuille Constats) changent ; plan de masse et R+1 inchangés. Avant : journal.
  assert.deepEqual(empreintes(un), {
    'plans-de-principe.pdf': '79657c2c10801b0c', 'plan-de-masse.svg': 'a5a13b25fd7c38fc', 'plan-RDC.svg': 'ed7f225563991133', 'plan-R+1.svg': '78f3d7e98a68a480', 'dpgf.xlsx': 'c3f1ebfbe47ade9a',
  });
  // Par la requête HTTP : interrupteur absent ou à une autre valeur que « actif » → mêmes fichiers.
  for (const lire of [() => undefined, (k: string) => (k === INTERRUPTEUR_PLANS_REDRESSES ? 'oui' : undefined)]) {
    const depot = new Map<string, Uint8Array>();
    const r = await traiterPlans(requete({ user_id: USER, proposition: ASCAIN_1(), livrables: ['plans', 'chiffrage', 'dpgf'], emis_le: '2026-12-19' }), {
      estService: (q) => q.headers.get('authorization') === 'Bearer cle', deposer: async (c, o) => { depot.set(c, o); }, lire,
    });
    assert.equal(r.status, 200);
    assert.deepEqual(Object.fromEntries([...depot].map(([c, o]) => [c.split('/').pop(), sha(o)])), empreintes(un));
  }
});

test('interrupteur ALLUMÉ : seule la mise en page des plans de niveau change — maquette, chiffrage, DPGF, plan de masse identiques', async () => {
  for (const [nom, prop] of [['Ascain 1 parcelle', ASCAIN_1()], ['Ascain 2 parcelles tournées de 35°', ASCAIN_2(35)]] as const) {
    const off = produireLivrables({ proposition: prop, livrables: ['plans', 'chiffrage', 'dpgf'], emisLe: '2026-12-19' });
    const on = produireLivrables({ proposition: prop, livrables: ['plans', 'chiffrage', 'dpgf'], emisLe: '2026-12-19', redresserPlans: true });
    assert.ok(off.ok && on.ok, nom);
    if (!off.ok || !on.ok) return;
    assert.deepEqual(on.production.chiffrage, off.production.chiffrage, nom);
    assert.deepEqual(on.production.bilan, off.production.bilan, nom);
    assert.deepEqual(on.production.dpgf, off.production.dpgf, nom);
    assert.equal(on.production.empreinte, off.production.empreinte, nom);
    const e0 = empreintes(off) as Record<string, string>, e1 = empreintes(on) as Record<string, string>;
    assert.equal(e1['dpgf.xlsx'], e0['dpgf.xlsx'], `${nom} : DPGF identique à l'octet`);
    assert.equal(e1['plan-de-masse.svg'], e0['plan-de-masse.svg'], `${nom} : plan de masse nord en haut, inchangé`);
    assert.notEqual(e1['plan-RDC.svg'], e0['plan-RDC.svg'], `${nom} : plan du RDC redressé`);
    // Constats identiques (le redressement est écrit sur la planche, sous la flèche du nord).
    assert.deepEqual(on.production.constats, off.production.constats, nom);
    assert.match(new TextDecoder().decode(on.production.fichiers.find((f) => f.nom === 'plan-RDC.svg')!.octets), /plan redressé de \d+,\d°/);
    if (nom === 'Ascain 1 parcelle') assert.equal(on.production.chiffrage.total_ht, 1_599_341.19);
  }
  // Même dessin que celui calculé côté site (dossierDepuisProposition), quantitatifs identiques avec ou sans redressement.
  const p = lirePropositionMission(ASCAIN_1())!;
  const a = dossierDepuisProposition(p, { emisLe: '2026-12-19' }), b = dossierDepuisProposition(p, { emisLe: '2026-12-19', redresserPlans: true });
  assert.ok(a.ok && b.ok);
  if (a.ok && b.ok) {
    assert.deepEqual(b.dossier.maquette, a.dossier.maquette);
    assert.equal(b.dossier.dpgfCsv, a.dossier.dpgfCsv);
  }
});

test('Ascain 2 parcelles tournées de 35° (capture du 18/12) : 3 bâtiments redressés, flèche à −35°, PDF sans élément ignoré', async () => {
  const lire = (k: string) => (k === 'COPILOT_INTERRUPTEURS' ? `x=1,${INTERRUPTEUR_PLANS_REDRESSES}=actif` : undefined);
  const depot = new Map<string, Uint8Array>();
  const r = await traiterPlans(requete({ user_id: USER, proposition: ASCAIN_2(35), livrables: ['plans'], emis_le: '2026-12-19' }), {
    estService: () => true, deposer: async (c, o) => { depot.set(c, o); }, lire,
  });
  assert.equal(r.status, 200);
  const svg = (n: string) => new TextDecoder().decode([...depot].find(([c]) => c.endsWith(`/${n}`))![1]);
  for (const n of ['plan-RDC.svg', 'plan-R+1.svg']) {
    const angle = Number(/<g class="nord" data-angle="([-\d.]+)"/.exec(svg(n))?.[1]);
    // L'assiette tournée de 35° ; les bâtiments suivent sa limite nord (déjà inclinée de ~1° dans la fixture) → ~−36°.
    assert.ok(angle <= -34 && angle >= -37, `${n} : flèche à ${angle}°`);
    for (const l of svg(n).matchAll(/<line x1="([-\d.]+)" y1="([-\d.]+)" x2="([-\d.]+)" y2="([-\d.]+)"/g)) {
      const [x1, y1, x2, y2] = l.slice(1).map(Number);
      if (Math.hypot(x2 - x1, y2 - y1) < 3) continue; // petits traits d'escalier
      assert.ok(Math.abs(x1 - x2) < 0.05 || Math.abs(y1 - y2) < 0.05, `${n} : ${l[0]}`);
    }
  }
  assert.doesNotMatch(svg('plan-de-masse.svg'), /data-angle/);
  const p = lirePropositionMission(ASCAIN_2(35))!;
  const t = (await import('./production.ts')).terrainReuni(p);
  assert.ok(t.ok && t.terrain);
  const d = dossierDepuisProposition(p, { emisLe: '2026-12-19', redresserPlans: true, reunir: () => (t.ok && t.terrain ? t.terrain.geo : null) });
  assert.ok(d.ok);
  if (!d.ok) return;
  assert.equal((d.dossier.maquette.dalles ?? []).filter((x) => x.niveau === 0 && x.nature !== 'balcon').length, 3, '3 bâtiments');
  const pdf = pdfDesPlanches(d.dossier.planches.map((x) => ({ svg: x.svg, titre: x.libelle })), { titre: 'essai' });
  assert.deepEqual(pdf.ignores, {});
});
