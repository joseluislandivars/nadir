"use client";

import { useState, type ReactNode } from "react";
import { useT } from "@/components/locale";
import { BandToggle } from "@/components/band-toggle";

export function DownloadScope({ area, full, dense, children }: {
  area: string | null;
  full: string | null;
  dense: boolean;
  children: (href: string) => ReactNode;
}) {
  const t = useT();
  const [whole, setWhole] = useState(false);
  const href = whole && full ? full : area ?? full;
  if (!href) return null;
  return (
    <div className="grid w-full gap-2">
      <div className="flex items-center gap-2">
        {area && full ? <>
          <BandToggle pressed={!whole} dense={dense} onClick={() => setWhole(false)}>{t("Area")}</BandToggle>
          <BandToggle pressed={whole} dense={dense} onClick={() => setWhole(true)}>{t("Full scene")}</BandToggle>
        </> : <span className="text-xs font-medium">{t(area ? "Area" : "Full scene")}</span>}
      </div>
      {children(href)}
    </div>
  );
}
