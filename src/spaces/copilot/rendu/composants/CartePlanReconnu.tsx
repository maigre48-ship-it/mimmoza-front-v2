// src/spaces/copilot/rendu/composants/CartePlanReconnu.tsx
// Intégration MPP 2 — carte « plan reconnu » (outil analyser_plan) : aperçu SVG du niveau (via <img data:>, jamais
// injecté dans le DOM), pièces avec la NATURE de chaque surface (mesurée, lue, déduite, hypothèse), incertitudes
// (bloquantes en tête) et questions à choix. Un choix ENVOIE un message lisible ; Mimmo rappelle analyser_plan avec la
// réponse (rien n'est complété à la place de l'utilisateur). Données validées par cartePlan.ts.
// LECTURE-REPONSES-1 (interrupteur VITE_MPP_LECTURE_REPONSES) : un plan lu sur cet appareil est RELU avec la réponse avant
// l'envoi, et le message porte les réponses exactes (bloc ```mimmoza-plan-reponses```, masqué dans la bulle).
import { lazy, Suspense, useRef, useState } from 'react';
import { AlertTriangle, Maximize2, ZoomIn, ZoomOut } from 'lucide-react';
import { LIBELLE_NATURE, messageReponsePlan, svgEnDataUrl, type CartePlan, type NatureValeur } from '../cartePlan';
import { TitreBloc } from './communs';
import type { SourceRelecture } from '../relecturePlan';
import { lectureReponsesActiveSite } from '../../plans-navigateur/blocReponsesPlan';
import { messageReponseAvecLecture } from '../../plans-navigateur/reponsesPlan';
import '../rendu.css';

// RELECTURE-PLANS-1 : revue de la relecture visuelle, chargée seulement si le plan joint est relisible (PDF, image).
const RelecturePlan = lazy(() => import('./RelecturePlan'));

const STATUT: Record<CartePlan['statut'], string> = { exploitable: 'Plan lu', partiel: 'Plan lu en partie', 'non-exploitable': 'Plan non exploitable' };
const fr = (v: number) => v.toLocaleString('fr-FR', { maximumFractionDigits: 2 });

function Nature({ nature }: { nature: NatureValeur | null }) {
  if (!nature) return null;
  return <span className={`mzr-plan-nature mzr-plan-nature--${nature}`}>{LIBELLE_NATURE[nature]}</span>;
}

export function CartePlanReconnu({ carte, envoyer, source, conversationId }: { carte: CartePlan; envoyer?: (texte: string) => void; source?: SourceRelecture | null; conversationId?: string | null }) {
  const [i, setI] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [repondues, setRepondues] = useState<Record<string, string>>({});
  const [relecture, setRelecture] = useState<string | null>(null);
  const annulationRef = useRef<AbortController | null>(null);
  const repondre = async (q: CartePlan['questions'][number], c: string) => {
    if (!envoyer) return;
    if (!lectureReponsesActiveSite()) { envoyer(messageReponsePlan(q, c, carte.fichier)); return; }
    const annulation = new AbortController();
    annulationRef.current = annulation;
    try {
      envoyer(await messageReponseAvecLecture({ question: q, choix: c, fichier: carte.fichier, source, signal: annulation.signal, surEtape: setRelecture }));
    } finally { annulationRef.current = null; setRelecture(null); }
  };
  const niveau = carte.niveaux[i] ?? null;
  const incertitudes = [...carte.incertitudes].sort((a, b) => Number(b.gravite === 'bloquante') - Number(a.gravite === 'bloquante'));
  return (
    <section className="mzr-bloc mzr-plan-reconnu" aria-label={`Plan reconnu : ${carte.fichier}`}>
      <TitreBloc>{STATUT[carte.statut]} — {carte.fichier}</TitreBloc>
      <p className="mzr-secondaire">{carte.resume}</p>
      {carte.niveaux.length > 1 && (
        <div className="mzr-onglets" role="group" aria-label="Niveau">
          {carte.niveaux.map((n, k) => <button key={n.id} type="button" className="mzr-onglet" aria-pressed={k === i} onClick={() => { setI(k); setZoom(1); }}>{n.libelle}</button>)}
        </div>
      )}
      {niveau && (
        <>
          <div className="mzr-plan" tabIndex={0} aria-label={`Aperçu du plan ${niveau.libelle} — défilement pour vous déplacer`}>
            {niveau.svg
              ? <img src={svgEnDataUrl(niveau.svg)} alt={`Aperçu reconnu du plan, ${niveau.libelle} : ${niveau.murs} murs, ${niveau.pieces.length} pièces`} style={zoom === 1 ? { maxWidth: '100%', maxHeight: 500, margin: '0 auto' } : { width: `${zoom * 100}%` }} decoding="async" />
              : <p className="mzr-secondaire">Aucun aperçu pour ce niveau.</p>}
          </div>
          <div className="mzr-outils">
            <button type="button" className="mzr-bouton mzr-bouton--discret" onClick={() => setZoom((z) => Math.min(4, z * 1.25))} aria-label="Zoom avant"><ZoomIn size={16} aria-hidden /></button>
            <button type="button" className="mzr-bouton mzr-bouton--discret" onClick={() => setZoom((z) => Math.max(1, z / 1.25))} aria-label="Zoom arrière" disabled={zoom <= 1}><ZoomOut size={16} aria-hidden /></button>
            <button type="button" className="mzr-bouton mzr-bouton--discret" onClick={(e) => void (e.currentTarget.closest('section')?.querySelector('.mzr-plan') as HTMLElement | null)?.requestFullscreen?.()} aria-label="Plein écran"><Maximize2 size={16} aria-hidden /></button>
            <span className="mzr-secondaire">
              {niveau.murs} murs · {niveau.ouvertures} ouvertures
              {niveau.hauteurSousPlafond?.valeur != null && <> · HSP {fr(niveau.hauteurSousPlafond.valeur)} m <Nature nature={niveau.hauteurSousPlafond.nature} /></>}
            </span>
          </div>
          {niveau.pieces.length > 0 && (
            <ul className="mzr-plan-pieces" aria-label={`Pièces lues, ${niveau.libelle}`}>
              {niveau.pieces.map((p, k) => (
                <li key={k}>
                  <span>{p.nom ?? 'Pièce sans nom'}{p.isolee ? '' : ' (contour non isolé)'}</span>
                  <span>{p.surface != null ? `${fr(p.surface)} m²` : '—'} <Nature nature={p.nature} /></span>
                </li>
              ))}
            </ul>
          )}
          {source && (
            <Suspense fallback={null}>
              <RelecturePlan key={`${source.appelId}:${niveau.id}`} carte={carte} niveau={niveau} indexNiveau={i} source={source} conversationId={conversationId} envoyer={envoyer} />
            </Suspense>
          )}
        </>
      )}
      {incertitudes.length > 0 && (
        <div className="mzr-plan-incertitudes">
          <p className="mzr-sous-titre">Ce qui reste incertain</p>
          <ul>
            {incertitudes.map((u, k) => <li key={k} className={u.gravite === 'bloquante' ? 'mzr-plan-incertitude--bloquante' : undefined}>{u.gravite === 'bloquante' && <AlertTriangle size={14} aria-label="bloquant" />} {u.message}</li>)}
            {carte.incertitudesEnPlus > 0 && <li className="mzr-secondaire">… et {carte.incertitudesEnPlus} autre(s).</li>}
          </ul>
        </div>
      )}
      {carte.questions.length > 0 && (
        <div className="mzr-plan-questions">
          <p className="mzr-sous-titre">Questions</p>
          {carte.questions.map((q) => (
            <fieldset key={q.id || q.question} className="mzr-plan-question">
              <legend>{q.priorite === 'bloquante' ? '(bloquant) ' : ''}{q.question}</legend>
              <div className="mzr-actions">
                {q.choix.map((c) => (
                  <button key={c} type="button" className="mzr-bouton" aria-pressed={repondues[q.id] === c} disabled={!envoyer || Boolean(repondues[q.id]) || relecture !== null}
                    onClick={() => { setRepondues((r) => ({ ...r, [q.id]: c })); void repondre(q, c); }}>{c}</button>
                ))}
              </div>
            </fieldset>
          ))}
          {relecture !== null && (
            <p className="mzr-secondaire" role="status">
              {relecture}{' '}
              <button type="button" className="mzr-bouton mzr-bouton--discret" onClick={() => annulationRef.current?.abort()}
                title="Arrêter la relecture sur cet appareil (votre réponse sera envoyée, le plan sera lu par le service de calcul de Mimmoza)">Annuler la lecture</button>
            </p>
          )}
          {carte.questionsEnPlus > 0 && <p className="mzr-secondaire">{carte.questionsEnPlus} autre(s) question(s) après celles-ci.</p>}
        </div>
      )}
    </section>
  );
}

/** Cartes d'un message (enveloppe `.mzr` : variables de rendu.css), chargé paresseusement par CopilotMessage. */
export function CartesPlan({ cartes, envoyer, sources, conversationId }: {
  cartes: readonly CartePlan[]; envoyer?: (texte: string) => void;
  /** RELECTURE-PLANS-1 : pièce jointe relisible de chaque carte (même ordre ; null : pas de relecture, ex. DXF). */
  sources?: readonly (SourceRelecture | null)[]; conversationId?: string | null;
}) {
  return <div className="mzr">{cartes.map((c, k) => <CartePlanReconnu key={k} carte={c} envoyer={envoyer} source={sources?.[k] ?? null} conversationId={conversationId} />)}</div>;
}

export default CartesPlan;
