// src/spaces/copilot/rendu/export/banqueGaranties1.test.ts
// BANQUE-GARANTIES-1 (11/12/2026) — blocs H (porteur et références), I (garanties), C (coût de la GFA et frais
// bancaires non chiffrés) et G (date indicative de fin des délais de recours et de retrait) du barème du dossier banque.
// Données FICTIVES (SIREN fictifs à clé juste ; bilan = vraie sortie du moteur unique). Tout ce qui est ajouté est
// DÉCLARATIF : rien n'est présumé, rien n'est inventé, le bilan calculé n'est jamais modifié.
// Sous Windows : node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/banqueGaranties1.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { Packer } from 'docx';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { calculateChatBilan } from '../../../../../supabase/functions/_shared/finance/chatBilan.ts';
import { donneesProjetDepuisConversation, type DonneesProjet, type MessageProjet } from './donneesProjet.ts';
import { dossierBanqueDepuisProjet, PREFIXE_PRIX_REVIENT_SOUS_ESTIME, vigilancePostesNonChiffres } from './dossierBanque.ts';
import {
  annexesJointesDuType, coutGfaDeclare, etatAttestationGfa, impactIndicatifGfa, LIB_INDICATIF_HORS_BILAN, ligneInformationGfa, sectionGaranties, sectionPorteur,
  TITRE_SECTION_GARANTIES, TITRE_SECTION_PIECES, TITRE_SECTION_PORTEUR,
} from './dossierBanquePieces.ts';
import { detailsGfaFiche, lignesPorteurFiche, pointsDeVigilanceFiche, resumePrixRevient, textesFiche } from './ficheComite.ts';
import { textesDuDocument, textesDuDocumentComplet, type DocumentExport, type SectionDocument } from './documentExport.ts';
import { construirePdfDocument } from './documentExportPdf.ts';
import { construireWordDocument } from './documentExportWord.ts';
import {
  ajouterMois, appliquerSaisie, appliquerStructure, completude, DATE_REGIME_RECOURS_2025, delaisRecours, incoherences, lirePieces, lirePiecesStockees, ecrirePiecesStockees,
  MENTION_DATE_RECOURS, PIECES, regimeDelaisRecours, sirenValide, validerChamp, validerComptes, validerOperations, type PiecesDeclarees,
} from './piecesDeclarees.ts';
import { PiecesBanque } from '../../components/PiecesBanque.tsx';

const EDITE = '2026-12-11';
const ENTREE = { titre: 'Résidence des Tilleuls (FICTIF)', sdp_m2: 1200, prix_vente_m2_eur: 5200, foncier_eur: 900000, cout_travaux_eur_m2_sdp: 1900 };
const bilan = (e: Record<string, unknown> = ENTREE): MessageProjet => ({ role: 'assistant', text: 'Bilan.', status: 'complete', createdAt: '2026-12-02T10:10:00Z',
  toolCalls: [{ id: 'b', name: 'calculer_bilan_financier', status: 'success', output: JSON.parse(JSON.stringify(calculateChatBilan(e))) }] });
const Q: MessageProjet = { id: 'conv-G', role: 'user', text: 'Prépare le dossier banque.' };
const complet = (e: Record<string, unknown> = ENTREE): DonneesProjet => donneesProjetDepuisConversation([Q, bilan(e)]);
const partiel = (): DonneesProjet => donneesProjetDepuisConversation([Q, bilan({ sdp_m2: 800, foncier_eur: 400000 })]);
// SIREN FICTIFS à clé de Luhn juste (100000009, 200000008) et à clé fausse (100000001).
const SIREN_SOCIETE = '100000009', SIREN_SCCV = '200000008';
const BASE: PiecesDeclarees = {
  permisStatut: 'obtenu', permisDateDepot: '2026-06-01', permisDateObtention: '2026-11-02', permisNumero: 'PC 064 999 26 X0042', permisDateAffichage: '2026-11-05', recoursStatut: 'aucun_recours_connu',
  gfaStatut: 'accord_principe', gfaGarant: 'Banque Fictive du Sud', gfaForme: 'cautionnement',
  promoteurSociete: 'Promotion Fictive SAS', promoteurSiren: SIREN_SOCIETE, promoteurForme: 'SAS', promoteurAnnees: 12, promoteurDirigeants: 'Paul Exemple (président)',
  sccvNom: 'SCCV Les Tilleuls Fictifs', sccvSiren: SIREN_SCCV, sccvAssocies: [{ nom: 'Promotion Fictive SAS', partsPct: 80 }, { nom: 'Investisseur Fictif', partsPct: 20 }],
  beneficiairesEffectifs: [{ nom: 'Paul Exemple', partPct: 64 }],
  operations: [
    { nom: 'Le Clos Fictif', commune: 'Villefictive', logements: 24, caEur: 6420000, anneeLivraison: 2022, statut: 'realise', role: 'promoteur' },
    { nom: 'Les Hauts Fictifs', commune: 'Bourg-Fictif', logements: 18, caEur: 4980000, anneeLivraison: 2024, statut: 'realise', role: 'co_promoteur' },
    { nom: 'Résidence Fictive', commune: 'Villefictive', logements: 30, anneeLivraison: 2027, statut: 'en_cours' },
  ],
  comptesSociete: [{ exercice: 2024, caEur: 4980000, resultatEur: -35000, fondsPropresEur: 1150000 }, { exercice: 2025, caEur: 6420000, resultatEur: 310000, fondsPropresEur: 1460000 }],
  garanties: { hypotheque: true, cautionDirigeants: true, garantieAchevementVrd: true },
  declareLe: { permis: EDITE, recours: EDITE, gfa: EDITE, promoteur: EDITE },
};
type Tableau = Extract<SectionDocument['elements'][number], { type: 'tableau' }>;
const section = (d: DocumentExport, titre: string | RegExp) => { const s = d.sections.find((x) => (typeof titre === 'string' ? x.titre === titre : titre.test(x.titre))); assert.ok(s, String(titre)); return s!; };
const tab = (s: SectionDocument, titre: string | RegExp): Tableau => {
  const t = s.elements.find((e) => e.type === 'tableau' && (typeof titre === 'string' ? e.titre === titre : titre.test(e.titre ?? '')));
  assert.ok(t && t.type === 'tableau', String(titre)); return t as Tableau;
};
const ligne = (t: { lignes: readonly (readonly string[])[] }, debut: string) => { const l = t.lignes.find((x) => x[0].startsWith(debut)); assert.ok(l, debut); return l!; };
const texte = (d: DocumentExport, s: SectionDocument) => textesDuDocument({ ...d, sections: [s], manques: [], legende: undefined }).join('\n');
const vigilance = (d: DocumentExport) => section(d, /^11\./).elements.flatMap((e) => (e.type === 'puces' ? [...e.items] : []));
const INTERDITS = /\bconformes?\b|\bpurgée?s?\b|norme bancaire/i;
const JOINTES = [{ numero: 1, type: 'arrete_pc' as const }, { numero: 2, type: 'liasses_fiscales' as const }, { numero: 3, type: 'liasses_fiscales' as const }, { numero: 4, type: 'attestation_gfa' as const }];
const annexesJointes = (table = JOINTES) => ({ table: table.map((l) => ({ ...l, id: `pj-${l.numero}`, libelleType: l.type, nom: `f${l.numero}.pdf`, nomArchive: `annexe-0${l.numero}.pdf`,
  jointeLe: '2026-12-10T10:00:00Z', dateLisible: '10/12/2026 à 11 h 00', taille: 1000, tailleLisible: '1 ko', empreinteSha256: 'a'.repeat(64), empreinteCourte: 'a'.repeat(16) })), nonJointes: [] });

test('bloc H — saisie : SIREN (9 chiffres, clé vérifiée), bénéficiaires effectifs, rôle, comptes signés ; stockage relu sans perte ; complétude inchangée', () => {
  assert.deepEqual(validerChamp('promoteurSiren', '100 000 009'), { valeur: '100000009' });
  assert.ok('erreur' in validerChamp('sccvSiren', '12345678'));
  assert.ok('erreur' in validerChamp('sccvSiren', 'ABC123456'));
  assert.ok(sirenValide(SIREN_SOCIETE) && sirenValide(SIREN_SCCV) && !sirenValide('100000001') && !sirenValide(null));
  assert.deepEqual(incoherences(BASE), [], 'pièces cohérentes : rien de signalé');
  const inc = incoherences({ ...BASE, promoteurSiren: '100000001', sccvSiren: '100000001', comptesSociete: [{ exercice: 2025 }, { exercice: 2025 }] });
  assert.ok(inc.some((x) => /^Société de promotion : SIREN 100 000 001 — clé de contrôle incorrecte/.test(x)));
  assert.ok(inc.some((x) => /^SCCV : SIREN 100 000 001 — clé de contrôle incorrecte/.test(x)));
  assert.ok(inc.some((x) => /^SCCV : même SIREN que la société de promotion/.test(x)));
  assert.ok(inc.some((x) => /^Comptes de la société : exercice\(s\) 2025 déclaré\(s\) plusieurs fois/.test(x)));
  // Rôle du porteur : choix connu, sinon non enregistré et dit.
  const v = validerOperations([{ nom: 'A', role: 'promoteur' }, { nom: 'B', role: 'maitre' }]);
  assert.deepEqual(v.operations, [{ nom: 'A', role: 'promoteur' }, { nom: 'B' }]);
  assert.match(v.erreurs.join('\n'), /Opération « B » : rôle inconnu — non enregistré/);
  // Comptes : résultat et fonds propres négatifs admis ; CA négatif, année illisible refusés et dits ; ligne vide ignorée.
  const c = validerComptes([{ exercice: '2025', caEur: '1 200 000', resultatEur: '-35 000', fondsPropresEur: '-1000' }, { exercice: '25', caEur: '-3' }, {}, { exercice: '', caEur: '' }]);
  assert.deepEqual(c.comptes, [{ exercice: 2025, caEur: 1200000, resultatEur: -35000, fondsPropresEur: -1000 }]);
  assert.equal(c.erreurs.length, 3, c.erreurs.join('\n')); // 4 lignes reçues (3 au plus), année et CA de la ligne 2
  assert.ok(validerComptes([{}, {}, {}, { exercice: 2020 }]).erreurs[0].startsWith('Comptes : 4 exercices'));
  // Bénéficiaires effectifs : saisie du formulaire (clé partPct), part 0-100 %.
  const r = appliquerStructure({ sccvNom: 'S' }, 'beneficiairesEffectifs', [{ nom: 'Paul Exemple', partPct: '64' }, { nom: 'Lou Exemple', partPct: '140' }, { nom: '', partPct: '' }], EDITE);
  assert.deepEqual(r.pieces.beneficiairesEffectifs, [{ nom: 'Paul Exemple', partPct: 64 }, { nom: 'Lou Exemple' }]);
  assert.match(r.erreurs.join('\n'), /^Bénéficiaire effectif « Lou Exemple » : part entre 0 et 100 % attendue — non enregistrée$/);
  assert.deepEqual(appliquerStructure({}, 'comptesSociete', [{ exercice: '2025', resultatEur: '-1' }], EDITE).pieces, { comptesSociete: [{ exercice: 2025, resultatEur: -1 }] }, 'comptes seuls : pièce « porteur » non renseignée');
  // Stockage du navigateur : relu à l'identique (lecture sans confiance : les valeurs invalides sont écartées).
  const memoire = new Map<string, string>();
  const stockage = { getItem: (k: string) => memoire.get(k) ?? null, setItem: (k: string, x: string) => { memoire.set(k, x); } };
  assert.ok(ecrirePiecesStockees(stockage, 'k', BASE));
  assert.deepEqual(lirePiecesStockees(stockage, 'k'), BASE);
  assert.deepEqual(lirePieces({ promoteurSiren: '12', gfaStatut: 'presumee', gfaCoutPct: 140, beneficiairesEffectifs: 'x', comptesSociete: [{ exercice: 1700 }] }), {});
  // Les ajouts ne comptent pas dans « N pièces sur 10 » (les dix pièces et leurs champs principaux sont inchangés).
  assert.equal(completude({ promoteurSiren: SIREN_SOCIETE, gfaForme: 'cautionnement', gfaCoutEur: 1, comptesSociete: [{ exercice: 2025 }] }).renseignees, 0);
  assert.equal(PIECES.length, 10);
});

test('bloc H — annexe B « Porteur » : SIREN, bénéficiaires effectifs, état des opérations avec rôle, comptes (liasse jointe ou à joindre) ; fiche : 2 lignes', () => {
  const d = dossierBanqueDepuisProjet(complet(), EDITE, { pieces: BASE, annexesJointes: annexesJointes() });
  const b = section(d, TITRE_SECTION_PORTEUR);
  const t = texte(d, b);
  for (const x of ['100 000 009', '200 000 008', 'Paul Exemple', '64 %', 'art. R. 561-1 du code monétaire et financier', 'Promoteur (gérant de la SCCV)', 'Co-promoteur']) assert.ok(t.includes(x), x);
  assert.deepEqual(tab(b, 'État des opérations').tete.at(-1), 'Rôle du porteur');
  assert.equal(ligne(tab(b, 'État des opérations'), 'Résidence Fictive').at(-1), 'non renseigné');
  const comptes = tab(b, /^Comptes de la société de promotion/);
  assert.deepEqual(comptes.lignes.map((l) => l.slice(0, 4)), [['2025', '6 420 000 €', '310 000 €', '1 460 000 €'], ['2024', '4 980 000 €', '-35 000 €', '1 150 000 €']], 'exercice le plus récent en tête, montants tels que déclarés');
  assert.match(comptes.lignes[0][4], /^déclaré par l’utilisateur le 11\/12\/2026 — liasse fiscale jointe \(annexes 2 et 3\)$/);
  // Sans pièce jointe : liasse « à joindre ».
  const sansPj = dossierBanqueDepuisProjet(complet(), EDITE, { pieces: BASE });
  assert.match(tab(section(sansPj, TITRE_SECTION_PORTEUR), /^Comptes/).lignes[0][4], /liasse fiscale à joindre$/);
  // Porteur sans bénéficiaires ni comptes : « non renseignés », rien n'est déduit des associés.
  const nu = sectionPorteur({ sccvNom: 'SCCV Fictive', sccvAssocies: [{ nom: 'A', partsPct: 100 }], declareLe: { promoteur: EDITE } })!;
  const tn = nu.elements.flatMap((e) => (e.type === 'paragraphe' ? [e.texte] : [])).join('\n');
  assert.match(tn, /Bénéficiaires effectifs .* : non renseignés\./);
  assert.match(tn, /Comptes de la société .* : non renseignés — liasse fiscale à joindre\./);
  assert.ok(!nu.elements.some((e) => e.type === 'tableau' && e.titre === 'Bénéficiaires effectifs'));
  assert.equal(annexesJointesDuType(JOINTES, 'kbis'), null);
  // Fiche : deux lignes « Porteur », déclarées ; sans pièce : « non déclarées / non déclarés ».
  const porteurFiche = (x: DocumentExport) => x.fiche!.elements.flatMap((e) => (e.type === 'paragraphe' && e.texte.startsWith('Porteur — ') ? [e.texte] : []));
  assert.deepEqual(porteurFiche(d), [
    'Porteur — références (état des opérations) : 2 réalisées (42 logements), 1 en cours, 0 projetée (déclarées)',
    'Porteur — comptes de la société (dernier exercice) : exercice 2025 : CA 6 420 000 €, résultat 310 000 €, fonds propres 1 460 000 € (déclarés)',
  ]);
  assert.deepEqual(porteurFiche(dossierBanqueDepuisProjet(complet(), EDITE)),
    ['Porteur — références (état des opérations) : non déclarées', 'Porteur — comptes de la société (dernier exercice) : non déclarés']);
  assert.deepEqual(lignesPorteurFiche({ operations: [{ nom: 'X', statut: 'realise' }, { nom: 'Y' }], comptesSociete: [{ exercice: 2025, caEur: 10 }] }).map((l) => l[1]), [
    '1 réalisée, 0 en cours, 0 projetée, 1 sans statut (déclarées)',
    'exercice 2025 : CA 10 €, résultat non renseigné, fonds propres non renseignés (déclarés)',
  ], 'logements des opérations réalisées non tous connus : pas de total');
});

test('bloc I — annexe C « Garanties » : GFA (statut, garant, forme, coût, attestation reliée aux pièces jointes) et sûretés déclaratives, jamais présumées', () => {
  const d = dossierBanqueDepuisProjet(complet(), EDITE, { pieces: BASE, annexesJointes: annexesJointes() });
  assert.deepEqual(d.sections.slice(12, 15).map((s) => s.titre), [TITRE_SECTION_PIECES, TITRE_SECTION_PORTEUR, TITRE_SECTION_GARANTIES]);
  assert.ok(d.sommaire!.includes(TITRE_SECTION_GARANTIES));
  const c = section(d, TITRE_SECTION_GARANTIES);
  const gfa = tab(c, 'Garantie financière d’achèvement (GFA)');
  assert.deepEqual(gfa.lignes.map((l) => l.slice(0, 2)), [
    ['Statut de la garantie', 'Accord de principe'], ['Garant (banque ou assureur)', 'Banque Fictive du Sud'], ['Forme de la garantie', 'Cautionnement (convention de caution)'],
    ['Coût de la garantie', 'non renseigné'], ['Attestation de garantie financière d’achèvement', 'jointe au dossier (annexe 4)'],
  ]);
  assert.match(ligne(gfa, 'Coût de la garantie')[2], /aucune valeur par défaut/);
  const t = texte(d, c);
  for (const x of ['Hypothèque ou promesse d’hypothèque', 'Caution personnelle des dirigeants', 'Garantie d’achèvement des VRD (voiries et réseaux divers)', 'Garanties proposées par le porteur (déclaratives, non constituées à ce stade)']) assert.ok(t.includes(x), x);
  assert.match(t, /Non proposées ou non déclarées : nantissement des parts de la SCCV\./);
  assert.match(t, /attestation jointe alors que la garantie est déclarée « accord de principe » — statut à vérifier/);
  // La GFA a quitté l'annexe A ; l'annexe B renvoie à l'annexe C pour les garanties.
  assert.ok(!section(d, TITRE_SECTION_PIECES).elements.some((e) => e.type === 'tableau' && /Garantie/.test(e.titre ?? '')));
  assert.match(texte(d, section(d, TITRE_SECTION_PORTEUR)), /Garanties proposées par le porteur : voir Annexe C « Garanties »/);
  // Attestation : jamais présumée — état selon le statut déclaré quand rien n'est joint.
  assert.equal(etatAttestationGfa({ gfaStatut: 'obtenue' }, null).texte, 'non jointe — attestation du garant à joindre (garantie déclarée obtenue)');
  assert.equal(etatAttestationGfa({ gfaStatut: 'accord_principe' }, []).texte, 'non jointe — accord de principe du garant à joindre ; attestation à joindre à l’obtention');
  assert.equal(etatAttestationGfa({ gfaStatut: 'non_demandee' }, JOINTES.slice(0, 3)).jointe, false);
  // Sans sûreté déclarée : dit, aucune présumée ; sans GFA ni sûreté : pas d'annexe C.
  const seuleGfa = sectionGaranties({ gfaStatut: 'non_demandee', declareLe: { gfa: EDITE } })!;
  assert.match(seuleGfa.elements.flatMap((e) => (e.type === 'paragraphe' ? [e.texte] : [])).join('\n'), /Sûretés proposées .* : non renseignées — aucune n’est présumée\./);
  assert.equal(ligne(tab(seuleGfa, /^Garantie financière/), 'Statut')[1], 'À solliciter (non demandée)');
  assert.equal(sectionGaranties({ promoteurSociete: 'X' }), null);
  assert.ok(!dossierBanqueDepuisProjet(complet(), EDITE, { pieces: { promoteurSociete: 'X' } }).sections.some((s) => s.titre === TITRE_SECTION_GARANTIES));
  assert.ok(incoherences({ gfaStatut: 'accord_principe' }).includes('Garantie financière d’achèvement : accord de principe déclaré sans garant.'));
  // Fiche : ligne GFA de l'état des pièces complétée (forme, attestation jointe), renvoi « annexes A à C ».
  const pc = tab(d.fiche!, 'État des pièces');
  assert.equal(ligne(pc, 'Garantie')[2], 'Accord de principe — Banque Fictive du Sud — cautionnement — attestation jointe');
  assert.match(textesFiche(d.fiche!).at(-1)!, /justificatifs à joindre : annexes A à C/);
  assert.ok(section(d, /^12\./).elements.some((e) => e.type === 'paragraphe' && /\(annexes A à C\)/.test(e.texte)));
  assert.doesNotMatch(textesDuDocumentComplet(d).join('\n'), INTERDITS);
});

test('bloc C — postes attendus non chiffrés : vigilance « prix de revient sous-estimé » en section 11 et dans la fiche ; aucune valeur par défaut', () => {
  const d = dossierBanqueDepuisProjet(complet(), EDITE);
  const v = vigilance(d);
  const point = v.find((x) => x.startsWith(PREFIXE_PRIX_REVIENT_SOUS_ESTIME));
  assert.equal(point, 'Prix de revient sous-estimé : 4 postes attendus par la banque non chiffrés dans le bilan (garantie financière d’achèvement, commission d’engagement, frais bancaires, frais de structure) — poste non chiffré : le prix de revient est sous-estimé et la marge surestimée d’autant.');
  // Poste de GFA saisi dans le bilan (moteur) : il n'est plus cité ; les autres restent.
  const avecGfa = dossierBanqueDepuisProjet(complet({ ...ENTREE, garantie_financiere_achevement_pct_ca_ht: 1 }), EDITE);
  assert.match(vigilance(avecGfa).find((x) => x.startsWith(PREFIXE_PRIX_REVIENT_SOUS_ESTIME))!, /^Prix de revient sous-estimé : 3 postes .*\(commission d’engagement, frais bancaires, frais de structure\)/);
  assert.equal(vigilancePostesNonChiffres(['Bilan : Frais bancaires — poste à 0 € dans le bilan — à chiffrer.']), 'Prix de revient sous-estimé : 1 poste attendu par la banque non chiffré dans le bilan (frais bancaires) — poste non chiffré : le prix de revient est sous-estimé et la marge surestimée d’autant.');
  assert.equal(vigilancePostesNonChiffres(['Marché : x']), null);
  // Bilan non calculé : aucun poste, aucun point (rien n'est estimé).
  assert.ok(!vigilance(dossierBanqueDepuisProjet(partiel(), EDITE)).some((x) => x.startsWith(PREFIXE_PRIX_REVIENT_SOUS_ESTIME)));
  // Fiche : résumé en une ligne sous les indicateurs, hors des 5 points (il n'en évince aucun).
  const f = d.fiche!;
  assert.ok(f.elements.some((e) => e.type === 'paragraphe' && e.ton === 'fort' && e.texte === 'Prix de revient sous-estimé : 4 postes attendus par la banque non chiffrés au bilan, marge surestimée d’autant (section 11).'));
  assert.equal(resumePrixRevient('Prix de revient sous-estimé : 1 poste attendu …'), 'Prix de revient sous-estimé : 1 poste attendu par la banque non chiffré au bilan, marge surestimée d’autant (section 11).');
  assert.ok(!f.elements.some((e) => e.type === 'puces' && e.items.includes(point!)));
  assert.deepEqual(f.elements.find((e) => e.type === 'puces'), { type: 'puces', items: pointsDeVigilanceFiche(v.filter((x) => x !== point)) });
  assert.match(textesFiche(f).join('\n'), new RegExp(`Principaux points de vigilance \\(\\d sur ${v.length} ;`));
});

test('bloc C — coût de GFA déclaré : ligne d’information « indicatif, hors bilan calculé », montants du bilan inchangés, pas de double compte', () => {
  const p = complet();
  const b = p.bilan!;
  assert.equal(b.etat, 'complet');
  const sans = dossierBanqueDepuisProjet(p, EDITE, { pieces: BASE });
  const avec = dossierBanqueDepuisProjet(p, EDITE, { pieces: { ...BASE, gfaCoutEur: 45000 } });
  // Montants du bilan calculé : tableaux de la section 7 et de la synthèse identiques.
  const tableaux = (d: DocumentExport, re: RegExp) => section(d, re).elements.filter((e) => e.type === 'tableau');
  assert.deepEqual(tableaux(avec, /^7\./), tableaux(sans, /^7\./));
  assert.deepEqual(section(avec, /^1\./), section(sans, /^1\./));
  // Ligne d'information séparée (encadré) en section 7.
  const resInd = b.resultat! - 45000, margeInd = Math.round((resInd / b.caHt!) * 1000) / 10;
  const info = section(avec, /^7\./).elements.filter((e) => e.type === 'encadre' && e.lignes.some((l) => l.includes(LIB_INDICATIF_HORS_BILAN)));
  assert.equal(info.length, 1);
  assert.ok(!section(sans, /^7\./).elements.some((e) => e.type === 'encadre' && e.lignes.some((l) => l.includes(LIB_INDICATIF_HORS_BILAN))));
  const l = (info[0] as Extract<typeof info[0], { type: 'encadre' }>).lignes[0];
  assert.ok(l.startsWith('Information (indicatif, hors bilan calculé) : avec le coût de garantie financière d’achèvement déclaré par l’utilisateur (45 000 €)'), l);
  assert.ok(l.includes(`et la marge de ${String(b.margePct).replace('.', ',')} % à ${String(margeInd).replace('.', ',')} % du CA HT`), l);
  assert.match(l, /n’intègrent pas ce coût \(détail : annexe C\)\.$/);
  // Annexe C : tableau d'impact libellé « indicatif, hors bilan calculé ».
  const imp = tab(section(avec, TITRE_SECTION_GARANTIES), /^Impact du coût de GFA déclaré sur la marge \(indicatif, hors bilan calculé\)$/);
  assert.equal(ligne(imp, 'Coût de GFA déclaré')[1], '45 000 €');
  assert.match(ligne(imp, 'Résultat indicatif')[2], /^indicatif, hors bilan calculé/);
  // Vigilance et fiche : le coût déclaré est rappelé, toujours « indicatif, hors bilan calculé ».
  assert.match(vigilance(avec).find((x) => x.startsWith(PREFIXE_PRIX_REVIENT_SOUS_ESTIME))!, /Coût de garantie financière d’achèvement déclaré par l’utilisateur : 45 000 €, marge indicative de .* \(indicatif, hors bilan calculé\)\.$/);
  assert.match(ligne(tab(avec.fiche!, 'État des pièces'), 'Garantie')[2], /coût déclaré 45 000 € \(marge indicative \d+,\d %, hors bilan calculé\)$/);
  // BANQUE-GFA-CHAT-1 (changement voulu) : coût en % du CA HT, appliqué au CA HT du bilan (base du moteur) ; écart € / % signalé.
  // L'ancienne saisie en % du CA TTC n'est plus convertie (base ambiguë) : aucun montant.
  assert.deepEqual(coutGfaDeclare({ gfaCoutPctCaHt: 1 }, 2000000), { coutEur: 20000, origine: 'pct' });
  assert.deepEqual(coutGfaDeclare({ gfaCoutPctCaHt: 1 }, null), { coutEur: null, origine: 'pct' });
  assert.deepEqual(coutGfaDeclare({ gfaCoutPct: 1 }, 2000000), { coutEur: null, origine: null });
  assert.deepEqual(coutGfaDeclare({}, 2000000), { coutEur: null, origine: null });
  const pctDoc = dossierBanqueDepuisProjet(p, EDITE, { pieces: { ...BASE, gfaCoutPctCaHt: 1.2, gfaCoutEur: 1000 } });
  const tC = texte(pctDoc, section(pctDoc, TITRE_SECTION_GARANTIES));
  assert.match(tC, /coût déclaré en euros \(1 000 €\) différent du coût déclaré en pourcentage \(1,2 % du CA HT du bilan, soit .* €\)/);
  // Pas de double compte : le bilan porte déjà un poste de GFA chiffré (saisi dans le moteur).
  const gfaMoteur = complet({ ...ENTREE, garantie_financiere_achevement_pct_ca_ht: 1 });
  const dm = dossierBanqueDepuisProjet(gfaMoteur, EDITE, { pieces: { ...BASE, gfaCoutEur: 45000 } });
  assert.ok(!section(dm, /^7\./).elements.some((e) => e.type === 'encadre' && e.lignes.some((x) => x.includes(LIB_INDICATIF_HORS_BILAN))));
  // BANQUE-GFA-CHAT-1 (changement voulu) : « déjà au bilan » au lieu de « non calculé » (même explication du non-ajout).
  assert.match(texte(dm, section(dm, TITRE_SECTION_GARANTIES)), /déjà au bilan — le bilan calculé porte déjà un poste de garantie financière d’achèvement \(.* €\) : coût déclaré non ajouté, pour éviter un double compte/);
  // Projet incomplet : impact non calculé, aucun montant inventé dans les sections 1 à 11 ni dans la fiche.
  const dp = dossierBanqueDepuisProjet(partiel(), EDITE, { pieces: { ...BASE, gfaCoutPctCaHt: 1 } });
  assert.equal(impactIndicatifGfa({ gfaCoutPctCaHt: 1 }, {}).etat, 'non_calcule');
  assert.deepEqual(impactIndicatifGfa({ gfaCoutPct: 1 }, { caHt: 10, resultat: 5 }), { etat: 'a_ressaisir', ancienPctCaTtc: 1 });
  assert.equal(impactIndicatifGfa({ gfaCoutEur: 10 }, { caHt: null, resultat: 5 }).etat, 'non_calcule');
  assert.equal(impactIndicatifGfa({}, { caHt: 10, resultat: 5 }).etat, 'sans_cout');
  assert.equal(ligneInformationGfa({ etat: 'sans_cout' }), null);
  assert.doesNotMatch(textesDuDocument({ ...dp, sections: dp.sections.slice(0, 11), manques: [], legende: undefined }).join('\n'), /\d\s?€/);
  assert.match(texte(dp, section(dp, TITRE_SECTION_GARANTIES)), /Coût correspondant en euros\nnon calculé\nCA HT du bilan non renseigné/);
  assert.deepEqual(detailsGfaFiche({ gfaCoutPctCaHt: 1 }, { attestationGfaJointe: false, impactGfa: null }), ['coût déclaré 1 % du CA HT']);
  assert.deepEqual(detailsGfaFiche({ gfaCoutPct: 1 }, { attestationGfaJointe: false, impactGfa: null }), ['coût à ressaisir (ancienne saisie 1 % du CA TTC)']);
  assert.doesNotMatch(textesFiche(dp.fiche!).join('\n'), /marge indicative/);
});

test('bloc G — date indicative de fin des délais de recours et de retrait : bornes, affichage tardif, régime avant / après le 28/11/2025', () => {
  // Contentieux des tiers : affichage + 2 mois ; retrait : délivrance + 3 mois ; la plus tardive des deux.
  assert.equal(ajouterMois('2026-12-31', 2), '2027-02-28', 'fin de mois ramenée');
  assert.equal(ajouterMois('2027-12-31', 2), '2028-02-29', 'année bissextile');
  assert.equal(ajouterMois('2025-11-30', 3), '2026-02-28');
  assert.equal(ajouterMois('2026-01-31', 1), '2026-02-28');
  // Affichage le jour de la délivrance : retrait (3 mois) plus tardif.
  assert.equal(delaisRecours({ permisDateObtention: '2026-03-10', permisDateAffichage: '2026-03-10' }).dateIndicative, '2026-06-10');
  // Affichage un mois après : les deux délais tombent le même jour.
  assert.equal(delaisRecours({ permisDateObtention: '2026-03-10', permisDateAffichage: '2026-04-10' }).dateIndicative, '2026-06-10');
  // Affichage tardif (trois mois après) : la fin du recours des tiers fait la date.
  assert.deepEqual(delaisRecours({ permisDateObtention: '2026-03-10', permisDateAffichage: '2026-06-15' }), { finRecoursTiers: '2026-08-15', finRetrait: '2026-06-10', dateIndicative: '2026-08-15', manques: [] });
  // Régime : décisions intervenues à compter du 28/11/2025 (art. L. 600-12-2, loi n° 2025-1129) ; avant : régime antérieur.
  assert.equal(DATE_REGIME_RECOURS_2025, '2025-11-28');
  assert.equal(regimeDelaisRecours({ permisDateObtention: '2025-11-27' }).regime, 'anterieur');
  assert.equal(regimeDelaisRecours({ permisDateObtention: '2025-11-28' }).regime, 'loi_2025');
  assert.equal(regimeDelaisRecours({}).regime, null);
  assert.match(regimeDelaisRecours({ permisDateObtention: '2025-11-28' }).texte, /recours gracieux ou hiérarchique doit être formé dans le mois et ne proroge pas le délai de recours contentieux de deux mois/);
  assert.match(regimeDelaisRecours({ permisDateObtention: '2025-10-01' }).texte, /prorogeait le délai de recours contentieux ; la date indicative suppose qu’aucun recours gracieux n’a été formé/);
  // Même calcul dans les deux régimes (le code suppose qu'aucun recours n'a été formé : attestation de non-recours).
  const avant = delaisRecours({ permisDateObtention: '2025-10-01', permisDateAffichage: '2025-10-03' }), apres = delaisRecours({ permisDateObtention: '2025-12-01', permisDateAffichage: '2025-12-03' });
  assert.deepEqual([avant.dateIndicative, apres.dateIndicative], ['2026-01-01', '2026-03-01']);
  // Dossier : libellé imposé, régime cité en annexe A, jamais « purgé ».
  for (const [obt, re] of [['2025-10-01', /régime antérieur/], ['2026-11-02', /régime de l’art\. L\. 600-12-2/]] as const) {
    const d = dossierBanqueDepuisProjet(complet(), EDITE, { pieces: { ...BASE, permisDateObtention: obt, permisDateDepot: '2025-06-01', permisDateAffichage: obt } });
    const a = section(d, TITRE_SECTION_PIECES);
    const rec = tab(a, 'Affichage et délais de recours');
    assert.equal(rec.lignes.at(-1)![0], 'Date indicative de fin des délais de recours et de retrait');
    assert.equal(rec.lignes.at(-1)![2], `calcul Mimmoza — ${MENTION_DATE_RECOURS}`);
    assert.equal(MENTION_DATE_RECOURS, 'date indicative de fin des délais de recours et de retrait — attestation de non-recours à joindre');
    assert.match(texte(d, a), re);
    assert.match(ligne(tab(d.fiche!, 'État des pièces'), 'Permis')[2], /date indicative de fin des délais de recours et de retrait : .* \(attestation de non-recours à joindre\)/);
    assert.doesNotMatch(textesDuDocument({ ...d, sections: d.sections.slice(11), manques: [] }).join('\n'), /purg/i);
  }
});

test('rendu : PDF et Word portent les annexes B et C, la ligne indicative ; fiche sur une page ; formulaire (porteur, comptes, sûretés avec la GFA)', async () => {
  const d = dossierBanqueDepuisProjet(complet(), EDITE, { pieces: { ...BASE, gfaCoutEur: 45000 }, annexesJointes: annexesJointes() });
  const pdf = construirePdfDocument(d);
  const pages = Array.from({ length: pdf.getNumberOfPages() }, (_, i) => (pdf.internal as unknown as { pages: string[][] }).pages[i + 1].join('\n'));
  const tout = pages.join('\n');
  for (const re of [/Annexe C/, /hors bilan calcul/, /200.000.008/, /Prix de revient sous-estim/, /Co-promoteur/]) assert.match(tout, re, String(re));
  assert.equal(pdf.getNumberOfPages(), construirePdfDocument({ ...d, fiche: undefined }).getNumberOfPages() + 1, 'la fiche tient sur une page');
  assert.match(pages[1], /Montants : calcul Mimmoza/, 'dernière ligne de la fiche sur sa page');
  // Fiche « maximale » (toutes les lignes ajoutées renseignées, durée du crédit, coût en € et en %, 5 opérations) : une page.
  const max = dossierBanqueDepuisProjet(complet(), EDITE, { annexesJointes: annexesJointes(), pieces: { ...BASE, gfaCoutEur: 45000, gfaCoutPctCaHt: 1.2, creditDureeMois: 24, creditSollicite: 3197531, apportFondsPropres: 802468,
    foncierNature: 'compromis', foncierDateSignature: '2026-10-15', reservationsNombre: 7, reservationsMontant: 1357911,
    operations: [...BASE.operations!, { nom: 'D', statut: 'projete' }, { nom: 'E' }], comptesSociete: [{ exercice: 2025, caEur: 12345678, resultatEur: -1234567, fondsPropresEur: 2345678 }] } });
  assert.equal(construirePdfDocument(max).getNumberOfPages(), construirePdfDocument({ ...max, fiche: undefined }).getNumberOfPages() + 1, 'fiche maximale sur une page');
  const xml = await (await JSZip.loadAsync(await Packer.toBuffer(construireWordDocument(d)))).file('word/document.xml')!.async('string');
  for (const x of ['Annexe C — Garanties', 'Bénéficiaires effectifs', 'indicatif, hors bilan calculé', 'Porteur — références', 'Garantie d’achèvement des VRD']) assert.ok(xml.includes(x), x);
  // Formulaire : champs et groupes ajoutés, sûretés dans la pièce GFA.
  const html = renderToStaticMarkup(h(PiecesBanque, { pieces: BASE, onChange: () => {}, aujourdhui: EDITE }));
  for (const x of ['SIREN de la société de promotion', 'SIREN de la SCCV', 'aria-label="Bénéficiaires effectifs"', 'aria-label="Comptes de la société de promotion"', 'Rôle du porteur — ligne 1',
    'Forme de la garantie', 'Coût de la garantie, en % du CA HT (%)', 'Coût de la garantie (€)', 'Accord de principe', 'Garantie d’achèvement des VRD', 'hors bilan calculé', 'régime de l’art. L. 600-12-2']) assert.ok(html.includes(x), x);
  const iGfa = html.indexOf('Garantie financière d’achèvement</legend>'), iSur = html.indexOf('aria-label="Garanties proposées (déclaratives)"'), iPorteur = html.indexOf('Porteur et références</legend>');
  assert.ok(iGfa > 0 && iSur > iGfa && iSur < iPorteur, 'sûretés dans la pièce GFA');
  assert.equal((html.match(/aria-label="Exercice \(année\) — exercice \d"/g) ?? []).length, 2, 'deux exercices');
  assert.ok(appliquerSaisie({}, 'gfaStatut', 'accord_principe', EDITE).pieces.gfaStatut === 'accord_principe');
});
