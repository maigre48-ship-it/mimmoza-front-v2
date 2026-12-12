// supabase/functions/_shared/mission-carte/unite-recap-lisible.ts
// =============================================================================
// MULTI-PARCELLES-UI-2 (12/12/2026) — récapitulatif des parcelles AVANT le devis, en présentation LISIBLE, et choix
// explicite proposé au configurateur quand le calcul ne peut pas porter sur l'ensemble.
//
// INTERRUPTEUR : COPILOT_MISSION_MULTI_PARCELLES=actif (ÉTEINT par défaut). Éteint : rien de ce module n'est appelé.
//
// Module PUR (aucun réseau, aucune donnée inventée, aucune règle). Il ne calcule rien : il met en forme l'unité
// (`calculerUniteFonciere`) et le zonage lu avant le devis (`zonageAvantDevis`) déjà établis par MULTI-PARCELLES-1 / -2.
// Défauts relevés sur les rendus (UI-CAPTURES-1, § 4.5) et corrigés ici :
//   · chaque parcelle est désignée par sa section et son numéro (« ZY 1 ») ; l'identifiant complet à 14 caractères
//     n'est écrit qu'UNE fois, dans la liste « Identifiants cadastraux » ;
//   · plus de séparateur « | » ni de « + » dans les phrases : les groupes sont écrits en toutes lettres ;
//   · un seul tableau, étroit (parcelle, surface, zone) : il tient sur un téléphone de 390 px sans couper un mot ;
//   · la source n'est plus répétée, les réserves ne redisent pas la contiguïté.
// Les textes d'origine (`markdownUnite`, `markdownZonageAvantDevis`) restent disponibles à l'identique : ce module est
// une présentation de plus, choisie par l'appelant (`recapParcellesAvantDevis(…, { lisible: true })`).
// Jamais « conforme » ; ce qui n'est pas vérifié est dit « à valider par un professionnel ».
// =============================================================================

import { MENTION_UF, verdictUnite, type UniteFonciere } from './unite-fonciere.ts';
import type { ZonageAvantDevis } from './unite-lectures.ts';
import type { ChoixUniteMission, MotifChoixUnite, ParcelleNommee } from '../conversation/blocs.ts';
import { enumerer } from './choix-unite.ts';

// Ce que le SITE utilise (règle du bouton, phrases, demande d'un groupe) vit dans choix-unite.ts, sans dépendance vers
// unite-fonciere.ts (qui lit `Deno`) ; ré-exporté ici.
export { PHRASE_MOTIF_CHOIX, choixUniteValide, demandeDuGroupe, enumerer, type VoieUnite } from './choix-unite.ts';

const m2 = (n: number) => `${String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} m²`;
const fr1 = (n: number) => String(n).replace('.', ',');
const jour = (iso: string | null) => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : null);
const cellule = (t: string) => t.replace(/\|/g, '/').replace(/\s+/g, ' ');

const RE_IDU = /^((?:2[AB]|\d{2})\d{3})(\d{3})([0-9A-Z]{2})(\d{4})$/;

/**
 * Nom court de chaque parcelle : section et numéro (« ZY 1 », « A 12 »), lus dans l'identifiant cadastral lui-même.
 * Deux parcelles de même section et de même numéro (communes ou préfixes différents) gardent leur identifiant complet :
 * un nom court n'est jamais ambigu. Identifiant illisible : rendu tel quel. Pur.
 */
export function nomsCourts(idus: readonly string[]): Map<string, string> {
  const court = (idu: string) => { const r = RE_IDU.exec(idu); return r ? `${r[3].replace(/^0/, '')} ${Number(r[4])}` : idu; };
  const compte = new Map<string, number>();
  for (const i of new Set(idus)) compte.set(court(i), (compte.get(court(i)) ?? 0) + 1);
  return new Map(idus.map((i) => [i, (compte.get(court(i)) ?? 0) > 1 ? i : court(i)]));
}

// ── Choix explicite au configurateur ─────────────────────────────────────────

/**
 * Choix à faire AVANT de valider, quand l'urbanisme, le programme et le bilan ne peuvent pas porter sur l'ensemble des
 * parcelles. Transmis au bloc `configurateur_mission` (`choixUnite`, contrat des blocs) : le site exige alors un choix
 * explicite.
 */
export type ChoixUnite = ChoixUniteMission;
export type { MotifChoixUnite, ParcelleNommee };

/**
 * Le choix à proposer, ou null quand le calcul peut porter sur l'ensemble (ou que rien ne permet de trancher : zonage
 * non lu ou lu en partie — c'est alors le module Urbanisme qui relit, comme avant). Pur ; aucune règle de répartition.
 */
export function choixUnite(u: UniteFonciere, z: ZonageAvantDevis | null): ChoixUnite | null {
  const noms = nomsCourts(u.parcelles.map((p) => p.idu));
  const nommer = (idu: string): ParcelleNommee => ({ idu, nom: noms.get(idu) ?? idu });
  const zoneRef = z?.zones.find((p) => p.idu === u.reference)?.zone ?? null;
  const base = { reference: nommer(u.reference), ...(zoneRef ? { zoneReference: zoneRef } : {}) };
  const v = verdictUnite(u);
  const tenants = () => (u.groupes.length > 1 ? u.groupes.map((g, i) => ({ libelle: `Terrain ${i + 1}`, parcelles: g.map(nommer) })) : []);
  if (v === 'non_contigues') return { motif: 'non_contigues', ...base, groupes: tenants() };
  if (v === 'non_verifiable') return { motif: 'contiguite_non_verifiable', ...base, groupes: tenants() };
  if (!u.union_faite) return { motif: 'contours_non_raccordables', ...base, groupes: [] };
  if (z?.cas === 'plusieurs_zones') {
    return { motif: 'plusieurs_zones', ...base, groupes: z.groupes.map((g) => ({ libelle: `Zone ${g.zone}${g.document ? ` (document ${g.document})` : ''}`, parcelles: g.parcelles.map(nommer) })) };
  }
  return null;
}

// ── Récapitulatif lisible ────────────────────────────────────────────────────

/**
 * Récapitulatif des parcelles choisies, AVANT le devis (markdown, pur). `z` : zonage lu avant le devis, ou null s'il n'a
 * pas été demandé. `choixAuDevis` : le configurateur affiché dessous porte le choix explicite (sinon le texte dit de
 * redemander un devis par groupe).
 */
export function markdownRecapLisible(u: UniteFonciere, z: ZonageAvantDevis | null, o: { readonly choixAuDevis?: boolean } = {}): string {
  const n = u.parcelles.length;
  const noms = nomsCourts(u.parcelles.map((p) => p.idu));
  const nom = (idu: string) => noms.get(idu) ?? idu;
  const v = verdictUnite(u);
  const choix = choixUnite(u, z);
  const zonesLues = z !== null && z.cas !== 'non_lu';
  const communes = [...new Set(u.parcelles.map((p) => p.commune ?? ''))];
  const plusieursCommunes = communes.length > 1;
  const documents = z ? [...new Set(z.zones.map((p) => p.document).filter((d): d is string => !!d))] : [];

  // 1. Un seul tableau, étroit : parcelle, (commune si elles diffèrent), surface, (zone si elle a été lue).
  const entetes = ['Parcelle', ...(plusieursCommunes ? ['Commune'] : []), 'Surface', ...(zonesLues ? ['Zone du PLU'] : [])];
  const lignes = u.parcelles.map((p) => {
    const zp = z?.zones.find((x) => x.idu === p.idu);
    const surface = p.contenance_m2 !== null ? m2(p.contenance_m2) : p.aire_contour_m2 !== null ? `non publiée (contour : ${m2(p.aire_contour_m2)})` : 'non publiée';
    const zone = zp?.zone ?? (zp?.lu ? 'aucune zone publiée' : 'non lue');
    return `| **${nom(p.idu)}**${p.idu === u.reference ? ' (référence)' : ''} | ${plusieursCommunes ? `${cellule(p.commune ?? '—')} | ` : ''}${surface} |${zonesLues ? ` ${cellule(zone)} |` : ''}`;
  });
  const total = u.surface_totale_m2 !== null ? `**${m2(u.surface_totale_m2)}** (somme des surfaces cadastrales)`
    : u.aire_contours_m2 !== null ? `${m2(u.aire_contours_m2)} (somme des aires des contours, indicative : la surface cadastrale d’au moins une parcelle n’est pas publiée)` : 'non calculable';
  const groupesTenants = u.groupes.map((g, i) => `terrain ${i + 1} : ${enumerer(g.map(nom))}`).join(' ; ');
  const contiguite = v === 'un_seul_tenant'
    ? `**un seul tenant** d’après les contours du cadastre (limite commune mesurée : ${u.limites_communes.map((l) => `${nom(l.a)} et ${nom(l.b)}, ${fr1(l.longueur_m)} m`).join(' ; ')}).`
    : v === 'non_contigues'
      ? `**parcelles NON contiguës** — ${u.groupes.length} terrains séparés (${groupesTenants})${u.distance_min_groupes_m !== null ? `, distance minimale mesurée : ${fr1(u.distance_min_groupes_m)} m` : ''}.`
      : '**non vérifiable** (contour cadastral absent pour au moins une parcelle).';

  const md: string[] = [
    `### Vos ${n} parcelles`,
    `| ${entetes.join(' | ')} |\n|${entetes.map(() => '---').join('|')}|`,
    ...lignes,
    '',
    ...(plusieursCommunes ? [] : [`- Commune : ${communes[0] || 'non précisée par le cadastre'}`]),
    `- Surface totale : ${total}`,
    `- Contiguïté : ${contiguite}`,
    `- Parcelle de référence : **${nom(u.reference)}** (${u.parcelles.find((p) => p.idu === u.reference)?.contenance_m2 != null ? 'la plus grande surface cadastrale' : 'la première de la liste'}) ; le marché est mesuré à son centre.`,
  ];

  // 2. Zonage lu avant le devis.
  if (z) {
    if (z.cas === 'non_lu') {
      md.push(
        `- Zonage du PLU : **non lu avant le devis** (${z.motif}). La zone de chaque parcelle sera lue par le module Urbanisme, après la validation ; si les zones diffèrent, l’urbanisme, le programme et le bilan ne porteront que sur la parcelle de référence — ${MENTION_UF}. Pour le savoir avant de payer, redemandez le devis plus tard ou vérifiez le zonage au Géoportail de l’urbanisme.`,
      );
    } else {
      md.push(`- Zonage du PLU : zone lue au centre de chaque parcelle${jour(z.date) ? `, au Géoportail de l’urbanisme, le ${jour(z.date)}` : ''}${documents.length ? ` (document${documents.length > 1 ? 's' : ''} ${documents.join(', ')})` : ''}. Une parcelle elle-même à cheval sur deux zones n’est pas détectée.`);
      if (z.cas === 'une_zone') {
        md.push(v === 'un_seul_tenant' && u.union_faite
          ? `- Les ${n} parcelles sont dans la même zone (**${z.groupes[0].zone}**) : l’urbanisme, le programme et le bilan seront calculés sur l’ensemble (le module Urbanisme relit la zone à la livraison).`
          : `- Les ${n} parcelles sont dans la même zone (**${z.groupes[0].zone}**), mais elles ne forment pas un seul terrain exploitable : le calcul ne portera pas sur l’ensemble.`);
      }
      if (z.cas === 'plusieurs_zones') {
        md.push(
          `\n**Unité à cheval sur ${z.groupes.length} zones du PLU**`,
          ...z.groupes.map((g) => `- Zone ${g.zone}${g.document ? ` (document ${g.document})` : ''} : ${enumerer(g.parcelles.map(nom))}`),
          'Mimmoza n’applique aucune règle de répartition entre zones : l’urbanisme, le programme et le bilan ne seront PAS calculés sur l’ensemble.',
        );
      }
      if (z.non_lues.length) {
        md.push(`- Zone **non lue** pour ${enumerer(z.non_lues.map(nom))} : elle n’est jamais supposée identique. Le module Urbanisme la relira à la livraison ; si elle reste non lue ou diffère, le calcul portera sur la parcelle de référence seule — ${MENTION_UF}.`);
      }
    }
  } else if (v === 'un_seul_tenant' && u.union_faite) {
    md.push('- Urbanisme, programme et bilan : calculés sur l’ensemble si toutes les parcelles sont dans la même zone du PLU (vérifié par le module Urbanisme).');
  }

  // 3. Le choix, dit une seule fois (un seul intitulé, que le motif soit le zonage ou la contiguïté).
  if (choix) {
    const parQuoi = choix.motif === 'plusieurs_zones' ? 'une mission par zone' : 'une mission par terrain d’un seul tenant';
    md.push(
      `\n**Votre choix avant de valider** (rien n’est débité avant votre validation)`,
      ...(choix.groupes.length > 1 ? [`- **Traiter séparément** : ${parQuoi}. ${o.choixAuDevis ? 'Le devis ci-dessous prépare la demande de chaque groupe.' : 'Demandez un devis pour chaque groupe de parcelles.'}`] : []),
      `- **Continuer sur la parcelle de référence ${choix.reference.nom}**${choix.zoneReference ? ` (zone ${choix.zoneReference})` : ''} : la mission liste toutes les parcelles, mais l’urbanisme, le programme et le bilan ne portent que sur elle — réserve « ${MENTION_UF} ».${o.choixAuDevis ? ' Cochez-le dans le devis ci-dessous.' : ''}`,
    );
  }

  // 4. Réserves : seulement ce qui n'a pas déjà été dit plus haut.
  const reserves: string[] = [];
  if (v === 'un_seul_tenant' && !u.union_faite) reserves.push('Les parcelles se touchent, mais leurs contours ne se raccordent pas assez proprement pour en tirer un contour unique : l’enveloppe n’est pas calculée sur l’ensemble.');
  for (const c of u.contacts_ponctuels) reserves.push(`${nom(c.a)} et ${nom(c.b)} ne se touchent que par un point (limite commune mesurée : ${fr1(c.longueur_m)} m) : ce contact n’est pas retenu comme une contiguïté.`);
  if (u.codes_insee.length > 1) reserves.push(`Les parcelles relèvent de ${u.codes_insee.length} communes : les documents d’urbanisme peuvent différer.`);
  reserves.push(`Une unité foncière suppose un même propriétaire (ou une même indivision) : Mimmoza ne le vérifie pas — ${MENTION_UF}.`);
  reserves.push('La contiguïté est un constat sur les contours du plan cadastral (non opposable, précision variable d’une feuille à l’autre) : une voie, un chemin ou un cours d’eau non cadastré entre deux parcelles peut ne pas apparaître.');
  md.push(`\n**Réserves**`, ...reserves.map((r) => `- ${r}`));

  // 5. Identifiants complets : une seule fois, ici.
  md.push(
    `\n**Identifiants cadastraux**`,
    ...u.parcelles.map((p) => (nom(p.idu) === p.idu ? `- \`${p.idu}\`` : `- ${nom(p.idu)} : \`${p.idu}\``)),
    '\nDans ce devis, chaque module est compté une fois pour la mission, quel que soit le nombre de parcelles.',
    '\nSource : plan cadastral (IGN, API Carto).',
  );
  return md.join('\n');
}

/**
 * Récapitulatif « à corriger » (une référence n'a pas été lue au cadastre), sans la source répétée entre parenthèses.
 * `message` : motif rendu par la résolution, recopié ; seule la mention de la source est déplacée en fin de texte.
 */
export function markdownRecapACorriger(message: string): string {
  const motif = message.replace(/\s*\((?:API Carto, )?API Carto cadastre \(IGN, PCI\)\)/g, '').replace(/\s+:/g, ' :').trim();
  return [
    '### Une parcelle est à corriger',
    `Une des parcelles désignées n’a pas pu être lue au cadastre : ${motif}${/[.!?]$/.test(motif) ? '' : '.'}`,
    '\nSi vous validez en l’état, le module « Identification foncière » échouera et la mission sera remboursée. Corrigez la liste des références, puis demandez un nouveau devis.',
    '\nSource : plan cadastral (IGN, API Carto).',
  ].join('\n');
}
