"use client";

import { CircleAlert } from "lucide-react";
import { useEffect, useSyncExternalStore } from "react";
import { useT } from "@/components/locale";

const POLL_MS = 5_000;
const TIMEOUT_MS = 3_000;
const FAILS_BEFORE_BANNER = 2;

const TITLE = "Nadir stopped running";
const BODY =
  "The terminal window that runs Nadir was closed, so this page can no longer process files. Open the Nadir folder and run `bash start.sh` (macOS) or `Start.cmd` (Windows), then reload this page.";
const RELOAD = "Reload page";

let stopped = false;
let failures = 0;
let started = false;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function setStopped(next: boolean) {
  if (stopped === next) return;
  stopped = next;
  emit();
}

export function isLocalRuntime(): boolean {
  if (typeof window === "undefined") return false;
  const host = window.location.hostname;
  return host === "localhost" || host === "127.0.0.1";
}

export function getLocalServerStopped(): boolean {
  return stopped;
}

export function subscribeLocalServerStopped(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useLocalServerStopped(): boolean {
  return useSyncExternalStore(subscribeLocalServerStopped, getLocalServerStopped, () => false);
}

async function checkHealth(): Promise<boolean> {
  try {
    const response = await fetch("/api/local-health", {
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) return false;
    const body = (await response.json()) as { ok?: unknown; app?: unknown };
    return body.ok === true && body.app === "Nadir";
  } catch {
    return false;
  }
}

async function poll() {
  const ok = await checkHealth();
  if (ok) {
    failures = 0;
    setStopped(false);
    return;
  }
  failures += 1;
  if (failures >= FAILS_BEFORE_BANNER) setStopped(true);
}

function startWatching() {
  if (started || typeof window === "undefined" || !isLocalRuntime()) return;
  started = true;
  void poll();
  window.setInterval(() => void poll(), POLL_MS);
  window.addEventListener("focus", () => void poll());
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void poll();
  });
}

export function LocalServerStatus() {
  const t = useT();
  const show = useLocalServerStopped();

  useEffect(() => {
    startWatching();
  }, []);

  if (!show) return null;
  const title = t(TITLE);
  const body = t(BODY);
  const reload = t(RELOAD);
  return (
    <div className="local-server-banner" role="alert">
      <CircleAlert size={18} aria-hidden />
      <div className="local-server-banner-copy">
        <strong>{title}</strong>
        <p>{body}</p>
      </div>
      <button type="button" onClick={() => location.reload()}>
        {reload}
      </button>
    </div>
  );
}
