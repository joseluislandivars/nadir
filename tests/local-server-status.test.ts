/** @vitest-environment node */

import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, unlinkSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const VERSION = (JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as { version: string }).version;
/** Real Nebraska search already linked from the README. */
const REAL_SEARCH =
  "/?lat=40.64000&lng=-99.59000&z=12.00&bbox=-99.69000%2C40.60500%2C-99.60000%2C40.67500&from=2024-07-01&to=2024-07-31&cloud=25";

describe("local server stopped notice", () => {
  it("shows the banner after the real local server stops, then clears it after restart", async () => {
    const launcher = await startLocal();
    const chrome = await startChrome();
    try {
      const health = await fetch(launcher.url + "/api/local-health", { cache: "no-store" });
      expect(health.ok).toBe(true);
      expect(health.headers.get("cache-control")).toMatch(/no-store/i);
      expect(await health.json()).toEqual({ ok: true, app: "Nadir", version: VERSION });

      const page = await chrome.open(launcher.url + REAL_SEARCH);
      await page.waitFor("document.body && document.body.innerText.includes('Nadir')", 30_000);
      expect(await page.text()).not.toContain("Nadir stopped running");

      await page.waitFor(
        "document.body.innerText.includes('Searching catalogs') || document.body.innerText.includes('Search this area') || document.body.innerText.includes('scenes')",
        30_000,
      );
      if (!(await page.text()).includes("Searching catalogs")) {
        await page.evaluate(`(() => {
          const button = [...document.querySelectorAll("button")].find((node) => (node.textContent || "").includes("Search this area"));
          button?.click();
        })()`);
        await page.waitFor("document.body.innerText.includes('Searching catalogs')", 15_000);
      }

      await stopLocal(launcher.child);
      await waitUntil(async () => {
        const text = await page.text();
        return text.includes("Nadir stopped running") && text.includes("Stopped");
      }, 15_000);
      const stopped = await page.text();
      expect(stopped).toContain("Nadir stopped running");
      expect(stopped).toContain("Stopped");
      expect(stopped).toContain("Reload page");
      expect(await page.evaluate("Boolean(document.querySelector('[role=alert]'))")).toBe(true);

      const restarted = await startLocal();
      try {
        expect(restarted.url).toBe(launcher.url);
        await waitUntil(async () => !(await page.text()).includes("Nadir stopped running"), 12_000);
        expect(await page.text()).not.toContain("Nadir stopped running");
        const again = await fetch(restarted.url + "/api/local-health", { cache: "no-store" });
        expect(await again.json()).toEqual({ ok: true, app: "Nadir", version: VERSION });
      } finally {
        await stopLocal(restarted.child);
      }
    } finally {
      await chrome.close();
      await stopLocal(launcher.child);
    }
  }, 180_000);
});

async function startLocal(): Promise<{ child: ChildProcess; url: string }> {
  const child = spawn(process.execPath, ["scripts/local.mjs", "--no-open"], {
    cwd: ROOT,
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" },
  });
  let output = "";
  child.stdout?.on("data", (chunk) => {
    output += String(chunk);
  });
  child.stderr?.on("data", (chunk) => {
    output += String(chunk);
  });
  const url = await waitUntil(() => {
    const match = /Ready at (http:\/\/127\.0\.0\.1:\d+)/.exec(output);
    if (match?.[1]) return match[1];
    if (child.exitCode !== null) throw new Error("Local server exited before it was ready.\n" + output);
    return "";
  }, 150_000);
  return { child, url };
}

function childPids(pid: number): number[] {
  try {
    return execFileSync("pgrep", ["-P", String(pid)], { encoding: "utf8" })
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map(Number);
  } catch {
    return [];
  }
}

async function stopLocal(child: ChildProcess) {
  if (!child.pid || child.exitCode !== null || child.signalCode) return;
  for (const pid of childPids(child.pid)) {
    try {
      process.kill(pid, "SIGKILL");
    } catch {
      // The server process may already have exited.
    }
  }
  try {
    child.kill("SIGKILL");
  } catch {
    // The launcher may already have exited.
  }
  const started = Date.now();
  while (child.exitCode === null && child.signalCode == null && Date.now() - started < 8_000) {
    await delay(100);
  }
  const key = createHash("sha256").update(ROOT).digest("hex").slice(0, 16);
  try {
    unlinkSync("/tmp/setup-" + key + ".sock");
  } catch {
    // The launcher removes the lock on a clean exit.
  }
}

async function waitUntil<T>(check: () => T | Promise<T>, timeoutMs: number): Promise<NonNullable<T>> {
  const started = Date.now();
  let last: unknown;
  while (Date.now() - started < timeoutMs) {
    try {
      const value = await check();
      if (value) return value as NonNullable<T>;
    } catch (error) {
      last = error;
    }
    await delay(200);
  }
  throw last instanceof Error ? last : new Error("Timed out waiting for the local server notice.");
}

async function startChrome() {
  const port = await freePort();
  const dir = mkdtempSync(join(tmpdir(), "nadir-chrome-"));
  const child = spawn(
    "google-chrome",
    [
      "--headless=new",
      "--no-sandbox",
      "--disable-gpu",
      "--disable-dev-shm-usage",
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${dir}`,
      "about:blank",
    ],
    { stdio: ["ignore", "pipe", "pipe"] },
  );
  const version = await waitUntil(async () => {
    const response = await fetch(`http://127.0.0.1:${port}/json/version`).catch(() => null);
    if (!response?.ok) return null;
    return (await response.json()) as { webSocketDebuggerUrl: string };
  }, 15_000);

  return {
    async open(url: string) {
      const target = await fetch(`http://127.0.0.1:${port}/json/new?${encodeURIComponent(url)}`, { method: "PUT" }).then(
        (response) => response.json() as Promise<{ webSocketDebuggerUrl: string }>,
      );
      const page = await Cdp.connect(target.webSocketDebuggerUrl || version.webSocketDebuggerUrl);
      await page.send("Page.enable");
      await page.send("Runtime.enable");
      await page.send("Page.navigate", { url });
      return page;
    },
    async close() {
      child.kill("SIGTERM");
    },
  };
}

class Cdp {
  private nextId = 0;
  private pending = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>();

  private constructor(private ws: WebSocket) {
    this.ws.addEventListener("message", (event) => {
      const message = JSON.parse(String(event.data)) as { id?: number; result?: unknown; error?: { message: string } };
      if (message.id == null) return;
      const waiter = this.pending.get(message.id);
      if (!waiter) return;
      this.pending.delete(message.id);
      if (message.error) waiter.reject(new Error(message.error.message));
      else waiter.resolve(message.result);
    });
  }

  static async connect(url: string) {
    const ws = new WebSocket(url);
    await new Promise<void>((resolve, reject) => {
      ws.addEventListener("open", () => resolve());
      ws.addEventListener("error", () => reject(new Error("Chrome DevTools connection failed.")));
    });
    return new Cdp(ws);
  }

  send(method: string, params?: Record<string, unknown>) {
    const id = ++this.nextId;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
    });
  }

  async evaluate(expression: string) {
    const result = (await this.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true })) as {
      result?: { value?: unknown };
    };
    return result.result?.value;
  }

  async text() {
    return String((await this.evaluate("document.body ? document.body.innerText : ''")) ?? "");
  }

  async waitFor(expression: string, timeoutMs: number) {
    await waitUntil(async () => Boolean(await this.evaluate(expression)), timeoutMs);
  }
}

async function freePort() {
  const probe = createServer();
  await new Promise<void>((resolve, reject) => {
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => resolve());
  });
  const address = probe.address();
  const port = typeof address === "object" && address ? address.port : 0;
  await new Promise<void>((resolve) => probe.close(() => resolve()));
  return port;
}
