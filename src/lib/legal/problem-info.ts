/**
 * Explicación breve de cada problema detectado y por qué supone un riesgo en Canadá.
 * Pensado como argumento de venta; no constituye asesoría legal.
 *
 * Referencias:
 *  - PIPEDA (Personal Information Protection and Electronic Documents Act), principios del Anexo 1.
 *  - Quebec: Loi 25 (Loi modernisant des dispositions législatives en matière de protection des
 *    renseignements personnels), que modifica la Ley sobre la protección de la información personal
 *    en el sector privado. Sanciones administrativas de hasta 10 M$ o el 2 % de la facturación mundial,
 *    y penales de hasta 25 M$ o el 4 %.
 */

export type Severity = "alta" | "media" | "baja";
export type RiskKind = "legal" | "seguridad" | "comercial";

export interface ProblemInfo {
  title: string;
  icon: "shield-off" | "user-x" | "cookie" | "gauge" | "server-crash" | "lock-open" | "smartphone" | "alert";
  severity: Severity;
  kind: RiskKind;
  summary: string;
  pipeda: string;
  quebec: string;
  pitch: string;
  cites?: string[];
}

export const PROBLEM_INFO: Record<string, ProblemInfo> = {
  sin_politica_privacidad: {
    title: "Sin política de privacidad",
    icon: "shield-off",
    severity: "alta",
    kind: "legal",
    summary: "La web recoge datos (formularios, analítica, cookies) sin explicar qué hace con ellos.",
    pipeda: "El principio de transparencia (4.8) exige que la organización ponga a disposición, de forma accesible, información sobre sus prácticas de gestión de datos personales.",
    quebec: "La Ley 25 obliga a publicar en el sitio web una política de confidencialidad en términos claros y sencillos cuando se recogen datos por medios tecnológicos.",
    pitch: "Redactamos y publicamos una política adaptada a PIPEDA (y a la Ley 25 si opera en Quebec).",
  },
  sin_responsable_privacidad: {
    title: "Sin responsable de privacidad identificado",
    icon: "user-x",
    severity: "media",
    kind: "legal",
    summary: "Hay política, pero no indica quién responde de la protección de datos ni cómo contactarle.",
    pipeda: "El principio de responsabilidad (4.1) exige designar a una o varias personas responsables del cumplimiento y dar a conocer su identidad a quien lo solicite.",
    quebec: "Con la Ley 25, la persona de mayor autoridad es la responsable por defecto, y su cargo y datos de contacto deben publicarse en el sitio web.",
    pitch: "Añadimos el responsable designado y un canal de contacto para solicitudes de acceso y rectificación.",
  },
  rastreadores_sin_aviso: {
    title: "Rastreadores sin aviso de cookies",
    icon: "cookie",
    severity: "alta",
    kind: "legal",
    summary: "Se cargan herramientas como Google Analytics o Meta Pixel sin informar ni ofrecer opción de rechazo.",
    pipeda: "El consentimiento debe ser significativo: la guía del Comisionado de Privacidad exige informar de forma clara del seguimiento y la publicidad basada en comportamiento, y ofrecer una forma sencilla de rechazarlos.",
    quebec: "La Ley 25 exige que las tecnologías que permiten identificar, localizar o perfilar a una persona estén desactivadas por defecto y que se informe de su uso.",
    pitch: "Instalamos un banner de consentimiento que bloquea los rastreadores hasta que el usuario acepta.",
  },
  sin_https: {
    title: "Sin HTTPS",
    icon: "lock-open",
    severity: "alta",
    kind: "seguridad",
    summary: "Los datos de los formularios viajan sin cifrar y el navegador muestra «No seguro».",
    pipeda: "El principio de salvaguardas (4.7) exige medidas de seguridad adecuadas a la sensibilidad de los datos. Las brechas con riesgo real de daño deben notificarse al Comisionado y a los afectados.",
    quebec: "La Ley 25 exige medidas de seguridad razonables y notificar los incidentes de confidencialidad que presenten riesgo de perjuicio grave.",
    pitch: "Migramos la web a HTTPS con certificado gratuito y redirecciones correctas.",
  },
  lenta: {
    title: "Web lenta",
    icon: "gauge",
    severity: "baja",
    kind: "comercial",
    summary: "La página tarda demasiado en cargar; muchos visitantes se van antes de verla.",
    pipeda: "No es un incumplimiento legal, pero afecta a la conversión y al posicionamiento en Google (Core Web Vitals).",
    quebec: "—",
    pitch: "Optimizamos imágenes, caché y alojamiento para bajar el tiempo de carga.",
  },
  dns_no_resuelve: {
    title: "Dominio caído (DNS)",
    icon: "server-crash",
    severity: "alta",
    kind: "comercial",
    summary: "El dominio no resuelve: la web no carga y el email asociado puede dejar de funcionar.",
    pipeda: "No es un incumplimiento en sí, pero un dominio caducado puede ser registrado por terceros y usado para suplantar al negocio.",
    quebec: "—",
    pitch: "Recuperamos el dominio, restauramos la web y aseguramos su renovación.",
  },
  no_movil: {
    title: "No adaptada a móvil",
    icon: "smartphone",
    severity: "media",
    kind: "comercial",
    summary: "La web no se adapta a pantallas pequeñas, por donde llega la mayoría del tráfico.",
    pipeda: "No es un requisito de privacidad. En Ontario, la AODA exige sitios web accesibles (WCAG 2.0 AA) a organizaciones privadas con 50 empleados o más.",
    quebec: "—",
    pitch: "Rediseñamos la web en formato responsive y accesible.",
  },
};

export const LEAD_TYPE_PITCH: Record<string, { title: string; summary: string }> = {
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
  },
};

/** Citas legales cortas por hallazgo, mostradas en monoespaciada (firma visual del producto). */
export const PROBLEM_CITES: Record<string, string[]> = {
  sin_politica_privacidad: ["PIPEDA 4.8", "Ley 25 art. 3.2"],
  sin_responsable_privacidad: ["PIPEDA 4.1", "Ley 25 art. 3.1"],
  rastreadores_sin_aviso: ["PIPEDA 4.3", "Ley 25 art. 8.1"],
  sin_https: ["PIPEDA 4.7", "Ley 25 art. 10"],
  no_movil: ["AODA"],
};

export function problemInfo(tag: string): ProblemInfo {
  const known = PROBLEM_INFO[tag];
  if (known) return { ...known, cites: PROBLEM_CITES[tag] ?? [] };
  return (
    {
      title: tag.replace(/^otro:/, "").replace(/_/g, " "),
      icon: "alert",
      severity: "media",
      kind: "legal",
      summary: "Problema detectado durante el análisis de la web.",
      pipeda: "Revisar caso a caso.",
      quebec: "—",
      pitch: "Revisamos el problema y proponemos una solución.",
    }
  );
}

export const LEGAL_DISCLAIMER = "Información orientativa con fines comerciales; no constituye asesoría legal.";
