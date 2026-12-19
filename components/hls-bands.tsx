"use client";

import { useState } from "react";
import { useT } from "@/components/locale";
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
  const area = hlsHref(areaHref, extras);
  const full = hlsHref(fullHref, extras);
  const fmaskArea = hlsHref(areaHref, extras, "fmask");
  const fmaskFull = hlsHref(fullHref, extras, "fmask");
  const thermalArea = kind === "L30" ? hlsHref(areaHref, extras, "thermal") : null;
  const thermalFull = kind === "L30" ? hlsHref(fullHref, extras, "thermal") : null;
  return (
    <div className="grid w-full gap-2">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        {area ? (
          <PreparedDownload className={link} href={area}>
            {t("Reflectance area")}
          </PreparedDownload>
        ) : null}
        {full ? (
          <PreparedDownload className={link} href={full}>
            {t("Reflectance full scene")}
          </PreparedDownload>
        ) : null}
      </div>
      <span className="flex w-full flex-wrap items-center gap-x-2 gap-y-1">
        <span className={dense ? "text-[11px] text-muted" : "text-[13px] text-muted"}>{t("Include in reflectance:")}</span>
        {hlsReflectancePills(kind).map((option) => (
          <BandToggle key={option.key} pressed={extras[option.key]} dense={dense} onClick={() => toggle(option.key)}>
            {t(option.label)}
          </BandToggle>
        ))}
      </span>
      {fmaskArea || fmaskFull ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          {fmaskArea ? (
            <PreparedDownload className={link} href={fmaskArea}>
              {t("Fmask area")}
            </PreparedDownload>
          ) : null}
          {fmaskFull ? (
            <PreparedDownload className={link} href={fmaskFull}>
              {t("Fmask full scene")}
            </PreparedDownload>
          ) : null}
        </div>
      ) : null}
      {thermalArea || thermalFull ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          {thermalArea ? (
            <PreparedDownload className={link} href={thermalArea}>
              {t("Thermal area")}
            </PreparedDownload>
          ) : null}
          {thermalFull ? (
            <PreparedDownload className={link} href={thermalFull}>
              {t("Thermal full scene")}
            </PreparedDownload>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
