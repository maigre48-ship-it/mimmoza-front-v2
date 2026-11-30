// src/spaces/copilot/studio3d/bim/EditeurPrixBim.tsx — BIM-10 : ÉDITEUR DE MES PRIX de l'écran « BIM & coût des travaux »
// (ouvrage, unité, prix de la grille avec fourchette, mon prix, écart), import CSV, export du bordereau, remise à zéro.
// Envoyé au Studio par `bim-appliquer-prix` (les prix envoyés REMPLACENT les précédents) : rechiffrage au même niveau.
import { useMemo, useState, type ChangeEvent } from 'react';
import { lirePrixCsv } from '../../../../lib/bim/commandesBim';
import {
  bordereauCsv, CLE_GRILLE_PRIX_DERNIER, cleGrillePrix, ecrireMesPrix, lignesEditeur, lireGrillePubliee, lireMesPrix, mesPrixDepuisListe, prixPourStudio, saisirPrix, type MesPrix,
} from '../../../../lib/bim/prixUtilisateurBim';

const stockage = () => { try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; } };
const eur = (x: number | null) => (x === null ? '—' : `${x.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} €`);
const unite = (u: string) => (u === 'm2' ? 'm²' : u === 'm3' ? 'm³' : u);

export function EditeurPrixBim({ architectureId, lignesChiffrage, onEnvoyer }: {
  architectureId: string | null;
  lignesChiffrage: readonly { ouvrage: string; designation: string }[];
  /** CSV du paramètre `prix` de bim-appliquer-prix ; rend un refus motivé ou null. */
  onEnvoyer: (prix: string) => string | null;
}) {
  const grille = useMemo(() => {
    const s = stockage();
    return (architectureId ? lireGrillePubliee(s?.getItem(cleGrillePrix(architectureId)) ?? null) : null) ?? lireGrillePubliee(s?.getItem(CLE_GRILLE_PRIX_DERNIER) ?? null);
  }, [architectureId]);
  const [mes, setMes] = useState<MesPrix>(() => (architectureId ? lireMesPrix(stockage(), architectureId) : null) ?? mesPrixDepuisListe(grille?.utilisateur ?? []));
  const [note, setNote] = useState<string | null>(null);
  const [filtre, setFiltre] = useState('');
  const [tout, setTout] = useState(false);
  const garder = (m: MesPrix) => { setMes(m); if (architectureId) ecrireMesPrix(stockage(), architectureId, m); };
  const lignes = useMemo(() => lignesEditeur(grille?.grille ?? [], mes, lignesChiffrage), [grille, mes, lignesChiffrage]);
  const visibles = lignes.filter((l) => (tout || l.utiliseDansLeChiffrage || l.monPrix !== null) && (!filtre || `${l.ouvrage} ${l.designation ?? ''}`.toLowerCase().includes(filtre.toLowerCase())));
  const nbMes = Object.keys(mes).length;
  const saisir = (ouvrage: string, u: string, v: string) => { const r = saisirPrix(mes, ouvrage, u, v); if (r.ok) { garder(r.mes); setNote(null); } else setNote(r.erreur); };
  const importer = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]; e.target.value = '';
    if (!f) return;
    const r = lirePrixCsv(await f.text());
    if (!r.ok) { setNote(`Fichier de prix refusé : ${r.erreur}.`); return; }
    garder({ ...mes, ...mesPrixDepuisListe(r.valeur.lignes) }); setNote(`${r.valeur.lignes.length} prix importé(s) dans le tableau : vérifiez puis « Appliquer mes prix ».`);
  };
  const exporter = () => {
    const url = URL.createObjectURL(new Blob([`\uFEFF${bordereauCsv(mes)}`], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = 'mes-prix-bim.csv'; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };
  const envoyer = (m: MesPrix) => { const err = onEnvoyer(prixPourStudio(m)); setNote(err ? `Rien n’a été envoyé : ${err}.` : Object.keys(m).length ? `${Object.keys(m).length} prix envoyés au Studio : rechiffrage en cours.` : 'Retour à la grille Mimmoza envoyé au Studio : rechiffrage en cours.'); };
  return <div className="mzbim__prix">
    <p className="mzbim__section">Vos prix <span className="mzbim__sous">({nbMes} saisi(s) ; vide = prix de la grille Mimmoza)</span></p>
    {!grille && <p className="mzbim__note">La grille de référence s’affichera ici après le premier chiffrage du Studio ; vous pouvez déjà importer vos prix (CSV « ouvrage;unité;prix HT »).</p>}
    <div className="mzbim__actions">
      <input className="mzbim__filtre" placeholder="Filtrer un ouvrage" value={filtre} onChange={(e) => setFiltre(e.target.value)} aria-label="Filtrer les ouvrages" />
      <label className="mzbim__sous"><input type="checkbox" checked={tout} onChange={(e) => setTout(e.target.checked)} /> toute la grille</label>
    </div>
    {visibles.length > 0 && <div className="mzbim__defile"><table className="mzbim__table">
      <thead><tr><th>Ouvrage</th><th>Unité</th><th className="n">Grille (fourchette)</th><th className="n">Mon prix HT</th><th className="n">Écart</th></tr></thead>
      <tbody>{visibles.slice(0, 300).map((l) => <tr key={l.ouvrage} className={l.horsFourchette ? 'is-alerte' : ''}>
        <td title={l.ouvrage}>{l.designation ?? l.ouvrage}</td><td>{unite(l.unite)}</td>
        <td className="n">{eur(l.prixGrille)}{l.fourchette ? <span className="mzbim__sous"> ({l.fourchette[0]}–{l.fourchette[1]})</span> : null}</td>
        <td className="n"><input key={`${l.ouvrage}:${l.monPrix ?? ''}`} className="mzbim__cellule" inputMode="decimal" defaultValue={l.monPrix === null ? '' : String(l.monPrix).replace('.', ',')}
          aria-label={`Mon prix pour ${l.designation ?? l.ouvrage}`} placeholder={l.prixGrille === null ? '' : String(l.prixGrille).replace('.', ',')}
          onBlur={(e) => { if (e.target.value !== (l.monPrix === null ? '' : String(l.monPrix).replace('.', ','))) saisir(l.ouvrage, l.unite, e.target.value); }} /></td>
        <td className="n" title={l.horsFourchette ? 'Hors de la fourchette de la grille' : undefined}>{l.ecart === null ? '—' : `${l.ecart > 0 ? '+' : ''}${Math.round(l.ecart * 100)} %`}</td>
      </tr>)}</tbody>
    </table></div>}
    <div className="mzbim__actions">
      <button type="button" className="mzbim__btn is-primaire" disabled={!architectureId} onClick={() => envoyer(mes)}>Appliquer mes prix{nbMes ? ` (${nbMes})` : ''}</button>
      <label className="mzbim__btn">Importer (CSV)<input type="file" accept=".csv,text/csv,text/plain" hidden onChange={(e) => void importer(e)} /></label>
      <button type="button" className="mzbim__btn" disabled={nbMes === 0} onClick={exporter}>Exporter mon bordereau</button>
      <button type="button" className="mzbim__btn" disabled={nbMes === 0 || !architectureId} onClick={() => { garder({}); envoyer({}); }}>Remettre à zéro</button>
    </div>
    {note && <p className="mzbim__note" role="status">{note}</p>}
  </div>;
}
