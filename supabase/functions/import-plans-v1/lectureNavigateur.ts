// supabase/functions/import-plans-v1/lectureNavigateur.ts
// =============================================================================
// CALCULS-NAVIGATEUR-1 — réception d'un plan lu dans le NAVIGATEUR du client (contrat : _shared/plansNavigateur/contrat.ts).
// Deux sources, une seule règle de revalidation :
//   · `lecture_navigateur` dans le corps de l'appel (voie « résultat seul » : la pièce jointe n'a pas à être téléversée) ;
//   · `<chemin>.lecture-plan.json` déposé à côté de la pièce jointe (voie du chat : copilot-chat n'a rien à changer).
// Une lecture absente, illisible ou refusée rend null : l'appelant reprend la voie habituelle (Edge, ou service moteur
// pour une planche lourde). La raison d'un refus est journalisée sans contenu du plan.
// =============================================================================
import { examinerLectureNavigateur, type LectureNavigateur, TAILLE_MAX_LECTURE_NAVIGATEUR } from '../_shared/plansNavigateur/contrat.ts';

type Obj = Record<string, unknown>;

export interface SourcesLecture {
  lireLectureNavigateur?(chemin: string): Promise<Uint8Array | null>;
  taille?(chemin: string): Promise<number | null>;
}

/** Lecture navigateur recevable pour cet appel, ou null. Ne lève pas. */
export async function lectureNavigateurRecevable(
  corps: unknown, entree: { pieces_jointes: readonly string[]; reponses?: Obj }, d: SourcesLecture,
): Promise<LectureNavigateur | null> {
  if (entree.pieces_jointes.length !== 1) return null;
  const chemin = entree.pieces_jointes[0]!;
  if (!/\.(pdf|dxf)$/i.test(chemin)) return null;
  const c = (corps && typeof corps === 'object' && !Array.isArray(corps) ? corps : {}) as Obj;
  let brut: unknown = null;
  let octetsJson: number | null = null;
  let origine: 'corps' | 'depot' = 'corps';
  try {
    if (c['lecture_navigateur'] !== undefined) {
      brut = c['lecture_navigateur'];
      octetsJson = JSON.stringify(brut ?? null).length;
    } else if (d.lireLectureNavigateur) {
      origine = 'depot';
      const o = await d.lireLectureNavigateur(chemin);
      if (!o) return null;
      octetsJson = o.length;
      if (o.length > TAILLE_MAX_LECTURE_NAVIGATEUR) { console.warn('[import-plans-v1] lecture navigateur refusée : trop volumineuse'); return null; }
      brut = JSON.parse(new TextDecoder().decode(o));
    } else {
      return null;
    }
  } catch {
    console.warn(`[import-plans-v1] lecture navigateur illisible (${origine})`);
    return null;
  }
  const tailleFichier = d.taille ? await d.taille(chemin).catch(() => null) : null;
  const x = examinerLectureNavigateur(brut, { chemin, reponses: entree.reponses ?? {}, tailleFichier, octetsJson });
  if (!x.ok) { console.warn(`[import-plans-v1] lecture navigateur non retenue (${origine}) : ${x.raison}`); return null; }
  return x.lecture;
}
