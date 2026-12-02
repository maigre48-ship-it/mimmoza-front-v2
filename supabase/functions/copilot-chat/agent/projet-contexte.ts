// supabase/functions/copilot-chat/agent/projet-contexte.ts
// =============================================================
// T1.7 (01/12/2026) — Orchestrateur : contexte projet. Mimmo (BIM-17, derrière COPILOT_MIMMO_BIM17=actif) rattache
// chaque conversation à UN projet du Project Core (table `projects`, colonne `copilot_conversations.projet_id` de M2).
//
//   · resoudreProjet  : qui est « le projet » de ce message ? rattaché / désigné sans ambiguïté par le message /
//                       AMBIGU (ex. une adresse à Saint-Cloud alors que la conversation porte sur Ascain) → UNE question,
//                       « De quel projet parlez-vous ? », avec les projets de l'utilisateur. Pure.
//   · projet_choisir  : rattacher la conversation à un projet de l'utilisateur, en chercher un par nom ou commune, ou en
//                       CRÉER un (même code que l'Edge projet-core-v1 : `traiterRequete` du handler, client de
//                       l'utilisateur, version 1 validée). Création seulement si le message de l'utilisateur la demande.
//   · projet_bilan    : le bilan de l'étude la plus récente de l'utilisateur (ou de celle du projet), filtrée par
//                       propriétaire ; sans bilan enregistré, un PREMIER bilan calculé par le moteur unique
//                       `_shared/finance/bilan` avec ses hypothèses marquées, et UNE question. Aucun chiffre du modèle.
//   · lecteurs Supabase : client de l'UTILISATEUR (RLS) ; aucune clé de service.
// Le module n'importe pas agent-bim17.ts (pas de cycle) : c'est agent-bim17.ts qui ajoute ces deux outils aux siens.
// =============================================================
import type { OutilDef, ResultatOutil } from './types.ts';
import { calculerBilanUnique, chargeFonciereMaximale, type EntreesBilan, type Montant, type ResultatBilanUnique } from '../../_shared/finance/bilan/mod.ts';
// BILAN-2 : SDP → SHAB, TTC → HT, régime d'acquisition, TA + RAP : mêmes règles que calculer_bilan_financier (programme.ts).
import { bilanProgramme, DEFAUTS_PROGRAMME, entreesDepuisProgramme, estIleDeFrance, type EntreesProgramme } from '../../_shared/finance/bilan/programme.ts';

export const OUTIL_PROJET_CHOISIR = 'projet_choisir';
export const OUTIL_PROJET_BILAN = 'projet_bilan';
export const QUESTION_PROJET = 'De quel projet parlez-vous ?';
const SOURCE_PROJET = 'Mimmoza · projets (Project Core)';
const SOURCE_BILAN = 'Mimmoza · bilan (moteur unique _shared/finance/bilan)';

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {});
const nb = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && /^\d+(?:[.,]\d+)?$/.test(v.trim()) ? Number(v.trim().replace(',', '.')) : null);
const tx = (v: unknown, max = 200): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const norm = (t: string): string => (t ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’']/g, ' ').replace(/[-_]/g, ' ').replace(/\s+/g, ' ').trim();
const liste = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? (v as unknown[]).map(obj) : []);
const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/* ───────────────────────── État du Project Core (lu d'abord par projet_etat) ───────────────────────── */

export interface EtatProjetCore {
  /** Projet rattaché à la conversation (ou désigné sans ambiguïté par le message), lu avec la RLS de l'utilisateur. */
  resolution: Record<string, unknown>;
  projet?: Record<string, unknown> | null;
  /** Version courante : résumé (n, branche, libellé, empreinte, date) et contenu résumé du graphe. */
  version?: Record<string, unknown> | null;
  graphe?: Record<string, unknown> | null;
  /** v_jobs du projet (états réels des tâches). */
  jobs?: Record<string, unknown>[];
}


/** Résumé d'un document ProjectGraph (v1 ou v2) : compteurs et noms, sans chiffre déduit. Pure. */
export function resumeGraphe(g: unknown): Record<string, unknown> | null {
  const d = obj(g);
  if (!Object.keys(d).length) return null;
  const nom = (x: Record<string, unknown>) => tx(x.name, 80) ?? tx(x.label, 80) ?? tx(x.id, 60);
  const batiments = liste(d.buildings);
  const scenarios = liste(d.scenarios);
  const livrables = liste(d.deliverables);
  return {
    schema: tx(d.schemaVersion, 10),
    parcelles: liste(d.parcels).length, batiments: batiments.length, niveaux: liste(d.levels).length, logements: liste(d.units).length,
    noms_batiments: batiments.slice(0, 10).map(nom),
    variantes: scenarios.slice(0, 10).map((s) => ({ id: tx(s.id, 80), nom: nom(s) })),
    livrables: livrables.slice(0, 20).map((l) => ({ id: tx(l.id, 80), type: tx(l.kind, 40) ?? tx(l.type, 40), statut: tx(l.status, 30) })),
  };
}

/* ───────────────────────── Résolution du projet du message ───────────────────────── */

export interface ProjetResume {
  id: string; nom: string; commune_nom: string | null; commune_insee: string | null; parcelles_idu: string[];
  statut: string | null; maj_le: string | null; version_courante_id?: string | null;
}
export interface LieuContexte { commune?: string | null; insee?: string | null; idu?: string | null }
export type EtatResolution = 'rattache' | 'designe' | 'ambigu' | 'non_rattache' | 'aucun_projet';
export interface Resolution {
  etat: EtatResolution; raison: string;
  projet?: ProjetResume; question?: string;
  choix?: { projet_id: string; nom: string; commune: string | null }[];
}

const RE_ADRESSE = /\b\d{1,4}\s*(?:bis|ter)?\s*,?\s*(?:rue|avenue|av|boulevard|bd|chemin|allee|place|impasse|route|quai|parc|square|cours|villa|sentier|lotissement|lieu dit)\b/;
const RE_REFERENCE_PROJET = /\b(?:mon|ma|notre|ce|cette|le|la|du|de mon|de ma)\s+(?:projet|operation|etude|programme|terrain|parcelle|bilan)\b/;

/** Code INSEE d'un IDU cadastral (5 premiers caractères), sinon null. Pure. */
export function inseeDeIdu(idu: string | null | undefined): string | null {
  return typeof idu === 'string' && /^[0-9][0-9AB][0-9]{3}/.test(idu) ? idu.slice(0, 5) : null;
}

function mentionne(p: ProjetResume, m: string): boolean {
  const nom = norm(p.nom);
  const commune = p.commune_nom ? norm(p.commune_nom) : '';
  const motEntier = (t: string) => t.length >= 3 && new RegExp(`(^|[^a-z0-9])${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`).test(m);
  return motEntier(nom) || motEntier(commune);
}

/** Le lieu de la page (parcelle ouverte, chaîne promoteur) est-il AILLEURS que le projet ? Pure. */
function lieuAilleurs(p: ProjetResume, lieu: LieuContexte): boolean {
  const insee = lieu.insee ?? inseeDeIdu(lieu.idu);
  if (insee && p.commune_insee) return insee !== p.commune_insee;
  if (lieu.commune && p.commune_nom) return norm(lieu.commune) !== norm(p.commune_nom);
  if (lieu.idu && p.parcelles_idu.length) return !p.parcelles_idu.includes(lieu.idu);
  return false;
}
function lieuIci(p: ProjetResume, lieu: LieuContexte): boolean {
  const insee = lieu.insee ?? inseeDeIdu(lieu.idu);
  return Boolean((lieu.idu && p.parcelles_idu.includes(lieu.idu)) || (insee && p.commune_insee === insee) || (lieu.commune && p.commune_nom && norm(lieu.commune) === norm(p.commune_nom)));
}

const choix = (l: readonly ProjetResume[]) => l.slice(0, 6).map((p) => ({ projet_id: p.id, nom: p.nom, commune: p.commune_nom }));

/**
 * Projet du message. Règles (dans l'ordre) : un projet NOMMÉ (nom ou commune) l'emporte ; un rattachement existant vaut
 * tant que rien ne le contredit ; une adresse ou une parcelle d'une autre commune que le projet rattaché rend la
 * situation AMBIGUË (cas réel d'Albé : adresse à Saint-Cloud, opération Ascain active) ; sans rattachement, la parcelle
 * de la page désigne le projet de cette commune s'il est unique. Pure.
 */
export function resoudreProjet(e: { rattacheId: string | null; projets: readonly ProjetResume[]; message: string; lieu?: LieuContexte }): Resolution {
  const m = norm(e.message);
  const lieu = e.lieu ?? {};
  const projets = e.projets;
  const rattache = e.rattacheId ? projets.find((p) => p.id === e.rattacheId) ?? null : null;
  const nommes = projets.filter((p) => mentionne(p, m));
  const ambigu = (raison: string, l: readonly ProjetResume[]): Resolution => ({ etat: 'ambigu', raison, question: QUESTION_PROJET, choix: choix(l) });
  const autour = (l: readonly ProjetResume[]) => [...l, ...projets.filter((p) => !l.includes(p))];

  if (nommes.length > 1) {
    const exact = rattache && nommes.includes(rattache) ? rattache : null;
    return exact ? { etat: 'rattache', raison: 'projet rattaché, nommé dans le message', projet: exact } : ambigu('le message nomme plusieurs projets', nommes);
  }
  if (nommes.length === 1) {
    const p = nommes[0];
    return p.id === rattache?.id
      ? { etat: 'rattache', raison: 'projet rattaché, nommé dans le message', projet: p }
      : { etat: 'designe', raison: `le message nomme « ${p.nom} »${rattache ? ` alors que la conversation porte sur « ${rattache.nom} » : rattacher avant d’agir` : ''}`, projet: p };
  }
  if (rattache) {
    if (lieuAilleurs(rattache, lieu)) {
      return ambigu(`la parcelle ou l’adresse de la page n’est pas dans la commune du projet rattaché « ${rattache.nom} »`, autour([rattache, ...projets.filter((p) => lieuIci(p, lieu))]));
    }
    if (RE_ADRESSE.test(m)) {
      return ambigu(`le message cite une adresse qui ne nomme pas le projet rattaché « ${rattache.nom} »`, autour([rattache]));
    }
    return { etat: 'rattache', raison: 'conversation rattachée à ce projet', projet: rattache };
  }
  if (!projets.length) return { etat: 'aucun_projet', raison: 'l’utilisateur n’a encore aucun projet : en créer un si la demande porte sur une opération' };
  const ici = projets.filter((p) => lieuIci(p, lieu));
  if (ici.length === 1) return { etat: 'designe', raison: `la parcelle de la page est dans la commune du projet « ${ici[0].nom} »`, projet: ici[0] };
  if (ici.length > 1) return ambigu('plusieurs projets dans la commune de la page', autour(ici));
  if (RE_REFERENCE_PROJET.test(m) && !RE_ADRESSE.test(m)) {
    return projets.length === 1
      ? { etat: 'designe', raison: 'un seul projet existe pour cet utilisateur', projet: projets[0] }
      : ambigu('le message parle d’un projet sans dire lequel', projets);
  }
  return { etat: 'non_rattache', raison: 'conversation non rattachée ; nouveau terrain ou question générale : proposer de créer le projet si une opération démarre', choix: choix(projets) };
}

/* ───────────────────────── Outil projet_choisir ───────────────────────── */

export interface CreationProjet { nom: string; communeNom?: string | null; communeInsee?: string | null; parcellesIdu?: string[] }
export interface DepsProjet {
  listerProjets(): Promise<ProjetResume[]>;
  rattacher(projetId: string): Promise<void>;
  creer(c: CreationProjet): Promise<{ projet: ProjetResume; version: { id: string | null; n: number | null } }>;
}

const RE_ACCORD_CREATION = /\b(cree|creer|creez|cree le|nouveau|nouvelle|oui|ok|d accord|vas y|go|valide|je confirme)\b/;

/** La création est-elle demandée (ou acceptée) par le message de l'UTILISATEUR — jamais par le seul modèle ? Pure. */
export function accordCreation(texteRecu: string): boolean {
  return RE_ACCORD_CREATION.test(norm(texteRecu));
}

export async function executerProjetChoisir(input: Record<string, unknown>, deps: DepsProjet, env: { texteRecu: string }): Promise<ResultatOutil> {
  const err = (message: string): ResultatOutil => ({ status: 'error', source: SOURCE_PROJET, message });
  let projets: ProjetResume[];
  try { projets = await deps.listerProjets(); } catch (e) { return err(`Projets illisibles (${e instanceof Error ? e.message : String(e)}). Dis-le, n’invente rien.`); }
  const creer = obj(input.creer);
  const id = tx(input.projet_id, 64);
  if (id) {
    const p = projets.find((x) => x.id === id);
    if (!p) return err('Projet introuvable parmi les projets de l’utilisateur : rien n’a été rattaché. Propose les choix de projet_etat.');
    try { await deps.rattacher(p.id); } catch (e) { return err(`Rattachement refusé (${e instanceof Error ? e.message : String(e)}).`); }
    return { status: 'ok', source: SOURCE_PROJET, message: `Conversation rattachée au projet « ${p.nom} ». Relis projet_etat avant d’agir.`, data: { rattache: true, projet: p } };
  }
  if (Object.keys(creer).length) {
    const nom = tx(creer.nom, 200);
    if (!nom) return err('`creer.nom` requis (nom court du projet, ex. « Saint-Cloud — 6 parc de la Bérengère »).');
    if (!accordCreation(env.texteRecu)) {
      return { status: 'confirmation_requise', source: SOURCE_PROJET, message: `Création non demandée dans le message de l’utilisateur : rien n’a été créé. Pose UNE question : « Je crée le projet « ${nom} » ? »`, data: { carte: 'attente-accord', creer: { nom } } };
    }
    const insee = tx(creer.commune_insee, 5);
    const parcelles = Array.isArray(creer.parcelles_idu) ? (creer.parcelles_idu as unknown[]).filter((x): x is string => typeof x === 'string').slice(0, 50) : [];
    try {
      const r = await deps.creer({ nom, communeNom: tx(creer.commune_nom, 120), communeInsee: insee && /^[0-9][0-9AB][0-9]{3}$/.test(insee) ? insee : null, parcellesIdu: parcelles });
      await deps.rattacher(r.projet.id);
      return { status: 'ok', source: SOURCE_PROJET, message: `Projet « ${r.projet.nom} » créé (version ${r.version.n ?? 1}) et rattaché à la conversation.`, data: { cree: true, rattache: true, projet: r.projet, version: r.version } };
    } catch (e) { return err(`Création refusée (${e instanceof Error ? e.message : String(e)}). Rien n’a été rattaché.`); }
  }
  const recherche = tx(input.recherche, 120);
  const trouves = recherche ? projets.filter((p) => mentionne(p, norm(recherche)) || norm(p.nom).includes(norm(recherche))) : projets;
  return {
    status: 'ok', source: SOURCE_PROJET,
    message: trouves.length ? 'Projets de l’utilisateur (les plus récents d’abord). Si plusieurs conviennent, pose UNE question : « De quel projet parlez-vous ? »' : 'Aucun projet ne correspond : propose de le créer (creer).',
    data: { projets: trouves.slice(0, 12) },
  };
}

/* ───────────────────────── Outil projet_bilan ───────────────────────── */

export interface EtudeLue {
  id: string; titre: string | null; maj_le: string | null; projet_id: string | null;
  bilan: Record<string, unknown> | null; foncier: Record<string, unknown> | null; marche: Record<string, unknown> | null;
}
export interface DepsBilan {
  /** Étude la plus récente de l'utilisateur (celles du projet d'abord si projetId), filtrée par propriétaire. */
  etudeRecente(projetId: string | null): Promise<EtudeLue | null>;
  /** Une étude de l'utilisateur par identifiant (null si absente ou d'un autre propriétaire). */
  etudeParId(id: string): Promise<EtudeLue | null>;
  /** Dernière 3D préparée de la conversation (SDP estimée, surface de parcelle), si elle existe. */
  preparation(): Promise<{ sdp_estimee_m2?: unknown; surface_parcelle_m2?: unknown } | null>;
}

export interface Hypothese { cle: string; libelle: string; valeur: number | string; unite: string; provenance: 'utilisateur' | 'etude' | '3d-preparee' | 'coefficient-existant' | 'defaut-moteur' }

const v = (m: Montant | undefined) => (m ? { valeur: m.valeur, source: m.source } : null);

function indicateursBilan(r: ResultatBilanUnique): Record<string, unknown> {
  const i = r.indicateurs;
  return {
    ca_ht_eur: v(i.caHT), prix_revient_ht_eur: v(i.prixRevientHT), marge_nette_eur: v(i.margeNette), marge_sur_ca_pct: v(i.margeSurCaPct),
    total_foncier_eur: v(i.totalFoncier), total_travaux_eur: v(i.totalTravaux), total_honoraires_eur: v(i.totalHonoraires),
    total_financier_eur: v(i.totalFinancier), besoin_max_tresorerie_eur: v(i.besoinMaxTresorerie), duree_operation_mois: i.dureeOperationMois,
    tri_projet_pct: r.tri.projet.valeurPct,
  };
}

/* ───── ORCH-2 (01/12, soir — banc R26d) : montants à citer, ARRONDIS PAR LE CODE ─────
 * Le moteur rend des décimales (11015333.33 €, 351.58 €/m²) ; le modèle arrondissait de tête, et tronquait parfois
 * (« 351 €/m² » pour 351,58). Le code fournit la forme à citer : euros à l'unité (arrondi au plus proche), pourcentages
 * à une décimale, séparateur de milliers français. */
const milliers = (n: number): string => String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
/** 11015333.33 → « 11 015 333 € » ; -5000 → « -5 000 € ». Pure. */
export function euros(n: number | null | undefined, suffixe = '€'): string | null {
  if (typeof n !== 'number' || !Number.isFinite(n)) return null;
  // BILAN-2 : demi-euro éloigné de zéro, comme le moteur (Math.round(-2.5) donnait -2, le moteur -3).
  const r = Math.sign(n) * Math.round(Math.abs(n) + 1e-9) || 0;
  return `${r < 0 ? '-' : ''}${milliers(r)} ${suffixe}`;
}
/** 18 → « 18 % » ; 104.224 → « 104,2 % ». Pure. */
export function pourcent(n: number | null | undefined): string | null {
  if (typeof n !== 'number' || !Number.isFinite(n)) return null;
  return `${String(Math.round(n * 10) / 10).replace('.', ',')} %`;
}
const valeurDe = (x: unknown): number | null => {
  if (typeof x === 'number') return x;
  const o = obj(x);
  return typeof o.valeur === 'number' ? o.valeur : null;
};
/** Montants à citer tels quels, depuis une sortie de projet_bilan (clés *_eur, *_eur_m2…, *_pct). Pure. */
export function aCiter(data: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  const parcourir = (o: Record<string, unknown>, prefixe: string) => {
    for (const [k, x] of Object.entries(o)) {
      if (k === 'hypotheses' || k === 'hypotheses_moteur_par_defaut' || k === 'etude' || k === 'a_citer') continue;
      const v = valeurDe(x);
      const cle = prefixe ? `${prefixe}.${k}` : k;
      if (v !== null && /_pct(_ca)?$/.test(k)) { const f = pourcent(v); if (f) out[cle] = f; }
      else if (v !== null && /par_m2|_eur_m2/.test(k)) { const f = euros(v, '€/m²'); if (f) out[cle] = f; }
      else if (v !== null && /_eur$/.test(k)) { const f = euros(v); if (f) out[cle] = f; }
      else if (x && typeof x === 'object' && !Array.isArray(x) && !('valeur' in (x as object))) parcourir(x as Record<string, unknown>, cle);
    }
  };
  parcourir(data, '');
  return out;
}
const avecACiter = (data: Record<string, unknown>): Record<string, unknown> => ({ ...data, a_citer: aCiter(data) });

/** Lit les hypothèses (message de l'utilisateur → étude → 3D préparée → coefficient de l'existant) ; aucune n'est inventée. Pure. */
export function hypothesesPremierBilan(h: Record<string, unknown>, etude: EtudeLue | null, prep: { sdp_estimee_m2?: unknown; surface_parcelle_m2?: unknown } | null, insee: string | null = null): { hyps: Hypothese[]; entrees: EntreesBilan | null; manques: string[]; question: string | null; programme?: EntreesProgramme; baseConfirmee?: boolean; hypothesesProgramme?: string[] } {
  const hyps: Hypothese[] = [];
  const pose = (cle: string, libelle: string, valeur: number | null, unite: string, provenance: Hypothese['provenance']) => { if (valeur !== null) hyps.push({ cle, libelle, valeur, unite, provenance }); return valeur; };
  const f = obj(etude?.foncier), m = obj(etude?.marche);
  const sdp = pose('sdp_m2', 'Surface de plancher (SDP)', nb(h.sdp_m2), 'm²', 'utilisateur')
    ?? pose('sdp_m2', 'Surface de plancher (SDP) de la 3D préparée', nb(prep?.sdp_estimee_m2), 'm²', '3d-preparee');
  const prixVente = pose('prix_vente_eur_m2', 'Prix de vente', nb(h.prix_vente_eur_m2), '€/m² TTC', 'utilisateur')
    ?? pose('prix_vente_eur_m2', 'Prix de vente (prix du neuf de l’étude de marché)', nb(m.prix_m2_neuf), '€/m² TTC', 'etude');
  // BILAN-2 : ratio SHAB/SDP du moteur de bilan (0,85 [H], programme.ts), au lieu du 0,82 du front.
  const ratio = DEFAUTS_PROGRAMME.ratioShabSdp.valeur;
  const vendue = nb(h.surface_vendue_m2) !== null
    ? pose('surface_vendue_m2', 'Surface vendue (SHAB)', nb(h.surface_vendue_m2), 'm²', 'utilisateur')
    : sdp !== null ? pose('surface_vendue_m2', `Surface vendue = SDP × ${String(ratio).replace('.', ',')} [H] (${DEFAUTS_PROGRAMME.ratioShabSdp.source})`, Math.round(sdp * ratio * 100) / 100, 'm²', 'defaut-moteur') : null;
  const foncier = pose('prix_foncier_eur', 'Prix d’acquisition du terrain', nb(h.prix_foncier_eur), '€ HT', 'utilisateur')
    ?? pose('prix_foncier_eur', 'Prix d’acquisition du terrain (étude)', nb(f.prix_foncier), '€ HT', 'etude');
  const terrain = pose('terrain_m2', 'Surface du terrain', nb(h.terrain_m2), 'm²', 'utilisateur')
    ?? pose('terrain_m2', 'Surface du terrain (étude)', nb(f.surface_m2), 'm²', 'etude')
    ?? pose('terrain_m2', 'Surface du terrain (3D préparée)', nb(prep?.surface_parcelle_m2), 'm²', '3d-preparee');
  const cout = pose('cout_travaux_eur_m2_sdp', 'Coût des travaux', nb(h.cout_travaux_eur_m2_sdp), '€/m² SDP', 'utilisateur');
  const marge = pose('marge_cible_pct', 'Marge cible', nb(h.marge_cible_pct), '% CA', 'utilisateur');
  const manques: string[] = [];
  if (sdp === null) manques.push('surface de plancher (SDP)');
  if (prixVente === null) manques.push('prix de vente au m²');
  const question = sdp === null ? 'Quelle surface de plancher (SDP, en m²) visez-vous ?'
    : prixVente === null ? 'À quel prix de vente au m² (TTC) voulez-vous partir ?' : null;
  if (manques.length) return { hyps, entrees: null, manques, question };
  // BILAN-2 : entrées construites par les règles du programme (prix TTC par défaut et converti, régime du promoteur,
  // taxe d'aménagement + RAP au barème 2026, LLS en bloc) — le moteur reste calculerBilanUnique.
  const base = h.base_prix_vente === 'HT' || h.base_prix_vente === 'TTC' ? h.base_prix_vente : undefined;
  const regime = h.regime_acquisition === 'promoteur' || h.regime_acquisition === 'droit_commun' ? h.regime_acquisition : undefined;
  const programme: EntreesProgramme = {
    titre: etude?.titre ?? 'Premier bilan', sdpM2: sdp!, prixVenteEurM2: prixVente, basePrixVente: base,
    ...(vendue !== null ? { shabM2: vendue } : {}),
    ...(nb(h.nombre_logements) !== null ? { nombreLogements: nb(h.nombre_logements)! } : {}),
    lls: { ...(nb(h.part_lls_pct) !== null ? { partPct: nb(h.part_lls_pct)! } : {}), ...(nb(h.prix_lls_m2_ht_eur) !== null ? { prixEurM2Ht: nb(h.prix_lls_m2_ht_eur)! } : {}) },
    foncierEur: foncier, regimeAcquisition: regime,
    ...(cout !== null ? { coutTravauxEurM2Sdp: cout } : {}),
    taxeAmenagement: { ileDeFrance: estIleDeFrance(insee) === true },
    ...(marge !== null ? { margeCiblePct: marge } : {}),
  };
  const res = entreesDepuisProgramme(programme, res0LlsPrix(programme));
  const entrees: EntreesBilan = { ...res.entrees, surfaces: { ...res.entrees.surfaces, terrainM2: terrain } };
  const hypothesesProgramme = res.hypotheses.filter((x) => x.provenance === 'defaut' && x.cle !== 'ratioShabSdp').map((x) => `${x.libelle} : ${typeof x.valeur === 'number' ? String(x.valeur).replace('.', ',') : x.valeur}${x.unite ? ` ${x.unite}` : ''} — ${x.source}`);
  hypothesesProgramme.push(...res.avertissements);
  return { hyps, entrees, manques, question, programme, baseConfirmee: base !== undefined || prixVente === null || hyps.some((x) => x.cle === 'prix_vente_eur_m2' && x.provenance === 'etude'), hypothesesProgramme };
}
/** LLS sans prix : le premier bilan les compte au prix nul (signalé) ; le prix d'équilibre est rendu à part. Pure. */
function res0LlsPrix(p: EntreesProgramme): number | undefined {
  const lls = p.lls ?? {};
  return (lls.partPct || lls.nombre) && !lls.prixEurM2Ht ? 0 : undefined;
}

export async function executerProjetBilan(input: Record<string, unknown>, deps: DepsBilan, env: { projetId: string | null }): Promise<ResultatOutil> {
  const err = (message: string): ResultatOutil => ({ status: 'error', source: SOURCE_BILAN, message });
  const demande = tx(input.etude, 64) ?? 'plus_recente';
  let etude: EtudeLue | null;
  try {
    etude = RE_UUID.test(demande) ? await deps.etudeParId(demande) : await deps.etudeRecente(env.projetId);
  } catch (e) { return err(`Études illisibles (${e instanceof Error ? e.message : String(e)}). Dis-le, n’invente rien.`); }
  if (RE_UUID.test(demande) && !etude) return err('Étude introuvable parmi celles de l’utilisateur.');
  const bilan = obj(etude?.bilan);
  const ca = nb(bilan.ca_previsionnel);
  if (etude && ca !== null && ca > 0) {
    return {
      status: 'ok', source: 'Bilan promoteur enregistré (Mimmoza)',
      message: 'Bilan ENREGISTRÉ de l’étude : présente ces montants tels quels, sous la forme de « a_citer » (convention : marge / CA).',
      data: avecACiter({
        nature: 'bilan enregistré', etude: { id: etude.id, titre: etude.titre, maj_le: etude.maj_le },
        bilan_finalise: bilan.done === true, ca_previsionnel_eur: ca, prix_revient_total_eur: nb(bilan.prix_revient_total), marge_nette_eur: nb(bilan.marge_nette),
        taux_marge_nette_pct: nb(bilan.taux_marge_nette_pct), prix_foncier_eur: nb(bilan.prix_foncier), fonds_propres_eur: nb(bilan.fonds_propres),
        duree_operation_mois: nb(bilan.duree_mois), tri_pct: nb(bilan.tri_pct),
      }),
    };
  }
  let prep: Awaited<ReturnType<DepsBilan['preparation']>> = null;
  try { prep = await deps.preparation(); } catch { prep = null; }
  const h = hypothesesPremierBilan(obj(input.hypotheses), etude, prep);
  const base = { etude: etude ? { id: etude.id, titre: etude.titre, maj_le: etude.maj_le } : null, hypotheses: h.hyps };
  if (!h.entrees) {
    return {
      status: 'incomplet', source: SOURCE_BILAN,
      message: `Premier bilan impossible sans : ${h.manques.join(', ')}. Si l’utilisateur a DÉJÀ donné ces valeurs dans la conversation, rappelle projet_bilan en les passant dans « hypotheses » (sdp_m2, prix_vente_eur_m2, prix_foncier_eur…). Sinon pose UNE seule question : « ${h.question} » — rien d’autre, aucun montant.`,
      data: { ...base, manques: h.manques, question_unique: h.question },
    };
  }
  // BILAN-2 : logements sociaux sans prix → BLOQUANT, avec le prix d'équilibre exact calculé par le moteur.
  const llsP = h.programme?.lls ?? {};
  if (h.programme && h.entrees.foncier.prixEur !== null && (llsP.partPct || llsP.nombre) && !llsP.prixEurM2Ht) {
    const b = bilanProgramme(h.programme);
    return {
      status: 'incomplet', source: SOURCE_BILAN,
      message: 'BILAN BLOQUANT : logements sociaux sans prix de vente. Présente le programme et « bloquant_lls » (montants de « a_citer »), puis pose UNE question : « question_unique ». Aucun autre chiffre.',
      data: { ...base, programme: b.programme, bloquant_lls: b.bloquant_lls, question_unique: b.question_unique, a_citer: b.a_citer, hypotheses_programme: h.hypothesesProgramme },
    };
  }
  const questionTtc = h.baseConfirmee === false && typeof h.programme?.prixVenteEurM2 === 'number'
    ? `Le prix de ${String(h.programme.prixVenteEurM2).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} €/m² est-il TTC (TVA 20 %, retenu ici) ou HT ?` : null;
  // Foncier connu → bilan à l'endroit ; inconnu → charge foncière maximale (inversion du MÊME moteur).
  if (h.entrees.foncier.prixEur !== null) {
    const r = calculerBilanUnique(h.entrees);
    return {
      status: 'ok', source: SOURCE_BILAN,
      message: 'PREMIER BILAN calculé par le moteur unique : cite ces montants sous la forme de « a_citer » (arrondis par le code), dis que le prix de vente est retenu TTC et converti en HT et que le CA porte sur la SHAB, marque chaque hypothèse (provenance, [H]) et pose UNE question, celle de « question_unique ». Aucun autre chiffre.',
      data: avecACiter({
        ...base, nature: 'premier bilan — hypothèses marquées', sens: 'à l’endroit (foncier connu)', statut_moteur: r.statut,
        indicateurs: indicateursBilan(r),
        hypotheses_moteur_par_defaut: r.hypotheses.filter((x) => x.source === 'defaut').slice(0, 14).map((x) => ({ libelle: x.libelle, valeur: x.valeur, unite: x.unite })),
        hypotheses_programme: h.hypothesesProgramme,
        avertissements: r.avertissements.slice(0, 6), manques_moteur: r.manques,
        question_unique: questionTtc ?? (h.hyps.some((x) => x.cle === 'prix_vente_eur_m2' && x.provenance !== 'utilisateur') ? 'Gardez-vous ce prix de vente au m² pour la suite ?' : 'Quelle hypothèse voulez-vous ajuster en premier ?'),
      }),
    };
  }
  const inv = chargeFonciereMaximale(h.entrees);
  const r = inv.chargeFonciereMax !== null ? calculerBilanUnique({ ...h.entrees, foncier: { ...h.entrees.foncier, prixEur: inv.chargeFonciereMax } }) : null;
  return {
    status: inv.chargeFonciereMax !== null ? 'ok' : 'incomplet', source: SOURCE_BILAN,
    message: 'PREMIER BILAN À REBOURS (prix du terrain inconnu) : charge foncière maximale pour la marge cible, calculée par le moteur unique. Cite ces montants sous la forme de « a_citer » (arrondis par le code), marque les hypothèses, puis UNE question : « Quel prix d’acquisition du terrain retenez-vous ? »',
    data: avecACiter({
      ...base, nature: 'premier bilan — hypothèses marquées', sens: 'à rebours (foncier inconnu)',
      charge_fonciere_max_ht_eur: inv.chargeFonciereMax, par_m2_sdp_eur: inv.parM2Sdp, par_m2_terrain_eur: inv.parM2Terrain,
      marge_cible_pct_ca: inv.margeCiblePctCa, marge_cible_source: inv.margeCibleSource === 'defaut' ? 'défaut du moteur' : 'utilisateur',
      ...(inv.motif ? { motif: inv.motif } : {}),
      hypotheses_programme: h.hypothesesProgramme,
      ...(r ? { indicateurs_au_prix_maximal: indicateursBilan(r), hypotheses_moteur_par_defaut: r.hypotheses.filter((x) => x.source === 'defaut').slice(0, 14).map((x) => ({ libelle: x.libelle, valeur: x.valeur, unite: x.unite })) } : {}),
      question_unique: 'Quel prix d’acquisition du terrain retenez-vous ?',
    }),
  };
}

/* ───────────────────────── Définitions d'outils ───────────────────────── */

export const OUTIL_PROJET_CHOISIR_DEF: OutilDef = {
  name: OUTIL_PROJET_CHOISIR,
  description: 'PROJET DE LA CONVERSATION : rattache cette conversation à un projet de l’utilisateur (`projet_id` rendu par projet_etat ou par une recherche), '
    + 'cherche ses projets par nom ou commune (`recherche`), ou CRÉE un projet (`creer` : nom, commune, parcelles) quand l’utilisateur le demande. '
    + 'Ne demande jamais d’identifiant à l’utilisateur.',
  input_schema: {
    type: 'object',
    properties: {
      projet_id: { type: 'string', description: 'Projet à rattacher (identifiant rendu par un outil).' },
      recherche: { type: 'string', description: 'Nom ou commune (« Saint-Cloud »).' },
      creer: {
        type: 'object', description: 'Nouveau projet (seulement si l’utilisateur le demande).',
        properties: { nom: { type: 'string' }, commune_nom: { type: 'string' }, commune_insee: { type: 'string' }, parcelles_idu: { type: 'array', items: { type: 'string' } } },
      },
    },
  },
  available_in_modes: ['quick', 'advanced', 'report'],
};

export const OUTIL_PROJET_BILAN_DEF: OutilDef = {
  name: OUTIL_PROJET_BILAN,
  description: 'BILAN PROMOTEUR du projet : lit le bilan enregistré de l’étude la plus récente de l’utilisateur (ou `etude` = identifiant) ; '
    + 'sans bilan enregistré, calcule un PREMIER bilan avec le moteur financier unique, hypothèses marquées (de l’utilisateur, de l’étude, de la 3D, par défaut), '
    + 'à rebours si le prix du terrain est inconnu. `hypotheses` : TOUTES les valeurs écrites par l’utilisateur dans la conversation (SDP, prix de vente, foncier, logements, LLS…), jamais estimées. Ne calcule jamais toi-même.',
  input_schema: {
    type: 'object',
    properties: {
      etude: { type: 'string', description: '« plus_recente » (défaut) ou identifiant d’étude rendu par un outil.' },
      hypotheses: {
        type: 'object', description: 'Valeurs données par l’utilisateur dans la conversation (jamais estimées).',
        properties: {
          sdp_m2: { type: 'number' }, surface_vendue_m2: { type: 'number' }, prix_vente_eur_m2: { type: 'number' }, prix_foncier_eur: { type: 'number' },
          terrain_m2: { type: 'number' }, cout_travaux_eur_m2_sdp: { type: 'number' }, marge_cible_pct: { type: 'number' },
          // BILAN-2 : base du prix (seulement si dite), programme, logements sociaux, régime d'acquisition.
          base_prix_vente: { type: 'string', enum: ['TTC', 'HT'] }, nombre_logements: { type: 'number' }, part_lls_pct: { type: 'number' },
          prix_lls_m2_ht_eur: { type: 'number' }, regime_acquisition: { type: 'string', enum: ['promoteur', 'droit_commun'] },
        },
      },
    },
  },
  available_in_modes: ['quick', 'advanced', 'report'],
};

/* ───────────────────────── Lecteurs Supabase (client de l'UTILISATEUR, RLS) ───────────────────────── */

// Client supabase-js de l'utilisateur, ou faux client des tests (projet-core-v1/tests/faux-client.ts).
// deno-lint-ignore no-explicit-any
type Client = any; // eslint-disable-line @typescript-eslint/no-explicit-any -- deux implémentations structurelles différentes
const COLONNES_PROJETS = 'id, name, commune_nom, commune_insee, parcelles_idu, statut, maj_le, version_courante_id';
const COLONNES_ETUDE = 'id, title, updated_at, projet_id, bilan, foncier, marche';

export function versProjetResume(l: Record<string, unknown>): ProjetResume {
  return {
    id: String(l.id), nom: tx(l.name, 200) ?? 'Projet sans nom', commune_nom: tx(l.commune_nom, 120), commune_insee: tx(l.commune_insee, 5),
    parcelles_idu: Array.isArray(l.parcelles_idu) ? (l.parcelles_idu as unknown[]).filter((x): x is string => typeof x === 'string') : [],
    statut: tx(l.statut, 30), maj_le: tx(l.maj_le, 40), version_courante_id: tx(l.version_courante_id, 64),
  };
}
const versEtude = (l: Record<string, unknown> | null): EtudeLue | null => l ? ({
  id: String(l.id), titre: tx(l.title, 200), maj_le: tx(l.updated_at, 40), projet_id: tx(l.projet_id, 64),
  bilan: obj(l.bilan), foncier: obj(l.foncier), marche: obj(l.marche),
}) : null;

export function lecteurProjets(client: Client, userId: string): () => Promise<ProjetResume[]> {
  return async () => {
    const { data, error } = await client.from('projects').select(COLONNES_PROJETS).eq('user_id', userId).order('maj_le', { ascending: false }).limit(20);
    if (error) throw new Error(error.message);
    return (Array.isArray(data) ? data : []).map((l: Record<string, unknown>) => versProjetResume(l));
  };
}

export function lecteurRattachement(client: Client, conversationId: string | null): () => Promise<string | null> {
  return async () => {
    if (!conversationId) return null;
    const { data, error } = await client.from('copilot_conversations').select('projet_id').eq('id', conversationId).maybeSingle();
    if (error) throw new Error(error.message);
    return tx(obj(data).projet_id, 64);
  };
}

/** Rattache la conversation (client utilisateur : RLS propriétaire ; le trigger M2 refuse le projet d'un autre). */
export function rattacheurConversation(client: Client, userId: string, conversationId: string | null): (projetId: string) => Promise<void> {
  return async (projetId) => {
    if (!conversationId) throw new Error('conversation inconnue');
    const { error } = await client.from('copilot_conversations').update({ projet_id: projetId }).eq('id', conversationId).eq('user_id', userId);
    if (error) throw new Error(error.message);
  };
}

/** Création par le MÊME code que l'Edge projet-core-v1 (handler, client de l'utilisateur, version 1 validée). */
export function createurProjet(client: Client, userId: string, traiterRequete: (req: Request, d: { db: unknown; userId: string }) => Promise<Response>): DepsProjet['creer'] {
  return async (c) => {
    const corps = { nom: c.nom, origine: 'chat', ...(c.communeNom ? { communeNom: c.communeNom } : {}), ...(c.communeInsee ? { communeInsee: c.communeInsee } : {}), parcellesIdu: c.parcellesIdu ?? [] };
    const rep = await traiterRequete(new Request('http://local/functions/v1/projet-core-v1/projets', { method: 'POST', body: JSON.stringify(corps), headers: { 'Content-Type': 'application/json' } }), { db: client, userId });
    const j = obj(await rep.json());
    if (j.ok !== true) throw new Error(tx(j.message, 300) ?? `projet-core-v1 ${rep.status}`);
    const version = obj(j.version);
    return { projet: versProjetResume(obj(j.projet)), version: { id: tx(version.id, 64), n: nb(version.n) } };
  };
}

export function lecteursEtudes(client: Client, userId: string, conversationId: string | null): DepsBilan {
  return {
    async etudeRecente(projetId) {
      if (projetId) {
        const r = await client.from('promoteur_studies').select(COLONNES_ETUDE).eq('user_id', userId).eq('projet_id', projetId).order('updated_at', { ascending: false }).limit(1).maybeSingle();
        if (r.error) throw new Error(r.error.message);
        if (r.data) return versEtude(r.data);
      }
      const r = await client.from('promoteur_studies').select(COLONNES_ETUDE).eq('user_id', userId).order('updated_at', { ascending: false }).limit(1).maybeSingle();
      if (r.error) throw new Error(r.error.message);
      return versEtude(r.data ?? null);
    },
    async etudeParId(id) {
      const r = await client.from('promoteur_studies').select(COLONNES_ETUDE).eq('id', id).eq('user_id', userId).maybeSingle();
      if (r.error) throw new Error(r.error.message);
      return versEtude(r.data ?? null);
    },
    async preparation() {
      if (!conversationId) return null;
      const r = await client.from('studio_preparations').select('resume').eq('conversation_id', conversationId).order('maj_le', { ascending: false }).limit(1);
      if (r.error) throw new Error(r.error.message);
      return Array.isArray(r.data) && r.data[0] ? obj(r.data[0].resume) : null;
    },
  };
}

/** Project Core pour projet_etat : projet, version courante (résumé + graphe), v_jobs du projet. */
export function lecteurCore(client: Client, depot: {
  lireProjet: (db: unknown, id: string) => Promise<Record<string, unknown> | null>;
  lireVersionParId: (db: unknown, id: string) => Promise<Record<string, unknown> | null>;
  grapheDeVersion: (db: unknown, v: Record<string, unknown>) => Promise<Record<string, unknown>>;
}): (projetId: string) => Promise<{ projet: Record<string, unknown> | null; version: Record<string, unknown> | null; graphe: unknown; jobs: Record<string, unknown>[] }> {
  return async (projetId) => {
    const projet = await depot.lireProjet(client, projetId);
    if (!projet) return { projet: null, version: null, graphe: null, jobs: [] };
    const vId = tx(projet.version_courante_id, 64);
    const version = vId ? await depot.lireVersionParId(client, vId) : null;
    const graphe = version ? await depot.grapheDeVersion(client, version).catch(() => null) : null;
    const j = await client.from('v_jobs').select('id, job_type, sous_type, executant, statut, progression, etape, erreur, resultat_present, version_id, cree_le, maj_le, termine_le')
      .eq('projet_id', projetId).order('maj_le', { ascending: false }).limit(10);
    if (j.error) throw new Error(j.error.message);
    const resumeVersion = version ? { id: version.id, n: version.n, branche: version.branche, libelle: version.libelle, origine: version.origine, empreinte: version.empreinte, cree_le: version.cree_le } : null;
    return { projet, version: resumeVersion, graphe, jobs: Array.isArray(j.data) ? j.data : [] };
  };
}

/**
 * État du Project Core pour projet_etat : résolution du projet du message, puis (si un projet est rattaché ou désigné
 * sans ambiguïté) le projet, sa version courante, le résumé de son graphe et ses tâches (v_jobs). Rien n'est lu pour un
 * projet ambigu : Mimmo doit d'abord poser la question.
 */
export function lecteurEtatCore(p: {
  projets: () => Promise<ProjetResume[]>;
  rattache: () => Promise<string | null>;
  core: (projetId: string) => Promise<{ projet: Record<string, unknown> | null; version: Record<string, unknown> | null; graphe: unknown; jobs: Record<string, unknown>[] }>;
  message: string;
  lieu: LieuContexte;
}): () => Promise<EtatProjetCore> {
  return async () => {
    const [projets, rattacheId] = await Promise.all([p.projets(), p.rattache()]);
    const r = resoudreProjet({ rattacheId, projets, message: p.message, lieu: p.lieu });
    const resolution: Record<string, unknown> = { ...r, ...(r.projet ? { projet: { projet_id: r.projet.id, nom: r.projet.nom, commune: r.projet.commune_nom } } : {}) };
    if (!r.projet || r.etat === 'ambigu') return { resolution };
    const c = await p.core(r.projet.id);
    const pr = c.projet;
    return {
      resolution,
      projet: pr ? { projet_id: pr.id, nom: pr.name, statut: pr.statut, commune_nom: pr.commune_nom, commune_insee: pr.commune_insee, parcelles_idu: pr.parcelles_idu, maj_le: pr.maj_le } : null,
      version: c.version,
      graphe: resumeGraphe(c.graphe),
      jobs: c.jobs.map((j) => ({ id: j.id, type: j.job_type, sous_type: j.sous_type ?? null, statut: j.statut, progression: j.progression ?? null, etape: j.etape ?? null, erreur: j.erreur ?? null, resultat_present: j.resultat_present ?? null, maj_le: j.maj_le ?? null })),
    };
  };
}
