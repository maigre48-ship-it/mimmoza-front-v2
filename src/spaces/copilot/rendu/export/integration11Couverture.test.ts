// INTEGRATION-11 — décision d'Albé du 07/12/2026 : petite liste pour CHANGER l'illustration de couverture à côté du
// bouton « Dossier banque » : « Automatique (selon le programme) » par défaut + les six illustrations ; sans effet quand
// le projet a un vrai visuel (dit à l'écran) ; règle automatique (mot « résidence » compris) inchangée. Données FICTIVES.
// ESBUILD_MODULE=… node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/integration11Couverture.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ImageProjet } from '../../../../../supabase/functions/_shared/conversation/blocs.ts';
import { PROJET_VIDE, type DonneesProjet } from './donneesProjet.ts';
import {
  CHOIX_AUTOMATIQUE, choisirIllustration, CLES_ILLUSTRATION, couvertureDossierBanque, couvertureSansVisuel, illustrationDuChoix,
  ILLUSTRATIONS_COUVERTURE, LIBELLES_ILLUSTRATION, lireChoixIllustration, MENTION_ILLUSTRATION, noteIllustrationCouverture,
  OPTIONS_ILLUSTRATION_COUVERTURE, LEGENDE_RENDU_PROJET,
} from './couverture.ts';
import { ChoixIllustrationDossier } from '../../components/DocumentsProjet.tsx';

const EDITE = '2026-12-07';
const projet = (p: Partial<DonneesProjet> = {}): DonneesProjet => ({
  ...PROJET_VIDE, parcelle: { idu: '64999000AB0123', commune: 'Villefictive', insee: '64999', surfaceM2: 1450 }, ...p,
});
const IMG = (id: string, nature: ImageProjet['nature']): ImageProjet =>
  ({ id, media: { seau: 'studio-rendus', chemin: `synthetique/${id}.jpg`, largeur: 1600, hauteur: 1000 }, nature, legende: 'Perspective depuis la rue', origine: { type: 'studio_job', id: 'job-1' } });

test('liste : « Automatique (selon le programme) » d’abord, puis les six illustrations, libellés en français', () => {
  assert.equal(OPTIONS_ILLUSTRATION_COUVERTURE.length, 7);
  assert.deepEqual(OPTIONS_ILLUSTRATION_COUVERTURE[0], { valeur: CHOIX_AUTOMATIQUE, libelle: 'Automatique (selon le programme)' });
  assert.deepEqual(OPTIONS_ILLUSTRATION_COUVERTURE.slice(1).map((o) => o.valeur), [...CLES_ILLUSTRATION]);
  for (const o of OPTIONS_ILLUSTRATION_COUVERTURE) assert.doesNotMatch(o.libelle, /_|conforme/i, o.libelle);
  assert.equal(new Set(OPTIONS_ILLUSTRATION_COUVERTURE.map((o) => o.libelle)).size, 7);
});

test('lecture sans confiance : seule une clé connue est retenue, tout le reste → automatique', () => {
  for (const k of CLES_ILLUSTRATION) assert.equal(lireChoixIllustration(k), k);
  for (const v of [null, undefined, '', 'auto', 'xyz', '__proto__', 'toString', 'constructor', 3, {}]) assert.equal(lireChoixIllustration(v), CHOIX_AUTOMATIQUE, String(v));
  assert.equal(illustrationDuChoix(CHOIX_AUTOMATIQUE), null);
  assert.equal(illustrationDuChoix('maisons_mitoyennes'), 'maisons_mitoyennes');
});

test('sans visuel : le choix remplace l’automatique (mention toujours présente) ; automatique = règle inchangée', () => {
  const d = projet({ titre: 'Résidence les Tilleuls' });
  const auto = couvertureDossierBanque(d, EDITE, { illustration: illustrationDuChoix(CHOIX_AUTOMATIQUE) });
  assert.equal(auto.image.source, 'illustration');
  assert.equal(auto.image.source === 'illustration' && auto.image.cle, 'residence_jardin', 'mot « résidence » : règle actuelle gardée');
  for (const cle of CLES_ILLUSTRATION) {
    const c = couvertureDossierBanque(d, EDITE, { illustration: illustrationDuChoix(cle) });
    assert.ok(c.image.source === 'illustration');
    if (c.image.source !== 'illustration') continue;
    assert.equal(c.image.cle, cle);
    assert.equal(c.image.chemin, ILLUSTRATIONS_COUVERTURE[cle].chemin);
    assert.equal(c.image.legende, MENTION_ILLUSTRATION);
  }
  assert.match(noteIllustrationCouverture(d, CHOIX_AUTOMATIQUE), /« Résidence autour d’un jardin » choisie selon le programme/);
  assert.match(noteIllustrationCouverture(d, 'maisons_individuelles'), /« Maisons individuelles » \(votre choix\), avec la mention « Illustration — ne représente pas le projet »/);
  // Règle automatique inchangée (COUVERTURE-1) :
  assert.equal(choisirIllustration({ textes: ['Résidence de 40 logements'], logements: null, niveauxMax: null }).cle, 'residence_jardin');
});

test('avec un vrai visuel : la liste est SANS EFFET (visuel du projet en couverture) et l’écran le dit ; repli = illustration choisie', () => {
  const d = projet({ visuels: [IMG('r1', 'rendu_fidele')] });
  const c = couvertureDossierBanque(d, EDITE, { illustration: 'maisons_mitoyennes' });
  assert.equal(c.image.source, 'projet');
  assert.equal(c.image.legende, LEGENDE_RENDU_PROJET);
  assert.match(noteIllustrationCouverture(d, 'maisons_mitoyennes'), /^Sans effet : le projet a un visuel/);
  assert.match(noteIllustrationCouverture(d, CHOIX_AUTOMATIQUE), /^Sans effet/);
  const repli = couvertureSansVisuel(c);
  assert.ok(repli.image.source === 'illustration' && repli.image.cle === 'maisons_mitoyennes' && repli.image.legende === MENTION_ILLUSTRATION);
});

test('écran : la liste (7 choix, valeur choisie) et la phrase d’effet ; aucun nom interne', () => {
  const html = renderToStaticMarkup(h(ChoixIllustrationDossier, { valeur: 'immeuble_ville', note: 'Sans effet : le projet a un visuel, la couverture du dossier banque le montre.', onChange: () => {} }));
  assert.ok(html.includes('aria-label="Illustration de couverture du dossier banque"'));
  assert.equal((html.match(/<option /g) ?? []).length, 7);
  assert.match(html, /<option value="immeuble_ville" selected="">Immeuble de ville<\/option>/);
  assert.match(html, /Automatique \(selon le programme\)/);
  assert.match(html, /Sans effet : le projet a un visuel/);
  for (const k of Object.values(LIBELLES_ILLUSTRATION)) assert.ok(html.includes(k), k);
  assert.doesNotMatch(html, /conforme|INTEGRATION|COUVERTURE-1/i);
});

test('câblage : DocumentsProjet garde le choix par conversation et le passe à l’export ; l’export le passe à la couverture', () => {
  const comp = readFileSync(new URL('../../components/DocumentsProjet.tsx', import.meta.url), 'utf8');
  assert.ok(comp.includes("nature === 'dossier_banque' && <ChoixIllustrationDossier"), 'liste à côté du bouton « Dossier banque » seulement');
  assert.ok(comp.includes('exporterDossierProjet(nature, format, messages, complements, { illustration: illustrationDuChoix(illustration) })'));
  assert.ok(comp.includes('mimmoza.couverture.illustration.v1:'));
  const exp = readFileSync(new URL('./exporterDossierProjet.ts', import.meta.url), 'utf8');
  assert.ok(exp.includes('couvertureDossierBanque(donnees, edite, { adresse: complements.adresse, illustration: options.illustration ?? null })'));
});
