// Remplace std/http/server.ts : `serve(handler)` mémorise le handler (globalThis.__bancHandler) sans écouter.
export function serve(handler) { globalThis.__bancHandler = handler; return { finished: Promise.resolve() }; }
