"use client";

import { AlertCircle } from "lucide-react";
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

  return (
    <div
      role="alert"
      aria-live="assertive"
      className="fixed inset-x-0 top-0 z-[400] border-b border-[#f0c7c2] bg-[#fff4f2] px-4 py-3 text-[#9f2d20] shadow-sm"
    >
      <div className="mx-auto flex max-w-5xl items-start gap-3">
        <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold leading-5">{t(TITLE)}</p>
          <p className="mt-1 text-sm leading-5">{t(BODY)}</p>
          <button
            type="button"
            className="mt-2 inline-flex h-8 items-center rounded-full bg-[#9f2d20] px-3 text-sm font-medium text-white"
            onClick={() => location.reload()}
          >
            {t(RELOAD)}
          </button>
        </div>
      </div>
    </div>
  );
}
