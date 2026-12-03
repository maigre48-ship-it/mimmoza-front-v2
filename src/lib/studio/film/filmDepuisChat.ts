// src/lib/studio/film/filmDepuisChat.ts
// =============================================================================
// FILM-1 (03/12/2026) — ORCHESTRATION « film promotionnel depuis le chat » (module PUR, site + Edge).
//
//   maquette (ModeleBatiment) ─► capacités ─► scénario (généré, alterné ; ou celui de l'utilisateur, revalidé)
//     ─► « photoréaliste ou rien » (registre de certification) ─► alternance + durée 30 s–2 min
//     ─► angles de caméra sur la maquette ─► fichier de séquence ─► rendu SIMULÉ ─► message du chat.
//
// L'IA orchestre (elle choisit d'appeler `preparerFilm` / `modifierPlanFilm` et relaie le message), le code calcule :
// tout est déterministe et testé (film1.test.ts). Branchement dans le chat : voir
// docs/mon-petit-promoteur/FILM-1-journal.md § « Branchement à faire ».
// =============================================================================
import { empreinteModele, validerModele } from '../modeleBatiment.ts';
import {
  DUREE_PLAN_MAX_S, DUREE_PLAN_MIN_S, LIBELLES_MOUVEMENT, LIBELLES_SUJET, MOUVEMENTS_PLAN, PLANS_MAX, PLANS_MIN, SUJETS_PLAN, empreinteScenario, validerScenario,
  type MouvementPlan, type PlanFilm, type ScenarioFilm, type SujetPlan,
} from '../scenarioFilm.ts';
import { MOUVEMENT_PAR_DEFAUT, capacitesDepuisModele, plansImpossibles, promptParDefaut, sujetPossible, viserDuree, type CapacitesFilm } from '../filmsChat.ts';
import { DUREE_FILM_PRODUIT_MAX_S, alternerScenario, genererScenarioAlterne, verifierReglesFilm, type DefautFilm, type DemandeFilm } from './reglesFilm.ts';
import { certificationsDepuisRegistre, filtrerPhotorealisme, type ElementOmisFilm, type PlanRetire } from './photorealismeFilm.ts';
import { calculerAngles, type AngleCamera, type ReglageAngle } from './camerasMaquette.ts';
import { exporterSequence, type SequenceFilm } from './sequenceUnreal.ts';
import { lancerRenduFilm, type ExecuteurRenduFilm, type ResultatRenduFilm } from './renduFilmSimule.ts';

const arrondi = (n: number): number => Math.round(n * 10) / 10;
const somme = (p: readonly PlanFilm[]): number => arrondi(p.reduce((a, x) => a + x.duree_s, 0));
const sec = (x: number): string => `${String(x).replace('.', ',')} s`;
const maj = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1);

export interface EntreeFilm {
  /** Bâtiment dessiné (ModeleBatiment, revalidé ici sans confiance). */
  modele: unknown;
  /** Demande du chat pour un film automatique (durée, lumière, format, titre). Ignorée si `scenario` est fourni. */
  demande?: DemandeFilm;
  /** Scénario modifié par l'utilisateur (revalidé : contrat, sujets possibles, règles produit). */
  scenario?: unknown;
  /** Registre de certification du Studio (`assets/photorealisme.json`) ; absent : vérification laissée au rendu. */
  registre?: unknown;
  /** Réglages de cadrage par identifiant de plan. */
  reglages?: Readonly<Record<string, ReglageAngle>>;
  /** Exécuteur du rendu : la simulation par défaut (aucun autre n'existe à ce jour). */
  executeur?: ExecuteurRenduFilm;
}

export type IssueFilm =
  | {
    ok: true; scenario: ScenarioFilm; capacites: CapacitesFilm; angles: AngleCamera[]; sequence: SequenceFilm; rendu: ResultatRenduFilm;
    elements_omis: ElementOmisFilm[]; plans_retires: PlanRetire[]; photorealisme_verifie: boolean; avertissements: string[]; message: string;
  }
  | { ok: false; erreurs: string[]; message: string };

const echec = (erreurs: string[]): IssueFilm => ({ ok: false, erreurs, message: `Le film ne peut pas être préparé : ${erreurs.join(' ; ')}.` });

export function preparerFilm(e: EntreeFilm): IssueFilm {
  const avertissements: string[] = [];
  const vm = validerModele(e.modele);
  if (!vm.ok) return echec([`maquette du bâtiment illisible (${vm.erreur})`]);
  const m = vm.modele;
  const c = capacitesDepuisModele(m, { empreinte: empreinteModele(m) });

  // 1. Scénario : celui de l'utilisateur (revalidé), sinon le scénario automatique alterné.
  let sc: ScenarioFilm;
  const retires: PlanRetire[] = [];
  if (e.scenario !== undefined && e.scenario !== null) {
    const v = validerScenario(e.scenario);
    if (!v.ok) return echec(v.erreurs);
    avertissements.push(...v.corrections);
    const imp = plansImpossibles(v.scenario, c);
    for (const p of imp) retires.push({ id: p.id, rang: p.rang, sujet: p.sujet, raison: `${LIBELLES_SUJET[p.sujet]} : ${p.raison} — plan retiré` });
    sc = { ...v.scenario, plans: v.scenario.plans.filter((p) => !imp.some((x) => x.id === p.id)) };
  } else {
    const g = genererScenarioAlterne(c, e.demande ?? {});
    if (!g.ok) return echec(g.erreurs);
    sc = g.scenario;
    avertissements.push(...g.avertissements);
  }
  const dureeVoulue = Math.min(DUREE_FILM_PRODUIT_MAX_S, somme(sc.plans) || sc.duree_s);

  // 2. Photoréaliste ou rien.
  let certifications: Record<string, boolean> | null = null;
  if (e.registre !== undefined && e.registre !== null) {
    const r = certificationsDepuisRegistre(e.registre, 'film');
    if (r.ok) certifications = r.certifications;
    else avertissements.push(`${r.erreur} : le photoréalisme sera vérifié au moment du rendu seulement`);
  } else avertissements.push('certification photoréaliste non fournie : elle sera vérifiée au moment du rendu');
  const photo = filtrerPhotorealisme(sc, certifications);
  retires.push(...photo.retires);
  if (photo.plans.length < PLANS_MIN) return echec([`il ne reste que ${photo.plans.length} plan(s) après retrait (${PLANS_MIN} au minimum)`, ...retires.map((r) => r.raison)]);

  // 3. Alternance + durée (la durée voulue est rendue aux plans restants, dans 30 s–2 min).
  const alt = alternerScenario({ ...sc, plans: photo.plans, duree_s: somme(photo.plans) });
  avertissements.push(...alt.changements);
  sc = alt.scenario;
  if (sc.duree_s < dureeVoulue - 0.05) {
    const plans = viserDuree(sc.plans, dureeVoulue);
    const v = validerScenario({ ...sc, plans, duree_s: somme(plans) });
    if (v.ok && verifierReglesFilm(v.scenario).length === 0) {
      avertissements.push(`durée redistribuée sur les plans restants : ${sec(sc.duree_s)} → ${sec(v.scenario.duree_s)}`);
      sc = v.scenario;
    }
  }
  const defauts = verifierReglesFilm(sc);
  if (defauts.length) return echec(defauts.map((d) => d.message));

  // 4. Angles, séquence, rendu simulé.
  const { angles, notes } = calculerAngles(m, sc, { reglages: e.reglages });
  avertissements.push(...notes);
  const sequence = exporterSequence({ scenario: sc, angles, scenarioEmpreinte: empreinteScenario(sc), photorealisme: { verifie: photo.verifie, elements_omis: photo.elements_omis, plans_retires: retires } });
  const rendu = lancerRenduFilm(sequence, e.executeur);
  if (!rendu.ok) return echec(rendu.erreurs);
  const issue = { scenario: sc, capacites: c, angles, sequence, rendu: rendu.resultat, elements_omis: photo.elements_omis, plans_retires: retires, photorealisme_verifie: photo.verifie, avertissements };
  return { ok: true, ...issue, message: messageFilm(issue) };
}

/** Message du chat (français, sans nom d'outil interne). */
export function messageFilm(f: { scenario: ScenarioFilm; angles: readonly AngleCamera[]; elements_omis: readonly ElementOmisFilm[]; plans_retires: readonly PlanRetire[]; photorealisme_verifie: boolean; rendu: ResultatRenduFilm }): string {
  const s = f.scenario;
  const interieur = s.plans.some((p) => ['sejour', 'cuisine', 'chambre', 'salle_de_bain', 'vue_depuis_baie'].includes(p.sujet));
  const l: string[] = [`Film proposé : « ${s.titre} » — ${sec(s.duree_s)}, ${s.plans.length} plans${interieur ? ', extérieur et intérieur en alternance' : ', extérieur seul'}.`];
  s.plans.forEach((p, i) => {
    const a = f.angles.find((x) => x.planId === p.id);
    const ou = a?.calcul === 'maquette' ? `cadrage calculé sur la maquette, focale ${a.focale_mm} mm` : 'cadrage placé à partir des pièces et abords du projet';
    l.push(`${i + 1}. ${maj(LIBELLES_SUJET[p.sujet])} — ${LIBELLES_MOUVEMENT[p.mouvement]}, ${sec(p.duree_s)} (${ou})${p.texte_ecran ? ` — « ${p.texte_ecran} »` : ''}`);
  });
  l.push('La végétation reste immobile pendant tout le film.');
  if (!f.photorealisme_verifie) l.push('Le photoréalisme de chaque élément sera vérifié au moment du rendu : ce qui ne l’est pas sera retiré et signalé.');
  if (f.elements_omis.length) l.push(`Omis faute de rendu photoréaliste : ${f.elements_omis.map((o) => o.libelle.toLowerCase()).join(', ')}.`);
  if (f.plans_retires.length) l.push(`Plans retirés : ${f.plans_retires.map((r) => r.raison).join(' ; ')}.`);
  l.push('Rendu simulé : aucune vidéo n’a été calculée pour l’instant.');
  l.push('Vous pouvez modifier chaque plan (sujet, mouvement, durée, cadrage) avant de lancer le film.');
  return l.join('\n');
}

/* ───────────────────────── Édition des plans par l'utilisateur ───────────────────────── */

export interface ChangementPlan { sujet?: SujetPlan; mouvement?: MouvementPlan; duree_s?: number; texte_ecran?: string | null; prompt?: string }
export interface IssueEdition { ok: boolean; scenario: ScenarioFilm; changements: string[]; refus: string[]; /** Règles produit non tenues après l'édition (l'ordre sera remis en alternance à la préparation). */ alertes: DefautFilm[] }

function finir(avant: ScenarioFilm, plans: PlanFilm[], changements: string[], refus: string[]): IssueEdition {
  if (!changements.length) return { ok: false, scenario: avant, changements, refus, alertes: verifierReglesFilm(avant) };
  const v = validerScenario({ ...avant, plans, duree_s: somme(plans) });
  if (!v.ok) return { ok: false, scenario: avant, changements: [], refus: [...refus, ...v.erreurs], alertes: verifierReglesFilm(avant) };
  return { ok: true, scenario: v.scenario, changements, refus, alertes: verifierReglesFilm(v.scenario) };
}

/** Modifie un plan (sujet, mouvement, durée, texte à l'écran, prompt). Un sujet impossible pour le projet est refusé avec sa raison. */
export function modifierPlanFilm(s: ScenarioFilm, planId: string, ch: ChangementPlan, c: CapacitesFilm): IssueEdition {
  const i = s.plans.findIndex((p) => p.id === planId);
  if (i < 0) return { ok: false, scenario: s, changements: [], refus: [`plan « ${planId} » introuvable`], alertes: verifierReglesFilm(s) };
  const plans = s.plans.map((p) => ({ ...p }));
  const p = plans[i];
  const changements: string[] = [];
  const refus: string[] = [];
  if (ch.sujet !== undefined && ch.sujet !== p.sujet) {
    if (!SUJETS_PLAN.includes(ch.sujet)) refus.push(`sujet « ${String(ch.sujet)} » inconnu`);
    else {
      const ok = sujetPossible(c, ch.sujet);
      if (!ok.ok) refus.push(`${maj(LIBELLES_SUJET[ch.sujet])} : ${ok.raison}`);
      else {
        changements.push(`plan ${i + 1} : ${LIBELLES_SUJET[p.sujet]} → ${LIBELLES_SUJET[ch.sujet]}`);
        p.sujet = ch.sujet;
        if (ch.mouvement === undefined) p.mouvement = MOUVEMENT_PAR_DEFAUT[ch.sujet];
        if (ch.prompt === undefined) p.prompt = promptParDefaut(p.sujet, p.mouvement, c.nom, s.ambiance);
      }
    }
  }
  if (ch.mouvement !== undefined && ch.mouvement !== p.mouvement) {
    if (!MOUVEMENTS_PLAN.includes(ch.mouvement)) refus.push(`mouvement « ${String(ch.mouvement)} » inconnu`);
    else { changements.push(`plan ${i + 1} : ${LIBELLES_MOUVEMENT[p.mouvement]} → ${LIBELLES_MOUVEMENT[ch.mouvement]}`); p.mouvement = ch.mouvement; }
  }
  if (ch.duree_s !== undefined) {
    if (typeof ch.duree_s !== 'number' || !Number.isFinite(ch.duree_s)) refus.push('durée illisible');
    else {
      const d = Math.min(DUREE_PLAN_MAX_S, Math.max(DUREE_PLAN_MIN_S, arrondi(ch.duree_s)));
      if (d !== arrondi(ch.duree_s)) refus.push(`durée ${sec(arrondi(ch.duree_s))} ramenée à ${sec(d)} (${DUREE_PLAN_MIN_S} à ${DUREE_PLAN_MAX_S} s par plan)`);
      if (d !== p.duree_s) { changements.push(`plan ${i + 1} : ${sec(p.duree_s)} → ${sec(d)}`); p.duree_s = d; }
    }
  }
  if (ch.texte_ecran !== undefined) {
    const t = (ch.texte_ecran ?? '').trim();
    if (t !== (p.texte_ecran ?? '')) { changements.push(`plan ${i + 1} : texte à l’écran ${t ? 'modifié' : 'retiré'}`); if (t) p.texte_ecran = t; else delete p.texte_ecran; }
  }
  if (ch.prompt !== undefined && ch.prompt.trim() && ch.prompt.trim() !== p.prompt) { changements.push(`plan ${i + 1} : description modifiée`); p.prompt = ch.prompt.trim(); }
  return finir(s, plans, changements, refus);
}

/** Déplace un plan au rang voulu (1 = premier). */
export function deplacerPlanFilm(s: ScenarioFilm, planId: string, rang: number): IssueEdition {
  const i = s.plans.findIndex((p) => p.id === planId);
  if (i < 0) return { ok: false, scenario: s, changements: [], refus: [`plan « ${planId} » introuvable`], alertes: verifierReglesFilm(s) };
  const j = Math.min(s.plans.length - 1, Math.max(0, Math.round(rang) - 1));
  if (j === i) return { ok: false, scenario: s, changements: [], refus: [], alertes: verifierReglesFilm(s) };
  const plans = s.plans.map((p) => ({ ...p }));
  const [p] = plans.splice(i, 1);
  plans.splice(j, 0, p);
  return finir(s, plans, [`plan ${i + 1} (${LIBELLES_SUJET[p.sujet]}) déplacé en position ${j + 1}`], []);
}

/** Ajoute un plan (sujet possible pour le projet) au rang voulu, sinon avant le dernier plan. */
export function ajouterPlanFilm(s: ScenarioFilm, sujet: SujetPlan, c: CapacitesFilm, rang?: number): IssueEdition {
  const ok = sujetPossible(c, sujet);
  if (!ok.ok) return { ok: false, scenario: s, changements: [], refus: [`${maj(LIBELLES_SUJET[sujet])} : ${ok.raison} — plan non ajouté`], alertes: verifierReglesFilm(s) };
  if (s.plans.length >= PLANS_MAX) return { ok: false, scenario: s, changements: [], refus: [`${PLANS_MAX} plans au plus`], alertes: verifierReglesFilm(s) };
  let n = s.plans.length + 1; while (s.plans.some((p) => p.id === `p${n}`)) n++;
  const mouvement = MOUVEMENT_PAR_DEFAUT[sujet];
  const plan: PlanFilm = { id: `p${n}`, prompt: promptParDefaut(sujet, mouvement, c.nom, s.ambiance), sujet, mouvement, duree_s: 6 };
  const plans = s.plans.map((p) => ({ ...p }));
  const j = rang === undefined ? Math.max(1, plans.length - 1) : Math.min(plans.length, Math.max(0, Math.round(rang) - 1));
  plans.splice(j, 0, plan);
  return finir(s, plans, [`plan ajouté en position ${j + 1} : ${LIBELLES_SUJET[sujet]} (${LIBELLES_MOUVEMENT[mouvement]}, 6 s)`], []);
}

/** Retire un plan (au moins 3 plans restent). */
export function retirerPlanFilm(s: ScenarioFilm, planId: string): IssueEdition {
  const i = s.plans.findIndex((p) => p.id === planId);
  if (i < 0) return { ok: false, scenario: s, changements: [], refus: [`plan « ${planId} » introuvable`], alertes: verifierReglesFilm(s) };
  if (s.plans.length <= PLANS_MIN) return { ok: false, scenario: s, changements: [], refus: [`il faut garder au moins ${PLANS_MIN} plans`], alertes: verifierReglesFilm(s) };
  const plans = s.plans.filter((p) => p.id !== planId).map((p) => ({ ...p }));
  return finir(s, plans, [`plan ${i + 1} retiré (${LIBELLES_SUJET[s.plans[i].sujet]})`], []);
}
