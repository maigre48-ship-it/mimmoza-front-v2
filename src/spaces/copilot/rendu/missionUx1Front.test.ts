// src/spaces/copilot/rendu/missionUx1Front.test.ts
// MISSION-UX-1 — trois manques d'interface du parcours « dossier complet » ; rendu (serveur React, sans réseau ni
// navigateur ni modèle), données FICTIVES :
//   1. « Retenir ce bilan » : état relu dans la MISSION (pont `etat.mission_pont.bilanRetenu`, aucune table) ; sans
//      lecteur ou sans choix enregistré : HTML IDENTIQUE à celui d'avant (figé sur parcours-integration-6 710fe03b,
//      __fixtures__/mission-ux-1/*.html) ;
//   2. D-MF-2 : bouton « Ajouter ce module » (action `commander_module` émise par le VRAI `blocCommanderModule`), message
//      relu par le VRAI lecteur du serveur ; actions ordinaires inchangées ;
//   3. D-FPA-2 : bouton « Ouvrir l'Atelier 3D » sous M15 « impossible ici » faute de version (bloc RÉEL de l'outil
//      mission_carte, COPILOT_MISSION_FILM allumé) ; HTML = celui d'avant + ce seul bouton ; événement de fenêtre.
// Lancement (Windows) : node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/missionUx1Front.test.ts
// VM Linux : ESBUILD_MODULE=<esbuild Linux>/lib/main.js node --import ./scripts/crochets-tests.mjs --test <ce fichier>
// Pour ce fichier seul : alias `@shared/...` (comme configM07Front1.test.ts), feuilles .css vides, visionneuse 3D
// remplacée par un composant vide, adaptateur deno-node du dépôt.
import { test } from 'node:test';
import * as na from 'node:assert/strict';
import * as module from 'node:module';
import { readFileSync } from 'node:fs';

const RACINE_SHARED = new URL('../../../../supabase/functions/_shared/', import.meta.url).href;
module.registerHooks({
  resolve: (s, c, next) => (s.startsWith('@shared/') ? next(`${RACINE_SHARED}${s.slice('@shared/'.length)}.ts`, c)
    : s.endsWith('.css') ? { url: 'data:text/javascript,', shortCircuit: true }
    : s === './composants/ApercuBim' ? { url: 'data:text/javascript,export const ApercuBim = () => null;', shortCircuit: true }
    : next(s, c)),
});
// @ts-expect-error -- adaptateur .mjs sans déclaration de types (effet de bord seulement : Deno.*, npm:/jsr:/https:).
await import('../../../../supabase/functions/copilot-chat/__outils__/deno-node.mjs');

const { createElement } = await import('react');
const { renderToStaticMarkup } = await import('react-dom/server');
const { validerMessageBlocs } = await import('../../../../supabase/functions/_shared/conversation/blocs.ts');
const { grilleActive } = await import('../../../../supabase/functions/_shared/billing/catalogue.ts');
const { CONSIGNE_ATELIER_FILM } = await import('../../../../supabase/functions/_shared/mission-carte/configurateur.ts');
const { LIBELLE_AJOUTER_MODULE: LIBELLE_SERVEUR, blocCommanderModule, offreLivrable } = await import('../../../../supabase/functions/_shared/mission-file/livrablesM07.ts');
const { commandeModuleDuMessage } = await import('../../../../supabase/functions/copilot-chat/agent/commande-module.ts');
const { retenirBilanDuMessage } = await import('../../../../supabase/functions/copilot-chat/agent/mission-fond.ts');
const { RenduBloc } = await import('./RegistreBlocs.tsx');
const { ConfigurateurMission } = await import('./composants/ConfigurateurMission.tsx');
const { RetenirBilan } = await import('./composants/RetenirBilan.tsx');
const { ContexteRendu } = await import('./contexte.ts');
const { COLONNES_BILAN_RETENU, bilanRetenuDeLigne, relireBilanRetenu } = await import('./bilanRetenu.ts');
const { LIBELLE_AJOUTER_MODULE, estCommanderModule, messageCommanderModule } = await import('./commanderModule.ts');
const { messageRetenirBilan } = await import('./retenirBilan.ts');
const { EVENEMENT_OUVRIR_ATELIER, LIBELLE_OUVRIR_ATELIER, boutonAtelierVisible, demanderOuvertureAtelier } = await import('./ouvrirAtelier.ts');
const { gesteOuvertureAtelier } = await import('../agent/conception/ouvertureAtelier.ts');

type Bloc = Record<string, unknown> & { type: string };
const AVANT = (f: string) => readFileSync(new URL(`./__fixtures__/mission-ux-1/${f}`, import.meta.url), 'utf8');
const ADRESSE = '12 rue des Essais, 99999 Villefictive';
const rendre = (valeur: Record<string, unknown>, el: unknown) => renderToStaticMarkup(createElement(ContexteRendu.Provider,
  { value: { resoudreMedia: async () => null, ...valeur } } as never, el as never));
const texte = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, '\'').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ');

// ── 1. « Retenir ce bilan » relu dans la mission ─────────────────────────────────────────────────

const RETENIR = { type: 'action', actions: [{ action: 'afficher_bilan', objet: { type: 'bilan', id: 'dpgf-moteur-mc-fictif-ux1' }, libelle: 'Retenir ce bilan', contexte: { retenir_bilan: 'dpgf_moteur', mission: 'mc-fictif-ux1' } }] };

test('« Retenir ce bilan » : sans lecteur, ou avec lecteur (effet après montage) → HTML IDENTIQUE à celui d’avant', () => {
  na.equal(rendre({ envoyer: () => undefined }, createElement(RenduBloc as never, { bloc: RETENIR } as never)), AVANT('retenir-bilan.html'));
  let appels = 0;
  const lecteur = async () => { appels += 1; return true; };
  na.equal(rendre({ envoyer: () => undefined, lireBilanRetenu: lecteur }, createElement(RenduBloc as never, { bloc: RETENIR } as never)), AVANT('retenir-bilan.html'));
  na.equal(appels, 0, 'rendu serveur : aucun effet, aucune lecture');
});

test('« Retenir ce bilan » : état relu dans la mission → « Bilan retenu » désactivé + « Choix enregistré dans la mission »', () => {
  const a = RETENIR.actions[0] as never;
  const html = rendre({ envoyer: () => undefined }, createElement(RetenirBilan as never, { action: a, retenuInitial: true, origineInitiale: 'mission' } as never));
  na.match(html, /<button type="button" class="mzr-bouton mzr-bouton--discret" disabled="" aria-pressed="true">Bilan retenu<\/button>/);
  na.match(texte(html), /Choix enregistré dans la mission : ce second bilan \(travaux de la DPGF du moteur\) est le bilan de référence de la mission\./);
  // Après un clic dans la page (état local d'avant) : texte d'avant, inchangé.
  const local = rendre({ envoyer: () => undefined }, createElement(RetenirBilan as never, { action: a, retenuInitial: true } as never));
  na.match(texte(local), /Choix envoyé : ce second bilan .* la réponse suivante le confirme\./);
  // Le message du bouton reste celui que le serveur lit.
  na.equal(retenirBilanDuMessage(messageRetenirBilan(a, {})!), 'mc-fictif-ux1');
});

test('lecture du pont : retenu seulement si « dpgf_moteur » ET même travail que le second bilan courant ; sans confiance', () => {
  const s = { travailId: 't-1', resultatEur: 1, chargeFonciereEur: 2, le: '2026-12-11T09:00:00Z' };
  na.equal(bilanRetenuDeLigne({ bilan: { source: 'dpgf_moteur', travailId: 't-1', le: 'x' }, second: s }), true);
  na.equal(bilanRetenuDeLigne({ bilan: { source: 'dpgf_moteur', travailId: null, le: 'x' }, second: { ...s, travailId: null } }), true);
  na.equal(bilanRetenuDeLigne({ bilan: { source: 'dpgf_moteur', travailId: 't-0', le: 'x' }, second: s }), false, 'second bilan recalculé depuis');
  for (const l of [null, {}, { bilan: null, second: s }, { bilan: { source: 'm13' }, second: s }, { bilan: { source: 'dpgf_moteur', travailId: 't-1' } }, 'retenu', 42]) {
    na.equal(bilanRetenuDeLigne(l), false, JSON.stringify(l));
  }
});

function fauxClient(reponse: { data: unknown; error: unknown } | Error) {
  const appels: unknown[][] = [];
  const client = {
    from(t: string) {
      appels.push(['from', t]);
      return { select(c: string) {
        appels.push(['select', c]);
        return { eq(k1: string, v1: string) {
          appels.push(['eq', k1, v1]);
          return { eq(k2: string, v2: string) {
            appels.push(['eq', k2, v2]);
            return { limit(n: number) { appels.push(['limit', n]); return reponse instanceof Error ? Promise.reject(reponse) : Promise.resolve(reponse); } };
          } };
        } };
      } };
    },
  };
  return { client, appels };
}

test('relecture : agent_missions (RLS propriétaire), colonnes du pont SEULEMENT, filtrée par la clé de mission ; échecs → null', async () => {
  const ligne = { bilan: { source: 'dpgf_moteur', travailId: 't-1', le: 'x' }, second: { travailId: 't-1' } };
  const f = fauxClient({ data: [ligne], error: null });
  na.equal(await relireBilanRetenu(f.client as never, 'mc-fictif-ux1'), true);
  na.deepEqual(f.appels, [['from', 'agent_missions'], ['select', COLONNES_BILAN_RETENU], ['eq', 'type', 'mission_carte'], ['eq', 'criteres->>cle_mission', 'mc-fictif-ux1'], ['limit', 1]]);
  na.equal(COLONNES_BILAN_RETENU, 'bilan:etat->mission_pont->bilanRetenu, second:etat->mission_pont->secondBilan');
  na.equal(await relireBilanRetenu(fauxClient({ data: [{ bilan: null, second: null }], error: null }).client as never, 'mc-x'), false);
  na.equal(await relireBilanRetenu(fauxClient({ data: [], error: null }).client as never, 'mc-x'), null, 'aucune ligne');
  na.equal(await relireBilanRetenu(fauxClient({ data: null, error: { message: 'refus' } }).client as never, 'mc-x'), null, 'erreur');
  na.equal(await relireBilanRetenu(fauxClient(new Error('réseau')).client as never, 'mc-x'), null, 'exception');
  const vide = fauxClient({ data: [ligne], error: null });
  na.equal(await relireBilanRetenu(vide.client as never, ''), null, 'clé vide : aucune requête');
  na.equal(await relireBilanRetenu(vide.client as never, 'x'.repeat(121)), null);
  na.equal(vide.appels.length, 0);
});

// ── 2. D-MF-2 : « Ajouter ce module » ─────────────────────────────────────────────────────────────

const grilleM08Ouvert = () => { const g = grilleActive(); return { ...g, modules: g.modules.map((m) => (m.code === 'M08' ? { ...m, statutOffre: 'disponible' as const } : m)) }; };

test('« Ajouter ce module » : bloc RÉEL du serveur validé, bouton visible SANS projet, message relu par le serveur', () => {
  const b = blocCommanderModule(offreLivrable('plans', grilleM08Ouvert()), ADRESSE);
  na.ok(b);
  const v = validerMessageBlocs({ version: 1, blocs: [b] });
  na.ok(v.ok && !v.erreurs.length, JSON.stringify(v.erreurs));
  const bloc = v.message!.blocs[0] as unknown as Bloc;
  const envoyes: string[] = [];
  const html = rendre({ envoyer: (t: string) => envoyes.push(t) }, createElement(RenduBloc as never, { bloc } as never));
  na.match(html, /<div class="mzr-actions mzr-actions--visible mzr-ajouter-module" role="group" aria-label="Ajouter le module M08"><button type="button" class="mzr-bouton" aria-pressed="false">Ajouter ce module<\/button>/);
  na.match(texte(html), /Ouvre le configurateur avec ce module coché ; prix et total y sont calculés par le catalogue\./);
  na.doesNotMatch(texte(html), /€|jetons \d/);
  const a = (bloc as unknown as { actions: never[] }).actions[0];
  na.ok(estCommanderModule(a));
  const m = messageCommanderModule(a, {})!;
  na.match(m, /^Ajouter ce module \(M08\)\n\n```mimmoza-action\n/);
  na.deepEqual(commandeModuleDuMessage(m), { module: 'M08', adresse: ADRESSE });
  na.equal(LIBELLE_AJOUTER_MODULE, LIBELLE_SERVEUR);
  // Sans fonction d'envoi (démonstration, export) : rien, comme les autres actions.
  na.equal(rendre({}, createElement(RenduBloc as never, { bloc } as never)), '');
  // Avec projet : version transmise, message toujours lu.
  na.deepEqual(commandeModuleDuMessage(messageCommanderModule(a, { projetId: 'projet-fictif', versionProjet: 'v1' })!), { module: 'M08', adresse: ADRESSE });
});

test('« Ajouter ce module » : état après clic ; grille active (M08 bientôt) → aucun bouton ; actions ordinaires inchangées', () => {
  na.equal(blocCommanderModule(offreLivrable('plans'), ADRESSE), null);
  na.equal(blocCommanderModule(offreLivrable('ifc'), ADRESSE), null);
  na.equal(blocCommanderModule(offreLivrable('dpgf'), ADRESSE), null);
  na.equal(estCommanderModule({ action: 'commander_module', objet: { type: 'livrable', id: 'x' }, contexte: { module: 'M99' } } as never), false);
  const ordinaire = { type: 'action', actions: [{ action: 'afficher_bilan', objet: { type: 'bilan', id: 'bilan-1' } }, { action: 'ouvrir_livrable', objet: { type: 'livrable', id: 'liv-1' }, libelle: 'Ouvrir le plan' }] };
  na.equal(rendre({ envoyer: () => undefined, projetId: 'projet-fictif-ux1', versionProjet: 'v-fictive-ux1' }, createElement(RenduBloc as never, { bloc: ordinaire } as never)), AVANT('actions-ordinaires.html'));
});

// ── 3. D-FPA-2 : « Ouvrir l'Atelier 3D » ─────────────────────────────────────────────────────────

const BLOC_SANS_VERSION = JSON.parse(AVANT('bloc-configurateur-sans-version.json')) as Bloc;
const BOUTON = `<button type="button" class="mzr-bouton mzr-bouton--discret mzr-config__atelier">${LIBELLE_OUVRIR_ATELIER}</button>`;

test('M15 « impossible ici » faute de version : HTML = celui d’avant + le SEUL bouton « Ouvrir l’Atelier 3D », après la consigne', () => {
  const html = rendre({ envoyer: () => undefined }, createElement(ConfigurateurMission as never, { bloc: BLOC_SANS_VERSION } as never));
  const avant = AVANT('configurateur-sans-version.html');
  const consigne = `${CONSIGNE_ATELIER_FILM}</span>`;
  na.equal(avant.split(consigne).length, 2, 'une consigne dans le rendu d’avant');
  na.equal(html, avant.replace(consigne, `${consigne}${BOUTON}`));
  na.equal(html.split('Ouvrir l’Atelier 3D</button>').length, 2, 'un seul bouton');
});

test('autre raison « impossible ici », ou M15 disponible : aucun bouton (rendu d’avant)', () => {
  const autre = { ...BLOC_SANS_VERSION, impossibles: [{ code: 'M15', raison: 'film non ouvert sur ce serveur' }] };
  const html = rendre({ envoyer: () => undefined }, createElement(ConfigurateurMission as never, { bloc: autre } as never));
  na.doesNotMatch(html, /Ouvrir l’Atelier 3D/);
  na.doesNotMatch(html, /mzr-config__consigne/);
  na.equal(boutonAtelierVisible('M15', 'impossible', 'aucune version enregistrée dans l’Atelier 3D pour ce projet : enregistrez d’abord une version dans l’Atelier 3D'), true);
  na.equal(boutonAtelierVisible('M14', 'impossible', 'aucune version enregistrée dans l’Atelier 3D pour ce projet : enregistrez d’abord une version dans l’Atelier 3D'), true);
  na.equal(boutonAtelierVisible('M15', 'disponible', null), false);
  na.equal(boutonAtelierVisible('M13', 'impossible', 'aucune version enregistrée dans l’Atelier 3D pour ce projet : enregistrez d’abord une version dans l’Atelier 3D'), false);
});

test('clic : événement de fenêtre « mimmoza:ouvrir-atelier-3d » ; le panneau montre l’Atelier ou l’onglet Conception', () => {
  const g = globalThis as unknown as { window?: unknown };
  const avant = g.window;
  const cible = new EventTarget();
  const recus: unknown[] = [];
  cible.addEventListener(EVENEMENT_OUVRIR_ATELIER, (e) => recus.push((e as CustomEvent).detail));
  g.window = cible;
  try {
    const d = demanderOuvertureAtelier('M15', 123);
    na.deepEqual(d, { module: 'M15', quand: 123 });
    na.deepEqual(recus, [{ module: 'M15', quand: 123 }]);
  } finally { g.window = avant; }
  na.equal(EVENEMENT_OUVRIR_ATELIER, 'mimmoza:ouvrir-atelier-3d');
  na.equal(gesteOuvertureAtelier({ demandeAtelier: { cle: 'c-1' } }), 'montrer_atelier');
  na.equal(gesteOuvertureAtelier({ demandeAtelier: null }), 'onglet_conception');
  // Câblage du panneau de l'agent (monté une fois par la page MimmozIA).
  const src = readFileSync(new URL('../agent/PanneauAgent.tsx', import.meta.url), 'utf8');
  na.match(src, /window\.addEventListener\(EVENEMENT_OUVRIR_ATELIER, surDemande\)/);
  na.match(src, /useAtelierConception\.getState\(\)\.montrer\(\)/);
  na.match(src, /useAgentUi\.getState\(\)\.ouvrir\('conception'\)/);
});

// ── Aperçu visuel FACULTATIF (essai d'Albé) : MISSION_UX_APERCU=<dossier> écrit une page HTML autonome par état. Sans la
// variable : rien n'est écrit (test sauté). Données d'ESSAI ; le clic n'a pas d'effet dans ces pages (rendu statique).
test('aperçu visuel facultatif (MISSION_UX_APERCU)', { skip: !process.env.MISSION_UX_APERCU }, async () => {
  const { mkdirSync, writeFileSync } = await import('node:fs');
  const dossier = process.env.MISSION_UX_APERCU!;
  mkdirSync(dossier, { recursive: true });
  const css = ['./rendu.css', './composants/configurateur.css'].map((f) => readFileSync(new URL(f, import.meta.url), 'utf8')).join('\n');
  const a = RETENIR.actions[0] as never;
  const ajouter = blocCommanderModule(offreLivrable('plans', grilleM08Ouvert()), ADRESSE)!;
  const pages: [string, string][] = [
    ['1-retenir-ce-bilan-avant-clic', rendre({ envoyer: () => undefined }, createElement(RetenirBilan as never, { action: a } as never))],
    ['2-bilan-retenu-relu-dans-la-mission', rendre({ envoyer: () => undefined }, createElement(RetenirBilan as never, { action: a, retenuInitial: true, origineInitiale: 'mission' } as never))],
    ['3-ajouter-ce-module', rendre({ envoyer: () => undefined }, createElement(RenduBloc as never, { bloc: ajouter } as never))],
    ['4-configurateur-ouvrir-atelier', rendre({ envoyer: () => undefined }, createElement(ConfigurateurMission as never, { bloc: BLOC_SANS_VERSION } as never))],
  ];
  for (const [nom, html] of pages) {
    writeFileSync(`${dossier}/${nom}.html`, `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>MISSION-UX-1 — ${nom}</title><style>${css}\nbody{font-family:system-ui,sans-serif;max-width:860px;margin:24px auto;padding:0 16px}</style></head><body><p><em>Aperçu de test (rendu serveur React, données d’ESSAI) — ${nom}</em></p><div class="mzr">${html}</div></body></html>`);
  }
});
