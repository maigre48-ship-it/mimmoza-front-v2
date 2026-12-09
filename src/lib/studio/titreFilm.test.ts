// src/lib/studio/titreFilm.test.ts
// FILM-EDITEUR-1 (08/12/2026) — titre de la carte « Scénario du film » accordé EN DIRECT dans l'éditeur (site) :
//   · CONCORDANCE avec le serveur : `titreAccorde` du site = copie à l'identique (même texte de code) de celle de
//     supabase/functions/copilot-chat/agent/studio-films.ts (FILM-TITRE-1), et mêmes résultats sur une grille de cas ;
//   · éditeur : durée ou format changés → titre corrigé tout de suite ; aller-retour → titre reçu ; titre écrit à la main
//     sans durée ni format → jamais modifié ; ce que la carte envoie est déjà « accordé » pour le serveur (idempotent).
// Node : node --import ./scripts/crochets-tests.mjs --test src/lib/studio/titreFilm.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { titreAccorde as titreAccordeServeur } from '../../../supabase/functions/copilot-chat/agent/studio-films.ts';
import { titreAccorde, titreEnDirect } from './titreFilm.ts';
import { capacitesDepuisModele, proposerScenarios } from './filmsChat.ts';
import { validerScenario, type ScenarioFilm } from './scenarioFilm.ts';
import { estRetouche, majPlan } from '../../spaces/copilot/studio3d/scenarioFilmChat.ts';

const FX = JSON.parse(readFileSync(new URL('./__fixtures__/vis34-ascain-ai0002.json', import.meta.url), 'utf8'));
const props = proposerScenarios(capacitesDepuisModele(FX.dessin.modele, { empreinte: 'mb1-x' }));
const reseaux = props.find((p) => p.format === '9:16')!;
const avec = (s: ScenarioFilm, o: Partial<ScenarioFilm>): ScenarioFilm => ({ ...s, ...o });

/** Texte d'une déclaration (constante ou fonction) d'un fichier source, fins de ligne normalisées. */
function bloc(source: string, debut: string): string {
  const t = source.replace(/\r\n/g, '\n');
  const i = t.indexOf(debut);
  assert.ok(i >= 0, `introuvable : ${debut}`);
  const fin = debut.startsWith('export function') ? t.indexOf('\n}\n', i) + 2 : t.indexOf('\n', i);
  return t.slice(i, fin);
}

test('concordance — même code que le serveur (titreAccorde et ses constantes, texte identique)', () => {
  const serveur = readFileSync(new URL('../../../supabase/functions/copilot-chat/agent/studio-films.ts', import.meta.url), 'utf8');
  const site = readFileSync(new URL('./titreFilm.ts', import.meta.url), 'utf8');
  for (const d of ['const secondes =', 'const RE_DUREE_TITRE =', 'const RE_FORMAT_TITRE =', 'export function titreAccorde(']) {
    assert.equal(bloc(site, d), bloc(serveur, d), d);
  }
});

test('concordance — mêmes résultats que le serveur sur une grille de cas', () => {
  const titres = [
    reseaux.titre, 'Format réseaux 9:16 de 20 s', 'Visite de 45 secondes', 'Film 1 min en 16:9', 'Film de 1 minute', 'Film de 2 minutes 1:1',
    'Clip 20s', 'Clip 20 sec', 'Clip 7,5 s', 'Clip 7.5 s', 'Tour de 3 sites', '3 sites 9:16', 'Ratio 19:16 et 9:160', 'à 10:30 le soir',
    'Arrivée par la rue au coucher du soleil', 'Visite intérieure lumineuse', 'Ma maison', '', 'Version 2 de 20 s et 40 s',
    'Format 16:9 puis 9:16', `${'x'.repeat(74)} de 5 s`, `${'x'.repeat(70)} de 1 min`,
  ];
  const durees = [5, 20, 30, 45, 60, 65, 7.5, 90, 120];
  const formats: ScenarioFilm['format'][] = ['16:9', '9:16', '1:1'];
  let n = 0;
  for (const titre of titres) for (const duree_s of durees) for (const format of formats) {
    const s = avec(reseaux, { titre, duree_s, format });
    const a = titreAccorde(s);
    const b = titreAccordeServeur(s);
    assert.deepEqual(a, b, `${titre} / ${duree_s} / ${format}`);
    assert.equal(a === s, b === s, `même objet ? ${titre} / ${duree_s} / ${format}`);
    n++;
  }
  assert.equal(n, titres.length * durees.length * formats.length);
});

test('éditeur — durée changée : titre corrigé en direct ; retour à la durée reçue : titre reçu, carte non retouchée', () => {
  assert.equal(reseaux.titre, 'Format réseaux 9:16 de 20 s');
  let s = reseaux;
  for (let i = 0; i < s.plans.length; i++) s = titreEnDirect(reseaux, s, majPlan(s, i, { duree_s: 7.5 }));
  assert.equal(s.duree_s, 30);
  assert.equal(s.titre, 'Format réseaux 9:16 de 30 s');
  assert.deepEqual(s, titreAccordeServeur(s), 'déjà accordé pour le serveur');
  assert.ok(validerScenario(s).ok);
  // Étape intermédiaire : 22,5 s (un seul plan à 7,5 s) → « 22,5 s ».
  assert.equal(titreEnDirect(reseaux, reseaux, majPlan(reseaux, 0, { duree_s: 7.5 })).titre, 'Format réseaux 9:16 de 22,5 s');
  for (let i = 0; i < s.plans.length; i++) s = titreEnDirect(reseaux, s, majPlan(s, i, { duree_s: 5 }));
  assert.equal(s.titre, reseaux.titre);
  assert.equal(estRetouche(reseaux, s), false);
});

test('éditeur — format changé : titre corrigé en direct (et aller-retour)', () => {
  const a = titreEnDirect(reseaux, reseaux, avec(reseaux, { format: '16:9' }));
  assert.equal(a.titre, 'Format réseaux 16:9 de 20 s');
  const b = titreEnDirect(reseaux, a, avec(a, { format: '1:1' }));
  assert.equal(b.titre, 'Format réseaux 1:1 de 20 s');
  const c = titreEnDirect(reseaux, b, avec(b, { format: '9:16' }));
  assert.equal(c.titre, reseaux.titre);
  assert.equal(estRetouche(reseaux, c), false);
});

test('éditeur — titre sans durée ni format (écrit à la main ou proposé) : jamais modifié, même objet', () => {
  for (const titre of ['Arrivée par la rue au coucher du soleil', 'Ma belle maison', 'Tour de 3 sites']) {
    const recu = avec(reseaux, { titre });
    const apres = majPlan(recu, 0, { duree_s: 12 });
    assert.equal(titreEnDirect(recu, recu, apres), apres);
    const f = avec(recu, { format: '1:1' });
    assert.equal(titreEnDirect(recu, recu, f), f);
  }
  // Propositions d'origine sans durée dans le titre (scénarios 1 et 2) : inchangées.
  for (const p of props.filter((x) => x !== reseaux)) {
    const apres = majPlan(p, 0, { duree_s: 9 });
    assert.equal(titreEnDirect(p, p, apres).titre, p.titre);
  }
});

test('éditeur — minutes : « 1 min » → 55 s → « 55 s » ; retour à 60 s → « 1 min » (titre reçu)', () => {
  const recu = avec(reseaux, { titre: 'Visite express 1 min', duree_s: 60, plans: reseaux.plans.map((p) => ({ ...p, duree_s: 15 })) });
  const a = titreEnDirect(recu, recu, majPlan(recu, 0, { duree_s: 10 }));
  assert.equal(a.duree_s, 55);
  assert.equal(a.titre, 'Visite express 55 s');
  const b = titreEnDirect(recu, a, majPlan(a, 0, { duree_s: 15 }));
  assert.equal(b.titre, 'Visite express 1 min');
  // Le serveur appliqué au titre affiché (« 55 s » à 60 s) donnerait « 60 s » : même règle, autre point de départ ; les
  // deux titres sont « accordés » (le serveur ne les change plus).
  assert.equal(titreAccordeServeur(b), b);
});

test('éditeur — titre changé par ailleurs (pas celui tiré du titre reçu) : on repart du titre affiché, même règle', () => {
  const avant = avec(reseaux, { titre: 'Teaser 9:16 de 20 s pour Instagram' });
  const apres = majPlan(avant, 0, { duree_s: 10 });
  const r = titreEnDirect(reseaux, avant, apres);
  assert.equal(r.titre, 'Teaser 9:16 de 25 s pour Instagram');
  assert.deepEqual(r, titreAccordeServeur(apres));
  // Titre retouché dans la MÊME modification : c'est lui qui sert de base.
  const t = titreEnDirect(reseaux, reseaux, avec(majPlan(reseaux, 0, { duree_s: 10 }), { titre: 'Mon film' }));
  assert.equal(t.titre, 'Mon film');
});

test('éditeur — sans scénario reçu (onglet inconnu) : règle serveur appliquée au scénario retouché', () => {
  const apres = majPlan(reseaux, 0, { duree_s: 10 });
  assert.deepEqual(titreEnDirect(undefined, reseaux, apres), titreAccordeServeur(apres));
});

test('branchement — la carte passe chaque retouche par titreEnDirect', () => {
  const carte = readFileSync(new URL('../../spaces/copilot/studio3d/CarteScenarioFilm.tsx', import.meta.url), 'utf8');
  assert.match(carte, /import \{ titreEnDirect \} from '@\/lib\/studio\/titreFilm';/);
  assert.match(carte, /const changer = \(n: ScenarioFilm\) => setLocaux\(\(l\) => l\.map\(\(x, i\) => \(i === choix \? titreEnDirect\(carte\.propositions\[i\], x, n\) : x\)\)\);/);
});
