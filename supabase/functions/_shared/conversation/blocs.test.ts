// supabase/functions/_shared/conversation/blocs.test.ts
// Tests du contrat des blocs (UI-2). DONNÉES SYNTHÉTIQUES, non représentatives, jamais affichées en production.
// Node : node --test supabase/functions/_shared/conversation/blocs.test.ts
// Deno : deno test --no-lock --no-check -A supabase/functions/_shared/conversation/blocs.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TYPES_BLOCS, LIBELLES_BLOC, blocsDeSortieOutil, encoderAction, encoderBlocsDansTexte, lireAction, separerBlocsDuTexte,
  texteFallback, urlStockageAdmise, validerActionUtilisateur, validerBloc, validerMessageBlocs,
  type Chiffre, type MessageBlocs,
} from './blocs.ts';

const SYNTH = 'synthetique';
const P = '11111111-1111-4111-8111-111111111111';
const V = '22222222-2222-4222-8222-222222222222';
const eur = (valeur: number, ref = `${SYNTH}:bilan`): Chiffre => ({ valeur, unite: 'EUR', source: 'calcule', ref });
const pct = (valeur: number): Chiffre => ({ valeur, unite: 'PCT', source: 'calcule', ref: `${SYNTH}:taux` });
const media = (chemin: string) => ({ seau: 'studio-rendus' as const, chemin });

function exemple(): MessageBlocs {
  return {
    version: 1, projetId: P, versionProjet: V,
    blocs: [
      { type: 'texte', markdown: 'Texte synthétique.' },
      { type: 'galerie_variantes', actionsVariante: ['developper_variante', 'comparer_variantes'], variantes: [
        { id: 'var-a', nom: 'Variante A (synthétique)', logements: 10, marge: pct(10), image: null },
        { id: 'var-b', nom: 'Variante B (synthétique)', logements: 12, marge: pct(12), indicateur: { libelle: 'SDP', chiffre: { valeur: 900, unite: 'M2', source: 'calcule', ref: `${SYNTH}:sdp` } },
          image: { id: 'img-1', media: media('u/job-1/vue.jpg'), nature: 'rendu_fidele', legende: 'Vue synthétique', origine: { type: 'studio_job', id: 'job-1' } } },
      ] },
      { type: 'grille_livrables', livrables: [
        { id: 'liv-bilan', type: 'bilan', titre: 'Bilan promoteur', statut: 'pret', versionSource: V },
        { id: 'liv-film', type: 'film', titre: 'Film', statut: 'en_cours', versionSource: null, progression: 40 },
      ] },
      { type: 'synthese_financiere', base: 'HT', ca: eur(1000), prixRevient: eur(800), marge: eur(200), tauxMarge: pct(20),
        repartitionCouts: [{ cle: 'travaux', libelle: 'Construction', montant: eur(500) }], reference: { moteur: 'bilan-unique', ref: `${SYNTH}:empreinte`, version: 1 } },
      { type: 'etude_marche', prixM2: { statistique: 'median', chiffre: { valeur: 4000, unite: 'EUR_M2', source: 'calcule', ref: `${SYNTH}:dvf` } },
        transactions: 25, sources: [{ nom: 'DVF (synthétique)', date: '2026-06-30' }], confiance: 'moyenne' },
      { type: 'galerie_images', images: [{ id: 'img-2', media: media('u/job-2/rue.jpg'), nature: 'inspiration_ia', legende: 'Inspiration', origine: { type: 'studio_job', id: 'job-2' } }] },
      { type: 'liste_documents', documents: [{ id: 'doc-1', titre: 'Synthèse', format: 'PDF', statut: 'pret' }] },
      { type: 'progression_taches', origine: 'v_jobs', etapes: [{ id: 'e1', libelle: 'Analyse du terrain', statut: 'termine' }, { id: 'e2', libelle: 'Rendus', statut: 'en_cours', progression: 30, jobId: 'job-3' }] },
      { type: 'apercu_plan', livrableId: 'liv-plan', titre: 'Plan RDC', media: { seau: 'bim-livrables', chemin: 'u/bim/c/v1/rdc.svg' }, versionSource: V },
      { type: 'apercu_bim', livrableId: 'liv-ifc', titre: 'Maquette', ifc: { seau: 'bim-livrables', chemin: 'u/bim/c/v1/maquette.ifc' }, versionSource: V },
      { type: 'video', livrableId: 'liv-film', titre: 'Film', statut: 'pret', media: media('u/job-4/film.mp4'), dureeS: 60, origine: { type: 'studio_job', id: 'job-4' } },
      { type: 'visite_virtuelle', livrableId: 'liv-visite', titre: 'Visite', statut: 'pret', visiteId: 'visite-1', origine: { type: 'studio_job', id: 'job-5' } },
      { type: 'action', actions: [{ action: 'afficher_bilan', objet: { type: 'bilan', id: 'liv-bilan' } }] },
      // CONFIG-1 : 14e type (configurateur de mission) — aucun prix dans le bloc.
      { type: 'configurateur_mission', missionId: 'mc-1', titre: 'Votre dossier', selection: ['M01', 'M03'], versionGrille: '2026-12-a', empreinteCatalogue: '0a393c07' },
      // URBA-1 : 15e type (contraintes réglementaires) — construit par le code, jamais « conforme ».
      { type: 'contraintes_reglementaires', zone: 'UC', document: 'PLU synthétique', statutGlobal: 'a_verifier_professionnel', messageStatut: 'À vérifier.',
        regles: [{ libelle: 'Hauteur maximale', valeur: '7 m', statut: 'lue', source: 'PLU synthétique', reference: 'Article UC 10, p. 29' }], risques: [], nonResolues: [], dateConsultation: '02/12/2026' },
    ],
  };
}

test('un message complet couvre les 15 types et passe sans erreur', () => {
  const m = exemple();
  assert.deepEqual(new Set(m.blocs.map((b) => b.type)), new Set(TYPES_BLOCS));
  const r = validerMessageBlocs(JSON.parse(JSON.stringify(m)));
  assert.equal(r.ok, true);
  assert.deepEqual(r.erreurs, []);
  assert.equal(r.message?.blocs.length, 15);
  assert.ok(r.message?.blocs.every((b) => b.type !== 'bloc_invalide'));
  assert.equal(Object.keys(LIBELLES_BLOC).length, TYPES_BLOCS.length);
});

test('enveloppe : version, clés et liste vérifiées', () => {
  assert.equal(validerMessageBlocs({ version: 2, blocs: [] }).ok, false);
  assert.equal(validerMessageBlocs({ version: 1, blocs: [], code: 'x' }).ok, false);
  assert.equal(validerMessageBlocs({ version: 1, blocs: 'x' }).ok, false);
  assert.equal(validerMessageBlocs({ version: 1, projetId: '../x', blocs: [] }).ok, false);
  assert.equal(validerMessageBlocs(null).ok, false);
  assert.equal(validerMessageBlocs({ version: 1, blocs: Array.from({ length: 41 }, () => ({ type: 'texte', markdown: 'x' })) }).ok, false);
});

test('montant sans source ou sans référence → bloc remplacé par le fallback, les autres restent', () => {
  const m = exemple() as unknown as { blocs: Record<string, unknown>[] };
  const s = m.blocs[3] as { ca: Record<string, unknown> };
  delete s.ca.source;
  const v = m.blocs[1] as { variantes: { marge: Record<string, unknown> }[] };
  delete v.variantes[0].marge.ref;
  const r = validerMessageBlocs(m);
  assert.equal(r.ok, true);
  assert.equal(r.message?.blocs[1].type, 'bloc_invalide');
  assert.equal(r.message?.blocs[3].type, 'bloc_invalide');
  assert.equal(r.message?.blocs[0].type, 'texte');
  assert.equal(r.erreurs.length, 2);
  assert.match(r.erreurs[0].message, /sans référence/);
  assert.match(r.erreurs[1].message, /sans source/);
});

test('synthèse financière incohérente (marge ≠ CA − PR, taux faux) refusée', () => {
  const b = exemple().blocs[3] as Record<string, unknown>;
  assert.equal(validerBloc({ ...b, marge: eur(250) }).bloc.type, 'bloc_invalide');
  assert.equal(validerBloc({ ...b, tauxMarge: pct(25) }).bloc.type, 'bloc_invalide');
  assert.equal(validerBloc({ ...b, reference: undefined }).bloc.type, 'bloc_invalide');
  assert.equal(validerBloc({ ...b, ca: { ...eur(1000), unite: 'PCT' } }).bloc.type, 'bloc_invalide');
  assert.equal(validerBloc(b).bloc.type, 'synthese_financiere');
});

test('images : seulement les seaux du projet, nature obligatoire, aucune URL tierce', () => {
  const g = exemple().blocs[5] as { images: Record<string, unknown>[] };
  const img = g.images[0];
  const avec = (x: Record<string, unknown>) => validerBloc({ type: 'galerie_images', images: [{ ...img, ...x }] }).bloc.type;
  assert.equal(avec({}), 'galerie_images');
  assert.equal(avec({ nature: undefined }), 'bloc_invalide');
  assert.equal(avec({ nature: 'photo' }), 'bloc_invalide');
  assert.equal(avec({ media: { seau: 'public-web', chemin: 'x.jpg' } }), 'bloc_invalide');
  assert.equal(avec({ media: { seau: 'studio-rendus', chemin: '../secret.jpg' } }), 'bloc_invalide');
  assert.equal(avec({ media: { seau: 'studio-rendus', chemin: '/abs.jpg' } }), 'bloc_invalide');
  assert.equal(avec({ media: { seau: 'studio-rendus', chemin: 'u/a.jpg', url: 'https://www.promoteur-exemple.fr/photo.jpg' } }), 'bloc_invalide');
  assert.equal(avec({ media: { seau: 'studio-rendus', chemin: 'u/a.jpg', url: 'https://abc.supabase.co/storage/v1/object/sign/studio-rendus/u/b.jpg?token=x' } }), 'bloc_invalide');
  assert.equal(avec({ media: { seau: 'studio-rendus', chemin: 'u/a.jpg', url: 'https://abc.supabase.co/storage/v1/object/sign/studio-rendus/u/a.jpg?token=x' } }), 'galerie_images');
  assert.equal(avec({ media: { seau: 'studio-rendus', chemin: 'u/a.jpg', url: 'http://abc.supabase.co/storage/v1/object/sign/studio-rendus/u/a.jpg' } }), 'bloc_invalide');
  assert.equal(avec({ media: { seau: 'studio-rendus', chemin: 'u/a.jpg', url: 'javascript:alert(1)' } }), 'bloc_invalide');
  assert.equal(urlStockageAdmise('https://x.supabase.co/storage/v1/object/public/visites/v1/pano.jpg', { seau: 'visites', chemin: 'v1/pano.jpg' }), true);
  assert.equal(urlStockageAdmise('https://u:p@x.supabase.co/storage/v1/object/public/visites/v1/pano.jpg', { seau: 'visites', chemin: 'v1/pano.jpg' }), false);
  assert.equal(urlStockageAdmise('https://x.supabase.co/storage/v1/object/public/visites/v1/pano.jpg#x', { seau: 'visites', chemin: 'v1/pano.jpg' }), false);
});

test('variante : image null explicite obligatoire, identifiants uniques', () => {
  const g = exemple().blocs[1] as { variantes: Record<string, unknown>[] };
  const sansImage = { ...g.variantes[0] };
  delete sansImage.image;
  assert.equal(validerBloc({ type: 'galerie_variantes', variantes: [sansImage] }).bloc.type, 'bloc_invalide');
  assert.equal(validerBloc({ type: 'galerie_variantes', variantes: [g.variantes[0], g.variantes[0]] }).bloc.type, 'bloc_invalide');
  assert.equal(validerBloc({ type: 'galerie_variantes', variantes: [{ ...g.variantes[0], marge: eur(5) }] }).bloc.type, 'bloc_invalide', 'marge en PCT');
});

test('film prêt sans fichier et visite prête sans identifiant refusés ; plan PNG/SVG ; BIM = IFC', () => {
  const m = exemple().blocs;
  assert.equal(validerBloc({ ...(m[10] as object), media: null }).bloc.type, 'bloc_invalide');
  assert.equal(validerBloc({ ...(m[10] as object), statut: 'en_cours', media: null, progression: 20 }).bloc.type, 'video');
  assert.equal(validerBloc({ ...(m[11] as object), visiteId: null }).bloc.type, 'bloc_invalide');
  assert.equal(validerBloc({ ...(m[8] as object), media: { seau: 'bim-livrables', chemin: 'u/plan.pdf' } }).bloc.type, 'bloc_invalide');
  assert.equal(validerBloc({ ...(m[9] as object), ifc: { seau: 'bim-livrables', chemin: 'u/maquette.glb' } }).bloc.type, 'bloc_invalide');
});

test('étude de marché : sources datées obligatoires, fourchette ordonnée', () => {
  const b = exemple().blocs[4] as Record<string, unknown>;
  assert.equal(validerBloc({ ...b, sources: [] }).bloc.type, 'bloc_invalide');
  assert.equal(validerBloc({ ...b, sources: [{ nom: 'DVF' }] }).bloc.type, 'bloc_invalide');
  const c = (v: number): Chiffre => ({ valeur: v, unite: 'EUR_M2', source: 'calcule', ref: 'synthetique:q' });
  assert.equal(validerBloc({ ...b, fourchette: { nature: 'q1_q3', bas: c(5000), haut: c(3000) } }).bloc.type, 'bloc_invalide');
  assert.equal(validerBloc({ ...b, fourchette: { nature: 'q1_q3', bas: c(3000), haut: c(5000) } }).bloc.type, 'etude_marche');
});

test('type inconnu, code, clé inconnue, caractères de contrôle → fallback lisible', () => {
  for (const brut of [
    { type: 'composant_react', code: '<script>' },
    { type: 'texte', markdown: 'x', html: '<b>' },
    { type: 'texte', markdown: 'a\u0000b' },
    { type: 'bloc_invalide', typeOrigine: 'x', raison: 'y' },
    'texte',
  ]) {
    const r = validerBloc(brut);
    assert.equal(r.bloc.type, 'bloc_invalide');
    assert.ok(r.erreur);
  }
  const f = validerBloc({ type: 'galerie_variantes', resume: 'Trois variantes étudiées.', variantes: 'x' }).bloc;
  assert.equal(f.type, 'bloc_invalide');
  if (f.type === 'bloc_invalide') {
    assert.equal(texteFallback(f), 'Ce contenu (comparaison des variantes) n’a pas pu être affiché : ses données sont incomplètes ou non vérifiées. Résumé : Trois variantes étudiées.');
  }
});

test('transport texte : blocs fermés extraits, bloc ouvert masqué, JSON illisible compté', () => {
  const m = exemple();
  const t = `Avant.\n\n${encoderBlocsDansTexte(m)}\n\nAprès.`;
  const s = separerBlocsDuTexte(t);
  assert.equal(s.bruts.length, 1);
  assert.equal(s.visible, 'Avant.\n\nAprès.');
  assert.equal(validerMessageBlocs(s.bruts[0]).ok, true);
  const ouvert = separerBlocsDuTexte('Début.\n```mimmoza-blocs\n{"version":1,"bl');
  assert.equal(ouvert.visible, 'Début.');
  assert.equal(ouvert.bruts.length, 0);
  assert.equal(separerBlocsDuTexte('x\n```mimmoza-blocs\n{pas du json}\n```').illisibles, 1);
  assert.equal(separerBlocsDuTexte('Rien de spécial.').visible, 'Rien de spécial.');
});

test('transport sortie d’outil : mimmoza_blocs à la racine ou dans data', () => {
  const m = exemple();
  assert.deepEqual(blocsDeSortieOutil({ status: 'ok', mimmoza_blocs: m }), m);
  assert.deepEqual(blocsDeSortieOutil({ status: 'ok', data: { mimmoza_blocs: m } }), m);
  assert.equal(blocsDeSortieOutil({ status: 'ok', data: {} }), undefined);
  assert.equal(blocsDeSortieOutil(null), undefined);
});

test('action utilisateur : encodée, relue, validée ; jamais d’identifiant dans le libellé', () => {
  const a = { action: 'developper_variante' as const, projetId: P, versionProjet: V, objet: { type: 'variante' as const, id: 'var-b' }, contexte: { nom: 'Variante B' } };
  const t = encoderAction(a, 'Développer cette variante — Variante B');
  const l = lireAction(t);
  assert.equal(l.visible, 'Développer cette variante — Variante B');
  assert.deepEqual(l.action, a);
  assert.equal(l.erreur, null);
  assert.ok(!l.visible.includes('var-b'));
  assert.equal(lireAction('Bonjour').action, null);
  assert.equal(validerActionUtilisateur({ ...a, action: 'supprimer_projet' }).ok, false);
  assert.equal(validerActionUtilisateur({ ...a, projetId: undefined }).ok, false);
  assert.equal(validerActionUtilisateur({ ...a, contexte: { 'mauvaise-cle': 1 } }).ok, false);
  assert.equal(lireAction('x\n\n```mimmoza-action\n{"action":"supprimer"}\n```').erreur?.startsWith('action.action'), true);
});
