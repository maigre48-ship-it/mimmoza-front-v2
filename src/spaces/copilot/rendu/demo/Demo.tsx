// src/spaces/copilot/rendu/demo/Demo.tsx
// =============================================================================
// UI-2 — Page de DÉMONSTRATION (développement seulement, jamais routée) : chaque composant avec des données
// SYNTHÉTIQUES étiquetées, pour les captures d'écran. Les médias sont des dessins vectoriels générés localement
// (aucune photo, aucun appel au stockage).
// =============================================================================
import { useEffect, useState } from 'react';
import { validerMessageBlocs, type MessageBlocsValide, type RefMedia } from '@shared/conversation/blocs';
import { RenduRiche } from '../RenduRiche';
import { EVENEMENT_WORKSPACE, type CibleWorkspace } from '../workspace';
import { ETIQUETTE_SYNTHETIQUE, MESSAGES_SYNTHETIQUES, svgSynthetique } from './donneesSynthetiques';

async function resoudreSynthetique(ref: RefMedia): Promise<string | null> {
  const nom = ref.chemin.startsWith('synthetique/') ? ref.chemin.slice('synthetique/'.length) : null;
  if (!nom || !nom.endsWith('.svg')) return null;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgSynthetique(nom.replace(/\.svg$/, '')))}`;
}

export function Demo() {
  const [journal, setJournal] = useState<string[]>([]);
  const [largeur, setLargeur] = useState<'ordinateur' | 'mobile'>('ordinateur');
  const [workspace, setWorkspace] = useState(true);
  const noter = (t: string) => setJournal((j) => [t, ...j].slice(0, 6));
  // Simule le workspace de UI-1 : prend la demande et la note (désactivable pour voir les replis).
  useEffect(() => {
    if (!workspace) return;
    const ecoute = (e: Event) => { e.preventDefault(); const c = (e as CustomEvent<CibleWorkspace>).detail; setJournal((j) => [`Workspace : ouvrir ${c.genre} « ${c.titre} » (${c.id})`, ...j].slice(0, 6)); };
    window.addEventListener(EVENEMENT_WORKSPACE, ecoute);
    return () => window.removeEventListener(EVENEMENT_WORKSPACE, ecoute);
  }, [workspace]);
  const rendus = MESSAGES_SYNTHETIQUES.map(({ titre, message }) => ({ titre, r: validerMessageBlocs(JSON.parse(JSON.stringify(message))) }));
  return (
    <main style={{ fontFamily: 'Inter, system-ui, sans-serif', background: '#fff', minHeight: '100vh', padding: 24 }}>
      <header style={{ maxWidth: 1080, margin: '0 auto 16px', display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', justifyContent: 'space-between' }}>
        <div>
          <h1 style={{ fontSize: 22, margin: 0 }}>Composants conversationnels — démonstration</h1>
          <p role="note" style={{ margin: '4px 0 0', color: '#A15C07', fontWeight: 600 }}>{ETIQUETTE_SYNTHETIQUE} · aucune donnée réelle, aucune photo</p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" onClick={() => setLargeur((l) => (l === 'ordinateur' ? 'mobile' : 'ordinateur'))}>Largeur : {largeur}</button>
          <button type="button" onClick={() => setWorkspace((w) => !w)}>Workspace simulé : {workspace ? 'oui' : 'non'}</button>
        </div>
      </header>
      <div style={{ maxWidth: largeur === 'mobile' ? 390 : 1040, margin: '0 auto', display: 'grid', gap: 36 }}>
        {rendus.map(({ titre, r }) => (
          <section key={titre} aria-label={titre} data-demo={titre}>
            <p style={{ fontSize: 12, textTransform: 'none', color: '#777C82', margin: '0 0 4px' }}>Exemple synthétique — {titre}</p>
            {r.ok ? <RenduRiche rendus={[r.message as MessageBlocsValide]} envoyer={(t) => noter(`Envoyé au chat : ${t}`)} resoudreMedia={resoudreSynthetique} /> : <p>Enveloppe refusée : {JSON.stringify(r.erreurs)}</p>}
          </section>
        ))}
      </div>
      <aside aria-live="polite" style={{ position: 'fixed', right: 12, bottom: 12, maxWidth: 420, background: '#F5F6F7', border: '1px solid #E7E9EC', borderRadius: 12, padding: 10, fontSize: 12, whiteSpace: 'pre-wrap' }}>
        <strong>Journal (démonstration)</strong>{journal.map((l, i) => <div key={i}>{l}</div>)}
      </aside>
    </main>
  );
}
