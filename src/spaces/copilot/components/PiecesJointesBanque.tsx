// src/spaces/copilot/components/PiecesJointesBanque.tsx
// BANQUE-PJ-1 — « Pièces jointes du dossier banque » : liste des pièces attendues par le banquier, état (jointe / non
// jointe), ajout d'un PDF ou d'une image (JPEG, PNG), remplacement, retrait ; nom, date, taille et empreinte SHA-256
// (début affiché, complète au survol). Bouton « Dossier complet (.zip) » : dossier PDF + table des annexes + pièces.
// Stockage dans le NAVIGATEUR seul (IndexedDB, par conversation ; décision d'Albé du 08/12/2026). Indisponible : dit à
// l'écran, repli pour la session. Toute la logique est dans rendu/export/piecesJointes.ts (pur) ; ce composant affiche.
// Raccord prévu dans DocumentsProjet.tsx (fichier de BANQUE-TABLEUR-1) : voir le journal BANQUE-PJ-1, « À raccorder ».
import { useEffect, useMemo, useState, type ChangeEvent } from 'react';
import type { ComplementsBrochure } from '../rendu/export/brochure';
import type { MessageProjet } from '../rendu/export/donneesProjet';
import type { OptionsExportDossier } from '../rendu/export/exporterDossierProjet';
import {
  ACCEPT_PIECES_JOINTES, clePiecesJointesConversation, etatPiecesJointes, horodatageLisible, joindreFichier, PHRASE_LIMITE_NAVIGATEUR,
  PHRASE_STOCKAGE_NAVIGATEUR, retirerPiece, TAILLE_MAX_PIECE_JOINTE_MO, tailleLisible, empreinteCourte, trierPieces,
  type PieceJointe, type StockagePiecesJointes, type TypePieceJointe,
} from '../rendu/export/piecesJointes';
import { stockagePiecesJointesNavigateur, type AccesStockagePiecesJointes } from '../rendu/export/piecesJointesIndexedDb';

const discret = { color: '#5b5f78', fontSize: '0.85em' } as const;

/** BANQUE-DECISIONS-1 : libellé du bouton d'archive, partagé avec la barre « Documents du projet » (DocumentsProjet.tsx). */
export const LIBELLE_DOSSIER_COMPLET = 'Dossier complet (.zip)';
export const TITRE_DOSSIER_COMPLET = 'Archive .zip : dossier de financement (PDF, terminé par la table des annexes), table des annexes, pièces jointes telles quelles, empreintes SHA-256';
export const ECHEC_DOSSIER_COMPLET = 'Le dossier complet n’a pas pu être préparé. Réessayez dans quelques instants.';
/** Message après téléchargement de l'archive (nombre de pièces remises, pièces écartées). Pure. */
export function texteDossierComplet(r: { readonly table: readonly unknown[]; readonly ecartees: readonly string[] }): string {
  const remises = r.table.length;
  return `Dossier complet téléchargé : dossier, table des annexes et ${remises} pièce${remises > 1 ? 's' : ''} jointe${remises > 1 ? 's' : ''}.${r.ecartees.length ? ` Pièces écartées : ${r.ecartees.join(' ')}` : ''}`;
}
const fichierDe = (f: File) => ({ nom: f.name, taille: f.size, lire: async () => new Uint8Array(await f.arrayBuffer()) });

/** Champ fichier caché derrière un libellé-bouton (accessible au clavier par le champ lui-même). */
function ChoixFichier({ libelle, aria, disabled, onFichier }: { readonly libelle: string; readonly aria: string; readonly disabled: boolean; readonly onFichier: (f: File) => void }) {
  const choisir = (e: ChangeEvent<HTMLInputElement>) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFichier(f); };
  return (
    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, cursor: disabled ? 'default' : 'pointer', border: '1px solid #d6d9e3', borderRadius: 6, padding: '1px 8px', background: '#fff' }}>
      {libelle}
      <input type="file" accept={ACCEPT_PIECES_JOINTES} aria-label={aria} disabled={disabled} onChange={choisir}
        style={{ position: 'absolute', width: 1, height: 1, opacity: 0, overflow: 'hidden' }} />
    </label>
  );
}

export function PiecesJointesBanque({ messages, complements = {}, optionsExport = {}, stockage: stockageInjecte }: {
  readonly messages: readonly MessageProjet[];
  readonly complements?: ComplementsBrochure;
  readonly optionsExport?: OptionsExportDossier;
  /** Tests : stockage imposé ; sinon IndexedDB du navigateur (repli en mémoire). */
  readonly stockage?: StockagePiecesJointes;
}) {
  const conversation = useMemo(() => clePiecesJointesConversation(messages), [messages]);
  const [acces, setAcces] = useState<AccesStockagePiecesJointes | null>(stockageInjecte ? { stockage: stockageInjecte, indisponible: null } : null);
  const [pieces, setPieces] = useState<PieceJointe[]>([]);
  const [message, setMessage] = useState<{ texte: string; erreur: boolean } | null>(null);
  const [enCours, setEnCours] = useState<string | null>(null);
  useEffect(() => {
    let actif = true;
    void (async () => {
      const a = stockageInjecte ? { stockage: stockageInjecte, indisponible: null } : await stockagePiecesJointesNavigateur();
      if (!actif) return;
      setAcces(a);
      try { const l = await a.stockage.lister(conversation); if (actif) setPieces(trierPieces(l)); }
      catch { if (actif) setMessage({ texte: 'Les pièces jointes de ce navigateur n’ont pas pu être lues.', erreur: true }); }
    })();
    return () => { actif = false; };
  }, [conversation, stockageInjecte]);
  const etat = useMemo(() => etatPiecesJointes(pieces), [pieces]);
  const occupe = enCours !== null || acces === null;

  const operer = async (cle: string, f: (s: StockagePiecesJointes) => ReturnType<typeof retirerPiece>) => {
    if (!acces || enCours) return;
    setEnCours(cle); setMessage(null);
    try {
      const r = await f(acces.stockage);
      setPieces(r.pieces);
      setMessage(r.ok ? { texte: r.message, erreur: false } : { texte: r.erreur, erreur: true });
    } finally { setEnCours(null); }
  };
  const joindre = (type: TypePieceJointe, f: File, remplaceId: string | null = null) =>
    void operer(`joindre:${remplaceId ?? type}`, (s) => joindreFichier(s, conversation, type, fichierDe(f), new Date().toISOString(), remplaceId));
  const retirer = (p: PieceJointe) => {
    if (typeof window !== 'undefined' && !window.confirm(`Retirer « ${p.nom} » des pièces jointes de ce navigateur ?`)) return;
    void operer(`retirer:${p.id}`, (s) => retirerPiece(s, conversation, p.id));
  };
  const exporterComplet = async () => {
    if (!acces || enCours) return;
    setEnCours('export'); setMessage(null);
    try {
      const { exporterDossierComplet } = await import('../rendu/export/exporterDossierProjet');
      const r = await exporterDossierComplet(messages, complements, optionsExport, acces.stockage);
      setMessage({ texte: texteDossierComplet(r), erreur: r.ecartees.length > 0 });
    } catch {
      setMessage({ texte: ECHEC_DOSSIER_COMPLET, erreur: true });
    } finally { setEnCours(null); }
  };

  return (
    <section aria-label="Pièces jointes du dossier banque"
      style={{ flexBasis: '100%', display: 'grid', gap: 8, marginTop: 6, padding: 12, border: '1px solid #e8ebf1', borderRadius: 10, background: '#f7f6fc' }}>
      <p style={{ margin: 0, color: '#0f172a', fontWeight: 600 }} role="status">Pièces jointes : {etat.texte}</p>
      <p style={{ margin: 0, color: '#5b5f78' }}>
        {PHRASE_STOCKAGE_NAVIGATEUR} {PHRASE_LIMITE_NAVIGATEUR} PDF, JPEG ou PNG, {TAILLE_MAX_PIECE_JOINTE_MO} Mo au plus par fichier. Mimmoza ne lit pas les pièces et n’en vérifie ni l’authenticité ni la validité.
      </p>
      {acces?.indisponible && <p role="alert" style={{ margin: 0, color: '#b45309', fontWeight: 600 }}>{acces.indisponible}</p>}
      {acces === null && <p style={{ margin: 0, ...discret }}>Ouverture du stockage du navigateur…</p>}
      <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'grid', gap: 6 }}>
        {etat.lignes.map(({ definition: def, pieces: liste, jointe }) => (
          <li key={def.type} style={{ display: 'grid', gap: 2, borderTop: '1px solid #e8ebf1', paddingTop: 4 }}>
            <span style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
              <span style={{ color: '#0f172a' }}>{def.libelle}</span>
              <span style={{ ...discret, color: jointe ? '#166534' : '#5b5f78' }}>{jointe ? (liste.length > 1 ? `Jointe (${liste.length} fichiers)` : 'Jointe') : def.attendue ? 'Non jointe' : 'Facultative'}</span>
              {(def.multiple || !jointe) && (
                <ChoixFichier libelle={jointe ? 'Ajouter un fichier' : 'Joindre'} aria={`Joindre un fichier : ${def.libelle}`} disabled={occupe} onFichier={(f) => joindre(def.type, f)} />
              )}
            </span>
            {liste.map((p) => (
              <span key={p.id} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, paddingLeft: 12, ...discret }}>
                <span style={{ color: '#0f172a' }}>{p.nom}</span>
                <span>{tailleLisible(p.taille)}</span>
                <span>jointe le {horodatageLisible(p.jointeLe)}</span>
                <span title={`Empreinte SHA-256 complète : ${p.empreinteSha256}`}>SHA-256 {empreinteCourte(p.empreinteSha256)}…</span>
                <ChoixFichier libelle="Remplacer" aria={`Remplacer ${p.nom}`} disabled={occupe} onFichier={(f) => joindre(p.type, f, p.id)} />
                <button type="button" disabled={occupe} onClick={() => retirer(p)} aria-label={`Retirer ${p.nom}`}>Retirer</button>
              </span>
            ))}
          </li>
        ))}
      </ul>
      {message && <p role={message.erreur ? 'alert' : 'status'} style={{ margin: 0, color: message.erreur ? '#b91c1c' : '#166534' }}>{message.texte}</p>}
      <span style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
        <button type="button" disabled={occupe} onClick={() => void exporterComplet()} title={TITRE_DOSSIER_COMPLET}>
          {enCours === 'export' ? 'Préparation…' : LIBELLE_DOSSIER_COMPLET}
        </button>
        <span style={discret}>Dossier PDF, table des annexes et pièces dans une archive ; les pièces ne sont pas fusionnées dans le PDF.</span>
      </span>
    </section>
  );
}
