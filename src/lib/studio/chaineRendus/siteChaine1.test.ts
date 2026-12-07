// npm test   (ou : node --import ./scripts/crochets-tests.mjs --test src/lib/studio/chaineRendus/siteChaine1.test.ts)
// SITE-CHAINE-1 (03/12/2026) — version des plans et séquence du film transmises aux travaux de rendu (côté site).
// Règle de version : mêmes statuts et MÊMES TEXTES que le Studio (versionRendus.ts de CHAINE-1, recopiés ici à la lettre).
// Séquence : produite par FILM-1 sur le projet réel de la fixture VIS-34 (registre de certification SYNTHÉTIQUE).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  CHAINE_RENDUS_OPTIONS_ACTIVES, avecOptionsChaine, estRefusOptions, estTraceDossierPlans, etatVersionAvantLancement, ligneVersionPlans,
  lireSequencePourTravail, optionsChaineRendu, renduDuType, sansOptionsChaine, versionPlansConnue, versionPlansDuTexte,
} from './optionsChaine.ts';
import { renduPerime, verdictVersionRendu, versionLue } from './versionRendus.ts';
import { noterVersionPlans, oublierVersionsPlans, versionPlansMemorisee } from './memoireVersionPlans.ts';
import { optionsDuTravailChaine } from './travailChaine.ts';
import { LIBELLES_CATEGORIES } from '../film/photorealismeFilm.ts';
import { preparerFilm } from '../film/filmDepuisChat.ts';
import type { SequenceFilm } from '../film/sequenceUnreal.ts';
import { recevoirCompteRendu } from '../../../spaces/copilot/studio3d/pontCommandesSite.ts';

const A = 'pd1-0123456789ab';
const B = 'pd1-ba9876543210';
const FX = JSON.parse(readFileSync(new URL('../__fixtures__/vis34-ascain-ai0002.json', import.meta.url), 'utf8'));
const registre = (): unknown => {
  const ids = Object.keys(LIBELLES_CATEGORIES);
  return { format: 'mimmozia.photorealisme', version: 1, categories: ids.map((id) => ({ id, libelle: LIBELLES_CATEGORIES[id], essentielle: false })),
    elements: ids.map((id) => ({ id: `essai.${id}`, categorie: id, verdict: 'oui', usages: ['film', 'visite360', 'image'] })) };
};
const film = preparerFilm({ modele: FX.dessin.modele, demande: { duree_s: 60 }, registre: registre() });
if (!film.ok) throw new Error(film.message);
const SEQ: SequenceFilm = film.sequence;
const copie = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

test('1. règle de version : statuts et textes identiques au Studio', () => {
  const a = verdictVersionRendu('film', A, A);
  assert.equal(a.statut, 'a-jour'); assert.equal(a.aJour, true); assert.equal(a.bloquant, false);
  assert.equal(a.message, `Le film montre la version des plans (${A}).`);
  const p = verdictVersionRendu('images', B, A);
  assert.equal(p.statut, 'perime'); assert.equal(p.bloquant, true); assert.ok(renduPerime(p));
  assert.equal(p.message, `Les images ont été préparées sur la version ${B} du projet, les plans sont en ${A} : périmées, à refaire sur la version des plans.`);
  const s = verdictVersionRendu('visite', A, null);
  assert.equal(s.statut, 'sans-plans'); assert.equal(s.bloquant, false);
  assert.equal(s.message, 'Version non vérifiée : aucun dossier de plans portant sa version n\'a été produit, rien ne garantit que la visite montre la version des plans.');
  const v = verdictVersionRendu('film', null, { empreinte: A });
  assert.equal(v.statut, 'sans-version');
  assert.equal(v.message, `Version non vérifiée : le film n'a pas de version du projet, impossible de dire s'il montre la version des plans (${A}).`);
  // Une empreinte d'un autre format n'est pas une version (empreinte projet du site, séquence, modèle).
  for (const x of ['sq1-1234abcd', 'mb1-0123456789ab', 'pd1-0123456789AB', 'pd1-0123456789a', ' pd1-0123456789ab ']) assert.equal(versionLue(x), x.trim() === A ? A : null, x);
  assert.equal(verdictVersionRendu('film', 'sq1-1234abcd', A).statut, 'sans-version');
  for (const m of [a, p, s, v].map((x) => x.message)) assert.ok(!/conforme/i.test(m));
});

test('2. version des plans lue dans le compte rendu du Studio (dernier dossier décide)', () => {
  const msg = (v: string | null) => `Dossier de plans prêt : 12 planche(s), 6 fichier(s) téléchargé(s) ; surface de plancher (SDP) 142,5 m², surface habitable 120,3 m². Document généré par Mimmoza — à vérifier par un architecte.${v ? ` Version des plans : ${v}.` : ''}`;
  assert.equal(versionPlansDuTexte(msg(A)), A);
  assert.equal(versionPlansDuTexte(msg(null)), null);
  assert.equal(versionPlansDuTexte('Version des plans : pd1-0123456789abc.'), null, 'treize caractères : refusé');
  const tr = (v: string | null, quand: string, statut = 'fait', commande = 'plans-architecte') => ({ message: msg(v), createdAt: quand, params: { origine: 'studio', type: 'compte-rendu', commande, statut } });
  assert.ok(estTraceDossierPlans(tr(A, '2026-12-03T10:00:00Z')));
  assert.ok(!estTraceDossierPlans(tr(A, '2026-12-03T10:00:00Z', 'echec')));
  // Traces dans le désordre : la plus récente décide.
  assert.deepEqual(versionPlansConnue({ traces: [tr(B, '2026-12-03T12:00:00Z'), tr(A, '2026-12-03T10:00:00Z')] }), { version: B, dossierProduit: true, source: 'conversation' });
  // Un dossier plus récent SANS version efface la précédente (rien n'est supposé).
  assert.deepEqual(versionPlansConnue({ traces: [tr(A, '2026-12-03T10:00:00Z'), tr(null, '2026-12-03T11:00:00Z')] }), { version: null, dossierProduit: true, source: 'conversation' });
  // Autres commandes ignorées ; suivis de session prioritaires.
  assert.deepEqual(versionPlansConnue({ traces: [tr(A, '2026-12-03T10:00:00Z', 'fait', 'bim-maquette-ifc')] }), { version: null, dossierProduit: false, source: null });
  assert.equal(versionPlansConnue({ traces: [tr(A, '2026-12-03T10:00:00Z')], suivis: [{ etat: 'fait', message: msg(B) }, { etat: 'echec', message: 'x' }] }).version, B);
  assert.equal(ligneVersionPlans(A), `Version des plans : ${A}`);
  assert.equal(ligneVersionPlans('sq1-0'), null);
});

test('3. options d’un film : version des plans + séquence FILM-1 vérifiée', () => {
  const r = optionsChaineRendu({ type: 'film', versionPlans: A, sequence: SEQ });
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.equal(r.cles.version_plans, A);
  assert.equal(r.cles.version_maquette, undefined, 'le site ne calcule pas la version de la maquette');
  assert.equal((r.cles.sequence_film as SequenceFilm).empreinte, SEQ.empreinte);
  assert.equal(r.verdict?.statut, 'sans-version');
  assert.deepEqual(r.notes, []);
  // Version de la maquette déclarée et égale : à jour.
  const j = optionsChaineRendu({ type: 'film', versionPlans: A, versionMaquette: A });
  assert.ok(j.ok && j.verdict?.statut === 'a-jour' && j.cles.version_maquette === A);
});

test('4. refus avant toute création : maquette ≠ plans, séquence écrite pour une autre version', () => {
  const r = optionsChaineRendu({ type: 'visite360', versionPlans: A, versionMaquette: B });
  assert.ok(!r.ok);
  if (!r.ok) assert.equal(r.message, `La visite a été préparée sur la version ${B} du projet, les plans sont en ${A} : périmée, à refaire sur la version des plans.`);
  const s = { ...copie(SEQ), projet_empreinte: B };
  const q = optionsChaineRendu({ type: 'film', versionPlans: A, sequence: s });
  assert.ok(!q.ok);
  if (!q.ok) assert.match(q.message, /écrit pour la version pd1-ba9876543210 du projet, les plans sont en pd1-0123456789ab : périmé/);
  // Même version portée par la séquence : acceptée.
  assert.ok(optionsChaineRendu({ type: 'film', versionPlans: A, sequence: { ...copie(SEQ), projet_empreinte: A } }).ok);
});

test('5. séquence lue sans confiance : vent, trou d’images, forme, image et visite', () => {
  const vent = copie(SEQ) as unknown as Record<string, unknown>; vent['vegetation'] = { vent: true, consignes: [] };
  const trou = copie(SEQ); trou.plans[1].image_debut += 3;
  for (const [brut, attendu] of [[vent, /immobile/], [trou, /non contiguës/], [{ format: 'autre' }, /format de séquence inconnu/], [null, /illisible/],
    [{ ...copie(SEQ), plans: [{ rang: 1 }] }, /plan 1 illisible/]] as [unknown, RegExp][]) {
    const l = lireSequencePourTravail(brut);
    assert.ok(!l.ok);
    if (!l.ok) assert.match(l.erreurs.join(' ; '), attendu);
    const r = optionsChaineRendu({ type: 'film', versionPlans: A, sequence: brut });
    assert.ok(r.ok && r.cles.sequence_film === undefined && r.cles.version_plans === A, 'séquence fautive non transmise, version gardée');
    if (r.ok && brut !== null) assert.match(r.notes.join(' '), /Fichier de séquence non transmis/);
  }
  // Image : la machine de rendu refuse `sequence_film` dans les options d'une image → jamais jointe.
  const im = optionsChaineRendu({ type: 'image', versionPlans: A, sequence: SEQ });
  assert.ok(im.ok && im.cles.sequence_film === undefined && im.cles.version_plans === A);
  if (im.ok) assert.match(im.notes.join(' '), /ne sert qu’au film/);
  // Valeur illisible jamais envoyée, et dit.
  const il = optionsChaineRendu({ type: 'film', versionPlans: 'v3 du 12/11' });
  assert.ok(il.ok && Object.keys(il.cles).length === 0);
  if (il.ok) assert.match(il.notes[0], /Version des plans illisible/);
  assert.equal(renduDuType('autre'), null);
});

test('6. création d’un travail : interrupteur éteint = options inchangées ; allumé = clés ajoutées, repli prévu', () => {
  assert.equal(CHAINE_RENDUS_OPTIONS_ACTIVES, false, 'éteint tant que la migration n’est pas appliquée');
  oublierVersionsPlans();
  noterVersionPlans('conv-1', { version: A, dossierProduit: true, source: 'session' });
  const options = { duree_s: 60, ambiance: 'jour', format: '16:9', interieurs: true, musique: true };
  const eteint = optionsDuTravailChaine('film', 'conv-1', options);
  assert.ok(eteint.ok && eteint.options === options && eteint.repli === null, 'même objet, aucun ajout');
  const allume = optionsDuTravailChaine('film', 'conv-1', options, { sequence: SEQ }, true);
  assert.ok(allume.ok);
  if (allume.ok) {
    assert.equal((allume.options as Record<string, unknown>)['version_plans'], A, 'version mémorisée de la conversation');
    assert.ok((allume.options as Record<string, unknown>)['sequence_film']);
    assert.deepEqual(allume.repli, options);
    assert.deepEqual(options, { duree_s: 60, ambiance: 'jour', format: '16:9', interieurs: true, musique: true }, 'options d’origine intactes');
  }
  // Autre conversation : rien de connu → rien d'ajouté.
  const autre = optionsDuTravailChaine('visite360', 'conv-2', { ambiance: 'jour' }, {}, true);
  assert.ok(autre.ok && autre.repli === null && !('version_plans' in autre.options));
  // Version explicite null : aucune version, même si une est mémorisée.
  const nul = optionsDuTravailChaine('image', 'conv-1', { vues: ['face'] }, { versionPlans: null }, true);
  assert.ok(nul.ok && !('version_plans' in nul.options));
  // Périmé : refusé avant insertion.
  const per = optionsDuTravailChaine('image', 'conv-1', { vues: ['face'] }, { versionMaquette: B }, true);
  assert.ok(!per.ok);
  // Repli : refus de la base sur les options reconnu ; clés retirées proprement.
  assert.ok(estRefusOptions({ code: '22023', message: 'Options du travail invalides.' }));
  assert.ok(estRefusOptions({ message: 'Options du travail invalides.' }));
  assert.ok(!estRefusOptions({ code: '42501', message: 'permission denied' }));
  const avec = avecOptionsChaine({ a: 1, version_plans: B }, { version_plans: A });
  assert.deepEqual(avec, { a: 1, version_plans: A });
  assert.deepEqual(sansOptionsChaine({ a: 1, version_plans: A, version_maquette: A, sequence_film: {} }), { a: 1 });
  oublierVersionsPlans();
});

test('7. affichage avant lancement : jamais « à jour » sans la maquette, textes de la règle', () => {
  const sans = etatVersionAvantLancement('film', null, true);
  assert.equal(sans.ligne, null);
  assert.equal(sans.message, 'Version non vérifiée : aucun dossier de plans portant sa version n\'a été produit, rien ne garantit que le film montre la version des plans.');
  const t = etatVersionAvantLancement('image', A, true);
  assert.equal(t.ligne, `Version des plans : ${A}`); assert.equal(t.statut, 'transmise');
  const n = etatVersionAvantLancement('visite360', A, false);
  assert.equal(n.statut, 'non-transmise'); assert.match(n.message, /^Version non vérifiée/);
  for (const m of [sans.message, t.message, n.message]) { assert.ok(!/conforme/i.test(m)); assert.ok(!/Unreal|worker|Supabase|studio_jobs/i.test(m)); }
});

test('8. pont du Studio : dossier de plans reçu → version mémorisée pour SA conversation', async () => {
  oublierVersionsPlans();
  const deps = { ranger: () => undefined, deposer: async () => { throw new Error('aucun fichier'); }, messages: () => [], conversationCourante: () => 'conv-9', stockage: null };
  const charge = (requeteId: string, commandeId: string, message: string, statut: 'fait' | 'echec' = 'fait') => ({
    requeteId, projetId: 'mzchat-conv-9', statut, message, commandeId, libelle: 'Plans d’architecte',
    origine: { conversationId: 'conv-9', messageId: null, appelId: null }, fichiers: [], surfaces: null, termineLe: 0,
  });
  const vus = new Set<string>();
  await recevoirCompteRendu(charge('r1', 'plans-architecte', `Dossier de plans prêt : 3 planche(s). Version des plans : ${A}.`) as never, deps as never, vus);
  assert.deepEqual(versionPlansMemorisee('conv-9'), { version: A, dossierProduit: true, source: 'session' });
  await recevoirCompteRendu(charge('r2', 'bim-maquette-ifc', `Version des plans : ${B}.`) as never, deps as never, vus);
  await recevoirCompteRendu(charge('r3', 'plans-architecte', `Version des plans : ${B}.`, 'echec') as never, deps as never, vus);
  assert.equal(versionPlansMemorisee('conv-9')?.version, A, 'autre commande ou échec : rien ne change');
  await recevoirCompteRendu(charge('r4', 'plans-architecte', 'Dossier de plans prêt : 3 planche(s).') as never, deps as never, vus);
  assert.deepEqual(versionPlansMemorisee('conv-9'), { version: null, dossierProduit: true, source: 'session' }, 'dossier sans version : version effacée');
  assert.equal(versionPlansMemorisee('conv-autre'), null);
  oublierVersionsPlans();
});
