// src/spaces/copilot/rendu/export/dossierBanque.test.ts
// DOSSIER-BANQUE-1 — dossier de financement et brochure assemblés depuis une conversation SYNTHÉTIQUE (données FICTIVES) :
// projet complet (urbanisme, marché DVF fictif, bilan du moteur unique, visuels) et projet incomplet (bilan partiel).
// Le bilan est la VRAIE sortie de l'outil de bilan (moteur unique, mode programme) : aucun montant écrit à la main.
// npm test (node --import ./scripts/crochets-tests.mjs --test)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import JSZip from 'jszip';
import { Packer } from 'docx';
import { calculateChatBilan } from '../../../../../supabase/functions/_shared/finance/chatBilan.ts';
import { construireEtudeMarche } from '../../../../../supabase/functions/_shared/marche/etudeMarche.ts';
import { SOURCE_FICTIVE, VILLE_MOYENNE_FICTIVE, villeMoyenneFictive } from '../../../../../supabase/functions/_shared/marche/__fixtures__/dvf-fictif.ts';
import type { BlocContraintesReglementaires } from '../../../../../supabase/functions/_shared/conversation/blocs.ts';
import { donneesProjetDepuisConversation, projetExploitable, type MessageProjet } from './donneesProjet.ts';
import { controleTotaux, DECISION_ECLN_PAR_DEFAUT, dossierBanqueDepuisProjet } from './dossierBanque.ts'; // BANQUE-REPRISE-1 : décision vérifiée allumée et éteinte
import { brochureDepuisProjet } from './brochure.ts';
import { sourceLisible, textesDuDocument, type DocumentExport } from './documentExport.ts';
import { construirePdfDocument } from './documentExportPdf.ts';
import { construireWordDocument } from './documentExportWord.ts';

const EDITE = '2026-12-03';
const URBA: BlocContraintesReglementaires = {
  type: 'contraintes_reglementaires', titre: 'Urbanisme — 64999000AB0123, Villefictive', zone: 'UB', document: 'PLU de Villefictive (FICTIF), approuvé le 01/01/2020',
  statutGlobal: 'a_verifier_professionnel', messageStatut: 'Synthèse indicative avec 1 point(s) non résolu(s) : à vérifier par un professionnel avant toute décision. Aucune conclusion de conformité.',
  regles: [
    { libelle: 'Hauteur maximale', valeur: '12 m à l’égout', statut: 'lue', source: 'Règlement du PLU (FICTIF) — plu-reglement-v1', reference: 'Article UB 10, p. 29' },
    { libelle: 'Emprise au sol', valeur: '50 %', statut: 'lue', source: 'Règlement du PLU (FICTIF)', reference: 'Article UB 9, p. 28' },
    { libelle: 'Recul sur voie', valeur: '5 m ou alignement', statut: 'ambigue', source: 'Règlement du PLU (FICTIF)', reference: 'Article UB 6, p. 26' },
  ],
  risques: [
    { libelle: 'Retrait-gonflement des argiles', valeur: 'Exposition moyenne', statut: 'constate', source: 'Géorisques', date: 'consulté le 02/12/2026' },
    { libelle: 'Monuments historiques (abords)', valeur: 'Monument à 300 m : avis conforme de l’ABF à prévoir', statut: 'a_verifier', source: 'Mérimée', date: 'consulté le 02/12/2026' },
    { libelle: 'Radon', valeur: 'Donnée non renvoyée', statut: 'non_verifie', source: 'Géorisques', date: null },
  ],
  enveloppe: { empriseMax: { valeur: 725, unite: 'M2', source: 'calcule', ref: 'urba-1:64999000AB0123#enveloppe.emprise' }, hauteurMaxM: 12, niveaux: 4, surfacePlancherBrute: { valeur: 2900, unite: 'M2', source: 'calcule', ref: 'urba-1:x#sdp' }, limitantes: ['Emprise limitée à 50 % du terrain.'] },
  nonResolues: ['Recul sur voie : deux valeurs selon la voie.'], lienCarte: null, dateConsultation: '02/12/2026',
};
const urbanisme = (): MessageProjet => ({ role: 'assistant', text: 'Synthèse faite.', status: 'complete', createdAt: '2026-12-02T10:00:00Z', toolCalls: [{
  id: 'tc-u', name: 'synthese_urbanisme', status: 'success', output: { status: 'ok', source: 'synthese_urbanisme', data: {
    version: 'urba-2', parcelle: { idu: '64999000AB0123', commune: 'Villefictive', code_insee: '64999', surface_m2: 1450, lat: 43.3, lon: -1.5 },
    sources: [{ nom: 'Géoportail de l’urbanisme — règlement (FICTIF)', date: '2026-11-30', url: null }], mention: 'Synthèse indicative.', bloc_affichage: URBA,
  } },
}] });
const marche = (): MessageProjet => {
  const c = VILLE_MOYENNE_FICTIVE;
  const etude = construireEtudeMarche(villeMoyenneFictive(), { centre: { lat: c.lat, lon: c.lon }, centreOrigine: 'point', rayonM: 1000, mois: 24, aujourdhui: '2026-12-02', moisDisponibles: 72,
    commune: { insee: c.insee, nom: c.nom }, source: { ...SOURCE_FICTIVE, licence: 'Licence Ouverte 2.0 (libellé d’essai)' } });
  return { role: 'assistant', text: 'Marché.', status: 'complete', createdAt: '2026-12-02T10:05:00Z', toolCalls: [{ id: 'tc-m', name: 'get_dvf_comparables', status: 'success',
    output: { status: 'ok', source: 'dvf-comparables-v1', data: { empty: false, etude: JSON.parse(JSON.stringify(etude)) } } }] };
};
const ENTREE_BILAN = { titre: 'Résidence des Tilleuls (FICTIF)', sdp_m2: 1200, prix_vente_m2_eur: 5200, foncier_eur: 900000, cout_travaux_eur_m2_sdp: 1900 };
const bilan = (entree: Record<string, unknown> = ENTREE_BILAN): MessageProjet => ({ role: 'assistant', text: 'Bilan.', status: 'complete', createdAt: '2026-12-02T10:10:00Z',
  toolCalls: [{ id: 'tc-b', name: 'calculer_bilan_financier', status: 'success', output: JSON.parse(JSON.stringify(calculateChatBilan(entree))) }] });
const IMG = (n: string) => ({ seau: 'studio-rendus' as const, chemin: `synthetique/${n}.svg`, largeur: 1600, hauteur: 1200 });
const visuels = (): MessageProjet => ({ role: 'assistant', text: 'Rendus.', status: 'complete', blocs: { version: 1, blocs: [{ type: 'galerie_images', images: [
  { id: 'v1', media: IMG('rue'), nature: 'rendu_fidele', legende: 'Perspective depuis la rue', origine: { type: 'studio_job', id: 'job-1' } },
  { id: 'v2', media: IMG('temoin'), nature: 'inspiration_ia', legende: 'Ambiance du séjour', origine: { type: 'studio_job', id: 'job-2' } },
] }] } });
const question: MessageProjet = { role: 'user', text: 'Prépare le dossier.' };
const complet = () => donneesProjetDepuisConversation([question, urbanisme(), marche(), bilan(), visuels()]);

const tableauDe = (d: DocumentExport, section: RegExp, titre?: string) => {
  const s = d.sections.find((x) => section.test(x.titre));
  assert.ok(s, `section ${section}`);
  const t = s!.elements.find((e) => e.type === 'tableau' && (titre === undefined || e.titre === titre));
  assert.ok(t && t.type === 'tableau', `tableau ${titre ?? ''} de ${section}`);
  return t as Extract<typeof t, { type: 'tableau' }>;
};
const ligne = (t: { lignes: readonly (readonly string[])[] }, debut: string) => t.lignes.find((l) => l[0] === debut || l[0].startsWith(debut));
const INTERNE = /\.(?:tsx?|mjs|json)\b|\b[a-z]+_[a-z0-9_]+\b|DEFAULT_ASSUMPTIONS|\bAlb[ée]\b|-v\d\b|BilanPromoteurPage|constructionCostRefs/;

test('sourceLisible : retire fichiers, constantes et outils internes, garde [H] et la référence réglementaire', () => {
  assert.equal(sourceLisible('[H] défaut du moteur (BilanPromoteurPage.tsx, DEFAULT_ASSUMPTIONS marketingPctCa (5 % : décision D2 d\'Albé, intégration 5))'), '[H] valeur par défaut du bilan Mimmoza');
  assert.equal(sourceLisible('[H] src/spaces/promoteur/shared/buildingMetrics.ts SURFACE_MOYENNE_LOGEMENT_M2 (arrondi à l’inférieur)'), '[H] valeur par défaut du bilan Mimmoza — arrondi à l’inférieur');
  assert.equal(sourceLisible('CGI art. 278 (taux normal)'), 'CGI art. 278 (taux normal)');
  assert.equal(sourceLisible('get_couts_construction, barème Mimmoza indexé BT01'), 'barème Mimmoza indexé BT01');
  assert.doesNotMatch(sourceLisible('[H] borne basse prudente de la fourchette professionnelle 0,85–0,92 en collectif (cahier BILAN-2, dire d’expert) ; aucune source publique retenue ; même valeur dans le front depuis l’intégration 5 (surfaceCoefficients.ts, décision D1)'), INTERNE);
});

test('collecte : urbanisme, marché, bilan complet du moteur et visuels relus dans la conversation', () => {
  const d = complet();
  assert.equal(d.titre, 'Résidence des Tilleuls (FICTIF)');
  assert.deepEqual(d.parcelle, { idu: '64999000AB0123', commune: 'Villefictive', insee: '64999', surfaceM2: 1450 });
  assert.equal(d.urbanisme?.zone, 'UB');
  assert.ok(d.marche?.segments?.length);
  assert.equal(d.bilan?.etat, 'complet');
  assert.equal(d.visuels.length, 2);
  assert.ok(projetExploitable(d));
  assert.equal(projetExploitable(donneesProjetDepuisConversation([question])), false);
  // Un bilan partiel postérieur ne remplace pas le bilan complet déjà calculé.
  assert.equal(donneesProjetDepuisConversation([bilan(), bilan({ sdp_m2: 800, foncier_eur: 400000 })]).bilan?.etat, 'complet');
});

test('dossier complet : chiffres sourcés, SHAB = SDP × 0,85 [H], commercialisation 5 % et TA 5 % + 2,5 % [H] venus du moteur', () => {
  const p = complet();
  const d = dossierBanqueDepuisProjet(p, EDITE);
  assert.equal(d.titre, 'Dossier de financement — Résidence des Tilleuls (FICTIF)');
  assert.equal(d.sections.length, 12);
  const cles = tableauDe(d, /^1\./);
  for (const l of cles.lignes) if (l[1] !== 'non renseignée') assert.notEqual(l[2], '—', `source de « ${l[0]} »`);
  const shab = ligne(cles, 'Surface habitable vendable')!;
  assert.equal(shab[1], '1 020 m²');
  // D1 (Albé, 08/12/2026) : source courte « calcul Mimmoza » (date du calcul dans la légende du document).
  assert.match(shab[2], /^SDP × 0,85 \[H\] — calcul Mimmoza$/);
  assert.equal(p.bilan!.programme!.shab_m2, p.bilan!.programme!.sdp_m2 * 0.85);
  const hyps = tableauDe(d, /^10\./);
  assert.deepEqual(ligne(hyps, 'Commercialisation')!.slice(0, 3), ['Commercialisation', '5 % CA', '[H] hypothèse par défaut']);
  assert.match(ligne(hyps, 'Commercialisation')![3], /^\[H\] valeur par défaut du bilan Mimmoza$/);
  const tc = ligne(hyps, 'Taux communal de la taxe')!, td = ligne(hyps, 'Taux départemental de la taxe')!;
  assert.equal(tc[1], '5 %'); assert.match(tc[3], /^\[H\]/);
  assert.equal(td[1], '2,5 %'); assert.match(td[3], /^\[H\]/);
  // Les postes du moteur sont repris : commercialisation = 5 % du CA HT, taxe d'aménagement au taux 5 % + 2,5 %.
  const couts = tableauDe(d, /^7\./, 'Coûts de l’opération (HT)');
  assert.match(ligne(couts, 'Commercialisation (% CA)')![2], /^5 % × CA HT$/);
  assert.match(ligne(couts, 'Taxe d\'aménagement')![2], /5 % communal \+ 2,5 % départemental/);
  // Urbanisme : article et page cités, statut « à vérifier », jamais « conforme ».
  const regles = tableauDe(d, /^3\./, 'Règles lues');
  assert.deepEqual(ligne(regles, 'Hauteur maximale')!.slice(1, 4), ['12 m à l’égout', 'Article UB 10, p. 29', 'lue au règlement — à vérifier']);
  const risques = tableauDe(d, /^4\./);
  for (const l of risques.lignes) { assert.ok(l[3].length > 0); assert.ok(l[4].length > 0); }
  const textes = textesDuDocument(d).join('\n');
  assert.doesNotMatch(textes, /\bconformes?\b/i);
  assert.doesNotMatch(textes, INTERNE);
  assert.match(textes, /accord de l’ABF/);
  // Marché : prix DVF avec source et date.
  const indic = tableauDe(d, /^5\./, 'Indicateurs de prix');
  // BANQUE-DECISIONS-1 (À VALIDER PAR ALBÉ) : repère ECLN par défaut → ligne « neuf, moyenne départementale ECLN » datée
  // par sa publication SDES (au format français), les lignes DVF par « données jusqu’au ».
  for (const l of indic.lignes) assert.match(l[2], /données jusqu’au \d{2}\/\d{2}\/\d{4}|publié le \d{2}\/\d{2}\/\d{4}|date non précisée/);
  assert.equal(indic.lignes.some((l) => /ECLN/.test(l[0])), DECISION_ECLN_PAR_DEFAUT, 'repère ECLN présent par défaut si la décision est allumée');
  // Manques : pièces bancaires et typologies listées ; aucun manque inventé sur ce qui est fourni.
  assert.ok(d.manques.some((m) => /Maîtrise foncière/.test(m)));
  assert.ok(d.manques.some((m) => /Typologies/.test(m)));
  assert.ok(!d.manques.some((m) => /Synthèse d’urbanisme|Étude de marché|Bilan promoteur \(CA/.test(m)));
  assert.ok(d.manques.some((m) => /Risques non vérifiés.*Radon/.test(m)));
});

test('bilan : Σ postes = coût total ; CA − coûts = résultat ; tableau du document = montants du moteur', () => {
  const p = complet();
  const b = p.bilan!;
  const c = controleTotaux(b);
  assert.ok(c.ok);
  assert.equal(c.sommePostes, b.coutTotal);
  assert.equal(b.caHt! - b.coutTotal!, b.resultat);
  assert.equal(Object.values(b.totauxSections).reduce((s, v) => s + v, 0), b.coutTotal);
  const d = dossierBanqueDepuisProjet(p, EDITE);
  const couts = tableauDe(d, /^7\./, 'Coûts de l’opération (HT)');
  const nb = (s: string) => Number(s.replace(/[^\d-]/g, ''));
  const corps = couts.lignes.slice(0, -1);
  assert.equal(corps.length, b.postes.length);
  assert.equal(corps.reduce((s, l) => s + nb(l[1]), 0), nb(couts.lignes.at(-1)![1]));
  assert.equal(nb(couts.lignes.at(-1)![1]), b.coutTotal);
  const res = tableauDe(d, /^7\./, 'Résultat');
  assert.equal(nb(ligne(res, 'Chiffre d’affaires HT')![1]) - nb(ligne(res, 'Coût total HT')![1]), nb(ligne(res, 'Résultat avant impôt')![1]));
  const sens = tableauDe(d, /^8\./);
  assert.equal(sens.lignes.length, 4);
  assert.ok(d.sections.find((s) => /^11\./.test(s.titre))!.elements.some((e) => e.type === 'puces' && e.items.some((i) => /scénario\(s\) sur 4 donnent un résultat négatif/.test(i))));
});

test('dossier incomplet : chaque manque signalé, aucun montant inventé', () => {
  const p = donneesProjetDepuisConversation([question, bilan({ sdp_m2: 800, foncier_eur: 400000 })]);
  assert.equal(p.bilan?.etat, 'partiel');
  const d = dossierBanqueDepuisProjet(p, EDITE);
  const textes = textesDuDocument(d).join('\n');
  assert.doesNotMatch(textes, /\d\s?€/, 'aucun montant en euros');
  assert.doesNotMatch(textes, /\bconformes?\b/i);
  assert.doesNotMatch(textes, INTERNE);
  for (const attendu of [/Synthèse d’urbanisme .*non renseignée/, /Risques .*non renseignés/, /Étude de marché .*non renseignée/,
    /Bilan : Prix de vente au m² des logements libres — non renseigné/, /Sensibilités du bilan : non renseignées/, /Planning de l’opération : non renseigné/,
    /Parcelle et document d’urbanisme : non renseignés/]) assert.ok(d.manques.some((m) => attendu.test(m)), String(attendu));
  const cles = tableauDe(d, /^1\./);
  // D1 (Albé, 08/12/2026) : « non renseigné » accordé au libellé (CA, coût, résultat, prix : masculin ; commune : féminin).
  for (const [k, v] of [['Chiffre d’affaires TTC', 'non renseigné'], ['Coût total HT', 'non renseigné'], ['Résultat avant impôt', 'non renseigné'], ['Commune', 'non renseignée'], ['Prix de marché — neuf', 'non renseigné']]) assert.equal(ligne(cles, k)![1], v, k);
  // Le programme calculé par le moteur (surfaces) reste repris, marqué estimation.
  assert.equal(ligne(cles, 'Surface habitable vendable')![1], '680 m²');
  assert.match(ligne(cles, 'Surface habitable vendable')![2], /^SDP × 0,85 \[H\]/);
  assert.match(ligne(cles, 'Nombre de logements')![1], /estimation/);
});

test('brochure : prix fourni par l’utilisateur, visuels réels marqués, rubriques vides masquées, mentions légales, aucun chiffre interne', () => {
  // BROCHURE-2 : typographie française (espaces insécables) → comparaison sur le texte aux espaces normalisées ;
  // version PUBLIQUE : une rubrique sans donnée est masquée (plus d'emplacement vide ni de « non renseignée »).
  const b = brochureDepuisProjet(complet(), EDITE);
  const t = textesDuDocument(b).join('\n').replace(/[\u00a0\u202f]/g, ' ');
  assert.match(t, /Prix moyen indicatif : 5 200 € par m² habitable \(TTC, base à confirmer\)/);
  assert.match(t, /neuf d’environ 16 logements \(programmation en cours, à confirmer\)/);
  const vis = b.sections.find((s) => s.titre === 'Visuels')!.elements;
  assert.equal(vis.length, 2);
  assert.ok(vis.every((e) => e.type === 'visuel' && e.media !== null));
  assert.match(t, /Ambiance du séjour \(image d’inspiration — non contractuelle\)/);
  assert.match(t, /L\. 125-5 du Code de l’environnement/);
  assert.doesNotMatch(t, /marge|prix de revient|\bconformes?\b/i);
  assert.doesNotMatch(t, INTERNE);
  const vide = brochureDepuisProjet(donneesProjetDepuisConversation([question, bilan({ sdp_m2: 800, foncier_eur: 400000 })]), EDITE);
  assert.equal(vide.sections.find((s) => s.titre === 'Visuels'), undefined);
  assert.doesNotMatch(textesDuDocument(vide).join('\n'), /non renseign/i);
  assert.ok(vide.manques.some((m) => /prix de vente/.test(m)));
  assert.ok(vide.manques.some((m) => /Visuels du projet/.test(m)));
});

test('PDF et Word générés sans navigateur (dossier et brochure, avec et sans image)', async () => {
  const p = complet();
  const d = dossierBanqueDepuisProjet(p, EDITE);
  const pdf = construirePdfDocument(d);
  assert.ok(pdf.getNumberOfPages() >= 4);
  assert.equal(String.fromCharCode(...new Uint8Array(pdf.output('arraybuffer')).slice(0, 5)), '%PDF-');
  const xml = await (await JSZip.loadAsync(await Packer.toBuffer(construireWordDocument(d)))).file('word/document.xml')!.async('string');
  for (const s of d.sections) assert.ok(xml.includes(s.titre.replace(/’/g, '’')), s.titre);
  // Image PNG 1×1 fournie par l'exporteur : intégrée au PDF et au Word de la brochure.
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const octets = Uint8Array.from(Buffer.from(png, 'base64'));
  const images = new Map([['v1', { dataUrl: `data:image/png;base64,${png}`, format: 'PNG' as const, largeur: 1, hauteur: 1, octets }]]);
  const br = brochureDepuisProjet(p, EDITE);
  assert.ok(construirePdfDocument(br, images).getNumberOfPages() >= 1);
  const zip = await JSZip.loadAsync(await Packer.toBuffer(construireWordDocument(br, images)));
  assert.ok(Object.keys(zip.files).some((f) => f.startsWith('word/media/')));
  // v1 résolue → image intégrée ; v2 non résolue → son emplacement reste, sans image de remplacement.
  assert.equal((await zip.file('word/document.xml')!.async('string')).split('Emplacement prévu pour un visuel du projet').length - 1, 1);
});

test('interface : boutons « Dossier banque » et « Brochure » (PDF / Word) sous la dernière réponse du chat', () => {
  const comp = readFileSync(new URL('../../components/DocumentsProjet.tsx', import.meta.url), 'utf8');
  for (const a of ["dossier_banque: 'Dossier banque'", "brochure: 'Brochure'", "import('../rendu/export/exporterDossierProjet')", 'projetExploitable']) assert.ok(comp.includes(a), a);
  const msg = readFileSync(new URL('../../components/CopilotMessage.tsx', import.meta.url), 'utf8');
  assert.ok(msg.includes('<DocumentsProjet messages={messagesProjet} />'));
  assert.ok(msg.includes('estDerniereReponse'));
});
