// src/spaces/copilot/rendu/export/banqueMoteurFront1.test.ts
// BANQUE-MOTEUR-FRONT-1 — le front lit la nouvelle sortie du bilan (BANQUE-MOTEUR-1 : `data.tresorerie`,
// `data.postes_a_chiffrer`, `data.appels_fonds_vefa`, `affichage.tresorerie_mensuelle`) SANS en dépendre.
// Fixtures : sorties RÉELLES de calculerBilanProgramme de la branche banque-moteur-1 (cafdeeb4), générées par un script
// jetable (non versionné) et versionnées dans __fixtures__/banqueMoteur1-sorties.json. Données FICTIVES.
// BANQUE-FUSION-5 : banque-moteur-1 est FUSIONNÉE (le moteur importé ici produit ces champs). La « forme d'avant »
// (conversations déjà enregistrées) est la sortie RÉELLE du moteur de main b82db0de : __fixtures__/moteurMain-sortie-reference.json.
// Sous Windows : node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/banqueMoteurFront1.test.ts
/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unused-vars -- test : sorties JSON réelles du moteur lues sans type figé ; clés retirées par déstructuration (_a…_d, _p) */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { calculateChatBilan, calculerBilanProgramme } from '../../../../../supabase/functions/_shared/finance/chatBilan.ts';
import { donneesProjetDepuisConversation, type BilanProjet, type DonneesProjet, type MessageProjet } from './donneesProjet.ts';
import { dossierBanqueDepuisProjet } from './dossierBanque.ts';
import {
  planFinancement, sourceTresorerie, tresorerieDuBilan, tresorerieMensuelle, VIGILANCE_VEFA_JALONS, vigilanceVefaOutil,
} from './dossierBanqueFinancement.ts';
import { construireClasseurBilanTresorerie, ONGLETS } from './bilanTresorerieExcel.ts';
import { eur, textesDuDocument, textesDuDocumentComplet, type DocumentExport } from './documentExport.ts';

const EDITE = '2026-12-09';
type Cas = { entree: Record<string, unknown>; option_tresorerie_mensuelle: boolean; sortie: Record<string, any> };
const FIX = JSON.parse(readFileSync(new URL('./__fixtures__/banqueMoteur1-sorties.json', import.meta.url), 'utf8')) as Record<string, Cas>;
const sortieDe = (k: string): Record<string, any> => structuredClone(FIX[k].sortie);
/** Sortie RÉELLE du moteur de main (production avant fusion) pour l'entrée `reference_sans_option`. */
const MAIN = JSON.parse(readFileSync(new URL('./__fixtures__/moteurMain-sortie-reference.json', import.meta.url), 'utf8')) as { reference_sans_option: { entree: Record<string, unknown>; sortie: Record<string, any> } };
const sortieMain = (): Record<string, any> => structuredClone(MAIN.reference_sans_option.sortie);
const projet = (output: unknown): DonneesProjet => donneesProjetDepuisConversation([{ role: 'user', text: 'Dossier banque.' },
  { role: 'assistant', text: 'Bilan.', status: 'complete', createdAt: '2026-12-09T10:10:00Z', toolCalls: [{ id: 'tc-b', name: 'calculer_bilan_financier', status: 'success', output }] } as MessageProjet]);
/** Sortie BANQUE-MOTEUR-1 dépouillée de ses nouveaux champs (= forme d'avant). */
const sansNouveauxChamps = (s: Record<string, any>) => { const c = structuredClone(s); delete c.affichage; delete c.data.tresorerie; delete c.data.postes_a_chiffrer; delete c.data.appels_fonds_vefa; return c; };
const section = (d: DocumentExport, re: RegExp) => { const s = d.sections.find((x) => re.test(x.titre)); assert.ok(s, String(re)); return s!; };
const tableau = (els: readonly any[], titre: string) => { const t = els.find((e) => e.type === 'tableau' && e.titre === titre); assert.ok(t, titre); return t as { lignes: string[][] }; };
const ligne = (t: { lignes: readonly (readonly string[])[] }, debut: string) => { const l = t.lignes.find((x) => x[0].startsWith(debut)); assert.ok(l, debut); return l!; };
const vigilance11 = (d: DocumentExport) => section(d, /^11\./).elements.flatMap((e: any) => (e.type === 'puces' ? e.items : e.type === 'paragraphe' ? [e.texte] : []));
const textesClasseur = (d: DonneesProjet, onglet: string) => {
  const { classeur } = construireClasseurBilanTresorerie(d, EDITE);
  const out: string[] = [];
  classeur.getWorksheet(onglet)!.eachRow((r) => r.eachCell((c) => { const v = c.value as any; out.push(typeof v === 'object' && v !== null && 'result' in v ? String(v.result) : String(v)); }));
  return out;
};
// « purge des recours » (nom) est un libellé existant ; seul le participe « purgé » est interdit.
const INTERDITS = /conforme|purgée?s?\b|norme bancaire/i;
/** Jargon interne jamais montré à la banque (même règle que banqueTresorerie1). */
const INTERNE = /\.(?:tsx?|mjs|json)\b|\b[a-z]+_[a-z0-9_]+\b|JALONS_VEFA|\bAlb[ée]\b/;

test('fixtures : sorties réelles de banque-moteur-1, mêmes montants que la branche courante hors nouveaux champs', () => {
  for (const k of Object.keys(FIX).filter((x) => !x.startsWith('_'))) assert.equal(FIX[k].sortie.status, 'ok', k);
  // BANQUE-FUSION-5 : le moteur de la branche (main + banque-moteur-1) reproduit CHAQUE fixture octet pour octet.
  for (const k of Object.keys(FIX).filter((x) => !x.startsWith('_'))) {
    assert.deepEqual(JSON.parse(JSON.stringify(calculerBilanProgramme(FIX[k].entree, null, { tresorerie: true, tresorerieMensuelle: FIX[k].option_tresorerie_mensuelle }))), FIX[k].sortie, k);
  }
  assert.deepEqual(JSON.parse(JSON.stringify(calculateChatBilan(FIX.reference_sans_option.entree, null, { tresorerie: true }))), sortieDe('reference_sans_option'), 'outil du chat (COPILOT_BILAN_TRESORERIE allumé)');
  // BANQUE-REPRISE-1 : interrupteur éteint (défaut) → la sortie de l'outil est celle du moteur de main.
  assert.deepEqual(JSON.parse(JSON.stringify(calculateChatBilan(FIX.reference_sans_option.entree))), sortieMain());
  // Sans entrée nouvelle, la sortie BANQUE-MOTEUR-1 dépouillée = sortie du moteur de MAIN (octet pour octet) : mêmes montants.
  assert.deepEqual(MAIN.reference_sans_option.entree, FIX.reference_sans_option.entree);
  assert.deepEqual(sansNouveauxChamps(sortieDe('reference_sans_option')), sortieMain());
  assert.deepEqual(sansNouveauxChamps(sortieDe('reference_avec_option')), sortieMain());
});

test('donneesProjet : champs lus s’ils sont présents, absents sinon (objet identique à avant)', () => {
  const avant = projet(sansNouveauxChamps(sortieDe('reference_avec_option'))).bilan!;
  for (const k of ['tresorerieOutil', 'tresorerieMensuelleOutil', 'postesAChiffrer', 'appelsFondsVefa']) assert.equal(k in avant, false, k);
  const b = projet(sortieDe('reference_avec_option')).bilan!;
  assert.equal(b.tresorerieOutil?.besoin_max_tresorerie_eur, 1349983);
  assert.equal(b.tresorerieOutil?.tri_operation.valeur_pct, 20.58);
  assert.equal(b.tresorerieMensuelleOutil?.mois.length, 31);
  assert.ok(b.tresorerieMensuelleOutil!.mois.every((m) => m.decaissementsParNature !== null));
  assert.deepEqual(b.postesAChiffrer?.map((p) => p.cle), ['financier.garantie', 'financier.commission', 'financier.bancaires', 'structure']);
  assert.equal(b.appelsFondsVefa?.mode, 'avancement');
  // Hors nouveaux champs, le bilan relu est le même.
  const { tresorerieOutil: _a, tresorerieMensuelleOutil: _b, postesAChiffrer: _c, appelsFondsVefa: _d, ...reste } = b;
  assert.deepEqual(reste, avant);
  // Champ illisible : ignoré (jamais une valeur devinée).
  const s = sortieDe('reference_sans_option'); s.data.tresorerie.besoin_max_tresorerie_eur = '1349983'; s.data.appels_fonds_vefa.mode = 'autre'; s.data.postes_a_chiffrer = [{ cle: 'x' }];
  const illisible = projet(s).bilan!;
  for (const k of ['tresorerieOutil', 'postesAChiffrer', 'appelsFondsVefa']) assert.equal(k in illisible, false, k);
});

test('sans les nouveaux champs : dossier et classeur strictement identiques au comportement d’avant', () => {
  // « Avant » = sortie réelle du moteur de main (conversations déjà enregistrées) ; BANQUE-FUSION-5.
  const courante = projet(sortieMain());
  const depouillee = projet(sansNouveauxChamps(sortieDe('reference_sans_option')));
  assert.deepEqual(dossierBanqueDepuisProjet(depouillee, EDITE), dossierBanqueDepuisProjet(courante, EDITE));
  const f = planFinancement(courante.bilan, 'src');
  assert.equal(f.controleTresorerie, null);
  assert.equal(f.origineTresorerie, 'rejeu');
  const t = tresorerieMensuelle(courante.bilan);
  assert.equal(t.etat, 'ok');
  if (t.etat === 'ok') { assert.equal(t.origineNatures, 'reconstruction'); assert.equal(t.vefaOutil, null); assert.ok(t.resultat); }
});

test('trésorerie transmise : ses valeurs font foi, le rejeu identique sert de contrôle (mêmes chiffres qu’avant)', () => {
  const avant = planFinancement(projet(sansNouveauxChamps(sortieDe('reference_sans_option'))).bilan, 'src');
  const p = projet(sortieDe('reference_sans_option'));
  const f = planFinancement(p.bilan, 'src');
  assert.deepEqual(f.controleTresorerie, { etat: 'identique' });
  assert.equal(f.origineTresorerie, 'outil');
  const res = tableau(f.elementsBilan, 'Plan de financement — ressources et besoin de trésorerie');
  const resAvant = tableau(avant.elementsBilan, 'Plan de financement — ressources et besoin de trésorerie');
  assert.equal(ligne(res, 'Besoin maximal de trésorerie')[1], eur(1349983));
  assert.equal(ligne(res, 'Crédit d’accompagnement — tirages cumulés')[1], eur(1359155));
  assert.match(ligne(res, 'Frais financiers totaux')[1], /56/);
  assert.match(ligne(res, 'TRI de l’opération')[1], /^20,6\s?%$/);
  // Rejeu identique : chaque valeur égale à celle d'avant.
  assert.deepEqual(res.lignes.map((l) => l[1]), resAvant.lignes.map((l) => l[1]));
  const para = (f.elementsBilan.find((e: any) => e.type === 'paragraphe' && /^Source : /.test(e.texte)) as any).texte as string;
  assert.match(para, /transmis avec le bilan/);
  assert.match(para, /retrouve ces valeurs à un euro près/);
  assert.ok(f.elementsPlanning, 'section 9 : mois rejoués (identiques)');
  assert.deepEqual(f.echeancier, avant.echeancier);
});

test('contrôle : écart de plus d’un euro signalé, valeurs transmises seules, aucune valeur rejouée mélangée', () => {
  const s = sortieDe('reference_sans_option'); s.data.tresorerie.besoin_max_tresorerie_eur += 5;
  const f = planFinancement(projet(s).bilan, 'src');
  assert.equal(f.controleTresorerie?.etat, 'ecart');
  const res = tableau(f.elementsBilan, 'Plan de financement — ressources et besoin de trésorerie');
  assert.equal(ligne(res, 'Besoin maximal de trésorerie')[1], eur(1349988));
  assert.match(ligne(res, 'Taux du crédit')[1], /non renseign/); // hypothèse du rejeu non reprise
  // BANQUE-COHERENCE-1 : ligne renommée (AVANT « Ventes réservées au démarrage des travaux ») — c'est une hypothèse du calcul.
  assert.match(ligne(res, 'Ventes supposées au démarrage des travaux (hypothèse de rythme du calcul)')[1], /non renseign/);
  assert.equal(f.elementsPlanning, null, 'aucun mois rejoué repris, aucun mois transmis');
  const v = f.vigilance.find((x) => x.startsWith('Trésorerie : le calcul rejoué pour contrôle'));
  assert.ok(v);
  assert.match(v!, new RegExp(`Besoin maximal de trésorerie : ${eur(1349988)} transmis, ${eur(1349983)} recalculé`));
  // Un euro d'écart : toléré.
  const s1 = sortieDe('reference_sans_option'); s1.data.tresorerie.besoin_max_tresorerie_eur += 1;
  assert.deepEqual(planFinancement(projet(s1).bilan, 'src').controleTresorerie, { etat: 'identique' });
  // TRI : 0,02 point d'écart signalé.
  const s2 = sortieDe('reference_sans_option'); s2.data.tresorerie.tri_operation.valeur_pct = 20.6;
  assert.equal(planFinancement(projet(s2).bilan, 'src').controleTresorerie?.etat, 'ecart');
  // Avec le détail mensuel transmis : la section 9 vient des mois TRANSMIS (jamais des mois rejoués).
  const s3 = sortieDe('reference_avec_option'); s3.data.tresorerie.besoin_max_tresorerie_eur += 5;
  const f3 = planFinancement(projet(s3).bilan, 'src');
  assert.equal(f3.controleTresorerie?.etat, 'ecart');
  assert.ok(f3.elementsPlanning);
  const t3 = tresorerieMensuelle(projet(s3).bilan);
  assert.equal(t3.etat, 'ok');
  if (t3.etat === 'ok') { assert.equal(t3.resultat, null); assert.equal(t3.origineNatures, 'outil'); assert.equal(t3.indicateurs.besoinMax, 1349988); }
});

test('détail mensuel transmis : remplace la reconstruction des natures (dossier et classeur), totaux du bilan', () => {
  const avant = projet(sansNouveauxChamps(sortieDe('reference_avec_option'))).bilan!;
  const b = projet(sortieDe('reference_avec_option')).bilan!;
  const ta = tresorerieMensuelle(avant), t = tresorerieMensuelle(b);
  assert.ok(ta.etat === 'ok' && t.etat === 'ok');
  if (ta.etat !== 'ok' || t.etat !== 'ok') return;
  assert.equal(t.origineNatures, 'outil');
  assert.equal(ta.origineNatures, 'reconstruction');
  assert.ok(t.controle.ok);
  assert.deepEqual(t.natures, ta.natures); // mêmes natures, mêmes totaux (= totaux du bilan)
  for (const [k, n] of (t.natures ?? []).entries()) {
    assert.equal(t.mois.reduce((s, m) => s + m.natures[k], 0), n.total, n.cle);
    // séries du moteur vs reconstruction : au plus un euro par mois (arrondis)
    t.mois.forEach((m, i) => assert.ok(Math.abs(m.natures[k] - ta.mois[i].natures[k]) <= 1, `${n.cle} mois ${i + 1}`));
  }
  assert.deepEqual(t.mois.map((m) => m.encaissements), ta.mois.map((m) => m.encaissements));
  const notes = textesClasseur(projet(sortieDe('reference_avec_option')), ONGLETS.tresorerie).join('\n');
  assert.match(notes, /séries mensuelles transmises par le calcul avec le bilan/);
  assert.doesNotMatch(notes, /règles de placement/);
  // Échéancier du dossier : identique (mêmes mois au centime).
  assert.deepEqual(planFinancement(b, 'src').echeancier, planFinancement(avant, 'src').echeancier);
});

test('entrées nouvelles (GFA, frais, VEFA) : rejeu par la lecture partagée, contrôle à l’euro identique, postes à chiffrer du moteur', () => {
  // BANQUE-FUSION-5 : avant la fusion, ces entrées étaient inconnues du moteur importé ici → rejeu refusé
  // (ENTREES_NON_REJOUEES). Le moteur fusionné les lit avec le code de l'outil : le rejeu reproduit l'outil à l'euro.
  for (const k of ['postes_saisis_avec_option', 'postes_saisis_sans_option', 'vefa_jalons_avec_option', 'vefa_avancement_jalons_donnes', 'vefa_jalons_indisponibles']) {
    const bk = projet(sortieDe(k)).bilan!;
    assert.equal(tresorerieDuBilan(bk).etat, 'ok', k);
    assert.deepEqual(planFinancement(bk, 'src').controleTresorerie, { etat: 'identique' }, k);
    // Avec le détail mensuel transmis : mois transmis = mois rejoués (encaissements, encours, au centime).
    const src = sourceTresorerie(bk), r = tresorerieDuBilan(bk);
    if (bk.tresorerieMensuelleOutil && r.etat === 'ok') {
      assert.equal(src.origineMois, 'outil', k);
      assert.deepEqual(bk.tresorerieMensuelleOutil.mois.map((m) => [m.encaissements, m.encoursCredit]), r.resultat.tresorerie.map((m) => [m.encaissements, m.encoursCredit]), k);
    } else assert.equal(src.origineMois, 'rejeu', k);
  }
  const p = projet(sortieDe('postes_saisis_avec_option'));
  const b = p.bilan!;
  const f = planFinancement(b, 'src');
  assert.deepEqual(f.controleTresorerie, { etat: 'identique' });
  assert.equal(ligne(tableau(f.elementsBilan, 'Plan de financement — ressources et besoin de trésorerie'), 'Besoin maximal de trésorerie')[1], eur(1436489));
  // Postes à chiffrer : la liste du moteur (commission seule) ; frais bancaires SAISIS à 0 : pas signalés.
  const postes = f.vigilance.filter((x) => /poste à 0 €/.test(x));
  assert.deepEqual(postes, ['Bilan : Commission d’engagement — poste à 0 € dans le bilan — à chiffrer.']);
  // Règle d'avant (sans la liste) : les frais bancaires saisis à 0 étaient signalés.
  const { postesAChiffrer: _p, ...sansListe } = b;
  assert.ok(planFinancement(sansListe as BilanProjet, 'src').vigilance.some((x) => /^Bilan : Frais bancaires — poste à 0 €/.test(x)));
  // Mêmes textes en section 11, dans la fiche (si retenu) et dans le classeur.
  const d = dossierBanqueDepuisProjet(p, EDITE);
  const s11 = vigilance11(d).join('\n');
  assert.match(s11, /Commission d’engagement — poste à 0 € dans le bilan — à chiffrer/);
  assert.doesNotMatch(s11, /Frais bancaires — poste à 0 €|Garantie financière d’achèvement — poste à 0 €|Frais de structure — poste à 0 €/);
  const syn = textesClasseur(p, ONGLETS.synthese).join('\n');
  assert.match(syn, /Commission d’engagement — poste à 0 € dans le bilan — à chiffrer/);
  assert.doesNotMatch(syn, /Frais bancaires — poste à 0 €/);
  // Section 9 : mois transmis ; durées des phases antérieures connues par le rejeu identique (jamais par un rejeu en écart).
  assert.ok(f.elementsPlanning);
  const phases = tableau(f.elementsPlanning!, 'Phases de l’opération');
  assert.doesNotMatch(ligne(phases, 'Acquisition')[1], /non renseign/);
  assert.deepEqual(ligne(phases, 'Acquisition'), ligne(tableau(planFinancement(projet(sortieDe('reference_avec_option')).bilan, 'src').elementsPlanning!, 'Phases de l’opération'), 'Acquisition'));
  assert.match(ligne(phases, 'Travaux')[2], /mois \d+ à mois \d+/);
  // Rejeu impossible (données d'entrée non transmises) : durées des phases antérieures « non renseignées », comme avant.
  const sansEntrees = planFinancement({ ...b, chiffresEntree: null }, 'src');
  assert.equal(sansEntrees.controleTresorerie?.etat, 'non_rejoue');
  assert.match(ligne(tableau(sansEntrees.elementsPlanning!, 'Phases de l’opération'), 'Acquisition')[1], /non renseign/);
});

test('sans détail mensuel transmis et sans rejeu : indicateurs transmis, section 9 et onglets mensuels « non renseignés »', () => {
  // BANQUE-FUSION-5 : les postes saisis sont désormais rejoués ; le cas « sans rejeu » est celui d'un bilan dont les
  // données d'entrée ne sont pas transmises (le rejeu n'a rien à relire).
  const p0 = projet(sortieDe('postes_saisis_sans_option'));
  assert.equal(planFinancement(p0.bilan, 'src').controleTresorerie?.etat, 'identique');
  assert.ok(planFinancement(p0.bilan, 'src').elementsPlanning, 'rejeu identique : mois rejoués en section 9');
  const p: DonneesProjet = { ...p0, bilan: { ...p0.bilan!, chiffresEntree: null } };
  const f = planFinancement(p.bilan, 'src');
  assert.equal(f.elementsPlanning, null);
  assert.equal(ligne(tableau(f.elementsBilan, 'Plan de financement — ressources et besoin de trésorerie'), 'Durée de l’opération')[1], '31 mois');
  const t = tresorerieMensuelle(p.bilan);
  assert.equal(t.etat, 'indisponible');
  if (t.etat === 'indisponible') { assert.equal(t.indicateurs?.besoinMax, 1436489); assert.match(t.motif, /détail mensuel non transmis/); }
  const syn = textesClasseur(p, ONGLETS.synthese);
  assert.ok(syn.includes('1436489'), 'besoin maximal transmis dans la synthèse du classeur');
  assert.ok(syn.some((x) => /Trésorerie mensuelle : non renseignée/.test(x)));
});

test('VEFA : contrôle du moteur (respectés / dépassés / non vérifiables / jalons indisponibles), même texte partout', () => {
  const attendus: Record<string, RegExp> = {
    vefa_jalons_avec_option: /^Appels de fonds VEFA \(art\. R261-14 du code de la construction et de l’habitation\) : plafonds de 35 % à l’achèvement des fondations, 70 % à la mise hors d’eau, 95 % à l’achèvement de l’immeuble respectés par les encaissements calculés .*appels de fonds par jalons : achèvement des fondations à 20 % et mise hors d’eau à 55 % de la durée des travaux \(planning donné par l’utilisateur\) — jalons à rapprocher du planning du chantier\.$/,
    vefa_avancement_jalons_donnes: /^Appels de fonds VEFA \(art\. R261-14[^)]*\) : le calcul dépasse le plafond de 35 % à l’achèvement des fondations \(jusqu’à 50 % du prix des lots vendus encaissés\) et le plafond de 70 % à la mise hors d’eau \(jusqu’à 94,4 % .*sans jalons — à vérifier\.$/,
    reference_sans_option: /^Appels de fonds VEFA \(art\. R261-14[^)]*\) : plafond de 95 % à l’achèvement de l’immeuble respecté par les encaissements calculés ; plafonds de 35 % à l’achèvement des fondations et 70 % à la mise hors d’eau non vérifiables \(jalons du chantier non fixés\).* — à vérifier\.$/,
    vefa_jalons_indisponibles: /mode par jalons demandé mais non disponible \(avancements du chantier à l’achèvement des fondations et à la mise hors d’eau non fournis\) — à vérifier\.$/,
  };
  for (const [k, re] of Object.entries(attendus)) {
    const p = projet(sortieDe(k));
    const texte = vigilanceVefaOutil(p.bilan!.appelsFondsVefa!);
    assert.match(texte, re, k);
    assert.doesNotMatch(texte, INTERDITS);
    assert.doesNotMatch(texte, INTERNE, k);
    const f = planFinancement(p.bilan, 'src');
    assert.deepEqual(f.vigilance.filter((x) => x.startsWith('Appels de fonds VEFA')), [texte], k);
    assert.ok(!f.vigilance.includes(VIGILANCE_VEFA_JALONS), k);
    const d = dossierBanqueDepuisProjet(p, EDITE);
    assert.ok(vigilance11(d).includes(texte), `${k} : section 11`);
    const fiche = textesDuDocumentComplet(d).filter((x) => x.startsWith('Appels de fonds VEFA'));
    assert.ok(fiche.every((x) => x === texte), `${k} : fiche`);
    assert.ok(textesClasseur(p, ONGLETS.synthese).includes(`• ${texte}`), `${k} : synthèse du classeur`);
    assert.ok(textesClasseur(p, ONGLETS.hypotheses).includes(texte), `${k} : onglet hypothèses`);
  }
  // Sans le champ : texte générique d'avant.
  assert.ok(planFinancement(projet(sansNouveauxChamps(sortieDe('reference_sans_option'))).bilan, 'src').vigilance.includes(VIGILANCE_VEFA_JALONS));
});

test('vocabulaire : jamais « conforme », « purgé » ni « norme bancaire » dans les dossiers produits', () => {
  for (const k of Object.keys(FIX).filter((x) => !x.startsWith('_'))) {
    const d = dossierBanqueDepuisProjet(projet(sortieDe(k)), EDITE);
    const t = [...textesDuDocument(d), ...textesDuDocumentComplet(d)].join('\n');
    assert.doesNotMatch(t, INTERDITS, k);
    assert.doesNotMatch(textesDuDocument(d).join('\n'), INTERNE, k);
  }
});
