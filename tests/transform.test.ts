import { describe, expect, it } from "vitest";
import { applyMapping, autoDetectMapping } from "@/server/import/mapping";
import { transformRow } from "@/server/import/transform";

const realRow = {
  provincia: "AB", region: "Alberta", ciudad: null, nombre: "12th Avenue Dental", categoria: "amenity=dentist",
  tipo_lead: "fallo_privacidad", web: "https://www.12thavenuedental.com/", email: "info@12thavenuedental.com",
  otros_emails: "rakocheydental@shaw.ca", telefono: "+1 403-229-2330", direccion: "1227 12 Avenue SW", postal: "T3C 3S7",
  facebook: null, instagram: null, n_legales: 2,
  problemas: "Politica sin responsable de privacidad identificado | Rastreadores sin aviso de cookies (Google Analytics/Tag Manager, Meta Pixel) | Lenta (6.1s)",
  rastreadores: "Google Analytics/Tag Manager, Meta Pixel", idioma_web: "en", lat: 51.0420236, lon: -114.0902494,
  fuente: "OSM node/13639844979",
};

describe("transformRow", () => {
  it("transforma una fila real completa sin incidencias", () => {
    const r = transformRow(realRow);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.issues).toEqual([]);
    expect(r.row).toMatchObject({
      fuente: "OSM node/13639844979", provincia: "AB", region: "Alberta", ciudad: null, ciudad_origen: null,
      postal: "T3C 3S7", fsa: "T3C", categoria_label: "Dentista", macro_categoria: "Salud", tipo_lead: "fallo_privacidad",
      email: "info@12thavenuedental.com", otros_emails: ["rakocheydental@shaw.ca"], telefono_e164: "+14032292330",
      n_legales: 2, problemas: ["sin_responsable_privacidad", "rastreadores_sin_aviso", "lenta"],
      rastreadores: ["Google Analytics/Tag Manager", "Meta Pixel"],
      rastreadores_sin_aviso: ["Google Analytics/Tag Manager", "Meta Pixel"], tiempo_carga: 6.1, idioma_web: "en",
    });
  });

  it("descarta filas sin nombre o con provincia desconocida", () => {
    expect(transformRow({ ...realRow, nombre: "  " })).toMatchObject({ ok: false, issues: [{ level: "error", field: "nombre" }] });
    expect(transformRow({ ...realRow, provincia: "XX", region: "Atlantis" })).toMatchObject({ ok: false });
  });

  it("deduce la provincia desde el nombre de región", () => {
    const r = transformRow({ ...realRow, provincia: null, region: "Québec" });
    expect(r.ok && r.row.provincia).toBe("QC");
  });

  it("registra avisos de campo sin descartar la fila", () => {
    const r = transformRow({ ...realRow, email: "your@email.com", telefono: "llámenos" });
    expect(r.ok).toBe(true);
    expect(r.issues.map((i) => i.field)).toEqual(["email", "telefono"]);
  });

  it("infiere tipo_lead si falta y genera clave si no hay fuente", () => {
    const r = transformRow({ ...realRow, tipo_lead: null, fuente: null, web: null, facebook: "somebiz" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.row.tipo_lead).toBe("solo_red_social");
    expect(r.row.fuente).toMatch(/^gen:[0-9a-f]{20}$/);
    // la clave sintética es estable entre ejecuciones (idempotencia)
    const again = transformRow({ ...realRow, tipo_lead: null, fuente: null, web: null, facebook: "somebiz" });
    expect(again.ok && again.row.fuente).toBe(r.row.fuente);
  });

  it("descarta coordenadas fuera de Canadá", () => {
    const r = transformRow({ ...realRow, lat: 0, lon: 0 });
    expect(r.ok && r.row.lat).toBeNull();
  });
});

describe("mapping", () => {
  it("autodetecta cabeceras en otros idiomas", () => {
    const m = autoDetectMapping(["Business Name", "City", "Phone", "Website", "E-mail", "Province", "Postal Code"]);
    expect(m.columns).toMatchObject({ nombre: "Business Name", ciudad: "City", telefono: "Phone", web: "Website", email: "E-mail", provincia: "Province", postal: "Postal Code" });
    const m2 = autoDetectMapping(["business_name"]);
    expect(m2.columns.nombre).toBe("business_name");
  });

  it("aplica constantes para campos ausentes", () => {
    const m = autoDetectMapping(["name", "phone"]);
    m.constants = { provincia: "ON" };
    expect(applyMapping({ name: "Foo", phone: "4165550000" }, m)).toMatchObject({ nombre: "Foo", telefono: "4165550000", provincia: "ON" });
  });
});
