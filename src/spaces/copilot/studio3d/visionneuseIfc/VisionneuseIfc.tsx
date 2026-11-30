// src/spaces/copilot/studio3d/visionneuseIfc/VisionneuseIfc.tsx
//
// BIM-05 — VISIONNEUSE IFC dans le site : vue 3D (orbite, niveau isolé, classes masquées,
// coupe horizontale, couleurs par lot, mesure, capture), arborescence spatiale, propriétés
// (Psets, Qto, classifications, matériaux) et lignes du chiffrage liées à l'élément choisi.
// À charger PARESSEUSEMENT (voir index.ts : `VisionneuseIfcParesseuse`) : three et web-ifc
// ne sont téléchargés qu'à l'ouverture. Sans WebGL : arborescence et propriétés seules.
// Un fichier .ifc peut être déposé sur la visionneuse (ou choisi) pour l'ouvrir.

import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type PointerEvent as EvenementPointeur } from 'react';
import { Box, Camera, ChevronDown, ChevronRight, Construction, Crosshair, Download, EyeOff, FileUp, Focus, Layers, LoaderCircle, Palette, RotateCcw, Ruler, Scissors, TriangleAlert, X } from 'lucide-react';
import type { Chiffrage, CodeLot } from '../../../../lib/bim/contratChiffrage';
import { COMMANDE_INSTALLATION, LIBELLES_ETAPES, ouvrirMaquette, type EtapeOuverture, type MaquetteOuverte, type SourceIfc } from './chargeur';
import type { Refus } from './diagnostic';
import { bornes, mesurer, regrouper, triangles, type Groupe, type Point3, type Rgba } from './geometrie';
import {
  arborescence, cheminVers, classesPresentes, COULEUR_SANS_LOT, couleurClasse, couleurLot, elementsVisibles, euros, FILTRES_INITIAUX, formaterValeur,
  indexerChiffrage, libelleClasse, libelleLot, libelleObjet, LIBELLES_PROVENANCE, liensChiffrage, lotsDesElements, resumerParLot, uniformatDeLElement,
  elementsPhaseChantier, estPhaseChantier, supposition, type Filtres, type NoeudArbre,
} from './maquette';
import { creerMoteur3d, type Moteur3d } from './moteur3d';
// BIM-10 : coupe par niveau, boîte de coupe, mesure accrochée aux sommets, capture légendée, export CSV.
import { accrocherSommet, BOITE_ENTIERE, boiteDepuisParts, csvSelection, hauteursNiveaux, legendeCapture, seuilAccroche, type PartsBoite } from './outilsVue';
import { bandeauSelection, cochesInitiales, NON_CLASSE, surbrillance, tableauLots, type Bandeau, type CleLot, type TableauLots } from './selectionLots';
import type { ObjetIfc } from './types';
import './VisionneuseIfc.css';

export interface VisionneuseIfcProps {
  /** Maquette à ouvrir : URL (signée), fichier choisi par l'utilisateur, ou octets en mémoire. */
  readonly source: SourceIfc;
  /** Chiffrage (contrat `mimmoza-chiffrage` v1) : relie éléments ↔ lignes et montants par lot. */
  readonly chiffrage?: Chiffrage | null;
  /** Bouton « Fermer » affiché si fourni. */
  readonly onFermer?: () => void;
  /** Titre de la carte (défaut « Maquette BIM »). */
  readonly titre?: string;
  /** Lots cochés (surlignés) à l'ouverture, ex. ['03'] après un clic sur « Gros œuvre » dans le chiffrage. */
  readonly lotsInitiaux?: readonly CodeLot[];
  /** BIM-16 — « montre-moi SEULEMENT l'électricité » (chat) : seuls les lots cochés visibles à l'ouverture (« Isoler »). */
  readonly isolerInitial?: boolean;
}

type Etat =
  | { readonly phase: 'chargement'; readonly part: number; readonly etape: EtapeOuverture }
  | { readonly phase: 'refus'; readonly refus: Refus }
  | { readonly phase: 'pret'; readonly ouverte: MaquetteOuverte; readonly numero: number };

const BLANC = (c: Rgba) => c[0] > 0.99 && c[1] > 0.99 && c[2] > 0.99;
const fr = (v: number, d = 2) => v.toLocaleString('fr-FR', { maximumFractionDigits: d });
const rgbCss = (c: readonly number[]) => `rgb(${Math.round(c[0]! * 255)} ${Math.round(c[1]! * 255)} ${Math.round(c[2]! * 255)})`;
const FILTRES_DEPART: Filtres = { ...FILTRES_INITIAUX, classesMasquees: new Set(['IfcSpace']) };
const MAX_FEUILLES = 200;
const FANTOME: Rgba = [0.74, 0.74, 0.78, 0.14];
const COULEUR_NON_CLASSE = [0.93, 0.55, 0.16] as const;

export default function VisionneuseIfc({ source, chiffrage = null, onFermer, titre = 'Maquette BIM', lotsInitiaux, isolerInitial }: VisionneuseIfcProps) {
  const [sourceLocale, setSourceLocale] = useState<SourceIfc | null>(null);
  const sourceActive = sourceLocale ?? source;
  const [etat, setEtat] = useState<Etat>({ phase: 'chargement', part: 0, etape: 'fichier' });
  const [survol, setSurvol] = useState(false);
  const champFichier = useRef<HTMLInputElement>(null);
  const numero = useRef(0);

  useEffect(() => {
    const ctrl = new AbortController();
    let dernier = 0;
    numero.current += 1;
    const n = numero.current;
    // L'état « chargement » est posé par le premier rappel de progression (synchrone).
    void ouvrirMaquette(sourceActive, {
      signal: ctrl.signal,
      progression: (part, etape) => {
        const t = performance.now();
        if (t - dernier < 80 && part < 1) return;
        dernier = t;
        if (!ctrl.signal.aborted) setEtat({ phase: 'chargement', part, etape });
      },
    }).then((r) => {
      if (ctrl.signal.aborted) return;
      setEtat(r.ok ? { phase: 'pret', ouverte: r, numero: n } : { phase: 'refus', refus: r });
    });
    return () => ctrl.abort();
  }, [sourceActive]);

  const ouvrirFichier = useCallback((f: File | undefined | null) => { if (f) setSourceLocale({ fichier: f }); }, []);
  const deposer = (e: DragEvent) => { e.preventDefault(); setSurvol(false); ouvrirFichier(e.dataTransfer.files?.[0]); };

  return (
    <section className={`mzia-ifc${survol ? ' mzia-ifc--survol' : ''}`} aria-label={titre}
      onDragOver={(e) => { e.preventDefault(); setSurvol(true); }} onDragLeave={() => setSurvol(false)} onDrop={deposer}>
      <header className="mzia-ifc__tete">
        <div className="mzia-ifc__titre">
          <Box size={18} aria-hidden />
          <div>
            <h2>{titre}</h2>
            {etat.phase === 'pret' && <p className="mzia-ifc__sous">{resumeEntete(etat.ouverte)}</p>}
          </div>
        </div>
        <div className="mzia-ifc__actions">
          <button type="button" className="mzia-ifc__btn" onClick={() => champFichier.current?.click()} title="Ouvrir un autre fichier IFC (ou déposez-le ici)">
            <FileUp size={15} aria-hidden /> Ouvrir un IFC
          </button>
          <input ref={champFichier} type="file" accept=".ifc,application/x-step,model/ifc" hidden onChange={(e) => { ouvrirFichier(e.target.files?.[0]); e.target.value = ''; }} />
          {onFermer && <button type="button" className="mzia-ifc__btn mzia-ifc__btn--icone" onClick={onFermer} aria-label="Fermer la maquette"><X size={16} aria-hidden /></button>}
        </div>
      </header>
      {etat.phase === 'chargement' && <Chargement part={etat.part} etape={etat.etape} />}
      {etat.phase === 'refus' && <RefusMotive refus={etat.refus} onChoisir={() => champFichier.current?.click()} />}
      {etat.phase === 'pret' && <Explorateur key={etat.numero} ouverte={etat.ouverte} chiffrage={chiffrage} lotsInitiaux={lotsInitiaux} isolerInitial={isolerInitial} />}
    </section>
  );
}

function resumeEntete(o: MaquetteOuverte): string {
  const m = o.maquette;
  const nb = [...m.objets.values()].filter((x) => x.aGeometrie).length;
  return [m.nomFichier, m.schema || o.diagnostic.schema, m.application ?? o.diagnostic.logiciel, `${nb.toLocaleString('fr-FR')} éléments`, `${m.niveaux.length} niveau${m.niveaux.length > 1 ? 'x' : ''}`]
    .filter(Boolean).join(' · ');
}

function Chargement({ part, etape }: { part: number; etape: EtapeOuverture }) {
  return (
    <div className="mzia-ifc__etat" role="status" aria-live="polite">
      <LoaderCircle className="mzia-ifc__tourne" size={22} aria-hidden />
      <p>{LIBELLES_ETAPES[etape]}… {Math.round(part * 100)} %</p>
      <div className="mzia-ifc__barre" aria-hidden><span style={{ width: `${Math.round(part * 100)}%` }} /></div>
    </div>
  );
}

function RefusMotive({ refus, onChoisir }: { refus: Refus; onChoisir: () => void }) {
  return (
    <div className="mzia-ifc__etat mzia-ifc__etat--refus" role="alert">
      <TriangleAlert size={22} aria-hidden />
      <p>{refus.motif === 'lecteur-absent' ? 'Le lecteur IFC n’est pas encore installé sur ce site.' : refus.message}</p>
      {refus.motif === 'lecteur-absent' && <p className="mzia-ifc__doux">Commande à lancer dans le dossier du site : <code>{COMMANDE_INSTALLATION}</code></p>}
      <button type="button" className="mzia-ifc__btn" onClick={onChoisir}><FileUp size={15} aria-hidden /> Choisir un autre fichier .ifc</button>
    </div>
  );
}

/* ───────────────────────────── Explorateur (maquette prête) ───────────────────────────── */

function Explorateur({ ouverte, chiffrage, lotsInitiaux, isolerInitial }: { ouverte: MaquetteOuverte; chiffrage: Chiffrage | null; lotsInitiaux?: readonly CodeLot[]; isolerInitial?: boolean }) {
  const { maquette, morceaux } = ouverte;
  const index = useMemo(() => (chiffrage ? indexerChiffrage(chiffrage) : null), [chiffrage]);
  const lots = useMemo(() => lotsDesElements(maquette, index), [maquette, index]);
  const resume = useMemo(() => resumerParLot(maquette, index, lots), [maquette, index, lots]);
  const tableau = useMemo(() => tableauLots(maquette, lots, chiffrage), [maquette, lots, chiffrage]);
  const arbre = useMemo(() => arborescence(maquette), [maquette]);
  const classes = useMemo(() => classesPresentes(maquette), [maquette]);
  const morceauxParId = useMemo(() => {
    const m = new Map<number, typeof morceaux[number][]>();
    for (const x of morceaux) { const l = m.get(x.id); if (l) l.push(x); else m.set(x.id, [x]); }
    return m;
  }, [morceaux]);
  const bornesTout = useMemo(() => bornes(morceaux), [morceaux]);

  const [filtres, setFiltres] = useState<Filtres>(FILTRES_DEPART);
  const [couleurs, setCouleurs] = useState<'materiaux' | 'lots'>('materiaux');
  const [selection, setSelection] = useState<number | null>(null);
  const [coupe, setCoupe] = useState<{ active: boolean; part: number }>({ active: false, part: 0.6 });
  const [mesure, setMesure] = useState<{ active: boolean; points: Point3[] }>({ active: false, points: [] });
  const [deplies, setDeplies] = useState<Set<string>>(() => new Set(arbreInitial(arbre)));
  const [sansWebgl, setSansWebgl] = useState(false);
  const [coches, setCoches] = useState<ReadonlySet<CleLot>>(() => cochesInitiales(lotsInitiaux));
  const [isolerLots, setIsolerLots] = useState(isolerInitial === true);
  const chantier = useMemo(() => elementsPhaseChantier(maquette), [maquette]);
  const [afficherChantier, setAfficherChantier] = useState(() => cochesInitiales(lotsInitiaux).has('00'));
  const sb = useMemo(() => surbrillance(maquette, lots, coches), [maquette, lots, coches]);
  const bandeau = useMemo(() => bandeauSelection(tableau, coches, chiffrage, sb.surlignes.size), [tableau, coches, chiffrage, sb]);
  // BIM-10 : `lotsInitiaux` RÉAPPLIQUÉS quand ils changent (clic sur un autre lot du tableau), sans relire l'IFC.
  const cleLotsInitiaux = (lotsInitiaux ?? []).join(',');
  // BIM-16 : la demande « isoler » fait partie de la clé (même lots, isolés ou non → réappliqué).
  const cleDemande = `${cleLotsInitiaux}|${isolerInitial === true ? 'isoler' : ''}`;
  const [cleAppliquee, setCleAppliquee] = useState(cleDemande);
  if (cleAppliquee !== cleDemande) {
    // Ajustement pendant le rendu (pas d'effet en cascade) : nouveaux lots demandés → nouvelles cases cochées.
    setCleAppliquee(cleDemande);
    setIsolerLots(isolerInitial === true);
    setCoches(cochesInitiales(cleLotsInitiaux ? cleLotsInitiaux.split(',') : []));
    if (cleLotsInitiaux.split(',').includes('00')) setAfficherChantier(true);
  }
  const tranches = useMemo(() => hauteursNiveaux(maquette, morceaux), [maquette, morceaux]);
  const [coupeNiveau, setCoupeNiveau] = useState<number | null>(null);
  const [boite, setBoite] = useState<{ active: boolean; parts: PartsBoite }>({ active: false, parts: BOITE_ENTIERE });
  const [accroche, setAccroche] = useState(false);

  const visibles = useMemo(() => {
    const v = elementsVisibles(maquette, filtres, lots);
    // Phase chantier (BIM-06) : masquée par défaut, bascule dédiée.
    if (!afficherChantier) for (const id of chantier) v.delete(id);
    if (coches.size === 0 || !isolerLots) return v;
    return new Set([...v].filter((id) => sb.surlignes.has(id)));
  }, [maquette, filtres, lots, coches, isolerLots, sb, chantier, afficherChantier]);
  const groupes = useMemo(() => regrouper(morceaux, (m): Rgba => {
    if (coches.size > 0) {
      // Lots cochés en SURBRILLANCE (couleur du lot), le reste en fantôme gris translucide.
      const cle = sb.lotDe.get(m.id);
      if (cle === undefined) return FANTOME;
      const c = cle === NON_CLASSE ? COULEUR_NON_CLASSE : couleurLot(cle);
      return [c[0], c[1], c[2], 1];
    }
    if (couleurs === 'lots') {
      const l = lots.get(m.id);
      const c = l ? couleurLot(l.lot) : COULEUR_SANS_LOT;
      return [c[0], c[1], c[2], 1];
    }
    if (!BLANC(m.couleur)) return m.couleur;
    const o = maquette.objets.get(m.id);
    const c = couleurClasse(o?.classe ?? '');
    return [c[0], c[1], c[2], o?.classe === 'IfcSpace' ? 0.25 : o?.classe === 'IfcWindow' ? 0.6 : 1];
  }), [morceaux, couleurs, lots, maquette, coches, sb]);

  /* Moteur 3D : créé une fois par maquette, détruit au démontage */
  const hote = useRef<HTMLDivElement>(null);
  const moteur = useRef<Moteur3d | null>(null);
  const groupesPoses = useRef<readonly Groupe[] | null>(null);
  useEffect(() => {
    const el = hote.current;
    if (!el) return;
    const m = creerMoteur3d(el);
    if (!m) { setSansWebgl(true); return; }
    moteur.current = m;
    m.cadrer(bornesTout);
    return () => { moteur.current = null; groupesPoses.current = null; m.detruire(); };
  }, [bornesTout]);

  // Nouveaux groupes (changement de couleurs) : tampons reconstruits ; sinon, seule la visibilité change (indices).
  useEffect(() => {
    const m = moteur.current;
    if (!m) return;
    const vis = (id: number) => visibles.has(id);
    if (groupesPoses.current !== groupes) { m.poserGroupes(groupes, vis); groupesPoses.current = groupes; } else m.poserVisibilite(vis);
  }, [groupes, visibles]);
  useEffect(() => { moteur.current?.poserSelection(selection !== null ? morceauxParId.get(selection) ?? [] : []); }, [selection, morceauxParId]);
  const hauteurCoupe = bornesTout ? bornesTout.min[1] + coupe.part * (bornesTout.max[1] - bornesTout.min[1]) : 0;
  useEffect(() => { moteur.current?.poserCoupe(coupe.active && bornesTout ? hauteurCoupe : null); }, [coupe.active, hauteurCoupe, bornesTout]);
  useEffect(() => { moteur.current?.poserMesure(mesure.points); }, [mesure.points]);
  // Boîte de coupe et/ou coupe par niveau (tranche verticale du niveau dans le repère de la scène).
  const boiteEffective = useMemo(() => {
    if (!bornesTout || (!boite.active && coupeNiveau === null)) return null;
    const marge = 0.01;
    const large = { min: [bornesTout.min[0] - marge, bornesTout.min[1] - marge, bornesTout.min[2] - marge] as const, max: [bornesTout.max[0] + marge, bornesTout.max[1] + marge, bornesTout.max[2] + marge] as const };
    const b = boite.active ? boiteDepuisParts(large, boite.parts) : large;
    const t = coupeNiveau !== null ? tranches.find((x) => x.id === coupeNiveau) : undefined;
    if (!t) return b;
    return { min: [b.min[0], Math.max(b.min[1], t.basY - marge), b.min[2]] as const, max: [b.max[0], Math.min(b.max[1], t.hautY), b.max[2]] as const };
  }, [bornesTout, boite, coupeNiveau, tranches]);
  useEffect(() => { moteur.current?.poserBoite(boiteEffective); }, [boiteEffective]);

  /* Sélection depuis la vue : un clic sans glisser */
  const depart = useRef<{ x: number; y: number } | null>(null);
  const surBas = (e: EvenementPointeur) => { depart.current = { x: e.clientX, y: e.clientY }; };
  const surHaut = (e: EvenementPointeur) => {
    const d = depart.current;
    depart.current = null;
    if (!d || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 5 || !moteur.current) return;
    const t = moteur.current.toucher(e.clientX, e.clientY);
    if (mesure.active) {
      if (t.point) {
        // Mesure fiable : le point cliqué est accroché au sommet le plus proche de l'élément touché.
        const a = t.id !== null ? accrocherSommet(morceauxParId.get(t.id) ?? [], t.point, seuilAccroche(moteur.current.distanceCible())) : { point: t.point, accroche: false };
        setAccroche(a.accroche);
        setMesure((m) => ({ active: true, points: m.points.length >= 2 ? [a.point] : [...m.points, a.point] }));
      }
      return;
    }
    choisir(t.id);
  };
  const choisir = (id: number | null) => {
    setSelection(id);
    if (id !== null) setDeplies((s) => new Set([...s, ...cheminVers(arbre, id)]));
  };

  const recadrer = () => moteur.current?.cadrer(bornes(morceaux, (id) => visibles.has(id)) ?? bornesTout);
  const capturer = () => {
    const url = moteur.current?.capture(chiffrage || coches.size ? legendeCapture(tableau, coches, couleurLot, `${maquette.nomFichier ?? 'Maquette BIM'} — lots de travaux`) : null);
    if (!url) return;
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(maquette.nomFichier ?? 'maquette').replace(/\.ifc$/i, '')}-capture.png`;
    a.click();
  };
  const toutAfficher = () => { setFiltres(FILTRES_DEPART); setCoupe((c) => ({ ...c, active: false })); setCoupeNiveau(null); setBoite({ active: false, parts: BOITE_ENTIERE }); };
  // Export CSV : lots cochés (éléments surlignés + lots sans 3D), sinon l'élément choisi, sinon les éléments affichés.
  const exporterCsv = () => {
    const ids = coches.size > 0 ? sb.surlignes : selection !== null ? [selection] : visibles;
    const sans3d = coches.size > 0 ? tableau.lignes.filter((l) => coches.has(l.lot) && !l.avec3d).map((l) => l.lot) : [];
    const blob = new Blob([csvSelection(maquette, ids, lots, index, sans3d)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(maquette.nomFichier ?? 'maquette').replace(/\.ifc$/i, '')}-selection.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };
  const partBoite = (axe: 'x' | 'y' | 'z', k: 0 | 1, v: number) => setBoite((b) => {
    const p = [...b.parts[axe]] as [number, number];
    p[k] = v;
    return { active: true, parts: { ...b.parts, [axe]: p } };
  });
  const isoler = (ids: readonly number[]) => setFiltres((f) => ({ ...f, isoles: new Set(ids), niveau: null, lot: null }));
  const objetChoisi = selection !== null ? maquette.objets.get(selection) ?? null : null;
  const m = mesure.points.length === 2 ? mesurer(mesure.points[0]!, mesure.points[1]!) : null;
  const filtrage = filtres.niveau !== null || filtres.lot !== null || filtres.isoles !== null || filtres.masques.size > 0 || filtres.classesMasquees.size !== 1 || !filtres.classesMasquees.has('IfcSpace');

  return (
    <div className="mzia-ifc__corps">
      <aside className="mzia-ifc__panneau mzia-ifc__panneau--arbre" aria-label="Arborescence de la maquette">
        <PanneauLots tableau={tableau} coches={coches} setCoches={setCoches} onCocheChantier={() => { if (chantier.size > 0) setAfficherChantier(true); }} isoler={isolerLots} setIsoler={setIsolerLots} avecChiffrage={!!chiffrage} idsOrphelins={resume.idsOrphelins.length} />
        <h3 className="mzia-ifc__h3-arbre">Arborescence</h3>
        <ul className="mzia-ifc__arbre" role="tree">
          {arbre.map((n) => <Noeud key={n.cle} n={n} deplies={deplies} setDeplies={setDeplies} selection={selection} onChoisir={choisir} onIsoler={isoler} />)}
        </ul>
        {maquette.avertissements.length > 0 && <ul className="mzia-ifc__avert">{maquette.avertissements.map((a) => <li key={a}>{a}</li>)}</ul>}
      </aside>

      <div className="mzia-ifc__vue">
        <BandeauLots b={bandeau} chiffrage={chiffrage} total={tableau.totalHT} />
        <div className="mzia-ifc__outils" role="toolbar" aria-label="Outils de la vue 3D">
          <label className="mzia-ifc__champ">Niveau
            <select value={filtres.niveau ?? ''} onChange={(e) => setFiltres((f) => ({ ...f, niveau: e.target.value === '' ? null : Number(e.target.value), isoles: null }))}>
              <option value="">Tous</option>
              {maquette.niveaux.map((n) => <option key={n.id} value={n.id}>{n.nom}{n.elevationM !== null ? ` (${fr(n.elevationM)} m)` : ''}</option>)}
            </select>
          </label>
          <details className="mzia-ifc__menu">
            <summary><EyeOff size={14} aria-hidden /> Classes</summary>
            <div className="mzia-ifc__menu-liste">
              {classes.map((c) => (
                <label key={c.classe}>
                  <input type="checkbox" checked={!filtres.classesMasquees.has(c.classe)} onChange={(e) => setFiltres((f) => {
                    const s = new Set(f.classesMasquees);
                    if (e.target.checked) s.delete(c.classe); else s.add(c.classe);
                    return { ...f, classesMasquees: s };
                  })} /> {c.libelle} <span className="mzia-ifc__doux">({c.nombre})</span>
                </label>
              ))}
            </div>
          </details>
          <button type="button" className={`mzia-ifc__btn${couleurs === 'lots' ? ' is-actif' : ''}`} aria-pressed={couleurs === 'lots'} disabled={coches.size > 0} title={coches.size > 0 ? 'Les lots cochés sont déjà en couleur' : 'Colorer chaque élément selon son lot'} onClick={() => setCouleurs((c) => (c === 'lots' ? 'materiaux' : 'lots'))}>
            <Palette size={14} aria-hidden /> Couleurs par lot
          </button>
          <span className="mzia-ifc__coupe">
            <button type="button" className={`mzia-ifc__btn${coupe.active ? ' is-actif' : ''}`} aria-pressed={coupe.active} onClick={() => setCoupe((c) => ({ ...c, active: !c.active }))}>
              <Scissors size={14} aria-hidden /> Coupe
            </button>
            {coupe.active && <input type="range" min={0} max={1} step={0.005} value={coupe.part} aria-label="Hauteur de la coupe horizontale"
              onChange={(e) => setCoupe({ active: true, part: Number(e.target.value) })} />}
          </span>
          {tranches.length > 0 && <label className="mzia-ifc__champ" title="N’afficher que la tranche d’un niveau (coupe au-dessus et au-dessous)"><Layers size={14} aria-hidden /> Coupe niveau
            <select value={coupeNiveau ?? ''} onChange={(e) => setCoupeNiveau(e.target.value === '' ? null : Number(e.target.value))}>
              <option value="">Aucune</option>
              {tranches.map((t) => <option key={t.id} value={t.id}>{t.nom}</option>)}
            </select>
          </label>}
          <details className="mzia-ifc__menu" open={boite.active || undefined}>
            <summary onClick={(e) => { e.preventDefault(); setBoite((b) => ({ active: !b.active, parts: b.parts })); }} aria-pressed={boite.active}><Box size={14} aria-hidden /> Boîte de coupe</summary>
            {boite.active && <div className="mzia-ifc__menu-liste">
              {(['x', 'y', 'z'] as const).map((axe) => <label key={axe}>{axe === 'y' ? 'Hauteur' : axe === 'x' ? 'Largeur' : 'Profondeur'}
                <input type="range" min={0} max={1} step={0.01} value={boite.parts[axe][0]} aria-label={`Boîte de coupe ${axe} minimum`} onChange={(e) => partBoite(axe, 0, Number(e.target.value))} />
                <input type="range" min={0} max={1} step={0.01} value={boite.parts[axe][1]} aria-label={`Boîte de coupe ${axe} maximum`} onChange={(e) => partBoite(axe, 1, Number(e.target.value))} />
              </label>)}
              <button type="button" className="mzia-ifc__btn" onClick={() => setBoite({ active: true, parts: BOITE_ENTIERE })}>Réinitialiser la boîte</button>
            </div>}
          </details>
          <button type="button" className={`mzia-ifc__btn${mesure.active ? ' is-actif' : ''}`} aria-pressed={mesure.active} onClick={() => setMesure((x) => ({ active: !x.active, points: [] }))}>
            <Ruler size={14} aria-hidden /> Mesurer
          </button>
          {chantier.size > 0 && (
            <button type="button" className={`mzia-ifc__btn${afficherChantier ? ' is-actif' : ''}`} aria-pressed={afficherChantier} onClick={() => setAfficherChantier((x) => !x)}
              title={`${chantier.size} élément(s) de la phase chantier (installations provisoires)`}>
              <Construction size={14} aria-hidden /> Phase chantier
            </button>
          )}
          <button type="button" className="mzia-ifc__btn" onClick={recadrer}><Focus size={14} aria-hidden /> Recentrer</button>
          <button type="button" className="mzia-ifc__btn" onClick={capturer} disabled={sansWebgl} title="Image PNG de la vue, avec la légende des lots et leurs montants"><Camera size={14} aria-hidden /> Capture</button>
          <button type="button" className="mzia-ifc__btn" onClick={exporterCsv} title="Tableur (CSV) de la sélection : éléments, lots, lignes du chiffrage, montants"><Download size={14} aria-hidden /> Export CSV</button>
          {filtrage && <button type="button" className="mzia-ifc__btn" onClick={toutAfficher}><RotateCcw size={14} aria-hidden /> Tout afficher</button>}
        </div>
        <div className={`mzia-ifc__scene${mesure.active ? ' is-mesure' : ''}`} ref={hote} onPointerDown={surBas} onPointerUp={surHaut}>
          {sansWebgl && <p className="mzia-ifc__sans3d">Vue 3D indisponible sur cet appareil (WebGL désactivé). L’arborescence et les propriétés restent consultables.</p>}
        </div>
        <p className="mzia-ifc__pied">
          {mesure.active
            ? (m ? <>Distance : <strong>{fr(m.totale)} m</strong> (horizontale {fr(m.horizontale)} m, verticale {fr(m.verticale)} m){accroche ? ' · accrochée aux sommets' : ''} — cliquez à nouveau pour une autre mesure.</>
              : <><Crosshair size={13} aria-hidden /> Cliquez deux points de la maquette.</>)
            : <>{visibles.size.toLocaleString('fr-FR')} élément(s) affiché(s) · {Math.round(triangles(morceaux)).toLocaleString('fr-FR')} triangles · {groupes.length} maillage(s) fusionné(s){ouverte.mesures ? ` · lu en ${fr(ouverte.dureeMs / 1000, 1)} s (${ouverte.fil === 'worker' ? 'en arrière-plan' : 'fil principal'})` : ''}{maquette.unites.longueur !== 'm' ? ` · unités du fichier : ${maquette.unites.longueur}, affichées en m` : ''} · glisser : tourner, clic droit : déplacer, molette : zoom.</>}
          {coupe.active && bornesTout && <> · coupe à {fr(hauteurCoupe - bornesTout.min[1])} m du bas</>}
        </p>
      </div>

      <aside className="mzia-ifc__panneau mzia-ifc__panneau--props" aria-label="Propriétés de l’élément choisi">
        {objetChoisi
          ? <Proprietes o={objetChoisi} index={index} lots={lots} chiffrage={chiffrage} onMasquer={() => { setFiltres((f) => ({ ...f, masques: new Set([...f.masques, objetChoisi.id]) })); setSelection(null); }}
            onIsoler={() => isoler([objetChoisi.id])} onRecentrer={() => moteur.current?.cadrer(bornes(morceauxParId.get(objetChoisi.id) ?? []))} />
          : <p className="mzia-ifc__doux">Cliquez un élément dans la vue ou dans l’arborescence pour voir ses propriétés, ses quantités, son lot et les lignes du chiffrage qui en viennent.</p>}
      </aside>
    </div>
  );
}

function arbreInitial(arbre: readonly NoeudArbre[]): string[] {
  const res: string[] = [];
  const parcourir = (n: NoeudArbre, p: number) => {
    if (p > 2 || n.genre === 'groupe') return;
    res.push(n.cle);
    n.enfants.forEach((e) => parcourir(e, p + 1));
  };
  arbre.forEach((n) => parcourir(n, 0));
  return res;
}

interface PropsNoeud {
  n: NoeudArbre; deplies: ReadonlySet<string>; setDeplies: (f: (s: Set<string>) => Set<string>) => void;
  selection: number | null; onChoisir: (id: number | null) => void; onIsoler: (ids: readonly number[]) => void;
}
function Noeud({ n, deplies, setDeplies, selection, onChoisir, onIsoler }: PropsNoeud) {
  const ouvert = deplies.has(n.cle);
  const basculer = () => setDeplies((s) => { const t = new Set(s); if (t.has(n.cle)) t.delete(n.cle); else t.add(n.cle); return t; });
  const enfants = ouvert ? n.enfants.slice(0, MAX_FEUILLES) : [];
  return (
    <li role="treeitem" aria-expanded={n.enfants.length ? ouvert : undefined} aria-selected={n.id !== null && n.id === selection}>
      <div className={`mzia-ifc__ligne${n.id !== null && n.id === selection ? ' is-choisi' : ''}`}>
        {n.enfants.length > 0
          ? <button type="button" className="mzia-ifc__plier" onClick={basculer} aria-label={ouvert ? 'Replier' : 'Déplier'}>{ouvert ? <ChevronDown size={13} /> : <ChevronRight size={13} />}</button>
          : <span className="mzia-ifc__plier" />}
        <button type="button" className="mzia-ifc__nom" onClick={() => (n.id !== null ? onChoisir(n.id) : basculer())} title={n.classe}>{n.libelle}</button>
        {n.elements.length > 0 && n.enfants.length > 0 && <button type="button" className="mzia-ifc__isoler" onClick={() => onIsoler(n.elements)} title="N’afficher que cette partie">Isoler</button>}
      </div>
      {enfants.length > 0 && (
        <ul role="group">
          {enfants.map((e) => <Noeud key={e.cle} n={e} deplies={deplies} setDeplies={setDeplies} selection={selection} onChoisir={onChoisir} onIsoler={onIsoler} />)}
          {n.enfants.length > MAX_FEUILLES && <li className="mzia-ifc__doux">… et {n.enfants.length - MAX_FEUILLES} autres (utilisez les filtres)</li>}
        </ul>
      )}
    </li>
  );
}

function PanneauLots({ tableau, coches, setCoches, onCocheChantier, isoler, setIsoler, avecChiffrage, idsOrphelins }: {
  tableau: TableauLots; onCocheChantier: () => void; coches: ReadonlySet<CleLot>; setCoches: (f: (s: ReadonlySet<CleLot>) => ReadonlySet<CleLot>) => void;
  isoler: boolean; setIsoler: (v: boolean) => void; avecChiffrage: boolean; idsOrphelins: number;
}) {
  const basculer = (c: CleLot) => {
    // Cocher « 00 Installation de chantier » fait apparaître la phase chantier (masquée par défaut).
    if (c === '00' && !coches.has(c)) onCocheChantier();
    setCoches((s) => { const t = new Set(s); if (t.has(c)) t.delete(c); else t.add(c); return t; });
  };
  const supposes = tableau.lignes.some((l) => l.elementsSupposes > 0);
  return (
    <div className="mzia-ifc__lots">
      <div className="mzia-ifc__lots-tete">
        <h3>Lots de travaux</h3>
        <span>
          <button type="button" onClick={() => setCoches(() => new Set(tableau.lignes.map((l) => l.lot)))}>Tous</button>
          <button type="button" onClick={() => setCoches(() => new Set())} disabled={coches.size === 0}>Aucun</button>
        </span>
      </div>
      <div className="mzia-ifc__bascule" role="radiogroup" aria-label="Affichage des autres éléments">
        <button type="button" role="radio" aria-checked={!isoler} className={!isoler ? 'is-actif' : undefined} onClick={() => setIsoler(false)}>Autres en fantôme</button>
        <button type="button" role="radio" aria-checked={isoler} className={isoler ? 'is-actif' : undefined} onClick={() => setIsoler(true)}>Isoler</button>
      </div>
      <ul className="mzia-ifc__lots-liste">
        {tableau.lignes.map((l) => (
          <li key={l.lot} className={coches.has(l.lot) ? 'is-actif' : undefined}>
            <label>
              <input type="checkbox" checked={coches.has(l.lot)} onChange={() => basculer(l.lot)} />
              <i style={{ background: rgbCss(couleurLot(l.lot)) }} aria-hidden />
              <span className="mzia-ifc__lot-nom">{l.lot} · {l.libelle}
                <small>{l.avec3d ? `${l.elements} élément${l.elements > 1 ? 's' : ''}${l.elementsSupposes ? ` (dont ${l.elementsSupposes} supposé${l.elementsSupposes > 1 ? 's' : ''})` : ''}` : 'sans représentation 3D'}</small>
              </span>
              {avecChiffrage && <span className="mzia-ifc__lot-montant">{l.montantHT !== null ? <>{euros(l.montantHT)}<small>{l.part !== null ? `${fr(l.part * 100, 1)} %` : ''}</small></> : <small>non chiffré</small>}</span>}
            </label>
          </li>
        ))}
        <li className={coches.has(NON_CLASSE) ? 'is-actif' : undefined}>
          <label>
            <input type="checkbox" checked={coches.has(NON_CLASSE)} onChange={() => basculer(NON_CLASSE)} disabled={tableau.nonClasses === 0} />
            <i style={{ background: rgbCss(COULEUR_NON_CLASSE) }} aria-hidden />
            <span className="mzia-ifc__lot-nom">Non classé<small>{tableau.nonClasses} élément{tableau.nonClasses > 1 ? 's' : ''} sans lot connu</small></span>
          </label>
        </li>
      </ul>
      {supposes && <p className="mzia-ifc__doux">« Supposé » : lot déduit de la classe IFC faute de classification, ou élément dérivé d’une règle / réseau à confirmer.</p>}
      {!avecChiffrage && <p className="mzia-ifc__doux">Aucun chiffrage fourni : montants indisponibles.</p>}
      {idsOrphelins > 0 && <p className="mzia-ifc__avert">{idsOrphelins} ligne(s) citée(s) par la maquette absente(s) du chiffrage affiché (autre version ?).</p>}
    </div>
  );
}

function BandeauLots({ b, chiffrage, total }: { b: Bandeau; chiffrage: Chiffrage | null; total: number | null }) {
  if (b.nombreLots === 0 && !b.nonClassesCoches) {
    return (
      <div className="mzia-ifc__bandeau" aria-live="polite">
        <span>Cochez un ou plusieurs lots pour les voir en surbrillance et afficher leur montant.</span>
        {total !== null && chiffrage && <span className="mzia-ifc__doux">Chiffrage total : <b>{euros(total)}</b> · estimation ±{fr(chiffrage.precision * 100, 0)} %</span>}
      </div>
    );
  }
  return (
    <div className="mzia-ifc__bandeau is-actif" aria-live="polite">
      <span className="mzia-ifc__bandeau-total">
        {b.totalHT !== null ? <><b>{euros(b.totalHT)}</b>{b.totalTTC !== null && <span> · {Math.round(b.totalTTC).toLocaleString('fr-FR')} € TTC (hors aléas)</span>}</> : <span>Aucun chiffrage fourni : montant indisponible</span>}
      </span>
      <span className="mzia-ifc__doux">
        {b.nombreLots} lot{b.nombreLots > 1 ? 's' : ''}{b.nonClassesCoches ? ' + non classés' : ''} · {b.elements} élément{b.elements > 1 ? 's' : ''} 3D
        {b.part !== null && <> · {fr(b.part * 100, 1)} % du total</>}
        {b.parM2SDP !== null && <> · {Math.round(b.parM2SDP).toLocaleString('fr-FR')} € HT/m² SDP</>}
        {b.precision !== null && <> · estimation ±{fr(b.precision * 100, 0)} %</>}
      </span>
      {b.lotsSans3d.length > 0 && <span className="mzia-ifc__bandeau-note">Lot{b.lotsSans3d.length > 1 ? 's' : ''} sans représentation 3D (montant seul) : {b.lotsSans3d.map((l) => `${l} ${libelleLot(l)}`).join(', ')}</span>}
      {b.lotsNonChiffres.length > 0 && <span className="mzia-ifc__bandeau-note">Non chiffré{b.lotsNonChiffres.length > 1 ? 's' : ''} : {b.lotsNonChiffres.join(', ')}</span>}
    </div>
  );
}

function Proprietes({ o, index, lots, chiffrage, onMasquer, onIsoler, onRecentrer }: {
  o: ObjetIfc; index: ReturnType<typeof indexerChiffrage> | null; lots: ReturnType<typeof lotsDesElements>; chiffrage: Chiffrage | null; onMasquer: () => void; onIsoler: () => void; onRecentrer: () => void;
}) {
  const lot = lots.get(o.id);
  const uni = uniformatDeLElement(o, index);
  const liens = liensChiffrage(o, index);
  const sup = supposition(o);
  const totalLot = lot && chiffrage ? chiffrage.lots.find((t) => t.lot === lot.lot) ?? null : null;
  const qto = o.jeux.filter((j) => j.genre === 'qto');
  const psets = o.jeux.filter((j) => j.genre === 'pset');
  return (
    <div className="mzia-ifc__props">
      <h3>{libelleObjet(o)}</h3>
      <p className="mzia-ifc__doux">{libelleClasse(o.classe)} · {o.classe}{o.nomType ? ` · type ${o.nomType}` : ''}</p>
      {o.aGeometrie && (
        <div className="mzia-ifc__props-actions">
          <button type="button" className="mzia-ifc__btn" onClick={onRecentrer}><Focus size={13} aria-hidden /> Recentrer</button>
          <button type="button" className="mzia-ifc__btn" onClick={onIsoler}>Isoler</button>
          <button type="button" className="mzia-ifc__btn" onClick={onMasquer}><EyeOff size={13} aria-hidden /> Masquer</button>
        </div>
      )}
      {sup && <p className="mzia-ifc__avert"><b>Supposé, à confirmer</b>{sup.origine === 'derive' ? ' — élément dérivé d’une règle, pas relevé' : ''}{sup.hypothese ? ` : ${sup.hypothese}` : ''}</p>}
      {estPhaseChantier(o) && <p className="mzia-ifc__doux">Fait partie de la phase chantier (installation provisoire).</p>}
      <dl className="mzia-ifc__dl">
        <dt>Lot</dt><dd>{lot ? <>{lot.lot} · {libelleLot(lot.lot)} <span className="mzia-ifc__doux">({LIBELLES_PROVENANCE[lot.provenance]})</span></> : '—'}</dd>
        {lot && chiffrage && <><dt>Montant du lot</dt><dd>{totalLot ? <b>{euros(totalLot.montantHT)}</b> : 'lot non chiffré'}</dd></>}
        <dt>Uniformat</dt><dd>{uni ?? '—'}</dd>
        {o.globalId && <><dt>GlobalId</dt><dd className="mzia-ifc__mono">{o.globalId}</dd></>}
        {o.tag && <><dt>Repère</dt><dd className="mzia-ifc__mono">{o.tag}</dd></>}
        {o.description && <><dt>Description</dt><dd>{o.description}</dd></>}
        {o.materiaux.length > 0 && <><dt>Matériaux</dt><dd>{o.materiaux.join(' ; ')}</dd></>}
      </dl>

      <h4>Chiffrage</h4>
      {liens.liens.length > 0 ? (
        <ul className="mzia-ifc__chiffrage">
          {liens.liens.map(({ ligne: l, par }) => (
            <li key={l.id}>
              <strong>{l.designation}</strong>
              <span>{fr(l.quantite)} {l.unite} × {fr(l.prixUnitaireHT)} € = <b>{euros(l.montantHT)}</b></span>
              <span className="mzia-ifc__doux">{l.id} · quantité {l.source === 'mesure' ? 'mesurée' : l.source === 'estime' ? 'estimée' : 'saisie'} · {par === 'pset' ? 'citée par la maquette' : 'la ligne cite cet élément'}</span>
            </li>
          ))}
        </ul>
      ) : <p className="mzia-ifc__doux">{index ? 'Aucune ligne du chiffrage n’est reliée à cet élément.' : 'Aucun chiffrage fourni à la visionneuse.'}</p>}
      {liens.orphelins.length > 0 && <p className={index ? 'mzia-ifc__avert' : 'mzia-ifc__doux'}>Lignes citées par la maquette{index ? ' introuvables dans ce chiffrage' : ''} : <span className="mzia-ifc__mono">{liens.orphelins.join(', ')}</span></p>}

      {o.classifications.length > 0 && <>
        <h4>Classifications</h4>
        <ul className="mzia-ifc__liste">{o.classifications.map((c, i) => <li key={i}>{c.systeme}{c.edition ? ` ${c.edition}` : ''} : <b>{c.code || '—'}</b>{c.libelle ? ` ${c.libelle}` : ''}{c.depuisType ? ' (du type)' : ''}</li>)}</ul>
      </>}
      {qto.length > 0 && <h4>Quantités</h4>}
      {qto.map((j, i) => <Jeu key={`q${i}`} j={j} ouvert />)}
      {psets.length > 0 && <h4>Propriétés</h4>}
      {psets.map((j, i) => <Jeu key={`p${i}`} j={j} ouvert={j.nom === 'Pset_Mimmoza'} />)}
      {o.jeux.length === 0 && <p className="mzia-ifc__doux">Aucun jeu de propriétés sur cet objet.</p>}
    </div>
  );
}

function Jeu({ j, ouvert }: { j: ObjetIfc['jeux'][number]; ouvert?: boolean }) {
  return (
    <details className="mzia-ifc__jeu" open={ouvert}>
      <summary>{j.nom}{j.depuisType ? ' (du type)' : ''} <span className="mzia-ifc__doux">({j.proprietes.length})</span></summary>
      <dl className="mzia-ifc__dl">
        {j.proprietes.map((p, i) => <div key={i}><dt>{p.nom}</dt><dd>{formaterValeur(p.valeur, p.unite)}</dd></div>)}
      </dl>
    </details>
  );
}
