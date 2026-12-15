// src/spaces/copilot/rendu/livrablesUx1Front.test.ts
// LIVRABLES-UX-1 — constat d'Albé en production (15/12, 17:56, mission à la carte Ascain AI0001 + AI0002, M01 M03 M04 M05
// M06 M07 M13) : « quand je clique ça ne s'ouvre pas ; j'ai plusieurs boutons mais ils sont inutiles ».
//   · cartes « Livrables » : défilent jusqu'à la section du module (repère `data-mzr-section`), M07 ouvre la maquette ;
//   · « Voir le résultat » sur chaque étape terminée de « Avancement de la mission » ;
//   · bouton « Ouvrir la maquette 3D » sous le bloc de M07 (plus seulement en bas de la réponse) ;
//   · BOUT EN BOUT côté site avec la carte `data.maquette_3d` RÉELLE de la mission (copilot_tool_calls
//     1dcd4dab…, relue en SELECT le 15/12) : carte lue → événement → écouteur (même chemin que MimmozIAPage) → plan
//     dessiné, meublé, gardé sur l'appareil → /maquette-3d/<id> relu. Le dessin prenait ≈ 63 s (onglet figé) : garde < 20 s.
// Lancement : node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/livrablesUx1Front.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as module from 'node:module';
import { readFileSync } from 'node:fs';

const RACINE_SHARED = new URL('../../../../supabase/functions/_shared/', import.meta.url).href;
module.registerHooks({
  resolve: (s, c, next) => (s.startsWith('@shared/') ? next(`${RACINE_SHARED}${s.slice('@shared/'.length)}.ts`, c)
    : s.endsWith('.css') ? { url: 'data:text/javascript,', shortCircuit: true }
    : next(s, c)),
});

// Stockage de l'appareil (planLocal) : la maquette proposée y est gardée, la page /maquette-3d l'y relit.
const stock = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => stock.get(k) ?? null, setItem: (k: string, v: string) => { stock.set(k, String(v)); },
  removeItem: (k: string) => { stock.delete(k); }, clear: () => stock.clear(), key: () => null, get length() { return stock.size; },
};

const { createElement } = await import('react');
const { renderToStaticMarkup } = await import('react-dom/server');
const S = await import('./sectionsMission.ts');
const { lireCarteMaquette3D, demanderOuvertureMaquette, cartesMaquette3D } = await import('../studio3d/carteMaquette3D.ts');
const { EVENEMENT_OUVRIR_MAQUETTE_3D } = await import('../../../lib/maquette3d/convergence.ts');
const { ouvrirPropositionMission } = await import('../../visite/maquetteProposee.ts');
const { relirePlan } = await import('../../../lib/maquette3d/planLocal.ts');
const { GrilleLivrables, gesteLivrableMission } = await import('./composants/GrilleLivrables.tsx');
const { ProgressionTaches } = await import('./composants/ProgressionTaches.tsx');
const { ContexteRendu } = await import('./contexte.ts');

const MISSION = 'mc-115bed65-e614-4dc1-a75a-eb6a437cb00e';
const CARTE_PROD = JSON.parse(readFileSync(new URL('./__fixtures__/maquette3d-mission-ascain-2026-12-15.json', import.meta.url), 'utf8'));
const appelProd = () => ({ id: 'toolu_prod', name: 'mission_carte', status: 'success', output: { status: 'ok', data: { kind: 'mission_carte_v1', maquette_3d: CARTE_PROD } } });
/** Titres des 15 blocs de la sortie RÉELLE (même ordre ; relus en SELECT le 15/12). */
const BLOCS_PROD: Record<string, unknown>[] = [
  { type: 'progression_taches', titre: 'Avancement de la mission' },
  { type: 'texte', markdown: '### Identification foncière — 2 parcelles\n| Parcelle | Commune |' },
  { type: 'contraintes_reglementaires', titre: 'Urbanisme — 64065000AI0002, ASCAIN' },
  { type: 'texte', markdown: '### Unité foncière — 2 parcelles, une seule zone (UC)\n| Parcelle |' },
  { type: 'texte', id: 'fiche-relecture-1-document', markdown: '### Fiche de relecture — synthèse d’urbanisme 64065000AI0002, ASCAIN\n\n*Fiche*' },
  { type: 'texte', markdown: '_Document indicatif, à valider par un professionnel._ Le statut de la synthèse vaut au mieux « indicatif ».' },
  { type: 'texte', markdown: '### Risques (Géorisques) — 2 parcelles\nUne lecture Géorisques par parcelle' },
  { type: 'etude_marche', titre: 'Étude de marché' },
  { type: 'contraintes_reglementaires', titre: 'Contrôle du gabarit — programme M06' },
  { type: 'texte', markdown: '### Programme et faisabilité — plafond théorique\nCalcul automatique' },
  { type: 'texte', markdown: '### Maquette 3D et volumétrie — proposition Mimmoza\nMimmoza dessine une maquette' },
  { type: 'synthese_financiere', titre: 'Bilan promoteur au prix d’acquisition saisi, comparé à la charge foncière admissible' },
  { type: 'texte', markdown: '### Prix d’acquisition comparé à la charge foncière admissible\n| | Montant HT |' },
  { type: 'grille_livrables', titre: 'Livrables' },
  { type: 'texte', markdown: '### Récapitulatif de la mission\n\nDevis : 1680 jetons' },
];
const LIVRABLES = [
  ['M01', 'Identification foncière et cadastre', 1], ['M03', 'Urbanisme et PLU', 2], ['M04', 'Risques', 6], ['M05', 'Étude de marché', 7],
  ['M06', 'Programme et faisabilité', 9], ['M07', 'Maquette 3D et volumétrie', 10], ['M13', 'Bilan promoteur', 11],
] as const;
const texte = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, '\'').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ');

test('A1 — chaque livrable de la mission réelle trouve SA section dans la réponse (repère = titre du bloc)', () => {
  const titres = BLOCS_PROD.map(S.titreDeBloc);
  assert.equal(titres[1], 'Identification foncière — 2 parcelles');
  assert.equal(titres[5], '', 'bloc sans intertitre : pas de repère');
  for (const [code, titre, attendu] of LIVRABLES) {
    assert.equal(S.indexSection(titres, titre), attendu, `${code} ${titre}`);
    assert.equal(S.codeModuleMission(`${MISSION}-${code}`), code);
  }
  assert.equal(S.indexSection(titres, 'Maquette 3D et volumétrie (FICTIF)'), 10, 'mention de démonstration ignorée');
  assert.equal(S.codeModuleMission('document-navigateur:dossier_banque:' + MISSION), null);
  assert.equal(S.codeModuleMission('7d0f2a4e-1111-4222-8333-444455556666'), null, 'livrable de projet : geste d’avant');
  assert.equal(S.estBlocMaquetteMission(BLOCS_PROD[10]), true);
  assert.equal(BLOCS_PROD.filter(S.estBlocMaquetteMission).length, 1);
});

test('A1 — allerALaSection : défile dans la MÊME réponse, signale la section ; introuvable → false (jamais d’exception)', () => {
  const journal: string[] = [];
  const el = (titre: string) => ({
    getAttribute: () => titre, scrollIntoView: () => journal.push(`défile:${titre}`), focus: () => undefined,
    classList: { add: (c: string) => journal.push(`+${c}`), remove: () => undefined },
  });
  const sections = BLOCS_PROD.map(S.titreDeBloc).filter(Boolean).map(el);
  const message = { querySelectorAll: (s: string) => (s === `[${S.ATTRIBUT_SECTION}]` ? sections : []) };
  const bouton = { closest: (s: string) => (s === '.copilot-message' ? message : null) };
  assert.equal(S.allerALaSection(bouton, 'Bilan promoteur', null), true);
  assert.deepEqual(journal, ['défile:Bilan promoteur au prix d’acquisition saisi, comparé à la charge foncière admissible', `+${S.CLASSE_SECTION_ATTEINTE}`]);
  assert.equal(S.allerALaSection(bouton, 'Plans', null), false);
  assert.equal(S.allerALaSection({ closest: () => { throw new Error('x'); } }, 'Risques', null), false);
});

test('A1 / A2 — cartes « Livrables » : elles disent ce qu’elles font ; M07 ouvre la maquette quand la carte est là', () => {
  const carte = lireCarteMaquette3D(appelProd())!;
  assert.ok(carte?.proposition, 'la carte RÉELLE de production est lue');
  assert.equal(gesteLivrableMission({ id: `${MISSION}-M07`, titre: 'Maquette 3D et volumétrie' }, true), 'maquette');
  assert.equal(gesteLivrableMission({ id: `${MISSION}-M07`, titre: 'Maquette 3D et volumétrie' }, false), 'section');
  assert.equal(gesteLivrableMission({ id: `${MISSION}-M13`, titre: 'Bilan promoteur' }, true), 'section');
  assert.equal(gesteLivrableMission({ id: 'livrable-plans-1', titre: 'Plans' }, true), null);
  const bloc = { type: 'grille_livrables', titre: 'Livrables', livrables: LIVRABLES.map(([code, titre]) => ({ id: `${MISSION}-${code}`, type: 'document', titre, statut: 'pret', versionSource: null })) };
  const html = texte(renderToStaticMarkup(createElement(ContexteRendu.Provider, { value: { resoudreMedia: async () => null, maquettes: [carte] } }, createElement(GrilleLivrables as never, { bloc } as never))));
  assert.equal((html.match(/Voir dans la réponse ›/g) ?? []).length, 6);
  assert.equal((html.match(/Ouvrir la maquette 3D ›/g) ?? []).length, 1);
  const sans = texte(renderToStaticMarkup(createElement(ContexteRendu.Provider, { value: { resoudreMedia: async () => null } }, createElement(GrilleLivrables as never, { bloc } as never))));
  assert.equal((sans.match(/Voir dans la réponse ›/g) ?? []).length, 7, 'sans carte de maquette : M07 défile jusqu’à son bloc');
});

test('A3 — « Avancement de la mission » : « Détail » déplie la raison ; chaque étape terminée a « Voir le résultat »', () => {
  const bloc = { type: 'progression_taches', titre: 'Avancement de la mission', origine: 'gestionnaire_taches', etapes: [
    ...LIVRABLES.map(([code, libelle]) => ({ id: `${MISSION}-${code}`, libelle, statut: 'termine', detail: 'Livrable livré et vérifié.' })),
    { id: `${MISSION}-M14`, libelle: 'Perspective', statut: 'echec', detail: 'remboursé' },
    { id: 'job-1', libelle: 'Rendu', statut: 'termine' },
  ] };
  const html = texte(renderToStaticMarkup(createElement(ProgressionTaches as never, { bloc } as never)));
  assert.equal((html.match(/Voir le résultat/g) ?? []).length, 7, 'étapes terminées de la mission seulement');
  assert.equal((html.match(/Détail/g) ?? []).length, 8);
});

test('A2 — BOUT EN BOUT site : carte RÉELLE → événement → écouteur de MimmozIAPage → maquette ouverte et relue (< 20 s)', async () => {
  const [carte] = cartesMaquette3D([appelProd(), { id: 'autre', name: 'get_parcel_plu', status: 'success', output: { status: 'ok', data: {} } }]);
  assert.ok(carte?.proposition);
  // Écouteur : même chemin que MimmozIAPage (proposition → ouvrirPropositionMission → navigation).
  const navigations: string[] = [];
  const cible = new EventTarget();
  cible.addEventListener(EVENEMENT_OUVRIR_MAQUETTE_3D, (e) => {
    const d = (e as CustomEvent).detail;
    d.prise = true;
    if (d.proposition) d.repondre(ouvrirPropositionMission(d.proposition, d.panneau, (u) => navigations.push(u)));
  });
  const reponses: (string | null)[] = [];
  const t0 = Date.now();
  assert.equal(demanderOuvertureMaquette(carte, (m) => reponses.push(m), cible as never), true);
  const duree = Date.now() - t0;
  assert.deepEqual(reponses, [null], 'ouverte, sans message d’erreur');
  assert.equal(navigations.length, 1);
  const m = /^\/maquette-3d\/(p[a-z0-9]+)$/.exec(navigations[0]);
  assert.ok(m, navigations[0]);
  const plan = relirePlan(m![1]);
  assert.ok(plan && plan.maquette.pieces.length > 50, 'la page /maquette-3d relit la maquette gardée sur l’appareil');
  assert.ok(plan!.constats.some((c) => /logements placés sur 24 demandés/.test(c)), 'le programme de M06 est dessiné (réduit si la parcelle ne le permet pas)');
  assert.ok(duree < 20_000, `dessin en ${duree} ms (≈ 63 000 ms avant LIVRABLES-UX-1 : onglet figé au clic)`);
});

test('A2 — le bouton de la maquette proposée se place sous le bloc de M07 (une seule fois), sinon reste en bas', () => {
  const carte = lireCarteMaquette3D(appelProd())!;
  const prep = { cle: 'p', libelle: 'Ouvrir la maquette 3D', preparationId: '11111111-2222-4333-8444-555555555555' };
  assert.equal(S.carteMaquetteEnLigne([{ blocs: BLOCS_PROD }], [prep, carte]), carte);
  assert.equal(S.carteMaquetteEnLigne([{ blocs: BLOCS_PROD.filter((b) => !S.estBlocMaquetteMission(b)) }], [carte]), null, 'pas de bloc M07 : carte en bas, comme avant');
  assert.equal(S.carteMaquetteEnLigne([{ blocs: BLOCS_PROD }], [prep]), null, '3D préparée (studio_preparer_3d) : en bas, comme avant');
  assert.equal(S.carteMaquetteEnLigne([], undefined), null);
  // Le source de CopilotMessage n'affiche plus en bas la carte rendue en ligne (pas de doublon).
  const src = readFileSync(new URL('../components/CopilotMessage.tsx', import.meta.url), 'utf8');
  assert.match(src, /cartesMaquetteBas = carteEnLigne \? cartesMaquette\.filter\(\(c\) => c !== carteEnLigne\) : cartesMaquette/);
  assert.match(src, /<MaquettesDuMessage\.Provider value=\{cartesMaquette\}>\s*<RenduRiche rendus=\{rendus\.rendus\} envoyer=\{onSend\} preRemplir=\{preRemplir\} \/>/);
  const rr = readFileSync(new URL('./RenduRiche.tsx', import.meta.url), 'utf8');
  assert.match(rr, /i === iMaquette && enLigne && <CopilotRenderBoundary label="Maquette 3D"><BoutonMaquette3D carte=\{enLigne\} \/>/);
});
