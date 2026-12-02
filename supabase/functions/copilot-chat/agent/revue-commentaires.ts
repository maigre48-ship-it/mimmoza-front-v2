// supabase/functions/copilot-chat/agent/revue-commentaires.ts
// =============================================================
// VIS-84 (28/11/2026) — Mimmo LIT les commentaires de revue (visite 360°, images, film) et PROPOSE les modifications.
//
// Outil `revue_commentaires` (LECTURE seule, aucun débit, rien n'est relancé) :
//   1. le SERVEUR retrouve les livrables du compte (studio_jobs, propriétaire = utilisateur authentifié ;
//      ceux de la conversation d'abord) et lit leurs commentaires (table revue_commentaires, migration VIS-84) ;
//   2. il construit les fils et la synthèse PURE (src/lib/revue/synthese.ts, mots-clés, sans IA) :
//      « 3 remarques ouvertes : changer la faïence (Salle de bain), éclaircir le séjour (Séjour)… » + propositions par thème ;
//   3. Mimmo reformule et PROPOSE ; toute modification (matière, lumière, aménagement, film) passe ensuite par les
//      outils existants, avec l'accord de l'utilisateur.
// Sans table (migration non appliquée) : message clair, aucune remarque inventée.
// Module PUR (testé par Deno) — aucune dépendance à index.ts ; la lecture est injectée (`lire`).
// =============================================================
import type { OutilDef, ResultatOutil } from './types.ts';
import { compter, construireFils, filtrerFils, lireCommentaire, type Commentaire, type LigneCommentaire, type Support } from '../../../../src/lib/revue/modele.ts';
import { syntheseRevue } from '../../../../src/lib/revue/synthese.ts';

export const OUTIL_REVUE_COMMENTAIRES = 'revue_commentaires';
export const SOURCE_REVUE = 'MimmozIA · Revue client';

export const OUTIL_REVUE_COMMENTAIRES_DEF: OutilDef = {
  name: OUTIL_REVUE_COMMENTAIRES,
  description:
    "COMMENTAIRES DE REVUE des livrables du Studio (visite 360°, images, film) laissés par le promoteur, son client ou l'architecte " +
    "via un lien de relecture, épinglés à un endroit précis (direction dans une pièce, point d'une image, instant du film). " +
    "QUAND : « qu'ont dit les clients ? », « lis les remarques de l'architecte », « quels retours sur la visite / le film ? », " +
    "« qu'est-ce qu'il reste à corriger ? ». LECTURE seule : ne relance aucun rendu et ne change aucun statut. " +
    "APRÈS L'APPEL : résume en une phrase (« 3 remarques : changer la faïence, éclaircir le séjour… »), cite le lieu de chaque remarque, " +
    "puis PROPOSE les modifications rendues par l'outil, une par thème, et demande l'accord avant d'appeler un autre outil. " +
    "Ne cite jamais une remarque absente du résultat.",
  input_schema: {
    type: 'object',
    properties: {
      job_id: { type: 'string', description: 'Livrable précis (identifiant du rendu), si connu.' },
      support: { type: 'string', enum: ['visite360', 'image', 'film'], description: 'Type de livrable, si l’utilisateur le précise.' },
      statut: { type: 'string', enum: ['ouvert', 'traite', 'tous'], description: 'Remarques ouvertes (par défaut), traitées, ou toutes.' },
    },
  },
  available_in_modes: ['quick', 'advanced', 'report'],
};

const sansAccents = (t: string): string => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’]/g, "'");

/** Le tour parle des retours / remarques / commentaires sur un livrable (outil proposé au modèle). Pur. */
export function revueCommentairesPertinente(textes: readonly string[]): boolean {
  return textes.some((brut) => {
    const t = sansAccents(brut ?? '');
    const objet = /\b(commentaires?|remarques?|retours?|annotations?|avis|relecture|revue|corrections?|observations?)\b/.test(t);
    const contexte = /\b(client|architecte|acquereur|relecteur|visite|360|film|video|images?|rendus?|perspectives?|lien|partag|corriger|reste a|traite|ouvert)/.test(t);
    return objet && contexte;
  });
}

export interface LivrableRevue {
  readonly id: string;
  readonly type: Support;
  readonly conversation_id: string | null;
  readonly resultat: Record<string, unknown> | null;
  readonly termine_le: string | null;
}

export interface LectureRevue {
  readonly livrables: readonly LivrableRevue[];
  readonly lignes: readonly LigneCommentaire[];
  /** Titres lisibles : panorama → pièce, vue → libellé. */
  readonly titres?: Readonly<Record<string, string>>;
}

export interface EnvRevue {
  readonly userId: string | null;
  readonly conversationId: string | null;
  /** Lecture (client service filtré par propriétaire) ; null : table absente (migration non appliquée). */
  readonly lire?: (p: { userId: string; jobId: string | null; support: Support | null }) => Promise<LectureRevue | null>;
}

const LIBELLE_SUPPORT: Record<Support, string> = { visite360: 'visite 360°', image: 'images', film: 'film' };

export async function executerOutilRevueCommentaires(input: Record<string, unknown>, env: EnvRevue): Promise<ResultatOutil> {
  if (!env.userId) return { status: 'error', source: SOURCE_REVUE, message: 'Connexion requise pour lire les commentaires de revue.' };
  if (!env.lire) return { status: 'error', source: SOURCE_REVUE, message: 'Lecture des commentaires indisponible.' };
  const jobId = typeof input.job_id === 'string' && /^[0-9a-f-]{36}$/i.test(input.job_id) ? input.job_id : null;
  const support = (['visite360', 'image', 'film'] as const).find((s) => s === input.support) ?? null;
  const statut = input.statut === 'traite' || input.statut === 'tous' ? input.statut : 'ouvert';
  let lu: LectureRevue | null;
  try {
    lu = await env.lire({ userId: env.userId, jobId, support });
  } catch {
    lu = null;
  }
  if (!lu) {
    return { status: 'ok', source: SOURCE_REVUE, message: 'La revue client n’est pas encore activée sur ce compte : aucun commentaire à lire. Ne cite AUCUNE remarque.', data: { carte: 'revue-commentaires', livrables: [] } };
  }
  const commentaires = lu.lignes.map(lireCommentaire).filter((c): c is Commentaire => c !== null);
  // Livrables de la conversation d'abord, puis les plus récents ; seuls ceux qui ont des commentaires.
  const avec = new Set(commentaires.map((c) => c.jobId));
  const livrables = [...lu.livrables].filter((l) => avec.has(l.id)).sort((a, b) =>
    Number(b.conversation_id === env.conversationId) - Number(a.conversation_id === env.conversationId)
    || String(b.termine_le ?? '').localeCompare(String(a.termine_le ?? ''))).slice(0, 3);
  if (!livrables.length) {
    return { status: 'ok', source: SOURCE_REVUE, message: 'Aucun commentaire de revue sur vos livrables pour l’instant. Propose, sans insister, de partager un lien de relecture (bouton « Partager pour relecture » de la visite ou du film).', data: { carte: 'revue-commentaires', livrables: [] } };
  }
  const blocs = livrables.map((l) => {
    const fils = construireFils(commentaires.filter((c) => c.jobId === l.id));
    // « traité » : on détaille les remarques traitées (relues comme ouvertes par la synthèse) ; sinon, synthèse du livrable entier.
    const s = statut === 'traite'
      ? syntheseRevue(filtrerFils(fils, 'traite').map((f) => ({ ...f, racine: { ...f.racine, statut: 'ouvert' as const } })), lu!.titres ?? {})
      : syntheseRevue(fils, lu!.titres ?? {});
    return { livrable: l, compte: compter(fils), synthese: s };
  });
  const lignes = blocs.map(({ livrable, synthese }) => {
    const props = synthese.propositions.map((p) => `${p.libelle} (remarque${p.remarques.length > 1 ? 's' : ''} ${p.remarques.join(', ')}) → ${p.proposition}`).join(' ; ');
    const detail = synthese.remarques.map((r) => `#${r.numero} ${r.lieu} — « ${r.texte} » (${r.auteur}${r.role === 'relecteur' ? ', relecteur' : ''}${r.reponses ? `, ${r.reponses} réponse(s)` : ''})`).join(' | ');
    return `${LIBELLE_SUPPORT[livrable.type]} : ${statut === 'traite' ? synthese.phrase.replace(/ouvertes?/g, (m) => m.replace('ouvert', 'traité')) : synthese.phrase}` +
      (detail ? ` Détail : ${detail}.` : '') + (props && statut !== 'traite' ? ` Propositions : ${props}.` : '');
  });
  const message = lignes.join('\n') +
    '\nRéponds en résumant d’abord en UNE phrase, puis propose les modifications (une par thème) et demande laquelle lancer. ' +
    'Ne relance aucun rendu et ne marque rien « traité » sans accord : le statut se change dans le panneau « Commentaires » de la visite ou du film.';
  return {
    status: 'ok', source: SOURCE_REVUE, message,
    data: {
      carte: 'revue-commentaires',
      livrables: blocs.map(({ livrable, synthese, compte }) => ({
        job_id: livrable.id, support: livrable.type, visite_id: typeof livrable.resultat?.visite_id === 'string' ? livrable.resultat.visite_id : null,
        ouverts: compte.ouverts, traites: compte.traites, phrase: synthese.phrase, remarques: synthese.remarques, propositions: synthese.propositions,
      })),
    },
  };
}

/** Titres lisibles d'un livrable : pièces de la visite (visite-interactive.json public) ou libellés des vues. */
async function titresDe(l: LivrableRevue, urlPublique: ((chemin: string) => string) | null): Promise<Record<string, string>> {
  const t: Record<string, string> = {};
  const r = l.resultat ?? {};
  if (l.type === 'image' && Array.isArray(r.images)) {
    for (const i of r.images as Array<Record<string, unknown>>) if (typeof i?.vue === 'string') t[i.vue] = typeof i.libelle === 'string' ? i.libelle : i.vue;
  }
  if (l.type === 'visite360' && typeof r.visite_id === 'string' && urlPublique && /^[0-9a-z-]{1,64}$/i.test(r.visite_id)) {
    try {
      const rep = await fetch(urlPublique(`${r.visite_id}/visite-interactive.json`), { signal: AbortSignal.timeout(4000) });
      if (rep.ok) {
        const j = await rep.json() as { panoramas?: Array<{ id?: unknown; titre?: unknown }> };
        for (const p of j.panoramas ?? []) if (typeof p.id === 'string' && typeof p.titre === 'string') t[p.id] = p.titre;
      }
    } catch { /* titres facultatifs : l'identifiant du panorama reste affiché */ }
  }
  return t;
}

/** Lecture par le client service (index.ts) : livrables DU propriétaire seulement (le rôle service ignore la RLS). */
export function lecteurRevueSupabase(admin: { from(t: string): unknown; storage?: unknown } | null, urlPublique: ((chemin: string) => string) | null = null): EnvRevue['lire'] {
  if (!admin) return undefined;
  return async ({ userId, jobId, support }) => {
    // deno-lint-ignore no-explicit-any
    let q = (admin as any).from('studio_jobs').select('id, type, conversation_id, resultat, termine_le') // eslint-disable-line @typescript-eslint/no-explicit-any -- client Supabase non typé (aucun type généré de la base) : chaînes de requêtes libres
      .eq('user_id', userId).eq('statut', 'termine').in('type', support ? [support] : ['visite360', 'image', 'film'])
      .order('termine_le', { ascending: false }).limit(30);
    if (jobId) q = q.eq('id', jobId);
    const { data: jobs, error: e1 } = await q;
    if (e1 || !Array.isArray(jobs)) return null;
    if (!jobs.length) return { livrables: [], lignes: [] };
    // deno-lint-ignore no-explicit-any
    const { data: lignes, error: e2 } = await (admin as any).from('revue_commentaires') // eslint-disable-line @typescript-eslint/no-explicit-any -- client Supabase non typé (aucun type généré de la base) : chaînes de requêtes libres
      .select('id, job_id, parent_id, auteur_id, lien_id, auteur_nom, support, ancrage, texte, statut, cree_le, maj_le, traite_le')
      .in('job_id', jobs.map((j: LivrableRevue) => j.id)).order('cree_le').limit(1000);
    if (e2 || !Array.isArray(lignes)) return null; // table absente (migration non appliquée)
    const avec = new Set((lignes as LigneCommentaire[]).map((l) => l.job_id));
    const titres: Record<string, string> = {};
    for (const j of (jobs as LivrableRevue[]).filter((x) => avec.has(x.id)).slice(0, 3)) Object.assign(titres, await titresDe(j, urlPublique));
    return { livrables: jobs as LivrableRevue[], lignes: lignes as LigneCommentaire[], titres };
  };
}
