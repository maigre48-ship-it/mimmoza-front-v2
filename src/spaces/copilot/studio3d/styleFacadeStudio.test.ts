// FACADE-PMR-2 (décision d'Albé du 07/12/2026) — le site envoie au Studio, avec le dessin, le style de façade du brief
// (`styleFacadeBrief`). Même règle que le serveur (styleFacadeRetenu : le plus récent de la carte et du chat) ; aucun
// style : rien d'envoyé. Le champ arrive AU PREMIER NIVEAU du message (transportStudio : { ...complements, ...m }), là où
// le Studio le lit (mimmozia-studio › kitFacade/langage.ts › styleFacadeDuMessage, même alphabet vérifié ici).
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { paramsTraceHabillage } from '../../../lib/studio/habillageProjet';
import { STYLES_FACADE_KIT } from '../../../lib/studio/styleFacade';
import { CHAMP_STYLE_FACADE_BRIEF, complementStyleFacade, styleFacadeBriefDuChat } from './styleFacadeStudio';

const run = (mode: 'choisi' | 'delegue', le: string, styleFacade: string | null = null) => ({ params: paramsTraceHabillage('matieres', mode, { resume: null, le, styleFacade }) });
const msg = (text: string, createdAt: string, role = 'user') => ({ role, text, createdAt });

test('FP2-1 · carte « Habiller le projet » (thème Matières, style choisi) → identifiant du kit', () => {
  assert.equal(styleFacadeBriefDuChat([run('choisi', '2026-12-07T10:00:00.000Z', 'neo_basque')], []), 'neo_basque');
});

test('FP2-2 · phrase du chat de l’utilisateur ; une réponse de Mimmo ne compte pas', () => {
  assert.equal(styleFacadeBriefDuChat([], [msg('passe la façade en contemporain bois et zinc', '2026-12-07T10:00:00.000Z')]), 'contemporain_bois_zinc');
  assert.equal(styleFacadeBriefDuChat([], [msg('passe la façade en contemporain bois et zinc', '2026-12-07T10:00:00.000Z', 'assistant')]), null);
});

test('FP2-3 · le plus récent l’emporte (comme styleFacadeDuProjet côté serveur)', () => {
  const runs = [run('choisi', '2026-12-07T10:00:00.000Z', 'neo_basque')];
  assert.equal(styleFacadeBriefDuChat(runs, [msg('passe la façade en méditerranéen', '2026-12-07T11:00:00.000Z')]), 'mediterraneen');
  assert.equal(styleFacadeBriefDuChat(runs, [msg('passe la façade en méditerranéen', '2026-12-07T09:00:00.000Z')]), 'neo_basque');
});

test('FP2-4 · « Laisser Mimmo choisir » ou rien : aucun champ ajouté (le Studio garde le style du dessin)', () => {
  assert.equal(styleFacadeBriefDuChat([run('choisi', '2026-12-07T10:00:00.000Z', 'neo_basque'), run('delegue', '2026-12-07T11:00:00.000Z')], []), null);
  assert.equal(styleFacadeBriefDuChat([], []), null);
  assert.deepEqual(complementStyleFacade(null), {});
});

test('FP2-5 · le champ arrive au premier niveau du message, lisible par le Studio', () => {
  assert.equal(CHAMP_STYLE_FACADE_BRIEF, 'styleFacadeBrief');
  const complements = { modeleBatiment: { v: 1 }, portee: 'projet', empreinteModele: 'mb1-x', ...complementStyleFacade('beton_brut') };
  const m = { type: 'projet', version: 1 };
  const envoye = { ...complements, ...m } as Record<string, unknown>; // transportStudio.ts l. 114
  assert.equal(envoye.styleFacadeBrief, 'beton_brut');
  // Alphabet de styleFacadeDuMessage (Studio) : 80 caractères au plus, lettres, espaces, apostrophes, « & », « _ », « - ».
  for (const s of STYLES_FACADE_KIT) assert.match(s.id, /^[\p{L} '’&_-]{1,80}$/u, s.id);
});

test('FP2-6 · MimmozIAPage branche le style À CÔTÉ du dessin, et seulement avec un dessin', () => {
  const src = readFileSync(new URL('../MimmozIAPage.tsx', import.meta.url), 'utf8');
  assert.match(src, /const style = dessin && st\.currentConversationId === conversationId \? styleFacadeBriefDuChat\(st\.actionRuns, st\.messages\) : null;/);
  assert.match(src, /\.\.\.complementsDessin\(dessin\), \.\.\.complementStyleFacade\(style\) \}/);
});
