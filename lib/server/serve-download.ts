import type { NextApiRequest, NextApiResponse } from "next";

/** Pages API can keep Content-Length. App route handlers strip it, so this streams that response through. */
export async function serveDownload(req: NextApiRequest, res: NextApiResponse): Promise<void> {
  const incoming = new URL(req.url ?? "/api/download", localOrigin(req));
  incoming.pathname = "/api/internal-download";
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (key === "host" || key === "connection" || key === "content-length") continue;
    if (typeof value === "string") headers.set(key, value);
    else if (Array.isArray(value)) headers.set(key, value.join(", "));
  }
  headers.set("x-nadir-internal", "1");
  const upstream = await fetch(incoming, { method: req.method, headers, redirect: "manual" });
  res.statusCode = upstream.status;
  upstream.headers.forEach((value, key) => {
    if (key === "transfer-encoding" || key === "content-encoding" || key === "content-length") return;
    res.setHeader(key, value);
  });
  const length = upstream.headers.get("content-length") ?? upstream.headers.get("x-nadir-bytes");
  if (length && /^\d+$/.test(length)) res.setHeader("Content-Length", length);
  if (req.method === "HEAD" || !upstream.body) {
    res.end();
    return;
  }
  const reader = upstream.body.getReader();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!res.write(Buffer.from(value))) {
        await new Promise<void>((resolve) => res.once("drain", resolve));
      }
    }
    res.end();
  } catch (error) {
    reader.cancel().catch(() => undefined);
    if (!res.headersSent) {
      res.statusCode = 502;
      res.end();
      return;
    }
    res.destroy(error instanceof Error ? error : undefined);
  }
}

function localOrigin(req: NextApiRequest): string {
  if (process.env.PORT) return `http://127.0.0.1:${process.env.PORT}`;
  const host = typeof req.headers.host === "string" ? req.headers.host : "";
  if (host) return `http://${host}`;
  return "http://127.0.0.1:3000";
}
