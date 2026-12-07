// supabase/functions/copilot-chat/agent/sources-marche.ts
// =============================================================
// CHAT-FIABILITE-2 (constats de production du 07/12, Saint-Cloud) — sources de l'étude de marché, surface du bien.
//
// Constat 4 : la carte disait « Aucune donnée FiLoSoFi pour la commune 92064 » et le texte « Revenu médian :
// 57 540 €/an [source : INSEE Filosofi] » ; la carte « Équipements / services 100/100 », le texte « 95/100 ».
// Cause (relue en base, lecture seule) : rien d'inventé, mais un MÉLANGE de champs.
//   · 57 540 € vient de la table socio-économique communale (repli `revenu_median_source = 'socioeco'`, ligne
//     millésimée FiLoSoFi 2021) ; l'avertissement « Aucune donnée FiLoSoFi » ne parle que de la table FiLoSoFi détaillée.
//   · 100 = scores.environnement (le pilier « Équipements / services » de la carte, BPE + bonus) ; 95 =
//     equipements_bpe.score, le score BPE BRUT avant bonus.
// Correctif : la sortie dit d'où vient chaque valeur, l'avertissement n'est plus contredit, et `a_citer` donne la valeur
// de la carte avec sa source ; règle de citation dans la donnée (pas dans le prompt fixe).
// Module PUR.
// =============================================================

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : {});
const nbr = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const euros = (n: number) => `${Math.round(n).toLocaleString('fr-FR').replace(/ /g, ' ')} €`;

export const LIBELLES_SOURCE_REVENU: Readonly<Record<string, string>> = {
  filosofi: 'INSEE FiLoSoFi (table communale détaillée)',
  socioeco: 'INSEE, base socio-économique communale (pas la table FiLoSoFi détaillée)',
  dept_fallback: 'estimation départementale (pas un relevé communal)',
  none: 'aucune source',
};

export const REGLE_CITATION_MARCHE =
  "Ne cite que des valeurs présentes dans cette sortie, chacune avec la même source que celle indiquée ici (champ " +
  "*_source / *_libelle) : un revenu lu dans la base socio-économique ne se cite pas « FiLoSoFi ». Pour le score " +
  "« Équipements / services », cite a_citer.equipements_services (le chiffre de la carte), jamais le score BPE brut.";

/** Sortie résumée de get_etude_marche → mêmes données, sources explicites, avertissements cohérents. Ne mute pas l'entrée. */
export function clarifierSourcesMarche<T extends Obj | undefined>(data: T): T {
  if (!data || typeof data !== 'object') return data;
  const d = { ...(data as Obj) };
  const demo = obj(d.demographie_insee);
  const scores = obj(d.scores);
  const bpe = obj(d.equipements_bpe);
  const revenu = nbr(demo.revenu_median);
  const src = typeof demo.revenu_median_source === 'string' ? demo.revenu_median_source : null;

  if (Object.keys(demo).length) {
    d.demographie_insee = { ...demo, revenu_median_source_libelle: LIBELLES_SOURCE_REVENU[src ?? 'none'] ?? String(src) };
  }
  if (Array.isArray(d.avertissements)) {
    d.avertissements = (d.avertissements as unknown[]).map((a) => {
      if (typeof a !== 'string') return a;
      const m = /^Aucune donnée FiLoSoFi pour la commune (\S+)$/.exec(a.trim());
      if (!m || revenu === null || src !== 'socioeco') return a;
      return `Table FiLoSoFi détaillée sans ligne pour la commune ${m[1]} : le revenu médian (${euros(revenu)}) vient de la base socio-économique communale INSEE.`;
    });
  }
  const env = nbr(scores.environnement);
  const brut = nbr(bpe.score);
  if (Object.keys(bpe).length && brut !== null) {
    d.equipements_bpe = { ...bpe, score_libelle: 'score BPE brut (avant bonus) — ce n’est pas le score « Équipements / services »' };
  }
  const aCiter: Obj = {};
  if (env !== null) {
    aCiter.equipements_services = {
      valeur: env, unite: '/100', source: 'scores.environnement (équipements BPE + bonus)',
      note: brut !== null && brut !== env ? `Le score BPE brut (${brut}/100, avant bonus) est une autre mesure : ne le cite pas comme score « Équipements / services ».` : null,
    };
  }
  if (revenu !== null) aCiter.revenu_median = { valeur: revenu, unite: '€/an', source: LIBELLES_SOURCE_REVENU[src ?? 'none'] ?? String(src) };
  if (Object.keys(aCiter).length) d.a_citer = aCiter;
  d.regle_citation = REGLE_CITATION_MARCHE;
  return d as T;
}

/**
 * Surface du bien écrite dans la question (« 200m2 », « 85 m² », « 120 mètres carrés »). Une seule valeur distincte,
 * sinon null (deux surfaces : ambigu). Une distance (« 500 m ») n'est jamais une surface. Pure.
 */
export function surfaceBienDuMessage(texte: unknown): number | null {
  if (typeof texte !== 'string' || !texte) return null;
  const re = /(\d{1,3}(?:[  ]\d{3})*|\d+)(?:[.,](\d{1,2}))?\s*(?:m²|m2|m\^2|mètres?\s+carrés?|metres?\s+carres?)(?![\p{L}\d])/giu;
  const vus = new Set<number>();
  for (const m of texte.matchAll(re)) {
    const v = Number(`${m[1].replace(/[  ]/g, '')}${m[2] ? `.${m[2]}` : ''}`);
    if (Number.isFinite(v) && v >= 5 && v <= 100_000) vus.add(v);
  }
  return vus.size === 1 ? [...vus][0] : null;
}
