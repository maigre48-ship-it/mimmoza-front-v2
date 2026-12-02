// src/spaces/copilot/rendu/composants/ContraintesReglementaires.tsx
// URBA-1 — Contraintes réglementaires d'une parcelle (cahier de refonte du chat § 5) : statut global (jamais
// « conforme »), règles avec article / page / lien, servitudes et risques avec source et date, enveloppe indicative et
// règles limitantes, points non résolus, lien vers la carte du Géoportail de l'urbanisme. Bloc construit par le code.
import { useState } from 'react';
import type { BlocContraintesReglementaires, LigneContrainte } from '@shared/conversation/blocs';
import { afficherChiffre, titreChiffre } from '../format';
import { BarreActions, TitreBloc } from './communs';

const STATUT_GLOBAL: Readonly<Record<BlocContraintesReglementaires['statutGlobal'], string>> = {
  indicatif: 'Synthèse indicative', a_verifier_professionnel: 'À vérifier par un professionnel', insuffisant: 'Données insuffisantes — à vérifier par un professionnel',
};
const STATUT_LIGNE: Readonly<Record<LigneContrainte['statut'], string>> = {
  lue: 'lue', a_verifier: 'à vérifier', ambigue: 'ambiguë', non_reglementee: 'non réglementée', constate: 'constaté', non_constate: 'non constaté par la source', non_verifie: 'non vérifié',
};

function Tableau({ titre, lignes, colonneDate }: { titre: string; lignes: readonly LigneContrainte[]; colonneDate: boolean }) {
  if (!lignes.length) return null;
  return (
    <div className="mzr-tableau">
      <table>
        <caption className="mzr-visuellement-cache">{titre}</caption>
        <thead><tr><th scope="col">{titre}</th><th scope="col">Valeur</th><th scope="col">Statut</th><th scope="col">{colonneDate ? 'Source et date' : 'Article, page'}</th></tr></thead>
        <tbody>{lignes.map((l, i) => (
          <tr key={i}>
            <td>{l.libelle}</td><td>{l.valeur}</td><td><span className={`mzr-statut mzr-statut--${l.statut}`}>{STATUT_LIGNE[l.statut]}</span></td>
            <td>
              {colonneDate ? `${l.source}${l.date ? ` — ${l.date}` : ''}` : (l.reference ?? l.source)}
              {l.lien && <> · <a className="mzr-lien" href={l.lien} target="_blank" rel="noopener noreferrer">source</a></>}
            </td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

export function ContraintesReglementaires({ bloc }: { bloc: BlocContraintesReglementaires }) {
  const [ouverts, setOuverts] = useState(false);
  const env = bloc.enveloppe;
  return (
    <section className="mzr-bloc" aria-label={bloc.titre ?? 'Contraintes réglementaires'}>
      <TitreBloc>{bloc.titre ?? 'Contraintes réglementaires'}{bloc.zone ? ` — zone ${bloc.zone}` : ''}</TitreBloc>
      <p className={`mzr-statut mzr-statut--${bloc.statutGlobal}`} role="note"><strong>{STATUT_GLOBAL[bloc.statutGlobal]}.</strong> {bloc.messageStatut}</p>
      <p className="mzr-secondaire">{bloc.document}</p>
      <Tableau titre="Règle" lignes={bloc.regles} colonneDate={false} />
      {env && (
        <dl className="mzr-kpis">
          {env.empriseMax && <div className="mzr-kpi" title={titreChiffre(env.empriseMax)}><dt>Emprise plafond (indicative)</dt><dd className="mzr-kpi__valeur">{afficherChiffre(env.empriseMax)}</dd></div>}
          {env.hauteurMaxM !== null && <div className="mzr-kpi"><dt>Hauteur plafond</dt><dd className="mzr-kpi__valeur">{env.hauteurMaxM.toLocaleString('fr-FR')} m{env.niveaux !== null ? ` · ${env.niveaux} niveau(x)` : ''}</dd></div>}
          {env.surfacePlancherBrute && <div className="mzr-kpi" title={titreChiffre(env.surfacePlancherBrute)}><dt>Surface de plancher brute</dt><dd className="mzr-kpi__valeur mzr-kpi__valeur--moyen">{afficherChiffre(env.surfacePlancherBrute)}</dd></div>}
        </dl>
      )}
      {env && env.limitantes.length > 0 && <ul className="mzr-secondaire">{env.limitantes.map((t, i) => <li key={i}>{t}</li>)}</ul>}
      <Tableau titre="Servitude ou risque" lignes={bloc.risques} colonneDate />
      {bloc.nonResolues.length > 0 && (
        <div>
          <button type="button" className="mzr-lien" aria-expanded={ouverts} onClick={() => setOuverts((o) => !o)}>
            {ouverts ? 'Masquer' : 'Voir'} les {bloc.nonResolues.length} point(s) à vérifier par un professionnel
          </button>
          {ouverts && <ul className="mzr-secondaire">{bloc.nonResolues.map((t, i) => <li key={i}>{t}</li>)}</ul>}
        </div>
      )}
      <p className="mzr-secondaire">
        Sources consultées le {bloc.dateConsultation}.{bloc.lienCarte && <> <a className="mzr-lien" href={bloc.lienCarte} target="_blank" rel="noopener noreferrer">Voir la parcelle sur la carte du Géoportail de l’urbanisme</a>.</>}
        {' '}Synthèse indicative : elle ne vaut ni certificat d’urbanisme ni avis de conformité.
      </p>
      {bloc.actions && <BarreActions actions={bloc.actions} />}
    </section>
  );
}
