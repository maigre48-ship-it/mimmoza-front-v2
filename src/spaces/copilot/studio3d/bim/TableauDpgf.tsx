// src/spaces/copilot/studio3d/bim/TableauDpgf.tsx — C2-BIM-CHIFFRAGE-2 (03/12/2026)
// =============================================================================
// TABLEAU DPGF de l'écran « BIM & coût des travaux » : lots repliables ; par ligne n°, désignation, quantité et son
// origine, prix unitaire HT et sa source, montant HT. Les lignes « à renseigner » restent visibles et vides (jamais 0) ;
// on y saisit le prix (et la quantité / l'unité si le modèle ne les donne pas) : la saisie est datée, de provenance
// « utilisateur », et un refus est expliqué sur la ligne. Totaux (dits « partiels » s'il reste des lignes), bouton de
// téléchargement CSV. Aucun calcul ici : la DPGF vient de construireDpgf, les textes de dpgfPresentation.
// =============================================================================
import { useState } from 'react';
import type { Dpgf } from '../../../../lib/bim/dpgf';
import { UNITES_DPGF } from '../../../../lib/bim/dpgf';
import type { ChampSaisieDpgf, SaisiesDpgf } from '../../../../lib/bim/saisiesDpgf';
import { uniteTexte, vueLotDpgf, vueTotauxDpgf, type VueLigneDpgf, type VueLotDpgf } from './dpgfPresentation';

export interface TableauDpgfProps {
  readonly dpgf: Dpgf;
  readonly saisies: SaisiesDpgf;
  /** Saisies gardées d'une version précédente du modèle (non appliquées). */
  readonly orphelines?: number;
  /** Rend un refus expliqué (texte français) ou null si la saisie est prise. */
  readonly onSaisir: (ligneId: string, champ: ChampSaisieDpgf, texte: string) => string | null;
  readonly onTelecharger: () => void;
  /** Lots dépliés à l'ouverture (par défaut : ceux qui ont des lignes à renseigner). */
  readonly lotsOuverts?: readonly string[];
  readonly onVoirLot?: (code: VueLotDpgf['code']) => void;
  /** C2-BIM-CHIFFRAGE-3 : note sur les quantités venues du métré de la maquette (noteQuantitatif) ; absente → rien. */
  readonly noteQuantitatif?: string | null;
}

export function TableauDpgf({ dpgf, saisies, orphelines = 0, onSaisir, onTelecharger, lotsOuverts, onVoirLot, noteQuantitatif = null }: TableauDpgfProps) {
  const [refus, setRefus] = useState<Record<string, string>>({});
  const totaux = vueTotauxDpgf(dpgf);
  const lots = dpgf.lots.map((l) => vueLotDpgf(l, saisies));
  // Lots dépliés : fixés à l'ouverture (ceux qui ont des lignes à renseigner), puis au gré de l'utilisateur — un lot ne
  // se replie pas tout seul quand sa dernière ligne vient d'être complétée.
  const [ouverts, setOuverts] = useState<ReadonlySet<string>>(() => new Set(lotsOuverts ?? lots.filter((l) => l.lignesARenseigner > 0).map((l) => l.code)));
  const saisir = (id: string, champ: ChampSaisieDpgf, texte: string) => {
    const err = onSaisir(id, champ, texte);
    setRefus((r) => { const n = { ...r }; if (err) n[`${id}|${champ}`] = err; else delete n[`${id}|${champ}`]; return n; });
  };
  return <div className="mzbim__dpgf" aria-label="DPGF détaillée">
    <p className="mzbim__section">DPGF détaillée <span className="mzbim__sous">({dpgf.lignesChiffrees} ligne(s) chiffrée(s){dpgf.lignesARenseigner ? `, ${dpgf.lignesARenseigner} à renseigner` : ''} · valeur {dpgf.dateValeur})</span></p>
    {totaux.alertePartiel && <p className="mzbim__alerte" role="status">{totaux.alertePartiel}</p>}
    {noteQuantitatif && <p className="mzbim__note">{noteQuantitatif}</p>}
    {orphelines > 0 && <p className="mzbim__note">{orphelines} prix saisi(s) pour une version précédente du modèle ne sont plus appliqués (ces lignes n’existent plus).</p>}
    {lots.map((lot) => <details key={lot.code} className="mzbim__dpgf-lot" open={ouverts.has(lot.code)}
      onToggle={(e) => { const o = (e.currentTarget as HTMLDetailsElement).open; setOuverts((p) => (o === p.has(lot.code) ? p : new Set(o ? [...p, lot.code] : [...p].filter((c) => c !== lot.code)))); }}>
      <summary>
        <span className="mzbim__dpgf-titre">{lot.titre}</span>
        <span className="mzbim__sous"> · {lot.resume}</span>
        <span className="mzbim__dpgf-st">{lot.sousTotal}</span>
        {onVoirLot && <button type="button" className="mzbim__lien" onClick={(e) => { e.preventDefault(); onVoirLot(lot.code); }} title="Voir ce lot sur la maquette"> voir sur la maquette</button>}
      </summary>
      <div className="mzbim__defile"><table className="mzbim__table">
        <thead><tr><th>N°</th><th>Désignation</th><th className="n">Quantité</th><th className="n">Prix unitaire HT</th><th className="n">Montant HT</th></tr></thead>
        <tbody>{lot.lignes.map((l) => <LigneDpgfVue key={l.id} l={l} refus={refus} saisir={saisir} />)}</tbody>
      </table></div>
    </details>)}
    <table className="mzbim__table mzbim__dpgf-totaux"><tbody>
      {totaux.lignes.map((t) => <tr key={t.libelle}>{t.fort ? <><th>{t.libelle}</th><th className="n">{t.montant}</th></> : <><td>{t.libelle}</td><td className="n">{t.montant}</td></>}</tr>)}
    </tbody></table>
    <p className="mzbim__mention">{dpgf.mention}.</p>
    <div className="mzbim__actions">
      <button type="button" className="mzbim__btn" onClick={onTelecharger}>Télécharger la DPGF (CSV)</button>
    </div>
  </div>;
}

function LigneDpgfVue({ l, refus, saisir }: { l: VueLigneDpgf; refus: Readonly<Record<string, string>>; saisir: (id: string, champ: ChampSaisieDpgf, texte: string) => void }) {
  const erreurs = (['prix', 'quantite', 'unite'] as const).map((c) => refus[`${l.id}|${c}`]).filter((x): x is string => !!x);
  const champ = (c: 'prix' | 'quantite', valeur: string, libelle: string) => <input key={`${l.id}:${c}:${valeur}`} className="mzbim__cellule" inputMode="decimal"
    defaultValue={valeur} placeholder={c === 'prix' ? 'prix € HT' : 'quantité'} aria-label={`${libelle} pour ${l.designation}`}
    onBlur={(e) => { if (e.target.value.trim() !== valeur) saisir(l.id, c, e.target.value); }}
    onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />;
  return <>
    <tr className={l.aRenseigner ? 'mzbim__dpgf-a-renseigner' : l.saisie ? 'mzbim__dpgf-saisie' : undefined}>
      <td>{l.numero}</td>
      <td>{l.designation}<br /><span className="mzbim__sous">{l.statut}{l.motif ? ` — ${l.motif}` : ''}</span></td>
      <td className="n">
        {l.champs.quantite ? <>{champ('quantite', l.valeurQuantite, 'Quantité')}{!l.champs.unite && l.unite ? ` ${uniteTexte(l.unite)}` : ''}</> : l.quantite}
        {l.champs.unite && <select className="mzbim__unite" aria-label={`Unité pour ${l.designation}`} value={l.unite ?? ''}
          onChange={(e) => saisir(l.id, 'unite', e.target.value)}>
          <option value="">unité…</option>{UNITES_DPGF.map((u) => <option key={u} value={u}>{uniteTexte(u)}</option>)}
        </select>}
        <br /><span className="mzbim__sous">{l.origineQuantite}{l.regleQuantite ? ` — règle : ${l.regleQuantite}` : ''}</span>
      </td>
      <td className="n" title={l.sourcePrix}>
        {l.champs.prix ? champ('prix', l.valeurPrix, 'Prix unitaire HT') : l.prixUnitaire}
        <br /><span className="mzbim__sous">{l.provenancePrix}</span>
      </td>
      <td className="n">{l.aRenseigner ? <em>{l.montant}</em> : l.montant}</td>
    </tr>
    <tr className="mzbim__lignes"><td /><td colSpan={4} className="mzbim__sous">Source du prix : {l.sourcePrix}</td></tr>
    {erreurs.length > 0 && <tr><td /><td colSpan={4} className="mzbim__alerte" role="alert">Saisie refusée : {erreurs.join(' ; ')}.</td></tr>}
  </>;
}
