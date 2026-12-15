// supabase/functions/copilot-chat/agent/chat-faisa-2.ts
// =============================================================
// CHAT-FAISA-2 (15/12/2026) — constats de production du 15/12 (Ascain, assiette AI0001 + AI0002, « 12 logements R+2,
// foncier 100 000 € », PLU zone UC : 7 m à l'égout ou à l'acrotère, 9 m en secteur UCa, emprise 40 %, mixité 60 % LLS).
//
//   1. GABARIT : « R+2 impossible à 7 m au faîtage », puis « je retiens 9 m (UCa, hypothèse) » sans preuve que la parcelle
//      soit en UCa, avec une SDP plafond à 2 niveaux. → hauteur LUE réappliquée à calculer_capacite (valeur plus
//      favorable du modèle refusée, point de mesure lu), lectures du gabarit (combles, étage réduit) calculées par le code
//      et jamais tranchées (capacite.ts, `gabarit_options`), bilan comparé à la capacité du tour, consigne.
//   2. CONTRÔLE DES CHIFFRES : la garde signalait « 1 700 €/m² » absent du texte affiché. Cause : elle lit TOUT le texte
//      rédigé du tour, y compris ce que le chat n'affiche pas — après un rapport parcellaire (get_etude_parcelle), le front
//      range tout ce qui précède « ## Ce qu'il faut retenir » dans l'annexe repliée, et y JETTE les lignes placées avant le
//      premier titre « ## » (phrases d'attente entre deux appels d'outils) ; la fiche ```mimmoza-3d``` est masquée.
//      → `texteAfficheParLeChat` reproduit ces règles du front ; la garde ne signale que ce qui y figure.
//   3. ZONAGE ABC : get_couts_construction appliquait la zone passée par le MODÈLE (« B2 » de mémoire) alors que le devis
//      disait B1. → la zone du modèle n'est plus transmise : le barème la résout depuis la commune (table zonage_abc).
//   4. NOMS D'OUTILS : « (get_dvf_comparables sur 10–15 km) » dans le texte. → remplacés par un libellé lisible, dans le
//      flux comme dans le message enregistré (`sansNomsOutils`, `filtreFluxNomsOutils`), plus la consigne.
//   5. MIXITÉ : question longue et répétée. → UNE question, en choix « Oui, 60 % (art. UC 2) / Autre taux »
//      (`questionMixite`) ; la garde MIXITE-LLS-1 est gardée (une part non lue ni écrite n'est jamais appliquée).
//
// Interrupteur COPILOT_CHAT_FAISA_2=actif (ÉTEINT par défaut : aucun de ces apports n'est appelé, comportement d'avant
// à l'octet). Module PUR (aucun réseau, aucune base, aucune horloge).
// =============================================================

import { chiffresDeLaSynthese, mesureDe, syntheseDuTour, type SortieDuTour } from './variantes-sources.ts';
import { HAUTEUR_ETAGE_M, OUTIL_CALCULER_CAPACITE } from './capacite.ts';
import { LANGUE_BLOC_CHOIX } from './choix.ts';
import type { ResultatOutil } from './types.ts';

export const INTERRUPTEUR_CHAT_FAISA_2 = 'COPILOT_CHAT_FAISA_2';

const lecteurEnv = (k: string): string | undefined => {
  try { return typeof Deno !== 'undefined' ? Deno.env.get(k) : undefined; } catch { return undefined; }
};
/** SEULE la valeur exacte « actif » allume CHAT-FAISA-2. */
export function chatFaisa2Actif(lire: (k: string) => string | undefined = lecteurEnv): boolean {
  return lire(INTERRUPTEUR_CHAT_FAISA_2) === 'actif';
}

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === 'object' && !Array.isArray(v) ? v as Json : {});
const nb = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const txt = (v: unknown, max = 120): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const fr = (v: number) => String(Math.round(v * 100) / 100).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

/* ───────────────────────── Consigne (prompt du tour, interrupteur allumé seulement) ───────────────────────── */

export const CONSIGNE_CHAT_FAISA_2 = [
  'CHAT-FAISA-2 — GABARIT, RÈGLES ET TEXTE AFFICHÉ.',
  '1. HAUTEUR : cite le point de mesure TEL QUE LU au règlement (égout, acrotère, faîtage). « 7 m à l’égout ou à l’acrotère » n’est jamais « 7 m au faîtage ». À l’égout, une toiture à pentes laisse des combles AU-DESSUS de la hauteur mesurée : un R+1 + combles, ou un niveau de plus à hauteur d’étage réduite, peuvent être étudiés — ce sont des LECTURES (gabarit_options du calcul de capacité), tu n’en retiens aucune à la place de l’utilisateur.',
  '2. RÈGLE PLUS FAVORABLE : tu ne retiens JAMAIS de toi-même une valeur d’un sous-secteur (« en secteur UCa : 9 m »), d’une dérogation ou d’une exception qui n’est pas établie pour la parcelle par un outil. Sinon : tu poses UNE question (« la parcelle est-elle en secteur UCa ? ») ou tu présentes les deux scénarios, chacun avec SA capacité. Un programme ne dépasse jamais la capacité du scénario dans lequel il est présenté : jamais un R+2 sur une surface de plancher calculée pour deux niveaux.',
  '3. ZONAGE ABC : la zone (Abis, A, B1, B2, C) se cite UNIQUEMENT depuis un outil (zonage ABC, barème des coûts de construction : « zone_abc ») ; jamais de mémoire, jamais deux zones différentes pour une même commune.',
  '4. TEXTE AFFICHÉ : n’écris jamais le nom technique d’un outil (identifiant avec tiret bas) ; dis ce qu’il fait (« comparables DVF », « lecture du règlement »).',
  '5. MIXITÉ SOCIALE : une part confirmée par l’utilisateur dans la conversation ne se redemande pas ; si le calcul la demande, pose UNIQUEMENT sa question (« question_unique ») et son bloc de choix est ajouté par le serveur : n’en écris pas d’autre.',
].join('\n');

/* ───────────────────────── 1. Gabarit : hauteur lue réappliquée à calculer_capacite ───────────────────────── */

/**
 * Hauteur LUE par la synthèse d'urbanisme du tour (zone de la parcelle ; une valeur de sous-secteur n'y figure pas).
 * Le modèle passe une valeur plus FAVORABLE (plus haute), ou un autre point de mesure pour la même valeur : la lecture
 * est réappliquée, et c'est dit (`note`). Aucune synthèse, ou valeur égale / plus prudente : entrée inchangée. Pure.
 */
export function hauteurLueAppliquee(input: Json, sorties: readonly SortieDuTour[]): { input: Json; note: string | null } {
  const d = syntheseDuTour({ sorties, textes_utilisateur: [] });
  if (!d) return { input, note: null };
  const h = chiffresDeLaSynthese(d).hauteur_max_m;
  if (!h || !(h.valeur > 0)) return { input, note: null };
  const lue = mesureDe(h.reference);
  const ref = [h.source.article, h.source.page !== null ? `p. ${h.source.page}` : null].filter(Boolean).join(', ');
  const passe = obj(input.hauteur_max_m);
  const v = nb(passe.valeur);
  const mesurePassee = txt(passe.mesure, 20);
  const regle = { valeur: h.valeur, mesure: lue, ...(h.source.article ? { article: h.source.article } : {}), ...(h.source.page !== null ? { page: String(h.source.page) } : {}) };
  if (v !== null && v > h.valeur + 1e-9) {
    // Réserve de la lecture qui cite cette valeur pour un AUTRE secteur (« Valeur d'un autre secteur (UCA), non applicable ici : 9 m »).
    const autre = (Array.isArray(h.reserves) ? h.reserves : []).find((r) => /autre secteur/i.test(r) && new RegExp(`(?<![\\d,])${fr(v)}\\s*m\\b`).test(r));
    return { input: { ...input, hauteur_max_m: regle },
      note: `Hauteur passée par l’assistant (${fr(v)} m) NON retenue : la hauteur lue au règlement pour la zone de la parcelle est ${fr(h.valeur)} m${h.mesure_citee ? ` (${h.mesure_citee})` : ''}${ref ? ` (${ref})` : ''}.${autre ? ` Lecture du règlement : « ${autre.slice(0, 160)} ».` : ''} Une valeur d’un sous-secteur ou d’une dérogation ne s’applique que si l’appartenance de la parcelle est établie : question à poser à l’utilisateur.` };
  }
  if (v !== null && Math.abs(v - h.valeur) <= 1e-9 && mesurePassee !== lue && lue !== 'non_precisee') {
    return { input: { ...input, hauteur_max_m: { ...passe, mesure: lue } },
      note: `Point de mesure de la hauteur repris du règlement : ${h.mesure_citee ?? lue}${ref ? ` (${ref})` : ''} (l’assistant avait passé « ${mesurePassee ?? 'aucun'} »).` };
  }
  if (v === null && !Object.keys(passe).length) return { input: { ...input, hauteur_max_m: regle }, note: `Hauteur lue au règlement appliquée : ${fr(h.valeur)} m${h.mesure_citee ? ` (${h.mesure_citee})` : ''}${ref ? ` (${ref})` : ''}.` };
  return { input, note: null };
}

/** Ajoute la note de provenance de la hauteur au résultat de calculer_capacite (citée telle quelle). Pure. */
export function avecNoteHauteur(r: ResultatOutil, note: string | null): ResultatOutil {
  if (!note || r.status !== 'ok') return r;
  const d = obj(r.data);
  return { ...r, data: { ...d, hauteur_retenue: note, consigne: `${typeof d.consigne === 'string' ? d.consigne : ''} Cite « hauteur_retenue » telle quelle.`.trim() } };
}

/**
 * Bilan programme (calculer_bilan_financier, `sdp_m2`) comparé à la DERNIÈRE capacité calculée dans le tour : SDP au-delà
 * du plafond en niveaux pleins → dit, avec la lecture du gabarit qui la permettrait (à confirmer par l'utilisateur), ou
 * incohérence si aucune ne la permet. Le bilan n'est pas réécrit. Pure.
 */
export function coherenceBilanCapacite(r: ResultatOutil, input: Json, sorties: readonly SortieDuTour[]): ResultatOutil {
  const sdp = nb(input.sdp_m2);
  if (sdp === null || r.status === 'error') return r;
  let cap: Json | null = null;
  for (let i = sorties.length - 1; i >= 0; i--) {
    const o = obj(sorties[i].output);
    if (sorties[i].name === OUTIL_CALCULER_CAPACITE && o.status === 'ok') { cap = obj(o.data); break; }
  }
  if (!cap) return r;
  const plafond = nb(cap.surface_plancher_brute_max_m2);
  if (plafond === null || sdp <= plafond + 0.5) return r;
  const gab = obj(cap.gabarit);
  const options = Array.isArray(obj(cap.gabarit_options).options) ? (obj(cap.gabarit_options).options as unknown[]).map(obj) : [];
  const permet = options.find((o) => o.code !== 'niveaux_pleins' && nb(o.surface_plancher_brute_m2) !== null && sdp <= nb(o.surface_plancher_brute_m2)! + 0.5);
  const texte = permet
    ? `Surface de plancher du bilan (${fr(sdp)} m²) au-delà du plafond en niveaux pleins (${fr(plafond)} m², ${txt(gab.gabarit_max, 40) ?? 'gabarit lu'}) : elle suppose la lecture « ${txt(permet.gabarit, 40)} » (${txt(permet.explication, 300)}), NON confirmée par l’utilisateur — présente ce bilan comme ce scénario, à côté de celui en niveaux pleins, ou pose la question.`
    : `INCOHÉRENT : surface de plancher du bilan (${fr(sdp)} m²) au-delà de la capacité calculée (${fr(plafond)} m², ${txt(gab.gabarit_max, 40) ?? 'gabarit lu'}${options.length ? ' ; aucune lecture du gabarit ne la permet' : ''}) — ne présente pas ce bilan comme réalisable sous la règle lue.`;
  const d = obj(r.data);
  return { ...r, data: { ...d, coherence_capacite: texte }, message: `${r.message ? `${r.message} ` : ''}Cite « coherence_capacite » telle quelle.` };
}

/* ───────────────────────── 2. Garde des chiffres : texte réellement affiché par le chat ───────────────────────── */

/** Titre de la synthèse qui suit un rapport parcellaire (même motif que CopilotMessage.tsx). */
const RE_RETENIR = /(^|\n)#{1,3}\s+Ce qu['’]il faut retenir\b/im;
/** Fiche ```mimmoza-3d``` (studio3d/jarvisDraft.ts, withoutJarvisDraft) : jamais affichée. */
const RE_BLOC_3D = /```mimmoza-3d\s*([\s\S]*?)```/gi;
const RE_BLOC_3D_OUVERT = /```mimmoza-3d[\s\S]*$/i;
const RE_MARQUEUR_BLOC = /<!--\s*bloc:[A-Za-z0-9_-]{1,40}\s*-->/g;

/** Le chat affiche-t-il le « dossier de parcelle » (parcelDossier.ts, buildParcelDossier) pour ces appels ? Pure. */
export function dossierParcelleAffiche(appels: ReadonlyArray<{ name: string; status?: string; output?: unknown }>): boolean {
  const etude = [...appels].reverse().find((a) => a.name === 'get_etude_parcelle' && a.status === 'success');
  return !!etude && Array.isArray(obj(obj(etude.output).data).evidences);
}

/**
 * Texte de la réponse tel que le CHAT l'affiche (CopilotMessage.tsx + rapportAnalyse.ts, structurerRapportFactuel) :
 *   · fiche ```mimmoza-3d``` et marqueurs `<!-- bloc:Bn -->` retirés ;
 *   · avec un dossier de parcelle et un titre « Ce qu'il faut retenir » (à 100 caractères au moins du début), la partie
 *     qui précède va dans l'annexe repliée, qui IGNORE les lignes placées avant son premier titre « ## ».
 * Ce texte ne sert qu'à la garde : il n'est ni enregistré ni diffusé. Pure.
 */
export function texteAfficheParLeChat(texte: string, appels: ReadonlyArray<{ name: string; status?: string; output?: unknown }>): string {
  let t = texte ?? '';
  if (dossierParcelleAffiche(appels)) {
    const m = RE_RETENIR.exec(t);
    if (m && m.index >= 100) {
      const coupe = m.index + m[1].length;
      const lignes = t.slice(0, coupe).split('\n');
      const i = lignes.findIndex((l) => /^##\s+(.+)$/.test(l.trim()));
      t = `${i < 0 ? '' : lignes.slice(i).join('\n')}\n${t.slice(coupe)}`;
    }
  }
  return t.replace(RE_BLOC_3D, '').replace(RE_BLOC_3D_OUVERT, '').replace(RE_MARQUEUR_BLOC, '');
}

/* ───────────────────────── 3. Zonage ABC : jamais la zone du modèle ───────────────────────── */

/**
 * Entrée de get_couts_construction sans `zone_abc` venue du modèle : le barème la résout depuis la commune (table
 * zonage_abc) ; sans commune, aucun coefficient de zone (neutre, dit par le barème). Pure.
 */
export function coutsSansZoneDuModele(input: Json): { input: Json; zoneModele: string | null } {
  const z = txt(input.zone_abc, 10);
  if (!z) return { input, zoneModele: null };
  const o = { ...input }; delete o.zone_abc;
  return { input: o, zoneModele: z };
}

/** Zone ABC appliquée par le barème rendue explicite (avec sa provenance) ; zone du modèle écartée, dite. Pure. */
export function avecZoneDuBareme(r: ResultatOutil, zoneModele: string | null): ResultatOutil {
  if (r.status !== 'ok') return r;
  const d = obj(r.data); const st = obj(d.stats);
  const zone = txt(st.zone_abc, 10);
  const source = txt(st.zone_source, 30);
  const texte = zone
    ? `Zone ABC appliquée par le barème : ${zone} (${source === 'zonage_abc' ? 'zonage ABC officiel de la commune' : source ?? 'source non précisée'}).`
    : 'Aucune zone ABC appliquée par le barème (commune non résolue) : coefficient de zone neutre.';
  return { ...r, data: { ...d, zone_abc: zone, zone_abc_texte: `${texte}${zoneModele && zoneModele !== zone ? ` La zone « ${zoneModele} » proposée par l’assistant n’a pas été utilisée.` : ''}`,
    consigne_zone: 'La zone ABC se cite UNIQUEMENT depuis « zone_abc » (ou un outil de zonage ABC) : jamais une autre, jamais de mémoire.' } };
}

/* ───────────────────────── 4. Noms d'outils : jamais dans le texte affiché ───────────────────────── */

const LIBELLES_OUTILS: Readonly<Record<string, string>> = {
  get_dvf_comparables: 'comparables DVF', get_parcel_plu: 'lecture du PLU', synthese_urbanisme: 'synthèse d’urbanisme',
  calculer_capacite: 'calcul de capacité', calculer_bilan_financier: 'bilan financier', comparer_trois_programmes: 'comparaison des programmes',
  get_couts_construction: 'barème des coûts de construction', get_couts_renovation: 'barème des coûts de rénovation', get_zonage_abc: 'zonage ABC',
  get_etude_marche: 'étude de marché', get_etude_parcelle: 'étude de la parcelle', get_parcelle_depuis_adresse: 'recherche de la parcelle',
  get_parcel_summary: 'fiche de la parcelle', get_risks_georisques: 'Géorisques', get_ppr_detail: 'plans de prévention des risques',
  get_loyers_reference: 'loyers de référence', get_taxes_locales: 'fiscalité locale', proposer_mission: 'proposition de mission',
  studio_preparer_3d: 'préparation de la 3D', studio_commande: 'commande du Studio', get_bilan_promoteur: 'bilan de l’opération',
  get_logement_social: 'données du logement social', get_contexte_commune: 'contexte de la commune', rechercher_parcelles: 'recherche de parcelles',
  get_zonage_plu: 'zonage du PLU', get_servitudes: 'servitudes', get_prescriptions_urbanisme: 'prescriptions d’urbanisme',
};
const PREFIXES = /^(?:get|calculer|lire|lancer|studio|action|outil)_/;

/** Libellé lisible d'un outil (table, sinon le nom sans préfixe ni tiret bas : « get_taxes_locales » → « taxes locales »). Pure. */
export function libelleOutil(nom: string): string {
  return LIBELLES_OUTILS[nom] ?? (nom.replace(PREFIXES, '').replace(/_/g, ' ').trim() || 'outil Mimmoza');
}

const RE_IDENT = /[A-Za-z0-9_]+/g;
/**
 * Texte sans nom technique d'outil : chaque identifiant ÉGAL à un nom de `noms` (mot entier) est remplacé par son
 * libellé (blocs de code compris : un nom d'outil n'y a pas sa place non plus). Transformation mot à mot : appliquée à des morceaux coupés
 * entre deux mots, elle donne le même texte qu'appliquée au tout (voir filtreFluxNomsOutils). Pure.
 */
export function sansNomsOutils(texte: string, noms: ReadonlySet<string>): string {
  if (!texte || !texte.includes('_')) return texte;
  return texte.replace(RE_IDENT, (m) => (m.includes('_') && noms.has(m) ? libelleOutil(m) : m));
}

/**
 * Émetteur filtrant pour le flux : retient la fin d'un jeton qui peut être le début d'un identifiant (lettres, chiffres,
 * tiret bas) jusqu'au jeton suivant, puis envoie le texte filtré. `vider()` envoie le reste (fin du tour).
 */
export function filtreFluxNomsOutils(envoyer: (delta: string) => void, noms: ReadonlySet<string>): { envoyer: (delta: string) => void; vider: () => void } {
  let retenu = '';
  return {
    envoyer: (delta: string) => {
      if (!delta) return;
      const t = retenu + delta;
      const m = /[A-Za-z0-9_]+$/.exec(t);
      const coupe = m ? m.index : t.length;
      retenu = t.slice(coupe);
      const sortie = t.slice(0, coupe);
      if (sortie) envoyer(sansNomsOutils(sortie, noms));
    },
    vider: () => { if (retenu) { const r = retenu; retenu = ''; envoyer(sansNomsOutils(r, noms)); } },
  };
}

/* ───────────────────────── 5. Mixité : une seule question, en choix ───────────────────────── */

/** Article de la mixité cité par la synthèse du tour (même lue « à vérifier ») pour la part `pct`, ou null. Pure. */
export function referenceMixiteDuTour(sorties: readonly SortieDuTour[], pct: number | null): string | null {
  const d = syntheseDuTour({ sorties, textes_utilisateur: [] });
  const m = obj(d?.mixite);
  if (m.cle !== 'mixite_sociale') return null;
  const p = nb(m.part_pct);
  if (pct !== null && p !== null && Math.abs(p - pct) > 1e-6) return null;
  const c = obj(m.citation);
  const a = txt(c.article, 30);
  return a ? (/^art/i.test(a) ? a.replace(/^article\s+/i, 'art. ') : `art. ${a}`) : null;
}

/**
 * Question unique de confirmation de la part de logements sociaux, et son bloc de choix (front : puces cliquables ;
 * la réponse « Mixité sociale : Oui, 60 % (art. UC 2) » contient la part, reconnue comme ÉCRITE par l'utilisateur). Pure.
 */
export function questionMixite(pct: number | null, nbLogements: number | null, reference: string | null): { question: string; bloc: string } {
  const valeur = pct !== null ? `${fr(pct)} %` : `${nbLogements ?? 0} logement(s) social(aux)`;
  const oui = `Oui, ${valeur}${reference ? ` (${reference})` : ''}`.slice(0, 60);
  const question = `Confirmez-vous la part de logements sociaux à retenir : ${valeur}${reference ? ` (${reference})` : ''} ?`;
  const bloc = '```' + LANGUE_BLOC_CHOIX + '\n' + JSON.stringify({
    v: 1, questions: [{ id: 'mixite', libelle: 'Mixité sociale', options: [oui, pct !== null ? 'Autre taux' : 'Autre nombre'], multiple: false }],
    libre: true, a_toi_de_choisir: false,
  }) + '\n```';
  return { question, bloc };
}

/** Rappel documentaire : hauteur d'étage de la convention (3 m), exposée pour les tests. */
export const HAUTEUR_ETAGE_CONVENTION_M = HAUTEUR_ETAGE_M;
