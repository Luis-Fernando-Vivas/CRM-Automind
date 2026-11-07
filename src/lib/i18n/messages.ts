/**
 * Mensajes de la interfaz. Español es el idioma base y define las claves;
 * inglés y francés pueden traducir parcialmente: lo que falte cae a español.
 */
const es = {
  nav: {
    dashboard: "Dashboard",
    leads: "Leads",
    seguimiento: "Seguimiento",
    mapa: "Mapa",
    importar: "Importar",
    ajustes: "Ajustes",
    collapse: "Contraer barra lateral",
    expand: "Expandir barra lateral",
    logout: "Cerrar sesión",
  },
  common: {
    search: "Buscar",
    cancel: "Cancelar",
    save: "Guardar",
    delete: "Eliminar",
    undo: "Deshacer",
    close: "Cerrar",
    loading: "Cargando…",
    copy: "Copiar",
    copied: "Copiado",
    none: "Ninguno",
    all: "Todos",
    yes: "Sí",
    no: "No",
    theme: "Cambiar tema",
    comingSoon: "Próximamente",
  },
  leads: {
    title: "Leads",
    searchPlaceholder: "Buscar por nombre, email, ciudad, problema…",
    results: "{count} leads",
    filter: "Filtrar",
    addFilter: "Añadir filtro",
    clearFilters: "Limpiar",
    columns: "Columnas",
    density: "Densidad",
    export: "Exportar",
    views: "Vistas",
    saveView: "Guardar vista",
    selected: "{count} seleccionados",
    selectAllMatching: "Seleccionar los {count} que cumplen el filtro",
    emptyTitle: "Ningún lead coincide",
    emptyBody: "Prueba a quitar algún filtro o a buscar otro término.",
  },
  roles: { admin: "Admin", vendedor: "Vendedor", lectura: "Solo lectura" },
  leadType: {
    fallo_privacidad: "Fallo de privacidad",
    web_caida: "Web caída",
    solo_red_social: "Solo red social",
    sin_web: "Sin web",
  },
};

type DeepPartial<T> = { [K in keyof T]?: T[K] extends object ? DeepPartial<T[K]> : T[K] };
export type Messages = typeof es;

const en: DeepPartial<Messages> = {
  nav: { dashboard: "Dashboard", leads: "Leads", seguimiento: "Follow-up", mapa: "Map", importar: "Import", ajustes: "Settings", logout: "Sign out" },
  common: { search: "Search", cancel: "Cancel", save: "Save", delete: "Delete", undo: "Undo", close: "Close", loading: "Loading…" },
  leads: { title: "Leads", searchPlaceholder: "Search by name, email, city, issue…", results: "{count} leads", addFilter: "Add filter" },
  leadType: { fallo_privacidad: "Privacy issue", web_caida: "Website down", solo_red_social: "Social only", sin_web: "No website" },
};

const fr: DeepPartial<Messages> = {
  nav: { dashboard: "Tableau de bord", leads: "Prospects", seguimiento: "Suivi", mapa: "Carte", importar: "Importer", ajustes: "Paramètres", logout: "Déconnexion" },
  common: { search: "Rechercher", cancel: "Annuler", save: "Enregistrer", delete: "Supprimer", undo: "Annuler l'action", close: "Fermer" },
  leads: { title: "Prospects", searchPlaceholder: "Rechercher par nom, courriel, ville, problème…", results: "{count} prospects" },
  leadType: { fallo_privacidad: "Problème de confidentialité", web_caida: "Site en panne", solo_red_social: "Réseaux sociaux seulement", sin_web: "Sans site web" },
};

export const LOCALES = { es, en, fr } as const;
export type Locale = keyof typeof LOCALES;
export const DEFAULT_LOCALE: Locale = "es";

type Path<T, P extends string = ""> = {
  [K in keyof T & string]: T[K] extends object ? Path<T[K], `${P}${K}.`> : `${P}${K}`;
}[keyof T & string];
export type MessageKey = Path<Messages>;

function lookup(obj: unknown, key: string): string | undefined {
  let cur: unknown = obj;
  for (const part of key.split(".")) {
    if (cur && typeof cur === "object" && part in cur) cur = (cur as Record<string, unknown>)[part];
    else return undefined;
  }
  return typeof cur === "string" ? cur : undefined;
}

export function translate(locale: Locale, key: MessageKey, vars?: Record<string, string | number>): string {
  const raw = lookup(LOCALES[locale], key) ?? lookup(es, key) ?? key;
  if (!vars) return raw;
  return raw.replace(/\{(\w+)\}/g, (_, k: string) => {
    const v = vars[k];
    return v == null ? "" : typeof v === "number" ? v.toLocaleString(locale === "en" ? "en-CA" : `${locale}-CA`) : v;
  });
}
