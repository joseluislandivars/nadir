/** Hiding the outline keeps the searched geometry. Showing it does not move the map. */
export function nextAoiShown(action: "hide" | "show" | "search" | "clear"): boolean {
  return action !== "hide";
}

/** Dashed field outlines belong only to a user-drawn or uploaded boundary. */
export function showsFieldBoundary(kind: "draw" | "upload" | "place" | "view" | "point" | "share", match?: "area" | "point" | "polygon"): boolean {
  if (kind === "draw" || kind === "upload") return true;
  return kind === "share" && match === "polygon";
}

/** Area downloads belong only to an explicit drawn or uploaded field. */
export function showsAreaDownload(fieldBoundary: boolean): boolean {
  return fieldBoundary;
}

export function northeastCorner(bbox: [number, number, number, number]): [number, number] {
  return [bbox[2], bbox[3]];
}
