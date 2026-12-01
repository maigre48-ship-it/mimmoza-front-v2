// src/spaces/copilot/rendu/integration2.test.ts
// Intégration MPP 2 — raccords entre UI-2 (composants), l'agent B (orchestrateur) et l'import de plans :
//   · texte non dupliqué quand la réponse est rendue en blocs `texte` ;
//   · composants du flux seulement à l'événement SSE final `blocs` (jamais depuis les jetons) ;
//   · marqueurs `<!-- bloc:Bn -->` masqués ;
//   · exports PDF / Office sans les blocs techniques ;
//   · carte « plan reconnu » validée sans confiance (SVG sûr) ; pièces jointes DXF / DWG.
// DONNÉES SYNTHÉTIQUES. Lancement : node --test src/spaces/copilot/rendu/integration2.test.ts (inclus dans npm test).
import test from 'node:test';
import assert from 'node:assert/strict';
import { encoderAction, encoderBlocsDansTexte, type MessageBlocs } from '../../../../supabase/functions/_shared/conversation/blocs.ts';
import { extraireRendus, sansMarqueursBlocs } from './extraction.ts';
import { appliquerEvenementBlocs } from './blocsFlux.ts';
import { cartesPlanDesOutils, messageReponsePlan, svgEnDataUrl, svgSur, validerCartePlan } from './cartePlan.ts';
import { texteExportable } from '../utils/exportCopilotPdf.ts';
import { estPlanCao, estPlanDwg, modeEnvoi, nomFichierStockage, acceptPourAppareil } from '../pieces-jointes/piecesJointesLogique.ts';

const MSG: MessageBlocs = { version: 1, projetId: 'synthetique-p', blocs: [{ type: 'texte', markdown: 'Voici la synthèse (synthétique).' }] };
const TEXTE_FLUX = 'Voici la synthèse (synthétique).';

test('Raccord B : réponse en blocs `texte` → le texte diffusé n’est pas affiché une seconde fois', () => {
  // Fin de flux : jetons + suffixe ```mimmoza-blocs``` ET événement final (champ `blocs`).
  const texte = `${TEXTE_FLUX}\n\n${encoderBlocsDansTexte(MSG)}`;
  const enDirect = extraireRendus({ role: 'assistant', text: texte, status: 'complete', blocs: MSG });
  assert.equal(enDirect.texteVisible, '');
  assert.equal(enDirect.rendus.length, 1, 'le même message n’est pas rendu deux fois (blocs + texte)');
  // Rechargement : seul le texte persisté porte les blocs.
  const relu = extraireRendus({ role: 'assistant', text: texte, status: 'complete' });
  assert.equal(relu.texteVisible, '');
  assert.equal(relu.rendus.length, 1);
  // Composants SANS bloc texte (ex. sortie d'outil) : le texte reste affiché.
  const outil = extraireRendus({ role: 'assistant', text: 'Texte libre.', status: 'complete', toolCalls: [{ id: 'a', status: 'success', output: { mimmoza_blocs: MSG } }] });
  assert.equal(outil.texteVisible, 'Texte libre.');
  // Ancien message : inchangé.
  assert.equal(extraireRendus({ role: 'assistant', text: 'Ancien.', status: 'complete' }).texteVisible, 'Ancien.');
});

test('Raccord B : pendant le flux, aucun composant lu dans les jetons ; seulement l’événement final', () => {
  const texte = `${TEXTE_FLUX}\n\n${encoderBlocsDansTexte(MSG)}`;
  const enFlux = extraireRendus({ role: 'assistant', text: texte, status: 'streaming' });
  assert.equal(enFlux.rendus.length, 0);
  assert.ok(!enFlux.texteVisible.includes('mimmoza-blocs'), 'le JSON des blocs reste masqué');
  // Événement intermédiaire (progression) ignoré ; événement final posé sur le message en cours seulement.
  const messages = [{ id: 'u1' }, { id: 'a1' }] as { id: string; blocs?: unknown }[];
  assert.equal(appliquerEvenementBlocs(messages, 'a1', { type: 'blocs', blocs: MSG, final: false }), messages);
  const apres = appliquerEvenementBlocs(messages, 'a1', { type: 'blocs', blocs: MSG, final: true });
  assert.deepEqual(apres.map((m) => m.blocs ?? null), [null, MSG]);
  assert.equal(appliquerEvenementBlocs(messages, null, { type: 'blocs', blocs: MSG, final: true }), messages);
  const avecFinal = extraireRendus({ role: 'assistant', text: TEXTE_FLUX, status: 'streaming', blocs: MSG });
  assert.equal(avecFinal.rendus.length, 1);
});

test('Raccord B : marqueurs <!-- bloc:Bn --> masqués, même incomplets en fin de flux', () => {
  assert.equal(sansMarqueursBlocs('Avant\n<!-- bloc:B1 -->\nAprès'), 'Avant\nAprès');
  assert.equal(sansMarqueursBlocs('Texte <!-- bloc:B2 --> suite'), 'Texte suite');
  assert.equal(sansMarqueursBlocs('En cours <!-- blo'), 'En cours ');
  assert.equal(sansMarqueursBlocs('Sans marqueur'), 'Sans marqueur');
  const r = extraireRendus({ role: 'assistant', text: 'Le bilan :\n<!-- bloc:B1 -->\nfin.', status: 'streaming' });
  assert.equal(r.texteVisible, 'Le bilan :\nfin.');
});

test('Raccord UI-2 : exports PDF / Office sans ```mimmoza-blocs```, ```mimmoza-action``` ni marqueurs', () => {
  const texte = `${TEXTE_FLUX}\n<!-- bloc:B1 -->\n\n${encoderBlocsDansTexte(MSG)}`;
  const e = texteExportable(texte);
  assert.ok(!e.includes('mimmoza-blocs') && !e.includes('"version"') && !e.includes('<!--'));
  assert.ok(e.startsWith(TEXTE_FLUX));
  const action = encoderAction({ action: 'developper_variante', projetId: 'synthetique-p', objet: { type: 'variante', id: 'v-b' } }, 'Je choisis la variante B');
  assert.equal(texteExportable(action).trim(), 'Je choisis la variante B');
  assert.equal(texteExportable('Texte ordinaire.'), 'Texte ordinaire.');
});

const CARTE = {
  version: 'mimmoza.plan-reconnu/1', statut: 'partiel', fichier: 'plan-rdc.dxf', format: 'DXF', resume: 'Plan lu (synthétique).',
  echelle: { valeur: 1, nature: 'deduit', source: 'x', cotesConcordantes: 1 }, nombreNiveaux: { valeur: null, nature: 'hypothese' },
  niveaux: [{ id: 'n0', libelle: 'RDC', index: 0, hauteurSousPlafond: { valeur: 2.5, nature: 'hypothese' }, murs: 5, ouvertures: 0,
    pieces: [{ nom: 'Séjour', surface: 51.6, nature: 'lu', isolee: true }], svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><title>RDC</title><line x1="0" y1="0" x2="10" y2="0" stroke="#000"/></svg>' }],
  incertitudes: [{ gravite: 'bloquante', message: 'Nombre de niveaux inconnu.' }], incertitudesEnPlus: 0,
  questions: [{ id: 'q1', cle: 'nombre-niveaux', priorite: 'bloquante', question: 'Combien de niveaux ?', choix: ['1', '2'], proposition: null }], questionsEnPlus: 0,
};

test('Carte « plan reconnu » : validation sans confiance, SVG sûr, cartes depuis la sortie d’outil', () => {
  const c = validerCartePlan(CARTE);
  assert.ok(c);
  assert.equal(c.niveaux[0]!.pieces[0]!.nature, 'lu');
  assert.ok(c.niveaux[0]!.svg);
  assert.match(svgEnDataUrl(c.niveaux[0]!.svg!), /^data:image\/svg\+xml;charset=utf-8,%3Csvg/);
  for (const mauvais of ['<svg><script>alert(1)</script></svg>', '<svg onload="x()"></svg>', '<svg><a href="https://x">a</a></svg>', '<svg><foreignObject/></svg>', '<div>pas un svg</div>', '<svg><image href="x"/></svg>'])
    assert.equal(svgSur(mauvais), null, mauvais);
  assert.equal(validerCartePlan({ ...CARTE, niveaux: [{ ...CARTE.niveaux[0], svg: '<svg onclick="x"></svg>' }] })!.niveaux[0]!.svg, null);
  assert.equal(validerCartePlan({ ...CARTE, statut: 'inconnu' }), null);
  assert.equal(validerCartePlan(null), null);
  assert.equal(cartesPlanDesOutils([{ status: 'running', output: { mimmoza_plan: CARTE } }]).length, 0);
  assert.equal(cartesPlanDesOutils([{ status: 'success', output: { mimmoza_plan: CARTE } }, { status: 'success', output: { autre: 1 } }]).length, 1);
  assert.equal(messageReponsePlan(c.questions[0]!, '2', c.fichier), 'Pour le plan « plan-rdc.dxf » — Combien de niveaux ? Réponse : 2');
});

test('Pièces jointes : DXF gardé dans l’onglet ET déposé, DWG déposé, noms de stockage', () => {
  assert.deepEqual(modeEnvoi({ name: 'Existant.dwg', type: '', size: 1024 }), { ok: true, mode: 'plan' });
  assert.equal(modeEnvoi({ name: 'gros.dwg', type: '', size: 21 * 1048576 }).ok, false);
  assert.ok(estPlanDwg({ name: 'a.DWG' }) && estPlanCao({ name: 'a.dxf' }) && !estPlanCao({ name: 'a.pdf', type: 'application/pdf' }));
  assert.match(acceptPourAppareil(false), /\.dwg/);
  assert.equal(nomFichierStockage('Plan RDC.dxf', 'image/vnd.dxf'), 'plan-rdc.dxf');
  assert.equal(nomFichierStockage('Existant.DWG', 'image/vnd.dwg'), 'existant.dwg');
});
