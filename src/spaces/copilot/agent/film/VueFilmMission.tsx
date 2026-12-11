// src/spaces/copilot/agent/film/VueFilmMission.tsx
// =============================================================================
// FILM-L5-1 (lot L6, interface) — SECTION « Film du projet » du rapport de mission (présentation seule, sans réseau).
// Les URL signées (1 h) sont préparées par CarteFilmMission.tsx (`urlSigneeRendu`, comme CarteSuiviRendu) et passées
// ici ; le lien 4K n'est signé qu'au clic (`surTelecharger4k`). Le lecteur reste sur le 1080p.
// =============================================================================
import { Clapperboard, Download, ExternalLink } from 'lucide-react';
import { libelleLien4k } from '../../../../lib/studio/filmSite';
import { dureeLisible, titreFilmMission, type VueFilmMission } from './filmMissionLogique';

export interface LiensFilmMission {
  readonly video: string;
  readonly affiche: string | null;
}

export function SectionFilmMission(p: {
  vue: VueFilmMission;
  /** URL signées du 1080p et de l'affiche (null : en préparation). */
  liens: LiensFilmMission | null;
  erreurLiens?: string | null;
  surErreurVideo?: () => void;
  /** Lien 4K signé au clic. */
  surTelecharger4k?: () => void;
  etat4k?: 'pret' | 'signature' | 'erreur';
}) {
  const v = p.vue;
  if (v.etat === 'absent') return null;
  return (
    <section className="mzag-rapport__bloc mzag-film" aria-label="Film du projet">
      <h4 style={{ display: 'flex', alignItems: 'center', gap: 6 }}><Clapperboard size={15} aria-hidden /> {titreFilmMission(v)}</h4>

      {v.etat === 'attente' && <>
        <p className="mzag-info" role="status" style={{ margin: '4px 0' }}>{v.phrase}</p>
        {v.detail && <p className="mzag-petit" style={{ margin: 0 }}>{v.detail}{v.progression !== null ? ` (${v.progression} %)` : ''}</p>}
      </>}

      {v.etat === 'livre' && <>
        {p.liens
          ? <video src={p.liens.video} poster={p.liens.affiche ?? undefined} controls playsInline preload="metadata" onError={p.surErreurVideo}
            style={{ width: '100%', maxHeight: 420, borderRadius: 8, background: '#000' }} aria-label="Film du projet (1080p)" />
          : !p.erreurLiens && <p className="mzag-petit">Préparation du lien…</p>}
        <div className="mzag-actions" style={{ marginTop: 8 }}>
          {p.liens && <a className="mzag-btn mzag-btn--petit" href={p.liens.video} target="_blank" rel="noopener noreferrer">
            <ExternalLink size={13} aria-hidden /> Ouvrir le film (1080p)
          </a>}
          {v.video4k && <button type="button" className="mzag-btn mzag-btn--petit" disabled={p.etat4k === 'signature'} onClick={p.surTelecharger4k}>
            <Download size={13} aria-hidden /> {p.etat4k === 'signature' ? 'Préparation du lien 4K…' : libelleLien4k(v.taille4kMo)}
          </button>}
          {v.dureeS !== null && <span className="mzag-petit">Durée : {dureeLisible(v.dureeS)}</span>}
        </div>
        {p.etat4k === 'erreur' && <p className="mzag-alerte" role="alert">Le fichier 4K n’est pas encore accessible. Réessayez dans un instant.</p>}
        {p.erreurLiens && <p className="mzag-alerte" role="alert">{p.erreurLiens}</p>}
        <p className="mzag-petit" style={{ marginBottom: 0 }}>Film final (MP4). Liens valables 1 heure ; ils sont recréés à chaque ouverture du rapport.</p>
      </>}

      {v.etat === 'livre_sans_lien' && <p className="mzag-petit">Le film est livré, mais son lien n’est pas lisible ici : il est affiché dans la conversation de la mission.</p>}

      {v.etat === 'rembourse' && <p className="mzag-alerte" role="note" style={{ margin: '4px 0 0' }}>
        Le film n’a pas pu être livré : {v.raison}. Il vous est remboursé{v.jetons > 0 ? ` (${v.jetons.toLocaleString('fr-FR')} jetons)` : ''}.
      </p>}

      {v.etat === 'echec' && <p className="mzag-alerte" role="note" style={{ margin: '4px 0 0' }}>Le film n’a pas pu être livré : {v.raison}.</p>}
    </section>
  );
}
