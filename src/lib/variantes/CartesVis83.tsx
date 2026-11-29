/**
 * VIS-83 — CARTES DU CHAT « Variantes de façade » et « Finitions du lot » (sous la carte de suivi de la commande Studio).
 * Lisibles dans `.jarvis-dossier` (où `* { color: inherit !important }`) : chaque texte porte sa couleur sur un élément
 * qui la DÉFINIT lui-même (fond clair + encre sombre). Un bouton par action ; bouton actif #dbeafe / #1e3a8a.
 * `envoyer` est branché par CopilotMessage sur `envoyerCommandeStudio` (clé d'unicité = `cle` du bouton).
 * VIS-89 — un bouton à DEVIS (« Voir ce lot avec ses finitions ») ne part pas au premier clic : la carte montre le devis
 * et demande l'accord (« Oui, lancer » envoie la commande confirmée, une seule fois ; « Annuler » ne fait rien).
 */
import { useState, type JSX } from 'react';
import { boutonsConfigurateur, boutonsVariantes, type CarteConfigurateur, type CarteVariantes, type CommandeBouton } from './cartesVis83.ts';
import { libelleStyleVariante } from './varianteFacade.ts';

const ENCRE = '#0f172a';
const DOUX = '#334155';
const CADRE = { border: '1px solid #cbd5e1', borderRadius: 10, background: '#ffffff', color: ENCRE, padding: '10px 12px', margin: '8px 0', maxWidth: 560 } as const;

function Bouton({ b, actif, onClick }: { b: CommandeBouton; actif: boolean; onClick: () => void }): JSX.Element {
  return (
    <button type="button" onClick={onClick} aria-pressed={actif}
      style={{ background: actif ? '#dbeafe' : '#ffffff', color: actif ? '#1e3a8a' : ENCRE, border: `1px solid ${actif ? '#93c5fd' : '#cbd5e1'}`, borderRadius: 6, padding: '5px 10px', fontSize: 12.5, cursor: 'pointer', fontWeight: actif ? 600 : 400 }}>
      {b.libelle}
    </button>
  );
}

export function CarteVariantesFacade({ carte, appelId, envoyer }: { carte: CarteVariantes; appelId: string; envoyer?: (b: CommandeBouton) => void }): JSX.Element {
  const [actif, setActif] = useState<string | null>(null);
  const boutons = boutonsVariantes(carte, appelId);
  return (
    <div data-carte="variantes-facade" style={CADRE}>
      <strong style={{ color: ENCRE, fontSize: 14 }}>Variantes de façade</strong>
      <p style={{ color: DOUX, fontSize: 12.5, margin: '4px 0 6px' }}>
        {carte.styles.length ? carte.styles.map((s, i) => `${'ABCD'[i]} · ${libelleStyleVariante(s)}`).join('  ·  ') : 'Variantes ouvertes dans le Studio'} — 3D temps réel, caméra synchronisée.
      </p>
      {envoyer && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {boutons.map((b) => <Bouton key={b.cle} b={b} actif={actif === b.cle} onClick={() => { setActif(b.cle); envoyer(b); }} />)}
        </div>
      )}
      <p style={{ color: DOUX, fontSize: 11.5, margin: '6px 0 0' }}>La variante retenue part dans la fiche du prochain rendu Unreal (style de façade et matières).</p>
    </div>
  );
}

const LIBELLES_CHOIX: Readonly<Record<string, string>> = { sol: 'Sol', faience: 'Faïence', cuisine: 'Cuisine', peinture: 'Peinture' };

export function CarteFinitionsLot({ carte, appelId, envoyer }: { carte: CarteConfigurateur; appelId: string; envoyer?: (b: CommandeBouton) => void }): JSX.Element {
  const [actif, setActif] = useState<string | null>(null);
  const [accord, setAccord] = useState<CommandeBouton | null>(null);
  const [lances, setLances] = useState<readonly string[]>([]);
  const cliquer = (b: CommandeBouton): void => {
    setActif(b.cle);
    if (b.devis) { setAccord(accord?.cle === b.cle ? null : b); return; }
    envoyer?.(b);
  };
  const lignes = Object.entries(carte.choix);
  return (
    <div data-carte="configurateur-lot" style={CADRE}>
      <strong style={{ color: ENCRE, fontSize: 14 }}>Finitions du lot {carte.lot}</strong>
      {lignes.length > 0 ? (
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5, color: ENCRE, margin: '4px 0' }}><tbody>
          {lignes.map(([k, v]) => <tr key={k} style={{ borderTop: '1px solid #eef2f7' }}><td style={{ padding: '3px 6px 3px 0', color: DOUX }}>{LIBELLES_CHOIX[k] ?? k}</td><td style={{ padding: '3px 0', color: ENCRE }}>{v}</td></tr>)}
        </tbody></table>
      ) : <p style={{ color: DOUX, fontSize: 12.5, margin: '4px 0' }}>Le configurateur du lot s’ouvre dans la grille de vente du Studio.</p>}
      <p style={{ color: DOUX, fontSize: 12, margin: '2px 0 6px' }}>Plus-values et prix avec finitions : dans le compte rendu du Studio, ci-dessous.</p>
      {envoyer && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {boutonsConfigurateur(carte, appelId).map((b) => <Bouton key={b.cle} b={b} actif={actif === b.cle} onClick={() => cliquer(b)} />)}
        </div>
      )}
      {envoyer && accord && (
        <div data-accord="voir-lot" role="dialog" aria-label="Accord avant les images" style={{ marginTop: 8, padding: '8px 10px', borderRadius: 8, background: '#eff6ff', color: '#1e3a8a', border: '1px solid #93c5fd' }}>
          <p style={{ color: '#1e3a8a', fontSize: 12.5, margin: '0 0 6px' }}>
            Poser les finitions du lot {carte.lot} dans son logement (aménagé d’abord si besoin), puis demander les images intérieures. {accord.devis}
          </p>
          {lances.includes(accord.cle)
            ? <p style={{ color: '#14532d', fontSize: 12.5, margin: 0 }}>Demande envoyée au Studio : le compte rendu s’affiche sous ce message.</p>
            : (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <Bouton b={{ ...accord, libelle: 'Oui, lancer' }} actif={false} onClick={() => { setLances([...lances, accord.cle]); envoyer({ ...accord, confirme: true }); }} />
                <Bouton b={{ ...accord, libelle: 'Annuler' }} actif={false} onClick={() => { setAccord(null); setActif(null); }} />
              </div>
            )}
        </div>
      )}
    </div>
  );
}
