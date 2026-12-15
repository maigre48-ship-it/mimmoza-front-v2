// supabase/functions/_shared/mission-file/livrablesM07.ts
// =============================================================================
// M07-FILTRAGE-1 — les sorties du moteur (`dossier-projet`) ne sont transmises au client que pour les modules ACHETÉS.
// -----------------------------------------------------------------------------
// INTERRUPTEUR : COPILOT_M07_LIVRABLES_ACHETES=actif (ÉTEINT par défaut ; seule la valeur exacte « actif » l'allume).
// Éteint : `livrablesM07Filtres` rend l'exécutant TEL QUEL (même objet) → sortie identique à l'octet près (testé contre
// `__fixtures__/m07-filtrage-1/eteint-avant.json`).
//
// Condition de l'option A d'OFFRE-GRILLE-1 (D-OG-3) : M07 seul (49 €) = maquette et volumétrie. Le même travail du
// moteur produit aussi plans, IFC et DPGF ; allumé, la sortie de M07 est filtrée À LA SORTIE de l'exécutant (rien n'est
// changé dans `dossierMoteur.ts`, ni dans la demande au moteur) :
//   · M08 non acheté → aucune mention ni lien de planches (plans PDF / DXF) ;
//   · M09 non acheté → aucune mention ni lien d'IFC ;
//   · M12b non acheté → pas de DPGF détaillée : le second bilan reste CALCULÉ sur la DPGF (il sert le bilan acheté), mais
//     seul son TOTAL est montré, avec la mention « Détail par lot disponible avec le module DPGF (M12b). ».
// À la place de chaque livrable retiré : une proposition d'achat du module (texte + code), prix LUS dans la grille
// (catalogue actif : `grilleActive()`), jamais écrits ici ; le pack qui ne contient que M07, M08, M09 et M12b
// (« Dossier projet » de la grille candidate 2026-12-d) est cité seulement s'il existe dans la grille lue.
// Module pur (sauf la lecture du catalogue).
// =============================================================================

import { valeurInterrupteur } from '../config/interrupteurs.ts';
import { grilleActive, jetonsDepuisEur, prixModuleHT, type CodeModule, type GrilleMission } from '../billing/catalogue.ts';
import type { Bloc, BlocSyntheseFinanciere, PosteCout } from '../conversation/blocs.ts';
import type { ResultatModule } from '../mission-carte/execution.ts';
import type { ExecuteurLong } from './tranche.ts';
// MISSION-EXECUTANTS-1 : la clé `livrables_moteur` (absente interrupteurs éteints) est remise après le filtrage, réduite aux achats.
import { remettreLivrablesMoteur } from './livrablesMoteur.ts';

export const INTERRUPTEUR_M07_LIVRABLES_ACHETES = 'COPILOT_M07_LIVRABLES_ACHETES';
/** Seule la valeur exacte « actif » allume le filtrage. */
export const m07LivrablesAchetesActif = (lire: (k: string) => string | undefined): boolean => valeurInterrupteur(lire, INTERRUPTEUR_M07_LIVRABLES_ACHETES) === 'actif';

export type LivrableM07 = 'plans' | 'ifc' | 'dpgf';
export const LIVRABLES_M07: readonly LivrableM07[] = ['plans', 'ifc', 'dpgf'];
/** Module qui vend chaque livrable du travail `dossier-projet` (catalogue : M08 Plans, M09 IFC, M12b DPGF). */
export const MODULE_DU_LIVRABLE: Readonly<Record<LivrableM07, CodeModule>> = { plans: 'M08', ifc: 'M09', dpgf: 'M12b' };
const NOM_LIVRABLE: Readonly<Record<LivrableM07, string>> = {
  plans: 'Planches (plans PDF et DXF)',
  ifc: 'Maquette IFC',
  dpgf: 'DPGF détaillée par lot',
};
const CODES_DOSSIER_PROJET: readonly CodeModule[] = ['M07', 'M08', 'M09', 'M12b'];

export type AchatsM07 = Readonly<Record<LivrableM07, boolean>>;
export const MENTION_DETAIL_DPGF = 'Détail par lot disponible avec le module DPGF (M12b).';

/** Livrables achetés, d'après un prédicat « module commandé dans la mission ». */
export function achatsM07(achete: (c: CodeModule) => boolean): AchatsM07 {
  return { plans: achete('M08'), ifc: achete('M09'), dpgf: achete('M12b') };
}

/** Module commandé dans le devis du point de reprise (ligne présente). */
export function acheteDansDevis(point: { readonly devis?: { readonly lignes?: readonly { readonly code: string }[] } } | null | undefined): (c: CodeModule) => boolean {
  return (c) => !!point?.devis?.lignes?.some((l) => l.code === c);
}

/** Module commandé d'après le port de facturation (ligne réservée, ni retirée ni annulée). */
export function acheteSurPort(port: { etat(code: CodeModule): { readonly statut: string } | undefined }): (c: CodeModule) => boolean {
  return (c) => { const e = port.etat(c); return !!e && e.statut !== 'retire' && e.statut !== 'annule'; };
}

// ── Prix lus dans la grille ──────────────────────────────────────────────────

const fr0 = (v: number) => String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const eurTexte = (v: number) => (Number.isInteger(v) ? fr0(v) : v.toFixed(2).replace('.', ',')) + ' € HT';

export interface OffreLivrable {
  readonly livrable: LivrableM07;
  readonly module: CodeModule;
  readonly libelle: string;
  readonly prix_ht_eur: number;
  readonly jetons: number;
  readonly statut_offre: string;
  readonly packs: readonly { readonly code: string; readonly libelle: string; readonly modules: readonly string[]; readonly prix_ht_eur: number; readonly jetons: number; readonly statut_offre: string }[];
}

/** Offre d'achat d'un livrable, LUE dans la grille (null si le module n'y est pas ou est retiré). */
export function offreLivrable(l: LivrableM07, grille: GrilleMission = grilleActive()): OffreLivrable | null {
  const code = MODULE_DU_LIVRABLE[l];
  const m = grille.modules.find((x) => x.code === code);
  if (!m || m.statutOffre === 'retire') return null;
  const prix = prixModuleHT(m);
  const packs = grille.packs
    .filter((p) => p.statutOffre !== 'retire' && p.modules.some((x) => x.code === code) && p.modules.every((x) => CODES_DOSSIER_PROJET.includes(x.code)))
    .map((p) => ({ code: p.code, libelle: p.libelle, modules: p.modules.map((x) => x.code), prix_ht_eur: p.prixHT, jetons: jetonsDepuisEur(p.prixHT), statut_offre: p.statutOffre }));
  return { livrable: l, module: code, libelle: m.libelle, prix_ht_eur: prix, jetons: jetonsDepuisEur(prix), statut_offre: m.statutOffre, packs };
}

const bientot = (s: string) => (s === 'bientot' ? ' — bientôt disponible' : '');

/** Bloc « proposition d'achat » qui remplace un livrable retiré. */
export function blocPropositionAchat(o: OffreLivrable | null, l: LivrableM07, secondBilan = false): Bloc {
  const code = MODULE_DU_LIVRABLE[l];
  const tete = `**${NOM_LIVRABLE[l]} : non compris dans votre commande** (module ${code} non acheté).`;
  const effet = l !== 'dpgf' ? '' : secondBilan
    ? ' Le second bilan ci-dessus est calculé sur la DPGF du moteur, mais seul son total vous est montré.'
    : ' Seul le total de la DPGF du moteur peut vous être montré.';
  if (!o) return { type: 'texte', markdown: `${tete}${effet}`, resume: `${NOM_LIVRABLE[l]} non compris (module ${code} non acheté).` };
  const offre = `Disponible avec le module ${o.module} « ${o.libelle} » : ${eurTexte(o.prix_ht_eur)} (${fr0(o.jetons)} jetons)${bientot(o.statut_offre)}.`;
  const packs = o.packs.map((p) => ` Ou avec le pack « ${p.libelle} » (${p.modules.join(', ')}) : ${eurTexte(p.prix_ht_eur)} (${fr0(p.jetons)} jetons)${bientot(p.statut_offre)}.`).join('');
  return { type: 'texte', markdown: `${tete}${effet} ${offre}${packs}`, resume: `${NOM_LIVRABLE[l]} non compris : module ${o.module} à ${eurTexte(o.prix_ht_eur)}.` };
}

// ── MISSION-UX-1 (D-MF-2) : bouton « Ajouter ce module » ───────────────────────

/** Libellé du bouton (= LIBELLES_ACTION.commander_module). */
export const LIBELLE_AJOUTER_MODULE = 'Ajouter ce module';

/**
 * Bloc `action` « Ajouter ce module » placé APRÈS la proposition d'achat d'un livrable retiré. Seulement quand le module
 * est COMMANDABLE dans la grille lue (statut « disponible ») : un module « bientôt » (M08, M09, M12b aujourd'hui) ou
 * absent de la grille n'a pas de bouton (on ne propose jamais d'ajouter ce qui ne peut pas être commandé). L'action ne
 * porte AUCUN prix : le serveur rouvre le configurateur, qui lit les prix dans la grille. `adresse` (lue dans M01) est
 * reprise pour le configurateur ; absente, le chat la redemande. null : pas de bouton.
 */
export function blocCommanderModule(o: OffreLivrable | null, adresse?: string | null): Bloc | null {
  if (!o || o.statut_offre !== 'disponible') return null;
  const a = typeof adresse === 'string' && adresse.trim() ? adresse.trim().slice(0, 200) : null;
  return {
    type: 'action',
    actions: [{
      action: 'commander_module', objet: { type: 'livrable', id: `m07-${o.livrable}` }, libelle: LIBELLE_AJOUTER_MODULE,
      contexte: { module: o.module, ...(a ? { adresse: a } : {}) },
    }],
  };
}

/** Adresse du terrain livrée par M01 (contexte d'exécution) ; null si absente. Pur. */
export function adresseDesLivres(livres: ReadonlyMap<CodeModule, ResultatModule> | undefined): string | null {
  const d = livres?.get('M01')?.donnees as Record<string, unknown> | undefined;
  return typeof d?.adresse === 'string' && d.adresse.trim() ? d.adresse.trim().slice(0, 200) : null;
}

// ── Filtrage du texte ────────────────────────────────────────────────────────

const RE_PLANS = /\bplans\b|\bplanches?\b|\bDXF\b|\bplans? d[’']architecte\b/i;
const RE_IFC = /\bIFC\b|\bmaquette BIM\b/i;
const RE_LOT = /\blots?\s+\d{1,3}[a-z]?\b|\bcorps d[’']état\b|Σ des \d+ lots\b/i;
const RE_NB_LOTS = /\s+\d+\s+lots\b/gi;
const PHRASE_DEFAUT = 'Maquette, plans, IFC et DPGF produits par le service moteur.';

/** Découpe une ligne en segments (séparateurs « , » et « ; » hors parenthèses), séparateurs gardés. */
function segments(ligne: string): { sep: string; txt: string }[] {
  const out: { sep: string; txt: string }[] = [];
  let prof = 0, cur = '', sep = '';
  for (let i = 0; i < ligne.length; i += 1) {
    const ch = ligne[i];
    if (ch === '(') prof += 1;
    if (ch === ')') prof = Math.max(0, prof - 1);
    if (prof === 0 && (ch === ',' || ch === ';') && ligne[i + 1] === ' ') {
      const avant = ch === ';' && cur.endsWith(' ');
      out.push({ sep, txt: avant ? cur.slice(0, -1) : cur });
      sep = avant ? ' ; ' : `${ch} `;
      cur = ''; i += 1; continue;
    }
    cur += ch;
  }
  out.push({ sep, txt: cur });
  return out;
}

/** Une ligne filtrée (null = ligne entièrement retirée) et ce qui a été retiré. */
function filtrerLigne(ligne: string, a: AchatsM07, retire: Set<LivrableM07>): string | null {
  const tete = /^(\s*(?:[-*]|#{1,6})\s+)/.exec(ligne)?.[1] ?? '';
  const corps = ligne.slice(tete.length);
  const garde: { sep: string; txt: string }[] = [];
  for (const s of segments(corps)) {
    let t = s.txt;
    if (!a.ifc && RE_IFC.test(t)) { retire.add('ifc'); continue; }
    if (!a.plans && RE_PLANS.test(t)) { retire.add('plans'); continue; }
    if (!a.dpgf) {
      const m = RE_LOT.exec(t);
      if (m) {
        // Préfixe « … : » gardé quand le détail commence après lui (ex. « le coût total passe … : Lot 01 — … »).
        const deux = t.lastIndexOf(' : ', m.index);
        retire.add('dpgf');
        if (deux > 0 && !RE_LOT.test(t.slice(0, deux))) { t = t.slice(0, deux); } else continue;
      }
      if (RE_NB_LOTS.test(t)) { RE_NB_LOTS.lastIndex = 0; t = t.replace(RE_NB_LOTS, ''); retire.add('dpgf'); }
      RE_NB_LOTS.lastIndex = 0;
    }
    garde.push({ sep: s.sep, txt: t });
  }
  const vide = garde.every((s) => !s.txt.trim());
  if (vide) return corps.trim() ? null : ligne;
  let texte = garde.map((s, i) => (i === 0 ? s.txt : s.sep + s.txt)).join('');
  if (corps.trimEnd().endsWith('.') && !texte.trimEnd().endsWith('.')) texte = `${texte.trimEnd()}.`;
  return tete + texte;
}

/** Texte filtré selon les achats ; `retire` reçoit les livrables dont une mention a été enlevée. */
export function filtrerTexteM07(s: string, a: AchatsM07, retire: Set<LivrableM07> = new Set()): string {
  if (a.plans && a.ifc && a.dpgf) return s;
  let x = s;
  if (x.includes(PHRASE_DEFAUT)) {
    const l = ['Maquette', ...(a.plans ? ['plans'] : []), ...(a.ifc ? ['IFC'] : []), ...(a.dpgf ? ['DPGF détaillée'] : ['total de la DPGF'])];
    x = x.split(PHRASE_DEFAUT).join(`${l.length > 1 ? `${l.slice(0, -1).join(', ')} et ${l[l.length - 1]}` : l[0]} produits par le service moteur.`);
    for (const k of LIVRABLES_M07) if (!a[k]) retire.add(k);
  }
  return x.split('\n').map((l) => filtrerLigne(l, a, retire)).filter((l): l is string => l !== null).join('\n');
}

// ── Filtrage des blocs et des données ────────────────────────────────────────

const RE_POSTE_LOT = /^Lot \S+ — /;

function filtrerSynthese(b: BlocSyntheseFinanciere, a: AchatsM07, retire: Set<LivrableM07>): BlocSyntheseFinanciere {
  let postes: readonly PosteCout[] = b.repartitionCouts;
  if (!a.dpgf) {
    const lots = postes.filter((p) => RE_POSTE_LOT.test(p.libelle));
    if (lots.length) {
      retire.add('dpgf');
      const premier = postes.findIndex((p) => RE_POSTE_LOT.test(p.libelle));
      const total = Math.round(lots.reduce((s, p) => s + p.montant.valeur, 0) * 100) / 100;
      const poste: PosteCout = {
        cle: 'poste-dpgf-total', libelle: 'Travaux — DPGF du moteur (total HT ; détail par lot : module DPGF)',
        montant: { ...lots[0].montant, valeur: total, ref: `${b.reference.ref}.postes.dpgf-total`.slice(0, 200) },
      };
      postes = [...postes.slice(0, premier).filter((p) => !RE_POSTE_LOT.test(p.libelle)), poste, ...postes.slice(premier).filter((p) => !RE_POSTE_LOT.test(p.libelle))];
    }
  }
  const av = (b.avertissements ?? []).map((x) => filtrerTexteM07(x, a, retire)).filter((x) => x.trim());
  const avertissements = !a.dpgf ? [...av.slice(0, 2), MENTION_DETAIL_DPGF, ...av.slice(2)].slice(0, 10) : av;
  return { ...b, repartitionCouts: postes, ...(b.avertissements || !a.dpgf ? { avertissements } : {}) };
}

function filtrerBloc(b: Bloc, a: AchatsM07, retire: Set<LivrableM07>): Bloc | null {
  switch (b.type) {
    case 'texte': {
      const md = filtrerTexteM07(b.markdown, a, retire);
      const avecMention = !a.dpgf && /DPGF/.test(md) && !md.includes(MENTION_DETAIL_DPGF) ? `${md}\n\n_${MENTION_DETAIL_DPGF}_` : md;
      return { ...b, markdown: avecMention.slice(0, 12_000), ...(b.resume !== undefined ? { resume: filtrerTexteM07(b.resume, a, retire) } : {}) };
    }
    case 'synthese_financiere': return filtrerSynthese(b, a, retire);
    case 'apercu_plan': if (!a.plans) { retire.add('plans'); return null; } return b;
    case 'apercu_bim': if (!a.ifc) { retire.add('ifc'); return null; } return b;
    case 'grille_livrables': {
      const livrables = b.livrables.filter((l) => {
        if (l.type === 'plans' && !a.plans) { retire.add('plans'); return false; }
        if (l.type === 'bim' && !a.ifc) { retire.add('ifc'); return false; }
        return true;
      });
      return livrables.length ? { ...b, livrables } : null;
    }
    case 'liste_documents': {
      const documents = b.documents.filter((d) => {
        if (!a.ifc && (d.format === 'IFC' || RE_IFC.test(d.titre))) { retire.add('ifc'); return false; }
        if (!a.plans && (d.format === 'DXF' || RE_PLANS.test(d.titre))) { retire.add('plans'); return false; }
        if (!a.dpgf && /\bDPGF\b/i.test(d.titre)) { retire.add('dpgf'); return false; }
        return true;
      });
      return documents.length ? { ...b, documents } : null;
    }
    default: return b;
  }
}

/** Filtre de valeurs JSON (textes), clés de fichiers des livrables non achetés retirées. Pur. */
function filtrerDonnee(v: unknown, a: AchatsM07, retire: Set<LivrableM07>, cle = ''): unknown {
  if (typeof v === 'string') return filtrerTexteM07(v, a, retire);
  if (Array.isArray(v)) return v.map((x) => filtrerDonnee(x, a, retire)).filter((x) => x !== '' && x !== undefined);
  if (v && typeof v === 'object') {
    const o: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      if (!a.ifc && /ifc/i.test(k)) { retire.add('ifc'); continue; }
      if (!a.plans && /plan(che)?s?(_|$)|dxf/i.test(k)) { retire.add('plans'); continue; }
      if (!a.dpgf && (/^(par_?lot|lots_detail|detail_par_lot)$/i.test(k) || (cle === 'dossier_projet' && k === 'lots'))) { retire.add('dpgf'); continue; }
      o[k] = filtrerDonnee(x, a, retire, k);
    }
    return o;
  }
  return v;
}

/**
 * Sortie de M07 filtrée selon les modules achetés. Tout acheté → MÊME objet. Sinon : blocs et données filtrés, puis
 * une proposition d'achat par livrable non acheté (toujours, puisque le moteur les produit toujours), et
 * `donnees.livrables_m07` (compris / non compris, offres lues dans la grille).
 */
export function filtrerResultatM07(res: ResultatModule, a: AchatsM07, grille: GrilleMission = grilleActive(), adresse: string | null = null): ResultatModule {
  const manquants = LIVRABLES_M07.filter((l) => !a[l]);
  if (!manquants.length) return res;
  const retire = new Set<LivrableM07>();
  const blocs = res.blocs.map((b) => filtrerBloc(b, a, retire)).filter((b): b is Bloc => b !== null);
  const offres = manquants.map((l) => ({ l, o: offreLivrable(l, grille) }));
  const donnees = res.donnees ? filtrerDonnee(res.donnees, a, retire) as Record<string, unknown> : {};
  return {
    ...res,
    // MISSION-UX-1 : bouton « Ajouter ce module » après la proposition, SEULEMENT si le module est commandable (sinon : d'avant).
    blocs: [...blocs, ...offres.flatMap(({ l, o }) => {
      const p = blocPropositionAchat(o, l, !!(res.donnees as { second_bilan?: unknown } | undefined)?.second_bilan);
      const b = blocCommanderModule(o, adresse);
      return b ? [p, b] : [p];
    })],
    donnees: {
      ...donnees,
      livrables_m07: {
        compris: ['maquette', ...LIVRABLES_M07.filter((l) => a[l]), ...(a.dpgf ? [] : ['total_dpgf'])],
        non_compris: offres.map(({ l, o }) => o ?? { livrable: l, module: MODULE_DU_LIVRABLE[l] }),
      },
    },
  };
}

/**
 * Complément montré APRÈS la livraison (blocs + données ajoutées), filtré SANS nouvelle proposition d'achat (elles ont
 * été montrées à la livraison) ni clé `livrables_m07`. Forme attendue : `ComplementRecalcule` de SECOND-BILAN-RECALC-1
 * (branche non fusionnée ici) ; toute autre valeur est rendue telle quelle.
 */
export function filtrerComplementM07<C>(c: C, a: AchatsM07): C {
  if (!c || typeof c !== 'object' || !Array.isArray((c as { blocs?: unknown }).blocs)) return c;
  if (LIVRABLES_M07.every((l) => a[l])) return c;
  const x = c as unknown as { blocs: Bloc[]; donnees?: unknown };
  const retire = new Set<LivrableM07>();
  return {
    ...c,
    blocs: x.blocs.map((b) => filtrerBloc(b, a, retire)).filter((b): b is Bloc => b !== null),
    ...(x.donnees && typeof x.donnees === 'object' ? { donnees: filtrerDonnee(x.donnees, a, retire) } : {}),
  } as C;
}

/**
 * Exécutant long M07 filtré à la sortie (interrupteur ; éteint : MÊME objet). `achete` lu au moment de finaliser.
 * `recalculer` (méthode facultative ajoutée par SECOND-BILAN-RECALC-1, absente de cette base) est filtrée aussi si elle
 * existe : le second bilan recalculé ne doit pas réintroduire le détail de la DPGF, ni plans, ni IFC.
 */
export function livrablesM07Filtres(ex: ExecuteurLong, lire: (k: string) => string | undefined, achete: (c: CodeModule) => boolean): ExecuteurLong {
  if (!m07LivrablesAchetesActif(lire)) return ex;
  const out: ExecuteurLong = { ...ex, finaliser: async (r, c) => { const brut = await ex.finaliser(r, c); return remettreLivrablesMoteur(filtrerResultatM07(brut, achatsM07(achete), grilleActive(), adresseDesLivres(c?.livres)), brut, achete); } };
  const recalculer = (ex as { recalculer?: (...args: unknown[]) => Promise<unknown> }).recalculer;
  if (typeof recalculer === 'function') {
    Object.assign(out, { recalculer: async (...args: unknown[]) => filtrerComplementM07(await recalculer.apply(ex, args), achatsM07(achete)) });
  }
  return out;
}
