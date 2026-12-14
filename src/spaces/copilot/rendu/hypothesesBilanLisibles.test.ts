// Décision n° 18, partie 2 (14/12) : 7 textes de jargon du bilan du chat existant, reformulés à l'affichage.
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { hypotheseBilanLisible as h } from './hypothesesBilanLisibles.ts';

const SORTIE = JSON.parse(readFileSync(new URL('./__fixtures__/bilan-calendrier-ui-1/sortie-eteint.json', import.meta.url), 'utf8'));
const D = (SORTIE.data ?? SORTIE) as { hypotheses: string[]; reserves: string[] };

test('les 7 textes de SOURCES-BILAN-1 § 5 (lignes 1 à 5, 7 ; 8 sans objet) — sortie réelle du moteur, opération FICTIVE', () => {
  const tout = [...D.hypotheses, ...D.reserves].map(h);
  const avec = (debut: string) => tout.find((t) => t.startsWith(debut))!;
  assert.equal(avec('Ratio SHAB / SDP'), 'Ratio SHAB / SDP (collectif) : 0,85 — hypothèse : borne basse prudente de la fourchette professionnelle 0,85–0,92 en collectif (dire d’expert) ; aucune source publique retenue');
  assert.equal(avec('Surface moyenne'), 'Surface moyenne d’un logement : 62 m² SHAB — hypothèse : valeur par défaut du bilan Mimmoza (arrondie à l’entier inférieur)');
  assert.equal(avec('Base du prix de vente'), 'Base du prix de vente : TTC — hypothèse : usage de la promotion : un prix au m² communiqué s’entend TTC — à confirmer');
  assert.equal(avec('Surface de plancher'), 'Surface de plancher (SDP) : 1 200 m² — donnée utilisateur');
  assert.equal(avec('Prix de vente des logements'), 'Prix de vente des logements libres : 5 200 €/m² SHAB — donnée utilisateur');
  assert.equal(avec('Prix d’acquisition'), 'Prix d’acquisition du terrain : 900 000 € — donnée utilisateur');
  assert.equal(avec('Coût des travaux'), 'Coût des travaux : 1 900 €/m² SDP HT — donnée utilisateur');
  assert.equal(avec('Financement'), 'Financement (hypothèse) : aucun apport saisi — l’encours est porté par un crédit au taux par défaut du bilan Mimmoza (intérêts mois par mois sur l’encours) ; un déficit final est comblé par les fonds propres.');
  for (const t of tout) {
    assert.ok(!/\[H\]|cahier BILAN|\.tsx?\b|SURFACE_MOYENNE|intégration \d|taux du moteur/.test(t), t);
  }
  // Textes réglementaires et références légales : inchangés (années, articles du CGI, BOI).
  assert.ok(tout.includes(D.hypotheses.find((t) => t.startsWith('Droit fixe'))!));
  assert.ok(tout.some((t) => t.includes('CGI art. 1594-0 G A')));
});

test('coût des travaux par défaut (programme.ts) : fichier et consigne interne retirés', () => {
  assert.equal(h('Coût des travaux : 1850 €/m² SDP HT — [H] défaut du moteur (promoteur/shared/constructionCostRefs.ts) — demander le coût ou le barème'),
    'Coût des travaux : 1 850 €/m² SDP HT — hypothèse : valeur par défaut du bilan Mimmoza — à remplacer par votre coût de construction');
});
