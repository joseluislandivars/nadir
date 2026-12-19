const KNOWN_DOWNLOAD_ERRORS = new Set([
  "That download is not available.",
  "That download is not valid.",
  "The provider did not return the file.",
  "Too many download links. Wait a moment and try again.",
]);

/** Sentinel-1 full scenes are not offered. A leftover link should fail instead of saving a status body. */
export function needsPreparedDownload(href: string): boolean {
  return href.includes("source=sentinel-1") && !href.includes("clip=1");
}

/** Clipped and other server-built area files are small enough to fetch before saving. */
export function needsFetchedDownload(href: string): boolean {
  return href.includes("clip=1") || needsPreparedDownload(href);
}

export function downloadFilename(disposition: string | null, fallback = "nadir-download.tif"): string {
  const match = /filename="([^"]+)"/.exec(disposition ?? "");
  const name = (match?.[1] || fallback).replace(/[\\/]/g, "_").trim();
  return name || fallback;
}

export async function saveFetchedDownload(href: string): Promise<void> {
  if (needsPreparedDownload(href)) {
    await savePreparedDownload(href);
    return;
  }
  const response = await fetch(href, { cache: "no-store" });
  const type = response.headers.get("content-type") ?? "";
  if (!response.ok || type.includes("application/json")) {
    throw new Error(await downloadError(response));
  }
  const blob = await response.blob();
  if (blob.size === 0) throw new Error("Couldn't download file. Try again.");
  const name = downloadFilename(response.headers.get("content-disposition"));
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export async function savePreparedDownload(href: string): Promise<void> {
  if (!needsPreparedDownload(href)) {
    clickDownload(href);
    return;
  }
  for (let attempt = 0; attempt < 2; attempt += 1) {
    let response: Response | null = null;
    try {
      response = await fetch(href, { method: "HEAD", cache: "no-store" });
    } catch {
      response = null;
    }
    if (response?.status === 200) {
      clickDownload(href);
      return;
    }
    if (response && response.status !== 202) throw new Error(await downloadError(response));
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  throw new Error("That download is not available.");
}

function clickDownload(href: string) {
  const link = document.createElement("a");
  link.href = href;
  link.download = "";
  document.body.append(link);
  link.click();
  link.remove();
}

async function downloadError(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { error?: unknown };
    if (typeof body.error === "string" && KNOWN_DOWNLOAD_ERRORS.has(body.error)) return body.error;
  } catch {
    // A HEAD response often has no body.
  }
  return "Couldn't download file. Try again.";
}
