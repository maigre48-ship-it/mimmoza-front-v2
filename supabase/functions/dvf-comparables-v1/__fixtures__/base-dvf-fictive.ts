// supabase/functions/dvf-comparables-v1/__fixtures__/base-dvf-fictive.ts — DVF-COMPARABLES-2 (tests uniquement)
// ⚠️ FICTIF : lignes au format de la vue `dvf` de la base Mimmoza (sans coordonnées), générées par une formule fixe.
// Commune fictive 99101 (département 99 inexistant) = GRANDE_VILLE_FICTIVE. Aucune vente réelle.
import type { ClientBaseDvf, LigneBaseDvf } from '../ventesRecentesCommune.ts';

const VEFA = "Vente en l'état futur d'achèvement";
const iso = (a: number, m: number, j: number) => `${a}-${String(m).padStart(2, '0')}-${String(j).padStart(2, '0')}`;

/**
 * 2025-01 → 2026-06 (18 mois). Par mois : 6 appartements (prix au m² de base 4 000 en 2025 S1, 4 200 en 2026 S1 : +5 %)
 * et 2 maisons (3 000 puis 3 150). Chaque appartement a une ligne répétée (deuxième parcelle) et une dépendance.
 * Plus : une vente groupée (2 appartements, une valeur), un prix hors bornes, une VEFA sans surface, une VEFA avec surface.
 */
export function baseDvfFictive(): LigneBaseDvf[] {
  const out: LigneBaseDvf[] = [];
  const l = (o: Partial<LigneBaseDvf>): LigneBaseDvf => ({
    date_mutation: null, nature_mutation: 'Vente', valeur_fonciere: null, type_local: null, surface_reelle_bati: null,
    nombre_pieces_principales: null, code_postal: '99100', commune: 'GRANDE-VILLE-FICTIF', ...o,
  });
  for (let k = 0; k < 18; k++) {
    const a = 2025 + Math.floor(k / 12), m = 1 + (k % 12);
    const niveau = a === 2026 ? 1.05 : m >= 7 ? 1.02 : 1;
    for (let i = 0; i < 6; i++) {
      const surface = 40 + i * 10;
      const prix = Math.round(4000 * niveau * (0.9 + i * 0.04));
      const v = prix * surface;
      const date = iso(a, m, 2 + i * 4);
      out.push(l({ date_mutation: date, valeur_fonciere: v, type_local: 'Appartement', surface_reelle_bati: surface, nombre_pieces_principales: 2 }));
      out.push(l({ date_mutation: date, valeur_fonciere: v, type_local: 'Appartement', surface_reelle_bati: surface, nombre_pieces_principales: 2 }));
    }
    for (let i = 0; i < 2; i++) {
      const surface = 100 + i * 20;
      const v = Math.round(3000 * niveau * (0.95 + i * 0.1)) * surface;
      out.push(l({ date_mutation: iso(a, m, 5 + i * 10), valeur_fonciere: v, type_local: 'Maison', surface_reelle_bati: surface, nombre_pieces_principales: 5 }));
    }
  }
  // Vente groupée (deux appartements, une seule valeur foncière) : écartée.
  out.push(l({ date_mutation: '2026-03-10', valeur_fonciere: 700000, type_local: 'Appartement', surface_reelle_bati: 50, nombre_pieces_principales: 2 }));
  out.push(l({ date_mutation: '2026-03-10', valeur_fonciere: 700000, type_local: 'Appartement', surface_reelle_bati: 70, nombre_pieces_principales: 3 }));
  // Hors bornes (300 €/m²) : écartée.
  out.push(l({ date_mutation: '2026-04-11', valeur_fonciere: 15000, type_local: 'Appartement', surface_reelle_bati: 50, nombre_pieces_principales: 2 }));
  // VEFA sans surface (pas de Carrez dans la base) : écartée ; VEFA avec surface : neuf.
  out.push(l({ date_mutation: '2026-05-12', nature_mutation: VEFA, valeur_fonciere: 300000, type_local: 'Appartement', surface_reelle_bati: null }));
  out.push(l({ date_mutation: '2026-05-13', nature_mutation: VEFA, valeur_fonciere: 330000, type_local: 'Appartement', surface_reelle_bati: 60, nombre_pieces_principales: 3 }));
  return out;
}

/** Faux client de base : filtre comme la requête (commune, dates incluses), ordre stable, pages ; journal des appels. */
export function clientBaseFictif(lignes: readonly LigneBaseDvf[], o: { au?: string; du?: string; echoue?: boolean } = {}) {
  const appels: Array<{ du: string; au: string; offset: number }> = [];
  const triees = lignes.slice().sort((x, y) => `${x.date_mutation}|${x.valeur_fonciere}`.localeCompare(`${y.date_mutation}|${y.valeur_fonciere}`));
  const client: ClientBaseDvf = {
    async fraicheur() { if (o.echoue) throw new Error('délai dépassé'); return { du: o.du ?? '2025-01-01', au: o.au ?? '2026-06-30' }; },
    async page(q) {
      appels.push({ du: q.du, au: q.au, offset: q.offset });
      if (q.departement !== '99' || q.commune !== '101') return [];
      return triees.filter((x) => x.date_mutation! >= q.du && x.date_mutation! <= q.au).slice(q.offset, q.offset + q.limite);
    },
  };
  return { client, appels };
}
