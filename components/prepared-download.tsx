"use client";

import { useState, type ReactNode } from "react";
import { useT } from "@/components/locale";
import { useLocalServerStopped } from "@/components/local-server-status";
import { needsFetchedDownload, saveFetchedDownload } from "@/lib/prepare-download";

export function PreparedDownload({ href, className, children }: { href: string; className: string; children: ReactNode }) {
  const t = useT();
  const serverStopped = useLocalServerStopped();
  const [phase, setPhase] = useState<"idle" | "preparing" | "starting">("idle");
  const [error, setError] = useState<string | null>(null);
  const busy = phase !== "idle";
  const fetched = needsFetchedDownload(href);
  return (
    <span className="inline-flex min-w-0 flex-col items-stretch gap-1">
      <a
        href={href}
        download
        className={serverStopped ? `${className} pointer-events-none opacity-60` : className}
        aria-busy={busy || undefined}
        aria-disabled={serverStopped || undefined}
        onClick={(event) => {
          if (busy || serverStopped) {
            event.preventDefault();
            return;
          }
          setError(null);
          if (!fetched) {
            setPhase("starting");
            window.setTimeout(() => setPhase("idle"), 4000);
            return;
          }
          event.preventDefault();
          setPhase("preparing");
          void saveFetchedDownload(href)
            .catch((reason: unknown) => {
              setError(reason instanceof Error ? reason.message : "Couldn't download file. Try again.");
            })
            .finally(() => setPhase("idle"));
        }}
      >
        {busy && !serverStopped ? <span className="h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-black/15 border-t-black/70" aria-hidden="true" /> : null}
        {serverStopped && busy ? t("Stopped") : phase === "preparing" ? t("Preparing file…") : phase === "starting" ? t("Starting download…") : children}
      </a>
      {error ? <span className="text-center text-xs text-[#9f2d20]">{t(error)}</span> : null}
    </span>
  );
}
