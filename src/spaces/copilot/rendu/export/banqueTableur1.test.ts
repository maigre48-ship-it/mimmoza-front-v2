// src/spaces/copilot/rendu/export/banqueTableur1.test.ts
// BANQUE-TABLEUR-1 — classeur Excel « Dossier banque — bilan et trésorerie » et vigilance des appels de fonds VEFA.
// Données FICTIVES ; le bilan est la VRAIE sortie de l'outil de bilan (moteur unique, mode programme) : aucun montant
// écrit à la main. Les formules du classeur sont RECALCULÉES ici (petit évaluateur : SUM, MIN, + − × ÷, références,
// y compris vers un autre onglet) sans lire les valeurs en cache, puis comparées aux totaux du moteur.
// Sous Windows : node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/banqueTableur1.test.ts
// Exemple de classeur : poser BANQUE_TABLEUR_EXEMPLE=<chemin.xlsx> avant la commande (facultatif).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import ExcelJS from 'exceljs';
import { calculateChatBilan } from '../../../../../supabase/functions/_shared/finance/chatBilan.ts';
import { donneesProjetDepuisConversation, type DonneesProjet, type MessageProjet } from './donneesProjet.ts';
import { dossierBanqueDepuisProjet } from './dossierBanque.ts';
import { textesDuDocument } from './documentExport.ts';
import {
  controleAppelsFondsVefa, planFinancement, PLAFONDS_VEFA_R261_14, tresorerieDuBilan, tresorerieMensuelle, VIGILANCE_VEFA_JALONS, vigilanceVefaOutil,
} from './dossierBanqueFinancement.ts';
import {
  construireClasseurBilanTresorerie, FORMAT_EUR, nomFichierBilanTresorerie, ONGLETS, TEXTE_BILAN_INDISPONIBLE, TEXTE_TRESORERIE_INDISPONIBLE,
} from './bilanTresorerieExcel.ts';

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
const INTERDITS = /\bconformes?\b|\bconformité\b|\bpurgée?s?\b|norme bancaire/i;
const INTERNE = /\.(?:tsx?|mjs|json)\b|\b[a-z]+_[a-z0-9_]+\b|DEFAULT_ASSUMPTIONS|\bAlb[ée]\b|-v\d\b|BilanPromoteurPage|constructionCostRefs|moteur de bilan/;

/** Classeur écrit puis relu (comme Excel le recevra). */
async function relire(d: DonneesProjet, options = {}) {
  const r = construireClasseurBilanTresorerie(d, EDITE, options);
  const buffer = await r.classeur.xlsx.writeBuffer();
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer as ArrayBuffer);
  return { ...r, wb, buffer };
}

/* ── Évaluateur de formules (sous-ensemble utilisé par le classeur) ── */
function evaluer(wb: ExcelJS.Workbook, feuille: string, adr: string, pile: string[] = []): number {
  const cle = `${feuille}!${adr}`;
  assert.ok(!pile.includes(cle), `référence circulaire ${cle}`);
  const s = wb.getWorksheet(feuille);
  assert.ok(s, `onglet ${feuille}`);
  const v = s!.getCell(adr).value as unknown;
  if (typeof v === 'number') return v;
  if (v === null || v === undefined) return 0;
  if (typeof v === 'object' && v !== null && 'formula' in v) return calculer(wb, feuille, String((v as { formula: string }).formula), [...pile, cle]);
  assert.fail(`${cle} : valeur non numérique ${JSON.stringify(v)}`);
}
const colNum = (c: string) => [...c].reduce((n, x) => n * 26 + x.charCodeAt(0) - 64, 0);
const colLettre = (n: number) => { let s = ''; for (let x = n; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(65 + ((x - 1) % 26)) + s; return s; };
function plage(wb: ExcelJS.Workbook, feuille: string, de: string, a: string, pile: string[]): number[] {
  const [, c1, l1] = /^([A-Z]+)(\d+)$/.exec(de)!, [, c2, l2] = /^([A-Z]+)(\d+)$/.exec(a)!;
  const out: number[] = [];
  for (let c = colNum(c1); c <= colNum(c2); c++) for (let l = Number(l1); l <= Number(l2); l++) out.push(evaluer(wb, feuille, `${colLettre(c)}${l}`, pile));
  return out;
}
function calculer(wb: ExcelJS.Workbook, feuille: string, f: string, pile: string[]): number {
  const toks = f.match(/'[^']+'!\$?[A-Z]+\$?\d+(?::\$?[A-Z]+\$?\d+)?|\$?[A-Z]+\$?\d+(?::\$?[A-Z]+\$?\d+)?|SUM|MIN|\d+(?:\.\d+)?|[-+*/(),]/g) ?? [];
  assert.equal(toks.join('').replace(/\s/g, ''), f.replace(/\s/g, ''), `formule non prise en charge : ${f}`);
  let i = 0;
  const listeArgs = (): number[] => {
    assert.equal(toks[i++], '(');
    const vals: number[] = [];
    for (;;) {
      const t = toks[i];
      if (t && /:/.test(t) && !/^[-+*/(),]$/.test(t)) { i++; const m = /^(?:'([^']+)'!)?\$?([A-Z]+)\$?(\d+):\$?([A-Z]+)\$?(\d+)$/.exec(t)!; vals.push(...plage(wb, m[1] ?? feuille, `${m[2]}${m[3]}`, `${m[4]}${m[5]}`, pile)); }
      else vals.push(somme());
      const sep = toks[i++];
      if (sep === ')') return vals;
      assert.equal(sep, ',');
    }
  };
  const facteur = (): number => {
    const t = toks[i++];
    if (t === '-') return -facteur();
    if (t === '(') { const v = somme(); assert.equal(toks[i++], ')'); return v; }
    if (t === 'SUM') return listeArgs().reduce((a, b) => a + b, 0);
    if (t === 'MIN') return Math.min(...listeArgs());
    if (/^\d/.test(t)) return Number(t);
    const m = /^(?:'([^']+)'!)?\$?([A-Z]+)\$?(\d+)$/.exec(t);
    assert.ok(m, `jeton ${t}`);
    return evaluer(wb, m![1] ?? feuille, `${m![2]}${m![3]}`, pile);
  };
  const produit = (): number => { let v = facteur(); while (toks[i] === '*' || toks[i] === '/') { const o = toks[i++]; const w = facteur(); v = o === '*' ? v * w : v / w; } return v; };
  const somme = (): number => { let v = produit(); while (toks[i] === '+' || toks[i] === '-') { const o = toks[i++]; const w = produit(); v = o === '+' ? v + w : v - w; } return v; };
  const v = somme();
  assert.equal(i, toks.length, `fin de formule : ${f}`);
  return v;
}
const textesClasseur = (wb: ExcelJS.Workbook) => wb.worksheets.flatMap((s) => { const out: string[] = []; s.eachRow((r) => r.eachCell((c) => { if (typeof c.value === 'string') out.push(c.value); })); return out; }).join('\n');
const cellulesNumeriques = (wb: ExcelJS.Workbook) => wb.worksheets.flatMap((s) => { const out: string[] = []; s.eachRow((r) => r.eachCell((c) => { const v = c.value as unknown; if (typeof v === 'number' || v instanceof Date || (typeof v === 'object' && v !== null && 'formula' in v)) out.push(`${s.name}!${c.address}`); })); return out; });

test('projet complet : cinq onglets, montants en nombres, formules recalculées = totaux du moteur, total des mois = totaux', async () => {
  const p = conv(ENTREE);
  const b = p.bilan!;
  const { wb, plan, tresorerie: t } = await relire(p);
  assert.deepEqual(wb.worksheets.map((s) => s.name), ['Synthèse', 'Bilan', 'Trésorerie mensuelle', 'Trimestres', 'Hypothèses et sources']);
  assert.equal(t.etat, 'ok');
  if (t.etat !== 'ok') return;
  // ── Bilan : CA, coût total, résultat et totaux par nature recalculés = sortie de l'outil ──
  assert.equal(evaluer(wb, ONGLETS.bilan, plan.bilan.caHt!), b.caHt);
  assert.equal(evaluer(wb, ONGLETS.bilan, plan.bilan.coutTotal!), b.coutTotal);
  assert.equal(evaluer(wb, ONGLETS.bilan, plan.bilan.resultat!), b.resultat);
  assert.ok(Math.abs(evaluer(wb, ONGLETS.bilan, plan.bilan.marge!) * 100 - b.margePct!) < 0.05);
  assert.deepEqual(Object.keys(plan.bilan.natures).sort(), Object.keys(b.totauxSections).sort());
  for (const [k, adr] of Object.entries(plan.bilan.natures)) assert.equal(evaluer(wb, ONGLETS.bilan, adr), b.totauxSections[k], `nature ${k}`);
  assert.equal(typeof wb.getWorksheet(ONGLETS.bilan)!.getCell(plan.bilan.caHt!).value, 'object'); // formule
  // ── Trésorerie mensuelle : une ligne par mois du moteur, montants = nombres au format monétaire ──
  const r = tresorerieDuBilan(b);
  assert.equal(r.etat, 'ok');
  if (r.etat !== 'ok') return;
  const moteur = r.resultat.tresorerie;
  const pt = plan.tresorerie!;
  const T = wb.getWorksheet(ONGLETS.tresorerie)!;
  assert.equal(pt.derniereLigne - pt.premiereLigne + 1, moteur.length);
  const C = pt.colonnes;
  for (let l = pt.premiereLigne; l <= pt.derniereLigne; l++) {
    for (const k of ['encaissements', 'apports', 'tirages', 'remboursements', 'interets', 'fraisHorsInterets', 'encoursFin', 'tresorerieFin', ...t.natures!.map((n) => `nature:${n.cle}`)]) {
      const c = T.getCell(`${C[k]}${l}`);
      assert.equal(typeof c.value, 'number', `${k}${l}`);
      assert.equal(c.numFmt, FORMAT_EUR);
    }
    // Décaissements du mois (formule = somme des natures) ≈ total mensuel du moteur (arrondis à l'euro par nature).
    const i = l - pt.premiereLigne;
    assert.ok(Math.abs(evaluer(wb, ONGLETS.tresorerie, `${C.decaissements}${l}`) - moteur[i].decaissementsOperation) <= t.natures!.length, `décaissements mois ${i + 1}`);
    assert.ok(Math.abs((T.getCell(`${C.encaissements}${l}`).value as number) - moteur[i].encaissements) <= 1);
    assert.ok(Math.abs((T.getCell(`${C.encoursFin}${l}`).value as number) - moteur[i].encoursCredit) <= 0.5);
  }
  // Totaux : formules SUM recalculées = totaux du bilan / du moteur, et = somme des mois.
  const fin = b.totauxSections.financier;
  const tot = (k: string) => evaluer(wb, ONGLETS.tresorerie, `${C[k]}${pt.ligneTotal}`);
  const sommeMois = (k: string) => { let s = 0; for (let l = pt.premiereLigne; l <= pt.derniereLigne; l++) s += evaluer(wb, ONGLETS.tresorerie, `${C[k]}${l}`); return s; };
  assert.equal(tot('encaissements'), b.caHt);
  assert.equal(tot('decaissements'), b.coutTotal! - fin);
  assert.equal(tot('fraisHorsInterets') + tot('interets'), fin);
  assert.equal(tot('interets'), b.postes.find((x) => /^Intérêts sur l/.test(x.label))!.montant_eur);
  assert.equal(tot('tirages'), Math.round(moteur.reduce((s, m) => s + m.tirageCredit, 0)));
  assert.equal(tot('tirages'), tot('remboursements'));
  for (const n of t.natures!) assert.equal(tot(`nature:${n.cle}`), b.totauxSections[n.cle], `total ${n.cle}`);
  for (const k of ['encaissements', 'decaissements', 'fraisHorsInterets', 'interets', 'apports', 'tirages', 'remboursements', 'distributions', ...t.natures!.map((n) => `nature:${n.cle}`)]) assert.equal(sommeMois(k), tot(k), `Σ mois ${k}`);
  assert.equal(tot('encaissements') - tot('decaissements') - tot('fraisHorsInterets') - tot('interets'), b.resultat);
  // Besoin maximal recalculé (plus bas du cumul) ≈ besoin maximal du moteur (arrondis mensuels).
  assert.ok(Math.abs(evaluer(wb, ONGLETS.tresorerie, pt.besoinMax!) - r.resultat.indicateurs.besoinMaxTresorerie.valeur) <= moteur.length);
  assert.equal(t.controle.ok, true);
  // Mois relatifs (aucune date déclarée).
  assert.equal(T.getCell(`B${pt.premiereLigne}`).value, 'mois 1');
  assert.equal(T.getCell(`B${pt.derniereLigne}`).value, `mois ${moteur.length}`);
  // ── Trimestres : sommes des mois (formules vers l'onglet mensuel), totaux = moteur ──
  const pq = plan.trimestres!;
  assert.equal(pq.derniereLigne - pq.premiereLigne + 1, Math.ceil(moteur.length / 3));
  assert.match(String((wb.getWorksheet(ONGLETS.trimestres)!.getCell(`B${pq.premiereLigne}`).value as { formula: string }).formula), /^SUM\('Trésorerie mensuelle'!/);
  assert.equal(evaluer(wb, ONGLETS.trimestres, `${pq.colonnes.encaissements}${pq.ligneTotal}`), b.caHt);
  assert.equal(evaluer(wb, ONGLETS.trimestres, `${pq.colonnes.decaissements}${pq.ligneTotal}`), b.coutTotal! - fin);
  assert.equal(evaluer(wb, ONGLETS.trimestres, `${pq.colonnes.tirages}${pq.ligneTotal}`), tot('tirages'));
  // ── Synthèse : chiffres clés liés au Bilan ; seuils de vigilance Mimmoza ──
  const S = wb.getWorksheet(ONGLETS.synthese)!;
  let ligneCa = 0; S.eachRow((row, n) => { if (row.getCell(1).value === 'Chiffre d’affaires HT') ligneCa = n; });
  assert.equal(evaluer(wb, ONGLETS.synthese, `B${ligneCa}`), b.caHt);
  const textes = textesClasseur(wb);
  assert.match(textes, /seuil de vigilance Mimmoza : alerte en dessous de 8 %/);
  assert.match(textes, /seuil non défini — présenté sans jugement/);
  // BANQUE-FUSION-5 : contrôle VEFA transmis par l'outil (BANQUE-MOTEUR-1) → son texte ; sortie du moteur de main → texte d'avant.
  assert.ok(textes.includes(vigilanceVefaOutil(b.appelsFondsVefa!)));
  assert.ok(!textes.includes(VIGILANCE_VEFA_JALONS));
  assert.ok(textesClasseur((await relire(convMain())).wb).includes(VIGILANCE_VEFA_JALONS));
  assert.match(textes, /35 % du prix/);
  assert.doesNotMatch(textes, INTERDITS);
  assert.doesNotMatch(textes, INTERNE);
  assert.match(nomFichierBilanTresorerie(p, EDITE), /^dossier-banque-bilan-tresorerie-residence-des-tilleuls-fictif-2026-12-08\.xlsx$/);
});

test('dates réelles si la date de démarrage des travaux est déclarée, mois relatifs sinon', async () => {
  const p = conv(ENTREE);
  const { wb, plan, tresorerie: t, buffer } = await relire(p, { pieces: { dateDemarrage: '2027-09-15' } });
  // Exemple de classeur (données FICTIVES, dates réelles) : seulement si BANQUE_TABLEUR_EXEMPLE est posé.
  if (process.env.BANQUE_TABLEUR_EXEMPLE) writeFileSync(process.env.BANQUE_TABLEUR_EXEMPLE, new Uint8Array(buffer as ArrayBuffer));
  assert.equal(t.etat, 'ok');
  if (t.etat !== 'ok') return;
  const pt = plan.tresorerie!;
  const T = wb.getWorksheet(ONGLETS.tresorerie)!;
  const debTrav = t.mois.findIndex((m) => m.avancementTravauxPct > 0);
  assert.ok(debTrav > 0);
  const c = T.getCell(`B${pt.premiereLigne + debTrav}`);
  assert.ok(c.value instanceof Date, 'date réelle');
  assert.equal((c.value as Date).toISOString().slice(0, 10), '2027-09-01');
  assert.equal(c.numFmt, 'mmmm yyyy');
  assert.equal(t.origineDate, 'declaree');
  assert.match(String(T.getCell('A2').value), /^Mois réels : premier mois des travaux = date prévue de démarrage des travaux déclarée/);
  // Mois 1 = remontée des phases antérieures.
  assert.equal(t.mois[0].date, t.debutOperation);
  // Sans date : mois relatifs.
  const rel = tresorerieMensuelle(p.bilan, {});
  assert.equal(rel.etat === 'ok' && rel.mois[0].date, null);
  assert.equal(rel.etat === 'ok' && rel.mois[0].libelle, 'mois 1');
});

test('projet incomplet ou sans bilan : aucun chiffre, onglets « non renseignée »', async () => {
  for (const d of [conv({ sdp_m2: 800, foncier_eur: 400000 }), donneesProjetDepuisConversation([{ role: 'user', text: 'x' }])]) {
    const { wb, tresorerie: t } = await relire(d, { dateDemarrage: '2027-03' });
    assert.equal(t.etat, 'indisponible');
    assert.deepEqual(wb.worksheets.map((s) => s.name), ['Synthèse', 'Bilan', 'Trésorerie mensuelle', 'Trimestres', 'Hypothèses et sources']);
    assert.deepEqual(cellulesNumeriques(wb), [], 'aucun chiffre');
    assert.match(String(wb.getWorksheet(ONGLETS.tresorerie)!.getCell('A4').value), new RegExp(`^${TEXTE_TRESORERIE_INDISPONIBLE}`));
    assert.equal(wb.getWorksheet(ONGLETS.bilan)!.getCell('A4').value, TEXTE_BILAN_INDISPONIBLE);
    const textes = textesClasseur(wb);
    assert.doesNotMatch(textes, /\d\s?€/);
    assert.doesNotMatch(textes, INTERDITS);
    // Pas de vigilance VEFA sans calcul de trésorerie.
    assert.ok(!planFinancement(d.bilan, 'calcul Mimmoza').vigilance.includes(VIGILANCE_VEFA_JALONS));
  }
});

test('écart de contrôle : bilan chiffré, trésorerie « non renseignée » sans aucun chiffre', async () => {
  // BANQUE-FUSION-5 : sortie SANS trésorerie transmise (moteur de main, conversations enregistrées) : cas d'origine.
  const p = convMain();
  const altere: DonneesProjet = { ...p, bilan: { ...p.bilan!, chiffresEntree: { ...p.bilan!.chiffresEntree, foncier_eur: 950000 } } };
  const { wb, plan, tresorerie: t } = await relire(altere);
  assert.deepEqual(t, { etat: 'indisponible', motif: 'le calcul de trésorerie ne reproduit pas exactement le bilan transmis' });
  assert.equal(evaluer(wb, ONGLETS.bilan, plan.bilan.coutTotal!), p.bilan!.coutTotal);
  for (const f of [ONGLETS.tresorerie, ONGLETS.trimestres]) {
    assert.deepEqual(cellulesNumeriques(wb).filter((x) => x.startsWith(`${f}!`)), [], f);
    assert.match(String(wb.getWorksheet(f)!.getCell('A4').value), /^Trésorerie mensuelle : non renseignée — bilan incomplet ou écart de contrôle \(le calcul de trésorerie ne reproduit pas/);
  }
  // BANQUE-FUSION-5 : sortie actuelle (trésorerie transmise) avec les mêmes données d'entrée altérées : les indicateurs
  // TRANSMIS restent (synthèse), aucun mois rejoué n'est repris : onglets mensuels sans aucun chiffre.
  const pa = conv(ENTREE);
  const r2 = await relire({ ...pa, bilan: { ...pa.bilan!, chiffresEntree: { ...pa.bilan!.chiffresEntree, foncier_eur: 950000 } } });
  assert.equal(r2.tresorerie.etat, 'indisponible');
  if (r2.tresorerie.etat === 'indisponible') {
    assert.equal(r2.tresorerie.indicateurs?.origine, 'outil');
    assert.equal(r2.tresorerie.indicateurs?.besoinMax, pa.bilan!.tresorerieOutil!.besoin_max_tresorerie_eur);
    assert.equal(r2.tresorerie.motif, 'détail mensuel non transmis avec le bilan (le calcul de trésorerie ne reproduit pas exactement le bilan transmis)');
  }
  assert.equal(evaluer(r2.wb, ONGLETS.bilan, r2.plan.bilan.coutTotal!), pa.bilan!.coutTotal);
  for (const f of [ONGLETS.tresorerie, ONGLETS.trimestres]) {
    assert.deepEqual(cellulesNumeriques(r2.wb).filter((x) => x.startsWith(`${f}!`)), [], f);
    assert.match(String(r2.wb.getWorksheet(f)!.getCell('A4').value), /^Trésorerie mensuelle : non renseignée/);
  }
});

test('appels de fonds VEFA : plafond de 95 % tenu, jalons fondations / hors d’eau non modélisés → vigilance', () => {
  const p = conv(ENTREE);
  const r = tresorerieDuBilan(p.bilan!);
  assert.equal(r.etat, 'ok');
  if (r.etat !== 'ok') return;
  assert.deepEqual(PLAFONDS_VEFA_R261_14.map((x) => x.cumulMaxPct), [35, 70, 95]);
  const v = controleAppelsFondsVefa(r.resultat);
  assert.equal(v.jalonsModelises, false);
  assert.equal(v.plafondAvantLivraisonPct, 95);
  assert.equal(v.plafond95Tenu, true);
  assert.ok(v.maxEncaisseAvantLivraisonPct! <= 95);
  // Recalcul indépendant : avant la livraison, Σ encaissements ≤ 95 % du prix des lots vendus, chaque mois.
  const ca = r.resultat.indicateurs.caHT.valeur;
  const liv = r.resultat.tresorerie.findIndex((m) => m.avancementTravauxPct >= 100) + 1;
  let cumul = 0;
  for (const m of r.resultat.tresorerie.slice(0, liv)) { cumul += m.encaissements; assert.ok(cumul <= 0.95 * ca * m.ventesCumuleesPct / 100 + 1, `mois ${m.mois + 1}`); }
  // Le calcul appelle 35 % du prix sans jalon « fondations » : vigilance dans le plan de financement et le dossier.
  assert.ok(v.avancementA35Pct !== null && v.avancementA70Pct !== null);
  // BANQUE-FUSION-5 : sortie du moteur de main (sans contrôle VEFA transmis) → vigilance générique ; sortie actuelle → contrôle transmis.
  const pm = convMain();
  const fin = planFinancement(pm.bilan!, 'calcul Mimmoza');
  assert.equal(fin.vigilance.filter((x) => x === VIGILANCE_VEFA_JALONS).length, 1);
  const finActuel = planFinancement(p.bilan!, 'calcul Mimmoza');
  assert.deepEqual(finActuel.vigilance.filter((x) => x.startsWith('Appels de fonds VEFA')), [vigilanceVefaOutil(p.bilan!.appelsFondsVefa!)]);
  assert.match(vigilanceVefaOutil(p.bilan!.appelsFondsVefa!), /plafond de 95 % à l’achèvement de l’immeuble respecté par les encaissements calculés ; plafonds de 35 % à l’achèvement des fondations et 70 % à la mise hors d’eau non vérifiables/);
  assert.ok(!finActuel.vigilance.includes(VIGILANCE_VEFA_JALONS));
  assert.match(VIGILANCE_VEFA_JALONS, /échéancier des appels de fonds VEFA non modélisé par jalons — à vérifier/);
  assert.match(VIGILANCE_VEFA_JALONS, /art\. R261-14 du code de la construction et de l’habitation/);
  assert.ok(textesDuDocument(dossierBanqueDepuisProjet(pm, EDITE)).join('\n').includes(VIGILANCE_VEFA_JALONS));
  assert.ok(textesDuDocument(dossierBanqueDepuisProjet(p, EDITE)).join('\n').includes(vigilanceVefaOutil(p.bilan!.appelsFondsVefa!)));
  assert.doesNotMatch(VIGILANCE_VEFA_JALONS, INTERDITS);
});
