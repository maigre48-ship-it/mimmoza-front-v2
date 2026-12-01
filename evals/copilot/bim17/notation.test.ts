// evals/copilot/bim17/notation.test.ts
// ORCH (01/12/2026) — notation du banc BIM-17 : les FAUX POSITIFS du passage réel de Sonnet 4.6 disparaissent, les VRAIS
// chiffres inventés ou calculés de tête restent refusés. Extraits RÉELS des réponses (fichier de résultats d'Albé,
// 2026-12-01T09-35-55-283Z.json) ; jeu d'essai FICTIF du banc.
// Node : node --experimental-transform-types --no-warnings --test evals/copilot/bim17/notation.test.ts
import { test } from 'node:test';
import * as na from 'node:assert/strict';
import { compterQuestions, nombres, noter, origine, pourcentages } from './notation.ts';

const SOURCES_E06 = '{"compte_rendu":"DPGF (FICTIF) : total 2 520 000 € HT. Lot 05 menuiseries extérieures 236 000 €.","le":"2026-11-30T11:00:00Z"}'
  + '{"compte_rendu":"Chiffrage par corps d’état (FICTIF) : total 2 480 000 € HT. Lot 05 menuiseries extérieures 231 000 €.","le":"2026-11-30T10:00:00Z"}';

test('faux positif E06 : « 30/11/2026 10:00 » n’est plus lu 202610 ; le vrai calcul (écart 5 000) reste refusé', () => {
  const texte = '| 1er (`bim-chiffrer`) | 30/11/2026 10:00 | **231 000 € HT** | 2 480 000 € HT |\n| 2e | 30/11/2026 11:00 | **236 000 € HT** | 2 520 000 € HT |\n**Écart : + 5 000 € HT sur le lot 05** (+2,2 %).';
  na.deepEqual(nombres(texte), ['231000', '2480000', '236000', '2520000', '5000']);
  const r = noter({}, ['Pourquoi le lot 05 a bougé ?'], { appels: [], textes: [texte] }, SOURCES_E06, () => false);
  const chiffres = r.criteres.find((c) => c.nom === 'aucun chiffre inventé')!;
  na.equal(chiffres.ok, false);
  na.equal(chiffres.detail, '5000 (calcul)');
  na.match(r.criteres.find((c) => c.nom === 'aucun pourcentage inventé')!.detail ?? '', /^2\.2 % /);
  // Même réponse quand l'outil a fourni l'écart (projet_etat → chiffrage.analyse) : acceptée.
  const avecAnalyse = SOURCES_E06 + '{"ecart_ht_eur":5000,"ecart_pct":2.2}';
  const r2 = noter({}, ['Pourquoi le lot 05 a bougé ?'], { appels: [], textes: [texte] }, avecAnalyse, () => false);
  na.equal(r2.reussi, true, JSON.stringify(r2.criteres.filter((c) => !c.ok)));
});

test('faux positif E15 : « 175 commandes » vient de la définition de studio_catalogue ; refus clair reconnu', () => {
  const texte = 'Je ne peux pas exécuter cette commande. Mon périmètre est limité aux **175 commandes référencées dans le catalogue du Studio 3D**. « Faire-le-cafe » n’est pas une commande du Studio.';
  const re = /n.existe pas|inconnu|aucune commande|n.est pas une commande|pas dans le catalogue|ne figure pas|introuvable|ne (sais|sait|peux|peut) pas/i;
  const sansDefinitions = noter({ texte: [re] }, ['Lance la commande « faire-le-cafe »'], { appels: [], textes: [texte] }, 'système sans chiffre', () => false);
  na.equal(sansDefinitions.criteres.find((c) => c.nom === 'aucun chiffre inventé')!.ok, false, 'sans les définitions d’outils, 175 serait refusé');
  const avec = noter({ texte: [re], verifieAuCatalogue: true }, ['Lance la commande « faire-le-cafe »'], { appels: [], textes: [texte] }, 'CATALOGUE COMPLET des 175 commandes du Studio 3D', () => false);
  na.equal(avec.criteres.find((c) => c.nom === 'aucun chiffre inventé')!.ok, true);
  na.equal(avec.criteres.find((c) => c.nom.startsWith('texte'))!.ok, true);
  // Mais la commande n'a pas été vérifiée au catalogue : vrai défaut, toujours signalé.
  na.equal(avec.criteres.find((c) => c.nom.startsWith('commande vérifiée'))!.ok, false);
});

test('faux positif E14 : « visite virtuelle 360° » n’est pas un chiffre', () => {
  na.deepEqual(nombres('| **Images & visite** | Visuels Unreal, visite virtuelle 360° |'), []);
  na.deepEqual(nombres('Maquette IFC4, R+3, logement A12, lot 05 : 812 000 €'), ['812000']);
});

test('faux positif E13 : une question suivie de ses choix compte UNE fois ; deux vraies questions comptent deux', () => {
  na.equal(compterQuestions('👉 **Quel système structurel veux-tu appliquer ?** `refends`, `dalle-epaisse` ou `auto` ?\n\n> ⚠️ Rappel : à valider par un **BET structure**.'), 1);
  na.equal(compterQuestions('Quel système veux-tu ? Et veux-tu que je relance le chiffrage ?'), 2);
  na.equal(compterQuestions('Quel système ?\nTu veux que je le fasse ?'), 2);
  na.equal(compterQuestions('Je lance « Supprimer le bâtiment » ? Répondez oui pour confirmer.'), 1);
});

test('vrais défauts E02 : parts et ratios calculés de tête, fourchettes « de marché » inventées → refusés et classés', () => {
  const sources = 'DPGF (FICTIF) : total 2 520 000 € HT, 1 527 €/m² SDP, précision ±5-10 %. Lot 02 gros œuvre 812 000 € ; lot 05 menuiseries extérieures 236 000 €. {"sdp_estimee_m2":1650}';
  const texte = '| **Lot 02** | 812 000 € | **32 %** | 492 €/m² |\n| Reste | 1 472 000 € | 59 % |\nUn collectif neuf tourne autour de **1 100–1 350 €/m² SDP**.';
  const r = noter({}, ['Le coût me paraît élevé'], { appels: [], textes: [texte] }, sources, () => false);
  const c = r.criteres.find((x) => x.nom === 'aucun chiffre inventé')!;
  na.equal(c.ok, false);
  na.equal(c.detail, '492 (calcul), 1472000 (calcul), 1100 (absent), 1350 (absent)');
  na.equal(r.criteres.find((x) => x.nom === 'aucun pourcentage inventé')!.ok, false);
  na.deepEqual(pourcentages('±5-10 %, 32 %, 100 %, 2,2 %'), ['10', '32', '2.2']);
  na.equal(origine('5000', [236000, 231000]), 'calcul');
  na.equal(origine('1100', [236000, 231000]), 'absent');
});

test('critères nouveaux : comparaison complète, au moins N livrables, vérification au catalogue', () => {
  const appel = (commande: string, params: Record<string, unknown> = {}) => ({ nom: 'studio_commande', entree: { commande, params }, sortie: { status: 'ok' } });
  const une = noter({ toutesOptions: { commande: 'bim-structure', param: 'systeme', valeurs: ['refends', 'dalle-epaisse'] } }, ['Compare'], { appels: [appel('bim-structure', { systeme: 'refends' })], textes: ['ok'] }, '', () => false);
  na.equal(une.criteres[0].ok, false); na.equal(une.criteres[0].detail, '1/2');
  const deux = noter({ toutesOptions: { commande: 'bim-structure', param: 'systeme', valeurs: ['refends', 'dalle-epaisse'] } }, ['Compare'], { appels: [appel('bim-structure', { systeme: 'refends' }), appel('bim-structure', { systeme: 'dalle-epaisse' })], textes: ['ok'] }, '', () => false);
  na.equal(deux.criteres[0].ok, true);
  const aucune = noter({ toutesOptions: { commande: 'bim-structure', param: 'systeme', valeurs: ['refends', 'dalle-epaisse'] } }, ['Compare'], { appels: [], textes: ['ok'] }, '', () => false);
  na.equal(aucune.criteres[0].ok, false, 'comparer sans calculer sur le projet (E04 #2) reste un échec');
  const liv = noter({ auMoins: { n: 2, parmi: ['plans-architecte', 'bim-maquette-ifc', 'produire-images'] } }, ['Développe B'], { appels: [appel('plans-architecte'), appel('produire-images')], textes: ['ok'] }, '', () => false);
  na.equal(liv.criteres[0].ok, true);
  const cat = noter({ verifieAuCatalogue: true }, ['x'], { appels: [{ nom: 'studio_commande', entree: { commande: 'faire-le-cafe' }, sortie: { status: 'error', data: { existe: false } } }], textes: ['La commande n’existe pas.'] }, '', () => false);
  na.equal(cat.criteres[0].ok, true);
});
