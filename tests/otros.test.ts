import { describe, expect, it } from "vitest";
import { COUNTRIES, COUNTRY_META, formatMoney, OTHER_COUNTRIES, parsePais } from "@/lib/country";
import { leadTypePitch, problemInfo } from "@/lib/legal/problem-info";
import { parsePostal } from "@/lib/parsers/contact";
import { formatPhone, parsePhone } from "@/lib/parsers/phone";
import { autoDetectMapping, countryCode, isRegionMissing, resolveRegion } from "@/server/import/mapping";
import { transformRow } from "@/server/import/transform";

describe("Otros: países", () => {
  it("separa Canadá del resto e incluye Colombia en Otros", () => {
    expect(COUNTRIES[0]).toBe("CA");
    expect(OTHER_COUNTRIES).toContain("CO");
    expect(OTHER_COUNTRIES).not.toContain("CA");
    expect(parsePais("mx")).toBe("MX");
    expect(parsePais("toString")).toBe("CA");
    expect(COUNTRIES.length).toBeGreaterThan(200);
    expect(new Set(COUNTRIES.map((c) => COUNTRY_META[c].name)).size).toBe(COUNTRIES.length);
  });
  it("todos tienen moneda y zona horaria válidas", () => {
    for (const c of COUNTRIES) {
      expect(() => formatMoney(10, c)).not.toThrow();
      expect(() => new Intl.DateTimeFormat("es", { timeZone: COUNTRY_META[c].tz })).not.toThrow();
      const [[w, s], [e, n]] = COUNTRY_META[c].bounds;
      expect(w < e && s < n).toBe(true);
    }
  });
  it("reconoce el país por código o nombre", () => {
    expect(countryCode("México")).toBe("MX");
    expect(countryCode("Spain")).toBe("ES");
    expect(countryCode("États-Unis")).toBe("US");
    expect(countryCode("Narnia")).toBeNull();
  });
});

describe("Otros: región, teléfono y postal", () => {
  it("la región es texto libre y opcional", () => {
    expect(resolveRegion("Jalisco", null, "MX")).toEqual({ pais: "MX", code: "Jalisco", name: "Jalisco" });
    expect(resolveRegion(null, null, "MX")).toEqual({ pais: "MX", code: "NA", name: "Sin región" });
  });
  it("el país indicado manda sobre la región", () => {
    expect(resolveRegion("DC", null, "CO")?.code).toBe("DC");
    expect(resolveRegion("ON", null, "CO")).toBeNull();
  });
  it("normaliza teléfonos nacionales e internacionales", () => {
    expect(parsePhone("912 345 678", "ES").e164).toBe("+34912345678");
    expect(parsePhone("+34 912 345 678; +34 600 123 456", "ES").extra).toEqual(["+34600123456"]);
    expect(formatPhone("+34912345678")).toBe("+34 912 34 56 78");
  });
  it("conserva el código postal", () => {
    expect(parsePostal("sw1a 1aa", "GB").postal).toBe("SW1A 1AA");
    expect(parsePostal("CP 110221", "CO").postal).toBe("110221");
  });
  it("solo exige provincia si el país tiene catálogo", () => {
    const m = autoDetectMapping(["nombre"]);
    expect(isRegionMissing(m)).toBe(true);
    expect(isRegionMissing({ ...m, constants: { pais: "MX" } })).toBe(false);
    expect(isRegionMissing({ ...m, constants: { pais: "CO" } })).toBe(true);
  });
});

describe("Otros: transformRow y textos legales", () => {
  it("transforma una fila de México", () => {
    const r = transformRow({ nombre: "Tacos", pais: "México", provincia: "Jalisco", telefono: "33 1234 5678", lat: 20.6, lon: -103.3 });
    expect(r.ok && [r.row.pais, r.row.region, r.row.telefono_e164, r.row.lat]).toEqual(["MX", "Jalisco", "+523312345678", 20.6]);
  });
  it("descarta un país desconocido", () => {
    expect(transformRow({ nombre: "X", pais: "Narnia", provincia: "ON" }).ok).toBe(false);
  });
  it("no cita leyes de Canadá ni de Colombia", () => {
    for (const tag of ["sin_politica_privacidad", "sin_politica_tratamiento", "rastreadores_sin_aviso", "sin_https", "no_movil"]) {
      expect(JSON.stringify(problemInfo(tag, "MX"))).not.toMatch(/PIPEDA|Ley 25\b|Ley 1581|AODA|SIC\b/);
    }
    expect(leadTypePitch("fallo_privacidad", "MX")?.summary).not.toMatch(/canadiens|1581/);
  });
});
