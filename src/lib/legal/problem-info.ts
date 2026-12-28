/**
 * Explicación breve de cada problema detectado y por qué supone un riesgo en el país del lead.
 * Pensado como argumento de venta; no constituye asesoría legal.
 *
 * Canadá:
 *  - PIPEDA (Personal Information Protection and Electronic Documents Act), principios del Anexo 1.
 *  - Quebec: Loi 25 (Loi modernisant des dispositions législatives en matière de protection des
 *    renseignements personnels). Sanciones administrativas de hasta 10 M$ o el 2 % de la facturación
 *    mundial, y penales de hasta 25 M$ o el 4 %.
 *
 * Colombia:
 *  - Ley Estatutaria 1581 de 2012 (protección de datos personales, «habeas data»). Autoridad: la
 *    Superintendencia de Industria y Comercio (SIC). Sanciones (art. 23): multas de hasta 2.000 SMMLV,
 *    suspensión de actividades hasta 6 meses y cierre.
 *  - Decreto 1377 de 2013 (compilado en el Decreto 1074 de 2015, cap. 25): contenido mínimo de la
 *    política de tratamiento (art. 13) y autorización del titular (art. 5).
 */
import { COUNTRY_META, type Pais } from "@/lib/country";

export type Severity = "alta" | "media" | "baja";
export type RiskKind = "legal" | "seguridad" | "comercial";

export interface LawNote {
  /** "PIPEDA", "Ley 1581 de 2012"… */
  name: string;
  text: string;
  /** Solo aplica a negocios de Quebec (se indica "si opera en Quebec" al resto). */
  quebecOnly?: boolean;
}

export interface ProblemInfo {
  title: string;
  icon: "shield-off" | "user-x" | "cookie" | "gauge" | "server-crash" | "lock-open" | "smartphone" | "alert";
  severity: Severity;
  kind: RiskKind;
  summary: string;
  laws: LawNote[];
  pitch: string;
  cites: string[];
}

type Base = Omit<ProblemInfo, "laws" | "pitch" | "cites">;
type CountryPart = Pick<ProblemInfo, "laws" | "pitch" | "cites">;

const BASE: Record<string, Base> = {
  sin_politica_privacidad: {
    title: "Sin política de privacidad",
    icon: "shield-off",
    severity: "alta",
    kind: "legal",
    summary: "La web recoge datos (formularios, analítica, cookies) sin explicar qué hace con ellos.",
  },
  sin_responsable_privacidad: {
    title: "Sin responsable de privacidad identificado",
    icon: "user-x",
    severity: "media",
    kind: "legal",
    summary: "Hay política, pero no indica quién responde de la protección de datos ni cómo contactarle.",
  },
  sin_politica_tratamiento: {
    title: "Sin política de tratamiento de datos",
    icon: "shield-off",
    severity: "alta",
    kind: "legal",
    summary: "La web recoge datos personales (formularios, analítica, cookies) sin publicar su política de tratamiento.",
  },
  sin_derechos_titular: {
    title: "La política no informa los derechos del titular",
    icon: "user-x",
    severity: "media",
    kind: "legal",
    summary: "Hay política, pero no explica que el usuario puede conocer, actualizar, rectificar o suprimir sus datos.",
  },
  sin_canal_reclamos: {
    title: "Sin canal de consultas y reclamos",
    icon: "user-x",
    severity: "media",
    kind: "legal",
    summary: "La política no indica a qué persona, área o correo dirigir consultas y reclamos sobre los datos.",
  },
  rastreadores_sin_aviso: {
    title: "Rastreadores sin aviso de cookies",
    icon: "cookie",
    severity: "alta",
    kind: "legal",
    summary: "Se cargan herramientas como Google Analytics o Meta Pixel sin informar ni ofrecer opción de rechazo.",
  },
  sin_https: {
    title: "Sin HTTPS",
    icon: "lock-open",
    severity: "alta",
    kind: "seguridad",
    summary: "Los datos de los formularios viajan sin cifrar y el navegador muestra «No seguro».",
  },
  lenta: {
    title: "Web lenta",
    icon: "gauge",
    severity: "baja",
    kind: "comercial",
    summary: "La página tarda demasiado en cargar; muchos visitantes se van antes de verla.",
  },
  dns_no_resuelve: {
    title: "Dominio caído (DNS)",
    icon: "server-crash",
    severity: "alta",
    kind: "comercial",
    summary: "El dominio no resuelve: la web no carga y el email asociado puede dejar de funcionar.",
  },
  no_movil: {
    title: "No adaptada a móvil",
    icon: "smartphone",
    severity: "media",
    kind: "comercial",
    summary: "La web no se adapta a pantallas pequeñas, por donde llega la mayoría del tráfico.",
  },
};

const CANADA: Record<string, CountryPart> = {
  sin_politica_privacidad: {
    laws: [
      { name: "PIPEDA", text: "El principio de transparencia (4.8) exige que la organización ponga a disposición, de forma accesible, información sobre sus prácticas de gestión de datos personales." },
      { name: "Quebec · Ley 25", quebecOnly: true, text: "Obliga a publicar en el sitio web una política de confidencialidad en términos claros y sencillos cuando se recogen datos por medios tecnológicos." },
    ],
    pitch: "Redactamos y publicamos una política adaptada a PIPEDA (y a la Ley 25 si opera en Quebec).",
    cites: ["PIPEDA 4.8", "Ley 25 art. 3.2"],
  },
  sin_responsable_privacidad: {
    laws: [
      { name: "PIPEDA", text: "El principio de responsabilidad (4.1) exige designar a una o varias personas responsables del cumplimiento y dar a conocer su identidad a quien lo solicite." },
      { name: "Quebec · Ley 25", quebecOnly: true, text: "La persona de mayor autoridad es la responsable por defecto, y su cargo y datos de contacto deben publicarse en el sitio web." },
    ],
    pitch: "Añadimos el responsable designado y un canal de contacto para solicitudes de acceso y rectificación.",
    cites: ["PIPEDA 4.1", "Ley 25 art. 3.1"],
  },
  rastreadores_sin_aviso: {
    laws: [
      { name: "PIPEDA", text: "El consentimiento debe ser significativo: la guía del Comisionado de Privacidad exige informar de forma clara del seguimiento y la publicidad basada en comportamiento, y ofrecer una forma sencilla de rechazarlos." },
      { name: "Quebec · Ley 25", quebecOnly: true, text: "Exige que las tecnologías que permiten identificar, localizar o perfilar a una persona estén desactivadas por defecto y que se informe de su uso." },
    ],
    pitch: "Instalamos un banner de consentimiento que bloquea los rastreadores hasta que el usuario acepta.",
    cites: ["PIPEDA 4.3", "Ley 25 art. 8.1"],
  },
  sin_https: {
    laws: [
      { name: "PIPEDA", text: "El principio de salvaguardas (4.7) exige medidas de seguridad adecuadas a la sensibilidad de los datos. Las brechas con riesgo real de daño deben notificarse al Comisionado y a los afectados." },
      { name: "Quebec · Ley 25", quebecOnly: true, text: "Exige medidas de seguridad razonables y notificar los incidentes de confidencialidad que presenten riesgo de perjuicio grave." },
    ],
    pitch: "Migramos la web a HTTPS con certificado gratuito y redirecciones correctas.",
    cites: ["PIPEDA 4.7", "Ley 25 art. 10"],
  },
  lenta: {
    laws: [{ name: "Impacto", text: "No es un incumplimiento legal, pero afecta a la conversión y al posicionamiento en Google (Core Web Vitals)." }],
    pitch: "Optimizamos imágenes, caché y alojamiento para bajar el tiempo de carga.",
    cites: [],
  },
  dns_no_resuelve: {
    laws: [{ name: "Impacto", text: "No es un incumplimiento en sí, pero un dominio caducado puede ser registrado por terceros y usado para suplantar al negocio." }],
    pitch: "Recuperamos el dominio, restauramos la web y aseguramos su renovación.",
    cites: [],
  },
  no_movil: {
    laws: [{ name: "Accesibilidad", text: "No es un requisito de privacidad. En Ontario, la AODA exige sitios web accesibles (WCAG 2.0 AA) a organizaciones privadas con 50 empleados o más." }],
    pitch: "Rediseñamos la web en formato responsive y accesible.",
    cites: ["AODA"],
  },
};

const COLOMBIA: Record<string, CountryPart> = {
  sin_politica_tratamiento: {
    laws: [
      { name: "Ley 1581 de 2012", text: "Todo responsable debe adoptar un manual interno de políticas y procedimientos para garantizar el cumplimiento de la ley (art. 17, lit. k). La SIC puede imponer multas de hasta 2.000 salarios mínimos (art. 23)." },
      { name: "Decreto 1377 de 2013", text: "La política de tratamiento debe constar por escrito y fijar un contenido mínimo: identificación del responsable, finalidad, derechos del titular, canal de atención y procedimiento (art. 13)." },
    ],
    pitch: "Redactamos y publicamos la política de tratamiento y el aviso de privacidad conforme a la Ley 1581 y el Decreto 1377.",
    cites: ["Ley 1581 art. 17 k", "Dec. 1377 art. 13"],
  },
  sin_derechos_titular: {
    laws: [
      { name: "Ley 1581 de 2012", text: "El titular puede conocer, actualizar y rectificar sus datos, pedir prueba de la autorización, revocarla, solicitar la supresión y quejarse ante la SIC (art. 8). El responsable debe informarle de estos derechos (art. 12)." },
      { name: "Decreto 1377 de 2013", text: "La política debe enumerar los derechos que le asisten como titular (art. 13, num. 3)." },
    ],
    pitch: "Completamos la política con los derechos del titular y el procedimiento para ejercerlos.",
    cites: ["Ley 1581 art. 8", "Dec. 1377 art. 13.3"],
  },
  sin_canal_reclamos: {
    laws: [
      { name: "Ley 1581 de 2012", text: "Las consultas deben responderse en 10 días hábiles y los reclamos en 15 (arts. 14 y 15); el responsable debe tramitarlos en esos plazos (art. 17)." },
      { name: "Decreto 1377 de 2013", text: "La política debe indicar la persona o área responsable de atender peticiones, consultas y reclamos (art. 13, num. 4) y el procedimiento para hacerlo (num. 5)." },
    ],
    pitch: "Habilitamos un canal de atención (correo y formulario) y lo publicamos en la política.",
    cites: ["Ley 1581 arts. 14–15", "Dec. 1377 art. 13.4"],
  },
  rastreadores_sin_aviso: {
    laws: [
      { name: "Ley 1581 de 2012", text: "Recoger datos personales —como identificadores y hábitos de navegación— requiere autorización previa, expresa e informada del titular (art. 9) e informarle de la finalidad (art. 12)." },
      { name: "Decreto 1377 de 2013", text: "La autorización debe obtenerse a más tardar en el momento de la recolección y poder consultarse después (arts. 5 y 7)." },
    ],
    pitch: "Instalamos un banner de consentimiento que bloquea los rastreadores hasta que el usuario acepta y guarda la prueba de la autorización.",
    cites: ["Ley 1581 art. 9", "Ley 1581 art. 12"],
  },
  sin_https: {
    laws: [
      { name: "Ley 1581 de 2012", text: "El principio de seguridad exige las medidas técnicas necesarias para evitar el acceso no autorizado (art. 4, lit. g; art. 17, lit. d). Las violaciones de los códigos de seguridad deben informarse a la SIC (art. 17, lit. n)." },
    ],
    pitch: "Migramos la web a HTTPS con certificado gratuito y redirecciones correctas.",
    cites: ["Ley 1581 art. 4 g", "Ley 1581 art. 17 d"],
  },
  lenta: CANADA.lenta!,
  dns_no_resuelve: CANADA.dns_no_resuelve!,
  no_movil: {
    laws: [{ name: "Accesibilidad", text: "No es un requisito para empresas privadas. Las entidades públicas sí deben cumplir los estándares de accesibilidad web de la Resolución 1519 de 2020 de MinTIC." }],
    pitch: "Rediseñamos la web en formato responsive y accesible.",
    cites: [],
  },
};

const BY_COUNTRY: Partial<Record<Pais, Record<string, CountryPart>>> = { CA: CANADA, CO: COLOMBIA };

/** Países sin textos propios: mismo hallazgo, sin citar leyes de Canadá ni de Colombia. */
function genericPart(tag: string, pais: Pais): CountryPart | undefined {
  const part = CANADA[tag] ?? COLOMBIA[tag];
  if (!part || tag === "lenta" || tag === "dns_no_resuelve") return part;
  if (tag === "no_movil") {
    return { ...part, cites: [], laws: [{ name: "Impacto", text: "Afecta a la conversión y al posicionamiento en buscadores. Comprueba si la normativa local exige accesibilidad web." }] };
  }
  return {
    laws: [{ name: COUNTRY_META[pais].privacyLaw, text: "Comprueba qué exige exactamente en este punto antes de usarlo como argumento." }],
    pitch: tag.startsWith("sin_politica") ? "Redactamos y publicamos una política de privacidad adaptada a la normativa local." : part.pitch,
    cites: [],
  };
}

export function problemInfo(tag: string, pais: Pais = "CA"): ProblemInfo {
  const base = BASE[tag];
  const own = BY_COUNTRY[pais];
  const part = own ? (own[tag] ?? CANADA[tag] ?? COLOMBIA[tag]) : genericPart(tag, pais);
  if (base && part) return { ...base, ...part };
  return {
    title: tag.replace(/^otro:/, "").replace(/_/g, " "),
    icon: "alert",
    severity: "media",
    kind: "legal",
    summary: "Problema detectado durante el análisis de la web.",
    laws: [{ name: "Revisión", text: "Revisar caso a caso." }],
    pitch: "Revisamos el problema y proponemos una solución.",
    cites: [],
  };
}

export const LEAD_TYPE_PITCH: Record<string, { title: string; summary: string; summaryCo?: string }> = {
  sin_web: {
    title: "Sin web",
    summary: "El negocio no tiene web propia: pierde las búsquedas locales y depende de directorios de terceros.",
  },
  solo_red_social: {
    title: "Solo redes sociales",
    summary: "Su presencia online se limita a redes sociales: no controla el canal y no aparece bien en buscadores.",
  },
  web_caida: {
    title: "Web caída",
    summary: "Tenía web, pero ahora no responde. Los clientes que la buscan encuentran un error.",
  },
  fallo_privacidad: {
    title: "Fallos de privacidad",
    summary: "La web incumple obligaciones de privacidad canadienses. Es un riesgo de sanción y de reputación.",
    summaryCo: "La web incumple la Ley 1581 de protección de datos. La SIC puede sancionar con multas de hasta 2.000 salarios mínimos.",
  },
};

export function leadTypePitch(tipo: string, pais: Pais): { title: string; summary: string } | undefined {
  const p = LEAD_TYPE_PITCH[tipo];
  if (!p) return undefined;
  if (tipo === "fallo_privacidad" && !BY_COUNTRY[pais]) {
    return { title: p.title, summary: "La web presenta fallos de privacidad que pueden incumplir la normativa local. Es un riesgo de sanción y de reputación." };
  }
  return { title: p.title, summary: pais === "CO" && p.summaryCo ? p.summaryCo : p.summary };
}

export const LEGAL_DISCLAIMER = "Información orientativa con fines comerciales; no constituye asesoría legal.";
