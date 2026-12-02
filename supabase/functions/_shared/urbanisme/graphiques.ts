// supabase/functions/_shared/urbanisme/graphiques.ts
// =============================================================
// URBA-2 — VALEUR DES RÈGLES GRAPHIQUES : prescriptions surfaciques, linéaires et ponctuelles du Géoportail de
// l'urbanisme (hauteurs, reculs, emplacements réservés, espaces boisés classés, linéaires commerciaux, OAP…).
// Module PUR (aucun réseau).
//
// Ce que publient réellement les attributs (standard CNIG, constaté le 02/12/2026 sur Paris, 75056_PLU_20260616) :
// `libelle` (ex. « Hauteur plafond »), `txt` (souvent vide), `typepsc` / `stypepsc` (codes bruts), `nomfic` /
// `urlfic` (pièce qui porte la prescription, souvent vides). La VALEUR (« 25 m », « R+4 », « recul de 5 m ») n'est
// lue QUE si elle est écrite dans `libelle` ou `txt`. Sinon : « reportée au document graphique, valeur à lire sur le
// plan », avec le lien du plan quand le GPU le publie. Aucune valeur n'est déduite d'un code.
// Une cote NGF (altitude) n'est pas une hauteur : elle est citée, jamais convertie.
// =============================================================

export type NatureGraphique =
  | 'Emplacement réservé' | 'Espace boisé classé' | 'Hauteur reportée au plan' | 'Recul ou implantation reporté au plan'
  | 'Linéaire commercial ou artisanal' | 'Mixité sociale' | "Périmètre d'OAP" | 'Protection patrimoniale ou paysagère'
  | 'Secteur de risque ou zone humide' | 'Végétalisation / pleine terre' | 'Prescription';

export type CleGraphique = 'hauteur_max_m' | 'niveaux_max' | 'recul_voie_m' | 'emprise_sol_max_pct' | 'pleine_terre_min_pct';

export interface ValeurGraphique {
  cle: CleGraphique | null;
  valeur: number;
  unite: string;
  /** Attribut d'où vient la valeur : jamais déduite d'un code. */
  lue_dans: 'libelle' | 'txt';
  extrait: string;
  /** Une cote NGF est une altitude : citée, non convertie en hauteur. */
  cote_ngf: boolean;
}

export interface ContrainteGraphique {
  nature: NatureGraphique;
  libelle: string;
  portee: string | null;
  codes: string | null;
  /** Texte complémentaire publié (`txt`), cité tel quel. */
  texte: string | null;
  /** Numéro d'emplacement réservé, bénéficiaire, objet : seulement s'ils sont écrits. */
  emplacement_reserve: { numero: string | null; objet: string | null; beneficiaire: string | null } | null;
  valeur: ValeurGraphique | null;
  statut: 'valeur_lue' | 'au_plan' | 'sans_valeur';
  /** Où lire la valeur : pièce publiée (nomfic / urlfic) ou pièces graphiques du document. */
  renvoi: string;
  document: { nom: string | null; url: string | null };
  source: string;
}

const txt = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim().replace(/\s+/g, ' ') : null);
const num = (s: string) => Number(s.replace(',', '.'));

/** Nature d'une prescription, lue dans son LIBELLÉ officiel (et `txt`) ; les codes CNIG restent bruts. */
export function natureDePrescription(libelle: string, texte?: string | null): NatureGraphique {
  const l = `${libelle} ${texte ?? ''}`.toLowerCase();
  if (/emplacement r[ée]serv|\ber\s*n?[°o]?\s*\d/.test(l)) return 'Emplacement réservé';
  if (/espace bois[ée] class|\bebc\b/.test(l)) return 'Espace boisé classé';
  if (/lin[ée]aire|commerc|artisan|rez-de-chauss[ée]e actif|diversit[ée] commerciale/.test(l) && !/hauteur/.test(l)) return 'Linéaire commercial ou artisanal';
  if (/hauteur|\bvelum|\bgabarit|\bplafond/.test(l)) return 'Hauteur reportée au plan';
  if (/recul|alignement|retrait|marge|implantation|front b[âa]ti/.test(l)) return 'Recul ou implantation reporté au plan';
  if (/mixit[ée] sociale|logements? sociaux|taille (?:minimale )?des logements/.test(l)) return 'Mixité sociale';
  if (/orientation|\boap\b/.test(l)) return "Périmètre d'OAP";
  if (/patrimoin|paysag|l\.?\s*151-19|l\.?\s*151-23|[ée]l[ée]ment remarquable|[ée]cologiques?\b|trame (?:verte|bleue)/.test(l)) return 'Protection patrimoniale ou paysagère';
  if (/inond|risque|zone humide/.test(l)) return 'Secteur de risque ou zone humide';
  if (/pleine terre|v[ée]g[ée]tal|biotope|espace vert|coefficient de nature/.test(l)) return 'Végétalisation / pleine terre';
  return 'Prescription';
}

/** Valeur écrite dans un attribut (libellé ou txt), selon la nature ; null si aucune valeur n'y est écrite. */
export function valeurEcrite(nature: NatureGraphique, champ: string, lue_dans: 'libelle' | 'txt'): ValeurGraphique | null {
  const t = champ.replace(/\s+/g, ' ');
  const ngf = /\bNGF\b/i.test(t);
  if (nature === 'Hauteur reportée au plan') {
    const r = /\bR\s*\+\s*(\d{1,2})\b/i.exec(t);
    if (r && !ngf) return { cle: 'niveaux_max', valeur: Number(r[1]) + 1, unite: 'niveaux', lue_dans, extrait: r[0], cote_ngf: false };
    const m = /(\d{1,3}(?:[.,]\d{1,2})?)\s*(?:m\b|m[èe]tres?)/i.exec(t) ?? /\bH\s*(?:max(?:imale)?)?\s*[=:]\s*(\d{1,3}(?:[.,]\d{1,2})?)/i.exec(t);
    if (m) return { cle: ngf ? null : 'hauteur_max_m', valeur: num(m[1]), unite: ngf ? 'm NGF' : 'm', lue_dans, extrait: m[0], cote_ngf: ngf };
    return null;
  }
  if (nature === 'Recul ou implantation reporté au plan') {
    const m = /(\d{1,2}(?:[.,]\d{1,2})?)\s*(?:m\b|m[èe]tres?)/i.exec(t);
    return m ? { cle: 'recul_voie_m', valeur: num(m[1]), unite: 'm', lue_dans, extrait: m[0], cote_ngf: false } : null;
  }
  if (nature === 'Végétalisation / pleine terre') {
    const m = /(\d{1,2}(?:[.,]\d{1,2})?)\s*%/.exec(t);
    return m && /pleine terre/i.test(t) ? { cle: 'pleine_terre_min_pct', valeur: num(m[1]), unite: '%', lue_dans, extrait: m[0], cote_ngf: false } : null;
  }
  return null;
}

function emplacementReserve(libelle: string, texte: string | null): ContrainteGraphique['emplacement_reserve'] {
  const tout = `${libelle} ${texte ?? ''}`;
  const n = /(?:emplacement r[ée]serv[ée]|\bER)\s*(?:n[°o]\s*)?([A-Z]{0,3}\s?\d{1,4}[a-z]?)\b/i.exec(tout);
  const b = /(?:au (?:b[ée]n[ée]fice|profit) d[eu]\s*(?:la |l['’])?|b[ée]n[ée]ficiaire\s*:\s*)([^.;,]{3,60})/i.exec(tout);
  const objet = texte && texte.length > 3 ? texte.slice(0, 200) : null;
  return { numero: n ? n[1].replace(/\s/g, '') : null, objet, beneficiaire: b ? b[1].trim() : null };
}

/**
 * Prescriptions du GPU (sortie de gpu-parcelle-v1, ou couches brutes d'API Carto) → contraintes graphiques avec
 * leur valeur quand elle est écrite. `piecesGraphiques` : pièces graphiques publiées du document (renvoi).
 */
export function lirePrescriptions(items: ReadonlyArray<Record<string, unknown>>, piecesGraphiques: ReadonlyArray<{ nom: string; url: string }> = []): ContrainteGraphique[] {
  const plan = piecesGraphiques.slice(0, 3);
  const renvoiPlan = plan.length ? `plan publié : ${plan.map((p) => p.nom).join(', ')}` : 'règlement graphique (plan de zonage) du document';
  const vus = new Set<string>();
  const out: ContrainteGraphique[] = [];
  for (const p of items) {
    const libelle = txt(p.libelle) ?? 'Prescription sans libellé';
    const texte = txt(p.txt);
    const codes = [txt(p.typepsc) ?? txt(p.typeinf), txt(p.stypepsc) ?? txt(p.stypeinf)].filter(Boolean).join(' / ') || null;
    const cle = `${libelle}|${texte ?? ''}|${codes ?? ''}|${txt(p.portee) ?? ''}`;
    if (vus.has(cle)) continue;
    vus.add(cle);
    const nature = natureDePrescription(libelle, texte);
    const valeur = valeurEcrite(nature, libelle, 'libelle') ?? (texte ? valeurEcrite(nature, texte, 'txt') : null);
    const nomfic = txt(p.nomfic), urlfic = txt(p.urlfic);
    const urlOk = urlfic && /^https:\/\//i.test(urlfic) ? urlfic : null;
    const avecValeurAttendue = ['Hauteur reportée au plan', 'Recul ou implantation reporté au plan'].includes(nature);
    const statut: ContrainteGraphique['statut'] = valeur ? 'valeur_lue' : avecValeurAttendue ? 'au_plan' : 'sans_valeur';
    const renvoi = valeur
      ? `valeur écrite dans l'attribut « ${valeur.lue_dans} » du GPU${valeur.cote_ngf ? ' (cote NGF : altitude, à comparer au terrain naturel — non convertie)' : ''}`
      : statut === 'au_plan'
        ? `reporté au document graphique, valeur à lire sur le plan (${nomfic ?? renvoiPlan})`
        : `emprise exacte à lire sur le plan (${nomfic ?? renvoiPlan})`;
    out.push({
      nature, libelle, portee: txt(p.portee), codes, texte,
      emplacement_reserve: nature === 'Emplacement réservé' ? emplacementReserve(libelle, texte) : null,
      valeur, statut, renvoi,
      document: { nom: nomfic ?? (plan[0]?.nom ?? null), url: urlOk ?? (plan[0]?.url ?? null) },
      source: "Géoportail de l'urbanisme (prescriptions) via API Carto IGN",
    });
  }
  return out.slice(0, 40);
}

/** Pièces graphiques publiées d'un document (réponse « details » du GPU) : plans de zonage, des hauteurs… */
export function piecesGraphiques(details: unknown): Array<{ nom: string; url: string }> {
  const d = details && typeof details === 'object' ? details as Record<string, unknown> : {};
  const wm = d.writingMaterials && typeof d.writingMaterials === 'object' && !Array.isArray(d.writingMaterials) ? d.writingMaterials as Record<string, unknown> : {};
  return Object.entries(wm)
    .filter(([n, u]) => typeof u === 'string' && /^https:\/\//.test(u) && /graphique|zonage|plan[_ -]?(?:de|des)|hauteur|planche/i.test(n))
    .map(([nom, url]) => ({ nom, url: url as string }))
    .slice(0, 12);
}

/** Contraintes graphiques dont la valeur est lue et applicable au calcul (hauteur, niveaux, recul ; jamais une cote NGF). */
export function valeursPourCalcul(g: readonly ContrainteGraphique[]): Array<{ cle: CleGraphique; valeur: number; libelle: string }> {
  return g.filter((x) => x.valeur && x.valeur.cle && !x.valeur.cote_ngf).map((x) => ({ cle: x.valeur!.cle!, valeur: x.valeur!.valeur, libelle: x.libelle }));
}
