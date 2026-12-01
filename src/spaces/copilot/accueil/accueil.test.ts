// src/spaces/copilot/accueil/accueil.test.ts
// Intégration MPP 2 — grille d'accueil de /mimmozia : 9 cartes, honnêteté (« bientôt » = capacité pas encore disponible
// depuis le chat seul), un clic PRÉREMPLIT ou ouvre le sélecteur (jamais d'envoi), anciennes analyses gardées,
// rendu et accessibilité (rendu serveur React, sans navigateur). Lancement : node --test (inclus dans npm test).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MapPin } from 'lucide-react';
import { activerCarte, cartesAccueil, lecturePlansActive, nomAccessible } from './cartesAccueil.ts';
import { AccueilCartes } from './AccueilCartes.ts';

test('9 cartes, dans l’ordre demandé ; « bientôt » exactement là où le chat seul ne suffit pas encore', () => {
  const sans = cartesAccueil({ lecturePlans: false });
  assert.deepEqual(sans.map((c) => c.id), ['deposer-plan', 'mission-complete', 'etudier-terrain', 'etude-marche', 'faisabilite', 'bilan-promoteur', 'bim-cout', 'plans-architecte', 'visuels']);
  assert.deepEqual(sans.filter((c) => c.etat === 'bientot').map((c) => c.id), ['deposer-plan', 'mission-complete', 'faisabilite', 'bim-cout', 'plans-architecte', 'visuels']);
  const avec = cartesAccueil({ lecturePlans: true });
  assert.equal(avec.find((c) => c.id === 'deposer-plan')!.etat, 'disponible', 'lecture des plans activée (VITE_MIMMO_LECTURE_PLANS=actif)');
  for (const c of sans) {
    assert.ok(c.explication.length > 5 && c.explication.length <= 90, `${c.id} : une ligne d’explication`);
    if (c.etat === 'bientot') assert.ok(c.enCours, `${c.id} : une carte « bientôt » explique ce qui est en cours`);
    if (c.action.type === 'expliquer') assert.equal(c.etat, 'bientot');
  }
  // Pas de promesse non tenue : le bilan ne promet ni TRI ni trésorerie (non calculés par le chat).
  assert.doesNotMatch(sans.find((c) => c.id === 'bilan-promoteur')!.explication, /TRI|trésorerie/);
  assert.equal(nomAccessible(sans[1]!), 'Mission complète à la carte (bientôt) — Choisissez les études, recevez le dossier.');
  assert.equal(lecturePlansActive({ VITE_MIMMO_LECTURE_PLANS: 'actif' }), true);
  assert.equal(lecturePlansActive({ VITE_MIMMO_LECTURE_PLANS: '1' }), false);
  assert.equal(lecturePlansActive(undefined), false);
});

test('Un clic préremplit ou ouvre le sélecteur, n’envoie jamais rien', () => {
  const journal: string[] = [];
  const effets = { preremplir: (t: string) => journal.push(`saisie:${t}`), ouvrirFichiers: () => journal.push('fichiers'), annoncer: (t: string | null) => journal.push(`annonce:${t ?? ''}`) };
  const cartes = cartesAccueil({ lecturePlans: false });
  activerCarte(cartes.find((c) => c.id === 'mission-complete')!, effets);
  assert.deepEqual(journal.splice(0), ['annonce:Le configurateur de mission arrive : en attendant, complétez l’adresse et Mimmo vous présente les études disponibles.', 'saisie:Je voudrais une mission complète pour ']);
  activerCarte(cartes.find((c) => c.id === 'deposer-plan')!, effets);
  assert.equal(journal.at(-1), 'fichiers');
  journal.length = 0;
  activerCarte(cartes.find((c) => c.id === 'bim-cout')!, effets);
  assert.equal(journal.length, 1, 'carte « bientôt » sans demande traitable : explication seule');
  assert.match(journal[0]!, /Studio 3D \(mode expert/);
  journal.length = 0;
  activerCarte(cartes.find((c) => c.id === 'etudier-terrain')!, effets);
  assert.deepEqual(journal, ['annonce:', 'saisie:Étudie ce terrain : règles du PLU, constructibilité, risques et contraintes : ']);
  // Le composant ne connaît aucune fonction d'envoi.
  const source = readFileSync(new URL('./AccueilCartes.ts', import.meta.url), 'utf8') + readFileSync(new URL('./cartesAccueil.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /\bsend\(|startWith|onSend|fetch\(/);
});

test('Rendu et accessibilité : boutons natifs, « bientôt » lu, zone d’annonce, dépliage des anciennes analyses', () => {
  const props = { lecturePlans: false, onPreremplir: () => {}, onOuvrirFichiers: () => {}, analysesHistoriques: ['Estimer un bien', 'Calculer une rentabilité', 'Expliquer un DPE', 'Trouver des opportunités', 'Analyser une adresse'].map((t) => ({ title: t, subtitle: 'synthétique', icon: MapPin, onClick: () => {} })) };
  const html = renderToStaticMarkup(createElement(AccueilCartes, props));
  assert.equal((html.match(/<button type="button" class="mpp-accueil__carte/g) ?? []).length, 14, '9 cartes + 5 anciennes analyses, boutons natifs');
  assert.equal((html.match(/data-carte="/g) ?? []).length, 9);
  assert.equal((html.match(/mpp-accueil__carte--bientot/g) ?? []).length, 6);
  assert.match(html, /aria-label="Déposer un plan \(bientôt\) — DXF ou PDF/);
  assert.match(html, /role="status" aria-live="polite"/);
  assert.match(html, /<button type="button" class="mpp-accueil__toutes" aria-expanded="false" aria-controls="[^"]+">Voir toutes les analyses/);
  assert.match(html, /<ul id="[^"]+" class="mpp-accueil__autres" role="list" hidden="">/);
  for (const t of ['Estimer un bien', 'Calculer une rentabilité', 'Expliquer un DPE', 'Trouver des opportunités', 'Analyser une adresse']) assert.ok(html.includes(t), `ancienne entrée gardée : ${t}`);
  assert.doesNotMatch(html, /<a |href=/, 'aucun lien qui quitterait le chat');
  const deplie = renderToStaticMarkup(createElement(AccueilCartes, { ...props, deplieInitial: true }));
  assert.match(deplie, /aria-expanded="true"/);
  assert.doesNotMatch(deplie, /mpp-accueil__autres" role="list" hidden/);
  const actif = renderToStaticMarkup(createElement(AccueilCartes, { ...props, lecturePlans: true }));
  assert.equal((actif.match(/mpp-accueil__carte--bientot/g) ?? []).length, 5);
});

test('Accueil : « Ouvrir l’atelier 3D » remplacé par « Déposer un plan » (une seule interface), grille branchée', () => {
  const page = readFileSync(new URL('../MimmozIAPage.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(page, /Ouvrir l’atelier 3D/);
  assert.match(page, /className="mzia-studio-hero__secondary" onClick=\{\(\) => fileInputRef\.current\?\.click\(\)\}>Déposer un plan</);
  assert.match(page, /<AccueilCartes[\s\S]{0,400}?onOuvrirFichiers=\{\(\) => fileInputRef\.current\?\.click\(\)\}/);
  assert.match(page, /QUICK_ACTIONS\.filter\(\(qa\) => qa\.title !== 'Étudier un terrain'\)/);
});
