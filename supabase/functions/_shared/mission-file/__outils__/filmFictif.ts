// supabase/functions/_shared/mission-file/__outils__/filmFictif.ts
// FILM-MISSION-1 — outils de TEST seulement : scénario de film conforme au contrat ScenarioFilm v1 (écrit pour le test,
// AUCUNE donnée réelle), et WORKER SIMULÉ qui joue sur la table `studio_jobs` en mémoire les transitions du vrai worker
// (Studio worker/src/boucle.ts → film.ts : prise « en_cours », avancement, puis `termine` avec le résultat de film.ts
// l. 319 { video_path: `<user>/<job>/film.mp4`, poster_path, duree_s, avertissements, qualite?: 'apercu' }, ou `echec`).
import { empreinteScenario, validerScenario, type ScenarioFilm } from '../../../../../src/lib/studio/scenarioFilm.ts';

type Obj = Record<string, unknown>;

/** Scénario d'essai (4 plans de 15 s = 60 s, 16:9, jour) ; normalisé par validerScenario, AUCUNE correction. */
export function scenarioEssai(): ScenarioFilm {
  const brut = {
    v: 1, titre: 'Essai FILM-MISSION-1', intention: 'Scénario de test (aucune donnée réelle).', duree_s: 60, format: '16:9', ambiance: 'jour',
    style: 'commercial', musique: { ambiance: 'douce' }, voix_off: null,
    plans: [
      { id: 'p1', prompt: 'Approche depuis la rue', sujet: 'exterieur_rue', mouvement: 'travelling_avant', duree_s: 15, transition: 'fondu' },
      { id: 'p2', prompt: 'Façade principale', sujet: 'facade', mouvement: 'orbite', duree_s: 15, transition: 'fondu' },
      { id: 'p3', prompt: 'Vue aérienne', sujet: 'aerien', mouvement: 'drone_montee', duree_s: 15, transition: 'fondu' },
      { id: 'p4', prompt: 'Séjour', sujet: 'sejour', mouvement: 'fixe', duree_s: 15, transition: 'coupe' },
    ],
  };
  const v = validerScenario(brut);
  if (!v.ok || v.corrections.length) throw new Error(`scénario d'essai non conforme : ${JSON.stringify(v)}`);
  return v.scenario;
}

export const saisieFilm = (s: ScenarioFilm, conceptionId?: string) => ({ film_scenario: { empreinte: empreinteScenario(s), scenario: s, ...(conceptionId ? { conception_id: conceptionId } : {}) } });

/** Worker simulé : agit sur les lignes de `studio_jobs` (en mémoire), comme le vrai worker via ses RPC. */
export function workerSimule(jobs: Obj[], horloge: () => number) {
  const job = (): Obj => { const j = jobs.find((x) => x.statut === 'en_attente' || x.statut === 'en_cours'); if (!j) throw new Error('aucun travail actif'); return j; };
  const maj = (j: Obj, v: Obj) => Object.assign(j, v, { maj_le: new Date(horloge()).toISOString() });
  return {
    prendre() { const j = job(); maj(j, { statut: 'en_cours', progression: 1, etape: 'Préparation de la scène', worker_id: 'worker-simule', demarre_le: new Date(horloge()).toISOString() }); return j; },
    avancer(p: number, etape: string) { maj(job(), { progression: p, etape }); },
    /** Film rendu : `apercu` = le worker livre un aperçu (qualité « apercu ») au lieu du film final. */
    terminer(o: { apercu?: boolean; affiche?: boolean; avertissements?: string[] } = {}) {
      const j = job();
      const base = `${String(j.user_id)}/${String(j.id)}`;
      maj(j, {
        statut: 'termine', progression: 100, etape: 'Terminé', termine_le: new Date(horloge()).toISOString(),
        resultat: { video_path: `${base}/film.mp4`, ...(o.affiche === false ? {} : { poster_path: `${base}/poster.jpg` }), duree_s: 60, avertissements: o.avertissements ?? [], ...(o.apercu ? { qualite: 'apercu' } : {}) },
      });
    },
    echouer(erreur: string) { maj(job(), { statut: 'echec', erreur, termine_le: new Date(horloge()).toISOString() }); },
  };
}
