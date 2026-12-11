import { build } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';
const root = resolve(process.argv[2]);
await build({ root, configFile: false, plugins: [react()], logLevel: 'warn', build: { outDir: resolve(root, process.argv[3] ?? 'dist'), emptyOutDir: false, chunkSizeWarningLimit: 99999 } });
console.log('construit', root);
