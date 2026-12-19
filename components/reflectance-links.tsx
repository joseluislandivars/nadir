"use client";

import { useState } from "react";
import { useT } from "@/components/locale";
import { BandToggle } from "@/components/band-toggle";
import { PreparedDownload } from "@/components/prepared-download";
import { reflectanceHref } from "@/lib/downloads";

export function ReflectanceLinks({ areaHref, dense = false }: { areaHref: string; dense?: boolean }) {
  const t = useT();
  const [edges, setEdges] = useState(false);
  const [scl, setScl] = useState(false);
  const link = dense
    ? "inline-flex h-7 items-center bg-transparent p-0 text-[11px] font-medium leading-none text-blue"
    : "inline-flex h-11 items-center bg-transparent p-0 text-sm font-medium leading-none text-blue";
  return (
    <>
      <PreparedDownload className={link} href={areaHref}>
        {t("Visual (RGB, 8-bit)")}
      </PreparedDownload>
      <PreparedDownload className={link} href={reflectanceHref(areaHref, edges, scl)}>
        {t("Reflectance (L2A)")}
      </PreparedDownload>
      <span className="flex w-full flex-wrap items-center gap-x-2 gap-y-1">
        <span className={dense ? "text-[11px] text-muted" : "text-[13px] text-muted"}>{t("Include:")}</span>
        <BandToggle pressed={edges} dense={dense} onClick={() => setEdges((value) => !value)}>
          {t("Red edge and SWIR")}
        </BandToggle>
        <BandToggle pressed={scl} dense={dense} onClick={() => setScl((value) => !value)}>
          {t("SCL")}
        </BandToggle>
      </span>
    </>
  );
}
