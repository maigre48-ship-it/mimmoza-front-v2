// Décision n° 17 (14/12) : « hypothèse » en toutes lettres au lieu de « [H] » dans les textes du chat (affichage).
import assert from 'node:assert/strict';
import test from 'node:test';
import { hypotheseEnToutesLettres as h } from './hypotheseLisible.ts';

test('sans [H] : texte inchangé (même objet)', () => {
  const t = 'Prix de vente : 4 500 €/m² TTC [source: DVF].';
  assert.equal(h(t), t);
  assert.equal(h(''), '');
});

test('formes du serveur et du modèle : plus aucun « [H] », le mot « hypothèse » écrit une fois', () => {
  const cas: Array<[string, string]> = [
    ['[H] = hypothèse par défaut de Mimmoza (ce n’est pas une règle officielle) : à remplacer par votre valeur.',
      'Hypothèse = valeur par défaut de Mimmoza (ce n’est pas une règle officielle) : à remplacer par votre valeur.'],
    ['Les hypothèses marquées [H] sont des valeurs par défaut documentées, à remplacer par les vôtres.',
      'Les hypothèses par défaut sont des valeurs par défaut documentées, à remplacer par les vôtres.'],
    ['environ 5 logements (hypothèses par défaut [H])', 'environ 5 logements (hypothèses par défaut)'],
    ['considéré comme TTC (hypothèse [H]) et converti en HT', 'considéré comme TTC (hypothèse) et converti en HT'],
    ['marge cible de 10 % du CA HT ([H] défaut de la page Bilan).', 'marge cible de 10 % du CA HT (hypothèse : défaut du moteur de bilan).'],
    ['converti en HT ([H]).', 'converti en HT (hypothèse).'],
    ['| Frais | 3 % | [H] valeur par défaut du bilan Mimmoza |', '| Frais | 3 % | Hypothèse : valeur par défaut du bilan Mimmoza |'],
    ['- [H] Répartition du nombre de logements : T2 40 %.', '- Répartition du nombre de logements (hypothèse) : T2 40 %.'],
    ['[H] Financement : aucun apport saisi.', 'Financement (hypothèse) : aucun apport saisi.'],
    ['[H] 60 % du plafond', 'Hypothèse : 60 % du plafond'],
    ['au taux de 4 % par an [H] (repère : moyenne)', 'au taux de 4 % par an (hypothèse) (repère : moyenne)'],
    ['Travaux 18 mois [H].', 'Travaux 18 mois (hypothèse).'],
    ['coût 1 850 €/m² SDP — [H] défaut du moteur', 'coût 1 850 €/m² SDP — hypothèse : défaut du moteur'],
    ['valeur notée \\[H\\] par le modèle', 'valeur notée (hypothèse) par le modèle'],
  ];
  for (const [avant, apres] of cas) {
    assert.equal(h(avant), apres, avant);
    assert.ok(!h(avant).includes('[H]'), avant);
  }
});

test('chiffres, liens et tableaux intacts', () => {
  const t = '| Poste | Valeur | Source |\n|---|---|---|\n| Aléas | 3 % | [H] valeur par défaut du bilan Mimmoza |\n\n[règlement](https://ex.fr/p.pdf) 1 484 m²';
  const r = h(t);
  assert.equal(r.split('\n').length, t.split('\n').length);
  assert.ok(r.includes('[règlement](https://ex.fr/p.pdf) 1 484 m²'));
  assert.ok(r.includes('| 3 % | Hypothèse : valeur par défaut du bilan Mimmoza |'));
});
