// src/spaces/copilot/rendu/calendrierBilan.test.ts
// BILAN-CALENDRIER-UI-1 — frise du calendrier et encart « Frais financiers » de la carte du bilan du tchat.
//   · logique d'affichage (calendrierBilan.ts) sur des sorties RÉELLES du moteur, figées (opération FICTIVE, voir
//     __fixtures__/bilan-calendrier-ui-1/LISEZ-MOI.txt) et sur la sortie du moteur recalculée ici ;
//   · branchement : interrupteur éteint → carte IDENTIQUE, à l'octet, au rendu d'avant ce lot (62126f1b) ;
//   · export de la réponse (Word / Excel / PowerPoint) : tableaux ajoutés seulement quand les données sont là.
// VM Linux : ESBUILD_MODULE=<esbuild Linux>/lib/main.js node --import ./scripts/crochets-tests.mjs --test <ce fichier>
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { calculerBilanProgramme } from '../../../../supabase/functions/_shared/finance/chatBilan.ts';
import { ECART_MIN_ETIQUETTES_PCT, LEGENDE_HYPOTHESE, LIBELLE_DEPOT, LIBELLE_FIN_PURGE, lireCalendrierBilan, moisAnnee, tableauxCalendrierBilan } from './calendrierBilan.ts';
import { buildResponseReport } from '../exports/responseExportModel.ts';

const { CopilotFinancialCard } = await import('../components/CopilotFinancialCard.tsx');

const F = new URL('./__fixtures__/bilan-calendrier-ui-1/', import.meta.url);
const lire = (nom: string) => readFileSync(new URL(nom, F), 'utf8');
type Sortie = { status: string; data: Record<string, unknown> };
const ETEINT = JSON.parse(lire('sortie-eteint.json')) as Sortie;
const ALLUME = JSON.parse(lire('sortie-allume.json')) as Sortie;
const DATEE = JSON.parse(lire('sortie-allume-datee.json')) as Sortie;
const E = { titre: 'Résidence d’essai (FICTIF)', sdp_m2: 1200, prix_vente_m2_eur: 5200, foncier_eur: 900_000, cout_travaux_eur_m2_sdp: 1900 };
const carte = (output: unknown, id = 'tc-eteint') => renderToStaticMarkup(createElement(CopilotFinancialCard as never, { call: { id, name: 'calculer_bilan_financier', status: 'success', output }, onSend: () => undefined } as never));
/** Texte lu : balises retirées, espaces (insécables compris) ramenées à une espace simple. */
const sansBalises = (h: string) => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

test('fixtures = sorties du moteur d’aujourd’hui (aucun montant écrit à la main)', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(calculerBilanProgramme(E, null, {}))), ETEINT);
  assert.deepEqual(JSON.parse(JSON.stringify(calculerBilanProgramme(E, null, { durees: true }))), ALLUME);
  assert.deepEqual(JSON.parse(JSON.stringify(calculerBilanProgramme({ ...E, date_debut_operation: '2027-01', duree_permis_mois: 8 }, null, { durees: true }))), DATEE);
});

test('ÉTEINT — rien à afficher : lecture nulle', () => {
  assert.equal(lireCalendrierBilan(ETEINT.data), null);
  for (const v of [undefined, null, 'x', 3, [], {}, { calendrier: null }, { calendrier: {}, frais_financiers_detail: {} }, { durees_supposees: ['J’ai supposé…'] }]) assert.equal(lireCalendrierBilan(v), null);
});

test('ÉTEINT — carte du bilan identique, à l’octet, au rendu d’avant ce lot (62126f1b)', () => {
  assert.equal(carte(ETEINT), lire('carte-eteint-62126f1b.html'));
});

test('ALLUMÉ puis champs retirés — la carte redevient celle sans calendrier', () => {
  const { calendrier: _c, frais_financiers_detail: _f, durees_supposees: _d, ...reste } = ALLUME.data;
  const h = carte({ ...ALLUME, data: reste });
  assert.ok(!h.includes('Calendrier de l’opération') && !h.includes('Frais financiers') && !h.includes('Jalons'));
  // Le reste de la carte allumée est la carte sans calendrier : le bloc ajouté est d'un seul tenant.
  const complet = carte(ALLUME);
  const debut = complet.indexOf('<div style="margin-top:14px"><strong');
  assert.ok(debut > 0);
  assert.ok(h.startsWith(complet.slice(0, debut)));
  assert.ok(complet.endsWith(h.slice(debut)));
});

test('ALLUMÉ — phases recopiées du moteur, positions de la frise, toutes « hypothèse » par défaut', () => {
  const a = lireCalendrierBilan(ALLUME.data)!;
  const c = a.calendrier!;
  assert.equal(c.dureeTotaleMois, 33);
  assert.equal(c.echelleMois, 33);
  assert.deepEqual(c.phases.map((p) => [p.cle, p.debutMois, p.finMois, p.dureeMois, p.hypothese]), [
    ['acquisition', 0, 3, 3, true], ['permis', 3, 9, 6, true], ['purge', 9, 12, 3, true], ['travaux', 12, 30, 18, true], ['commercialisation', 9, 33, 24, true],
  ]);
  const src = (ALLUME.data.calendrier as { phases: { libelle: string }[] }).phases;
  assert.deepEqual(c.phases.map((p) => p.libelle), src.map((p) => p.libelle));
  assert.deepEqual(c.phases.map((p) => [p.gauchePct, p.largeurPct]), [[0, 9.09], [9.09, 18.18], [27.27, 9.09], [36.36, 54.55], [27.27, 72.73]]);
  for (const p of c.phases) assert.ok(p.gauchePct >= 0 && p.gauchePct + p.largeurPct <= 100.01, p.cle);
  assert.equal(c.phases[1].periode, 'du mois 3 au mois 9');
  assert.equal(c.nbHypotheses, 5);
  assert.equal(c.dateDebut, null);
  assert.equal(c.dateFin, null);
  assert.equal(a.dureesSupposees.length, 5);
  assert.deepEqual(a.dureesSupposees, ALLUME.data.durees_supposees);
});

test('ALLUMÉ — jalons : dépôt, permis, fin de purge + acte, livraison, fin ; regroupés par mois, dans l’ordre', () => {
  const c = lireCalendrierBilan(ALLUME.data)!.calendrier!;
  assert.deepEqual(c.jalons.map((j) => [j.mois, j.libelles]), [
    [0, ['Signature de la promesse (début de l’opération)']],
    [3, [LIBELLE_DEPOT]],
    [9, ['Permis obtenu']],
    [12, [LIBELLE_FIN_PURGE, 'Acte d’acquisition du terrain', 'Démarrage des travaux']],
    [30, ['Livraison']],
    [33, ['Fin de l’opération (dernier encaissement)']],
  ]);
  assert.deepEqual(c.jalons.map((j) => j.positionPct), [0, 9.09, 27.27, 36.36, 90.91, 100]);
  // Numéros de mois écrits sous la frise : jamais deux à moins de l'écart minimal.
  const ecrits = c.jalons.filter((j) => j.etiquette).map((j) => j.positionPct);
  assert.ok(ecrits.length >= 4);
  ecrits.forEach((p, i) => { if (i) assert.ok(p - ecrits[i - 1] >= ECART_MIN_ETIQUETTES_PCT); });
});

test('ALLUMÉ, daté — dates en clair, durée donnée par l’utilisateur NON marquée « hypothèse »', () => {
  const c = lireCalendrierBilan(DATEE.data)!.calendrier!;
  assert.equal(c.dureeTotaleMois, 35);
  assert.equal(c.dateDebut, 'janvier 2027');
  assert.equal(c.dateFin, 'décembre 2029');
  const permis = c.phases.find((p) => p.cle === 'permis')!;
  assert.equal(permis.dureeMois, 8);
  assert.equal(permis.hypothese, false);
  assert.equal(permis.periode, 'avril 2027 → décembre 2027');
  assert.equal(c.nbHypotheses, 4);
  assert.deepEqual(c.jalons.map((j) => [j.mois, j.date]), [[0, 'janvier 2027'], [3, 'avril 2027'], [11, 'décembre 2027'], [14, 'mars 2028'], [32, 'septembre 2029'], [35, 'décembre 2029']]);
  assert.equal(moisAnnee('2027-13'), null);
  assert.equal(moisAnnee('janvier'), null);
  assert.equal(moisAnnee(null), null);
});

test('frais financiers — montants du moteur tels quels, taux marqué « hypothèse », un mois de permis en plus', () => {
  const f = ALLUME.data.frais_financiers_detail as Record<string, number>;
  const a = lireCalendrierBilan(ALLUME.data)!.frais!;
  assert.deepEqual(a.lignes.map((l) => [l.cle, l.montant]), [
    ['interets', f.interets_eur], ['portage', f.dont_portage_foncier_eur], ['autres', f.autres_frais_financiers_eur],
    ['total', f.total_frais_financiers_eur], ['encours', f.encours_credit_max_eur], ['mois_permis', f.cout_mois_permis_supplementaire_eur],
  ]);
  assert.equal(a.lignes[0].valeur, '83\u202f805\u00a0€');
  assert.equal(a.lignes[0].detail, 'au taux de 4\u00a0% par an (hypothèse)');
  assert.equal(a.tauxHypothese, true);
  assert.match(a.lignes[5].valeur, /^résultat réduit de /);
  assert.ok(a.methode && a.methode.startsWith('Intérêts sur l’encours réel'));
  // Taux donné par l'utilisateur : pas de mention ; coût négatif ou nul : dit sans signe trompeur ; autres frais nuls : ligne omise.
  const b = lireCalendrierBilan({ frais_financiers_detail: { ...f, taux_credit_provenance: 'utilisateur', cout_mois_permis_supplementaire_eur: -500, autres_frais_financiers_eur: 0 } })!;
  assert.equal(b.calendrier, null);
  assert.equal(b.frais!.lignes[0].detail, 'au taux de 4\u00a0% par an');
  assert.ok(!b.frais!.lignes.some((l) => l.cle === 'autres'));
  assert.equal(b.frais!.lignes.at(-1)!.valeur, 'résultat augmenté de 500\u00a0€');
  assert.equal(lireCalendrierBilan({ frais_financiers_detail: { ...f, cout_mois_permis_supplementaire_eur: 0 } })!.frais!.lignes.at(-1)!.valeur, 'résultat inchangé');
  assert.equal(lireCalendrierBilan({ frais_financiers_detail: { ...f, interets_eur: 'x' } }), null);
});

test('données illisibles — pas de frise (jamais de frise fausse), les frais lisibles restent', () => {
  const cal = ALLUME.data.calendrier as { phases: Record<string, unknown>[]; jalons: unknown[] };
  const casse = (phases: unknown) => lireCalendrierBilan({ ...ALLUME.data, calendrier: { ...cal, phases } })!;
  assert.equal(casse([]).calendrier, null);
  assert.equal(casse([...cal.phases.slice(0, 4), { ...cal.phases[4], fin_mois: 'x' }]).calendrier, null);
  assert.equal(casse([{ ...cal.phases[0], debut_mois: 5, fin_mois: 2 }]).calendrier, null);
  assert.ok(casse([]).frais);
  assert.equal(lireCalendrierBilan({ ...ALLUME.data, calendrier: { ...cal, duree_operation_mois: 0 } })!.calendrier, null);
  // Provenance non transmise : aucune mention (ni « hypothèse » ni l'inverse) ; jalon illisible ou hors frise : écarté.
  const c = lireCalendrierBilan({ calendrier: { ...cal, durees: undefined, jalons: [...cal.jalons, { libelle: 'x', mois: 'y' }, { libelle: 'Hors frise', mois: 400 }] } })!.calendrier!;
  assert.ok(c.phases.every((p) => p.hypothese === null));
  assert.equal(c.nbHypotheses, 0);
  assert.equal(c.jalons.length, 6);
});

test('ALLUMÉ — carte : frise, mention « hypothèse », jalons, encart « Frais financiers » ; accessibilité', () => {
  const h = carte(ALLUME, 'tc-allume');
  const t = sansBalises(h);
  assert.ok(t.includes('Calendrier de l’opération · 33 mois'));
  assert.equal(h.split('>hypothèse</span>').length - 1, 5);
  assert.ok(t.includes(LEGENDE_HYPOTHESE));
  for (const j of [LIBELLE_DEPOT, 'Permis obtenu', LIBELLE_FIN_PURGE, 'Acte d’acquisition du terrain', 'Livraison']) assert.ok(t.includes(j), j);
  assert.ok(t.includes('Mois 12 Fin de la purge des recours · Acte d’acquisition du terrain · Démarrage des travaux'));
  assert.ok(t.includes('Frais financiers'));
  assert.ok(t.includes('Intérêts du crédit 83 805 € au taux de 4 % par an (hypothèse)'));
  assert.ok(t.includes('dont portage du foncier'));
  assert.ok(t.includes('Un mois de permis en plus résultat réduit de'));
  assert.ok(t.includes('Durées supposées, à confirmer (5)'));
  assert.ok(!/conforme/i.test(t));
  // Dessins décoratifs masqués aux lecteurs d'écran ; phases et jalons en listes ordonnées ; frais en liste de définitions.
  assert.equal(h.split('aria-hidden="true"').length - 1, 5 + 1);
  assert.ok(h.includes('<ol aria-label="Phases de l’opération, 33 mois au total"'));
  assert.ok(/<dl[^>]*><div[^>]*><dt[^>]*>Intérêts du crédit<\/dt>/.test(h));
  // Les barres restent dans la frise (lisible sur téléphone : aucune largeur fixe en pixels au-delà des repères).
  for (const m of h.matchAll(/left:([\d.]+)%;width:([\d.]+)%/g)) assert.ok(Number(m[1]) + Number(m[2]) <= 100.01);
  assert.ok(!/(?:min-)?width:\s*(?:[2-9]\d\d|\d{4,})px/.test(h.slice(h.indexOf('Calendrier de l’opération'))));
  // Daté : une durée fournie n'est pas marquée.
  const hd = carte(DATEE, 'tc-date');
  assert.equal(hd.split('>hypothèse</span>').length - 1, 4);
  assert.ok(sansBalises(hd).includes('Calendrier de l’opération · 35 mois · janvier 2027 → décembre 2029'));
});

test('export de la réponse — tableaux « calendrier », « jalons », « frais financiers » seulement si transmis', () => {
  const reponse = (output: unknown) => ({ id: 'm1', role: 'assistant', text: 'Bilan (opération fictive).', createdAt: '2026-12-12T10:00:00Z', status: 'complete', toolCalls: [{ id: 'tc', name: 'calculer_bilan_financier', status: 'success', output }] });
  const sections = (output: unknown) => buildResponseReport({ question: 'Bilan ?', response: reponse(output) as never }, '2026-12-12T10:05:00Z').sections;
  const titres = (output: unknown) => sections(output).flatMap((s) => s.tables.map((x) => x.title));
  const avant = titres(ETEINT);
  assert.ok(!avant.some((x) => /Calendrier|Jalons|Frais financiers/.test(x)));
  const apres = titres(ALLUME);
  assert.deepEqual(apres.filter((x) => !avant.includes(x)), ['Calendrier de l’opération (33 mois)', 'Jalons de l’opération', 'Frais financiers']);
  const a = lireCalendrierBilan(ALLUME.data)!;
  const tabs = tableauxCalendrierBilan(a);
  assert.deepEqual(tabs[0].rows[1], ['Instruction et obtention du permis de construire', 3, 9, 6, 'du mois 3 au mois 9', 'hypothèse à confirmer']);
  assert.deepEqual(tabs[2].rows[0].slice(0, 2), ['Intérêts du crédit', 83805]);
  const notes = sections(ALLUME).flatMap((s) => s.notes);
  for (const d of a.dureesSupposees) assert.ok(notes.includes(d));
});
