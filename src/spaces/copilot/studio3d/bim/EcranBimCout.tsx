// src/spaces/copilot/studio3d/bim/EcranBimCout.tsx — BIM-04 (29/11/2026)
// =============================================================================
// ÉCRAN DÉDIÉ de l'Espace 3D « BIM & coût des travaux » (étape après la 3D), avec SEULEMENT ses informations :
// niveau, total et ratios, tableau par lot dépliable jusqu'aux lignes (clic sur un lot → maquette avec CE lot
// sélectionné), part mesurée et précision, hypothèses et non chiffré, réglages (département, aléas, TVA), import de vos
// prix (CSV), téléchargements, maquette BIM (visionneuse BIM-05 via MaquetteBim). Même source que la carte du chat
// (useBimConversation) : ce qui est validé d'un côté l'est de l'autre. Chaque geste part au Studio par le pont.
// C2-BIM-CHIFFRAGE-2 : DPGF détaillée (TableauDpgf) avec saisie datée des lignes « à renseigner » (gardée dans le
// navigateur, comme « Vos prix »), téléchargement CSV, et visionneuse alimentée par les montants de la DPGF.
// =============================================================================
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CodeLot } from '../../../../lib/bim/contratChiffrage';
import type { ActionBim } from '../../../../lib/bim/commandesBim';
import { MENTION_ESTIMATION } from '../../../../lib/bim/chiffrageVersBilan';
import { arbreLots, COULEUR_ETAPE_BIM, demandeEnAttente, EVENEMENT_OUVRIR_BIM, montantLots, type DemandeOuvertureBim } from './bimChat';
import { useBimConversation } from './useBimConversation';
import { MaquetteBim } from './MaquetteBim';
import { SuiviBim } from './SuiviBim';
// BIM-10 : livrables conservés, éditeur de mes prix, « chiffrage à mettre à jour ».
import { ListeLivrablesBim } from './ListeLivrablesBim';
import { EditeurPrixBim } from './EditeurPrixBim';
import { useEtapeBim } from './useEtapeBim';
// C2-BIM-CHIFFRAGE-2 : DPGF à l'écran.
import { chiffragePourMaquette } from '../../../../lib/bim/dpgf';
import { dpgfEnCsv, MIME_CSV } from '../../../../lib/bim/dpgfCsv';
import { dpgfAvecSaisies, ecrireSaisiesDpgf, lireSaisiesDpgf, saisirDpgf, type ChampSaisieDpgf, type SaisiesDpgf } from '../../../../lib/bim/saisiesDpgf';
import { CLE_GRILLE_PRIX_DERNIER, cleGrillePrix, lireGrillePubliee } from '../../../../lib/bim/prixUtilisateurBim';
import { dateDuJour, nomFichierDpgf, noteQuantitatif, selectionDpgf } from './dpgfPresentation';
import { TableauDpgf } from './TableauDpgf';
// BRANCHEMENTS-CHAT-2 : la DPGF affichée (saisies comprises) part avec les messages du chat (contexte de page `travauxDpgf`).
import { travauxDpgfPourChat } from '../../../../lib/bim/dpgfContexteChat';
import { useActiveCopilotContext } from '../../store/activeCopilotContext.store';
import './Bim.css';

const stockage = () => { try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; } };

const eur = (x: number) => `${Math.round(x).toLocaleString('fr-FR')} €`;
const nb = (x: number) => x.toLocaleString('fr-FR', { maximumFractionDigits: 2 });
const pct = (x: number) => `${Math.round(x * 100)} %`;

export function EcranBimCout({ conversationId }: { conversationId: string | null }) {
  const bim = useBimConversation(conversationId);
  const cout = bim.cout;
  const etape = useEtapeBim(conversationId, 'fait');
  const [maquette, setMaquette] = useState<{ lots: CodeLot[]; jeton: number; isoler?: boolean } | null>(null);
  const [envois, setEnvois] = useState<string[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const [reglages, setReglages] = useState({ departement: '', aleasPct: '', tvaPct: '20' });
  const refMaquette = useRef<HTMLDivElement | null>(null);

  // C2-BIM-CHIFFRAGE-2 : DPGF du chiffrage courant + saisies de l'utilisateur (par modèle, dans le navigateur).
  const architectureId = bim.enveloppe?.architectureId ?? bim.projetId;
  const chiffrage = bim.enveloppe?.chiffrage ?? null;
  const [saisiesEtat, setSaisiesEtat] = useState<{ cle: string | null; saisies: SaisiesDpgf }>(() => ({ cle: architectureId, saisies: architectureId ? lireSaisiesDpgf(stockage(), architectureId) : {} }));
  if (saisiesEtat.cle !== architectureId) setSaisiesEtat({ cle: architectureId, saisies: architectureId ? lireSaisiesDpgf(stockage(), architectureId) : {} });
  const saisies = saisiesEtat.saisies;
  const grille = useMemo(() => {
    const s = stockage();
    return (architectureId ? lireGrillePubliee(s?.getItem(cleGrillePrix(architectureId)) ?? null) : null) ?? lireGrillePubliee(s?.getItem(CLE_GRILLE_PRIX_DERNIER) ?? null);
  }, [architectureId, chiffrage?.empreinte]); // eslint-disable-line react-hooks/exhaustive-deps
  // C2-BIM-CHIFFRAGE-3 : quantitatif reçu avec le chiffrage (lu sans confiance) → quantité, unité et source des lignes sans prix.
  const quantitatif = bim.enveloppe?.quantitatif ?? null;
  const nomProjet = bim.enveloppe?.nomProjet ?? null;
  const dpgfEtat = useMemo(() => (chiffrage ? dpgfAvecSaisies(chiffrage, { grille: grille?.grille ?? null, saisies, quantitatif }) : null), [chiffrage, grille, saisies, quantitatif]);
  const dpgf = dpgfEtat?.dpgf ?? null;
  // Visionneuse : montants par lot de la DPGF (saisies comprises) ; même objet tant que la DPGF ne change pas.
  // BRANCHEMENTS-CHAT-2 : même DPGF que l'écran → contexte du chat ; retirée quand l'écran se ferme (le serveur garde
  // celle de la conversation dans son contexte enregistré).
  useEffect(() => {
    useActiveCopilotContext.getState().setActiveCopilotContext({ travauxDpgf: travauxDpgfPourChat(dpgf) ?? undefined });
  }, [dpgf]);
  useEffect(() => {
    return () => useActiveCopilotContext.getState().setActiveCopilotContext({ travauxDpgf: undefined });
  }, []);
  const chiffrageMaquette = useMemo(() => (dpgf && chiffrage ? chiffragePourMaquette(dpgf, chiffrage) : chiffrage), [dpgf, chiffrage]);
  const saisirLigne = useCallback((ligneId: string, champ: ChampSaisieDpgf, texte: string): string | null => {
    const ligne = dpgf?.lots.flatMap((l) => l.lignes).find((l) => l.id === ligneId);
    if (!ligne) return 'cette ligne n’existe plus dans la DPGF (le chiffrage a changé)';
    const r = saisirDpgf(saisies, ligne, champ, texte, dateDuJour());
    if (!r.ok) return r.erreur;
    setSaisiesEtat({ cle: architectureId, saisies: r.saisies });
    if (architectureId) ecrireSaisiesDpgf(stockage(), architectureId, r.saisies);
    return null;
  }, [dpgf, saisies, architectureId]);
  const telechargerDpgf = useCallback(() => {
    if (!dpgf) return;
    const url = URL.createObjectURL(new Blob([dpgfEnCsv(dpgf)], { type: MIME_CSV }));
    const a = document.createElement('a'); a.href = url; a.download = nomFichierDpgf(nomProjet, dateDuJour()); a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }, [dpgf, nomProjet]);

  // Demandes venues du chat (« Voir les lots sur la maquette », « montre-moi le gros œuvre ») : à l'ouverture et ensuite.
  useEffect(() => {
    const appliquer = (d: DemandeOuvertureBim | null) => {
      if (!d || d.conversationId !== conversationId) return;
      if (d.vue === 'maquette') setMaquette({ lots: d.lots, jeton: d.jeton, isoler: d.isoler === true });
    };
    appliquer(demandeEnAttente(conversationId));
    const f = (e: Event) => appliquer((e as CustomEvent<DemandeOuvertureBim>).detail);
    window.addEventListener(EVENEMENT_OUVRIR_BIM, f);
    return () => window.removeEventListener(EVENEMENT_OUVRIR_BIM, f);
  }, [conversationId]);
  useEffect(() => { if (maquette) refMaquette.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' }); }, [maquette?.jeton]); // eslint-disable-line react-hooks/exhaustive-deps

  const geste = (action: ActionBim, avecReglages = false, csv: string | null = null) => {
    const r = bim.envoyer(action, avecReglages ? {
      departement: reglages.departement || null,
      aleasPct: reglages.aleasPct === '' ? null : Number(reglages.aleasPct.replace(',', '.')),
      tvaPct: reglages.tvaPct === '' ? null : Number(reglages.tvaPct.replace(',', '.')),
    } : {}, csv);
    if (r.ok) { setEnvois((e) => [...e.slice(-4), r.appelId]); setNote(null); } else setNote(`Rien n’a été envoyé : ${r.erreur}.`);
  };
  const ouvrirMaquette = (lots: CodeLot[]) => setMaquette((m) => ({ lots, jeton: (m?.jeton ?? 0) + 1 }));

  return (
    <section className="mzbim" style={{ ['--etape' as string]: COULEUR_ETAPE_BIM }} aria-label="BIM et coût des travaux">
      {cout ? <>
        <div className="mzbim__tete">
          <p className="mzbim__titre">{cout.libelleNiveau}</p>
          <span className="mzbim__sous">précision {cout.precisionTexte} · {pct(cout.partMesuree)} des montants mesurés sur la maquette · prix valeur {cout.provenance.dateValeur}{cout.provenance.departement ? ` · dép. ${cout.provenance.departement} (×${cout.provenance.coefficientRegional.toFixed(2)})` : ''}</span>
        </div>
        <div><span className="mzbim__total">{eur(cout.totalHT)} HT</span></div>
        <p className="mzbim__sous">
          {cout.parM2SDP ? `${Math.round(cout.parM2SDP).toLocaleString('fr-FR')} €/m² SDP` : '€/m² SDP inconnu'}
          {cout.parM2SHAB ? ` · ${Math.round(cout.parM2SHAB).toLocaleString('fr-FR')} €/m² SHAB` : ''}
          {cout.parLogement ? ` · ${eur(cout.parLogement)} / logement` : ''}
          {` · aléas ${nb(cout.aleas.taux * 100)} % (${eur(cout.aleas.montantHT)}) · ${eur(cout.totalAvecAleasHT)} HT avec aléas · TVA ${nb(cout.tauxTVA * 100)} % → ${eur(cout.totalTTC)} TTC`}
        </p>
        <p className="mzbim__mention">{MENTION_ESTIMATION}.</p>
        {etape.aRefaire && <div className="mzbim__alerte" role="status">Chiffrage à mettre à jour : le modèle a changé depuis ce chiffrage.{' '}
          <button type="button" className="mzbim__btn is-primaire" disabled={!conversationId} onClick={() => geste(cout.niveau === 'dpgf' ? 'chiffrer-dpgf' : 'chiffrer-lots', true)}>Recalculer</button></div>}
        <div className="mzbim__actions" role="group" aria-label="Coût des travaux du bilan">
          <span className="mzbim__sous">Bilan : {bim.choix === 'ratio' ? 'ratio du bilan' : 'chiffrage du modèle'}</span>
          {bim.choix === 'ratio'
            ? <button type="button" className="mzbim__btn" onClick={() => bim.choisir('modele')}>Utiliser ce chiffrage dans le bilan</button>
            : <button type="button" className="mzbim__btn" onClick={() => bim.choisir('ratio')}>Revenir au ratio dans le bilan</button>}
        </div>

        <p className="mzbim__section">Par corps d’état <span className="mzbim__sous">(cliquez un lot pour le voir sur la maquette)</span></p>
        <table className="mzbim__table">
          <thead><tr><th>Lot</th><th className="n">Montant HT</th><th className="n">Part</th><th className="n">Mesuré</th></tr></thead>
          <tbody>
            {arbreLots(cout).map((l) => <LigneLot key={l.code} lot={l} onVoir={() => ouvrirMaquette([l.code])} />)}
            <tr><th>Total HT</th><th className="n">{eur(cout.totalHT)}</th><th /><th /></tr>
          </tbody>
        </table>
        {(cout.hypotheses.length > 0 || cout.nonChiffre.length > 0) && <details>
          <summary className="mzbim__section">Hypothèses ({cout.hypotheses.length}) et non chiffré ({cout.nonChiffre.length})</summary>
          {cout.hypotheses.length > 0 && <ul className="mzbim__puces">{cout.hypotheses.map((h) => <li key={h}>{h}</li>)}</ul>}
          {cout.nonChiffre.length > 0 && <ul className="mzbim__puces">{cout.nonChiffre.map((x) => <li key={`${x.lot}-${x.ouvrage}`}>Lot {x.lot} — {x.ouvrage} : {x.raison}</li>)}</ul>}
        </details>}
        {dpgf && <TableauDpgf dpgf={dpgf} saisies={saisies} orphelines={dpgfEtat?.orphelines.length ?? 0} onSaisir={saisirLigne} onTelecharger={telechargerDpgf} onVoirLot={(code) => ouvrirMaquette([code])} noteQuantitatif={noteQuantitatif(!!quantitatif, bim.enveloppe?.quantitatifEcartees ?? 0)} />}
      </> : <p className="mzbim__note">Aucun chiffrage pour ce projet. Lancez le chiffrage par corps d’état (±15 %) après la 3D ; la DPGF détaillée (±5-10 %) vient ensuite. Le bilan se mettra à jour seul.</p>}

      <p className="mzbim__section">Réglages du chiffrage</p>
      <div className="mzbim__reglages">
        <label>Département<input value={reglages.departement} maxLength={3} placeholder="64" onChange={(e) => setReglages((r) => ({ ...r, departement: e.target.value }))} /></label>
        <label>Aléas (%)<input value={reglages.aleasPct} inputMode="decimal" placeholder={cout ? nb(cout.aleas.taux * 100) : '3'} onChange={(e) => setReglages((r) => ({ ...r, aleasPct: e.target.value }))} /></label>
        <label>TVA (%)<select value={reglages.tvaPct} onChange={(e) => setReglages((r) => ({ ...r, tvaPct: e.target.value }))}>{['20', '10', '5.5', '0'].map((t) => <option key={t} value={t}>{t.replace('.', ',')} %</option>)}</select></label>
      </div>
      <div className="mzbim__actions">
        <button type="button" className={`mzbim__btn${cout ? '' : ' is-primaire'}`} disabled={!conversationId} onClick={() => geste('chiffrer-lots', true)}>Chiffrer par corps d’état</button>
        <button type="button" className={`mzbim__btn${cout?.niveau === 'lot' ? ' is-primaire' : ''}`} disabled={!conversationId} onClick={() => geste('chiffrer-dpgf', true)}>Produire la DPGF détaillée</button>
      </div>

      <EditeurPrixBim architectureId={bim.enveloppe?.architectureId ?? bim.projetId} lignesChiffrage={cout?.lignes ?? []}
        onEnvoyer={(csv) => { const r = bim.envoyer('appliquer-prix', {}, csv); if (r.ok) { setEnvois((e) => [...e.slice(-4), r.appelId]); return null; } return r.erreur; }} />

      <p className="mzbim__section">Livrables</p>
      <div className="mzbim__actions">
        <button type="button" className="mzbim__btn" disabled={!cout || !conversationId} onClick={() => geste('telecharger-dpgf')}>Télécharger la DPGF (Excel)</button>
        <button type="button" className="mzbim__btn" disabled={!conversationId} onClick={() => geste(bim.ifc ? 'telecharger-ifc' : 'maquette-ifc')}>{bim.ifc ? 'Télécharger l’IFC' : 'Produire la maquette BIM (IFC)'}</button>
        <button type="button" className="mzbim__btn is-primaire" onClick={() => ouvrirMaquette([])}>Ouvrir la maquette BIM</button>
      </div>
      {note && <p className="mzbim__alerte" role="status">{note}</p>}
      <SuiviBim appelIds={envois} />
      <ListeLivrablesBim conversationId={conversationId} empreinte={bim.enveloppe?.chiffrage.empreinte ?? null} />

      {maquette && <div ref={refMaquette}>
        {dpgf ? <p className={`mzbim__sous${selectionDpgf(dpgf, maquette.lots).partiel ? ' mzbim__alerte' : ''}`} role="status">{selectionDpgf(dpgf, maquette.lots).texte}</p>
          : cout && maquette.lots.length > 0 && <p className="mzbim__sous">Sélection : lots {maquette.lots.join(', ')} — {eur(montantLots(cout, maquette.lots))} HT</p>}
        <MaquetteBim urlIfc={bim.urlIfc} nomIfc={bim.ifc?.nom} chiffrage={chiffrageMaquette} lotsInitiaux={maquette.lots} isoler={maquette.isoler === true}
          onFermer={() => setMaquette(null)} onProduire={() => geste('maquette-ifc')} />
      </div>}
    </section>
  );
}

function LigneLot({ lot, onVoir }: { lot: ReturnType<typeof arbreLots>[number]; onVoir: () => void }) {
  const [ouvert, setOuvert] = useState(false);
  return <>
    <tr className="mzbim__lot">
      <td>
        {lot.lignes.length > 0 && <button type="button" className="mzbim__lien" aria-expanded={ouvert} aria-label={`${ouvert ? 'Replier' : 'Déplier'} le lot ${lot.code}`} onClick={() => setOuvert((o) => !o)}>{ouvert ? '▾' : '▸'}</button>}{' '}
        <button type="button" className="mzbim__lien" onClick={onVoir} title="Voir ce lot sur la maquette">{lot.code} · {lot.libelle}</button>
      </td>
      <td className="n">{eur(lot.montantHT)}</td><td className="n">{pct(lot.part)}</td><td className="n">{pct(lot.partMesuree)}</td>
    </tr>
    {ouvert && lot.lignes.map((x) => <tr key={x.id} className="mzbim__lignes">
      <td title={x.regle}>{x.designation}{x.provenancePrix === 'utilisateur' ? ' · vos prix' : ''}{x.source !== 'mesure' ? ` · ${x.source === 'estime' ? 'estimé' : 'saisi'}` : ''}</td>
      <td className="n">{eur(x.montantHT)}</td>
      <td className="n" colSpan={2}>{nb(x.quantite)} {x.unite === 'm2' ? 'm²' : x.unite === 'm3' ? 'm³' : x.unite} × {nb(x.prixUnitaireHT)} €</td>
    </tr>)}
  </>;
}
