import { describe, expect, it } from "vitest";
import { parsePostal } from "@/lib/parsers/contact";
import { formatPhone, parsePhone } from "@/lib/parsers/phone";
import { parseProblems } from "@/lib/parsers/problems";
import { applyMapping, autoDetectMapping, resolveRegion } from "@/server/import/mapping";
import { transformRow } from "@/server/import/transform";

const HEADERS = [
  "depto", "departamento", "ciudad", "nombre", "categoria", "tipo_lead", "web", "email", "otros_emails", "telefono", "direccion",
  "postal", "facebook", "instagram", "n_legales", "problemas", "rastreadores", "idioma_web", "lat", "lon", "fuente",
];

const realRow = {
  depto: "CO-DC", departamento: "Bogotá, Distrito Capital", ciudad: null, nombre: "Cantina y Punto", categoria: "amenity=restaurant",
  tipo_lead: "fallo_privacidad", web: "https://takami.co/cantina-y-punto/?show_welcome", email: "contacto@takami.co",
  otros_emails: "info@takami.co", telefono: "+57 601 6447777", direccion: "4A-33 Calle 66", postal: "11001",
  facebook: "cantinaypunto", instagram: "cantinaypunto", n_legales: 3,
  problemas: "Politica sin derechos del titular | Politica sin canal de consultas y reclamos | Rastreadores sin aviso (Google Analytics/Tag Manager, Hotjar) | Lenta (8.2s)",
  rastreadores: "Google Analytics/Tag Manager, Hotjar", idioma_web: "es", lat: 4.6488689, lon: -74.0568912, fuente: "OSM node/4934067722",
};

describe("Colombia: región", () => {
  it("resuelve códigos ISO y nombres de departamento", () => {
    expect(resolveRegion("CO-ANT", "Antioquia")).toEqual({ pais: "CO", code: "ANT", name: "Antioquia" });
    expect(resolveRegion("CO-DC", null)?.code).toBe("DC");
    expect(resolveRegion(null, "Bogotá, Distrito Capital")?.code).toBe("DC");
    expect(resolveRegion("CO-NA", "Sin departamento")).toEqual({ pais: "CO", code: "NA", name: "Sin departamento" });
    expect(resolveRegion(null, "Valle del Cauca")?.code).toBe("VAC");
  });
  it("sigue resolviendo provincias canadienses", () => {
    expect(resolveRegion("ON", "Ontario")).toEqual({ pais: "CA", code: "ON", name: "Ontario" });
    expect(resolveRegion(null, "Québec")?.code).toBe("QC");
  });
  it("autodetecta las columnas depto/departamento", () => {
    const m = autoDetectMapping(HEADERS);
    expect(m.columns.provincia).toBe("depto");
    expect(m.columns.region).toBe("departamento");
  });
});

describe("Colombia: teléfonos", () => {
  it("normaliza móviles y fijos al plan de 2021", () => {
    expect(parsePhone("+57 320 9205921", "CO").e164).toBe("+573209205921");
    expect(parsePhone("+57 601 6447777", "CO").e164).toBe("+576016447777");
    expect(parsePhone("3209205921", "CO").e164).toBe("+573209205921");
    expect(parsePhone("+573176835187", "CO").e164).toBe("+573176835187");
  });
  it("convierte fijos antiguos de un dígito de indicativo", () => {
    expect(parsePhone("+57 1 3902629", "CO").e164).toBe("+576013902629");
  });
  it("separa varios números", () => {
    const p = parsePhone("+576077242401;+573125381626;+573138903494", "CO");
    expect(p.e164).toBe("+576077242401");
    expect(p.extra).toEqual(["+573125381626", "+573138903494"]);
  });
  it("formatea para la interfaz", () => {
    expect(formatPhone("+573209205921")).toBe("+57 320 920 5921");
    expect(formatPhone("+14032292330")).toBe("+1 (403) 229-2330");
  });
});

describe("Colombia: código postal y problemas", () => {
  it("acepta 6 dígitos y no inventa FSA", () => {
    expect(parsePostal("110221", "CO")).toEqual({ raw: "110221", postal: "110221", fsa: null });
    expect(parsePostal("11001", "CO").postal).toBeNull();
  });
  it("reconoce los hallazgos de la Ley 1581", () => {
    const p = parseProblems("Sin politica de tratamiento de datos | Politica sin derechos del titular | Politica sin canal de consultas y reclamos | Dominio no resuelve (DNS)");
    expect(p.tags).toEqual(["sin_politica_tratamiento", "sin_derechos_titular", "sin_canal_reclamos", "dns_no_resuelve"]);
  });
});

describe("Colombia: transformRow", () => {
  it("transforma una fila real", () => {
    const r = transformRow(applyMapping(realRow, autoDetectMapping(HEADERS)));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.row.pais).toBe("CO");
    expect(r.row.provincia).toBe("DC");
    expect(r.row.region).toBe("Bogotá, Distrito Capital");
    expect(r.row.telefono_e164).toBe("+576016447777");
    expect(r.row.lat).toBeCloseTo(4.6488689);
    expect(r.row.problemas).toEqual(["sin_derechos_titular", "sin_canal_reclamos", "rastreadores_sin_aviso", "lenta"]);
    expect(r.row.tiempo_carga).toBe(8.2);
    // "11001" es un código DANE de municipio, no un postal de 6 dígitos
    expect(r.issues.map((i) => i.field)).toEqual(["postal"]);
  });
  it("descarta coordenadas fuera de Colombia", () => {
    const r = transformRow(applyMapping({ ...realRow, lat: 45.5, lon: -73.6 }, autoDetectMapping(HEADERS)));
    expect(r.ok && r.row.lat).toBeNull();
  });
});
