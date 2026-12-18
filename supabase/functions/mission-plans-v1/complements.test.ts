// supabase/functions/mission-plans-v1/complements.test.ts — M10-M19-PERMIS-1 : livrables « pmr » (M10) et « permis »
// (M19) de mission-plans-v1. Proposition SYNTHÉTIQUE, dépôt simulé, aucun réseau.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test <ce fichier>
import assert from 'node:assert/strict';
import test from 'node:test';
import { traiterPlans, type DependancesPlans } from './logique.ts';
import { demandeComplements, lireSituations } from './complements.ts';
import { propositionEssai, USER_ESSAI } from '../_shared/permis/__fixtures__/propositionEssai.ts';

const requete = (corps: unknown, service = true) => new Request('https://x/functions/v1/mission-plans-v1', {
  method: 'POST', headers: { authorization: service ? 'Bearer cle' : 'Bearer jwt' }, body: JSON.stringify(corps),
});
function deps(): DependancesPlans & { depot: Map<string, { octets: Uint8Array; mime: string }> } {
  const depot = new Map<string, { octets: Uint8Array; mime: string }>();
  return { depot, estService: (r) => r.headers.get('authorization') === 'Bearer cle', deposer: async (chemin, octets, mime) => { depot.set(chemin, { octets, mime }); } };
}
const corps = (o: Record<string, unknown> = {}) => ({ user_id: USER_ESSAI, proposition: propositionEssai(), livrables: ['pmr'], emis_le: '2026-12-18T10:00:00.000Z', ...o });
type Res = { ok: boolean; raison?: string; resultat: Record<string, any> };

test('aiguillage : seuls « pmr » / « permis » passent par complements.ts ; réservé au serveur', async () => {
  assert.equal(demandeComplements(['plans', 'chiffrage']), false);
  assert.equal(demandeComplements(['pmr']), true);
  assert.equal(demandeComplements('pmr'), false);
  const d = deps();
  assert.equal((await traiterPlans(requete(corps(), false), d)).status, 401);
  const mele = await traiterPlans(requete(corps({ livrables: ['plans', 'pmr'] })), d);
  assert.equal(mele.status, 400);
  assert.deepEqual(await mele.json(), { ok: false, raison: 'livrables pmr / permis à demander seuls' });
  assert.equal(d.depot.size, 0);
});

test('pmr : même dessin que les plans de M08 (même empreinte), contrôle et PDF déposé dans missions/permis', async () => {
  const d = deps();
  const plans = (await (await traiterPlans(requete(corps({ livrables: ['plans'] })), d)).json()) as Res;
  const r = await traiterPlans(requete(corps()), d);
  assert.equal(r.status, 200);
  const j = (await r.json()) as Res;
  assert.equal(j.resultat.empreinte, plans.resultat.empreinte, 'le contrôle porte sur les plans livrés par M08');
  assert.equal(j.resultat.pmr.version, 'pmr-principe/1');
  assert.ok(j.resultat.pmr.points.some((p: { id: string; statut: string }) => p.id === 'escalier_giron' && p.statut === 'conforme')); // À VALIDER PAR ALBÉ (ESCALIER-1) : non_conforme avant (giron 27 cm)
  assert.equal(j.resultat.permis, undefined);
  assert.equal(j.resultat.fichiers.length, 1);
  const f = j.resultat.fichiers[0];
  assert.equal(f.chemin, `${USER_ESSAI}/missions/permis/${String(j.resultat.empreinte).replace(/[^0-9a-z_-]/gi, '-')}/controle-pmr.pdf`);
  const dep = d.depot.get(f.chemin)!;
  assert.equal(dep.mime, 'application/pdf');
  assert.equal(new TextDecoder().decode(dep.octets.slice(0, 5)), '%PDF-');
  assert.equal(dep.octets.length, f.octets);
});

test('permis : dossier préparatoire en PDF, servitudes relevées lues sans confiance, plus un refus motivé', async () => {
  assert.deepEqual(lireSituations({ abords_mh: 'constate', site: 'oui', ppr: 42 }), { abords_mh: 'constate', site: 'non_verifie', spr: 'non_verifie', ppr: 'non_verifie' });
  const d = deps();
  const r = await traiterPlans(requete(corps({ livrables: ['permis'], permis: { zone: 'UC', hauteur_max_m: 7, emprise_max_m2: 939, situations: { abords_mh: 'constate', site: 'constate', spr: 'non_constate', ppr: 'constate' }, perspective: true } })), d);
  assert.equal(r.status, 200);
  const j = (await r.json()) as Res;
  const p = j.resultat.permis;
  assert.equal(p.version, 'permis-preparatoire/1');
  assert.match(p.alertes.join(' '), /architecte des Bâtiments de France/);
  assert.match(p.alertes.join(' '), /prévention des risques/);
  assert.equal(p.architecte.obligatoire, true);
  assert.match(p.pieces.find((x: { code: string }) => x.code === 'PC6').prepare, /M14/);
  const f = j.resultat.fichiers.find((x: { livrable: string }) => x.livrable === 'permis');
  assert.equal(f.nom, 'pieces-preparatoires-permis.pdf');
  assert.ok(f.pages >= 4, 'texte + coupe + plan de masse');
  // Proposition illisible : refus motivé, rien déposé.
  const d2 = deps();
  const k = await traiterPlans(requete(corps({ livrables: ['permis'], proposition: { version: 'autre' } })), d2);
  assert.equal(k.status, 422);
  assert.equal(d2.depot.size, 0);
});
