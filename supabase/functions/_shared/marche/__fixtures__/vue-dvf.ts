// supabase/functions/_shared/marche/__fixtures__/vue-dvf.ts — MARCHE-ETUDE-NEUF-1 (tests uniquement)
// Lignes geo-dvf (extraits réels / jeux fictifs EXISTANTS) → lignes de la vue `dvf` lue par market-study-investisseur-v1
// (baseline_vues.sql : prix_m2 = round(valeur_fonciere / surface_reelle_bati) si les deux sont > 0, sinon null), puis
// le filtre de la fonction (prix_m2 non nul, 500 – 25 000 €/m²). Aucune valeur ajoutée ni modifiée.
import type { LigneDvf } from '../etudeMarche.ts';

export type LigneVueDvf = {
  date_mutation: string; nature_mutation: string; valeur_fonciere: number | null; surface_reelle_bati: number | null;
  type_local: string; commune: string; code_departement: string; code_commune: string; prix_m2: number | null;
};
const n = (v: unknown): number | null => { const x = typeof v === 'string' && v.trim() ? Number(v) : NaN; return Number.isFinite(x) ? x : null; };

/** Comme la vue `dvf` (code_commune SANS zéros de tête, comme en base). */
export function versVueDvf(lignes: readonly LigneDvf[]): LigneVueDvf[] {
  return lignes.map((l) => {
    const valeur = n(l.valeur_fonciere), surface = n(l.surface_reelle_bati);
    const insee = String(l.code_commune ?? '');
    return {
      date_mutation: String(l.date_mutation ?? ''), nature_mutation: String(l.nature_mutation ?? ''), valeur_fonciere: valeur,
      surface_reelle_bati: surface, type_local: String(l.type_local ?? ''), commune: String(l.nom_commune ?? ''),
      code_departement: String(l.code_departement ?? ''), code_commune: String(Number(insee.slice(2))),
      prix_m2: valeur !== null && surface !== null && valeur > 0 && surface > 0 ? Math.round(valeur / surface) : null,
    };
  });
}

/** Filtre de la requête de la fonction : prix_m2 non nul, entre 500 et 25 000 €/m². */
export const filtreFonction = (l: LigneVueDvf) => l.prix_m2 !== null && l.prix_m2 >= 500 && l.prix_m2 <= 25000;
