import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";

/**
 * A ~60 line bridge from Node's http server to the WHATWG fetch handler that
 * Hono exposes. Using this instead of @hono/node-server keeps the CLI at
 * exactly one bundled runtime dependency.
 *
 * Bodies are buffered rather than streamed: every request this server handles
 * is a small JSON POST, and every response is a JSON blob or a static asset
 * read from disk. Streaming would buy nothing and cost robustness.
 */
export type FetchHandler = (request: Request) => Response | Promise<Response>;

function toRequest(req: IncomingMessage, body: Buffer | undefined, origin: string): Request {
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) for (const v of value) headers.append(key, v);
    else headers.set(key, value);
  }
  return new Request(new URL(req.url ?? "/", origin), {
    method: req.method ?? "GET",
    headers,
    body: body && body.length > 0 ? body : undefined,
  });
}

async function readBody(req: IncomingMessage): Promise<Buffer | undefined> {
  const method = (req.method ?? "GET").toUpperCase();
  if (method === "GET" || method === "HEAD") return undefined;
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks);
}

async function writeResponse(res: ServerResponse, response: Response): Promise<void> {
  const headers: Record<string, string> = {};
  response.headers.forEach((value, key) => {
    headers[key] = value;
  });
  const body = response.body ? Buffer.from(await response.arrayBuffer()) : undefined;
  if (body) headers["content-length"] = String(body.byteLength);
  res.writeHead(response.status, headers);
  res.end(body);
}

/**
 * Bind `handler` to host:port. Rejects if the port is taken (EADDRINUSE) so
 * the caller can try the next one.
 */
export function listen(
  handler: FetchHandler,
  host: string,
  port: number,
): Promise<{ server: Server; port: number }> {
  const origin = `http://${host}:${port}`;

  const server = createServer((req, res) => {
    void (async () => {
      try {
        const body = await readBody(req);
        const response = await handler(toRequest(req, body, origin));
        await writeResponse(res, response);
      } catch (err) {
        // A local dev server should never take the whole process down
        // because one request threw.
        if (!res.headersSent) res.writeHead(500, { "content-type": "text/plain; charset=utf-8" });
        res.end(`skillary: request failed — ${String(err)}`);
      }
    })();
  });

  return new Promise((resolve, reject) => {
    const onError = (err: Error) => {
      server.close();
      reject(err);
    };
    server.once("error", onError);
    server.listen(port, host, () => {
      server.removeListener("error", onError);
      resolve({ server, port });
    });
  });
}
