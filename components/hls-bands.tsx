"use client";

import { useState } from "react";
import { useT } from "@/components/locale";
import { DownloadScope } from "@/components/download-scope";
import { BandToggle } from "@/components/band-toggle";
import { PreparedDownload } from "@/components/prepared-download";
import { emptyHlsExtras, hlsHref, hlsKind, hlsReflectancePills, type HlsExtras } from "@/lib/hls";

export function HlsBands({
  itemId,
  areaHref,
  fullHref,
  dense = false,
}: {
  itemId: string;
  areaHref: string | null;
  fullHref: string | null;
  dense?: boolean;
}) {
  const t = useT();
  const kind = hlsKind(itemId);
  const [extras, setExtras] = useState<HlsExtras>(emptyHlsExtras);
  const link = dense
    ? "inline-flex h-7 items-center bg-transparent p-0 text-[11px] font-medium leading-none text-blue"
    : "inline-flex h-11 items-center bg-transparent p-0 text-sm font-medium leading-none text-blue";
  const toggle = (key: keyof HlsExtras) => setExtras((current) => ({ ...current, [key]: !current[key] }));
  return (
    <DownloadScope area={areaHref?.startsWith("/api/") ? areaHref : null} full={fullHref?.startsWith("/api/") ? fullHref : null} dense={dense}>
      {href => (
        <div className="grid gap-1">
          <div className="flex flex-wrap items-center gap-x-4">
            <PreparedDownload key={href} className={link} href={hlsHref(href, extras)!}>{t("Reflectance")}</PreparedDownload>
          </div>
          <details className="rounded-2xl bg-black/[0.03] px-3 py-2 text-sm">
            <summary className="cursor-pointer">{t("Advanced")}</summary>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span className="text-xs text-muted">{t("Include in reflectance:")}</span>
              {hlsReflectancePills(kind).map(option => (
                <BandToggle key={option.key} pressed={extras[option.key]} dense={dense} onClick={() => toggle(option.key)}>
                  {t(option.label)}
                </BandToggle>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-x-4">
              <PreparedDownload key={href + "-mask"} className={link} href={hlsHref(href, extras, "fmask")!}>{t("Fmask")}</PreparedDownload>
              {kind === "L30" && (
                <PreparedDownload key={href + "-thermal"} className={link} href={hlsHref(href, extras, "thermal")!}>{t("Thermal")}</PreparedDownload>
              )}
            </div>
          </details>
        </div>
      )}
    </DownloadScope>
  );
}
