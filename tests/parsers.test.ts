import { describe, expect, it } from "vitest";
import { parseCategory } from "@/lib/parsers/category";
import { normalizeEmail, parseEmailList, parsePostal, normalizeWebsite } from "@/lib/parsers/contact";
import { formatPhone, parsePhone } from "@/lib/parsers/phone";
import { parseProblems, parseTrackers, problemLabel } from "@/lib/parsers/problems";
import { parseFacebook, parseInstagram, resolveSocials } from "@/lib/parsers/social";

describe("parsePhone", () => {
  it.each([
    ["+1 403-229-2330", "+14032292330"],
    ["5063827083", "+15063827083"],
    ["+17099453733", "+17099453733"],
    ["+1-403-245-8216", "+14032458216"],
    ["+1 403 239 3028", "+14032393028"],
    ["+1 7789432019", "+17789432019"],
    ["+1587-434-4332", "+15874344332"],
    ["+1- 403-646-2522", "+14036462522"],
    ["(780) 742-2222", "+17807422222"],
    ["+1 (403) 453-9781", "+14034539781"],
    ["15876204145", "+15876204145"],
    ["780-929-3101", "+17809293101"],
  ])("normaliza %s → %s", (raw, e164) => {
    const p = parsePhone(raw);
    expect(p.e164).toBe(e164);
    expect(p.raw).toBe(raw);
  });

  it("separa varios números y conserva el resto en extra", () => {
    const p = parsePhone("+1-403-460-4535;+1-403-667-6932");
    expect(p.e164).toBe("+14034604535");
    expect(p.extra).toEqual(["+14036676932"]);
    expect(parsePhone("+1-403-239-4657; +1-403-873-1700").extra).toEqual(["+14038731700"]);
  });

  it("extrae extensiones", () => {
    expect(parsePhone("+1-780-413-4125x5")).toMatchObject({ e164: "+17804134125", extension: "5" });
    expect(parsePhone("+1-604-931-2008 ext. 102")).toMatchObject({ e164: "+16049312008", extension: "102" });
  });

  it("devuelve null en vacíos o basura", () => {
    expect(parsePhone(null)).toEqual({ raw: null, e164: null, extension: null, extra: [] });
    expect(parsePhone("call us").e164).toBeNull();
    expect(parsePhone("123").e164).toBeNull();
  });

  it("formatea para la UI", () => {
    expect(formatPhone("+14032292330")).toBe("+1 (403) 229-2330");
  });
});

describe("parseProblems", () => {
  it("parsea etiquetas, rastreadores y tiempo de carga", () => {
    const r = parseProblems(
      "Politica sin responsable de privacidad identificado | Rastreadores sin aviso de cookies (Google Analytics/Tag Manager, Meta Pixel) | Lenta (6.1s)",
    );
    expect(r.tags).toEqual(["sin_responsable_privacidad", "rastreadores_sin_aviso", "lenta"]);
    expect(r.trackersWithoutNotice).toEqual(["Google Analytics/Tag Manager", "Meta Pixel"]);
    expect(r.loadTimeSec).toBe(6.1);
  });

  it("reconoce todos los problemas conocidos", () => {
    const r = parseProblems("Sin politica de privacidad | Dominio no resuelve (DNS) | Sin HTTPS | No adaptada a movil | Lenta (12s)");
    expect(r.tags).toEqual(["sin_politica_privacidad", "dns_no_resuelve", "sin_https", "no_movil", "lenta"]);
    expect(r.loadTimeSec).toBe(12);
  });

  it("acepta coma decimal y tildes", () => {
    expect(parseProblems("Lenta (4,5 s)").loadTimeSec).toBe(4.5);
    expect(parseProblems("Sin política de privacidad").tags).toEqual(["sin_politica_privacidad"]);
  });

  it("problemas desconocidos → otro:<slug>", () => {
    const r = parseProblems("Formulario sin consentimiento");
    expect(r.tags).toEqual(["otro:formulario_sin_consentimiento"]);
    expect(problemLabel(r.tags[0]!)).toBe("Formulario sin consentimiento");
  });

  it("vacío → sin etiquetas", () => {
    expect(parseProblems(null)).toEqual({ tags: [], trackersWithoutNotice: [], loadTimeSec: null });
  });

  it("parseTrackers convierte a array sin duplicados", () => {
    expect(parseTrackers("Google Analytics/Tag Manager, Meta Pixel, Meta Pixel")).toEqual(["Google Analytics/Tag Manager", "Meta Pixel"]);
    expect(parseTrackers(null)).toEqual([]);
  });
});

describe("social", () => {
  it.each([
    ["arttimemoncton", "https://www.facebook.com/arttimemoncton"],
    ["100094224411744", "https://www.facebook.com/profile.php?id=100094224411744"],
    ["share/1CMVs3bfeE", "https://www.facebook.com/share/1CMVs3bfeE"],
    ["https://www.facebook.com/37stbarbershop/", "https://www.facebook.com/37stbarbershop"],
    ["http://www.facebook.com/thebrassmonocle/?fref=ts", "https://www.facebook.com/thebrassmonocle"],
    ["www.facebook.com/talkingearthpottery", "https://www.facebook.com/talkingearthpottery"],
    ["https://m.facebook.com/pages/category/Pub/Dusters-Pub-191205137578058/", "https://www.facebook.com/pages/category/Pub/Dusters-Pub-191205137578058"],
    ["people/Foothills-Custom-Meat-Processors/100082956777452", "https://www.facebook.com/people/Foothills-Custom-Meat-Processors/100082956777452"],
    ["p/Book-Bazaar-Ottawa-100063626530617", "https://www.facebook.com/p/Book-Bazaar-Ottawa-100063626530617"],
    ["https://www.facebook.com/people/Level-Up-Solar/100090986109664/?mibextid=LQQJ4d", "https://www.facebook.com/people/Level-Up-Solar/100090986109664"],
    ["london.barbers", "https://www.facebook.com/london.barbers"],
  ])("facebook %s", (raw, url) => {
    const r = parseFacebook(raw);
    expect(r.url).toBe(url);
    expect(r.platform).toBe("facebook");
  });

  it("desenrolla redirecciones de yellowpages", () => {
    const r = parseFacebook(
      "https://www.yellowpages.ca/gourl/a58174f4f34c?redirect=https%3A%2F%2Fwww.facebook.com%2Fbullocksautobodyltd",
    );
    expect(r.url).toBe("https://www.facebook.com/bullocksautobodyltd");
  });

  it("recupera slugs de página con ID", () => {
    expect(parseFacebook("YEG-Home-Buyers/100065072106015").url).toBe("https://www.facebook.com/YEG-Home-Buyers/100065072106015");
    expect(parseFacebook("Distillerie-Cap-aux-péchés-100089305693943").url).toBe(
      "https://www.facebook.com/Distillerie-Cap-aux-p%C3%A9ch%C3%A9s-100089305693943",
    );
    expect(parseFacebook("Blanc-Marin-caf%C3%A9-buvette-100090981290540").url).toBe(
      "https://www.facebook.com/Blanc-Marin-caf%C3%A9-buvette-100090981290540",
    );
    expect(parseFacebook("Calgary Basement Finishers").url).toBeNull();
  });

  it("enlaces que no son de redes sociales no generan URL", () => {
    expect(parseFacebook("https://linktr.ee/goodneighbouryyc")).toMatchObject({ url: null, platform: "other" });
  });

  it.each([
    ["borhot.law", "https://www.instagram.com/borhot.law/"],
    ["@salonbowie", "https://www.instagram.com/salonbowie/"],
    ["https://www.instagram.com/365golfca/?hl=en", "https://www.instagram.com/365golfca/"],
    ["https://instagram.com/barttowa.tree?utm_medium=copy_link", "https://www.instagram.com/barttowa.tree/"],
    ["Instagram.com/peel.drivingschool", "https://www.instagram.com/peel.drivingschool/"],
    ["https://ig.me/m/tinyscheeseshop", "https://www.instagram.com/tinyscheeseshop/"],
  ])("instagram %s", (raw, url) => {
    expect(parseInstagram(raw).url).toBe(url);
  });

  it("reubica enlaces de IG en la columna de FB y viceversa", () => {
    const r = resolveSocials("https://www.instagram.com/sushi4you_yyc/", "https://www.facebook.com/kineticelementsdance");
    expect(r.instagramUrl).toBe("https://www.instagram.com/sushi4you_yyc/");
    expect(r.facebookUrl).toBe("https://www.facebook.com/kineticelementsdance");
    expect(r.facebookRaw).toBe("https://www.instagram.com/sushi4you_yyc/");
  });
});

describe("parseCategory", () => {
  it("traduce y asigna macro-categoría", () => {
    expect(parseCategory("amenity=dentist")).toEqual({ raw: "amenity=dentist", key: "amenity", value: "dentist", label: "Dentista", macro: "Salud" });
    expect(parseCategory("shop=beauty")).toMatchObject({ label: "Salón de belleza", macro: "Belleza y bienestar" });
    expect(parseCategory("amenity=restaurant")).toMatchObject({ label: "Restaurante", macro: "Restaurantes" });
    expect(parseCategory("tourism=hotel")).toMatchObject({ label: "Hotel", macro: "Turismo" });
    expect(parseCategory("office=lawyer")).toMatchObject({ label: "Abogado", macro: "Servicios profesionales" });
  });

  it("resuelve colisiones por clave", () => {
    expect(parseCategory("craft=bakery").label).toBe("Obrador de panadería");
    expect(parseCategory("shop=bakery").label).toBe("Panadería");
  });

  it("fallback: humaniza valores desconocidos y deduce la macro por clave", () => {
    expect(parseCategory("shop=quantum_widgets")).toMatchObject({ label: "Quantum widgets", macro: "Comercio" });
    expect(parseCategory("craft=glassblower")).toMatchObject({ macro: "Oficios y construcción" });
  });

  it("vacío → Sin categoría", () => {
    expect(parseCategory(null)).toMatchObject({ raw: null, label: "Sin categoría", macro: "Otros" });
  });
});

describe("contacto", () => {
  it("limpia emails", () => {
    expect(normalizeEmail(" Info@Example.CA ")).toBe("info@example.ca");
    expect(normalizeEmail("u003einfo@bodymods.ca")).toBe("info@bodymods.ca");
    expect(normalizeEmail("your@email.com")).toBeNull();
    expect(normalizeEmail("john@company.com")).toBeNull();
    expect(normalizeEmail("jane@gmail.com")).toBeNull();
    expect(normalizeEmail("first.last@specialized.com")).toBeNull();
    // un "john@" en el dominio del propio negocio es probablemente una persona real
    expect(normalizeEmail("john@franklinautorepair.ca")).toBe("john@franklinautorepair.ca");
    expect(normalizeEmail("logo@2x.png")).toBeNull();
    expect(normalizeEmail("no es email")).toBeNull();
  });

  it("parsea listas de emails sin duplicar el principal", () => {
    expect(parseEmailList("booking@ADCimaging.com; info@ctsrad.com, info@ctsrad.com", ["info@ctsrad.com"])).toEqual(["booking@adcimaging.com"]);
  });

  it.each([
    ["T3C 3S7", "T3C 3S7", "T3C"],
    ["T9H2B8", "T9H 2B8", "T9H"],
    ["AB T0H 1M0", "T0H 1M0", "T0H"],
    ["T6B-2W2", "T6B 2W2", "T6B"],
    ["BC VOH 1R5", "V0H 1R5", "V0H"],
    ["V6Z 2M2,", "V6Z 2M2", "V6Z"],
    ["T2S 0B7;T2T 4M2", "T2S 0B7", "T2S"],
    ["#1-33775 ESSENDENE AVE, V2S 2H1", "V2S 2H1", "V2S"],
    ["1V6E 3X2", "V6E 3X2", "V6E"],
  ])("postal %s", (raw, postal, fsa) => {
    expect(parsePostal(raw)).toEqual({ raw, postal, fsa });
  });

  it("postales incompletos conservan el FSA; zips de EE.UU. se descartan", () => {
    expect(parsePostal("T7X")).toEqual({ raw: "T7X", postal: null, fsa: "T7X" });
    expect(parsePostal("59484")).toEqual({ raw: "59484", postal: null, fsa: null });
  });

  it("normaliza webs sin esquema", () => {
    expect(normalizeWebsite("www.teraenv.com")).toBe("https://www.teraenv.com/");
    expect(normalizeWebsite("nada")).toBeNull();
  });
});
