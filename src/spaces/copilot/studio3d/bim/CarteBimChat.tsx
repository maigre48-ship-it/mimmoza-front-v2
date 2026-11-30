// src/spaces/copilot/studio3d/bim/CarteBimChat.tsx — BIM-04 (29/11/2026)
// =============================================================================
// Carte du chat de l'outil `bim_cout_travaux`, rendue APRÈS le texte de Mimmo :
//   · la commande du Studio (envoi UNIQUE, compte rendu, fichiers IFC / Excel) — CarteCommandeStudio ;
//   · le résultat du chiffrage (total HT, €/m² SDP, répartition par lot, niveau et précision, mention « estimation »),
//     mis à jour SEUL dès que le Studio émet le chiffrage (canal du métré) — mêmes montants que le bilan et l'Espace 3D ;
//   · les gestes suivants : « Voir le détail », « Voir les lots sur la maquette », « Télécharger la DPGF », « Ouvrir la
//     maquette BIM » ; pour « montre-moi le gros œuvre sur la maquette », l'Espace 3D s'ouvre une fois avec ce lot.
// =============================================================================
import { useEffect, useMemo, useState } from 'react';
import { CarteCommandeStudio } from '../CarteCommandeStudio';
import { LOTS } from '../../../../lib/bim/contratChiffrage';
import { MENTION_ESTIMATION } from '../../../../lib/bim/chiffrageVersBilan';
import { ACTIONS_CHIFFRAGE, COULEUR_ETAPE_BIM, demanderOuvertureBim, etatChiffrage, FENETRE_OUVERTURE_MS, gestesSuivants, lireCarteBim, montantLots, repartition } from './bimChat';
import type { ActionBim, OptionsBim16 } from '../../../../lib/bim/commandesBim';
import { useBimConversation } from './useBimConversation';
import { SuiviBim } from './SuiviBim';
import { ListeLivrablesBim } from './ListeLivrablesBim';
import './Bim.css';

/** BIM-16 — gestes dont le résultat est le compte rendu du Studio (pas de chiffrage à afficher). */
const AUTRES_GESTES: ReadonlySet<ActionBim> = new Set(['controle-pmr', 'plans', 'structure', 'contexte-reel']);
const eur = (x: number) => `${Math.round(x).toLocaleString('fr-FR')} €`;
const libelleLot = (code: string) => LOTS.find((l) => l.code === code)?.libelle ?? code;

export function CarteBimChat({ tc, messageId, conversationId }: { tc: { id: string; name: string; status?: string; output?: unknown }; messageId: string; conversationId?: string | null }) {
  const carte = useMemo(() => lireCarteBim(tc), [tc]);
  const conv = conversationId ?? null;
  const bim = useBimConversation(conv);
  const [envois, setEnvois] = useState<string[]>([]);
  const [note, setNote] = useState<string | null>(null);
  // « montre-moi le gros œuvre sur la maquette » : l'Espace 3D s'ouvre UNE fois, sur l'appel récent.
  useEffect(() => {
    if (!carte || carte.action !== 'voir-maquette' || Date.now() - carte.emisLe > FENETRE_OUVERTURE_MS) return;
    const cle = `mimmoza.bim.ouvert.${carte.appelId}`;
    try { if (sessionStorage.getItem(cle)) return; sessionStorage.setItem(cle, '1'); } catch { /* */ }
    demanderOuvertureBim(conv, 'maquette', carte.lots, carte.isoler === true);
  }, [carte, conv]);
  if (!carte) return null;
  const cout = bim.cout;
  const etat = etatChiffrage(cout, carte);
  const montrerChiffrage = ACTIONS_CHIFFRAGE.has(carte.action) || (carte.action === 'voir-maquette' && !!cout) || carte.action === 'telecharger-dpgf';
  const pret = !!conv && !messageId.startsWith('local-');
  const suite = gestesSuivants(carte.action).filter((g) => !(montrerChiffrage && 'action' in g && g.action === 'telecharger-dpgf'));
  const geste = (action: ActionBim, options?: OptionsBim16) => {
    const r = bim.envoyer(action, {}, null, options ?? {});
    if (r.ok) { setEnvois((e) => [...e, r.appelId]); setNote(null); } else setNote(`Rien n’a été envoyé : ${r.erreur}.`);
  };
  return (
    <>
      {carte.commande && <CarteCommandeStudio key={tc.id} carte={{ appelId: carte.appelId, libelle: carte.libelle, commande: carte.commande, phrase: null, emisLe: carte.emisLe }} messageId={messageId} />}
      {(montrerChiffrage || carte.action === 'maquette-ifc' || AUTRES_GESTES.has(carte.action)) && <section className="mzbim" style={{ ['--etape' as string]: COULEUR_ETAPE_BIM }} aria-label="Coût des travaux du modèle">
        {montrerChiffrage && (cout ? <>
          <div className="mzbim__tete">
            <p className="mzbim__titre">Coût des travaux du modèle{etat === 'ancien' ? ' — dernier chiffrage connu' : ''}</p>
            <span className="mzbim__sous">{cout.libelleNiveau} · précision {cout.precisionTexte}</span>
          </div>
          <div><span className="mzbim__total">{eur(cout.totalHT)} HT</span>
            <span className="mzbim__sous"> {cout.parM2SDP ? ` · ${Math.round(cout.parM2SDP).toLocaleString('fr-FR')} €/m² SDP` : ''} · aléas {eur(cout.aleas.montantHT)} · {eur(cout.totalTTC)} TTC · {Math.round(cout.partMesuree * 100)} % mesuré</span></div>
          {carte.action === 'voir-maquette' && carte.lots.length > 0 && <p className="mzbim__sous">Lots montrés : {carte.lots.map((l) => `${l} ${libelleLot(l)}`).join(', ')} — {eur(montantLots(cout, carte.lots))} HT</p>}
          <ul className="mzbim__barres" aria-label="Répartition par lot">
            {repartition(cout).map((l) => <li key={l.libelle} className="mzbim__barre"><span>{l.code ? `${l.code} · ` : ''}{l.libelle}</span><span>{eur(l.montantHT)} · {Math.round(l.part * 100)} %</span><span className="mzbim__jauge"><i style={{ width: `${Math.max(2, Math.round(l.part * 100))}%` }} /></span></li>)}
          </ul>
          <p className="mzbim__mention">{MENTION_ESTIMATION}. Le bilan promoteur se met à jour seul{bim.choix === 'ratio' ? ' (vous avez choisi le ratio : le bilan ne l’utilise pas)' : ''}.</p>
          {etat === 'ancien' && <p className="mzbim__note">Le nouveau chiffrage s’affichera ici dès que le Studio l’aura calculé.</p>}
        </> : <p className="mzbim__note" role="status">Chiffrage en cours dans le Studio : le résultat s’affichera ici, et dans le bilan, dès qu’il sera calculé.</p>)}
        {carte.action === 'maquette-ifc' && <p className="mzbim__note">La maquette IFC est jointe au compte rendu du Studio ci-dessus ; elle s’ouvre aussi dans l’Espace 3D.</p>}
        {/* BIM-16 : résultat dans le compte rendu du Studio ci-dessus, puis le geste suivant. */}
        {carte.action === 'controle-pmr' && <p className="mzbim__note">Le compte rendu du Studio ci-dessus donne le quota de logements accessibles et les écarts. Contrôle indicatif : à vérifier par un architecte ou un contrôleur technique.</p>}
        {carte.action === 'plans' && <p className="mzbim__note">Les fichiers du dossier de plans (PDF, DXF, PNG, IFC) sont joints au compte rendu du Studio ci-dessus et conservés ci-dessous. Document à vérifier par un architecte.</p>}
        {carte.action === 'structure' && <p className="mzbim__note">Le compte rendu du Studio ci-dessus dit si le système porteur est appliqué. Prédimensionnement à valider par un BET structure.</p>}
        {carte.action === 'contexte-reel' && <p className="mzbim__note">La vue 3D du Studio affiche ou masque les voisins IGN et le relief avec la photo aérienne (compte rendu ci-dessus).</p>}
        {suite.length > 0 && <div className="mzbim__actions" aria-label="Et ensuite">
          {suite.map((g) => <button key={g.libelle} type="button" className="mzbim__btn is-primaire" disabled={'action' in g && !pret}
            onClick={() => ('ouvrir' in g ? demanderOuvertureBim(conv, g.ouvrir) : geste(g.action, g.options))}>{g.libelle}</button>)}
        </div>}
        {(montrerChiffrage || carte.action === 'maquette-ifc') && <div className="mzbim__actions">
          <button type="button" className="mzbim__btn is-primaire" onClick={() => demanderOuvertureBim(conv, 'detail')}>Voir le détail</button>
          {cout && <button type="button" className="mzbim__btn" onClick={() => demanderOuvertureBim(conv, 'maquette', carte.action === 'voir-maquette' && carte.lots.length ? carte.lots : cout.lotsCouverts)}>Voir les lots sur la maquette</button>}
          {cout && <button type="button" className="mzbim__btn" disabled={!pret} onClick={() => geste('telecharger-dpgf')}>Télécharger la DPGF</button>}
          <button type="button" className="mzbim__btn" onClick={() => demanderOuvertureBim(conv, 'maquette', [])}>Ouvrir la maquette BIM</button>
        </div>}
        {note && <p className="mzbim__alerte">{note}</p>}
        <SuiviBim appelIds={envois} />
        {/* BIM-10 : IFC, DPGF et plans conservés, re-téléchargeables même dans une conversation rouverte. */}
        <ListeLivrablesBim conversationId={conv} empreinte={bim.enveloppe?.chiffrage.empreinte ?? null} max={6} />
      </section>}
    </>
  );
}
