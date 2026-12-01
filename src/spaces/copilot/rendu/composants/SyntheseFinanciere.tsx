// src/spaces/copilot/rendu/composants/SyntheseFinanciere.tsx
// UI-2 — Synthèse du bilan (cahier § 8) : 4 grands chiffres (CA, prix de revient, marge, taux), répartition des
// coûts, puis « Bilan promoteur détaillé » qui ouvre le workspace. Chiffres recopiés du moteur, jamais recalculés.
import type { BlocSyntheseFinanciere, Chiffre } from '@shared/conversation/blocs';
import { afficherChiffre, titreChiffre } from '../format';
import { ouvrirDansWorkspace } from '../workspace';
import { messageVersOrchestrateur } from '../actions';
import { useRendu } from '../contexte';
import { BarreActions, TitreBloc } from './communs';

const LIBELLES_MOTEUR: Readonly<Record<BlocSyntheseFinanciere['reference']['moteur'], string>> = {
  'bilan-unique': 'moteur de bilan unique Mimmoza',
  'chat-bilan-vente': 'moteur de bilan de vente Mimmoza (montants fournis)',
  'bilan-enregistre': 'bilan enregistré de l’opération',
};
const COULEURS = ['var(--mpp-accent, #24577D)', 'var(--mpp-accent-2, #5B8DB8)', 'var(--mpp-accent-3, #9DBEDB)', 'var(--mpp-accent-4, #C9DCEC)'];

function Indicateur({ libelle, c, signe = false }: { libelle: string; c: Chiffre; signe?: boolean }) {
  const ton = signe ? (c.valeur > 0 ? ' mzr-positif' : c.valeur < 0 ? ' mzr-negatif' : '') : '';
  return (
    <div className="mzr-kpi" title={titreChiffre(c)}>
      <dt>{libelle}</dt>
      <dd className={`mzr-kpi__valeur${ton}`}>{afficherChiffre(c, true)}</dd>
    </div>
  );
}

export function SyntheseFinanciere({ bloc }: { bloc: BlocSyntheseFinanciere }) {
  const ctx = useRendu();
  const total = bloc.repartitionCouts.reduce((s, p) => s + Math.max(0, p.montant.valeur), 0);
  const ouvrirDetail = () => {
    const id = bloc.livrableId ?? bloc.reference.ref;
    if (ouvrirDansWorkspace({ genre: 'bilan', id, titre: bloc.titre ?? 'Bilan promoteur', projetId: ctx.projetId, versionProjet: ctx.versionProjet })) return;
    const t = messageVersOrchestrateur({ action: 'afficher_bilan', objet: { type: 'bilan', id } }, ctx, bloc.titre);
    if (t) ctx.envoyer?.(t);
  };
  const detailPossible = !!bloc.livrableId || !!ctx.projetId;
  return (
    <section className="mzr-bloc" aria-label={bloc.titre ?? 'Synthèse financière'}>
      <TitreBloc>{bloc.titre ?? 'Bilan promoteur'}</TitreBloc>
      <dl className="mzr-kpis">
        <Indicateur libelle={`Chiffre d’affaires ${bloc.base}`} c={bloc.ca} />
        <Indicateur libelle={`Prix de revient ${bloc.base}`} c={bloc.prixRevient} />
        <Indicateur libelle="Marge" c={bloc.marge} signe />
        <Indicateur libelle="Taux de marge sur CA" c={bloc.tauxMarge} signe />
      </dl>
      {bloc.repartitionCouts.length > 0 && total > 0 && (
        <div className="mzr-repartition">
          <h4 className="mzr-sous-titre">Répartition des coûts</h4>
          <div className="mzr-repartition__barre" aria-hidden>
            {bloc.repartitionCouts.map((p, i) => <span key={p.cle} style={{ width: `${(100 * Math.max(0, p.montant.valeur)) / total}%`, background: COULEURS[i % COULEURS.length] }} />)}
          </div>
          <ul className="mzr-repartition__liste">
            {bloc.repartitionCouts.map((p, i) => (
              <li key={p.cle} title={titreChiffre(p.montant)}>
                <span className="mzr-pastille" style={{ background: COULEURS[i % COULEURS.length] }} aria-hidden />
                <span>{p.libelle}</span>
                <span className="mzr-repartition__montant">{afficherChiffre(p.montant, true)}</span>
                <span className="mzr-secondaire">{Math.round((100 * Math.max(0, p.montant.valeur)) / total)} %</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {(bloc.statut === 'brouillon' || bloc.statut === 'incomplet' || bloc.avertissements?.length) && (
        <ul className="mzr-vigilance">
          {bloc.statut === 'incomplet' && <li>Bilan incomplet : certaines hypothèses manquent.</li>}
          {bloc.avertissements?.map((a) => <li key={a}>{a}</li>)}
        </ul>
      )}
      <p className="mzr-secondaire">Calculé par le {LIBELLES_MOTEUR[bloc.reference.moteur]}{bloc.reference.calculeLe ? ` · ${new Date(bloc.reference.calculeLe).toLocaleDateString('fr-FR')}` : ''}.</p>
      {detailPossible && <button type="button" className="mzr-lien" onClick={ouvrirDetail}>Bilan promoteur détaillé</button>}
      {bloc.actions && <BarreActions actions={bloc.actions} />}
    </section>
  );
}
