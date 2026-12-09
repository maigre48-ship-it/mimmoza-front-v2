/* eslint-disable @typescript-eslint/no-explicit-any -- test : lecture libre des sorties JSON des outils (assertions sur des champs imbriqués) */
// supabase/functions/copilot-chat/agent/film-titre-1.test.ts
// FILM-TITRE-1 (08/12/2026) — le titre, la durée, le format et le nombre de plans ANNONCÉS par la carte « Scénario du
// film » (et par le message au modèle) sont toujours ceux du scénario RÉELLEMENT montré, interrupteur
// COPILOT_CHAINE_RENDUS allumé (scénarios préparés par FILM-1) comme éteint. Base en mémoire copiée de
// branchements-chat-2.test.ts (aucun réseau, aucune base).
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/agent/film-titre-1.test.ts
import * as na from 'node:assert/strict';
import { executerOutilDessinerBatiment } from './dessin-batiment.ts';
import { executerOutilStudio, type ConceptionLue, type DepotStudio, type EnvStudio, type PreparationLue } from './studio.ts';
import { accorderCarte, executerOutilProposerFilm, intentionAccordee, titreAccorde, type DepotFilms } from './studio-films.ts';
import { proposerScenarios, capacitesDepuisModele, lireBlocScenario, messageScenario } from '../../../../src/lib/studio/filmsChat.ts';
import { preparerFilm } from '../../../../src/lib/studio/film/filmDepuisChat.ts';
import { empreinteModele, type ModeleBatiment } from '../../../../src/lib/studio/modeleBatiment.ts';
import { messageReproduireModele, referenceModeleDuMessage } from '../../../../src/lib/studio/modeleBatimentMessage.ts';
import { descriptionDuMessage } from '../../../../src/lib/studio/descriptionBatiment.ts';
import { empreinteScenario, validerScenario, type ScenarioFilm } from '../../../../src/lib/studio/scenarioFilm.ts';
import type { TraceLue } from '../../../../src/lib/studio/chaineRendus/optionsChaine.ts';
globalThis.fetch = (() => { throw new Error('RÉSEAU INTERDIT EN TEST'); }) as typeof fetch;
const ok = (v: unknown, m?: string) => na.ok(v, m);
const eq = (a: unknown, b: unknown, m?: string) => na.deepStrictEqual(a, b, m);

const FX = JSON.parse(Deno.readTextFileSync(new URL('../../../../src/lib/studio/__fixtures__/vis34-ascain-ai0002.json', import.meta.url)));
const USER = '0d6f1a2b-0000-4000-8000-000000000001';
const CONV = '0113d281-835a-43af-9442-da7d4608c0a7';
type Travail = { id: string; user_id: string; conversation_id: string; type: string; statut: string; fiche: Record<string, unknown>; options: Record<string, unknown>; cree_le: string };

function base(o: { traces?: boolean } = {}) {
  const lignes: (PreparationLue & { ordre: number })[] = [];
  const messages: { texte: string; cree_le: string }[] = [];
  const sortiesModele: unknown[] = [];
  const sortiesFilm: Record<string, unknown>[] = [];
  const travaux: Travail[] = [];
  const traces: TraceLue[] = [];
  const reglages = { autorise: true as boolean | null, refuseCles: false };
  let ordre = 0;
  const depot = {
    conception: () => Promise.resolve(structuredClone(FX.conception) as ConceptionLue),
    derniereVersion: () => Promise.resolve(null),
    enregistrerPreparation: (_u: string, l: PreparationLue) => {
      const deja = lignes.find((x) => x.empreinte === l.empreinte);
      if (deja) { deja.conversation_id = l.conversation_id; deja.ordre = ++ordre; return Promise.resolve(deja.id); }
      const id = `9b000000-0000-4000-8000-${String(lignes.length + 1).padStart(12, '0')}`;
      lignes.push({ ...structuredClone(l), id, ordre: ++ordre });
      return Promise.resolve(id);
    },
    preparation: (_u: string, q: { id?: string | null; conceptionId?: string | null; conversationId?: string | null }) => {
      const tri = [...lignes].sort((a, b) => b.ordre - a.ordre);
      return Promise.resolve((q.id ? tri.find((x) => x.id === q.id) : q.conceptionId ? tri.find((x) => x.conception_id === q.conceptionId) : tri.find((x) => x.conversation_id === q.conversationId)) ?? null);
    },
    briefsMessages: () => Promise.resolve([...messages].reverse().filter((m) => m.texte.includes('```mimmoza-brief'))),
    sortiesModele: () => Promise.resolve([...sortiesModele].reverse()),
    sortiesExtension: () => Promise.resolve([]), sortiesMaison: () => Promise.resolve([]), dernierParcours: () => Promise.resolve(null),
    typeRenduAutorise: (_t: string, opt: Record<string, unknown>) => Promise.resolve(['version_plans', 'plan_visite', 'sequence_film'].some((k) => k in opt) ? reglages.autorise : true),
    statsFile: () => Promise.resolve({ attente: 0, plusAncienneAttente: null, enCours: 0, derniereActivite: null }),
    travauxActifs: (u: string) => Promise.resolve(travaux.filter((t) => t.user_id === u && t.statut === 'en_attente').length),
    travailParDevis: (u: string, d: string) => Promise.resolve(travaux.find((t) => t.user_id === u && t.fiche.devis_id === d) ?? null),
    jetonsDevis: () => Promise.resolve([]),
    questionBriefPosee: () => Promise.resolve(true),
    insererTravail: (u: string, l: { conversation_id: string; type: string; fiche: Record<string, unknown>; options: Record<string, unknown> }) => {
      if (reglages.refuseCles && ['version_plans', 'plan_visite', 'sequence_film'].some((k) => k in l.options)) return Promise.reject(new Error('Options du travail invalides'));
      const t: Travail = { id: crypto.randomUUID(), user_id: u, statut: 'en_attente', cree_le: new Date().toISOString(), ...structuredClone(l) };
      travaux.push(t);
      return Promise.resolve({ ...t, progression: 0, etape: null, resultat: null, elements_omis: [], erreur: null, demarre_le: null, termine_le: null });
    },
    positionFile: () => Promise.resolve(0),
    urlSigneeRendu: () => Promise.resolve(null),
    habillageTraces: () => Promise.resolve([]),
    causeEchec: () => Promise.resolve(null),
    travail: () => Promise.resolve(null),
    ...(o.traces === false ? {} : {
      tracesCommandeStudio: (_u: string, _c: string, commande: string) => Promise.resolve(traces.filter((t) => t.params?.commande === commande).reverse()),
    }),
  } as unknown as DepotStudio;
  const depotFilms: DepotFilms = {
    sortiesFilm: () => Promise.resolve([...sortiesFilm].reverse()),
    scenariosMessages: () => Promise.resolve([...messages].reverse().filter((m) => m.texte.includes('```mimmoza-scenario'))),
  };
  const env = (plus: Partial<EnvStudio> = {}): EnvStudio => ({ userId: USER, depot, depotFilms, secret: 's', requete: crypto.randomUUID(), conversationId: CONV, origine: 'https://mimmoza.vercel.app', ...plus });
  const envFilms = () => ({ userId: USER, conversationId: CONV, depot, depotFilms });
  return { env, envFilms, depot, messages, sortiesModele, sortiesFilm, travaux, traces, reglages };
}
type Base = ReturnType<typeof base>;

async function maisonHexagonale(b: Base): Promise<ModeleBatiment> {
  const s = executerOutilDessinerBatiment(structuredClone(FX.dessin), { photoAuTour: false });
  na.equal(s.status, 'ok', s.message);
  b.sortiesModele.push(s);
  const m = (s.data as { modele: ModeleBatiment }).modele;
  const texte = messageReproduireModele(m, empreinteModele(m));
  b.messages.push({ texte, cree_le: new Date(Date.UTC(2026, 10, 25, 9, 0, b.messages.length)).toISOString() });
  const r = await executerOutilStudio('studio_preparer_3d', {}, b.env({ batimentCarte: descriptionDuMessage(texte), modeleCarte: referenceModeleDuMessage(texte) }));
  ok(r && r.status === 'ok', JSON.stringify(r?.message));
  return m;
}

const props = (r: { data?: Record<string, unknown> }) => r.data!.propositions as ScenarioFilm[];
async function proposer(b: Base, input: Record<string, unknown> = {}, plus: { chaineRendus?: boolean; scenarioCarte?: EnvStudio['scenarioCarte'] } = {}) {
  const r = await executerOutilProposerFilm(input, { ...b.envFilms(), ...plus });
  if (r.status === 'ok' && r.data) b.sortiesFilm.push(r.data);
  return r;
}
/** Le titre annonce-t-il une durée ou un format faux ? (même lecture que titreAccorde) */
function titreJuste(s: ScenarioFilm): boolean {
  const d = /(?<![\d:.,])(\d+(?:[.,]\d+)?)\s*(secondes?|sec|s|minutes?|min)(?![\p{L}\d])/u.exec(s.titre);
  const f = /(?<![\d:])(16:9|9:16|1:1)(?![\d:])/.exec(s.titre);
  const duree = d ? Number(d[1].replace(',', '.')) * (/^min/.test(d[2]) ? 60 : 1) : s.duree_s;
  return Math.abs(duree - s.duree_s) <= 0.05 && (!f || f[1] === s.format);
}
const sc = (o: Partial<ScenarioFilm>): ScenarioFilm => ({
  v: 1, titre: 'Format réseaux 9:16 de 20 s', intention: 'x', duree_s: 30, format: '9:16', ambiance: 'jour', style: 'reseaux',
  musique: { ambiance: 'energique' }, voix_off: null, plans: [], ...o,
} as ScenarioFilm);

/* ─── Pur ─── */

Deno.test('FT1 pur — titreAccorde : durée et format écrits dans le titre suivent le scénario ; titre juste ou sans chiffre : même objet', () => {
  eq(titreAccorde(sc({ duree_s: 30 })).titre, 'Format réseaux 9:16 de 30 s');
  eq(titreAccorde(sc({ duree_s: 30, format: '16:9' })).titre, 'Format réseaux 16:9 de 30 s');
  eq(titreAccorde(sc({ duree_s: 27.5 })).titre, 'Format réseaux 9:16 de 27,5 s');
  const juste = sc({ duree_s: 20 });
  na.equal(titreAccorde(juste), juste);
  const libre = sc({ titre: 'Arrivée par la rue au coucher du soleil', duree_s: 45, format: '16:9' });
  na.equal(titreAccorde(libre), libre);
  eq(titreAccorde(sc({ titre: 'Teaser de 1 min', duree_s: 60 })).titre, 'Teaser de 1 min');
  eq(titreAccorde(sc({ titre: 'Teaser de 1 min', duree_s: 120 })).titre, 'Teaser de 2 min');
  eq(titreAccorde(sc({ titre: 'Teaser de 1 min', duree_s: 90 })).titre, 'Teaser de 90 s');
  eq(titreAccorde(sc({ titre: 'Teaser 45 secondes', duree_s: 30 })).titre, 'Teaser 30 s');
  const sites = sc({ titre: 'Tour de 3 sites', duree_s: 40 });
  na.equal(titreAccorde(sites), sites, '« 3 sites » n’est pas une durée');
  const carre = sc({ titre: 'Carré 1:1', format: '1:1', duree_s: 40 });
  na.equal(titreAccorde(carre), carre);
});

Deno.test('FT1 pur — intentionAccordee : seules les phrases générées sur un plan retiré sont retouchées', () => {
  const plans = (...s: string[]) => s.map((sujet, i) => ({ id: `p${i + 1}`, prompt: 'x', sujet, mouvement: 'fixe', duree_s: 8 })) as ScenarioFilm['plans'];
  const i1 = 'Un film qui fait arriver le spectateur par la rue, découvre « M » dans la lumière dorée du soir, s’approche de l’entrée et entre dans le séjour, puis s’élève au-dessus de la parcelle.';
  eq(intentionAccordee(sc({ intention: i1, plans: plans('exterieur_rue', 'facade', 'sejour', 'aerien') })).intention,
    'Un film qui fait arriver le spectateur par la rue, découvre « M » dans la lumière dorée du soir, entre dans le séjour, puis s’élève au-dessus de la parcelle.');
  eq(intentionAccordee(sc({ intention: i1, plans: plans('exterieur_rue', 'facade', 'aerien') })).intention,
    'Un film qui fait arriver le spectateur par la rue, découvre « M » dans la lumière dorée du soir, puis s’élève au-dessus de la parcelle.');
  eq(intentionAccordee(sc({ intention: i1, plans: plans('exterieur_rue', 'entree', 'aerien') })).intention,
    'Un film qui fait arriver le spectateur par la rue, découvre « M » dans la lumière dorée du soir, s’approche de l’entrée, puis s’élève au-dessus de la parcelle.');
  const complet = sc({ intention: i1, plans: plans('exterieur_rue', 'entree', 'sejour', 'aerien') });
  na.equal(intentionAccordee(complet), complet);
  const main = sc({ intention: 'Texte écrit à la main.', plans: plans('facade') });
  na.equal(intentionAccordee(main), main);
});

/* ─── Éteint ─── */

Deno.test('FT1 ÉTEINT — 3 propositions : cartes et message d’avant, à l’octet (les titres d’origine sont justes)', async () => {
  const b = base();
  const m = await maisonHexagonale(b);
  const r = await proposer(b);
  eq(r.status, 'ok', r.message);
  const avant = proposerScenarios(capacitesDepuisModele(m, { empreinte: empreinteModele(m) }));
  eq(props(r), avant);
  ok(avant.every(titreJuste));
  ok(r.message!.startsWith(`3 scénarios proposés pour « ${avant[0].plans[0].texte_ecran} » : 1. Arrivée par la rue au coucher du soleil (45 s, 16:9) ; 2. Visite intérieure lumineuse (55 s, 16:9) ; 3. Format réseaux 9:16 de 20 s (20 s, 9:16). `), r.message);
  eq(accorderCarte(avant).propositions, avant);
});

Deno.test('FT1 ÉTEINT — « raccourcis à 30 s » puis « en paysage » : le titre du format réseaux suit (durée, puis format), différence surlignée', async () => {
  const b = base();
  await maisonHexagonale(b);
  await proposer(b);
  const v2 = await proposer(b, { modification: 'raccourcis à 30 s' });
  eq(v2.status, 'ok', v2.message);
  eq(props(v2)[2].duree_s, 30);
  eq(props(v2)[2].titre, 'Format réseaux 9:16 de 30 s');
  eq(props(v2)[0].titre, 'Arrivée par la rue au coucher du soleil');
  ok((v2.data as any).differences[2].champs.includes('titre'), 'titre surligné');
  ok(props(v2).every(titreJuste));
  const v3 = await proposer(b, { modification: 'en paysage' });
  eq(v3.status, 'ok', v3.message);
  eq(props(v3)[2].format, '16:9');
  eq(props(v3)[2].titre, 'Format réseaux 16:9 de 30 s');
  ok(props(v3).every(titreJuste));
  ok((v3.data as any).resumes[2].startsWith('« Format réseaux 16:9 de 30 s » — 30 s, 16:9'), (v3.data as any).resumes[2]);
});

Deno.test('FT1 ÉTEINT — carte modifiée à la main (durée changée) : titre accordé, message cite le titre montré', async () => {
  const b = base();
  await maisonHexagonale(b);
  const v1 = await proposer(b);
  const s = structuredClone(props(v1)[2]);
  s.plans = s.plans.map((p) => ({ ...p, duree_s: 6 }));
  const bloc = lireBlocScenario(messageScenario('modifier', { ...s, duree_s: 24 }, 2));
  ok(bloc && bloc.ok);
  const r = await proposer(b, {}, { scenarioCarte: bloc });
  eq(r.status, 'ok', r.message);
  eq(props(r)[2].duree_s, 24);
  eq(props(r)[2].titre, 'Format réseaux 9:16 de 24 s');
  ok(/Scénario « Format réseaux 9:16 de 24 s » enregistré/.test(r.message!), r.message);
});

/* ─── Allumé ─── */

Deno.test('FT1 ALLUMÉ — 3 propositions préparées : titres, durées, formats et nombres de plans annoncés = scénarios montrés', async () => {
  const b = base();
  const m = await maisonHexagonale(b);
  const r = await proposer(b, {}, { chaineRendus: true });
  eq(r.status, 'ok', r.message);
  const ps = props(r);
  eq(ps.map((s) => s.titre), ['Arrivée par la rue au coucher du soleil', 'Visite intérieure lumineuse', 'Format réseaux 9:16 de 30 s']);
  eq(ps[2].duree_s, 30);
  ok(ps.every(titreJuste));
  for (const [i, s] of ps.entries()) {
    ok(r.message!.includes(`${i + 1}. ${s.titre} (${s.duree_s} s, ${s.format})`), `${s.titre} annoncé tel que montré`);
    ok((r.data as any).resumes[i].startsWith(`« ${s.titre} » — ${String(s.duree_s).replace('.', ',')} s, ${s.format}, `) && (r.data as any).resumes[i].includes(`, ${s.plans.length} plans`), (r.data as any).resumes[i]);
    eq((r.data as any).empreintes[i], empreinteScenario(s));
    ok(validerScenario(s).ok, s.titre);
    // Idempotence conservée : le scénario montré (titre accordé) est déjà préparé → la séquence validée partira.
    const f = preparerFilm({ modele: m, scenario: s });
    ok(f.ok && empreinteScenario(f.scenario) === empreinteScenario(s), `${s.titre} : déjà préparé`);
  }
  ok(!/20 s/.test(r.message!.split(' PRÉPARATION DU FILM')[0]), 'aucune annonce de 20 s avant les notes');
  ok((r.data as any).preparation_film.notes.some((n: string) => n === 'titre « Format réseaux 9:16 de 20 s » → « Format réseaux 9:16 de 30 s » (durée ou format réels)'));
  // L'entrée a été retirée du 1er scénario par l'alternance : l'intention ne la promet plus.
  ok(!ps[0].plans.some((p) => p.sujet === 'entree'));
  ok(!/entrée/.test(ps[0].intention), ps[0].intention);
  ok(/entre dans le séjour/.test(ps[0].intention), ps[0].intention);
});

Deno.test('FT1 ALLUMÉ — « Valider et lancer » le format réseaux : séquence VALIDÉE jointe (titre accordé, même empreinte)', async () => {
  const b = base();
  await maisonHexagonale(b);
  const r0 = await proposer(b, {}, { chaineRendus: true });
  const s = props(r0)[2];
  eq(s.titre, 'Format réseaux 9:16 de 30 s');
  const texte = messageScenario('lancer', s, 1);
  b.messages.push({ texte, cree_le: new Date(Date.UTC(2026, 10, 26, 23, 0, 0)).toISOString() });
  const r = await executerOutilStudio('studio_lancer_rendu', {}, b.env({ scenarioCarte: lireBlocScenario(texte), chaineRendus: true }));
  eq(r?.status, 'ok', r?.message);
  const o = b.travaux[0].options as any;
  eq(o.sequence_film.scenario_empreinte, empreinteScenario(s));
  eq(o.scenario.titre, 'Format réseaux 9:16 de 30 s');
});

Deno.test('FT1 ALLUMÉ — modification par phrase : différences calculées sur les scénarios MONTRÉS (préparés), titres justes', async () => {
  const b = base();
  const m = await maisonHexagonale(b);
  const v1 = await proposer(b, {}, { chaineRendus: true });
  const v2 = await proposer(b, { modification: 'allonge à 50 s' }, { chaineRendus: true });
  eq(v2.status, 'ok', v2.message);
  ok(props(v2).every(titreJuste));
  eq(props(v2)[2].titre, `Format réseaux 9:16 de ${String(props(v2)[2].duree_s).replace('.', ',')} s`);
  const diff = (v2.data as any).differences as { champs: string[] }[];
  props(v2).forEach((s, i) => {
    const a = props(v1)[i];
    eq(diff[i].champs.includes('duree_s'), a.duree_s !== s.duree_s, `${s.titre} : durée surlignée seulement si elle a changé`);
    eq(diff[i].champs.includes('titre'), a.titre !== s.titre, `${s.titre} : titre surligné seulement s’il a changé`);
    const f = preparerFilm({ modele: m, scenario: s });
    ok(f.ok && empreinteScenario(f.scenario) === empreinteScenario(s), `${s.titre} : déjà préparé`);
  });
});

/* ─── Complément (NOUVEAU, n'altère aucun test existant) au test 1 « À VALIDER PAR ALBÉ » de branchements-chat-1-allume ─── */

Deno.test('FT1 complément — studio_commander allumé = déclaration d’avant + la SEULE commande « montrer-plan-visite » (énumération et une ligne de catalogue)', async () => {
  const { OUTIL_STUDIO_COMMANDER_DEF: plein, OUTIL_STUDIO_COMMANDER_HORS_CHAINE_DEF: avant } = await import('./studio-commandes.ts');
  const ep = (plein.input_schema as any).properties.commande.enum as string[];
  const ea = (avant.input_schema as any).properties.commande.enum as string[];
  eq(ep.filter((c) => !ea.includes(c)), ['montrer-plan-visite']);
  eq(ea.filter((c) => !ep.includes(c)), []);
  eq(ep.filter((c) => c !== 'montrer-plan-visite'), ea, 'même ordre pour les autres commandes');
  const lp = plein.description.split('\n');
  const la = avant.description.split('\n');
  eq(lp.filter((l) => !l.includes('montrer-plan-visite')), la, 'description : une ligne de plus, rien d’autre');
  eq(lp.length - la.length, 1);
  eq({ ...plein, description: '', input_schema: { ...(plein.input_schema as any), properties: { ...(plein.input_schema as any).properties, commande: { ...(plein.input_schema as any).properties.commande, enum: [] } } } },
    { ...avant, description: '', input_schema: { ...(avant.input_schema as any), properties: { ...(avant.input_schema as any).properties, commande: { ...(avant.input_schema as any).properties.commande, enum: [] } } } }, 'le reste de la déclaration est identique');
});
