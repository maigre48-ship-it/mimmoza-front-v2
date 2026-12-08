// src/spaces/copilot/rendu/export/banqueLots1.test.ts
// BANQUE-LOTS-1 — grille de prix PAR LOT déclarée et état de commercialisation (audit banque, bloc F, R10). Données FICTIVES.
// Grille vide ; pré-remplissage depuis le programme SANS prix ni statut ; taux calculé par le code (montant réservé ÷ CA
// TTC du bilan) ; repli sur le montant global déclaré ; écarts signalés (surfaces, prix au m², taux) ; montée de version
// du stockage v1 → v2 sans perte ; aucun mot interdit.
// ESBUILD_MODULE=… node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/banqueLots1.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Packer } from 'docx';
import { calculateChatBilan } from '../../../../../supabase/functions/_shared/finance/chatBilan.ts';
import { donneesProjetDepuisConversation, type MessageProjet } from './donneesProjet.ts';
import { dossierBanqueDepuisProjet } from './dossierBanque.ts';
import {
  ecartsGrilleBilan, montantReserveRetenu, sectionPiecesDeclarees, SEUILS_ECART_GRILLE, tauxGrille, tauxPrecommercialisation, TITRE_SECTION_PIECES,
} from './dossierBanquePieces.ts';
import { textesDuDocument, type DocumentExport, type SectionDocument } from './documentExport.ts';
import { construirePdfDocument } from './documentExportPdf.ts';
import { construireWordDocument } from './documentExportWord.ts';
import {
  appliquerStructure, clePiecesConversation, completude, ecrirePiecesStockees, etatCommercialisation, incoherences, lirePieces, lirePiecesStockees, lotsDepuisProgramme,
  monterVersionPieces, pieceRenseignee, validerLots, VERSION_PIECES_STOCKEES, type LotDeclare, type PiecesDeclarees,
} from './piecesDeclarees.ts';
import { PiecesBanque } from '../../components/PiecesBanque.tsx';

const EDITE = '2026-12-08';
const conversation = (): MessageProjet[] => [
  { id: 'conv-lots', role: 'user', text: 'Prépare le dossier banque.' },
  { role: 'assistant', text: 'Bilan.', status: 'complete', createdAt: '2026-12-02T10:10:00Z', toolCalls: [{ id: 'tc-b', name: 'calculer_bilan_financier', status: 'success',
    output: JSON.parse(JSON.stringify(calculateChatBilan({ titre: 'Résidence des Tilleuls (FICTIF)', sdp_m2: 1200, prix_vente_m2_eur: 5200, foncier_eur: 900000, cout_travaux_eur_m2_sdp: 1900 }))) }] },
] as MessageProjet[];
const projet = () => donneesProjetDepuisConversation(conversation());
const bilan = () => {
  const b = projet().bilan!;
  assert.equal(b.etat, 'complet');
  return { caTtc: b.caTtc!, shabM2: b.programme!.shab_m2, logements: b.programme!.logements };
};
/** Grille FICTIVE : 4 lots ; 2 réservés, 1 acté, 1 libre (prix et surfaces inventés pour le test seulement). */
const LOTS: LotDeclare[] = [
  { numero: 'A01', typologie: 'T2', etage: 'RDC', surfaceM2: 45.5, annexes: 'parking P01', prixTtc: 236600, statut: 'reserve', dateReservation: '2026-10-01', financementAcquereur: 'oui' },
  { numero: 'A02', typologie: 'T3', etage: 'R+1', surfaceM2: 64, prixTtc: 332800, statut: 'acte', dateReservation: '2026-09-15', financementAcquereur: 'oui' },
  { numero: 'A03', typologie: 'T3', etage: 'R+1', surfaceM2: 66, prixTtc: 343200, statut: 'reserve', dateReservation: '2026-11-20', financementAcquereur: 'inconnu' },
  { numero: 'A04', typologie: 'T4', etage: 'R+2', surfaceM2: 82, prixTtc: 426400, statut: 'libre', dateReservation: '2026-07-01', dateDesistement: '2026-08-01' },
];
const RESERVE = 236600 + 332800 + 343200;
const MOTS_INTERDITS = /conforme|purg|norme bancaire|undefined|BANQUE-LOTS/i;
const sansInterdit = (t: string) => { assert.doesNotMatch(t, MOTS_INTERDITS); assert.doesNotMatch(t, /NaN|Infinity/); };
/** Texte d'une section, une ligne de tableau par ligne (cellules séparées par « | »). */
const textes = (s: SectionDocument) => [s.titre, ...s.elements.flatMap((e) => (e.type === 'tableau' ? [e.titre ?? '', e.tete.join(' | '), ...e.lignes.map((l) => l.join(' | '))]
  : e.type === 'paragraphe' ? [e.texte] : e.type === 'puces' ? [...e.items] : e.type === 'encadre' ? [...e.lignes] : [e.legende]))].join('\n');
const texteDoc = (d: DocumentExport) => textesDuDocument(d).join('\n');
const tableau = (s: SectionDocument, titre: string) => s.elements.find((e) => e.type === 'tableau' && e.titre === titre);

test('grille vide : rien d’enregistré, aucun calcul, dossier identique à celui sans grille', () => {
  assert.deepEqual(validerLots([]), { lots: [], erreurs: [] });
  assert.deepEqual(validerLots([{}, { numero: '  ', prixTtc: '' }, null, 'x']).lots, []);
  assert.deepEqual(lirePieces({ lots: [] }), {});
  assert.equal(pieceRenseignee({}, 'precommercialisation'), false);
  const e = etatCommercialisation([]);
  assert.equal(e.nbLots, 0); assert.equal(e.montantReserveTtc, null); assert.equal(e.partLotsReservesActesPct, null);
  assert.equal(tauxGrille({}, 1e6), null);
  assert.deepEqual(lotsDepuisProgramme(null), []); assert.deepEqual(lotsDepuisProgramme({}), []); assert.deepEqual(lotsDepuisProgramme([1, 2]), []);
  const p: PiecesDeclarees = { reservationsNombre: 3, reservationsMontant: 900000, declareLe: { precommercialisation: EDITE } };
  const d = projet();
  assert.equal(JSON.stringify(dossierBanqueDepuisProjet(d, EDITE, { pieces: { ...p, lots: [] } })), JSON.stringify(dossierBanqueDepuisProjet(d, EDITE, { pieces: p })));
  // Formulaire sans programme : bouton de pré-remplissage inactif, grille à saisir.
  const html = renderToStaticMarkup(h(PiecesBanque, { pieces: {}, onChange: () => {}, aujourdhui: EDITE }));
  assert.match(html, /aria-label="Grille de prix par lot"/);
  assert.match(html, /<button type="button" disabled="" title="Aucun programme dans la conversation">Pré-remplir depuis le programme<\/button>/);
  assert.match(html, /Aucun programme dans la conversation : grille à saisir\./);
  sansInterdit(html);
});

test('pré-remplissage depuis le programme : typologie et surface seulement, JAMAIS de prix ni de statut', () => {
  const prog = projet().bilan!.programme!;
  const lots = lotsDepuisProgramme(prog);
  assert.equal(lots.length, prog.logements);
  assert.equal(lots.filter((l) => l.typologie === 'Logement libre').length, prog.logements_libres);
  assert.equal(lots.filter((l) => l.typologie === 'Logement social (LLS)').length, prog.logements_lls);
  for (const l of lots) { assert.deepEqual(Object.keys(l), ['typologie'], 'ni prix, ni statut, ni surface moyenne recopiée'); }
  // Programme portant des typologies (comptes) : une ligne par logement, sans surface ni prix.
  assert.deepEqual(lotsDepuisProgramme({ typologies: { T2: 2, T3: 1, T4: 0 } }), [{ typologie: 'T2' }, { typologie: 'T2' }, { typologie: 'T3' }]);
  // Typologies avec surface DONNÉE par le programme : surface reprise, prix toujours vide.
  assert.deepEqual(lotsDepuisProgramme({ typologies: [{ typologie: 'T3', nombre: 2, surface_m2: 65 }, { code: 'T2', nombre: 1 }] }),
    [{ typologie: 'T3', surfaceM2: 65 }, { typologie: 'T3', surfaceM2: 65 }, { typologie: 'T2' }]);
  // Enregistré tel quel : la pièce est renseignée, les détails manquants disent prix et statut à saisir.
  const r = appliquerStructure({}, 'lots', lots, EDITE);
  assert.deepEqual(r.erreurs, []);
  assert.equal(r.pieces.lots!.length, prog.logements);
  assert.equal(r.pieces.declareLe?.precommercialisation, EDITE);
  assert.ok(r.pieces.lots!.every((l) => l.prixTtc === undefined && l.statut === undefined));
  assert.ok(completude(r.pieces).details.some((x) => x.startsWith('Pré-commercialisation : prix de') && x.includes('statut de')));
  const e = etatCommercialisation(r.pieces.lots);
  assert.equal(e.montantGrilleTtc, null, 'aucun prix inventé');
  assert.equal(e.montantReserveTtc, 0);
  // Formulaire avec programme : bouton actif, nombre de lots proposés.
  const html = renderToStaticMarkup(h(PiecesBanque, { pieces: {}, onChange: () => {}, aujourdhui: EDITE, programme: prog }));
  assert.match(html, new RegExp(`<button type="button">Pré-remplir depuis le programme \\(${prog.logements} lots\\)</button>`));
  assert.match(html, /typologie et surface seulement ; prix et statut restent à saisir/);
});

test('taux calculé par le code : montant réservé (réservés + actés) ÷ CA TTC du bilan ; grille et mention dans l’annexe A', async () => {
  const { caTtc } = bilan();
  const e = etatCommercialisation(LOTS);
  assert.deepEqual([e.nbLots, e.nbReserves, e.nbActes, e.nbLibres, e.nbOptionnes, e.nbDesistements, e.nbFinancementObtenu], [4, 2, 1, 1, 0, 1, 2]);
  assert.equal(e.partLotsReservesActesPct, 75);
  assert.equal(e.montantReserveTtc, RESERVE);
  assert.equal(e.surfaceTotaleM2, 257.5);
  assert.equal(e.prixMoyenM2Ttc, Math.round((RESERVE + 426400) / 257.5));
  const p: PiecesDeclarees = { lots: LOTS, declareLe: { precommercialisation: EDITE } };
  assert.equal(tauxGrille(p, caTtc), tauxPrecommercialisation(RESERVE, caTtc));
  assert.equal(tauxGrille(p, caTtc), Math.round((RESERVE / caTtc) * 1000) / 10);
  const doc = dossierBanqueDepuisProjet(projet(), EDITE, { pieces: p });
  const annexe = doc.sections.find((s) => s.titre === TITRE_SECTION_PIECES)!;
  assert.ok(annexe);
  const grille = tableau(annexe, 'Grille de prix et état de commercialisation');
  assert.ok(grille && grille.type === 'tableau');
  assert.equal(grille.lignes.length, LOTS.length + 1);
  assert.equal(grille.derniereLigneTotal, true);
  assert.deepEqual(grille.lignes[0].slice(0, 2), ['A01', 'T2']);
  assert.match(grille.lignes[3][6], /^Libre \(désistement du 01\/08\/2026\)$/);
  assert.match(grille.lignes.at(-1)!.join(' | '), /^Total \| 4 lots \|.*257,5 m².*3 réservé\(s\) ou acté\(s\)/);
  const t = textes(annexe);
  assert.match(t, /Grille de prix et état de commercialisation : déclaré par l’utilisateur le 08\/12\/2026 — état notarié des réservations à joindre\./);
  assert.match(t, /Taux de pré-commercialisation calculé \(grille de prix\)/);
  assert.match(t, /Part des lots réservés ou actés.*75 %/);
  assert.ok(t.includes('Seuil de vigilance Mimmoza'));
  sansInterdit(t);
  assert.doesNotMatch(texteDoc(doc), /undefined|NaN/); // le calendrier existant nomme la phase « Purge des recours » : mots interdits vérifiés sur l’annexe A
  // Le document se construit en PDF et en Word (mémoire seulement).
  assert.ok(construirePdfDocument(doc).getNumberOfPages() >= 2);
  assert.ok((await Packer.toBuffer(construireWordDocument(doc))).byteLength > 1000);
});

test('repli : sans grille, le montant global déclaré reste la base (comme avant) ; avec grille, la grille fait foi', () => {
  const { caTtc, shabM2 } = bilan();
  const global: PiecesDeclarees = { reservationsNombre: 3, reservationsMontant: RESERVE, declareLe: { precommercialisation: EDITE } };
  assert.deepEqual(montantReserveRetenu(global), { montant: RESERVE, origine: 'declare' });
  assert.deepEqual(montantReserveRetenu({ ...global, lots: LOTS }), { montant: RESERVE, origine: 'grille' });
  assert.deepEqual(montantReserveRetenu({}), { montant: undefined, origine: null });
  // Grille sans aucun prix sur les lots réservés : montant non calculable → repli sur le montant déclaré.
  assert.deepEqual(montantReserveRetenu({ ...global, lots: [{ numero: 'B1', statut: 'reserve' }] }), { montant: RESERVE, origine: 'declare' });
  const sans = sectionPiecesDeclarees(global, { caTtc, shabM2 })!;
  assert.doesNotMatch(textes(sans), /Grille de prix|repli, non retenu/);
  assert.match(textes(sans), /Taux de pré-commercialisation calculé/);
  const avec = sectionPiecesDeclarees({ ...global, lots: LOTS }, { caTtc, shabM2 })!;
  const ta = textes(avec);
  assert.match(ta, /Taux sur le montant global déclaré \(repli, non retenu\)/);
  // Même montant des deux côtés et nombre cohérent (3 réservés ou actés) : aucun écart de taux, aucune incohérence de nombre.
  assert.doesNotMatch(ta, /différent de plus de 1 point/);
  assert.deepEqual(incoherences({ ...global, lots: LOTS }).filter((x) => x.includes('nombre de réservations')), []);
  // Sans CA TTC : taux non calculé, dit tel quel.
  const sansCa = textes(sectionPiecesDeclarees({ lots: LOTS }, {})!);
  assert.match(sansCa, /Taux de pré-commercialisation calculé \(grille de prix\).*non calculé.*chiffre d’affaires TTC du bilan non renseigné/);
  assert.match(sansCa, /SHAB du bilan non renseignée — comparaison avec la grille non faite/);
});

test('écarts signalés, jamais corrigés : surfaces et prix au m² au-delà de 1 %, taux au-delà de 1 point', () => {
  const { caTtc, shabM2 } = bilan();
  assert.deepEqual(SEUILS_ECART_GRILLE, { surfacePct: 1, prixM2Pct: 1, tauxPoints: 1 });
  // Grille calée exactement sur le bilan (1 lot = toute la SHAB, prix = CA TTC) : aucun écart.
  const cale: LotDeclare[] = [{ numero: 'X', surfaceM2: shabM2, prixTtc: caTtc, statut: 'reserve', dateReservation: '2026-10-01' }];
  assert.deepEqual(ecartsGrilleBilan({ lots: cale }, { caTtc, shabM2 }).ecarts, []);
  // Écart de 0,5 % : sous le seuil, non signalé.
  const proche: LotDeclare[] = [{ numero: 'X', surfaceM2: shabM2 * 1.005, prixTtc: caTtc * 1.005 * 1.005, statut: 'reserve' }];
  assert.deepEqual(ecartsGrilleBilan({ lots: proche }, { caTtc, shabM2 }).ecarts, []);
  // Grille FICTIVE (257,5 m² pour une SHAB de plusieurs centaines de m²) : écarts de surface et de prix signalés.
  // Les prix FICTIFS de LOTS valent 5 200 €/m², le prix TTC du bilan : aucun écart de prix ; on les relève de 10 %.
  assert.ok(!ecartsGrilleBilan({ lots: LOTS }, { caTtc, shabM2 }).ecarts.some((x) => x.includes('prix moyen')));
  const p: PiecesDeclarees = { lots: LOTS.map((l) => ({ ...l, prixTtc: Math.round(l.prixTtc! * 1.1) })), reservationsMontant: RESERVE / 2 };
  const { ecarts } = ecartsGrilleBilan(p, { caTtc, shabM2 });
  assert.ok(ecarts.some((x) => /^Grille de prix : somme des surfaces habitables des lots \(257,5 m²\) différente de la SHAB du bilan Mimmoza/.test(x) && x.includes('seuil de vigilance Mimmoza de 1 %')), ecarts.join('\n'));
  assert.ok(ecarts.some((x) => /prix moyen TTC au m² des lots .* différent du prix moyen TTC au m² retenu au bilan Mimmoza/.test(x)), ecarts.join('\n'));
  assert.ok(ecarts.some((x) => /taux calculé sur la grille de prix .* différent de plus de 1 point du taux calculé sur le montant global des réservations déclaré/.test(x)));
  // Part déclarée en repli quand le montant global n'est pas déclaré.
  const taux = tauxGrille({ lots: LOTS }, caTtc)!;
  assert.ok(ecartsGrilleBilan({ lots: LOTS, reservationsPctCa: Math.min(100, taux + 5) }, { caTtc, shabM2 }).ecarts.some((x) => x.includes('part du chiffre d’affaires déclarée')));
  assert.ok(!ecartsGrilleBilan({ lots: LOTS, reservationsPctCa: taux + 0.5 }, { caTtc, shabM2 }).ecarts.some((x) => x.includes('part du chiffre d’affaires déclarée')));
  // Dans l'annexe : encadré d'alerte ; valeurs déclarées inchangées (rien de corrigé).
  const annexe = sectionPiecesDeclarees(p, { caTtc, shabM2 })!;
  const alerte = annexe.elements.find((e) => e.type === 'encadre' && e.ton === 'alerte' && e.lignes.some((l) => l.includes('somme des surfaces habitables')));
  assert.ok(alerte);
  const g = tableau(annexe, 'Grille de prix et état de commercialisation');
  assert.ok(g && g.type === 'tableau');
  assert.equal(g.lignes[0][3], '45,5 m²', 'surface déclarée inchangée');
  assert.match(g.lignes[0][5], /^260\s260 €$/, 'prix déclaré affiché tel quel, jamais corrigé');
  // Validation et incohérences internes de la grille.
  const v = validerLots([{ numero: 'Z1', surfaceM2: '0', prixTtc: '-5', dateReservation: '2026-02-31', statut: 'vendu', financementAcquereur: 'peut-être', typologie: 'T2' }]);
  assert.deepEqual(v.lots, [{ numero: 'Z1', typologie: 'T2' }]);
  assert.equal(v.erreurs.length, 5);
  assert.ok(v.erreurs.every((x) => x.startsWith('Lot « Z1 » :')));
  assert.deepEqual(validerLots([{ surfaceM2: '62,5', prixTtc: '312 500' }]).lots, [{ surfaceM2: 62.5, prixTtc: 312500 }]);
  const inc = incoherences({ reservationsNombre: 5, lots: [...LOTS, { numero: 'A01', statut: 'reserve', dateDesistement: '2026-12-01', dateReservation: '2026-11-01' }] });
  assert.ok(inc.some((x) => x.includes('numéro(s) de lot déclaré(s) plusieurs fois : A01')));
  assert.ok(inc.some((x) => x.includes('alors qu’un désistement (01/12/2026)')));
  assert.ok(inc.some((x) => x.includes('nombre de réservations déclaré (5) différent du nombre de lots réservés ou actés de la grille de prix (4)')));
  assert.ok(!inc.some((x) => x.includes('lot A04')), 'A04 libre : réservation suivie d’un désistement postérieur, cohérent');
});

test('stockage : même clé, contenu v1 (sans version) relu SANS PERTE puis réécrit en v2 ; grille relue', () => {
  const memoire = new Map<string, string>();
  const stockage = { getItem: (k: string) => memoire.get(k) ?? null, setItem: (k: string, v: string) => { memoire.set(k, v); } };
  const cle = clePiecesConversation(conversation());
  assert.equal(cle, 'mimmoza.banque.pieces.v1:conv-lots', 'clé inchangée : les pièces déjà saisies restent trouvées');
  const v1: PiecesDeclarees = {
    foncierNature: 'compromis', foncierDateSignature: '2026-10-15', permisStatut: 'obtenu', permisDateObtention: '2026-11-02', reservationsNombre: 7, reservationsMontant: 1357911,
    reservationsPctCa: 30, sccvNom: 'SCCV Fictive', sccvAssocies: [{ nom: 'A', partsPct: 60 }, { nom: 'B', partsPct: 40 }],
    operations: [{ nom: 'Le Clos Fictif', logements: 24, statut: 'realise' }], garanties: { hypotheque: true }, apportFondsPropres: 802468, creditSollicite: 3197531,
    declareLe: { foncier: EDITE, permis: EDITE, precommercialisation: EDITE, promoteur: EDITE, apport: EDITE, credit: EDITE },
  };
  memoire.set(cle, JSON.stringify(v1)); // contenu écrit par BANQUE-PIECES-1 (pas de champ version)
  const lu = lirePiecesStockees(stockage, cle);
  assert.deepEqual(lu, v1, 'v1 relu sans perte');
  assert.deepEqual(monterVersionPieces(JSON.parse(JSON.stringify(v1))), v1);
  assert.ok(ecrirePiecesStockees(stockage, cle, lu));
  const brut = JSON.parse(memoire.get(cle)!);
  assert.equal(brut.version, VERSION_PIECES_STOCKEES); assert.equal(VERSION_PIECES_STOCKEES, 2);
  assert.deepEqual(lirePiecesStockees(stockage, cle), v1, 'v2 relu identique');
  const avecLots = { ...v1, lots: LOTS };
  ecrirePiecesStockees(stockage, cle, avecLots);
  assert.deepEqual(lirePiecesStockees(stockage, cle), avecLots, 'grille relue telle quelle');
  // Lecture sans confiance : une ligne invalide stockée n'est pas reprise.
  memoire.set(cle, JSON.stringify({ version: 2, lots: [{ numero: 'Q', surfaceM2: -3 }, { prixTtc: 'abc' }] }));
  assert.deepEqual(lirePiecesStockees(stockage, cle), { lots: [{ numero: 'Q' }] });
  // Version future inconnue : champs connus relus.
  assert.deepEqual(monterVersionPieces({ version: 9, creditSollicite: 5, inconnu: 1 }), { creditSollicite: 5 });
});

test('aucun mot interdit (formulaire et annexe), aucune donnée inventée affichée', () => {
  const { caTtc, shabM2 } = bilan();
  const p: PiecesDeclarees = { lots: [...LOTS, { typologie: 'Logement libre' }], reservationsMontant: 1, declareLe: { precommercialisation: EDITE } };
  const html = renderToStaticMarkup(h(PiecesBanque, { pieces: p, onChange: () => {}, aujourdhui: EDITE, programme: projet().bilan!.programme }));
  sansInterdit(html);
  assert.match(html, /Calcul Mimmoza : 5 lot\(s\) — 2 réservé\(s\), 1 acté\(s\), 0 optionné\(s\), 1 libre\(s\)/);
  assert.match(html, /état notarié des réservations à joindre/);
  assert.match(html, /title="La grille contient déjà des lignes"/, 'jamais d’écrasement d’une grille saisie');
  assert.match(html, /placeholder="moy\. [\d,]+"/, 'surface moyenne du programme en aide seulement');
  const t = textes(sectionPiecesDeclarees(p, { caTtc, shabM2 })!);
  sansInterdit(t);
  assert.match(t, /Logement libre \| non renseigné \| non renseignée \| non renseignées \| non renseigné \| non renseigné/);
});
