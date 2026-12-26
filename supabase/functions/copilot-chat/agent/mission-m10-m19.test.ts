// supabase/functions/copilot-chat/agent/mission-m10-m19.test.ts — M10-M19-PERMIS-1 : exécutants M10 « Contrôle PMR » et
// M19 « Pièces préparatoires au permis ». Proposition SYNTHÉTIQUE ; mission-plans-v1 appelé EN MÉMOIRE (traiterPlans,
// dépôt simulé) : chaîne complète sans réseau.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test <ce fichier>
import assert from 'node:assert/strict';
import test from 'node:test';
import type { CodeModule } from '../../_shared/billing/catalogue.ts';
import { moduleMission } from '../../_shared/billing/catalogue.ts';
import { PanneModule, type ContexteExecution, type ResultatModule } from '../../_shared/mission-carte/execution.ts';
import { traiterPlans } from '../../mission-plans-v1/logique.ts';
import { produireLivrables } from '../../mission-plans-v1/production.ts';
import { propositionEssai, USER_ESSAI } from '../../_shared/permis/__fixtures__/propositionEssai.ts';
import {
  executeurM10, executeurM19, executeursPermis, INTERRUPTEUR_MISSION_M10, INTERRUPTEUR_MISSION_M19, lireComplements, raisonPermisImpossible,
  situationsDeM03, type ProduireComplements,
} from './mission-m10-m19.ts';
import { executeursReels, modulesImpossiblesServeur, type AppelerOutil } from './mission-carte-reels.ts';

const env = (noms: readonly string[], liste?: string) => (k: string) => (k === 'COPILOT_INTERRUPTEURS' ? liste : noms.includes(k) ? 'actif' : undefined);
const PLANS = ['COPILOT_M07_MAQUETTE', 'COPILOT_MAQUETTE_3D', 'COPILOT_MISSION_M08', 'COPILOT_MISSION_PLANS_MAQUETTE'];
const ETEINT = env(PLANS);
const ALLUME = env(PLANS, `${INTERRUPTEUR_MISSION_M10}, ${INTERRUPTEUR_MISSION_M19}`);
const aucunOutil: AppelerOutil = async (nom) => ({ status: 'error', message: `outil indisponible dans le test (${nom})` });

const depot = new Map<string, Uint8Array>();
const enMemoire: ProduireComplements = async (d) => {
  const r = await traiterPlans(new Request('https://x/functions/v1/mission-plans-v1', {
    method: 'POST', headers: { authorization: 'Bearer cle' },
    body: JSON.stringify({ user_id: d.userId, proposition: d.proposition, livrables: d.livrables, emis_le: d.emisLe, ...(d.permis ? { permis: d.permis } : {}) }),
  }), { estService: () => true, deposer: async (c, o) => { depot.set(c, o); } });
  const j = await r.json() as { ok: boolean; resultat?: unknown; raison?: string };
  return j.ok ? { ok: true, resultat: j.resultat } : { ok: false, raison: j.raison ?? '?' };
};
const OPT = { userId: USER_ESSAI, produire: enMemoire, horloge: () => Date.UTC(2026, 11, 18, 10) };

const proposition = propositionEssai();
const p0 = produireLivrables({ proposition, livrables: ['plans'], emisLe: '2026-12-18' });
if (!p0.ok) throw new Error(p0.raison);
const EMPREINTE = p0.production.empreinte;
const livre = (donnees: Record<string, unknown>, blocs: unknown[] = [{ type: 'texte', markdown: 'fictif', resume: 'fictif' }]): ResultatModule => ({ blocs: blocs as never, artefacts: ['fictif'], donnees });
const BLOC_M03 = {
  type: 'contraintes_reglementaires', zone: 'UC', document: 'PLU', statutGlobal: 'indicatif', messageStatut: '', regles: [], nonResolues: [], dateConsultation: '2026-12-18',
  risques: [
    { libelle: 'Abords de monuments historiques, sites, SPR (avis de l’ABF)', valeur: 'Servitude patrimoniale publiée : AC1 — Église ; AC2 — Site inscrit.', statut: 'constate', source: 'GPU' },
    { libelle: 'Plan de prévention du risque inondation (PPRI)', valeur: 'Le point testé est situé DANS le périmètre.', statut: 'constate', source: 'Géorisques' },
    { libelle: 'Plan de prévention des risques technologiques (PPRT)', valeur: 'Aucun.', statut: 'non_constate', source: 'Géorisques' },
  ],
};
function livres(o: { m08?: Record<string, unknown> | null; m10?: boolean } = {}): Map<CodeModule, ResultatModule> {
  const m = new Map<CodeModule, ResultatModule>([
    ['M03', livre({ zone: 'UC', hauteur_max_m: 7, emprise_max_m2: 939 }, [BLOC_M03])],
    ['M07', livre({ maquette_3d: { proposition } })],
  ]);
  if (o.m08 !== null) m.set('M08', livre({ plans: o.m08 ?? { travail_id: `maquette:${EMPREINTE}`, planches: 3, source: 'maquette_proposee' } }));
  if (o.m10) m.set('M10', livre({ pmr: {} }));
  return m;
}
const ctx = (l: Map<CodeModule, ResultatModule>): ContexteExecution => ({ ligne: {} as never, livres: l, montrerPartiel: async () => undefined });
const md = (r: ResultatModule) => r.blocs.filter((b) => b.type === 'texte').map((b) => (b as { markdown: string }).markdown).join('\n');

test('interrupteurs éteints : aucun exécutant, aucun module « impossible » ajouté (M10 / M19 restent « bientôt »)', () => {
  assert.equal(moduleMission('M10')?.statutOffre, 'bientot', 'la grille n’est pas changée par ce lot');
  assert.equal(moduleMission('M19')?.statutOffre, 'bientot');
  assert.deepEqual(executeursPermis(ETEINT, OPT), {});
  assert.deepEqual(executeursPermis(env([], `${INTERRUPTEUR_MISSION_M10}, ${INTERRUPTEUR_MISSION_M19}`), OPT), {}, 'inerte sans les plans de la maquette proposée');
  const e0 = executeursReels({ appeler: aucunOutil, adresse: null, lire: ETEINT });
  assert.ok(!('M10' in e0) && !('M19' in e0));
  const e1 = executeursReels({ appeler: aucunOutil, adresse: null, lire: ALLUME, plansMaquette: { userId: USER_ESSAI } });
  assert.equal(typeof e1.M10, 'function', 'allumé par la liste COPILOT_INTERRUPTEURS');
  assert.equal(typeof e1.M19, 'function');
  const sv = { urbanisme: true, risques: true, dvf: true };
  assert.deepEqual(modulesImpossiblesServeur(sv, ALLUME), modulesImpossiblesServeur(sv, ETEINT));
  assert.ok(!modulesImpossiblesServeur(sv, ALLUME).some((x) => x.code === 'M10' || x.code === 'M19'));
});

test('« impossible ici » quand la grille les ouvrira : interrupteur, plans de la maquette proposée, amont indisponible', () => {
  assert.equal(raisonPermisImpossible('M10', new Map(), ETEINT), 'contrôle PMR pas encore ouvert sur ce serveur');
  assert.equal(raisonPermisImpossible('M19', new Map(), ETEINT), 'pièces préparatoires au permis pas encore ouvertes sur ce serveur');
  assert.match(raisonPermisImpossible('M10', new Map(), env([], INTERRUPTEUR_MISSION_M10))!, /plans de principe tirés de la maquette proposée/);
  assert.equal(raisonPermisImpossible('M10', new Map(), ALLUME), null);
  assert.match(raisonPermisImpossible('M19', new Map([['M10', 'x']]), ALLUME)!, /^dépend de Contrôle PMR, indisponible$/);
});

test('M10 : tableau point par point avec la valeur mesurée, réserve, PDF ; jamais de verdict global', async () => {
  const r = await executeurM10(OPT)(ctx(livres()));
  const t = md(r);
  assert.match(t, /\| Point \| Exigence \(texte\) \| Mesuré sur le plan \| Résultat \|/);
  // À VALIDER PAR ALBÉ (ESCALIER-1) : giron 28 cm (16 marches), conforme ; ≈ 27 cm non conforme avant.
  assert.match(t, /Escalier commun — giron .*≈ 28 cm.*\| conforme \|/);
  assert.match(t, /aucun verdict global/);
  assert.match(t, /contrôleur technique ou un architecte/);
  assert.doesNotMatch(t, /projet (est )?conforme|bâtiment (est )?conforme/i);
  const docs = r.blocs.find((b) => b.type === 'liste_documents') as unknown as { documents: { format: string; media: { chemin: string } }[] };
  assert.equal(docs.documents[0].format, 'PDF');
  assert.ok(depot.has(docs.documents[0].media.chemin));
  // À VALIDER PAR ALBÉ (ESCALIER-1 + PMR-ARTICLES-1, fusion MEP 59) : ≥ 2 avant (hauteur de marche et giron) ; l'escalier
  // est conforme. À VALIDER PAR ALBÉ (PMR-OUVERTURE-1) : 1 point non conforme avant (la chambre de l'unité de vie) ; avec
  // la chambre accessible « économe » par défaut (A01, B01 : 2,85 × 4,20 m), 0 point non conforme.
  assert.equal((r.donnees!.pmr as { compte: { non_conforme: number } }).compte.non_conforme, 0);
  assert.match(t, /\| Chambre de l’unité de vie \|[^\n]*A01, B01[^\n]*\| conforme \|/);
  assert.match(t, /Escalier commun — hauteur des marches[^\n]*16,9 cm[^\n]*\| conforme \|/);
});

test('M10 : pannes AVANT affichage (remboursé) — M08 absent, plans du service moteur, plans changés, réponse illisible', async () => {
  const panne = async (l: Map<CodeModule, ResultatModule>, o = OPT) => { await assert.rejects(executeurM10(o)(ctx(l)), (e: unknown) => e instanceof PanneModule); };
  await panne(livres({ m08: null }));
  await panne(livres({ m08: { travail_id: 'abc', planches: 2 } }));
  await panne(livres({ m08: { travail_id: 'maquette:fnv1a32-00000000', source: 'maquette_proposee' } }));
  await panne(livres(), { ...OPT, produire: async () => ({ ok: true, resultat: { empreinte: EMPREINTE, pmr: { points: 'x' } } }) });
  await panne(livres(), { ...OPT, produire: async () => ({ ok: false, raison: 'service des plans injoignable' }) });
  assert.equal(lireComplements({ empreinte: EMPREINTE, pmr: { points: [{ theme: 'x', mesure: 'y', statut: 'conforme' }] }, fichiers: [{ livrable: 'pmr', nature: 'pdf', chemin: `autre-user/missions/permis/x/a.pdf`, octets: 3, sha256: 'a'.repeat(64) }] }, USER_ESSAI)!.fichiers.length, 0, 'fichier hors du dossier du propriétaire ignoré');
});

test('M19 : servitudes de M03 relevées (AC1, AC2, PPRI), avis de l’ABF signalé, architecte, pièces et PDF', async () => {
  assert.deepEqual(situationsDeM03({ livres: livres() }), { abords_mh: 'constate', site: 'constate', spr: 'non_constate', ppr: 'constate' });
  assert.deepEqual(situationsDeM03({ livres: new Map() }), { abords_mh: 'non_verifie', site: 'non_verifie', spr: 'non_verifie', ppr: 'non_verifie' });
  await assert.rejects(executeurM19(OPT)(ctx(livres())), /M10/);
  const r = await executeurM19(OPT)(ctx(livres({ m10: true })));
  const t = md(r);
  assert.match(t, /aucun formulaire Cerfa n’est rempli au nom du demandeur/);
  assert.match(t, /architecte des Bâtiments de France/);
  assert.match(t, /prévention des risques/);
  assert.match(t, /OBLIGATOIRE.*R\.431-2/);
  assert.match(t, /personne morale/);
  for (const code of ['PC1', 'PC2', 'PC3', 'PC4', 'PC5', 'PC6', 'PC7', 'PC8', 'PC16-1']) assert.match(t, new RegExp(`\\| ${code} — `), code);
  assert.match(t, /\| PC2 — Plan de masse \| R\.431-9 \| brouillon Mimmoza/);
  assert.match(t, /\| PC5 — .* \| à fournir \|/);
  assert.match(t, /service-public\.gouv\.fr \(fiche F1986\)/);
  const docs = r.blocs.find((b) => b.type === 'liste_documents') as unknown as { documents: { titre: string; media: { chemin: string } }[] };
  assert.match(docs.documents[0].media.chemin, /\/missions\/permis\/.*\/pieces-preparatoires-permis\.pdf$/);
  assert.equal((r.donnees!.permis as { architecte_obligatoire: boolean }).architecte_obligatoire, true);
});
