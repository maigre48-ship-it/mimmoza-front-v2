// src/spaces/copilot/rendu/export/banqueGfaChat1.test.ts
// BANQUE-GFA-CHAT-1 (11/12/2026) — valeurs DÉCLARÉES dans « Compléter le dossier banque » reprises dans le bilan calculé
// par le moteur unique, À LA DEMANDE de l'utilisateur :
//   · formulaire : coût de GFA en % du CA HT OU en € ; ancienne saisie en % du CA TTC « à ressaisir », jamais convertie ;
//     commission d'engagement, frais bancaires, frais de structure ;
//   · « Recalculer le bilan avec ces valeurs » : AUCUN calcul dans le navigateur — message préparé (fonction pure) placé
//     dans la zone de saisie du chat par un événement, jamais envoyé ;
//   · bout en bout : conversation dont la NOUVELLE sortie de l'outil porte ces valeurs → fiche, section 7, vigilance
//     « prix de revient sous-estimé » et impact indicatif cohérents (« déjà au bilan »).
// Données FICTIVES ; bilans = vraies sorties du moteur unique (calculateChatBilan).
// Sous Windows : node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/banqueGfaChat1.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { calculateChatBilan } from '../../../../../supabase/functions/_shared/finance/chatBilan.ts';
import { donneesProjetDepuisConversation, type MessageProjet } from './donneesProjet.ts';
import { dossierBanqueDepuisProjet, PREFIXE_PRIX_REVIENT_SOUS_ESTIME } from './dossierBanque.ts';
import { impactIndicatifGfa, LIB_DEJA_AU_BILAN, LIB_INDICATIF_HORS_BILAN, ligneInformationGfa, TITRE_SECTION_GARANTIES, TITRE_SECTION_PIECES } from './dossierBanquePieces.ts';
import { entreesProgrammeDepuisChiffres } from './dossierBanqueFinancement.ts';
import { textesFiche } from './ficheComite.ts';
import { textesDuDocument, type DocumentExport, type SectionDocument } from './documentExport.ts';
import { appliquerSaisie, CHAMPS_PIECES, incoherences, lirePieces, monterVersionPieces, type PiecesDeclarees } from './piecesDeclarees.ts';
import {
  brouillonAvecMessage, demanderPreremplissage, EVENEMENT_PREREMPLIR_SAISIE, LIB_BOUTON_RECALCUL, messageRecalculBilan, nombreExact, valeursDejaAuBilan,
  type DemandePreremplissage,
} from './recalculBilanBanque.ts';
import { PiecesBanque } from '../../components/PiecesBanque.tsx';

const EDITE = '2026-12-11';
const ENTREE = { titre: 'Résidence des Tilleuls (FICTIF)', sdp_m2: 1200, prix_vente_m2_eur: 5200, foncier_eur: 900000, cout_travaux_eur_m2_sdp: 1900 };
const Q: MessageProjet = { id: 'conv-GFA', role: 'user', text: 'Prépare le dossier banque.' };
const bilan = (e: Record<string, unknown>, id: string, quand: string): MessageProjet => ({ role: 'assistant', text: 'Bilan.', status: 'complete', createdAt: quand,
  toolCalls: [{ id, name: 'calculer_bilan_financier', status: 'success', output: JSON.parse(JSON.stringify(calculateChatBilan(e))) }] });
/** Valeurs DÉCLARÉES (fictives) : apport, GFA en €, commission + crédit sollicité, frais bancaires, frais de structure en %. */
const DECLARE: PiecesDeclarees = {
  gfaStatut: 'accord_principe', gfaGarant: 'Banque Fictive du Sud', gfaCoutEur: 45000,
  apportFondsPropres: 800000, creditSollicite: 3200000, creditCommissionPct: 1, creditFraisBancairesEur: 12000, fraisStructurePctCaHt: 2,
  declareLe: { gfa: EDITE, apport: EDITE, credit: EDITE },
};
/** Entrée que l'assistant passe à l'outil après le message préparé : dernier bilan + valeurs du message, rien d'autre. */
const ENTREE_RECALCULEE = {
  ...ENTREE, fonds_propres_eur: 800000, garantie_financiere_achevement_eur: 45000, commission_engagement_pct: 1, plafond_credit_eur: 3200000,
  frais_bancaires_eur: 12000, frais_structure_pct_ca_ht: 2,
};
const section = (d: DocumentExport, re: RegExp | string) => { const s = d.sections.find((x) => (typeof re === 'string' ? x.titre === re : re.test(x.titre))); assert.ok(s, String(re)); return s!; };
const texteSection = (d: DocumentExport, s: SectionDocument) => textesDuDocument({ ...d, sections: [s], manques: [], legende: undefined }).join('\n');
const vigilance11 = (d: DocumentExport) => section(d, /^11\./).elements.flatMap((e) => (e.type === 'puces' ? e.items : e.type === 'paragraphe' ? [e.texte] : []));
type Tableau = Extract<SectionDocument['elements'][number], { type: 'tableau' }>;
const tab = (s: SectionDocument | { elements: SectionDocument['elements'] }, titre: string | RegExp): Tableau => {
  const t = s.elements.find((e) => e.type === 'tableau' && (typeof titre === 'string' ? e.titre === titre : titre.test(e.titre ?? '')));
  assert.ok(t && t.type === 'tableau', String(titre)); return t as Tableau;
};
const ligne = (t: Tableau, debut: string) => { const l = t.lignes.find((x) => x[0].startsWith(debut)); assert.ok(l, debut); return l!; };

test('formulaire : GFA en % du CA HT ou en € ; ancienne saisie en % du CA TTC relue, « à ressaisir », jamais convertie', () => {
  const gfa = CHAMPS_PIECES.filter((c) => c.piece === 'gfa').map((c) => [c.cle, c.libelle, c.aRessaisir ?? null]);
  assert.deepEqual(gfa.map((x) => x[0]), ['gfaStatut', 'gfaGarant', 'gfaForme', 'gfaCoutPctCaHt', 'gfaCoutEur', 'gfaCoutPct']);
  assert.equal(CHAMPS_PIECES.find((c) => c.cle === 'gfaCoutPctCaHt')!.libelle, 'Coût de la garantie, en % du CA HT (%)');
  assert.match(CHAMPS_PIECES.find((c) => c.cle === 'gfaCoutPct')!.aRessaisir!, /non convertie — à ressaisir en % du CA HT ou en €/);
  // Stockage d'avant (v1 et v2) : la valeur ancienne est relue telle quelle, sans conversion ni nouvelle clé.
  assert.deepEqual(monterVersionPieces({ gfaCoutPct: 1.2 }), { gfaCoutPct: 1.2 });
  assert.deepEqual(lirePieces({ gfaCoutPct: 1.2, version: 2 }), { gfaCoutPct: 1.2 });
  assert.ok(incoherences({ gfaCoutPct: 1.2 }).includes('Garantie financière d’achèvement : ancienne saisie du coût en % du CA TTC (1,2 %) — à ressaisir en % du CA HT ou en € (non convertie).'));
  // Impact indicatif : aucun montant tiré de l'ancienne saisie.
  assert.deepEqual(impactIndicatifGfa({ gfaCoutPct: 1.2 }, { caHt: 4_000_000, resultat: 500_000 }), { etat: 'a_ressaisir', ancienPctCaTtc: 1.2 });
  // Les deux formes valides ensemble : signalé (le bilan n'en prend qu'une), jamais corrigé.
  assert.ok(incoherences({ gfaCoutEur: 1, gfaCoutPctCaHt: 1 }).some((x) => /à la fois en euros et en % du CA HT/.test(x)));
  // Effacer l'ancienne saisie : champ vidé → retiré.
  assert.deepEqual(appliquerSaisie({ gfaCoutPct: 1.2 }, 'gfaCoutPct', '', EDITE).pieces, {});
  // Nouveaux champs de la pièce « crédit » : validés comme les autres (pourcentage 0-100, montant ≥ 0).
  assert.equal(appliquerSaisie({}, 'creditCommissionPct', '120', EDITE).erreur, 'Commission d’engagement, en % du crédit sollicité : pourcentage entre 0 et 100 attendu — non enregistré');
  assert.equal(appliquerSaisie({}, 'creditFraisBancairesEur', '-5', EDITE).erreur, 'Frais bancaires (dossier, garanties), total HT : un montant ou un nombre ne peut pas être négatif — non enregistré');
  assert.deepEqual(appliquerSaisie({}, 'fraisStructurePctCaHt', '2,5', EDITE).pieces, { fraisStructurePctCaHt: 2.5 });
});

test('message « Recalculer le bilan avec ces valeurs » : fonction pure, seulement les valeurs renseignées, telles que saisies', () => {
  assert.deepEqual(messageRecalculBilan({}), { texte: null, valeurs: [], ecartees: [] });
  assert.equal(messageRecalculBilan(null).texte, null);
  const m = messageRecalculBilan(DECLARE);
  assert.equal(m.texte, [
    'Relance le calcul du bilan de ce projet (calculer_bilan_financier) en conservant toutes les autres données du dernier bilan, avec ces valeurs que je déclare pour le dossier banque :',
    '- apport en fonds propres : 800 000 € ;',
    '- garantie financière d’achèvement : 45 000 € (montant total) ;',
    '- commission d’engagement : 1 % du plafond du crédit, plafond du crédit : 3 200 000 € (crédit sollicité) ;',
    '- frais bancaires (dossier, garanties) : 12 000 € HT au total ;',
    '- frais de structure : 2 % du CA HT.',
    'Reprends ces valeurs telles quelles, sans en ajouter d’autres.',
  ].join('\n'));
  assert.deepEqual(m.ecartees, []);
  // Aucun arrondi : 1,25 % reste 1,25 % ; 1 234,56 € reste 1 234,56 €.
  assert.equal(nombreExact(1.25), '1,25');
  assert.equal(nombreExact(1234.56), '1 234,56');
  assert.match(messageRecalculBilan({ gfaCoutPctCaHt: 1.25, fraisStructureEur: 1234.56 }).texte!, /garantie financière d’achèvement : 1,25 % du CA HT ;\n- frais de structure : forfait de 1 234,56 € HT\./);
  // Forfait ET % de frais de structure : les deux (le moteur les additionne), dit.
  assert.match(messageRecalculBilan({ fraisStructureEur: 50000, fraisStructurePctCaHt: 2 }).texte!, /forfait de 50 000 € HT ;\n- frais de structure : 2 % du CA HT \(en plus du forfait\)\./);
  // Valeurs ambiguës : non transmises, motif dit.
  const amb = messageRecalculBilan({ gfaCoutEur: 45000, gfaCoutPctCaHt: 1, creditCommissionPct: 1 });
  assert.equal(amb.texte, null);
  assert.deepEqual(amb.ecartees, [
    'garantie financière d’achèvement : coût déclaré à la fois en € et en % du CA HT — gardez une seule forme dans le formulaire',
    'commission d’engagement : montant du crédit sollicité non renseigné (plafond sur lequel elle porte)',
  ]);
  assert.deepEqual(messageRecalculBilan({ gfaCoutPct: 1.2 }).ecartees, ['garantie financière d’achèvement : ancienne saisie en % du CA TTC (1,2 %) — à ressaisir en % du CA HT ou en €']);
  // Ce que le message ne transmet jamais : crédit sollicité seul, durée, réservations, statut de la GFA.
  assert.equal(messageRecalculBilan({ creditSollicite: 3200000, creditDureeMois: 24, reservationsMontant: 1, gfaStatut: 'obtenue' }).texte, null);
});

test('pont vers la zone de saisie : événement reçu par la page du chat (jamais envoyé), brouillon conservé ; sans chat → false', () => {
  assert.equal(brouillonAvecMessage('', 'A'), 'A');
  assert.equal(brouillonAvecMessage('  ', 'A'), 'A');
  assert.equal(brouillonAvecMessage('Ma question  ', 'A'), 'Ma question\n\nA');
  const cible = new EventTarget();
  assert.equal(demanderPreremplissage('X', cible), false, 'aucun écouteur : le formulaire affiche le texte à copier');
  let brouillon = 'déjà tapé';
  cible.addEventListener(EVENEMENT_PREREMPLIR_SAISIE, (e) => { const d = (e as CustomEvent<DemandePreremplissage>).detail; d.recu = true; brouillon = brouillonAvecMessage(brouillon, d.texte); });
  assert.equal(demanderPreremplissage('Relance le bilan', cible), true);
  assert.equal(brouillon, 'déjà tapé\n\nRelance le bilan');
  assert.equal(demanderPreremplissage('X', null), false);
});

test('formulaire rendu : bouton, valeurs listées, ancienne saisie « à ressaisir » avec bouton d’effacement ; bouton inactif sans valeur', () => {
  const html = renderToStaticMarkup(h(PiecesBanque, { pieces: { ...DECLARE, gfaCoutPct: 1.2 }, onChange: () => {}, aujourdhui: EDITE }));
  for (const x of [LIB_BOUTON_RECALCUL, 'Coût de la garantie, en % du CA HT (%)', 'Coût de la garantie (€)', 'Commission d’engagement, en % du crédit sollicité (%)',
    'Frais bancaires (dossier, garanties), total HT (€)', 'Frais de structure imputés à l’opération, forfait HT (€)', 'Frais de structure imputés à l’opération, en % du CA HT (%)',
    'Coût de la garantie, ancienne saisie en % du CA TTC : 1,2 % — à ressaisir', 'Effacer l’ancienne saisie', 'apport en fonds propres : 800 000 €', 'sans l’envoyer']) assert.ok(html.includes(x), x);
  assert.ok(!html.includes('id="pieces-banque-gfaCoutPct"'), 'ancienne saisie non modifiable');
  assert.match(html, /<button type="button">Recalculer le bilan avec ces valeurs<\/button>/);
  const vide = renderToStaticMarkup(h(PiecesBanque, { pieces: {}, onChange: () => {}, aujourdhui: EDITE }));
  assert.match(vide, /<button type="button" disabled="">Recalculer le bilan avec ces valeurs<\/button>/);
  assert.ok(vide.includes('Aucune valeur à reprendre dans le bilan'));
  assert.ok(!vide.includes('ancienne saisie'));
  // Le dernier bilan reprend déjà les valeurs : dit sous le bouton.
  const deja = renderToStaticMarkup(h(PiecesBanque, { pieces: DECLARE, onChange: () => {}, aujourdhui: EDITE, chiffresEntreeBilan: ENTREE_RECALCULEE }));
  assert.ok(deja.includes('Le dernier bilan calculé reprend déjà : apport en fonds propres, coût de la garantie financière d’achèvement, commission d’engagement, frais bancaires, frais de structure (% du CA HT).'));
});

test('bout en bout : avant / après la nouvelle sortie de l’outil — fiche, section 7, vigilance et impact indicatif cohérents', () => {
  const avant = donneesProjetDepuisConversation([Q, bilan(ENTREE, 'b1', '2026-12-11T09:00:00Z')]);
  // L'utilisateur envoie le message préparé ; l'assistant relance l'outil avec EXACTEMENT ces valeurs (+ le dernier bilan).
  const message = messageRecalculBilan(DECLARE).texte!;
  const apres = donneesProjetDepuisConversation([Q, bilan(ENTREE, 'b1', '2026-12-11T09:00:00Z'), { role: 'user', text: message },
    bilan(ENTREE_RECALCULEE, 'b2', '2026-12-11T09:05:00Z')]);
  assert.equal(apres.bilan!.etat, 'complet');
  // Les données d'entrée du nouveau bilan portent toutes les valeurs du message, à l'identique.
  assert.deepEqual(valeursDejaAuBilan(DECLARE, apres.bilan!.chiffresEntree).cles, ['apportFondsPropres', 'gfaCoutEur', 'creditCommissionPct', 'creditFraisBancairesEur', 'fraisStructurePctCaHt']);
  assert.deepEqual(valeursDejaAuBilan(DECLARE, avant.bilan!.chiffresEntree).cles, []);
  // Le rejeu du navigateur lit les mêmes entrées (contrôle, aucun second calcul du bilan).
  assert.ok(entreesProgrammeDepuisChiffres(apres.bilan!.chiffresEntree!));

  const dA = dossierBanqueDepuisProjet(avant, EDITE, { pieces: DECLARE });
  const dB = dossierBanqueDepuisProjet(apres, EDITE, { pieces: DECLARE });
  const s7A = texteSection(dA, section(dA, /^7\./)), s7B = texteSection(dB, section(dB, /^7\./));

  // ── AVANT : fonds propres non saisis dans le bilan, postes non chiffrés, coût de GFA « indicatif, hors bilan calculé ».
  assert.ok(dA.manques.includes('Fonds propres : un apport est déclaré par l’utilisateur (annexe A) mais n’est pas repris dans le calcul du bilan, où l’encours est porté par le crédit'), dA.manques.join('\n'));
  assert.match(s7A, /déclaré, non repris dans le calcul de trésorerie : le calcul porte tout le besoin par le crédit \[H\]/);
  const pA = vigilance11(dA).find((x) => x.startsWith(PREFIXE_PRIX_REVIENT_SOUS_ESTIME));
  assert.ok(pA, 'point « prix de revient sous-estimé » avant');
  assert.match(pA!, /4 postes attendus par la banque non chiffrés/);
  assert.ok(s7A.includes(LIB_INDICATIF_HORS_BILAN));

  // ── APRÈS : fonds propres saisis (800 000 €), aucun manque ni [H] sur l'apport.
  assert.ok(!dB.manques.some((x) => /^Fonds propres/.test(x)), dB.manques.join('\n'));
  assert.ok(!dB.manques.some((x) => /^Apport en fonds propres et plafond du crédit/.test(x)));
  const res = tab(section(dB, /^7\./), 'Plan de financement — ressources et besoin de trésorerie');
  assert.ok(Number(ligne(res, 'Fonds propres apportés')[1].replace(/\D/g, '')) >= 800000);
  assert.match(ligne(res, 'Fonds propres apportés')[2], /^apport du porteur de projet/);
  assert.ok(!s7B.includes('non repris dans le calcul de trésorerie'));
  const ind = tab(section(dB, /^7\./), 'Indicateurs du comité de crédit');
  assert.doesNotMatch(ligne(ind, 'Fonds propres / prix de revient')[1], /déclaré/);
  // Postes chiffrés au bilan : GFA = 45 000 €, commission = 1 % × 3 200 000 € = 32 000 €, frais bancaires 12 000 €.
  const postes = apres.bilan!.postes;
  assert.equal(postes.find((p) => /^Garantie financière/.test(p.label))!.montant_eur, 45000);
  assert.equal(postes.find((p) => /^Commission d/.test(p.label))!.montant_eur, 32000);
  assert.equal(postes.find((p) => /^Frais bancaires/.test(p.label))!.montant_eur, 12000);
  assert.ok(postes.find((p) => /^Frais de structure/.test(p.label))!.montant_eur > 0);
  // Vigilance « prix de revient sous-estimé » : disparue (plus aucun poste attendu à 0 €).
  assert.ok(!vigilance11(dB).some((x) => x.startsWith(PREFIXE_PRIX_REVIENT_SOUS_ESTIME)), vigilance11(dB).join('\n'));
  assert.ok(!vigilance11(dB).some((x) => /poste à 0 € dans le bilan/.test(x)));
  // Impact indicatif : « déjà au bilan », aucune ligne « indicatif, hors bilan calculé » (pas de double compte).
  assert.ok(!s7B.includes(LIB_INDICATIF_HORS_BILAN));
  assert.match(s7B, /Information : coût de la garantie financière d’achèvement déjà au bilan calculé \(poste de 45 000 € ci-dessus\) — aucun impact indicatif à ajouter\./);
  const c = texteSection(dB, section(dB, TITRE_SECTION_GARANTIES));
  assert.match(c, new RegExp(`Impact du coût de GFA sur la marge : ${LIB_DEJA_AU_BILAN} — le bilan calculé porte déjà un poste de garantie financière d’achèvement \\(45 000 €\\)`));
  assert.doesNotMatch(c, /différent du poste du bilan/);
  // Fiche : GFA « déjà au bilan », plus de marge indicative ; point « prix de revient sous-estimé » absent.
  const fiche = textesFiche(dB.fiche!).join('\n');
  assert.match(fiche, /coût déclaré 45 000 € \(déjà au bilan\)/);
  assert.doesNotMatch(fiche, /marge indicative|Prix de revient sous-estimé/);
  assert.match(textesFiche(dA.fiche!).join('\n'), /marge indicative/);
  // Annexe A : les montants repris dans le bilan sont dits, les autres restent « non intégrés ».
  const a = texteSection(dB, section(dB, TITRE_SECTION_PIECES));
  assert.match(a, /Repris tels quels dans le bilan calculé \(relancé par l’utilisateur avec ces valeurs\) : apport en fonds propres, commission d’engagement, frais bancaires, frais de structure \(% du CA HT\)\./);
  assert.doesNotMatch(texteSection(dA, section(dA, TITRE_SECTION_PIECES)), /Repris tels quels/);
  // Montants du bilan inchangés par le dossier : aucun montant non calculé par le moteur n'apparaît en section 7.
  assert.equal(apres.bilan!.coutTotal, (calculateChatBilan(ENTREE_RECALCULEE) as unknown as { data: { cout_total_eur: number } }).data.cout_total_eur);
});

test('« déjà au bilan » avec un coût déclaré différent du poste : écart dit, jamais corrigé', () => {
  const i = impactIndicatifGfa({ gfaCoutEur: 50000 }, { caHt: 4_000_000, resultat: 400_000, posteGfaEur: 45000 });
  assert.deepEqual(i, { etat: 'deja_au_bilan', posteGfaEur: 45000, coutEur: 50000, origine: 'eur' });
  assert.equal(ligneInformationGfa(i), 'Information : coût de la garantie financière d’achèvement déjà au bilan calculé (poste de 45 000 € ci-dessus) — aucun impact indicatif à ajouter ; coût déclaré par l’utilisateur 50 000 €, différent du poste du bilan — à vérifier.');
  // Sans coût déclaré : la ligne dit seulement que le coût est au bilan.
  assert.equal(ligneInformationGfa(impactIndicatifGfa({ gfaStatut: 'obtenue' }, { posteGfaEur: 45000 })), 'Information : coût de la garantie financière d’achèvement déjà au bilan calculé (poste de 45 000 € ci-dessus) — aucun impact indicatif à ajouter.');
});
