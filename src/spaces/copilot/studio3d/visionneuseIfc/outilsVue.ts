// src/spaces/copilot/studio3d/visionneuseIfc/outilsVue.ts
//
// BIM-10 — outils PURS de la vue (testés par node --test, sans three.js) :
//   · hauteursNiveaux  : tranche verticale de chaque niveau DANS LE REPÈRE DE LA SCÈNE (déduite des éléments du niveau :
//                        l'IFC est recentré par web-ifc, l'élévation déclarée ne suffit pas) → coupe par niveau ;
//   · boiteDepuisParts : boîte de coupe (6 plans) à partir de curseurs 0-1 sur les bornes ;
//   · accrocherSommet  : mesure fiable — le point cliqué est remplacé par le SOMMET le plus proche de l'élément touché ;
//   · legendeCapture   : légende de la capture PNG (lots cochés, couleurs, montants, total) ;
//   · csvSelection     : export CSV de la sélection (éléments, lots, lignes du chiffrage, montants).
import { LOTS } from '../../../../lib/bim/contratChiffrage.ts';
import type { Bornes, Morceau, Point3 } from './geometrie.ts';
import { libelleClasse, liensChiffrage, LIBELLES_PROVENANCE, type IndexChiffrage, type LotElement } from './maquette.ts';
import type { CleLot, TableauLots } from './selectionLots.ts';
import type { MaquetteIfc } from './types.ts';

export interface TrancheNiveau { readonly id: number; readonly nom: string; readonly basY: number; readonly hautY: number }

/** Tranche [bas, haut] de chaque niveau qui a des éléments maillés, triée de bas en haut ; haut = bas du niveau suivant. */
export function hauteursNiveaux(m: MaquetteIfc, morceaux: readonly Morceau[]): TrancheNiveau[] {
  const bas = new Map<number, number>();
  let maxY = -Infinity;
  for (const x of morceaux) {
    const niv = m.objets.get(x.id)?.niveau ?? null;
    let mn = Infinity;
    const p = x.positions;
    for (let i = 1; i < p.length; i += 3) { const y = p[i]!; if (y < mn) mn = y; if (y > maxY) maxY = y; }
    if (niv === null || !Number.isFinite(mn)) continue;
    const b = bas.get(niv);
    if (b === undefined || mn < b) bas.set(niv, mn);
  }
  const liste = m.niveaux.filter((n) => bas.has(n.id)).map((n) => ({ id: n.id, nom: n.nom, basY: bas.get(n.id)! }))
    .sort((a, b) => a.basY - b.basY || a.id - b.id);
  return liste.map((n, i) => ({ ...n, hautY: i + 1 < liste.length ? Math.max(n.basY, liste[i + 1]!.basY - 0.01) : maxY }));
}

export interface PartsBoite { readonly x: readonly [number, number]; readonly y: readonly [number, number]; readonly z: readonly [number, number] }
export const BOITE_ENTIERE: PartsBoite = { x: [0, 1], y: [0, 1], z: [0, 1] };

const borne01 = (v: number) => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));
/** Curseurs 0-1 → boîte de coupe dans le repère de la scène (min ≤ max garanti). */
export function boiteDepuisParts(b: Bornes, p: PartsBoite): Bornes {
  const axe = (k: 0 | 1 | 2, [a, z]: readonly [number, number]): [number, number] => {
    const lo = Math.min(borne01(a), borne01(z)), hi = Math.max(borne01(a), borne01(z));
    const d = b.max[k] - b.min[k];
    return [b.min[k] + lo * d, b.min[k] + hi * d];
  };
  const [x0, x1] = axe(0, p.x), [y0, y1] = axe(1, p.y), [z0, z1] = axe(2, p.z);
  return { min: [x0, y0, z0], max: [x1, y1, z1] };
}

/** Seuil d'accrochage (m) selon la distance de la caméra à la cible. */
export const seuilAccroche = (distanceCamera: number): number => Math.max(0.02, distanceCamera / 120);

/** Sommet de l'élément le plus proche du point cliqué, s'il est à moins de `seuil` ; sinon le point lui-même. */
export function accrocherSommet(morceaux: readonly Morceau[], point: Point3, seuil: number): { point: Point3; accroche: boolean } {
  let best: Point3 | null = null, d2 = seuil * seuil;
  for (const m of morceaux) {
    const p = m.positions;
    for (let i = 0; i < p.length; i += 3) {
      const dx = p[i]! - point[0], dy = p[i + 1]! - point[1], dz = p[i + 2]! - point[2];
      const d = dx * dx + dy * dy + dz * dz;
      if (d <= d2) { d2 = d; best = [p[i]!, p[i + 1]!, p[i + 2]!]; }
    }
  }
  return best ? { point: best, accroche: true } : { point, accroche: false };
}

const eur = (n: number) => `${Math.round(n).toLocaleString('fr-FR')} € HT`;

export interface LegendeCapture { readonly titre: string; readonly lignes: readonly { readonly couleur: readonly [number, number, number]; readonly texte: string }[]; readonly pied: string | null }

/** Légende de la capture : lots cochés (ou tous les lots chiffrés si aucun n'est coché) avec leur montant. */
export function legendeCapture(t: TableauLots, coches: ReadonlySet<CleLot>, couleur: (code: string) => readonly [number, number, number], titre: string): LegendeCapture {
  const choisis = t.lignes.filter((l) => (coches.size ? coches.has(l.lot) : (l.montantHT ?? 0) > 0));
  const lignes = choisis.map((l) => ({ couleur: couleur(l.lot), texte: `${l.lot} ${l.libelle}${l.montantHT !== null ? ` — ${eur(l.montantHT)}` : ' — non chiffré'}${l.avec3d ? '' : ' (sans 3D)'}` }));
  const somme = choisis.reduce((s, l) => s + (l.montantHT ?? 0), 0);
  const pied = t.totalHT !== null ? `${coches.size ? 'Sélection' : 'Total'} : ${eur(somme)}${coches.size ? ` sur ${eur(t.totalHT)}` : ''} · estimation Mimmoza` : null;
  return { titre, lignes, pied };
}

const champ = (v: unknown): string => {
  const s = v === null || v === undefined ? '' : String(v);
  return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const nombreFr = (n: number | null | undefined): string => (n === null || n === undefined || !Number.isFinite(n) ? '' : String(Math.round(n * 100) / 100).replace('.', ','));

/**
 * CSV (séparateur « ; », virgule décimale, BOM pour Excel) : une ligne par élément × ligne du chiffrage liée
 * (élément sans ligne : une ligne, colonnes du chiffrage vides). Lots sans élément mais cochés : ligne « montant seul ».
 */
export function csvSelection(m: MaquetteIfc, ids: Iterable<number>, lots: ReadonlyMap<number, LotElement>, index: IndexChiffrage | null, lotsSansElement: readonly string[] = []): string {
  const tete = ['GlobalId', 'Classe IFC', 'Nom', 'Niveau', 'Lot', 'Libellé du lot', 'Provenance du lot', 'Ligne du chiffrage', 'Désignation', 'Quantité', 'Unité', 'PU HT (€)', 'Montant HT de la ligne (€)', 'Lien'];
  const lignes = [tete.join(';')];
  const libLot = (c: string) => LOTS.find((l) => l.code === c)?.libelle ?? '';
  for (const id of [...new Set(ids)].sort((a, b) => a - b)) {
    const o = m.objets.get(id);
    if (!o) continue;
    const lot = lots.get(id) ?? null;
    const niveau = o.niveau !== null ? m.objets.get(o.niveau)?.nom ?? '' : 'Hors structure';
    const base = [o.globalId ?? `#${o.id}`, libelleClasse(o.classe), o.nom ?? '', niveau, lot?.lot ?? '', lot ? libLot(lot.lot) : '', lot ? LIBELLES_PROVENANCE[lot.provenance] : ''];
    const liens = liensChiffrage(o, index).liens;
    if (liens.length === 0) { lignes.push([...base, '', '', '', '', '', '', ''].map(champ).join(';')); continue; }
    for (const l of liens) {
      const x = l.ligne;
      lignes.push([...base, x.id, x.designation, nombreFr(x.quantite), x.unite, nombreFr(x.prixUnitaireHT), nombreFr(x.montantHT), l.par === 'pset' ? 'cité par l’IFC' : 'cité par le chiffrage'].map(champ).join(';'));
    }
  }
  if (index) for (const code of lotsSansElement) {
    const t = index.chiffrage.lots.find((l) => l.lot === code);
    if (t) lignes.push(['', '', '', '', code, libLot(code), 'montant seul (sans 3D)', '', '', '', '', '', nombreFr(t.montantHT), ''].map(champ).join(';'));
  }
  return `\uFEFF${lignes.join('\r\n')}\r\n`;
}
