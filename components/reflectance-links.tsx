"use client";

import { useState } from "react";
import { useT } from "@/components/locale";
import { DownloadScope } from "@/components/download-scope";
import { BandToggle } from "@/components/band-toggle";
import { PreparedDownload } from "@/components/prepared-download";
import { reflectanceHref } from "@/lib/downloads";

export function ReflectanceLinks({
  areaHref,
  fullHref = null,
  dense = false,
}: {
  areaHref: string | null;
  fullHref?: string | null;
  dense?: boolean;
}) {
  const t = useT();
  const [edges, setEdges] = useState(false);
  const [scl, setScl] = useState(false);
  const link = dense
    ? "inline-flex h-7 items-center bg-transparent p-0 text-[11px] font-medium leading-none text-blue"
    : "inline-flex h-11 items-center bg-transparent p-0 text-sm font-medium leading-none text-blue";
  return (
    <DownloadScope area={areaHref} full={fullHref} dense={dense}>
      {href => (
        <div className="grid gap-1">
          <div className="flex flex-wrap items-center gap-x-4">
            <PreparedDownload key={href} className={link} href={href}>{t("Visual (RGB, 8-bit)")}</PreparedDownload>
            <PreparedDownload key={href + "-l2a"} className={link} href={reflectanceHref(href, edges, scl)}>{t("Reflectance (L2A)")}</PreparedDownload>
          </div>
          <details className="rounded-2xl bg-black/[0.03] px-3 py-2 text-sm">
            <summary className="cursor-pointer">{t("Advanced")}</summary>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span className="text-xs text-muted">{t("Include in reflectance:")}</span>
              <BandToggle pressed={edges} dense={dense} onClick={() => setEdges(value => !value)}>{t("Red edge and SWIR")}</BandToggle>
              <BandToggle pressed={scl} dense={dense} onClick={() => setScl(value => !value)}>{t("SCL")}</BandToggle>
            </div>
          </details>
        </div>
      )}
    </DownloadScope>
  );
}
