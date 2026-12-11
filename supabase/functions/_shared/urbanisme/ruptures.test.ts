// supabase/functions/_shared/urbanisme/ruptures.test.ts — URBA-RUPTURES-1 : ruptures 4, 5 et 6 du banc PARCOURS-BANC-4,
// derrière l'interrupteur COPILOT_URBA_RUPTURES (ÉTEINT par défaut). Données RÉELLES uniquement :
//   · Paris 11e 75111000BL0012 : règles / voirie de la synthèse rejouée par PARCOURS-BANC-4, contour API Carto de la
//     collecte du 02/12/2026, bâtiments BD TOPO transcrits le 09/12/2026 (fixtures/urba-ruptures-1, provenance écrite) ;
//   · Marseille 4e 132048180E0219 et Castelnau-le-Lez 34057000CM0412 : collecte web du 09/12/2026 de PARCOURS-BANC-4
//     (fixtures/urba-ruptures-1/collecte-web), rejouée par rejeu.ts, et synthèses de référence du banc.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/urbanisme/ruptures.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { readdirSync, readFileSync } from 'node:fs';
import { calculerEnveloppe, type Geometrie } from './enveloppe.ts';
import { valeursPourCalcul, type ContrainteGraphique } from './graphiques.ts';
import { controlerGabarit } from './chiffres.ts';
import { construireSynthese, type SyntheseUrbanisme } from './synthese.ts';
import { entreeDepuisDossier, type DossierCollecte } from './rejeu.ts';
import { ficheRisques, informationPpri } from './risques.ts';
import { alertesPerimetreAttente, alerteTerrainBati, INTERRUPTEUR_URBA_RUPTURES, niveauxDepuisGraphiques, urbaRupturesActif } from './ruptures.ts';
import type { RegleExtraite } from './regles.ts';
import type { Voirie } from './voirie.ts';
import type { Gabarit } from './gabarit.ts';

const FX = new URL('./fixtures/urba-ruptures-1/', import.meta.url);
const json = <T = Record<string, unknown>>(n: string) => JSON.parse(readFileSync(new URL(n, FX), 'utf8')) as T;
const RE_INTERDIT = /\bconformes?\b|\bpurg[ée]e?s?\b|norme bancaire/i;

function dossier(idu: string): DossierCollecte {
  const rep = new URL(`collecte-web/${idu}/`, FX);
  const manifeste = JSON.parse(readFileSync(new URL('manifest.json', rep), 'utf8')) as Record<string, unknown>;
  const json: Record<string, unknown> = {};
  for (const f of readdirSync(rep)) if (f.endsWith('.json') && f !== 'manifest.json') json[f.replace(/\.json$/, '')] = JSON.parse(readFileSync(new URL(f, rep), 'utf8'));
  return { manifeste, json, pdf: {} };
}
/** Synthèse rejouée (entrée identique au banc) ; `allume` pose l'interrupteur. */
function synthese(idu: string, allume: boolean | undefined): SyntheseUrbanisme {
  const d = dossier(idu);
  const { entree } = entreeDepuisDossier(d, { dateConsultation: String(json<{ synthese: { date_consultation: string } }>(`synthese-banc4-${idu}.json`).synthese.date_consultation) });
  return construireSynthese(allume === undefined ? entree : { ...entree, urbaRuptures: allume });
}
const sansChiffres = (s: SyntheseUrbanisme) => { const { chiffres: _c, ...reste } = s; return JSON.parse(JSON.stringify(reste)); };

const PARIS = json<{ surface_m2: number; geometrie: Geometrie; regles: RegleExtraite[]; voirie: Voirie; gabarit: Gabarit | null; contraintes_graphiques: ContrainteGraphique[]; enveloppe_banc4: Record<string, unknown> }>('paris-BL0012-enveloppe.json');
const entreeParis = () => ({
  regles: PARIS.regles, surface_m2: PARIS.surface_m2, geometrie: PARIS.geometrie, voirie: PARIS.voirie, gabarit: PARIS.gabarit,
  graphiques: valeursPourCalcul(PARIS.contraintes_graphiques),
  hauteurAuPlan: PARIS.contraintes_graphiques.find((g) => g.nature === 'Hauteur reportée au plan' && g.statut === 'au_plan')?.libelle ?? null,
});

// ── Interrupteur ────────────────────────────────────────────────────────────

test('interrupteur COPILOT_URBA_RUPTURES : seule la valeur « actif » allume', () => {
  assert.equal(INTERRUPTEUR_URBA_RUPTURES, 'COPILOT_URBA_RUPTURES');
  assert.equal(urbaRupturesActif(() => undefined), false);
  assert.equal(urbaRupturesActif(() => 'oui'), false);
  assert.equal(urbaRupturesActif((k) => (k === 'COPILOT_URBA_RUPTURES' ? 'actif' : undefined)), true);
});

// ── R4 : Paris 11e BL0012 ───────────────────────────────────────────────────

test('R4 Paris BL0012, interrupteur ÉTEINT : enveloppe identique à celle du banc (emprise 0 m², 6 m retenus par prudence)', () => {
  const e = calculerEnveloppe(entreeParis());
  assert.deepEqual(JSON.parse(JSON.stringify(e)), PARIS.enveloppe_banc4);
  assert.equal(e.emprise_max_m2, 0);
  assert.deepEqual(JSON.parse(JSON.stringify(calculerEnveloppe({ ...entreeParis(), urbaRuptures: false }))), PARIS.enveloppe_banc4);
});

test('R4 Paris BL0012, interrupteur ALLUMÉ : retrait « non chiffré — à vérifier », emprise non ramenée à 0 sans le dire', () => {
  const e = calculerEnveloppe({ ...entreeParis(), urbaRuptures: true });
  assert.ok(e.emprise_max_m2 !== null && e.emprise_max_m2 > 150 && e.emprise_max_m2 <= 184, `emprise ${e.emprise_max_m2}`);
  assert.match(e.emprise_limitante ?? '', /retrait sur limites non chiffré — à vérifier/);
  assert.ok(e.manquants.some((m) => /retrait sur limites séparatives non chiffré — à vérifier.*0 ; 6 ; 3 m.*p\. 63, 64.*MAXIMUM/.test(m)), e.manquants.join(' | '));
  assert.ok(e.explications.some((x) => /retrait le plus fort cité \(6 m\).*serait de 0 m² \(rien de constructible\).*NON retenue/.test(x)), e.explications.join(' | '));
  assert.ok(!e.manquants.some((m) => /retenu par prudence, MINORE/.test(m)));
  assert.equal(e.hauteur_max_m, null, 'hauteur toujours non calculée (plan non lu) : rien n’est inventé');
  assert.equal(e.reculs.limites_m, null);
  // Hauteur au plan non lue : pas d'épannelage en niveaux (sinon « 0 niveau(x) » dans la bande, trompeur).
  assert.deepEqual(e.bandes, []);
  assert.ok(e.manquants.includes('bandes de constructibilité : hauteur non calculée (valeur au plan), épannelage non calculé'));
  assert.equal(e.surface_plancher_brute_m2, null);
  for (const t of [...e.explications, ...e.manquants, ...e.hypotheses]) assert.doesNotMatch(t, RE_INTERDIT);
});

test('R4 Paris BL0012 : terrain déjà bâti détecté par la BD TOPO (BATIMENT0000000240756107, 13,8 m, 7 étages, et une petite construction)', () => {
  const a = alerteTerrainBati({ batimentsWfs: json('bdtopo-batiments-75111000BL0012.json'), geometrie: PARIS.geometrie, dateConsultation: '2026-12-09T22:20:20.002Z' });
  assert.ok(a);
  assert.equal(a.code, 'terrain_deja_bati');
  assert.equal(a.nature, 'information');
  assert.match(a.message, /^Terrain déjà bâti : 2 bâtiment\(s\) de la BD TOPO sur la parcelle .*Démolition, surélévation ou réhabilitation à étudier/);
  assert.equal(a.details.length, 2);
  assert.match(a.details[0], /^BATIMENT0000000240756107, emprise \d+ m², hauteur 13,8 m, 7 étage\(s\) publiés, usage « Résidentiel »/);
  assert.match(a.details[1], /^BATIMENT0000000240756110, emprise \d+ m², hauteur 10,3 m, nombre d’étages non publié/);
  // Les bâtiments voisins (moins de la moitié de leur emprise dans le contour) ne sont pas comptés.
  assert.ok(!a.details.some((d) => /BATIMENT0000000253249599|BATIMENT0000000240756108|BATIMENT0000000240756109/.test(d)));
  assert.match(a.source, /BD TOPO® \(IGN\).*09\/12\/2026.*Etalab/);
  // Emprise du bâtiment : de l'ordre de la parcelle de 184 m² (contrôle d'ordre de grandeur, pas une valeur attendue inventée).
  const m = /emprise cumulée ≈ (\d+) m²/.exec(a.message);
  assert.ok(m && Number(m[1]) > 100 && Number(m[1]) < 230, a.message);
});

test('R4 : BD TOPO non lue → « bâti non vérifié », jamais « terrain nu » ; réponse lue sans bâtiment sur la parcelle → aucune alerte', () => {
  const nonLu = alerteTerrainBati({ batimentsWfs: undefined, geometrie: PARIS.geometrie, dateConsultation: '2026-12-09T00:00:00Z' });
  assert.equal(nonLu?.code, 'bati_non_verifie');
  assert.match(nonLu!.message, /non vérifié \(BD TOPO non lue\)/);
  const vide = alerteTerrainBati({ batimentsWfs: { type: 'FeatureCollection', features: [] }, geometrie: PARIS.geometrie, dateConsultation: '2026-12-09T00:00:00Z' });
  assert.equal(vide, null);
  assert.equal(alerteTerrainBati({ batimentsWfs: { features: [] }, geometrie: null, dateConsultation: '2026-12-09T00:00:00Z' })?.code, 'bati_non_verifie');
});

// ── R5 : Castelnau-le-Lez CM0412 ────────────────────────────────────────────

test('R5 Castelnau CM0412, interrupteur ÉTEINT : synthèse rejouée identique à celle du banc ; aucun niveau chiffré, gabarit « non contrôlé » en bloc', () => {
  const s = synthese('34057000CM0412', undefined);
  assert.deepEqual(sansChiffres(s), json<{ synthese: unknown }>('synthese-banc4-34057000CM0412.json').synthese);
  assert.deepEqual(s, synthese('34057000CM0412', false));
  assert.equal(s.alertes, undefined);
  assert.equal(s.chiffres!.niveaux_max, null);
  const c = controlerGabarit(s.chiffres!, { niveaux: 4 });
  assert.equal(c.depassements, 0);
  assert.equal(c.alertes.length, 1);
  assert.equal(c.alertes[0].champ, 'reglement');
});

test('R5 Castelnau CM0412, interrupteur ALLUMÉ : « R+2+A » → 3 niveaux (+ attique) contrôlés, aucune hauteur en mètres ; PAPAG signalé', () => {
  const s = synthese('34057000CM0412', true);
  const nv = s.chiffres!.niveaux_max!;
  assert.equal(nv.valeur, 3);
  assert.equal(nv.origine, 'prescription_graphique');
  assert.equal(nv.notation, 'R+2+A');
  assert.equal(nv.attique, true);
  assert.match(nv.source.extrait, /txt = « R\+2\+A »/);
  assert.ok(nv.reserves.some((r) => /aucune hauteur en mètres n'en est déduite/.test(r)));
  assert.equal(s.chiffres!.hauteur_max_m, null);
  assert.ok(!s.chiffres!.non_chiffres.some((n) => n.champ === 'niveaux_max'));
  // Contrôle : R+3 sans attique dépasse ; R+2 ou R+2 + attique non ; hauteur jamais comparée (non chiffrée).
  const r3 = controlerGabarit(s.chiffres!, { niveaux: 4, attique: false });
  assert.equal(r3.depassements, 1);
  assert.match(r3.alertes.find((a) => a.champ === 'niveaux_max')!.message, /4 niveaux \(R\+3\) > R\+2\+A .*dépassement à vérifier/);
  assert.equal(controlerGabarit(s.chiffres!, { niveaux: 4, attique: true }).depassements, 0);
  assert.equal(controlerGabarit(s.chiffres!, { niveaux: 3 }).depassements, 0);
  assert.ok(r3.alertes.some((a) => a.champ === 'hauteur_max_m' && a.nature === 'non_controle'));
  // PAPAG (CNIG 05-07) : alerte de la synthèse, point non résolu et alerte « information » du contrôle.
  const papag = s.alertes!.find((a) => a.code === 'perimetre_attente')!;
  assert.match(papag.message, /constructibilité gelée, à vérifier en mairie/);
  assert.match(papag.message, /L151-41 5°/);
  assert.match(papag.message, /« 20 m² » \(seuil probable, à confirmer au règlement\)/);
  assert.match(papag.source, /CNIG PLU v2024-01 .*\), prescription 05-07, p\. 30/);
  assert.ok(s.non_resolues.some((n) => n.sujet === "Périmètre d'attente de projet (PAPAG)"));
  assert.ok(r3.alertes.some((a) => a.champ === 'contexte' && a.nature === 'information' && /Périmètre d'attente/.test(a.message)));
  // Bâti : BD TOPO non collectée par le banc → « non vérifié », pas d'affirmation.
  assert.equal(s.alertes!.find((a) => a.code === 'bati_non_verifie')?.nature, 'a_verifier');
  for (const t of [...s.alertes!.map((a) => a.message), ...r3.alertes.map((a) => a.message), r3.message]) assert.doesNotMatch(t, RE_INTERDIT);
});

test('R5 : niveaux graphiques DIFFÉRENTS sur la parcelle → non chiffré, avec la raison (rien n’est choisi)', () => {
  const s = synthese('34057000CM0412', true);
  const g = s.contraintes_graphiques.find((x) => x.valeur?.cle === 'niveaux_max')!;
  const autre: ContrainteGraphique = { ...g, texte: 'R+4', valeur: { ...g.valeur!, valeur: 5, extrait: 'R+4' } }; // variante de TEST (valeur modifiée)
  const base = { ...s.chiffres!, niveaux_max: null, non_chiffres: s.chiffres!.non_chiffres };
  const c = niveauxDepuisGraphiques(base, [g, autre], null);
  assert.equal(c.niveaux_max, null);
  assert.match(c.non_chiffres.find((n) => n.champ === 'niveaux_max')!.raison, /plusieurs nombres de niveaux reportés au plan/);
  assert.deepEqual(alertesPerimetreAttente([g]), []);
});

// ── R6 : Marseille 4e 0E0219 ────────────────────────────────────────────────

test('R6 Marseille 0E0219, interrupteur ÉTEINT : synthèse identique à celle du banc (PM1 rangée en « PPRN hors inondation »)', () => {
  const s = synthese('132048180E0219', undefined);
  assert.deepEqual(sansChiffres(s), json<{ synthese: unknown }>('synthese-banc4-132048180E0219.json').synthese);
  assert.equal(s.risques.find((l) => l.sujet === 'pprn')!.statut, 'constate');
  assert.notEqual(s.risques.find((l) => l.sujet === 'ppri')!.statut, 'constate');
});

test('R6 Marseille 0E0219, interrupteur ALLUMÉ : PM1 rattachée au PPRI par l’information GPU typeinf 21 « PPR Inondation » (libellé cité)', () => {
  const s = synthese('132048180E0219', true);
  const ppri = s.risques.find((l) => l.sujet === 'ppri')!;
  const pprn = s.risques.find((l) => l.sujet === 'pprn')!;
  assert.equal(ppri.statut, 'constate');
  assert.match(ppri.detail, /Rattachée au PPRI par recoupement : .*« Enveloppe d'application du PPR Inondation approuvé ou en cours \(PPRI\) » \(typeinf 21, .*CNIG PLU v2024-01, p\. 37/);
  assert.equal((ppri.detail.match(/Rattachée au PPRI/g) ?? []).length, 1);
  // Deux assiettes PM1 sans aléa écrit : l'une peut relever d'un autre aléa → PPRN « à vérifier », pas « constaté ».
  assert.equal(pprn.statut, 'a_verifier');
  assert.match(pprn.detail, /2 assiettes PM1 sans aléa écrit .*PM1-130010135-162-1.*PM1-130010135-85-1.*arrêtés à vérifier/);
  for (const l of s.risques) assert.doesNotMatch(l.detail, RE_INTERDIT);
});

test('R6 : le code typeinf 21 SEUL ne suffit pas (le standard CNIG le définit comme « projet de PPR », sans aléa) ; PM1 nommée « mouvement » non rattachée', () => {
  assert.equal(informationPpri([{ typeinf: '21', libelle: 'Projet de plan de prévention des risques' }]), null);
  assert.equal(informationPpri([{ typeinf: '04', libelle: 'PPR Inondation' }]), null);
  assert.ok(informationPpri([{ typeinf: '21', libelle: "Enveloppe d'application du PPR Inondation approuvé ou en cours (PPRI)" }]));
  const d = dossier('132048180E0219');
  const { entree } = entreeDepuisDossier(d, {});
  const sups = (entree.servitudes!.data as { servitudes: Array<Record<string, unknown>> }).servitudes;
  const renomme = { ...entree.servitudes!, data: { servitudes: sups.map((x) => (x.categorie === 'PM1' ? { ...x, nom: 'PPR mouvements de terrain (variante de TEST)' } : x)) } };
  const infos = [{ typeinf: '21', libelle: "Enveloppe d'application du PPR Inondation approuvé ou en cours (PPRI)" }];
  const l = ficheRisques({ servitudes: renomme, dateConsultation: '2026-12-09', informationsGpu: infos, recouperPm1: true });
  assert.equal(l.find((x) => x.sujet === 'pprn')!.statut, 'constate');
  assert.doesNotMatch(l.find((x) => x.sujet === 'ppri')!.detail, /Rattachée au PPRI/);
});

// ── Raccordement : compléments interrogés par plu-reglement-v1 ─────────────

test('complements.ts : bâtiments BD TOPO demandés SEULEMENT avec `batiments: true` (interrupteur) ; sinon mêmes requêtes et même sortie qu’avant', async () => {
  const { collecterComplements } = await import('./complements.ts');
  const bd = json('bdtopo-batiments-75111000BL0012.json');
  const appels: string[] = [];
  const f = async (url: string) => { appels.push(url); return new Response(JSON.stringify(/BDTOPO_V3%3Abatiment/.test(url) ? bd : {}), { status: 200 }); };
  const base = { fetch: f, partition: null, gpuId: null, lon: 2.379, lat: 48.859, geometrie: PARIS.geometrie };
  const eteint = await collecterComplements(base);
  assert.ok(!appels.some((u) => /BDTOPO_V3%3Abatiment|BDTOPO_V3:batiment/.test(u)));
  assert.ok(!('batiments_bdtopo' in eteint));
  appels.length = 0;
  const allume = await collecterComplements({ ...base, batiments: true });
  const u = appels.find((x) => /TYPENAMES=BDTOPO_V3%3Abatiment/.test(x));
  assert.ok(u, appels.join('\n'));
  assert.match(u!, /^https:\/\/data\.geopf\.fr\/wfs\/ows\?/);
  assert.deepEqual(allume.batiments_bdtopo, bd);
  assert.equal(alerteTerrainBati({ batimentsWfs: allume.batiments_bdtopo, geometrie: PARIS.geometrie, dateConsultation: '2026-12-09' })?.code, 'terrain_deja_bati');
});
