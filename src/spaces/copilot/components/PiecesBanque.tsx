// src/spaces/copilot/components/PiecesBanque.tsx
// BANQUE-PIECES-1 — Formulaire « Compléter le dossier banque », ouvert depuis DocumentsProjet.tsx : l'utilisateur
// DÉCLARE les pièces que Mimmoza ne produit pas (maîtrise foncière, permis, affichage et délais de recours, pré-
// commercialisation, garantie financière d'achèvement, porteur et références, contact, date prévue de démarrage des
// travaux (D3 du 08/12/2026 ; l'aide d'un champ date, invisible en placeholder, est écrite sous le champ), apport,
// crédit sollicité). Aucune pièce n'est obligatoire. Une valeur invalide n'est pas enregistrée (l'erreur est dite) ; une
// incohérence est signalée, jamais corrigée. Validation, calculs et stockage : rendu/export/piecesDeclarees.ts (pur).
// Le parent monte le formulaire avec key = clé de la conversation : changer de conversation repart de ses pièces.
// BANQUE-LOTS-1 : pièce « Pré-commercialisation » — grille de prix par lot éditable (ajouter / supprimer une ligne,
// pré-remplir depuis le programme de la conversation : typologie et surface SEULEMENT, prix et statut vides) et état de
// commercialisation calculé par le code (taux et écarts avec le bilan : dans le dossier, annexe A).
import { useMemo, useState } from 'react';
import {
  appliquerSaisie, appliquerStructure, CHAMPS_PIECES, completude, delaisRecours, etatCommercialisation, incoherences, LIB_FINANCEMENT_ACQUEREUR, LIB_GARANTIES,
  LIB_STATUT_LOT, LIB_STATUT_OPERATION, lotsDepuisProgramme, MENTION_DATE_RECOURS, MENTION_ETAT_NOTARIE, PIECES, surfaceMoyenneProgramme,
  type ChampPiece, type ChampStructure, type DefinitionChamp, type GarantiesProposees, type PiecesDeclarees,
} from '../rendu/export/piecesDeclarees';
import { dateFr, eur, grouper, pct } from '../rendu/export/documentExport';

const brutDe = (p: PiecesDeclarees): Partial<Record<ChampPiece, string>> =>
  Object.fromEntries(CHAMPS_PIECES.map((c) => [c.cle, p[c.cle] === undefined ? '' : String(p[c.cle])])) as Partial<Record<ChampPiece, string>>;
type LigneBrute = Record<string, string>;
const ASSOCIE_VIDE: LigneBrute = { nom: '', partsPct: '' };
const OPERATION_VIDE: LigneBrute = { nom: '', commune: '', logements: '', caEur: '', anneeLivraison: '', statut: '' };
const lignesDe = (l: readonly object[] | undefined, vide: LigneBrute): LigneBrute[] =>
  l?.length ? l.map((x) => Object.fromEntries(Object.keys(vide).map((k) => [k, (x as Record<string, unknown>)[k] === undefined ? '' : String((x as Record<string, unknown>)[k])]))) : [{ ...vide }];
const COLONNES_OPERATION: readonly { cle: string; libelle: string }[] = [
  { cle: 'nom', libelle: 'Opération' }, { cle: 'commune', libelle: 'Commune' }, { cle: 'logements', libelle: 'Logements' },
  { cle: 'caEur', libelle: 'CA (€)' }, { cle: 'anneeLivraison', libelle: 'Livraison (année)' },
];
// BANQUE-LOTS-1 — colonnes de la grille de prix (saisie brute ; validation dans piecesDeclarees.ts).
const LOT_VIDE: LigneBrute = { numero: '', typologie: '', etage: '', surfaceM2: '', annexes: '', prixTtc: '', statut: '', dateReservation: '', financementAcquereur: '', dateDesistement: '' };
const COLONNES_LOT: readonly { cle: string; libelle: string; largeur: number; type?: 'date' | 'nombre' }[] = [
  { cle: 'numero', libelle: 'N° de lot', largeur: 70 }, { cle: 'typologie', libelle: 'Typologie', largeur: 120 }, { cle: 'etage', libelle: 'Étage', largeur: 60 },
  { cle: 'surfaceM2', libelle: 'Surface habitable (m²)', largeur: 90, type: 'nombre' }, { cle: 'annexes', libelle: 'Annexes / stationnement', largeur: 140 },
  { cle: 'prixTtc', libelle: 'Prix TTC (€)', largeur: 100, type: 'nombre' },
];
const lotsBruts = (l: PiecesDeclarees['lots']): LigneBrute[] =>
  (l ?? []).map((x) => Object.fromEntries(Object.keys(LOT_VIDE).map((k) => [k, (x as Record<string, unknown>)[k] === undefined ? '' : String((x as Record<string, unknown>)[k])])));
const cellule = { padding: '2px 4px', borderBottom: '1px solid #e8ebf1', textAlign: 'left' as const, fontWeight: 400, verticalAlign: 'top' as const };
const cadre = { border: '1px solid #e8ebf1', borderRadius: 8, padding: '6px 10px', display: 'grid', gap: 6, gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))' } as const;
const pleineLargeur = { gridColumn: '1 / -1' } as const;

export function PiecesBanque({ pieces, onChange, aujourdhui, programme = null }: {
  readonly pieces: PiecesDeclarees; readonly onChange: (p: PiecesDeclarees) => void; readonly aujourdhui: string;
  /** BANQUE-LOTS-1 (facultatif) : programme de la conversation (donneesProjet : bilan.programme ?? programme), pour pré-remplir la grille. */
  readonly programme?: unknown;
}) {
  const [brut, setBrut] = useState(() => brutDe(pieces));
  const [erreurs, setErreurs] = useState<Partial<Record<ChampPiece | ChampStructure, string>>>({});
  const [associes, setAssocies] = useState(() => lignesDe(pieces.sccvAssocies, ASSOCIE_VIDE));
  const [operations, setOperations] = useState(() => lignesDe(pieces.operations, OPERATION_VIDE));
  const [lots, setLots] = useState(() => lotsBruts(pieces.lots));
  const etatLots = useMemo(() => etatCommercialisation(pieces.lots), [pieces.lots]);
  const proposition = useMemo(() => lotsDepuisProgramme(programme), [programme]);
  const etat = useMemo(() => completude(pieces), [pieces]);
  const inc = useMemo(() => incoherences(pieces), [pieces]);
  const delais = useMemo(() => delaisRecours(pieces), [pieces]);
  const saisir = (cle: ChampPiece, v: string) => {
    setBrut((b) => ({ ...b, [cle]: v }));
    const r = appliquerSaisie(pieces, cle, v, aujourdhui);
    setErreurs((e) => ({ ...e, [cle]: r.erreur ?? undefined }));
    if (!r.erreur) onChange(r.pieces);
  };
  const structure = (cle: ChampStructure, valeur: unknown) => {
    const r = appliquerStructure(pieces, cle, valeur, aujourdhui);
    setErreurs((e) => ({ ...e, [cle]: r.erreurs.length ? r.erreurs.join(' ; ') : undefined }));
    onChange(r.pieces);
  };
  const changerAssocies = (l: LigneBrute[]) => { setAssocies(l); structure('sccvAssocies', l); };
  const changerOperations = (l: LigneBrute[]) => { setOperations(l); structure('operations', l); };
  const changerLots = (l: LigneBrute[]) => { setLots(l); structure('lots', l); };
  const grilleVide = lots.every((l) => Object.values(l).every((v) => !v.trim()));
  // Pré-remplissage : seulement sur une grille vide (jamais d'écrasement) ; typologie et surface, prix et statut vides.
  const preRemplir = () => { if (grilleVide && proposition.length) changerLots(lotsBruts(proposition)); };
  const garanties: GarantiesProposees = pieces.garanties ?? {};
  const champ = (c: DefinitionChamp) => {
    const id = `pieces-banque-${c.cle}`;
    const err = erreurs[c.cle];
    return (
      <label key={c.cle} htmlFor={id} style={{ display: 'grid', gap: 2 }}>
        <span style={{ color: '#0f172a' }}>{c.libelle}</span>
        {c.type === 'choix'
          ? <select id={id} value={brut[c.cle] ?? ''} onChange={(e) => saisir(c.cle, e.target.value)}>
              <option value="">Non renseigné</option>
              {c.choix!.map((o) => <option key={o.valeur} value={o.valeur}>{o.libelle}</option>)}
            </select>
          : <input id={id} type={c.type === 'date' ? 'date' : 'text'} inputMode={c.type === 'texte' || c.type === 'date' ? undefined : 'decimal'}
              value={brut[c.cle] ?? ''} placeholder={c.aide} aria-invalid={err ? true : undefined} onChange={(e) => saisir(c.cle, e.target.value)} />}
        {c.type === 'date' && c.aide && <span style={{ color: '#5b5f78', fontSize: '0.85em' }}>{c.aide}</span>}
        {err && <span style={{ color: '#b91c1c', fontSize: '0.85em' }}>{err}</span>}
      </label>
    );
  };
  const erreurStructure = (cle: ChampStructure) => erreurs[cle] && <span style={{ ...pleineLargeur, color: '#b91c1c', fontSize: '0.85em' }}>{erreurs[cle]}</span>;
  return (
    <form onSubmit={(e) => e.preventDefault()} aria-label="Compléter le dossier banque"
      style={{ flexBasis: '100%', display: 'grid', gap: 10, marginTop: 6, padding: 12, border: '1px solid #e8ebf1', borderRadius: 10, background: '#f7f6fc' }}>
      <p style={{ margin: 0, color: '#0f172a', fontWeight: 600 }} role="status">{etat.texte}</p>
      <p style={{ margin: 0, color: '#5b5f78' }}>
        Aucune pièce n’est obligatoire pour générer le dossier. Ce que vous saisissez figure au dossier comme « déclaré par l’utilisateur », avec le justificatif à joindre ; rien n’est vérifié. Ces informations restent dans ce navigateur.
      </p>
      {inc.length > 0 && (
        <div role="alert" style={{ padding: 8, borderRadius: 8, background: '#fff7ed', border: '1px solid #fed7aa', color: '#7c2d12' }}>
          <strong>Incohérences signalées (non corrigées) :</strong>
          <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>{inc.map((t) => <li key={t}>{t}</li>)}</ul>
        </div>
      )}
      {PIECES.map((piece) => (
        <fieldset key={piece.cle} style={cadre}>
          <legend style={{ fontWeight: 600, color: '#0f172a' }}>{piece.libelle}</legend>
          {CHAMPS_PIECES.filter((c) => c.piece === piece.cle).map(champ)}
          {piece.cle === 'recours' && (
            <p style={{ ...pleineLargeur, margin: 0, color: '#5b5f78', fontSize: '0.9em' }} role="note">
              {delais.dateIndicative
                ? `${dateFr(delais.dateIndicative)} : ${MENTION_DATE_RECOURS} (calcul indicatif : affichage + 2 mois, art. R. 600-2 ; délivrance + 3 mois, art. L. 424-5 du code de l’urbanisme).`
                : `Date indicative de fin des délais de recours et de retrait : non calculée (${delais.manques.join(' ; ')}).`}
            </p>
          )}
          {piece.cle === 'precommercialisation' && (
            <div style={{ ...pleineLargeur, display: 'grid', gap: 4 }} role="group" aria-label="Grille de prix par lot">
              <span style={{ color: '#0f172a' }}>Grille de prix par lot (déclarée) — si elle est renseignée, le montant réservé et le taux sont calculés sur la grille ; les champs ci-dessus ne servent plus que de repli.</span>
              {lots.length > 0 && (
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ borderCollapse: 'collapse', fontSize: '0.9em' }}>
                    <thead><tr>
                      {[...COLONNES_LOT.map((c) => c.libelle), 'Statut', 'Date de réservation', 'Financement de l’acquéreur', 'Date de désistement', ''].map((t, k) => <th key={k} scope="col" style={cellule}>{t}</th>)}
                    </tr></thead>
                    <tbody>
                      {lots.map((l, i) => {
                        const maj = (cle: string, v: string) => changerLots(lots.map((x, j) => (j === i ? { ...x, [cle]: v } : x)));
                        const moyenne = surfaceMoyenneProgramme(programme, l.typologie);
                        return (
                          <tr key={i}>
                            {COLONNES_LOT.map((c) => (
                              <td key={c.cle} style={cellule}>
                                <input type="text" inputMode={c.type === 'nombre' ? 'decimal' : undefined} aria-label={`${c.libelle} — lot ${i + 1}`} value={l[c.cle]} style={{ width: c.largeur }}
                                  placeholder={c.cle === 'surfaceM2' && moyenne ? `moy. ${grouper(moyenne, 1)}` : undefined} onChange={(e) => maj(c.cle, e.target.value)} />
                              </td>
                            ))}
                            <td style={cellule}>
                              <select aria-label={`Statut — lot ${i + 1}`} value={l.statut} onChange={(e) => maj('statut', e.target.value)}>
                                <option value="">Non renseigné</option>
                                {Object.entries(LIB_STATUT_LOT).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
                              </select>
                            </td>
                            <td style={cellule}><input type="date" aria-label={`Date de réservation — lot ${i + 1}`} value={l.dateReservation} onChange={(e) => maj('dateReservation', e.target.value)} /></td>
                            <td style={cellule}>
                              <select aria-label={`Financement de l’acquéreur — lot ${i + 1}`} value={l.financementAcquereur} onChange={(e) => maj('financementAcquereur', e.target.value)}>
                                <option value="">Non renseigné</option>
                                {Object.entries(LIB_FINANCEMENT_ACQUEREUR).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
                              </select>
                            </td>
                            <td style={cellule}><input type="date" aria-label={`Date de désistement — lot ${i + 1}`} value={l.dateDesistement} onChange={(e) => maj('dateDesistement', e.target.value)} /></td>
                            <td style={cellule}><button type="button" aria-label={`Supprimer le lot ${i + 1}`} onClick={() => changerLots(lots.filter((_, j) => j !== i))}>Supprimer</button></td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
              <span style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                <button type="button" onClick={() => setLots([...lots, { ...LOT_VIDE }])}>Ajouter un lot</button>
                <button type="button" disabled={!grilleVide || !proposition.length} onClick={preRemplir}
                  title={!proposition.length ? 'Aucun programme dans la conversation' : !grilleVide ? 'La grille contient déjà des lignes' : undefined}>
                  Pré-remplir depuis le programme{proposition.length ? ` (${proposition.length} lot${proposition.length > 1 ? 's' : ''})` : ''}
                </button>
                <span style={{ color: '#5b5f78', fontSize: '0.85em' }}>
                  {!proposition.length ? 'Aucun programme dans la conversation : grille à saisir.' : 'Pré-remplissage : typologie et surface seulement ; prix et statut restent à saisir.'}
                </span>
              </span>
              {erreurStructure('lots')}
              {etatLots.nbLots > 0 && (
                <p style={{ margin: 0, color: '#5b5f78', fontSize: '0.9em' }} role="note">
                  {`Calcul Mimmoza : ${grouper(etatLots.nbLots)} lot(s) — ${grouper(etatLots.nbReserves)} réservé(s), ${grouper(etatLots.nbActes)} acté(s), ${grouper(etatLots.nbOptionnes)} optionné(s), ${grouper(etatLots.nbLibres)} libre(s)`}
                  {` ; part réservée ou actée : ${pct(etatLots.partLotsReservesActesPct)} ; montant réservé : ${eur(etatLots.montantReserveTtc)}`}
                  {etatLots.lotsReservesSansPrix ? ` (${etatLots.lotsReservesSansPrix} lot(s) réservé(s) sans prix, non compté(s))` : ''}
                  {`. Le taux sur le chiffre d’affaires du bilan figure au dossier ; ${MENTION_ETAT_NOTARIE}.`}
                </p>
              )}
            </div>
          )}
          {piece.cle === 'promoteur' && (
            <>
              <div style={{ ...pleineLargeur, display: 'grid', gap: 4 }} role="group" aria-label="Associés de la SCCV et parts">
                <span style={{ color: '#0f172a' }}>Associés de la SCCV et parts (%)</span>
                {associes.map((a, i) => (
                  <span key={i} style={{ display: 'flex', gap: 6 }}>
                    <input type="text" aria-label={`Associé ${i + 1}`} placeholder="Nom de l’associé" value={a.nom} onChange={(e) => changerAssocies(associes.map((x, j) => (j === i ? { ...x, nom: e.target.value } : x)))} />
                    <input type="text" inputMode="decimal" aria-label={`Parts de l’associé ${i + 1} (%)`} placeholder="Parts (%)" value={a.partsPct} style={{ width: 90 }} onChange={(e) => changerAssocies(associes.map((x, j) => (j === i ? { ...x, partsPct: e.target.value } : x)))} />
                  </span>
                ))}
                <button type="button" style={{ justifySelf: 'start' }} onClick={() => setAssocies([...associes, { ...ASSOCIE_VIDE }])}>Ajouter un associé</button>
                {erreurStructure('sccvAssocies')}
              </div>
              <div style={{ ...pleineLargeur, display: 'grid', gap: 4 }} role="group" aria-label="État des opérations">
                <span style={{ color: '#0f172a' }}>État des opérations (réalisées, en cours, projetées)</span>
                {operations.map((o, i) => (
                  <span key={i} style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {COLONNES_OPERATION.map((col) => (
                      <input key={col.cle} type="text" inputMode={col.cle === 'nom' || col.cle === 'commune' ? undefined : 'decimal'} aria-label={`${col.libelle} — ligne ${i + 1}`} placeholder={col.libelle}
                        value={o[col.cle]} style={{ width: col.cle === 'nom' || col.cle === 'commune' ? 160 : 110 }}
                        onChange={(e) => changerOperations(operations.map((x, j) => (j === i ? { ...x, [col.cle]: e.target.value } : x)))} />
                    ))}
                    <select aria-label={`Statut — ligne ${i + 1}`} value={o.statut} onChange={(e) => changerOperations(operations.map((x, j) => (j === i ? { ...x, statut: e.target.value } : x)))}>
                      <option value="">Statut</option>
                      {Object.entries(LIB_STATUT_OPERATION).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                    </select>
                  </span>
                ))}
                <button type="button" style={{ justifySelf: 'start' }} onClick={() => setOperations([...operations, { ...OPERATION_VIDE }])}>Ajouter une opération</button>
                {erreurStructure('operations')}
              </div>
              <div style={{ ...pleineLargeur, display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }} role="group" aria-label="Garanties proposées (déclaratives)">
                <span style={{ color: '#0f172a' }}>Garanties proposées (déclaratives) :</span>
                {(Object.keys(LIB_GARANTIES) as (keyof typeof LIB_GARANTIES)[]).map((k) => (
                  <label key={k} style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>
                    <input type="checkbox" checked={!!garanties[k]} onChange={(e) => structure('garanties', { ...garanties, [k]: e.target.checked })} /> {LIB_GARANTIES[k]}
                  </label>
                ))}
                <input type="text" aria-label="Autre garantie proposée" placeholder="Autre garantie" defaultValue={garanties.autre ?? ''} onChange={(e) => structure('garanties', { ...garanties, autre: e.target.value })} />
              </div>
            </>
          )}
        </fieldset>
      ))}
      {etat.details.length > 0 && (
        <p style={{ margin: 0, color: '#5b5f78', fontSize: '0.9em' }}>Détails encore non renseignés : {etat.details.join(' ; ')}.</p>
      )}
    </form>
  );
}
