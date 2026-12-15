// supabase/functions/copilot-chat/agent/chat-faisa-2-mission.ts
// =============================================================
// CHAT-FAISA-2, points 12 à 14 (15/12/2026) — mission de faisabilité (agent/mission.ts) sur l'assiette Ascain AI0001 +
// AI0002 (2 349 m², FAISA_ASSIETTE allumé) :
//   12. synthèse « théoriquement compatible avec un petit collectif R+2 » alors que la hauteur lue (7 m à l'égout) donne
//       R+1 en niveaux pleins → phrase reformulée « à vérifier » avec le gabarit lu et les lectures possibles ;
//   13. prix libre « 4 300 €/m² SHAB » et leviers « 4 500–4 700 €/m² selon les données DVF récentes » (ANCIEN) pris pour
//       un prix du NEUF → prix du neuf = repère départemental ECLN (TTC hors parking, converti en HT à 20 %), bilans
//       recalculés ; sans repère ECLN : prix gardé, dit « à demander » ; phrases « DVF = prix de vente » reformulées ;
//   14. avertissement collé au milieu d'une phrase (« … art. UC 2 — règle de destination (…) non citée (…). ») →
//       rapport.ts (reformulerAVerifier) : deux phrases lisibles (même interrupteur) ;
//   mineur : classement « Parcelle principale (2 283 m²) » à côté de l'assiette de 2 349 m² → libellé de l'assiette.
// Interrupteur COPILOT_CHAT_FAISA_2 (lu par l'appelant ; éteint : aucun de ces apports). Module PUR.
// =============================================================

import { calculerChargeFonciere, decouperPhrases, lireHypothesesPartielles, type BilanTerrain, type BrouillonRapport } from './rapport.ts';
import { gabaritDeNiveaux, HAUTEUR_ETAGE_M, niveauxDuGabaritTexte, niveauxSousHauteur } from './capacite.ts';
import { chiffresDeLaSynthese, mesureDe } from './variantes-sources.ts';
import { referenceEcln } from '../../_shared/marche/ecln.ts';

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === 'object' && !Array.isArray(v) ? v as Json : {});
const nb = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const grouper = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const fr = (v: number) => String(Math.round(v * 100) / 100).replace('.', ',');

/* ───────────── 12. Gabarit lu ───────────── */

/** Hauteur lue par une synthèse d'urbanisme (mission), avec son point de mesure et sa référence ; null sinon. Pure. */
export interface HauteurLue { valeur: number; mesure: string; libelle: string; reference: string | null }
export function hauteurLueDeSortie(outil: string, res: unknown): HauteurLue | null {
  if (outil !== 'synthese_urbanisme' || obj(res).status !== 'ok') return null;
  const d = obj(obj(res).data);
  if (!Array.isArray(d.regles)) return null;
  const h = chiffresDeLaSynthese(d).hauteur_max_m;
  if (!h || !(h.valeur > 0)) return null;
  const reference = [h.source.article, h.source.page !== null ? `p. ${h.source.page}` : null].filter(Boolean).join(', ') || null;
  return { valeur: h.valeur, mesure: mesureDe(h.reference), libelle: h.mesure_citee ?? 'point de mesure non précisé', reference };
}

const RE_PRUDENT_GABARIT = /\bcombles?\b|étages? réduits?|hauteur d['’]étage réduite|\bà vérifier\b|\bà confirmer\b|incompatible|impossible|dépasse|au-delà|\bne\b|\bn['’]|\bpas\b|\bnon\b/i;
/** Phrase qui annonce un R+n au-delà des niveaux pleins sous la hauteur lue (sans réserve) : reformulée, sinon null. Pure. */
export function phraseGabarit(phrase: string, h: HauteurLue): string | null {
  const niveaux = niveauxSousHauteur(h.valeur);
  const au = [...phrase.matchAll(/\bR\s*\+\s*(\d{1,2})\b/g)].map((m) => Number(m[1]) + 1).filter((n) => n > niveaux);
  if (!au.length || RE_PRUDENT_GABARIT.test(phrase)) return null;
  const gab = gabaritDeNiveaux(Math.max(...au));
  return `À vérifier : ${phrase.trim().replace(/[.!…\s]+$/u, '')}. Gabarit : la hauteur lue (${fr(h.valeur)} m, ${h.libelle}${h.reference ? `, ${h.reference}` : ''}) permet ${gabaritDeNiveaux(niveaux)} en niveaux pleins de ${fr(HAUTEUR_ETAGE_M)} m ; un ${gab} suppose ${h.mesure === 'egout' ? 'des combles au-dessus de l’égout ou ' : ''}des hauteurs d’étage réduites, à confirmer.`;
}

/* ───────────── 13. Prix du neuf ───────────── */

export const TVA_NEUF = 0.2;
/**
 * Prix de vente libre des hypothèses communes pris dans DVF (ancien / tous biens) : remplacé par le repère ECLN du
 * département (appartements neufs réservés, TTC hors parking → HT à 20 %), bilans recalculés ; sans repère : inchangé,
 * dit « à demander ». Rend un brouillon NOUVEAU (l'entrée n'est pas modifiée) et les phrases à ajouter aux limites. Pure.
 */
export function prixNeufMission(brouillon: BrouillonRapport, insee: string | null): { brouillon: BrouillonRapport; limites: string[]; ecln: { ht: number; ttc: number; texte: string } | null } {
  const h = brouillon.hypotheses_communes;
  const prix = h.prix_vente_libre_eur_m2_shab;
  const src = h.source_prix ?? '';
  // Prix « ancien » : source DVF, sans repère ECLN, et pas un prix du neuf déclaré (« neuf » sans « ancien »).
  const ancien = prix != null && /\bdvf\b/i.test(src) && !/\becln\b/i.test(src) && !(/\bneuf\b/i.test(src) && !/\bancien\b/i.test(src));
  if (prix == null || !ancien) return { brouillon, limites: [], ecln: null };
  const type = (h.programme.nb_logements ?? 2) <= 1 ? 'Maison' : 'Appartement';
  const ref = insee ? referenceEcln(insee, type) : null;
  if (!ref || ref.statut !== 'disponible' || ref.valeurEurM2 == null) {
    return { brouillon, ecln: null, limites: [`Prix du neuf : le bilan garde ${grouper(prix)} €/m² SHAB, prix de l’ANCIEN ou tous biens (DVF) — aucun repère du neuf disponible${ref ? ` (${ref.texte})` : ''} : prix de vente du neuf à demander avant toute décision.`] };
  }
  const ttc = ref.valeurEurM2; const ht = Math.round(ttc / (1 + TVA_NEUF));
  const source = `${ref.texte.replace(/\s+—.*$/, '')} — converti en HT (TVA ${Math.round(TVA_NEUF * 100)} %) : ${grouper(ht)} €/m² HT (repère départemental du NEUF, remplace ${grouper(prix)} €/m² issu de DVF ancien / tous biens)`.slice(0, 300);
  const communes = { ...h, prix_vente_libre_eur_m2_shab: ht, source_prix: source };
  const bilans: Record<string, BilanTerrain> = {};
  for (const [idu, b] of Object.entries(brouillon.bilans)) {
    const specs = { ...(b.hypotheses_specifiques ?? {}) } as Json;
    const just = typeof specs.justification === 'string' ? specs.justification : null; delete specs.justification;
    const surface = nb(obj(brouillon.terrains[idu]).surface_m2);
    const nouveau = calculerChargeFonciere(communes, lireHypothesesPartielles(specs), surface);
    if (just && Object.keys(nouveau.hypotheses_specifiques).length) nouveau.hypotheses_specifiques.justification = just;
    bilans[idu] = nouveau;
  }
  return {
    brouillon: { ...brouillon, hypotheses_communes: communes, bilans }, ecln: { ht, ttc, texte: ref.texte },
    limites: [`Prix du neuf : ${grouper(prix)} €/m² SHAB venait de DVF (ancien / tous biens), jamais un prix du neuf ; bilan recalculé sur le repère ECLN ${ref.trimestre} du département (${grouper(ttc)} €/m² TTC hors parking, soit ${grouper(ht)} €/m² HT) — repère départemental, à remplacer par une étude des ventes neuves autour du terrain.`],
  };
}

const RE_DVF_PRIX = /\bDVF\b[^.]{0,80}?\d[\d  ]*(?:\s*[–—-]\s*\d[\d  ]*)?\s*€\s*\/\s*m²|\d[\d  ]*(?:\s*[–—-]\s*\d[\d  ]*)?\s*€\s*\/\s*m²[^.]{0,80}?\bDVF\b/i;
/** Phrase qui donne un prix DVF comme prix de vente (levier, sortie) sans réserve : reformulée, sinon null. Pure. */
export function phrasePrixDvf(phrase: string, ecln: { ht: number; ttc: number } | null): string | null {
  if (!RE_DVF_PRIX.test(phrase) || /\bancien\b|\bà vérifier\b|ne vaut pas|pas un prix du neuf/i.test(phrase)) return null;
  return `À vérifier : ${phrase.trim().replace(/[.!…\s]+$/u, '')}. Ces prix DVF portent sur l’ancien ou tous biens : ce ne sont pas des prix du neuf${ecln ? ` (repère du neuf ECLN : ${grouper(ecln.ttc)} €/m² TTC, ${grouper(ecln.ht)} €/m² HT)` : ''}.`;
}

/* ───────────── Application au rapport ───────────── */

function reecrireTexte(t: string, f: (p: string) => string | null): { texte: string; n: number } {
  let n = 0;
  const texte = decouperPhrases(t).map(({ phrase, sep }) => { const r = phrase.trim() ? f(phrase) : null; if (r) n++; return (r ?? phrase) + sep; }).join('');
  return { texte, n };
}

/**
 * Rapport de mission (après assemblage et FAISA-ASSIETTE) : phrases de gabarit et de prix DVF reformulées (synthèse,
 * points forts, justifications du classement), programme au-delà du gabarit signalé, libellé du classement aligné sur
 * l'assiette. Mute `r` ; rend le nombre de phrases reformulées. Pure (hors mutation de `r`).
 */
export function garderRapportMission(r: Json, o: { hauteur: HauteurLue | null; ecln: { ht: number; ttc: number } | null; gabaritProgramme?: string | null }): number {
  const f = (p: string) => (o.hauteur ? phraseGabarit(p, o.hauteur) : null) ?? phrasePrixDvf(p, o.ecln);
  let n = 0;
  if (typeof r.synthese === 'string') { const x = reecrireTexte(r.synthese, f); r.synthese = x.texte; n += x.n; }
  for (const t of Array.isArray(r.terrains) ? r.terrains as Json[] : []) {
    if (!Array.isArray(t.points_forts)) continue;
    const gardes: string[] = []; const av: string[] = [];
    for (const p of t.points_forts as string[]) { const x = typeof p === 'string' ? f(p) : null; if (x) av.push(x); else gardes.push(p); }
    if (av.length) { t.points_forts = gardes; t.a_verifier = [...(Array.isArray(t.a_verifier) ? t.a_verifier as string[] : []), ...av]; n += av.length; }
  }
  const as = obj(r.assiette);
  const surfAs = nb(as.surface_m2);
  for (const c of Array.isArray(r.classement) ? r.classement as Json[] : []) {
    if (typeof c.justification !== 'string') continue;
    const x = reecrireTexte(c.justification, f); c.justification = x.texte; n += x.n;
    // Mineur : « Parcelle principale (2 283 m²) » dans la ligne de l'assiette → libellé de l'assiette.
    if (surfAs != null && c.idu === as.idu_principal && typeof as.libelle === 'string') {
      c.justification = (c.justification as string).replace(/\bParcelle principale\s*\((?:[^()]*?m²)\)/gi, `Assiette (${grouper(surfAs)} m², ${as.libelle})`);
    }
  }
  if (!Array.isArray(r.limites)) r.limites = [];
  const nvProg = niveauxDuGabaritTexte(o.gabaritProgramme ?? null);
  if (o.hauteur && nvProg !== null && nvProg > niveauxSousHauteur(o.hauteur.valeur)) {
    (r.limites as string[]).push(`Programme ${String(o.gabaritProgramme).toUpperCase().replace(/\s/g, '')} au-delà du gabarit lu : ${fr(o.hauteur.valeur)} m (${o.hauteur.libelle}${o.hauteur.reference ? `, ${o.hauteur.reference}` : ''}) permet ${gabaritDeNiveaux(niveauxSousHauteur(o.hauteur.valeur))} en niveaux pleins de ${fr(HAUTEUR_ETAGE_M)} m ; à confirmer (combles, hauteurs d’étage) avant de retenir ce programme.`);
  }
  if (n) {
    (r.limites as string[]).push(`${n} phrase(s) de gabarit ou de prix reformulée(s) « à vérifier » (gabarit au-delà de la hauteur lue, ou prix DVF de l’ancien présenté comme prix de vente du neuf).`);
  }
  return n;
}
