// src/spaces/copilot/rendu/cartePlan.ts
// =============================================================================
// Intégration MPP 2 — carte « plan reconnu » (outil analyser_plan, import de plans du Studio). Module PUR (node --test).
//
// Source : la clé `mimmoza_plan` de la SORTIE de l'outil (Edge import-plans-v1 : donneesCarte du module importPlans),
// persistée dans copilot_tool_calls — jamais le texte du modèle (qui ne la voit pas). Le contrat `apercu_plan` des
// blocs exige un fichier PNG/SVG d'un seau du projet ; la carte d'un plan déposé n'en a pas (SVG calculé à la volée)
// et porte en plus les incertitudes et les questions : d'où ce composant dédié, validé ici sans confiance.
// Le SVG est affiché par <img src="data:image/svg+xml…"> (aucun script exécuté) ET refusé s'il contient script,
// gestionnaire d'événement, lien externe ou foreignObject.
// =============================================================================

export type NatureValeur = 'mesure' | 'lu' | 'deduit' | 'hypothese';
export interface PieceCarte {
  readonly nom: string | null; readonly surface: number | null; readonly nature: NatureValeur | null; readonly isolee: boolean;
  /** RELECTURE-PLANS-2 : identifiant de la pièce dans la lecture (stable pour un même fichier relu avec les mêmes réponses) ; absent des cartes plus anciennes. */
  readonly id?: string | null;
}
export interface NiveauCarte {
  readonly id: string; readonly libelle: string; readonly murs: number; readonly ouvertures: number;
  /** RELECTURE-PLANS-2 : page du document (PDF) d'où vient le niveau ; null ou absente si elle n'est pas connue. */
  readonly page?: number | null;
  readonly hauteurSousPlafond: { readonly valeur: number | null; readonly nature: NatureValeur | null } | null;
  readonly pieces: readonly PieceCarte[]; readonly svg: string | null;
}
export interface QuestionCarte { readonly id: string; readonly priorite: string; readonly question: string; readonly choix: readonly string[]; readonly proposition: string | null }
export interface CartePlan {
  readonly statut: 'exploitable' | 'partiel' | 'non-exploitable';
  readonly fichier: string; readonly resume: string;
  readonly echelle: { readonly valeur: number | null; readonly nature: NatureValeur | null } | null;
  readonly nombreNiveaux: number | null;
  readonly niveaux: readonly NiveauCarte[];
  readonly incertitudes: readonly { readonly gravite: string; readonly message: string }[];
  readonly incertitudesEnPlus: number;
  readonly questions: readonly QuestionCarte[];
  readonly questionsEnPlus: number;
  /** LECTURE-PLANS-10 : planche reconnue comme PLAN DE MASSE (clé `masse` de donneesCarte) ; absente sinon. */
  readonly masse?: MasseCarte;
}
/** LECTURE-PLANS-10 — résumé d'un plan de masse (forme `carteMasse` du module importPlans du Studio). */
export interface MasseCarte {
  readonly indices: readonly string[];
  readonly limiteSite: number | null;
  readonly empriseBatieTotale: number | null;
  /** `niveauxRepondus` (LECTURE-PLANS-11) : réponse de l'utilisateur pour ce bâtiment, quand les niveaux ne sont pas lus. */
  readonly emprises: readonly { readonly surface: number | null; readonly niveauxHorsSol: number | null; readonly niveauxRepondus?: number }[];
  /** Espaces extérieurs : surface ÉCRITE sur le plan, ou aire mesurée (`surface`) pour une aire dallée sans étiquette. */
  readonly espacesExterieurs: readonly { readonly code: string | null; readonly nom: string | null; readonly surfaceEcrite: number | null; readonly surface: number | null; readonly isole: boolean }[];
  readonly espacesExterieursEnPlus: number;
  readonly locauxEtiquetes: { readonly nombre: number; readonly sommeEcrite: number | null };
  readonly niveauxEtHauteurs: readonly { readonly genre: 'niveau' | 'altitude-ngf' | 'hauteur'; readonly texte: string; readonly emprise: number | null }[];
  readonly acces: readonly { readonly texte: string; readonly nature: string }[];
}

const MAX_SVG = 300_000;
const NATURES: readonly NatureValeur[] = ['mesure', 'lu', 'deduit', 'hypothese'];
type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj | null => (v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : null);
/** Caractère de contrôle (hors tabulation, saut de ligne, retour chariot). */
const controle = (s: string): boolean => { for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); if (c < 32 && c !== 9 && c !== 10 && c !== 13) return true; } return false; };
const txt = (v: unknown, max: number): string | null => (typeof v === 'string' && v.length <= max && !controle(v) ? v : null);
const nb = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const ent = (v: unknown, max: number): number => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max ? v : 0);
const nature = (v: unknown): NatureValeur | null => (NATURES.includes(v as NatureValeur) ? v as NatureValeur : null);

/** SVG sûr : un seul élément <svg> racine, sans script, gestionnaire, lien ni objet étranger. */
export function svgSur(v: unknown): string | null {
  if (typeof v !== 'string' || v.length > MAX_SVG) return null;
  const s = v.trim();
  if (!/^<svg[\s>]/i.test(s) || !/<\/svg>$/i.test(s)) return null;
  if (/<\s*(script|foreignObject|iframe|object|embed|image|use|a)\b/i.test(s)) return null;
  if (/\son[a-z]+\s*=/i.test(s) || /(href|src)\s*=/i.test(s) || /javascript:|url\s*\(/i.test(s)) return null;
  return s;
}

export const svgEnDataUrl = (svg: string): string => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

const GENRES_HAUTEUR = ['niveau', 'altitude-ngf', 'hauteur'] as const;
/** LECTURE-PLANS-10 : valide la clé `masse` (bornée) ; null si elle est absente ou illisible (la carte reste valide). */
export function validerMasseCarte(brut: unknown): MasseCarte | null {
  const m = obj(brut);
  if (!m) return null;
  const liste = (v: unknown, max: number): Obj[] => (Array.isArray(v) ? v.slice(0, max).map(obj).filter((x): x is Obj => !!x) : []);
  const loc = obj(m['locauxEtiquetes']);
  return {
    indices: (Array.isArray(m['indices']) ? m['indices'].slice(0, 20) : []).map((x) => txt(x, 300)).filter((x): x is string => !!x),
    limiteSite: nb(m['limiteSite']), empriseBatieTotale: nb(m['empriseBatieTotale']),
    emprises: liste(m['emprises'], 20).map((e) => ({ surface: nb(e['surface']), niveauxHorsSol: nb(e['niveauxHorsSol']), ...(nb(e['niveauxRepondus']) !== null ? { niveauxRepondus: nb(e['niveauxRepondus'])! } : {}) })),
    espacesExterieurs: liste(m['espacesExterieurs'], 40).map((e) => ({ code: txt(e['code'], 40), nom: txt(e['nom'], 200), surfaceEcrite: nb(e['surfaceEcrite']), surface: nb(e['surface']), isole: e['isole'] === true })),
    espacesExterieursEnPlus: ent(m['espacesExterieursEnPlus'], 100_000),
    locauxEtiquetes: { nombre: ent(loc?.['nombre'], 100_000), sommeEcrite: nb(loc?.['sommeEcrite']) },
    niveauxEtHauteurs: liste(m['niveauxEtHauteurs'], 20).map((h) => ({ genre: GENRES_HAUTEUR.find((g) => g === h['genre']) ?? null, texte: txt(h['texte'], 80), emprise: typeof h['emprise'] === 'number' && Number.isInteger(h['emprise']) && h['emprise'] >= 0 ? h['emprise'] : null }))
      .filter((h): h is MasseCarte['niveauxEtHauteurs'][number] => h.genre !== null && h.texte !== null),
    acces: liste(m['acces'], 10).map((a) => ({ texte: txt(a['texte'], 120), nature: txt(a['nature'], 40) ?? 'autre' })).filter((a): a is MasseCarte['acces'][number] => a.texte !== null),
  };
}

/** Valide une carte (forme de donneesCarte du module importPlans) ; null si elle est inutilisable. */
export function validerCartePlan(brut: unknown): CartePlan | null {
  const c = obj(brut);
  if (!c) return null;
  const statut = c['statut'];
  if (statut !== 'exploitable' && statut !== 'partiel' && statut !== 'non-exploitable') return null;
  const fichier = txt(c['fichier'], 400); const resume = txt(c['resume'], 2000);
  if (fichier === null || resume === null || !Array.isArray(c['niveaux']) || c['niveaux'].length > 30) return null;
  const niveaux: NiveauCarte[] = [];
  for (const nBrut of c['niveaux']) {
    const n = obj(nBrut);
    if (!n) return null;
    const hsp = obj(n['hauteurSousPlafond']);
    const pieces: PieceCarte[] = [];
    for (const pBrut of Array.isArray(n['pieces']) ? n['pieces'].slice(0, 200) : []) {
      const p = obj(pBrut);
      if (!p) continue;
      const id = txt(p['id'], 160);
      pieces.push({ nom: txt(p['nom'], 120), surface: nb(p['surface']), nature: nature(p['nature']), isolee: p['isolee'] === true, ...(id ? { id } : {}) });
    }
    niveaux.push({
      id: txt(n['id'], 80) ?? `n${niveaux.length}`, libelle: txt(n['libelle'], 120) ?? `Niveau ${niveaux.length + 1}`,
      murs: ent(n['murs'], 100_000), ouvertures: ent(n['ouvertures'], 100_000),
      hauteurSousPlafond: hsp ? { valeur: nb(hsp['valeur']), nature: nature(hsp['nature']) } : null,
      pieces, svg: svgSur(n['svg']),
      ...(typeof n['page'] === 'number' && Number.isInteger(n['page']) && n['page'] >= 1 && n['page'] <= 500 ? { page: n['page'] } : {}),
    });
  }
  const ech = obj(c['echelle']);
  const incertitudes = (Array.isArray(c['incertitudes']) ? c['incertitudes'].slice(0, 12) : []).map(obj).filter((x): x is Obj => !!x)
    .map((i) => ({ gravite: txt(i['gravite'], 40) ?? 'information', message: txt(i['message'], 600) ?? '' })).filter((i) => i.message);
  const questions = (Array.isArray(c['questions']) ? c['questions'].slice(0, 6) : []).map(obj).filter((x): x is Obj => !!x)
    .map((q) => ({
      id: txt(q['id'], 80) ?? '', priorite: txt(q['priorite'], 40) ?? 'utile', question: txt(q['question'], 600) ?? '',
      choix: (Array.isArray(q['choix']) ? q['choix'] : []).map((x) => txt(x, 120)).filter((x): x is string => !!x).slice(0, 8),
      proposition: txt(q['proposition'], 120),
    })).filter((q) => q.question);
  return {
    statut, fichier, resume,
    echelle: ech ? { valeur: nb(ech['valeur']), nature: nature(ech['nature']) } : null,
    nombreNiveaux: nb(c['nombreNiveaux']), niveaux, incertitudes, questions,
    incertitudesEnPlus: ent(c['incertitudesEnPlus'], 10_000), questionsEnPlus: ent(c['questionsEnPlus'], 10_000),
    ...(() => { const masse = c['masse'] === undefined ? null : validerMasseCarte(c['masse']); return masse ? { masse } : {}; })(),
  };
}

/** Cartes des appels TERMINÉS de l'outil analyser_plan (clé `mimmoza_plan` de la sortie). */
export function cartesPlanDesOutils(toolCalls: readonly { readonly status: string; readonly output?: unknown; readonly name?: string }[]): CartePlan[] {
  const out: CartePlan[] = [];
  for (const tc of toolCalls) {
    if (tc.status === 'running') continue;
    const o = obj(tc.output);
    if (!o || o['mimmoza_plan'] === undefined) continue;
    const c = validerCartePlan(o['mimmoza_plan']);
    if (c) out.push(c);
  }
  return out;
}

/** Message envoyé quand l'utilisateur choisit une réponse : Mimmo rappelle analyser_plan avec `reponses`. */
export function messageReponsePlan(q: QuestionCarte, choix: string, fichier: string): string {
  return `Pour le plan « ${fichier} » — ${q.question} Réponse : ${choix}`;
}

/** Libellé et couleur (jetons UI-1) d'une nature de valeur. */
export const LIBELLE_NATURE: Readonly<Record<NatureValeur, string>> = { mesure: 'mesuré', lu: 'lu', deduit: 'déduit', hypothese: 'hypothèse' };
