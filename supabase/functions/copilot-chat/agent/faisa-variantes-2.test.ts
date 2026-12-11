// supabase/functions/copilot-chat/agent/faisa-variantes-2.test.ts
// FAISA-VARIANTES-2 (11/12/2026) — sources vérifiées CONSERVÉES pour la conversation (24 h, même parcelle) et valeurs
// déclarées RATTACHÉES à un champ explicite, pour comparer_trois_programmes. Rejeux SANS MODÈLE, sans réseau, sans base :
// les lignes de copilot_tool_calls sont écrites à la main à partir des fixtures de FAISA-VARIANTES-1 (Ascain
// 64065000AP0350, règlement lu ; Castelnau-le-Lez 34057000CM0412, zonage seul).
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- lecture libre des sorties dans les assertions */
// deno-lint-ignore-file no-explicit-any
import * as na from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  calculerVariantesSourcees, CHAMP_SOURCES_TOUR, executerComparerProgrammesSources, EXPLICATION_SANS_CHAMP, MENTION_DECLAREE, memeValeur,
  faisaVariantes2Actif, INTERRUPTEUR_FAISA_VARIANTES_2, OFFRE_VARIANTES_PAR_DEFAUT, offreVariantes, OUTILS_DE_LECTURE, resoudreEntrees, type SortieDuTour,
} from './variantes-sources.ts';
import {
  LIGNES_CONVERSATION_MAX, lireSourcesConversation, OUTILS_SOURCES_CONVERSATION, trierSourcesConversation, valeursParLibelle, valeursRattachees,
  type LigneConservee,
} from './variantes-conversation.ts';
import { CHAMP_REGLES_DECLAREES } from './mission-carte-saisie.ts';
import { outilsVariantesProgramme } from './variantes-programme.ts';
import { encoderAction } from '../../_shared/conversation/blocs.ts';

const F = new URL('./__fixtures__/faisa-variantes-1/', import.meta.url);
const lire = (n: string) => JSON.parse(readFileSync(new URL(n, F), 'utf8'));
const ASCAIN = lire('urbanisme-64065000AP0350.json');
const CASTELNAU = lire('urbanisme-34057000CM0412.json');
const sortieSynthese = (f: any) => ({ status: 'ok', source: 'synthese_urbanisme', data: f.synthese });
const synthese = (f: any): SortieDuTour => ({ name: 'synthese_urbanisme', output: sortieSynthese(f) });
const DEMANDE = 'Je souhaite construire une résidence de logements sur cette parcelle. Propose trois programmes et sélectionne le meilleur compromis entre rentabilité et qualité architecturale.';
const MAINTENANT = '2026-12-11T15:00:00.000Z';
const ilYa = (min: number) => new Date(new Date(MAINTENANT).getTime() - min * 60_000).toISOString();
/** Ligne de copilot_tool_calls telle qu'écrite par saveAssistantMessage au tour précédent. */
const ligne = (name: string, output: unknown, minutes: number, input: unknown = {}): LigneConservee => ({ name, input, output, cree_le: ilYa(minutes) });
const INVENTEE: any = {
  surface_terrain_m2: 2000,
  hauteur_max_m: { valeur: 12, mesure: 'egout', article: 'UC 10', page: 28 }, niveaux_max: { valeur: 3, article: 'UC 10', page: 28 },
  emprise_sol_max_pct: { valeur: 60, article: 'UC 9', page: 28 }, enveloppe_sdp_brute_m2: { valeur: 2400, source: 'synthese_urbanisme' },
};
const BANNIS = /\bconforme|purg[ée]|norme bancaire/i;
const surfaces = (r: any) => r.variantes.map((v: any) => v.surfaces?.sdp_m2 ?? null);
/** FAISA-VARIANTES-3 : l'apport de FAISA-VARIANTES-2 est derrière COPILOT_FAISA_VARIANTES_2 ; le serveur pose ce champ, interrupteur allumé. */
const F2 = { faisa_variantes_2: true } as const;

Deno.test('FAISA-2 — Ascain AP0350 sur DEUX tours : la synthèse du tour 1 sert de source au tour 2 (datée, même parcelle) ; mêmes variantes qu’au tour 1', () => {
  const tour1: any = calculerVariantesSourcees(INVENTEE, { ...F2, sorties: [synthese(ASCAIN)], textes_utilisateur: [DEMANDE] });
  const textes2 = [DEMANDE, 'Et si je vends à 5 500 €/m² ?'];
  // FAISA-VARIANTES-1 : au tour 2, sans rappel de synthese_urbanisme, rien n'était chiffrable (« Surface du terrain non lue »).
  const sansConversation: any = calculerVariantesSourcees(INVENTEE, { ...F2, sorties: [], textes_utilisateur: textes2 });
  na.match(sansConversation.erreur, /Surface du terrain non lue/);
  const conversation = { maintenant: MAINTENANT, lignes: [ligne('synthese_urbanisme', sortieSynthese(ASCAIN), 12, { parcel_id: '64065000AP0350' })] };
  const tour2: any = calculerVariantesSourcees({ ...INVENTEE, prix_vente_neuf_eur_m2: { valeur: 5500 } }, { ...F2, sorties: [], textes_utilisateur: textes2, conversation });
  na.deepEqual(surfaces(tour2), [714, 952, 1190], 'mêmes SDP qu’au tour 1 (plafond M06 1 190 m²)');
  na.deepEqual(surfaces(tour2), surfaces(tour1));
  for (const v of tour2.variantes) {
    const h = v.regles_variante.find((x: any) => x.regle === 'Hauteur maximale');
    na.equal(h.valeur, '7 m');
    na.match(h.reference, /Article UC 10, p\. 28/);
    na.match(h.reference, /synthèse d’urbanisme du 11\/12\/2026 à 15 h 48 \(tour précédent, parcelle 64065000AP0350\)/, 'date (heure de Paris) et parcelle de la source');
  }
  na.ok(tour2.provenance.ecartees.some((e: any) => e.champ === 'hauteur_max_m'), '12 m inventé : toujours écarté');
  na.equal(tour2.provenance.sources_conversation.parcelle_courante, '64065000AP0350');
  na.match(tour2.provenance_markdown, /Sources des tours précédents \(moins de 24 h, même parcelle : 64065000AP0350\)/);
  na.match(tour2.provenance_markdown, /synthese_urbanisme du 11\/12\/2026 à 15 h 48 : reprise/);
  na.ok(tour2.valeurs_declarees_non_verifiees === undefined);
  na.ok(tour2.variantes[0].valeurs_declarees_non_verifiees.some((x: string) => /Prix de vente du neuf : 5 500 €\/m²/.test(x) && x.includes(MENTION_DECLAREE)));
  na.ok(!BANNIS.test(JSON.stringify(tour2)));
});

Deno.test('FAISA-2 — jamais une valeur réécrite par le modèle : seules les sorties d’outils de LECTURE du serveur sont relues (ni calcul, ni entrée du modèle)', () => {
  const conversation = { maintenant: MAINTENANT, lignes: [
    // Un tour précédent où le modèle avait passé 12 m / 60 % à un calcul : la sortie recopie l'entrée → jamais relue.
    ligne('calculer_capacite', { status: 'ok', data: { regles_citees: [{ regle: 'Hauteur', valeur: '12 m', source: 'art. UC 10' }], parcelle: { idu: '64065000AP0350' }, surface_terrain_m2: 2000 } }, 30),
    ligne('comparer_trois_programmes', { status: 'ok', data: { a_citer: { hauteur: '12 m, Article UC 10' } } }, 20, { surface_terrain_m2: 2000, hauteur_max_m: { valeur: 12, article: 'UC 10' } }),
  ] };
  const r: any = calculerVariantesSourcees(INVENTEE, { ...F2, sorties: [], textes_utilisateur: [DEMANDE], conversation });
  na.match(r.erreur, /Surface du terrain non lue/, 'aucune source : refus, jamais 2 000 m² ni 12 m');
  const c = trierSourcesConversation(conversation, [], [DEMANDE]);
  na.deepEqual(c.retenues, []);
  na.deepEqual([...OUTILS_SOURCES_CONVERSATION].filter((x) => x !== 'mission_carte').sort(), [...OUTILS_DE_LECTURE].sort(), 'mêmes outils de lecture que FAISA-VARIANTES-1, plus la mission');
});

Deno.test('FAISA-2 — changement de parcelle : les sources d’Ascain ne servent pas pour Castelnau (lecture au tour, identifiant écrit, ou adresse non confirmée)', () => {
  const conversation = { maintenant: MAINTENANT, lignes: [ligne('synthese_urbanisme', sortieSynthese(ASCAIN), 30)] };
  // a) lecture de Castelnau AU TOUR : Ascain n'est pas reprise, variantes de Castelnau (non chiffrables, raison lue).
  const a: any = calculerVariantesSourcees(INVENTEE, { ...F2, sorties: [synthese(CASTELNAU)], textes_utilisateur: [DEMANDE, 'Et sur Castelnau-le-Lez ?'], conversation });
  for (const v of a.variantes) na.equal(v.statut_chiffrage, 'non_chiffrable');
  na.ok(a.provenance.sources_conversation.non_reprises.some((x: any) => /autre parcelle \(64065000AP0350, parcelle courante 34057000CM0412\)/.test(x.raison)));
  na.equal(a.provenance.sources_conversation.reprises.length, 0);
  // b) identifiant écrit par l'utilisateur, aucune lecture au tour : rien n'est repris, refus motivé.
  const b = executerComparerProgrammesSources({ ...INVENTEE, [CHAMP_SOURCES_TOUR]: { ...F2, sorties: [], textes_utilisateur: [DEMANDE, 'Fais pareil sur la parcelle 34057000CM0412'], conversation } });
  na.equal(b.status, 'error');
  na.match(String(b.message), /Surface du terrain non lue.*autre parcelle \(64065000AP0350, parcelle courante 34057000CM0412\)/);
  // c) « parcelle AP 350 » (référence courte) : même parcelle → reprise ; « parcelle AB 12 » : autre → non reprise.
  na.equal(trierSourcesConversation(conversation, [], ['Reprends la parcelle AP 350']).retenues.length, 1);
  na.equal(trierSourcesConversation(conversation, [], ['Et la parcelle AB 12 ?']).retenues.length, 0);
  // d) une adresse écrite sans lecture au tour : parcelle non confirmée → rien n'est repris.
  const d = trierSourcesConversation(conversation, [], ['Et au 12 rue des Lilas à Montpellier ?']);
  na.equal(d.retenues.length, 0);
  na.match(d.non_reprises[0].raison, /parcelle non confirmée/);
});

Deno.test('FAISA-2 — données périmées : une synthèse de plus de 24 h n’est pas reprise, et le refus le dit', () => {
  const conversation = { maintenant: MAINTENANT, lignes: [ligne('synthese_urbanisme', sortieSynthese(ASCAIN), 25 * 60)] };
  const r = executerComparerProgrammesSources({ ...INVENTEE, [CHAMP_SOURCES_TOUR]: { ...F2, sorties: [], textes_utilisateur: [DEMANDE], conversation } });
  na.equal(r.status, 'error');
  na.match(String(r.message), /Surface du terrain non lue.*données périmées \(plus de 24 h\)/);
  // Limite exacte : 23 h 59 reprise, 24 h 01 non reprise ; une date future (horloge) non reprise.
  na.equal(trierSourcesConversation({ maintenant: MAINTENANT, lignes: [ligne('synthese_urbanisme', sortieSynthese(ASCAIN), 24 * 60 - 1)] }, [], [DEMANDE]).retenues.length, 1);
  na.equal(trierSourcesConversation({ maintenant: MAINTENANT, lignes: [ligne('synthese_urbanisme', sortieSynthese(ASCAIN), 24 * 60 + 1)] }, [], [DEMANDE]).retenues.length, 0);
  na.equal(trierSourcesConversation({ maintenant: MAINTENANT, lignes: [ligne('synthese_urbanisme', sortieSynthese(ASCAIN), -60)] }, [], [DEMANDE]).retenues.length, 0);
  // Sortie en erreur : jamais reprise.
  na.equal(trierSourcesConversation({ maintenant: MAINTENANT, lignes: [ligne('synthese_urbanisme', { status: 'error', data: ASCAIN.synthese }, 5)] }, [], [DEMANDE]).retenues.length, 0);
  // Mêmes données dans le TOUR : la synthèse du tour passe avant une synthèse reprise.
  const tour: any = calculerVariantesSourcees(INVENTEE, { ...F2, sorties: [synthese(ASCAIN)], textes_utilisateur: [DEMANDE], conversation });
  na.deepEqual(surfaces(tour), [714, 952, 1190]);
});

Deno.test('FAISA-2 — valeur déclarée SANS champ : refusée et expliquée (« 40 % de LLS » n’est pas une emprise) ; avec son libellé, retenue', () => {
  const s = (texte: string) => ({ ...F2, sorties: [synthese(CASTELNAU)], textes_utilisateur: [DEMANDE, texte] });
  // Le modèle passe 40 % comme emprise ; l'utilisateur a écrit « 40 % de LLS » : rattaché à la mixité, PAS à l'emprise.
  const r: any = calculerVariantesSourcees({ hauteur_max_m: { valeur: 9 }, emprise_sol_max_pct: { valeur: 40 } }, s('Hauteur 9 m, et 40 % de LLS.'));
  for (const v of r.variantes) na.equal(v.statut_chiffrage, 'non_chiffrable');
  const e = r.provenance.ecartees.find((x: any) => x.champ === 'emprise_sol_max_pct');
  na.ok(e, 'emprise écartée');
  na.ok(e.raison.includes(EXPLICATION_SANS_CHAMP), e.raison);
  na.match(r.provenance_markdown, /rattachée à aucun champ explicite/);
  na.ok(r.provenance.valeurs.some((x: any) => x.champ === 'hauteur_max_m' && x.origine === 'declaree_utilisateur' && /« Hauteur 9 m/.test(x.reference)), 'hauteur rattachée par son libellé');
  // Nombre nu sans libellé : refusé, expliqué.
  const nu: any = calculerVariantesSourcees({ hauteur_max_m: { valeur: 9 }, emprise_sol_max_pct: { valeur: 40 } }, s('Mettons 9 m et 40 %.'));
  na.ok(nu.provenance.ecartees.filter((x: any) => x.raison.includes(EXPLICATION_SANS_CHAMP)).length === 2, JSON.stringify(nu.provenance.ecartees));
  // Avec les libellés : retenues, marquées « déclarée par l’utilisateur, non vérifiée ».
  const ok: any = calculerVariantesSourcees({ hauteur_max_m: { valeur: 9 }, emprise_sol_max_pct: { valeur: 40 } }, s('Hauteur 9 m, emprise au sol 40 %, et 25 % de LLS.'));
  for (const v of ok.variantes) na.notEqual(v.statut_chiffrage, 'non_chiffrable');
  na.ok(ok.provenance.valeurs.some((x: any) => x.champ === 'emprise_sol_max_pct' && x.origine === 'declaree_utilisateur'));
  // Lecture des libellés : le plus proche, dans la même proposition, sans autre nombre entre les deux.
  const champs = (t: string) => valeursParLibelle(t).map((x) => `${x.champ}=${x.valeur}`).sort();
  na.deepEqual(champs('40 % d’emprise et 30 % de pleine terre'), ['emprise_sol_max_pct=40', 'pleine_terre_min_pct=30']);
  na.deepEqual(champs('emprise au sol : 40 %, pleine terre 30 %'), ['emprise_sol_max_pct=40', 'pleine_terre_min_pct=30']);
  na.deepEqual(champs('emprise 40 % et 30 %'), ['emprise_sol_max_pct=40'], '30 % suit un autre nombre : aucun champ');
  na.deepEqual(champs('40 % de LLS'), ['mixite_sociale=40']);
  na.deepEqual(champs('Je vise 5 500 €/m² en vente, le terrain est proposé à 400 000 €.'), ['foncier_eur=400000', 'prix_vente_neuf_eur_m2=5500']);
  na.deepEqual(champs('coût de construction 1 800 € HT/m²'), ['cout_travaux_eur_m2_sdp=1800']);
  na.deepEqual(champs('2 places par logement, 1 place par logement social'), ['stationnement.places_par_logement_social=1', 'stationnement=2']);
  na.deepEqual(champs('un terrain de 601 m² ; 900 m² de surface de plancher'), ['surface_terrain_m2=601']);
  na.deepEqual(champs('du R+2'), ['niveaux_max=3']);
  na.deepEqual(champs('propose 3 programmes'), []);
});

Deno.test('FAISA-2 — question structurée de M06 en attente : la réponse « R+2, 40 % » est rattachée à niveaux ET emprise ; sans question, « 40 % » seul est refusé', () => {
  const question = ligne('mission_carte', { status: 'ok', data: { kind: 'mission_carte_v1', en_attente: true, saisie: { module: 'M06', champ: CHAMP_REGLES_DECLAREES, question: '…' } } }, 3);
  const synth = ligne('synthese_urbanisme', sortieSynthese(CASTELNAU), 5);
  const entree = { niveaux_max: { valeur: 3 }, emprise_sol_max_pct: { valeur: 40 } };
  const avec: any = calculerVariantesSourcees(entree, { ...F2, sorties: [], textes_utilisateur: [DEMANDE, 'R+2, 40 %'], conversation: { maintenant: MAINTENANT, lignes: [synth, question] } });
  na.equal(avec.provenance.sources_conversation.question_en_attente.champ, CHAMP_REGLES_DECLAREES);
  const emp = avec.provenance.valeurs.find((x: any) => x.champ === 'emprise_sol_max_pct');
  na.ok(emp && emp.origine === 'declaree_utilisateur' && /question structurée de M06/.test(emp.reference), JSON.stringify(avec.provenance.valeurs));
  const sans: any = calculerVariantesSourcees(entree, { ...F2, sorties: [], textes_utilisateur: [DEMANDE, 'R+2, 40 %'], conversation: { maintenant: MAINTENANT, lignes: [synth] } });
  na.ok(sans.provenance.ecartees.some((x: any) => x.champ === 'emprise_sol_max_pct' && x.raison.includes(EXPLICATION_SANS_CHAMP)));
  // Mission reprise ensuite (sortie non en attente) : la question n'est plus en attente.
  const reprise = ligne('mission_carte', { status: 'ok', data: { kind: 'mission_carte_v1', reprise: true } }, 1);
  na.equal(trierSourcesConversation({ maintenant: MAINTENANT, lignes: [synth, question, reprise] }, [], ['R+2, 40 %']).question_en_attente, null);
  // Carte « répondre » de la question : champ explicite.
  const carte = encoderAction({ action: 'repondre_mission', projetId: 'mission-sans-projet', objet: { type: 'mission', id: 'mc-fv2' }, contexte: { champ: CHAMP_REGLES_DECLAREES, valeur: '9 m et 35 %' } }, 'Ma réponse : 9 m et 35 %');
  const v = valeursRattachees([carte], null).map((x) => `${x.champ}=${x.valeur}`).sort();
  na.deepEqual(v, ['emprise_sol_max_pct=35', 'hauteur_max_m=9']);
});

Deno.test('FAISA-2 — programme M06 d’une mission (même parcelle, moins de 24 h) : contenance et plafond repris, jamais au-dessus des règles', () => {
  const mission = ligne('mission_carte', { status: 'ok', data: { kind: 'mission_carte_v1', projet_mission: {
    version: 1, parcelle: { idu: '34057000CM0412', commune: 'Castelnau-le-Lez', insee: '34057', surfaceM2: 601 }, adresse: null,
    programme: { sdp_m2: 600, logements: 8 }, documents: ['dossier_banque'] } } }, 40);
  const r: any = calculerVariantesSourcees({ hauteur_max_m: { valeur: 9 }, emprise_sol_max_pct: { valeur: 50 } },
    { ...F2, sorties: [], textes_utilisateur: [DEMANDE, 'Sur la parcelle 34057000CM0412 : hauteur 9 m, emprise 50 %.'], conversation: { maintenant: MAINTENANT, lignes: [mission] } });
  na.equal(r.plafond.sdp_brute_m2, 600, '903 m² (301 × 3) plafonné par le programme M06 (600 m²)');
  na.ok(r.provenance.valeurs.some((x: any) => x.champ === 'surface_terrain_m2' && /programme M06 du 11\/12\/2026/.test(x.reference)));
  na.ok(r.provenance.valeurs.some((x: any) => x.champ === 'enveloppe_sdp_brute_m2' && /plafond du programme M06/.test(x.reference)));
  // Sans hauteur ni emprise résolues, le programme M06 ne crée aucun plafond.
  const sans: any = calculerVariantesSourcees({}, { ...F2, sorties: [], textes_utilisateur: [DEMANDE, 'parcelle 34057000CM0412'], conversation: { maintenant: MAINTENANT, lignes: [mission] } });
  for (const v of sans.variantes) na.equal(v.statut_chiffrage, 'non_chiffrable');
});

Deno.test('FAISA-2 — lecture en base : bornée, filtrée (conversation, propriétaire, outils, succès), jamais bloquante', async () => {
  const appels: string[] = [];
  const port = (data: unknown, error: unknown = null, jette = false) => ({
    from(t: string) {
      appels.push(`from:${t}`);
      const q: any = {
        select: (c: string) => { appels.push(`select:${c}`); return q; },
        eq: (k: string, v: string) => { appels.push(`eq:${k}=${v}`); return q; },
        in: (k: string, v: string[]) => { appels.push(`in:${k}=${v.join(',')}`); return q; },
        order: (k: string, o: any) => { appels.push(`order:${k}:${o.ascending}`); return q; },
        limit: (n: number) => { appels.push(`limit:${n}`); if (jette) throw new Error('réseau'); return Promise.resolve({ data, error }); },
      };
      return q;
    },
  });
  const r = await lireSourcesConversation(port([{ tool_name: 'synthese_urbanisme', tool_input: {}, tool_output: { status: 'ok' }, status: 'success', created_at: ilYa(5) }]), 'conv-1', 'user-1', new Date(MAINTENANT));
  na.equal(r.lignes.length, 1);
  na.equal(r.maintenant, MAINTENANT);
  na.ok(appels.includes('from:copilot_tool_calls') && appels.includes('eq:conversation_id=conv-1') && appels.includes('eq:user_id=user-1'));
  na.ok(appels.includes(`in:tool_name=${OUTILS_SOURCES_CONVERSATION.join(',')}`) && appels.includes('in:status=success,ok'));
  na.ok(appels.includes('order:created_at:false') && appels.includes(`limit:${LIGNES_CONVERSATION_MAX}`));
  na.deepEqual((await lireSourcesConversation(port(null, { message: 'x' }), 'c', 'u', new Date(MAINTENANT))).lignes, []);
  na.deepEqual((await lireSourcesConversation(port(null, null, true), 'c', 'u', new Date(MAINTENANT))).lignes, []);
  appels.length = 0;
  na.deepEqual((await lireSourcesConversation(port([]), null, 'u', new Date(MAINTENANT))).lignes, []);
  na.deepEqual(appels, [], 'sans conversation : aucune lecture');
});

Deno.test('FAISA-2 — interrupteur ÉTEINT : aucun outil, aucune lecture en base ; D-A : offre « chat » par défaut ; tolérance des montants stricte (0,1 %)', () => {
  na.deepEqual(outilsVariantesProgramme(() => undefined), []);
  const index = readFileSync(new URL('../index.ts', import.meta.url), 'utf8');
  const appels = index.match(/lireSourcesConversation\(/g) ?? [];
  na.equal(appels.length, 1, 'un seul appel');
  // FAISA-VARIANTES-3 : câblage déplacé derrière COPILOT_FAISA_VARIANTES_2 (en plus de COPILOT_VARIANTES_PROGRAMME).
  na.match(index, /tu\.name === OUTIL_VARIANTES_PROGRAMME && variantesSourcees \? \{ \.\.\.tu\.input, \[CHAMP_SOURCES_TOUR\]: \{[\s\S]{0,1600}\.\.\.\(faisaVariantes2Actif\(\(k\) => Deno\.env\.get\(k\)\) \? \{ faisa_variantes_2: true,\n {14}conversation: await lireSourcesConversation\(getAdmin\(\), conversationIdTour, auth\?\.userId \?\? null, new Date\(\)\) \} : \{\}\),\n {10}\} \}/,
    'la lecture n’a lieu que dans la branche « outil des variantes ET interrupteurs allumés »');
  na.equal(faisaVariantes2Actif(() => undefined), false);
  na.equal(faisaVariantes2Actif((k) => (k === INTERRUPTEUR_FAISA_VARIANTES_2 ? 'actif' : undefined)), true);
  na.equal(INTERRUPTEUR_FAISA_VARIANTES_2, 'COPILOT_FAISA_VARIANTES_2');
  na.equal(OFFRE_VARIANTES_PAR_DEFAUT, 'chat');
  na.equal(offreVariantes(() => undefined), 'chat');
  na.equal(offreVariantes(() => 'mission'), 'mission');
  na.equal(memeValeur(5512, 5500), false, '5 500 ≠ 5 512 : arrondi écarté (décision d’Albé : rester strict)');
  na.equal(memeValeur(5505, 5500), true);
  // Sans sources de conversation : le résultat ne porte aucun champ nouveau (sortie de FAISA-VARIANTES-1 inchangée).
  const r: any = resoudreEntrees({}, { sorties: [synthese(ASCAIN)], textes_utilisateur: [DEMANDE] });
  na.equal('sources_conversation' in r, false);
});

Deno.test('FAISA-VARIANTES-3 — interrupteur COPILOT_FAISA_VARIANTES_2 ÉTEINT : conversation ignorée, valeur sans champ retenue comme avant (règle de FAISA-VARIANTES-1)', () => {
  const conversation = { maintenant: MAINTENANT, lignes: [ligne('synthese_urbanisme', sortieSynthese(ASCAIN), 12)] };
  const eteint: any = calculerVariantesSourcees(INVENTEE, { sorties: [], textes_utilisateur: [DEMANDE], conversation });
  na.match(eteint.erreur, /Surface du terrain non lue/, 'éteint : la synthèse du tour précédent n’est pas reprise');
  na.equal('sources_conversation' in eteint.resolution, false);
  const s = { sorties: [synthese(CASTELNAU)], textes_utilisateur: [DEMANDE, 'Mettons 9 m et 40 %.'] };
  const r: any = calculerVariantesSourcees({ hauteur_max_m: { valeur: 9 }, emprise_sol_max_pct: { valeur: 40 } }, s);
  na.ok(r.provenance.valeurs.some((x: any) => x.champ === 'emprise_sol_max_pct' && x.origine === 'declaree_utilisateur' && x.reference === 'message de l’utilisateur'), JSON.stringify(r.provenance.valeurs));
  na.ok(!JSON.stringify(r).includes(EXPLICATION_SANS_CHAMP));
  // Même entrée posée par le serveur sans le champ faisa_variantes_2 : sortie identique à l'appel direct.
  const viaEntree = executerComparerProgrammesSources({ hauteur_max_m: { valeur: 9 }, emprise_sol_max_pct: { valeur: 40 }, [CHAMP_SOURCES_TOUR]: { ...s, conversation } });
  na.equal(viaEntree.status, 'ok');
  // Allumé : la même phrase est refusée et expliquée.
  const allume: any = calculerVariantesSourcees({ hauteur_max_m: { valeur: 9 }, emprise_sol_max_pct: { valeur: 40 } }, { ...F2, ...s });
  na.ok(allume.provenance.ecartees.some((x: any) => x.champ === 'emprise_sol_max_pct' && x.raison.includes(EXPLICATION_SANS_CHAMP)));
});
