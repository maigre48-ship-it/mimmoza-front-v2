import { createRoot } from 'react-dom/client';
import { Suspense } from 'react';
import { VisionneuseIfcParesseuse } from '/sessions/rcw-01hsyxoh4txp589jbzx2cf8m/mnt/mimmoza-front-v2/src/spaces/copilot/studio3d/visionneuseIfc';
createRoot(document.getElementById('r')!).render(<Suspense fallback={null}><VisionneuseIfcParesseuse source={{ url: '/essai.ifc' }} lotsInitiaux={['03']} /></Suspense>);
