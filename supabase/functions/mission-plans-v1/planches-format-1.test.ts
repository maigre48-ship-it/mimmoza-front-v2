// supabase/functions/mission-plans-v1/planches-format-1.test.ts — PLANCHES-FORMAT-1 (19/12/2026) : planches M08 posées
// sur une feuille ISO A (A3 → A2 → A1, 1/100 sinon 1/200 ; plan de masse 1/500 sinon 1/1000), derrière
// COPILOT_PLANCHES_FORMAT_ISO (éteint).
// Constat d'origine (mission du 19/12, Ascain, 2 parcelles, 3 bâtiments, COPILOT_PLANS_REDRESSES allumé) : planches de
// niveau de 173 × 656 mm — les 3 bâtiments, alignés le long d'une bande de terrain, se retrouvaient en COLONNE une fois
// redressés. Fixture SYNTHÉTIQUE qui reproduit ce 173 × 656 mm à l'identique : une bande de 95 × 24 m inclinée de 56°,
// coupée en 2 parcelles (ni cadastre réel, ni plans d'un promoteur). Aucun réseau, dépôt simulé.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test <ce fichier>
import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { INTERRUPTEUR_PLANCHES_FORMAT_ISO, INTERRUPTEUR_PLANS_REDRESSES, traiterPlans } from './logique.ts';
import { produireLivrables, terrainReuni } from './production.ts';
import { choisirFeuilleIso, libelleFeuille, plancheNiveauSvg, planMasseSvg } from '../../../src/lib/maquette3d-bim/plancheSvg.ts';
import { dossierDepuisProposition } from '../../../src/lib/maquette3d-bim/dossierProposition.ts';
import { pdfDesPlanches } from '../_shared/fichiers/pdfPlanches.ts';
import { lirePropositionMission } from '../../../src/lib/maquette3d/convergence.ts';
import { NOM_FICHIER_IFC } from '../../../src/lib/maquette3d-bim/ifcMaquette.ts';
import type { Pt } from '../../../src/lib/maquette3d/modele.ts';

const USER = '0b6f1c2e-3d4a-4b5c-8d9e-0f1a2b3c4d5e';
const lon0 = -1.62, lat0 = 43.348, kx = 111_320 * Math.cos((lat0 * Math.PI) / 180), ky = 110_574;
const tourner = (deg: number) => (p: readonly number[]): [number, number] => {
  const a = (deg * Math.PI) / 180;
  return [p[0] * Math.cos(a) - p[1] * Math.sin(a), p[0] * Math.sin(a) + p[1] * Math.cos(a)];
};
const wgs = (pts: readonly (readonly number[])[]) => [...pts, pts[0]].map(([x, y]) => [lon0 + x / kx, lat0 + y / ky]);
const feature = (idu: string, pts: readonly (readonly number[])[]) => ({ type: 'Feature', properties: { idu }, geometry: { type: 'Polygon', coordinates: [wgs(pts)] } });
/** Bande de L × W m inclinée de `deg`, coupée en deux parcelles (65 % / 35 %) ; règles et programme de la mission du 19/12. */
const BANDE = (deg = 56, L = 95, W = 24) => ({
  version: 'm07-maquette/1', titre: 'Bande synthétique', parcelles: ['64065000ZZ0001', '64065000ZZ0002'], commune: 'Ascain', code_insee: '64065',
  parcelles_geo: [
    feature('64065000ZZ0001', [[0, 0], [L * 0.65, 0], [L * 0.65, W], [0, W]].map(tourner(deg))),
    feature('64065000ZZ0002', [[L * 0.65, 0], [L, 0], [L, W], [L * 0.65, W]].map(tourner(deg))),
  ],
  regles: { hauteur_max_m: 7, point_mesure: 'egout', niveaux_max: null, emprise_sol_max_pct: 40, recul_voie_m: null, recul_limites_m: 4, pleine_terre_min_pct: null, mixite_sociale_pct: null },
  programme: { nb_logements: 12, typologies: null, niveaux: null, nb_lls: null }, sources: [],
});
const sha = (o: Uint8Array) => createHash('sha256').update(o).digest('hex').slice(0, 16);
const empreintes = (r: ReturnType<typeof produireLivrables>) => (r.ok ? Object.fromEntries(r.production.fichiers.map((f) => [f.nom, sha(f.octets)])) : r.raison);
const requete = (corps: unknown) => new Request('https://x/functions/v1/mission-plans-v1', { method: 'POST', headers: { authorization: 'Bearer cle' }, body: JSON.stringify(corps) });
const LIVRABLES = ['plans', 'chiffrage', 'dpgf'] as const;
const dimensions = (svg: string) => { const m = /^<svg[^>]* width="([\d.]+)mm" height="([\d.]+)mm"/.exec(svg)!; return [Number(m[1]), Number(m[2])]; };

test('choix de la feuille : A3 paysage d’abord, puis A3 portrait, A2, A1 ; 1/100 avant 1/200 ; rien au-delà', () => {
  assert.deepEqual(choisirFeuilleIso(30, 20, [100, 200]), { format: 'A3', orientation: 'paysage', largeurMm: 420, hauteurMm: 297, echelle: 100 });
  assert.equal(choisirFeuilleIso(20, 30, [100, 200])?.orientation, 'portrait');
  // La rangée de 3 bâtiments du 19/12 (57,2 × 12,3 m) : A2 paysage trop juste avec ses marges de cotes → A1 paysage au 1/100.
  assert.equal(libelleFeuille(choisirFeuilleIso(57.2, 12.3, [100, 200])!), 'A1 paysage, 1/100, 841 × 594 mm');
  assert.equal(libelleFeuille(choisirFeuilleIso(53, 12.3, [100, 200])!), 'A2 paysage, 1/100, 594 × 420 mm');
  // Trop grand pour l'A1 au 1/100 → 1/200 sur la plus petite feuille.
  assert.equal(libelleFeuille(choisirFeuilleIso(100, 60, [100, 200])!), 'A2 paysage, 1/200, 594 × 420 mm');
  assert.equal(choisirFeuilleIso(200, 150, [100, 200]), null);
});

test('le constat du 19/12 reproduit : bande inclinée, plans redressés, 3 bâtiments en colonne sur 173 × 656 mm (interrupteur éteint)', () => {
  const r = produireLivrables({ proposition: BANDE(), livrables: [...LIVRABLES], emisLe: '2026-12-19', redresserPlans: true });
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.deepEqual(r.production.planches.map((p) => p.format), ['215 × 268 mm', '173 × 656 mm', '173 × 656 mm']);
});

test('interrupteur ÉTEINT : fichiers identiques à l’octet à ceux de mep-60 (bande, redressée ou non)', async () => {
  const off = produireLivrables({ proposition: BANDE(), livrables: [...LIVRABLES], emisLe: '2026-12-19' });
  const red = produireLivrables({ proposition: BANDE(), livrables: [...LIVRABLES], emisLe: '2026-12-19', redresserPlans: true });
  // Empreintes relevées sur la branche mep-60 (470519e8), avant PLANCHES-FORMAT-1.
  assert.deepEqual(empreintes(off), EMPREINTES_MEP60_OFF);
  assert.deepEqual(empreintes(red), EMPREINTES_MEP60_REDRESSE);
  // Par la requête HTTP : interrupteur absent ou à une autre valeur que « actif » → mêmes fichiers.
  for (const lire of [() => undefined, (k: string) => (k === INTERRUPTEUR_PLANCHES_FORMAT_ISO ? 'oui' : undefined)]) {
    const depot = new Map<string, Uint8Array>();
    const r = await traiterPlans(requete({ user_id: USER, proposition: BANDE(), livrables: [...LIVRABLES], emis_le: '2026-12-19' }), {
      estService: () => true, deposer: async (c, o) => { depot.set(c, o); }, lire,
    });
    assert.equal(r.status, 200);
    assert.deepEqual(Object.fromEntries([...depot].map(([c, o]) => [c.split('/').pop(), sha(o)])), empreintes(off));
  }
});

test('interrupteur ALLUMÉ : feuille ISO écrite dans le livrable et le cartouche ; maquette, chiffrage, DPGF, IFC, constats identiques', () => {
  for (const redresserPlans of [false, true]) {
    const base = { proposition: BANDE(), livrables: [...LIVRABLES, 'ifc'] as const, emisLe: '2026-12-19', redresserPlans };
    const off = produireLivrables({ ...base, livrables: [...base.livrables] });
    const on = produireLivrables({ ...base, livrables: [...base.livrables], formatIso: true });
    assert.ok(off.ok && on.ok);
    if (!off.ok || !on.ok) return;
    assert.deepEqual(on.production.chiffrage, off.production.chiffrage);
    assert.deepEqual(on.production.bilan, off.production.bilan);
    assert.deepEqual(on.production.dpgf, off.production.dpgf);
    assert.deepEqual(on.production.constats, off.production.constats);
    assert.deepEqual(on.production.ifc, off.production.ifc);
    assert.equal(on.production.empreinte, off.production.empreinte);
    const e0 = empreintes(off) as Record<string, string>, e1 = empreintes(on) as Record<string, string>;
    assert.equal(e1['dpgf.xlsx'], e0['dpgf.xlsx'], 'DPGF identique à l’octet');
    assert.ok(e0[NOM_FICHIER_IFC]);
    assert.equal(e1[NOM_FICHIER_IFC], e0[NOM_FICHIER_IFC], 'IFC identique à l’octet');
    for (const p of on.production.planches) assert.match(p.format, /^A[123] (paysage|portrait), 1\/(100|200|500|1000), \d+ × \d+ mm$/, p.format);
    for (const f of on.production.fichiers.filter((x) => x.nom.endsWith('.svg'))) {
      const svg = new TextDecoder().decode(f.octets);
      const [l, h] = dimensions(svg);
      assert.ok([[420, 297], [297, 420], [594, 420], [420, 594], [841, 594], [594, 841]].some(([a, b]) => a === l && b === h), `${f.nom} : ${l} × ${h}`);
      assert.match(svg, /échelle 1\/\d+ \(imprimer à 100 %, format A[123] (paysage|portrait)\)/);
    }
  }
});

test('bande du 19/12 redressée : rangée de bâtiments à l’HORIZONTALE sur une A1 paysage au 1/100, positions relatives réelles', () => {
  const on = produireLivrables({ proposition: BANDE(), livrables: ['plans'], emisLe: '2026-12-19', redresserPlans: true, formatIso: true });
  assert.ok(on.ok);
  if (!on.ok) return;
  assert.deepEqual(on.production.planches.map((p) => p.format), ['A3 paysage, 1/500, 420 × 297 mm', 'A1 paysage, 1/100, 841 × 594 mm', 'A1 paysage, 1/100, 841 × 594 mm']);
  // Rigidité : distances entre pièces sur la feuille = distances réelles × 10 (1/100), à l'arrondi près ; aucun bâtiment déplacé.
  const p = lirePropositionMission(BANDE())!;
  const t = terrainReuni(p);
  assert.ok(t.ok && t.terrain);
  const d = dossierDepuisProposition(p, { emisLe: '2026-12-19', redresserPlans: true, formatIso: true, reunir: () => (t.ok && t.terrain ? t.terrain.geo : null) });
  assert.ok(d.ok);
  if (!d.ok) return;
  const m = d.dossier.maquette;
  for (const niveau of [0, 1]) {
    const planche = d.dossier.planches.find((x) => x.niveau === niveau && x.libelle !== 'Plan de masse')!;
    const polys = [...planche.svg.matchAll(/<polygon points="([^"]+)" fill="#(?:faf6ee|e6edf5|eef5e6)" stroke="none"\/>/g)].map((x) => x[1].split(' ').map((c) => c.split(',').map(Number) as [number, number]));
    const pieces = m.pieces.filter((x) => x.niveau === niveau);
    assert.equal(polys.length, pieces.length);
    const reels: Pt[] = pieces.map((x) => x.polygone_m[0]), papier = polys.map((x) => x[0]);
    for (let i = 0; i < reels.length; i++) {
      for (let j = i + 1; j < reels.length; j++) {
        const dr = Math.hypot(reels[j][0] - reels[i][0], reels[j][1] - reels[i][1]) * 10, dp = Math.hypot(papier[j][0] - papier[i][0], papier[j][1] - papier[i][1]);
        assert.ok(Math.abs(dr - dp) < 0.05, `niveau ${niveau}, pièces ${i}-${j} : ${dr} ≠ ${dp}`);
      }
    }
    // Façades toujours d'équerre (traits horizontaux ou verticaux) ; flèche du nord tournée de l'angle retenu.
    for (const l of planche.svg.matchAll(/<line x1="([-\d.]+)" y1="([-\d.]+)" x2="([-\d.]+)" y2="([-\d.]+)"/g)) {
      const [x1, y1, x2, y2] = l.slice(1).map(Number);
      if (Math.hypot(x2 - x1, y2 - y1) < 3) continue;
      assert.ok(Math.abs(x1 - x2) < 0.05 || Math.abs(y1 - y2) < 0.05, l[0]);
    }
    assert.ok(planche.nordDeg !== undefined && Math.abs(planche.nordDeg) <= 90, `flèche du nord vers le haut de la feuille (${planche.nordDeg}°)`);
    // Tout le dessin dans la feuille (marges comprises).
    for (const pt of polys.flat()) assert.ok(pt[0] >= 20 && pt[0] <= 841 - 20 && pt[1] >= 20 && pt[1] <= 594 - 20 - 34, `${pt}`);
  }
  // Mêmes feuille ET même cadre pour tous les niveaux : planches superposables (même premier coin pour une pièce du RDC
  // et la pièce du R+1 qui la surmonte, s'il y en a une).
  const [rdc, r1] = d.dossier.planches.filter((x) => x.libelle !== 'Plan de masse');
  assert.deepEqual(rdc.feuille, r1.feuille);
  const pdf = pdfDesPlanches(d.dossier.planches.map((x) => ({ svg: x.svg, titre: x.libelle })), { titre: 'essai', bandeau: 'Plans de principe' });
  assert.deepEqual(pdf.ignores, {});
  const pages = [...new TextDecoder('latin1').decode(pdf.octets).matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)].map((x) => [Math.round(Number(x[1]) / 72 * 25.4), Math.round(Number(x[2]) / 72 * 25.4)]);
  assert.deepEqual(pages, [[420, 297], [841, 594], [841, 594]]);
});

test('bâtiment déjà « en ligne » à l’horizontale (bande à −40°) : on garde l’angle d’avant ; trop grand pour l’A1 → 1/200 dit dans le cartouche', () => {
  const on = produireLivrables({ proposition: BANDE(-40), livrables: ['plans'], emisLe: '2026-12-19', redresserPlans: true, formatIso: true });
  const avant = produireLivrables({ proposition: BANDE(-40), livrables: ['plans'], emisLe: '2026-12-19', redresserPlans: true });
  assert.ok(on.ok && avant.ok);
  if (!on.ok || !avant.ok) return;
  const nord = (r: typeof on) => r.ok ? [...new TextDecoder().decode(r.production.fichiers.find((f) => f.nom === 'plan-RDC.svg')!.octets).matchAll(/data-angle="([-\d.]+)"/g)].map((x) => x[1]) : [];
  assert.deepEqual(nord(on), nord(avant), 'même redressement qu’avant quand la rangée est déjà horizontale');
  // Plan de masse et planche de niveau isolés : un bâtiment de 100 × 60 m ne tient pas en A1 au 1/100 → A2 au 1/200.
  const grand = { titre: 'Grand', source: 'maquette' as const, niveaux: [{ niveau: 0, libelle: 'RDC', altitude_m: 0, hauteur_m: 2.5 }],
    pieces: [{ id: 'p', titre: 'Hall', fonction: 'hall', niveau: 0, surface_m2: 6000, polygone_m: [[0, 0], [100, 0], [100, 60], [0, 60]] as Pt[] }],
    ouvertures: [], escaliers: [], meubles: [], dalles: [{ niveau: 0, polygone_m: [[0, 0], [100, 0], [100, 60], [0, 60]] as Pt[] }],
    parcelle_m: [[-10, -10], [110, -10], [110, 70], [-10, 70]] as Pt[] };
  const pl = plancheNiveauSvg(grand, 0, { formatIso: true });
  assert.equal(libelleFeuille(pl.feuille!), 'A2 paysage, 1/200, 594 × 420 mm');
  assert.match(pl.svg, /échelle 1\/200 \(imprimer à 100 %, format A2 paysage\)/);
  assert.equal(libelleFeuille(planMasseSvg(grand, { formatIso: true }).feuille!), 'A3 paysage, 1/500, 420 × 297 mm');
  // Sans l'option : planche d'avant, à l'octet.
  assert.equal(plancheNiveauSvg(grand, 0, {}).svg, plancheNiveauSvg(grand, 0).svg);
  assert.equal(plancheNiveauSvg(grand, 0, {}).feuille, undefined);
});

test('par la requête HTTP : COPILOT_PLANCHES_FORMAT_ISO=actif (avec COPILOT_PLANS_REDRESSES) → formats ISO renvoyés à M08', async () => {
  const lire = (k: string) => (k === 'COPILOT_INTERRUPTEURS' ? `${INTERRUPTEUR_PLANS_REDRESSES}=actif,${INTERRUPTEUR_PLANCHES_FORMAT_ISO}=actif` : undefined);
  const r = await traiterPlans(requete({ user_id: USER, proposition: BANDE(), livrables: ['plans'], emis_le: '2026-12-19' }), {
    estService: () => true, deposer: async () => {}, lire,
  });
  assert.equal(r.status, 200);
  const j = await r.json() as { resultat: { planches: { libelle: string; format: string }[] } };
  // Ligne affichée par M08 : « - Rez-de-chaussée (A1 paysage, 1/100, 841 × 594 mm) » (format ≤ 40 caractères, lu tel quel).
  assert.deepEqual(j.resultat.planches.map((p) => `${p.libelle} (${p.format})`), [
    'Plan de masse (A3 paysage, 1/500, 420 × 297 mm)', 'Rez-de-chaussée (A1 paysage, 1/100, 841 × 594 mm)', 'R+1 (A1 paysage, 1/100, 841 × 594 mm)',
  ]);
  for (const p of j.resultat.planches) assert.ok(p.format.length <= 40);
});

// À VALIDER PAR ALBÉ (PMR-OUVERTURE-1) : chambre accessible « économe » par défaut — changent le plan du RDC (titres
// « accessible PMR », cloisons des chambres des logements désignés), le PDF qui le contient et la DPGF (une ligne de plus
// dans la feuille Constats ; quantités et prix identiques). Plan de masse et R+1 : inchangés. Avant : PMR-OUVERTURE-1.md.
const EMPREINTES_MEP60_OFF: Record<string, string> = {
  'plans-de-principe.pdf': 'b746ac83c0e95d5a', 'plan-de-masse.svg': '35d9150e5b58524f', 'plan-RDC.svg': 'dae4fe49babaaaf1', 'plan-R+1.svg': '619b9fd343573430', 'dpgf.xlsx': '13ca3c0f51af05af',
};
const EMPREINTES_MEP60_REDRESSE: Record<string, string> = {
  'plans-de-principe.pdf': '9ac650f7aa7810b1', 'plan-de-masse.svg': '35d9150e5b58524f', 'plan-RDC.svg': '4ad957a3c20efbda', 'plan-R+1.svg': 'a34645275d563a57', 'dpgf.xlsx': '13ca3c0f51af05af',
};
