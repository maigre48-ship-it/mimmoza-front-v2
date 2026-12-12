// supabase/functions/_shared/mission-carte/unite-lectures.ts
// =============================================================================
// MULTI-PARCELLES-2 (12/12/2026) — lectures faites sur CHAQUE parcelle d'une unité foncière, et leur mise en commun.
//
// INTERRUPTEUR : COPILOT_MISSION_MULTI_PARCELLES=actif (ÉTEINT par défaut). Éteint : rien de ce module n'est appelé.
//
// Module PUR (aucun réseau, aucune donnée inventée, aucune règle) :
//   1. ZONAGE AVANT LE DEVIS : à partir de la zone lue au centre de chaque parcelle, dit « une seule zone », « à cheval
//      sur plusieurs zones » (avec les parcelles de chaque zone), « incomplet » ou « non lu », et rédige le choix proposé
//      AVANT de payer (traiter séparément / continuer sur la parcelle de référence avec réserve) ;
//   2. RISQUES (M04) : union des fiches Géorisques lues parcelle par parcelle — un risque présent sur une partie de
//      l'unité est dit avec les parcelles concernées ; une parcelle non lue est dite « non lue », jamais « sans risque » ;
//   3. PRESCRIPTIONS et SERVITUDES : relevé par parcelle (ce qui est lu sur la référence, sur une autre, sur toutes).
// Aucun niveau de risque n'est comparé ni hiérarchisé : les valeurs sont recopiées telles que la source les rend.
// Jamais « conforme » ; ce qui n'est pas vérifié est dit « à valider par un professionnel ».
// =============================================================================

import { MENTION_UF, type ZoneParcelle } from './unite-fonciere.ts';

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : {});
const tx = (v: unknown, max: number): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const nb = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const code = (i: string) => `\`${i}\``;
const cellule = (t: string) => t.replace(/\|/g, '/').replace(/\s+/g, ' ');

/** Sortie d'un outil du chat, telle que lue ici (statut, source, message, données). */
export interface SortieLue { status?: unknown; source?: unknown; message?: unknown; data?: unknown }

// ── 1. Zonage avant le devis ─────────────────────────────────────────────────

/** Valeur du champ `lecture` de synthese_urbanisme : ne rend QUE la zone de chaque parcelle (aucun règlement lu, aucun calcul). */
export const LECTURE_ZONES_PARCELLES = 'zones_parcelles';
export const KIND_ZONES_PARCELLES = 'zones_parcelles_v1';

export type CasZonage = 'une_zone' | 'plusieurs_zones' | 'incomplet' | 'non_lu';

export interface ZonageAvantDevis {
  readonly cas: CasZonage;
  readonly zones: readonly ZoneParcelle[];
  /** Parcelles regroupées par zone lue (et par document, s'il y en a plusieurs), dans l'ordre de saisie. */
  readonly groupes: readonly { readonly zone: string; readonly document: string | null; readonly parcelles: readonly string[] }[];
  /** Parcelles dont la zone n'a pas été lue, ou pour lesquelles aucune zone n'est publiée. */
  readonly non_lues: readonly string[];
  /** Date de consultation (ISO) ; null si rien n'a été lu. */
  readonly date: string | null;
  /** Pourquoi le zonage n'a pas été lu (cas « non_lu ») ; null sinon. */
  readonly motif: string | null;
}

/**
 * Zonage des parcelles vu AVANT le devis (pur). `zones` : une entrée par parcelle lue (forme de `zoneDeSortie`) ; une
 * parcelle absente de `zones` est « non lue ». Rien n'est supposé : une zone non lue n'est jamais tenue pour la même.
 */
export function zonageAvantDevis(idus: readonly string[], zones: readonly ZoneParcelle[], o: { readonly date?: string | null; readonly motif?: string | null } = {}): ZonageAvantDevis {
  const par = new Map(zones.map((z) => [z.idu, z]));
  const toutes: ZoneParcelle[] = idus.map((idu) => par.get(idu) ?? { idu, zone: null, document: null, lu: false });
  const lues = toutes.filter((z) => z.lu && z.zone);
  const non_lues = toutes.filter((z) => !z.lu || !z.zone).map((z) => z.idu);
  const documents = [...new Set(lues.map((z) => z.document).filter(Boolean))];
  const cle = (z: ZoneParcelle) => (documents.length > 1 ? `${z.zone}|${z.document ?? ''}` : z.zone!);
  const groupes: { zone: string; document: string | null; parcelles: string[] }[] = [];
  const index = new Map<string, number>();
  for (const z of lues) {
    const k = cle(z);
    if (!index.has(k)) { index.set(k, groupes.length); groupes.push({ zone: z.zone!, document: documents.length > 1 ? z.document : null, parcelles: [] }); }
    groupes[index.get(k)!].parcelles.push(z.idu);
  }
  const cas: CasZonage = !lues.length ? 'non_lu' : groupes.length > 1 ? 'plusieurs_zones' : non_lues.length ? 'incomplet' : 'une_zone';
  return { cas, zones: toutes, groupes, non_lues, date: lues.length ? o.date ?? null : null, motif: cas === 'non_lu' ? o.motif ?? 'service de zonage indisponible' : null };
}

const jour = (iso: string | null) => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : null);
const nomGroupe = (g: { zone: string; document: string | null }) => (g.document ? `${g.zone} (document ${g.document})` : g.zone);

/**
 * Section « Zonage du PLU — lu avant le devis » du récapitulatif (markdown, pur). `unSeulTenant` : les contours forment
 * un seul tenant dont l'union a pu être faite (sinon le calcul sur l'ensemble est déjà exclu, quelle que soit la zone).
 */
export function markdownZonageAvantDevis(z: ZonageAvantDevis, o: { readonly reference: string; readonly unSeulTenant: boolean }): string {
  const n = z.zones.length;
  if (z.cas === 'non_lu') {
    return [
      '\n**Zonage du PLU — NON lu avant le devis**',
      `- ${z.motif!.charAt(0).toUpperCase()}${z.motif!.slice(1)} : la zone de chaque parcelle sera lue par le module Urbanisme, APRÈS la validation.`,
      `- Si les parcelles relèvent de zones différentes, l’urbanisme, le programme et le bilan ne porteront que sur la parcelle de référence ${code(o.reference)} — ${MENTION_UF}. Pour le savoir avant de payer, redemandez le devis plus tard ou vérifiez le zonage au Géoportail de l’urbanisme.`,
    ].join('\n');
  }
  const table = `| Parcelle | Zone lue au centre de la parcelle | Document |\n|---|---|---|\n${z.zones.map((p) => `| ${code(p.idu)}${p.idu === o.reference ? ' (référence)' : ''} | ${p.zone ?? (p.lu ? 'aucune zone publiée sur ce point' : 'non lue')} | ${p.document ?? '—'} |`).join('\n')}`;
  const zoneRef = z.zones.find((p) => p.idu === o.reference)?.zone ?? null;
  const lignes: string[] = [`\n**Zonage du PLU — lu avant le devis**${jour(z.date) ? ` (Géoportail de l’urbanisme, consulté le ${jour(z.date)})` : ''}`, table, ''];
  if (z.cas === 'une_zone') {
    lignes.push(o.unSeulTenant
      ? `- Les ${n} parcelles sont dans la même zone (**${nomGroupe(z.groupes[0])}**) : l’urbanisme, le programme et le bilan seront calculés sur l’ensemble (le module Urbanisme relit la zone à la livraison).`
      : `- Les ${n} parcelles sont dans la même zone (**${nomGroupe(z.groupes[0])}**), mais elles ne forment pas un seul tenant exploitable : le calcul ne portera pas sur l’ensemble (voir « Deux façons de continuer »).`);
  }
  if (z.cas === 'plusieurs_zones') {
    lignes.push(
      `- **Unité à cheval sur ${z.groupes.length} zones du PLU** : ${z.groupes.map((g) => `${nomGroupe(g)} — ${g.parcelles.map(code).join(', ')}`).join(' ; ')}.`,
      '- Mimmoza n’applique aucune règle de répartition entre zones : l’urbanisme, le programme et le bilan ne seront PAS calculés sur l’ensemble.',
      `\n**À choisir AVANT de valider (rien n’est débité avant votre validation)**\n1. **Traiter séparément** : une mission par zone — ${z.groupes.map((g) => `zone ${nomGroupe(g)} : ${g.parcelles.join(', ')}`).join(' ; ')}. Demandez un devis pour chaque liste.\n2. **Continuer sur la parcelle de référence** ${code(o.reference)}${zoneRef ? ` (zone ${zoneRef})` : ''} : la mission liste toutes les parcelles, mais l’urbanisme, le programme et le bilan ne portent que sur elle — réserve « ${MENTION_UF} ». Validez alors ce devis tel quel.`,
    );
  }
  if (z.non_lues.length) {
    lignes.push(`- Zone **non lue** pour ${z.non_lues.map(code).join(', ')} : elle n’est jamais supposée identique. Le module Urbanisme la relira à la livraison ; si elle reste non lue ou diffère, le calcul portera sur la parcelle de référence ${code(o.reference)} seule — ${MENTION_UF}.`);
  }
  lignes.push('- La zone est lue au centre de chaque parcelle : une parcelle elle-même à cheval sur deux zones n’est pas détectée.');
  return lignes.join('\n');
}

/** Phrase pour le modèle (consigne du tour) sur le zonage lu avant le devis. */
export function noteZonageAvantDevis(z: ZonageAvantDevis, reference: string): string {
  if (z.cas === 'une_zone') return `Zonage lu avant le devis : toutes les parcelles sont en zone ${nomGroupe(z.groupes[0])} (zone lue au centre de chaque parcelle). `;
  if (z.cas === 'plusieurs_zones') {
    return `ATTENTION — zonage lu avant le devis : l’unité est À CHEVAL SUR ${z.groupes.length} ZONES du PLU (${z.groupes.map((g) => `${nomGroupe(g)} : ${g.parcelles.join(', ')}`).join(' ; ')}). ` +
      `Dis-le clairement AVANT toute validation et demande à l’utilisateur de choisir : (1) traiter séparément, une mission par zone ; (2) continuer sur la parcelle de référence ${reference} seule, avec la réserve « ${MENTION_UF} ». N’invente aucune règle de répartition entre zones et ne valide rien à sa place. `;
  }
  if (z.cas === 'incomplet') return `Zonage lu avant le devis, mais NON LU pour ${z.non_lues.join(', ')} : dis-le, ne suppose pas la même zone ; le module Urbanisme la relira à la livraison (${MENTION_UF}). `;
  return `Le zonage n’a PAS pu être lu avant le devis (${z.motif}) : dis-le ; il sera lu par le module Urbanisme après la validation, et des zones différentes limiteraient le calcul à la parcelle de référence ${reference}. `;
}

// ── 2. Risques : union des lectures par parcelle ─────────────────────────────

export interface LectureRisques { readonly idu: string; readonly sortie: SortieLue | null }

export interface UnionRisques {
  readonly markdown: string;
  readonly resume: string;
  readonly lues: readonly string[];
  readonly non_lues: readonly { readonly idu: string; readonly motif: string }[];
  /** Nombre de lignes (catégories, faits) qui ne valent PAS pour toutes les parcelles lues. */
  readonly differences: number;
  /** true : aucune catégorie ni aucun fait rendu par la source, sur aucune parcelle. */
  readonly vide: boolean;
  readonly source: string | null;
}

function valeurLisible(v: unknown): string | null {
  if (v === true) return 'oui';
  if (v === false) return 'non';
  if (typeof v === 'number' && Number.isFinite(v)) return String(v).replace('.', ',');
  return tx(v, 80);
}

/**
 * Union des fiches Géorisques lues parcelle par parcelle (pur). Une ligne par catégorie et par valeur rendue : la colonne
 * « Parcelles » dit lesquelles. Une parcelle en échec est listée « non lue ». Aucun niveau n'est comparé ni fusionné.
 */
export function unionRisques(lectures: readonly LectureRisques[], o: { readonly mention: string }): UnionRisques {
  const total = lectures.length;
  const lues: string[] = [], non_lues: { idu: string; motif: string }[] = [];
  const categories = new Map<string, Map<string, { niveau: string; criteres: string; parcelles: string[] }>>();
  const faits = new Map<string, string[]>();
  const points = new Map<string, string[]>();
  let source: string | null = null;
  for (const l of lectures) {
    const s = l.sortie;
    if (!s || s.status !== 'ok') { non_lues.push({ idu: l.idu, motif: tx(s?.message, 160) ?? 'Géorisques indisponible' }); continue; }
    lues.push(l.idu);
    source = source ?? tx(s.source, 120);
    const d = obj(s.data);
    const p = tx(d.point_origine, 40) ?? 'commune';
    points.set(p, [...(points.get(p) ?? []), l.idu]);
    for (const c of (Array.isArray(d.categories) ? d.categories : []).map(obj).filter((x) => tx(x.nom, 80)).slice(0, 12)) {
      const nom = tx(c.nom, 80)!, niveau = valeurLisible(c.niveau_risque) ?? 'non mesuré', criteres = `${nb(c.criteres_mesures) ?? '?'} / ${nb(c.criteres_total) ?? '?'}`;
      const m = categories.get(nom) ?? new Map<string, { niveau: string; criteres: string; parcelles: string[] }>();
      const k = `${niveau}|${criteres}`;
      const e = m.get(k) ?? { niveau, criteres, parcelles: [] };
      e.parcelles.push(l.idu); m.set(k, e); categories.set(nom, m);
    }
    const lignes = Object.entries(obj(d.faits)).flatMap(([k, v]) => {
      const champs = Object.entries(obj(v)).map(([ck, cv]) => [ck, valeurLisible(cv)] as const).filter(([, cv]) => cv !== null);
      return champs.length ? [`${k.replace(/_/g, ' ')} : ${champs.map(([ck, cv]) => `${ck.replace(/_/g, ' ')} = ${cv}`).join(' ; ')}`] : [];
    });
    for (const f of lignes.slice(0, 12)) faits.set(f, [...(faits.get(f) ?? []), l.idu]);
  }
  const partout = (ids: readonly string[]) => ids.length === lues.length;
  const ou = (ids: readonly string[]) => (partout(ids)
    ? (lues.length === total ? `les ${total} parcelles` : `les ${lues.length} parcelles lues`)
    : `**${ids.map(code).join(', ')} seulement**`);
  let differences = 0;
  const rangs: string[] = [];
  for (const [nom, valeurs] of categories) {
    const vues = new Set<string>();
    for (const e of valeurs.values()) {
      e.parcelles.forEach((i) => vues.add(i));
      if (!partout(e.parcelles)) differences += 1;
      rangs.push(`| ${cellule(nom)} | ${cellule(e.niveau)} | ${e.criteres} | ${ou(e.parcelles)} |`);
    }
    const sans = lues.filter((i) => !vues.has(i));
    if (sans.length) rangs.push(`| ${cellule(nom)} | catégorie non rendue par la source | — | ${sans.map(code).join(', ')} |`);
  }
  const lignesFaits: string[] = [];
  for (const [f, ids] of faits) { if (!partout(ids)) differences += 1; lignesFaits.push(`- ${f} — ${ou(ids)}`); }
  const vide = !rangs.length && !lignesFaits.length;
  const cadastre = points.get('cadastre') ?? [], adresse = points.get('adresse_dans_parcelle') ?? [];
  const commune = lues.filter((i) => !cadastre.includes(i) && !adresse.includes(i));
  const md = [
    `### Risques (Géorisques) — ${total} parcelles`,
    `Une lecture Géorisques par parcelle (${lues.length} lue${lues.length > 1 ? 's' : ''} sur ${total}). Ce tableau en fait l’union : chaque ligne dit sur quelles parcelles elle vaut.`,
    cadastre.length ? `- Mesure au point cadastral : ${cadastre.map(code).join(', ')}.` : '',
    adresse.length ? `- Mesure au point d’adresse situé dans la parcelle (centre cadastral indisponible) : ${adresse.map(code).join(', ')}.` : '',
    commune.length ? `- Mesure à la commune (aucun point cadastral vérifié) — ne vaut pas test à la parcelle : ${commune.map(code).join(', ')}.` : '',
    rangs.length ? `\n| Catégorie | Niveau de risque | Critères mesurés | Parcelles concernées |\n|---|---|---|---|\n${rangs.slice(0, 40).join('\n')}` : '',
    lignesFaits.length ? `\n**Faits relevés**\n${lignesFaits.slice(0, 40).join('\n')}` : '',
    vide ? '' : differences
      ? `\n**${differences} ligne${differences > 1 ? 's' : ''} ne vale${differences > 1 ? 'nt' : ''} que pour une partie de l’unité** (parcelles nommées en gras) : un risque relevé sur une seule parcelle concerne tout projet qui s’étend sur elle.`
      : `\nLecture identique sur les ${lues.length} parcelles lues.`,
    non_lues.length ? `\n**Risques NON lus** : ${non_lues.map((x) => `${code(x.idu)} (${x.motif})`).join(' ; ')}. Une parcelle non lue n’est ni « sûre » ni « risquée » : à vérifier sur Géorisques — ${MENTION_UF}.` : '',
    '\nChaque lecture est faite en un point (centre de la parcelle) : un aléa qui ne touche qu’une partie d’une parcelle peut ne pas apparaître. Un critère non mesuré n’est ni « sûr » ni « risqué ». ' + o.mention,
    `\nSource : Géorisques (${source ?? 'risk-study'}).`,
  ].filter(Boolean).join('\n');
  return {
    markdown: md, lues, non_lues, differences, vide, source,
    resume: `Risques Géorisques lus sur ${lues.length} parcelle${lues.length > 1 ? 's' : ''} sur ${total}${differences ? `, ${differences} différence${differences > 1 ? 's' : ''} entre parcelles` : lues.length > 1 ? ', lecture identique' : ''}${non_lues.length ? `, ${non_lues.length} non lue${non_lues.length > 1 ? 's' : ''}` : ''}.`,
  };
}

// ── 3. Prescriptions et servitudes : relevé par parcelle ─────────────────────

export interface LectureContraintes { readonly idu: string; readonly prescriptions: SortieLue | null; readonly servitudes: SortieLue | null }
export interface LigneContrainte { readonly nature: 'prescription' | 'servitude'; readonly libelle: string; readonly parcelles: readonly string[] }
export interface ReleveContraintes {
  readonly lignes: readonly LigneContrainte[];
  readonly non_lues: readonly { readonly idu: string; readonly quoi: string }[];
  /** Lignes absentes de la parcelle de référence (donc absentes de la synthèse et de l'enveloppe). */
  readonly hors_reference: number;
}

/** Relevé des prescriptions (GPU) et des servitudes (SUP) lues au centre de chaque parcelle (pur). */
export function releveContraintes(lectures: readonly LectureContraintes[], reference: string): ReleveContraintes {
  const lignes = new Map<string, { nature: 'prescription' | 'servitude'; libelle: string; parcelles: string[] }>();
  const non_lues: { idu: string; quoi: string }[] = [];
  const noter = (nature: 'prescription' | 'servitude', libelle: string, idu: string) => {
    const k = `${nature}|${libelle.toLowerCase()}`;
    const e = lignes.get(k) ?? { nature, libelle, parcelles: [] };
    if (!e.parcelles.includes(idu)) e.parcelles.push(idu);
    lignes.set(k, e);
  };
  for (const l of lectures) {
    if (l.prescriptions?.status === 'ok') {
      const ps = obj(l.prescriptions.data).prescriptions;
      for (const p of (Array.isArray(ps) ? ps : []).map(obj).slice(0, 30)) {
        const lib = tx(p.libelle, 160) ?? (tx(p.typepsc, 6) ? `prescription de type ${tx(p.typepsc, 6)}${tx(p.stypepsc, 6) ? `-${tx(p.stypepsc, 6)}` : ''} (sans libellé)` : null);
        if (lib) noter('prescription', lib, l.idu);
      }
    } else non_lues.push({ idu: l.idu, quoi: 'prescriptions' });
    if (l.servitudes?.status === 'ok') {
      const ss = obj(l.servitudes.data).servitudes;
      for (const s of (Array.isArray(ss) ? ss : []).map(obj).slice(0, 30)) {
        const lib = [tx(s.categorie, 12), tx(s.nom, 160) ?? tx(s.libelle, 160)].filter(Boolean).join(' — ');
        if (lib) noter('servitude', lib, l.idu);
      }
    } else non_lues.push({ idu: l.idu, quoi: 'servitudes' });
  }
  const liste = [...lignes.values()];
  return { lignes: liste, non_lues, hors_reference: liste.filter((x) => !x.parcelles.includes(reference)).length };
}

/** Lecture d'un relevé reçu d'un outil (forme de `ReleveContraintes`) ; null si illisible. Pur. */
export function lireReleveContraintes(v: unknown): ReleveContraintes | null {
  const o = obj(v);
  if (!Array.isArray(o.lignes) || !Array.isArray(o.non_lues)) return null;
  const lignes = o.lignes.map(obj).flatMap((l): LigneContrainte[] => {
    const lib = tx(l.libelle, 200), ps = Array.isArray(l.parcelles) ? l.parcelles.filter((x): x is string => typeof x === 'string').map((x) => x.slice(0, 20)) : [];
    return lib && ps.length && (l.nature === 'prescription' || l.nature === 'servitude') ? [{ nature: l.nature, libelle: lib, parcelles: ps }] : [];
  });
  const non_lues = o.non_lues.map(obj).flatMap((x) => (tx(x.idu, 20) && tx(x.quoi, 20) ? [{ idu: tx(x.idu, 20)!, quoi: tx(x.quoi, 20)! }] : []));
  return { lignes, non_lues, hors_reference: nb(o.hors_reference) ?? 0 };
}

/** Section « prescriptions et servitudes par parcelle » de la synthèse d'urbanisme d'une unité (markdown, pur). */
export function markdownContraintes(r: ReleveContraintes, o: { readonly parcelles: readonly string[]; readonly reference: string }): string {
  const n = o.parcelles.length;
  const ou = (ids: readonly string[]) => (ids.length === n ? `les ${n} parcelles` : `**${ids.map(code).join(', ')} seulement**`);
  const echecs = new Map<string, string[]>();
  for (const x of r.non_lues) echecs.set(x.idu, [...(echecs.get(x.idu) ?? []), x.quoi]);
  return [
    `### Prescriptions et servitudes — lues sur chacune des ${n} parcelles`,
    r.lignes.length
      ? `| Nature | Libellé publié | Parcelles concernées |\n|---|---|---|\n${r.lignes.slice(0, 40).map((l) => `| ${l.nature === 'prescription' ? 'Prescription (PLU)' : 'Servitude (SUP)'} | ${cellule(l.libelle)} | ${ou(l.parcelles)} |`).join('\n')}`
      : 'Aucune prescription ni servitude publiée au Géoportail de l’urbanisme au centre des parcelles lues (une absence n’est pas une preuve).',
    r.hors_reference
      ? `\n**${r.hors_reference} ligne${r.hors_reference > 1 ? 's' : ''} relevée${r.hors_reference > 1 ? 's' : ''} hors de la parcelle de référence** ${code(o.reference)} : la synthèse et l’enveloppe ci-dessus ne lisent que les prescriptions et servitudes de la parcelle de référence — celles des autres parcelles sont à reporter sur le projet, ${MENTION_UF}.`
      : r.lignes.length ? `\nLa synthèse et l’enveloppe ci-dessus lisent les prescriptions et servitudes de la parcelle de référence ${code(o.reference)}.` : '',
    echecs.size ? `\n**Non lu** : ${[...echecs].map(([idu, q]) => `${code(idu)} (${q.join(', ')})`).join(' ; ')} — ni présent ni absent : à vérifier, ${MENTION_UF}.` : '',
    '\nLecture au centre de chaque parcelle : une prescription ou une servitude qui ne touche qu’un bord de parcelle peut ne pas apparaître.',
  ].filter(Boolean).join('\n');
}
