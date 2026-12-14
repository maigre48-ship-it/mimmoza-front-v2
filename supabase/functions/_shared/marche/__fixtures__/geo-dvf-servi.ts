// supabase/functions/_shared/marche/__fixtures__/geo-dvf-servi.ts — NEUF-CARREZ-1 (tests uniquement)
// fetch simulé qui sert les fichiers geo-dvf COMMUNAUX (files.data.gouv.fr/geo-dvf/latest/csv/<année>/communes/<dép>/<insee>.csv)
// depuis un extrait RÉEL : le fichier d'une année = les lignes de l'extrait datées de cette année (en-tête d'origine),
// 404 pour une année sans ligne (comme la source). Tout autre appel est passé au fetch simulé du banc (réseau coupé).
import { readFileSync } from 'node:fs';

export function fetchGeoDvf(insee: string, extrait: string, suivant: { fetch: typeof fetch; appels: string[] }) {
  const texte = readFileSync(new URL(`./reel/${extrait}`, import.meta.url), 'utf8').split(/\r?\n/).filter((x) => x.trim());
  const tete = texte[0];
  const urlsGeo: string[] = [];
  const re = new RegExp(`^https://files\\.data\\.gouv\\.fr/geo-dvf/latest/csv/(\\d{4})/communes/${insee.slice(0, 2)}/${insee}\\.csv$`);
  const f = async (entree: unknown, init?: RequestInit) => {
    const url = String((entree as { url?: string })?.url ?? entree);
    const m = re.exec(url);
    if (!m) return suivant.fetch(entree as string, init);
    urlsGeo.push(url);
    const lignes = texte.slice(1).filter((l) => l.split(',')[1]?.startsWith(m[1]));
    return lignes.length ? new Response([tete, ...lignes].join('\n') + '\n') : new Response('', { status: 404 });
  };
  return { fetch: f as unknown as typeof fetch, appels: suivant.appels, urlsGeo };
}
