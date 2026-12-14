// supabase/functions/_shared/urbanisme/bloc.ts
// URBA-1 — bloc « contraintes réglementaires » (contrat UI-2) construit PAR LE CODE depuis la sortie de l'outil
// `synthese_urbanisme`. Module PUR. Le bloc est validé par le contrat avant d'être offert au modèle.
import { lienPublicAdmis, type BlocContraintesReglementaires, type LigneContrainte, type StatutContrainte } from '../conversation/blocs.ts';
import { valeurLisible, type SyntheseUrbanisme } from './synthese.ts';
import type { RegleExtraite } from './regles.ts';
import { couper, vocabulaireClient } from '../texte/client.ts';

const STATUT_REGLE: Record<RegleExtraite['statut'], StatutContrainte> = { extraite: 'lue', a_verifier: 'a_verifier', ambigue: 'ambigue', non_reglementee: 'non_reglementee' };
// TEXTES-CLIENT-1 : coupe à la fin d'un mot (avant : au milieu d'un mot).
// et tournures internes (collecte, Studio, API) dites en français simple — affichage seulement, la synthèse n'est pas modifiée.
const court = (s: string, n: number) => couper(vocabulaireClient(s), n);
const lien = (u: string | null | undefined) => (u && lienPublicAdmis(u) ? u : null);
const dateFr = (iso: string | null) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : null);

export function blocContraintes(s: SyntheseUrbanisme): BlocContraintesReglementaires {
  const regles: LigneContrainte[] = s.regles.slice(0, 20).map((r) => ({
    libelle: court(r.libelle, 200), valeur: court(valeurLisible(r), 400), statut: STATUT_REGLE[r.statut], source: court(r.citation.document, 300),
    reference: r.citation.article ? court(`${r.citation.article}${r.citation.page ? `, p. ${r.citation.page}` : ''}`, 200) : (r.citation.page ? `p. ${r.citation.page}` : null),
    lien: lien(r.citation.lien),
  }));
  const risques: LigneContrainte[] = s.risques.slice(0, 20).map((x) => ({
    libelle: court(x.libelle, 200), valeur: court(x.detail, 400), statut: x.statut, source: court(x.source, 300),
    date: dateFr(x.date_donnee) ?? `consulté le ${dateFr(x.date_consultation)}`,
  }));
  const v = s.enveloppe;
  const ref = (k: string) => `urba-1:${s.parcelle.idu ?? 'parcelle'}#enveloppe.${k}`;
  return {
    type: 'contraintes_reglementaires',
    titre: court(`Urbanisme${s.parcelle.idu ? ` — ${s.parcelle.idu}` : ''}${s.parcelle.commune ? `, ${s.parcelle.commune}` : ''}`, 160),
    zone: s.zone.code ? court(s.zone.code, 40) : null,
    document: court(`${s.document.libelle_type}${s.document.territoire ? ` — ${s.document.territoire}` : ''}${s.document.date_approbation ? `, approuvé le ${dateFr(s.document.date_approbation)}` : ''}`, 400),
    statutGlobal: s.statut_global,
    messageStatut: court(s.message_statut, 600),
    regles, risques,
    enveloppe: v && v.statut !== 'impossible' ? {
      empriseMax: v.emprise_max_m2 !== null ? { valeur: v.emprise_max_m2, unite: 'M2', source: 'calcule', ref: ref('emprise'), formule: court(v.emprise_limitante ?? '', 1000) || undefined } : null,
      hauteurMaxM: v.hauteur_max_m, niveaux: v.niveaux,
      surfacePlancherBrute: v.surface_plancher_brute_m2 !== null ? { valeur: v.surface_plancher_brute_m2, unite: 'M2', source: 'calcule', ref: ref('sdp_brute'), formule: 'emprise plafond × niveaux (brute)' } : null,
      limitantes: v.explications.slice(0, 8).map((t) => court(t, 600)),
    } : null,
    nonResolues: s.non_resolues.slice(0, 40).map((n) => court(`${n.sujet} : ${n.raison}`, 600)),
    lienCarte: lien(s.document.lien_carte_gpu),
    dateConsultation: dateFr(s.date_consultation) ?? s.date_consultation.slice(0, 10),
  };
}
