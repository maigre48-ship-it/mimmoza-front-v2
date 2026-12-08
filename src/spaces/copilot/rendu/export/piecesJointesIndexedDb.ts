// src/spaces/copilot/rendu/export/piecesJointesIndexedDb.ts
// BANQUE-PJ-1 — stockage des pièces jointes dans le NAVIGATEUR (IndexedDB ; le localStorage, limité à ~5 Mo de texte,
// ne peut pas garder des PDF). Base « mimmoza-pieces-jointes » : magasin « pieces » (métadonnées, index par
// conversation) et magasin « contenus » (octets), écrits dans UNE transaction (les deux ou rien). Rien n'est envoyé.
// IndexedDB indisponible (navigation privée stricte, navigateur ancien, accès refusé) : repli EN MÉMOIRE pour la
// session, et `indisponible` porte le message que l'écran affiche (rien n'est perdu en silence : l'utilisateur sait
// que les pièces disparaîtront à la fermeture de la page).
import { stockageMemoire, type PieceJointe, type StockagePiecesJointes } from './piecesJointes';

const BASE = 'mimmoza-pieces-jointes';
const VERSION = 1;
const PIECES = 'pieces';
const CONTENUS = 'contenus';

export const MESSAGE_STOCKAGE_INDISPONIBLE = 'Le stockage de ce navigateur est indisponible (navigation privée ou accès refusé) : les pièces ajoutées restent jointes tant que cette page est ouverte, puis seront perdues. Téléchargez le dossier complet avant de fermer la page.';

const cleDe = (conversation: string, id: string) => `${conversation}\u0000${id}`;
const attendre = <T>(r: IDBRequest<T>): Promise<T> => new Promise((ok, ko) => { r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });
const finTransaction = (t: IDBTransaction): Promise<void> => new Promise((ok, ko) => { t.oncomplete = () => ok(); t.onerror = () => ko(t.error); t.onabort = () => ko(t.error ?? new Error('transaction annulée')); });

function ouvrirBase(fabrique: IDBFactory): Promise<IDBDatabase> {
  return new Promise((ok, ko) => {
    const r = fabrique.open(BASE, VERSION);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains(PIECES)) db.createObjectStore(PIECES, { keyPath: 'cle' }).createIndex('conversation', 'conversation');
      if (!db.objectStoreNames.contains(CONTENUS)) db.createObjectStore(CONTENUS);
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ko(r.error);
    r.onblocked = () => ko(new Error('base bloquée par un autre onglet'));
  });
}

export function stockageIndexedDb(db: IDBDatabase): StockagePiecesJointes {
  return {
    nature: 'indexeddb',
    async lister(conversation) {
      const t = db.transaction(PIECES, 'readonly');
      const lignes = await attendre(t.objectStore(PIECES).index('conversation').getAll(conversation)) as { piece: PieceJointe }[];
      return lignes.map((l) => l.piece);
    },
    async lireContenu(conversation, id) {
      const t = db.transaction(CONTENUS, 'readonly');
      const v = await attendre(t.objectStore(CONTENUS).get(cleDe(conversation, id))) as ArrayBuffer | undefined;
      return v ? new Uint8Array(v) : null;
    },
    async enregistrer(conversation, piece, contenu) {
      const t = db.transaction([PIECES, CONTENUS], 'readwrite');
      const cle = cleDe(conversation, piece.id);
      const copie = new Uint8Array(contenu.byteLength); copie.set(contenu);
      t.objectStore(CONTENUS).put(copie.buffer, cle);
      t.objectStore(PIECES).put({ cle, conversation, piece });
      await finTransaction(t);
    },
    async retirer(conversation, id) {
      const t = db.transaction([PIECES, CONTENUS], 'readwrite');
      const cle = cleDe(conversation, id);
      t.objectStore(PIECES).delete(cle);
      t.objectStore(CONTENUS).delete(cle);
      await finTransaction(t);
    },
  };
}

export interface AccesStockagePiecesJointes { readonly stockage: StockagePiecesJointes; readonly indisponible: string | null }

let acces: Promise<AccesStockagePiecesJointes> | null = null;
/**
 * Stockage du navigateur, ouvert une seule fois et PARTAGÉ (composant et export lisent le même, y compris le repli en
 * mémoire). `fabrique` : pour les tests ; par défaut `globalThis.indexedDB`.
 */
export function stockagePiecesJointesNavigateur(fabrique: IDBFactory | undefined = (globalThis as { indexedDB?: IDBFactory }).indexedDB): Promise<AccesStockagePiecesJointes> {
  if (!acces) {
    acces = (async () => {
      try {
        if (!fabrique) throw new Error('IndexedDB absent');
        return { stockage: stockageIndexedDb(await ouvrirBase(fabrique)), indisponible: null };
      } catch {
        return { stockage: stockageMemoire(), indisponible: MESSAGE_STOCKAGE_INDISPONIBLE };
      }
    })();
  }
  return acces;
}
