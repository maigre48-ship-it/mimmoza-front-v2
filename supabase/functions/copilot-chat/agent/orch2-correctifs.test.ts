// supabase/functions/copilot-chat/agent/orch2-correctifs.test.ts
// ORCH-2 (01/12/2026, soir) — correctifs du nouveau Mimmo après le banc réel de Sonnet 4.6 de 19:10 (journal ORCH-2 § 1) :
//   R26a une seule question (formulée par le code) ; R26b variantes lues et classées par le CODE, la meilleure désignée ;
//   R26c « développe la variante B » : lettre traduite en clé du Studio par le code, livrables demandés = accord, suite
//   indiquée après la variante appliquée, consigne 17-18 ; R26d montants du bilan arrondis par le code (« a_citer »).
// Données SYNTHÉTIQUES (jeu d'essai FICTIF du banc).
// Deno : deno test --no-lock --no-check -A supabase/functions/copilot-chat/agent/orch2-correctifs.test.ts
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- lecture libre des sorties d'outils dans les assertions */
// deno-lint-ignore-file no-explicit-any
import * as na from 'node:assert/strict';
import {
  analyserVariantes, cleVarianteDemandee, construireEtatProjet, consigneAgent, configAgent, demandeExpliciteAgent, executerStudioAttendre,
  executerStudioCommande, lireVariantes, suiteDuCompteRendu,
} from './agent-bim17.ts';
import { aCiter, euros, executerProjetBilan, pourcent, type EtudeLue } from './projet-contexte.ts';

const VARIANTES = 'Trois variantes générées (FICTIF) : variante A 24 logements, marge prévisionnelle 14,2 % ; variante B 32 logements, marge 19,6 % ; variante C 28 logements, marge 17,3 %. Volumétries prêtes dans le Studio.';
const trace = (commande: string, message: string, le: string, extra: Record<string, unknown> = {}) =>
  ({ created_at: le, message, outcome: 'done', params: { origine: 'studio', type: 'compte-rendu', commande, statut: 'fait', ...extra } });
const env = (texteRecu: string) => ({ texteRecu, texteAssistantPrecedent: '', commandesEmises: 0, maxCommandes: 8, maintenant: () => 0 });

Deno.test('R26b — variantes lues et classées par le code : la meilleure est B (marge 19,6 %), clé « equilibree »', () => {
  const lues = lireVariantes(VARIANTES);
  na.deepEqual(lues, [
    { lettre: 'A', cle: null, logements: 24, marge_pct: 14.2 },
    { lettre: 'B', cle: null, logements: 32, marge_pct: 19.6 },
    { lettre: 'C', cle: null, logements: 28, marge_pct: 17.3 },
  ]);
  const a = analyserVariantes(lues) as any;
  na.equal(a.meilleure.variante, 'B');
  na.equal(a.meilleure.cle_choisir_variante, 'equilibree');
  na.equal(a.meilleure.marge_previsionnelle_pct, 19.6);
  na.deepEqual(a.classement, ['B', 'C', 'A']);
  na.match(a.correspondance_lettres, /supposée : ordre du générateur/);
  // Compte rendu RÉEL du Studio (sans chiffre) : aucune variante citée, rien n'est inventé.
  na.equal(analyserVariantes(lireVariantes('Trois variantes générées : comparez-les dans Bâtiment.')), null);
  // Marges incomplètes : aucune « meilleure » désignée, et la raison est dite.
  const sansMarge = analyserVariantes(lireVariantes('variante compacte 24 logements ; variante équilibrée 30 logements, marge 18 %')) as any;
  na.equal(sansMarge.meilleure, null);
  na.match(sansMarge.raison_sans_meilleure, /ne donne pas la marge/);
  na.equal(sansMarge.variantes[1].cle_choisir_variante, 'equilibree');
});

Deno.test('R26b — studio_attendre d’un generer-variantes « fait » rend l’analyse et ce qu’il faut écrire', async () => {
  const r = await executerStudioAttendre({ reference: 'toolu_variantes1' }, {
    lire: () => Promise.resolve([trace('generer-variantes', VARIANTES, '2026-11-30T12:00:00Z', { appelId: 'toolu_variantes1' })]),
    dormir: () => Promise.resolve(), maintenant: () => 0,
  });
  const d = r.data as any;
  na.equal(d.analyse_variantes.meilleure.variante, 'B');
  na.match(d.a_faire, /LA MEILLEURE/);
  na.deepEqual(suiteDuCompteRendu('generer-variantes', 'echec', VARIANTES), {}, 'un échec ne produit aucune analyse');
  na.match(String(suiteDuCompteRendu('choisir-variante', 'fait', 'Variante « Équilibrée » appliquée.').a_faire), /projet_bilan/);
});

Deno.test('R26c — « variante B » traduite par le CODE (equilibree), jamais « compacte » ; clé déjà juste : inchangée', () => {
  na.deepEqual(cleVarianteDemandee('B'), { cle: 'equilibree', depuis: 'variante B' });
  na.deepEqual(cleVarianteDemandee('variante c'), { cle: 'qualitative', depuis: 'variante C' });
  na.deepEqual(cleVarianteDemandee('Équilibrée'), { cle: 'equilibree', depuis: 'Équilibrée' });
  na.equal(cleVarianteDemandee('compacte'), null);
  const r = executerStudioCommande({ commande: 'choisir-variante', params: { variante: 'B' }, __appel_id: 'toolu_choix1' }, env('Développe la variante B.'));
  na.equal(r.status, 'ok');
  const d = r.data as any;
  na.equal(d.commande.params.variante, 'equilibree');
  na.equal(d.variante_demandee, 'variante B');
  na.match(d.correspondance, /vérifie-le/);
  const direct = executerStudioCommande({ commande: 'choisir-variante', params: { variante: 'compacte' } }, env('x')).data as any;
  na.equal(direct.commande.params.variante, 'compacte');
  na.equal(direct.variante_demandee, undefined);
  na.equal(executerStudioCommande({ commande: 'choisir-variante', params: { variante: 'Z' } }, env('x')).status, 'error');
});

Deno.test('R26c — livrables demandés en toutes lettres = accord (plans, visuels) ; « montre-moi » n’en est pas un', () => {
  const msg = 'Développe la variante B. Je veux les plans, le BIM, le bilan détaillé et les visuels commerciaux.';
  na.equal(demandeExpliciteAgent('produire-images', msg), true);
  na.equal(demandeExpliciteAgent('plans-architecte', msg), true);
  na.equal(executerStudioCommande({ commande: 'produire-images' }, env(msg)).status, 'ok');
  na.equal(executerStudioCommande({ commande: 'plans-architecte' }, env(msg)).status, 'ok');
  na.equal(executerStudioCommande({ commande: 'bim-maquette-ifc' }, env(msg)).status, 'ok');
  // R26e : montrer des perspectives déjà produites n'autorise pas un nouveau rendu.
  na.equal(demandeExpliciteAgent('produire-images', 'Montre-moi maintenant les perspectives extérieures.'), false);
  na.equal(executerStudioCommande({ commande: 'produire-images' }, env('Montre-moi maintenant les perspectives extérieures.')).status, 'confirmation_requise');
  // Une destruction n'est jamais concernée.
  na.equal(demandeExpliciteAgent('supprimer-batiment', 'je veux supprimer le bâtiment'), false);
});

Deno.test('R26a / R26b / R26c — projet_etat : question unique si terrain inconnu ; variantes classées et variante retenue', () => {
  const vide = construireEtatProjet(['programme'], { preparation: null, traces: [], depot: [] }) as any;
  na.equal(vide.programme.disponible, false);
  na.equal(vide.programme.question_si_terrain, 'Où se trouve ce terrain (commune, adresse ou référence cadastrale) ?');
  na.equal((vide.programme.question_si_terrain.match(/\?/g) ?? []).length, 1);
  const traces = [
    trace('choisir-variante', 'Variante « Équilibrée » appliquée.', '2026-11-30T12:01:00Z'),
    trace('generer-variantes', VARIANTES, '2026-11-30T12:00:00Z'),
  ];
  const e = construireEtatProjet(['programme'], { preparation: { resume: { sdp_estimee_m2: 3100 } }, traces, depot: [] }) as any;
  na.equal(e.variantes.analyse.meilleure.variante, 'B');
  na.match(e.variantes.variante_retenue.compte_rendu_studio, /Équilibrée/);
  na.equal(e.programme.question_si_terrain, undefined, 'terrain connu : pas de question');
  // Sans la rubrique programme : rien n'est ajouté (sorties BIM-17 inchangées).
  na.equal((construireEtatProjet(['chiffrage'], { preparation: null, traces, depot: [] }) as any).variantes, undefined);
});

Deno.test('consigne : question écrite une seule fois ; règles 17 (variantes) et 18 (développer une variante) ; a_citer', () => {
  const c = consigneAgent(configAgent('advanced', () => undefined));
  na.match(c, /UNE SEULE FOIS, en DERNIÈRE ligne/);
  na.match(c, /17\. VARIANTES : .*generer-variantes TOUT DE SUITE/);
  na.match(c, /18\. DÉVELOPPER UNE VARIANTE .*PAS de studio_catalogue.*projet_bilan.*choisir-variante.*plans-architecte.*bim-maquette-ifc.*produire-images/);
  na.match(c, /a_citer/);
});

Deno.test('R26d — montants du bilan arrondis PAR LE CODE (au plus proche, jamais tronqués)', async () => {
  na.equal(euros(11015333.33), '11 015 333 €');
  na.equal(euros(351.58, '€/m²'), '352 €/m²');
  na.equal(euros(68160.5), '68 161 €');
  na.equal(euros(-5000), '-5 000 €');
  na.equal(pourcent(104.224), '104,2 %');
  na.equal(pourcent(18), '18 %');
  const ETUDE: EtudeLue = { id: '00000000-0000-4000-8000-0000e70de000', titre: 'Étude Ascain (FICTIF)', maj_le: '2026-11-29T09:00:00Z', projet_id: null, bilan: {}, foncier: { surface_m2: 2400, prix_foncier: null }, marche: { prix_m2_neuf: 5200 } };
  const r = await executerProjetBilan({}, {
    etudeRecente: () => Promise.resolve(ETUDE), etudeParId: () => Promise.resolve(null),
    preparation: () => Promise.resolve({ sdp_estimee_m2: 3100, surface_parcelle_m2: 2400 }),
  }, { projetId: null });
  const d = r.data as any;
  na.equal(r.status, 'ok');
  na.match(r.message ?? '', /a_citer/);
  // Mêmes valeurs que le moteur (sorties du passage réel R26d #1), arrondies au plus proche.
  na.equal(d.a_citer.charge_fonciere_max_ht_eur, euros(d.charge_fonciere_max_ht_eur));
  na.equal(d.a_citer.par_m2_sdp_eur, euros(d.par_m2_sdp_eur, '€/m²'));
  na.equal(d.a_citer['indicateurs_au_prix_maximal.ca_ht_eur'], euros(d.indicateurs_au_prix_maximal.ca_ht_eur.valeur));
  na.equal(d.a_citer['indicateurs_au_prix_maximal.marge_sur_ca_pct'], '18 %');
  na.equal(d.a_citer.marge_cible_pct_ca, '18 %');
  na.equal(Object.keys(aCiter({ hypotheses: [{ valeur_eur: 3 }], etude: { x_eur: 1 } })).length, 0, 'hypothèses et étude ne sont pas des montants à citer');
});
