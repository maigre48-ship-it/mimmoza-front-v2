// npm test   (ou : node --test src/lib/studio/film/film1.test.ts)
// FILM-1 (03/12/2026) — film promotionnel : générateur alterné, règles produit, photoréaliste ou rien, angles de caméra
// sur la maquette, fichier de séquence, rendu simulé, édition des plans, orchestration du chat.
// Projet réel : « Maison hexagonale avec tourelle et garage » (fixture VIS-34, Ascain AI0002, sans balcon ni baie).
// Registres de certification : SYNTHÉTIQUES (format mimmozia.photorealisme v1), construits dans ce fichier.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validerModele, pointDansPolygone, type ModeleBatiment } from '../modeleBatiment.ts';
import { validerScenario, type ScenarioFilm } from '../scenarioFilm.ts';
import { capacitesDepuisModele, capacitesDepuisBrief } from '../filmsChat.ts';
import { alternerScenario, genererScenarioAlterne, lieuDuSujet, verifierReglesFilm } from './reglesFilm.ts';
import { CATEGORIES_PAR_SUJET, LIBELLES_CATEGORIES, certificationsDepuisRegistre, filtrerPhotorealisme } from './photorealismeFilm.ts';
import { FOCALES, OEIL_M, ROTATION_MAX_DEG_S, VITESSE_MAX_M_S, calculerAngles, geometrieProjet } from './camerasMaquette.ts';
import { IMAGES_PAR_SECONDE, exporterSequence, poseVersMoteur, verifierSequence } from './sequenceUnreal.ts';
import { executeurSimule, lancerRenduFilm } from './renduFilmSimule.ts';
import { ajouterPlanFilm, deplacerPlanFilm, modifierPlanFilm, preparerFilm, retirerPlanFilm } from './filmDepuisChat.ts';

const FX = JSON.parse(readFileSync(new URL('../__fixtures__/vis34-ascain-ai0002.json', import.meta.url), 'utf8'));
const vm = validerModele(FX.dessin.modele);
if (!vm.ok) throw new Error('fixture illisible');
const HEX: ModeleBatiment = vm.modele;
const CAP = capacitesDepuisModele(HEX, { empreinte: 'mb1-essai' });

/** Registre synthétique : toutes les catégories, certifiées sauf `refusees`. */
function registre(refusees: readonly string[] = []): unknown {
  const ids = Object.keys(LIBELLES_CATEGORIES);
  return {
    format: 'mimmozia.photorealisme', version: 1, categories: ids.map((id) => ({ id, libelle: LIBELLES_CATEGORIES[id], essentielle: false })),
    elements: ids.map((id) => ({ id: `essai.${id}`, categorie: id, verdict: refusees.includes(id) ? 'a-valider' : 'oui', usages: ['film', 'visite360', 'image'] })),
  };
}
const certifs = (refusees: readonly string[] = []): Record<string, boolean> => { const r = certificationsDepuisRegistre(registre(refusees)); assert.ok(r.ok); return r.ok ? r.certifications : {}; };

const scen = (sujets: string[], duree = 8): ScenarioFilm => {
  const v = validerScenario({ v: 1, titre: 'Essai', intention: '', format: '16:9', ambiance: 'jour', style: 'commercial', musique: { ambiance: 'douce' }, voix_off: null,
    plans: sujets.map((s, i) => ({ id: `q${i + 1}`, prompt: s, sujet: s, mouvement: 'fixe', duree_s: duree })) });
  assert.ok(v.ok, JSON.stringify(v));
  return v.ok ? v.scenario : (null as never);
};

/* ───────── Générateur et règles ───────── */

test('générateur : 30, 60, 90 et 120 s alternés, commencent et finissent dehors, durée exacte, déterministe', () => {
  for (const d of [30, 60, 90, 120]) {
    const g = genererScenarioAlterne(CAP, { duree_s: d });
    assert.ok(g.ok);
    if (!g.ok) continue;
    const s = g.scenario;
    assert.equal(s.duree_s, d, `durée ${d}`);
    assert.deepEqual(verifierReglesFilm(s), [], `règles ${d}`);
    assert.equal(lieuDuSujet(s.plans[0].sujet), 'exterieur');
    assert.equal(s.plans[s.plans.length - 1].sujet, 'aerien');
    assert.ok(s.plans.some((p) => lieuDuSujet(p.sujet) === 'interieur'));
    assert.ok(s.plans.every((p) => CAP.sujets.includes(p.sujet)), 'aucun sujet impossible');
    assert.deepEqual(genererScenarioAlterne(CAP, { duree_s: d }), g, 'même entrée → même sortie');
  }
});

test('générateur : durée hors 30 s–2 min ramenée et dite ; 30 s sans approche de porte isolée entre deux pièces', () => {
  const court = genererScenarioAlterne(CAP, { duree_s: 20 });
  assert.ok(court.ok && court.scenario.duree_s === 30 && court.avertissements.some((a) => /20 s ramenée à 30 s/.test(a)));
  const long = genererScenarioAlterne(CAP, { duree_s: 200 });
  assert.ok(long.ok && long.scenario.duree_s === 120 && long.avertissements.some((a) => /ramenée à 120 s/.test(a)));
  if (court.ok) assert.ok(!court.scenario.plans.some((p) => p.sujet === 'entree'));
  const g60 = genererScenarioAlterne(CAP, { duree_s: 60 });
  assert.ok(g60.ok);
  if (g60.ok) assert.deepEqual(g60.scenario.plans.slice(0, 3).map((p) => p.sujet), ['exterieur_rue', 'entree', 'sejour']);
});

test('générateur : sans logement, film extérieur seul et dit', () => {
  const c = capacitesDepuisModele({ type: 'autre', nom: 'Hangar', volumes: [], ouvertures: [], elements: [] });
  const g = genererScenarioAlterne(c, { duree_s: 45 });
  assert.ok(g.ok);
  if (!g.ok) return;
  assert.ok(g.scenario.plans.every((p) => lieuDuSujet(p.sujet) === 'exterieur'));
  assert.ok(g.avertissements.some((a) => /film extérieur seul/.test(a)));
  assert.equal(g.scenario.duree_s, 45);
});

test('règles : début / fin intérieurs, deux intérieurs de suite, trois extérieurs de suite, pièce répétée, film trop court', () => {
  const r = verifierReglesFilm(scen(['sejour', 'cuisine', 'facade', 'exterieur_rue', 'aerien', 'sejour'], 4));
  const regles = r.map((d) => d.regle);
  for (const x of ['duree', 'debut', 'fin', 'interieurs_consecutifs', 'exterieurs_consecutifs', 'piece_repetee']) assert.ok(regles.includes(x as never), x);
  assert.deepEqual(verifierReglesFilm(scen(['facade', 'exterieur_rue', 'aerien', 'quartier'])), [], 'sans intérieur : pas de règle d’alternance');
});

test('alternance : ordre remis, stable, pièce en double et intérieurs en trop retirés, durée ≥ 30 s', () => {
  const a = alternerScenario(scen(['exterieur_rue', 'sejour', 'cuisine', 'chambre', 'facade', 'sejour', 'aerien'], 4));
  assert.deepEqual(verifierReglesFilm(a.scenario), []);
  assert.deepEqual(a.scenario.plans.map((p) => p.sujet), ['exterieur_rue', 'sejour', 'facade', 'cuisine', 'aerien']);
  assert.ok(a.changements.some((c) => /pièce déjà filmée/.test(c)));
  assert.ok(a.changements.some((c) => /pas assez de plans extérieurs/.test(c)));
  assert.ok(a.scenario.duree_s >= 30);
  assert.deepEqual(alternerScenario(a.scenario).changements, [], 'déjà en règle : rien à changer');
});

/* ───────── Photoréaliste ou rien ───────── */

test('registre : verdicts oui / partiel certifiés, a-valider / non refusés, usage film seulement, registre illisible refusé', () => {
  const r = certificationsDepuisRegistre({
    format: 'mimmozia.photorealisme', version: 1, categories: [{ id: 'voitures' }, { id: 'arbres' }, { id: 'personnes' }, { id: 'ciel' }],
    elements: [{ categorie: 'voitures', verdict: 'partiel', usages: ['film'] }, { categorie: 'arbres', verdict: 'oui', usages: ['image'] }, { categorie: 'personnes', verdict: 'non', usages: ['film'] }, { categorie: 'inconnue', verdict: 'oui', usages: ['film'] }],
  });
  assert.ok(r.ok);
  if (r.ok) assert.deepEqual(r.certifications, { voitures: true, arbres: false, personnes: false, ciel: false });
  assert.equal(certificationsDepuisRegistre({ format: 'autre' }).ok, false);
});

test('photoréalisme : décor non certifié omis et listé ; sujet ou élément indispensable non certifié → plan retiré', () => {
  const s = scen(['exterieur_rue', 'sejour', 'facade', 'cuisine', 'quartier', 'aerien']);
  const f = filtrerPhotorealisme(s, certifs(['voitures', 'personnes', 'voisinage', 'interieur-cuisine']));
  assert.ok(f.verifie);
  assert.deepEqual(f.retires.map((r) => r.sujet), ['cuisine', 'quartier']);
  assert.deepEqual(f.elements_omis.map((o) => o.categorie).sort(), ['personnes', 'voisinage', 'voitures']);
  const g = filtrerPhotorealisme(s, certifs(['ciel']));
  assert.deepEqual(g.retires.map((r) => r.sujet), ['exterieur_rue', 'facade', 'quartier', 'aerien'], 'ciel indispensable dehors');
  const n = filtrerPhotorealisme(s, null);
  assert.equal(n.verifie, false);
  assert.equal(n.plans.length, s.plans.length);
  for (const t of Object.values(CATEGORIES_PAR_SUJET)) for (const c of [...t.sujet, ...t.essentielles, ...t.decor]) assert.ok(c in LIBELLES_CATEGORIES, c);
});

/* ───────── Angles de caméra ───────── */

test('angles : extérieurs calculés sur la maquette (hors du bâtiment, œil à 1,60 m, focales et vitesses bornées), intérieurs laissés au rendu', () => {
  const g = genererScenarioAlterne(CAP, { duree_s: 60 });
  assert.ok(g.ok);
  if (!g.ok) return;
  const geo = geometrieProjet(HEX);
  assert.equal(geo.porte.supposee, false, 'porte du dessin');
  const { angles } = calculerAngles(HEX, g.scenario);
  for (const a of angles) {
    if (lieuDuSujet(a.sujet) === 'interieur' || a.sujet === 'jardin') { assert.equal(a.calcul, 'studio'); assert.equal(a.poses.length, 0); continue; }
    assert.equal(a.calcul, 'maquette', a.sujet);
    assert.equal(a.poses.length, 5);
    const b = FOCALES[a.famille];
    assert.ok(a.focale_mm >= b.min && a.focale_mm <= b.max);
    assert.ok(a.vitesse_m_s <= VITESSE_MAX_M_S[a.famille] + 0.01, `${a.sujet} ${a.vitesse_m_s}`);
    for (const p of a.poses) {
      if (p.position[2] < geo.hauteur) assert.ok(!geo.contours.some((c) => pointDansPolygone([p.position[0], p.position[1]], c)), `${a.sujet} dans le bâtiment`);
      if (a.famille === 'sol') assert.equal(p.position[2], ['orbite'].includes(a.mouvement) ? OEIL_M + 1.4 : OEIL_M);
    }
  }
  const rue = angles.find((a) => a.sujet === 'exterieur_rue')!;
  const d0 = Math.hypot(rue.poses[0].position[0] - geo.facade.milieu[0], rue.poses[0].position[1] - geo.facade.milieu[1]);
  assert.ok(d0 >= 12 && d0 <= 21, `rue à ${d0} m`);
  assert.deepEqual(calculerAngles(HEX, g.scenario), calculerAngles(HEX, g.scenario), 'déterministe');
});

test('angles : réglages bornés et dits ; 9:16 → focale courte ; mouvement trop rapide réduit', () => {
  const s = scen(['exterieur_rue', 'facade', 'aerien'], 10);
  const { angles } = calculerAngles(HEX, s, { reglages: { q1: { focale_mm: 200 }, q2: { hauteur_m: 500, recul_m: 5 } } });
  assert.equal(angles[0].focale_mm, 50);
  assert.ok(angles[0].notes.some((n) => /200 mm ramenée à 50 mm/.test(n)));
  assert.ok(angles[1].poses.every((p) => p.position[2] === 150));
  const v = calculerAngles(HEX, { ...s, format: '9:16' }).angles;
  assert.equal(v[2].focale_mm, FOCALES.drone.vertical);
  const rapide = validerScenario({ ...s, plans: [{ ...s.plans[0], mouvement: 'orbite', duree_s: 2 }, s.plans[1], s.plans[2]] });
  assert.ok(rapide.ok);
  if (rapide.ok) {
    const a = calculerAngles(HEX, rapide.scenario).angles[0];
    assert.ok(a.notes.some((n) => /mouvement réduit/.test(n)));
    assert.ok(a.vitesse_m_s <= VITESSE_MAX_M_S.sol + 0.01);
    assert.ok(ROTATION_MAX_DEG_S > 0);
  }
});

/* ───────── Séquence et rendu simulé ───────── */

test('séquence : conversion de repère (cm, lacet, tangage, roulis nul)', () => {
  const k = poseVersMoteur([0, -15, 1.6], [0, 0, 1.6]);
  assert.deepEqual(k.position_cm, [0, 1500, 160]);
  assert.equal(k.rotation_deg.yaw, -90);
  assert.equal(k.rotation_deg.pitch, 0);
  assert.equal(k.rotation_deg.roll, 0);
  assert.equal(poseVersMoteur([0, 0, 10], [10, 0, 0]).rotation_deg.pitch, -45);
});

test('séquence : images contiguës à 30 i/s, végétation immobile, clés dans leur plan, contrôle qui refuse le vent', () => {
  const g = genererScenarioAlterne(CAP, { duree_s: 45 });
  assert.ok(g.ok);
  if (!g.ok) return;
  const { angles } = calculerAngles(HEX, g.scenario);
  const q = exporterSequence({ scenario: g.scenario, angles });
  assert.deepEqual(verifierSequence(q), []);
  assert.equal(q.images_par_seconde, IMAGES_PAR_SECONDE);
  assert.equal(q.images_total, Math.round(45 * IMAGES_PAR_SECONDE));
  assert.equal(q.vegetation.vent, false);
  assert.ok(q.vegetation.consignes.length >= 1);
  assert.deepEqual(q.mentions, ['Images de synthèse non contractuelles']);
  assert.equal(q.plans[0].transition_entree, 'coupe');
  assert.equal(exporterSequence({ scenario: g.scenario, angles }).empreinte, q.empreinte);
  const vent = { ...q, vegetation: { vent: true, consignes: [] } } as unknown as typeof q;
  assert.ok(verifierSequence(vent).some((e) => /immobile/.test(e)));
  const trou = { ...q, plans: q.plans.map((p, i) => (i === 1 ? { ...p, image_debut: p.image_debut + 1 } : p)) };
  assert.ok(verifierSequence(trou).some((e) => /contiguës/.test(e)));
});

test('rendu simulé : aucun appel réseau, aucune vidéo, images à calculer exactes, séquence fautive refusée', () => {
  const g = genererScenarioAlterne(CAP, { duree_s: 30 });
  assert.ok(g.ok);
  if (!g.ok) return;
  const q = exporterSequence({ scenario: g.scenario, angles: calculerAngles(HEX, g.scenario).angles });
  const fetchAvant = globalThis.fetch;
  let appels = 0;
  globalThis.fetch = (async () => { appels++; throw new Error('réseau interdit'); }) as typeof fetch;
  try {
    const r = lancerRenduFilm(q);
    assert.ok(r.ok);
    if (r.ok) {
      assert.equal(r.resultat.statut, 'simule');
      assert.equal(r.resultat.simule, true);
      assert.equal(r.resultat.video_path, null);
      assert.equal(r.resultat.poster_path, null);
      assert.equal(r.resultat.images_a_calculer, 900);
    }
    assert.equal(lancerRenduFilm({ ...q, duree_s: 10 }).ok, false);
  } finally { globalThis.fetch = fetchAvant; }
  assert.equal(appels, 0);
  assert.equal(executeurSimule.nom, 'simulation');
});

/* ───────── Édition et orchestration ───────── */

test('édition : sujet impossible refusé avec sa raison ; durée bornée ; déplacement signalé par les règles ; ajout / retrait', () => {
  const g = genererScenarioAlterne(CAP, { duree_s: 60 });
  assert.ok(g.ok);
  if (!g.ok) return;
  const s = g.scenario;
  const balcon = modifierPlanFilm(s, s.plans[0].id, { sujet: 'balcon' }, CAP);
  assert.equal(balcon.ok, false);
  assert.ok(balcon.refus.some((r) => /balcon/i.test(r)));
  const duree = modifierPlanFilm(s, s.plans[0].id, { duree_s: 40, mouvement: 'grue' }, CAP);
  assert.ok(duree.ok);
  assert.equal(duree.scenario.plans[0].duree_s, 15);
  assert.equal(duree.scenario.plans[0].mouvement, 'grue');
  assert.ok(duree.refus.some((r) => /ramenée à 15 s/.test(r)));
  const iSejour = s.plans.findIndex((p) => p.sujet === 'sejour');
  const dep = deplacerPlanFilm(s, s.plans[iSejour].id, 1);
  assert.ok(dep.ok);
  assert.ok(dep.alertes.some((a) => a.regle === 'debut'));
  assert.equal(ajouterPlanFilm(s, 'balcon', CAP).ok, false);
  const aj = ajouterPlanFilm(s, 'quartier', CAP);
  assert.ok(aj.ok);
  assert.equal(aj.scenario.plans.length, s.plans.length + 1);
  const re = retirerPlanFilm(s, s.plans[1].id);
  assert.ok(re.ok);
  assert.equal(re.scenario.plans.length, s.plans.length - 1);
});

test('chat → film : bout en bout (maquette réelle, registre synthétique), message en français sans nom d’outil interne', () => {
  const r = preparerFilm({ modele: FX.dessin.modele, demande: { duree_s: 60 }, registre: registre(['voitures', 'personnes', 'voisinage']) });
  assert.ok(r.ok, JSON.stringify(r));
  if (!r.ok) return;
  assert.equal(r.scenario.duree_s, 60);
  assert.deepEqual(verifierReglesFilm(r.scenario), []);
  assert.deepEqual(verifierSequence(r.sequence), []);
  assert.equal(r.rendu.simule, true);
  assert.ok(r.photorealisme_verifie);
  assert.deepEqual(r.elements_omis.map((o) => o.categorie).sort(), ['personnes', 'voisinage', 'voitures']);
  assert.ok(/alternance/.test(r.message));
  assert.ok(/végétation reste immobile/.test(r.message));
  assert.ok(/Rendu simulé/.test(r.message));
  assert.ok(!/conforme|unreal|studio|preparerFilm|mimmoza\./i.test(r.message), r.message);
  assert.deepEqual(preparerFilm({ modele: FX.dessin.modele, demande: { duree_s: 60 }, registre: registre(['voitures', 'personnes', 'voisinage']) }), r, 'déterministe');
});

test('chat → film : scénario de l’utilisateur revalidé (plan impossible retiré, ordre remis en alternance) ; sans registre : vérification au rendu, dite', () => {
  const s = scen(['sejour', 'exterieur_rue', 'balcon', 'cuisine', 'facade', 'aerien'], 8);
  const r = preparerFilm({ modele: FX.dessin.modele, scenario: s });
  assert.ok(r.ok, JSON.stringify(r));
  if (!r.ok) return;
  assert.ok(r.plans_retires.some((p) => p.sujet === 'balcon'));
  assert.deepEqual(verifierReglesFilm(r.scenario), []);
  assert.equal(r.photorealisme_verifie, false);
  assert.ok(/vérifié au moment du rendu/.test(r.message));
  const tout = preparerFilm({ modele: FX.dessin.modele, demande: { duree_s: 60 }, registre: registre(['ciel']) });
  assert.equal(tout.ok, false, 'ciel non certifié : aucun plan extérieur possible');
  assert.equal(preparerFilm({ modele: 'n’importe quoi' }).ok, false);
  assert.ok(capacitesDepuisBrief({ nom: 'Résidence' }).sujets.includes('sejour'));
});
