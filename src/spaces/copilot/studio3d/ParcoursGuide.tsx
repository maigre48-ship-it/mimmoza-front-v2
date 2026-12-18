// src/spaces/copilot/studio3d/ParcoursGuide.tsx
// =============================================================================
// VIS-17 (20/11/2026) — « Votre parcours » : la liste des étapes pour créer des images, un film ou une visite 360°.
//
// 23/11/2026 — LE CHAT EST LA TRAME PRINCIPALE :
//   · CarteParcours   : carte du chat (UNE par conversation, en bas du fil) — TOUTES les étapes, chacune avec sa
//     couleur, son statut, son résumé et son UNIQUE bouton d'action ; sélecteur Images / Film / Visite 360° ; petits
//     réglages de l'étape courante (ou de l'étape dépliée). C'est ici, et seulement ici, qu'on commande.
//     VIS-21 : si la carte d'action de l'étape est déjà dans le fil (devis de mission, brief créatif, devis de rendu),
//     pas de bouton concurrent mais un renvoi vers cette carte.
//   · ParcoursPanneau : récapitulatif EN LECTURE SEULE en tête de l'Espace 3D (mêmes couleurs, mêmes statuts, aucun
//     bouton) : l'Espace 3D illustre et détaille l'étape ouverte depuis le chat.
// Composants minces : statuts, résumés et actions viennent de src/lib/studio/parcours.ts (calculés, jamais déclarés).
// =============================================================================
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Check, ChevronRight, Circle, Loader2, Lock, Minus } from 'lucide-react';
import {
  avancement, COULEURS_ETAPE, LIBELLES_COURTS_ETAPE, LIBELLES_STATUT_ETAPE, LIBELLES_TYPE_PARCOURS, prochaineEtape, TYPES_PARCOURS,
  type ActionParcours, type EtapeParcours, type Parcours, type StatutEtape, type TypeParcours,
} from '../../../lib/studio/parcours.ts';
import './ParcoursGuide.css';
// BIM-04 : onglet « BIM & coût des travaux » (après le volume 3D), écran fourni par l'Espace 3D.
import { ETAPE_BIM, type EtapeBim } from './bim/bimChat';
// UX-IMAGES-1 (défaut n° 5) : étape suivante toujours visible, validation confirmée en clair.
import { etapeSuivante, etapesToutJusteFaites, phraseValidation, statutsDe, type StatutsEtapes } from './etapeSuivante';

export type ActionnerParcours = (etape: EtapeParcours, action: ActionParcours) => void;

function IconeStatut({ statut, numero }: { statut: StatutEtape; numero: number }) {
  // 24/11 : coche BLANCHE (stroke explicite : le dossier de l'Espace 3D force `color: inherit` sur tous ses descendants).
  const icone = statut === 'fait' ? <Check size={13} strokeWidth={3.2} color="#ffffff" className="mz-parcours__coche" />
    : statut === 'en_cours' ? <Loader2 size={13} className="mz-parcours__tourne" />
    : statut === 'bloquee' ? <Lock size={12} />
    : statut === 'facultative' ? <Minus size={13} />
    : null;
  return <span className={`mz-parcours__pastille is-${statut}`} aria-hidden="true">{icone ?? numero}</span>;
}

function SelecteurType({ type, onType }: { type: TypeParcours; onType?: (t: TypeParcours) => void }) {
  if (!onType) return null;
  return <div className="mz-parcours__types" role="radiogroup" aria-label="Ce que vous voulez créer">
    {TYPES_PARCOURS.map((t) => <button key={t} type="button" role="radio" aria-checked={t === type}
      className={t === type ? 'is-actif' : ''} onClick={() => onType(t)}>{LIBELLES_TYPE_PARCOURS[t]}</button>)}
  </div>;
}

const styleEtape = (e: EtapeParcours): CSSProperties => ({ ['--etape' as string]: COULEURS_ETAPE[e.cle] });
const numeroDe = (p: Parcours, cle: EtapeParcours['debloquePar']) => String(p.etapes.find((x) => x.cle === cle)?.numero ?? '');

function TexteEtape({ p, e }: { p: Parcours; e: EtapeParcours }) {
  return <span className="mz-parcours__texte">
    <span className="mz-parcours__titre">{String(e.numero)}. {e.titre} <em>{LIBELLES_STATUT_ETAPE[e.statut]}</em></span>
    <span className="mz-parcours__resume">{e.resume}</span>
    {e.raison && <span className="mz-parcours__raison">{e.raison}{e.debloquePar && e.statut === 'bloquee' ? ` → étape ${numeroDe(p, e.debloquePar)}` : ''}</span>}
  </span>;
}

/**
 * En-tête de l'Espace 3D : une pastille colorée par étape (navigation : quelle étape l'Espace 3D détaille) et le résumé
 * de l'étape AFFICHÉE. Aucune commande du parcours ici (elles sont dans la carte du chat).
 */
export function ParcoursPanneau({ parcours, active, onChoisir, notice, detail, bim }: {
  parcours: Parcours;
  /** Étape détaillée par l'Espace 3D (défaut : la courante). */
  active?: string | null;
  onChoisir?: (cle: EtapeParcours['cle'] | typeof ETAPE_BIM | 'plans') => void;
  /** BIM-04 — étape « BIM & coût des travaux » (onglet après le volume) et son écran ; absente : rien ne change.
   *  BIM-10 — `plans` : étape « Plans d'architecte » (onglet après BIM) et son écran dédié. */
  bim?: { etape: EtapeBim; ecran: ReactNode; plans?: { etape: EtapeBim; ecran: ReactNode } | null } | null;
  /** Retour de la dernière action (en cours, erreur). */
  notice?: string | null;
  /** Détail affiché sous l'étape (ex. carte cadastrale ouverte depuis le chat) ; null : rien. */
  detail?: (e: EtapeParcours) => ReactNode;
}) {
  const e = parcours.etapes.find((x) => x.cle === active) ?? prochaineEtape(parcours) ?? parcours.etapes[0];
  // BIM-10 : onglets BIM et Plans (même rendu) ; « à mettre à jour » quand le modèle a changé depuis le chiffrage.
  const extraActif = bim ? (active === ETAPE_BIM ? { etape: bim.etape, ecran: bim.ecran } : active === 'plans' && bim.plans ? bim.plans : null) : null;
  const statutTexte = (x: EtapeBim) => (x.aRefaire ? 'à mettre à jour' : LIBELLES_STATUT_ETAPE[x.statut]);
  const ongletExtra = (x: EtapeBim, cle: typeof ETAPE_BIM | 'plans') => <button key={cle} type="button" role="tab" aria-selected={active === cle} style={{ ['--etape' as string]: x.couleur }}
    className={`mz-parcours__onglet is-${x.statut}${active === cle ? ' is-actif' : ''}`} title={`${x.titre} — ${statutTexte(x)}`}
    aria-label={`Afficher l’étape ${x.titre}`} onClick={() => onChoisir?.(cle)}>
    <IconeStatut statut={x.statut} numero={0} />
    {/* PANNEAU-PLANS-1 : libellé long (« Plans de principe cotés ») sur deux lignes plutôt que tronqué. */}
    <span className={`mz-parcours__onglet-libelle${x.libelleCourt.length > 12 ? ' mz-parcours__onglet-libelle--long' : ''}`} aria-hidden="true">{x.libelleCourt}{x.aRefaire ? ' ↻' : ''}</span>
  </button>;
  const ongletBim = bim ? <>{ongletExtra(bim.etape, ETAPE_BIM)}{bim.plans ? ongletExtra(bim.plans.etape, 'plans') : null}</> : null;
  const apresVolume = parcours.etapes.some((x) => x.cle === 'volume');
  if (bim && extraActif) {
    return <section className="mz-parcours mz-parcours--recap" aria-label="Étape affichée dans l’Espace 3D" style={{ ['--etape' as string]: extraActif.etape.couleur }}>
      <nav className="mz-parcours__onglets" role="tablist" aria-label="Étapes du parcours">
        {parcours.etapes.map((x) => [<button key={x.cle} type="button" role="tab" aria-selected={false} style={styleEtape(x)}
          className={`mz-parcours__onglet is-${x.statut}`} title={`${String(x.numero)}. ${x.titre} — ${LIBELLES_STATUT_ETAPE[x.statut]}`}
          aria-label={`Afficher l’étape ${String(x.numero)} — ${x.titre}`} onClick={() => onChoisir?.(x.cle)}>
          <IconeStatut statut={x.statut} numero={x.numero} />
          <span className="mz-parcours__onglet-libelle" aria-hidden="true"><b>{String(x.numero)}</b> {LIBELLES_COURTS_ETAPE[x.cle]}</span>
        </button>, x.cle === 'volume' ? ongletBim : null])}
        {!apresVolume && ongletBim}
      </nav>
      <div className={`mz-parcours__etape is-${extraActif.etape.statut} is-courante`}>
        <div className="mz-parcours__ligne"><span className="mz-parcours__texte">
          <span className="mz-parcours__titre">{extraActif.etape.titre} <em>{statutTexte(extraActif.etape)}</em></span>
          <span className="mz-parcours__resume">{extraActif.etape.resume}</span>
          {extraActif.etape.raison && <span className="mz-parcours__raison">{extraActif.etape.raison}</span>}
        </span></div>
        {extraActif.ecran}
      </div>
      {notice && <p className="mz-parcours__notice" role="status">{notice}</p>}
    </section>;
  }
  return <section className="mz-parcours mz-parcours--recap" aria-label="Étape affichée dans l’Espace 3D" style={styleEtape(e)}>
    <nav className="mz-parcours__onglets" role="tablist" aria-label="Étapes du parcours">
      {parcours.etapes.map((x) => <button key={x.cle} type="button" role="tab" aria-selected={x.cle === e.cle} style={styleEtape(x)}
        className={`mz-parcours__onglet is-${x.statut}${x.cle === e.cle ? ' is-actif' : ''}`} title={`${String(x.numero)}. ${x.titre} — ${LIBELLES_STATUT_ETAPE[x.statut]}`}
        aria-label={`Afficher l’étape ${String(x.numero)} — ${x.titre}`} onClick={() => onChoisir?.(x.cle)}>
        <IconeStatut statut={x.statut} numero={x.numero} />
        {/* 24/11 : numéro + libellé court visibles sous chaque pastille (on sait quelle étape est laquelle). */}
        <span className="mz-parcours__onglet-libelle" aria-hidden="true"><b>{String(x.numero)}</b> {LIBELLES_COURTS_ETAPE[x.cle]}</span>
      </button>).flatMap((b, i) => [b, parcours.etapes[i]!.cle === 'volume' ? ongletBim : null])}
      {!apresVolume && ongletBim}
    </nav>
    <div className={`mz-parcours__etape is-${e.statut} is-courante`}>
      <div className="mz-parcours__ligne"><TexteEtape p={parcours} e={e} /></div>
      {detail?.(e)}
    </div>
    {/* UX-IMAGES-1 : le récapitulatif MONTRE l'étape suivante (la commande est dans la carte du chat). */}
    {(() => { const s = etapeSuivante(parcours); return s && s.cle !== e.cle ? <p className="mz-parcours__suivante" role="note">{s.texte} — à lancer depuis la conversation.</p> : null; })()}
    {notice && <p className="mz-parcours__notice" role="status">{notice}</p>}
  </section>;
}

/** Cibles réglées DANS la carte du chat (champ terrain, champs du programme) : le bouton de l'étape les déplie. */
const CIBLES_DANS_LA_CARTE: ReadonlySet<string> = new Set(['terrain', 'programme']);

/** UX-IMAGES-1 : statuts vus par conversation — la carte est remontée sous chaque nouveau message, la mémoire reste. */
const statutsVusParConversation = new Map<string, StatutsEtapes>();

export function CarteParcours({ parcours, onAction, onType, onDetail, reglage, notice, bim, conversationId, libelleDetail }: {
  parcours: Parcours; onAction: ActionnerParcours; onType?: (t: TypeParcours) => void;
  /** UX-IMAGES-1 : conversation (mémoire des statuts d'un montage à l'autre, pour annoncer une validation). */
  conversationId?: string | null;
  /** BIM-10 — étapes « BIM & coût des travaux » et « Plans d'architecte » (éléments <li>), après les étapes du parcours. */
  bim?: ReactNode;
  /** Retour de la dernière action (en cours, erreur), affiché en tête de la carte. */
  notice?: string | null;
  /** Réglage de l'étape (terrain, programme, cible, gamme, fond) ; `ouvert` : déplié à la demande de l'utilisateur. */
  reglage?: (e: EtapeParcours, ouvert: { cle: string; jeton: number } | null) => ReactNode;
  /** Montre l'Espace 3D (récapitulatif et détail). */
  onDetail?: () => void;
  /** CONVERGENCE-3D-1 : libellé du bouton de détail (défaut : « Voir le récapitulatif dans l'Espace 3D »). */
  libelleDetail?: string;
}) {
  const { faites, total } = avancement(parcours);
  const [ouverte, setOuverte] = useState<{ cle: string; jeton: number } | null>(null);
  // UX-IMAGES-1 (défaut n° 5) : la validation qui vient d'aboutir est dite, avec l'étape suivante et son bouton.
  const cleMemoire = `${conversationId ?? 'sans-conversation'}|${parcours.type}`;
  const statutsAvant = useRef<StatutsEtapes | null>(statutsVusParConversation.get(cleMemoire) ?? null);
  const [validation, setValidation] = useState<string | null>(null);
  const empreinteStatuts = parcours.etapes.map((e) => `${e.cle}:${e.statut}`).join('|');
  useEffect(() => {
    const phrase = phraseValidation(etapesToutJusteFaites(statutsAvant.current, parcours), parcours);
    if (phrase) setValidation(phrase);
    statutsAvant.current = statutsDe(parcours);
    statutsVusParConversation.set(cleMemoire, statutsAvant.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [empreinteStatuts, cleMemoire]);
  const suivante = etapeSuivante(parcours);
  const suivanteActionnable = suivante && suivante.etape.statut !== 'bloquee' && !suivante.etape.carteDansLeFil && !CIBLES_DANS_LA_CARTE.has(suivante.etape.action.cible);
  const basculer = (cle: string) => setOuverte((o) => (o?.cle === cle ? null : { cle, jeton: (o?.jeton ?? 0) + 1 }));
  return <aside className="mz-parcours mz-parcours--carte" aria-label="Votre parcours">
    <header className="mz-parcours__tete">
      <div>
        <h3>Votre parcours · {LIBELLES_TYPE_PARCOURS[parcours.type]}</h3>
        <p>{parcours.termine ? 'Tout est fait.' : `${String(faites)} sur ${String(total)} étapes faites`}</p>
      </div>
      <SelecteurType type={parcours.type} onType={onType} />
    </header>
    {notice && <p className="mz-parcours__notice" role="status">{notice}</p>}
    {validation && <p className="mz-parcours__validation" role="status"><Check size={13} aria-hidden="true" /> {validation}</p>}
    {/* Texte seul : UN bouton par étape (celui de l'étape, plus bas, mis en avant) — pas de commande en double. */}
    {suivante && <p className="mz-parcours__suivante" role="note" style={styleEtape(suivante.etape)}>
      <span>{suivante.texte}</span>
      <small>{suivante.etape.carteDansLeFil ?? (suivanteActionnable ? `Bouton « ${suivante.etape.action.libelle} » de l’étape ${String(suivante.numero)}, ci-dessous.` : suivante.etape.raison ?? 'Réglez-la ci-dessous, dans son étape.')}</small>
    </p>}
    <ol className="mz-parcours__liste">
      {parcours.etapes.map((e) => {
        const courante = e.cle === parcours.courante;
        const depliee = ouverte?.cle === e.cle;
        const dansLaCarte = CIBLES_DANS_LA_CARTE.has(e.action.cible);
        // UN bouton par étape : l'action de l'étape ; terrain / programme déjà faits → le bouton déplie le champ ici.
        const actionner = () => { if (dansLaCarte && e.statut === 'fait') basculer(e.cle); else onAction(e, e.action); };
        // Réglages de personnalisation (pour qui, gamme, fond de l'image) : toujours sous leur étape ; terrain et
        // programme : étape courante, ou dépliés par le bouton de l'étape.
        const petit = e.reglage === 'cible' || e.reglage === 'gamme' || e.reglage === 'fond';
        const montrerReglage = e.statut !== 'bloquee' && !!e.reglage && (petit || depliee || (courante && !e.carteDansLeFil));
        return <li key={e.cle} style={styleEtape(e)} className={`mz-parcours__etape is-${e.statut}${courante ? ' is-courante' : ''}`} aria-current={courante ? 'step' : undefined}>
          <div className="mz-parcours__ligne">
            <IconeStatut statut={e.statut} numero={e.numero} />
            <TexteEtape p={parcours} e={e} />
            {e.statut !== 'bloquee' && !e.carteDansLeFil && !(dansLaCarte && e.statut !== 'fait' && montrerReglage) && <span className="mz-parcours__boutons">
              <button type="button" className={`mz-parcours__action${courante ? ' is-primaire' : ''}`} onClick={actionner}
                aria-label={`Étape ${String(e.numero)} — ${e.titre} : ${e.action.libelle}`}>
                {dansLaCarte && depliee ? 'Fermer' : e.action.libelle}{courante && <ChevronRight size={14} aria-hidden="true" />}
              </button>
              {e.actionSecondaire && <button type="button" className="mz-parcours__action" onClick={() => onAction(e, e.actionSecondaire!)}>{e.actionSecondaire.libelle}</button>}
                {e.actionTertiaire && <button type="button" className="mz-parcours__action" onClick={() => onAction(e, e.actionTertiaire!)}>{e.actionTertiaire.libelle}</button>}
            </span>}
          </div>
          {e.carteDansLeFil && e.statut !== 'bloquee' && <p className="mz-parcours__renvoi" role="note">{e.carteDansLeFil}</p>}
          {montrerReglage && reglage?.(e, depliee ? ouverte : null)}
        </li>;
      })}
      {bim}
    </ol>
    {parcours.termine && <p className="mz-parcours__fini"><Circle size={10} aria-hidden="true" /> Toutes les étapes sont faites.</p>}
    {onDetail && <button type="button" className="mz-parcours__detail" onClick={onDetail}>{libelleDetail ?? 'Voir le récapitulatif dans l’Espace 3D'}</button>}
  </aside>;
}
