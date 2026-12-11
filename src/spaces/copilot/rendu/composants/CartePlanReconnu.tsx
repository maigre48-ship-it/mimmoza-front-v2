// src/spaces/copilot/rendu/composants/CartePlanReconnu.tsx
// Intégration MPP 2 — carte « plan reconnu » (outil analyser_plan) : aperçu SVG du niveau (via <img data:>, jamais
// injecté dans le DOM), pièces avec la NATURE de chaque surface (mesurée, lue, déduite, hypothèse), incertitudes
// (bloquantes en tête) et questions à choix. Un choix ENVOIE un message lisible ; Mimmo rappelle analyser_plan avec la
// réponse (rien n'est complété à la place de l'utilisateur). Données validées par cartePlan.ts.
// LECTURE-REPONSES-1 (interrupteur VITE_MPP_LECTURE_REPONSES) : un plan lu sur cet appareil est RELU avec la réponse avant
// l'envoi, et le message porte les réponses exactes (bloc ```mimmoza-plan-reponses```, masqué dans la bulle).
// LECTURE-PLANS-10 : un PLAN DE MASSE montre ses emprises et surfaces, espaces extérieurs, accès, niveaux et hauteurs.
// LECTURE-PLANS-11 : niveaux saisis bâtiment par bâtiment (bloc ```mimmoza-plan-niveaux```, masqué dans la bulle).
import { lazy, Suspense, useRef, useState } from 'react';
import { emprisesDeQuestion, messageNiveauxPlan, niveauxDuChoix, niveauxConnus } from '../../plans-navigateur/blocNiveauxPlan';
import { AlertTriangle, Maximize2, ZoomIn, ZoomOut } from 'lucide-react';
import { LIBELLE_NATURE, messageReponsePlan, svgEnDataUrl, type CartePlan, type MasseCarte, type NatureValeur } from '../cartePlan';
import { TitreBloc } from './communs';
import { BoutonVoirEn3D } from './BoutonVoirEn3D';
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

const ACCES: Record<string, string> = { pietons: 'piétons', vehicules: 'véhicules', logistique: 'logistique', secours: 'secours', autre: 'autre' };
const GENRE: Record<MasseCarte['niveauxEtHauteurs'][number]['genre'], string> = { niveau: 'niveau', 'altitude-ngf': 'altitude NGF', hauteur: 'hauteur' };

/** LECTURE-PLANS-10 : ce qu'un PLAN DE MASSE livre (emprises, espaces extérieurs, accès, niveaux et hauteurs). */
export function MassePlan({ masse, fichier, chemin, envoyer }: { masse: MasseCarte; fichier?: string; chemin?: string | null; envoyer?: (texte: string) => void }) {
  // LECTURE-PLANS-11 : nombre de niveaux saisi BÂTIMENT PAR BÂTIMENT (bâtiments sans niveaux lus), envoyé en un message.
  const [saisie, setSaisie] = useState<Record<string, string>>(() => Object.fromEntries(masse.emprises.map((e, k) => [String(k + 1), e.niveauxRepondus != null ? String(e.niveauxRepondus) : ''])));
  const [envoye, setEnvoye] = useState(false);
  const aSaisir = masse.emprises.map((e, k) => ({ e, n: k + 1 })).filter((x) => x.e.niveauxHorsSol == null);
  const valeurs = Object.fromEntries(Object.entries(saisie).map(([k, v]) => [k, niveauxDuChoix(v)]).filter((x): x is [string, number] => x[1] !== null));
  return (
    <div className="mzr-plan-masse" aria-label="Plan de masse lu">
      <p className="mzr-sous-titre">Plan de masse</p>
      <p className="mzr-secondaire">
        {masse.empriseBatieTotale != null ? <>Emprise bâtie {fr(masse.empriseBatieTotale)} m² ({masse.emprises.length} bâtiment(s))</> : <>Aucune emprise bâtie lue</>}
        {masse.limiteSite != null && <> · limite de site {fr(masse.limiteSite)} m²</>}
        {masse.locauxEtiquetes.nombre > 0 && <> · {masse.locauxEtiquetes.nombre} local(aux) étiqueté(s){masse.locauxEtiquetes.sommeEcrite != null ? `, ${fr(masse.locauxEtiquetes.sommeEcrite)} m² écrits` : ''}</>}
      </p>
      {masse.emprises.length > 0 && (
        <ul className="mzr-plan-pieces" aria-label="Emprises bâties">
          {masse.emprises.map((e, k) => (
            <li key={k}>
              <span>Emprise {k + 1}{e.niveauxHorsSol != null ? ` — ${e.niveauxHorsSol} niveau(x) hors sol (lu)` : e.niveauxRepondus != null ? ` — ${e.niveauxRepondus} niveau(x) (votre réponse)` : ' — niveaux non lus (1 supposé)'}</span>
              <span>{e.surface != null ? `${fr(e.surface)} m²` : '—'}</span>
            </li>
          ))}
        </ul>
      )}
      {envoyer && fichier && aSaisir.length > 0 && (
        <fieldset className="mzr-plan-question" aria-label="Nombre de niveaux par bâtiment">
          <legend>Nombre de niveaux par bâtiment (rez-de-chaussée compris)</legend>
          <div className="mzr-actions">
            {aSaisir.map(({ e, n }) => (
              <label key={n} className="mzr-secondaire">
                Bâtiment {n}{e.surface != null ? ` (${fr(e.surface)} m²)` : ''}{' '}
                <input type="number" min={1} max={30} step={1} inputMode="numeric" style={{ width: '4em' }} value={saisie[String(n)] ?? ''} disabled={envoye}
                  onChange={(ev) => setSaisie((s) => ({ ...s, [String(n)]: ev.target.value }))} aria-label={`Niveaux du bâtiment ${n}`} />
              </label>
            ))}
            <button type="button" className="mzr-bouton" disabled={envoye || !Object.keys(valeurs).length}
              onClick={() => { setEnvoye(true); envoyer(messageNiveauxPlan({ fichier, chemin: chemin ?? null, niveaux: valeurs })); }}>Envoyer les niveaux</button>
          </div>
        </fieldset>
      )}
      {masse.espacesExterieurs.length > 0 && (
        <>
          <p className="mzr-sous-titre">Espaces extérieurs</p>
          <ul className="mzr-plan-pieces" aria-label="Espaces extérieurs">
            {masse.espacesExterieurs.map((x, k) => (
              <li key={k}>
                <span>{[x.code, x.nom].filter(Boolean).join(' ') || 'Espace sans nom'}{x.isole ? '' : ' (sans contour)'}</span>
                <span>{x.surfaceEcrite != null ? <>{fr(x.surfaceEcrite)} m² <Nature nature="lu" /></> : x.surface != null ? <>{fr(x.surface)} m² <Nature nature="deduit" /></> : '—'}</span>
              </li>
            ))}
            {masse.espacesExterieursEnPlus > 0 && <li className="mzr-secondaire">… et {masse.espacesExterieursEnPlus} autre(s).</li>}
          </ul>
        </>
      )}
      {masse.acces.length > 0 && <p className="mzr-secondaire">Accès : {masse.acces.map((a) => `${a.texte} (${ACCES[a.nature] ?? a.nature})`).join(' · ')}</p>}
      <p className="mzr-secondaire">
        Niveaux et hauteurs : {masse.niveauxEtHauteurs.length
          ? masse.niveauxEtHauteurs.map((h) => `${h.texte} (${GENRE[h.genre]}${h.emprise != null ? `, emprise ${h.emprise + 1}` : ''})`).join(' · ')
          : 'aucun « R+n », hauteur ni altitude NGF écrit sur la planche.'}
      </p>
    </div>
  );
}

export function CartePlanReconnu({ carte, envoyer, source, conversationId }: { carte: CartePlan; envoyer?: (texte: string) => void; source?: SourceRelecture | null; conversationId?: string | null }) {
  const [i, setI] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [repondues, setRepondues] = useState<Record<string, string>>({});
  const [relecture, setRelecture] = useState<string | null>(null);
  const annulationRef = useRef<AbortController | null>(null);
  const repondre = async (q: CartePlan['questions'][number], c: string) => {
    if (!envoyer) return;
    // LECTURE-PLANS-11 : question d'un bâtiment (q-niveaux-emprise-<n>) → bloc ```mimmoza-plan-niveaux``` (réponses déjà
    // données sur la carte comprises), relu par le serveur du chat ; « Autre » reste un message libre.
    const nEmprise = emprisesDeQuestion(q.id), nChoix = niveauxDuChoix(c);
    if (nEmprise !== null && nChoix !== null && carte.masse) { envoyer(messageNiveauxPlan({ fichier: carte.fichier, chemin: source?.chemin ?? null, niveaux: { ...niveauxConnus(carte.masse), [String(nEmprise)]: nChoix } })); return; }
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
      {/* MAQUETTE-3D : plan d'un logement lu (pas un plan de masse) → visite en maquette 3D, aménagement, images et film. */}
      {carte.statut !== 'non-exploitable' && !carte.masse && carte.niveaux.some((n) => n.pieces.length > 0) && (
        <BoutonVoirEn3D fichier={carte.fichier} chemin={source?.chemin ?? null} />
      )}
      {carte.masse && <MassePlan masse={carte.masse} fichier={carte.fichier} chemin={source?.chemin ?? null} envoyer={envoyer} />}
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
