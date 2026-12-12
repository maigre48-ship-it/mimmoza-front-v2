// GRILLE-UNIQUE-1 — grille unique 2026-12-h (INACTIVE) : packs de 2026-12-d option A + ouverture de M07 (« Maquette 3D et
// volumétrie ») et de M15 ; 2026-12-c et 2026-12-f FIGÉES ; activation SIMULÉE (copie des fichiers, constante à true).
//   node --experimental-transform-types --no-warnings --test supabase/functions/_shared/billing/grille-2026-12-h.test.ts
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  ABONNEMENTS_2026_12_C, ACTES_2026_12_B, ACTES_2026_12_C, CODES_MODULES, GRILLE_2026_12_D_ACTIVE, GRILLE_2026_12_H_ACTIVE,
  MODULES_MISSION, MODULES_MISSION_2026_12_C, PACKS_MISSION, PACKS_MISSION_2026_12_B, PACKS_MISSION_2026_12_C,
  PARAMETRES_2026_12_C, VERSION_GRILLE, empreinteCatalogue, fnv1a, grilleH,
  grilleUniqueActive, jetonsDepuisEur, jsonCanonique, lignesCatalogue, sommeModulesPackHT, type GrilleMission,
} from './catalogue.ts';
import { DEBUT_BLOC, FIN_BLOC, catalogueEnSql } from './catalogue-sql.ts';
import { grilleD } from './grille-2026-12-d.ts';
import { LIBELLE_M07_H, MENTION_PROFESSIONNEL_AJOUTEE_H, OPTIONS_GRILLE_H, PRIX_M15_H, PRIX_PACKS_FILM_149_H, VERSION_GRILLE_H, construireGrilleH, modulesGrilleH } from './grille-2026-12-h.ts';
import { LIBELLE_M07_MOTEUR, empreinteGrilleM07, grilleM07 } from './grille-m07.ts';
import { empreinteGrilleFilm, grilleFilm } from './grille-film.ts';
import { calculerDevisMission, type ChoixModule } from './mission.ts';
// TESTS-ROUGES-1 : fins de ligne Windows (CRLF, conversion de Git) neutralisées À LA LECTURE ; ce qui est vérifié ne change pas.
const sansCR = (s: string): string => s.replace(/\r\n/g, '\n');

const ici = fileURLToPath(new URL('.', import.meta.url));
const shared = fileURLToPath(new URL('../', import.meta.url));
const racine = fileURLToPath(new URL('../../../../', import.meta.url));
const lire = (c: string) => sansCR(readFileSync(racine + c, 'utf8'));
// PARCOURS-INTEGRATION-7 : migration renommée 20261211120000 → 20261211160000 (horodatage pris par
// 20261211120000_maquettes_bucket.sql de main ; h passe après la grille c de production).
const MIGRATION_H = 'supabase/migrations_a_decider/20261211160000_grille_unique_2026_12_h.sql';
const RETOUR_H = 'supabase/migrations_a_decider/20261211160000_grille_unique_2026_12_h_rollback.sql';
const MIGRATION_C = 'supabase/migrations_a_decider/20261211150000_grille_2026_12_c_film_149.sql';
const MIGRATION_D = 'supabase/migrations_a_decider/20261210120000_offre_grille_2026_12_d.sql';
const T = Date.UTC(2026, 11, 11, 12);
const LIGNE_ACTIVATION = 'export const GRILLE_2026_12_H_ACTIVE = false as boolean;';

// Devis émis en 2026-12-c et 2026-12-f : batteries et empreintes FIGÉES sur parcours-integration-4 (e9f0160a), avant
// toute modification de GRILLE-UNIQUE-1 (même horloge T, devisDeSelection du configurateur).
const SEL_C = [['M07'], ['M01', 'M03', 'M04', 'M05', 'M06', 'M07'], ['M01', 'M03', 'M04', 'M05', 'M06', 'M07', 'M13'], ['M07', 'M08', 'M09', 'M12b'], ['M01', 'M03', 'M04', 'M05', 'M06', 'M13', 'M17', 'M18', 'M07']];
const SEL_F = [['M15'], ['M07', 'M15'], ['M01', 'M03', 'M04', 'M05', 'M06', 'M07', 'M14', 'M15'], ['M01', 'M03', 'M04', 'M05', 'M06', 'M13', 'M07', 'M15', 'M16']];
// PARCOURS-INTEGRATION-7 : grille M07 renommée « 2026-12-c-m07 » (« 2026-12-c » = grille film 149 € de PRODUCTION) ; seules
// la version et l'empreinte des devis changent (08e6c3cc → dc82fd67 ; devis 7ae3a2ab → ad0ca1fb, 7ae3a2ab une fois les deux
// chaînes remises : PARCOURS-INTEGRATION-7-journal.md).
const FIGE = { c: { empreinte: 'dc82fd67', devis: 'ad0ca1fb', totaux: [1260, 1560, 1680, 1260, 1680] }, f: { empreinte: '0dbc9c63', devis: 'b7e4f644', totaux: [16160, 16160, 16460, 16580] } };
// DÉCISION ALBÉ 11/12 (18 h 30, GRILLE-FILM-149) : film à 149 € ; P2, P3 et Commercialisation recalculés → a9921d1e.
// DÉCISION ALBÉ 11/12 : film 149 € — PARCOURS-INTEGRATION-7 : h refondée sur la grille de production 2026-12-c (actes de
// production, abonnements et paramètres) → 50943552.
const EMPREINTE_H = '50943552'; // DÉCISION ALBÉ 11/12 (D-GU-3) : 55c054db → 934e55fe (M07) → dee883f6 (mention « professionnel » partout) → a9921d1e (film 149 €)
/** PARCOURS-INTEGRATION-7 : la grille de PRODUCTION 2026-12-c, figée (copies du code) : la base de 2026-12-h. */
const PROD_C: GrilleMission = {
  version: '2026-12-c', modules: MODULES_MISSION_2026_12_C, packs: PACKS_MISSION_2026_12_C,
  actes: ACTES_2026_12_C, abonnements: ABONNEMENTS_2026_12_C, parametres: PARAMETRES_2026_12_C,
};
/** PARCOURS-INTEGRATION-7 : version, modules et packs d'une grille (sans ses actes, abonnements ni paramètres). */
const partieMission = (g: GrilleMission) => ({ version: g.version, modules: g.modules, packs: g.packs });
const blocDe = (sql: string) => sql.slice(sql.indexOf(DEBUT_BLOC), sql.indexOf(FIN_BLOC) + FIN_BLOC.length);
/** Grille « images » 2026-12-g d'IMAGES-MISSION-1 (67afee1c), mesurée sur sa branche ; figée = même empreinte. */
const EMPREINTE_IMAGES_G = 'b64a6d32';

const toutDisponible = (g: GrilleMission) => ({
  version: g.version,
  modules: g.modules.map((m) => ({ ...m, statutOffre: 'disponible' as const })),
  packs: g.packs.map((p) => ({ ...p, statutOffre: 'disponible' as const })),
});

/**
 * Activation SIMULÉE : copie de _shared/billing (hors tests), de mission-carte/configurateur.ts et de conversation/blocs.ts
 * dans un dossier temporaire, avec la ligne d'activation passée à true, puis import de cette copie. Le dépôt n'est pas touché.
 */
async function copieActivee() {
  const dossier = mkdtempSync(join(tmpdir(), 'grille-unique-'));
  for (const sous of ['billing', 'mission-carte', 'conversation']) mkdirSync(join(dossier, sous));
  for (const f of readdirSync(ici)) if (f.endsWith('.ts') && !f.endsWith('.test.ts')) cpSync(join(ici, f), join(dossier, 'billing', f));
  cpSync(join(shared, 'mission-carte', 'configurateur.ts'), join(dossier, 'mission-carte', 'configurateur.ts'));
  cpSync(join(shared, 'conversation', 'blocs.ts'), join(dossier, 'conversation', 'blocs.ts'));
  const fichier = join(dossier, 'billing', 'catalogue.ts');
  const src = sansCR(readFileSync(fichier, 'utf8'));
  assert.equal(src.split(LIGNE_ACTIVATION).length, 2, 'ligne d’activation présente une seule fois');
  writeFileSync(fichier, src.replace(LIGNE_ACTIVATION, 'export const GRILLE_2026_12_H_ACTIVE = true as boolean;'));
  const imp = (c: string) => import(pathToFileURL(join(dossier, c)).href);
  const r = {
    cat: await imp('billing/catalogue.ts') as typeof import('./catalogue.ts'),
    m07: await imp('billing/grille-m07.ts') as typeof import('./grille-m07.ts'),
    film: await imp('billing/grille-film.ts') as typeof import('./grille-film.ts'),
    sql: await imp('billing/catalogue-sql.ts') as typeof import('./catalogue-sql.ts'),
    cfg: await imp('mission-carte/configurateur.ts') as typeof import('../mission-carte/configurateur.ts'),
  };
  return { ...r, nettoyer: () => rmSync(dossier, { recursive: true, force: true }) };
}

// ── 1. Grille active : STRICTEMENT identique ─────────────────────────────────

// DÉCISION ALBÉ 11/12 : film 149 € (PARCOURS-INTEGRATION-7) — la grille active est la grille de PRODUCTION 2026-12-c (main).
test('grille active STRICTEMENT identique : 2026-12-h inactive, grille de production 2026-12-c (a52c885a), même SQL que sa migration', () => {
  assert.equal(GRILLE_2026_12_H_ACTIVE, false);
  assert.equal(GRILLE_2026_12_D_ACTIVE, false);
  assert.equal(VERSION_GRILLE, '2026-12-c');
  assert.equal(empreinteCatalogue(), 'a52c885a');
  assert.deepStrictEqual(MODULES_MISSION, MODULES_MISSION_2026_12_C, 'copie figée = valeurs du code');
  assert.deepStrictEqual(PACKS_MISSION, PACKS_MISSION_2026_12_C, 'copie figée = valeurs du code');
  assert.notEqual(MODULES_MISSION[0], MODULES_MISSION_2026_12_C[0], 'jamais le même objet : l’administration modifie la grille active en place');
  assert.equal(empreinteCatalogue(PROD_C), 'a52c885a');
  assert.equal(catalogueEnSql(), blocDe(lire(MIGRATION_C)), 'bloc de la migration 2026-12-c appliquée');
  assert.equal(grilleUniqueActive(), undefined, 'aucun nouveau devis dans 2026-12-h');
  assert.deepEqual(MODULES_MISSION.filter((m) => m.statutOffre === 'disponible').map((m) => m.code), ['M01', 'M03', 'M04', 'M05', 'M06', 'M13', 'M17', 'M18']);
  assert.ok(!(GRILLE_2026_12_D_ACTIVE && GRILLE_2026_12_H_ACTIVE), 'jamais les deux');
});

// ── 2. Devis existants : identiques ──────────────────────────────────────────

test('devis existants IDENTIQUES : 26 devis de la grille active (0bc140c9 / 346d7a87, = main) et devis 2026-12-c-m07 / 2026-12-f', async () => {
  const sels: ChoixModule[][] = [
    ...CODES_MODULES.map((c) => [{ code: c }]),
    ['M01', 'M03', 'M04'].map((code) => ({ code })),
    ['M01', 'M03', 'M04', 'M05', 'M06', 'M13'].map((code) => ({ code })),
    ['M01', 'M03', 'M04', 'M05', 'M06', 'M13', 'M17', 'M18'].map((code) => ({ code })),
    [{ code: 'M14', quantite: 5 }],
    [{ code: 'M14', quantite: 7 }, { code: 'M15' }],
  ];
  const tout = { modules: MODULES_MISSION.map((m) => ({ ...m, statutOffre: 'disponible' as const })), packs: PACKS_MISSION.map((p) => ({ ...p, statutOffre: 'disponible' as const })) };
  const T26 = Date.UTC(2026, 11, 10, 12); // horloge de la batterie d'OFFRE-GRILLE-1
  // DÉCISION ALBÉ 11/12 : film 149 € — batterie mesurée sur main (b82db0de, production) : 0bc140c9 / 346d7a87 (avant, sur
  // 2026-12-b : 1e17fc2f / 056b8fd4).
  assert.equal(fnv1a(jsonCanonique(sels.map((s) => calculerDevisMission(s, { maintenant: T26 })))), '0bc140c9');
  assert.equal(fnv1a(jsonCanonique(sels.map((s) => calculerDevisMission(s, { maintenant: T26, catalogue: tout })))), '346d7a87');
  const { devisDeSelection } = await import('../mission-carte/configurateur.ts');
  const dc = SEL_C.map((s) => devisDeSelection(s, { maintenant: T, grille: grilleM07() }));
  const df = SEL_F.map((s) => devisDeSelection(s, { maintenant: T, grille: grilleFilm() }));
  assert.deepEqual(dc.map((d) => d.total_jetons), FIGE.c.totaux);
  assert.deepEqual(df.map((d) => d.total_jetons), FIGE.f.totaux);
  assert.equal(fnv1a(jsonCanonique(dc)), FIGE.c.devis);
  assert.equal(fnv1a(jsonCanonique(df)), FIGE.f.devis);
});

// ── 3. 2026-12-c et 2026-12-f figées ─────────────────────────────────────────

test('2026-12-c et 2026-12-f FIGÉES : construites sur 2026-12-b écrite en dur, empreintes 08e6c3cc / 0dbc9c63', () => {
  assert.equal(empreinteGrilleM07(), FIGE.c.empreinte);
  assert.equal(empreinteGrilleFilm(), FIGE.f.empreinte);
  assert.equal(grilleM07().packs, PACKS_MISSION_2026_12_B);
  assert.equal(grilleFilm().packs, PACKS_MISSION_2026_12_B);
  assert.equal(grilleM07().modules.find((m) => m.code === 'M07')!.libelle, LIBELLE_M07_MOTEUR, 'devis déjà émis : libellé d’origine gardé');
  // Aucune grille candidate « de relecture » ne lit plus la grille active (grille-images.ts compris, s'il est fusionné :
  // ce test rougit tant qu'elle n'est pas figée — raccord IMAGES-MISSION-1, une ligne).
  const relecture = readdirSync(ici).filter((f) => /^grille-(m07|film|images)\.ts$/.test(f));
  assert.ok(relecture.includes('grille-m07.ts') && relecture.includes('grille-film.ts'));
  for (const f of relecture) {
    const src = sansCR(readFileSync(join(ici, f), 'utf8')).replace(/^\s*\/\/.*$/gm, '');
    assert.ok(!/\bMODULES_MISSION\b|\bPACKS_MISSION\b/.test(src), `${f} : plus aucune lecture de la grille active`);
  }
});

// ── 4. Contenu de 2026-12-h ──────────────────────────────────────────────────

test('2026-12-h = 2026-12-d option A + Commercialisation sans M18 + M07, M14 et M15 « disponible » ; aucun prix de module ne change', () => {
  const g = grilleH();
  const b = PROD_C; // DÉCISION ALBÉ 11/12 : film 149 € — base : la grille de production 2026-12-c (et non plus 2026-12-b)
  assert.equal(g.version, VERSION_GRILLE_H);
  assert.equal(g.version, '2026-12-h');
  assert.match(g.version, /^[0-9]{4}-[0-9]{2}-[a-z]$/);
  assert.deepEqual(OPTIONS_GRILLE_H, { ouvrirM14: true }, 'D-IM-3');
  const changes = g.modules.filter((m, i) => JSON.stringify(m) !== JSON.stringify(b.modules[i])).map((m) => m.code);
  // DÉCISION ALBÉ 11/12 (D-GU-3 étendu, « partout ») : la mention « à valider par un professionnel » passe à true sur
  // tous les modules qui ne la portaient pas dans 2026-12-b ; M07, M14, M15 changent aussi de statut.
  assert.deepEqual(MENTION_PROFESSIONNEL_AJOUTEE_H, ['M01', 'M02', 'M04', 'M05', 'M07', 'M13', 'M13b', 'M14', 'M15', 'M16', 'M18']);
  assert.deepEqual(changes, ['M01', 'M02', 'M04', 'M05', 'M07', 'M13', 'M13b', 'M14', 'M15', 'M16', 'M18']);
  assert.deepEqual(b.modules.filter((m) => !m.mentionProfessionnel).map((m) => m.code), [...MENTION_PROFESSIONNEL_AJOUTEE_H], 'exactement les modules sans mention dans 2026-12-c');
  for (const [i, m] of g.modules.entries()) {
    const a = b.modules[i];
    assert.equal(m.mentionProfessionnel, true, `${m.code} : D-GU-3 partout`);
    if (m.code === 'M15') {
      // DÉCISION ALBÉ 11/12 (18 h 30) : film à 149 € HT = 1 490 jetons, prix de la production (2026-12-c) : inchangé.
      assert.equal(a.prixHT, 149);
      assert.equal(m.prixHT, 149);
      assert.equal(PRIX_M15_H, 149);
      assert.deepEqual({ ...m, statutOffre: a.statutOffre, mentionProfessionnel: a.mentionProfessionnel }, a, 'M15 : seuls le statut et la mention changent');
      assert.equal(m.statutOffre, 'disponible');
    } else if (m.code === 'M07' || m.code === 'M14') {
      assert.deepEqual({ ...m, statutOffre: a.statutOffre, mentionProfessionnel: a.mentionProfessionnel }, a, `${m.code} : seuls le statut et la mention changent (libellé de M07 identique à 2026-12-b)`);
      assert.equal(m.statutOffre, 'disponible');
    } else if (MENTION_PROFESSIONNEL_AJOUTEE_H.includes(m.code)) {
      assert.deepStrictEqual({ ...m, mentionProfessionnel: a.mentionProfessionnel }, a, `${m.code} : seule la mention change`);
    } else assert.deepStrictEqual(m, a, `${m.code} : identique`);
  }
  // Packs = 2026-12-d option A, sauf Commercialisation : M18 (0 €) retiré (D-OG-6) ; GRILLE-FILM-149 : seuls les PRIX des
  // packs qui contiennent M15 changent (Commercialisation, P2, P3), compositions et statuts identiques.
  assert.deepEqual(PRIX_PACKS_FILM_149_H, { commercialisation: 2129, dossier_complet: 1249, dossier_complet_lancement: 2399 });
  assert.deepEqual(g.packs.filter((p) => p.modules.some((l) => l.code === 'M15')).map((p) => p.code).sort(), Object.keys(PRIX_PACKS_FILM_149_H).sort(), 'tous les packs avec M15, et eux seuls');
  const d = grilleD(b, 'A').packs.map((p) => (p.code in PRIX_PACKS_FILM_149_H ? { ...p, prixHT: PRIX_PACKS_FILM_149_H[p.code] } : p));
  for (const [i, p] of g.packs.entries()) {
    if (p.code !== 'commercialisation') { assert.deepStrictEqual(p, d[i], `${p.code} : = 2026-12-d A (prix film 149 €)`); continue; }
    assert.deepStrictEqual(p, { ...d[i], modules: d[i].modules.filter((l) => l.code !== 'M18') }, 'Commercialisation : seul M18 retiré (et prix film 149 €)');
    assert.deepEqual(p.modules.map((l) => `${l.code}x${l.quantite}`), ['M07x1', 'M14x5', 'M15x1', 'M16x1']);
  }
  assert.equal(g.packs.length, d.length);
  // D-OG-4 : P1, P2, P3 restent « bientot » jusqu'à Stripe (paiement direct obligatoire au-delà de 500 €).
  for (const c of ['dossier_etude', 'dossier_complet', 'dossier_complet_lancement']) assert.equal(g.packs.find((p) => p.code === c)!.statutOffre, 'bientot', c);
  assert.deepEqual(g.packs.map((p) => [p.code, p.prixHT, jetonsDepuisEur(p.prixHT), p.statutOffre]), [
    ['express', 29, 290, 'disponible'], ['faisabilite', 119, 1190, 'disponible'], ['dossier_banque', 359, 3590, 'bientot'],
    ['commercialisation', 2129, 21290, 'bientot'], ['dossier_etude', 790, 7900, 'bientot'], ['dossier_complet', 1249, 12490, 'bientot'],
    ['dossier_complet_lancement', 2399, 23990, 'bientot'], ['dossier_projet', 390, 3900, 'bientot'],
  ]);
  // DÉCISION ALBÉ 11/12 : film 149 € — mêmes prix que la production pour TOUTES les lignes hors packs de mission (M15,
  // actes du film, abonnements et paramètres compris) ; mêmes lignes, plus les 4 nouveaux packs.
  const lb = lignesCatalogue(b), lg = lignesCatalogue(g);
  const cle = (l: { genre: string; code: string }) => `${l.genre}:${l.code}`;
  const parCle = new Map(lb.map((l) => [cle(l), l]));
  assert.deepEqual(lg.filter((l) => !parCle.has(cle(l))).map(cle), ['pack_mission:dossier_etude', 'pack_mission:dossier_complet', 'pack_mission:dossier_complet_lancement', 'pack_mission:dossier_projet']);
  assert.equal(lg.length, lb.length + 4);
  for (const l of lg) if (l.genre !== 'pack_mission') {
    assert.equal(l.prix_ht_eur, parCle.get(cle(l))!.prix_ht_eur, l.code);
    assert.equal(l.prix_jetons, parCle.get(cle(l))!.prix_jetons, l.code);
    if (l.genre !== 'module_mission') assert.deepStrictEqual(l, parCle.get(cle(l)), `${l.code} : ligne identique à la production`);
  }
  for (const [c, e] of [['film_60s', 149], ['film_sup', 99], ['pack_lancement', 2049]] as const) {
    assert.equal(lg.find((l) => l.genre === 'acte_euros' && l.code === c)!.prix_ht_eur, e, `${c} : prix de production`);
  }
  assert.equal(empreinteCatalogue(g), EMPREINTE_H);
  // PARCOURS-INTEGRATION-7 : construireGrilleH ne rend que version, modules et packs (grilleH() y ajoute les actes,
  // abonnements et paramètres de la production).
  assert.deepStrictEqual(construireGrilleH(g.modules, g.packs), partieMission(g), 'idempotente');
});

test('libellé de M07 dans 2026-12-h : « Maquette 3D et volumétrie » (D-MF-1), prix 49 € = 490 jetons', () => {
  const m07 = grilleH().modules.find((m) => m.code === 'M07')!;
  assert.equal(LIBELLE_M07_H, 'Maquette 3D et volumétrie');
  assert.equal(m07.libelle, 'Maquette 3D et volumétrie');
  assert.notEqual(m07.libelle, LIBELLE_M07_MOTEUR);
  assert.equal(m07.prixHT, 49);
  assert.equal(lignesCatalogue(grilleH()).find((l) => l.code === 'M07')!.prix_jetons, 490);
  assert.equal(m07.mentionProfessionnel, true, 'DÉCISION ALBÉ 11/12 (D-GU-3) : mention « à valider par un professionnel » gardée partout, M07 compris');
  assert.ok(lire(MIGRATION_H).includes(`('2026-12-h', 'module_mission', 'M07', 'Maquette 3D et volumétrie', 49, 490, null, 'disponible'`));
});

test('M14 ouvert dans 2026-12-h (D-IM-3, option ALLUMÉE) : seul le statut change, mêmes prix que la grille « images »', () => {
  const avec = grilleH();
  const sans = grilleH({ ouvrirM14: false });
  const changes = avec.modules.filter((m, i) => JSON.stringify(m) !== JSON.stringify(sans.modules[i])).map((m) => m.code);
  assert.deepEqual(changes, ['M14']);
  assert.equal(avec.modules.find((m) => m.code === 'M14')!.statutOffre, 'disponible');
  assert.equal(sans.modules.find((m) => m.code === 'M14')!.statutOffre, 'bientot');
  assert.deepStrictEqual(avec.packs, sans.packs, 'packs inchangés');
  const m14 = avec.modules.find((m) => m.code === 'M14')!;
  assert.deepEqual([m14.prixHT, m14.unite, m14.paliers], [149, 'vue', [{ quantite: 5, prixHT: 590 }]], 'prix de la grille « images » 2026-12-g');
  // DÉCISION ALBÉ 11/12 (D-GU-3 partout) : la mention de M14 passe aussi à true (option ouverte ou non).
  assert.equal(m14.mentionProfessionnel, true, 'D-GU-3');
  assert.deepEqual({ ...m14, statutOffre: 'bientot', mentionProfessionnel: false }, MODULES_MISSION_2026_12_C.find((m) => m.code === 'M14'));
  assert.equal(empreinteCatalogue(avec), EMPREINTE_H);
  assert.notEqual(empreinteCatalogue(sans), EMPREINTE_H, 'option figée à la publication (sinon : grille suivante)');
  assert.deepEqual(modulesGrilleH(modulesGrilleH(MODULES_MISSION_2026_12_C)), modulesGrilleH(MODULES_MISSION_2026_12_C));
});

test('version 2026-12-h déclarée par UN SEUL fichier de facturation (garde contre deux grilles sous un même nom)', () => {
  const porteurs = readdirSync(ici).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))
    .filter((f) => /['"]2026-12-h['"]/.test(sansCR(readFileSync(join(ici, f), 'utf8'))));
  assert.deepEqual(porteurs, ['grille-2026-12-h.ts']);
});

// ── 5. Packs ─────────────────────────────────────────────────────────────────

test('chaque pack de 2026-12-h est MOINS CHER que la somme de ses modules', () => {
  const g = grilleH();
  const sommes: Record<string, number> = {};
  for (const p of g.packs) {
    sommes[p.code] = sommeModulesPackHT(p, g.modules);
    assert.ok(p.prixHT < sommes[p.code], `${p.code} : ${p.prixHT} € ≥ ${sommes[p.code]} €`);
  }
  // DÉCISION ALBÉ 11/12 (film à 149 €) : commercialisation 3 619 → 2 278, P2 2 932 → 1 591, P3 4 422 → 3 081.
  assert.deepEqual(sommes, { express: 33, faisabilite: 150, dossier_banque: 456, commercialisation: 2278, dossier_etude: 1001, dossier_complet: 1591, dossier_complet_lancement: 3081, dossier_projet: 496 });
  // Remise des packs recalculés : P2 −21,5 %, P3 −22,1 % (même logique que P1 −21,1 %) ; Commercialisation −6,5 % (production).
  const remise = (c: string) => Math.round((1 - g.packs.find((p) => p.code === c)!.prixHT / sommeModulesPackHT(g.packs.find((p) => p.code === c)!, g.modules)) * 1000) / 10;
  assert.deepEqual([remise('dossier_complet'), remise('dossier_complet_lancement'), remise('commercialisation')], [21.5, 22.1, 6.5]);
  // Échelle cohérente : P2 < P1 + 4 vues + film ; P3 < P2 + M16 (sinon le pack du dessus ne serait jamais le meilleur choix).
  const prix = (c: string) => g.packs.find((p) => p.code === c)!.prixHT;
  const mod = (c: string) => g.modules.find((m) => m.code === c)!.prixHT;
  assert.ok(prix('dossier_etude') < prix('dossier_complet') && prix('dossier_complet') < prix('dossier_etude') + 4 * mod('M14') + mod('M15'));
  assert.ok(prix('dossier_complet') < prix('dossier_complet_lancement') && prix('dossier_complet_lancement') < prix('dossier_complet') + mod('M16'));
});

test('le BON pack est choisi : dans 2026-12-h telle quelle, et chaque pack quand tout est ouvert', () => {
  const g = grilleH();
  // Telle quelle : M07 se vend seul à 49 € (pas de pack Dossier projet : M08 / M09 / M12b fermés).
  const f = calculerDevisMission(['M01', 'M03', 'M04', 'M05', 'M06', 'M13', 'M17', 'M18'].map((code) => ({ code })), { maintenant: T, catalogue: g });
  assert.deepEqual(f.packs_appliques.map((p) => p.code), ['faisabilite']);
  assert.equal(f.total_jetons, 1190);
  assert.equal(f.version_grille, '2026-12-h');
  assert.equal(f.empreinte_catalogue, EMPREINTE_H);
  const e = calculerDevisMission(['M01', 'M03', 'M04'].map((code) => ({ code })), { maintenant: T, catalogue: g });
  assert.deepEqual(e.packs_appliques.map((p) => p.code), ['express']);
  const m07 = calculerDevisMission([{ code: 'M07' }], { maintenant: T, catalogue: g });
  assert.deepEqual(m07.indisponibles, []);
  assert.deepEqual(m07.lignes.map((l) => [l.code, l.prix_jetons]), [['M01', 90], ['M03', 190], ['M06', 490], ['M07', 490]]);
  const proj = calculerDevisMission(['M07', 'M08', 'M09', 'M12b'].map((code) => ({ code })), { maintenant: T, catalogue: g });
  assert.deepEqual(proj.packs_appliques, []);
  assert.deepEqual(proj.indisponibles.map((i) => i.code).sort(), ['M08', 'M09', 'M12b']);
  const m15 = calculerDevisMission([{ code: 'M15' }], { maintenant: T, catalogue: g });
  assert.deepEqual(m15.indisponibles, []);
  assert.equal(m15.total_jetons, 1490 + 490 + 490 + 190 + 90); // DÉCISION ALBÉ 11/12 : film 149 € = 1 490 jetons
  // D-IM-3 : M14 vendable dans la même mission que M15 (5 vues au palier 590 €).
  const im = calculerDevisMission([{ code: 'M14', quantite: 5 }, { code: 'M15' }], { maintenant: T, catalogue: g });
  assert.deepEqual([im.indisponibles, im.erreurs], [[], []]);
  assert.deepEqual(im.lignes.map((l) => [l.code, l.prix_jetons]), [['M01', 90], ['M03', 190], ['M06', 490], ['M07', 490], ['M14', 5900], ['M15', 1490]]);
  assert.equal(im.total_jetons, 8650); // DÉCISION ALBÉ 11/12 : 22 060 → 8 650 jetons (film 149 €)
  // Tout ouvert : chaque pack est choisi pour sa composition.
  const cat = toutDisponible(g);
  for (const p of g.packs) {
    // D-OG-6 : Commercialisation (sans M18) s'applique désormais, même si la brochure M18 (incluse) est commandée avec.
    const dossier = p.code.startsWith('dossier_complet') || p.code === 'dossier_etude';
    const inclus = dossier ? [{ code: 'M17' }, { code: 'M18' }] : p.code === 'commercialisation' ? [{ code: 'M18' }] : [];
    const sel: ChoixModule[] = [...p.modules.map((l) => ({ code: l.code, quantite: l.quantite })), ...inclus];
    const d = calculerDevisMission(sel, { maintenant: T, catalogue: cat });
    assert.deepEqual(d.erreurs, [], p.code);
    assert.deepEqual(d.packs_appliques.map((x) => x.code), [p.code], `${p.code} : pack choisi`);
    const horsPack = d.lignes.filter((l) => l.pack == null).reduce((s, l) => s + l.prix_jetons, 0);
    assert.equal(d.total_jetons, jetonsDepuisEur(p.prixHT) + horsPack, `${p.code} : total`);
  }
  // M07 seul, tout ouvert : 49 € (option A), jamais le pack Dossier projet.
  const seul = calculerDevisMission([{ code: 'M07' }], { maintenant: T, catalogue: cat, etats: { M01: { etat: 'deja_fait' }, M03: { etat: 'deja_fait' }, M06: { etat: 'deja_fait' } } });
  assert.equal(seul.lignes.find((l) => l.code === 'M07')!.prix_jetons, 490);
  assert.deepEqual(seul.packs_appliques, []);
});

// ── 6. Activation SIMULÉE de 2026-12-h ───────────────────────────────────────

test('activation SIMULÉE de 2026-12-h : grille active = 2026-12-h ; 2026-12-c / 2026-12-f mêmes prix et mêmes empreintes', async () => {
  const a = await copieActivee();
  try {
    assert.equal(a.cat.GRILLE_2026_12_H_ACTIVE, true);
    assert.equal(a.cat.VERSION_GRILLE, '2026-12-h');
    assert.equal(a.cat.empreinteCatalogue(), EMPREINTE_H);
    // PARCOURS-INTEGRATION-7 : grilleH() porte aussi ses actes, abonnements et paramètres (ceux de la production, figés) ;
    // la grille active, ceux du catalogue en mémoire (les mêmes) : mêmes lignes.
    assert.equal(jsonCanonique(a.cat.grilleActive()), jsonCanonique(partieMission(grilleH())), 'la grille active est exactement 2026-12-h');
    assert.equal(jsonCanonique(a.cat.lignesCatalogue()), jsonCanonique(lignesCatalogue(grilleH())), 'mêmes lignes de catalogue');
    assert.equal(a.cat.grilleUniqueActive()?.version, '2026-12-h');
    assert.equal(a.cat.MODULES_MISSION.find((m) => m.code === 'M07')!.libelle, 'Maquette 3D et volumétrie');
    assert.equal(a.sql.catalogueEnSql(), catalogueEnSql(grilleH()), 'bloc SQL actif = bloc de la migration');
    // 2026-12-c et 2026-12-f : contenu, prix et empreintes identiques.
    assert.equal(a.m07.empreinteGrilleM07(), FIGE.c.empreinte);
    assert.equal(a.film.empreinteGrilleFilm(), FIGE.f.empreinte);
    assert.equal(jsonCanonique(a.m07.grilleM07()), jsonCanonique(grilleM07()));
    assert.equal(jsonCanonique(a.film.grilleFilm()), jsonCanonique(grilleFilm()));
    assert.equal(jsonCanonique(a.cat.lignesCatalogue(a.m07.grilleM07())), jsonCanonique(lignesCatalogue(grilleM07())));
    assert.equal(jsonCanonique(a.cat.lignesCatalogue(a.film.grilleFilm())), jsonCanonique(lignesCatalogue(grilleFilm())));
    // Raccord IMAGES-MISSION-1 : la grille « images » 2026-12-g, construite FIGÉE (2026-12-c figée + M14, packs de
    // 2026-12-b), garde son empreinte b64a6d32 avant et après l'activation.
    // DÉCISION ALBÉ 11/12 : film 149 € — actes de 2026-12-b, sans abonnements ni paramètres (comme grille-images.ts).
    const images = (m07: typeof import('./grille-m07.ts'), packs: typeof PACKS_MISSION_2026_12_B) => ({
      version: '2026-12-g', packs, actes: ACTES_2026_12_B, abonnements: [], parametres: [],
      modules: m07.modulesGrilleM07().map((m) => (m.code === 'M14' ? { ...m, statutOffre: 'disponible' as const } : m)),
    });
    assert.equal(empreinteCatalogue(images(await import('./grille-m07.ts'), PACKS_MISSION_2026_12_B)), EMPREINTE_IMAGES_G);
    assert.equal(a.cat.empreinteCatalogue(images(a.m07, a.cat.PACKS_MISSION_2026_12_B)), EMPREINTE_IMAGES_G);
    assert.notEqual(a.cat.empreinteCatalogue(images(a.m07, a.cat.PACKS_MISSION)), EMPREINTE_IMAGES_G, 'NON figée (packs actifs) : elle dériverait');
  } finally { a.nettoyer(); }
});

test('activation SIMULÉE : les devis émis en 2026-12-c et 2026-12-f sont RELUS à l’identique ; un vieux bloc 2026-12-b est refusé', async () => {
  const a = await copieActivee();
  try {
    const relire = (version: string, empreinte: string, sels: string[][]) => {
      const g = a.cfg.grilleDuBloc({ versionGrille: version, empreinteCatalogue: empreinte });
      assert.equal(g.version, version, `${version} : grille du bloc relue`);
      assert.ok(a.cfg.grilleAJour({ versionGrille: version, empreinteCatalogue: empreinte }, g), `${version} : bloc à jour`);
      return sels.map((s) => a.cfg.devisDeSelection(s, { maintenant: T, grille: g }));
    };
    const dc = relire('2026-12-c-m07', FIGE.c.empreinte, SEL_C);
    const df = relire('2026-12-f', FIGE.f.empreinte, SEL_F);
    assert.deepEqual(dc.map((d) => d.total_jetons), FIGE.c.totaux);
    assert.deepEqual(df.map((d) => d.total_jetons), FIGE.f.totaux);
    assert.equal(fnv1a(jsonCanonique(dc)), FIGE.c.devis, 'devis 2026-12-c identiques (lignes, packs, empreinte)');
    assert.equal(fnv1a(jsonCanonique(df)), FIGE.f.devis, 'devis 2026-12-f identiques');
    // Nouveau bloc : grille unique.
    const g = a.cfg.grilleDuBloc({ versionGrille: '2026-12-h', empreinteCatalogue: EMPREINTE_H });
    assert.equal(g.version, '2026-12-h');
    assert.ok(a.cfg.grilleAJour({ versionGrille: '2026-12-h', empreinteCatalogue: EMPREINTE_H }));
    // Un bloc 2026-12-b d'avant l'activation n'est plus à jour (nouveau devis demandé, rien débité) — comme à chaque grille.
    assert.equal(a.cfg.grilleAJour({ versionGrille: '2026-12-b', empreinteCatalogue: '99a1fa79' }), false);
    // PARCOURS-INTEGRATION-7 : de même pour un bloc de la grille de production 2026-12-c.
    assert.equal(a.cfg.grilleAJour({ versionGrille: '2026-12-c', empreinteCatalogue: 'a52c885a' }), false);
    // Une empreinte c / f altérée ne désigne pas la grille figée.
    assert.equal(a.cfg.grilleDuBloc({ versionGrille: '2026-12-c-m07', empreinteCatalogue: 'fbfc0ae3' }).version, '2026-12-h');
  } finally { a.nettoyer(); }
});

// ── 7. Migration unique ──────────────────────────────────────────────────────

test('migration 2026-12-h (à décider, NON appliquée) : bloc généré à l’octet près, retour arrière, remplace 2026-12-d', () => {
  const sql = lire(MIGRATION_H);
  const debut = sql.indexOf(DEBUT_BLOC);
  const fin = sql.indexOf(FIN_BLOC);
  assert.ok(debut >= 0 && fin > debut);
  assert.equal(sql.slice(debut, fin + FIN_BLOC.length), catalogueEnSql(grilleH()));
  assert.ok(sql.includes(`values ('2026-12-h', '${EMPREINTE_H}', 0.1)`));
  assert.ok(sql.includes(`set active = true where version_grille = '2026-12-h'`));
  assert.ok(sql.includes('20261210120000_offre_grille_2026_12_d.sql'), 'cite la migration remplacée');
  assert.ok(!existsSync(racine + 'supabase/migrations/20261211160000_grille_unique_2026_12_h.sql'), 'hors supabase/migrations');
  assert.ok(!existsSync(racine + 'supabase/migrations_a_decider/20261211120000_grille_unique_2026_12_h.sql'), 'ancien nom retiré');
  // PARCOURS-INTEGRATION-7 : contrôles préalables — grille de production active (2026-12-c, a52c885a), numéro h libre.
  assert.ok(sql.includes(`if v_active is distinct from '2026-12-c' or v_empreinte is distinct from 'a52c885a' then`));
  assert.ok(sql.includes(`where version_grille = '2026-12-h' and empreinte is distinct from '${EMPREINTE_H}'`));
  assert.ok(sql.includes('20261211145000_tarifs_admin.sql'));
  assert.ok(existsSync(racine + MIGRATION_D), 'l’ancienne migration 2026-12-d n’est PAS supprimée');
  const r = lire(RETOUR_H);
  // DÉCISION ALBÉ 11/12 : film 149 € — le retour arrière réactive la grille de production 2026-12-c (et non plus 2026-12-b).
  assert.ok(r.includes(`set active = true where version_grille = '2026-12-c'`));
  assert.ok(r.includes(`delete from public.billing_catalogue_versions where version_grille = '2026-12-h'`));
  const sansCommentaires = (t: string) => t.replace(/^--.*$/gm, '');
  for (const t of [sql, r]) assert.ok(!/credit_accounts|credit_transactions/i.test(sansCommentaires(t)), 'aucun solde touché');
});
