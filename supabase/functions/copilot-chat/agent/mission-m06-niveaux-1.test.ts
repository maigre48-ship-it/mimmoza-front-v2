// supabase/functions/copilot-chat/agent/mission-m06-niveaux-1.test.ts — M06-NIVEAUX-1
// Constat PARCOURS-BANC-8 (12/12/2026), Castelnau-le-Lez 34057000CM0412 : avec COPILOT_URBA_RUPTURES et
// COPILOT_URBA_CHIFFRES allumés ENSEMBLE, « R+2+A » lu au document graphique devient une valeur lue ; M06 ne posait plus
// sa question et tombait en panne faute d'emprise. Ici : M06 demande la seule emprise, propose les niveaux lus avec leur
// source, dit le périmètre d'attente ; l'emprise répondue reste « déclarée par l’utilisateur, non vérifiée ».
// Données RÉELLES : entrée figée de la synthèse (tests/parcours/fixtures/urbanisme-entree, banc 8) rejouée par
// construireSynthese de la branche ; mission réelle (executeursReels + prealablesReels + executerMission, port en
// mémoire) ; outils simulés du harnais de MISSION-M06-1. Aucun réseau, aucun modèle, aucune dépense.
// Lancer (sans Deno) :
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
import { assert, assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { join, resolve } from 'node:path';
import { CAS, ICI, INSTANT, SELECTION, outils, type Cas } from './__fixtures__/mission-m06-1/harnais.ts';
import {
  CHAMP_PRIX_SAISI, CHAMP_REGLES_DECLAREES, DEBUT_QUESTION_EMPRISE_M06, MENTION_EMPRISE_DECLAREE, QUESTION_REGLES_M06,
  empriseSeuleActive, estQuestionEmpriseM06, lireEmpriseSeule, lireReglesDeclarees, repriseDuTour, valeurDuChamp,
} from './mission-carte-saisie.ts';
import { executeursReels, prealablesReels } from './mission-carte-reels.ts';
import { PortFacturationMemoire, executerMission, reprendreMission } from '../../_shared/mission-carte/execution.ts';
import { calculerDevisMission } from '../../_shared/billing/mission.ts';
import { construireSynthese } from '../../_shared/urbanisme/synthese.ts';
import { demandeDossierProjetDepuisMission } from '../../_shared/projet/pontMission.ts';
import { MENTION_PROFESSIONNEL } from '../../_shared/billing/catalogue.ts';

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : {});
const RACINE = resolve(ICI, '../../../../../..');
const CASTELNAU = CAS().find((c) => c.cle === 'castelnau-CM0412')!;
const INTERDITS = /conforme|purgé|norme bancaire/i;
if (typeof process !== 'undefined') { delete process.env.COPILOT_MISSION_M06_QUESTION; delete process.env.COPILOT_URBA_CHIFFRES; }

/** Synthèse rejouée par construireSynthese sur l'entrée figée de la parcelle, comme le banc 8 (passage par JSON). */
function synthese(c: Cas, i: { ruptures: boolean; chiffres: boolean }): Obj {
  const entree = obj((JSON.parse(gunzipSync(readFileSync(join(RACINE, 'tests/parcours/fixtures/urbanisme-entree', `${c.idu}.json.gz`))).toString('utf8')) as Obj).entree);
  const s = JSON.parse(JSON.stringify((construireSynthese as unknown as (e: Obj) => unknown)({ ...structuredClone(entree), ...(i.chiffres ? { urbaChiffres: true } : {}), ...(i.ruptures ? { urbaRuptures: true } : {}) }))) as Obj;
  if (i.chiffres) return s;
  const { chiffres: _c, ...sans } = s;
  return sans;
}

interface Rejeu { statut: string; saisie: Obj | null; journal: string[]; m03: Obj | null; m06: Obj | null; md06: string; lignes: { code: string; statut: string; raison: string | null; jetonsDebites: number; jetonsRembourses: number }[]; premier: Obj }

/** Mission réelle sur Castelnau. `valeur` : réponse déjà lue (comme valeurDuChamp côté serveur), relue en JSON à la reprise. */
async function rejouer(o: { ruptures: boolean; chiffres: boolean; question: boolean; valeur?: unknown }): Promise<Rejeu> {
  const c = CASTELNAU;
  const appeler = outils(c, () => synthese(c, o));
  const adresse = c.adresse_reelle ?? c.idu;
  const devis = calculerDevisMission(SELECTION.map((code) => ({ code })), { maintenant: INSTANT });
  const rendus = new Map<string, Obj>();
  const bruts = executeursReels({ appeler, adresse, urbaChiffres: o.chiffres, plafondSaisi: false, m06Question: o.question, ficheRelecture: false, gardeEmprise: false }) as unknown as Record<string, (x: unknown) => Promise<Obj>>;
  const executeurs = Object.fromEntries(Object.entries(bruts).map(([k, f]) => [k, async (x: unknown) => { const r = await f(x); rendus.set(k, r); return r; }]));
  const prealables = prealablesReels(appeler, { urbaChiffres: o.chiffres, m06Question: o.question });
  const port = new PortFacturationMemoire(5000, () => INSTANT);
  const commun = { devis, executeurs, port, maintenant: INSTANT, prealables } as never as Obj;
  const validation = { missionId: 'm06n-castelnau', selection: devis.lignes.map((l: Obj) => l.code), totalJetons: devis.total_jetons, versionGrille: devis.version_grille, empreinteCatalogue: devis.empreinte_catalogue, adresse };
  const r1 = await (executerMission as unknown as (x: Obj) => Promise<Obj>)({ ...commun, validation });
  let r = r1;
  if (o.valeur !== undefined && r1.statut === 'en_attente_saisie') {
    const livres = new Map([...rendus].filter(([k]) => (port as unknown as { etat(k: string): { statut: string } | undefined }).etat(k)?.statut === 'livre'));
    const saisies = JSON.parse(JSON.stringify({ [String(obj(r1.saisie).champ)]: o.valeur }));
    r = await (reprendreMission as unknown as (x: Obj) => Promise<Obj>)({ ...commun, saisies, livres });
  }
  const dl = obj(r.donneesLivrees);
  const md06 = ((obj(rendus.get('M06')).blocs as Obj[] | undefined) ?? []).map((b) => String(b.markdown ?? b.type)).join('\n');
  return {
    statut: String(r.statut), saisie: (r.saisie as Obj | undefined) ?? null, journal: [...(r1.journal as string[]), ...(r === r1 ? [] : r.journal as string[])],
    m03: (dl.M03 as Obj | undefined) ?? null, m06: (dl.M06 as Obj | undefined) ?? null, md06,
    lignes: (obj(r.bilan).lignes as Rejeu['lignes'] | undefined) ?? [], premier: r1,
  };
}
const ENSEMBLE = { ruptures: true, chiffres: true, question: true };

Deno.test('M06-NIVEAUX-1 · RUPTURES + CHIFFRES ensemble (Castelnau) : M06 POSE LA QUESTION de la seule emprise au lieu de tomber en panne', async () => {
  const r = await rejouer(ENSEMBLE);
  assertEquals(r.statut, 'en_attente_saisie', r.journal.join(' | '));
  assertEquals(r.saisie?.code, 'M06');
  assertEquals(r.saisie?.champ, CHAMP_REGLES_DECLAREES);
  const q = String(r.saisie?.question), e = String(r.saisie?.explication);
  assert(q.startsWith(DEBUT_QUESTION_EMPRISE_M06) && estQuestionEmpriseM06(q), q);
  assert(/quelle emprise au sol maximale/.test(q) && /je ne sais pas/.test(q), q);
  assert(!/quelle hauteur/.test(q), 'la hauteur, lue, n’est pas redemandée');
  // Niveaux lus : valeur PROPOSÉE et SOURCÉE.
  assert(/Hauteur proposée : 3 niveau\(x\), lus « R\+2\+A » au document graphique/.test(q), q);
  assert(/Géoportail de l'urbanisme — prescription « Hauteur maximale »/.test(e), e);
  assert(/aucune n’est supposée/.test(e) && e.includes(MENTION_EMPRISE_DECLAREE) && /à valider par un professionnel/.test(e), e);
  // Périmètre d'attente (PAPAG) signalé par RUPTURES : dit clairement dès la question.
  assert(/Périmètre d'attente de projet d'aménagement global/.test(e) && /constructibilité gelée, à vérifier en mairie/.test(e), e);
  assert(!INTERDITS.test(q) && !INTERDITS.test(e));
  assert(r.journal.some((l) => l.startsWith('M03 : livré')) && r.journal.includes('M06 : en attente de votre réponse (regles_m06_declarees)') && r.journal.includes('M13 : en attente (dépend de M06)'), r.journal.join(' | '));
  // M03 n'est PAS « aucune règle chiffrée lue » : une valeur est lue (les niveaux).
  assert(r.m03?.a_completer !== true);
});

Deno.test('M06-NIVEAUX-1 · réponse « emprise 40 % » : M06 livré — emprise DÉCLARÉE (jamais dite lue), niveaux LUS et sourcés, périmètre d’attente dit, M13 demande le prix', async () => {
  const v = lireEmpriseSeule('emprise 40 %');
  assertEquals(v, { inconnu: false, hauteur: null, emprise: { pct: 40, m2: null, lu: '40 % du terrain' } });
  const r = await rejouer({ ...ENSEMBLE, valeur: v });
  assert(r.journal.some((l) => l.startsWith('M06 : livré')), r.journal.join(' | '));
  // 601 m² (contenance cadastrale) × 40 % = 240 m² ; R+2+A lu = 3 niveaux (attique non compté) ; SDP 720 m².
  assertEquals(r.m06?.emprise_declaree, true);
  assertEquals(r.m06?.emprise_declaree_m2, 240);
  assertEquals(r.m06?.mention_emprise, MENTION_EMPRISE_DECLAREE);
  assertEquals(r.m06?.niveaux_origine, 'lus');
  assertEquals(r.m06?.niveaux_lus, 3);
  assertEquals(r.m06?.hauteur_lue, true);
  assertEquals(r.m06?.sdp_m2, 720);
  assertEquals(r.m06?.plafond_theorique, true);
  assertEquals(r.m06?.perimetre_attente, true);
  // Pas le chemin « aucune règle chiffrée lue » (les niveaux SONT lus) : aucune valeur lue n'est dite déclarée.
  assertEquals(r.m06?.regles_declarees, undefined);
  assertEquals(r.m06?.niveaux_declares, undefined);
  const md = r.md06;
  const ligneEmprise = md.split('\n').find((l) => l.startsWith('| Emprise au sol maximale'))!;
  assert(ligneEmprise.includes('240 m²') && ligneEmprise.includes(`**${MENTION_EMPRISE_DECLAREE}**`) && !/\blue\b/.test(ligneEmprise), ligneEmprise);
  const ligneNiveaux = md.split('\n').find((l) => l.startsWith('| Niveaux'))!;
  assert(/R\+2\+A/.test(ligneNiveaux) && /\*\*lus\*\*/.test(ligneNiveaux) && /Géoportail de l'urbanisme/.test(ligneNiveaux) && !/déclar/.test(ligneNiveaux), ligneNiveaux);
  assert(/Emprise au sol non lue par Mimmoza/.test(md) && /ce n’est pas une règle d’urbanisme lue/.test(md), md);
  assert(/Périmètre d’attente — constructibilité gelée, à vérifier en mairie/.test(md) && /ne tient pas compte de ce gel/.test(md), md);
  assert(md.includes('au plus') && md.includes(MENTION_PROFESSIONNEL) && /à valider par un professionnel/.test(md), md);
  assert(!INTERDITS.test(md), 'jamais « conforme »');
  // Contrôlé contre les valeurs lues, jamais corrigé : aucun dépassement avec les niveaux lus.
  assertEquals(obj(r.m06?.controle_gabarit).depassements, 0);
  // Jamais de prix inventé : sans DVF, M13 pose la question du prix.
  assertEquals(r.statut, 'en_attente_saisie');
  assertEquals(r.saisie?.champ, CHAMP_PRIX_SAISI);
});

Deno.test('M06-NIVEAUX-1 · réponse du banc « R+2, emprise 40 % » : R+2 = valeur lue → même programme, niveaux toujours « lus »', async () => {
  const r = await rejouer({ ...ENSEMBLE, valeur: lireReglesDeclarees('R+2, emprise 40 %') });
  assertEquals(r.m06?.niveaux_origine, 'lus');
  assertEquals(r.m06?.sdp_m2, 720);
  assertEquals(r.m06?.emprise_declaree_m2, 240);
  assert(!INTERDITS.test(r.md06));
});

Deno.test('M06-NIVEAUX-1 · réponse « R+4, emprise 40 % » : niveaux de l’utilisateur retenus comme DÉCLARÉS, écart avec la valeur lue dit et contrôlé (jamais corrigé)', async () => {
  const r = await rejouer({ ...ENSEMBLE, valeur: lireReglesDeclarees('R+4, emprise 40 %') });
  assertEquals(r.m06?.niveaux_origine, 'declares');
  assertEquals(r.m06?.niveaux_declares, 5);
  assertEquals(r.m06?.niveaux_lus, 3);
  assertEquals(r.m06?.hauteur_lue, undefined, 'des niveaux déclarés ne sont jamais dits lus');
  assertEquals(r.m06?.sdp_m2, 1200);
  assert(/déclarés par l’utilisateur, non vérifiés/.test(r.md06) && /différents de la valeur lue par Mimmoza/.test(r.md06), r.md06);
  assert(Number(obj(r.m06?.controle_gabarit).depassements) >= 1, 'dépassement des niveaux lus signalé');
  assert(/constructibilité gelée/.test(r.md06) && !INTERDITS.test(r.md06));
});

Deno.test('M06-NIVEAUX-1 · réponse « je ne sais pas » : M06 remboursé avec sa raison (emprise non lue, périmètre d’attente), la mission continue et se clôt', async () => {
  const r = await rejouer({ ...ENSEMBLE, valeur: valeurDuChamp(CHAMP_REGLES_DECLAREES, 'je ne sais pas') });
  assertEquals(r.statut, 'terminee');
  const l = (c: string) => r.lignes.find((x) => x.code === c)!;
  assertEquals(l('M03').statut, 'livre'); assertEquals(l('M04').statut, 'livre');
  assertEquals(l('M06').jetonsDebites, 0);
  assert(l('M06').jetonsRembourses > 0);
  const raison = String(l('M06').raison);
  assert(/emprise au sol non lue par Mimmoza/.test(raison) && /je ne sais pas/.test(raison) && /aucune emprise n’est supposée/.test(raison) && /R\+2\+A/.test(raison), raison);
  assert(/constructibilité gelée/.test(raison) && !INTERDITS.test(raison), raison);
  assert(r.journal.includes('M13 : arrêté (dépend de M06), aucun débit, remboursé'), r.journal.join(' | '));
});

Deno.test('M06-NIVEAUX-1 · chaque interrupteur SEUL, et question éteinte : comportement d’avant, inchangé', async () => {
  // RUPTURES seul (chiffres non transmis) et CHIFFRES seul (niveaux graphiques non lus) : question d'avant (hauteur ET emprise).
  for (const o of [{ ruptures: true, chiffres: false, question: true }, { ruptures: false, chiffres: true, question: true }, { ruptures: false, chiffres: false, question: true }]) {
    const r = await rejouer(o);
    assertEquals(r.statut, 'en_attente_saisie', JSON.stringify(o));
    assertEquals(r.saisie?.question, QUESTION_REGLES_M06, JSON.stringify(o));
    assertEquals(r.m03?.a_completer, true, JSON.stringify(o));
    const rep = await rejouer({ ...o, valeur: lireReglesDeclarees('R+2, emprise 40 %') });
    assertEquals(rep.m06?.regles_declarees, true, JSON.stringify(o));
    assertEquals(rep.m06?.emprise_declaree, undefined, JSON.stringify(o));
    assertEquals(rep.m06?.sdp_m2, 720);
  }
  // COPILOT_MISSION_M06_QUESTION éteint, RUPTURES + CHIFFRES allumés : panne d'avant, au mot près (aucune question).
  const off = await rejouer({ ruptures: true, chiffres: true, question: false });
  assertEquals(off.statut, 'terminee');
  assertEquals(off.lignes.find((x) => x.code === 'M06')!.raison?.includes('enveloppe constructible non calculée par la synthèse d’urbanisme'), true);
  assert(!off.journal.some((l) => l.includes('en attente de votre réponse')));
});

Deno.test('M06-NIVEAUX-1 · lecture de l’emprise seule (pur) : jamais sans les deux interrupteurs ; la lecture d’avant est inchangée', () => {
  const e = (t: string) => lireEmpriseSeule(t);
  assertEquals(e('40 %')?.inconnu === false && (e('40 %') as { emprise: { pct: number } }).emprise.pct, 40);
  assertEquals((e('CES 0,4') as { emprise: { pct: number } }).emprise.pct, 40);
  assertEquals((e('300 m² d’emprise') as { emprise: { m2: number } }).emprise.m2, 300);
  assertEquals(e('R+2, emprise 40 %'), null, 'hauteur donnée : lue par lireReglesDeclarees');
  assertEquals(e('emprise 140 %'), null, 'hors bornes');
  assertEquals(e('pleine terre 30 %, espaces verts 20 %'), null, 'pourcentages ambigus');
  assertEquals(e('je vise une marge de 12 % sur cette opération, qu’en pensez-vous ?'), null, 'un pourcentage quelconque dans une phrase n’est pas une emprise');
  assertEquals(e('je ne sais pas'), null);
  assertEquals(e('```mimmoza-action {}```'), null);
  // Lecture d'avant : inchangée.
  assertEquals(lireReglesDeclarees('emprise 40 %'), null);
  assertEquals(lireReglesDeclarees('R+2'), null);
  // valeurDuChamp : interrupteurs lus dans l'environnement (éteints ici) → comme avant.
  assertEquals(empriseSeuleActive(), false);
  assertEquals(valeurDuChamp(CHAMP_REGLES_DECLAREES, 'emprise 40 %'), null);
  const lire = (ks: string[]) => (k: string) => (ks.includes(k) ? 'actif' : undefined);
  assertEquals(empriseSeuleActive(lire(['COPILOT_MISSION_M06_QUESTION'])), false);
  assertEquals(empriseSeuleActive(lire(['COPILOT_URBA_CHIFFRES'])), false);
  assertEquals(empriseSeuleActive(lire(['COPILOT_MISSION_M06_QUESTION', 'COPILOT_URBA_CHIFFRES'])), true);
  process.env.COPILOT_MISSION_M06_QUESTION = 'actif'; process.env.COPILOT_URBA_CHIFFRES = 'actif';
  try {
    assertEquals((valeurDuChamp(CHAMP_REGLES_DECLAREES, 'emprise 40 %') as { hauteur: null } | null)?.hauteur, null);
    assertEquals(valeurDuChamp(CHAMP_REGLES_DECLAREES, 'R+2'), null, 'hauteur seule : toujours illisible');
  } finally { delete process.env.COPILOT_MISSION_M06_QUESTION; delete process.env.COPILOT_URBA_CHIFFRES; }
});

Deno.test('M06-NIVEAUX-1 · reprise par le chat : emprise seule retenue SEULEMENT si la mission attend la question de l’emprise', async () => {
  let lectures = 0;
  const question = `${DEBUT_QUESTION_EMPRISE_M06} : quelle emprise au sol maximale…`;
  const attente = (a: { champ: string; question?: string }) => async () => { lectures++; return a; };
  const base = { outilsDisponibles: ['mission_carte'] as const };
  const cles = (ks: string[]) => (k: string) => (['COPILOT_MISSION_CARTE', ...ks].includes(k) ? 'actif' : undefined);
  const deux = cles(['COPILOT_MISSION_M06_QUESTION', 'COPILOT_URBA_CHIFFRES']);
  // Un seul interrupteur : comme avant (aucune lecture en base pour « 40 % », rien n'est repris).
  for (const lire of [cles([]), cles(['COPILOT_MISSION_M06_QUESTION']), cles(['COPILOT_URBA_CHIFFRES'])]) {
    assertEquals(await repriseDuTour({ ...base, message: 'emprise 40 %', lire, lireAttente: attente({ champ: CHAMP_REGLES_DECLAREES, question }) }), null);
  }
  assertEquals(lectures, 0);
  // Les deux, question de l'emprise en attente : emprise seule retenue, question jointe pour la reposer si besoin.
  const r = await repriseDuTour({ ...base, message: 'emprise 40 %', lire: deux, lireAttente: attente({ champ: CHAMP_REGLES_DECLAREES, question }) });
  assertEquals(r, { champ: CHAMP_REGLES_DECLAREES, valeur: { inconnu: false, hauteur: null, emprise: { pct: 40, m2: null, lu: '40 % du terrain' } }, origine: 'chat', question });
  const sais = await repriseDuTour({ ...base, message: 'je ne sais pas', lire: deux, lireAttente: attente({ champ: CHAMP_REGLES_DECLAREES, question }) });
  assertEquals(sais?.valeur, { inconnu: true });
  // Les deux, mais la mission attend la question d'avant (hauteur ET emprise) : emprise seule non retenue, comme avant.
  assertEquals(await repriseDuTour({ ...base, message: 'emprise 40 %', lire: deux, lireAttente: attente({ champ: CHAMP_REGLES_DECLAREES }) }), null);
  assertEquals(await repriseDuTour({ ...base, message: 'emprise 40 %', lire: deux, lireAttente: attente({ champ: CHAMP_PRIX_SAISI }) }), null);
  const avant = await repriseDuTour({ ...base, message: 'R+3 et 45 %', lire: deux, lireAttente: attente({ champ: CHAMP_REGLES_DECLAREES }) });
  assertEquals(avant && 'question' in avant, false);
});

Deno.test('M06-NIVEAUX-1 · pont M07 : emprise DÉCLARÉE transmise avec sa mention ; niveaux lus jamais dits déclarés', () => {
  const donnees = {
    M01: { idu: '34057000CM0412', code_insee: '34057', contenance_m2: 601, commune: 'Castelnau-le-Lez' },
    M03: { zone: 'UB 2-10', statut_global: 'insuffisant' },
    M06: { sdp_m2: 720, shab_m2: 576, logements: 9, emprise_declaree: true, emprise_declaree_m2: 240, niveaux_origine: 'lus', niveaux_lus: 3, hauteur_lue: true, perimetre_attente: true },
  };
  const lignes = ['M01', 'M03', 'M06'].map((code) => ({ code, statut: 'livre' }));
  const d = demandeDossierProjetDepuisMission({ lignes, donnees } as never);
  assert(d.ok);
  const u = (d.demande.params.entree as { urbanisme: Record<string, unknown> }).urbanisme;
  assertEquals(u.emprise_max_m2, 240);
  assert(d.notes.some((n) => /Emprise \(240 m²\) transmise au moteur : DÉCLARÉE par l’utilisateur, non vérifiée/.test(n) && /constructibilité gelée/.test(n)), d.notes.join(' | '));
  assert(!d.notes.some((n) => /Niveaux \(\d+\)[^.]*DÉCLARÉS/.test(n)), 'les niveaux lus ne sont pas dits déclarés');
  const autres = demandeDossierProjetDepuisMission({ lignes, donnees: { ...donnees, M06: { ...donnees.M06, niveaux_origine: 'declares', niveaux_declares: 5, hauteur_lue: undefined } } } as never);
  assert(autres.ok && (autres.demande.params.entree as { urbanisme: Record<string, unknown> }).urbanisme.niveaux === 5 && autres.notes.some((n) => /Niveaux \(5\) : DÉCLARÉS par l’utilisateur, non vérifiés/.test(n)));
});
