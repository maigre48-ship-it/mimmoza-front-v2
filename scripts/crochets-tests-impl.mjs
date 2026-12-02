// scripts/crochets-tests-impl.mjs — QUALITE-1 : crochets enregistrés par crochets-tests.mjs (voir ce fichier).
import { readFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SUFFIXES = ['.ts', '.tsx', '/index.ts', '/index.tsx'];

export async function resolve(specifier, context, next) {
  try {
    return await next(specifier, context);
  } catch (e) {
    const relatif = specifier.startsWith('./') || specifier.startsWith('../');
    if (!relatif || e?.code !== 'ERR_MODULE_NOT_FOUND' || /\.[cm]?[jt]sx?$/.test(specifier)) throw e;
    for (const s of SUFFIXES) {
      try { return await next(specifier + s, context); } catch { /* suivant */ }
    }
    throw e;
  }
}

let esbuild = null;
async function transformeur() {
  if (!esbuild) {
    const chemin = process.env.ESBUILD_MODULE;
    esbuild = await import(chemin ? pathToFileURL(chemin).href : 'esbuild');
    esbuild = esbuild.transform ? esbuild : esbuild.default;
  }
  return esbuild;
}

export async function load(url, context, next) {
  if (!url.startsWith('file:') || !url.endsWith('.tsx')) return next(url, context);
  const fichier = fileURLToPath(url);
  const source = await readFile(fichier, 'utf8');
  const { code } = await (await transformeur()).transform(source, {
    loader: 'tsx', jsx: 'automatic', format: 'esm', sourcefile: fichier, sourcemap: 'inline',
  });
  return { format: 'module', source: code, shortCircuit: true };
}
