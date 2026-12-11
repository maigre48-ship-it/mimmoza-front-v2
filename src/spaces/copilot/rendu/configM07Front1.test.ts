// src/spaces/copilot/rendu/configM07Front1.test.ts
// CONFIG-M07-FRONT-1 — le configurateur du chat lit la GRILLE DU BLOC (`grilleDuBloc`) ; rendu (serveur React, sans
// réseau ni navigateur ni modèle) :
//   1. blocs SANS M07 (démonstration, bloc validé, grille périmée, bloc 2026-12-c à l'empreinte fausse, sorties réelles
//      de l'outil `mission_carte`) : HTML IDENTIQUE, au caractère près, à celui du composant d'avant (figé depuis
//      config-m07-front-1 b03de0d5, composant inchangé depuis 083e4b4f : __fixtures__/config-m07-front-1/*.html) ;
//   2. blocs 2026-12-c RÉELS de l'outil `mission_carte` (interrupteur COPILOT_MISSION_M07 allumé, mêmes dépendances que
//      copilot-chat/agent/mission-m07.test.ts) : M07 « disponible », 1 260 jetons (M07 + prérequis ajoutés d'office),
//      1 680 jetons (pack Faisabilité + M07), « à valider par un professionnel » ; M07 « Impossible ici » si le serveur
//      n'est pas prêt ;
//   3. blocs RÉELS de la chaîne de _shared/mission-file/missionM07.test.ts (sorties figées d'Ascain, moteur SIMULÉ avec
//      la sortie figée de PARCOURS-MOTEUR-1) : « en attente du moteur » (tâche de fond), puis second bilan + contrôle
//      du gabarit + bouton « Retenir ce bilan », rendus ENSEMBLE par le registre réel (RenduBloc).
// Lancement (Windows) : node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/configM07Front1.test.ts
// VM Linux : ESBUILD_MODULE=<esbuild Linux>/lib/main.js node --import ./scripts/crochets-tests.mjs --test <ce fichier>
// Pour ce fichier seul : résolution de l'alias `@shared/...` (Vite), feuilles .css vides, visionneuse 3D remplacée par
// un composant vide (three.js), adaptateur deno-node du dépôt (la chaîne de mission est écrite pour Deno).
import { test } from 'node:test';
import * as na from 'node:assert/strict';
import * as module from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const RACINE_SHARED = new URL('../../../../supabase/functions/_shared/', import.meta.url).href;
module.registerHooks({
  resolve: (s, c, next) => (s.startsWith('@shared/') ? next(`${RACINE_SHARED}${s.slice('@shared/'.length)}.ts`, c)
    : s.endsWith('.css') ? { url: 'data:text/javascript,', shortCircuit: true }
    // Le registre importe la visionneuse 3D (three.js, dossier importé sans index) : remplacée, pour ce test seul, par un
    // composant vide. Aucun bloc rendu ici n'est un `apercu_bim` (vérifié dans rendreBlocs).
    : s === './composants/ApercuBim' ? { url: 'data:text/javascript,export const ApercuBim = () => null;', shortCircuit: true }
    : next(s, c)),
});
// @ts-expect-error -- adaptateur .mjs sans déclaration de types (effet de bord seulement : Deno.*, npm:/jsr:/https:).
await import('../../../../supabase/functions/copilot-chat/__outils__/deno-node.mjs');

const { createElement } = await import('react');
const { renderToStaticMarkup } = await import('react-dom/server');
const { validerMessageBlocs } = await import('../../../../supabase/functions/_shared/conversation/blocs.ts');
const { VERSION_GRILLE, MENTION_PROFESSIONNEL, moduleMission } = await import('../../../../supabase/functions/_shared/billing/catalogue.ts');
const { VERSION_GRILLE_M07, grilleM07 } = await import('../../../../supabase/functions/_shared/billing/grille-m07.ts');
const { devisDeSelection, grilleAJour, grilleDuBloc, etatOffre } = await import('../../../../supabase/functions/_shared/mission-carte/configurateur.ts');
const { PortFacturationMemoire } = await import('../../../../supabase/functions/_shared/mission-carte/execution.ts');
const { executerOutilMissionCarte } = await import('../../../../supabase/functions/copilot-chat/agent/mission-carte.ts');
const { avecMissionM07, prealableM07 } = await import('../../../../supabase/functions/copilot-chat/agent/mission-m07.ts');
const { fauxClient, nouvelleBase } = await import('../../../../supabase/functions/projet-core-v1/tests/faux-client.ts');
const { clientFictif } = await import('../../../../supabase/functions/_shared/mission-file/__outils__/tablesFictives.ts');
const { identiteDeMission } = await import('../../../../supabase/functions/_shared/mission-file/identite.ts');
const { executeurDossierProjet } = await import('../../../../supabase/functions/_shared/mission-file/dossierMoteur.ts');
const { lirePoint, nouveauPoint } = await import('../../../../supabase/functions/_shared/mission-file/point.ts');
const { avancerTranche } = await import('../../../../supabase/functions/_shared/mission-file/tranche.ts');
const { blocsDeLIssue } = await import('../../../../supabase/functions/_shared/mission-file/fond.ts');
const { retenirBilanDuMessage } = await import('../../../../supabase/functions/copilot-chat/agent/mission-fond.ts');
const { ConfigurateurMission } = await import('./composants/ConfigurateurMission.tsx');
const { RenduBloc } = await import('./RegistreBlocs.tsx');
const { ContexteRendu } = await import('./contexte.ts');
const { MESSAGES_SYNTHETIQUES } = await import('./demo/donneesSynthetiques.ts');
const { messageRetenirBilan } = await import('./retenirBilan.ts');

type Bloc = Record<string, unknown> & { type: string };
type BlocConfig = Bloc & { selection: string[]; versionGrille: string; empreinteCatalogue: string; impossibles?: { code: string; raison: string }[] };

// ── Rendu ───────────────────────────────────────────────────────────────────
const envois: string[] = [];
const dansContexte = (enfant: unknown) => renderToStaticMarkup(createElement(ContexteRendu.Provider,
  { value: { envoyer: (t: string) => { envois.push(t); }, resoudreMedia: async () => null } }, enfant as never));
const rendreConfig = (b: Bloc) => dansContexte(createElement(ConfigurateurMission as never, { bloc: b } as never));
const rendreBlocs = (blocs: readonly Bloc[]) => {
  na.ok(blocs.every((b) => b.type !== 'apercu_bim'), 'aucun apercu_bim (composant remplacé dans ce test)');
  return dansContexte(blocs.map((b, i) => createElement(RenduBloc as never, { key: i, bloc: b } as never)));
};
/** Chemin du chat : JSON (réseau) puis validation du contrat, comme le navigateur. */
function valides(blocs: readonly unknown[]): Bloc[] {
  const r = validerMessageBlocs({ version: 1, blocs: JSON.parse(JSON.stringify(blocs)) });
  na.ok(r.ok, JSON.stringify(r.erreurs));
  na.ok(r.message!.blocs.every((b) => b.type !== 'bloc_invalide'), JSON.stringify(r.message!.blocs));
  return r.message!.blocs as unknown as Bloc[];
}
const texte = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, '\'').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
/** Ligne `<li>` du module dans le configurateur ([1] = état affiché). */
const ligneModule = (html: string, code: string) => html.match(new RegExp(`<li class="mzr-config__module mzr-config__module--(\\w+)"><input id="[^"]*-${code}"[\\s\\S]*?</li>`));
const AVANT = (nom: string) => readFileSync(new URL(`./__fixtures__/config-m07-front-1/${nom}.html`, import.meta.url), 'utf8');
const LIBELLE_M07 = 'Conception 3D, plans, IFC et DPGF par le moteur';
/** Rendus gardés pour l'aperçu visuel facultatif (CONFIG_M07_APERCU, dernier test). */
const APERCUS = new Map<string, string>();

// ── Outil `mission_carte` réel (mêmes dépendances que copilot-chat/agent/mission-m07.test.ts) ─────────────────────
const T0 = Date.UTC(2026, 11, 9, 15, 0, 0);
const U = '00000000-0000-4000-8000-00000000bbbb';
const ADRESSE_OUTIL = '1 rue FICTIVE, 64310 Ascain';
const TOUT = { COPILOT_MISSION_M07: 'actif', COPILOT_MISSION_ASYNC: 'actif', COPILOT_MISSION_MOTEUR_DOSSIER: 'actif', PROJET_CORE_ACCEPTER_V2: '1', COPILOT_MISSION_FOND_SECRET: 'y'.repeat(40) } as Record<string, string>;
const env = (sans: string[] = []) => (k: string) => (sans.includes(k) ? undefined : TOUT[k]);
function deps() {
  let n = 0;
  return {
    maintenant: () => T0, nouvelId: () => `mc-test-${++n}`,
    reel: {
      userId: U, lireSolde: () => Promise.resolve(5000), creerPort: () => new PortFacturationMemoire(5000, () => T0), executeurs: () => ({}),
      impossibles: [], prealables: () => ({ M13: () => Promise.resolve(undefined) }),
      fond: {
        lancer: () => Promise.resolve({ rapport: { statut: 'refusee', raison: 'arrêt du test après le devis', emissions: [], bilan: null, journal: [] }, point: null, etats: [], blocs: [] }),
        reprendre: () => Promise.resolve(null),
      },
    },
  } as never;
}
async function blocOutil(input: Record<string, unknown>, o: { m07?: boolean; sans?: string[] } = {}): Promise<{ bloc: BlocConfig; devis: { total_jetons: number; version_grille: string } }> {
  const d = o.m07 === false ? deps() : avecMissionM07(deps(), env(o.sans));
  const s = await executerOutilMissionCarte(input, {}, d);
  const blocs = valides((s.data!.mimmoza_blocs as { blocs: unknown[] }).blocs);
  return { bloc: blocs.find((b) => b.type === 'configurateur_mission') as BlocConfig, devis: s.data!.devis as never };
}
const demo = (): BlocConfig => {
  const m = MESSAGES_SYNTHETIQUES.find((x: { titre: string }) => x.titre === 'Configurateur de mission')!;
  return valides(m.message.blocs).find((b) => b.type === 'configurateur_mission') as BlocConfig;
};

// ── 1. Blocs sans M07 : rendu identique ──────────────────────────────────────
async function blocsSansM07(): Promise<[string, BlocConfig][]> {
  const d = demo();
  return [
    ['demo', d],
    ['demo-validee', { ...d, statut: 'validee' }],
    ['demo-grille-perimee', { ...d, versionGrille: '2026-11-a' }],
    // Bloc qui SE DIT 2026-12-c mais dont l'empreinte n'est pas celle de la grille candidate : grille active, comme avant.
    ['demo-2026-12-c-empreinte-fausse', { ...d, versionGrille: VERSION_GRILLE_M07 }],
    // Sorties réelles de l'outil, interrupteur ALLUMÉ, sans M07 dans la sélection (sortie identique à éteint, testé côté serveur).
    ['outil-proposer', (await blocOutil({ operation: 'proposer', adresse: ADRESSE_OUTIL })).bloc],
    ['outil-devis-m01-m03-m06-m13', (await blocOutil({ operation: 'devis', modules: ['M01', 'M03', 'M06', 'M13'] })).bloc],
    // Interrupteur ÉTEINT, M07 demandé : « Bientôt », comme avant.
    ['outil-eteint-devis-m07', (await blocOutil({ operation: 'devis', modules: ['M07'] }, { m07: false })).bloc],
  ];
}

test('bloc SANS M07 : HTML identique, au caractère près, à celui du composant d’avant (7 blocs, dont 3 sorties réelles de l’outil)', async () => {
  for (const [nom, b] of await blocsSansM07()) {
    na.notEqual(grilleDuBloc(b).version, VERSION_GRILLE_M07, `${nom} : grille candidate inattendue`);
    na.equal(rendreConfig(b), AVANT(nom), nom);
  }
});

// ── 2. Blocs 2026-12-c réels : M07 disponible, bon devis, mention ────────────
test('bloc 2026-12-c réel, M07 seul : M07 « disponible », coché, 490 jetons ; prérequis ajoutés d’office ; total 1 260 jetons ; « à valider par un professionnel » ; grille à jour', async () => {
  const { bloc, devis } = await blocOutil({ operation: 'devis', modules: ['M07'] });
  na.equal(bloc.versionGrille, VERSION_GRILLE_M07);
  na.deepEqual(bloc.selection, ['M07']);
  na.equal(devis.total_jetons, 1260);
  // Sans la grille du bloc, l'appel d'avant ne reconnaît pas la grille (c'est le défaut que ce lot corrige).
  na.equal(grilleAJour(bloc), false);
  na.equal(etatOffre('M07').etat, 'bientot');
  const html = rendreConfig(bloc);
  APERCUS.set('1-configurateur-m07-seul-1260', html);
  na.doesNotMatch(html, /La grille de prix a changé/);
  const m07 = ligneModule(html, 'M07');
  na.ok(m07, 'ligne M07');
  na.equal(m07![1], 'disponible');
  na.doesNotMatch(m07![0], /Bientôt/);
  na.match(m07![0], /checked=""/);
  na.match(m07![0], new RegExp(`>${LIBELLE_M07}<`));
  na.match(m07![0], /<span class="mzr-config__prix">490 jetons<\/span>/);
  na.match(m07![0], /Exige : Programme et faisabilité, Urbanisme et PLU/);
  na.match(m07![0], / · À valider par un professionnel\./);
  // Prérequis obligatoires ajoutés d'office AU DEVIS (le bloc du serveur ne coche que M07), avec leur prix.
  na.match(ligneModule(html, 'M01')![0], /90 jetons<\/span>.*Ajouté car M03 en a besoin\./);
  na.match(ligneModule(html, 'M03')![0], /190 jetons<\/span>.*Ajouté car M06, M07 en a besoin\./);
  na.match(ligneModule(html, 'M06')![0], /490 jetons<\/span>.*Ajouté car M07 en a besoin\./);
  na.match(html, /<strong>Total : 1\u202f260 jetons<\/strong>/);
  na.match(texte(html), /Total : 1 260 jetons \(126 € HT\)/);
  // Validation possible (bouton actif) et devis du navigateur = devis du serveur, version et empreinte 2026-12-c.
  na.match(html, /<button type="button" class="mzr-bouton mzr-bouton--principal">\s*Valider la mission/);
  const dv = devisDeSelection(bloc.selection, { maintenant: T0, grille: grilleDuBloc(bloc) });
  na.equal(dv.total_jetons, 1260);
  na.equal(dv.version_grille, VERSION_GRILLE_M07);
  na.equal(dv.empreinte_catalogue, bloc.empreinteCatalogue);
  // Confirmation (non atteignable en rendu statique) : la mention s'affiche dès que le devis porte une mention.
  na.ok(dv.mentions.length > 0);
  na.match(MENTION_PROFESSIONNEL, /à valider par un professionnel/);
});

test('bloc 2026-12-c réel, pack Faisabilité + M07 : total 1 680 jetons, économie du pack, M07 disponible et coché', async () => {
  const { bloc, devis } = await blocOutil({ operation: 'devis', modules: ['M01', 'M03', 'M04', 'M05', 'M06', 'M07', 'M13'] });
  na.equal(bloc.versionGrille, VERSION_GRILLE_M07);
  na.equal(devis.total_jetons, 1680);
  const html = rendreConfig(bloc);
  APERCUS.set('2-configurateur-faisabilite-m07-1680', html);
  na.doesNotMatch(html, /La grille de prix a changé/);
  na.match(html, /<strong>Total : 1\u202f680 jetons<\/strong>/);
  na.match(texte(html), /Pack Faisabilité : [\d ]+ jetons d’économie/);
  const m07 = ligneModule(html, 'M07')!;
  na.equal(m07[1], 'disponible');
  na.match(m07[0], /checked=""/);
  na.match(m07[0], / · À valider par un professionnel\./);
  na.equal(devisDeSelection(bloc.selection, { maintenant: T0, grille: grilleDuBloc(bloc) }).total_jetons, 1190 + 490);
});

test('bloc 2026-12-c réel, serveur pas prêt : M07 « Impossible ici » avec la raison, jamais « Bientôt », grille à jour', async () => {
  const { bloc } = await blocOutil({ operation: 'devis', modules: ['M07'] }, { sans: ['COPILOT_MISSION_MOTEUR_DOSSIER'] });
  na.equal(bloc.versionGrille, VERSION_GRILLE_M07);
  const html = rendreConfig(bloc);
  APERCUS.set('3-configurateur-m07-impossible-ici', html);
  na.doesNotMatch(html, /La grille de prix a changé/);
  const m07 = ligneModule(html, 'M07')!;
  na.equal(m07[1], 'impossible');
  na.match(m07[0], /Impossible ici/);
  na.match(m07[0], /service moteur/);
  na.doesNotMatch(m07[0], /checked=""/);
});

test('2026-12-c : seuls M07 et son libellé changent dans le configurateur (autres lignes identiques à la grille active)', async () => {
  const { bloc } = await blocOutil({ operation: 'devis', modules: ['M07'] });
  const actif = { ...bloc, versionGrille: VERSION_GRILLE, empreinteCatalogue: demo().empreinteCatalogue };
  const lignes = (h: string) => [...h.matchAll(/<li class="mzr-config__module[\s\S]*?<\/li>/g)].map((m) => m[0]);
  const a = lignes(rendreConfig(actif));
  const b = lignes(rendreConfig(bloc));
  na.equal(a.length, b.length);
  const differentes = b.map((l, i) => (l === a[i] ? null : (l.match(/-(M\w+)"/) ?? [])[1])).filter((c): c is string => !!c);
  // Grille active : M07 « Bientôt » → la sélection perd M07 ; seules diffèrent la ligne M07, l'explication « ajouté »
  // de ses prérequis (liée à la sélection) et le libellé de M07 cité par les modules qui l'exigent.
  na.ok(differentes.includes('M07'));
  const ancien = moduleMission('M07')!.libelle;
  na.notEqual(ancien, LIBELLE_M07);
  for (const c of differentes.filter((x) => !['M01', 'M03', 'M06', 'M07'].includes(x))) {
    const i = b.findIndex((l) => l.includes(`-${c}"`));
    na.equal(b[i].replaceAll(LIBELLE_M07, ancien), a[i], `ligne ${c}`);
  }
  // DÉCISION ALBÉ 11/12 : film 149 € (PARCOURS-INTEGRATION-7) — la grille active (production 2026-12-c) vend le pack
  // Commercialisation 2 129 € ; la grille M07, figée sur 2026-12-b, le garde à 3 390 €. Tout le reste est identique.
  na.deepStrictEqual(grilleM07().packs.map((p) => (p.code === 'commercialisation' ? { ...p, prixHT: 2129 } : p)), grilleDuBloc(actif).packs, 'packs inchangés (hors prix de Commercialisation)');
});

// ── 3. Chaîne réelle (missionM07.test.ts) : tâche de fond, second bilan, gabarit, « Retenir ce bilan » ──────────
const ECLN = JSON.parse(readFileSync(new URL('../../../../supabase/functions/_shared/projet/__fixtures__/parcours-complet-1/mission-ascain-AP0350-repli-ecln.json', import.meta.url), 'utf8'));
const URBA = JSON.parse(readFileSync(new URL('../../../../supabase/functions/_shared/urbanisme/fixtures/parcours-integration-2/synthese-ascain-AP0350.json', import.meta.url), 'utf8'));
const MOTEUR_FIGE = JSON.parse(readFileSync(new URL('../../../../supabase/functions/_shared/mission-file/__fixtures__/mission-m07-1/moteur-ascain-parcours-moteur-1.json', import.meta.url), 'utf8'));
const A = '00000000-0000-4000-8000-0000000000aa';
const M = '00000000-0000-4000-8000-00000000a007';
const CONV = '00000000-0000-4000-8000-00000000c007';
const PROJET = '3f0b1c2d-4e5f-4a6b-8c7d-9e0f1a2b3c07';
const CLE = 'mc-ascain-m07';
const ADRESSE = 'Parcelle 64065000AP0350, Ascain (essai PARCOURS-COMPLET-1)';
const T1 = Date.UTC(2026, 11, 9, 14, 0, 0);
const SEL = ['M01', 'M03', 'M04', 'M05', 'M06', 'M07', 'M13'];
const ALLUME = (k: string) => ({
  COPILOT_MISSION_M07: 'actif', COPILOT_MISSION_ASYNC: 'actif', COPILOT_MISSION_MOTEUR_DOSSIER: 'actif', PROJET_CORE_ACCEPTER_V2: '1',
  COPILOT_URBA_CHIFFRES: 'actif', COPILOT_MISSION_FOND_SECRET: 'x'.repeat(40),
} as Record<string, string>)[k];

/** Reprise de `rejeu`, `DepotMemoire`, `monde` et `mission` de _shared/mission-file/missionM07.test.ts (mêmes fixtures,
 *  mêmes valeurs ; sans les options de coupure et de M06 propres à ses autres tests). */
function rejeu() {
  const d = ECLN.donnees as Record<string, Record<string, unknown>>;
  const ex: Record<string, unknown> = {};
  for (const code of ['M01', 'M03', 'M04', 'M05', 'M06', 'M13']) {
    ex[code] = () => Promise.resolve({
      blocs: code === 'M03' ? [URBA.bloc] : [{ type: 'texte', markdown: `Sortie réelle figée de l’essai PARCOURS-COMPLET-1 — ${code}` }],
      artefacts: [`fixture:parcours-complet-1:${code}`],
      donnees: code === 'M03' ? { ...d.M03, chiffres: URBA.synthese.chiffres } : (d[code] ?? {}),
    });
  }
  return ex;
}
class DepotMemoire {
  json: string | null = null;
  lire() { return Promise.resolve(this.json ? lirePoint({ mission_file: JSON.parse(this.json) }) : null); }
  ecrire(json: string) { this.json = json; return Promise.resolve(); }
}
function mission() {
  const t = { agent_missions: [{ id: M, user_id: A, type: 'mission_carte', statut: 'en_cours', conversation_id: CONV, criteres: { cle_mission: CLE }, etat: {} }], moteur_jobs: [] as Record<string, unknown>[], agent_conceptions: [] };
  const base = nouvelleBase();
  const tf = clientFictif(t as never);
  const fc = fauxClient(base, A);
  const db = { rpc: tf.rpc, from: (n: string) => (['projects', 'projet_versions', 'projet_jalons'].includes(n) ? fc.from(n) : tf.from(n)) } as never;
  const identite = identiteDeMission({ id: M, user_id: A, conversation_id: CONV, projet_id: null, point: { cle_mission: CLE } as never });
  let now = T1;
  const horloge = () => now;
  const devis = devisDeSelection(SEL, { maintenant: T1, grille: grilleM07() });
  const validation = { missionId: CLE, selection: SEL, totalJetons: devis.total_jetons, versionGrille: devis.version_grille, empreinteCatalogue: devis.empreinte_catalogue, adresse: ADRESSE };
  const port = new PortFacturationMemoire(5000, horloge);
  const depot = new DepotMemoire();
  const long = executeurDossierProjet({ db, identite, lire: ALLUME, horloge, nouvelUuid: () => PROJET });
  const commun = { port, depot, executeurs: rejeu(), longs: { M07: long }, prealables: { M07: prealableM07 }, horloge, budgetMs: 3_600_000 };
  return {
    t, devis, port,
    avancer: (n: number) => { now = n; },
    lancer: () => avancerTranche({ ...commun, point: nouveauPoint({ cleMission: CLE, adresse: ADRESSE, devis, maintenant: T1 }), lancement: { validation } } as never),
    reprendre: async () => avancerTranche({ ...commun, point: (await depot.lire())! } as never),
  };
}

test('chaîne réelle Ascain : « en attente du moteur », puis second bilan + contrôle du gabarit + « Retenir ce bilan » rendus ENSEMBLE', async () => {
  const x = mission();
  na.equal(x.devis.total_jetons, 1680);
  na.equal((await x.lancer()).rapport.statut, 'a_suivre');

  // Tâche de fond : le moteur n'a pas encore pris le travail → avancement visible, pas encore de second bilan.
  x.avancer(T1 + 60_000);
  const r2 = await x.reprendre();
  const hAttente = rendreBlocs(valides(blocsDeLIssue(r2, x.port, CLE).blocs));
  na.match(texte(hAttente), /En attente du moteur \(M07\) : le travail est déposé dans la file du service moteur/);
  na.match(texte(hAttente), /M07 Conception 3D, plans, IFC et DPGF par le moteur En attente/);
  na.doesNotMatch(hAttente, /Retenir ce bilan/);
  na.doesNotMatch(hAttente, /mzr-repli/);
  APERCUS.set('4-mission-en-attente-du-moteur', hAttente);

  // Le moteur SIMULÉ rend la sortie réelle figée de PARCOURS-MOTEUR-1.
  const job = x.t.moteur_jobs[0];
  job.statut = 'termine';
  job.resultat = JSON.parse(JSON.stringify(MOTEUR_FIGE));
  x.avancer(T1 + 120_000);
  const r3 = await x.reprendre();
  na.equal(r3.rapport.statut, 'terminee');
  const em = r3.point.emissions.filter((e: { code: string; partiel?: boolean }) => e.code === 'M07' && !e.partiel);
  na.equal(em.length, 1);
  const blocs = valides(em[0].blocs);
  na.deepEqual(blocs.map((b) => b.type), ['synthese_financiere', 'texte', 'action', 'contraintes_reglementaires']);

  envois.length = 0;
  const html = rendreBlocs(blocs);
  APERCUS.set('5-second-bilan-gabarit-retenir', html);
  const t = texte(html);
  // Second bilan (synthèse) avec l'avertissement du gabarit et la DPGF du moteur.
  na.match(t, /Gabarit du moteur : 3 dépassement\(s\) à vérifier par un professionnel/);
  na.match(t, /Détail par lot non transmis par le moteur : total HT 2 048 570 € repris en un seul poste/);
  na.match(t, /DPGF 18 lots/);
  na.match(t, /Aucun remplacement automatique/);
  // Bouton « Retenir ce bilan » (projet inconnu : repli « mission-sans-projet »), état initial non retenu.
  na.match(html, /<div class="mzr-actions mzr-actions--visible mzr-retenir-bilan" role="group" aria-label="Second bilan"><button type="button" class="mzr-bouton" aria-pressed="false">Retenir ce bilan<\/button>/);
  na.match(t, /Le bilan de M13 reste celui de la mission tant que vous ne retenez pas celui-ci\./);
  // Contrôle du gabarit après M07 : « Dépassement à vérifier par un professionnel (3) », jamais « conforme ».
  na.match(t, /Dépassement à vérifier par un professionnel \(3\)/);
  na.match(t, /7,44 m/);
  na.doesNotMatch(t, /\bconformes?\b/i);
  na.doesNotMatch(html, /mzr-repli/);
  // Ordre à l'écran : synthèse → texte → bouton → contrôle du gabarit.
  const pos = [/Gabarit du moteur/, /DPGF 18 lots/, /Retenir ce bilan/, /Dépassement à vérifier par un professionnel \(3\)/].map((re) => t.search(re));
  na.ok(pos.every((p, i) => p >= 0 && (i === 0 || p > pos[i - 1])), JSON.stringify(pos));
  na.equal(envois.length, 0, 'rien n’est envoyé au rendu');

  // Le message que le bouton enverrait est relu par le VRAI lecteur du serveur → la clé de la mission.
  const action = (blocs[2] as unknown as { actions: { contexte?: Record<string, unknown> }[] }).actions.find((a) => a.contexte?.retenir_bilan === 'dpgf_moteur')!;
  const message = messageRetenirBilan(action as never, {});
  na.ok(message);
  na.equal(retenirBilanDuMessage(message!), CLE);

  // Récapitulatif de fin de mission (même message de tâche de fond) : valide et rendu sans bloc de repli.
  na.doesNotMatch(rendreBlocs(valides(blocsDeLIssue(r3, x.port, CLE).blocs)), /mzr-repli/);
});

// ── Aperçu visuel FACULTATIF (essai d'Albé) : CONFIG_M07_APERCU=<dossier> écrit une page HTML autonome par rendu ci-dessus,
// avec les feuilles du rendu (rendu.css, configurateur.css). Sans la variable : rien n'est écrit (test sauté).
test('aperçu visuel facultatif (CONFIG_M07_APERCU)', { skip: !process.env.CONFIG_M07_APERCU }, () => {
  const dossier = process.env.CONFIG_M07_APERCU!;
  mkdirSync(dossier, { recursive: true });
  const css = ['./rendu.css', './composants/configurateur.css'].map((f) => readFileSync(new URL(f, import.meta.url), 'utf8')).join('\n');
  na.equal(APERCUS.size, 5);
  for (const [nom, html] of APERCUS) {
    writeFileSync(`${dossier}/${nom}.html`, `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>CONFIG-M07-FRONT-1 — ${nom}</title><style>${css}\nbody{font-family:system-ui,sans-serif;max-width:860px;margin:24px auto;padding:0 16px}</style></head><body><p><em>Aperçu de test (rendu serveur React, données des tests de mission-m07-1) — ${nom}</em></p>${html}</body></html>`);
  }
});
