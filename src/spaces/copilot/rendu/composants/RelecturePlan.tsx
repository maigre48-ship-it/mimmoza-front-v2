// src/spaces/copilot/rendu/composants/RelecturePlan.tsx
// RELECTURE-PLANS-1 (décision d'Albé du 03/12/2026) — revue des corrections proposées par la relecture visuelle d'un plan.
// La page est rendue en PNG DANS LE NAVIGATEUR (pdf.js), envoyée à relire-plan-v1 avec le résumé de la lecture ; les
// propositions s'affichent pièce par pièce avec « Accepter » / « Refuser » : RIEN n'est appliqué sans un clic, et le seul
// effet des corrections acceptées est un message lisible envoyé au chat. Le coût réel en jetons est affiché.
// Relecture lancée sans clic pour un plan lu à l'instant (relecture systématique) ; sinon, bouton. Résultat gardé
// localement : rouvrir la conversation ne relance pas (et ne refacture pas) la relecture.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { CartePlan, NiveauCarte } from '../cartePlan';
import {
  aDecider, cleMemoire, correctionsAcceptees, decider, ecrireMemoire, LIBELLE_VERDICT, libelleCout, lireMemoire, messageCorrectionsValidees,
  pageParDefaut, phraseCorrection, planResumeDeNiveau, type Decision, type RelectureMemorisee, type SourceRelecture,
} from '../relecturePlan';

/** Relectures déjà lancées dans cet onglet (un seul lancement automatique par niveau, rendus multiples compris). */
const LANCEES = new Set<string>();

type Phase =
  | { etat: 'attente' }
  | { etat: 'en-cours'; etape: string }
  | { etat: 'termine'; m: RelectureMemorisee }
  | { etat: 'erreur'; message: string };

const memoire = () => { try { return globalThis.localStorage ?? null; } catch { return null; } };

export function RelecturePlan({ carte, niveau, indexNiveau, source, conversationId, envoyer }: {
  carte: CartePlan; niveau: NiveauCarte; indexNiveau: number; source: SourceRelecture; conversationId?: string | null; envoyer?: (texte: string) => void;
}) {
  const cle = cleMemoire(source.appelId, niveau.id);
  const [phase, setPhase] = useState<Phase>(() => { const m = lireMemoire(memoire(), cle); return m ? { etat: 'termine', m } : { etat: 'attente' }; });
  const [nbPages, setNbPages] = useState<number | null>(null);
  const [pageAutre, setPageAutre] = useState<number | null>(null);
  const actif = useRef(true);
  useEffect(() => { actif.current = true; return () => { actif.current = false; }; }, []);

  const lancer = useCallback(async (pageChoisie?: number) => {
    LANCEES.add(cle);
    try {
      setPhase({ etat: 'en-cours', etape: 'Préparation de l’image du plan…' });
      const [{ telechargerPieceJointe, rendrePagePdf, rendreImage, compterPages }, { appelerRelecture }] = await Promise.all([import('../rendrePagePlan'), import('../relecturePlanClient')]);
      const blob = await telechargerPieceJointe(source.chemin);
      let page: number | null = null;
      let image: Awaited<ReturnType<typeof rendreImage>>;
      if (source.type === 'pdf') {
        const octets = new Uint8Array(await blob.arrayBuffer());
        const n = await compterPages(octets.slice());
        if (actif.current) setNbPages(n);
        page = pageChoisie ?? pageParDefaut(indexNiveau, n, carte.niveaux.length).page;
        image = await rendrePagePdf(octets, page);
      } else image = await rendreImage(blob);
      if (actif.current) setPhase({ etat: 'en-cours', etape: 'Relecture du plan en cours…' });
      const r = await appelerRelecture({ imagePngBase64: image.base64, plan: planResumeDeNiveau(carte, niveau), page, conversationId });
      if (!r.ok) { if (actif.current) setPhase({ etat: 'erreur', message: r.message }); return; }
      const m: RelectureMemorisee = { page: page ?? 1, relecture: r.relecture, cout: r.cout, decisions: {}, envoye: false };
      ecrireMemoire(memoire(), cle, m);
      if (actif.current) setPhase({ etat: 'termine', m });
    } catch (e) {
      if (actif.current) setPhase({ etat: 'erreur', message: e instanceof Error && e.message ? e.message : 'La relecture n’a pas pu être préparée.' });
    }
  }, [cle, source, indexNiveau, carte, niveau, conversationId]);

  // Relecture systématique : lancée sans clic pour un plan qui vient d'être lu (jamais en relisant l'historique).
  useEffect(() => {
    if (phase.etat === 'attente' && source.recent && niveau.pieces.length > 0 && !LANCEES.has(cle)) void lancer();
  }, [phase.etat, source.recent, niveau.pieces.length, cle, lancer]);

  const majDecision = (id: string, d: Decision) => setPhase((p) => {
    if (p.etat !== 'termine' || p.m.envoye) return p;
    const m = { ...p.m, decisions: decider(p.m.decisions, id, d) };
    ecrireMemoire(memoire(), cle, m);
    return { etat: 'termine', m };
  });
  const envoyerAcceptees = (m: RelectureMemorisee) => {
    const texte = messageCorrectionsValidees(carte.fichier, niveau.libelle, m.relecture, m.decisions);
    if (!texte || !envoyer) return;
    envoyer(texte);
    const n = { ...m, envoye: true };
    ecrireMemoire(memoire(), cle, n);
    setPhase({ etat: 'termine', m: n });
  };

  if (niveau.pieces.length === 0) return null;
  return (
    <div className="mzr-plan-relecture" aria-live="polite" style={{ marginTop: 12 }}>
      <p className="mzr-sous-titre">Relecture visuelle du plan</p>
      {phase.etat === 'attente' && (
        <div className="mzr-actions">
          <p className="mzr-secondaire" style={{ margin: 0 }}>Une relecture compare l’image du plan à ce qui a été lu et propose des corrections, que vous validez une à une. Coût en jetons selon l’usage réel.</p>
          <button type="button" className="mzr-bouton mzr-bouton--principal" onClick={() => void lancer()}>Faire relire ce plan</button>
        </div>
      )}
      {phase.etat === 'en-cours' && <p className="mzr-secondaire" role="status">{phase.etape}</p>}
      {phase.etat === 'erreur' && (
        <div className="mzr-actions">
          <p className="mzr-secondaire" role="alert" style={{ margin: 0 }}>{phase.message}</p>
          <button type="button" className="mzr-bouton mzr-bouton--discret" onClick={() => void lancer(pageAutre ?? undefined)}>Réessayer</button>
        </div>
      )}
      {phase.etat === 'termine' && <Revue m={phase.m} majDecision={majDecision} envoyer={envoyer ? () => envoyerAcceptees(phase.m) : undefined} />}
      {phase.etat === 'termine' && source.type === 'pdf' && nbPages !== null && nbPages > 1 && (
        <div className="mzr-actions" style={{ marginTop: 8 }}>
          <label className="mzr-secondaire">Page relue : {phase.m.page} sur {nbPages}. Relire une autre page :{' '}
            <select value={pageAutre ?? ''} onChange={(e) => setPageAutre(e.target.value ? Number(e.target.value) : null)}>
              <option value="">—</option>
              {Array.from({ length: Math.min(nbPages, 50) }, (_, k) => k + 1).filter((k) => k !== phase.m.page).map((k) => <option key={k} value={k}>page {k}</option>)}
            </select>
          </label>
          <button type="button" className="mzr-bouton mzr-bouton--discret" disabled={!pageAutre} onClick={() => pageAutre && void lancer(pageAutre)}>Relire cette page (nouveau débit)</button>
        </div>
      )}
    </div>
  );
}

function Revue({ m, majDecision, envoyer }: { m: RelectureMemorisee; majDecision: (id: string, d: Decision) => void; envoyer?: () => void }) {
  const r = m.relecture;
  const lignes = aDecider(r);
  const conformes = r.pieces.filter((p) => p.verdict === 'ok').length;
  const nonRelues = r.pieces.filter((p) => p.verdict === 'non_relue').length;
  const acceptees = correctionsAcceptees(r, m.decisions).length;
  return (
    <>
      <p className="mzr-secondaire">{libelleCout(m.cout)}{m.cout.jetonsReserves > m.cout.jetons ? ` — ${m.cout.jetonsReserves - m.cout.jetons} jeton(s) réservé(s) rendu(s)` : ''}</p>
      {!r.lisible && <p className="mzr-secondaire">L’image de cette page n’a pas pu être relue (plan illisible ou coupé) : aucune correction proposée.</p>}
      {r.lisible && (
        <p className="mzr-secondaire">
          {lignes.length === 0 ? 'Aucune correction proposée.' : `${lignes.length} correction(s) proposée(s), à valider une à une.`}
          {conformes > 0 && ` ${conformes} pièce(s) conforme(s).`}
          {nonRelues > 0 && ` ${nonRelues} pièce(s) non relue(s).`}
        </p>
      )}
      {r.remarque && <p className="mzr-secondaire">{r.remarque}</p>}
      {lignes.length > 0 && (
        <ul className="mzr-plan-pieces" aria-label="Corrections proposées">
          {lignes.map((c) => (
            <li key={c.id} style={{ flexWrap: 'wrap', gap: 6 }}>
              <span>
                <strong>{LIBELLE_VERDICT[c.verdict]}</strong> — {phraseCorrection(c)}
                {c.texteLu && <span className="mzr-secondaire"> · écrit sur le plan : « {c.texteLu} »</span>}
                {c.justification && <span className="mzr-secondaire"> · {c.justification}</span>}
              </span>
              <span className="mzr-actions">
                <button type="button" className="mzr-bouton mzr-bouton--discret" aria-pressed={m.decisions[c.id] === 'accepte'} disabled={m.envoye} onClick={() => majDecision(c.id, 'accepte')}>Accepter</button>
                <button type="button" className="mzr-bouton mzr-bouton--discret" aria-pressed={m.decisions[c.id] === 'refuse'} disabled={m.envoye} onClick={() => majDecision(c.id, 'refuse')}>Refuser</button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {lignes.length > 0 && envoyer && (
        <div className="mzr-actions">
          <button type="button" className="mzr-bouton mzr-bouton--principal" disabled={acceptees === 0 || m.envoye} onClick={envoyer}>
            {m.envoye ? 'Corrections envoyées' : `Envoyer les corrections validées (${acceptees})`}
          </button>
        </div>
      )}
    </>
  );
}

export default RelecturePlan;
