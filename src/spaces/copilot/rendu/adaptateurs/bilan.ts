// src/spaces/copilot/rendu/adaptateurs/bilan.ts
// =============================================================================
// UI-2 — Sorties EXISTANTES du bilan → bloc `synthese_financiere` (contrat `_shared/conversation/blocs.ts`).
// Aucun calcul financier ici : les valeurs sont recopiées des moteurs ; seules des SOMMES de montants du moteur
// sont faites (regroupement « autres » de la répartition, coût total avec frais de structure), formule à l'appui.
// Module pur (tests node --test) : imports relatifs, types seulement.
//
// Sources prises en charge :
//   1. `ResultatBilanUnique` du moteur unique `_shared/finance/bilan` (T3.5) ;
//   2. sortie de l'outil `calculer_bilan_financier` (`chat_bilan_vente_v1`, `_shared/finance/chatBilan.ts`) ;
//   3. sortie de l'outil `get_bilan_promoteur` (bilan enregistré de `promoteur_studies`).
// Toute source incohérente (marge ≠ CA − coûts) ou incomplète → null : l'ancienne carte reste affichée.
// =============================================================================
import type { BlocSyntheseFinanciere, Chiffre, PosteCout, Provenance } from '../../../../../supabase/functions/_shared/conversation/blocs.ts';
import type { Montant, ResultatBilanUnique } from '../../../../../supabase/functions/_shared/finance/bilan/types.ts';

const arrondi2 = (v: number) => Math.round(v * 100) / 100;
const fini = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const estObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function deMontant(m: Montant, ref: string, unite: 'EUR' | 'PCT' = 'EUR'): Chiffre {
  return { valeur: m.valeur, unite, source: m.source, ref, ...(m.formule ? { formule: m.formule } : {}) };
}
/** Somme de montants du moteur : « calculé » (provenance de l'addition), formule = libellés additionnés. */
function somme(ms: readonly { m: Montant; nom: string }[], ref: string): Chiffre {
  return { valeur: arrondi2(ms.reduce((s, x) => s + x.m.valeur, 0)), unite: 'EUR', source: 'calcule', ref, formule: ms.map((x) => x.nom).join(' + ') };
}

export interface OptionsBilanUnique {
  /** Référence stable du calcul (ex. `bilan-unique:v1:<empreinte des entrées>` ou `projet_versions:<id>#bilan`). */
  readonly ref: string;
  readonly titre?: string;
  readonly livrableId?: string;
  readonly calculeLe?: string | null;
}

/** 1. Moteur unique → synthèse. Marge affichée = marge NETTE du moteur ; coût = prix de revient HT (+ structure si > 0). */
export function syntheseDepuisBilanUnique(r: ResultatBilanUnique, o: OptionsBilanUnique): BlocSyntheseFinanciere | null {
  if (r?.moteur !== 'bilan-unique' || r.version !== 1) return null;
  const i = r.indicateurs;
  const R = (k: string) => `${o.ref}#indicateurs.${k}`;
  const avecStructure = i.totalStructure.valeur !== 0;
  const prixRevient = avecStructure
    ? somme([{ m: i.prixRevientHT, nom: 'prix de revient HT' }, { m: i.totalStructure, nom: 'frais de structure' }], `${R('prixRevientHT')}+${R('totalStructure')}`)
    : deMontant(i.prixRevientHT, R('prixRevientHT'));
  const repartitionCouts: PosteCout[] = [
    { cle: 'construction', libelle: 'Construction', montant: deMontant(i.totalTravaux, R('totalTravaux')) },
    { cle: 'foncier', libelle: 'Foncier', montant: deMontant(i.totalFoncier, R('totalFoncier')) },
    { cle: 'honoraires', libelle: 'Honoraires', montant: deMontant(i.totalHonoraires, R('totalHonoraires')) },
    { cle: 'autres', libelle: 'Autres (taxes, commercialisation, financement, structure)', montant: somme([
      { m: i.totalTaxes, nom: 'taxes' }, { m: i.totalCommercial, nom: 'commercialisation' },
      { m: i.totalFinancier, nom: 'frais financiers' }, { m: i.totalStructure, nom: 'frais de structure' },
    ], `${R('totalTaxes')}+${R('totalCommercial')}+${R('totalFinancier')}+${R('totalStructure')}`) },
  ];
  return {
    type: 'synthese_financiere',
    titre: o.titre ?? 'Bilan promoteur',
    base: 'HT',
    ca: deMontant(i.caHT, R('caHT')),
    prixRevient,
    marge: deMontant(i.margeNette, R('margeNette')),
    tauxMarge: deMontant(i.margeSurCaPct, R('margeSurCaPct'), 'PCT'),
    repartitionCouts,
    reference: { moteur: 'bilan-unique', ref: o.ref, version: 1, ...(o.calculeLe !== undefined ? { calculeLe: o.calculeLe } : {}) },
    statut: r.statut,
    ...(r.avertissements.length || r.manques.length ? { avertissements: [...r.manques.map((m) => `À compléter : ${m}`), ...r.avertissements].slice(0, 10) } : {}),
    ...(o.livrableId ? { livrableId: o.livrableId } : {}),
    resume: `Bilan HT : marge nette ${i.margeSurCaPct.valeur.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} % du CA (moteur de bilan unique).`,
  };
}

/** Appel d'outil tel que conservé par le chat (`ActiveToolCall`, réduit à ce qui est lu). */
export interface AppelOutil { readonly id: string; readonly name: string; readonly status: string; readonly output?: unknown }

/** 2. `calculer_bilan_financier` (`chat_bilan_vente_v1`) → synthèse. Postes = montants SAISIS ; totaux = CALCULÉS. */
export function syntheseDepuisChatBilan(appel: AppelOutil): BlocSyntheseFinanciere | null {
  if (appel.name !== 'calculer_bilan_financier' || appel.status === 'running') return null;
  const out = appel.output;
  if (!estObj(out) || out.status !== 'ok' || !estObj(out.data)) return null;
  const d = out.data;
  if (d.kind !== 'chat_bilan_vente_v1') return null;
  if (![d.recettes_eur, d.cout_total_eur, d.resultat_eur, d.marge_sur_ca_pct].every(fini)) return null;
  const base = d.base_montants === 'TTC' ? 'TTC' : d.base_montants === 'HT' ? 'HT' : null;
  if (!base) return null;
  const ref = `calculer_bilan_financier:${appel.id}`;
  const c = (valeur: number, cle: string, unite: 'EUR' | 'PCT' = 'EUR', source: Provenance = 'calcule'): Chiffre => ({ valeur, unite, source, ref: `${ref}#${cle}` });
  const postes = Array.isArray(d.postes) ? d.postes.filter((p): p is { label: string; montant_eur: number } => estObj(p) && typeof p.label === 'string' && fini(p.montant_eur)) : [];
  const ca = d.recettes_eur as number, pr = d.cout_total_eur as number, marge = d.resultat_eur as number;
  if (Math.abs(ca - pr - marge) > 1) return null;
  return {
    type: 'synthese_financiere',
    titre: typeof d.titre === 'string' && d.titre.trim() ? d.titre.slice(0, 120) : 'Bilan prévisionnel',
    base,
    ca: c(ca, 'recettes_eur'),
    prixRevient: c(pr, 'cout_total_eur'),
    marge: c(marge, 'resultat_eur'),
    tauxMarge: c(d.marge_sur_ca_pct as number, 'marge_sur_ca_pct', 'PCT'),
    repartitionCouts: postes.slice(0, 30).map((p, n) => ({ cle: `poste-${n + 1}`, libelle: p.label.slice(0, 80), montant: c(p.montant_eur, `postes[${n}]`, 'EUR', 'saisi') })),
    reference: { moteur: 'chat-bilan-vente', ref, version: 'chat_bilan_vente_v1' },
    statut: 'complet',
    ...(Array.isArray(d.reserves) && d.reserves.length ? { avertissements: d.reserves.filter((x): x is string => typeof x === 'string').map((x) => x.slice(0, 300)).slice(0, 10) } : {}),
    resume: 'Bilan de vente calculé par le moteur Mimmoza à partir des montants fournis.',
  };
}

/** 3. `get_bilan_promoteur` (bilan enregistré) → synthèse, sans répartition (les postes ne sont pas relus). */
export function syntheseDepuisBilanEnregistre(appel: AppelOutil): BlocSyntheseFinanciere | null {
  if (appel.name !== 'get_bilan_promoteur' || appel.status === 'running') return null;
  const out = appel.output;
  if (!estObj(out) || out.status !== 'ok' || !estObj(out.data)) return null;
  const d = out.data;
  if (![d.ca_previsionnel_eur, d.prix_revient_total_eur, d.marge_nette_eur, d.taux_marge_nette_pct].every(fini)) return null;
  const ca = d.ca_previsionnel_eur as number, pr = d.prix_revient_total_eur as number, marge = d.marge_nette_eur as number;
  // Le bilan enregistré par la page peut suivre une autre convention : sans cohérence, pas de synthèse (carte d'outil).
  if (Math.abs(ca - pr - marge) > 1 || (ca > 0 && Math.abs((100 * marge) / ca - (d.taux_marge_nette_pct as number)) > 0.05)) return null;
  const id = typeof d.study_id === 'string' ? d.study_id : appel.id;
  const ref = `promoteur_studies:${id}#bilan`;
  const c = (valeur: number, cle: string, unite: 'EUR' | 'PCT' = 'EUR'): Chiffre => ({ valeur, unite, source: 'calcule', ref: `${ref}.${cle}` });
  return {
    type: 'synthese_financiere',
    titre: typeof d.titre === 'string' && d.titre.trim() ? `Bilan — ${d.titre.slice(0, 100)}` : 'Bilan promoteur',
    base: 'HT',
    ca: c(ca, 'ca_previsionnel'),
    prixRevient: c(pr, 'prix_revient_total'),
    marge: c(marge, 'marge_nette'),
    tauxMarge: c(d.taux_marge_nette_pct as number, 'taux_marge_nette_pct', 'PCT'),
    repartitionCouts: fini(d.prix_foncier_eur) ? [{ cle: 'foncier', libelle: 'Foncier', montant: c(d.prix_foncier_eur, 'prix_foncier') }] : [],
    reference: { moteur: 'bilan-enregistre', ref, ...(typeof d.enregistre_le === 'string' ? { calculeLe: d.enregistre_le } : {}) },
    statut: d.bilan_finalise === true ? 'complet' : 'brouillon',
    ...(d.bilan_finalise === true ? {} : { avertissements: ['Bilan encore à l’état de brouillon : les chiffres peuvent changer.'] }),
    livrableId: `bilan:${id}`,
  };
}
