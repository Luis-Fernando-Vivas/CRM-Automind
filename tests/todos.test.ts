import { describe, expect, it } from "vitest";
import { ALL, formatAmounts, hasRegionCatalog, isPais, parseScope, placeLabel, sumAmounts } from "@/lib/country";
import { type LeadStats, mergeStats } from "@/server/import/postprocess";

const stats = (total: number, prov: string): LeadStats => ({
  provincia: [{ value: prov, label: prov, count: total, fallo: 1, contactables: 2 }],
  macro_categoria: [{ value: "Salud", label: "Salud", count: total }],
  categoria_valor: [], tipo_lead: [], idioma_web: [], problemas: [], rastreadores: [], ciudad: [],
  base: { total, con_email: 1, con_telefono: 1, fallo: 1 },
});

describe("Todos los países", () => {
  it("es un ámbito, no un país", () => {
    expect(parseScope(ALL)).toBe(ALL);
    expect(parseScope("mx")).toBe("MX");
    expect(isPais(ALL)).toBe(false);
    expect(hasRegionCatalog(ALL)).toBe(false);
  });
  it("une los agregados y resume por país, sin los que no tienen leads", () => {
    const m = mergeStats({ CA: stats(10, "NA"), CO: stats(30, "NA"), MX: stats(0, "NA") });
    expect(m.base.total).toBe(40);
    expect(m.macro_categoria).toEqual([{ value: "Salud", label: "Salud", count: 40 }]);
    expect(m.pais?.map((p) => [p.label, p.count])).toEqual([["Colombia", 30], ["Canadá", 10]]);
    expect(m.provincia).toEqual([]);
  });
  it("no suma monedas distintas", () => {
    const a = sumAmounts([{ pais: "CA", deal_value: "100" }, { pais: "CO", deal_value: "5000" }, { pais: "ES", deal_value: 20 }, { pais: "FR", deal_value: 30 }]);
    const out = formatAmounts(a, ALL);
    expect(out.split(" + ")).toHaveLength(3);
    expect(out).toMatch(/CAD/);
    expect(out).toMatch(/50\s*EUR/);
    expect(formatAmounts({}, ALL)).toBe("0");
  });
  it("añade el país a la ubicación solo en Todos", () => {
    const l = { ciudad: "Medellín", provincia: "ANT", pais: "CO" as const };
    expect(placeLabel(l, "CO")).toBe("Medellín, ANT");
    expect(placeLabel(l, ALL)).toBe("Medellín, ANT, Colombia");
  });
});
