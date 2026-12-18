// src/spaces/copilot/accueil/accueilGrille.test.ts
// ACCUEIL-CARTES-1 — l'état des cartes d'accueil vient de la GRILLE ACTIVE publiée (une carte est « disponible » dès
// qu'un de ses modules l'est) ; sans grille chargée, comportement d'avant. Lancement : node --test (inclus dans npm test).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { activerCarte, cartesAccueil, MODULES_GRILLE_PAR_CARTE, type ModuleGrilleAccueil } from './cartesAccueil.ts';
import { AccueilCartes } from './AccueilCartes.ts';
import { grilleActive } from '../../../../supabase/functions/_shared/billing/catalogue.ts';

const CODES = ['M01', 'M02', 'M03', 'M04', 'M05', 'M06', 'M07', 'M08', 'M09', 'M10', 'M11', 'M12a', 'M12b', 'M13', 'M13b', 'M14', 'M15', 'M16', 'M17', 'M18', 'M19'];
const grille = (ouverts: readonly string[]): ModuleGrilleAccueil[] => CODES.map((code) => ({ code, statutOffre: ouverts.includes(code) ? 'disponible' : 'bientot' }));
/** Grille 2026-12-l telle que publiée le 18/12 (ouverts : terrain, marché, M02, M06, M07, M08, M12a, M12b, M13, M14, M15, M18). */
const GRILLE_L = grille(['M01', 'M02', 'M03', 'M04', 'M05', 'M06', 'M07', 'M08', 'M12a', 'M12b', 'M13', 'M14', 'M15', 'M18']);
const etats = (cs: ReturnType<typeof cartesAccueil>) => Object.fromEntries(cs.map((c) => [c.id, c.etat]));

test('Sans grille chargée : exactement le comportement d’avant (états du code)', () => {
  for (const lecturePlans of [false, true]) {
    assert.deepEqual(cartesAccueil({ lecturePlans, grille: null }), cartesAccueil({ lecturePlans }));
    assert.deepEqual(cartesAccueil({ lecturePlans, grille: undefined }), cartesAccueil({ lecturePlans }));
  }
});

test('Grille 2026-12-l : les 9 cartes sont disponibles, même sans VITE_MIMMO_LECTURE_PLANS', () => {
  const cs = cartesAccueil({ lecturePlans: false, grille: GRILLE_L });
  assert.deepEqual(cs.map((c) => c.id), ['deposer-plan', 'mission-complete', 'etudier-terrain', 'etude-marche', 'faisabilite', 'bilan-promoteur', 'bim-cout', 'plans-architecte', 'visuels']);
  assert.deepEqual(cs.filter((c) => c.etat === 'bientot').map((c) => c.id), []);
  for (const c of cs) {
    assert.equal(c.enCours, undefined, `${c.id} : pas de phrase « en cours » sur une carte disponible`);
    assert.notEqual(c.action.type, 'expliquer', `${c.id} : une carte disponible prérempli ou ouvre le sélecteur`);
    assert.ok(c.explication.length > 5 && c.explication.length <= 90, `${c.id} : une ligne d’explication`);
  }
  const html = renderToStaticMarkup(createElement(AccueilCartes, { lecturePlans: false, grille: GRILLE_L, onPreremplir: () => {}, onOuvrirFichiers: () => {}, analysesHistoriques: [] }));
  assert.equal((html.match(/mpp-accueil__carte--bientot/g) ?? []).length, 0);
  assert.match(html, /aria-label="Plans de principe cotés — Plan de masse et plans cotés par niveau, à reprendre par un architecte\."/);
});

test('Textes honnêtes : plans de principe cotés, maquette 3D sans IFC, programme de logements, visite 360° « bientôt »', () => {
  const cs = cartesAccueil({ lecturePlans: false, grille: GRILLE_L });
  const c = (id: string) => cs.find((x) => x.id === id)!;
  assert.equal(c('plans-architecte').titre, 'Plans de principe cotés');
  assert.equal(c('plans-architecte').explication, 'Plan de masse et plans cotés par niveau, à reprendre par un architecte.');
  assert.doesNotMatch(c('plans-architecte').titre + c('plans-architecte').explication, /architecte’|d’architecte|d'architecte|coupes|façades|PMR/);
  assert.match(c('bim-cout').explication, /Maquette 3D, chiffrage par lot, DPGF/);
  assert.doesNotMatch(c('bim-cout').titre + c('bim-cout').explication, /IFC|BIM/);
  assert.doesNotMatch(c('faisabilite').explication, /bientôt/);
  assert.match(c('faisabilite').explication, /programme de logements/);
  assert.match(c('visuels').explication, /visite 360° bientôt/, 'M16 fermé : la visite n’est pas promise');
  assert.doesNotMatch(cartesAccueil({ lecturePlans: false, grille: grille([...CODES]) }).find((x) => x.id === 'visuels')!.explication, /bientôt/);
  assert.match(c('deposer-plan').explication, /incluse dans une mission/, 'M02 ouvert sans lecture directe : lecture dans la mission');
  assert.match(cartesAccueil({ lecturePlans: true, grille: GRILLE_L })[0]!.explication, /lit niveaux, pièces et surfaces/);
});

test('Règle : une carte est disponible dès qu’UN de ses modules l’est, sinon « bientôt »', () => {
  const fermee = grille(['M01', 'M03', 'M04', 'M05', 'M13']);
  assert.deepEqual(etats(cartesAccueil({ lecturePlans: false, grille: fermee })), {
    'deposer-plan': 'bientot', 'mission-complete': 'disponible', 'etudier-terrain': 'disponible', 'etude-marche': 'disponible',
    faisabilite: 'bientot', 'bilan-promoteur': 'disponible', 'bim-cout': 'bientot', 'plans-architecte': 'bientot', visuels: 'bientot',
  });
  const cs = cartesAccueil({ lecturePlans: false, grille: fermee });
  for (const x of cs) if (x.etat === 'bientot') assert.ok(x.enCours, `${x.id} : une carte « bientôt » explique ce qui est en cours`);
  assert.equal(cs[0]!.explication, 'DXF ou PDF + adresse : Mimmo lit niveaux, pièces et surfaces, puis pose ses questions.');
  assert.equal(cartesAccueil({ lecturePlans: true, grille: fermee })[0]!.etat, 'disponible', 'interrupteur de lecture directe toujours respecté');
  // Un seul module suffit.
  for (const [id, codes] of Object.entries(MODULES_GRILLE_PAR_CARTE)) {
    for (const code of codes) {
      const e = etats(cartesAccueil({ lecturePlans: false, grille: grille([code]) }));
      assert.equal(e[id], 'disponible', `${id} disponible avec ${code} seul`);
    }
  }
  assert.equal(etats(cartesAccueil({ lecturePlans: false, grille: grille(['M12b']) }))['bim-cout'], 'disponible');
  assert.equal(etats(cartesAccueil({ lecturePlans: false, grille: grille(['M15']) })).visuels, 'disponible');
  assert.equal(etats(cartesAccueil({ lecturePlans: false, grille: grille([]) }))['mission-complete'], 'bientot');
});

test('Clic sur une carte devenue disponible : préremplit, n’annonce rien, n’envoie rien', () => {
  const journal: string[] = [];
  const effets = { preremplir: (t: string) => journal.push(`saisie:${t}`), ouvrirFichiers: () => journal.push('fichiers'), annoncer: (t: string | null) => journal.push(`annonce:${t ?? ''}`) };
  const cs = cartesAccueil({ lecturePlans: false, grille: GRILLE_L });
  activerCarte(cs.find((c) => c.id === 'plans-architecte')!, effets);
  assert.deepEqual(journal.splice(0), ['annonce:', 'saisie:Je voudrais les plans de principe cotés (plan de masse, plans par niveau) de mon projet. Adresse : ']);
  activerCarte(cs.find((c) => c.id === 'bim-cout')!, effets);
  assert.match(journal.splice(0).join('|'), /^annonce:\|saisie:Je voudrais la maquette 3D/);
  activerCarte(cs.find((c) => c.id === 'deposer-plan')!, effets);
  assert.deepEqual(journal.splice(0), ['annonce:', 'fichiers']);
});

test('Branchement : la page passe la grille active seulement si la grille publiée est en vigueur ; codes connus du catalogue', () => {
  const page = readFileSync(new URL('../MimmozIAPage.tsx', import.meta.url), 'utf8');
  assert.match(page, /<AccueilCartes[\s\S]{0,300}?grille=\{grillePublieeEnVigueur\(\) \? grilleActive\(\)\.modules : null\}/);
  const connus = new Set(grilleActive().modules.map((m) => m.code));
  for (const codes of Object.values(MODULES_GRILLE_PAR_CARTE)) for (const c of codes) assert.ok(connus.has(c), `${c} existe dans le catalogue`);
  // Grille du code (non publiée) passée telle quelle : même règle (M06 et M13 ouverts dans le code).
  const e = etats(cartesAccueil({ lecturePlans: false, grille: grilleActive().modules }));
  assert.equal(e.faisabilite, 'disponible');
});
