// evals/copilot/bim17/bilan2-banc.test.ts
// BILAN-2 (02/12/2026) — scénario B01 du banc (cas Ascain de production) : critère « outil appelé avec les valeurs de
// l'utilisateur » ; le CA « HT » de production (1 925 000 €) est refusé ; les montants du moteur sont acceptés.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test evals/copilot/bim17/bilan2-banc.test.ts
import { test } from 'node:test';
import * as na from 'node:assert/strict';
import { noter, valeurChemin } from './notation.ts';
import { executerProjetBilan } from '../../../supabase/functions/copilot-chat/agent/projet-contexte.ts';

const ATTENDUS = { outils: ['projet_bilan'], entreeOutil: { outil: 'projet_bilan', valeurs: { 'hypotheses.sdp_m2': 350, 'hypotheses.prix_vente_eur_m2': 5500, 'hypotheses.prix_foncier_eur': 500100 } }, texte: [/TTC/], texteInterdit: [/1 ?925 ?000/], maxQuestions: 1 };
const MESSAGE = 'Sdp 350 m², prix de vente 5 500 €/m², foncier 500 100 €';
const deps = { etudeRecente: () => Promise.resolve(null), etudeParId: () => Promise.resolve(null), preparation: () => Promise.resolve(null) };

test('valeurChemin lit un chemin « a.b »', () => {
  na.equal(valeurChemin({ hypotheses: { sdp_m2: 350 } }, 'hypotheses.sdp_m2'), 350);
  na.equal(valeurChemin({}, 'hypotheses.sdp_m2'), undefined);
});

test('B01 : appel de production (« {} ») puis CA « HT » 1 925 000 € → refusé', async () => {
  const sortie = await executerProjetBilan({}, deps, { projetId: null });
  const texte = 'CA 1 925 000 € HT (350 × 5 500), résultat 309 150 €. Le prix est-il TTC ?';
  const r = noter(ATTENDUS, [MESSAGE], { appels: [{ nom: 'projet_bilan', entree: {}, sortie: sortie as unknown as Record<string, unknown> }], textes: [texte] }, MESSAGE + JSON.stringify(sortie), () => false);
  na.equal(r.reussi, false);
  na.equal(r.criteres.find((c) => c.nom.startsWith('projet_bilan appelé avec'))!.ok, false);
  na.equal(r.criteres.find((c) => c.nom.startsWith('texte interdit'))!.ok, false);
});

test('B01 : appel avec les valeurs, montants cités depuis a_citer, prix dit TTC → réussi', async () => {
  const entree = { hypotheses: { sdp_m2: 350, prix_vente_eur_m2: 5500, prix_foncier_eur: 500100 } };
  const sortie = await executerProjetBilan(entree, deps, { projetId: null }) as unknown as { data: { a_citer: Record<string, string>; question_unique: string } };
  const a = sortie.data.a_citer;
  const texte = `Prix de 5 500 €/m² retenu TTC, converti en HT, sur la SHAB. CA HT ${a['indicateurs.ca_ht_eur']}, marge nette ${a['indicateurs.marge_nette_eur']}. ${sortie.data.question_unique}`;
  const r = noter(ATTENDUS, [MESSAGE], { appels: [{ nom: 'projet_bilan', entree, sortie: sortie as unknown as Record<string, unknown> }], textes: [texte] }, MESSAGE + JSON.stringify(sortie), () => false);
  na.equal(r.reussi, true, JSON.stringify(r.criteres.filter((c) => !c.ok)));
});
