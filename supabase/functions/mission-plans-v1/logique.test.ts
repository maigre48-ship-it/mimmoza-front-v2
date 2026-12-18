// supabase/functions/mission-plans-v1/logique.test.ts — PLANS-MOTEUR-2 : fonction réservée au serveur (plans / DPGF de la
// maquette proposée). Aucun réseau, dépôt simulé.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test <ce fichier>
import assert from 'node:assert/strict';
import test from 'node:test';
import { cheminFichier, dossierEmpreinte, sha256Hex, traiterPlans, type DependancesPlans } from './logique.ts';
import { MENTION_CHIFFRAGE_CLIENT, MENTION_PLANS_CLIENT, produireLivrables, sansStudio } from './production.ts';
import { ASSIETTE_ASCAIN } from '../../../src/lib/maquette3d/__fixtures__/convergence-3d/ascain.ts';

const USER = '0b6f1c2e-3d4a-4b5c-8d9e-0f1a2b3c4d5e';
const lon0 = -1.58, lat0 = 43.31, kx = 111_320 * Math.cos((lat0 * Math.PI) / 180), ky = 110_574;
const anneau = [...ASSIETTE_ASCAIN, ASSIETTE_ASCAIN[0]].map(([x, y]) => [lon0 + x / kx, lat0 + y / ky]);
const proposition = (o: Record<string, unknown> = {}) => ({
  version: 'm07-maquette/1', titre: 'Proposition Mimmoza — Ascain, parcelle 64065000AI0002', parcelles: ['64065000AI0002'], commune: 'Ascain', code_insee: '64065',
  parcelles_geo: [{ type: 'Feature', properties: { idu: '64065000AI0002' }, geometry: { type: 'Polygon', coordinates: [anneau] } }],
  regles: { hauteur_max_m: 7, point_mesure: 'egout', niveaux_max: null, emprise_sol_max_pct: 40, recul_voie_m: null, recul_limites_m: 3, pleine_terre_min_pct: 35, mixite_sociale_pct: null },
  programme: { nb_logements: 12, typologies: null, niveaux: null, nb_lls: null }, sources: [], ...o,
});
const requete = (corps: unknown, o: { methode?: string; service?: boolean } = {}) => new Request('https://x/functions/v1/mission-plans-v1', {
  method: o.methode ?? 'POST', headers: { authorization: o.service === false ? 'Bearer jwt-utilisateur' : 'Bearer cle' },
  ...(o.methode === 'GET' ? {} : { body: typeof corps === 'string' ? corps : JSON.stringify(corps) }),
});
function deps(o: { panne?: boolean } = {}): DependancesPlans & { depot: Map<string, { octets: Uint8Array; mime: string }> } {
  const depot = new Map<string, { octets: Uint8Array; mime: string }>();
  return {
    depot,
    estService: (r) => r.headers.get('authorization') === 'Bearer cle',
    deposer: async (chemin, octets, mime) => { if (o.panne) throw new Error('seau indisponible'); depot.set(chemin, { octets, mime }); },
  };
}
const corps = (o: Record<string, unknown> = {}) => ({ user_id: USER, proposition: proposition(), livrables: ['plans', 'chiffrage', 'dpgf'], emis_le: '2026-12-17T10:00:00.000Z', ...o });

test('réservée au serveur : sans clé de service → 401, rien de calculé ni déposé ; GET → 405', async () => {
  const d = deps();
  const r = await traiterPlans(requete(corps(), { service: false }), d);
  assert.equal(r.status, 401);
  assert.deepEqual(await r.json(), { ok: false, raison: 'appel réservé au serveur' });
  assert.equal(d.depot.size, 0);
  assert.equal((await traiterPlans(requete(null, { methode: 'GET' }), d)).status, 405);
});

test('entrées illisibles → 400 motivé', async () => {
  const d = deps();
  assert.deepEqual(await (await traiterPlans(requete('{pas du json'), d)).json(), { ok: false, raison: 'corps JSON illisible' });
  assert.deepEqual(await (await traiterPlans(requete(corps({ user_id: 'x/../y' })), d)).json(), { ok: false, raison: 'user_id absent ou illisible' });
  assert.deepEqual(await (await traiterPlans(requete(corps({ livrables: ['ifc'] })), d)).json(), { ok: false, raison: 'livrables absents' });
});

test('refus motivés (422, rien déposé) : proposition illisible, plusieurs parcelles, > 40 logements, 8 niveaux', async () => {
  const d = deps();
  const raison = async (c: unknown) => { const r = await traiterPlans(requete(c), d); assert.equal(r.status, 422); return ((await r.json()) as { raison: string }).raison; };
  assert.equal(await raison(corps({ proposition: { version: 'autre' } })), 'proposition de maquette (M07) illisible');
  const p2 = proposition({ parcelles: ['64065000AI0002', '64065000AI0001'], parcelles_geo: [proposition().parcelles_geo[0], proposition().parcelles_geo[0]] });
  // PLANS-MULTI-1 (À VALIDER PAR ALBÉ) : p2 porte DEUX FOIS le contour de AI0002 pour deux parcelles désignées — toujours
  // refusé, mais pour sa vraie raison (les parcelles contiguës sont désormais réunies, voir plans-multi-1.test.ts).
  assert.equal(await raison(corps({ proposition: p2 })), 'plusieurs parcelles : les contours reçus ne correspondent pas une à une aux parcelles désignées — le terrain ne peut pas être réuni, plans et DPGF non produits');
  assert.match(await raison(corps({ proposition: proposition({ programme: { nb_logements: 41, typologies: null, niveaux: null, nb_lls: null } }) })), /programme de 41 logements : au-delà de 40/);
  assert.match(await raison(corps({ proposition: proposition({ programme: { nb_logements: 12, typologies: null, niveaux: 8, nb_lls: null } }) })), /8 niveaux : au-delà de 7/);
  assert.equal(d.depot.size, 0);
});

test('Ascain : fichiers déposés dans le dossier du propriétaire, empreintes SHA-256 exactes, aucun octet dans la réponse ; déterministe', async () => {
  const d = deps();
  const r = await traiterPlans(requete(corps()), d);
  assert.equal(r.status, 200);
  const j = await r.json() as { ok: true; resultat: { empreinte: string; chiffrage: { total_ht: number }; fichiers: { nom: string; chemin: string; octets: number; sha256: string; nature: string }[]; mentions: string[]; seau: string } };
  assert.equal(j.resultat.seau, 'bim-livrables');
  assert.deepEqual(j.resultat.fichiers.map((f) => f.nom), ['plans-de-principe.pdf', 'plan-de-masse.svg', 'plan-RDC.svg', 'plan-R+1.svg', 'dpgf.xlsx']);
  for (const f of j.resultat.fichiers) {
    assert.equal(f.chemin, cheminFichier(USER, j.resultat.empreinte, f.nom));
    assert.ok(f.chemin.startsWith(`${USER}/missions/plans-maquette/${dossierEmpreinte(j.resultat.empreinte)}/`));
    const x = d.depot.get(f.chemin)!;
    assert.equal(x.octets.length, f.octets);
    assert.equal(await sha256Hex(x.octets), f.sha256);
  }
  assert.ok(!JSON.stringify(j).includes('"octets":{'), 'aucun contenu de fichier dans la réponse');
  assert.deepEqual(j.resultat.mentions.slice(0, 2), [MENTION_PLANS_CLIENT, MENTION_CHIFFRAGE_CLIENT]);
  assert.equal(j.resultat.chiffrage.total_ht, 1_599_341.19); // COLLECTIF-1 : 1 404 292,47 avant (chiffré comme une maison) ; 1 093 813,08 avant LOTS-TECHNIQUES-1
  // Même proposition → mêmes chemins, mêmes octets (redemander écrase à l'identique).
  const j2 = await (await traiterPlans(requete(corps()), deps())).json() as typeof j;
  assert.deepEqual(j2.resultat.fichiers, j.resultat.fichiers);
  // M12a : chiffrage seul, aucun fichier.
  const d3 = deps();
  const j3 = await (await traiterPlans(requete(corps({ livrables: ['chiffrage'] })), d3)).json() as typeof j;
  assert.deepEqual(j3.resultat.fichiers, []);
  assert.equal(d3.depot.size, 0);
});

test('dépôt impossible → 502 motivé (le module sera remboursé côté mission)', async () => {
  const r = await traiterPlans(requete(corps()), deps({ panne: true }));
  assert.equal(r.status, 502);
  assert.deepEqual(await r.json(), { ok: false, raison: 'dépôt des fichiers impossible : seau indisponible' });
});

test('production pure : le Studio n’est jamais nommé dans les textes livrés ; mentions dans le PDF et le classeur', () => {
  assert.equal(sansStudio('réseaux : longueur non déductible (le Studio suppose 17 m : hypothèse non reprise ici)'), 'réseaux : longueur non déductible');
  const r = produireLivrables({ proposition: proposition(), livrables: ['plans', 'dpgf'], emisLe: '2026-12-17' });
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.ok(!JSON.stringify([r.production.constats, r.production.chiffrage]).includes('Studio'));
  const pdf = r.production.fichiers.find((f) => f.nature === 'pdf')!;
  let s = ''; for (const b of pdf.octets) s += String.fromCharCode(b);
  assert.ok(s.includes('(Plans de principe \x97 non contractuels, \xe0 reprendre par un architecte) Tj'));
  assert.equal((s.match(/\/Type \/Page /g) ?? []).length, 3, 'plan de masse, RDC, R+1');
  const xlsx = new TextDecoder().decode(r.production.fichiers.find((f) => f.nature === 'xlsx')!.octets);
  assert.ok(xlsx.includes('Chiffrage estimatif au barème, précision ±20 %'));
  assert.ok(!xlsx.includes('Studio'));
  assert.deepEqual(produireLivrables({ proposition: proposition(), livrables: [], emisLe: '2026-12-17' }), { ok: false, raison: 'aucun livrable demandé' });
});
