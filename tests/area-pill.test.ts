import { describe, expect, it } from "vitest";
import { formatCoordinates, geometryCenter, interpretQuery } from "@/lib/geo";
import type { AreaGeometry } from "@/lib/types";
import { formatFieldArea } from "@/lib/format";
import { translate } from "@/lib/i18n";

describe("area pill", () => {
  const square = { type: "Polygon" as const, coordinates: [[[-97.70, 27.66], [-97.68, 27.66], [-97.68, 27.67], [-97.70, 27.67], [-97.70, 27.66]]] };

  it("shows acres in English and hectares in Spanish and Portuguese", () => {
    expect(formatFieldArea(0.4573, "en")).toBe("113 acres");
    expect(formatFieldArea(0.4, "es")).toBe("40,0 ha");
    expect(formatFieldArea(0.4, "pt")).toBe("40,0 ha");
  });

  it("formats the area center as lat, lon with 5 decimals and a dot decimal point", () => {
    const center = geometryCenter(square as AreaGeometry);
    expect(center[0]).toBeCloseTo(-97.69, 6);
    expect(center[1]).toBeCloseTo(27.665, 6);
    expect(formatCoordinates([-62.72195, -17.65842])).toBe("-17.65842, -62.72195");
    const reading = interpretQuery(formatCoordinates(center));
    expect(reading.type).toBe("coordinates");
  });

  it("uses the FieldYield tool names in every language", () => {
    expect(translate("es", "Draw a field")).toBe("Dibujar parcela");
    expect(translate("pt", "Draw a field")).toBe("Desenhar talhão");
    expect(translate("es", "Upload an area")).toBe("Cargar un área");
    expect(translate("pt", "Upload an area")).toBe("Carregar área");
    expect(translate("es", "Map style")).toBe("Estilo de mapa");
    expect(translate("pt", "Zoom in")).toBe("Ampliar");
    expect(translate("pt", "Zoom out")).toBe("Reduzir");
  });
});
