// TARIFS-ADMIN (11/12/2026) — tout le catalogue modifiable depuis l'administration : application de la grille de la
// base, nouvelle version, contrôles de cohérence, validation de la saisie, chargeur serveur.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/billing/grilleDynamique.test.ts
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import {
  ABONNEMENTS, ACTES_EUROS, ACTES_JETONS, ACTES_JETONS_LIBELLES, MODULES_MISSION, PACKS_JETONS, PACKS_MISSION, VERSION_GRILLE,
  abonnement, empreinteCatalogue, lignesCatalogue, moduleMission, parametre,
} from './catalogue.ts';
import { TARIFS } from './tarifsFonctionnalites.ts';
import { calculerDevisMission } from './mission.ts';
import { grilleB } from './grille-2026-12-b.ts';
import {
  appliquerGrilleServeur, calculerNouvelleGrille, revenirAuCatalogueDuCode, validerChangements, versionCompatible, versionSuivante,
  type Changement, type LigneServeur,
} from './grilleDynamique.ts';
import { assurerGrilleServeur, oublierCacheGrille } from './grilleServeur.ts';

const VERSION_CODE = VERSION_GRILLE;
const EMPREINTE_CODE = empreinteCatalogue();
/** Lignes au format PostgREST (numeric en texte). */
const commeEnBase = (l: readonly object[]) => l.map((x) => ({ ...x, prix_ht_eur: String((x as { prix_ht_eur: number }).prix_ht_eur) })) as LigneServeur[];
/** La grille du code, telle que la migration 2026-12-c la publie. */
const C = { version: VERSION_CODE, empreinte: EMPREINTE_CODE, lignes: commeEnBase(lignesCatalogue()) };
const film = () => ACTES_EUROS.find((a) => a.code === 'film_60s')!.prixHT;
const nouvelle = (ch: unknown[], v = '2026-12-d') => calculerNouvelleGrille(C, validerChangements(ch), v);
/** Publie (calcule) puis applique comme le ferait une autre instance. */
const publierEtAppliquer = (ch: unknown[]) => {
  const n = nouvelle(ch);
  assert.deepEqual(appliquerGrilleServeur(n.version, n.empreinte, commeEnBase(n.lignes)), { ok: true, version: n.version, deja: false });
  return n;
};

afterEach(() => { revenirAuCatalogueDuCode(); oublierCacheGrille(); });

test('grille publiée appliquée : valeurs vues par tous les modules ; le devis porte sa version et son empreinte', () => {
  const n = publierEtAppliquer([{ genre: 'acte_euros', code: 'film_60s', prix: 199 }, { genre: 'module_mission', code: 'M15', prix: 199 }]);
  assert.equal(VERSION_GRILLE, '2026-12-d');
  assert.equal(film(), 199);
  assert.equal(moduleMission('M15')!.prixHT, 199);
  assert.equal(empreinteCatalogue(), n.empreinte);
  const d = calculerDevisMission([{ code: 'M01' }], { maintenant: Date.UTC(2026, 11, 11, 12) });
  assert.deepEqual([d.version_grille, d.empreinte_catalogue], ['2026-12-d', n.empreinte]);
  assert.deepEqual(appliquerGrilleServeur(n.version, n.empreinte, commeEnBase(n.lignes)), { ok: true, version: '2026-12-d', deja: true });
  revenirAuCatalogueDuCode();
  assert.deepEqual([VERSION_GRILLE, empreinteCatalogue(), film()], [VERSION_CODE, EMPREINTE_CODE, 149]);
});

test('grille d’une autre structure (2026-12-b, publiée sans abonnements) ou empreinte fausse : rien ne change', () => {
  const B = { version: '2026-12-b', empreinte: empreinteCatalogue(grilleB()), lignes: commeEnBase(lignesCatalogue(grilleB())) };
  assert.equal(B.empreinte, '99a1fa79');
  assert.equal(appliquerGrilleServeur(B.version, B.empreinte, B.lignes).ok, false);
  assert.equal(appliquerGrilleServeur(C.version, 'deadbeef', C.lignes).ok, false);
  const r = appliquerGrilleServeur('2026-12-d', EMPREINTE_CODE, [...C.lignes, { genre: 'module_mission', code: 'M99', prix_ht_eur: 1, prix_jetons: 10 }]);
  assert.equal(r.ok ? null : r.raison, 'code_inconnu');
  assert.deepEqual([VERSION_GRILLE, empreinteCatalogue(), film()], [VERSION_CODE, EMPREINTE_CODE, 149]);
  assert.equal(versionCompatible(B.version, B.empreinte, B.lignes).ok, false, '2026-12-b ne peut plus être réactivée');
});

test('nouvelle grille : catalogue en mémoire intact ; différences ; somme des packs et remise des packs de jetons recalculées', () => {
  const n = nouvelle([
    { genre: 'module_mission', code: 'M15', prix: 199 },
    { genre: 'pack_mission', code: 'commercialisation', prix: 2129 }, // inchangé : ignoré
    { genre: 'pack_jetons', code: 'tokens_1000', champ: 'prix', valeur: 90 },
  ]);
  assert.deepEqual([VERSION_GRILLE, film(), PACKS_JETONS[1].prixHT], [VERSION_CODE, 149, 95]);
  assert.deepEqual(n.differences.map((d) => [d.code, d.champ, d.avant, d.apres]), [['M15', 'prix', 149, 199], ['tokens_1000', 'prix', 95, 90]]);
  const pack = n.lignes.find((l) => l.genre === 'pack_mission' && l.code === 'commercialisation')!;
  assert.equal((pack.details as { somme_modules_ht_eur: number }).somme_modules_ht_eur, 2278 - 149 + 199);
  const pj = n.lignes.find((l) => l.code === 'tokens_1000')!;
  assert.deepEqual([pj.prix_ht_eur, pj.jetons_credites, pj.details], [90, 1000, { remise_pct: 10 }]);
});

test('tout se modifie : libellés, statuts, paliers, prix réduits, packs de jetons, abonnements, remises, actions IA', () => {
  publierEtAppliquer([
    { genre: 'acte_euros', code: 'image_4k', champ: 'libelle', valeur: 'Image 4K (vue au choix)' },
    { genre: 'acte_jetons', code: 'facade_high', champ: 'prix', valeur: 45 },
    { genre: 'acte_jetons', code: 'facade_high', champ: 'libelle', valeur: 'Façade IA — haute qualité' },
    { genre: 'module_mission', code: 'M14', champ: 'palier', quantite: 5, valeur: 550 },
    { genre: 'module_mission', code: 'M03', champ: 'prix_reduit', valeur: 7 },
    { genre: 'module_mission', code: 'M07', champ: 'statut', valeur: 'disponible' },
    { genre: 'pack_jetons', code: 'tokens_5000', champ: 'jetons', valeur: 6000 },
    { genre: 'abonnement', code: 'pro', champ: 'prix', valeur: 159 },
    { genre: 'abonnement', code: 'pro', champ: 'jetons_mensuels', valeur: 1000 },
    { genre: 'abonnement', code: 'avance', champ: 'prix_annuel', valeur: null },
    { genre: 'abonnement', code: 'api_growth', champ: 'recharge', valeur: 3.25 },
    { genre: 'abonnement', code: 'studio_pro', champ: 'libelle', valeur: 'Studio Pro' },
    { genre: 'parametre', code: 'studio_offre_pilote_pct', champ: 'valeur', valeur: 30 },
  ]);
  assert.equal(ACTES_EUROS.find((a) => a.code === 'image_4k')!.libelle, 'Image 4K (vue au choix)');
  assert.deepEqual([TARIFS.facade_high, ACTES_JETONS.facade_high, ACTES_JETONS_LIBELLES.facade_high], [45, 45, 'Façade IA — haute qualité']);
  assert.deepEqual(moduleMission('M14')!.paliers, [{ quantite: 5, prixHT: 550 }]);
  assert.equal(moduleMission('M03')!.prixReduitHT, 7);
  assert.equal(moduleMission('M07')!.statutOffre, 'disponible');
  const p = PACKS_JETONS.find((x) => x.code === 'tokens_5000')!;
  assert.deepEqual([p.jetons, p.prixHT, p.remisePct], [6000, 425, 29]);
  assert.deepEqual([abonnement('pro').prixMensuelHT, abonnement('pro').jetonsMensuels, abonnement('avance').prixMensuelAnnuelHT], [159, 1000, null]);
  assert.equal(abonnement('api_growth').rechargeParMilleHT, 3.25);
  assert.equal(abonnement('studio_pro').libelle, 'Studio Pro');
  assert.equal(parametre('studio_offre_pilote_pct'), 30);
  assert.equal(ABONNEMENTS.length, 9);
});

test('contrôles bloquants : module ouvert qui exige un module fermé, pack ouvert avec module fermé ou sans économie', () => {
  assert.throws(() => nouvelle([{ genre: 'module_mission', code: 'M08', champ: 'statut', valeur: 'disponible' }]), /M08.*exige M07/);
  assert.throws(() => nouvelle([{ genre: 'module_mission', code: 'M01', champ: 'statut', valeur: 'bientot' }]), /exige M01/);
  assert.throws(() => nouvelle([{ genre: 'pack_mission', code: 'commercialisation', champ: 'statut', valeur: 'disponible' }]), /Commercialisation est ouvert mais contient/);
  assert.throws(() => nouvelle([{ genre: 'pack_mission', code: 'express', prix: 40 }]), /aucune économie/);
  // Ouvrir M07 ET M08 ensemble est cohérent.
  const n = nouvelle([{ genre: 'module_mission', code: 'M07', champ: 'statut', valeur: 'disponible' }, { genre: 'module_mission', code: 'M08', champ: 'statut', valeur: 'disponible' }]);
  assert.equal(n.differences.length, 2);
  assert.throws(() => nouvelle([{ genre: 'acte_euros', code: 'film_60s', prix: 149 }]), /Rien ne change/);
  assert.throws(() => calculerNouvelleGrille({ ...C, empreinte: '00000000' }, validerChangements([{ genre: 'acte_euros', code: 'film_60s', prix: 1 }]), '2026-12-d'), /incompatible/);
  assert.equal(empreinteCatalogue(), EMPREINTE_CODE);
});

test('alertes non bloquantes : pack fermé sans économie, remise de pack de jetons > 15 %, annuel > mensuel', () => {
  const n = nouvelle([
    { genre: 'pack_mission', code: 'dossier_banque', prix: 500 },
    { genre: 'pack_jetons', code: 'tokens_200', prix: 10 },
    { genre: 'abonnement', code: 'pro', champ: 'prix_annuel', valeur: 200 },
  ]);
  assert.ok(n.alertes.some((a) => a.startsWith('Pack Dossier banque')));
  assert.ok(n.alertes.some((a) => a.includes('remise de 50 %')));
  assert.ok(n.alertes.some((a) => a.includes('prix annuel')));
});

test('saisie : genres, codes, champs, bornes, unités, doublons', () => {
  assert.deepEqual(validerChangements([{ genre: 'acte_euros', code: 'image_4k', prix: 159.9 }]), [{ genre: 'acte_euros', code: 'image_4k', champ: 'prix', valeur: 159.9 }]);
  for (const [brut, motif] of [
    [[], /Aucun/],
    [[{ genre: 'formule', code: 'pro', prix: 1 }], /non modifiable/],
    [[{ genre: 'acte_euros', code: 'inconnu', prix: 1 }], /inconnu/],
    [[{ genre: 'acte_euros', code: 'image_4k', champ: 'statut', valeur: 'bientot' }], /ne se modifie pas/],
    [[{ genre: 'acte_euros', code: 'image_4k', prix: -1 }], /invalide/],
    [[{ genre: 'acte_euros', code: 'image_4k', prix: 149.95 }], /0,10/],
    [[{ genre: 'acte_jetons', code: 'facade_low', prix: 10.5 }], /entier/],
    [[{ genre: 'module_mission', code: 'M14', champ: 'palier', quantite: 3, valeur: 1 }], /pas de palier/],
    [[{ genre: 'module_mission', code: 'M01', champ: 'prix_reduit', valeur: 1 }], /pas de prix réduit/],
    [[{ genre: 'module_mission', code: 'M01', champ: 'statut', valeur: 'ouvert' }], /statut invalide/],
    [[{ genre: 'abonnement', code: 'studio_pro', champ: 'jetons_mensuels', valeur: 1 }], /plateforme/],
    [[{ genre: 'abonnement', code: 'pro', champ: 'credits', valeur: 1 }], /API/],
    [[{ genre: 'parametre', code: 'studio_remise_abonnes_pct', champ: 'valeur', valeur: 120 }], /pourcentage/],
    [[{ genre: 'pack_jetons', code: 'tokens_200', champ: 'jetons', valeur: 0 }], /au moins 1/],
    [[{ genre: 'acte_euros', code: 'image_4k', champ: 'libelle', valeur: '  ' }], /libellé/],
    [[{ genre: 'acte_euros', code: 'image_4k', prix: 1 }, { genre: 'acte_euros', code: 'image_4k', prix: 2 }], /deux fois/],
  ] as const) assert.throws(() => validerChangements(brut), motif as RegExp, JSON.stringify(brut));
});

test('version suivante : lettre suivante du mois (heure de Paris), « a » le mois suivant, jamais en arrière', () => {
  const dec = new Date('2026-12-11T10:00:00Z');
  assert.equal(versionSuivante(['2026-12-a', '2026-12-b', '2026-12-c'], dec), '2026-12-d');
  assert.equal(versionSuivante(['2026-12-a', '2026-12-c'], new Date('2026-12-31T23:30:00Z')), '2027-01-a', 'déjà janvier à Paris');
  assert.equal(versionSuivante(['2027-01-b'], dec), '2027-01-c');
  assert.throws(() => versionSuivante(['2026-12-z'], dec), /26 grilles/);
});

test('chargeur serveur : lit la version active par REST, applique, met en cache 60 s ; panne → valeurs conservées', async () => {
  const n = nouvelle([{ genre: 'acte_euros', code: 'film_60s', prix: 1490 }]);
  let appels = 0;
  const fetchFn = (async (url: string) => {
    appels++;
    if (url.includes('billing_catalogue_versions')) return new Response(JSON.stringify([{ version_grille: n.version, empreinte: n.empreinte }]));
    assert.match(url, /version_grille=eq\.2026-12-d/);
    assert.match(url, /libelle/);
    assert.match(url, /statut_offre/);
    return new Response(JSON.stringify(commeEnBase(n.lignes)));
  }) as typeof fetch;
  const source = { url: 'https://exemple.supabase.co', cle: 'cle', fetchFn };
  assert.equal((await assurerGrilleServeur({ source, maintenant: 1_000_000 }))?.ok, true);
  assert.equal(film(), 1490);
  assert.equal(appels, 2);
  await assurerGrilleServeur({ source, maintenant: 1_030_000 });
  assert.equal(appels, 2, 'cache');
  const panne = (async () => new Response('x', { status: 503 })) as typeof fetch;
  assert.equal((await assurerGrilleServeur({ source: { ...source, fetchFn: panne }, maintenant: 1_070_000 }))?.ok, true);
  assert.equal(film(), 1490);
  assert.equal(await assurerGrilleServeur({ maintenant: 9_000_000, forcer: true }), null, 'hors Supabase (Node) : rien');
});

test('types exportés', () => {
  const c: Changement = { genre: 'parametre', code: 'studio_remise_annuelle_pct', champ: 'valeur', valeur: 12 };
  assert.equal(validerChangements([c]).length, 1);
  void PACKS_MISSION; void MODULES_MISSION;
});
