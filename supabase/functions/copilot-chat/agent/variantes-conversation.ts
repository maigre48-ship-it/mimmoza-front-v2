// supabase/functions/copilot-chat/agent/variantes-conversation.ts
// =============================================================
// FAISA-VARIANTES-2 (11/12/2026) — sources VÉRIFIÉES conservées pour la conversation, et valeurs déclarées RATTACHÉES
// à un champ explicite, pour `comparer_trois_programmes` (interrupteur COPILOT_VARIANTES_PROGRAMME ; éteint, rien ici
// n'est appelé).
//
// Point 1 (limite n° 1 de FAISA-VARIANTES-1 : « seules les sorties du tour en cours servent de sources ») : les sorties
// d'outils de LECTURE des tours précédents (synthèse d'urbanisme avec ses `chiffres`, contenances, marché, coûts) et le
// programme M06 d'une mission à la carte sont relus dans `copilot_tool_calls` — le mécanisme existant de rappel des
// données de la conversation (buildPriorToolResultsBlock) — avec leur DATE (`created_at`) et leur PARCELLE. Elles ne
// servent de sources que si elles ont moins de 24 h et portent sur la parcelle courante. Ce sont les sorties ÉCRITES PAR
// LE SERVEUR au moment de l'appel (jamais le texte du modèle, jamais le digest injecté dans le prompt, jamais une sortie
// de calcul qui recopie l'entrée) : aucune valeur réécrite par le modèle ne peut y entrer.
//
// Point 3 (limite n° 3 : « une valeur déclarée n'est rattachée à aucun champ ») : une valeur écrite par l'utilisateur
// n'est retenue que si elle est RATTACHÉE à son champ :
//   · par la réponse à la question STRUCTURÉE d'une mission à la carte en attente (M06 : hauteur ou niveaux ET emprise,
//     lireReglesDeclarees ; hauteur seule, lireHauteurSaisie ; M13 : prix HT du neuf, lirePrixSaisi), ou par la carte
//     « répondre » de cette question ;
//   · sinon, par le libellé du champ écrit AU CONTACT de la valeur, dans la même proposition (« 40 % d’emprise »,
//     « emprise au sol : 40 % », « le terrain est proposé à 400 000 € ») ; une valeur qui suit un autre nombre ou qui
//     n'a aucun libellé n'est rattachée à rien.
// Une valeur écrite avec son unité mais SANS champ est refusée, avec une explication (jamais devinée : « 40 % de LLS »
// n'est pas une emprise).
// Module PUR, sauf `lireSourcesConversation` (lecture seule, bornée, jamais bloquante).
// =============================================================
import {
  CHAMP_HAUTEUR_SAISIE, CHAMP_PRIX_SAISI, CHAMP_REGLES_DECLAREES, lireHauteurSaisie, lirePrixSaisi, lireReglesDeclarees, reponseDeLaCarte,
  type HauteurSaisie, type ReglesDeclarees,
} from './mission-carte-saisie.ts';

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === 'object' && !Array.isArray(v) ? v as Json : {});
const fini = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/* ───────────────────────── Point 1 : sources conservées ───────────────────────── */

/** Durée de validité d'une source d'un tour précédent. */
export const VALIDITE_SOURCES_MS = 24 * 3600 * 1000;
/** Outils relus : ceux de LECTURE (même liste que OUTILS_DE_LECTURE de variantes-sources.ts) et la mission à la carte (M06, question en attente). */
export const OUTILS_SOURCES_CONVERSATION: readonly string[] = [
  'synthese_urbanisme', 'get_parcel_plu', 'get_parcel_summary', 'get_parcelle_depuis_adresse',
  'get_etude_marche', 'get_dvf_comparables', 'get_couts_construction', 'mission_carte',
];
/** Nombre de lignes relues au plus (les plus récentes). */
export const LIGNES_CONVERSATION_MAX = 40;

/** Ligne de `copilot_tool_calls`, telle qu'écrite par le serveur. */
export interface LigneConservee { readonly name: string; readonly input: unknown; readonly output: unknown; readonly cree_le: string }
/** Posé par le serveur dans les sources de l'outil (jamais par le modèle). */
export interface SourcesConversation { readonly lignes: readonly LigneConservee[]; readonly maintenant: string }
/** Sortie d'un tour précédent retenue comme source : date et parcelle. */
export interface SortieConservee { readonly name: string; readonly output: unknown; readonly date: string; readonly parcelle: string | null }
export interface SourceNonReprise { readonly outil: string; readonly date: string; readonly raison: string }
/** Question structurée d'une mission à la carte en attente de réponse (M06 ou M13). */
export interface QuestionEnAttente { readonly module: string; readonly champ: string; readonly date: string }
export interface Conservation {
  readonly retenues: SortieConservee[];
  readonly non_reprises: SourceNonReprise[];
  readonly parcelle_courante: string | null;
  /** Programme M06 d'une mission (projet_mission) de la parcelle courante, de moins de 24 h. */
  readonly programme_m06: { readonly sdp_m2: number; readonly logements: number | null; readonly surface_terrain_m2: number | null; readonly date: string; readonly parcelle: string } | null;
  readonly question_en_attente: QuestionEnAttente | null;
}

const RE_IDU = /^\d{5}[0-9A-Z]{3}[0-9A-Z]{2}\d{4}$/;
const idu = (v: unknown): string | null => (typeof v === 'string' && RE_IDU.test(v.trim().toUpperCase()) ? v.trim().toUpperCase() : null);

/** Parcelle(s) portée(s) par une sortie ou son entrée (chemins connus seulement ; jamais une parcelle voisine citée en passant). */
export function parcellesDeLaLigne(name: string, input: unknown, output: unknown): string[] {
  const d = obj(obj(output).data), i = obj(input);
  const out = new Set<string>();
  const ajouter = (v: unknown) => { const x = idu(v); if (x) out.add(x); };
  if (name === 'mission_carte') { ajouter(obj(obj(d.projet_mission).parcelle).idu); return [...out]; }
  ajouter(obj(d.parcelle).idu); ajouter(d.idu);
  if (Array.isArray(d.parcelles)) for (const p of d.parcelles) ajouter(obj(p).idu);
  for (const k of ['idu', 'parcel_id', 'parcelle_id', 'parcelle', 'id_parcelle']) ajouter(i[k]);
  for (const k of ['idus', 'parcel_ids', 'parcelles']) if (Array.isArray(i[k])) for (const p of i[k] as unknown[]) ajouter(p);
  return [...out];
}

/** Références de parcelle écrites par l'utilisateur : identifiant complet (14 caractères) ou « parcelle AP 350 ». */
export function parcellesDuTexte(t: string): { completes: string[]; partielles: string[] } {
  const completes = [...new Set([...t.toUpperCase().matchAll(/\b(\d{5}[0-9A-Z]{3}[0-9A-Z]{2}\d{4})\b/g)].map((m) => m[1]))];
  const partielles = [...new Set([...t.matchAll(/\bparcelles?\s+(?:cadastrales?\s+)?(?:n°\s*|numéro\s+)?([A-Z]{1,2})\s?0*(\d{1,4})\b/gi)]
    .map((m) => `${m[1].toUpperCase().padStart(2, '0')}${m[2].padStart(4, '0')}`))];
  return { completes, partielles };
}
/** Le message donne-t-il une adresse (numéro + voie) ? Alors seule une lecture du tour peut confirmer la parcelle. */
export const RE_ADRESSE = /\b\d{1,4}\s*(?:bis|ter)?\s*,?\s*(?:rue|avenue|av\.|boulevard|bd|chemin|route|impasse|all[ée]e|place|quai|cours|lotissement|lieu-dit)\b/i;

/** Date lisible d'une source, heure de Paris (« 11/12/2026 à 10 h 42 »). PUR (Intl). */
export function dateSource(iso: string): string {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return iso;
  const p = Object.fromEntries(new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.day}/${p.month}/${p.year} à ${p.hour} h ${p.minute}`;
}

/**
 * Tri des lignes relues (PUR, déterministe) : retient les sorties « ok » de moins de 24 h dont la parcelle est la parcelle
 * courante ; liste les autres avec leur raison. Parcelle courante : celle d'une lecture DU TOUR si elle existe, sinon celle
 * écrite par l'utilisateur dans son dernier message, sinon la dernière parcelle lue dans la conversation. Un dernier
 * message qui donne une adresse sans lecture au tour → aucune source reprise (parcelle non confirmée).
 */
/**
 * CHAT-FAISA-2 — assiette désignée par l'utilisateur dans la conversation : le DERNIER message qui cite des parcelles en
 * cite au moins deux avec le mot « assiette » / « unité foncière » (« l'assiette AI0001+AI0002 »). Références courtes
 * (« AI0001 », 6 caractères), triées ; null sinon (un message plus récent qui cite d'autres parcelles sans « assiette »
 * l'emporte). Pure.
 */
export function assietteDesTextes(textes: readonly string[]): string[] | null {
  for (let i = textes.length - 1; i >= 0; i--) {
    const t = textes[i] ?? '';
    const refs = [...new Set([
      ...[...t.toUpperCase().matchAll(/\b\d{5}[0-9A-Z]{3}([0-9A-Z]{2}\d{4})\b/g)].map((m) => m[1]),
      ...[...t.matchAll(/(?<![0-9A-Za-z])([A-Z]{1,2})\s?(\d{4})(?![0-9A-Za-z])/g)].map((m) => `${m[1].padStart(2, '0')}${m[2]}`),
      ...parcellesDuTexte(t).partielles,
    ])];
    if (!refs.length) continue;
    return refs.length >= 2 && /assiette|unit[ée]\s+fonci[èe]re/i.test(t) ? refs.sort() : null;
  }
  return null;
}

export function trierSourcesConversation(
  c: SourcesConversation,
  sortiesDuTour: readonly { name: string; output: unknown }[],
  textesUtilisateur: readonly string[],
  /** CHAT-FAISA-2 (absent : comportement d'avant) : assiette de la conversation — ses parcelles ne sont pas « une autre parcelle ». */
  opts: { assiette?: readonly string[] | null } = {},
): Conservation {
  const assiette = opts.assiette && opts.assiette.length >= 2 ? opts.assiette : null;
  const dansAssiette = (p: string | null): boolean => !!assiette && !!p && p.replace(/^\?/, '').split('+').every((x) => assiette.includes(x.slice(-6)));
  const maintenant = new Date(c.maintenant).getTime();
  // Seuls les outils listés comptent : une sortie de calcul (qui recopie l'entrée du modèle) n'est jamais relue.
  const lignes = [...c.lignes].filter((l) => typeof l.name === 'string' && OUTILS_SOURCES_CONVERSATION.includes(l.name) && typeof l.cree_le === 'string')
    .sort((a, b) => new Date(a.cree_le).getTime() - new Date(b.cree_le).getTime());
  // Parcelle « en vigueur » au moment de chaque ligne (une étude de marché porte sur la parcelle étudiée à ce moment-là).
  let enVigueur: string | null = null;
  const datees = lignes.map((l) => {
    const p = parcellesDeLaLigne(l.name, l.input, l.output);
    if (p.length === 1) enVigueur = p[0]; else if (p.length > 1) enVigueur = [...p].sort().join('+');
    return { l, parcelle: p.length === 0 ? enVigueur : p.length === 1 ? p[0] : [...p].sort().join('+') };
  });
  const dernierTexte = [...textesUtilisateur].reverse().find((t) => t.trim()) ?? '';
  const tour = sortiesDuTour.flatMap((s) => parcellesDeLaLigne(s.name, null, s.output));
  const ecrites = parcellesDuTexte(dernierTexte);
  let courante: string | null = null; let raisonSansParcelle: string | null = null;
  if (tour.length) courante = tour.length === 1 ? tour[0] : [...new Set(tour)].sort().join('+');
  else if (ecrites.completes.length) courante = [...ecrites.completes].sort().join('+');
  else if (ecrites.partielles.length) {
    const derniere = enVigueur as string | null;
    courante = derniere && derniere.split('+').some((x) => ecrites.partielles.includes(x.slice(-6))) ? derniere : `?${ecrites.partielles.join('+')}`;
  } else if (RE_ADRESSE.test(dernierTexte)) raisonSansParcelle = 'adresse écrite au dernier message sans lecture de parcelle au tour : parcelle non confirmée';
  else courante = enVigueur;

  const retenues: SortieConservee[] = []; const nonReprises: SourceNonReprise[] = [];
  let question: QuestionEnAttente | null = null; let programme: Conservation['programme_m06'] = null;
  for (const { l, parcelle } of datees) {
    const t = new Date(l.cree_le).getTime();
    const o = obj(l.output);
    const raison = !Number.isFinite(t) ? 'date illisible'
      : t > maintenant + 5 * 60_000 ? 'date postérieure à la demande'
      : maintenant - t > VALIDITE_SOURCES_MS ? `données périmées (plus de 24 h)`
      : o.status !== 'ok' ? 'sortie en erreur'
      : raisonSansParcelle ? raisonSansParcelle
      : parcelle === null ? 'parcelle non identifiée'
      : (courante === null || parcelle !== courante) && !(dansAssiette(parcelle) && (courante === null || dansAssiette(courante))) ? `autre parcelle (${parcelle}${courante ? `, parcelle courante ${courante.replace(/^\?/, '')}` : ''})`
      : null;
    if (l.name === 'mission_carte') {
      // La DERNIÈRE mission de moins de 24 h dit si une question structurée attend une réponse (une mission reprise ne l'est plus).
      const d = obj(o.data); const sa = obj(d.saisie);
      const fraiche = Number.isFinite(t) && t <= maintenant + 5 * 60_000 && maintenant - t <= VALIDITE_SOURCES_MS && o.status === 'ok';
      if (fraiche) question = d.en_attente === true && typeof sa.champ === 'string' && typeof sa.module === 'string' ? { module: sa.module, champ: sa.champ, date: l.cree_le } : null;
      const pm = obj(d.projet_mission); const prog = obj(pm.programme);
      if (!fini(prog.sdp_m2) || prog.sdp_m2 <= 0) continue;
      if (raison === null && parcelle) {
        programme = { sdp_m2: prog.sdp_m2, logements: fini(prog.logements) ? prog.logements : null, surface_terrain_m2: fini(obj(pm.parcelle).surfaceM2) ? obj(pm.parcelle).surfaceM2 as number : null, date: l.cree_le, parcelle };
      } else nonReprises.push({ outil: 'mission_carte (programme M06)', date: l.cree_le, raison: raison ?? 'parcelle non identifiée' });
      continue;
    }
    if (raison === null) retenues.push({ name: l.name, output: l.output, date: l.cree_le, parcelle });
    else nonReprises.push({ outil: l.name, date: l.cree_le, raison });
  }
  return { retenues, non_reprises: nonReprises, parcelle_courante: courante && !courante.startsWith('?') ? courante : null, programme_m06: programme, question_en_attente: question };
}

/** Port minimal (client Supabase) : lecture seule. */
// deno-lint-ignore no-explicit-any
export interface PortLecture { from(t: string): any } // eslint-disable-line @typescript-eslint/no-explicit-any

/**
 * Lecture des sorties d'outils de la conversation (`copilot_tool_calls`, écrites par saveAssistantMessage avec la sortie
 * PUBLIQUE de l'outil). Bornée (40 lignes, outils listés, appels réussis, propriétaire), jamais bloquante : en cas d'échec
 * ou sans conversation, aucune ligne (le comportement est alors celui de FAISA-VARIANTES-1 : sources du tour seules).
 */
export async function lireSourcesConversation(db: PortLecture, conversationId: string | null, userId: string | null, maintenant: Date): Promise<SourcesConversation> {
  const vide: SourcesConversation = { lignes: [], maintenant: maintenant.toISOString() };
  if (!conversationId || !userId) return vide;
  try {
    const { data, error } = await db.from('copilot_tool_calls')
      .select('tool_name, tool_input, tool_output, status, created_at')
      .eq('conversation_id', conversationId).eq('user_id', userId)
      .in('tool_name', [...OUTILS_SOURCES_CONVERSATION]).in('status', ['success', 'ok'])
      .order('created_at', { ascending: false }).limit(LIGNES_CONVERSATION_MAX);
    if (error || !Array.isArray(data)) return vide;
    return {
      maintenant: vide.maintenant,
      lignes: (data as Json[]).filter((r) => typeof r.tool_name === 'string' && typeof r.created_at === 'string')
        .map((r) => ({ name: r.tool_name as string, input: r.tool_input ?? null, output: r.tool_output ?? null, cree_le: r.created_at as string })),
    };
  } catch {
    return vide;
  }
}

/* ───────────────────────── Point 3 : valeurs rattachées à un champ ───────────────────────── */

export type ChampDeclarable =
  | 'surface_terrain_m2' | 'hauteur_max_m' | 'niveaux_max' | 'emprise_sol_max_pct' | 'pleine_terre_min_pct'
  | 'stationnement' | 'stationnement.places_par_logement_social' | 'stationnement.visiteurs_une_place_pour_n_logements'
  | 'mixite_sociale' | 'mixite_sociale.a_partir_de_logements'
  | 'prix_vente_neuf_eur_m2' | 'foncier_eur' | 'cout_travaux_eur_m2_sdp' | 'prix_lls_eur_m2_ht' | 'marge_cible_pct';

/** Une valeur rattachée : le champ, la valeur, et comment (question structurée ou libellé écrit). */
export interface ValeurRattachee { readonly champ: ChampDeclarable; readonly valeur: number; readonly par: string }

const NB = String.raw`(\d{1,3}(?:[    ]\d{3})+|\d+)(?:[.,](\d+))?`;
const nombre = (m: RegExpMatchArray) => Number(`${m[1].replace(/[    ]/g, '')}${m[2] ? `.${m[2]}` : ''}`);
type Unite = 'm' | 'm2' | 'pct' | 'eur' | 'places' | 'logements';
const UNITE: Readonly<Record<Unite, RegExp>> = {
  m: new RegExp(`${NB}\\s*(?:m(?![²2a-zà-ü])|m[eè]tres?(?!\\s*carr))`, 'gi'),
  m2: new RegExp(`${NB}\\s*(?:m²|m2\\b|m[eè]tres?\\s*carr[ée]s?)`, 'gi'),
  pct: new RegExp(`${NB}\\s*(?:%|pour\\s?cent)`, 'gi'),
  eur: new RegExp(`${NB}\\s*(k\\s?€|k\\s?euros?|m\\s?€|millions?(?:\\s*d['’]\\s*euros?)?|€|euros?)`, 'gi'),
  places: new RegExp(`${NB}\\s*places?`, 'gi'),
  logements: new RegExp(`${NB}\\s*logements?`, 'gi'),
};
/** « €/m² », « € HT/m² », « € le m² », « euros par m² » : prix unitaire. */
const PAR_M2 = /^\s*(?:HT\s*|TTC\s*)?(?:\/\s*m(?:²|2)|(?:le|du|par)\s+m(?:²|2)|(?:le|du|par)\s+m[eè]tre\s+carr[ée])(?:\s*(?:HT|TTC|habitable|SDP|SHAB|de\s+SDP|de\s+surface\s+habitable))?/i;

interface Libelle { readonly champ: ChampDeclarable; readonly unite: Unite; readonly re: RegExp; readonly parM2?: boolean; readonly exclu?: RegExp }
/** Libellés de champ (sans accent, minuscules) ; `exclu` : mots qui annulent le libellé (« surface de plancher » n'est pas le terrain). */
const LIBELLES: readonly Libelle[] = [
  { champ: 'hauteur_max_m', unite: 'm', re: /hauteur|haut\b|egout|faitage|acrotere/ },
  { champ: 'emprise_sol_max_pct', unite: 'pct', re: /emprise|\bces\b|coefficient d.emprise/ },
  { champ: 'pleine_terre_min_pct', unite: 'pct', re: /pleine terre|espaces? verts?|espaces? libres?|vegetalis|permeable/ },
  { champ: 'mixite_sociale', unite: 'pct', re: /logements? sociaux|locatifs? sociaux|logement social|\blls\b|mixite|\bsrus?\b|sociaux|social/ },
  { champ: 'marge_cible_pct', unite: 'pct', re: /\bmarge/ },
  { champ: 'surface_terrain_m2', unite: 'm2', re: /terrain|parcelle|superficie|contenance|surface/, exclu: /plancher|habitable|\bsdp\b|\bshab\b|emprise|vendable|batie?\b|construite?/ },
  { champ: 'stationnement.places_par_logement_social', unite: 'places', re: /^(?:par )?(?:logement social|logements sociaux|lls\b)/ },
  { champ: 'stationnement', unite: 'places', re: /^(?:par )?logement(?! social)(?!s sociaux)/ },
  { champ: 'stationnement.visiteurs_une_place_pour_n_logements', unite: 'logements', re: /visiteurs?[^0-9.;!?\n]{0,25}pour/ },
  { champ: 'mixite_sociale.a_partir_de_logements', unite: 'logements', re: /a partir d|au-?dela d|au dela d|\bdes\b/ },
  { champ: 'prix_vente_neuf_eur_m2', unite: 'eur', parM2: true, re: /vente|vend|prix de vente|neuf|commercialis/ },
  { champ: 'cout_travaux_eur_m2_sdp', unite: 'eur', parM2: true, re: /cout|construction|travaux|batir|construire/ },
  { champ: 'prix_lls_eur_m2_ht', unite: 'eur', parM2: true, re: /bailleur|\blls\b|social|sociaux/ },
  { champ: 'foncier_eur', unite: 'eur', parM2: false, re: /terrain|foncier|fonciere|acquisition|achat|parcelle/ },
];
const sansAccent = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[’']/g, '\'');
/** Libellé juste après la valeur (« 40 % d’emprise », « 2 places par logement », « 5 500 €/m² en vente »). */
const APRES = /^\s*(?:de la |de l'|du |des |de |d'|en |a la |au |pour la |pour le |pour |sur la |sur le |par )?/;

/**
 * Valeurs RATTACHÉES par libellé dans un texte (PUR). Pour chaque nombre écrit avec une unité, le champ est celui dont le
 * libellé suit immédiatement la valeur, sinon celui dont le libellé la précède dans la même proposition, sans autre nombre
 * entre les deux (60 caractères au plus). Le plus proche l'emporte ; aucun libellé → aucun champ.
 */
export function valeursParLibelle(t: string): ValeurRattachee[] {
  const out: ValeurRattachee[] = [];
  const texte = t.slice(0, 50_000);
  const bas = sansAccent(texte);
  for (const unite of Object.keys(UNITE) as Unite[]) {
    for (const m of texte.matchAll(UNITE[unite])) {
      const debut = m.index ?? 0, fin = debut + m[0].length;
      let v = nombre(m);
      if (unite === 'eur') { const suf = (m[3] ?? '').toLowerCase(); if (suf.startsWith('k')) v *= 1_000; else if (suf.startsWith('m')) v *= 1_000_000; }
      if (!Number.isFinite(v)) continue;
      const suite = texte.slice(fin, fin + 80);
      const parM2 = unite === 'eur' && PAR_M2.test(suite);
      const apresBrut = sansAccent(unite === 'eur' ? suite.replace(PAR_M2, '') : suite);
      // Après : dans la même proposition, avant tout autre nombre.
      const apres = apresBrut.replace(APRES, '').split(/[,;.!?\n]|\d/)[0];
      const avantBrut = bas.slice(Math.max(0, debut - 60), debut);
      const coupe = Math.max(avantBrut.lastIndexOf('.'), avantBrut.lastIndexOf(';'), avantBrut.lastIndexOf('!'), avantBrut.lastIndexOf('?'), avantBrut.lastIndexOf('\n'), avantBrut.lastIndexOf(','));
      const avant = avantBrut.slice(coupe + 1);
      let choix: { champ: ChampDeclarable; distance: number } | null = null;
      for (const l of LIBELLES) {
        if (l.unite !== unite) continue;
        if (l.parM2 !== undefined && l.parM2 !== parM2) continue;
        // Après : le libellé commence la suite (au plus deux mots de liaison).
        const ma = l.re.exec(apres.slice(0, 40));
        if (ma && ma.index <= 12 && !(l.exclu && l.exclu.test(apres.slice(0, ma.index + ma[0].length + 25)))) {
          const d = ma.index;
          if (!choix || d < choix.distance) choix = { champ: l.champ, distance: d };
          continue;
        }
        // Avant : dernier libellé de la proposition, sans chiffre entre lui et la valeur.
        let dernier: RegExpExecArray | null = null;
        const re = new RegExp(l.re.source, 'g');
        for (let x = re.exec(avant); x; x = re.exec(avant)) { dernier = x; if (x[0].length === 0) re.lastIndex++; }
        if (!dernier) continue;
        const entre = avant.slice(dernier.index + dernier[0].length);
        if (/\d/.test(entre)) continue;
        if (l.exclu && l.exclu.test(avant.slice(dernier.index))) continue;
        const d = 100 + entre.length;
        if (!choix || d < choix.distance) choix = { champ: l.champ, distance: d };
      }
      if (choix) out.push({ champ: choix.champ, valeur: v, par: `libellé écrit par l’utilisateur (« ${texte.slice(Math.max(0, debut - 40), Math.min(texte.length, fin + 30)).replace(/\s+/g, ' ').trim()} »)` });
    }
  }
  // « R+2 » et « 3 niveaux » : le champ est l'unité elle-même.
  for (const m of texte.matchAll(/\bR\s*\+\s*(\d{1,2})\b/gi)) out.push({ champ: 'niveaux_max', valeur: Number(m[1]) + 1, par: `gabarit écrit par l’utilisateur (« ${m[0]} »)` });
  for (const m of texte.matchAll(/\b(\d{1,2})\s*niveaux?\b/gi)) out.push({ champ: 'niveaux_max', valeur: Number(m[1]), par: `nombre de niveaux écrit par l’utilisateur (« ${m[0]} »)` });
  return out;
}

const niveauxExplicites = (h: HauteurSaisie): boolean => !/niveau\(x\) de \d/.test(h.lu);
function depuisRegles(r: ReglesDeclarees | HauteurSaisie | null, par: string): ValeurRattachee[] {
  if (!r) return [];
  const h: HauteurSaisie | null = 'niveaux' in r ? r : r.inconnu ? null : r.hauteur;
  const out: ValeurRattachee[] = [];
  if (h?.hauteurM !== null && h?.hauteurM !== undefined) out.push({ champ: 'hauteur_max_m', valeur: h.hauteurM, par });
  if (h && niveauxExplicites(h)) out.push({ champ: 'niveaux_max', valeur: h.niveaux, par });
  if (!('niveaux' in r) && !r.inconnu && r.emprise.pct !== null) out.push({ champ: 'emprise_sol_max_pct', valeur: r.emprise.pct, par });
  return out;
}

/**
 * Toutes les valeurs rattachées des messages de l'utilisateur (PUR) : réponses aux questions structurées (question en
 * attente → dernier message ; carte « répondre » → tout message), puis libellés écrits.
 */
export function valeursRattachees(textes: readonly string[], question: QuestionEnAttente | null): ValeurRattachee[] {
  const out: ValeurRattachee[] = [];
  const dernier = [...textes].reverse().find((t) => t.trim()) ?? '';
  const parQuestion = (champ: string, texte: string, origine: string): ValeurRattachee[] => {
    if (champ === CHAMP_REGLES_DECLAREES) return depuisRegles(lireReglesDeclarees(texte), `réponse à la question structurée de M06 (${origine})`);
    if (champ === CHAMP_HAUTEUR_SAISIE) return depuisRegles(lireHauteurSaisie(texte), `réponse à la question structurée de M06 (${origine})`);
    if (champ === CHAMP_PRIX_SAISI) { const p = lirePrixSaisi(texte); return p !== null ? [{ champ: 'prix_vente_neuf_eur_m2', valeur: p, par: `réponse à la question structurée du prix HT du neuf (${origine})` }] : []; }
    return [];
  };
  if (question) out.push(...parQuestion(question.champ, dernier, 'message'));
  for (const t of textes) {
    // Carte « répondre » de la question : le champ est celui de la carte, la valeur est lue par le serveur (valeurDuChamp).
    const carte = reponseDeLaCarte(t);
    if (!carte || carte.valeur === null) continue;
    const par = carte.champ === CHAMP_PRIX_SAISI ? 'réponse à la question structurée du prix HT du neuf (carte)' : 'réponse à la question structurée de M06 (carte)';
    if (carte.champ === CHAMP_PRIX_SAISI && typeof carte.valeur === 'number') out.push({ champ: 'prix_vente_neuf_eur_m2', valeur: carte.valeur, par });
    else if ((carte.champ === CHAMP_REGLES_DECLAREES || carte.champ === CHAMP_HAUTEUR_SAISIE) && typeof carte.valeur === 'object') out.push(...depuisRegles(carte.valeur as ReglesDeclarees | HauteurSaisie, par));
  }
  for (const t of textes) if (!t.includes('```mimmoza-')) out.push(...valeursParLibelle(t));
  return out;
}
