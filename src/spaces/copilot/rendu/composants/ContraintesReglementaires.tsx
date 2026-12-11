// src/spaces/copilot/rendu/composants/ContraintesReglementaires.tsx
// URBA-1 — Contraintes réglementaires d'une parcelle (cahier de refonte du chat § 5) : statut global (jamais
// « conforme »), règles avec article / page / lien, servitudes et risques avec source et date, enveloppe indicative et
// règles limitantes, points non résolus, lien vers la carte du Géoportail de l'urbanisme. Bloc construit par le code.
// PARCOURS-AFFICHAGE-1 : alertes du contrôle de gabarit (`alertesGabarit`, champ facultatif du bloc) — « Dépassement à
// vérifier par un professionnel » d'abord — et valeurs chiffrées LUES (`chiffres` de la sortie de synthese_urbanisme,
// rattachées au bloc par extraction.ts) avec leur source, plus les valeurs non chiffrées avec leur motif.
// Sans ces deux champs : rendu identique à celui d'avant (testé).
import { useState } from 'react';
import type { BlocContraintesReglementaires, LigneContrainte } from '@shared/conversation/blocs';
import { afficherChiffre, titreChiffre } from '../format';
import { alertesAffichables, chiffresDuBloc, LIBELLES_NATURE, type ChiffresAffiches } from '../chiffresUrbanisme';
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

function LienPage({ lien }: { lien: string | null }) {
  return lien ? <> · <a className="mzr-lien" href={lien} target="_blank" rel="noopener noreferrer">page du règlement</a></> : null;
}

/** Alertes du contrôle de gabarit (jamais « conforme ») : dépassements d'abord, puis points non contrôlés et informations. */
function AlertesGabarit({ a, chiffres }: { a: NonNullable<BlocContraintesReglementaires['alertesGabarit']>; chiffres: ChiffresAffiches | null }) {
  const alertes = alertesAffichables(a, chiffres);
  const depassements = alertes.filter((x) => x.nature === 'depassement_a_verifier');
  const autres = alertes.filter((x) => x.nature !== 'depassement_a_verifier');
  return (
    <div className="mzr-alertes-gabarit" role="note" aria-label={`Contrôle — ${a.objet}`}>
      <h4 className="mzr-sous-titre">Contrôle — {a.objet}</h4>
      <p className="mzr-secondaire">{a.message}</p>
      {depassements.length > 0 && (
        <>
          <p className="mzr-statut mzr-statut--a_verifier"><strong>{LIBELLES_NATURE.depassement_a_verifier}</strong> ({depassements.length})</p>
          <ul className="mzr-vigilance">{depassements.map((x, i) => (
            <li key={i}>
              <strong>{x.libelle}</strong> — {x.message}
              {x.valeurLue && <> · valeur lue : {x.valeurLue}</>}
              {x.reference && <> · {x.reference}</>}
              <LienPage lien={x.lien} />
            </li>
          ))}</ul>
        </>
      )}
      {autres.length > 0 && (
        <ul className="mzr-secondaire">{autres.map((x, i) => (
          <li key={i}>
            <strong>{LIBELLES_NATURE[x.nature]}</strong> — {x.libelle} : {x.message}
            {x.reference && <> · {x.reference}</>}
            <LienPage lien={x.lien} />
          </li>
        ))}</ul>
      )}
      <p className="mzr-secondaire"><em>{a.mention}</em></p>
    </div>
  );
}

/** Valeurs chiffrées LUES du règlement (source citée) et valeurs que le règlement ne chiffre pas (motif cité). */
function ChiffresLus({ c }: { c: ChiffresAffiches }) {
  return (
    <div className="mzr-chiffres-lus">
      {c.lignes.length > 0 && (
        <div className="mzr-tableau">
          <table>
            <caption className="mzr-visuellement-cache">Valeurs chiffrées lues au règlement</caption>
            <thead><tr><th scope="col">Valeur lue au règlement</th><th scope="col">Valeur</th><th scope="col">Source (article, page)</th></tr></thead>
            <tbody>{c.lignes.map((l) => (
              <tr key={l.champ}>
                <td>{l.libelle}</td>
                <td>{l.valeur}{l.reserves.length > 0 && <span className="mzr-secondaire"> — réserve : {l.reserves.join(' ; ')}</span>}</td>
                <td title={l.extrait ?? undefined}>{l.source}<LienPage lien={l.lien} /></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {c.nonChiffres.length > 0 && (
        <div>
          <h4 className="mzr-sous-titre">Non chiffré par le règlement — aucune valeur supposée</h4>
          <ul className="mzr-secondaire">{c.nonChiffres.map((n, i) => (
            <li key={i} title={n.extrait ?? undefined}><strong>{n.libelle}</strong> — {n.motif}{n.reference && <> ({n.reference})</>}</li>
          ))}</ul>
        </div>
      )}
      {c.mention && <p className="mzr-secondaire"><em>{c.mention}</em></p>}
    </div>
  );
}

export function ContraintesReglementaires({ bloc, chiffres }: { bloc: BlocContraintesReglementaires; chiffres?: ChiffresAffiches | null }) {
  const [ouverts, setOuverts] = useState(false);
  const env = bloc.enveloppe;
  const lus = chiffres !== undefined ? chiffres : chiffresDuBloc(bloc);
  return (
    <section className="mzr-bloc" aria-label={bloc.titre ?? 'Contraintes réglementaires'}>
      <TitreBloc>{bloc.titre ?? 'Contraintes réglementaires'}{bloc.zone ? ` — zone ${bloc.zone}` : ''}</TitreBloc>
      <p className={`mzr-statut mzr-statut--${bloc.statutGlobal}`} role="note"><strong>{STATUT_GLOBAL[bloc.statutGlobal]}.</strong> {bloc.messageStatut}</p>
      <p className="mzr-secondaire">{bloc.document}</p>
      {bloc.alertesGabarit && <AlertesGabarit a={bloc.alertesGabarit} chiffres={lus} />}
      <Tableau titre="Règle" lignes={bloc.regles} colonneDate={false} />
      {lus && <ChiffresLus c={lus} />}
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
