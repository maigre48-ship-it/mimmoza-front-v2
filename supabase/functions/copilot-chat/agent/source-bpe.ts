// supabase/functions/copilot-chat/agent/source-bpe.ts — INTEGRATION-23 (12/12/2026)
// Libellé de la source réellement utilisée par bpe-proxy (v4.6, BPE-PROXY-1, en ligne en v135).
// bpe-proxy renvoie `source.provider` :
//   - "opendatasoft-v1.0-geofilter"  → réponse d'OpenDataSoft ;
//   - "mimmoza-bpe_equipements"      → repli sur la table interne `bpe_equipements`
//                                      (ODS en échec ou 0 équipement ; `source.repli = true`).
// Avant : summarizeBpe écrivait en dur « via OpenDataSoft », y compris quand les équipements venaient du repli.
// Aucun champ inventé : seul `source.provider` est lu ; inconnu ou absent → libellé neutre (INSEE).

export const SOURCE_BPE_INSEE = 'Base permanente des équipements (INSEE)';

export function libelleSourceBpe(reponse: unknown): string {
  const source = reponse && typeof reponse === 'object' ? (reponse as Record<string, unknown>).source : undefined;
  const provider = source && typeof source === 'object' ? (source as Record<string, unknown>).provider : undefined;
  if (typeof provider === 'string') {
    if (provider.startsWith('opendatasoft')) return `${SOURCE_BPE_INSEE} via OpenDataSoft`;
    if (provider === 'mimmoza-bpe_equipements') {
      return `${SOURCE_BPE_INSEE} — copie interne Mimmoza (table bpe_equipements, repli d'OpenDataSoft)`;
    }
  }
  return SOURCE_BPE_INSEE;
}
