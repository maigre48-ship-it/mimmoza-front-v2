// src/spaces/copilot/agent/suiviModules/suiviModulesLogique.ts
// =============================================================================
// MISSION-CHAT-1 (manque 1) — SUIVI PAR MODULE d'une mission à la carte, dans l'onglet « Missions ».
//
// Constat (AUDIT-MODULES-1 § 2.3, écarts 2 et 5 ; AUDIT-MODULES-2 § 3.13) : le détail d'une mission à la carte ne
// montrait qu'une barre « Étapes » et un journal. L'utilisateur ne voyait ni QUELS modules étaient livrés, ni lesquels
// étaient en panne et REMBOURSÉS (avec le montant), ni lequel attendait sa réponse. Ces faits existent déjà, lisibles
// sous son identité (RLS propriétaire) : la table `agent_mission_modules` (statut facturable tenu par les RPC MC-0,
// forfait figé au devis, jetons débités / remboursés, raison).
//
// Ce module est PUR (aucun réseau, aucune horloge) : il lit les lignes SANS confiance et rend une vue prête à afficher.
// Rien n'est inventé : une ligne illisible est écartée (et comptée), un libellé inconnu reste le code du module.
// Interrupteur du site : VITE_MISSION_SUIVI_MODULES=actif (éteint par défaut → rien ne change à l'écran).
// =============================================================================

export const INTERRUPTEUR_SUIVI_MODULES = 'VITE_MISSION_SUIVI_MODULES';

/** Interrupteur du site (éteint par défaut). */
export function suiviModulesActif(env: Record<string, unknown> | undefined): boolean {
  return env?.[INTERRUPTEUR_SUIVI_MODULES] === 'actif';
}

/** La carte a-t-elle sa place ? Interrupteur allumé ET mission à la carte (la seule qui a des lignes de modules). */
export function suiviModulesAffichable(m: { readonly type?: string | null }, actif: boolean): boolean {
  return actif && m.type === 'mission_carte';
}

/** Colonnes lues dans `agent_mission_modules`. */
export const COLONNES_SUIVI_MODULES =
  'module_code, ordre, quantite, statut, prix_jetons, jetons_debites, jetons_rembourses, raison, origine, termine_le';

export interface LigneModuleSuivi {
  readonly code: string;
  readonly ordre: number;
  readonly quantite: number;
  readonly statut: string;
  readonly prixJetons: number;
  readonly jetonsDebites: number;
  readonly jetonsRembourses: number;
  readonly raison: string | null;
  readonly ajouteParDependance: boolean;
}

const STATUTS = ['devis', 'en_attente', 'en_cours', 'attente_utilisateur', 'livre', 'echec', 'retire', 'annule', 'rembourse'] as const;
const RE_CODE = /^M\d{2}[ab]?$/;

const entierPositif = (v: unknown): number | null => {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
};

/** Lecture tolérante d'une ligne ; null si le code ou le statut est illisible. */
export function lireLigneSuivi(brut: unknown): LigneModuleSuivi | null {
  if (!brut || typeof brut !== 'object') return null;
  const r = brut as Record<string, unknown>;
  const code = typeof r.module_code === 'string' ? r.module_code.trim() : '';
  const statut = typeof r.statut === 'string' ? r.statut : '';
  if (!RE_CODE.test(code) || !(STATUTS as readonly string[]).includes(statut)) return null;
  const raison = typeof r.raison === 'string' && r.raison.trim() ? r.raison.trim().slice(0, 400) : null;
  return {
    code,
    ordre: entierPositif(r.ordre) ?? 999,
    quantite: Math.max(1, entierPositif(r.quantite) ?? 1),
    statut,
    prixJetons: entierPositif(r.prix_jetons) ?? 0,
    jetonsDebites: entierPositif(r.jetons_debites) ?? 0,
    jetonsRembourses: entierPositif(r.jetons_rembourses) ?? 0,
    raison,
    ajouteParDependance: r.origine === 'ajoute_dependance',
  };
}

export type EtatModule = 'livre' | 'en_cours' | 'a_venir' | 'attend_vous' | 'rembourse' | 'non_livre' | 'annule' | 'devis';
// MISSION-CHAT-3 : ton « rembourse » — un module non livré MAIS remboursé n'est ni une attente ni une alerte (le client
// ne perd rien) : pastille neutre à part, distincte de « En cours » / « Attend votre réponse » (orange).
export type TonModule = 'ok' | 'attente' | 'neutre' | 'alerte' | 'rembourse';

export interface ModuleSuiviVue {
  readonly code: string;
  readonly libelle: string;
  readonly quantite: number;
  readonly etat: EtatModule;
  readonly libelleEtat: string;
  readonly ton: TonModule;
  readonly prixJetons: number;
  readonly jetonsRembourses: number;
  /** Raison lisible d'une panne ou d'un retrait (texte du serveur, jamais réécrit). */
  readonly raison: string | null;
  readonly ajouteParDependance: boolean;
}

/** État affiché. Un module en échec AVEC jetons rendus est montré « remboursé » : c'est ce que vit l'utilisateur. */
export function etatModule(l: Pick<LigneModuleSuivi, 'statut' | 'jetonsRembourses'>): EtatModule {
  switch (l.statut) {
    case 'livre': return 'livre';
    case 'en_cours': return 'en_cours';
    case 'en_attente': return 'a_venir';
    case 'attente_utilisateur': return 'attend_vous';
    case 'rembourse': return 'rembourse';
    case 'echec': return l.jetonsRembourses > 0 ? 'rembourse' : 'non_livre';
    case 'retire': return l.jetonsRembourses > 0 ? 'rembourse' : 'annule';
    case 'annule': return 'annule';
    default: return 'devis';
  }
}

const LIBELLES_ETAT: Readonly<Record<EtatModule, string>> = {
  livre: 'Livré', en_cours: 'En cours', a_venir: 'À venir', attend_vous: 'Attend votre réponse',
  rembourse: 'Non livré — remboursé', non_livre: 'Non livré', annule: 'Annulé', devis: 'Au devis',
};
const TONS: Readonly<Record<EtatModule, TonModule>> = {
  livre: 'ok', en_cours: 'attente', a_venir: 'neutre', attend_vous: 'attente',
  rembourse: 'rembourse', non_livre: 'alerte', annule: 'neutre', devis: 'neutre',
};

export interface SuiviModules {
  readonly modules: readonly ModuleSuiviVue[];
  readonly livres: number;
  /** Modules attendus (hors annulés / au devis). */
  readonly attendus: number;
  readonly enCours: number;
  readonly attendVous: number;
  readonly nonLivres: number;
  readonly jetonsRembourses: number;
  readonly lignesIllisibles: number;
  /** Phrase de restitution (une ligne), null s'il n'y a rien à dire. */
  readonly resume: string | null;
}

const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? 's' : ''}`;

/**
 * Construit le suivi. `libelles` : code → libellé du catalogue (injecté par l'appelant ; inconnu → le code).
 * `euros` : mise en forme d'un montant en jetons (injectée : même règle que le reste du panneau).
 */
export function construireSuivi(
  brutes: readonly unknown[] | null | undefined,
  libelles: Readonly<Record<string, string>>,
  euros: (jetons: number) => string,
): SuiviModules {
  const lues = (brutes ?? []).map(lireLigneSuivi);
  const lignes = lues.filter((l): l is LigneModuleSuivi => l !== null).sort((a, b) => a.ordre - b.ordre || a.code.localeCompare(b.code));
  const modules: ModuleSuiviVue[] = lignes.map((l) => {
    const etat = etatModule(l);
    return {
      code: l.code, libelle: libelles[l.code] ?? l.code, quantite: l.quantite, etat, libelleEtat: LIBELLES_ETAT[etat],
      ton: TONS[etat], prixJetons: l.prixJetons, jetonsRembourses: l.jetonsRembourses,
      raison: etat === 'rembourse' || etat === 'non_livre' || etat === 'annule' ? l.raison : null,
      ajouteParDependance: l.ajouteParDependance,
    };
  });
  const compte = (...e: EtatModule[]) => modules.filter((m) => e.includes(m.etat)).length;
  const livres = compte('livre');
  const attendus = modules.filter((m) => m.etat !== 'annule' && m.etat !== 'devis').length;
  const nonLivres = compte('rembourse', 'non_livre');
  const jetonsRembourses = modules.reduce((s, m) => s + m.jetonsRembourses, 0);
  const enCours = compte('en_cours', 'a_venir');
  const attendVous = compte('attend_vous');
  let resume: string | null = null;
  if (attendus > 0) {
    const morceaux = [`${livres} module${livres > 1 ? 's' : ''} livré${livres > 1 ? 's' : ''} sur ${attendus}`];
    if (attendVous > 0) morceaux.push(`${pluriel(attendVous, 'question')} en attente de votre réponse`);
    if (enCours > 0) morceaux.push(`${enCours} en cours ou à venir`);
    if (nonLivres > 0) {
      morceaux.push(`${nonLivres} non livré${nonLivres > 1 ? 's' : ''}` + (jetonsRembourses > 0 ? ` (${euros(jetonsRembourses)} rendus sur votre solde)` : ''));
    }
    resume = morceaux.join(' · ') + '.';
  }
  return { modules, livres, attendus, enCours, attendVous, nonLivres, jetonsRembourses, lignesIllisibles: lues.length - lignes.length, resume };
}

/**
 * MISSION-CHAT-3 — où répondre quand un module « attend votre réponse ». La question et son champ de réponse sont
 * affichés par le panneau de la mission, sous la carte de suivi (blocs `.mzag-question`). `blocPresent` : ce bloc
 * existe-t-il à l'écran ? Oui → bouton qui y mène ; non → texte qui dit où répondre (jamais de lien vers rien).
 */
export const CLASSE_BLOC_QUESTION = 'mzag-question';
export function aideReponse(blocPresent: boolean): { readonly bouton: string | null; readonly texte: string | null } {
  return blocPresent
    ? { bouton: 'Voir la question et répondre', texte: null }
    : { bouton: null, texte: 'La question est posée dans la conversation de cette mission : répondez-y pour que la mission reprenne.' };
}

/** Le code interne (« M03 ») n'est montré, discret, que s'il n'est pas déjà le libellé affiché (module hors catalogue). */
export function codeDiscret(m: Pick<ModuleSuiviVue, 'code' | 'libelle'>): string | null {
  return m.libelle.trim() === m.code ? null : m.code;
}
