// src/spaces/copilot/rendu/export/banqueTresorerie1.test.ts
// BANQUE-TRESORERIE-1 — plan de financement, indicateurs du comité et échéancier trimestriel du dossier de financement.
// Données FICTIVES ; le bilan est la VRAIE sortie de l'outil de bilan (moteur unique, mode programme) : aucun montant
// écrit à la main. Sous Windows : node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/banqueTresorerie1.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import JSZip from 'jszip';
import { Packer } from 'docx';
import { calculateChatBilan } from '../../../../../supabase/functions/_shared/finance/chatBilan.ts';
import { donneesProjetDepuisConversation, type DonneesProjet, type MessageProjet } from './donneesProjet.ts';
import { dossierBanqueDepuisProjet } from './dossierBanque.ts';
import {
  arrondirVersCible, libelleMois, moisDemarrage, planFinancement, POSTES_ATTENDUS_PAR_LA_BANQUE, SEUILS_COMITE, tresorerieDuBilan,
} from './dossierBanqueFinancement.ts';
import { textesDuDocument, type DocumentExport } from './documentExport.ts';
import { construirePdfDocument } from './documentExportPdf.ts';
import { construireWordDocument } from './documentExportWord.ts';

const EDITE = '2026-12-08';
const ENTREE = { titre: 'Résidence des Tilleuls (FICTIF)', sdp_m2: 1200, prix_vente_m2_eur: 5200, foncier_eur: 900000, cout_travaux_eur_m2_sdp: 1900 };
/* BANQUE-REPRISE-1 : sortie de l'outil interrupteur COPILOT_BILAN_TRESORERIE ALLUMÉ (trésorerie, postes à chiffrer et appels de fonds transmis) ; éteint = forme de main, couverte par __fixtures__/moteurMain-sortie-reference.json. */
const sortie = (e: Record<string, unknown>) => JSON.parse(JSON.stringify(calculateChatBilan(e, null, { tresorerie: true })));
const conv = (e: Record<string, unknown>): DonneesProjet => donneesProjetDepuisConversation([{ role: 'user', text: 'Dossier banque.' },
  { role: 'assistant', text: 'Bilan.', status: 'complete', createdAt: '2026-12-02T10:10:00Z', toolCalls: [{ id: 'tc-b', name: 'calculer_bilan_financier', status: 'success', output: sortie(e) }] } as MessageProjet]);
/** BANQUE-FUSION-5 : sortie RÉELLE du moteur de main b82db0de pour ENTREE (forme sans trésorerie transmise, celle des
 *  conversations déjà enregistrées) ; égalité avec la sortie actuelle dépouillée vérifiée dans banqueMoteurFront1.test.ts. */
const SORTIE_MAIN = (JSON.parse(readFileSync(new URL('./__fixtures__/moteurMain-sortie-reference.json', import.meta.url), 'utf8')) as { reference_sans_option: { entree: unknown; sortie: unknown } }).reference_sans_option;
const convMain = (): DonneesProjet => { assert.deepEqual(SORTIE_MAIN.entree, ENTREE); return donneesProjetDepuisConversation([{ role: 'user', text: 'Dossier banque.' },
  { role: 'assistant', text: 'Bilan.', status: 'complete', createdAt: '2026-12-02T10:10:00Z', toolCalls: [{ id: 'tc-b', name: 'calculer_bilan_financier', status: 'success', output: structuredClone(SORTIE_MAIN.sortie) }] } as MessageProjet]); };
const section = (d: DocumentExport, re: RegExp) => { const s = d.sections.find((x) => re.test(x.titre)); assert.ok(s, String(re)); return s!; };
const tableau = (d: DocumentExport, re: RegExp, titre: string) => {
  const t = section(d, re).elements.find((e) => e.type === 'tableau' && e.titre === titre);
  assert.ok(t && t.type === 'tableau', titre);
  return t as Extract<typeof t, { type: 'tableau' }>;
};
const ligne = (t: { lignes: readonly (readonly string[])[] }, debut: string) => { const l = t.lignes.find((x) => x[0].startsWith(debut)); assert.ok(l, debut); return l!; };
const textes0 = (d: DocumentExport) => textesDuDocument(d).join('\n');
const nb = (s: string) => Number(s.replace(/[^\d-]/g, ''));
const INTERNE = /\.(?:tsx?|mjs|json)\b|\b[a-z]+_[a-z0-9_]+\b|DEFAULT_ASSUMPTIONS|\bAlb[ée]\b|-v\d\b|BilanPromoteurPage|constructionCostRefs/;

test('rejeu du moteur : mêmes postes, CA, coût total et résultat que la sortie de l’outil ; écart = aucune trésorerie', () => {
  const p = conv(ENTREE);
  const b = p.bilan!;
  assert.equal(b.etat, 'complet');
  assert.ok(b.chiffresEntree, 'chiffres_entree relus');
  const t = tresorerieDuBilan(b);
  assert.equal(t.etat, 'ok');
  if (t.etat !== 'ok') return;
  const i = t.resultat.indicateurs;
  assert.ok(i.besoinMaxTresorerie.valeur > 0 && i.creditMaxEncours.valeur > 0);
  assert.equal(t.resultat.tresorerie.length, i.dureeOperationMois + 1);
  // Bilan altéré (foncier différent des postes transmis) : refus, aucune valeur de trésorerie.
  const altere = tresorerieDuBilan({ ...b, chiffresEntree: { ...b.chiffresEntree, foncier_eur: 950000 } });
  assert.deepEqual(altere, { etat: 'indisponible', motif: 'le calcul de trésorerie ne reproduit pas exactement le bilan transmis' });
  assert.equal(tresorerieDuBilan({ ...b, chiffresEntree: null }).etat, 'indisponible');
});

test('projet complet : plan de financement sourcé, échéancier trimestriel = totaux du moteur, jamais « conforme »', () => {
  const p = conv(ENTREE);
  const b = p.bilan!;
  const d = dossierBanqueDepuisProjet(p, EDITE);
  assert.equal(d.sections.length, 12);
  assert.equal(section(d, /^7\./).titre, '7. Bilan promoteur et plan de financement');
  // Emplois = coût total par nature du bilan.
  const emplois = tableau(d, /^7\./, 'Plan de financement — emplois (coût total HT par nature)');
  assert.equal(emplois.lignes.slice(0, -1).reduce((s, l) => s + nb(l[1]), 0), b.coutTotal);
  assert.equal(nb(emplois.lignes.at(-1)![1]), b.coutTotal);
  // Ressources : chaque valeur renseignée a une source.
  const t = tresorerieDuBilan(b);
  assert.equal(t.etat, 'ok');
  if (t.etat !== 'ok') return;
  const i = t.resultat.indicateurs;
  const res = tableau(d, /^7\./, 'Plan de financement — ressources et besoin de trésorerie');
  for (const l of res.lignes) { assert.ok(l[2].trim().length > 3, `source de « ${l[0]} »`); assert.notEqual(l[2], '—'); }
  assert.equal(nb(ligne(res, 'Besoin maximal de trésorerie')[1]), Math.round(i.besoinMaxTresorerie.valeur));
  assert.equal(nb(ligne(res, 'Crédit d’accompagnement — encours maximal')[1]), Math.round(i.creditMaxEncours.valeur));
  assert.equal(nb(ligne(res, 'Frais financiers totaux')[1]), b.totauxSections.financier);
  assert.match(ligne(res, 'Fonds propres apportés')[1], /^non renseignés/); // accord autorisé par Albé (08/12, 18 h 20)
  assert.match(ligne(res, 'Taux du crédit')[2], /^\[H\]/);
  assert.match(ligne(res, 'TRI de l’opération')[1], /^-?\d+(,\d)? %$/);
  assert.match(ligne(res, 'Préventes exigées')[2], /non modélisées/);
  // Indicateurs du comité : ratios du code, seuils non validés = sans jugement.
  const ind = tableau(d, /^7\./, 'Indicateurs du comité de crédit');
  assert.equal(ligne(ind, 'Résultat / coût total')[1], `${String(Math.round(b.resultat! / b.coutTotal! * 1000) / 10).replace('.', ',')} %`);
  assert.equal(ligne(ind, 'Besoin maximal de trésorerie / coût total')[3], 'seuil non défini — présenté sans jugement');
  assert.equal(ligne(ind, 'Fonds propres / prix de revient')[1], 'non renseignés'); // accord autorisé par Albé (08/12, 18 h 20)
  assert.deepEqual(ligne(ind, 'Marge / chiffre d’affaires HT').slice(3), ['seuil de vigilance Mimmoza : alerte en dessous de 8 %', b.margePct! < 8 ? 'sous le seuil de vigilance' : 'au-delà du seuil de vigilance']);
  assert.deepEqual(ligne(ind, 'Pré-commercialisation / CA TTC').slice(1, 5), ['non renseignée', 'non modélisée par le moteur ; taux déclaré non renseigné', 'seuil de vigilance Mimmoza : alerte en dessous de 40 %', '—']);
  // Échéancier : Σ trimestres affichés = ligne Total = totaux du moteur.
  const ech = tableau(d, /^9\./, 'Échéancier de trésorerie par trimestre (HT)');
  const corps = ech.lignes.slice(0, -1), total = ech.lignes.at(-1)!;
  assert.equal(corps.length, Math.ceil(t.resultat.tresorerie.length / 3));
  for (let c = 1; c <= 6; c++) assert.equal(corps.reduce((s, l) => s + nb(l[c]), 0), nb(total[c]), `colonne ${ech.tete[c]}`);
  assert.equal(nb(total[1]), b.caHt);
  assert.equal(nb(total[2]) + nb(total[3]), b.coutTotal);
  assert.equal(nb(total[3]), b.totauxSections.financier);
  assert.equal(nb(total[5]), nb(total[6]), 'crédit entièrement remboursé');
  const somme = (k: 'encaissements' | 'decaissementsOperation' | 'fraisFinanciers') => t.resultat.tresorerie.reduce((s, m) => s + m[k], 0);
  assert.ok(Math.abs(somme('encaissements') - nb(total[1])) <= 1);
  assert.ok(Math.abs(somme('decaissementsOperation') - nb(total[2])) <= 1);
  assert.ok(Math.abs(somme('fraisFinanciers') - nb(total[3])) <= 1);
  assert.equal(nb(corps.at(-1)![7]), 0, 'encours nul en fin d’opération');
  const pf = planFinancement(b, 'source', {});
  assert.equal(pf.echeancier?.controle.ok, true);
  // Phases : durées du moteur, mois relatifs.
  const ph = tableau(d, /^9\./, 'Phases de l’opération');
  assert.deepEqual(ligne(ph, 'Travaux').slice(1, 3), ['18 mois', 'mois 13 à mois 30']);
  assert.match(ligne(ph, 'Travaux')[3], /^\[H\]/);
  assert.equal(ligne(ph, 'Livraison')[2], 'mois 31');
  // Vigilance : financement porté par le crédit ; aucun seuil inventé.
  const vig = section(d, /^11\./).elements.flatMap((e) => (e.type === 'puces' ? e.items : []));
  assert.ok(vig.some((v) => /aucun apport en fonds propres saisi .* \[H\]/.test(v)));
  // Marge 4,8 % < 8 % : vigilance ; seuils non décidés : aucune autre.
  assert.ok(vig.some((v) => /^Indicateurs : marge de 4,8 % du CA HT, en dessous du seuil de vigilance Mimmoza de 8 %\.$/.test(v)));
  assert.equal(vig.filter((v) => /^Indicateurs :/.test(v)).length, 1);
  // Postes attendus par un banquier, à 0 € : signalés sans valeur.
  for (const n of ['Garantie financière d’achèvement', 'Commission d’engagement', 'Frais bancaires', 'Frais de structure']) assert.ok(vig.includes(`Bilan : ${n} — poste à 0 € dans le bilan — à chiffrer.`), n);
  assert.doesNotMatch(textes0(d), /norme bancaire/i);
  const textes = textesDuDocument(d).join('\n');
  assert.doesNotMatch(textes, /\bconformes?\b/i);
  assert.doesNotMatch(textes, INTERNE);
  assert.match(textes, /date de démarrage non renseignée/);
  // Section 12 inchangée par cette mission.
  assert.ok(!d.manques.some((m) => /Plan de financement|Trésorerie de l’opération|Apport en fonds propres et plafond/.test(m)));
});

test('apport, marge cible et logements sociaux du porteur : fonds propres et TRI des fonds propres du moteur', () => {
  const p = conv({ ...ENTREE, fonds_propres_eur: 400000, marge_cible_pct: 8, part_lls_pct: 25, prix_lls_m2_ht_eur: 2600 });
  const b = p.bilan!;
  const d = dossierBanqueDepuisProjet(p, EDITE);
  const res = tableau(d, /^7\./, 'Plan de financement — ressources et besoin de trésorerie');
  assert.equal(nb(ligne(res, 'Fonds propres apportés')[1]), 400000);
  assert.match(ligne(res, 'TRI des fonds propres')[1], /^-?\d+(,\d)? %$/);
  const ind = tableau(d, /^7\./, 'Indicateurs du comité de crédit');
  const rFp = Math.round(400000 / b.coutTotal! * 1000) / 10;
  assert.equal(ligne(ind, 'Fonds propres / prix de revient')[1], `${String(rFp).replace('.', ',')} %`);
  assert.equal(ligne(ind, 'Marge / chiffre d’affaires HT')[3], 'seuil de vigilance Mimmoza : alerte en dessous de 8 % ; marge cible du porteur : 8 %');
  const ech = tableau(d, /^9\./, 'Échéancier de trésorerie par trimestre (HT)');
  assert.equal(nb(ech.lignes.at(-1)![4]), 400000);
  assert.equal(nb(ech.lignes.at(-1)![1]), b.caHt);
  const vig = section(d, /^11\./).elements.flatMap((e) => (e.type === 'puces' ? e.items : []));
  if ((b.resultat ?? 0) < 0) assert.ok(vig.some((v) => /TRI de l’opération négatif/.test(v)));
  assert.equal(vig.some((v) => /^Indicateurs : fonds propres de .* du prix de revient, en dessous du seuil de vigilance Mimmoza de 10 %\.$/.test(v)), rFp < 10);
});

test('sans dateDemarrage : mois relatifs ; avec : dates calendaires ; date illisible : mois relatifs', () => {
  assert.equal(moisDemarrage('2027-03'), '2027-03');
  assert.equal(moisDemarrage('2027-03-15'), '2027-03');
  for (const x of ['2027-13', 'mars 2027', '', null, undefined]) assert.equal(moisDemarrage(x), null, String(x));
  assert.equal(libelleMois(0, null), 'mois 1');
  assert.equal(libelleMois(10, '2027-03'), 'janvier 2028');
  const p = conv(ENTREE);
  const sans = dossierBanqueDepuisProjet(p, EDITE);
  const avec = dossierBanqueDepuisProjet(p, EDITE, { dateDemarrage: '2027-03' });
  const illisible = dossierBanqueDepuisProjet(p, EDITE, { dateDemarrage: '2027-13' });
  const echSans = tableau(sans, /^9\./, 'Échéancier de trésorerie par trimestre (HT)');
  const echAvec = tableau(avec, /^9\./, 'Échéancier de trésorerie par trimestre (HT)');
  assert.equal(echSans.lignes[0][0], 'T1 (mois 1 à 3)');
  assert.equal(echAvec.lignes[0][0], 'T1 (03/2026 à 05/2026)'); // D3 : 2027-03 = démarrage des travaux (mois 13)
  assert.deepEqual(echAvec.lignes.map((l) => l.slice(1)), echSans.lignes.map((l) => l.slice(1)), 'mêmes montants');
  assert.deepEqual(tableau(illisible, /^9\./, 'Échéancier de trésorerie par trimestre (HT)').lignes, echSans.lignes);
  const ph = tableau(avec, /^9\./, 'Phases de l’opération');
  assert.equal(ligne(ph, 'Travaux')[2], 'mars 2027 à août 2028'); // D3
  assert.match(textesDuDocument(avec).join('\n'), /mois 1 = mars 2026/); // D3
  assert.doesNotMatch(textesDuDocument(sans).join('\n'), /\b20(2[7-9]|3\d)\b/);
});

test('projet incomplet : aucun montant, plan de financement et planning « non renseignés »', () => {
  const p = conv({ sdp_m2: 800, foncier_eur: 400000 });
  assert.equal(p.bilan?.etat, 'partiel');
  const d = dossierBanqueDepuisProjet(p, EDITE, { dateDemarrage: '2027-03' });
  const textes = textesDuDocument(d).join('\n');
  assert.doesNotMatch(textes, /\d\s?€/);
  assert.match(textes, /Plan de financement \(fonds propres, crédit, besoin de trésorerie, TRI\) : non renseigné/);
  assert.ok(section(d, /^9\./).elements.some((e) => e.type === 'paragraphe' && e.texte === 'Planning : non renseigné.'));
  assert.ok(!section(d, /^9\./).elements.some((e) => e.type === 'tableau'));
  assert.doesNotMatch(textes, /\bconformes?\b/i);
  // Aucun bilan du tout.
  const vide = dossierBanqueDepuisProjet(donneesProjetDepuisConversation([{ role: 'user', text: 'x' }]), EDITE);
  assert.doesNotMatch(textesDuDocument(vide).join('\n'), /\d\s?€/);
});

test('bilan sans données d’entrée transmises : emplois et marge seulement, section 9 inchangée', () => {
  // BANQUE-FUSION-5 : sortie SANS trésorerie transmise (moteur de main, conversations enregistrées) : cas d'origine.
  const p = convMain();
  const d = dossierBanqueDepuisProjet({ ...p, bilan: { ...p.bilan!, chiffresEntree: null } }, EDITE);
  assert.ok(section(d, /^7\./).elements.some((e) => e.type === 'paragraphe' && /non renseignés \(données d’entrée du bilan non transmises\)/.test(e.texte)));
  assert.equal(nb(ligne(tableau(d, /^7\./, 'Plan de financement — emplois (coût total HT par nature)'), 'Total')[1]), p.bilan!.coutTotal);
  assert.equal(ligne(tableau(d, /^7\./, 'Indicateurs du comité de crédit'), 'Besoin maximal')[1], 'non renseigné'); // accord autorisé par Albé (08/12, 18 h 20)
  assert.equal(ligne(tableau(d, /^7\./, 'Indicateurs du comité de crédit'), 'Fonds propres / prix de revient')[1], 'non renseignés'); // accord autorisé par Albé (08/12, 18 h 20)
  const t9 = section(d, /^9\./).elements.find((e) => e.type === 'tableau');
  assert.ok(t9 && t9.type === 'tableau' && t9.tete.join('|') === 'Phase|Durée|Source', 'tableau des durées d’origine');
  // BANQUE-FUSION-5 : sortie actuelle (trésorerie TRANSMISE par l'outil) sans données d'entrée : valeurs transmises, dites
  // non contrôlées par recalcul ; section 9 : même tableau des durées d'origine (aucun mois rejoué).
  const pa = conv(ENTREE);
  const da = dossierBanqueDepuisProjet({ ...pa, bilan: { ...pa.bilan!, chiffresEntree: null } }, EDITE);
  assert.ok(section(da, /^7\./).elements.some((e) => e.type === 'paragraphe' && /contrôle par recalcul non effectué \(données d’entrée du bilan non transmises\)/.test(e.texte)));
  assert.equal(nb(ligne(tableau(da, /^7\./, 'Plan de financement — ressources et besoin de trésorerie'), 'Besoin maximal de trésorerie')[1]), pa.bilan!.tresorerieOutil!.besoin_max_tresorerie_eur);
  const t9a = section(da, /^9\./).elements.find((e) => e.type === 'tableau');
  assert.ok(t9a && t9a.type === 'tableau' && t9a.tete.join('|') === 'Phase|Durée|Source');
});

test('arrondi des trimestres : somme exacte ; seuils du comité (décision du 08/12/2026)', () => {
  assert.deepEqual(arrondirVersCible([0.4, 0.4, 0.4], 1), { montants: [1, 0, 0], ajuste: true });
  assert.deepEqual(arrondirVersCible([1.6, 1.6], 3), { montants: [1, 2], ajuste: true });
  assert.deepEqual(arrondirVersCible([2.2, 0.9, 3.45], 7), { montants: [2, 1, 4], ajuste: true });
  assert.equal(arrondirVersCible([10, 10], 50).ajuste, false);
  // Décision d'Albé du 08/12/2026 : 8 %, 10 %, 40 % ; les autres seuils restent non définis.
  assert.deepEqual({ ...SEUILS_COMITE }, { margeSurCaHtMinPct: 8, fondsPropresSurPrixRevientMinPct: 10, preCommercialisationSurCaTtcMinPct: 40,
    resultatSurCoutTotalMinPct: null, besoinMaxSurCoutTotalMaxPct: null, creditMaxSurCoutTotalMaxPct: null });
  assert.equal(POSTES_ATTENDUS_PAR_LA_BANQUE.length, 4);
});

test('PDF et Word : nouveaux tableaux rendus (en-têtes, euros)', async () => {
  const d = dossierBanqueDepuisProjet(conv(ENTREE), EDITE, { dateDemarrage: '2027-03' });
  const pdf = construirePdfDocument(d);
  assert.ok(pdf.getNumberOfPages() >= 5);
  const xml = await (await JSZip.loadAsync(await Packer.toBuffer(construireWordDocument(d)))).file('word/document.xml')!.async('string');
  for (const t of ['Plan de financement — ressources et besoin de trésorerie', 'Indicateurs du comité de crédit', 'Échéancier de trésorerie par trimestre (HT)', 'Encours fin', 'T1 (03/2026 à 05/2026)']) assert.ok(xml.includes(t), t); // D3
  assert.ok(/\d[ \u00a0]€/.test(xml)); // espace insécable (BANQUE-FORME-1), autorisé par Albé (08/12, 18 h 20)
});
