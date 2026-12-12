// src/spaces/copilot/store/repriseSession.ts
// =============================================================================
// MISSION-CHAT-1 (manque 2) — REPRISE DE SESSION du chat : brouillons conservés et « Reprendre la dernière conversation ».
//
// Constat : après un rechargement de page (ou une fermeture d'onglet), MimmozIA revenait à l'accueil sans proposer la
// conversation en cours, et le texte en cours de frappe (accueil ou conversation) était perdu. Le store n'a aucune
// persistance hors du niveau de modèle (V1.6).
//
// Ce module est PUR (stockage et horloge injectés) :
//   · un seul enregistrement par navigateur, rattaché à UN utilisateur : écrire pour un autre utilisateur efface ce qui
//     appartenait au précédent (ordinateur partagé : jamais le brouillon de quelqu'un d'autre) ;
//   · brouillons par clé (« accueil », « nouvelle » conversation, ou identifiant de conversation), 4 000 caractères
//     au plus, 20 au plus (les plus récents), oubliés après 7 jours ;
//   · la conversation proposée à la reprise n'est montrée QUE si elle figure dans la liste des conversations de
//     l'utilisateur relue en base (RLS) — le titre affiché vient de cette liste, jamais du stockage local.
// Interrupteur du site : VITE_CHAT_REPRISE_SESSION=actif (éteint par défaut → rien n'est lu ni écrit).
//
// MISSION-CHAT-3 (revue de confidentialité, 12/12/2026) :
//   · `purgerSiEtranger` : l'enregistrement est RETIRÉ du navigateur dès que personne n'est connecté (déconnexion,
//     session expirée) ou qu'un autre compte est reconnu — avant, il restait lisible dans le stockage du navigateur
//     jusqu'à la première écriture d'un autre compte ;
//   · `dunAutreCompte` : dans une page restée ouverte, le texte présent dans un champ quand le compte change (autre
//     onglet) appartient à l'ancien compte : il n'est ni gardé à l'écran ni enregistré sous le nouveau.
// =============================================================================

export const INTERRUPTEUR_REPRISE_SESSION = 'VITE_CHAT_REPRISE_SESSION';
export const CLE_STOCKAGE_REPRISE = 'mimmoza.copilot.reprise.v1';
export const CLE_ACCUEIL = 'accueil';
export const CLE_NOUVELLE = 'nouvelle';
export const DUREE_REPRISE_MS = 7 * 24 * 60 * 60 * 1000;
export const BROUILLON_MAX = 4000;
export const BROUILLONS_MAX = 20;

export function repriseSessionActive(env: Record<string, unknown> | undefined): boolean {
  return env?.[INTERRUPTEUR_REPRISE_SESSION] === 'actif';
}

export type Stockage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export interface EtatReprise {
  readonly v: 1;
  readonly utilisateur: string;
  readonly derniere: { readonly id: string; readonly le: number } | null;
  readonly brouillons: Readonly<Record<string, { readonly texte: string; readonly le: number }>>;
}

const vide = (utilisateur: string): EtatReprise => ({ v: 1, utilisateur, derniere: null, brouillons: {} });
const RE_ID = /^[0-9a-f-]{36}$/i;
const cleValide = (c: string) => c === CLE_ACCUEIL || c === CLE_NOUVELLE || RE_ID.test(c);
const frais = (le: unknown, maintenant: number): le is number =>
  typeof le === 'number' && Number.isFinite(le) && le <= maintenant + 60_000 && maintenant - le <= DUREE_REPRISE_MS;

/** Lecture sans confiance ; autre utilisateur, format inconnu ou entrées périmées → écartés. */
export function lireEtat(stockage: Stockage | null, utilisateur: string, maintenant: number): EtatReprise {
  if (!stockage || !utilisateur) return vide(utilisateur);
  let brut: unknown;
  try { brut = JSON.parse(stockage.getItem(CLE_STOCKAGE_REPRISE) ?? 'null'); } catch { return vide(utilisateur); }
  if (!brut || typeof brut !== 'object') return vide(utilisateur);
  const r = brut as Record<string, unknown>;
  if (r.v !== 1 || r.utilisateur !== utilisateur) return vide(utilisateur);
  const d = r.derniere as Record<string, unknown> | null | undefined;
  const derniere = d && typeof d.id === 'string' && RE_ID.test(d.id) && frais(d.le, maintenant) ? { id: d.id, le: d.le as number } : null;
  const brouillons: Record<string, { texte: string; le: number }> = {};
  const b = r.brouillons && typeof r.brouillons === 'object' ? r.brouillons as Record<string, unknown> : {};
  for (const [cle, val] of Object.entries(b)) {
    const e = val as Record<string, unknown> | null;
    if (!cleValide(cle) || !e || typeof e.texte !== 'string' || !e.texte.trim() || !frais(e.le, maintenant)) continue;
    brouillons[cle] = { texte: e.texte.slice(0, BROUILLON_MAX), le: e.le as number };
  }
  return { v: 1, utilisateur, derniere, brouillons };
}

function ecrire(stockage: Stockage | null, etat: EtatReprise): void {
  if (!stockage) return;
  try {
    if (!etat.derniere && Object.keys(etat.brouillons).length === 0) stockage.removeItem(CLE_STOCKAGE_REPRISE);
    else stockage.setItem(CLE_STOCKAGE_REPRISE, JSON.stringify(etat));
  } catch { /* mode privé, quota : la reprise est un confort */ }
}

/** Note la conversation ouverte (celle à proposer au prochain retour). */
export function noterConversation(stockage: Stockage | null, utilisateur: string, id: string | null, maintenant: number): void {
  if (!utilisateur || !id || !RE_ID.test(id)) return;
  const e = lireEtat(stockage, utilisateur, maintenant);
  ecrire(stockage, { ...e, derniere: { id, le: maintenant } });
}

/** Oublie la conversation proposée (l'utilisateur a choisi « nouvelle conversation » ou a fermé la proposition). */
export function oublierConversation(stockage: Stockage | null, utilisateur: string, maintenant: number): void {
  if (!utilisateur) return;
  const e = lireEtat(stockage, utilisateur, maintenant);
  if (e.derniere) ecrire(stockage, { ...e, derniere: null });
}

/** Enregistre (ou efface, si vide) le brouillon d'une clé ; garde les 20 plus récents. */
export function noterBrouillon(stockage: Stockage | null, utilisateur: string, cle: string, texte: string, maintenant: number): void {
  if (!utilisateur || !cleValide(cle)) return;
  const e = lireEtat(stockage, utilisateur, maintenant);
  const brouillons: Record<string, { texte: string; le: number }> = { ...e.brouillons };
  if (texte.trim()) brouillons[cle] = { texte: texte.slice(0, BROUILLON_MAX), le: maintenant };
  else if (brouillons[cle]) delete brouillons[cle];
  else return; // rien à effacer : pas d'écriture à chaque frappe d'un champ vide
  const gardes = Object.entries(brouillons).sort((a, b) => b[1].le - a[1].le).slice(0, BROUILLONS_MAX);
  ecrire(stockage, { ...e, brouillons: Object.fromEntries(gardes) });
}

export function lireBrouillon(stockage: Stockage | null, utilisateur: string, cle: string, maintenant: number): string {
  return lireEtat(stockage, utilisateur, maintenant).brouillons[cle]?.texte ?? '';
}

/**
 * Texte du champ quand la clé change (conversation ouverte, ou première réponse qui donne son identifiant à une
 * nouvelle conversation). `precedente` = clé d'avant (null au montage).
 *   · passage « nouvelle » → identifiant (le serveur vient de créer la conversation) : on GARDE ce qui est tapé ;
 *   · sinon : le brouillon de la nouvelle clé (vide s'il n'y en a pas) — au montage, ce qui est déjà dans le champ
 *     l'emporte sur un brouillon stocké.
 */
export function texteApresChangement(precedente: string | null, valeurActuelle: string, brouillonStocke: string): string {
  if (precedente === CLE_NOUVELLE && !brouillonStocke) return valeurActuelle;
  if (precedente === null) return valeurActuelle.trim() ? valeurActuelle : brouillonStocke;
  return brouillonStocke;
}

export interface PropositionReprise { readonly id: string; readonly titre: string }

/**
 * Conversation à proposer sur l'accueil : la dernière notée, SEULEMENT si elle est dans la liste relue en base (ni
 * archivée), et si aucune conversation n'est déjà ouverte. Titre vide → « Conversation sans titre ».
 */
export function propositionReprise(
  etat: EtatReprise,
  conversations: readonly { readonly id: string; readonly title?: string | null; readonly archived?: boolean | null }[],
  courante: string | null,
): PropositionReprise | null {
  if (courante || !etat.derniere) return null;
  const c = conversations.find((x) => x.id === etat.derniere!.id);
  if (!c || c.archived) return null;
  const titre = (c.title ?? '').trim().slice(0, 120) || 'Conversation sans titre';
  return { id: c.id, titre };
}

/**
 * MISSION-CHAT-3 — retire l'enregistrement s'il n'appartient pas à `utilisateur` (null = personne de connecté), s'il
 * est illisible, ou si tout y est périmé. À appeler à chaque changement de session. Rend true si quelque chose a été
 * retiré. Ne lève jamais (stockage absent, interdit ou plein).
 */
export function purgerSiEtranger(stockage: Stockage | null, utilisateur: string | null, maintenant: number): boolean {
  if (!stockage) return false;
  try {
    const brut = stockage.getItem(CLE_STOCKAGE_REPRISE);
    if (brut === null) return false;
    let proprietaire: unknown = null;
    try { proprietaire = (JSON.parse(brut) as { utilisateur?: unknown } | null)?.utilisateur ?? null; } catch { proprietaire = null; }
    if (!utilisateur || proprietaire !== utilisateur) { stockage.removeItem(CLE_STOCKAGE_REPRISE); return true; }
    const e = lireEtat(stockage, utilisateur, maintenant);
    if (!e.derniere && Object.keys(e.brouillons).length === 0) { stockage.removeItem(CLE_STOCKAGE_REPRISE); return true; }
    return false;
  } catch { return false; }
}

/**
 * MISSION-CHAT-3 — ce qui est à l'écran (texte d'un champ, conversation ouverte) a-t-il été produit sous un AUTRE
 * compte que celui qui est reconnu maintenant ? `proprietaire` = dernier compte sous lequel la page a travaillé
 * (null : aucun encore). Vrai aussi quand plus personne n'est connecté.
 */
export function dunAutreCompte(proprietaire: string | null, utilisateur: string | null): boolean {
  return proprietaire !== null && proprietaire !== utilisateur;
}

/** Ce qu'il faut du client d'authentification (Supabase) pour la garde ; injecté, ce module reste pur. */
export interface AuthReprise {
  getSession: () => Promise<{ data: { session: { user?: { id?: string } | null } | null } }>;
  onAuthStateChange: (suite: (evenement: string, session: { user?: { id?: string } | null } | null) => void) => unknown;
}

/**
 * MISSION-CHAT-3 — garde de confidentialité : à l'ouverture du site puis à chaque changement de session (déconnexion,
 * session expirée, autre compte, y compris depuis un autre onglet), retire l'enregistrement qui n'appartient pas au
 * compte connecté. Ne lève jamais ; n'écrit rien.
 */
export function poserGardeReprise(auth: AuthReprise, stockage: () => Stockage | null, maintenant: () => number): void {
  const purger = (session: { user?: { id?: string } | null } | null) => {
    try { purgerSiEtranger(stockage(), session?.user?.id ?? null, maintenant()); } catch { /* confort : jamais bloquant */ }
  };
  try {
    void auth.getSession().then(({ data }) => purger(data.session)).catch(() => { /* session illisible : on ne touche à rien */ });
    auth.onAuthStateChange((_evenement, session) => purger(session));
  } catch { /* client indisponible */ }
}
