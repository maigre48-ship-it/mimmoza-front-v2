// supabase/functions/_shared/mission-file/etats.ts
// =============================================================================
// PARCOURS-ASYNC-1 — ÉTAT AFFICHÉ de chaque module d'une mission de fond, et bloc d'avancement du chat.
// -----------------------------------------------------------------------------
// Six états, lus dans la BASE (agent_mission_modules, via le port) complétée par le point de reprise :
//   en_attente      pas encore démarré ;
//   en_cours        démarré (calcul en cours, ou travail du moteur en cours) ;
//   attente_moteur  travail déposé dans la file du service moteur, pas encore pris (poste moteur éteint ou occupé) :
//                   affiché tel quel avec la raison, jamais d'échec silencieux ;
//   question        en attente d'une réponse de l'utilisateur ;
//   fait            livré (débité de son forfait) ;
//   echec           en panne, retiré ou annulé (remboursé s'il n'avait rien montré — règle d'Albé).
// Le bloc produit est un `progression_taches` (type DÉJÀ au contrat des blocs et déjà rendu par le site) : aucun
// changement d'affichage n'est nécessaire côté navigateur. Module PUR.
// =============================================================================

import type { CodeModule } from '../billing/catalogue.ts';
import { eurDepuisJetons } from '../billing/catalogue.ts';
import type { Bloc, EtapeTache, StatutEtape } from '../conversation/blocs.ts';
import type { EmissionBlocs, EtatLigne, PortFacturationMission } from '../mission-carte/execution.ts';
import type { PointMission, SuiviModuleFile } from './point.ts';

export type EtatModuleFile = 'en_attente' | 'en_cours' | 'attente_moteur' | 'question' | 'fait' | 'echec';

export interface EtatAffiche {
  readonly code: CodeModule;
  readonly libelle: string;
  readonly etat: EtatModuleFile;
  readonly detail: string | null;
  readonly progression: number | null;
  readonly jetonsDebites: number;
  readonly jetonsRembourses: number;
}

export const LIBELLE_ETAT: Readonly<Record<EtatModuleFile, string>> = {
  en_attente: 'en attente', en_cours: 'en cours', attente_moteur: 'en attente du moteur', question: 'question posée',
  fait: 'fait', echec: 'échec',
};

/** État d'UN module (base + point de reprise). Pure. */
export function etatModule(l: EtatLigne | undefined, s: SuiviModuleFile | undefined, enQuestion: boolean): Omit<EtatAffiche, 'code' | 'libelle'> {
  const base = { jetonsDebites: l?.jetonsDebites ?? 0, jetonsRembourses: l?.jetonsRembourses ?? 0, progression: null as number | null };
  const st = l?.statut ?? 'en_attente';
  if (st === 'livre') return { ...base, etat: 'fait', detail: null };
  if (st === 'echec' || st === 'rembourse' || st === 'retire' || st === 'annule') return { ...base, etat: 'echec', detail: l?.raison ?? null };
  if (st === 'attente_utilisateur' || (enQuestion && (st === 'devis' || st === 'en_attente'))) return { ...base, etat: 'question', detail: l?.raison ?? null };
  if (st === 'en_cours') {
    const t = s?.travail;
    if (t?.etat === 'attente_moteur') return { ...base, etat: 'attente_moteur', detail: t.libelle };
    return { ...base, etat: 'en_cours', detail: t?.libelle ?? null, progression: typeof t?.progression === 'number' ? t.progression : null };
  }
  return { ...base, etat: 'en_attente', detail: null };
}

/** États de tous les modules, dans l'ordre du devis. */
export function etatsMission(point: PointMission, port: Pick<PortFacturationMission, 'etat'>, enQuestion: readonly CodeModule[] = []): EtatAffiche[] {
  return [...point.devis.lignes].sort((a, b) => a.ordre - b.ordre).map((l) => ({
    code: l.code, libelle: l.libelle, ...etatModule(port.etat(l.code), point.modules[l.code], enQuestion.includes(l.code)),
  }));
}

const STATUT_ETAPE: Readonly<Record<EtatModuleFile, StatutEtape>> = {
  en_attente: 'en_attente', en_cours: 'en_cours', attente_moteur: 'en_attente', question: 'attente_utilisateur', fait: 'termine', echec: 'echec',
};
const j = (n: number) => `${n} jetons (${String(eurDepuisJetons(n)).replace('.', ',')} € HT)`;

/** Blocs déjà montrés : seulement ceux des modules marqués « visibles » en base (jamais un résultat non facturable affiché en douce). */
export function emissionsVisibles(point: PointMission, port: Pick<PortFacturationMission, 'etat'>): EmissionBlocs[] {
  // MISSION-FOND-2 : les blocs d'un bon remis (module réglé hors mission, jamais marqué visible) sont montrés, comme dans
  // le chemin synchrone ; sans bon (`a_la_livraison` absent), filtre d'avant.
  const bons = point.a_la_livraison;
  return point.emissions.filter((e) => !!port.etat(e.code)?.resultatVisibleLe || (!!bons && !!bons[e.code] && !e.partiel));
}

/** Blocs d'une mission EN COURS de fond (statut « à suivre ») : avancement + résultats déjà montrés + texte honnête. */
export function blocsAvancement(point: PointMission, etats: readonly EtatAffiche[], port: Pick<PortFacturationMission, 'etat'>, o: { missionId: string }): Bloc[] {
  const etapes: EtapeTache[] = etats.map((e) => ({
    id: `${o.missionId}-${e.code}`, libelle: `${e.code} ${e.libelle}`.trim().slice(0, 120), statut: STATUT_ETAPE[e.etat],
    ...(e.progression !== null ? { progression: Math.max(0, Math.min(100, Math.round(e.progression))) } : {}),
    detail: `${LIBELLE_ETAT[e.etat]}${e.detail ? ` — ${e.detail}` : ''}`.slice(0, 600),
  }));
  const debite = etats.reduce((s, e) => s + e.jetonsDebites, 0);
  const moteur = etats.filter((e) => e.etat === 'attente_moteur').map((e) => e.code);
  const texte = [
    '### Mission en cours, en tâche de fond',
    `Les modules s’exécutent les uns après les autres, même si vous quittez cette page. Fait : ${etats.filter((e) => e.etat === 'fait').length} sur ${etats.length}.`,
    moteur.length ? `**En attente du moteur** (${moteur.join(', ')}) : le travail est déposé dans la file du service moteur ; il démarrera dès que le poste moteur sera allumé. Rien n’est débité pour ces modules tant qu’ils ne sont pas livrés.` : '',
    `Débité à ce stade : ${j(debite)} sur ${j(point.devis.total_jetons)} réservés ; chaque module est débité à sa livraison, et le reste est rendu à la clôture.`,
  ].filter(Boolean).join('\n\n');
  return [
    { type: 'progression_taches', titre: 'Avancement de la mission', origine: 'gestionnaire_taches', etapes: etapes.slice(0, 20) },
    ...emissionsVisibles(point, port).flatMap((e) => e.blocs),
    { type: 'texte', markdown: texte, resume: `Mission en tâche de fond : ${etats.filter((e) => e.etat === 'fait').length}/${etats.length} module(s) faits.` },
  ];
}
