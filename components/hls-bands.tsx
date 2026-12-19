"use client";

import { useState } from "react";
import { useT } from "@/components/locale";
import { BandToggle } from "@/components/band-toggle";
import { PreparedDownload } from "@/components/prepared-download";
import { emptyHlsExtras, hlsHref, hlsKind, type HlsExtras } from "@/lib/hls";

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
  const options: { key: keyof HlsExtras; label: string }[] =
    kind === "L30"
      ? [
          { key: "coastal", label: "Coastal" },
          { key: "cirrus", label: "Cirrus" },
          { key: "fmask", label: "Fmask" },
          { key: "thermal", label: "Thermal" },
        ]
      : [
          { key: "coastal", label: "Coastal" },
          { key: "rededge", label: "Red edge" },
          { key: "vapor", label: "Water vapor" },
          { key: "cirrus", label: "Cirrus" },
          { key: "fmask", label: "Fmask" },
        ];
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
        {options.map((option) => (
          <BandToggle key={option.key} pressed={extras[option.key]} dense={dense} onClick={() => toggle(option.key)}>
            {t(option.label)}
          </BandToggle>
        ))}
      </span>
      {extras.fmask && areaHref ? (
        <PreparedDownload className={link} href={hlsHref(areaHref, extras, "fmask") ?? areaHref}>
          {t("Fmask area")}
        </PreparedDownload>
      ) : null}
      {extras.fmask && fullHref && !areaHref ? (
        <PreparedDownload className={link} href={hlsHref(fullHref, extras, "fmask") ?? fullHref}>
          {t("Fmask full scene")}
        </PreparedDownload>
      ) : null}
      {extras.fmask && areaHref && fullHref ? (
        <PreparedDownload className={link} href={hlsHref(fullHref, extras, "fmask") ?? fullHref}>
          {t("Fmask full scene")}
        </PreparedDownload>
      ) : null}
      {kind === "L30" && extras.thermal && areaHref ? (
        <PreparedDownload className={link} href={hlsHref(areaHref, extras, "thermal") ?? areaHref}>
          {t("Thermal area")}
        </PreparedDownload>
      ) : null}
      {kind === "L30" && extras.thermal && fullHref && !areaHref ? (
        <PreparedDownload className={link} href={hlsHref(fullHref, extras, "thermal") ?? fullHref}>
          {t("Thermal full scene")}
        </PreparedDownload>
      ) : null}
      {kind === "L30" && extras.thermal && areaHref && fullHref ? (
        <PreparedDownload className={link} href={hlsHref(fullHref, extras, "thermal") ?? fullHref}>
          {t("Thermal full scene")}
        </PreparedDownload>
      ) : null}
    </div>
  );
}
