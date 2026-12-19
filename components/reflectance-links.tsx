"use client";

import { useState } from "react";
import { useT } from "@/components/locale";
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
  const reflectanceArea = areaHref ? reflectanceHref(areaHref, edges, scl) : null;
  const reflectanceFull = fullHref ? reflectanceHref(fullHref, edges, scl) : null;
  return (
    <div className="grid w-full gap-2">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        {areaHref ? (
          <PreparedDownload className={link} href={areaHref}>
            {t("Visual area (RGB, 8-bit)")}
          </PreparedDownload>
        ) : null}
        {fullHref ? (
          <PreparedDownload className={link} href={fullHref}>
            {t("Visual full scene (RGB, 8-bit)")}
          </PreparedDownload>
        ) : null}
      </div>
      {reflectanceArea || reflectanceFull ? (
        <div className="grid gap-1.5">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            {reflectanceArea ? (
              <PreparedDownload className={link} href={reflectanceArea}>
                {t("Reflectance area (L2A)")}
              </PreparedDownload>
            ) : null}
            {reflectanceFull ? (
              <PreparedDownload className={link} href={reflectanceFull}>
                {t("Reflectance full scene (L2A)")}
              </PreparedDownload>
            ) : null}
          </div>
          <span className="flex w-full flex-wrap items-center gap-x-2 gap-y-1">
            <span className={dense ? "text-[11px] text-muted" : "text-[13px] text-muted"}>{t("Include in reflectance:")}</span>
            <BandToggle pressed={edges} dense={dense} onClick={() => setEdges((value) => !value)}>
              {t("Red edge and SWIR")}
            </BandToggle>
            <BandToggle pressed={scl} dense={dense} onClick={() => setScl((value) => !value)}>
              {t("SCL")}
            </BandToggle>
          </span>
        </div>
      ) : null}
    </div>
  );
}
