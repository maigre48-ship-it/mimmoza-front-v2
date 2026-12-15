// supabase/functions/copilot-chat/agent/chat-faisa-2-mission.test.ts
// CHAT-FAISA-2, points 12 à 14 — mission de faisabilité du 15/12 (assiette Ascain AI0001 + AI0002, 2 349 m²) :
// gabarit annoncé au-delà de la hauteur lue, prix DVF de l'ancien pris pour un prix du neuf (repère ECLN 64 2026-T3 :
// 4 804 €/m² TTC), avertissement collé au milieu d'une phrase, libellé « Parcelle principale » de l'assiette.
// Interrupteur COPILOT_CHAT_FAISA_2 (éteint : rapport d'avant à l'octet). Synthèse RÉELLE d'Ascain (fixture du banc) ;
// prix et coûts du bilan : nombres de TEST.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- lecture libre des sorties dans les assertions */
// deno-lint-ignore-file no-explicit-any
import * as na from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { garderRapportMission, hauteurLueDeSortie, phraseGabarit, phrasePrixDvf, prixNeufMission } from './chat-faisa-2-mission.ts';
import { chargerBrouillon, fusionnerHypotheses, hypothesesVides, calculerChargeFonciere, garderTexte, reformulerAVerifier, type BrouillonRapport } from './rapport.ts';

const F = new URL('./__fixtures__/faisa-variantes-1/', import.meta.url);
const ASCAIN = JSON.parse(readFileSync(new URL('urbanisme-64065000AP0350.json', F), 'utf8'));
const SYN = { status: 'ok', source: 'synthese_urbanisme', data: ASCAIN.synthese };
const H = hauteurLueDeSortie('synthese_urbanisme', SYN)!;

Deno.test('CF2-M0 — hauteur lue de la synthèse réelle : 7 m, égout ou acrotère, Article UC 10, p. 28', () => {
  na.deepEqual(H, { valeur: 7, mesure: 'egout', libelle: 'égout ou acrotère', reference: 'Article UC 10, p. 28' });
  na.equal(hauteurLueDeSortie('get_parcel_plu', SYN), null);
  na.equal(hauteurLueDeSortie('synthese_urbanisme', { status: 'error' }), null);
});

Deno.test('CF2-M1 — point 12 : « théoriquement compatible … R+2 » reformulé avec le gabarit lu ; R+1 et phrases prudentes intactes', () => {
  const p = 'Le terrain est théoriquement compatible avec un programme de petit collectif R+2.';
  na.equal(phraseGabarit(p, H), 'À vérifier : Le terrain est théoriquement compatible avec un programme de petit collectif R+2. Gabarit : la hauteur lue (7 m, égout ou acrotère, Article UC 10, p. 28) permet R+1 en niveaux pleins de 3 m ; un R+2 suppose des combles au-dessus de l’égout ou des hauteurs d’étage réduites, à confirmer.');
  for (const ok of ['Un R+1 de 12 logements est envisageable.', 'Un R+2 n’est pas possible en niveaux pleins.', 'Un R+2 avec combles est à vérifier.']) na.equal(phraseGabarit(ok, H), null, ok);
});

const HYP = fusionnerHypotheses(hypothesesVides(), {
  programme: { nb_logements: 12, shab_m2: 800, sdp_m2: 940, gabarit: 'R+2' }, prix_vente_libre_eur_m2_shab: 4300, source_prix: 'médiane DVF 2023-2025, Ascain',
  part_lls_pct: 0, cout_travaux_eur_m2_sdp: 1900, honoraires_pct_travaux: 10, aleas_pct_travaux: 5, commercialisation_pct_ca: 5,
  frais_financiers_pct_ca: 3, frais_acquisition_pct_foncier: 7, marge_cible_pct_ca: 10,
} as any);
const IDU = '64065000AI0002';
const brouillon = (): BrouillonRapport => chargerBrouillon({
  hypotheses_communes: HYP, terrains: { [IDU]: { idu: IDU, surface_m2: 2283 } },
  bilans: { [IDU]: calculerChargeFonciere(HYP, {}, 2283) },
});

Deno.test('CF2-M2 — point 13 : prix DVF (ancien) → repère ECLN 64 (4 804 € TTC → 4 003 € HT), bilan recalculé ; entrée non modifiée', () => {
  const b = brouillon();
  const avantCf = b.bilans[IDU].charge_fonciere_admissible_ht;
  const r = prixNeufMission(b, '64065');
  na.equal(r.ecln?.ttc, 4804); na.equal(r.ecln?.ht, 4003);
  na.equal(r.brouillon.hypotheses_communes.prix_vente_libre_eur_m2_shab, 4003);
  na.match(r.brouillon.hypotheses_communes.source_prix!, /ECLN 2026-T3.*Pyrénées-Atlantiques \(64\).*4 003 €\/m² HT.*remplace 4 300 €\/m² issu de DVF/);
  na.notEqual(r.brouillon.bilans[IDU].charge_fonciere_admissible_ht, avantCf);
  na.equal(r.brouillon.bilans[IDU].charge_fonciere_admissible_ht, calculerChargeFonciere({ ...HYP, prix_vente_libre_eur_m2_shab: 4003 }, {}, 2283).charge_fonciere_admissible_ht);
  na.match(r.limites[0], /4 300 €\/m² SHAB venait de DVF .* jamais un prix du neuf ; bilan recalculé sur le repère ECLN 2026-T3 du département \(4 804 €\/m² TTC hors parking, soit 4 003 €\/m² HT\)/);
  na.equal(b.hypotheses_communes.prix_vente_libre_eur_m2_shab, 4300, 'brouillon d’entrée intact');
  // Sans repère (département absent) : prix gardé, « à demander ».
  const sans = prixNeufMission(brouillon(), '97411');
  na.equal(sans.brouillon.hypotheses_communes.prix_vente_libre_eur_m2_shab, 4300);
  na.match(sans.limites[0], /prix de vente du neuf à demander/);
  // Prix déjà du neuf, ou non DVF : rien.
  const neuf = chargerBrouillon({ hypotheses_communes: { ...HYP, source_prix: 'prix du neuf saisi par l’utilisateur' }, terrains: {}, bilans: {} });
  na.deepEqual(prixNeufMission(neuf, '64065').limites, []);
});

Deno.test('CF2-M3 — leviers « 4 500–4 700 €/m² selon les données DVF récentes » reformulés ; prix DVF dit « ancien » intact', () => {
  const p = 'Levier : un prix de sortie de 4 500–4 700 €/m² selon les données DVF récentes.';
  na.match(phrasePrixDvf(p, { ht: 4003, ttc: 4804 })!, /^À vérifier : .*DVF récentes\. Ces prix DVF portent sur l’ancien ou tous biens : ce ne sont pas des prix du neuf \(repère du neuf ECLN : 4 804 €\/m² TTC, 4 003 €\/m² HT\)\.$/);
  na.equal(phrasePrixDvf('Les ventes DVF de l’ancien sont à 3 900 €/m².', null), null);
  na.equal(phrasePrixDvf('Le coût de construction est de 1 900 €/m².', null), null);
});

Deno.test('CF2-M4 — rapport : synthèse, points forts, classement (libellé de l’assiette) et programme au-delà du gabarit', () => {
  const r: any = {
    synthese: 'Assiette de 2 349 m² en zone UC. Elle est théoriquement compatible avec un petit collectif R+2. Leviers : 4 500–4 700 €/m² selon les données DVF récentes.',
    terrains: [{ idu: IDU, points_forts: ['Programme R+2 réalisable sur l’assiette', 'Zone UC'] }],
    classement: [{ rang: 1, idu: IDU, justification: 'Assiette AI0001 + AI0002 : Parcelle principale (2 283 m²) bien desservie.' }],
    assiette: { idus: ['64065000AI0001', IDU], libelle: 'AI0001 + AI0002', surface_m2: 2349, idu_principal: IDU },
    limites: [],
  };
  const n = garderRapportMission(r, { hauteur: H, ecln: { ht: 4003, ttc: 4804 }, gabaritProgramme: 'R+2' });
  na.equal(n, 3);
  na.match(r.synthese, /^Assiette de 2 349 m² en zone UC\. À vérifier : Elle est théoriquement compatible avec un petit collectif R\+2\. Gabarit : .*À vérifier : Leviers/);
  na.deepEqual(r.terrains[0].points_forts, ['Zone UC']);
  na.match(r.terrains[0].a_verifier[0], /^À vérifier : Programme R\+2 réalisable/);
  na.equal(r.classement[0].justification, 'Assiette AI0001 + AI0002 : Assiette (2 349 m², AI0001 + AI0002) bien desservie.');
  na.match(r.limites[0], /^Programme R\+2 au-delà du gabarit lu : 7 m \(égout ou acrotère, Article UC 10, p\. 28\) permet R\+1/);
});

Deno.test('CF2-M5 — point 14 : avertissement en phrase séparée, lisible ; éteint : texte d’avant à l’octet', () => {
  const p = 'Le terrain accueille des logements avec une mixité sociale 60 % LLS imposée par l’art. UC 2';
  const avant = reformulerAVerifier(p, ['destination'], false);
  na.equal(avant, `À vérifier : ${p} — règle de destination (articles des occupations interdites / soumises à conditions) non citée (source, article et page requis).`);
  na.equal(reformulerAVerifier(p, ['destination']), avant, 'interrupteur absent : défaut éteint');
  na.equal(reformulerAVerifier(p, ['destination'], true), `À vérifier : ${p}. Règle de destination (occupations interdites ou soumises à conditions) : non citée, à vérifier (source, article et page).`);
  na.equal(reformulerAVerifier('Un R+2 est compatible', ['hauteur', 'destination'], true), 'À vérifier : Un R+2 est compatible. Règle de hauteur (article de hauteur du règlement) : non citée, à vérifier (source, article et page). Règle de destination (occupations interdites ou soumises à conditions) : non citée, à vérifier (source, article et page).');
  Deno.env.set('COPILOT_CHAT_FAISA_2', 'actif');
  try {
    const g = garderTexte('Le terrain est constructible pour des logements.', []);
    na.equal(g.texte, 'À vérifier : Le terrain est constructible pour des logements. Règle de destination (occupations interdites ou soumises à conditions) : non citée, à vérifier (source, article et page).');
  } finally { Deno.env.delete('COPILOT_CHAT_FAISA_2'); }
});
