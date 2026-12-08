// supabase/functions/copilot-chat/agent/studio-films.ts
// =============================================================
// VIS-46 (25/11/2026) — LE CHAT PROPOSE DES FILMS. Outil `studio_proposer_film` :
//   · sur une demande de film, le SERVEUR construit 3 scénarios (contrat ScenarioFilm v1) sur le PROJET EN VIGUEUR de la
//     conversation (bâtiment dessiné → éléments, ouvertures, toits ; sinon brief d'habillage) : aucun plan impossible ;
//   · une phrase (« raccourcis à 30 s », « ajoute un plan sur la cuisine », « plus de drone ») modifie le scénario en cours
//     (version suivante, différences pour le surlignage) — sans IA, déterministe ; un ajout impossible est refusé et DIT ;
//   · le modèle peut aussi RÉÉCRIRE un scénario (`scenario`) : revalidé (validerScenario) et contrôlé (plans impossibles).
// La carte « Scénario du film » du chat est la SEULE commande : « Valider et lancer le film » (un clic = devis + lancement,
// studio_lancer_rendu avec le bloc ```mimmoza-scenario``` du message reçu), « Aperçu » (gratuit, pont VIS-45 → Studio).
// Rien n'est écrit ni facturé par cet outil (seul le tour de conversation compte, comme d'habitude).
// =============================================================
import type { OutilDef, ResultatOutil } from './types.ts';
import { briefDuFil, dessinDuFil, type DepotStudio } from './studio.ts';
import { lireProjetEnVigueur } from '../../../../src/lib/studio/projetEnVigueur.ts';
// VIS-57 — la carte de scénario rappelle l'habillage du projet (matières, déco, extérieurs), choisi ou délégué.
import { habillageComplet, habillageDesTraces, rappelHabillage, themesManquants } from '../../../../src/lib/studio/habillageProjet.ts';
import { empreinteScenario, resumerScenario, TITRE_MAX, validerScenario, type ScenarioFilm } from '../../../../src/lib/studio/scenarioFilm.ts';
// BRANCHEMENTS-CHAT-2 (décision d'Albé D2) — scénarios PRÉPARÉS par FILM-1 avant la carte (interrupteur COPILOT_CHAINE_RENDUS).
import { preparerFilm } from '../../../../src/lib/studio/film/filmDepuisChat.ts';
import {
  BLOC_SCENARIO, capacitesDepuisBrief, capacitesDepuisModele, differencesScenarios, modifierScenarioParPhrase,
  OUTIL_PROPOSER_FILM, plansImpossibles, proposerScenarios, type BlocScenario, type CapacitesFilm, type DifferencesScenario,
} from '../../../../src/lib/studio/filmsChat.ts';

export { OUTIL_PROPOSER_FILM };
export const SOURCE_FILMS = 'MimmozIA · Films';

export const OUTIL_PROPOSER_FILM_DEF: OutilDef = {
  name: OUTIL_PROPOSER_FILM,
  description:
    'FILMS DU PROJET (scénarios) : propose 3 scénarios de film construits sur le projet en 3D de la conversation, ou modifie ' +
    'le scénario en cours. QUAND : l’utilisateur demande un film / une vidéo (« fais-moi un film », bouton film, étapes film ' +
    'du parcours), ou demande une modification du film proposé (« raccourcis à 30 s », « ajoute un plan sur la cuisine », ' +
    '« plus de drone », « en vertical », « de nuit », « sans musique »). COMMENT : sans argument → 3 propositions ; ' +
    '`modification` = la phrase de l’utilisateur telle quelle ; `scenario` = un scénario réécrit par toi (contrat ScenarioFilm v1) ' +
    'seulement si la phrase n’a pas pu être appliquée. APRÈS L’APPEL : une carte affiche les scénarios (modifiables, « Valider et ' +
    'lancer le film », « Aperçu ») ; présente-les en une ligne chacun, ne recopie pas les plans, ne pose AUCUNE question de durée, ' +
    'de format ou d’ambiance, n’annonce aucun lancement. Le lancement se fait par le bouton de la carte (studio_lancer_rendu).',
  input_schema: {
    type: 'object',
    properties: {
      modification: { type: 'string', description: 'Phrase de modification de l’utilisateur, telle quelle.' },
      scenario: { type: 'object', description: 'Scénario réécrit (ScenarioFilm v1) — seulement si la phrase n’a pas été appliquée.' },
      nouvelles_propositions: { type: 'boolean', description: 'Vrai : repartir de 3 nouvelles propositions (l’utilisateur le demande).' },
    },
  },
  available_in_modes: ['quick', 'advanced', 'report'],
};

/* ─── Lecture de la conversation ─── */

export interface DepotFilms {
  /** Sorties `data` des appels studio_proposer_film de la conversation (plus récentes d'abord) ; erreur → []. */
  sortiesFilm(userId: string, conversationId: string): Promise<Record<string, unknown>[]>;
  /** Messages UTILISATEUR portant un bloc ```mimmoza-scenario``` (plus récents d'abord) ; erreur → []. */
  scenariosMessages(userId: string, conversationId: string): Promise<{ texte: string; cree_le: string }[]>;
}

type Admin = { from(t: string): any }; // eslint-disable-line @typescript-eslint/no-explicit-any -- client Supabase non typé (aucun type généré de la base) : chaînes de requêtes libres
const estObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export function depotFilmsSupabase(admin: Admin): DepotFilms {
  return {
    async sortiesFilm(userId, conversationId) {
      try {
        const { data, error } = await admin.from('copilot_tool_calls').select('tool_output')
          .eq('user_id', userId).eq('conversation_id', conversationId).eq('tool_name', OUTIL_PROPOSER_FILM)
          .order('created_at', { ascending: false }).limit(10);
        if (error || !Array.isArray(data)) return [];
        return data.flatMap((l: { tool_output?: { status?: unknown; data?: unknown } }) => (l.tool_output?.status === 'ok' && estObj(l.tool_output.data) ? [l.tool_output.data] : []));
      } catch { return []; }
    },
    async scenariosMessages(userId, conversationId) {
      try {
        const { data, error } = await admin.from('copilot_messages').select('content,created_at')
          .eq('user_id', userId).eq('conversation_id', conversationId).eq('role', 'user')
          .order('created_at', { ascending: false }).limit(20);
        if (error || !Array.isArray(data)) return [];
        return data.flatMap((l: { content?: unknown; created_at?: unknown }) => {
          const texte = Array.isArray(l.content) ? l.content.map((c) => (estObj(c) && c.type === 'text' && typeof c.text === 'string' ? c.text : '')).join('\n') : '';
          return texte.includes('```' + BLOC_SCENARIO) && typeof l.created_at === 'string' ? [{ texte, cree_le: l.created_at }] : [];
        });
      } catch { return []; }
    },
  };
}

/* ─── Projet en vigueur → ce qu'on peut filmer ─── */

export interface ProjetFilme { capacites: CapacitesFilm; source: 'dessin' | 'brief'; preparationId: string }

const AMBIANCE_BRIEF: Record<string, ScenarioFilm['ambiance']> = { jour: 'jour', fin_de_journee: 'fin_de_journee', nuit: 'nuit' };

/** Capacités du PROJET EN VIGUEUR (3D préparée courante de la conversation) ; null sans 3D préparée. */
export async function projetFilme(depot: DepotStudio, userId: string, conversationId: string): Promise<ProjetFilme | null> {
  let prep = null;
  try { prep = await depot.preparation(userId, { conversationId }); } catch { prep = null; }
  if (!prep) return null;
  const brief = (await briefDuFil(depot, userId, conversationId))?.brief ?? null;
  const ambiance = brief ? AMBIANCE_BRIEF[brief.ambiance] ?? null : null;
  const pv = lireProjetEnVigueur(prep.entree, conversationId);
  if (pv) return { capacites: capacitesDepuisModele(pv.modele, { empreinte: pv.empreinte, ambiance }), source: 'dessin', preparationId: prep.id };
  // VIS-50 : dessin validé AVANT VIS-34 (rien d'enregistré avec la 3D préparée) → le dessin des MESSAGES de la conversation
  // (même règle que le repli client et que la fiche du rendu) : les scénarios suivent le bâtiment DESSINÉ.
  const fil = await dessinDuFil(depot, userId, conversationId);
  if (fil && 'modele' in fil) return { capacites: capacitesDepuisModele(fil.modele, { empreinte: fil.empreinte, ambiance }), source: 'dessin', preparationId: prep.id };
  const resume = estObj(prep.resume) ? prep.resume : {};
  const nom = typeof resume.titre === 'string' ? resume.titre : null;
  return {
    capacites: capacitesDepuisBrief({ nom, balcons: brief?.balcons ?? null, toiture: brief?.toiture ?? null, empreinte: prep.empreinte, ambiance }),
    source: 'brief', preparationId: prep.id,
  };
}

/* ─── État de la carte dans la conversation ─── */

export interface EtatCarteFilm { version: number; propositions: ScenarioFilm[]; choisi: number | null }

/** Dernière carte de la conversation (sortie de l'outil, revalidée) ; null si aucune. */
export function derniereCarte(sorties: readonly Record<string, unknown>[]): EtatCarteFilm | null {
  for (const d of sorties) {
    if (d.carte !== 'scenarios-film' || !Array.isArray(d.propositions)) continue;
    const props = d.propositions.map((p) => validerScenario(p)).flatMap((v) => (v.ok ? [v.scenario] : []));
    if (!props.length) continue;
    const choisi = typeof d.choisi === 'number' && d.choisi >= 0 && d.choisi < props.length ? d.choisi : null;
    return { version: typeof d.version === 'number' ? d.version : 1, propositions: props, choisi };
  }
  return null;
}

/** Retire les plans impossibles (s'il en reste au moins 3), et le DIT ; null si le scénario ne tient plus. */
function sansImpossibles(s: ScenarioFilm, c: CapacitesFilm): { scenario: ScenarioFilm; refus: string[] } | null {
  const imp = plansImpossibles(s, c);
  if (!imp.length) return { scenario: s, refus: [] };
  const plans = s.plans.filter((p) => !imp.some((i) => i.id === p.id));
  const v = validerScenario({ ...s, plans, duree_s: plans.reduce((a, p) => a + p.duree_s, 0) });
  if (!v.ok) return null;
  return { scenario: v.scenario, refus: imp.map((i) => `plan ${i.rang} retiré : ${i.raison}`) };
}

export interface EnvFilms {
  userId: string | null;
  conversationId: string | null;
  depot: DepotStudio;
  depotFilms: DepotFilms;
  /** Bloc ```mimmoza-scenario``` du message REÇU (relu par index.ts), jamais une valeur du modèle. */
  scenarioCarte?: { ok: true; valeur: BlocScenario } | { ok: false; erreurs: string[] } | null;
  /** Texte du message reçu (la phrase de modification par défaut). */
  texteRecu?: string;
  /**
   * BRANCHEMENTS-CHAT-2 — COPILOT_CHAINE_RENDUS=actif (lu par index.ts) : chaque scénario de la carte est PRÉPARÉ par FILM-1
   * (`preparerFilm` : alternance, durée 30 s–2 min, photoréalisme) sur le bâtiment dessiné AVANT d'être montré ; le client
   * voit le film tel qu'il sera rendu et la séquence validée part avec lui. Absent : cartes d'avant, à l'octet.
   */
  chaineRendus?: boolean;
}

/** Bâtiment DESSINÉ du projet en vigueur (même lecture que projetFilme) ; null : projet du brief, ou aucun. */
async function modeleFilme(depot: DepotStudio, userId: string, conversationId: string): Promise<unknown> {
  let prep = null;
  try { prep = await depot.preparation(userId, { conversationId }); } catch { prep = null; }
  if (!prep) return null;
  const pv = lireProjetEnVigueur(prep.entree, conversationId);
  if (pv) return pv.modele;
  const fil = await dessinDuFil(depot, userId, conversationId);
  return fil && 'modele' in fil ? fil.modele : null;
}

/**
 * PUR — scénarios de la carte préparés par FILM-1 sur le bâtiment dessiné. Un scénario que la préparation refuse reste tel
 * quel (dit : la machine de rendu le planifiera elle-même). Idempotent : un scénario déjà préparé ne change plus.
 */
export function preparerScenariosCarte(propositions: readonly ScenarioFilm[], modele: unknown): { propositions: ScenarioFilm[]; notes: string[]; prepares: number } {
  const notes: string[] = [];
  let prepares = 0;
  const sortie = propositions.map((p) => {
    let f: ReturnType<typeof preparerFilm>;
    try { f = preparerFilm({ modele, scenario: p }); } catch { notes.push(`« ${p.titre} » : préparation interrompue, scénario gardé tel quel.`); return p; }
    if (!f.ok) { notes.push(`« ${p.titre} » : ${f.message} Scénario gardé tel quel.`); return p; }
    prepares++;
    if (empreinteScenario(f.scenario) !== empreinteScenario(p)) {
      const ch = f.avertissements.filter((a) => !/certification photoréaliste non fournie/.test(a));
      notes.push(`« ${p.titre} » ajusté pour le rendu${ch.length ? ` (${ch.join(' ; ')})` : ''}.`);
    }
    return f.scenario;
  });
  return { propositions: sortie, notes, prepares };
}

/* ─── FILM-TITRE-1 : ce que la carte ANNONCE = le scénario réellement montré ─── */

const secondes = (x: number): string => `${String(x).replace('.', ',')} s`;
/** Durée écrite dans un titre (« de 20 s », « 45 secondes », « 1 min ») ; le nombre n'est jamais pris dans « 9:16 ». */
const RE_DUREE_TITRE = /(?<![\d:.,])(\d+(?:[.,]\d+)?)\s*(secondes?|sec|s|minutes?|min)(?![\p{L}\d])/u;
/** Format écrit dans un titre (« 9:16 », « 16:9 », « 1:1 »). */
const RE_FORMAT_TITRE = /(?<![\d:])(16:9|9:16|1:1)(?![\d:])/;

/**
 * PUR — FILM-TITRE-1 : le titre d'un scénario ne doit jamais annoncer une durée ou un format que le scénario n'a pas
 * (ex. « Format réseaux 9:16 de 20 s » porté à 30 s par la préparation FILM-1, ou par « raccourcis à 30 s »). Seuls la
 * durée et le format ÉCRITS dans le titre sont remplacés par ceux du scénario ; un titre qui n'en écrit pas ne change
 * jamais. Un titre déjà juste ressort identique (même objet).
 */
export function titreAccorde(s: ScenarioFilm): ScenarioFilm {
  let titre = s.titre;
  const d = RE_DUREE_TITRE.exec(titre);
  if (d) {
    const enMinutes = /^min/.test(d[2]);
    const annonce = Number(d[1].replace(',', '.')) * (enMinutes ? 60 : 1);
    if (Math.abs(annonce - s.duree_s) > 0.05) {
      const juste = enMinutes && s.duree_s % 60 === 0 ? `${s.duree_s / 60} min` : secondes(s.duree_s);
      titre = titre.slice(0, d.index) + juste + titre.slice(d.index + d[0].length);
    }
  }
  const f = RE_FORMAT_TITRE.exec(titre);
  if (f && f[1] !== s.format) titre = titre.slice(0, f.index) + s.format + titre.slice(f.index + f[1].length);
  return titre === s.titre || titre.length > TITRE_MAX ? s : { ...s, titre };
}

/**
 * PUR — FILM-TITRE-1 : l'intention écrite par `proposerScenarios` (« s’approche de l’entrée et entre dans le séjour »)
 * ne doit pas promettre un plan que la préparation FILM-1 a retiré. Seules ces phrases GÉNÉRÉES sont retouchées, et
 * seulement si le plan correspondant n'existe plus ; tout autre texte (intention réécrite à la main) reste tel quel.
 */
export function intentionAccordee(s: ScenarioFilm): ScenarioFilm {
  const a = (sujet: string): boolean => s.plans.some((p) => p.sujet === sujet);
  let t = s.intention;
  if (!a('entree')) {
    t = t.replace(', s’approche de l’entrée et entre dans le séjour, puis ', ', entre dans le séjour, puis ')
      .replace(', s’approche de l’entrée, puis ', ', puis ');
  }
  if (!a('sejour')) t = t.replace(', entre dans le séjour, puis ', ', puis ').replace(' et entre dans le séjour, puis ', ', puis ');
  return t === s.intention ? s : { ...s, intention: t };
}

/** Accorde titre (et, après préparation, intention) de chaque scénario ; changements de titre DITS. */
export function accorderCarte(propositions: readonly ScenarioFilm[], o: { intention?: boolean } = {}): { propositions: ScenarioFilm[]; notes: string[] } {
  const notes: string[] = [];
  const sortie = propositions.map((p) => {
    let q = titreAccorde(p);
    if (q !== p) notes.push(`titre « ${p.titre} » → « ${q.titre} » (durée ou format réels)`);
    if (o.intention) q = intentionAccordee(q);
    return q;
  });
  return { propositions: sortie, notes };
}

/** Annonce des propositions (message au modèle) — faite sur les scénarios MONTRÉS. */
const annoncePropositions = (nom: string, ps: readonly ScenarioFilm[]): string => `3 scénarios proposés pour « ${nom} » : ${ps.map((p, i) => `${i + 1}. ${p.titre} (${p.duree_s} s, ${p.format})`).join(' ; ')}. `;

const COUT = 'Aucun débit pour le film : les rendus ne sont pas facturés aujourd’hui (seul ce message du chat est compté, comme d’habitude). L’aperçu est gratuit.';

function sortie(etat: EtatCarteFilm, plus: { differences?: DifferencesScenario[]; changements?: string[]; refus?: string[]; projet: ProjetFilme; message: string }): ResultatOutil {
  return {
    status: 'ok', source: SOURCE_FILMS,
    data: {
      carte: 'scenarios-film', version: etat.version, choisi: etat.choisi,
      // Résumés EN PREMIER : le rappel des résultats (index.ts) ne garde que le début de la sortie.
      resumes: etat.propositions.map(resumerScenario),
      empreintes: etat.propositions.map(empreinteScenario),
      propositions: etat.propositions,
      differences: plus.differences ?? [],
      changements: plus.changements ?? [], refus: plus.refus ?? [],
      projet: { nom: plus.projet.capacites.nom, source: plus.projet.source, empreinte: plus.projet.capacites.empreinte_projet, sujets: plus.projet.capacites.sujets, raisons: plus.projet.capacites.raisons },
      cout: COUT,
    },
    message: plus.message,
  };
}

type PlusFinir = Omit<Parameters<typeof sortie>[1], 'message'> & {
  /** Message, ou message écrit sur les scénarios RÉELLEMENT montrés (FILM-TITRE-1). */
  message: string | ((propositions: readonly ScenarioFilm[]) => string);
  /** FILM-TITRE-1 : versions précédentes ; les différences sont alors recalculées sur les scénarios montrés. */
  avant?: readonly (ScenarioFilm | null)[];
};

/** Sortie de la carte sur des scénarios DÉJÀ accordés : message et différences écrits sur ce qui est montré. */
function sortieMontree(etat: EtatCarteFilm, plus: PlusFinir): ResultatOutil {
  const { avant, message, ...reste } = plus;
  const props = etat.propositions;
  return sortie(etat, {
    ...reste,
    ...(avant ? { differences: props.map((p, i) => differencesScenarios(avant[i] ?? null, p)) } : {}),
    message: typeof message === 'function' ? message(props) : message,
  });
}

/**
 * BRANCHEMENTS-CHAT-2 — sortie de la carte : éteint, exactement `sortie` ; allumé et bâtiment dessiné, scénarios préparés
 * par FILM-1 avant d'être montrés (ce que dit la carte = ce qui sera rendu), changements DITS.
 * FILM-TITRE-1 — dans les deux cas, le titre suit la durée et le format RÉELS du scénario montré (un titre déjà juste ne
 * change pas : propositions d'origine, éteint, identiques à l'octet) ; allumé, l'intention ne promet plus un plan retiré.
 */
async function finir(env: EnvFilms, etat: EtatCarteFilm, plus: PlusFinir): Promise<ResultatOutil> {
  if (!env.chaineRendus || plus.projet.source !== 'dessin' || !env.userId || !env.conversationId) {
    return sortieMontree({ ...etat, propositions: accorderCarte(etat.propositions).propositions }, plus);
  }
  const modele = await modeleFilme(env.depot, env.userId, env.conversationId);
  if (!modele) return sortieMontree({ ...etat, propositions: accorderCarte(etat.propositions).propositions }, plus);
  const p = preparerScenariosCarte(etat.propositions, modele);
  // Titre et intention accordés APRÈS la préparation : FILM-1 ne touche ni l'un ni l'autre, la préparation reste donc
  // idempotente sur le scénario montré (même empreinte) et la séquence validée part au lancement.
  const a = accorderCarte(p.propositions, { intention: true });
  const notes = [...p.notes, ...a.notes];
  const r = sortieMontree({ ...etat, propositions: a.propositions }, {
    ...plus,
    message: (props) => `${typeof plus.message === 'function' ? plus.message(props) : plus.message} PRÉPARATION DU FILM : les scénarios de la carte sont ceux qui seront rendus (alternance intérieur / extérieur, durée de 30 s à 2 min)${notes.length ? ` — dis-le en une phrase : ${notes.join(' ')}` : '.'}`,
  });
  return { ...r, data: { ...r.data, preparation_film: { prepares: p.prepares, notes } } };
}

const CONSIGNE_CARTE = ' La carte « Scénario du film » s’affiche sous ta réponse : chaque scénario y est modifiable (intention, plans, durées, mouvements, ordre, ambiance, format, musique, voix off) ' +
  'avec « Valider et lancer le film » (un seul clic : le devis et le lancement, sans autre question) et « Aperçu » (gratuit). Ne recopie pas les plans, ne pose AUCUNE question, n’annonce aucun lancement.';

/**
 * Exécution de l'outil. N'écrit rien. VIS-57 : toute carte de scénarios porte le rappel de l'habillage du projet
 * (`data.habillage` : complet, rappel, manquants) ; INTEGRATION-11 : un thème non choisi sera pris par Mimmo au
 * lancement (jamais bloquant).
 */
export async function executerOutilProposerFilm(input: Record<string, unknown>, env: EnvFilms): Promise<ResultatOutil> {
  const r = await proposerFilm(input, env);
  if (r.status !== 'ok' || !estObj(r.data) || r.data.carte !== 'scenarios-film' || !env.userId || !env.conversationId || !env.depot.habillageTraces) return r;
  const traces = await env.depot.habillageTraces(env.userId, env.conversationId);
  if (!traces) return r;
  const h = habillageDesTraces(traces);
  const complet = habillageComplet(h);
  return {
    ...r,
    data: { ...r.data, habillage: { complet, rappel: rappelHabillage(h), manquants: themesManquants(h) } },
    message: `${r.message ?? ''} HABILLAGE DU PROJET : ${complet
      ? `rappelle-le en une ligne (${rappelHabillage(h).join(' ; ')}).`
      // INTEGRATION-11 (règle d'Albé du 07/12) : thème non choisi = « Mimmo choisit », jamais bloquant.
      : 'la carte affiche aussi « Habillage du projet » (matières, déco, extérieurs) : chaque thème non choisi sera pris par Mimmo par défaut au lancement, modifiable dans le Studio — dis-le en une phrase.'}`,
  };
}

async function proposerFilm(input: Record<string, unknown>, env: EnvFilms): Promise<ResultatOutil> {
  const err = (m: string, status = 'error'): ResultatOutil => ({ status, source: SOURCE_FILMS, message: m });
  if (!env.userId || !env.conversationId) return err('Ouvrez d’abord une conversation : le film est rattaché au projet du chat. Rien n’a été proposé.');
  const projet = await projetFilme(env.depot, env.userId, env.conversationId);
  if (!projet) return err('Aucune 3D préparée dans cette conversation : le film se construit sur le projet en 3D. Prépare d’abord la 3D (studio_preparer_3d), puis propose les scénarios. Rien n’a été proposé.', 'partial');
  const cap = projet.capacites;
  const precedente = derniereCarte(await env.depotFilms.sortiesFilm(env.userId, env.conversationId));
  const carte = env.scenarioCarte ?? null;
  if (carte && !carte.ok) return err(`Le scénario de la carte n’a pas été accepté (${carte.erreurs.join(' ; ')}). Rien n’a été modifié : propose à l’utilisateur de corriger la carte.`);

  // 1. Carte modifiée à la main (bloc du message reçu) : elle devient la version suivante.
  if (carte?.ok && carte.valeur.action !== 'lancer') {
    const nettoye = sansImpossibles(carte.valeur.scenario, cap);
    if (!nettoye) return err('Le scénario de la carte ne garde pas 3 plans possibles pour ce projet. Rien n’a été modifié.');
    const base = precedente?.propositions ?? [];
    const idx = precedente && precedente.choisi !== null ? precedente.choisi : Math.max(0, base.findIndex((p) => p.titre === nettoye.scenario.titre));
    const propositions = base.length ? base.map((p, i) => (i === idx ? nettoye.scenario : p)) : [nettoye.scenario];
    const etat: EtatCarteFilm = { version: Math.max(carte.valeur.version, (precedente?.version ?? 0) + 1), propositions, choisi: base.length ? idx : 0 };
    return await finir(env, etat, {
      projet, refus: [...carte.valeur.corrections, ...nettoye.refus],
      // FILM-TITRE-1 : différences et titre cité calculés sur les scénarios MONTRÉS (titre accordé, préparation).
      avant: propositions.map((_, i) => base[i] ?? null),
      message: (ps) => `Scénario « ${ps[etat.choisi ?? 0]?.titre ?? nettoye.scenario.titre} » enregistré (version ${etat.version}).${nettoye.refus.length ? ` Retiré car impossible pour ce projet : ${nettoye.refus.join(' ; ')} — dis-le.` : ''}${CONSIGNE_CARTE}`,
    });
  }

  // 2. Réécriture par le modèle (seulement si la phrase n'a pas été appliquée).
  if (estObj(input.scenario) && precedente) {
    const v = validerScenario({ ...input.scenario, ...(cap.empreinte_projet ? { empreinte_projet: cap.empreinte_projet } : {}) });
    if (!v.ok) return err(`Scénario refusé : ${v.erreurs.join(' ; ')}. Rien n’a été modifié.`);
    const nettoye = sansImpossibles(v.scenario, cap);
    if (!nettoye) return err('Ce scénario ne garde pas 3 plans possibles pour ce projet. Rien n’a été modifié.');
    const idx = precedente.choisi ?? 0;
    const propositions = precedente.propositions.map((p, i) => (i === idx ? nettoye.scenario : p));
    const etat = { version: precedente.version + 1, propositions, choisi: idx };
    return await finir(env, etat, {
      projet, refus: [...v.corrections, ...nettoye.refus], avant: precedente.propositions, // FILM-TITRE-1 : différences sur les scénarios montrés
      message: `Scénario modifié (version ${etat.version}).${v.corrections.length || nettoye.refus.length ? ` Corrections à dire : ${[...v.corrections, ...nettoye.refus].join(' ; ')}.` : ''}${CONSIGNE_CARTE}`,
    });
  }

  // 3. Modification par phrase (scénario choisi, sinon les trois).
  const phrase = typeof input.modification === 'string' && input.modification.trim() ? input.modification.trim() : null;
  if (phrase && precedente && input.nouvelles_propositions !== true) {
    const cibles = precedente.choisi !== null ? [precedente.choisi] : precedente.propositions.map((_, i) => i);
    const changements: string[] = [];
    const refus: string[] = [];
    const propositions = precedente.propositions.map((p, i) => {
      if (!cibles.includes(i)) return p;
      const r = modifierScenarioParPhrase(p, phrase, cap);
      if (r.ok) changements.push(...r.changements.map((c) => (cibles.length > 1 ? `« ${p.titre} » : ${c}` : c)));
      refus.push(...r.refus.map((c) => (cibles.length > 1 ? `« ${p.titre} » : ${c}` : c)));
      return r.ok ? r.scenario : p;
    });
    if (!changements.length) {
      return err(`Phrase non appliquée${refus.length ? ` (${[...new Set(refus)].join(' ; ')})` : ''}. Si c’est un refus (plan impossible pour ce projet), dis-le simplement. ` +
        'Sinon, rappelle l’outil avec `scenario` = le scénario en cours réécrit selon la demande (même contrat), ou demande une précision en UNE question.', 'partial');
    }
    const etat = { version: precedente.version + 1, propositions, choisi: precedente.choisi };
    return await finir(env, etat, {
      projet, changements, refus: [...new Set(refus)], avant: precedente.propositions, // FILM-TITRE-1 : différences sur les scénarios montrés
      message: `Scénario${cibles.length > 1 ? 's' : ''} modifié${cibles.length > 1 ? 's' : ''} (version ${etat.version}) : ${changements.join(' ; ')}.${refus.length ? ` Non appliqué : ${[...new Set(refus)].join(' ; ')} — dis-le.` : ''} Les différences sont surlignées dans la carte.${CONSIGNE_CARTE}`,
    });
  }

  // 4. Trois propositions.
  const propositions = proposerScenarios(cap);
  const etat = { version: (precedente?.version ?? 0) + 1, propositions, choisi: null };
  const absents = (['balcon', 'terrasse', 'jardin', 'vue_depuis_baie'] as const).filter((s) => !cap.sujets.includes(s)).map((s) => `${s.replace(/_/g, ' ')} (${cap.raisons[s]})`);
  return await finir(env, etat, {
    projet,
    // FILM-TITRE-1 : titres, durées et formats annoncés = ceux des scénarios MONTRÉS (préparés si l'interrupteur est allumé).
    message: (ps) => annoncePropositions(cap.nom, ps) +
      `Construits sur le projet en vigueur (${projet.source === 'dessin' ? 'bâtiment dessiné' : 'volume et habillage'})${absents.length ? ` ; pas de plan sur : ${absents.join(', ')}` : ''}.${CONSIGNE_CARTE}`,
  });
}

/* ─── Aiguillage du tour ─── */

const sansAccents = (t: string): string => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’]/g, "'");

/** Le message demande-t-il un FILM (pas une visite, pas une image) ? Pur. */
export function demandeFilm(texte: string): boolean {
  const t = sansAccents(texte ?? '');
  if (!/\b(films?|videos?|clip|teaser|scenarios? de film)\b/.test(t)) return false;
  // Accord donné à un devis déjà présenté (« oui, lance le film ») : ce n'est pas une nouvelle demande de film.
  if (/^\s*(oui|ok|okay|d'accord|vas[- ]y|go|confirme|je confirme|parfait|valide)\b/.test(t)) return false;
  if (/\b(pas|sans|aucun|ni)\s+(de\s+|d'|le\s+|la\s+)?(films?|videos?)\b/.test(t)) return false;
  return !/\bvisite\s*(360|virtuelle|immersive)|\bimages?\b/.test(t) || /\bfilms?\b/.test(t);
}

/** Le message modifie-t-il un film déjà proposé (suite d'une carte de scénarios) ? Pur. */
export function modificationFilm(texte: string): boolean {
  const t = sansAccents(texte ?? '');
  return /\b(raccourci|allonge|rallonge|ajoute|rajoute|enleve|retire|supprime|plus de drone|moins de drone|sans drone|vertical|paysage|carre|9\s*[:/]\s*16|16\s*[:/]\s*9|de nuit|coucher|couvert|musique|voix off|\d+\s*(s|sec|secondes|min)\b|plan)/.test(t);
}

/** La réponse précédente de Mimmo portait-elle la carte des scénarios ? (texte de la consigne) */
export const MARQUE_CARTE_FILM = 'Scénario du film';
