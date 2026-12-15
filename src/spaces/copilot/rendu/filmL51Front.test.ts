// src/spaces/copilot/rendu/filmL51Front.test.ts
// FILM-L5-1 — rendu (serveur React, sans réseau ni navigateur ni modèle) :
//   1. configurateur du chat avec le bloc RÉEL de l'outil `mission_carte` (COPILOT_MISSION_FILM allumé, scénarios d'ESSAI) :
//      M15 disponible, « Scénario du film (obligatoire) », défaut pré-choisi ; même bloc SANS scénarios : rien de plus ;
//   2. section « Film du projet » du rapport de mission : 1080p seule, 1080p + 4K, en attente (7 jours), remboursé
//      (avec la raison), échec, absent ; interrupteur du site éteint → section non affichée ;
//   3. raccord 4K (travauxLogique, Dossier 3D) : éteint = résultat d'avant ; allumé = clés 4K.
// Lancement (Windows) : node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/filmL51Front.test.ts
// VM Linux : ESBUILD_MODULE=<esbuild Linux>/lib/main.js node --import ./scripts/crochets-tests.mjs --test <ce fichier>
// Pour ce fichier seul : résolution de l'alias `@shared/...` (Vite), feuilles .css vides, adaptateur deno-node du dépôt.
import { test } from 'node:test';
import * as na from 'node:assert/strict';
import * as module from 'node:module';

const RACINE_SHARED = new URL('../../../../supabase/functions/_shared/', import.meta.url).href;
module.registerHooks({
  resolve: (s, c, next) => (s.startsWith('@shared/') ? next(`${RACINE_SHARED}${s.slice('@shared/'.length)}.ts`, c)
    : s.endsWith('.css') ? { url: 'data:text/javascript,', shortCircuit: true }
    : next(s, c)),
});
// @ts-expect-error -- adaptateur .mjs sans déclaration de types (effet de bord seulement : Deno.*, npm:/jsr:/https:).
await import('../../../../supabase/functions/copilot-chat/__outils__/deno-node.mjs');

const { createElement } = await import('react');
const { renderToStaticMarkup } = await import('react-dom/server');
const { validerMessageBlocs } = await import('../../../../supabase/functions/_shared/conversation/blocs.ts');
const { PortFacturationMemoire } = await import('../../../../supabase/functions/_shared/mission-carte/execution.ts');
const { executerOutilMissionCarte } = await import('../../../../supabase/functions/copilot-chat/agent/mission-carte.ts');
const { avecMissionM07 } = await import('../../../../supabase/functions/copilot-chat/agent/mission-m07.ts');
const { avecMissionFilm } = await import('../../../../supabase/functions/copilot-chat/agent/mission-film.ts');
const { scenarioEssai } = await import('../../../../supabase/functions/_shared/mission-file/__outils__/filmFictif.ts');
const { empreinteScenario } = await import('../../../lib/studio/scenarioFilm.ts');
const { ConfigurateurMission } = await import('./composants/ConfigurateurMission.tsx');
const { ContexteRendu } = await import('./contexte.ts');
const { SectionFilmMission } = await import('../agent/film/VueFilmMission.tsx');
const { PHRASE_ATTENTE_FILM, filmMissionAffichable, vueFilmMission } = await import('../agent/film/filmMissionLogique.ts');
const { essaiLocalFilmActif, film4kSiteActif, libelleLien4k, missionFilmSiteActif, FILM_4K_SITE_ACTIF, MISSION_FILM_SITE_ACTIF } = await import('../../../lib/studio/filmSite.ts');
const { lireFilm4k, lireTravail, livraisonDuResultatFilm } = await import('../../../lib/studio/travauxLogique.ts');
const { collecterLivrables } = await import('../../../lib/studio/dossierClient/dossierClientLogique.ts');

type Bloc = Record<string, unknown> & { type: string };
const T0 = Date.UTC(2026, 11, 10, 18, 0, 0);
const U = '00000000-0000-4000-8000-00000000eeee';
const TOUT: Record<string, string> = { COPILOT_MISSION_FILM: 'actif', COPILOT_MISSION_M07: 'actif', COPILOT_MISSION_ASYNC: 'actif', COPILOT_MISSION_MOTEUR_DOSSIER: 'actif', PROJET_CORE_ACCEPTER_V2: '1', COPILOT_MISSION_FOND_SECRET: 'w'.repeat(40) };
const lire = (k: string) => TOUT[k];
const texte = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, '\'').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
const rendreConfig = (b: Bloc) => renderToStaticMarkup(createElement(ContexteRendu.Provider,
  { value: { envoyer: () => undefined, resoudreMedia: async () => null } }, createElement(ConfigurateurMission as never, { bloc: b } as never)));

async function blocReel(): Promise<Bloc> {
  const reel = {
    userId: U, lireSolde: () => Promise.resolve(50_000), creerPort: () => new PortFacturationMemoire(50_000, () => T0),
    executeurs: () => ({}), impossibles: [], prealables: () => ({}),
    fond: { lancer: () => Promise.reject(new Error('non appelé')), reprendre: () => Promise.resolve(null) },
  };
  const deps = avecMissionFilm(avecMissionM07({ maintenant: () => T0, nouvelId: () => 'mc-front-1', reel } as never, lire), lire,
    { scenarios: () => Promise.resolve({ carte: { propositions: [scenarioEssai()], choisi: 0 }, messages: [] }) });
  const s = await executerOutilMissionCarte({ operation: 'devis', modules: ['M07', 'M15'] }, {}, deps);
  const r = validerMessageBlocs(JSON.parse(JSON.stringify(s.data!.mimmoza_blocs)));
  na.ok(r.ok, JSON.stringify(r.erreurs));
  return r.message!.blocs.find((b) => b.type === 'configurateur_mission') as unknown as Bloc;
}

test('configurateur : M15 coché → « Scénario du film (obligatoire) », défaut pré-choisi, rappel dans la confirmation ; bloc sans scénarios : rien de plus', async () => {
  const b = await blocReel();
  const html = rendreConfig(b);
  const t = texte(html);
  na.match(html, /<li class="mzr-config__module mzr-config__module--disponible"><input id="[^"]*-M15"/);
  na.match(t, /Scénario du film \(obligatoire\)/);
  na.match(t, /Essai FILM-MISSION-1 \(proposé par défaut\)/);
  na.match(t, /Scénario proposé dans cette conversation/);
  na.match(t, /Voir les plans/);
  const sf = empreinteScenario(scenarioEssai());
  na.match(html, new RegExp(`<input id="[^"]*-scenario-${sf}" type="radio"[^>]*name="[^"]*-scenario"[^>]*checked=""`));
  na.doesNotMatch(t, /Choisissez le scénario du film/, 'défaut pré-choisi : validation possible');
  na.doesNotMatch(html, /disabled="">Valider la mission/);
  // Même bloc SANS scénarios (serveur éteint) : aucun choix de scénario affiché.
  const sans: Bloc = { ...b };
  delete sans.scenariosFilm;
  delete sans.scenarioFilmDefaut;
  na.doesNotMatch(rendreConfig(sans), /Scénario du film/);
});

const A = U, J = '11111111-2222-4333-8444-555555555555';
const livre = (film: Record<string, unknown>) => ({ resultat: { donnees: { film: { travail_id: J, qualite: 'finale', video_path: `${A}/${J}/film.mp4`, poster_path: `${A}/${J}/affiche.jpg`, duree_s: 62, ...film } } } });
const rendreFilm = (vue: unknown, liens: unknown = { video: 'https://essai.invalid/film.mp4?signe', affiche: 'https://essai.invalid/affiche.jpg?signe' }) =>
  renderToStaticMarkup(createElement(SectionFilmMission as never, { vue, liens, surTelecharger4k: () => undefined, etat4k: 'pret' } as never));

test('rapport de mission : vidéo 1080p seule (URL signée, lecteur + lien), sans lien 4K', () => {
  const v = vueFilmMission({ statut: 'livre', raison: null, jetons_rembourses: 0 }, livre({}));
  na.equal(v.etat, 'livre');
  const html = rendreFilm(v);
  na.match(html, /<video src="https:\/\/essai\.invalid\/film\.mp4\?signe" poster="https:\/\/essai\.invalid\/affiche\.jpg\?signe" controls=""/);
  na.match(texte(html), /Film du projet — prêt/);
  na.match(texte(html), /Ouvrir le film \(1080p\)/);
  na.match(texte(html), /Durée : 1 min 02 s/);
  na.doesNotMatch(html, /4K/);
});

test('rapport de mission : vidéo 1080p + lien 4K (signé au clic, taille affichée) ; le lecteur reste sur le 1080p', () => {
  const v = vueFilmMission({ statut: 'livre', raison: null, jetons_rembourses: 0 }, livre({ video_4k_path: `${A}/${J}/film-4k.mp4`, video_4k_taille_mo: 312.4 }));
  na.ok(v.etat === 'livre' && v.video4k === `${A}/${J}/film-4k.mp4` && v.taille4kMo === 312.4);
  const html = rendreFilm(v);
  na.match(html, /<video src="https:\/\/essai\.invalid\/film\.mp4\?signe"/);
  na.match(texte(html), /Télécharger en 4K \(312,4 Mo\)/);
  na.doesNotMatch(html, /film-4k\.mp4/, 'aucun chemin 4K dans la page : lien signé seulement au clic');
  // Préparation du lien 4K, puis erreur dite.
  na.match(texte(renderToStaticMarkup(createElement(SectionFilmMission as never, { vue: v, liens: null, etat4k: 'signature' } as never))), /Préparation du lien…/);
  na.match(texte(renderToStaticMarkup(createElement(SectionFilmMission as never, { vue: v, liens: null, etat4k: 'erreur' } as never))), /fichier 4K n’est pas encore accessible/);
});

test('rapport de mission : en attente (« rendu en cours sur le poste de production, jusqu’à 7 jours »), en file ou en cours', () => {
  const enFile = vueFilmMission({ statut: 'en_cours', raison: null, jetons_rembourses: 0 }, { travail: { id: J, etat: 'attente_moteur', libelle: 'en attente de la machine de rendu', depuis: '2026-12-10T18:00:00Z' } });
  na.equal(enFile.etat, 'attente');
  const t1 = texte(rendreFilm(enFile, null));
  na.match(t1, /Film du projet — rendu en cours/);
  na.match(t1, /Rendu en cours sur le poste de production, jusqu’à 7 jours/);
  na.match(t1, /remboursé automatiquement/);
  na.match(t1, /En file d’attente/);
  const enCours = vueFilmMission({ statut: 'en_cours', raison: null, jetons_rembourses: 0 }, { travail: { id: J, etat: 'en_cours', libelle: 'Rendu des plans', progression: 55 } });
  na.match(texte(rendreFilm(enCours, null)), /Rendu des plans \(55 %\)/);
  const pasCommence = vueFilmMission({ statut: 'en_attente', raison: null, jetons_rembourses: 0 }, null);
  na.ok(pasCommence.etat === 'attente' && pasCommence.phrase === PHRASE_ATTENTE_FILM);
  na.doesNotMatch(rendreFilm(enFile, null), /<video/);
});

test('rapport de mission : remboursé avec sa raison ; échec non remboursé ; aperçu ou chemin illisible : aucun lecteur ; absent : rien', () => {
  const r = vueFilmMission({ statut: 'rembourse', raison: 'film non livré sous 7 jours (délai dépassé)', jetons_rembourses: 14_900 }, { travail: { id: J } });
  na.equal(r.etat, 'rembourse');
  const t = texte(rendreFilm(r, null));
  na.match(t, /Film du projet — remboursé/);
  na.match(t, /Le film n’a pas pu être livré : film non livré sous 7 jours \(délai dépassé\)\. Il vous est remboursé \(14\s900 jetons\)\./);
  na.equal(vueFilmMission({ statut: 'rembourse', raison: null, jetons_rembourses: 14_900 }, null).etat === 'rembourse'
    && (vueFilmMission({ statut: 'rembourse', raison: null, jetons_rembourses: 14_900 }, null) as { raison: string }).raison, 'raison non précisée');
  na.equal(vueFilmMission({ statut: 'echec', raison: 'x', jetons_rembourses: 14_900 }, null).etat, 'rembourse');
  na.match(texte(rendreFilm(vueFilmMission({ statut: 'echec', raison: 'panne', jetons_rembourses: 0 }, null), null)), /Film du projet — non livré.*panne/);
  na.equal(vueFilmMission({ statut: 'livre', raison: null, jetons_rembourses: 0 }, livre({ qualite: 'apercu' })).etat, 'livre_sans_lien');
  na.equal(vueFilmMission({ statut: 'livre', raison: null, jetons_rembourses: 0 }, livre({ video_path: `${A}/${J}/../x.mp4` })).etat, 'livre_sans_lien');
  na.doesNotMatch(rendreFilm(vueFilmMission({ statut: 'livre', raison: null, jetons_rembourses: 0 }, null)), /<video/);
  na.equal(rendreFilm(vueFilmMission(null, null)), '');
});

// TOUT-EN-LIGNE-1 (À VALIDER PAR ALBÉ) : hors essai local, la CONSTANTE seule décide (éteinte : rien ; allumée : section du film, 4K lue).
test('interrupteurs du site : la constante décide en production (section du film, 4K) ; essai local seulement en développement', () => {
  na.equal(typeof MISSION_FILM_SITE_ACTIF, 'boolean');
  na.equal(typeof FILM_4K_SITE_ACTIF, 'boolean');
  na.equal(missionFilmSiteActif(), MISSION_FILM_SITE_ACTIF);
  na.equal(film4kSiteActif(), FILM_4K_SITE_ACTIF);
  na.equal(filmMissionAffichable({ type: 'mission_carte' }, missionFilmSiteActif()), MISSION_FILM_SITE_ACTIF);
  na.equal(filmMissionAffichable({ type: 'mission_carte' }, true), true);
  na.equal(filmMissionAffichable({ type: 'prospection' }, true), false);
  na.equal(essaiLocalFilmActif({ DEV: true, PROD: false, VITE_FILM_SITE_ESSAI_LOCAL: '1' }), true);
  for (const e of [{ DEV: true, PROD: true, VITE_FILM_SITE_ESSAI_LOCAL: '1' }, { DEV: false, VITE_FILM_SITE_ESSAI_LOCAL: '1' }, { DEV: true, VITE_FILM_SITE_ESSAI_LOCAL: 'true' }, undefined]) {
    na.equal(essaiLocalFilmActif(e), false, JSON.stringify(e));
  }
  na.equal(libelleLien4k(null), 'Télécharger en 4K');
});

test('raccord 4K : carte de suivi et Dossier 3D — éteint = résultat d’avant ; allumé = clés 4K (jamais le 1080p)', () => {
  const brut = { id: J, type: 'film', statut: 'termine', resultat: { video_path: `${A}/${J}/film.mp4`, video_1080p_path: `${A}/${J}/film.mp4`, video_4k_path: `${A}/${J}/film-4k.mp4`, video_4k_taille_mo: 312.4, avertissements: [] } };
  const t = lireTravail(brut)!;
  // TOUT-EN-LIGNE-1 (À VALIDER PAR ALBÉ) : constante éteinte → résultat d'avant ; allumée → clés 4K en plus (jamais le 1080p remplacé).
  na.deepEqual(t.resultat, { video_path: `${A}/${J}/film.mp4`, poster_path: null, duree_s: null, avertissements: [], ...(FILM_4K_SITE_ACTIF ? lireFilm4k(brut.resultat, true) : {}), ...livraisonDuResultatFilm(brut.resultat) }, 'éteint : résultat identique à avant');
  na.deepEqual(lireFilm4k(brut.resultat, true), { video_4k_path: `${A}/${J}/film-4k.mp4`, video_4k_taille_mo: 312.4 });
  na.deepEqual(lireFilm4k({ ...brut.resultat, video_4k_path: `${A}/${J}/film.mp4` }, true), {});
  na.deepEqual(lireFilm4k(brut.resultat, false), {});
  const travaux = [{ ...brut, cree_le: '2026-12-10T18:00:00Z', termine_le: '2026-12-10T19:00:00Z' }];
  na.equal('fichier4k' in collecterLivrables(travaux).film!, false, 'éteint : manifeste d’avant');
  const m = collecterLivrables(travaux, { film4k: true });
  na.deepEqual(m.film!.fichier4k, { bucket: 'studio-rendus', chemin: `${A}/${J}/film-4k.mp4`, genre: 'film', libelle: 'Film du projet (4K)', nomZip: '01-Film/film-du-projet-4k.mp4', tailleMo: 312.4 });
  na.equal(m.film!.fichier.chemin, `${A}/${J}/film.mp4`);
});

// ── Aperçu visuel FACULTATIF (essai d'Albé) : FILM_L5_APERCU=<dossier> écrit une page HTML autonome par rendu (configurateur
// avec scénarios ; film 1080p seule, 1080p + 4K, en attente, remboursé), avec les feuilles du site (rendu.css,
// configurateur.css, agent.css). Sans la variable : rien n'est écrit (test sauté). Données d'ESSAI, aucune donnée réelle.
test('aperçu visuel facultatif (FILM_L5_APERCU)', { skip: !process.env.FILM_L5_APERCU }, async () => {
  const { mkdirSync, readFileSync, writeFileSync } = await import('node:fs');
  const dossier = process.env.FILM_L5_APERCU!;
  mkdirSync(dossier, { recursive: true });
  const css = ['./rendu.css', './composants/configurateur.css', '../agent/agent.css'].map((f) => readFileSync(new URL(f, import.meta.url), 'utf8')).join('\n');
  const ligne = (statut: string, j = 0, raison: string | null = null) => ({ statut, raison, jetons_rembourses: j });
  const pages: [string, string][] = [
    ['1-configurateur-scenarios', rendreConfig(await blocReel())],
    ['2-film-1080p', rendreFilm(vueFilmMission(ligne('livre'), livre({})))],
    ['3-film-1080p-4k', rendreFilm(vueFilmMission(ligne('livre'), livre({ video_4k_path: `${A}/${J}/film-4k.mp4`, video_4k_taille_mo: 312.4 })))],
    ['4-film-attente', rendreFilm(vueFilmMission(ligne('en_cours'), { travail: { id: J, etat: 'en_cours', libelle: 'Rendu des plans', progression: 55 } }), null)],
    ['5-film-rembourse', rendreFilm(vueFilmMission(ligne('rembourse', 14_900, 'film non livré sous 7 jours'), null), null)],
  ];
  for (const [nom, html] of pages) {
    writeFileSync(`${dossier}/${nom}.html`, `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>FILM-L5-1 — ${nom}</title><style>${css}\nbody{font-family:system-ui,sans-serif;max-width:860px;margin:24px auto;padding:0 16px}</style></head><body><p><em>Aperçu de test (rendu serveur React, données d’ESSAI ; la vidéo pointe vers une adresse fictive) — ${nom}</em></p><div class="mzag-carte">${html}</div></body></html>`);
  }
});
