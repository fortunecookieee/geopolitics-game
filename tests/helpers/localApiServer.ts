import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";

// TEST HELPER: serves the REAL route files over local HTTP, so a script can talk to them the way a browser would.
// Nothing here is mocked: the routes use the real wiring (app/api/_lib/compose.ts), which is pointed at the emulators
// by the environment that `firebase emulators:exec` sets. Used only by the emulator tests.

type Handler = (request: Request, context: { params: Promise<{ id: string }> }) => Promise<Response>;
type Module = Record<string, Handler | unknown>;

const ROUTES: { pattern: RegExp; load: () => Promise<Module> }[] = [
  { pattern: /^\/api\/games$/, load: () => import("@/app/api/games/route") },
  { pattern: /^\/api\/games\/([^/]+)$/, load: () => import("@/app/api/games/[id]/route") },
  { pattern: /^\/api\/games\/([^/]+)\/events$/, load: () => import("@/app/api/games/[id]/events/route") },
  { pattern: /^\/api\/games\/([^/]+)\/advance$/, load: () => import("@/app/api/games/[id]/advance/route") },
  { pattern: /^\/api\/games\/([^/]+)\/reinforce$/, load: () => import("@/app/api/games/[id]/reinforce/route") },
  { pattern: /^\/api\/games\/([^/]+)\/transfer$/, load: () => import("@/app/api/games/[id]/transfer/route") },
  { pattern: /^\/api\/games\/([^/]+)\/attack\/start$/, load: () => import("@/app/api/games/[id]/attack/start/route") },
  { pattern: /^\/api\/games\/([^/]+)\/attack\/roll$/, load: () => import("@/app/api/games/[id]/attack/roll/route") },
  { pattern: /^\/api\/games\/([^/]+)\/attack\/stop$/, load: () => import("@/app/api/games/[id]/attack/stop/route") },
  { pattern: /^\/api\/games\/([^/]+)\/conquest$/, load: () => import("@/app/api/games/[id]/conquest/route") },
  { pattern: /^\/api\/games\/([^/]+)\/skip$/, load: () => import("@/app/api/games/[id]/skip/route") },
];

export interface LocalApi {
  url: string;
  close(): Promise<void>;
}

/** `tamper` may replace an answer (to prove the smoke script notices a broken API). */
export async function startLocalApi(options: { tamper?: (request: Request, response: Response) => Promise<Response> | Response } = {}): Promise<LocalApi> {
  const server: Server = createServer(async (incoming: IncomingMessage, outgoing) => {
    try {
      const chunks: Buffer[] = [];
      for await (const chunk of incoming) chunks.push(chunk as Buffer);
      const body = Buffer.concat(chunks);
      const url = new URL(incoming.url ?? "/", "http://127.0.0.1");
      const method = (incoming.method ?? "GET").toUpperCase();
      const headers = new Headers();
      for (const [name, value] of Object.entries(incoming.headers)) if (typeof value === "string") headers.set(name, value);
      const request = new Request(url, { method, headers, body: method === "GET" || method === "HEAD" || body.length === 0 ? undefined : body });

      let response: Response | undefined;
      for (const route of ROUTES) {
        const match = route.pattern.exec(url.pathname);
        if (!match) continue;
        const handler = (await route.load())[method] as Handler | undefined;
        response = handler
          ? await handler(request, { params: Promise.resolve({ id: match[1] ?? "" }) })
          : new Response(JSON.stringify({ error: "method_not_allowed" }), { status: 405 });
        break;
      }
      response ??= new Response(JSON.stringify({ error: "not_found" }), { status: 404 });
      if (options.tamper) response = await options.tamper(request, response);
      outgoing.writeHead(response.status, Object.fromEntries(response.headers.entries()));
      outgoing.end(Buffer.from(await response.arrayBuffer()));
    } catch (error) {
      outgoing.writeHead(500, { "content-type": "application/json" });
      outgoing.end(JSON.stringify({ error: "harness_error", message: error instanceof Error ? error.message : "?" }));
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return { url: `http://127.0.0.1:${port}`, close: () => new Promise((resolve) => server.close(() => resolve())) };
}
