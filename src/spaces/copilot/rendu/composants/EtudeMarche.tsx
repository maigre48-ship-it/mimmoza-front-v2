// src/spaces/copilot/rendu/composants/EtudeMarche.tsx
// UI-2 — Étude de marché (cahier § 9) : synthèse courte, indicateurs, courbe seulement si au moins 3 points datés,
// comparables dépliables, sources et dates, niveau de confiance. Zéro invention : un indicateur absent n'est pas affiché.
// MARCHE-1 : prix médian ET moyen, neuf / ancien distincts (le neuf absent est DIT absent, jamais estimé), typologies,
// carte des ventes, données manquantes, avertissements (échantillon faible, périmètre élargi), export PDF et Word.
// Les détails (neuf / ancien, typologies, carte, comparables) s'ouvrent à la demande.
import { Fragment, useState } from 'react';
import type { BlocEtudeMarche, Chiffre } from '@shared/conversation/blocs';
import { afficherChiffre, titreChiffre } from '../format';
import { BarreActions, TitreBloc } from './communs';
import { CarteVentes } from './CarteVentes';
import { libelleVentesRetenues } from '../adaptateurs/marche';
// MARCHE-UI-1 : type comparé, périmètre utilisé, élargissements ; « insuffisant » sans chiffre. Absent : rendu d'avant.
// MARCHE-UI-2 : le prix affiché est celui que la sélection retient (périmètre élargi, autre type), dit comme tel.
import {
  affichageSelection, blocPourAffichage, ligneElargieApres, ligneHorsTypeProjet, MOTIF_INSUFFISANT, prixRetenus, syntheseAffichee, typeNeufInsuffisant,
} from '../../../../../supabase/functions/_shared/marche/selectionTypeBloc';

const CONFIANCE: Readonly<Record<BlocEtudeMarche['confiance'], string>> = { elevee: 'Confiance élevée', moyenne: 'Confiance moyenne', faible: 'Confiance faible' };
const dateCourte = (iso: string | null | undefined) => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : null);
const eur = (c: Chiffre | null | undefined) => (c ? afficherChiffre(c) : '—');

function Courbe({ serie }: { serie: NonNullable<BlocEtudeMarche['serie']> }) {
  const L = 320, H = 80, m = 6;
  const vals = serie.map((p) => p.valeur);
  const min = Math.min(...vals), max = Math.max(...vals);
  const x = (i: number) => m + (i * (L - 2 * m)) / Math.max(1, serie.length - 1);
  const y = (v: number) => (max === min ? H / 2 : H - m - ((v - min) * (H - 2 * m)) / (max - min));
  const d = serie.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.valeur).toFixed(1)}`).join(' ');
  const resume = `Évolution du prix au m² de ${serie[0].periode} (${Math.round(serie[0].valeur).toLocaleString('fr-FR')} €) à ${serie[serie.length - 1].periode} (${Math.round(serie[serie.length - 1].valeur).toLocaleString('fr-FR')} €)`;
  return (
    <figure className="mzr-courbe">
      <svg viewBox={`0 0 ${L} ${H}`} role="img" aria-label={resume} preserveAspectRatio="none">
        <path d={d} fill="none" stroke="var(--mpp-accent, #24577D)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      </svg>
      <figcaption className="mzr-secondaire">{serie[0].periode} → {serie[serie.length - 1].periode} (médiane annuelle de l’ancien)</figcaption>
    </figure>
  );
}

type Volet = 'segments' | 'typologies' | 'carte' | 'comparables';

/** `voletInitial` (facultatif) : volet ouvert au premier rendu (contrôles de rendu) ; absent : tous fermés, comme avant. */
export function EtudeMarche({ bloc: blocRecu, voletInitial }: { bloc: BlocEtudeMarche; voletInitial?: Volet }) {
  // MARCHE-UI-1 : sans `selectionType`, `bloc` EST le bloc reçu (même objet) et `selection` est null.
  const bloc = blocPourAffichage(blocRecu);
  const selection = affichageSelection(bloc);
  // MARCHE-UI-2 : sans `selectionType`, `retenus` est null et rien ne change ci-dessous.
  const retenus = prixRetenus(bloc);
  const rNeuf = retenus?.neuf ?? null;
  const rAncien = retenus?.ancien ?? null;
  const synthese = syntheseAffichee(bloc, retenus);
  // Neuf « insuffisant » sans aucune ligne du type du projet : la ligne « tous types » (un autre type) n'est pas son prix.
  const neufInsuffisant = typeNeufInsuffisant(bloc);
  const [volet, setVolet] = useState<Volet | null>(voletInitial ?? null);
  const [export_, setExport] = useState<'pdf' | 'docx' | null>(null);
  const [erreurExport, setErreurExport] = useState<string | null>(null);
  const comps = bloc.comparables ?? [];
  const segs = bloc.segments ?? [];
  // MARCHE-2 : lignes par type (typeBien) ; le prix principal est celui du type de référence, les totaux restent des effectifs.
  const ref = bloc.typeReference;
  const lib = (t?: string) => (t === 'Appartement' ? 'appartements' : t === 'Maison' ? 'maisons' : '');
  const ancien = segs.find((s) => s.segment === 'ancien' && !!ref && s.typeBien === ref) ?? segs.find((s) => s.segment === 'ancien' && !s.typeBien);
  const neuf = segs.find((s) => s.segment === 'neuf' && !!ref && s.typeBien === ref) ?? segs.find((s) => s.segment === 'neuf' && !s.typeBien);
  const autreAncien = ref ? segs.find((s) => s.segment === 'ancien' && !!s.typeBien && s.typeBien !== ref && !!s.mediane) : undefined;
  const suffixeRef = ref ? `, ${lib(ref)}` : '';
  // Ancien retenu sur un périmètre élargi : il remplace le prix principal si c'est le type de référence de l'étude
  // (`ancienElargi`), sinon l'indicateur de l'autre type (`ancienElargiAutre`). Jamais les deux périmètres côte à côte.
  const elargiA = rAncien?.nature === 'perimetre_elargi' ? rAncien : null;
  const ancienElargi = elargiA && (!ref || ref === elargiA.typeRetenu) ? elargiA : null;
  const ancienElargiAutre = elargiA && !ancienElargi ? elargiA : null;
  const typos = bloc.typologies ?? [];
  const avecCarte = !!bloc.carte && bloc.carte.points.length > 0;
  const enrichi = segs.length > 0;
  const basculer = (v: Volet) => setVolet((x) => (x === v ? null : v));
  const exporter = async (format: 'pdf' | 'docx') => {
    setExport(format); setErreurExport(null);
    try {
      const { exporterEtudeMarche } = await import('../export/exporterEtudeMarche');
      await exporterEtudeMarche(format, blocRecu);
    } catch { setErreurExport('Le document n’a pas pu être généré. Réessayez.'); } finally { setExport(null); }
  };
  const volets: [Volet, string, boolean][] = [
    ['segments', 'Neuf et ancien', segs.length > 0],
    ['typologies', `Typologies (${typos.length})`, typos.length > 0],
    ['carte', 'Carte des ventes', avecCarte],
    ['comparables', `${comps.length} ventes comparables`, comps.length > 0],
  ];
  return (
    <section className="mzr-bloc" aria-label={bloc.titre ?? 'Étude de marché'}>
      <TitreBloc>{bloc.titre ?? 'Étude de marché'}{bloc.zone ? ` — ${bloc.zone}` : ''}</TitreBloc>
      {bloc.perimetre && <p className="mzr-secondaire">Périmètre : {bloc.perimetre}</p>}
      {selection && (
        <div className="mzr-selection-type" role="group" aria-label="Type de bien comparé au projet">
          <p className="mzr-secondaire">Type comparé : {selection.typeCompare}{selection.nonDisponible ? ' — détail par type (neuf / ancien, élargissement) non disponible sur cette source' : ''}</p>
          {selection.lignes.length > 0 && (
            <ul className="mzr-selection-type__lignes">{selection.lignes.map((l) => (
              <li key={l.segment} className={l.insuffisant ? 'mzr-selection-type__insuffisant' : undefined}>{l.libelle} : {l.texte}</li>
            ))}</ul>
          )}
          {selection.bandeau.length > 0 && (
            <ul className="mzr-selection-type__bandeau" aria-label="Élargissement des ventes comparées">{selection.bandeau.map((t, i) => <li key={i}>{t}</li>)}</ul>
          )}
        </div>
      )}
      {bloc.avertissements && bloc.avertissements.length > 0 && (
        <ul className="mzr-avertissements" aria-label="Avertissements">{bloc.avertissements.map((a, i) => <li key={i}>{a}</li>)}</ul>
      )}
      {synthese && <p className="mzr-texte">{synthese}</p>}
      <dl className="mzr-kpis">
        {ancienElargi && <div className="mzr-kpi" title={ancienElargi.mediane ? titreChiffre(ancienElargi.mediane) : undefined}><dt>Prix médian — ancien{ancienElargi.suffixe}</dt><dd className="mzr-kpi__valeur">{ancienElargi.mediane ? afficherChiffre(ancienElargi.mediane) : <span className="mzr-absent">Non publié</span>}</dd></div>}
        {!ancienElargi && bloc.prixM2 && <div className="mzr-kpi" title={titreChiffre(bloc.prixM2.chiffre)}><dt>Prix {bloc.prixM2.statistique === 'median' ? 'médian' : 'moyen'}{enrichi ? ` — ancien${suffixeRef}` : ''}{enrichi && ancien ? ` (${ancien.transactions.toLocaleString('fr-FR')} ventes)` : ''}</dt><dd className="mzr-kpi__valeur">{afficherChiffre(bloc.prixM2.chiffre)}</dd></div>}
        {!ancienElargi && ancien?.moyenne && <div className="mzr-kpi" title={titreChiffre(ancien.moyenne)}><dt>Prix moyen — ancien{suffixeRef}</dt><dd className="mzr-kpi__valeur mzr-kpi__valeur--moyen">{afficherChiffre(ancien.moyenne)}</dd></div>}
        {ancienElargiAutre && <div className="mzr-kpi" title={ancienElargiAutre.mediane ? titreChiffre(ancienElargiAutre.mediane) : undefined}><dt>Prix médian — ancien{ancienElargiAutre.suffixe}</dt><dd className="mzr-kpi__valeur mzr-kpi__valeur--moyen">{ancienElargiAutre.mediane ? afficherChiffre(ancienElargiAutre.mediane) : <span className="mzr-absent">Non publié</span>}</dd></div>}
        {!(ancienElargiAutre && autreAncien?.typeBien === ancienElargiAutre.typeRetenu) && autreAncien?.mediane && <div className="mzr-kpi" title={titreChiffre(autreAncien.mediane)}><dt>Prix médian — ancien, {ligneHorsTypeProjet(retenus, autreAncien) ? rAncien!.suffixe.slice(2) : lib(autreAncien.typeBien)}</dt><dd className="mzr-kpi__valeur mzr-kpi__valeur--moyen">{afficherChiffre(autreAncien.mediane)}</dd></div>}
        {bloc.transactions !== null && <div className="mzr-kpi"><dt>{libelleVentesRetenues(bloc)}</dt><dd className="mzr-kpi__valeur">{bloc.transactions.toLocaleString('fr-FR')}</dd></div>}
        {!ancienElargi && bloc.fourchette && <div className="mzr-kpi" title={`${titreChiffre(bloc.fourchette.bas)} — ${titreChiffre(bloc.fourchette.haut)}`}><dt>{bloc.fourchette.nature === 'q1_q3' ? 'Fourchette (1er – 3e quartile)' : 'Fourchette (min – max)'}</dt><dd className="mzr-kpi__valeur mzr-kpi__valeur--moyen">{afficherChiffre(bloc.fourchette.bas)} – {afficherChiffre(bloc.fourchette.haut)}</dd></div>}
        {rNeuf && <div className="mzr-kpi" title={rNeuf.mediane ? titreChiffre(rNeuf.mediane) : undefined}><dt>Prix médian — neuf (VEFA){rNeuf.suffixe}</dt><dd className="mzr-kpi__valeur mzr-kpi__valeur--moyen">{rNeuf.mediane ? afficherChiffre(rNeuf.mediane) : <span className="mzr-absent">Non publié</span>}</dd></div>}
        {!rNeuf && neuf && neufInsuffisant && !neuf.typeBien && neuf.mediane && <div className="mzr-kpi"><dt>Prix médian — neuf (VEFA), {lib(neufInsuffisant)}</dt><dd className="mzr-kpi__valeur mzr-kpi__valeur--moyen"><span className="mzr-absent">Insuffisant — non estimé</span></dd></div>}
        {!rNeuf && neuf && !(neufInsuffisant && !neuf.typeBien && neuf.mediane) && <div className="mzr-kpi" title={neuf.mediane ? titreChiffre(neuf.mediane) : (neuf.motif ?? undefined)}><dt>Prix médian — neuf (VEFA){neuf?.typeBien ? `, ${lib(neuf.typeBien)}` : ''}</dt><dd className="mzr-kpi__valeur mzr-kpi__valeur--moyen">{neuf.mediane ? afficherChiffre(neuf.mediane) : <span className="mzr-absent">{neuf.motif === MOTIF_INSUFFISANT && !!selection ? 'Insuffisant — non estimé' : 'Absent — non estimé'}</span>}</dd></div>}
        {!ancienElargi && bloc.evolution && <div className="mzr-kpi" title={titreChiffre(bloc.evolution.chiffre)}><dt>Évolution ({bloc.evolution.periode})</dt><dd className={`mzr-kpi__valeur${bloc.evolution.chiffre.valeur > 0 ? ' mzr-positif' : bloc.evolution.chiffre.valeur < 0 ? ' mzr-negatif' : ''}`}>{bloc.evolution.chiffre.valeur > 0 ? '+' : ''}{afficherChiffre(bloc.evolution.chiffre)}</dd></div>}
      </dl>
      {!ancienElargi && bloc.serie && bloc.serie.length >= 3 && <Courbe serie={bloc.serie} />}
      <div className="mzr-volets" role="group" aria-label="Détails de l’étude">
        {volets.filter(([, , ok]) => ok).map(([v, libelle]) => (
          <button key={v} type="button" className="mzr-lien" aria-expanded={volet === v} onClick={() => basculer(v)}>{volet === v ? 'Masquer' : 'Voir'} : {libelle}</button>
        ))}
      </div>
      {volet === 'segments' && (
        <div className="mzr-tableau">
          <table>
            <caption className="mzr-visuellement-cache">Neuf et ancien</caption>
            <thead><tr><th scope="col">Segment</th><th scope="col">Ventes</th><th scope="col">Médiane</th><th scope="col">Moyenne</th><th scope="col">Fourchette</th></tr></thead>
            <tbody>{segs.map((s) => {
              const libSeg = `${s.segment === 'neuf' ? 'Neuf (VEFA)' : 'Ancien'}${s.typeBien ? ` — ${lib(s.typeBien)}` : (segs.some((x) => !!x.typeBien) ? ' — tous types' : '')}`;
              const elargie = ligneElargieApres(retenus, s, segs);
              return (
                <Fragment key={`${s.segment}-${s.typeBien ?? 'tous'}`}>
                  <tr><td>{libSeg}{ligneHorsTypeProjet(retenus, s) ? ' — ce n’est pas le type du projet' : ''}</td><td>{s.transactions.toLocaleString('fr-FR')}</td>
                <td>{s.mediane ? eur(s.mediane) : <span className="mzr-absent">{s.motif ?? 'non publiée'}</span>}</td><td>{eur(s.moyenne)}</td>
                <td>{s.fourchette ? `${eur(s.fourchette.bas)} – ${eur(s.fourchette.haut)}` : '—'}</td></tr>
                  {elargie && (
                    <tr className="mzr-ligne-elargie"><td>{s.segment === 'neuf' ? 'Neuf (VEFA)' : 'Ancien'} — {lib(elargie.typeRetenu)} — {elargie.mention} (prix retenu)</td><td>{elargie.transactions !== null ? elargie.transactions.toLocaleString('fr-FR') : '—'}</td>
                      <td>{elargie.mediane ? eur(elargie.mediane) : <span className="mzr-absent">non publiée</span>}</td><td>—</td><td>—</td></tr>
                  )}
                </Fragment>
              );
            })}</tbody>
          </table>
        </div>
      )}
      {volet === 'typologies' && (
        <div className="mzr-tableau">
          <table>
            <caption className="mzr-visuellement-cache">Répartition des typologies</caption>
            <thead><tr><th scope="col">Typologie</th><th scope="col">Ventes</th><th scope="col">Part</th><th scope="col">Médiane</th></tr></thead>
            <tbody>{typos.map((t) => (
              <tr key={t.libelle}><td>{t.libelle}</td><td>{t.transactions.toLocaleString('fr-FR')}</td>
                <td><span className="mzr-barre" style={{ width: `${Math.max(2, t.partPct)}%` }} aria-hidden />{t.partPct.toLocaleString('fr-FR')} %</td>
                <td>{t.mediane ? eur(t.mediane) : <span className="mzr-absent">moins de 5 ventes</span>}</td></tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {volet === 'carte' && bloc.carte && <CarteVentes carte={bloc.carte} />}
      {volet === 'comparables' && (
        <div className="mzr-tableau">
          <table>
            <caption className="mzr-visuellement-cache">Transactions comparables</caption>
            <thead><tr><th scope="col">Date</th>{enrichi && <th scope="col">Segment</th>}<th scope="col">Type</th><th scope="col">Surface</th><th scope="col">Prix / m²</th><th scope="col">Distance</th></tr></thead>
            <tbody>{comps.map((c, i) => (
              <tr key={i}><td>{dateCourte(c.date) ?? '—'}</td>{enrichi && <td>{c.segment === 'neuf' ? 'Neuf' : c.segment === 'ancien' ? 'Ancien' : '—'}</td>}<td>{c.typeLocal ?? '—'}</td>
                <td>{c.surfaceM2 != null ? `${Math.round(c.surfaceM2)} m²` : '—'}</td><td>{Math.round(c.prixM2).toLocaleString('fr-FR')} €</td>
                <td>{c.distanceM != null ? `${c.distanceM} m` : '—'}</td></tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {bloc.manques && bloc.manques.length > 0 && (
        <details className="mzr-manques"><summary>Données manquantes ({bloc.manques.length})</summary>{retenus?.noteManques && <p className="mzr-secondaire">{retenus.noteManques}</p>}<ul>{bloc.manques.map((m, i) => <li key={i}>{m}</li>)}</ul></details>
      )}
      <p className="mzr-secondaire">
        {CONFIANCE[bloc.confiance]} · Sources : {bloc.sources.map((s) => `${s.nom}${s.licence ? `, ${s.licence}` : ''}${s.date ? ` (données jusqu’au ${dateCourte(s.date) ?? s.date})` : ' (date non précisée)'}`).join(' ; ')}
      </p>
      {enrichi && (
        <div className="mzr-actions" role="group" aria-label="Exporter l’étude de marché">
          <button type="button" className="mzr-bouton mzr-bouton--discret" disabled={export_ !== null} onClick={() => { void exporter('pdf'); }}>{export_ === 'pdf' ? 'Génération…' : 'Télécharger l’étude (PDF)'}</button>
          <button type="button" className="mzr-bouton mzr-bouton--discret" disabled={export_ !== null} onClick={() => { void exporter('docx'); }}>{export_ === 'docx' ? 'Génération…' : 'Télécharger l’étude (Word)'}</button>
          {erreurExport && <span role="alert" className="mzr-secondaire">{erreurExport}</span>}
        </div>
      )}
      {bloc.actions && <BarreActions actions={bloc.actions} />}
    </section>
  );
}
