/* eslint-disable @typescript-eslint/no-explicit-any -- test : lecture libre des sorties JSON des outils (assertions sur des champs imbriqués) */
// supabase/functions/copilot-chat/agent/integration9-habillage-defaut.test.ts
// INTEGRATION-9 (UX-IMAGES-1, décision d'Albé « choix par défaut jamais bloquants ») : un thème d'habillage non choisi
// vaut « Mimmo choisit » ; le devis n'est plus bloqué.
// INTEGRATION-11 (décision d'Albé du 07/12) : l'interrupteur COPILOT_HABILLAGE_PAR_DEFAUT est RETIRÉ, la règle est
// toujours active (vis57-habillage.test.ts réécrit en conséquence). Base en mémoire copiée de vis57.
import * as na from 'node:assert/strict';
import { executerOutilDessinerBatiment } from './dessin-batiment.ts';
import { executerOutilStudio, type ConceptionLue, type DepotStudio, type EnvStudio, type PreparationLue } from './studio.ts';
import { executerOutilProposerFilm, type DepotFilms } from './studio-films.ts';
import { empreinteModele, type ModeleBatiment } from '../../../../src/lib/studio/modeleBatiment.ts';
import { messageReproduireModele, referenceModeleDuMessage } from '../../../../src/lib/studio/modeleBatimentMessage.ts';
import { descriptionDuMessage } from '../../../../src/lib/studio/descriptionBatiment.ts';
import { type ScenarioFilm } from '../../../../src/lib/studio/scenarioFilm.ts';
import { lireBlocScenario, messageScenario } from '../../../../src/lib/studio/filmsChat.ts';
import { paramsTraceHabillage, type ThemeHabillage, type ModeTheme } from '../../../../src/lib/studio/habillageProjet.ts';

globalThis.fetch = (() => { throw new Error('RÉSEAU INTERDIT EN TEST'); }) as typeof fetch;
const ok = (v: unknown, m?: string) => na.ok(v, m);
const eq = (a: unknown, b: unknown, m?: string) => na.deepStrictEqual(a, b, m);

const FX = JSON.parse(Deno.readTextFileSync(new URL('../../../../src/lib/studio/__fixtures__/vis34-ascain-ai0002.json', import.meta.url)));
const USER = '0d6f1a2b-0000-4000-8000-000000000001';
const CONV = '0113d281-835a-43af-9442-da7d4608c0a7';
type Travail = { id: string; user_id: string; conversation_id: string; type: string; statut: string; fiche: Record<string, unknown>; options: Record<string, unknown>; cree_le: string };

function base() {
  const habillage: Record<string, unknown>[] = [];
  const lignes: (PreparationLue & { ordre: number })[] = [];
  const messages: { texte: string; cree_le: string }[] = [];
  const sortiesModele: unknown[] = [];
  const sortiesFilm: Record<string, unknown>[] = [];
  const travaux: Travail[] = [];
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
    typeRenduAutorise: () => Promise.resolve(true),
    statsFile: () => Promise.resolve({ attente: 0, plusAncienneAttente: null, enCours: 0, derniereActivite: null }),
    travauxActifs: (u: string) => Promise.resolve(travaux.filter((t) => t.user_id === u && t.statut === 'en_attente').length),
    travailParDevis: (u: string, d: string) => Promise.resolve(travaux.find((t) => t.user_id === u && t.fiche.devis_id === d) ?? null),
    jetonsDevis: () => Promise.resolve([]),
    questionBriefPosee: () => Promise.resolve(true),
    insererTravail: (u: string, l: { conversation_id: string; type: string; fiche: Record<string, unknown>; options: Record<string, unknown> }) => {
      const t: Travail = { id: crypto.randomUUID(), user_id: u, statut: 'en_attente', cree_le: new Date().toISOString(), ...structuredClone(l) };
      travaux.push(t);
      return Promise.resolve({ ...t, progression: 0, etape: null, resultat: null, elements_omis: [], erreur: null, demarre_le: null, termine_le: null });
    },
    positionFile: () => Promise.resolve(0),
    urlSigneeRendu: () => Promise.resolve(null),
    habillageTraces: () => Promise.resolve([...habillage].reverse()),
    causeEchec: () => Promise.resolve(null),
    travail: () => Promise.resolve(null),
  } as unknown as DepotStudio;
  const depotFilms: DepotFilms = {
    sortiesFilm: () => Promise.resolve([...sortiesFilm].reverse()),
    scenariosMessages: () => Promise.resolve([...messages].reverse().filter((m) => m.texte.includes('```mimmoza-scenario'))),
  };
  const env = (plus: Partial<EnvStudio> = {}): EnvStudio => ({ userId: USER, depot, depotFilms, secret: 's', requete: crypto.randomUUID(), conversationId: CONV, origine: 'https://mimmoza.vercel.app', ...plus });
  const envFilms = () => ({ userId: USER, conversationId: CONV, depot, depotFilms });
  return { env, envFilms, messages, sortiesModele, sortiesFilm, travaux, habillage };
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
async function proposer(b: Base) {
  const r = await executerOutilProposerFilm({}, b.envFilms());
  if (r.status === 'ok' && r.data) b.sortiesFilm.push(r.data);
  return r;
}
function choisir(b: Base, theme: ThemeHabillage, mode: ModeTheme, minute: number) {
  b.habillage.push(paramsTraceHabillage(theme, mode, { resume: mode === 'choisi' ? 'réglé dans le Studio' : null, amenagement: null, le: new Date(Date.UTC(2026, 10, 26, 22, minute)).toISOString() }));
}
async function clicFilm(b: Base) {
  await maisonHexagonale(b);
  const s = (await proposer(b)).data!.propositions as ScenarioFilm[];
  const texte = messageScenario('lancer', s[0], 1);
  b.messages.push({ texte, cree_le: new Date(Date.UTC(2026, 10, 26, 23, 0, 0)).toISOString() });
  return executerOutilStudio('studio_lancer_rendu', {}, b.env({ scenarioCarte: lireBlocScenario(texte) }));
}

Deno.test('INTERRUPTEUR RETIRÉ — plus aucune lecture de COPILOT_HABILLAGE_PAR_DEFAUT : la règle ne dépend d’aucun secret', async () => {
  for (const f of ['../index.ts', './studio.ts', './studio-films.ts']) {
    const src = Deno.readTextFileSync(new URL(f, import.meta.url));
    ok(!/COPILOT_HABILLAGE_PAR_DEFAUT/.test(src), f);
    ok(!/habillageParDefaut(Actif)?\b/.test(src), f);
  }
  const m = await import('./studio.ts') as Record<string, unknown>;
  eq(m.habillageParDefautActif, undefined);
});

Deno.test('RÈGLE — film sans aucun thème choisi : lancé, les 3 thèmes « Mimmo choisit » dans la fiche', async () => {
  const b = base();
  const r = await clicFilm(b);
  eq(r?.status, 'ok', r?.message);
  eq(b.travaux.length, 1);
  const f = b.travaux[0].fiche as Record<string, any>;
  for (const t of ['matieres', 'deco', 'exterieur']) eq(f.habillage_projet.themes[t].mode, 'delegue', t);
  ok(!/à choisir/.test(f.habillage_projet.rappel.join(' ')), f.habillage_projet.rappel.join(' | '));
  ok(/Mimmo plante/.test(f.habillage_projet.rappel[2]));
});

Deno.test('RÈGLE — un thème choisi par l’utilisateur est gardé ; seuls les autres passent en « Mimmo choisit »', async () => {
  const b = base();
  choisir(b, 'matieres', 'choisi', 1);
  const r = await clicFilm(b);
  eq(r?.status, 'ok', r?.message);
  const f = b.travaux[0].fiche as Record<string, any>;
  eq(f.habillage_projet.themes.matieres.mode, 'choisi');
  eq(f.habillage_projet.themes.deco.mode, 'delegue');
  eq(f.habillage_projet.themes.exterieur.mode, 'delegue');
});

Deno.test('RÈGLE — devis d’image : jamais « AUCUN DEVIS » ; thèmes par défaut dits dans le devis (modifiable)', async () => {
  const b = base();
  choisir(b, 'deco', 'delegue', 1);
  await maisonHexagonale(b);
  const r = await executerOutilStudio('studio_lancer_rendu', { type: 'image' }, b.env());
  ok(r && r.status !== 'partial', `${r?.status} ${r?.message}`);
  ok(!/AUCUN DEVIS/.test(r!.message ?? ''), r!.message);
  ok(!(r!.data as any)?.habillage_requis);
  eq(r!.status, 'confirmation_requise', r!.message);
  const d = (r!.data as any).devis;
  ok(/Mimmo choisit par défaut : « Matières[^»]*» et « Extérieurs/.test(d.habillage_par_defaut), d.habillage_par_defaut);
  ok(/modifiable dans « Habiller le projet »/.test(r!.message!), r!.message);
  eq(b.travaux.length, 0, 'un devis ne lance rien');
});

Deno.test('PLUS DE GARDE BLOQUANTE — sans aucun réglage : jamais « partial », jamais la carte « Habiller le projet »', async () => {
  const b = base();
  const r = await clicFilm(b);
  eq(r?.status, 'ok', r?.message);
  ok((r!.data as any)?.habillage_requis !== true);
  ok(!/AUCUN DEVIS/.test(r!.message ?? ''), r!.message);
  eq(b.travaux.length, 1);
});

Deno.test('CARTE DE SCÉNARIO — la phrase dit « pris par Mimmo par défaut », jamais « ne se lance qu’une fois »', async () => {
  const b = base();
  await maisonHexagonale(b);
  const r = await proposer(b);
  ok(/pris par Mimmo par défaut/.test(r.message!), r.message);
  ok(!/ne se lance qu’une fois/.test(r.message!), r.message);
  const src = Deno.readTextFileSync(new URL('./studio-films.ts', import.meta.url));
  ok(!/ne se lance qu’une fois/.test(src), 'l’ancienne phrase bloquante a disparu du code');
});

Deno.test('CÂBLAGE — le serveur n’appelle plus la garde bloquante : habillageAvecDefauts au devis ET dans la fiche', () => {
  const src = Deno.readTextFileSync(new URL('./studio.ts', import.meta.url));
  ok(!/gardeHabillage\(/.test(src), 'garde VIS-57 bloquante plus appelée');
  eq((src.match(/habillageAvecDefauts\(/g) ?? []).length, 2, 'devis + fiche');
});
