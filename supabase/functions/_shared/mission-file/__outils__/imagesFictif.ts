// supabase/functions/_shared/mission-file/__outils__/imagesFictif.ts
// IMAGES-MISSION-1 — outil de TEST seulement : WORKER SIMULÉ des images, qui joue sur la table `studio_jobs` en mémoire les
// transitions du vrai worker (Studio, branche mpp-integration-16 : worker/src/boucle.ts → image.ts, résultat l. 612-630 :
// { image_path, images: [{ vue, libelle, jpeg_path: `<user>/<job>/image-<vue>.jpg`, png_path, largeur, hauteur }], qualite,
// vues_non_produites?: [{ id, libelle, raison }], avertissements }), ou `echec`. AUCUNE donnée réelle.
type Obj = Record<string, unknown>;

export function workerImagesSimule(jobs: Obj[], horloge: () => number) {
  const job = (): Obj => { const j = jobs.find((x) => x.statut === 'en_attente' || x.statut === 'en_cours'); if (!j) throw new Error('aucun travail actif'); return j; };
  const maj = (j: Obj, v: Obj) => Object.assign(j, v, { maj_le: new Date(horloge()).toISOString() });
  return {
    prendre() { const j = job(); maj(j, { statut: 'en_cours', progression: 1, etape: 'Préparation de la scène', worker_id: 'worker-simule', demarre_le: new Date(horloge()).toISOString() }); return j; },
    avancer(p: number, etape: string) { maj(job(), { progression: p, etape }); },
    /**
     * Images rendues : `livrer` = vues produites (défaut : toutes celles des options) ; `refus` = vues refusées avec la
     * raison du worker ; `apercu` = la machine plafonnée à l'aperçu ; `horsDossier` = chemins d'un autre travail.
     */
    terminer(o: { livrer?: string[]; refus?: Record<string, string>; apercu?: boolean; horsDossier?: boolean; avertissements?: string[] } = {}) {
      const j = job();
      const base = o.horsDossier ? `${String(j.user_id)}/autre-travail` : `${String(j.user_id)}/${String(j.id)}`;
      const vues = o.livrer ?? ((j.options as Obj).vues as string[]);
      const images = vues.map((vue) => ({ vue, libelle: vue, jpeg_path: `${base}/image-${vue}.jpg`, png_path: `${base}/image-${vue}.png`, largeur: o.apercu ? 1200 : 2880, hauteur: o.apercu ? 676 : 1620 }));
      const refus = Object.entries(o.refus ?? {}).map(([id, raison]) => ({ id, libelle: id, raison }));
      maj(j, {
        statut: 'termine', progression: 100, etape: 'Terminé', termine_le: new Date(horloge()).toISOString(),
        resultat: { image_path: images[0]?.jpeg_path ?? null, images, qualite: o.apercu ? 'apercu' : 'finale', avertissements: o.avertissements ?? [], ...(refus.length ? { vues_non_produites: refus } : {}) },
      });
    },
    echouer(erreur: string) { maj(job(), { statut: 'echec', erreur, termine_le: new Date(horloge()).toISOString() }); },
  };
}
