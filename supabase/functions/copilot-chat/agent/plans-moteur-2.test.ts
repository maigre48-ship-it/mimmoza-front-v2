// supabase/functions/copilot-chat/agent/plans-moteur-2.test.ts
// PLANS-MOTEUR-2 — M08 / M12a / M12b tirés de la maquette PROPOSÉE par M07 (interrupteur COPILOT_MISSION_PLANS_MAQUETTE,
// éteint par défaut), calcul dans la fonction mission-plans-v1 (appelée ici EN PROCESSUS : son traitement HTTP réel,
// dépôt simulé en mémoire). Aucun réseau : cadastre simulé, sorties d'outils FICTIVES.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test <ce fichier>
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import type { CodeModule } from '../../_shared/billing/catalogue.ts';
import { validerBloc } from '../../_shared/conversation/blocs.ts';
import { PanneModule, type ContexteExecution, type ResultatModule } from '../../_shared/mission-carte/execution.ts';
import type { Chercher } from '../../_shared/mission-carte/parcelle-cadastrale.ts';
import { raisonLivrableImpossible } from '../../_shared/mission-file/livrablesMoteur.ts';
import type { ControleCoutTravaux } from '../../_shared/finance/controleCoutTravaux.ts';
import { VERSION_CHIFFRES } from '../../_shared/urbanisme/chiffres.ts';
import { traiterPlans } from '../../mission-plans-v1/logique.ts';
import { executeursLivrablesMoteur, executeursReels, modulesImpossiblesServeur, type AppelerOutil } from './mission-carte-reels.ts';
import { executeurM07Maquette } from './mission-m07-maquette.ts';
import { executeurM08 } from './mission-m08.ts';
import { executeurM09 } from './mission-m09.ts';
import { executeurM12a, executeurM12b } from './mission-m12.ts';
import {
  INTERRUPTEUR_PLANS_MAQUETTE, LOGEMENTS_MAX_PLANS, MENTION_CHIFFRAGE, MENTION_PLANS, NIVEAUX_MAX_PLANS, PREFIXE_TRAVAIL_MAQUETTE,
  chiffrageAuBareme, executeursPlansMaquette, lireResultatPlans, plansMaquetteActive, produirePlansDistant, type ProduirePlans,
} from './mission-plans-maquette.ts';
import { LOGEMENTS_MAX_DOSSIER, NIVEAUX_MAX_DOSSIER } from '../../../../src/lib/maquette3d-bim/dossierProposition.ts';
import { entreeDepuisPropositionMission, lirePropositionMission } from '../../../../src/lib/maquette3d/convergence.ts';
import { proposerPlan } from '../../../../src/lib/maquette3d/planPropose.ts';
import { quantifierMaquette } from '../../../../src/lib/maquette3d-bim/quantitatifMaquette.ts';
import { chiffrerMaquette } from '../../../../src/lib/maquette3d-bim/chiffrageMaquetteBim.ts';
import { ASSIETTE_ASCAIN } from '../../../../src/lib/maquette3d/__fixtures__/convergence-3d/ascain.ts';

const USER = '0b6f1c2e-3d4a-4b5c-8d9e-0f1a2b3c4d5e';
const IDU = '64065000AI0002';
const T0 = Date.UTC(2026, 11, 17, 10, 0, 0);
const env = (noms: readonly string[]) => (k: string) => (noms.includes(k) ? 'actif' : undefined);
const BASE = ['COPILOT_M07_MAQUETTE', 'COPILOT_MAQUETTE_3D', 'COPILOT_MISSION_M08', 'COPILOT_MISSION_M09', 'COPILOT_MISSION_M12'];
const ETEINT = env(BASE);
const ALLUME = env([...BASE, INTERRUPTEUR_PLANS_MAQUETTE]);
const source = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8');

/** Cadastre simulé : l'assiette d'Ascain (2 349 m², fixture CONVERGENCE-3D) en WGS84, une seule parcelle. */
function cadastre(): Chercher {
  const lon0 = -1.58, lat0 = 43.31, kx = 111_320 * Math.cos((lat0 * Math.PI) / 180), ky = 110_574;
  const anneau = [...ASSIETTE_ASCAIN, ASSIETTE_ASCAIN[0]].map(([x, y]) => [lon0 + x / kx, lat0 + y / ky]);
  return (async () => ({ ok: true, status: 200, json: async () => ({ features: [{ type: 'Feature', geometry: { type: 'Polygon', coordinates: [anneau] }, properties: { idu: IDU, nom_com: 'Ascain', contenance: 2349, section: 'AI', numero: '0002' } }] }) })) as Chercher;
}
const SRC = { document: 'PLU d’Ascain', article: 'UC 10', page: 42, extrait: 'fictif', lien: null };
const CHIFFRES = {
  version: VERSION_CHIFFRES, mention: 'fictif', non_chiffres: [],
  hauteur_max_m: { valeur: 7, source: SRC, origine: 'regle_extraite', reserves: [], reference: 'egout', mesure_citee: '7 m à l’égout' },
  niveaux_max: null, emprise_max_pct: { valeur: 40, source: SRC, origine: 'regle_extraite', reserves: [] }, recul_voie_m: null,
  recul_limites_m: { valeur: 3, type: 'fixe', formule: null, prospect: null, mesure: null, source: SRC, origine: 'regle_extraite', reserves: [] },
  cos: null, pleine_terre_pct: { valeur: 35, source: SRC, origine: 'regle_extraite', reserves: [] },
};
const livre = (donnees: Record<string, unknown>): ResultatModule => ({ blocs: [{ type: 'texte', markdown: 'fictif', resume: 'fictif' }], artefacts: ['fictif'], donnees });
const livresAmont = (logements = 12) => new Map<CodeModule, ResultatModule>([
  ['M01', livre({ idu: IDU, commune: 'Ascain', code_insee: '64065', lat: 43.31, lng: -1.58, contenance_m2: 2349, adresse: 'Ascain' })],
  ['M03', livre({ hauteur_max_m: 7, emprise_max_m2: 939, surface_terrain_m2: 2349, chiffres: CHIFFRES, niveaux: 2 })],
  ['M06', livre({ sdp_m2: 1095, shab_m2: 855, logements, niveaux_lus: 2, niveaux: 2 })],
]);
const ctx = (livres: Map<CodeModule, ResultatModule>, prealable?: Record<string, unknown>): ContexteExecution =>
  ({ ligne: {} as never, livres, montrerPartiel: async () => undefined, ...(prealable ? { prealable } : {}) });

/** Mission jusqu'à M07 (maquette proposée, exécutant réel). */
async function jusquaM07(logements = 12): Promise<Map<CodeModule, ResultatModule>> {
  const l = livresAmont(logements);
  l.set('M07', await executeurM07Maquette(cadastre())(ctx(l)));
  return l;
}

/** mission-plans-v1 en processus : client HTTP réel (produirePlansDistant) → traitement HTTP réel → dépôt en mémoire. */
function service() {
  const depot = new Map<string, { octets: Uint8Array; mime: string }>();
  const appels: string[][] = [];
  const fetchLocal = (async (url: string, init: RequestInit) => {
    const corps = JSON.parse(String(init.body)) as { livrables: string[] };
    appels.push(corps.livrables);
    return traiterPlans(new Request(url, init), {
      estService: (r) => r.headers.get('authorization') === 'Bearer cle-de-service-de-test-0123456789',
      deposer: async (chemin, octets, mime) => { depot.set(chemin, { octets, mime }); },
    });
  }) as unknown as typeof fetch;
  const produire = produirePlansDistant({ url: 'https://projet.supabase.co/', cle: 'cle-de-service-de-test-0123456789', fetch: fetchLocal });
  return { depot, appels, produire };
}

/** Vue BIM du site sur la MÊME proposition : planPropose → quantitatif → chiffrage (département 64). */
function vueBim(proposition: unknown, meubles: { meubles?: never[] } = {}) {
  const p = lirePropositionMission(proposition)!;
  const r = proposerPlan(entreeDepuisPropositionMission(p));
  assert.ok(r.ok);
  return { maquette: r.maquette, chiffrage: chiffrerMaquette(quantifierMaquette(r.maquette, meubles), { departement: '64' }) };
}

test('interrupteur : éteint par défaut ; « actif » seulement ; inerte sans M07 « maquette proposée »', () => {
  assert.equal(plansMaquetteActive(() => undefined), false);
  assert.equal(plansMaquetteActive(env([INTERRUPTEUR_PLANS_MAQUETTE])), false, 'sans M07 maquette proposée');
  assert.equal(plansMaquetteActive((k) => (k === INTERRUPTEUR_PLANS_MAQUETTE ? 'oui' : ETEINT(k))), false);
  assert.equal(plansMaquetteActive(ALLUME), true);
  assert.equal(plansMaquetteActive((k) => (k === 'COPILOT_INTERRUPTEURS' ? `${BASE.join(',')},${INTERRUPTEUR_PLANS_MAQUETTE}` : undefined)), true);
  // Constantes recopiées, testées égales.
  assert.equal(LOGEMENTS_MAX_PLANS, LOGEMENTS_MAX_DOSSIER);
  assert.equal(NIVEAUX_MAX_PLANS, NIVEAUX_MAX_DOSSIER);
  assert.match(source('./mission-m13-chiffrage.ts'), new RegExp(`const PREFIXE_TRAVAIL_MAQUETTE = '${PREFIXE_TRAVAIL_MAQUETTE}';`));
});

test('éteint : exécutants, modules impossibles et raisons STRICTEMENT ceux d’avant (mêmes fonctions, mêmes textes)', () => {
  const oui = (k: string) => (k === INTERRUPTEUR_PLANS_MAQUETTE ? 'oui' : ETEINT(k));
  for (const lire of [ETEINT, oui]) {
    const e = executeursLivrablesMoteur(lire, { userId: USER });
    assert.equal(e.M08, executeurM08);
    assert.equal(e.M09, executeurM09);
    assert.equal(e.M12a, executeurM12a);
    assert.equal(e.M12b, executeurM12b);
    const r = executeursReels({ appeler: async () => ({ status: 'error' }), adresse: null, lire, plansMaquette: { userId: USER } });
    assert.equal(r.M08, executeurM08);
    assert.equal(r.M12a, executeurM12a);
    for (const code of ['M08', 'M09', 'M12a', 'M12b'] as const) {
      assert.equal(raisonLivrableImpossible(code, lire), 'plans, IFC et DPGF demandent la maquette du service moteur : M07 livre ici la maquette 3D proposée par Mimmoza');
    }
    assert.equal(JSON.stringify(modulesImpossiblesServeur({ urbanisme: true, risques: true, dvf: true }, lire)), JSON.stringify(modulesImpossiblesServeur({ urbanisme: true, risques: true, dvf: true }, ETEINT)));
  }
  assert.deepEqual(executeursLivrablesMoteur(() => undefined), {});
});

test('allumé : M08 / M12a / M12b « possibles ici » ; M09 (IFC) reste au service moteur', () => {
  for (const code of ['M08', 'M12a', 'M12b'] as const) assert.equal(raisonLivrableImpossible(code, ALLUME), null);
  assert.equal(raisonLivrableImpossible('M09', ALLUME), 'plans, IFC et DPGF demandent la maquette du service moteur : M07 livre ici la maquette 3D proposée par Mimmoza');
  const e = executeursLivrablesMoteur(ALLUME, { userId: USER });
  assert.notEqual(e.M08, executeurM08);
  assert.equal(e.M09, executeurM09);
  assert.notEqual(e.M12a, executeurM12a);
});

test('BOUT EN BOUT Ascain, 12 logements : M07 (proposition) → M12a, montants IDENTIQUES à la vue BIM au centime ; M08 PDF ; M12b XLSX', async () => {
  const livres = await jusquaM07();
  const proposition = (livres.get('M07')!.donnees!.maquette_3d as { proposition: unknown }).proposition;
  const s = service();
  const ex = executeursReels({ appeler: async () => ({ status: 'error' }), adresse: null, lire: ALLUME, chercherCadastre: cadastre(), plansMaquette: { userId: USER, produire: s.produire, horloge: () => T0 } });

  // M12a : chiffrage par lot, aucun fichier déposé.
  const a = await ex.M12a!(ctx(livres));
  assert.deepEqual(s.appels, [['chiffrage']]);
  assert.equal(s.depot.size, 0);
  const ch = a.donnees!.chiffrage as { travail_id: string; total_ht: number; corps_etat: { lot: string; montant_ht: number }[]; precision: string; niveau: string };
  const vue = vueBim(proposition).chiffrage;
  assert.equal(Math.round(ch.total_ht * 100), Math.round(vue.totalHT * 100), 'total HT au centime');
  const parLotVue = new Map(vue.lots.filter((l) => (l.montantHT ?? 0) !== 0).map((l) => [l.code, Math.round(l.montantHT! * 100)]));
  assert.deepEqual(new Map(ch.corps_etat.map((l) => [l.lot, Math.round(l.montant_ht * 100)])), parLotVue, 'chaque lot au centime');
  assert.equal(ch.total_ht, 1_599_341.19, 'Ascain 12 logements R+1 (64) : total après COLLECTIF-1 (chiffré comme un collectif ; 1 404 292,47 avant)');
  assert.ok(chiffrageAuBareme(ch.travail_id));
  assert.equal(ch.precision, '±20 %');
  assert.equal(ch.niveau, 'esquisse');
  const mdA = (a.blocs[0] as { markdown: string }).markdown;
  assert.ok(mdA.includes(MENTION_CHIFFRAGE));
  assert.match(mdA, /\| \*\*Total travaux \(hors aléas\)\*\* \| \*\*1 599 341 € HT\*\* \| 100,0 % \|/);
  assert.doesNotMatch(mdA, /moteur|Studio/i, 'ni « moteur » ni « Studio » nommés au client');

  // Meubles posés comme sur /maquette-3d : même montant (PLANS-MOTEUR-1 : écart mesuré 0 €). Module du site chargé à la
  // demande (imports sans extension : résolus par crochets-tests.mjs sous Node).
  try {
    const { amenagerAutomatiquement } = await import('../../../../src/lib/maquette3d/amenagementAuto.ts');
    const { CATALOGUE_INTEGRE } = await import('../../../../src/lib/maquette3d/catalogue.ts');
    const m = vueBim(proposition).maquette;
    const meubles = amenagerAutomatiquement(m, [], CATALOGUE_INTEGRE).meubles;
    const avecMeubles = chiffrerMaquette(quantifierMaquette({ ...m, meubles }, { meubles, catalogue: CATALOGUE_INTEGRE }), { departement: '64' });
    assert.equal(Math.round(avecMeubles.totalHT * 100), Math.round(ch.total_ht * 100), 'vue BIM meublée : même total au centime');
  } catch (e) {
    if (e instanceof assert.AssertionError) throw e;
    console.log('[plans-moteur-2] vue BIM meublée non vérifiée ici (module du site non chargeable) :', e instanceof Error ? e.message : e);
  }

  // M08 : un PDF (planches) + SVG d'aperçu, dans le dossier du propriétaire ; artefact = empreinte du fichier.
  const p8 = await ex.M08!(ctx(livres));
  const pdf = [...s.depot].find(([c]) => c.endsWith('/plans-de-principe.pdf'))!;
  assert.ok(pdf[0].startsWith(`${USER}/missions/plans-maquette/`));
  assert.equal(pdf[1].mime, 'application/pdf');
  assert.equal(new TextDecoder().decode(pdf[1].octets.slice(0, 8)), '%PDF-1.4');
  assert.ok([...s.depot.keys()].some((c) => c.endsWith('/plan-RDC.svg')) && [...s.depot.keys()].some((c) => c.endsWith('/plan-R+1.svg')));
  assert.match(p8.artefacts[0], new RegExp(`^bim-livrables:${USER}/missions/plans-maquette/fnv1a32-[0-9a-f]+/plans-de-principe\\.pdf#sha256=[0-9a-f]{16}$`));
  for (const [i, b] of p8.blocs.entries()) assert.equal(validerBloc(b, i).erreur, null, `bloc ${b.type}`);
  assert.deepEqual(p8.blocs.map((b) => b.type), ['texte', 'liste_documents', 'apercu_plan']);
  const md8 = (p8.blocs[0] as { markdown: string }).markdown;
  assert.ok(md8.includes(MENTION_PLANS));
  assert.match(md8, /- Plan de masse \(215 × 166 mm\)/);
  assert.deepEqual((p8.blocs[2] as unknown as { niveaux: { libelle: string }[] }).niveaux.map((n) => n.libelle), ['Rez-de-chaussée', 'R+1']);

  // M12b : mêmes montants + classeur XLSX.
  const b = await ex.M12b!(ctx(livres));
  const xlsx = [...s.depot].find(([c]) => c.endsWith('/dpgf.xlsx'))!;
  assert.equal(new TextDecoder().decode(xlsx[1].octets.slice(0, 2)), 'PK');
  assert.equal(xlsx[1].mime, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  const dp = b.donnees!.dpgf as { total_ht: number; fichiers: { format: string; chemin: string }[] };
  assert.equal(dp.total_ht, ch.total_ht);
  assert.deepEqual(dp.fichiers.map((f) => f.format), ['XLSX']);
  for (const [i, x] of b.blocs.entries()) assert.equal(validerBloc(x, i).erreur, null);
  assert.deepEqual(s.appels, [['chiffrage'], ['plans'], ['chiffrage', 'dpgf']], 'chaque module ne demande que SES fichiers');
});

test('M13 après M12a de la maquette : chiffrage repris (CHIFFRAGE-1) ET CONTRÔLÉ comme un ratio (il ne fait pas foi) ; chiffrage du moteur : rien de rejoué, comme avant', async () => {
  const livres = await jusquaM07();
  const s = service();
  const a = await executeursPlansMaquette({ userId: USER, produire: s.produire, horloge: () => T0 }).M12a(ctx(livres));
  const PRIX = { prix: { prixEurM2: 5200, base: 'HT', provenance: 'utilisateur', source: 'prix de vente HT au m² SHAB saisi par l’utilisateur (logements neufs)', ventes: null, perimetre: 'saisie' } };
  const m13 = executeursReels({ appeler: async (nom) => ({ status: 'error', message: `outil inattendu ${nom}` }) as never, adresse: null, coherence: false, urbaMixite: false, m13Chiffrage: true, chiffrageControle: true, lire: () => undefined }).M13!;
  const avecBareme = new Map(livres); avecBareme.set('M12a', a);
  const r = await m13(ctx(avecBareme, PRIX));
  const d = r.donnees as { cout_travaux?: { source: string; reference: string }; controle_cout?: ControleCoutTravaux };
  assert.equal(d.cout_travaux?.source, 'chiffrage_corps_etat');
  assert.match(d.cout_travaux!.reference, /^maquette:fnv1a32:[0-9a-f]+#chiffrage\.parLot$/);
  assert.ok(d.controle_cout, 'contrôle du coût des travaux présent');
  assert.ok(d.controle_cout!.marge?.au_central, 'marge rejouée au centre de la fourchette (estimation au barème : contrôlée)');
  const md = r.blocs.filter((x) => x.type === 'texte').map((x) => (x as { markdown: string }).markdown).join('\n');
  assert.match(md, /chiffrage par corps d’état de la maquette proposée \(M12, barème Mimmoza, précision ±20 %\) : c’est une estimation, contrôlée ici comme un ratio — elle ne fait pas foi sans ce contrôle/);
  assert.match(md, /DPGF de la maquette proposée, barème Mimmoza/);
  assert.match(md, /elle ne fait pas foi sans le contrôle du coût des travaux/);

  // Même chiffrage déclaré par le SERVICE MOTEUR (travail uuid) : comportement d'avant (fait foi, rien de rejoué).
  const ch = a.donnees!.chiffrage as Record<string, unknown>;
  const moteur = new Map(livres); moteur.set('M12a', { ...a, donnees: { chiffrage: { ...ch, travail_id: '11111111-2222-4333-8444-555555555555', non_chiffres: undefined, source: undefined } } });
  const r2 = await m13(ctx(moteur, PRIX));
  const d2 = r2.donnees as { cout_travaux?: { reference: string }; controle_cout?: ControleCoutTravaux };
  assert.match(d2.cout_travaux!.reference, /^moteur:11111111/);
  assert.equal(d2.controle_cout?.marge?.au_central, undefined, 'chiffrage du moteur : rien de rejoué (inchangé)');
  const md2 = r2.blocs.filter((x) => x.type === 'texte').map((x) => (x as { markdown: string }).markdown).join('\n');
  assert.doesNotMatch(md2, /ne fait pas foi/);
  assert.match(md2, /DPGF du service moteur/);
});

test('garde : > 40 logements, plusieurs parcelles, service en refus ou injoignable → panne AVANT affichage (remboursé), raison dite', async () => {
  const s = service();
  const ex = executeursPlansMaquette({ userId: USER, produire: s.produire, horloge: () => T0 });
  const l41 = await jusquaM07(41);
  await assert.rejects(ex.M08(ctx(l41)), (e: unknown) => e instanceof PanneModule && /M08 impossible ici : programme de 41 logements — au-delà de 40/.test(e.message));
  assert.equal(s.appels.length, 0, 'aucun appel du service au-delà de la garde');
  const l = await jusquaM07();
  const m07 = l.get('M07')!;
  const p = (m07.donnees!.maquette_3d as { proposition: Record<string, unknown> }).proposition;
  const deux = new Map(l); deux.set('M07', { ...m07, donnees: { maquette_3d: { ...(m07.donnees!.maquette_3d as object), proposition: { ...p, parcelles: [IDU, '64065000AI0001'] } } } });
  await assert.rejects(ex.M12a(ctx(deux)), (e: unknown) => e instanceof PanneModule && /M12a impossible ici : plusieurs parcelles/.test(e.message));
  const sansM07 = new Map(l); sansM07.delete('M07');
  await assert.rejects(ex.M12b(ctx(sansM07)), /la maquette proposée \(M07\) n’est pas livrée/);
  // Refus du calcul (8 niveaux demandés : garde du service) : raison relayée.
  const refus: ProduirePlans = async () => ({ ok: false, raison: '8 niveaux : au-delà de 7, les plans et la DPGF ne sont pas encore produits automatiquement' });
  await assert.rejects(executeursPlansMaquette({ userId: USER, produire: refus }).M08(ctx(l)), /M08 non produit : 8 niveaux : au-delà de 7/);
  // Service injoignable.
  const panne = produirePlansDistant({ url: 'https://x.supabase.co', cle: 'c'.repeat(30), fetch: (async () => { throw new TypeError('réseau'); }) as never });
  await assert.rejects(executeursPlansMaquette({ userId: USER, produire: panne }).M12a(ctx(l)), /M12a non produit : service des plans injoignable/);
  // Sans propriétaire connu : aucun dépôt possible.
  await assert.rejects(executeursPlansMaquette({ userId: null, produire: s.produire }).M08(ctx(l)), /session requise/);
});

test('réponse du service relue SANS confiance : fichier hors du dossier du propriétaire écarté, Σ lots ≠ total refusé', () => {
  const base = {
    empreinte: 'abc123', titre: 't', chiffrage: { niveau: 'esquisse', total_ht: 300, aleas_ht: null, precision: '±20 %', non_chiffres: [], corps_etat: [{ lot: '02', libelle: 'Gros œuvre', montant_ht: 200 }, { lot: '03', libelle: 'Charpente', montant_ht: 100 }] },
    fichiers: [
      { livrable: 'plans', nature: 'pdf', chemin: `${USER}/missions/plans-maquette/abc123/plans-de-principe.pdf`, octets: 10, sha256: 'a'.repeat(64) },
      { livrable: 'plans', nature: 'pdf', chemin: `autre-utilisateur/missions/plans-maquette/abc123/x.pdf`, octets: 10, sha256: 'a'.repeat(64) },
      { livrable: 'plans', nature: 'pdf', chemin: `${USER}/missions/plans-maquette/abc123/../x.pdf`, octets: 10, sha256: 'a'.repeat(64) },
      { livrable: 'dpgf', nature: 'xlsx', chemin: `${USER}/missions/plans-maquette/abc123/dpgf.pdf`, octets: 10, sha256: 'a'.repeat(64) },
    ],
  };
  assert.deepEqual(lireResultatPlans(base, USER)!.fichiers.map((f) => f.nom), ['plans-de-principe.pdf']);
  assert.equal(lireResultatPlans({ ...base, chiffrage: { ...base.chiffrage, total_ht: 400 } }, USER), null);
  assert.equal(lireResultatPlans({ ...base, empreinte: '../x' }, USER), null);
  assert.equal(lireResultatPlans(null, USER), null);
});
