// supabase/functions/copilot-chat/agent/chat-faisa-2.test.ts
// CHAT-FAISA-2 (15/12/2026) — constats de production du 15/12 (Ascain, AI0001 + AI0002, « 12 logements R+2, foncier
// 100 000 € »). Interrupteur COPILOT_CHAT_FAISA_2, ÉTEINT par défaut (éteint : sorties identiques à l'octet).
// Rejeux SANS MODÈLE ni réseau : synthèse RÉELLE d'Ascain du banc (fixture faisa-variantes-1 : « 7 mètres à l'égout du
// toit ou à l'acrotère », Article UC 10 p. 28, réserve « autre secteur (UCA) : 9 m »). Surface 2 350 m² et montants :
// nombres de TEST.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- lecture libre des sorties dans les assertions */
// deno-lint-ignore-file no-explicit-any
import * as na from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  avecNoteHauteur, avecZoneDuBareme, chatFaisa2Actif, coherenceBilanCapacite, CONSIGNE_CHAT_FAISA_2, coutsSansZoneDuModele,
  dossierParcelleAffiche, estNarrationInterne, filtreFluxNomsOutils, filtreFluxPhrases, hauteurLueAppliquee, INTERRUPTEUR_CHAT_FAISA_2,
  libelleOutil, plafondsSdp, questionMixite, referenceMixiteDuTour, sansNomsOutils, sdpBilanAConfirmer, sdpDesTextes, sortiesDeCalcul,
  texteAfficheParLeChat, texteSansPlomberie,
} from './chat-faisa-2.ts';
import { assietteDesTextes, trierSourcesConversation } from './variantes-conversation.ts';
import { calculerVariantesSourcees, surfaceAssiette, syntheseMixiteLue } from './variantes-sources.ts';
import { calculerCapacite, executerCalculerCapacite, HAUTEUR_ETAGE_USUELLE_MIN_M, optionsCapaciteEnv, optionsGabarit } from './capacite.ts';
import { gardeChiffres } from './garde-chiffres.ts';
import { bilanAvecMixite } from './mixite-bilan.ts';
import { nombresDeclares, type SortieDuTour } from './variantes-sources.ts';
import { extraireRegles } from '../../_shared/urbanisme/regles.ts';
import { pagesAscainUC } from '../../_shared/urbanisme/fixtures/jeux.ts';

const F = new URL('./__fixtures__/faisa-variantes-1/', import.meta.url);
const ASCAIN = JSON.parse(readFileSync(new URL('urbanisme-64065000AP0350.json', F), 'utf8'));
const syn = (data: any): SortieDuTour => ({ name: 'synthese_urbanisme', output: { status: 'ok', source: 'synthese_urbanisme', data } });
const SYN = syn(ASCAIN.synthese);
const S = 2350; // TEST : 40 % → 940 m² d'emprise ; 2 niveaux → 1 880 m² (le plafond cité en production)
const ENTREE_PROD: any = {
  surface_terrain_m2: S, hauteur_max_m: { valeur: 7, mesure: 'egout', article: 'UC 10', page: '28' },
  emprise_sol_max_pct: { valeur: 40, article: 'UC 9' }, programmes: [{ nom: 'Programme utilisateur', nb_logements: 12, gabarit: 'R+2' }],
};

Deno.test('CF2-0 — interrupteur : « actif » seulement', () => {
  na.equal(INTERRUPTEUR_CHAT_FAISA_2, 'COPILOT_CHAT_FAISA_2');
  na.equal(chatFaisa2Actif(() => undefined), false);
  na.equal(chatFaisa2Actif(() => 'oui'), false);
  na.equal(chatFaisa2Actif((k) => (k === 'COPILOT_CHAT_FAISA_2' ? 'actif' : undefined)), true);
});

/* ───────────── 1. Gabarit ───────────── */

Deno.test('CF2-1a — éteint : calculer_capacite IDENTIQUE à l’octet (aucune clé gabarit_options, consigne d’avant)', () => {
  const avant = executerCalculerCapacite(ENTREE_PROD);
  na.equal(JSON.stringify(executerCalculerCapacite(ENTREE_PROD, {})), JSON.stringify(avant));
  na.equal(JSON.stringify(executerCalculerCapacite(ENTREE_PROD, { chatFaisa2: false })), JSON.stringify(avant));
  na.equal('gabarit_options' in (avant.data as any), false);
  na.equal(JSON.stringify(calculerCapacite(ENTREE_PROD)), JSON.stringify(calculerCapacite(ENTREE_PROD, {})));
});

Deno.test('CF2-1b — allumé, 7 m à l’égout : R+1 en niveaux pleins (1 880 m²), R+1 + combles, R+2 à 2,33 m d’étage — aucune retenue, UNE question', () => {
  const r: any = executerCalculerCapacite(ENTREE_PROD, { chatFaisa2: true });
  const d = r.data;
  na.equal(d.gabarit.gabarit_max, 'R+1');
  na.equal(d.surface_plancher_brute_max_m2, 1880);
  const o = d.gabarit_options;
  na.match(o.point_de_mesure, /égout du toit.*combles au-dessus de l’égout ne comptent pas/);
  na.deepEqual(o.options.map((x: any) => [x.code, x.gabarit, x.surface_plancher_brute_m2]), [
    ['niveaux_pleins', 'R+1', 1880], ['combles', 'R+1 + combles', 1880], ['etage_reduit', 'R+2', 2820],
  ]);
  const reduit = o.options.find((x: any) => x.code === 'etage_reduit');
  na.equal(reduit.hauteur_etage_m, 2.33);
  na.ok(reduit.hauteur_etage_m < HAUTEUR_ETAGE_USUELLE_MIN_M);
  na.match(reduit.explication, /2,33 m d’étage à étage.*architecte/);
  na.match(o.question, /^Le R\+2 demandé dépasse R\+1 en niveaux pleins de 3 m sous 7 m \(à l’égout du toit\)\. Quelle lecture étudier : R\+1 \+ combles, ou R\+2, ou R\+1 \?$/);
  // La garde d'avant reste : le programme R+2 en niveaux pleins de 3 m est incohérent (non présenté comme conforme).
  na.equal(d.programmes[0].incoherent, true);
  na.match(d.consigne, /ne retiens AUCUNE d’office/);
  na.match(d.consigne, /dérogation non établie/);
  na.match(d.consigne, /UNE question/);
});

Deno.test('CF2-1c — allumé : acrotère et faîtage → pas de combles (tout est dans la hauteur) ; sans programme au-dessus → pas de question', () => {
  for (const mesure of ['acrotere', 'faitage'] as const) {
    const o = optionsGabarit(7, mesure, 2, 940);
    na.deepEqual(o.options.map((x) => x.code), ['niveaux_pleins', 'etage_reduit']);
    na.equal(o.question, null);
  }
  const ok = optionsGabarit(10, 'egout', 3, 940, [{ gabarit: 'R+2' }]);
  na.equal(ok.question, null);
});

Deno.test('CF2-1d — hauteur LUE réappliquée : 9 m (secteur UCa) passé par le modèle → 7 m à l’égout lu, réserve citée ; point de mesure lu', () => {
  const plus = hauteurLueAppliquee({ surface_terrain_m2: S, hauteur_max_m: { valeur: 9, mesure: 'faitage' } }, [SYN]);
  na.deepEqual(plus.input.hauteur_max_m, { valeur: 7, mesure: 'egout', article: 'Article UC 10', page: '28' });
  na.match(plus.note!, /Hauteur passée par l’assistant \(9 m\) NON retenue : la hauteur lue au règlement pour la zone de la parcelle est 7 m \(égout ou acrotère\) \(Article UC 10, p\. 28\)/);
  na.match(plus.note!, /autre secteur \(UCA\), non applicable ici : 9 m/);
  na.match(plus.note!, /question à poser à l’utilisateur/);
  const mesure = hauteurLueAppliquee({ surface_terrain_m2: S, hauteur_max_m: { valeur: 7, mesure: 'faitage', article: 'UC 10' } }, [SYN]);
  na.equal((mesure.input.hauteur_max_m as any).mesure, 'egout');
  na.equal((mesure.input.hauteur_max_m as any).article, 'UC 10');
  na.match(mesure.note!, /Point de mesure de la hauteur repris du règlement : égout ou acrotère.*« faitage »/);
  // Valeur prudente ou égale avec le bon point de mesure : entrée inchangée. Sans synthèse : inchangée.
  for (const h of [{ valeur: 6, mesure: 'egout' }, { valeur: 7, mesure: 'egout' }]) {
    const e = { surface_terrain_m2: S, hauteur_max_m: h };
    const r = hauteurLueAppliquee(e, [SYN]);
    na.equal(r.input, e); na.equal(r.note, null);
  }
  const sans = { surface_terrain_m2: S, hauteur_max_m: { valeur: 9 } };
  na.equal(hauteurLueAppliquee(sans, []).input, sans);
  // Le calcul suivant porte sur la lecture : R+1, 1 880 m², et la note est citée telle quelle.
  const r: any = avecNoteHauteur(executerCalculerCapacite({ ...plus.input, emprise_sol_max_pct: { valeur: 40 } }, { chatFaisa2: true }), plus.note);
  na.equal(r.data.gabarit.gabarit_max, 'R+1');
  na.equal(r.data.surface_plancher_brute_max_m2, 1880);
  na.equal(r.data.hauteur_retenue, plus.note);
  na.match(r.data.consigne, /Cite « hauteur_retenue » telle quelle\.$/);
});

Deno.test('CF2-1e — bilan comparé à la capacité du tour : 1 880 m² cohérent ; 2 800 m² = scénario R+2 à confirmer ; 3 000 m² incohérent', () => {
  const cap: SortieDuTour = { name: 'calculer_capacite', output: executerCalculerCapacite(ENTREE_PROD, { chatFaisa2: true }) };
  const bilan: any = { status: 'ok', source: 'bilan', data: { marge: 1 }, message: 'Bilan.' };
  na.equal(coherenceBilanCapacite(bilan, { sdp_m2: 1880 }, [cap]), bilan);
  const r2: any = coherenceBilanCapacite(bilan, { sdp_m2: 2800 }, [cap]);
  na.match(r2.data.coherence_capacite, /au-delà du plafond en niveaux pleins \(1 880 m², R\+1\) : elle suppose la lecture « R\+2 ».*NON confirmée par l’utilisateur/);
  na.match(r2.message, /Cite « coherence_capacite » telle quelle\./);
  const r3: any = coherenceBilanCapacite(bilan, { sdp_m2: 3000 }, [cap]);
  na.match(r3.data.coherence_capacite, /^INCOHÉRENT : surface de plancher du bilan \(3 000 m²\) au-delà de la capacité calculée \(1 880 m², R\+1 ; aucune lecture du gabarit ne la permet\)/);
  na.equal(coherenceBilanCapacite(bilan, { sdp_m2: 3000 }, []), bilan, 'sans capacité calculée dans le tour : rien');
  na.equal(coherenceBilanCapacite(bilan, { prix_achat: 1 }, [cap]), bilan, 'hors mode programme : rien');
});

Deno.test('CF2-1f — consigne : point de mesure, règle plus favorable interdite, deux scénarios, zone ABC, noms d’outils, mixité', () => {
  na.match(CONSIGNE_CHAT_FAISA_2, /« 7 m à l’égout ou à l’acrotère » n’est jamais « 7 m au faîtage »/);
  na.match(CONSIGNE_CHAT_FAISA_2, /tu ne retiens JAMAIS de toi-même une valeur d’un sous-secteur/);
  na.match(CONSIGNE_CHAT_FAISA_2, /jamais un R\+2 sur une surface de plancher calculée pour deux niveaux/);
  na.match(CONSIGNE_CHAT_FAISA_2, /ZONAGE ABC : la zone .* UNIQUEMENT depuis un outil/);
  na.match(CONSIGNE_CHAT_FAISA_2, /n’écris jamais le nom technique d’un outil/);
  na.doesNotMatch(CONSIGNE_CHAT_FAISA_2, /\b(?:get|calculer|comparer|synthese|studio|proposer)_[a-z_]+/, 'la consigne elle-même ne cite aucun nom d’outil');
});

/* ───────────── 2. Garde des chiffres : texte affiché ───────────── */

const RAPPORT = '# Rapport factuel\n\n## 1. Périmètre\n- **Commune** : Ascain\n- **Identifiant cadastral** : 64065000AI0001\n\n## 2. Identité\n- **Surface cadastrale** : 1 200 m²\n';
const ETUDE = { id: 'e1', name: 'get_etude_parcelle', status: 'success', output: { status: 'ok', data: { evidences: [] } } };
const AVANT = 'Je lance l’étude avec un coût de construction de 1 700 €/m² en hypothèse.';
const SYNTHESE = '## Ce qu’il faut retenir\nPrix de sortie 4 500 €/m² à confirmer.';
const FINAL = `${AVANT}\n\n${RAPPORT}\n\n${SYNTHESE}`;
const MODELE = `${AVANT}\n${SYNTHESE}`;

Deno.test('CF2-2a — texte affiché : avant le premier « ## » du rapport, la phrase du modèle est JETÉE par le chat (dossier de parcelle)', () => {
  na.equal(dossierParcelleAffiche([ETUDE]), true);
  na.equal(dossierParcelleAffiche([{ ...ETUDE, status: 'error' }]), false);
  na.equal(dossierParcelleAffiche([{ ...ETUDE, output: { status: 'ok', data: {} } }]), false);
  const aff = texteAfficheParLeChat(FINAL, [ETUDE]);
  na.ok(!aff.includes('1 700'));
  na.ok(aff.includes('## 1. Périmètre') && aff.includes('4 500 €/m²'));
  // Sans dossier (pas d'étude de parcelle) : tout est affiché.
  na.equal(texteAfficheParLeChat(FINAL, []), FINAL);
  // Titre trop près du début (< 100 caractères) : pas de coupe, comme le front.
  na.equal(texteAfficheParLeChat(`Bref.\n${SYNTHESE}`, [ETUDE]), `Bref.\n${SYNTHESE}`);
  // Fiche ```mimmoza-3d``` (masquée par le chat) et marqueurs de composants retirés.
  const t = 'Voici.\n```mimmoza-3d\n{"programme":"12 logements à 1 700 €/m²"}\n```\nFin <!-- bloc:B1 -->.';
  na.equal(texteAfficheParLeChat(t, []), 'Voici.\n\nFin .');
});

Deno.test('CF2-2b — garde : « 1 700 €/m² » invisible n’est plus signalé ; « 4 500 €/m² » visible l’est toujours ; éteint : comme avant', () => {
  const base = { texteModele: MODELE, sortiesOutils: [ETUDE], messages: [{ role: 'user', content: 'Fais-moi une faisabilité.' }], libelle: false };
  const avant = gardeChiffres(base);
  na.deepEqual(avant.sansSource, ['1 700 €/m²', '4 500 €/m²'], 'constat de production : le chiffre invisible était cité');
  const apres = gardeChiffres({ ...base, texteAffiche: texteAfficheParLeChat(FINAL, [ETUDE]) });
  na.deepEqual(apres.sansSource, ['4 500 €/m²']);
  na.match(apres.avis, /le chiffre « 4 500 €\/m² » n'a pas de source/);
  na.doesNotMatch(apres.avis, /1 700/);
  // Clé absente = garde d'avant à l'octet.
  na.equal(JSON.stringify(gardeChiffres({ ...base })), JSON.stringify(avant));
  // Tout visible : même résultat qu'avant.
  na.equal(JSON.stringify(gardeChiffres({ ...base, texteAffiche: FINAL })), JSON.stringify(avant));
});

/* ───────────── 3. Zonage ABC ───────────── */

Deno.test('CF2-3 — get_couts_construction : la zone du modèle n’est pas transmise ; la zone du barème est rendue avec sa provenance', () => {
  const e = { typologie: 'collectif_r2', zone_abc: 'B2', code_insee: '64065' };
  const s = coutsSansZoneDuModele(e);
  na.deepEqual(s.input, { typologie: 'collectif_r2', code_insee: '64065' });
  na.equal(s.zoneModele, 'B2');
  na.equal(e.zone_abc, 'B2', 'entrée du modèle non modifiée');
  na.equal(coutsSansZoneDuModele({ typologie: 'x' }).zoneModele, null);
  const r: any = avecZoneDuBareme({ status: 'ok', source: 'couts', data: { summary: 's', stats: { zone_abc: 'B1', zone_source: 'zonage_abc' } } }, 'B2');
  na.equal(r.data.zone_abc, 'B1');
  na.equal(r.data.zone_abc_texte, 'Zone ABC appliquée par le barème : B1 (zonage ABC officiel de la commune). La zone « B2 » proposée par l’assistant n’a pas été utilisée.');
  na.match(r.data.consigne_zone, /UNIQUEMENT depuis « zone_abc »/);
  const sansZone: any = avecZoneDuBareme({ status: 'ok', source: 'couts', data: { stats: { zone_abc: null } } }, null);
  na.match(sansZone.data.zone_abc_texte, /Aucune zone ABC appliquée/);
  const err = { status: 'error', source: 'couts', message: 'x' } as any;
  na.equal(avecZoneDuBareme(err, 'B2'), err);
});

/* ───────────── 4. Noms d'outils ───────────── */

const NOMS = new Set(['get_dvf_comparables', 'calculer_capacite', 'get_taxes_locales', 'synthese_urbanisme']);
const PROD = 'Le prix sera à affiner via des comparables DVF sur un rayon élargi (get_dvf_comparables sur 10–15 km).';

Deno.test('CF2-4a — noms d’outils remplacés par un libellé ; identifiants inconnus et mots partiels intacts', () => {
  na.equal(sansNomsOutils(PROD, NOMS), 'Le prix sera à affiner via des comparables DVF sur un rayon élargi (comparables DVF sur 10–15 km).');
  na.equal(sansNomsOutils('`calculer_capacite` puis synthese_urbanisme.', NOMS), '`calcul de capacité` puis synthèse d’urbanisme.');
  na.equal(sansNomsOutils('get_taxes_locales', NOMS), 'fiscalité locale');
  na.equal(libelleOutil('get_nouvel_outil_x'), 'nouvel outil x');
  const intact = 'COPILOT_FN_GPU, mon_get_dvf_comparables_2, R+2, 64065000AI0001.';
  na.equal(sansNomsOutils(intact, NOMS), intact);
});

Deno.test('CF2-4b — flux : quel que soit le découpage en jetons, le texte diffusé = le texte enregistré', () => {
  const txt = `${PROD} Puis calculer_capacite et get_taxes_locales.`;
  const attendu = sansNomsOutils(txt, NOMS);
  let graine = 7;
  const alea = () => { graine = (graine * 1103515245 + 12345) % 2147483648; return graine / 2147483648; };
  for (let essai = 0; essai < 200; essai++) {
    let diffuse = '';
    const f = filtreFluxNomsOutils((d) => { diffuse += d; }, NOMS);
    let i = 0;
    while (i < txt.length) { const n = 1 + Math.floor(alea() * 9); f.envoyer(txt.slice(i, i + n)); i += n; }
    f.vider();
    na.equal(diffuse, attendu);
  }
  // Un nom coupé en deux jetons n'est jamais diffusé à moitié.
  const morceaux: string[] = [];
  const f = filtreFluxNomsOutils((d) => morceaux.push(d), NOMS);
  f.envoyer('via (get_dvf'); f.envoyer('_comparables sur'); f.vider();
  na.ok(morceaux.every((m) => !m.includes('get_')));
});

/* ───────────── 5. Mixité ───────────── */

const MIXITE_UC2 = extraireRegles({ pages: pagesAscainUC(), zone: 'UC', document: { libelle: 'PLU Ascain', url: null }, lectureMixite: true }).mixite!;
const BILAN: any = { sdp_m2: 1880, prix_vente_m2_eur: 4500, foncier_eur: 100000, nombre_logements: 12, part_lls_pct: 60 };
const calculer = (i: any) => ({ status: 'ok', source: 'bilan', data: { programme: { logements: i.nombre_logements, logements_lls: i.logements_lls ?? 0 }, recu: i } }) as any;

Deno.test('CF2-5a — question unique et cliquable « Oui, 60 % (art. UC 2) / Autre taux » ; la réponse cliquée est reconnue comme écrite', () => {
  const q = questionMixite(60, null, 'art. UC 2');
  na.equal(q.question, 'Confirmez-vous la part de logements sociaux à retenir : 60 % (art. UC 2) ?');
  const json = JSON.parse(q.bloc.replace(/^```mimmoza-choix\n/, '').replace(/\n```$/, ''));
  na.deepEqual(json.questions[0].options, ['Oui, 60 % (art. UC 2)', 'Autre taux']);
  na.equal(json.libre, true);
  na.deepEqual(nombresDeclares([`${json.questions[0].libelle} : ${json.questions[0].options[0]}`], 'pct'), [60]);
  na.deepEqual(questionMixite(null, 3, null).question, 'Confirmez-vous la part de logements sociaux à retenir : 3 logement(s) social(aux) ?');
  // Référence lue dans la synthèse du tour (même « à vérifier »), seulement pour la même part.
  const aVerifier = syn({ ...ASCAIN.synthese, mixite: { ...MIXITE_UC2, statut: 'a_verifier' } });
  na.match(referenceMixiteDuTour([aVerifier], 60) ?? '', /^(art\.|Article) .*UC 2/i);
  na.equal(referenceMixiteDuTour([aVerifier], 40), null);
  na.equal(referenceMixiteDuTour([SYN], 60), null);
});

Deno.test('CF2-5b — bilanAvecMixite : garde MIXITE-LLS-1 conservée (aucun bilan), question courte + bloc ; confirmée dans la conversation → plus redemandée ; éteint → question d’avant', async () => {
  const s = { sorties: [SYN], textes_utilisateur: ['Fais-moi une faisabilité sur l’assiette AI0001+AI0002 à Ascain, 12 logements R+2, prix du foncier 100 000 €'] };
  let appels = 0;
  const calc = (i: any) => { appels++; return calculer(i); };
  const avant: any = await bilanAvecMixite(BILAN, s, calc);
  na.equal(avant.status, 'partial'); na.equal(appels, 0);
  na.match(avant.data.question_unique, /ni lue au règlement .* ni écrite par vous : quelle part .* et quel prix de vente HT/);
  na.equal('bloc_choix' in avant.data, false);
  na.equal(JSON.stringify(await bilanAvecMixite(BILAN, s, calc, {})), JSON.stringify(avant), 'option absente = comportement d’avant à l’octet');
  const apres: any = await bilanAvecMixite(BILAN, s, calc, { chatFaisa2: true });
  na.equal(apres.status, 'partial'); na.equal(appels, 0, 'garde conservée : aucun bilan sur une part non confirmée');
  na.equal(apres.data.question_unique, 'Confirmez-vous la part de logements sociaux à retenir : 60 % ?');
  na.match(apres.data.bloc_choix, /"options":\["Oui, 60 %","Autre taux"\]/);
  na.match(apres.message, /pose UNIQUEMENT question_unique.*n’écris aucun bloc de choix/);
  na.doesNotMatch(apres.data.mixite_sociale.texte, /confirmée/);
  // Réponse cliquée au tour suivant (dans la conversation) : la part est écrite par l'utilisateur, le bilan se calcule.
  const s2 = { ...s, textes_utilisateur: [...s.textes_utilisateur, 'Mixité sociale : Oui, 60 %'] };
  const ok: any = await bilanAvecMixite(BILAN, s2, calc, { chatFaisa2: true });
  na.equal(ok.status, 'ok'); na.equal(appels, 1);
  na.match(ok.data.mixite_sociale.texte, /déclarée par l’utilisateur, non vérifiée/);
});

/* ───────────── Câblage d'index.ts (lecture du source) ───────────── */

const INDEX = readFileSync(new URL('../index.ts', import.meta.url), 'utf8');

Deno.test('CF2-6 — câblage : tout derrière COPILOT_CHAT_FAISA_2 ; éteint, chaque point retombe sur le chemin d’avant', () => {
  na.deepEqual(optionsCapaciteEnv(() => undefined), {});
  na.deepEqual(optionsCapaciteEnv((k) => (k === 'COPILOT_CHAT_FAISA_2' ? 'actif' : undefined)), { chatFaisa2: true });
  na.deepEqual(optionsCapaciteEnv(() => 'oui'), {});
  na.ok(INDEX.includes("const chatFaisa2 = chatFaisa2Actif((k) => Deno.env.get(k));"));
  na.ok(INDEX.includes("const systemTour = chatFaisa2 ? `${systemTour1}\\n\\n${CONSIGNE_CHAT_FAISA_2}` : systemTour1;"));
  na.equal(INDEX.split("...(chatFaisa2 ? { nomsMasques: nomsOutils } : {}),").length - 1, 2, 'tour principal et tour de clôture');
  na.match(INDEX, /const fluxMasque = nomsMasques \? filtreFluxPhrases\(params\.onToken, nomsMasques\) : null;/);
  na.match(INDEX, /textBlocks\.push\(nomsMasques \? texteSansPlomberie\(\(pb\.text \?\? ''\) \+ cited, nomsMasques\) : \(pb\.text \?\? ''\) \+ cited\);/);
  na.match(INDEX, /sourcesCalcul: sortiesDeCalcul\(toolCallsLog\)/);
  na.match(INDEX, /const output0 = arretSdp \? arretSdp as ToolResult : mixiteLls && tu\.name === 'calculer_bilan_financier'/);
  na.match(INDEX, /\.\.\.\(chatFaisa2 \? \{ chat_faisa_2: true \} : \{\}\),/);
  na.match(INDEX, /\.\.\.\(chatFaisa2 \? \{ texteAffiche: texteAfficheParLeChat\(finalText, toolCallsLog\), sourcesCalcul: sortiesDeCalcul\(toolCallsLog\) \} : \{\}\)/);
  na.match(INDEX, /chatFaisa2 && tu\.name === OUTIL_CALCULER_CAPACITE \? \(hauteurCapacite = hauteurLueAppliquee\(tu\.input, sortiesDuTour\)\)\.input/);
  na.match(INDEX, /const output = !chatFaisa2 \? output0/);
  na.match(INDEX, /const sansZone = chatFaisa2Actif\(\) \? coutsSansZoneDuModele\(input\) : null;/);
  na.match(INDEX, /if \(blocChoixMixite && !blocChoixExtension && !finalText\.includes\(blocChoixMixite\)\)/);
});

/* ───────────── 6. Narration interne (constat du 15/12, réponse « variantes ») ───────────── */

const NOMS6 = new Set(['get_parcel_summary', 'synthese_urbanisme', 'comparer_trois_programmes', 'get_dvf_comparables']);
const NARRATION = 'Je dois passer par get_parcel_summary pour que le moteur accepte la surface. Je lance les deux en parallèle. Les surfaces ne remontent pas via le summary (champ null). Je passe directement par synthese_urbanisme pour la surface.\n\n## Trois programmes\nVoici trois programmes sur l’assiette de 2 349 m². Je vous recommande le programme B.\n';

Deno.test('CF2-7a — narration interne retirée (constat de production) ; réponse utile, première personne ordinaire, tableaux et code intacts', () => {
  const t = texteSansPlomberie(NARRATION, NOMS6);
  na.equal(t, '\n\n## Trois programmes\nVoici trois programmes sur l’assiette de 2 349 m². Je vous recommande le programme B.\n');
  for (const ok of ['Je lance l’étude avec un coût de 1 700 €/m².', 'Je vous recommande le programme B.', 'Nous retenons 12 logements.', '| Je passe par | null |']) na.equal(estNarrationInterne(ok, NOMS6), false, ok);
  na.equal(texteSansPlomberie('Prix à affiner (get_dvf_comparables sur 10–15 km).', NOMS6), 'Prix à affiner (comparables DVF sur 10–15 km).');
  const code = '```mimmoza-choix\n{"v":1,"questions":[{"id":"x","libelle":"X","options":["A","B"],"defaut":null}]}\n```\nJe lance synthese_urbanisme en parallèle.';
  na.equal(texteSansPlomberie(code, NOMS6), '```mimmoza-choix\n{"v":1,"questions":[{"id":"x","libelle":"X","options":["A","B"],"defaut":null}]}\n```\n');
});

Deno.test('CF2-7b — flux par phrases : quel que soit le découpage, diffusé = enregistré ; aucune phrase de plomberie diffusée à moitié', () => {
  const txt = `${NARRATION}Puis comparer_trois_programmes. Je relance get_dvf_comparables en parallèle.\nFin.`;
  const attendu = texteSansPlomberie(txt, NOMS6);
  let graine = 11;
  const alea = () => { graine = (graine * 1103515245 + 12345) % 2147483648; return graine / 2147483648; };
  for (let essai = 0; essai < 200; essai++) {
    let diffuse = '';
    const f = filtreFluxPhrases((d) => { diffuse += d; }, NOMS6);
    let i = 0;
    while (i < txt.length) { const n = 1 + Math.floor(alea() * 12); f.envoyer(txt.slice(i, i + n)); i += n; }
    f.vider();
    na.equal(diffuse, attendu);
    na.ok(!diffuse.includes('moteur accepte') && !diffuse.includes('summary') && !diffuse.includes('_'));
  }
  na.equal(typeof filtreFluxNomsOutils, 'function', 'filtre mot à mot gardé (exporté) pour les tests CF2-4');
});

/* ───────────── 7. Assiette de la conversation (variantes) ───────────── */

const AI1 = '64065000AI0001', AI2 = '64065000AI0002';
const synAI = (idu: string, surface: number, mixite?: any): SortieDuTour => syn({ ...ASCAIN.synthese, parcelle: { ...ASCAIN.synthese.parcelle, idu, surface_m2: surface }, ...(mixite ? { mixite } : {}) });

Deno.test('CF2-8a — assiette désignée dans la conversation ; un message plus récent sur d’autres parcelles sans « assiette » l’annule', () => {
  na.deepEqual(assietteDesTextes(['Fais-moi une faisabilité sur l’assiette AI0001+AI0002 à Ascain', 'Propose-moi des variantes de programme sur cette assiette']), ['AI0001', 'AI0002']);
  na.deepEqual(assietteDesTextes([`Unité foncière ${AI1} et ${AI2}`]), ['AI0001', 'AI0002']);
  na.equal(assietteDesTextes(['assiette AI0001+AI0002', 'Et la parcelle AP 350 ?']), null);
  na.equal(assietteDesTextes(['Compare AI0001 et AI0002']), null);
  na.equal(assietteDesTextes(['Bonjour']), null);
});

Deno.test('CF2-8b — surface de l’assiette = somme des contenances LUES (66 + 2 283 = 2 349 m²) ; une contenance manquante → null', () => {
  const s = surfaceAssiette(['AI0001', 'AI0002'], [synAI(AI2, 2283), synAI(AI1, 66)]);
  na.deepEqual(s, { surface: 2349, source: 'assiette de la conversation : AI0001 66 m² + AI0002 2 283 m² (contenances lues)' });
  na.equal(surfaceAssiette(['AI0001', 'AI0002'], [synAI(AI2, 2283)]), null);
});

Deno.test('CF2-8c — comparer_trois_programmes : éteint, 2 283 m² (AI0002 seule, constat) ; allumé, 2 349 m² de l’assiette', () => {
  const textes = ['Fais-moi une faisabilité sur l’assiette AI0001+AI0002 à Ascain, 12 logements R+2, prix du foncier 100 000 €', 'Propose-moi des variantes de programme sur cette assiette'];
  const entree: any = { surface_terrain_m2: 2283, foncier_eur: { valeur: 100000, source: 'utilisateur' } };
  const sorties = [synAI(AI1, 66), synAI(AI2, 2283)];
  const avant = calculerVariantesSourcees(entree, { sorties, textes_utilisateur: textes }) as any;
  const apres = calculerVariantesSourcees(entree, { sorties, textes_utilisateur: textes, chat_faisa_2: true }) as any;
  const surf = (r: any) => r.provenance.valeurs.find((v: any) => v.champ === 'surface_terrain_m2');
  na.match(surf(avant).valeur, /^2 283 m²$/);
  na.match(surf(apres).valeur, /^2 349 m²$/);
  na.match(surf(apres).reference, /AI0001 66 m² \+ AI0002 2 283 m²/);
  na.ok(apres.provenance.ecartees.some((e: any) => e.champ === 'surface_terrain_m2'), 'la surface AI0002 seule passée par le modèle est écartée, dit');
});

Deno.test('CF2-8d — sources de la conversation : parcelles de l’assiette reprises (plus « autre parcelle ») ; éteint inchangé', () => {
  const maintenant = '2026-12-15T12:00:00Z';
  const c = { maintenant, lignes: [
    { name: 'synthese_urbanisme', input: { idu: AI2 }, output: synAI(AI2, 2283).output, cree_le: '2026-12-15T11:00:00Z' },
    { name: 'get_parcel_summary', input: { idu: AI1 }, output: { status: 'ok', data: { parcelle: { idu: AI1, surface_m2: 66 } } }, cree_le: '2026-12-15T11:05:00Z' },
  ] };
  const textes = ['assiette AI0001+AI0002', 'Propose-moi des variantes de programme sur cette assiette'];
  const avant = trierSourcesConversation(c as any, [], textes);
  na.equal(avant.retenues.length, 1, 'constat : la synthèse d’AI0002 n’est pas reprise (autre parcelle que AI0001, en vigueur)');
  const apres = trierSourcesConversation(c as any, [], textes, { assiette: ['AI0001', 'AI0002'] });
  na.equal(apres.retenues.length, 2);
  na.equal(JSON.stringify(trierSourcesConversation(c as any, [], textes, {})), JSON.stringify(avant));
});

/* ───────────── 8. Mixité : règle lue gardée quand une synthèse plus récente ne la chiffre pas ───────────── */

Deno.test('CF2-9 — mixité LUE (UC 2, 60 %) d’une synthèse antérieure de la même zone préférée à une synthèse « à vérifier » ; autre zone : non', () => {
  const lue = synAI(AI2, 2283, MIXITE_UC2);
  const nonChiffree = synAI(AI2, 2283, { ...MIXITE_UC2, statut: 'a_verifier', part_pct: null });
  const d = (nonChiffree.output as any).data;
  na.equal(syntheseMixiteLue([lue, nonChiffree], d), (lue.output as any).data);
  const autreZone = syn({ ...(lue.output as any).data, zone: { code: 'UA' } });
  na.equal(syntheseMixiteLue([autreZone, nonChiffree], d), d);
  const textes = ['assiette AI0001+AI0002, 12 logements', 'Propose-moi des variantes'];
  const entree: any = { surface_terrain_m2: 2283, mixite_sociale: { part_lls_pct: 60 } };
  const avant = calculerVariantesSourcees(entree, { sorties: [lue, nonChiffree], textes_utilisateur: textes, mixite_lls: true }) as any;
  const apres = calculerVariantesSourcees(entree, { sorties: [lue, nonChiffree], textes_utilisateur: textes, mixite_lls: true, chat_faisa_2: true }) as any;
  const lueDans = (r: any) => (r.contraintes_non_verifiees as string[]).some((t) => /Mixité sociale LUE au règlement .*60 %/.test(t));
  na.equal(lueDans(avant), false, 'constat : la dernière synthèse (non chiffrée) l’emportait');
  na.equal(lueDans(apres), true);
});

Deno.test('CF2-9b — bilan : synthèse du tour non chiffrée, synthèse précédente (même zone, parcelle de l’assiette) chiffrée → part LUE appliquée', async () => {
  const lue = (synAI(AI2, 2283, MIXITE_UC2).output as any).data;
  const nonChiffree = synAI(AI1, 66, { ...MIXITE_UC2, statut: 'a_verifier', part_pct: null });
  const s = { sorties: [nonChiffree], textes_utilisateur: ['assiette AI0001+AI0002', 'calcule le bilan'] };
  const avant: any = await bilanAvecMixite(BILAN, s, calculer, { precedente: async () => lue, parcelles: [AI1, AI2] });
  na.equal(avant.status, 'partial', 'constat : part non reprise, question');
  const apres: any = await bilanAvecMixite(BILAN, s, calculer, { precedente: async () => lue, parcelles: [AI1, AI2], chatFaisa2: true });
  na.equal(apres.status, 'ok');
  na.equal(apres.data.programme.logements_lls, 8);
  na.match(apres.data.mixite_sociale.texte, /lue au règlement lors de la synthèse précédente/);
});

/* ───────────── 9. SDP du bilan ≠ plafond théorique ───────────── */

Deno.test('CF2-10 — bilan sur le plafond 1 880 m² non écrit par l’utilisateur → question « 700 m² (programme) / 1 880 m² (plafond) », aucun bilan', () => {
  const cap: SortieDuTour = { name: 'calculer_capacite', output: executerCalculerCapacite(ENTREE_PROD) };
  na.deepEqual(plafondsSdp([cap], null), [1880]);
  na.deepEqual(plafondsSdp([], '### calculer_capacite {}\n{"surface_plancher_brute_max_m2":1880,"x":1}'), [1880]);
  na.deepEqual(sdpDesTextes(['Hypothèse : 700 m² SDP, soit ~595 m² SHAB.', 'SDP de 1 880 m²']), [700, 1880]);
  const conv = ['60 % confirmé, calcule le prix d’équilibre LLS, marge 10 %', 'Programme retenu : 700 m² de SDP, 12 logements.'];
  const r: any = sdpBilanAConfirmer({ sdp_m2: 1880 }, [cap], null, [conv[0]], conv);
  na.equal(r.status, 'partial');
  na.match(r.data.question_unique, /1 880 m² est le plafond théorique de la capacité \(reculs non appliqués\), pas un programme ; la conversation parle de 700 m²/);
  na.match(r.data.bloc_choix, /"options":\["700 m² de SDP \(programme\)","1 880 m² \(plafond théorique\)"\]/);
  na.equal(sdpBilanAConfirmer({ sdp_m2: 700 }, [cap], null, [conv[0]], conv), null);
  na.equal(sdpBilanAConfirmer({ sdp_m2: 1880 }, [cap], null, ['Surface de plancher du bilan : 1 880 m² (plafond théorique)'], conv), null, 'plafond choisi par l’utilisateur');
  na.equal(sdpBilanAConfirmer({ sdp_m2: 1880 }, [], null, [], conv), null, 'aucun plafond connu');
});

/* ───────────── 10. Garde : résultats des outils de calcul = source ───────────── */

Deno.test('CF2-11 — « 4 021 €/m² » du moteur de bilan n’est plus signalé ; « 2 000–2 500 €/m² » du modèle l’est toujours', () => {
  const bilan = { id: 'b', name: 'calculer_bilan_financier', status: 'success', output: { status: 'ok', data: { prix_equilibre_lls_eur_m2_shab: 4021.4, logements_lls: 8 } } };
  na.equal(sortiesDeCalcul([bilan, { ...bilan, name: 'get_etude_marche' }, { ...bilan, status: 'error' }]).length, 1);
  const texteModele = 'Prix d’équilibre des logements sociaux : 4 021 €/m². Le marché local se situe vers 2 000–2 500 €/m².';
  const base = { texteModele, sortiesOutils: [], messages: [{ role: 'user', content: 'calcule' }], libelle: true };
  const sansCalc = gardeChiffres(base);
  na.ok(sansCalc.sansSource.some((x) => x.startsWith('4 021')));
  const avec = gardeChiffres({ ...base, sourcesCalcul: sortiesDeCalcul([bilan]) });
  na.ok(!avec.sansSource.some((x) => x.startsWith('4 021')));
  na.ok(avec.sansSource.some((x) => x.startsWith('2 000–2 500')));
});

Deno.test('CF2-12 — devis : « 0,70 € à 12,60 € HT » (7 à 126 jetons × 0,10 €) n’est plus signalé ; un autre montant l’est', () => {
  const devis = { id: 'd', name: 'proposer_mission', status: 'success', output: { status: 'ok', data: { devis: { jetons_min: 7, jetons_max: 126 } } } };
  const texteModele = 'Cette mission coûtera entre 0,70 € à 12,60 € HT. Un architecte facturerait 3 000 €.';
  const base = { texteModele, sortiesOutils: [], messages: [{ role: 'user', content: 'conception' }], libelle: true };
  na.ok(gardeChiffres(base).sansSource.some((x) => x.includes('0,70 € à 12,60 € HT')), 'constat de production');
  const g = gardeChiffres({ ...base, sourcesCalcul: sortiesDeCalcul([devis]) });
  na.ok(!g.sansSource.some((x) => x.includes('0,70 € à 12,60 € HT')));
  na.ok(g.sansSource.some((x) => x.startsWith('3 000')));
});
