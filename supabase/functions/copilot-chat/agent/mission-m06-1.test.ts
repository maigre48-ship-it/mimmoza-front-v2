// supabase/functions/copilot-chat/agent/mission-m06-1.test.ts — MISSION-M06-1
// M06 pose une question quand aucune règle chiffrée n'est lue ; M03 « à compléter » (COPILOT_MISSION_M06_QUESTION).
// Fixtures RÉELLES copiées de parcours-banc-4 (__fixtures__/mission-m06-1) ; mission réelle rejouée (harnais.ts).
// Lancer (sans Deno) :
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
import { assert, assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { CAS, ICI, rejouer, type Cas } from './__fixtures__/mission-m06-1/harnais.ts';
import {
  CHAMP_REGLES_DECLAREES, MENTION_DECLARE, TEXTE_M03_A_COMPLETER, CHAMP_PRIX_SAISI, lireReglesDeclarees, m06QuestionActif, repriseDuTour, valeurDuChamp,
  consigneRepriseMission,
} from './mission-carte-saisie.ts';
import { demandeDossierProjetDepuisMission } from '../../_shared/projet/pontMission.ts';
import { CLE_ARRET_DEPENDANTS } from '../../_shared/mission-carte/execution.ts';

const RACINE = resolve(ICI, '../../../../../..');
const AVANT = JSON.parse(readFileSync(join(ICI, 'eteint-avant.json'), 'utf8')).missions as Record<string, unknown>;
const cas = (cle: string): Cas => CAS().find((c) => c.cle === cle)!;
const json = (v: unknown) => JSON.parse(JSON.stringify(v));
const SANS_REGLE = ['bayonne-BC0009', 'marseille4-0E0219', 'ladapeyre-AW0034', 'riguepeu-0D0002', 'stpierre-BC0187', 'castelnau-CM0412'];
const INTERDITS = /conforme|purgé|norme bancaire/i;
if (typeof process !== 'undefined') delete process.env.COPILOT_MISSION_M06_QUESTION;

Deno.test('M06-1 · interrupteur : seule la valeur exacte « actif » l’allume', () => {
  assertEquals(CLE_ARRET_DEPENDANTS, CHAMP_REGLES_DECLAREES, 'clé partagée avec execution.ts');
  assertEquals(m06QuestionActif(() => undefined), false);
  assertEquals(m06QuestionActif(() => 'oui'), false);
  assertEquals(m06QuestionActif(() => 'Actif'), false);
  assertEquals(m06QuestionActif(() => 'actif'), true);
  assertEquals(m06QuestionActif(), false, 'environnement du test : éteint');
});

Deno.test('M06-1 · ÉTEINT : sortie identique à l’octet près au code d’avant (7b779372) sur les 10 parcelles réelles', async () => {
  for (const c of CAS()) {
    const parDefaut = await rejouer(RACINE, c);
    const force = await rejouer(RACINE, c, { question: false });
    assertEquals(JSON.stringify(json(parDefaut.premier)), JSON.stringify(AVANT[c.cle]), `${c.cle} : interrupteur par défaut`);
    assertEquals(JSON.stringify(json(force.premier)), JSON.stringify(AVANT[c.cle]), `${c.cle} : interrupteur forcé éteint`);
  }
});

Deno.test('M06-1 · ALLUMÉ, règlement non lu / RNU / carte communale : M03 livré « à compléter », M06 POSE LA QUESTION (6 parcelles : Bayonne + 5 du jeu élargi)', async () => {
  for (const cle of SANS_REGLE) {
    const r = await rejouer(RACINE, cas(cle), { question: true });
    assertEquals(r.statut, 'en_attente_saisie', `${cle} : la mission attend la réponse au lieu de se clore`);
    assertEquals(r.saisie?.champ, CHAMP_REGLES_DECLAREES, cle);
    assertEquals(r.saisie?.code, 'M06', cle);
    assert(/hauteur/.test(String(r.saisie?.question)) && /emprise/.test(String(r.saisie?.question)) && /je ne sais pas/.test(String(r.saisie?.question)), cle);
    assert(r.journal.includes('M01 : livré, 90 jetons débités') || r.journal.some((l) => l.startsWith('M01 : livré')), cle);
    assert(r.journal.some((l) => l.startsWith('M03 : livré')), `${cle} : M03 reste livré`);
    assert(r.journal.some((l) => l.startsWith('M04 : livré')), cle);
    assert(r.journal.includes('M06 : en attente de votre réponse (regles_m06_declarees)'), cle);
    assert(r.journal.includes('M13 : en attente (dépend de M06)'), cle);
    assertEquals(r.m03?.a_completer, true, cle);
    assertEquals(r.m03?.regles_chiffrees_lues, 0, cle);
    assert(r.blocsM03.some((t) => t.includes(TEXTE_M03_A_COMPLETER)), `${cle} : le livrable M03 le dit`);
    assert(!r.blocsM03.filter((t) => t.includes(TEXTE_M03_A_COMPLETER)).some((t) => INTERDITS.test(t)), cle);
    assert(!INTERDITS.test(String(r.saisie?.explication)), cle);
  }
  const ladapeyre = await rejouer(RACINE, cas('ladapeyre-AW0034'), { question: true });
  assert(/RNU/.test(String(ladapeyre.m03?.motif_a_completer)), 'Ladapeyre : motif RNU');
  const riguepeu = await rejouer(RACINE, cas('riguepeu-0D0002'), { question: true });
  assert(/carte communale/.test(String(riguepeu.m03?.motif_a_completer)), 'Riguepeu : motif carte communale');
  const marseille = await rejouer(RACINE, cas('marseille4-0E0219'), { question: true });
  assert(/règlement écrit non lu/.test(String(marseille.m03?.motif_a_completer)), 'Marseille : règlement non lu');
  // Castelnau : la hauteur graphique lue (R+2+A, 3 niveaux) est CITÉE, jamais reprise d'office.
  const castelnau = await rejouer(RACINE, cas('castelnau-CM0412'), { question: true });
  assert(/R\+2/.test(String(castelnau.saisie?.explication)), 'Castelnau : valeur graphique citée dans la question');
});

Deno.test('M06-1 · ALLUMÉ, parcelles où une règle chiffrée est lue : AUCUN changement (Ascain ×2, Lyon, Paris)', async () => {
  for (const cle of ['ascain-AI0002', 'ascain-AP0350', 'lyon3-EM0156', 'paris11-BL0012']) {
    const r = await rejouer(RACINE, cas(cle), { question: true });
    assertEquals(JSON.stringify(json(r.premier)), JSON.stringify(AVANT[cle]), cle);
  }
});

Deno.test('M06-1 · réponse « R+2, emprise 40 % » (Castelnau) : M06 livré, valeurs « déclarées par l’utilisateur, non vérifiées », M13 demande ensuite le prix', async () => {
  const r = await rejouer(RACINE, cas('castelnau-CM0412'), { question: true, reponse: 'R+2, emprise 40 %' });
  assert(r.final, 'reprise effectuée');
  assert(r.journal.some((l) => l.startsWith('M06 : livré')), r.journal.join(' | '));
  // 601 m² (contenance cadastrale) × 40 % = 240 m² ; R+2 = 3 niveaux ; SDP 720 m².
  assertEquals(r.m06?.emprise_declaree_m2, 240);
  assertEquals(r.m06?.niveaux_declares, 3);
  assertEquals(r.m06?.sdp_m2, 720);
  assertEquals(r.m06?.regles_declarees, true);
  assertEquals(r.m06?.mention_regles, MENTION_DECLARE);
  assertEquals(r.m06?.plafond_theorique, true);
  const md = r.blocsM06.join('\n');
  assert(md.includes(MENTION_DECLARE) && md.includes('au plus') && md.includes('aucune règle chiffrée lue, à compléter'), md);
  assert(!INTERDITS.test(md));
  // Jamais de prix inventé : sans DVF, M13 pose la question du prix.
  assertEquals(r.statut, 'en_attente_saisie');
  assertEquals(r.saisie?.champ, CHAMP_PRIX_SAISI);
});

Deno.test('M06-1 · réponse « je ne sais pas » (Ladapeyre, RNU) : M06 remboursé avec sa raison, la mission continue et se clôt', async () => {
  const r = await rejouer(RACINE, cas('ladapeyre-AW0034'), { question: true, reponse: 'je ne sais pas' });
  assertEquals(r.statut, 'terminee');
  const lignes = (r.final!.bilan as { lignes: { code: string; statut: string; raison: string | null; jetonsDebites: number; jetonsRembourses: number }[] }).lignes;
  const l = (c: string) => lignes.find((x) => x.code === c)!;
  assertEquals(l('M01').statut, 'livre'); assertEquals(l('M03').statut, 'livre'); assertEquals(l('M04').statut, 'livre');
  assertEquals(l('M06').jetonsDebites, 0);
  assert(l('M06').jetonsRembourses > 0, 'M06 remboursé');
  assert(/je ne sais pas/.test(String(l('M06').raison)) && /aucune hauteur ni emprise n’est supposée/.test(String(l('M06').raison)), String(l('M06').raison));
  assertEquals(l('M13').jetonsDebites, 0);
  assert(l('M13').jetonsRembourses > 0, 'M13 remboursé (dépend de M06)');
  assert(r.journal.includes('M13 : arrêté (dépend de M06), aucun débit, remboursé'), 'M13 ne demande PAS de prix pour un programme absent');
  assert(!r.journal.some((l2) => l2.includes('prix_vente_neuf_ht_m2')));
  assert(!INTERDITS.test(String(l('M06').raison)));
});

Deno.test('M06-1 · réponse incomplète (hauteur sans emprise) : illisible → la question est reposée, rien n’est repris', async () => {
  assertEquals(valeurDuChamp(CHAMP_REGLES_DECLAREES, 'R+2'), null);
  const r = await rejouer(RACINE, cas('stpierre-BC0187'), { question: true, reponse: 'R+2' });
  assertEquals(r.final, null);
  assertEquals(r.statut, 'en_attente_saisie');
});

Deno.test('M06-1 · lecture de la réponse (pur)', () => {
  const v = (t: string) => lireReglesDeclarees(t);
  assertEquals(v('je ne sais pas'), { inconnu: true });
  assertEquals(v('Je ne sais pas.'), { inconnu: true });
  assertEquals(v('aucune idée'), { inconnu: true });
  const a = v('R+2, emprise 40 %');
  assert(a && !a.inconnu && a.hauteur.niveaux === 3 && a.emprise.pct === 40 && a.emprise.m2 === null);
  const b = v('9 m et 300 m² d’emprise');
  assert(b && !b.inconnu && b.hauteur.niveaux === 3 && b.hauteur.hauteurM === 9 && b.emprise.m2 === 300 && b.emprise.pct === null, JSON.stringify(b));
  const c = v('4 niveaux, CES 0,6');
  assert(c && !c.inconnu && c.hauteur.niveaux === 4 && c.emprise.pct === 60, JSON.stringify(c));
  const d = v('12 mètres, emprise 1 200 m2');
  assert(d && !d.inconnu && d.emprise.m2 === 1200 && d.hauteur.niveaux === 4, JSON.stringify(d));
  assertEquals(v('R+2'), null, 'emprise manquante');
  assertEquals(v('emprise 40 %'), null, 'hauteur manquante');
  assertEquals(v('R+2, pleine terre 30 %, espaces verts 20 %'), null, 'pourcentages ambigus');
  const e = v('R+2, pleine terre 30 %, emprise au sol 50 %');
  assert(e && !e.inconnu && e.emprise.pct === 50, 'le pourcentage qui suit « emprise » est retenu');
  assertEquals(v('R+2, emprise 140 %'), null, 'hors bornes');
  const f = v('je ne sais pas, peut-être R+2 et 40 %');
  assert(f && !f.inconnu && f.emprise.pct === 40 && f.hauteur.niveaux === 3, 'des valeurs données priment sur « je ne sais pas »');
  assertEquals(v('```mimmoza-action {}```'), null);
});

Deno.test('M06-1 · reprise par le chat : éteint = comportement d’avant ; allumé = réponse lue seulement si la mission attend CE champ', async () => {
  let lectures = 0;
  const attente = (champ: string) => async () => { lectures++; return { champ }; };
  const base = { outilsDisponibles: ['mission_carte'] as const };
  const off = (k: string) => (k === 'COPILOT_MISSION_CARTE' ? 'actif' : undefined);
  const on = (k: string) => (k === 'COPILOT_MISSION_CARTE' || k === 'COPILOT_MISSION_M06_QUESTION' ? 'actif' : undefined);
  assertEquals(await repriseDuTour({ ...base, message: 'je ne sais pas', lire: off, lireAttente: attente(CHAMP_REGLES_DECLAREES) }), null);
  assertEquals(lectures, 0, 'éteint : aucune lecture en base pour « je ne sais pas » (comme avant)');
  assertEquals(await repriseDuTour({ ...base, message: 'je ne sais pas', lire: on, lireAttente: attente(CHAMP_REGLES_DECLAREES) }), { champ: CHAMP_REGLES_DECLAREES, valeur: { inconnu: true }, origine: 'chat' });
  assertEquals(await repriseDuTour({ ...base, message: 'je ne sais pas', lire: on, lireAttente: attente(CHAMP_PRIX_SAISI) }), null, 'autre champ attendu');
  assertEquals((await repriseDuTour({ ...base, message: 'R+3', lire: on, lireAttente: attente(CHAMP_REGLES_DECLAREES) }))?.valeur, null, 'incomplet : question reposée');
  const r = await repriseDuTour({ ...base, message: 'R+3 et 45 %', lire: on, lireAttente: attente(CHAMP_REGLES_DECLAREES) });
  assert(r && r.valeur && typeof r.valeur === 'object' && (r.valeur as { inconnu: boolean }).inconnu === false);
  assert(/emprise maximale déclarées/.test(consigneRepriseMission(r!)) && /programme, bilan, puis documents/.test(consigneRepriseMission(r!)));
});

Deno.test('M06-1 · pont M07 : niveaux et emprise DÉCLARÉS transmis au moteur avec la mention (jamais sans)', () => {
  const donnees = {
    M01: { idu: '34057000CM0412', code_insee: '34057', contenance_m2: 601, commune: 'Castelnau-le-Lez' },
    M03: { zone: 'UB 2-10', statut_global: 'insuffisant', a_completer: true },
    M06: { sdp_m2: 720, shab_m2: 576, logements: 9, regles_declarees: true, niveaux_declares: 3, emprise_declaree_m2: 240 },
  };
  const lignes = ['M01', 'M03', 'M06'].map((code) => ({ code, statut: 'livre' }));
  const s = { lignes, donnees };
  const d = demandeDossierProjetDepuisMission(s as never);
  assert(d.ok);
  const u = (d.demande.params.entree as { urbanisme: Record<string, unknown> }).urbanisme;
  assertEquals(u.niveaux, 3);
  assertEquals(u.emprise_max_m2, 240);
  assert(d.notes.some((n) => /DÉCLARÉS par l’utilisateur, non vérifiés/.test(n)));
  const sans = demandeDossierProjetDepuisMission({ lignes, donnees: { ...donnees, M06: { sdp_m2: 720, shab_m2: 576, logements: 9 } } } as never);
  assert(sans.ok && !sans.notes.some((n) => /DÉCLARÉS/.test(n)));
});

// Point d'accroche urba-rnu-1 (b0729676, NON fusionnée) : `synthese.rnu` ajouté au test avec la FORME de rnu.ts et les
// valeurs du journal URBA-RNU-1 (Riguepeu : secteur « ZN », TYPESECT « 03 », lu au point le 02/12/2026).
const rnuRiguepeu = (s: Record<string, unknown>) => ({ ...s, rnu: { version: 'urba-rnu-1', regime: 'carte_communale', constructibilite: {
  regle: 'carte communale', statut: 'non_ouvert_a_la_construction', explication: 'Secteur non ouvert à la construction, sauf exceptions prévues par la loi (à vérifier en mairie).',
  secteur: { statut: 'non_ouvert_a_la_construction', secteurs: [{ libelle: 'ZN', libelong: null, typesect: '03', libelle_typesect: 'Secteur non ouvert à la construction, sauf exceptions prévues par la loi' }], interrogation: 'point', explication: '', sources: ['CNIG_CC'] },
  articles: [] } } });

Deno.test('M06-1 · accroche urba-rnu-1 : secteur de carte communale TYPESECT 03 → M06 s’arrête avec le motif et est remboursé (pas de question)', async () => {
  const r = await rejouer(RACINE, cas('riguepeu-0D0002'), { question: true, synthese: rnuRiguepeu });
  assertEquals(r.statut, 'terminee');
  assertEquals(r.m03?.rnu_statut, 'non_ouvert_a_la_construction');
  assertEquals(r.m03?.rnu_secteur, 'ZN, TYPESECT 03');
  const l = (r.premier.bilan as { lignes: { code: string; statut: string; raison: string | null; jetonsDebites: number }[] }).lignes;
  const m06 = l.find((x) => x.code === 'M06')!;
  assertEquals(m06.jetonsDebites, 0);
  assert(/non ouvert à la construction \(ZN, TYPESECT 03\)/.test(String(m06.raison)) && /mairie/.test(String(m06.raison)), String(m06.raison));
  assertEquals(l.find((x) => x.code === 'M13')!.statut, 'retire');
  // Éteint : la même synthèse (avec rnu) ne change rien au code d'avant (champ ignoré).
  const off = await rejouer(RACINE, cas('riguepeu-0D0002'), { question: false, synthese: rnuRiguepeu });
  assertEquals(JSON.stringify(json(off.premier)), JSON.stringify(AVANT['riguepeu-0D0002']));
  // Autre statut (RNU, constructibilité limitée) : la question est posée.
  const lad = await rejouer(RACINE, cas('ladapeyre-AW0034'), { question: true, synthese: (s) => ({ ...s, rnu: { constructibilite: { statut: 'limitee_aux_parties_urbanisees', explication: 'Constructibilité limitée (L111-3).' } } }) });
  assertEquals(lad.statut, 'en_attente_saisie');
  assertEquals(lad.saisie?.champ, CHAMP_REGLES_DECLAREES);
});
