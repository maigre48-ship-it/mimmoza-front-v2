// supabase/functions/_shared/config/interrupteurs.test.ts
// INTERRUPTEURS-1 — secret unique COPILOT_INTERRUPTEURS (liste de noms, NOM=valeur toléré) :
//   1) sémantique (priorité du secret individuel, espaces, NOM=valeur, absent, garde-fous) ;
//   2) chaque fonction d'interrupteur du code s'allume par la SEULE liste (lecteur fictif) ;
//   3) test statique : plus aucune lecture d'interrupteur qui contourne la liste.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test supabase/functions/_shared/config/interrupteurs.test.ts
/* eslint-disable @typescript-eslint/no-explicit-any -- modules importés dynamiquement (test) */
import * as na from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  analyserInterrupteurs, avecInterrupteurs, lireEnv, SECRET_INTERRUPTEURS, valeurInterrupteur, type Lire,
} from './interrupteurs.ts';

/** Lecteur fictif : un dictionnaire. */
const dico = (o: Record<string, string>): Lire => (k) => (Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined);
/** Lecteur où SEULE la liste est posée. */
const liste = (texte: string): Lire => dico({ [SECRET_INTERRUPTEURS]: texte });

// ── 1) Sémantique ───────────────────────────────────────────────────────────

Deno.test('INTERRUPTEURS-1 · nom seul → « actif » ; absent → undefined', () => {
  const l = liste('COPILOT_A,COPILOT_B');
  na.equal(valeurInterrupteur(l, 'COPILOT_A'), 'actif');
  na.equal(valeurInterrupteur(l, 'COPILOT_B'), 'actif');
  na.equal(valeurInterrupteur(l, 'COPILOT_C'), undefined);
  na.equal(valeurInterrupteur(dico({}), 'COPILOT_A'), undefined, 'ni secret ni liste : éteint comme avant');
});

Deno.test('INTERRUPTEURS-1 · espaces, retours à la ligne, éléments vides tolérés', () => {
  const l = liste('  COPILOT_A ,\n COPILOT_B= par-tache ,, ,COPILOT_C  ');
  na.equal(valeurInterrupteur(l, 'COPILOT_A'), 'actif');
  na.equal(valeurInterrupteur(l, 'COPILOT_B'), 'par-tache');
  na.equal(valeurInterrupteur(l, 'COPILOT_C'), 'actif');
  na.equal(analyserInterrupteurs(' , ,').size, 0);
  na.equal(analyserInterrupteurs(undefined).size, 0);
  na.equal(analyserInterrupteurs('').size, 0);
});

Deno.test('INTERRUPTEURS-1 · NOM=valeur (valeurs spéciales), valeur vide gardée telle quelle', () => {
  const l = liste('COPILOT_ROUTAGE=par-tache,COPILOT_REGISTRE_VALIDATION=bloquante,COPILOT_PROMPT_CACHE=desactive,COPILOT_VARIANTES_PROGRAMME_OFFRE=mission,COPILOT_X=');
  na.equal(valeurInterrupteur(l, 'COPILOT_ROUTAGE'), 'par-tache');
  na.equal(valeurInterrupteur(l, 'COPILOT_REGISTRE_VALIDATION'), 'bloquante');
  na.equal(valeurInterrupteur(l, 'COPILOT_PROMPT_CACHE'), 'desactive');
  na.equal(valeurInterrupteur(l, 'COPILOT_VARIANTES_PROGRAMME_OFFRE'), 'mission');
  na.equal(valeurInterrupteur(l, 'COPILOT_X'), '');
});

Deno.test('INTERRUPTEURS-1 · le secret INDIVIDUEL l’emporte toujours sur la liste', () => {
  const l = dico({ [SECRET_INTERRUPTEURS]: 'COPILOT_A,COPILOT_B=par-tache', COPILOT_A: 'desactive', COPILOT_B: 'autre' });
  na.equal(valeurInterrupteur(l, 'COPILOT_A'), 'desactive');
  na.equal(valeurInterrupteur(l, 'COPILOT_B'), 'autre');
  const vide = dico({ [SECRET_INTERRUPTEURS]: 'COPILOT_A', COPILOT_A: '' });
  na.equal(valeurInterrupteur(vide, 'COPILOT_A'), '', 'secret individuel défini (même vide) : la liste est ignorée');
});

Deno.test('INTERRUPTEURS-1 · première occurrence retenue ; noms mal formés, secrets, clés et URL jamais fournis par la liste', () => {
  na.equal(valeurInterrupteur(liste('COPILOT_A=un,COPILOT_A=deux,COPILOT_A'), 'COPILOT_A'), 'un');
  const l = liste('copilot_minuscule,COPILOT_MISSION_FOND_SECRET=x,OPENAI_API_KEY=x,SUPABASE_URL=x,MIMMOZA_SUPABASE_URL=x,UN TROU,COPILOT_INTERRUPTEURS=x');
  for (const k of ['copilot_minuscule', 'COPILOT_MISSION_FOND_SECRET', 'OPENAI_API_KEY', 'SUPABASE_URL', 'MIMMOZA_SUPABASE_URL', 'UN TROU']) {
    na.equal(valeurInterrupteur(l, k), undefined, k);
  }
  na.equal(valeurInterrupteur(l, SECRET_INTERRUPTEURS), l(SECRET_INTERRUPTEURS), 'la liste ne se redéfinit pas elle-même');
});

Deno.test('INTERRUPTEURS-1 · avecInterrupteurs : lecteur enrichi, idempotent', () => {
  const l = avecInterrupteurs(liste('COPILOT_A'));
  na.equal(l('COPILOT_A'), 'actif');
  na.equal(avecInterrupteurs(l)('COPILOT_A'), 'actif');
  na.equal(l('COPILOT_B'), undefined);
});

Deno.test('INTERRUPTEURS-1 · lireEnv : Deno.env (secret individuel prioritaire), liste relue quand elle change', () => {
  const garde = { liste: Deno.env.get(SECRET_INTERRUPTEURS), a: Deno.env.get('COPILOT_ESSAI_INTERRUPTEURS_1') };
  const poser = (k: string, v: string | undefined) => (v === undefined ? Deno.env.delete(k) : Deno.env.set(k, v));
  try {
    poser('COPILOT_ESSAI_INTERRUPTEURS_1', undefined);
    poser(SECRET_INTERRUPTEURS, undefined);
    na.equal(lireEnv('COPILOT_ESSAI_INTERRUPTEURS_1'), undefined);
    poser(SECRET_INTERRUPTEURS, 'COPILOT_ESSAI_INTERRUPTEURS_1');
    na.equal(lireEnv('COPILOT_ESSAI_INTERRUPTEURS_1'), 'actif');
    poser(SECRET_INTERRUPTEURS, 'COPILOT_ESSAI_INTERRUPTEURS_1=par-tache');
    na.equal(lireEnv('COPILOT_ESSAI_INTERRUPTEURS_1'), 'par-tache', 'cache invalidé quand le texte change');
    poser('COPILOT_ESSAI_INTERRUPTEURS_1', 'desactive');
    na.equal(lireEnv('COPILOT_ESSAI_INTERRUPTEURS_1'), 'desactive');
  } finally {
    poser(SECRET_INTERRUPTEURS, garde.liste);
    poser('COPILOT_ESSAI_INTERRUPTEURS_1', garde.a);
  }
});

// ── 2) Chaque fonction d'interrupteur s'allume par la SEULE liste ───────────

Deno.test('INTERRUPTEURS-1 · toutes les fonctions d’interrupteur lisent la liste (lecteur fictif : seule la liste est posée)', async () => {
  const cc = '../../copilot-chat/';
  const m = async (p: string) => await import(p);
  // [module, fonction, liste à poser, appel → résultat attendu allumé]
  const cas: Array<[string, string, string, (f: any) => unknown, unknown]> = [
    ['./interrupteurs-figes.ts', 'missionCarteActive', 'COPILOT_MISSION_CARTE', (f) => f, true],
    [cc + 'agent/face-unique.ts', 'faceUniqueActive', 'COPILOT_MISSION_CARTE,COPILOT_MISSION_FACE_UNIQUE', (f) => f, true],
    ['../mission-carte/commune-gardee.ts', 'm01CommuneGardeeActif', 'COPILOT_M01_COMMUNE_GARDEE', (f) => f, true],
    ['../mission-carte/unite-fonciere.ts', 'multiParcellesActif', 'COPILOT_MISSION_MULTI_PARCELLES', (f) => f, true],
    ['../mission-carte/execution.ts', 'arretDependantsActif', 'COPILOT_MISSION_ARRET_DEPENDANTS', (f) => f, true],
    [cc + 'agent/chat-faisa-2.ts', 'chatFaisa2Actif', 'COPILOT_CHAT_FAISA_2', (f) => f, true],
    [cc + 'agent/reponse-blocs.ts', 'reponseBlocsActive', 'COPILOT_REPONSE_BLOCS', (f) => f, true],
    [cc + 'agent/chaine-rendus.ts', 'chaineRendusActif', 'COPILOT_CHAINE_RENDUS', (f) => f, true],
    [cc + 'agent/bilan-marchand.ts', 'bilanMarchandActif', 'COPILOT_BILAN_MARCHAND', (f) => f, true],
    [cc + 'agent/bilan-durees.ts', 'bilanDureesActif', 'COPILOT_BILAN_DUREES', (f) => f, true],
    [cc + 'agent/faisa-assiette.ts', 'faisaAssietteActif', 'COPILOT_FAISA_ASSIETTE', (f) => f, true],
    [cc + 'agent/faisa-garde-emprise.ts', 'gardeEmpriseActif', 'COPILOT_FAISA_GARDE_EMPRISE', (f) => f, true],
    [cc + 'agent/variantes-programme.ts', 'variantesProgrammeActif', 'COPILOT_VARIANTES_PROGRAMME', (f) => f, true],
    [cc + 'agent/variante-retenue.ts', 'varianteRetenueActif', 'COPILOT_VARIANTES_PROGRAMME,COPILOT_VARIANTE_RETENUE', (f) => f, true],
    [cc + 'agent/variante-mission.ts', 'varianteMissionActif', 'COPILOT_VARIANTES_PROGRAMME,COPILOT_VARIANTE_RETENUE,COPILOT_VARIANTE_MISSION', (f) => f, true],
    [cc + 'agent/variantes-sources.ts', 'faisaVariantes2Actif', 'COPILOT_FAISA_VARIANTES_2', (f) => f, true],
    [cc + 'agent/variantes-sources.ts', 'offreVariantes', 'COPILOT_VARIANTES_PROGRAMME_OFFRE=mission', (f) => f, 'mission'],
    [cc + 'agent/garde-chiffres.ts', 'gardeChiffresActif', 'COPILOT_GARDE_CHIFFRES', (f) => f, true],
    [cc + 'agent/garde-chiffres-libelle.ts', 'gardeChiffresLibelleActif', 'COPILOT_GARDE_CHIFFRES,COPILOT_GARDE_CHIFFRES_LIBELLE', (f) => f, true],
    [cc + 'agent/mission-m13-chiffrage.ts', 'm13ChiffrageActif', 'COPILOT_MISSION_M13_CHIFFRAGE', (f) => f, true],
    [cc + 'agent/maquette-3d.ts', 'maquette3dActive', 'COPILOT_MAQUETTE_3D', (f) => f, true],
    [cc + 'agent/commande-image.ts', 'commandeImagesActive', 'COPILOT_COMMANDE_IMAGES', (f) => f, true],
    [cc + 'agent/lecture-reponses.ts', 'lectureReponsesActive', 'COPILOT_LECTURE_REPONSES', (f) => f, true],
    [cc + 'agent/urbanisme.ts', 'urbaChiffresActif', 'COPILOT_URBA_CHIFFRES', (f) => f, true],
    [cc + 'agent/urbanisme.ts', 'urbanismeActif', 'COPILOT_SYNTHESE_URBANISME', (f) => f, true],
    [cc + 'agent/mission-carte-reels.ts', 'plafondSaisiActif', 'COPILOT_MISSION_PLAFOND_SAISI', (f) => f, true],
    [cc + 'agent/mission-carte-reels.ts', 'urbaMixiteActif', 'COPILOT_URBA_MIXITE', (f) => f, true],
    [cc + 'agent/mission-carte-reels.ts', 'ficheRelectureActif', 'COPILOT_URBA_FICHE_RELECTURE', (f) => f, true],
    [cc + 'agent/mission-carte-reels.ts', 'ficheRelectureDocumentActif', 'COPILOT_FICHE_RELECTURE_DOCUMENT', (f) => f, true],
    [cc + 'agent/mission-carte-reels.ts', 'repliEclnActif', 'COPILOT_MISSION_REPLI_ECLN', (f) => f, true],
    [cc + 'agent/mission-carte-saisie.ts', 'm06QuestionActif', 'COPILOT_MISSION_M06_QUESTION', (f) => f, true],
    [cc + 'agent/mission-carte-saisie.ts', 'empriseSeuleActive', 'COPILOT_MISSION_M06_QUESTION,COPILOT_URBA_CHIFFRES', (f) => f, true],
    [cc + 'agent/mission-carte-saisie.ts', 'urbaMixiteSaisieActive', 'COPILOT_URBA_MIXITE', (f) => f, true],
    [cc + 'agent/capacite.ts', 'optionsCapaciteEnv', 'COPILOT_CHAT_FAISA_2', (f) => f, { chatFaisa2: true }],
    [cc + 'requete-anthropic.ts', 'promptCacheActif', 'COPILOT_PROMPT_CACHE=desactive', (f) => f, false],
    ['../registre/routage.ts', 'routageParTacheActif', 'COPILOT_ROUTAGE=par-tache', (f) => f, true],
    ['../finance/hypothesesCout.ts', 'bilanHypothesesCoutActif', 'COPILOT_BILAN_HYPOTHESES_COUT', (f) => f, true],
    ['../geo/cadastreRelance.ts', 'cadastreRelanceActif', 'COPILOT_CADASTRE_RELANCE', (f) => f, true],
    ['../geo/cadastreCache.ts', 'cadastreCacheActif', 'COPILOT_CADASTRE_CACHE', (f) => f, true],
    ['./interrupteurs-figes.ts', 'missionM07Active', 'COPILOT_MISSION_M07', (f) => f, true],
    [cc + 'agent/mission-m07.ts', 'missionM07Active', 'COPILOT_MISSION_M07', (f) => f, true],
    ['../marche/etudeMarcheSegments.ts', 'segmentsEtudeMarcheActifs', 'COPILOT_ETUDE_MARCHE_SEGMENTS', (f) => f, true],
    ['../marche/neufEcln.ts', 'neufEclnActif', 'COPILOT_ETUDE_MARCHE_SEGMENTS,COPILOT_ETUDE_MARCHE_NEUF_ECLN', (f) => f, true],
    ['../marche/neufCarrez.ts', 'neufCarrezActif', 'COPILOT_ETUDE_MARCHE_SEGMENTS,COPILOT_ETUDE_MARCHE_NEUF_CARREZ', (f) => f, true],
    ['../marche/periodeDvf.ts', 'periodeDvfActive', 'COPILOT_ETUDE_MARCHE_PERIODE', (f) => f, true],
    ['../mission-file/filmMission.ts', 'missionFilmActive', 'COPILOT_MISSION_FILM', (f) => f, true],
    ['../mission-file/filmMission.ts', 'filmQualiteExigee', 'COPILOT_FILM_QUALITE_EXIGEE', (f) => f, true],
    ['../mission-file/dossierMoteur.ts', 'moteurDossierActif', 'COPILOT_MISSION_MOTEUR_DOSSIER', (f) => f, true],
    ['../mission-file/dossierMoteur.ts', 'urbaChiffresActifFond', 'COPILOT_URBA_CHIFFRES', (f) => f, true],
    ['../mission-file/dossierMoteur.ts', 'secondBilanPrixM13Actif', 'COPILOT_SECOND_BILAN_PRIX_M13', (f) => f, true],
    ['../mission-file/pontAtelier.ts', 'm07VersionAtelierActive', 'COPILOT_M07_VERSION_ATELIER', (f) => f, true],
    ['../mission-file/imagesMission.ts', 'missionImagesActive', 'COPILOT_MISSION_IMAGES', (f) => f, true],
    ['../mission-file/fond.ts', 'missionAsyncActive', 'COPILOT_MISSION_ASYNC', (f) => f, true],
    ['../mission-file/livrablesM07.ts', 'm07LivrablesAchetesActif', 'COPILOT_M07_LIVRABLES_ACHETES', (f) => f, true],
    ['../mission-file/pontProjet.ts', 'pontProjetActif', 'COPILOT_MISSION_PONT_PROJET', (f) => f, true],
    ['../urbanisme/rnu.ts', 'urbaRnuActif', 'COPILOT_URBA_RNU', (f) => f, true],
    ['../urbanisme/secteurCc.ts', 'secteurCcActif', 'COPILOT_URBA_RNU', (f) => f, true],
    ['../urbanisme/ruptures.ts', 'urbaRupturesActif', 'COPILOT_URBA_RUPTURES', (f) => f, true],
    ['../programme/nombreLogements.ts', 'logementsUniqueActif', 'COPILOT_LOGEMENTS_UNIQUE', (f) => f, true],
  ];
  for (const [chemin, nom, texte, prendre, attendu] of cas) {
    const mod = await m(chemin);
    const f = prendre(mod[nom]);
    na.equal(typeof f, 'function', `${chemin} exporte ${nom}`);
    na.deepEqual(f(liste(texte)), attendu, `${nom} allumé par la seule liste « ${texte} »`);
    if (attendu === true) na.equal(f(dico({})), false, `${nom} éteint sans liste ni secret`);
  }
  // Interrupteurs dont le nom est une constante exportée : allumés par la liste.
  const vs = await m(cc + 'agent/variantes-sources.ts');
  na.equal(vs.mixiteLlsActif(liste(vs.INTERRUPTEUR_MIXITE_LLS)), true);
  const oe = vs.optionsEssaisReels(liste([vs.INTERRUPTEUR_CHOIX_SANS_BILAN, vs.INTERRUPTEUR_PRIX_NEUF_STRICT, vs.INTERRUPTEUR_MIXITE_ECARTEE_DITE].join(',')));
  na.equal(oe.choix_sans_bilan && oe.prix_neuf_strict && oe.mixite_dite, true);
  const lm = await m('../mission-file/livrablesMoteur.ts');
  for (const code of lm.MODULES_LIVRABLES_MOTEUR) {
    na.equal(lm.livrableMoteurActif(code, liste(lm.INTERRUPTEUR_DU_MODULE[code])), true, code);
    na.equal(lm.raisonLivrableImpossible(code, liste(`${lm.INTERRUPTEUR_DU_MODULE[code]},COPILOT_MISSION_M07,COPILOT_MISSION_MOTEUR_DOSSIER`)), null, code);
  }
  const ia = await m('../geo/inseeArrondissement.ts');
  na.notEqual(ia.codeInseeParcelle('75056', '751010000A0001', liste('COPILOT_INSEE_ARRONDISSEMENT')), '75056');
  const dvf = await m('../../dvf-comparables-v1/handler.ts');
  na.equal(dvf.arrondissementFourni('75056', '75101000AB0001', liste('DVF_ARRONDISSEMENT_FOURNI')), '75101');
  na.equal(dvf.arrondissementFourni('75056', '75101000AB0001', dico({})), null);
  const sc = await m(cc + 'agent/studio-commandes.ts');
  na.notDeepEqual(sc.outilStudioCommander(liste('COPILOT_CHAINE_RENDUS')), sc.outilStudioCommander(dico({})));
  const rp = await m(cc + 'agent/rapport.ts');
  na.equal(typeof rp.reformulerAVerifier, 'function');
});

// ── 3) Test statique : aucune lecture d'interrupteur ne contourne la liste ──

/**
 * Noms COPILOT_* / DVF_* lus par Deno.env.get qui ne sont PAS des interrupteurs (liste blanche) :
 *   · COPILOT_FN_*            : slugs des fonctions appelées par le copilote ;
 *   · COPILOT_MODEL_*         : identifiants de modèles ;
 *   · COPILOT_INTERNAL_SECRET, *_SECRET : secrets (jamais dans la liste) ;
 *   · *_MS, *TIMEOUT*         : délais numériques (COPILOT_DEADLINE_MS, COPILOT_RESERVE_SYNTHESE_MS, COPILOT_FN_TIMEOUT_MS) ;
 *   · COPILOT_AGENT_MAX_*     : plafonds numériques de l'agent ;
 *   · COPILOT_INTERRUPTEURS   : la liste elle-même (lue seulement par _shared/config/interrupteurs.ts).
 */
const NON_INTERRUPTEUR = /^(COPILOT_(FN_\w+|MODEL_\w+|INTERNAL_SECRET|AGENT_MAX_\w+|\w*_MS|\w*TIMEOUT\w*)|\w*_SECRET)$/;

const racine = fileURLToPath(new URL('../../', import.meta.url));
function sources(d: string, acc: string[] = []): string[] {
  for (const nom of readdirSync(d)) {
    const c = join(d, nom);
    if (statSync(c).isDirectory()) { if (nom !== 'node_modules' && nom !== '__fixtures__' && !nom.startsWith('.')) sources(c, acc); }
    else if (nom.endsWith('.ts') && !nom.endsWith('.test.ts') && !nom.endsWith('.d.ts')) acc.push(c);
  }
  return acc;
}
const sansCommentaires = (s: string) => s.replace(/\r\n/g, '\n').split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n');

Deno.test('INTERRUPTEURS-1 · statique : aucun Deno.env.get(\'COPILOT_…\'/\'DVF_…\') d’interrupteur hors du module', () => {
  const fautes: string[] = [];
  for (const f of sources(racine)) {
    if (f.endsWith(join('_shared', 'config', 'interrupteurs.ts'))) continue;
    const s = sansCommentaires(readFileSync(f, 'utf8'));
    for (const m of s.matchAll(/Deno\.env\.get\(\s*['"`]((?:COPILOT|DVF)_[A-Z0-9_]+)['"`]\s*\)/g)) {
      if (!NON_INTERRUPTEUR.test(m[1]!)) fautes.push(`${f.slice(racine.length)} : ${m[1]}`);
    }
  }
  na.deepEqual(fautes, []);
});

Deno.test('INTERRUPTEURS-1 · statique : tout lecteur appelé sur un nom d’interrupteur passe par valeurInterrupteur / lireEnv', () => {
  // Trois exceptions documentées :
  //   · configurateur.ts missionCarteActive et billing/grille-m07.ts missionM07Active : fichiers laissés INCHANGÉS
  //     (recopiés isolément par les tests de grille) ; la production importe leur version enrichie
  //     (_shared/config/interrupteurs-figes.ts) — vérifié par le test suivant ;
  //   · copilot-chat/index.ts mimmoBim17Actif : corps figé par un test, lecteur par défaut `lireEnv`.
  const EXCEPTIONS = new Set([
    '_shared/mission-carte/configurateur.ts:INTERRUPTEUR_MISSION_CARTE',
    '_shared/billing/grille-m07.ts:INTERRUPTEUR_MISSION_M07',
    'copilot-chat/index.ts:\'COPILOT_MIMMO_BIM17\'',
  ]);
  const fautes: string[] = [];
  const re = /(?<![\w.])([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)?)\(\s*(INTERRUPTEUR_[A-Z0-9_]+(?:\[\w+\])?|'(?:COPILOT|DVF)_[A-Z0-9_]+'|"(?:COPILOT|DVF)_[A-Z0-9_]+")\s*\)/g;
  const permis = /^(lireEnv|Deno\.env\.get|String|JSON\.stringify|console\.\w+)$/;
  for (const f of sources(racine)) {
    if (f.endsWith(join('_shared', 'config', 'interrupteurs.ts'))) continue;
    const rel = f.slice(racine.length).split('\\').join('/');
    const s = sansCommentaires(readFileSync(f, 'utf8'));
    for (const m of s.matchAll(re)) {
      const [, fonction, nom] = m as unknown as [string, string, string];
      const brut = nom.replace(/^["']|["']$/g, '');
      if (permis.test(fonction) || NON_INTERRUPTEUR.test(brut) || EXCEPTIONS.has(`${rel}:${nom}`)) continue;
      fautes.push(`${rel} : ${fonction}(${nom})`);
    }
  }
  na.deepEqual(fautes, []);
});

Deno.test('INTERRUPTEURS-1 · statique : les exceptions restent enrichies (aucun import de la version « secret seul » en production)', () => {
  const fautes: string[] = [];
  const re = /import\s*\{([^}]*)\}\s*from\s*'([^']*)'|export\s*\{([^}]*)\}\s*from\s*'([^']*)'/g;
  for (const f of sources(racine)) {
    if (f.endsWith(join('config', 'interrupteurs-figes.ts'))) continue;
    const rel = f.slice(racine.length).split('\\').join('/');
    for (const m of readFileSync(f, 'utf8').matchAll(re)) {
      const noms = (m[1] ?? m[3] ?? '').split(',').map((x) => x.trim().split(/\s+as\s+/)[0]);
      const depuis = m[2] ?? m[4] ?? '';
      if (noms.includes('missionCarteActive') && depuis.endsWith('mission-carte/configurateur.ts')) fautes.push(`${rel} : missionCarteActive`);
      if (noms.includes('missionM07Active') && depuis.endsWith('billing/grille-m07.ts')) fautes.push(`${rel} : missionM07Active`);
    }
  }
  na.deepEqual(fautes, []);
  const index = readFileSync(new URL('../../copilot-chat/index.ts', import.meta.url), 'utf8');
  na.match(index, /function mimmoBim17Actif\(lire: \(k: string\) => string \| undefined = lireEnv\): boolean/);
});
