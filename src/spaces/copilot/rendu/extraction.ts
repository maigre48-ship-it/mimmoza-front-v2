// src/spaces/copilot/rendu/extraction.ts
// =============================================================================
// UI-2 — Lecture des blocs d'un message du chat (module pur, testé par node --test).
// Sources, dans l'ordre d'affichage : sorties d'outils (`mimmoza_blocs`), champ `blocs` du message (flux), puis
// blocs ```mimmoza-blocs``` du texte. Tout passe par le validateur du contrat ; un message sans blocs rend
// `{ rendus: [] }` et le texte INCHANGÉ : les anciennes conversations s'affichent comme avant.
// Import relatif (et non `@shared/...`) : node --test ne connaît pas les alias de Vite.
// =============================================================================
import {
  blocsDeSortieOutil, lireAction, separerBlocsDuTexte, validerMessageBlocs,
  type ErreurBloc, type MessageBlocsValide,
} from '../../../../supabase/functions/_shared/conversation/blocs.ts';

export interface MessageSource {
  readonly role: 'user' | 'assistant';
  readonly text: string;
  readonly status?: string;
  readonly toolCalls?: readonly { readonly id: string; readonly status: string; readonly output?: unknown }[];
  /** Blocs reçus par le flux (facultatif, même format que le contrat). */
  readonly blocs?: unknown;
}

export interface RendusMessage {
  /** Texte à rendre en Markdown (blocs techniques retirés). */
  readonly texteVisible: string;
  readonly rendus: readonly MessageBlocsValide[];
  /** Enveloppes ou blocs refusés (journal de mise au point ; jamais affichés tels quels). */
  readonly erreurs: readonly ErreurBloc[];
  /** Nombre de blocs ```mimmoza-blocs``` au JSON illisible. */
  readonly illisibles: number;
}

const VIDE: RendusMessage = Object.freeze({ texteVisible: '', rendus: [], erreurs: [], illisibles: 0 });

export function extraireRendus(m: MessageSource): RendusMessage {
  if (m.role !== 'assistant') return { ...VIDE, texteVisible: m.text };
  const bruts: unknown[] = [];
  for (const tc of m.toolCalls ?? []) {
    if (tc.status === 'running') continue;
    const b = blocsDeSortieOutil(tc.output);
    if (b !== undefined) bruts.push(b);
  }
  if (m.blocs !== undefined && m.blocs !== null) bruts.push(m.blocs);
  const texte = m.text.includes('```mimmoza-blocs') ? separerBlocsDuTexte(m.text) : { visible: m.text, bruts: [], illisibles: 0 };
  bruts.push(...texte.bruts);
  const rendus: MessageBlocsValide[] = [];
  const erreurs: ErreurBloc[] = [];
  for (const b of bruts) {
    const r = validerMessageBlocs(b);
    erreurs.push(...r.erreurs);
    if (r.ok) rendus.push(r.message);
  }
  return { texteVisible: texte.visible, rendus, erreurs, illisibles: texte.illisibles };
}

/** Bulle de l'utilisateur : le bloc ```mimmoza-action``` est masqué ; `action` dit qu'une pastille doit l'indiquer. */
export function texteBulleUtilisateur(text: string): { visible: string; action: boolean } {
  if (!text.includes('```mimmoza-action')) return { visible: text, action: false };
  const l = lireAction(text);
  return { visible: l.visible, action: l.action !== null };
}
