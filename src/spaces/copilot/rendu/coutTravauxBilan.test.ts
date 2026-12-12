// src/spaces/copilot/rendu/coutTravauxBilan.test.ts
// BILAN-COUT-UI-1 — encart « Coût des travaux — hypothèses » de la carte du bilan du tchat, mentions « à valider »,
// liste des jalons repliée.
//   · lecture (coutTravauxBilan.ts) sur des sorties RÉELLES du moteur, figées (opération FICTIVE, voir
//     __fixtures__/bilan-cout-ui-1/LISEZ-MOI.txt) et recalculées ici ;
//   · interrupteurs éteints, ou `cout_travaux` illisible → carte IDENTIQUE, à l'octet, au rendu d'avant (62126f1b) ;
//   · export de la réponse (Word / Excel / PowerPoint) : tableau et mentions ajoutés seulement quand les données sont là.
// VM Linux : ESBUILD_MODULE=<esbuild Linux>/lib/main.js node --import ./scripts/crochets-tests.mjs --test <ce fichier>
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { calculerBilanProgramme } from '../../../../supabase/functions/_shared/finance/chatBilan.ts';
import { MENTION_ECONOMISTE } from '../../../../supabase/functions/_shared/finance/hypothesesCout.ts';
import { complementDpgf, travauxDpgfDuContexte } from '../../../../supabase/functions/copilot-chat/agent/chaine-rendus.ts';
import { MENTION_CALENDRIER } from './calendrierBilan.ts';
import { MENTION_COUT_TRAVAUX, ORIGINE_DU_COUT, TITRE_COUT_TRAVAUX, lireCoutTravauxBilan, tableauCoutTravauxBilan } from './coutTravauxBilan.ts';
import { buildResponseReport } from '../exports/responseExportModel.ts';

const { CopilotFinancialCard } = await import('../components/CopilotFinancialCard.tsx');

const F = new URL('./__fixtures__/bilan-cout-ui-1/', import.meta.url);
const F_CAL = new URL('./__fixtures__/bilan-calendrier-ui-1/', import.meta.url);
const json = (base: URL, nom: string) => JSON.parse(readFileSync(new URL(nom, base), 'utf8')) as Sortie;
type Sortie = { status: string; data: Record<string, unknown> };
const ETEINT = json(F_CAL, 'sortie-eteint.json');
const DUREES_SEULES = json(F_CAL, 'sortie-allume.json');
const DEFAUT = json(F, 'sortie-cout-ratio-defaut.json');
const DONNE = json(F, 'sortie-cout-ratio-donne-durees.json');
const AVEC_DPGF = json(F, 'sortie-cout-dpgf-durees.json');
const CARTE_AVANT = readFileSync(new URL('carte-eteint-62126f1b.html', F_CAL), 'utf8');

const E = { titre: 'Résidence d’essai (FICTIF)', sdp_m2: 1200, prix_vente_m2_eur: 5200, foncier_eur: 900_000, cout_travaux_eur_m2_sdp: 1900 };
const { cout_travaux_eur_m2_sdp: _sansCout, ...E_SANS_COUT } = E;
/** DPGF FICTIVE, de la forme que la page transmet (src/lib/bim/dpgfContexteChat.ts). */
const DPGF = {
  lots: [{ code: '01', libelle: 'VRD', montantHT: 96_000 }, { code: '03', libelle: 'Gros œuvre', montantHT: 1_180_000 }, { code: '06', libelle: 'Menuiseries extérieures', montantHT: 262_000 },
    { code: '09', libelle: 'Cloisons, doublages, plafonds', montantHT: 318_000 }, { code: '13', libelle: 'Plomberie, chauffage, ventilation', montantHT: 334_000 }, { code: '18', libelle: 'Aménagements extérieurs', montantHT: 58_000 }],
  totalLotsHT: 2_248_000, source: 'DPGF de la maquette 3D (chiffrage FICTIF d’essai, valeur 2026-11) — estimation', aleasTaux: 0.05, lignesARenseigner: 0, complet: true,
  coefficientRegional: 1.04, departement: '64', dateValeur: '2026-11',
};
const LES_DEUX = { durees: true, hypothesesCout: true };
const carte = (output: unknown, id = 'tc-eteint') => renderToStaticMarkup(createElement(CopilotFinancialCard as never, { call: { id, name: 'calculer_bilan_financier', status: 'success', output }, onSend: () => undefined } as never));
const sansBalises = (h: string) => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const figer = (v: unknown) => JSON.parse(JSON.stringify(v));
const reponse = (output: unknown) => ({ id: 'm1', role: 'assistant', text: 'Bilan (opération fictive).', createdAt: '2026-12-12T10:00:00Z', status: 'complete', toolCalls: [{ id: 'tc', name: 'calculer_bilan_financier', status: 'success', output }] });
const rapport = (output: unknown) => buildResponseReport({ question: 'Bilan ?', response: reponse(output) as never }, '2026-12-12T10:05:00Z');
const avecCout = (s: Sortie, cout_travaux: unknown): Sortie => ({ ...s, data: { ...s.data, cout_travaux } });
const K = DEFAUT.data.cout_travaux as Record<string, unknown>;
/** `cout_travaux` que le site ne sait pas lire : rien ne doit être affiché ni exporté. */
const ILLISIBLES: unknown[] = [null, 'x', 3, [], {}, { ...K, mode: 'inconnu' }, { ...K, mode: 'toString' }, { ...K, base_travaux_eur: 'x' }, { ...K, base_travaux_eur: 0 },
  { ...K, cout_eur_m2_sdp: Number.NaN }, { ...K, cout_eur_m2_sdp: null }, { ...K, source: '' }, { ...K, source: 12 }];
const A_VALIDER = /à valider par un (professionnel|économiste de la construction)/;

test('fixtures = sorties du moteur d’aujourd’hui (aucun montant écrit à la main)', () => {
  assert.deepEqual(figer(calculerBilanProgramme(E_SANS_COUT, null, { hypothesesCout: true })), DEFAUT);
  assert.deepEqual(figer(calculerBilanProgramme(E, null, LES_DEUX)), DONNE);
  assert.deepEqual(figer(calculerBilanProgramme(E, complementDpgf(travauxDpgfDuContexte(DPGF)!), LES_DEUX)), AVEC_DPGF);
  // Le coût dit n'ajoute que `cout_travaux` (et la consigne du message) : le reste est la sortie « durées seules ».
  const { cout_travaux: _k, ...reste } = DONNE.data;
  assert.deepEqual(reste, DUREES_SEULES.data);
  assert.equal(MENTION_COUT_TRAVAUX, MENTION_ECONOMISTE);
});

test('ÉTEINT ou illisible — lecture nulle', () => {
  assert.equal(lireCoutTravauxBilan(ETEINT.data), null);
  assert.equal(lireCoutTravauxBilan(DUREES_SEULES.data), null);
  for (const v of [undefined, null, 'x', 3, [], {}]) assert.equal(lireCoutTravauxBilan(v), null);
  for (const k of ILLISIBLES) assert.equal(lireCoutTravauxBilan({ ...ETEINT.data, cout_travaux: k }), null, JSON.stringify(k));
});

test('ÉTEINT ou illisible — carte du bilan identique, à l’octet, au rendu d’avant (62126f1b) ; aucune mention ajoutée', () => {
  assert.equal(carte(ETEINT), CARTE_AVANT);
  for (const k of ILLISIBLES) assert.equal(carte(avecCout(ETEINT, k)), CARTE_AVANT, JSON.stringify(k));
  assert.ok(!A_VALIDER.test(CARTE_AVANT) && !CARTE_AVANT.includes(TITRE_COUT_TRAVAUX) && !CARTE_AVANT.includes('<details style="margin-top:6px">'));
  // Durées allumées, coût éteint ou illisible : la carte est celle des durées seules.
  const dureesSeules = carte(DUREES_SEULES);
  assert.ok(!dureesSeules.includes(TITRE_COUT_TRAVAUX));
  for (const k of ILLISIBLES) assert.equal(carte(avecCout(DUREES_SEULES, k)), dureesSeules, JSON.stringify(k));
});

test('ALLUMÉ puis `cout_travaux` retiré — l’encart est d’un seul tenant, le reste de la carte ne bouge pas', () => {
  const complet = carte(DONNE), sans = carte(DUREES_SEULES);
  const debut = complet.indexOf('<div data-encart="cout-travaux"');
  assert.ok(debut > 0);
  const fin = complet.indexOf('</p></div>', debut) + '</p></div>'.length;
  assert.equal(complet.slice(0, debut) + complet.slice(fin), sans);
  assert.equal(complet.split('data-encart="cout-travaux"').length - 1, 1);
});

test('ratio par défaut — valeurs recopiées du moteur, marqué « hypothèse »', () => {
  const a = lireCoutTravauxBilan(DEFAUT.data)!;
  assert.equal(a.mode, 'ratio_defaut');
  assert.equal(a.hypothese, true);
  assert.deepEqual(a.lignes.map((l) => l.cle), ['base', 'm2', 'origine', 'source', 'coefficient', 'aleas']);
  const l = Object.fromEntries(a.lignes.map((x) => [x.cle, x]));
  assert.equal(l.base.nombre, K.base_travaux_eur);
  assert.equal(l.base.valeur, '2 220 000 € HT');
  assert.equal(l.base.detail, 'hors aléas');
  assert.equal(l.m2.nombre, K.cout_eur_m2_sdp);
  assert.equal(l.m2.valeur, '1 850 €/m² SDP');
  assert.equal(l.origine.valeur, ORIGINE_DU_COUT.ratio_defaut);
  assert.equal(l.source.valeur, K.source);
  assert.equal(`Coefficient régional : ${l.coefficient.valeur}`, K.coefficient_regional);
  assert.equal(l.aleas.nombre, (K.aleas as { pct: number }).pct);
  assert.equal(l.aleas.valeur, '3 %');
  assert.equal(l.aleas.detail, (K.aleas as { source: string }).source);
  assert.equal(a.mention, K.mention);
});

test('coût donné puis DPGF — origine dite sans « hypothèse » ; écart, référence et périmètre recopiés', () => {
  const d = lireCoutTravauxBilan(DONNE.data)!;
  assert.equal(d.hypothese, false);
  assert.equal(d.lignes.find((l) => l.cle === 'origine')!.valeur, ORIGINE_DU_COUT.ratio_donne);
  assert.ok(!d.lignes.some((l) => l.cle === 'ecart'));
  const k = AVEC_DPGF.data.cout_travaux as { ecart_avec_ratio: Record<string, number>; phrases: string[]; cout_eur_m2_sdp: number };
  const a = lireCoutTravauxBilan(AVEC_DPGF.data)!;
  assert.equal(a.hypothese, false);
  assert.equal(a.lignes.find((l) => l.cle === 'm2')!.nombre, k.cout_eur_m2_sdp);
  assert.equal(a.lignes.find((l) => l.cle === 'm2')!.valeur, '1 873 €/m² SDP');
  assert.equal(a.lignes.find((l) => l.cle === 'aleas')!.valeur, '5 %');
  assert.match(a.lignes.find((l) => l.cle === 'coefficient')!.valeur, /^×1,04 \(département 64\), prix en valeur 2026-11, déjà appliqué dans la DPGF/);
  const e = a.lignes.find((l) => l.cle === 'ecart')!;
  assert.equal(e.libelle, 'Écart avec le ratio donné de 1900 €/m² SDP');
  assert.equal(e.nombre, k.ecart_avec_ratio.ecart_eur);
  assert.equal(e.valeur, '−32 000 € (−1,4 %)');
  assert.equal(e.part, '−1,4 %');
  assert.ok(e.detail!.includes('2 280 000 €') && e.detail!.includes('2 248 000 €'));
  // La phrase « À périmètre égal… » est celle du moteur, entière : aucune soustraction faite par le site.
  const perimetre = k.phrases.find((p) => p.startsWith('À périmètre égal'))!;
  assert.ok(e.detail!.endsWith(perimetre));
  // Écart positif ou nul : signe écrit ; écart illisible : ligne omise, le reste de l'encart demeure.
  const plus = lireCoutTravauxBilan(avecCout(AVEC_DPGF, { ...k, ecart_avec_ratio: { ...k.ecart_avec_ratio, ecart_eur: 12_500, ecart_pct: 0.5 } }).data)!;
  assert.equal(plus.lignes.find((l) => l.cle === 'ecart')!.valeur, '+12 500 € (+0,5 %)');
  const nul = lireCoutTravauxBilan(avecCout(AVEC_DPGF, { ...k, ecart_avec_ratio: { ...k.ecart_avec_ratio, ecart_eur: 0, ecart_pct: 0 } }).data)!;
  assert.equal(nul.lignes.find((l) => l.cle === 'ecart')!.valeur, '0 € (0 %)');
  const casse = lireCoutTravauxBilan(avecCout(AVEC_DPGF, { ...k, ecart_avec_ratio: { ...k.ecart_avec_ratio, ecart_eur: 'x' }, aleas: { pct: 'x' }, coefficient_regional: 7 }).data)!;
  assert.deepEqual(casse.lignes.map((l) => l.cle), ['base', 'm2', 'origine', 'source']);
  // Aléas sans taux lisible mais avec une phrase : la phrase du moteur est écrite.
  assert.equal(lireCoutTravauxBilan(avecCout(DEFAUT, { ...K, aleas: { pct: null, source: 'taux d’aléas non identifié' } }).data)!.lignes.at(-1)!.valeur, 'taux d’aléas non identifié');
  // Mention absente de la sortie : l'encart porte quand même la mention.
  assert.equal(lireCoutTravauxBilan(avecCout(DEFAUT, { ...K, mention: undefined }).data)!.mention, MENTION_COUT_TRAVAUX);
});

test('ALLUMÉ — carte : encart « Coût des travaux — hypothèses », mention, accessibilité', () => {
  const h = carte(DEFAUT, 'tc-cout');
  const t = sansBalises(h);
  assert.ok(t.includes(TITRE_COUT_TRAVAUX));
  assert.ok(t.includes('Coût des travaux retenu 2 220 000 € HT hors aléas'));
  assert.ok(t.includes('Soit, au m² de surface de plancher 1 850 €/m² SDP'));
  assert.ok(t.includes('Origine du coût Ratio par défaut du moteur de bilan hypothèse'));
  assert.ok(t.includes('Coefficient régional aucun (×1). Le ratio par défaut de 1 850 €/m² SDP n’est pas ajusté à la commune.'));
  assert.ok(t.includes('Aléas travaux 3 %'));
  assert.ok(h.includes(`<p role="note"`) && t.includes(MENTION_ECONOMISTE));
  assert.equal(h.split(MENTION_ECONOMISTE).length - 1, 1);
  assert.equal(h.split('>hypothèse</span>').length - 1, 1);
  assert.ok(/<dl[^>]*><div[^>]*><dt[^>]*>Coût des travaux retenu<\/dt>/.test(h));
  assert.ok(!/conforme/i.test(t));
  // L'encart suit « Dépenses par poste » et précède la sensibilité ; sans les durées, ni calendrier ni sa mention.
  assert.ok(h.indexOf('Dépenses par poste') < h.indexOf(TITRE_COUT_TRAVAUX) && h.indexOf(TITRE_COUT_TRAVAUX) < h.indexOf('Sensibilité aux ventes'));
  assert.ok(!t.includes('Calendrier de l’opération') && !t.includes(MENTION_CALENDRIER));
  // Aucune largeur fixe au-delà d'un repère : lisible sur un téléphone.
  const encart = h.slice(h.indexOf('data-encart="cout-travaux"'), h.indexOf('Sensibilité aux ventes'));
  assert.ok(!/(?:min-)?width:\s*(?:[2-9]\d\d|\d{4,})px/.test(encart));
  // DPGF et durées : écart écrit, encart avant le calendrier, coût donné non marqué « hypothèse » dans l'encart.
  const hd = carte(AVEC_DPGF, 'tc-dpgf'), td = sansBalises(hd);
  assert.ok(td.includes('Écart avec le ratio donné de 1900 €/m² SDP −32 000 € (−1,4 %)'));
  assert.ok(td.includes('Origine du coût Chiffrage par corps d’état (DPGF de la maquette) Source'));
  assert.ok(hd.indexOf(TITRE_COUT_TRAVAUX) < hd.indexOf('Calendrier de l’opération'));
  assert.ok(!/conforme/i.test(td));
});

test('mention « à valider » — présente dès que des estimations des nouveaux interrupteurs sont affichées, jamais sinon', () => {
  const cas: [string, Sortie, boolean, boolean][] = [
    ['coût seul', DEFAUT, true, false], ['durées seules', DUREES_SEULES, false, true], ['les deux', DONNE, true, true], ['les deux + DPGF', AVEC_DPGF, true, true],
  ];
  for (const [nom, s, cout, durees] of cas) {
    const t = sansBalises(carte(s)), notes = rapport(s).sections.flatMap((x) => x.notes);
    assert.match(t, A_VALIDER, nom);
    assert.equal(t.includes(MENTION_ECONOMISTE), cout, nom);
    assert.equal(t.includes(MENTION_CALENDRIER), durees, nom);
    assert.equal(notes.includes(`Coût des travaux : ${MENTION_ECONOMISTE}`), cout, nom);
    assert.equal(notes.includes(MENTION_CALENDRIER), durees, nom);
  }
  // Frais financiers lisibles sans calendrier : la mention reste.
  const { calendrier: _c, ...sansCalendrier } = DUREES_SEULES.data;
  assert.ok(sansBalises(carte({ ...DUREES_SEULES, data: sansCalendrier })).includes(MENTION_CALENDRIER));
  // Éteint : rien d'ajouté, ni sur la carte ni dans l'export.
  assert.ok(!A_VALIDER.test(sansBalises(carte(ETEINT))));
  assert.ok(!rapport(ETEINT).sections.flatMap((x) => x.notes).some((n) => n.includes(MENTION_ECONOMISTE) || n === MENTION_CALENDRIER));
});

test('carte plus courte — la liste des jalons est repliée par défaut, la frise reste visible', () => {
  const h = carte(DUREES_SEULES, 'tc-jalons');
  const volet = h.indexOf('<summary style="cursor:pointer">Jalons (6)</summary>');
  assert.ok(volet > 0);
  const ouverture = h.lastIndexOf('<details', volet);
  assert.equal(h.slice(ouverture, volet), '<details style="margin-top:6px">');
  assert.ok(!/<details[^>]*\sopen/.test(h), 'aucun volet ouvert par défaut');
  // La liste est dans le volet ; les phases et les repères de la frise sont avant lui, hors de tout volet.
  const finVolet = h.indexOf('</details>', volet);
  const liste = h.indexOf('Mois 12</span>');
  assert.ok(liste > volet && liste < finVolet);
  const frise = h.indexOf('<ol aria-label="Phases de l’opération, 33 mois au total"');
  const calendrier = h.indexOf('Calendrier de l’opération');
  assert.ok(frise > calendrier && frise < ouverture);
  assert.ok(!h.slice(calendrier, ouverture).includes('<details'));
  assert.equal(h.slice(calendrier, ouverture).split('aria-hidden="true"').length - 1, 5 + 1);
});

test('export de la réponse — tableau « Coût des travaux — hypothèses » seulement si transmis et lisible', () => {
  const titres = (s: unknown) => rapport(s).sections.flatMap((x) => x.tables.map((y) => y.title));
  assert.ok(!titres(ETEINT).includes(TITRE_COUT_TRAVAUX));
  for (const k of ILLISIBLES) assert.deepEqual(rapport(avecCout(ETEINT, k)), rapport(ETEINT), JSON.stringify(k));
  assert.deepEqual(titres(DEFAUT).filter((x) => !titres(ETEINT).includes(x)), [TITRE_COUT_TRAVAUX]);
  assert.deepEqual(titres(AVEC_DPGF).filter((x) => !titres(ETEINT).includes(x)), [TITRE_COUT_TRAVAUX, 'Calendrier de l’opération (33 mois)', 'Jalons de l’opération', 'Frais financiers']);
  const t = tableauCoutTravauxBilan(lireCoutTravauxBilan(DEFAUT.data)!);
  assert.deepEqual(t.columns, ['Élément', 'Valeur', 'Unité', 'Précision']);
  assert.deepEqual(t.rows[0], ['Coût des travaux retenu', 2_220_000, '€ HT', 'hors aléas']);
  assert.deepEqual(t.rows[1], ['Soit, au m² de surface de plancher', 1850, '€/m² SDP', '']);
  assert.deepEqual(t.rows[2], ['Origine du coût', ORIGINE_DU_COUT.ratio_defaut, '', 'hypothèse à confirmer']);
  assert.deepEqual(t.rows.at(-1), ['Mention', MENTION_ECONOMISTE, '', '']);
  const d = tableauCoutTravauxBilan(lireCoutTravauxBilan(AVEC_DPGF.data)!);
  const ecart = d.rows.find((r) => String(r[0]).startsWith('Écart avec'))!;
  assert.equal(ecart[1], -32_000);
  assert.equal(ecart[2], '€');
  assert.ok(String(ecart[3]).startsWith('−1,4 % — '));
  // Le tableau exporté est celui de la section du bilan, placé avant le calendrier.
  const section = rapport(AVEC_DPGF).sections.find((x) => x.tables.some((y) => y.title === TITRE_COUT_TRAVAUX))!;
  assert.deepEqual(section.tables.find((y) => y.title === TITRE_COUT_TRAVAUX), d);
});
