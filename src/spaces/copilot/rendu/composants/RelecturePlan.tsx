// src/spaces/copilot/rendu/composants/RelecturePlan.tsx
// RELECTURE-PLANS-1 (décision d'Albé du 03/12/2026) — revue des corrections proposées par la relecture visuelle d'un plan.
// La page est rendue en PNG DANS LE NAVIGATEUR (pdf.js), envoyée à relire-plan-v1 avec le résumé de la lecture ; les
// propositions s'affichent pièce par pièce avec « Accepter » / « Refuser » : RIEN n'est appliqué sans un clic, et le seul
// effet des corrections acceptées est un message lisible envoyé au chat. Le coût réel en jetons est affiché.
// Relecture lancée sans clic pour un plan lu à l'instant (relecture systématique) ; sinon, bouton. Résultat gardé
// localement : rouvrir la conversation ne relance pas (et ne refacture pas) la relecture.
// RELECTURE-PLANS-2 : page relue = page du niveau écrite dans la carte (sinon par rang) ; relecture retrouvée dans la
// mémoire du SERVEUR (autre appareil, même page jamais refacturée), la mémoire locale restant le repli ; les corrections
// acceptées peuvent être ENREGISTRÉES dans une nouvelle version du projet (bouton, jamais en silence).
// LECTURE-PLANS-16 : contrôles de la page affichés (type de feuille, niveaux, cotes, ouvertures douteuses, alertes du
// code) ; contexte envoyé ; DXF relu sur l'image de ses propres entités et relecture PAR TUILES (lots, fusion par le
// code, coût cumulé) — ces deux voies seulement si leur option est activée (désactivées par défaut, décision du 09/12).
import { useCallback, useEffect, useRef, useState } from 'react';
import type { CartePlan, NiveauCarte } from '../cartePlan';
import {
  aDecider, cleMemoire, contexteDeCarte, correctionsAcceptees, correctionsPourProjet, cumulerCouts, decider, ecrireMemoire, identifiantsStables, LIBELLE_VERDICT, libelleCout, lireMemoire,
  messageCorrectionsValidees, pageDuNiveau, phraseCorrection, phrasesControles, planResumeDeNiveau, RELECTURE_PAR_TUILES_ACTIVE,
  type Decision, type RelectureMemorisee, type RelectureValidee, type SourceRelecture,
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
  // RELECTURE-PLANS-2 : la mémoire du serveur est consultée avant tout lancement (une relecture payée n'est pas relancée).
  const [serveurVu, setServeurVu] = useState(false);
  const [enregistrement, setEnregistrement] = useState<{ enCours: boolean; erreur: string | null }>({ enCours: false, erreur: null });
  const [nbPages, setNbPages] = useState<number | null>(null);
  const [pageAutre, setPageAutre] = useState<number | null>(null);
  const actif = useRef(true);
  useEffect(() => { actif.current = true; return () => { actif.current = false; }; }, []);

  const lancer = useCallback(async (pageChoisie?: number) => {
    LANCEES.add(cle);
    try {
      setPhase({ etat: 'en-cours', etape: 'Préparation de l’image du plan…' });
      const [{ telechargerPieceJointe, rendrePagePdf, rendreImage, rendreDxf, compterPages }, { appelerRelecture }] = await Promise.all([import('../rendrePagePlan'), import('../relecturePlanClient')]);
      const blob = await telechargerPieceJointe(source.chemin);
      const plan = planResumeDeNiveau(carte, niveau);
      const contexte = contexteDeCarte(carte, source.type);
      if (RELECTURE_PAR_TUILES_ACTIVE) { await lancerParTuiles(blob, plan, contexte, pageChoisie); return; }
      let page: number | null = null;
      let image: Awaited<ReturnType<typeof rendreImage>>;
      if (source.type === 'pdf') {
        const octets = new Uint8Array(await blob.arrayBuffer());
        const n = await compterPages(octets.slice());
        if (actif.current) setNbPages(n);
        page = pageChoisie ?? pageDuNiveau(niveau, indexNiveau, n, carte.niveaux.length).page;
        image = await rendrePagePdf(octets, page);
      } else if (source.type === 'dxf') image = await rendreDxf(blob, carte.fichier);
      else image = await rendreImage(blob);
      if (actif.current) setPhase({ etat: 'en-cours', etape: 'Relecture du plan en cours…' });
      const r = await appelerRelecture({ imagePngBase64: image.base64, plan, page, conversationId, pieceJointe: source.chemin, appelId: source.appelId, contexte });
      if (!r.ok) { if (actif.current) setPhase({ etat: 'erreur', message: r.message }); return; }
      const sv = r.serveur;
      const m: RelectureMemorisee = {
        page: page ?? 1, relecture: r.relecture, cout: r.cout, decisions: sv?.dejaRelue ? sv.decisions : {}, envoye: false,
        ...(sv?.serveurId ? { serveurId: sv.serveurId } : {}), ...(sv?.dejaRelue ? { dejaRelue: true } : {}),
        ...(sv?.modele ? { modele: sv.modele } : {}), date: sv?.date ?? new Date().toISOString(),
      };
      ecrireMemoire(memoire(), cle, m);
      if (actif.current) setPhase({ etat: 'termine', m });
    } catch (e) {
      if (actif.current) setPhase({ etat: 'erreur', message: e instanceof Error && e.message ? e.message : 'La relecture n’a pas pu être préparée.' });
    }
    // LECTURE-PLANS-16 : relecture par tuiles (option) — un appel par lot ; fusion des lots par le code ; coût cumulé.
    async function lancerParTuiles(blob: Blob, plan: ReturnType<typeof planResumeDeNiveau>, contexte: ReturnType<typeof contexteDeCarte>, pageChoisie?: number) {
      const [rendu, client, tuiles] = await Promise.all([import('../rendrePagePlan'), import('../relecturePlanClient'), import('../../../../../supabase/functions/_shared/plans/relectureTuiles')]);
      let page: number | null = null;
      let prep: Awaited<ReturnType<typeof rendu.preparerTuilesImage>>;
      if (source.type === 'pdf') {
        const octets = new Uint8Array(await blob.arrayBuffer());
        const n = await rendu.compterPages(octets.slice());
        if (actif.current) setNbPages(n);
        page = pageChoisie ?? pageDuNiveau(niveau, indexNiveau, n, carte.niveaux.length).page;
        prep = await rendu.preparerTuilesPdf(octets, page);
      } else prep = source.type === 'dxf' ? await rendu.preparerTuilesDxf(blob, carte.fichier) : await rendu.preparerTuilesImage(blob);
      try {
        const g = prep.grille;
        const lots = tuiles.lotsDeTuiles(g.tuiles.map((t) => t.indice));
        const parties: RelectureValidee[] = [];
        const couts: Parameters<typeof cumulerCouts>[0][number][] = [];
        let modele: string | null = null;
        for (let k = 0; k < lots.length; k++) {
          if (actif.current) setPhase({ etat: 'en-cours', etape: `Relecture par tuiles : lot ${k + 1} sur ${lots.length}…` });
          const rendues = await prep.rendre(lots[k]);
          const r = await client.appelerRelectureLot({
            tuiles: rendues, grille: { largeurPx: g.largeurPx, hauteurPx: g.hauteurPx, pxParMm: g.pxParMm, total: g.tuiles.length }, lot: { numero: k + 1, sur: lots.length },
            plan, page, conversationId, pieceJointe: source.chemin, appelId: source.appelId, contexte,
          });
          if (!r.ok) {
            if (actif.current) setPhase({ etat: 'erreur', message: `${r.message}${k > 0 ? ` (${k} lot(s) déjà relu(s) : gardés par le serveur, ils ne seront pas refacturés en réessayant.)` : ''}` });
            return;
          }
          parties.push(r.relecture); couts.push(r.cout); modele ??= r.serveur?.modele ?? null;
        }
        const relecture = tuiles.fusionnerRelectures(parties, plan, { niveauxCarte: contexte.niveaux_carte, format: contexte.format });
        const m: RelectureMemorisee = { page: page ?? 1, relecture, cout: cumulerCouts(couts), decisions: {}, envoye: false, ...(modele ? { modele } : {}), date: new Date().toISOString() };
        ecrireMemoire(memoire(), cle, m);
        if (actif.current) setPhase({ etat: 'termine', m });
      } finally {
        prep.fermer();
      }
    }
  }, [cle, source, indexNiveau, carte, niveau, conversationId]);

  // RELECTURE-PLANS-2 : relecture déjà faite (autre appareil) retrouvée dans la mémoire du serveur, sans débit.
  useEffect(() => {
    if (serveurVu) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- rien à chercher sur le serveur : drapeau posé une fois (serveurVu stoppe l'effet)
    if (phase.etat !== 'attente' || niveau.pieces.length === 0) { setServeurVu(true); return; }
    let vivant = true;
    void import('../relecturePlanClient').then((c) => c.lireMemoireServeur(source.appelId, niveau.id)).catch(() => null).then((m) => {
      if (!vivant) return;
      if (m) { ecrireMemoire(memoire(), cle, m); setPhase((p) => (p.etat === 'attente' ? { etat: 'termine', m } : p)); }
      setServeurVu(true);
    });
    return () => { vivant = false; };
  }, [serveurVu, phase.etat, niveau.pieces.length, niveau.id, source.appelId, cle]);

  // Relecture systématique : lancée sans clic pour un plan qui vient d'être lu (jamais en relisant l'historique).
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- lancement unique (LANCEES) d'un traitement asynchrone, voulu sans clic
    if (serveurVu && phase.etat === 'attente' && source.recent && niveau.pieces.length > 0 && !LANCEES.has(cle)) void lancer();
  }, [serveurVu, phase.etat, source.recent, niveau.pieces.length, cle, lancer]);

  const verrouille = (m: RelectureMemorisee) => m.envoye || m.application?.enregistre === true;
  const majDecision = (id: string, d: Decision) => setPhase((p) => {
    if (p.etat !== 'termine' || verrouille(p.m)) return p;
    const m = { ...p.m, decisions: decider(p.m.decisions, id, d) };
    ecrireMemoire(memoire(), cle, m);
    if (m.serveurId) void import('../relecturePlanClient').then((c) => c.ecrireDecisionsServeur(m.serveurId!, m.decisions)).catch(() => undefined);
    return { etat: 'termine', m };
  });
  // RELECTURE-PLANS-2 : corrections acceptées → nouvelle version du projet (bouton ; rien en silence).
  const corrigeables = identifiantsStables(niveau) && Boolean(source.entree);
  const enregistrerDansProjet = async (m: RelectureMemorisee) => {
    const corrections = correctionsPourProjet(niveau, m.relecture, m.decisions);
    if (!corrections.length || !source.entree || enregistrement.enCours) return;
    setEnregistrement({ enCours: true, erreur: null });
    try {
      const c = await import('../relecturePlanClient');
      const r = await c.appliquerCorrectionsAuProjet(source.entree, corrections, { conversationId, modele: m.modele ?? null, date: m.date ?? null, relectureId: m.serveurId ?? null });
      if (!actif.current) return;
      if (!r.ok) { setEnregistrement({ enCours: false, erreur: r.message }); return; }
      const n = { ...m, application: r.application };
      ecrireMemoire(memoire(), cle, n);
      if (n.serveurId) void c.ecrireApplicationServeur(n.serveurId, r.application).catch(() => undefined);
      setPhase({ etat: 'termine', m: n });
      setEnregistrement({ enCours: false, erreur: null });
    } catch {
      if (actif.current) setEnregistrement({ enCours: false, erreur: 'Les corrections n’ont pas pu être enregistrées. Rien n’a été modifié.' });
    }
  };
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
      {phase.etat === 'termine' && (
        <Revue
          m={phase.m} majDecision={majDecision} envoyer={envoyer ? () => envoyerAcceptees(phase.m) : undefined}
          enregistrer={corrigeables ? () => void enregistrerDansProjet(phase.m) : undefined}
          aEnregistrer={corrigeables ? correctionsPourProjet(niveau, phase.m.relecture, phase.m.decisions).length : 0}
          corrigeables={corrigeables} enregistrement={enregistrement}
        />
      )}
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

function Revue({ m, majDecision, envoyer, enregistrer, aEnregistrer = 0, corrigeables = false, enregistrement }: {
  m: RelectureMemorisee; majDecision: (id: string, d: Decision) => void; envoyer?: () => void;
  enregistrer?: () => void; aEnregistrer?: number; corrigeables?: boolean; enregistrement?: { enCours: boolean; erreur: string | null };
}) {
  const r = m.relecture;
  const verrou = m.envoye || m.application?.enregistre === true;
  const lignes = aDecider(r);
  const conformes = r.pieces.filter((p) => p.verdict === 'ok').length;
  const nonRelues = r.pieces.filter((p) => p.verdict === 'non_relue').length;
  const acceptees = correctionsAcceptees(r, m.decisions).length;
  return (
    <>
      <p className="mzr-secondaire">{libelleCout(m.cout)}{m.cout.jetonsReserves > m.cout.jetons ? ` — ${m.cout.jetonsReserves - m.cout.jetons} jeton(s) réservé(s) rendu(s)` : ''}{m.dejaRelue ? ' — relecture déjà faite, retrouvée sans nouveau débit' : ''}</p>
      {!r.lisible && <p className="mzr-secondaire">L’image de cette page n’a pas pu être relue (plan illisible ou coupé) : aucune correction proposée.</p>}
      {r.lisible && (
        <p className="mzr-secondaire">
          {lignes.length === 0 ? 'Aucune correction proposée.' : `${lignes.length} correction(s) proposée(s), à valider une à une.`}
          {conformes > 0 && ` ${conformes} pièce(s) conforme(s).`}
          {nonRelues > 0 && ` ${nonRelues} pièce(s) non relue(s).`}
        </p>
      )}
      {r.remarque && <p className="mzr-secondaire">{r.remarque}</p>}
      {r.tuiles && (
        <p className="mzr-secondaire">
          Relecture par tuiles : {r.tuiles.indices.length} tuile(s) sur {r.tuiles.total}{r.tuiles.pxParMm ? ` à ${r.tuiles.pxParMm} px/mm` : ''}.
          {r.conflits?.length ? ` ${r.conflits.length} pièce(s) écartée(s) : les tuiles se contredisent.` : ''}
        </p>
      )}
      {r.controles && r.lisible && (
        <div className="mzr-plan-controles">
          <ul className="mzr-plan-pieces" aria-label="Contrôles de la page">
            {phrasesControles(r.controles).map((t, k) => <li key={k}>{t}</li>)}
          </ul>
          {r.controles.alertes.map((a, k) => <p key={k} className="mzr-secondaire" role="note"><strong>À vérifier :</strong> {a}</p>)}
        </div>
      )}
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
                <button type="button" className="mzr-bouton mzr-bouton--discret" aria-pressed={m.decisions[c.id] === 'accepte'} disabled={verrou} onClick={() => majDecision(c.id, 'accepte')}>Accepter</button>
                <button type="button" className="mzr-bouton mzr-bouton--discret" aria-pressed={m.decisions[c.id] === 'refuse'} disabled={verrou} onClick={() => majDecision(c.id, 'refuse')}>Refuser</button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {lignes.length > 0 && enregistrer && (
        <div className="mzr-actions">
          <button type="button" className="mzr-bouton mzr-bouton--principal" disabled={aEnregistrer === 0 || m.application?.enregistre === true || enregistrement?.enCours === true} onClick={enregistrer}>
            {m.application?.enregistre ? 'Corrections enregistrées dans le projet' : enregistrement?.enCours ? 'Enregistrement…' : `Enregistrer les corrections validées dans le projet (${aEnregistrer})`}
          </button>
        </div>
      )}
      {m.application && <p className="mzr-secondaire" role="status">{m.application.message}{m.application.refusees.length ? ` Non appliquées : ${m.application.refusees.join(' ; ')}.` : ''}</p>}
      {enregistrement?.erreur && <p className="mzr-secondaire" role="alert">{enregistrement.erreur}</p>}
      {lignes.length > 0 && !corrigeables && <p className="mzr-secondaire">Les corrections de cette lecture ne peuvent pas être enregistrées dans le projet (pièces sans identifiant : plan lu avant cette possibilité) ; elles peuvent être envoyées en message.</p>}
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
