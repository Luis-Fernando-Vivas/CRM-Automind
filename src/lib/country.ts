/**
 * Países que gestiona el CRM. Cada lead pertenece a uno (`leads.pais`) y toda la interfaz
 * trabaja sobre el país activo, que se guarda en una cookie (cualquier usuario puede cambiarlo).
 *
 * Canadá tiene su propia sección; el resto se elige dentro de "Otros". Canadá y Colombia traen
 * catálogo de regiones, mapa y textos legales propios; en los demás la región es texto libre.
 */

type Bounds = [[number, number], [number, number]];
type RegionKind = "Provincia" | "Departamento" | "Estado" | "Región";

/** nombre, moneda, zona horaria, región, [oeste, sur, este, norte], ley de privacidad */
type Row = readonly [string, string, string, RegionKind, readonly [number, number, number, number], string?];

const GDPR = "RGPD";

/** Para añadir un país basta con una fila más. */
const OTHERS = {
  DE: ["Alemania", "EUR", "Europe/Berlin", "Estado", [5.8, 47.2, 15.1, 55.1], GDPR],
  AR: ["Argentina", "ARS", "America/Argentina/Buenos_Aires", "Provincia", [-73.6, -55.1, -53.6, -21.8], "Ley 25.326"],
  AU: ["Australia", "AUD", "Australia/Sydney", "Estado", [112.9, -43.7, 153.7, -10.6], "Privacy Act 1988"],
  AT: ["Austria", "EUR", "Europe/Vienna", "Estado", [9.5, 46.3, 17.2, 49.1], GDPR],
  BE: ["Bélgica", "EUR", "Europe/Brussels", "Provincia", [2.5, 49.4, 6.5, 51.6], GDPR],
  BO: ["Bolivia", "BOB", "America/La_Paz", "Departamento", [-69.7, -22.9, -57.4, -9.6]],
  BR: ["Brasil", "BRL", "America/Sao_Paulo", "Estado", [-74, -33.8, -34.7, 5.3], "LGPD"],
  CL: ["Chile", "CLP", "America/Santiago", "Región", [-75.7, -55.9, -66.4, -17.5], "Ley 19.628"],
  CR: ["Costa Rica", "CRC", "America/Costa_Rica", "Provincia", [-86, 8, -82.5, 11.3], "Ley 8968"],
  CU: ["Cuba", "CUP", "America/Havana", "Provincia", [-85, 19.8, -74.1, 23.3]],
  DK: ["Dinamarca", "DKK", "Europe/Copenhagen", "Región", [8, 54.5, 15.2, 57.8], GDPR],
  EC: ["Ecuador", "USD", "America/Guayaquil", "Provincia", [-81.1, -5.1, -75.2, 1.5], "LOPDP"],
  SV: ["El Salvador", "USD", "America/El_Salvador", "Departamento", [-90.2, 13.1, -87.7, 14.5]],
  AE: ["Emiratos Árabes Unidos", "AED", "Asia/Dubai", "Región", [51.5, 22.6, 56.4, 26.1]],
  ES: ["España", "EUR", "Europe/Madrid", "Provincia", [-9.4, 35.9, 4.4, 43.8], "RGPD y LOPDGDD"],
  US: ["Estados Unidos", "USD", "America/New_York", "Estado", [-125, 24.4, -66.9, 49.4]],
  FI: ["Finlandia", "EUR", "Europe/Helsinki", "Región", [20.5, 59.7, 31.6, 70.1], GDPR],
  FR: ["Francia", "EUR", "Europe/Paris", "Región", [-5.2, 41.3, 9.6, 51.1], GDPR],
  GR: ["Grecia", "EUR", "Europe/Athens", "Región", [19.3, 34.8, 28.3, 41.8], GDPR],
  GT: ["Guatemala", "GTQ", "America/Guatemala", "Departamento", [-92.3, 13.7, -88.2, 17.9]],
  HN: ["Honduras", "HNL", "America/Tegucigalpa", "Departamento", [-89.4, 12.9, -83.1, 16.6]],
  IN: ["India", "INR", "Asia/Kolkata", "Estado", [68.1, 6.7, 97.4, 35.6]],
  IE: ["Irlanda", "EUR", "Europe/Dublin", "Región", [-10.7, 51.4, -5.9, 55.5], GDPR],
  IT: ["Italia", "EUR", "Europe/Rome", "Región", [6.6, 35.4, 18.6, 47.1], GDPR],
  JP: ["Japón", "JPY", "Asia/Tokyo", "Región", [128, 30, 146, 45.6]],
  MA: ["Marruecos", "MAD", "Africa/Casablanca", "Región", [-13.2, 27.6, -1, 36]],
  MX: ["México", "MXN", "America/Mexico_City", "Estado", [-117.2, 14.5, -86.7, 32.8], "LFPDPPP"],
  NI: ["Nicaragua", "NIO", "America/Managua", "Departamento", [-87.7, 10.7, -82.6, 15.1]],
  NO: ["Noruega", "NOK", "Europe/Oslo", "Región", [4.5, 57.9, 31.2, 71.2], GDPR],
  NZ: ["Nueva Zelanda", "NZD", "Pacific/Auckland", "Región", [166.3, -47.4, 178.6, -34.3], "Privacy Act 2020"],
  NL: ["Países Bajos", "EUR", "Europe/Amsterdam", "Provincia", [3.3, 50.7, 7.3, 53.6], GDPR],
  PA: ["Panamá", "USD", "America/Panama", "Provincia", [-83.1, 7.2, -77.1, 9.7], "Ley 81 de 2019"],
  PY: ["Paraguay", "PYG", "America/Asuncion", "Departamento", [-62.7, -27.7, -54.2, -19.2]],
  PE: ["Perú", "PEN", "America/Lima", "Departamento", [-81.4, -18.4, -68.6, 0], "Ley 29733"],
  PL: ["Polonia", "PLN", "Europe/Warsaw", "Región", [14.1, 49, 24.2, 54.9], GDPR],
  PT: ["Portugal", "EUR", "Europe/Lisbon", "Región", [-9.6, 36.9, -6.2, 42.2], GDPR],
  PR: ["Puerto Rico", "USD", "America/Puerto_Rico", "Región", [-67.3, 17.9, -65.2, 18.6]],
  GB: ["Reino Unido", "GBP", "Europe/London", "Región", [-8.7, 49.8, 1.8, 60.9], "UK GDPR"],
  DO: ["República Dominicana", "DOP", "America/Santo_Domingo", "Provincia", [-72.1, 17.5, -68.3, 20], "Ley 172-13"],
  SE: ["Suecia", "SEK", "Europe/Stockholm", "Región", [11, 55.3, 24.2, 69.1], GDPR],
  CH: ["Suiza", "CHF", "Europe/Zurich", "Región", [5.9, 45.8, 10.5, 47.8], "nLPD"],
  UY: ["Uruguay", "UYU", "America/Montevideo", "Departamento", [-58.5, -35, -53.1, -30.1], "Ley 18.331"],
  VE: ["Venezuela", "VES", "America/Caracas", "Estado", [-73.4, 0.6, -59.8, 12.2]],
} as const satisfies Record<string, Row>;

/** Resto del mundo: nombre, moneda y zona horaria. La región es genérica y el mapa abre a escala mundial. */
const WORLD = {
  AF: ["Afganistán", "AFN", "Asia/Kabul"],
  AL: ["Albania", "ALL", "Europe/Tirane"],
  AD: ["Andorra", "EUR", "Europe/Andorra"],
  AO: ["Angola", "AOA", "Africa/Luanda"],
  AG: ["Antigua y Barbuda", "XCD", "America/Antigua"],
  SA: ["Arabia Saudí", "SAR", "Asia/Riyadh"],
  DZ: ["Argelia", "DZD", "Africa/Algiers"],
  AM: ["Armenia", "AMD", "Asia/Yerevan"],
  AW: ["Aruba", "AWG", "America/Aruba"],
  AZ: ["Azerbaiyán", "AZN", "Asia/Baku"],
  BS: ["Bahamas", "BSD", "America/Nassau"],
  BD: ["Bangladés", "BDT", "Asia/Dhaka"],
  BB: ["Barbados", "BBD", "America/Barbados"],
  BH: ["Baréin", "BHD", "Asia/Bahrain"],
  BZ: ["Belice", "BZD", "America/Belize"],
  BJ: ["Benín", "XOF", "Africa/Porto-Novo"],
  BM: ["Bermudas", "BMD", "Atlantic/Bermuda"],
  BY: ["Bielorrusia", "BYN", "Europe/Minsk"],
  MM: ["Birmania (Myanmar)", "MMK", "Asia/Rangoon"],
  BA: ["Bosnia y Herzegovina", "BAM", "Europe/Sarajevo"],
  BW: ["Botsuana", "BWP", "Africa/Gaborone"],
  BN: ["Brunéi", "BND", "Asia/Brunei"],
  BG: ["Bulgaria", "EUR", "Europe/Sofia"],
  BF: ["Burkina Faso", "XOF", "Africa/Ouagadougou"],
  BI: ["Burundi", "BIF", "Africa/Bujumbura"],
  BT: ["Bután", "BTN", "Asia/Thimphu"],
  CV: ["Cabo Verde", "CVE", "Atlantic/Cape_Verde"],
  KH: ["Camboya", "KHR", "Asia/Phnom_Penh"],
  CM: ["Camerún", "XAF", "Africa/Douala"],
  QA: ["Catar", "QAR", "Asia/Qatar"],
  TD: ["Chad", "XAF", "Africa/Ndjamena"],
  CN: ["China", "CNY", "Asia/Shanghai"],
  CY: ["Chipre", "EUR", "Asia/Nicosia"],
  VA: ["Ciudad del Vaticano", "EUR", "Europe/Vatican"],
  KM: ["Comoras", "KMF", "Indian/Comoro"],
  KP: ["Corea del Norte", "KPW", "Asia/Pyongyang"],
  KR: ["Corea del Sur", "KRW", "Asia/Seoul"],
  CI: ["Costa de Marfil", "XOF", "Africa/Abidjan"],
  HR: ["Croacia", "EUR", "Europe/Zagreb"],
  CW: ["Curazao", "XCG", "America/Curacao"],
  DM: ["Dominica", "XCD", "America/Dominica"],
  EG: ["Egipto", "EGP", "Africa/Cairo"],
  ER: ["Eritrea", "ERN", "Africa/Asmera"],
  SK: ["Eslovaquia", "EUR", "Europe/Bratislava"],
  SI: ["Eslovenia", "EUR", "Europe/Ljubljana"],
  EE: ["Estonia", "EUR", "Europe/Tallinn"],
  SZ: ["Esuatini", "SZL", "Africa/Mbabane"],
  ET: ["Etiopía", "ETB", "Africa/Addis_Ababa"],
  PH: ["Filipinas", "PHP", "Asia/Manila"],
  FJ: ["Fiyi", "FJD", "Pacific/Fiji"],
  GA: ["Gabón", "XAF", "Africa/Libreville"],
  GM: ["Gambia", "GMD", "Africa/Banjul"],
  GE: ["Georgia", "GEL", "Asia/Tbilisi"],
  GH: ["Ghana", "GHS", "Africa/Accra"],
  GI: ["Gibraltar", "GIP", "Europe/Gibraltar"],
  GD: ["Granada", "XCD", "America/Grenada"],
  GL: ["Groenlandia", "DKK", "America/Godthab"],
  GP: ["Guadalupe", "EUR", "America/Guadeloupe"],
  GU: ["Guam", "USD", "Pacific/Guam"],
  GF: ["Guayana Francesa", "EUR", "America/Cayenne"],
  GN: ["Guinea", "GNF", "Africa/Conakry"],
  GQ: ["Guinea Ecuatorial", "XAF", "Africa/Malabo"],
  GW: ["Guinea-Bisáu", "XOF", "Africa/Bissau"],
  GY: ["Guyana", "GYD", "America/Guyana"],
  HT: ["Haití", "HTG", "America/Port-au-Prince"],
  HK: ["Hong Kong", "HKD", "Asia/Hong_Kong"],
  HU: ["Hungría", "HUF", "Europe/Budapest"],
  ID: ["Indonesia", "IDR", "Asia/Jakarta"],
  IQ: ["Irak", "IQD", "Asia/Baghdad"],
  IR: ["Irán", "IRR", "Asia/Tehran"],
  IS: ["Islandia", "ISK", "Atlantic/Reykjavik"],
  KY: ["Islas Caimán", "KYD", "America/Cayman"],
  MH: ["Islas Marshall", "USD", "Pacific/Majuro"],
  SB: ["Islas Salomón", "SBD", "Pacific/Guadalcanal"],
  VG: ["Islas Vírgenes Británicas", "USD", "America/Tortola"],
  VI: ["Islas Vírgenes de EE. UU.", "USD", "America/St_Thomas"],
  IL: ["Israel", "ILS", "Asia/Jerusalem"],
  JM: ["Jamaica", "JMD", "America/Jamaica"],
  JO: ["Jordania", "JOD", "Asia/Amman"],
  KZ: ["Kazajistán", "KZT", "Asia/Almaty"],
  KE: ["Kenia", "KES", "Africa/Nairobi"],
  KG: ["Kirguistán", "KGS", "Asia/Bishkek"],
  KI: ["Kiribati", "AUD", "Pacific/Tarawa"],
  XK: ["Kosovo", "EUR", "Europe/Belgrade"],
  KW: ["Kuwait", "KWD", "Asia/Kuwait"],
  LA: ["Laos", "LAK", "Asia/Vientiane"],
  LS: ["Lesoto", "LSL", "Africa/Maseru"],
  LV: ["Letonia", "EUR", "Europe/Riga"],
  LB: ["Líbano", "LBP", "Asia/Beirut"],
  LR: ["Liberia", "LRD", "Africa/Monrovia"],
  LY: ["Libia", "LYD", "Africa/Tripoli"],
  LI: ["Liechtenstein", "CHF", "Europe/Vaduz"],
  LT: ["Lituania", "EUR", "Europe/Vilnius"],
  LU: ["Luxemburgo", "EUR", "Europe/Luxembourg"],
  MO: ["Macao", "MOP", "Asia/Macau"],
  MK: ["Macedonia del Norte", "MKD", "Europe/Skopje"],
  MG: ["Madagascar", "MGA", "Indian/Antananarivo"],
  MY: ["Malasia", "MYR", "Asia/Kuala_Lumpur"],
  MW: ["Malaui", "MWK", "Africa/Blantyre"],
  MV: ["Maldivas", "MVR", "Indian/Maldives"],
  ML: ["Malí", "XOF", "Africa/Bamako"],
  MT: ["Malta", "EUR", "Europe/Malta"],
  MQ: ["Martinica", "EUR", "America/Martinique"],
  MU: ["Mauricio", "MUR", "Indian/Mauritius"],
  MR: ["Mauritania", "MRU", "Africa/Nouakchott"],
  FM: ["Micronesia", "USD", "Pacific/Ponape"],
  MD: ["Moldavia", "MDL", "Europe/Chisinau"],
  MC: ["Mónaco", "EUR", "Europe/Monaco"],
  MN: ["Mongolia", "MNT", "Asia/Ulaanbaatar"],
  ME: ["Montenegro", "EUR", "Europe/Podgorica"],
  MZ: ["Mozambique", "MZN", "Africa/Maputo"],
  NA: ["Namibia", "NAD", "Africa/Windhoek"],
  NR: ["Nauru", "AUD", "Pacific/Nauru"],
  NP: ["Nepal", "NPR", "Asia/Katmandu"],
  NE: ["Níger", "XOF", "Africa/Niamey"],
  NG: ["Nigeria", "NGN", "Africa/Lagos"],
  NC: ["Nueva Caledonia", "XPF", "Pacific/Noumea"],
  OM: ["Omán", "OMR", "Asia/Muscat"],
  PK: ["Pakistán", "PKR", "Asia/Karachi"],
  PW: ["Palaos", "USD", "Pacific/Palau"],
  PS: ["Palestina", "ILS", "Asia/Hebron"],
  PG: ["Papúa Nueva Guinea", "PGK", "Pacific/Port_Moresby"],
  PF: ["Polinesia Francesa", "XPF", "Pacific/Tahiti"],
  CF: ["República Centroafricana", "XAF", "Africa/Bangui"],
  CZ: ["República Checa", "CZK", "Europe/Prague"],
  CG: ["República del Congo", "XAF", "Africa/Brazzaville"],
  CD: ["República Democrática del Congo", "CDF", "Africa/Kinshasa"],
  RE: ["Reunión", "EUR", "Indian/Reunion"],
  RW: ["Ruanda", "RWF", "Africa/Kigali"],
  RO: ["Rumanía", "RON", "Europe/Bucharest"],
  RU: ["Rusia", "RUB", "Europe/Moscow"],
  WS: ["Samoa", "WST", "Pacific/Apia"],
  KN: ["San Cristóbal y Nieves", "XCD", "America/St_Kitts"],
  SM: ["San Marino", "EUR", "Europe/San_Marino"],
  VC: ["San Vicente y las Granadinas", "XCD", "America/St_Vincent"],
  LC: ["Santa Lucía", "XCD", "America/St_Lucia"],
  ST: ["Santo Tomé y Príncipe", "STN", "Africa/Sao_Tome"],
  SN: ["Senegal", "XOF", "Africa/Dakar"],
  RS: ["Serbia", "RSD", "Europe/Belgrade"],
  SC: ["Seychelles", "SCR", "Indian/Mahe"],
  SL: ["Sierra Leona", "SLE", "Africa/Freetown"],
  SG: ["Singapur", "SGD", "Asia/Singapore"],
  SX: ["Sint Maarten", "XCG", "America/Lower_Princes"],
  SY: ["Siria", "SYP", "Asia/Damascus"],
  SO: ["Somalia", "SOS", "Africa/Mogadishu"],
  LK: ["Sri Lanka", "LKR", "Asia/Colombo"],
  ZA: ["Sudáfrica", "ZAR", "Africa/Johannesburg"],
  SD: ["Sudán", "SDG", "Africa/Khartoum"],
  SS: ["Sudán del Sur", "SSP", "Africa/Juba"],
  SR: ["Surinam", "SRD", "America/Paramaribo"],
  TH: ["Tailandia", "THB", "Asia/Bangkok"],
  TW: ["Taiwán", "TWD", "Asia/Taipei"],
  TZ: ["Tanzania", "TZS", "Africa/Dar_es_Salaam"],
  TJ: ["Tayikistán", "TJS", "Asia/Dushanbe"],
  TL: ["Timor Oriental", "USD", "Asia/Dili"],
  TG: ["Togo", "XOF", "Africa/Lome"],
  TO: ["Tonga", "TOP", "Pacific/Tongatapu"],
  TT: ["Trinidad y Tobago", "TTD", "America/Port_of_Spain"],
  TN: ["Túnez", "TND", "Africa/Tunis"],
  TM: ["Turkmenistán", "TMT", "Asia/Ashgabat"],
  TR: ["Turquía", "TRY", "Europe/Istanbul"],
  TV: ["Tuvalu", "AUD", "Pacific/Funafuti"],
  UA: ["Ucrania", "UAH", "Europe/Kiev"],
  UG: ["Uganda", "UGX", "Africa/Kampala"],
  UZ: ["Uzbekistán", "UZS", "Asia/Tashkent"],
  VU: ["Vanuatu", "VUV", "Pacific/Efate"],
  VN: ["Vietnam", "VND", "Asia/Saigon"],
  YE: ["Yemen", "YER", "Asia/Aden"],
  DJ: ["Yibuti", "DJF", "Africa/Djibouti"],
  ZM: ["Zambia", "ZMW", "Africa/Lusaka"],
  ZW: ["Zimbabue", "USD", "Africa/Harare"],
} as const satisfies Record<string, readonly [string, string, string]>;

/** Países con catálogo de regiones, mapa y textos legales propios. */
export type CatalogPais = "CA" | "CO";
export type Pais = CatalogPais | keyof typeof OTHERS | keyof typeof WORLD;

/** Ámbito "Todos": junta los países que tienen leads. "ZZ" es un código ISO reservado que ningún país usa. */
export const ALL = "ZZ";
/** Lo que se está viendo: un país o todos a la vez. */
export type Scope = Pais | typeof ALL;

export const PAIS_COOKIE = "am_pais";
export const DEFAULT_PAIS: Pais = "CA";
/** País que abre "Otros" la primera vez (es el que ya tiene leads importados). */
export const DEFAULT_OTHER: Pais = "CO";

export interface CountryMeta {
  code: Scope;
  name: string;
  /** "Provincia" / "Departamento" / "Estado" / "Región" */
  region: string;
  regionPlural: string;
  /** Zona horaria de referencia para "hoy" en el tablero. */
  tz: string;
  currency: string;
  currencyLocale: string;
  /** Encuadre inicial del mapa: [[oeste, sur], [este, norte]] */
  bounds: Bounds;
  /** Coordenadas plausibles; fuera de ellas se descartan al importar. */
  latRange: [number, number];
  lonRange: [number, number];
  /** Normativa de privacidad de referencia (texto corto para la interfaz). */
  privacyLaw: string;
  /** Norma que regula el contacto comercial (consentimiento, "no contactar"). */
  contactLaw: string;
  /** Recordatorio breve sobre esa norma para la ficha del lead (opcional). */
  contactNote?: string;
}

const PLURAL: Record<RegionKind, string> = { Provincia: "Provincias", Departamento: "Departamentos", Estado: "Estados", "Región": "Regiones" };

function fromRow(code: string, [name, currency, tz, region, [w, s, e, n], privacyLaw]: Row): CountryMeta {
  return {
    code: code as Pais,
    name,
    region,
    regionPlural: PLURAL[region],
    tz,
    currency,
    currencyLocale: `es-${code}`,
    bounds: [[w, s], [e, n]],
    // El encuadre es aproximado (deja fuera islas y territorios): no sirve para descartar coordenadas
    latRange: [-90, 90],
    lonRange: [-180, 180],
    privacyLaw: privacyLaw ?? "Normativa local de protección de datos",
    contactLaw: "normativa local",
  };
}

export const COUNTRY_META = {
  ...Object.fromEntries(Object.entries(WORLD).map(([code, [name, currency, tz]]) => [code, fromRow(code, [name, currency, tz, "Región", [-170, -55, 179, 75]])])),
  ...Object.fromEntries(Object.entries(OTHERS).map(([code, row]) => [code, fromRow(code, row)])),
  CA: {
    code: "CA",
    name: "Canadá",
    region: "Provincia",
    regionPlural: "Provincias",
    tz: "America/Toronto",
    currency: "CAD",
    currencyLocale: "es-CA",
    bounds: [
      [-141, 41.5],
      [-52, 70],
    ],
    latRange: [40, 85],
    lonRange: [-142, -50],
    privacyLaw: "PIPEDA y Ley 25 de Quebec",
    contactLaw: "CASL",
  },
  CO: {
    code: "CO",
    name: "Colombia",
    region: "Departamento",
    regionPlural: "Departamentos",
    tz: "America/Bogota",
    currency: "COP",
    currencyLocale: "es-CO",
    bounds: [
      [-79.5, -4.3],
      [-66.8, 12.6],
    ],
    // Incluye el archipiélago de San Andrés (≈ -81.7, 12.5)
    latRange: [-4.5, 13.6],
    lonRange: [-82, -66.5],
    privacyLaw: "Ley 1581 de 2012 (Habeas Data)",
    contactLaw: "Ley 2300",
    contactNote: "La Ley 2300 de 2023 limita el contacto comercial a lunes–viernes de 7:00 a 19:00 y sábados de 8:00 a 15:00; nunca domingos ni festivos.",
  },
} as Record<Pais, CountryMeta>;

const ALL_META: CountryMeta = {
  code: ALL,
  name: "Todos los países",
  region: "País",
  regionPlural: "Países",
  tz: "America/Bogota",
  currency: "USD",
  currencyLocale: "es",
  bounds: [[-170, -55], [179, 75]],
  latRange: [-90, 90],
  lonRange: [-180, 180],
  privacyLaw: "Normativa de cada país",
  contactLaw: "normativa de cada país",
};
export const scopeMeta = (s: Scope): CountryMeta => (s === ALL ? ALL_META : COUNTRY_META[s]);

/** Todos los países: Canadá primero y el resto por orden alfabético. */
export const OTHER_COUNTRIES = (Object.keys(COUNTRY_META) as Pais[])
  .filter((c) => c !== "CA")
  .sort((a, b) => COUNTRY_META[a].name.localeCompare(COUNTRY_META[b].name, "es"));
export const COUNTRIES: Pais[] = ["CA", ...OTHER_COUNTRIES];

export function isPais(v: unknown): v is Pais {
  return typeof v === "string" && Object.hasOwn(COUNTRY_META, v);
}

export function parsePais(v: unknown): Pais {
  const s = typeof v === "string" ? v.trim().toUpperCase() : "";
  return isPais(s) ? s : DEFAULT_PAIS;
}

export const parseScope = (v: unknown): Scope => (v === ALL ? ALL : parsePais(v));

export const hasRegionCatalog = (p: Scope): p is CatalogPais => p === "CA" || p === "CO";

/** Con `code`, muestra "12.000 CAD" en vez de "$12,000": necesario cuando conviven varias monedas con "$". */
export function formatMoney(n: number, p: Pais, code = false): string {
  const m = COUNTRY_META[p];
  return new Intl.NumberFormat(code ? "es" : m.currencyLocale, { style: "currency", currency: m.currency, currencyDisplay: code ? "code" : "symbol", maximumFractionDigits: 0 }).format(Math.round(n));
}

/** Importes por país de los leads. Nunca se suman entre monedas distintas. */
export type Amounts = Partial<Record<Pais, number>>;

export function formatAmounts(amounts: Amounts, scope: Scope): string {
  if (scope !== ALL) return formatMoney(amounts[scope] ?? 0, scope);
  const byCurrency = new Map<string, { pais: Pais; n: number }>();
  for (const [pais, n] of Object.entries(amounts) as [Pais, number][]) {
    if (!n) continue;
    const cur = COUNTRY_META[pais].currency;
    const prev = byCurrency.get(cur);
    byCurrency.set(cur, { pais: prev?.pais ?? pais, n: (prev?.n ?? 0) + n });
  }
  return [...byCurrency.values()].map((x) => formatMoney(x.n, x.pais, true)).join(" + ") || "0";
}

export function sumAmounts(leads: { pais: Pais; deal_value: string | number | null }[]): Amounts {
  const out: Amounts = {};
  for (const l of leads) if (l.deal_value) out[l.pais] = (out[l.pais] ?? 0) + Number(l.deal_value);
  return out;
}

export const hasAmount = (a: Amounts) => Object.values(a).some((n) => n > 0);

/** "Medellín, ANT"; en "Todos" añade el país. */
export function placeLabel(l: { ciudad: string | null; provincia: string; pais: Pais }, scope: Scope): string {
  return [l.ciudad, l.provincia === "NA" && scope === ALL ? null : l.provincia, scope === ALL ? COUNTRY_META[l.pais].name : null].filter(Boolean).join(", ");
}
