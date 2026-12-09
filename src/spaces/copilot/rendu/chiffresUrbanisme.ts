// src/spaces/copilot/rendu/chiffresUrbanisme.ts
// =============================================================================
// PARCOURS-AFFICHAGE-1 — Lecture pour l'affichage (module pur, testé par node --test) :
//   · des valeurs chiffrées LUES du règlement (`chiffres`, version « urba-chiffres-1 » de _shared/urbanisme/chiffres.ts),
//     reçues dans la sortie publique de l'outil `synthese_urbanisme` (champ `data.chiffres`, interrupteur
//     COPILOT_URBA_CHIFFRES allumé) : hauteur, niveaux, emprise, reculs (dont prospect), pleine terre, COS, chacune avec
//     son document, son article, sa page et son lien ; les `non_chiffres` avec leur motif ;
//   · des alertes du contrôle de gabarit (`alertesGabarit`, champ facultatif du bloc « contraintes réglementaires »).
// Lecture SANS confiance : une valeur absente, non numérique ou sans source n'est pas affichée (jamais fabriquée).
// Liens : seulement ceux admis par le contrat (Géoportail de l'urbanisme, Géorisques) ; « #page=N » ajouté si la page
// est connue. Le mot « conforme » n'est jamais produit ici.
// Les chiffres ne font PAS partie du contrat du bloc : ils sont rattachés au bloc par `associerChiffres` (extraction.ts,
// même message), sans modifier ni le bloc ni la forme de `RendusMessage`.
// =============================================================================
import {
  lienPublicAdmis, type AlerteGabaritAffichee, type AlertesGabaritAffichees, type BlocContraintesReglementaires, type NatureAlerteGabarit,
} from '../../../../supabase/functions/_shared/conversation/blocs.ts';

export const VERSION_CHIFFRES_LUS = 'urba-chiffres-1';

export type ChampLu = 'hauteur_max_m' | 'niveaux_max' | 'emprise_max_pct' | 'recul_voie_m' | 'recul_limites_m' | 'cos' | 'pleine_terre_pct';
const ORDRE_CHAMPS: readonly ChampLu[] = ['hauteur_max_m', 'niveaux_max', 'emprise_max_pct', 'recul_voie_m', 'recul_limites_m', 'pleine_terre_pct', 'cos'];

export const LIBELLES_CHAMPS: Readonly<Record<string, string>> = {
  hauteur_max_m: 'Hauteur maximale', niveaux_max: 'Nombre de niveaux', emprise_max_pct: 'Emprise au sol',
  recul_voie_m: 'Recul sur voie', recul_limites_m: 'Retrait des limites séparatives', pleine_terre_pct: 'Pleine terre',
  cos: 'Coefficient d’occupation des sols', reglement: 'Règlement',
};

const REFERENCES_HAUTEUR: Readonly<Record<string, string>> = {
  egout: 'à l’égout du toit', acrotere: 'à l’acrotère', egout_ou_acrotere: 'à l’égout du toit ou à l’acrotère', faitage: 'au faîtage',
  absolue: 'au point le plus haut (hauteur absolue)', non_precisee: 'référence de mesure non précisée',
};

export interface LigneChiffreLu {
  readonly champ: ChampLu;
  readonly libelle: string;
  /** Valeur lisible (« 7 m à l’égout du toit », « 40 % du terrain »). */
  readonly valeur: string;
  /** Document, article et page (« Règlement — Article UC 10, p. 28 »). */
  readonly source: string;
  readonly extrait: string | null;
  /** Lien vers la page du règlement (admis par le contrat), sinon null. */
  readonly lien: string | null;
  readonly reserves: readonly string[];
  /** Valeur numérique lue (pour l'alerte du même champ), null pour un prospect sans minimum. */
  readonly nombre: number | null;
  readonly unite: string;
}
export interface NonChiffreLu {
  readonly champ: string;
  readonly libelle: string;
  readonly motif: string;
  readonly reference: string | null;
  readonly extrait: string | null;
}
export interface ChiffresAffiches {
  readonly lignes: readonly LigneChiffreLu[];
  readonly nonChiffres: readonly NonChiffreLu[];
  readonly mention: string | null;
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj | null => (v !== null && typeof v === 'object' && !Array.isArray(v) ? v as Obj : null);
const nb = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const tx = (v: unknown, max = 600): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const fr = (v: number): string => v.toLocaleString('fr-FR', { maximumFractionDigits: 2 });

/** « Article UC 10, p. 28 » (null si ni article ni page). */
export function referenceLue(article: unknown, page: unknown): string | null {
  const a = tx(article, 200); const p = nb(page);
  const r = [a, p !== null ? `p. ${fr(p)}` : null].filter(Boolean).join(', ');
  return r || null;
}

/** Lien vers la page du règlement : admis par le contrat seulement ; « #page=N » ajouté si la page est connue. */
export function lienPageReglement(lien: unknown, page: unknown): string | null {
  const u = tx(lien, 600);
  if (!u || !lienPublicAdmis(u)) return null;
  const p = nb(page);
  return p !== null && Number.isInteger(p) && p > 0 && !u.includes('#') ? `${u}#page=${p}` : u;
}

function source(s: Obj | null): { source: string; extrait: string | null; lien: string | null } | null {
  if (!s) return null;
  const document = tx(s.document, 300);
  const ref = referenceLue(s.article, s.page);
  if (!document && !ref) return null;
  return { source: [document, ref].filter(Boolean).join(' — '), extrait: tx(s.extrait, 400), lien: lienPageReglement(s.lien, s.page) };
}

function valeurLisible(champ: ChampLu, c: Obj): { valeur: string; nombre: number | null; unite: string } | null {
  const v = nb(c.valeur);
  switch (champ) {
    case 'hauteur_max_m': {
      if (v === null) return null;
      const ref = typeof c.reference === 'string' ? REFERENCES_HAUTEUR[c.reference] : undefined;
      return { valeur: `${fr(v)} m${ref ? ` ${ref}` : ''}`, nombre: v, unite: 'm' };
    }
    case 'niveaux_max': {
      if (v === null) return null;
      const notation = tx(c.notation, 40);
      const plus = [c.attique === true ? 'attique en plus' : null, c.combles === true ? 'combles en plus' : null].filter(Boolean).join(', ');
      return { valeur: `${fr(v)} niveau${v > 1 ? 'x' : ''}${notation ? ` (${notation})` : ''}${plus ? ` — ${plus}` : ''}`, nombre: v, unite: 'niveaux' };
    }
    case 'emprise_max_pct': case 'pleine_terre_pct':
      return v === null ? null : { valeur: `${fr(v)} % du terrain`, nombre: v, unite: '%' };
    case 'cos':
      return v === null ? null : { valeur: fr(v), nombre: v, unite: '' };
    case 'recul_voie_m': {
      if (v === null) return null;
      const mesure = tx(c.mesure, 120);
      return { valeur: `${fr(v)} m${mesure ? ` (${mesure})` : ''}`, nombre: v, unite: 'm' };
    }
    case 'recul_limites_m': {
      const mesure = tx(c.mesure, 120);
      if (c.type === 'implantation_sur_limite') return { valeur: `implantation sur limite${v !== null ? ` (${fr(v)} m)` : ''}`, nombre: v, unite: 'm' };
      if (c.type === 'prospect') {
        const formule = tx(c.formule, 80);
        if (!formule && v === null) return null;
        return { valeur: `prospect${formule ? ` ${formule}` : ''}${v !== null ? `, minimum ${fr(v)} m` : ', sans minimum lu'}${mesure ? ` (${mesure})` : ''}`, nombre: v, unite: 'm' };
      }
      return v === null ? null : { valeur: `${fr(v)} m${mesure ? ` (${mesure})` : ''}`, nombre: v, unite: 'm' };
    }
  }
}

/**
 * Lecture sans confiance d'un objet `chiffres` : null si ce n'est pas un objet de la version attendue ; une valeur sans
 * nombre ou sans source n'est pas affichée. Rien n'est calculé ni deviné.
 */
export function lireChiffresUrbanisme(brut: unknown): ChiffresAffiches | null {
  const c = obj(brut);
  if (!c || c.version !== VERSION_CHIFFRES_LUS) return null;
  const lignes: LigneChiffreLu[] = [];
  for (const champ of ORDRE_CHAMPS) {
    const x = obj(c[champ]);
    if (!x) continue;
    const s = source(obj(x.source));
    const v = valeurLisible(champ, x);
    if (!s || !v) continue;
    const reserves = Array.isArray(x.reserves) ? x.reserves.map((r) => tx(r, 300)).filter((r): r is string => !!r).slice(0, 4) : [];
    lignes.push({ champ, libelle: LIBELLES_CHAMPS[champ], valeur: v.valeur, source: s.source, extrait: s.extrait, lien: s.lien, reserves, nombre: v.nombre, unite: v.unite });
  }
  const nonChiffres: NonChiffreLu[] = (Array.isArray(c.non_chiffres) ? c.non_chiffres : []).slice(0, 12).flatMap((n): NonChiffreLu[] => {
    const o = obj(n); const motif = o ? tx(o.raison, 400) : null; const champ = o ? tx(o.champ, 40) : null;
    if (!o || !motif || !champ) return [];
    return [{ champ, libelle: LIBELLES_CHAMPS[champ] ?? champ.replace(/_/g, ' '), motif, reference: referenceLue(o.article, o.page), extrait: tx(o.extrait, 400) }];
  });
  if (!lignes.length && !nonChiffres.length) return null;
  return { lignes, nonChiffres, mention: tx(c.mention, 400) };
}

/** Premier objet `chiffres` lisible des sorties d'outils d'un message (`synthese_urbanisme`, versions urba-1 / urba-2). */
export function chiffresDesSorties(appels: readonly { readonly status: string; readonly output?: unknown }[]): ChiffresAffiches | null {
  for (const a of appels) {
    if (a.status === 'running') continue;
    const s = obj(a.output); const d = obj(s?.data);
    if (!s || s.status !== 'ok' || !d || (d.version !== 'urba-1' && d.version !== 'urba-2')) continue;
    const c = lireChiffresUrbanisme(d.chiffres);
    if (c) return c;
  }
  return null;
}

// Rattachement au bloc (même message) sans modifier le bloc validé ni la forme des rendus.
const CHIFFRES_DU_BLOC = new WeakMap<object, ChiffresAffiches>();
export function associerChiffres(bloc: BlocContraintesReglementaires, c: ChiffresAffiches): void { CHIFFRES_DU_BLOC.set(bloc, c); }
export function chiffresDuBloc(bloc: BlocContraintesReglementaires): ChiffresAffiches | null { return CHIFFRES_DU_BLOC.get(bloc) ?? null; }

// ── Alertes du contrôle de gabarit ──────────────────────────────────────────

export const LIBELLES_NATURE: Readonly<Record<NatureAlerteGabarit, string>> = {
  depassement_a_verifier: 'Dépassement à vérifier par un professionnel', non_controle: 'Non contrôlé', information: 'Information',
};
const ORDRE_NATURE: Readonly<Record<NatureAlerteGabarit, number>> = { depassement_a_verifier: 0, non_controle: 1, information: 2 };

export interface AlerteAffichee {
  readonly nature: NatureAlerteGabarit;
  readonly libelle: string;
  readonly message: string;
  readonly reference: string | null;
  /** Valeur LUE du même champ (si les chiffres du message sont connus), avec sa source et son lien. */
  readonly valeurLue: string | null;
  readonly lien: string | null;
}

/** Alertes triées (dépassements d'abord), complétées par la valeur lue du même champ quand elle est connue. */
export function alertesAffichables(a: AlertesGabaritAffichees, chiffres: ChiffresAffiches | null): AlerteAffichee[] {
  return [...a.alertes]
    .map((x: AlerteGabaritAffichee, i) => ({ x, i }))
    .sort((p, q) => ORDRE_NATURE[p.x.nature] - ORDRE_NATURE[q.x.nature] || p.i - q.i)
    .map(({ x }) => {
      const lu = chiffres?.lignes.find((l) => l.champ === x.champ) ?? null;
      return {
        nature: x.nature, libelle: LIBELLES_CHAMPS[x.champ] ?? x.champ.replace(/_/g, ' '), message: x.message,
        reference: x.reference ?? null, valeurLue: lu ? lu.valeur : null, lien: lu ? lu.lien : null,
      };
    });
}
