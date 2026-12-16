// src/spaces/copilot/rendu/export/banquePieces1.test.ts
// BANQUE-PIECES-1 — pièces du dossier banque DÉCLARÉES par l'utilisateur (maîtrise foncière, permis, purge, pré-
// commercialisation, GFA, références du promoteur, contact, date de démarrage, apport, crédit sollicité). Données FICTIVES.
// Sans pièce : dossier strictement identique ; avec pièces : annexe A « déclaré par l'utilisateur le … — justificatif à
// joindre », section 12 réduite à ce qui manque encore, montants déclarés jamais mêlés au bilan ; incohérences signalées ;
// stockage séparé par conversation ; brochure : seul le contact déclaré.
// ESBUILD_MODULE=… node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/banquePieces1.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Packer } from 'docx';
import { calculateChatBilan } from '../../../../../supabase/functions/_shared/finance/chatBilan.ts';
import type { BlocContraintesReglementaires } from '../../../../../supabase/functions/_shared/conversation/blocs.ts';
import { donneesProjetDepuisConversation, type MessageProjet } from './donneesProjet.ts';
import { PIECES_BANCAIRES_NON_PRODUITES, dossierBanqueDepuisProjet } from './dossierBanque.ts';
import { SEUIL_PRECOMMERCIALISATION_PCT, TITRE_SECTION_GARANTIES, TITRE_SECTION_PIECES, TITRE_SECTION_PORTEUR, tauxPrecommercialisation } from './dossierBanquePieces.ts';
import { brochureDepuisProjet, modeleBrochure } from './brochure.ts';
import { textesDuDocument, type DocumentExport } from './documentExport.ts';
import { construirePdfDocument } from './documentExportPdf.ts';
import { construireWordDocument } from './documentExportWord.ts';
import {
  ajouterMois, appliquerSaisie, appliquerStructure, delaisRecours, MENTION_DATE_RECOURS, REFERENCES_DELAIS_RECOURS, validerOperations, aucunePiece, clePiecesConversation, completude, complementsAvecContactDeclare, ecrirePiecesStockees, incoherences,
  lirePieces, lirePiecesStockees, PIECES, validerChamp, type PiecesDeclarees,
} from './piecesDeclarees.ts';
import { PiecesBanque } from '../../components/PiecesBanque.tsx';

const EDITE = '2026-12-08';
const URBA: BlocContraintesReglementaires = {
  type: 'contraintes_reglementaires', titre: 'Urbanisme — 64999000AB0123, Villefictive', zone: 'UB', document: 'PLU de Villefictive (FICTIF)',
  statutGlobal: 'a_verifier_professionnel', messageStatut: 'Synthèse indicative : à vérifier par un professionnel.',
  regles: [{ libelle: 'Hauteur maximale', valeur: '12 m', statut: 'lue', source: 'Règlement du PLU (FICTIF)', reference: 'Article UB 10, p. 29' }],
  risques: [{ libelle: 'Retrait-gonflement des argiles', valeur: 'Exposition moyenne', statut: 'constate', source: 'Géorisques', date: 'consulté le 02/12/2026' }],
  enveloppe: null, nonResolues: [], lienCarte: null, dateConsultation: '02/12/2026',
};
const conversation = (premierId = 'conv-A'): MessageProjet[] => [
  { id: premierId, role: 'user', text: 'Prépare le dossier banque.' },
  { role: 'assistant', text: 'Synthèse faite.', status: 'complete', createdAt: '2026-12-02T10:00:00Z', toolCalls: [{ id: 'tc-u', name: 'synthese_urbanisme', status: 'success', output: { status: 'ok', source: 'synthese_urbanisme', data: {
    version: 'urba-2', parcelle: { idu: '64999000AB0123', commune: 'Villefictive', code_insee: '64999', surface_m2: 1450, lat: 43.3, lon: -1.5 },
    sources: [{ nom: 'Géoportail de l’urbanisme (FICTIF)', date: '2026-11-30', url: null }], mention: 'Synthèse indicative.', bloc_affichage: URBA } } }] },
  { role: 'assistant', text: 'Bilan.', status: 'complete', createdAt: '2026-12-02T10:10:00Z', toolCalls: [{ id: 'tc-b', name: 'calculer_bilan_financier', status: 'success',
    output: JSON.parse(JSON.stringify(calculateChatBilan({ titre: 'Résidence des Tilleuls (FICTIF)', sdp_m2: 1200, prix_vente_m2_eur: 5200, foncier_eur: 900000, cout_travaux_eur_m2_sdp: 1900 }))) }] },
] as MessageProjet[];
const projet = () => donneesProjetDepuisConversation(conversation());

/** Toutes les pièces, cohérentes (valeurs FICTIVES, choisies pour ne coïncider avec aucun montant du bilan). */
const TOUTES: PiecesDeclarees = {
  foncierNature: 'compromis', foncierDateSignature: '2026-10-15', foncierPrix: 913579, foncierConditions: 'Obtention du permis de construire définitif ; financement', foncierDateLimite: '2027-06-30',
  permisStatut: 'obtenu', permisDateDepot: '2026-06-01', permisDateObtention: '2026-11-02', permisNumero: 'PC 064 999 26 X0042', permisDateAffichage: '2026-11-05', recoursStatut: 'aucun_recours_connu',
  reservationsNombre: 7, reservationsMontant: 1357911, gfaStatut: 'demandee', gfaGarant: 'Banque Fictive du Sud',
  promoteurSociete: 'Promotion Fictive SAS', promoteurForme: 'SAS', promoteurAnnees: 12, promoteurDirigeants: 'Paul Exemple (président)',
  sccvNom: 'SCCV Les Tilleuls Fictifs', sccvAssocies: [{ nom: 'Promotion Fictive SAS', partsPct: 80 }, { nom: 'Investisseur Fictif', partsPct: 20 }],
  operations: [
    { nom: 'Le Clos Fictif', commune: 'Villefictive', logements: 24, caEur: 6420000, anneeLivraison: 2022, statut: 'realise' },
    { nom: 'Les Hauts Fictifs', commune: 'Bourg-Fictif', logements: 18, caEur: 4980000, anneeLivraison: 2024, statut: 'realise' },
    { nom: 'Résidence Fictive', commune: 'Villefictive', logements: 30, anneeLivraison: 2027, statut: 'en_cours' },
  ],
  garanties: { hypotheque: true, nantissementParts: true, cautionDirigeants: true, autre: 'Cession Dailly des réservations' },
  contactNom: 'Jeanne Exemple', contactTelephone: '05 00 00 00 00', contactEmail: 'contact@exemple.invalid',
  dateDemarrage: '2027-03-01', apportFondsPropres: 802468, creditSollicite: 3197531,
  declareLe: Object.fromEntries(PIECES.map((p) => [p.cle, EDITE])),
};
const section = (d: DocumentExport, titre: RegExp | string) => d.sections.find((s) => (typeof titre === 'string' ? s.titre === titre : titre.test(s.titre)));
const puces12 = (d: DocumentExport) => section(d, /^12\./)!.elements.flatMap((e) => (e.type === 'puces' ? [...e.items] : []));
const textes = (d: DocumentExport) => textesDuDocument(d).join('\n');

test('sans pièce : dossier STRICTEMENT identique (12 sections, section 12 = manques du projet + six pièces non produites)', () => {
  const d = projet();
  const avant = JSON.stringify(dossierBanqueDepuisProjet(d, EDITE));
  for (const options of [{}, { pieces: {} }, { pieces: null }, { pieces: lirePieces({ foncierPrix: -1, dateDemarrage: '2027-13-01', permisStatut: 'inconnu' }) },
    { pieces: { declareLe: { foncier: EDITE } } }, { dateDemarrage: 'mars 2027' }, { dateDemarrage: null }]) {
    assert.equal(JSON.stringify(dossierBanqueDepuisProjet(d, EDITE, options)), avant, JSON.stringify(options));
  }
  const doc = dossierBanqueDepuisProjet(d, EDITE);
  assert.equal(doc.sections.length, 12);
  assert.equal(doc.sections.at(-1)!.titre, '12. Données manquantes');
  assert.deepEqual(puces12(doc).slice(-PIECES_BANCAIRES_NON_PRODUITES.length), [...PIECES_BANCAIRES_NON_PRODUITES]);
  assert.doesNotMatch(textes(doc), /déclaré par l’utilisateur|Annexe A/);
});

test('toutes les pièces : annexe A « déclaré par l’utilisateur le … — justificatif à joindre » ; sections 1 à 11 inchangées ; montants déclarés à part', async () => {
  const d = projet();
  const sans = dossierBanqueDepuisProjet(d, EDITE);
  const avec = dossierBanqueDepuisProjet(d, EDITE, { pieces: TOUTES });
  // BANQUE-GARANTIES-1 : annexe C « Garanties » (GFA et sûretés proposées) après A et B.
  assert.equal(avec.sections.length, 15);
  assert.deepEqual(avec.sections.slice(12).map((s) => s.titre), [TITRE_SECTION_PIECES, TITRE_SECTION_PORTEUR, TITRE_SECTION_GARANTIES]);
  // BANQUE-INTEGRATION-1 (fusion) : les sections 7 (indicateurs du comité : pré-commercialisation et apport déclarés),
  // 9 (calendrier daté par la date de démarrage déclarée) et 11 (vigilance) reprennent désormais les pièces ; leurs
  // montants calculés sont vérifiés inchangés par banqueIntegration1.test.ts. Les autres sections 1 à 11 sont identiques.
  const horsRaccordements = (d: DocumentExport) => d.sections.slice(0, 11).filter((_, i) => ![6, 8, 10].includes(i));
  assert.deepEqual(horsRaccordements(avec), horsRaccordements(sans), 'aucun chiffre calculé ne change');
  assert.deepEqual(avec.couverture, sans.couverture);
  const annexe = section(avec, TITRE_SECTION_PIECES)!;
  assert.ok(annexe);
  const t = textesDuDocument({ ...avec, sections: [annexe], manques: [] }).join('\n');
  for (const attendu of ['Compromis (promesse synallagmatique) de vente', '15/10/2026', '913 579 €', 'Obtention du permis de construire définitif ; financement', '30/06/2027',
    'Obtenu', '01/06/2026', '02/11/2026', 'PC 064 999 26 X0042', '05/11/2026', 'Aucun recours ni retrait connu à ce jour (attestation de non-recours à joindre)', '1 357 911 €',
    'Jeanne Exemple', '01/03/2027', '802 468 €', '3 197 531 €', '02/02/2027', MENTION_DATE_RECOURS]) assert.ok(t.includes(attendu), attendu);
  // BANQUE-GARANTIES-1 : la GFA est présentée dans l'annexe C (rubrique « Garanties »).
  const tC = textesDuDocument({ ...avec, sections: [section(avec, TITRE_SECTION_GARANTIES)!], manques: [] }).join('\n');
  for (const attendu of ['Demandée', 'Banque Fictive du Sud']) assert.ok(tC.includes(attendu), attendu);
  // Jamais « purgé » dans ce qu'écrit BANQUE-PIECES-1 (annexes et section 12) ; la phase « Purge des recours » du
  // planning du moteur (section 9, BANQUE-TRESORERIE-1) n'est pas de ce lot.
  assert.doesNotMatch(textesDuDocument({ ...avec, sections: avec.sections.slice(11), manques: [] }).join('\n'), /purg/i, 'jamais « purgé »');
  assert.match(t, /déclaré par l’utilisateur le 08\/12\/2026 — justificatif à joindre/);
  assert.match(t, /Justificatif à joindre : copie de la promesse ou du compromis/);
  // Apport et crédit : tableau à part, dits DÉCLARÉS, jamais additionnés au bilan.
  const tabMontants = annexe.elements.find((e) => e.type === 'tableau' && /montants DÉCLARÉS/.test(e.titre ?? ''));
  assert.ok(tabMontants && tabMontants.type === 'tableau');
  assert.deepEqual(tabMontants.lignes.map((l) => l[0]), ['Apport en fonds propres prévu', 'Montant de crédit sollicité']);
  assert.match(t, /ne proviennent pas du moteur de bilan Mimmoza, n’y sont pas intégrés et ne sont additionnés ni comparés/);
  const tSections1a11 = textesDuDocument({ ...avec, sections: avec.sections.slice(0, 11), manques: [] }).join('\n');
  for (const m of ['802 468', '3 197 531', '913 579', '1 357 911', '6 420 000']) assert.ok(!tSections1a11.includes(m), m);
  // Section 12 : plus aucune des six pièces « non renseignées », justificatifs listés.
  const s12 = puces12(avec);
  for (const l of PIECES_BANCAIRES_NON_PRODUITES) assert.ok(!s12.includes(l), l);
  assert.ok(!avec.manques.some((l) => /Montant de crédit sollicité|Apport en fonds propres prévu|Contact du porteur/.test(l)));
  for (const m of avec.manques) assert.ok(s12.includes(m), m);
  assert.ok(s12.some((l) => /^Fonds propres : un apport est déclaré/.test(l)) || !puces12(sans).some((l) => /^Fonds propres apportés/.test(l)));
  assert.ok(s12.some((l) => /^Maîtrise foncière \(déclaré par l’utilisateur le 08\/12\/2026\) : copie de la promesse/.test(l)));
  assert.ok(s12.some((l) => /^Garantie financière d’achèvement .*accord de principe/.test(l)));
  assert.ok(avec.manques.length < sans.manques.length);
  assert.doesNotMatch(textes(avec), /\bconforme\b/i);
  // Les rendus PDF et Word acceptent la nouvelle section.
  assert.ok(construirePdfDocument(avec).getNumberOfPages() >= 2);
  assert.ok((await Packer.toBuffer(construireWordDocument(avec))).byteLength > 1000);
});

test('pièces partielles et date de démarrage passée au constructeur : seul ce qui manque encore reste en section 12', () => {
  const d = projet();
  const p: PiecesDeclarees = { permisStatut: 'obtenu', permisDateDepot: '2026-06-01', declareLe: { permis: EDITE } };
  const doc = dossierBanqueDepuisProjet(d, EDITE, { pieces: p, dateDemarrage: '2027-03-01' });
  const s12 = puces12(doc);
  assert.ok(s12.includes(PIECES_BANCAIRES_NON_PRODUITES[0]), 'maîtrise foncière toujours manquante');
  assert.ok(!s12.includes(PIECES_BANCAIRES_NON_PRODUITES[1]));
  assert.ok(s12.includes('Affichage du permis et situation des recours : non renseignés'));
  assert.ok(s12.includes('Permis de construire : date d’obtention, numéro du permis non renseigné(s)'));
  assert.ok(!s12.includes(PIECES_BANCAIRES_NON_PRODUITES[5]), 'date de démarrage fournie par le constructeur');
  assert.ok(s12.includes('Montant de crédit sollicité : non renseigné'));
  assert.ok(s12.includes('Apport en fonds propres prévu : non renseigné'));
  const t = textesDuDocument({ ...doc, sections: [section(doc, TITRE_SECTION_PIECES)!], manques: [] }).join('\n');
  assert.match(t, /01\/03\/2027/);
  assert.match(t, /déclaré par l’utilisateur \(date de déclaration non renseignée\)/, 'date de déclaration jamais inventée');
});

test('validation : dates ISO, montants ≥ 0, pourcentages 0-100 ; une valeur invalide n’est pas enregistrée', () => {
  assert.equal(validerChamp('foncierPrix', '1 250 000,50').valeur, 1250000.5);
  assert.match(validerChamp('foncierPrix', '-10').erreur!, /négatif — non enregistré/);
  assert.match(validerChamp('reservationsPctCa', '120').erreur!, /entre 0 et 100/);
  assert.equal(validerChamp('reservationsPctCa', '100').valeur, 100);
  assert.match(validerChamp('reservationsNombre', '2,5').erreur!, /entier/);
  assert.match(validerChamp('dateDemarrage', '2026-02-31').erreur!, /date invalide/);
  assert.match(validerChamp('dateDemarrage', '01/03/2027').erreur!, /AAAA-MM-JJ/);
  assert.match(validerChamp('permisStatut', 'accorde').erreur!, /choix inconnu/);
  assert.equal(validerChamp('creditSollicite', '  ').valeur, undefined);
  const p0: PiecesDeclarees = { creditSollicite: 1000, declareLe: { credit: '2026-12-01' } };
  const r = appliquerSaisie(p0, 'creditSollicite', '-5', EDITE);
  assert.equal(r.pieces, p0, 'pièces inchangées');
  assert.ok(r.erreur);
  const ok = appliquerSaisie(p0, 'creditSollicite', '2 000 000', EDITE);
  assert.deepEqual(ok, { pieces: { creditSollicite: 2000000, declareLe: { credit: EDITE } }, erreur: null });
  assert.deepEqual(appliquerSaisie(ok.pieces, 'creditSollicite', '', EDITE).pieces, {}, 'champ vidé : pièce et date retirées');
  assert.deepEqual(lirePieces({ foncierPrix: -5, reservationsPctCa: 150, dateDemarrage: '2026-13-01', foncierNature: 'xx', inconnu: 1, apportFondsPropres: 0, declareLe: { apport: EDITE, credit: EDITE } }),
    { apportFondsPropres: 0, declareLe: { apport: EDITE } });
  for (const v of [null, 3, 'x', [], JSON.parse('{"__proto__":{"creditSollicite":5}}')]) assert.deepEqual(lirePieces(v), {});
});

test('pièces incohérentes : SIGNALÉES (formulaire et annexe), jamais corrigées', () => {
  const p: PiecesDeclarees = {
    foncierNature: 'promesse_unilaterale', foncierDateSignature: '2026-10-15', foncierDateLimite: '2026-09-01',
    permisStatut: 'obtenu', permisDateDepot: '2026-11-02', permisDateObtention: '2026-06-01', permisDateAffichage: '2026-05-01',
    reservationsNombre: 0, reservationsMontant: 250000, gfaStatut: 'obtenue', dateDemarrage: '2026-01-15',
  };
  const inc = incoherences(p);
  assert.equal(inc.length, 6, inc.join('\n'));
  assert.ok(inc.some((x) => /date d’obtention \(01\/06\/2026\) antérieure à la date de dépôt \(02\/11\/2026\)/.test(x)));
  assert.ok(inc.some((x) => /premier affichage \(01\/05\/2026\) antérieur à l’obtention/.test(x)));
  assert.ok(inc.some((x) => /date limite de réalisation \(01\/09\/2026\) antérieure à la signature/.test(x)));
  assert.ok(inc.some((x) => /Date prévue de démarrage des travaux \(15\/01\/2026\) antérieure à l’obtention du permis/.test(x))); // titre renommé, autorisé par Albé (08/12, 18 h 20)
  assert.ok(inc.some((x) => /aucune réservation déclarée mais un montant/.test(x)));
  assert.ok(inc.some((x) => /obtenue sans garant/.test(x)));
  assert.deepEqual(incoherences({ permisStatut: 'depose', permisNumero: 'PC 1' }).length, 1);
  assert.deepEqual(incoherences(TOUTES), []);
  const doc = dossierBanqueDepuisProjet(projet(), EDITE, { pieces: p });
  const annexe = section(doc, TITRE_SECTION_PIECES)!;
  const alerte = annexe.elements.find((e) => e.type === 'encadre' && e.ton === 'alerte' && /^Incohérences/.test(e.lignes[0]));
  assert.ok(alerte && alerte.type === 'encadre');
  // BANQUE-GARANTIES-1 : l'incohérence de la GFA est signalée dans l'annexe C (rubrique « Garanties »), les 5 autres en annexe A.
  assert.match(alerte.lignes[0], /Incohérences signalées \(5\), non corrigées/);
  const alerteC = section(doc, TITRE_SECTION_GARANTIES)!.elements.find((e) => e.type === 'encadre' && e.ton === 'alerte');
  assert.ok(alerteC && alerteC.type === 'encadre' && alerteC.lignes.some((x) => /obtenue sans garant/.test(x)));
  const t = textesDuDocument({ ...doc, sections: [annexe], manques: [] }).join('\n');
  assert.match(t, /01\/06\/2026/); assert.match(t, /02\/11\/2026/, 'dates affichées telles que déclarées');
});

test('stockage par conversation : clés séparées, lecture sans confiance, stockage indisponible sans erreur', () => {
  const memoire = new Map<string, string>();
  const stockage = { getItem: (k: string) => memoire.get(k) ?? null, setItem: (k: string, v: string) => { memoire.set(k, v); } };
  const cleA = clePiecesConversation(conversation('conv-A')), cleB = clePiecesConversation(conversation('conv-B'));
  assert.equal(cleA, 'mimmoza.banque.pieces.v1:conv-A');
  assert.notEqual(cleA, cleB);
  assert.equal(clePiecesConversation([{ id: null }, { id: 'm2' }]), 'mimmoza.banque.pieces.v1:m2', 'même règle que le choix d’illustration');
  assert.equal(clePiecesConversation([]), 'mimmoza.banque.pieces.v1:conversation');
  assert.ok(ecrirePiecesStockees(stockage, cleA, TOUTES));
  assert.deepEqual(lirePiecesStockees(stockage, cleA), TOUTES);
  assert.deepEqual(lirePiecesStockees(stockage, cleB), {}, 'conversation B : aucune pièce');
  ecrirePiecesStockees(stockage, cleB, { creditSollicite: 1 });
  assert.deepEqual(lirePiecesStockees(stockage, cleA), TOUTES, 'A inchangée');
  memoire.set(cleA, '{illisible');
  assert.deepEqual(lirePiecesStockees(stockage, cleA), {});
  const casse = { getItem: () => { throw new Error('refusé'); }, setItem: () => { throw new Error('plein'); } };
  assert.deepEqual(lirePiecesStockees(casse, cleA), {});
  assert.equal(ecrirePiecesStockees(casse, cleA, TOUTES), false);
  assert.deepEqual(lirePiecesStockees(null, cleA), {});
});

test('brochure : seul le contact déclaré peut y apparaître (aucun chiffre interne), et seulement sans contact propre', () => {
  const d = projet();
  const sans = brochureDepuisProjet(d, EDITE, {});
  const c = complementsAvecContactDeclare({}, TOUTES);
  assert.deepEqual(c, { contact: { nom: 'Jeanne Exemple', telephone: '05 00 00 00 00', email: 'contact@exemple.invalid' } });
  const avec = brochureDepuisProjet(d, EDITE, c);
  const t = textes(avec);
  assert.match(t, /Jeanne Exemple/); assert.match(t, /contact@exemple\.invalid/);
  for (const interne of ['913', '1 357 911', '802 468', '3 197 531', '31,5', 'SCCV', 'Banque Fictive', 'PC 064', 'compromis', 'déclaré par', '01/03/2027']) {
    assert.ok(!t.toLowerCase().includes(interne.toLowerCase()), interne);
  }
  // Seuls textes nouveaux : la rubrique « Contact » et les trois coordonnées déclarées.
  const avant = new Set(textesDuDocument(sans));
  assert.deepEqual(textesDuDocument(avec).filter((x) => !avant.has(x)).sort(), ['Tél. 05 00 00 00 00', 'Contact', 'Jeanne Exemple', 'contact@exemple.invalid'].sort());
  // Hors contact, la brochure est celle d'avant.
  assert.deepEqual(avec.sections.filter((s) => s.titre !== 'Contact'), sans.sections.filter((s) => s.titre !== 'Contact'));
  assert.ok(!modeleBrochure(d, EDITE, c).manques.some((m) => m.cle === 'contact'));
  const propre = { contact: { nom: 'Agence Fictive' } };
  assert.equal(complementsAvecContactDeclare(propre, TOUTES), propre, 'contact de la brochure prioritaire');
  const vide = {};
  assert.equal(complementsAvecContactDeclare(vide, {}), vide);
  assert.equal(complementsAvecContactDeclare(vide, { creditSollicite: 5 }), vide, 'pas de contact déclaré : rien');
});

test('complétude : « N pièces sur 10 renseignées », pièces manquantes et détails', () => {
  assert.equal(completude({}).texte, '0 pièce sur 10 renseignée');
  assert.ok(aucunePiece({}) && aucunePiece(null));
  const p: PiecesDeclarees = { foncierNature: 'compromis', permisStatut: 'depose', contactEmail: 'a@exemple.invalid', creditSollicite: 0 };
  const c = completude(p);
  assert.equal(c.texte, '4 pièces sur 10 renseignées');
  assert.equal(c.renseignees, 4);
  assert.deepEqual(c.manquantes, ['Affichage et délais de recours', 'Pré-commercialisation', 'Garantie financière d’achèvement', 'Porteur et références', 'Date prévue de démarrage des travaux', 'Apport en fonds propres prévu']); // accord autorisé par Albé (08/12, 18 h 20)
  assert.ok(c.details.includes('Maîtrise foncière : date de signature, prix, conditions suspensives, date limite de réalisation'));
  assert.ok(c.details.includes('Permis de construire : date de dépôt'));
  assert.equal(completude(TOUTES).texte, '10 pièces sur 10 renseignées');
  assert.deepEqual(completude(TOUTES).details, []);
});

test('écran : formulaire sobre en français (complétude, dix pièces, aucune obligatoire) ; câblage DocumentsProjet et export', () => {
  const html = renderToStaticMarkup(h(PiecesBanque, { pieces: { foncierNature: 'compromis', permisStatut: 'depose', contactEmail: 'a@exemple.invalid', creditSollicite: 0 }, onChange: () => {}, aujourdhui: EDITE }));
  assert.ok(html.includes('aria-label="Compléter le dossier banque"'));
  assert.match(html, /4 pièces sur 10 renseignées/);
  assert.match(html, /Aucune pièce n’est obligatoire/);
  assert.match(html, /Ces informations restent dans ce navigateur\./);
  assert.doesNotMatch(html, /purg/i);
  for (const g of ['Hypothèque ou promesse d’hypothèque', 'Nantissement des parts de la SCCV', 'Caution personnelle des dirigeants', 'État des opérations', 'Associés de la SCCV']) assert.ok(html.includes(g), g);
  assert.equal((html.match(/<legend/g) ?? []).length, 10);
  assert.match(html, /<option value="compromis" selected="">Compromis \(promesse synallagmatique\) de vente<\/option>/);
  assert.doesNotMatch(html, /conforme|BANQUE-PIECES|undefined/i);
  const comp = readFileSync(new URL('../../components/DocumentsProjet.tsx', import.meta.url), 'utf8');
  assert.ok(comp.includes('Compléter le dossier banque'));
  assert.ok(comp.includes('<PiecesBanque key={clePieces}'));
  assert.ok(comp.includes('ecrirePiecesStockees(stockageNavigateur(), clePieces, p)'));
  const exp = readFileSync(new URL('./exporterDossierProjet.ts', import.meta.url), 'utf8');
  assert.ok(exp.includes('dossierBanqueDepuisProjet(donnees, edite, { pieces, dateDemarrage: pieces.dateDemarrage ?? null })'));
  assert.ok(exp.includes('complementsAvecContactDeclare(complementsSaisis, pieces)'));
});

test('délais de recours et de retrait : date INDICATIVE calculée par le code depuis les dates déclarées, références citées', () => {
  assert.equal(ajouterMois('2026-11-05', 2), '2027-01-05');
  assert.equal(ajouterMois('2026-11-30', 3), '2027-02-28', 'fin de mois');
  assert.equal(ajouterMois('2027-12-31', 2), '2028-02-29', 'année bissextile');
  assert.equal(ajouterMois('2026-02-31', 2), null);
  assert.deepEqual(delaisRecours(TOUTES), { finRecoursTiers: '2027-01-05', finRetrait: '2027-02-02', dateIndicative: '2027-02-02', manques: [] });
  const seul = delaisRecours({ permisDateAffichage: '2026-11-05' });
  assert.equal(seul.dateIndicative, null);
  assert.deepEqual(seul.manques, ['date d’obtention du permis non renseignée : délai de retrait non calculé']);
  assert.match(REFERENCES_DELAIS_RECOURS.join(' '), /R\. 600-2.*L\. 424-5.*L\. 600-12-2.*loi n° 2025-1129 du 26 novembre 2025/);
  const doc = dossierBanqueDepuisProjet(projet(), EDITE, { pieces: { permisStatut: 'obtenu', permisDateObtention: '2026-11-02', permisDateAffichage: '2026-12-20', declareLe: { permis: EDITE, recours: EDITE } } });
  const tab = section(doc, TITRE_SECTION_PIECES)!.elements.find((e) => e.type === 'tableau' && e.titre === 'Affichage et délais de recours');
  assert.ok(tab && tab.type === 'tableau');
  assert.deepEqual(tab.lignes.at(-1), ['Date indicative de fin des délais de recours et de retrait', '20/02/2027', `calcul Mimmoza — ${MENTION_DATE_RECOURS}`]);
  assert.doesNotMatch(textesDuDocument({ ...doc, sections: doc.sections.slice(11), manques: [] }).join('\n'), /purg/i);
});

test('pré-commercialisation : taux calculé sur le CA TTC du bilan et comparé au seuil de vigilance Mimmoza (40 %)', () => {
  assert.equal(SEUIL_PRECOMMERCIALISATION_PCT, 40);
  assert.equal(tauxPrecommercialisation(1000, 4000), 25);
  assert.equal(tauxPrecommercialisation(1000, null), null);
  assert.equal(tauxPrecommercialisation(undefined, 4000), null);
  const d = projet();
  const caTtc = d.bilan!.etat === 'complet' ? d.bilan!.caTtc! : NaN;
  assert.ok(Number.isFinite(caTtc));
  const attendu = Math.round((1357911 / caTtc) * 1000) / 10;
  const doc = dossierBanqueDepuisProjet(d, EDITE, { pieces: TOUTES });
  const annexe = section(doc, TITRE_SECTION_PIECES)!;
  const tab = annexe.elements.find((e) => e.type === 'tableau' && e.titre === 'Pré-commercialisation');
  assert.ok(tab && tab.type === 'tableau');
  const ligneTaux = tab.lignes.find((l) => l[0] === 'Taux de pré-commercialisation calculé')!;
  assert.match(ligneTaux[1], new RegExp(`^${String(attendu).replace('.', ',')} %$`));
  assert.match(ligneTaux[2], /montant des réservations déclaré \(1 357 911 €\) ÷ chiffre d’affaires TTC du bilan Mimmoza/);
  assert.deepEqual(tab.lignes.find((l) => l[0] === 'Seuil de vigilance Mimmoza')!.slice(0, 2), ['Seuil de vigilance Mimmoza', '40 %']);
  const t = textesDuDocument({ ...doc, sections: [annexe], manques: [] }).join('\n');
  if (attendu < 40) assert.match(t, /inférieure au seuil de vigilance Mimmoza de 40 %/);
  assert.doesNotMatch(textes(doc), /norme bancaire/i);
  // Au-dessus du seuil : pas d'alerte ; sans bilan : taux non calculé.
  const haut = dossierBanqueDepuisProjet(d, EDITE, { pieces: { reservationsNombre: 30, reservationsMontant: Math.ceil(caTtc * 0.5) } });
  assert.doesNotMatch(textes(haut), /inférieure au seuil/);
  const sansBilan = dossierBanqueDepuisProjet({ ...d, bilan: null }, EDITE, { pieces: { reservationsNombre: 3, reservationsMontant: 500000 } });
  assert.match(textes(sansBilan), /non calculé[\s\S]*chiffre d’affaires TTC du bilan non renseigné/);
});

test('porteur et références (annexe B) : société, SCCV, associés, état des opérations, garanties proposées — tout déclaratif', () => {
  const doc = dossierBanqueDepuisProjet(projet(), EDITE, { pieces: TOUTES });
  const b = section(doc, TITRE_SECTION_PORTEUR)!;
  const t = textesDuDocument({ ...doc, sections: [b], manques: [] }).join('\n');
  for (const attendu of ['Promotion Fictive SAS', 'SAS', '12', 'Paul Exemple (président)', 'SCCV Les Tilleuls Fictifs', 'Investisseur Fictif', '80 %', '20 %',
    'Le Clos Fictif', 'Bourg-Fictif', '6 420 000 €', '2022', 'Réalisée', 'En cours', 'déclaré par l’utilisateur le 08/12/2026 — justificatif à joindre']) assert.ok(t.includes(attendu), attendu);
  assert.match(t, /2 opération\(s\) réalisée\(s\), 1 en cours, 0 projetée\(s\)/);
  // BANQUE-GARANTIES-1 : garanties proposées présentées dans l'annexe C (rubrique « Garanties »), renvoi depuis l'annexe B.
  assert.match(t, /Garanties proposées par le porteur : voir Annexe C « Garanties »/);
  const tC = textesDuDocument({ ...doc, sections: [section(doc, TITRE_SECTION_GARANTIES)!], manques: [] }).join('\n');
  for (const attendu of ['Hypothèque ou promesse d’hypothèque', 'Nantissement des parts de la SCCV', 'Caution personnelle des dirigeants', 'Autre : Cession Dailly des réservations']) assert.ok(tC.includes(attendu), attendu);
  assert.match(tC, /Garanties proposées par le porteur \(déclaratives, non constituées à ce stade\)/);
  // Porteur seul : annexe B sans annexe A.
  const seul = dossierBanqueDepuisProjet(projet(), EDITE, { pieces: { sccvNom: 'SCCV Fictive', sccvAssocies: [{ nom: 'A', partsPct: 60 }, { nom: 'B', partsPct: 30 }] } });
  assert.deepEqual(seul.sections.slice(12).map((s) => s.titre), [TITRE_SECTION_PORTEUR]);
  assert.match(textes(seul), /SCCV : la somme des parts déclarées des associés fait 90 %, et non 100 %/);
  // Validation des lignes : nom obligatoire, valeurs invalides écartées et dites.
  const v = validerOperations([{ nom: 'Op', logements: '-3', anneeLivraison: 'deux mille', caEur: '1 000 000', statut: 'livre' }, { commune: 'Sans nom' }, { nom: '' }]);
  assert.deepEqual(v.operations, [{ nom: 'Op', caEur: 1000000 }]);
  assert.equal(v.erreurs.length, 4, v.erreurs.join('\n'));
  const r = appliquerStructure({}, 'garanties', { hypotheque: true, cautionDirigeants: false }, EDITE);
  assert.deepEqual(r.pieces, { garanties: { hypotheque: true } }, 'garanties seules : la pièce « porteur » n’est pas renseignée sans société ni SCCV');
  const r2 = appliquerStructure({ sccvNom: 'S' }, 'sccvAssocies', [{ nom: 'A', partsPct: '150' }], EDITE);
  assert.deepEqual(r2.pieces, { sccvNom: 'S', sccvAssocies: [{ nom: 'A' }], declareLe: { promoteur: EDITE } });
  assert.equal(r2.erreurs.length, 1);
});
