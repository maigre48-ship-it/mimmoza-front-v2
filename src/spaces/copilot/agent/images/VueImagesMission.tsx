// src/spaces/copilot/agent/images/VueImagesMission.tsx
// =============================================================================
// IMAGES-MISSION-1 (interface) — SECTION « Images du projet » du rapport de mission (présentation seule, sans réseau).
// Les URL signées (1 h) sont préparées par CarteImagesMission.tsx (`urlSigneeRendu`) et passées ici, par chemin.
// =============================================================================
import { Images } from 'lucide-react';
import { titreImagesMission, type BilanImagesMission, type VueImagesMission } from './imagesMissionLogique';

export const LEGENDE_IMAGES = 'Rendu du projet — non contractuel';

export function SectionImagesMission(p: {
  vue: VueImagesMission;
  /** URL signées par chemin (absente : en préparation). */
  liens: Readonly<Record<string, string>> | null;
  erreurLiens?: string | null;
  /** IMAGES-FILM-1 — rapprochement commande / règlement / livraison ; absent : affichage d'avant. */
  bilan?: BilanImagesMission | null;
  /** IMAGES-FILM-1 — état de la machine de rendu pendant l'attente (signal de vie) ; absent : affichage d'avant. */
  machine?: string | null;
}) {
  const v = p.vue;
  if (v.etat === 'absent') return null;
  return (
    <section className="mzag-rapport__bloc mzag-images" aria-label="Images du projet">
      <h4 style={{ display: 'flex', alignItems: 'center', gap: 6 }}><Images size={15} aria-hidden /> {titreImagesMission(v)}</h4>

      {v.etat === 'attente' && <>
        <p className="mzag-info" role="status" style={{ margin: '4px 0' }}>{v.phrase}</p>
        {v.detail && <p className="mzag-petit" style={{ margin: 0 }}>{v.detail}{v.progression !== null ? ` (${v.progression} %)` : ''}</p>}
        {p.machine && <p className="mzag-petit" style={{ margin: '4px 0 0' }}>{p.machine}</p>}
      </>}

      {v.etat === 'livre' && <>
        <ul style={{ listStyle: 'none', padding: 0, margin: '6px 0', display: 'grid', gap: 8, gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))' }}>
          {v.images.map((im) => {
            const url = p.liens?.[im.chemin];
            return (
              <li key={im.chemin}>
                <figure style={{ margin: 0 }}>
                  {url
                    ? <a href={url} target="_blank" rel="noopener noreferrer"><img src={url} alt={`${im.libelle} — ${LEGENDE_IMAGES}`} loading="lazy" style={{ width: '100%', borderRadius: 8 }} /></a>
                    : !p.erreurLiens && <p className="mzag-petit">Préparation du lien…</p>}
                  <figcaption className="mzag-petit">{im.libelle} — {LEGENDE_IMAGES}</figcaption>
                </figure>
              </li>
            );
          })}
        </ul>
        {v.nonLivrees.length > 0 && <div className="mzag-alerte" role="note">
          <p style={{ margin: '4px 0' }}>Vues non livrées, remboursées{v.jetonsRendus > 0 ? ` (${v.jetonsRendus.toLocaleString('fr-FR')} jetons non débités)` : ''} :</p>
          <ul style={{ margin: 0 }}>{v.nonLivrees.map((n) => <li key={n.libelle}>{n.libelle} : {n.raison}</li>)}</ul>
        </div>}
        {p.bilan && <div className="mzag-petit" role="note" aria-label="Commande et règlement">
          {p.bilan.lignes.map((l) => <p key={l} style={{ margin: '4px 0 0' }}>{l}</p>)}
          {p.bilan.alertes.map((l) => <p key={l} className="mzag-alerte" style={{ margin: '4px 0 0' }}>{l}</p>)}
        </div>}
        {p.erreurLiens && <p className="mzag-alerte" role="alert">{p.erreurLiens}</p>}
        <p className="mzag-petit" style={{ marginBottom: 0 }}>Images de synthèse en définition finale, calculées à partir de la maquette 3D (ce ne sont pas des photographies). Liens valables 1 heure ; ils sont recréés à chaque ouverture du rapport.</p>
      </>}

      {v.etat === 'livre_sans_lien' && <p className="mzag-petit">Les images sont livrées, mais leurs liens ne sont pas lisibles ici : elles sont affichées dans la conversation de la mission.</p>}

      {v.etat === 'rembourse' && <p className="mzag-alerte" role="note" style={{ margin: '4px 0 0' }}>
        Les images n’ont pas pu être livrées : {v.raison}. Elles vous sont remboursées{v.jetons > 0 ? ` (${v.jetons.toLocaleString('fr-FR')} jetons)` : ''}.
      </p>}

      {v.etat === 'echec' && <p className="mzag-alerte" role="note" style={{ margin: '4px 0 0' }}>Les images n’ont pas pu être livrées : {v.raison}.</p>}
    </section>
  );
}
