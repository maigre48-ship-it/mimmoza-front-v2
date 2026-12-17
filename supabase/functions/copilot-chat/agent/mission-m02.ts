// supabase/functions/copilot-chat/agent/mission-m02.ts
// =============================================================================
// LECTURE-M02-1 — exécutant de M02 « Lecture du plan déposé » dans la mission à la carte.
// -----------------------------------------------------------------------------
// INTERRUPTEUR : COPILOT_MISSION_M02_LECTURE=actif (ÉTEINT par défaut ; seule la valeur exacte « actif » allume, secret
// individuel ou liste COPILOT_INTERRUPTEURS). Éteint : `avecMissionM02` rend les dépendances telles quelles (même
// objet) ; rien de ce module n'est atteint, la mission est identique à l'octet près.
//
// Allumé :
//   · M02 reçoit un exécutant : il relit, dans la conversation, le DERNIER dépôt de plan (PDF ou DXF) — chemins notés par
//     copilot-chat dans le message de l'utilisateur (« [PLAN(S) JOINT(S) — chemins pour analyser_plan … ] », voir
//     outil-analyser-plan.ts › notePlansJoints) — puis appelle l'outil EXISTANT `analyser_plan` (Edge import-plans-v1,
//     JWT de l'utilisateur, `enregistrer: false` : la mission lit, elle n'écrit pas de version du projet) ;
//   · il restitue ce qui est LU : niveaux, pièces et surfaces, logements reconnus, chaque valeur avec son niveau de
//     confiance (lue / mesurée / déduite / supposée) ; ce qui n'est pas lu est dit « non lu », jamais complété ;
//   · M02 « disponible » dans la grille active et AUCUN plan joint à la conversation → M02 « impossible ici » au devis,
//     avec la raison (jamais vendu pour rien) ; M02 « bientôt » (grille 2026-12-i) : rien n'est lu ni ajouté.
// Pannes (lecture impossible, planche confiée au service moteur, dossier dont les pages sont à choisir, aucun niveau lu)
// → PanneModule AVANT tout affichage : M02 non débité, remboursé (règles de _shared/mission-carte/execution.ts).
// =============================================================================

import { moduleMission } from '../../_shared/billing/catalogue.ts';
import type { Bloc, ModuleImpossible } from '../../_shared/conversation/blocs.ts';
import { lireEnv, valeurInterrupteur, type Lire } from '../../_shared/config/interrupteurs.ts';
import { validerCheminPieceJointe } from '../../_shared/documents/piecesJointes.ts';
import { PanneModule, type Executeur, type Executeurs } from '../../_shared/mission-carte/execution.ts';
import type { ClientMissionCarte } from '../../_shared/mission-carte/port-supabase.ts';
import type { DependancesMissionCarte } from './mission-carte.ts';
import type { AppelerOutil, SortieOutilChat } from './mission-carte-reels.ts';
import { avecPlanLuM06, m02VersM06Actif } from './mission-suite-1.ts';

export const INTERRUPTEUR_MISSION_M02_LECTURE = 'COPILOT_MISSION_M02_LECTURE';
export const CODE_M02 = 'M02';
/** Outil du chat appelé (= OUTIL_ANALYSER_PLAN d'outil-analyser-plan.ts, testé égal). */
export const OUTIL_LECTURE_PLAN = 'analyser_plan';
/** Messages de l'utilisateur relus pour retrouver le dernier dépôt de plan. */
export const MESSAGES_RELUS = 30;
/** Fichiers d'un dépôt (= MAX_FICHIERS d'import-plans-v1). */
export const MAX_FICHIERS_DEPOT = 12;

/** Interrupteur de LECTURE-M02-1 (seule la valeur exacte « actif » l'allume). */
export function m02LectureActive(lire?: Lire): boolean {
  return (lire ? valeurInterrupteur(lire, INTERRUPTEUR_MISSION_M02_LECTURE) : lireEnv(INTERRUPTEUR_MISSION_M02_LECTURE)) === 'actif';
}

export const RAISON_SANS_PLAN =
  'aucun plan (PDF vectoriel ou DXF) joint à cette conversation : joignez le plan au chat, puis redemandez le devis';

// ── Dépôt de plans retrouvé dans la conversation ─────────────────────────────

export interface DepotPlans { readonly chemins: readonly string[]; readonly noms: readonly string[] }
export type SourcePlans = () => Promise<DepotPlans | null>;

const RE_CHEMIN_GLOBAL = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/(?:brouillon-)?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/\d{8}-\d{6}-[a-z0-9._-]{1,120}/gi;
const RE_PLAN_LISIBLE = /\.(pdf|dxf)$/i;

/**
 * Dernier dépôt de plans (PDF / DXF) dans des textes de l'utilisateur, du PLUS RÉCENT au plus ancien : chemins de son
 * propre dossier seulement (validerCheminPieceJointe), dans l'ordre du message, sans doublon, 12 au plus. Pur.
 */
export function depotPlansDesTextes(textes: readonly string[], userId: string): DepotPlans | null {
  for (const t of textes) {
    if (typeof t !== 'string' || !t) continue;
    const vus = new Set<string>();
    const chemins: string[] = [], noms: string[] = [];
    for (const m of t.matchAll(RE_CHEMIN_GLOBAL)) {
      const brut = m[0].replace(/\.+$/, '');
      if (!RE_PLAN_LISIBLE.test(brut) || vus.has(brut)) continue;
      const v = validerCheminPieceJointe(brut, userId);
      if (!v.ok) continue;
      vus.add(brut);
      chemins.push(v.chemin);
      noms.push(v.nom);
      if (chemins.length >= MAX_FICHIERS_DEPOT) break;
    }
    if (chemins.length) return { chemins, noms };
  }
  return null;
}

const texteDuContenu = (c: unknown): string => {
  if (typeof c === 'string') return c;
  if (!Array.isArray(c)) return '';
  return c.map((b) => (b && typeof b === 'object' && typeof (b as { text?: unknown }).text === 'string' ? (b as { text: string }).text : '')).join('\n');
};

/**
 * Source RÉELLE : message reçu à ce tour, puis les messages de l'utilisateur de la conversation (client service_role,
 * filtré sur l'utilisateur du JWT et la conversation). Une panne de lecture → null (M02 dit « aucun plan »).
 */
export function sourcePlansConversation(admin: () => ClientMissionCarte, o: { readonly userId: string | null; readonly conversationId: string | null; readonly texteDuTour?: string | null }): SourcePlans {
  return async () => {
    if (!o.userId) return null;
    const textes: string[] = o.texteDuTour ? [o.texteDuTour] : [];
    if (o.conversationId) {
      try {
        const { data, error } = await admin().from('copilot_messages').select('content')
          .eq('conversation_id', o.conversationId).eq('user_id', o.userId).eq('role', 'user')
          .order('created_at', { ascending: false }).limit(MESSAGES_RELUS);
        if (!error && Array.isArray(data)) for (const r of data) textes.push(texteDuContenu((r as { content?: unknown }).content));
      } catch { /* lecture impossible : on garde le message du tour */ }
    }
    return depotPlansDesTextes(textes, o.userId);
  };
}

// ── Restitution de la lecture ────────────────────────────────────────────────

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : {});
const nb = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const tx = (v: unknown, max = 200): string | null => (typeof v === 'string' && v.trim() ? v.trim().replace(/\s+/g, ' ').slice(0, max) : null);
const cellule = (s: string) => s.replace(/\|/g, '/').replace(/\n/g, ' ');

/** Valeur qualifiée du lecteur de plans : { valeur, nature, source }. */
interface Qualifiee { readonly valeur: number | null; readonly nature: string | null; readonly source: string | null }
const qualifiee = (v: unknown): Qualifiee | null => {
  const o = obj(v);
  if (!('valeur' in o)) return null;
  return { valeur: nb(o.valeur), nature: tx(o.nature, 20), source: tx(o.source, 200) };
};

/** Niveau de confiance d'une valeur, d'après sa nature. */
export function confiance(nature: string | null | undefined): string {
  switch (nature) {
    case 'lu': return 'élevée — lue sur le plan';
    case 'mesure': return 'bonne — mesurée sur le dessin';
    case 'deduit': return 'moyenne — déduite';
    case 'hypothese': return 'faible — supposée';
    default: return 'inconnue';
  }
}
const natureCourte = (n: string | null | undefined) => (n === 'lu' ? 'lue' : n === 'mesure' ? 'mesurée' : n === 'deduit' ? 'déduite' : n === 'hypothese' ? 'supposée' : 'nature inconnue');

const fr = (v: number, dec = 2) => {
  const r = Math.round(v * 10 ** dec) / 10 ** dec;
  const [e, d] = String(Math.abs(r)).split('.');
  return `${r < 0 ? '-' : ''}${e!.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}${d ? `,${d}` : ''}`;
};
const m2 = (v: number) => `${fr(v)} m²`;
const valeurM2 = (q: Qualifiee | null) => (q && q.valeur !== null ? `${m2(q.valeur)} (${natureCourte(q.nature)})` : 'non lu');
const valeurM = (q: Qualifiee | null) => (q && q.valeur !== null ? `${fr(q.valeur)} m (${natureCourte(q.nature)})` : 'non lue');

/** Étiquettes de logement lues sur un plan (noms de pièces / locaux). */
export const RE_ETIQUETTE_LOGEMENT = /^(?:logement|logt|lgt|appartement|appart|appt|apt|studio)\b|^t\s?[1-7](?:\s?bis)?\b/i;
const RE_SEJOUR = /s[ée]jour|living|salon/i;

export interface PieceLue { readonly nom: string | null; readonly surface_m2: number | null; readonly nature: string | null; readonly confiance: string }
export interface NiveauLu {
  readonly libelle: string;
  readonly emprise: Qualifiee | null;
  readonly surface_ecrite: Qualifiee | null;
  readonly surface_mesuree: Qualifiee | null;
  readonly hauteur_sous_plafond: Qualifiee | null;
  readonly pieces: readonly PieceLue[];
}
export interface LecturePlan {
  readonly fichier: string;
  readonly format: string | null;
  readonly statut: string;
  readonly resume: string | null;
  readonly echelle: Qualifiee | null;
  readonly nombre_niveaux: Qualifiee | null;
  readonly niveaux: readonly NiveauLu[];
  readonly logements: { readonly etiquettes_lues: readonly string[]; readonly sejours_lus: number };
  readonly masse: Obj | null;
  readonly incertitudes: readonly { gravite: string; message: string }[];
  readonly questions: readonly string[];
}

/** Lecture structurée tirée de la carte du plan (`data.plan` d'analyser_plan). Pur ; null si la carte est illisible. */
export function lectureDeLaCarte(plan: unknown): LecturePlan | null {
  const p = obj(plan);
  if (!tx(p.fichier, 300) && !Array.isArray(p.niveaux)) return null;
  const niveaux: NiveauLu[] = (Array.isArray(p.niveaux) ? p.niveaux : []).slice(0, 30).map((n0, i) => {
    const n = obj(n0);
    const pieces: PieceLue[] = (Array.isArray(n.pieces) ? n.pieces : []).map(obj).map((x) => {
      const nature = tx(x.nature, 20);
      return { nom: tx(x.nom, 80), surface_m2: nb(x.surface), nature, confiance: confiance(nature) };
    });
    return {
      libelle: tx(n.libelle, 80) ?? `Niveau ${i + 1}`,
      emprise: qualifiee(n.emprise), surface_ecrite: qualifiee(n.sommeEcrite), surface_mesuree: qualifiee(n.sommePieces),
      hauteur_sous_plafond: qualifiee(n.hauteurSousPlafond), pieces,
    };
  });
  const toutes = niveaux.flatMap((n) => n.pieces);
  const etiquettes = [...new Set(toutes.map((x) => x.nom).filter((x): x is string => !!x && RE_ETIQUETTE_LOGEMENT.test(x)))];
  return {
    fichier: tx(p.fichier, 300) ?? 'plan',
    format: tx(p.format, 120),
    statut: tx(p.statut, 30) ?? 'inconnu',
    resume: tx(p.resume, 600),
    echelle: qualifiee(p.echelle),
    nombre_niveaux: qualifiee(p.nombreNiveaux),
    niveaux,
    logements: { etiquettes_lues: etiquettes, sejours_lus: toutes.filter((x) => x.nom && RE_SEJOUR.test(x.nom)).length },
    masse: p.masse && typeof p.masse === 'object' ? obj(p.masse) : null,
    incertitudes: (Array.isArray(p.incertitudes) ? p.incertitudes : []).map(obj)
      .map((x) => ({ gravite: tx(x.gravite, 20) ?? 'info', message: tx(x.message, 300) ?? '' })).filter((x) => x.message),
    questions: (Array.isArray(p.questions) ? p.questions : []).map(obj).map((x) => tx(x.question, 300)).filter((x): x is string => !!x),
  };
}

const PIECES_MAX_PAR_NIVEAU = 40;
/** Écart relatif au-delà duquel surfaces écrite et mesurée d'un niveau sont signalées. */
export const SEUIL_ECART = 0.1;

/** Markdown de M02 (pur). */
export function markdownLecture(l: LecturePlan, depot: DepotPlans): string {
  const statut = l.statut === 'exploitable' ? 'complète' : l.statut === 'partiel' ? 'partielle' : l.statut;
  const lignesNiveaux = l.niveaux.map((n) => {
    const nommees = n.pieces.filter((x) => x.nom).length;
    return `| ${cellule(n.libelle)} | ${valeurM2(n.emprise)} | ${valeurM2(n.surface_ecrite)} | ${valeurM2(n.surface_mesuree)} | ${nommees} / ${n.pieces.length} | ${valeurM(n.hauteur_sous_plafond)} |`;
  });
  const detail = l.niveaux.map((n) => {
    const nommees = n.pieces.filter((x) => x.nom);
    const sansNom = n.pieces.filter((x) => !x.nom);
    const surfSansNom = sansNom.reduce((s, x) => s + (x.surface_m2 ?? 0), 0);
    if (!n.pieces.length) return `\n**${n.libelle}** : aucune pièce lue.`;
    return [
      `\n**${n.libelle} — pièces**`,
      nommees.length ? '\n| Pièce | Surface | Confiance |\n|---|---|---|' : '',
      ...nommees.slice(0, PIECES_MAX_PAR_NIVEAU).map((x) => `| ${cellule(x.nom!)} | ${x.surface_m2 !== null ? m2(x.surface_m2) : 'non lue'} | ${x.confiance} |`),
      nommees.length > PIECES_MAX_PAR_NIVEAU ? `\n… et ${nommees.length - PIECES_MAX_PAR_NIVEAU} autre(s) pièce(s) nommée(s).` : '',
      sansNom.length ? `\n${sansNom.length} espace(s) sans nom lu (${m2(surfSansNom)} au total) : non identifié(s), à vérifier sur le plan.` : '',
    ].filter(Boolean).join('\n');
  });
  const ecarts = l.niveaux.flatMap((n) => {
    const e = n.surface_ecrite?.valeur ?? null, m = n.surface_mesuree?.valeur ?? null;
    if (e === null || m === null || Math.max(e, m) <= 0) return [];
    const r = Math.abs(e - m) / Math.max(e, m);
    return r > SEUIL_ECART ? [`- ${n.libelle} : surfaces écrites ${m2(e)}, contours mesurés ${m2(m)} (écart de ${Math.round(r * 100)} %) — ni l’une ni l’autre n’est retenue d’office.`] : [];
  });
  const lg = l.logements;
  const logements = lg.etiquettes_lues.length
    ? `**Logements** : ${lg.etiquettes_lues.length} étiquette(s) de logement lue(s) sur le plan (${lg.etiquettes_lues.slice(0, 20).map((x) => `« ${x} »`).join(', ')}${lg.etiquettes_lues.length > 20 ? ', …' : ''}) — confiance élevée pour l’étiquette, le découpage des logements n’est pas vérifié.`
    : `**Logements** : non lus — aucune étiquette de logement (« Logement », « Lgt », « T3 »…) n’a été trouvée sur le plan.${lg.sejours_lus ? ` Indice seulement : ${lg.sejours_lus} séjour(s) nommé(s) ; ce n’est pas un comptage de logements.` : ''}`;
  const masse = l.masse;
  const lignesMasse = masse ? [
    '\n**Plan de masse**',
    `- Emprise bâtie totale : ${nb(masse.empriseBatieTotale) !== null ? m2(nb(masse.empriseBatieTotale)!) : 'non lue'}`,
    `- Surface du site (limite dessinée) : ${nb(masse.limiteSite) !== null ? m2(nb(masse.limiteSite)!) : 'non lue'}`,
    ...(Array.isArray(masse.emprises) ? masse.emprises.map(obj).slice(0, 10).map((x, i) => `- Bâtiment ${i + 1} : emprise ${nb(x.surface) !== null ? m2(nb(x.surface)!) : 'non lue'}, niveaux hors sol ${nb(x.niveauxHorsSol) ?? nb(x.niveauxRepondus) ?? 'non lus'}`) : []),
  ] : [];
  const bloquantes = l.incertitudes.filter((x) => x.gravite === 'bloquante');
  const autres = l.incertitudes.filter((x) => x.gravite !== 'bloquante');
  return [
    '### Lecture du plan déposé',
    `Fichier(s) lu(s) : ${depot.noms.map((n) => `\`${cellule(n)}\``).join(', ')}${l.format ? ` — ${l.format}` : ''}. Lecture **${statut}**.`,
    `Échelle : ${l.echelle?.valeur != null ? `${natureCourte(l.echelle.nature)}${l.echelle.source ? ` (${l.echelle.source})` : ''}` : 'non lue — les surfaces mesurées sur le dessin ne sont pas fiables'}.`,
    `Niveaux : ${l.nombre_niveaux?.valeur != null ? `${l.nombre_niveaux.valeur} (${natureCourte(l.nombre_niveaux.nature)}${l.nombre_niveaux.source ? ` : ${l.nombre_niveaux.source}` : ''})` : 'nombre non lu'} ; ${l.niveaux.length} niveau(x) dessiné(s) lu(s).`,
    l.niveaux.length ? '\n| Niveau | Emprise | Surfaces écrites | Contours mesurés | Pièces nommées | Hauteur sous plafond |\n|---|---|---|---|---|---|' : '',
    ...lignesNiveaux,
    ...detail,
    `\n${logements}`,
    ...lignesMasse,
    ecarts.length ? `\n**Écarts à vérifier**\n${ecarts.join('\n')}` : '',
    bloquantes.length || autres.length ? `\n**Incertitudes du lecteur**\n${[...bloquantes, ...autres].slice(0, 12).map((x) => `- ${x.gravite === 'bloquante' ? '**bloquante** : ' : ''}${x.message}`).join('\n')}` : '',
    l.questions.length ? `\n**Questions à poser pour compléter**\n${l.questions.slice(0, 8).map((q) => `- ${q}`).join('\n')}` : '',
    '\nConfiance : lue sur le plan (élevée) · mesurée sur le dessin (bonne) · déduite (moyenne) · supposée (faible). Ce qui n’est pas lu est marqué « non lu » : aucune valeur n’est complétée.',
    'Lecture automatique d’un plan fourni par vous : elle ne vaut ni métré ni attestation de surface. La mission ne l’enregistre pas comme version du projet ; pour l’enregistrer ou répondre aux questions, demandez la lecture du plan dans le chat.',
  ].filter(Boolean).join('\n');
}

/** Données transmises aux modules suivants (aucun n'en dépend aujourd'hui ; M06 les « conseille »). */
export function donneesLecture(l: LecturePlan, depot: DepotPlans): Record<string, unknown> {
  return {
    plan_lu: {
      fichiers: depot.noms, statut: l.statut,
      nombre_niveaux: l.nombre_niveaux,
      niveaux: l.niveaux.map((n) => ({
        libelle: n.libelle, emprise: n.emprise, surface_ecrite: n.surface_ecrite, surface_mesuree: n.surface_mesuree,
        hauteur_sous_plafond: n.hauteur_sous_plafond, pieces: n.pieces,
      })),
      logements: { etiquettes_lues: l.logements.etiquettes_lues, nombre_lu: l.logements.etiquettes_lues.length || null, sejours_lus: l.logements.sejours_lus },
    },
  };
}

// ── Exécutant ────────────────────────────────────────────────────────────────

const texte = (markdown: string, resume: string): Bloc => ({ type: 'texte', markdown: markdown.slice(0, 19_000), resume: resume.slice(0, 280) });

/** Exécutant de M02 : dernier dépôt de plans de la conversation → analyser_plan (lecture seule) → restitution. */
export function executeurM02(appeler: AppelerOutil, plans: SourcePlans): Executeur {
  return async () => {
    const depot = await plans().catch(() => null);
    if (!depot) throw new PanneModule(`M02 : ${RAISON_SANS_PLAN}`);
    const s = await appeler(OUTIL_LECTURE_PLAN, { pieces_jointes: [...depot.chemins], enregistrer: false })
      .catch((e): { status: string; message?: string; data?: Obj } => ({ status: 'error', message: e instanceof Error ? e.message : String(e) }));
    const data = obj(s.data);
    if (s.status === 'error' || s.status === 'not_found') throw new PanneModule(`M02 : ${tx(s.message, 400) ?? 'lecture du plan impossible'}`);
    // Planche lourde ou scan : lecture confiée au service moteur ; terminée, son résultat arrive avec la carte (lu ici).
    const moteur = obj(data.service_moteur);
    const l = lectureDeLaCarte(data.plan);
    if (Object.keys(moteur).length && (!l || tx(moteur.etat, 40) !== 'termine')) {
      throw new PanneModule(`M02 : plan confié au service moteur (état : ${tx(moteur.etat, 40) ?? 'inconnu'}) — lecture non terminée pendant la mission. Demandez « où en est la lecture du plan ? » dans le chat, puis relancez M02`);
    }
    if (!l) throw new PanneModule(`M02 : ${tx(s.message, 400) ?? 'aucun plan lu'}`);
    if (!l.niveaux.some((n) => n.pieces.length || n.emprise?.valeur != null) && !l.masse) {
      throw new PanneModule(`M02 : rien d’exploitable n’a été lu — ${l.resume ?? tx(s.message, 400) ?? 'plan non lu'}`);
    }
    const nPieces = l.niveaux.reduce((t, n) => t + n.pieces.length, 0);
    return {
      blocs: [texte(markdownLecture(l, depot), `Plan lu : ${l.niveaux.length} niveau(x), ${nPieces} pièce(s) ; logements ${l.logements.etiquettes_lues.length ? `${l.logements.etiquettes_lues.length} étiquette(s) lue(s)` : 'non lus'}.`)],
      artefacts: [`plan_lu:${depot.noms.join('+').slice(0, 160)}`],
      donnees: donneesLecture(l, depot),
    };
  };
}

// ── MISSION-FOND-2 : mission en tâche de fond (COPILOT_MISSION_ASYNC) ─────────

/**
 * D-M02-4 — la lecture du plan passe par import-plans-v1, qui exige le JWT de l'UTILISATEUR (jamais la clé de service) :
 * elle ne peut se faire que dans une requête du chat. En mission de fond, M02 est donc lu dans la PREMIÈRE tranche (celle
 * du chat, juste après M01 : l'exécutant de M02 passe au lancement, MISSION-FOND-2) ; la route planifiée, sans session,
 * ne le lit jamais : si M02 n'a pas pu être fait dans la première tranche (coupure du serveur pendant la lecture), il
 * tombe en panne AVANT tout affichage, avec cette raison (non débité, remboursé). Aucun droit nouveau n'est ouvert.
 */
export const RAISON_M02_FOND =
  'M02 : la lecture du plan se fait au lancement de la mission, dans le chat (avec votre session) ; elle n’a pas pu se faire avant le passage en tâche de fond et n’est jamais refaite sans vous. ' +
  'Module non débité, remboursé : redemandez « lis mon plan » dans le chat';

/** Exécutant de M02 de la route planifiée : panne motivée, toujours (aucune lecture sans session). */
export const executeurM02RouteFond: Executeur = async () => { throw new PanneModule(RAISON_M02_FOND); };

/**
 * Exécutants d'une tranche PLANIFIÉE (mission-fond.ts › construireMissionDeFond) : interrupteur COPILOT_MISSION_M02_LECTURE
 * allumé, M02 reçoit l'exécutant ci-dessus (au lieu de « exécutant non branché ») et M06 la comparaison au plan lu
 * (COPILOT_MISSION_M02_VERS_M06), comme dans le chat ; éteint : MÊME objet rendu.
 */
export function executeursM02DeFond(e: Executeurs, lire: Lire): Executeurs {
  if (!m02LectureActive(lire)) return e;
  const x: Executeurs = e[CODE_M02] ? e : { ...e, [CODE_M02]: executeurM02RouteFond };
  return m02VersM06Actif(lire) && x.M06 ? { ...x, M06: avecPlanLuM06(x.M06) } : x;
}

// ── Branchement dans les dépendances réelles de mission_carte ────────────────

/**
 * Ajoute M02 aux dépendances réelles (interrupteur allumé seulement ; sinon rendues telles quelles, même objet).
 * M02 « disponible » dans la grille active et aucun plan dans la conversation → « impossible ici » au devis.
 */
export async function avecMissionM02<C, A>(deps: DependancesMissionCarte, lire: Lire, o: {
  readonly plans: SourcePlans;
  /** Appel d'outil déjà lié au contexte du tour (tests). */
  readonly appeler?: AppelerOutil;
  /**
   * executeTool d'index.ts, avec le contexte du tour et l'identité JWT du chat — appelé avec QUATRE arguments seulement,
   * comme dans `dependancesReelles` (jamais d'identité de mission).
   */
  readonly executer?: (nom: string, input: Record<string, unknown>, ctx: C, auth: A) => Promise<SortieOutilChat>;
  readonly ctx?: C;
  readonly auth?: A;
}): Promise<DependancesMissionCarte> {
  const reel = deps.reel;
  if (!reel || !m02LectureActive(lire)) return deps;
  const appeler: AppelerOutil = o.appeler ?? ((nom, input) => o.executer
    ? o.executer(nom, input, o.ctx as C, o.auth as A)
    : Promise.resolve({ status: 'error', message: 'lecture de plan non branchée' }));
  let memo: Promise<DepotPlans | null> | null = null;
  const plans: SourcePlans = () => (memo ??= o.plans().catch(() => null));
  const ex = executeurM02(appeler, plans);
  // MISSION-SUITE-1 (COPILOT_MISSION_M02_VERS_M06, éteint : exécutants d'avant) : M06 compare le plan lu à l'enveloppe.
  const versM06 = m02VersM06Actif(lire);
  const ajouter0 = (e: Executeurs): Executeurs => (e[CODE_M02] ? e : { ...e, [CODE_M02]: ex });
  const ajouter = (e: Executeurs): Executeurs => { const x = ajouter0(e); return versM06 && x.M06 ? { ...x, M06: avecPlanLuM06(x.M06) } : x; };
  const vendable = moduleMission(CODE_M02)?.statutOffre === 'disponible';
  const sansPlan = vendable && !reel.impossibles.some((m) => m.code === CODE_M02) && !(await plans());
  const impossibles: readonly ModuleImpossible[] = sansPlan ? [...reel.impossibles, { code: CODE_M02, raison: RAISON_SANS_PLAN }] : reel.impossibles;
  const rattacher = reel.rattacher;
  return {
    ...deps,
    reel: {
      ...reel,
      impossibles,
      executeurs: (v) => ajouter(reel.executeurs(v)),
      ...(rattacher ? { rattacher: async (f?: { champ?: string; cle?: string }) => { const r = await rattacher(f); return r ? { ...r, executeurs: ajouter(r.executeurs) } : null; } } : {}),
    },
  };
}
