// src/spaces/copilot/studio3d/bim/useLivrablesBim.ts — BIM-10 (29/11/2026)
// =============================================================================
// LIVRABLES BIM CONSERVÉS par conversation (bucket privé `bim-livrables`, chemins `<utilisateur>/bim/<conversation>/…`,
// règles RLS identiques à `studio-transfert`) :
//   · copie : chaque fichier IFC / Excel / plans d'un compte rendu RÉUSSI du Studio (lien de session ou lien signé
//     du transfert) est déposé UNE fois, dans un dossier de version daté portant l'empreinte du chiffrage courant ;
//   · liste : relue du stockage (conversation rouverte comprise), partagée par l'écran BIM, l'écran Plans et la carte
//     du chat ; lien signé demandé AU CLIC (jamais un lien expiré gardé) ;
//   · sans la migration (bucket absent) ou hors ligne : une note, jamais d'erreur ; les liens du compte rendu restent.
// Logique pure : src/lib/bim/livrablesBim.ts (testée).
// =============================================================================
import { useEffect } from 'react';
import { create } from 'zustand';
import { supabase } from '@/lib/supabase';
import { useCommandesStudio } from '../pontCommandesSite';
import { lienSigne } from '../usePontCommandesStudio';
import {
  BUCKET_LIVRABLES_BIM, cheminLivrable, dossierVersion, DUREE_LIEN_LIVRABLE_S, fichiersACopier, lireCopies, livrablesDepuisListe, mimeDuLivrable,
  noterCopie, prefixeConversation, type Livrable, type SuiviRecu,
} from '../../../../lib/bim/livrablesBim';

interface EtatConv { liste: Livrable[]; charge: boolean; note: string | null }
const vide: EtatConv = { liste: [], charge: false, note: null };
export const useLivrablesStore = create<{ parConv: Record<string, EtatConv> }>(() => ({ parConv: {} }));
const maj = (conv: string, e: Partial<EtatConv>) => useLivrablesStore.setState((s) => ({ parConv: { ...s.parConv, [conv]: { ...vide, ...s.parConv[conv], ...e } } }));

const stockage = () => { try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; } };
async function utilisateur(): Promise<string | null> {
  try { const { data } = await supabase.auth.getUser(); return data?.user?.id ?? null; } catch { return null; }
}
const NOTE_SANS_DEPOT = 'Conservation en ligne indisponible pour l’instant (dépôt « bim-livrables » absent ou refusé) : les liens du compte rendu restent valables pendant cette session.';

const enCours = new Map<string, Promise<void>>();
/** Relit la liste des livrables de la conversation (dédoublonné). */
export function chargerLivrables(conv: string): Promise<void> {
  const p = enCours.get(conv);
  if (p) return p;
  const t = (async () => {
    const uid = await utilisateur();
    if (!uid) { maj(conv, { charge: true, note: 'Connectez-vous pour retrouver les livrables de ce projet.' }); return; }
    const prefixe = prefixeConversation(uid, conv);
    const b = supabase.storage.from(BUCKET_LIVRABLES_BIM);
    const { data: dossiers, error } = await b.list(prefixe, { limit: 100, sortBy: { column: 'name', order: 'desc' } });
    if (error) { maj(conv, { charge: true, note: NOTE_SANS_DEPOT }); return; }
    const versions = await Promise.all((dossiers ?? []).filter((d) => !d.id).slice(0, 40).map(async (d) => {
      const r = await b.list(`${prefixe}/${d.name}`, { limit: 50 });
      return { version: d.name, fichiers: (r.data ?? []).map((f) => ({ name: f.name, created_at: f.created_at ?? null, metadata: (f.metadata as { size?: number } | null) ?? null })) };
    }));
    maj(conv, { charge: true, liste: livrablesDepuisListe(prefixe, versions), note: null });
  })().catch(() => { maj(conv, { charge: true, note: NOTE_SANS_DEPOT }); }).finally(() => { enCours.delete(conv); });
  enCours.set(conv, t);
  return t;
}

/** Lien signé (1 h) demandé au clic ; null si refusé. */
export async function lienLivrable(chemin: string): Promise<string | null> {
  const { data, error } = await supabase.storage.from(BUCKET_LIVRABLES_BIM).createSignedUrl(chemin, DUREE_LIEN_LIVRABLE_S, { download: true });
  return error ? null : data?.signedUrl ?? null;
}

const versionsParRequete = new Map<string, string>();
const copiesEnCours = new Set<string>();
async function copier(conv: string, suivis: readonly SuiviRecu[], empreinte: string | null): Promise<void> {
  const s = stockage();
  const a = fichiersACopier(suivis, new Set([...lireCopies(s), ...copiesEnCours]));
  if (a.length === 0) return;
  const uid = await utilisateur();
  if (!uid) return;
  let depose = false;
  for (const f of a) {
    copiesEnCours.add(f.cle);
    try {
      const url = f.url ?? (f.cheminTransfert ? await lienSigne(f.cheminTransfert) : null);
      if (!url) continue;
      const rep = await fetch(url);
      if (!rep.ok) continue;
      const blob = await rep.blob();
      let version = versionsParRequete.get(f.requeteId);
      if (!version) { version = dossierVersion(new Date(), empreinte); versionsParRequete.set(f.requeteId, version); }
      const { error } = await supabase.storage.from(BUCKET_LIVRABLES_BIM).upload(cheminLivrable(uid, conv, version, f.nom), blob, { contentType: mimeDuLivrable(f.nom), upsert: true });
      if (error) { maj(conv, { note: NOTE_SANS_DEPOT }); break; }
      noterCopie(s, f.cle);
      depose = true;
    } catch { /* lien de session expiré : le fichier reste dans le compte rendu */ } finally { copiesEnCours.delete(f.cle); }
  }
  if (depose) await chargerLivrables(conv);
}

/** Livrables de la conversation ; copie automatique des nouveaux fichiers reçus du Studio. */
export function useLivrablesBim(conversationId: string | null, empreinte: string | null = null): EtatConv & { rafraichir(): void } {
  const etat = useLivrablesStore((s) => (conversationId ? s.parConv[conversationId] : undefined)) ?? vide;
  const parAppel = useCommandesStudio((s) => s.parAppel);
  useEffect(() => { if (conversationId && !etat.charge) void chargerLivrables(conversationId); }, [conversationId, etat.charge]);
  useEffect(() => {
    if (!conversationId) return;
    void copier(conversationId, Object.values(parAppel) as unknown as SuiviRecu[], empreinte);
  }, [conversationId, parAppel, empreinte]);
  return { ...etat, rafraichir: () => { if (conversationId) void chargerLivrables(conversationId); } };
}
