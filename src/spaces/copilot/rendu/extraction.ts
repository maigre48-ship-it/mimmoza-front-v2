// src/spaces/copilot/rendu/extraction.ts
// =============================================================================
// UI-2 — Lecture des blocs d'un message du chat (module pur, testé par node --test).
// Sources, dans l'ordre d'affichage : sorties d'outils (`mimmoza_blocs`), champ `blocs` du message (flux), puis
// blocs ```mimmoza-blocs``` du texte. Tout passe par le validateur du contrat ; un message sans blocs rend
// `{ rendus: [] }` et le texte INCHANGÉ : les anciennes conversations s'affichent comme avant.
// Intégration MPP 2 (demandes de l'agent B, COORDINATION-UI) :
//   · pendant le flux, AUCUN composant n'est lu dans le texte (jetons) : seulement `blocs`, posé par l'événement SSE
//     final (rendu/blocsFlux.ts) ; le ```mimmoza-blocs``` du texte reste masqué ;
//   · `blocs` présent → le même message, ajouté en fin de texte, n'est pas relu une seconde fois ;
//   · une réponse en composants qui contient au moins un bloc `texte` est rendue PAR SES BLOCS SEULS : le texte diffusé
//     en flux en est la copie (sinon il apparaît deux fois) ;
//   · les marqueurs `<!-- bloc:Bn -->` placés par le modèle ne sont jamais affichés (même pendant le flux).
//   · cartes « plan reconnu » (outil analyser_plan, clé `mimmoza_plan` de sa sortie) : `plans`.
// PARCOURS-AFFICHAGE-1 : les valeurs chiffrées LUES (`data.chiffres` de la sortie de synthese_urbanisme) sont rattachées
// aux blocs « contraintes réglementaires » du même message (chiffresUrbanisme.ts) ; ni les blocs ni la forme du
// résultat ne changent.
// Import relatif (et non `@shared/...`) : node --test ne connaît pas les alias de Vite.
// =============================================================================
import {
  blocsDeSortieOutil, lireAction, separerBlocsDuTexte, validerMessageBlocs,
  type ErreurBloc, type MessageBlocsValide,
} from '../../../../supabase/functions/_shared/conversation/blocs.ts';
import { cartesPlanDesOutils, type CartePlan } from './cartePlan.ts';
import { associerChiffres, chiffresDesSorties } from './chiffresUrbanisme.ts';
import { sansBlocPlanReponses } from '../plans-navigateur/blocReponsesPlan.ts';
import { sansBlocPlanNiveaux } from '../plans-navigateur/blocNiveauxPlan.ts';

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
  /** Intégration MPP 2 : cartes « plan reconnu » des sorties de l'outil analyser_plan (validées, SVG compris). */
  readonly plans: readonly CartePlan[];
}

const VIDE: RendusMessage = Object.freeze({ texteVisible: '', rendus: [], erreurs: [], illisibles: 0, plans: [] });

/** Marqueur de composant placé par le modèle (`<!-- bloc:B1 -->`), ou son début encore incomplet en fin de flux. */
const RE_MARQUEUR_LIGNE = /^[ \t]*<!--\s*bloc:[A-Za-z0-9_-]{1,40}\s*-->[ \t]*(?:\n|$)/gm;
const RE_MARQUEUR = /[ \t]?<!--\s*bloc:[A-Za-z0-9_-]{1,40}\s*-->/g;
const RE_MARQUEUR_OUVERT = /<!--(?:\s*(?:b(?:l(?:o(?:c(?::[A-Za-z0-9_-]{0,40})?)?)?)?)?)?\s*-?-?$/;
/** Texte sans les marqueurs `<!-- bloc:Bn -->` (pur). */
export function sansMarqueursBlocs(texte: string): string {
  if (!texte.includes('<!--')) return texte;
  return texte.replace(RE_MARQUEUR_LIGNE, '').replace(RE_MARQUEUR, '').replace(RE_MARQUEUR_OUVERT, '');
}

export function extraireRendus(m: MessageSource): RendusMessage {
  if (m.role !== 'assistant') return { ...VIDE, texteVisible: m.text };
  const enFlux = m.status === 'streaming';
  const bruts: { brut: unknown; reponse: boolean }[] = [];
  for (const tc of m.toolCalls ?? []) {
    if (tc.status === 'running') continue;
    const b = blocsDeSortieOutil(tc.output);
    if (b !== undefined) bruts.push({ brut: b, reponse: false });
  }
  const blocsDuFlux = m.blocs !== undefined && m.blocs !== null;
  if (blocsDuFlux) bruts.push({ brut: m.blocs, reponse: true });
  const texte = m.text.includes('```mimmoza-blocs') ? separerBlocsDuTexte(m.text) : { visible: m.text, bruts: [], illisibles: 0 };
  // Pendant le flux : jamais de composant lu dans les jetons. `blocs` reçu : le bloc du texte en est la copie.
  if (!enFlux && !blocsDuFlux) bruts.push(...texte.bruts.map((b) => ({ brut: b, reponse: true })));
  const rendus: MessageBlocsValide[] = [];
  const erreurs: ErreurBloc[] = [];
  let reponseEnBlocsTexte = false;
  for (const { brut, reponse } of bruts) {
    const r = validerMessageBlocs(brut);
    erreurs.push(...r.erreurs);
    if (!r.ok) continue;
    rendus.push(r.message);
    if (reponse && r.message.blocs.some((b) => b.type === 'texte')) reponseEnBlocsTexte = true;
  }
  const chiffres = rendus.some((r) => r.blocs.some((b) => b.type === 'contraintes_reglementaires')) ? chiffresDesSorties(m.toolCalls ?? []) : null;
  if (chiffres) for (const r of rendus) for (const b of r.blocs) if (b.type === 'contraintes_reglementaires') associerChiffres(b, chiffres);
  return {
    texteVisible: reponseEnBlocsTexte ? '' : sansMarqueursBlocs(texte.visible),
    rendus, erreurs, illisibles: enFlux || blocsDuFlux ? 0 : texte.illisibles,
    plans: cartesPlanDesOutils(m.toolCalls ?? []),
  };
}

/** Bulle de l'utilisateur : le bloc ```mimmoza-action``` est masqué ; `action` dit qu'une pastille doit l'indiquer. */
export function texteBulleUtilisateur(text: string): { visible: string; action: boolean } {
  // LECTURE-REPONSES-1 : le bloc ```mimmoza-plan-reponses``` (réponses exactes d'une carte de plan) est masqué aussi.
  // LECTURE-PLANS-11 : le bloc ```mimmoza-plan-niveaux``` (niveaux par bâtiment d'un plan de masse) aussi.
  const t = sansBlocPlanNiveaux(sansBlocPlanReponses(text).visible);
  if (!t.includes('```mimmoza-action')) return { visible: t, action: false };
  const l = lireAction(t);
  return { visible: l.visible, action: l.action !== null };
}
