// QUALITE-1 — déclarations minimales de Deno pour vérifier `copilot-chat/index.ts` avec tsc sous Node (Deno absent
// des postes de vérification). Outil de vérification seulement : aucun code de production ne l'importe.
declare namespace Deno {
  function test(nom: string, fn: () => unknown): void;
  function serve(h: (req: Request) => Response | Promise<Response>): void;
  const env: { get(k: string): string | undefined };
  const args: string[];
  function exit(c?: number): never;
  function readTextFile(p: string | URL): Promise<string>;
  function readTextFileSync(p: string | URL): string;
}
// Modules résolus par Deno seulement (paquet JS du Studio, npm: d'unpdf).
declare module '*/importPlans.mjs' { const m: Record<string, unknown>; export = m; }
declare module 'npm:unpdf@1.4.0' {
  // LECTURE-INTEGRATION-1 : getPage / getTextContent (sommaire des pages d'un dossier, import-plans-v1/index.ts).
  export function getDocumentProxy(d: Uint8Array): Promise<{ numPages: number; getPage(n: number): Promise<{ getTextContent(): Promise<{ items: unknown[] }> }> }>;
  export function getResolvedPDFJS(): Promise<unknown>;
}
