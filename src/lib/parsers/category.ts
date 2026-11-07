/**
 * Parser de categorías OSM ("clave=valor") → etiqueta legible en español + macro-categoría.
 * El valor crudo se conserva siempre; si un valor no está en el diccionario se
 * genera una etiqueta "humanizada" y la macro se deduce de la clave OSM.
 */

export const MACRO_CATEGORIES = [
  "Salud",
  "Belleza y bienestar",
  "Restaurantes",
  "Alimentación",
  "Comercio",
  "Automoción",
  "Turismo",
  "Ocio y deporte",
  "Servicios profesionales",
  "Finanzas e inmobiliaria",
  "Oficios y construcción",
  "Educación y cuidado",
  "Otros",
] as const;

export type MacroCategory = (typeof MACRO_CATEGORIES)[number];

type Entry = readonly [label: string, macro: MacroCategory];

const S = "Salud" as const;
const B = "Belleza y bienestar" as const;
const R = "Restaurantes" as const;
const A = "Alimentación" as const;
const C = "Comercio" as const;
const AU = "Automoción" as const;
const T = "Turismo" as const;
const O = "Ocio y deporte" as const;
const P = "Servicios profesionales" as const;
const F = "Finanzas e inmobiliaria" as const;
const OF = "Oficios y construcción" as const;
const E = "Educación y cuidado" as const;
const X = "Otros" as const;

/** Diccionario por valor OSM (independiente de la clave salvo colisiones resueltas abajo). */
const BY_VALUE: Record<string, Entry> = {
  // Salud
  dentist: ["Dentista", S], clinic: ["Clínica", S], doctors: ["Consultorio médico", S],
  pharmacy: ["Farmacia", S], chemist: ["Droguería", S], optician: ["Óptica", S],
  veterinary: ["Veterinario", S], hearing_aids: ["Audífonos", S], medical_supply: ["Material médico", S],
  physician: ["Médico", S], healthcare: ["Centro de salud", S], medical: ["Servicios médicos", S],
  therapist: ["Terapeuta", S], dentures: ["Prótesis dentales", S], dental_technician: ["Técnico dental", S],
  medical_equipment: ["Equipamiento médico", S], hospital: ["Hospital", S], health: ["Salud", S],
  // Belleza y bienestar
  hairdresser: ["Peluquería", B], beauty: ["Salón de belleza", B], massage: ["Masajes", B],
  tattoo: ["Estudio de tatuajes", B], cosmetics: ["Cosmética", B], perfumery: ["Perfumería", B],
  hairdresser_supply: ["Suministros de peluquería", B], piercing: ["Piercing", B], wigs: ["Pelucas", B],
  spa: ["Spa", B], weight_loss: ["Pérdida de peso", B], nutrition_supplements: ["Suplementos nutricionales", B],
  supplements: ["Suplementos", B], herbalist: ["Herbolario", B], soap: ["Jabonería", B],
  // Restaurantes
  restaurant: ["Restaurante", R], fast_food: ["Comida rápida", R], cafe: ["Cafetería", R],
  bar: ["Bar", R], pub: ["Pub", R], ice_cream: ["Heladería", R], caterer: ["Catering", R],
  catering: ["Catering", R], food_court: ["Patio de comidas", R], biergarten: ["Cervecería al aire libre", R],
  // Alimentación
  convenience: ["Tienda de conveniencia", A], supermarket: ["Supermercado", A], bakery: ["Panadería", A],
  alcohol: ["Licorería", A], butcher: ["Carnicería", A], greengrocer: ["Frutería", A], deli: ["Delicatessen", A],
  confectionery: ["Confitería", A], pastry: ["Pastelería", A], wine: ["Vinoteca", A], seafood: ["Pescadería", A],
  chocolate: ["Chocolatería", A], coffee: ["Tienda de café", A], tea: ["Tienda de té", A], cheese: ["Quesería", A],
  beverages: ["Bebidas", A], health_food: ["Comida saludable", A], grocery: ["Ultramarinos", A],
  farm: ["Productos de granja", A], water: ["Agua", A], dairy: ["Lácteos", A], frozen_food: ["Congelados", A],
  food: ["Alimentación", A], spices: ["Especias", A], nuts: ["Frutos secos", A], honey: ["Miel", A],
  pasta: ["Pasta fresca", A], bulk_food: ["Alimentos a granel", A], brewery: ["Cervecera artesanal", A],
  winery: ["Bodega", A], distillery: ["Destilería", A], brewing_supplies: ["Suministros cerveceros", A],
  // Automoción
  car_repair: ["Taller mecánico", AU], car: ["Concesionario", AU], car_parts: ["Recambios de coche", AU],
  car_wash: ["Lavado de coches", AU], tyres: ["Neumáticos", AU], motorcycle: ["Motocicletas", AU],
  car_rental: ["Alquiler de coches", AU], truck_repair: ["Taller de camiones", AU], motorcycle_repair: ["Taller de motos", AU],
  truck: ["Camiones", AU], atv: ["Quads (ATV)", AU], caravan: ["Caravanas", AU], caravan_repair: ["Reparación de caravanas", AU],
  rv: ["Autocaravanas", AU], trailer: ["Remolques", AU], towing: ["Grúas", AU], fuel: ["Combustible", AU],
  gas: ["Gas", AU], driving_school: ["Autoescuela", E], boat: ["Embarcaciones", AU], boat_repair: ["Reparación de barcos", AU],
  battery: ["Baterías", AU], taxi: ["Taxi", AU],
  // Turismo
  hotel: ["Hotel", T], motel: ["Motel", T], guest_house: ["Casa de huéspedes", T], hostel: ["Albergue", T],
  apartment: ["Apartamento turístico", T], travel_agency: ["Agencia de viajes", T], travel_agent: ["Agente de viajes", T],
  attraction: ["Atracción turística", T], camping: ["Camping", T], camp_site: ["Camping", T], chalet: ["Chalet", T],
  guide: ["Guía turístico", T], ticket: ["Venta de entradas", T], duty_free: ["Duty free", T], outpost: ["Puesto comercial", T],
  // Ocio y deporte
  sports_centre: ["Centro deportivo", O], golf_course: ["Campo de golf", O], fitness_centre: ["Gimnasio", O],
  marina: ["Puerto deportivo", O], dance: ["Escuela de baile", O], bowling_alley: ["Bolera", O], dojo: ["Dojo", O],
  sports: ["Artículos deportivos", O], bicycle: ["Bicicletas", O], outdoor: ["Aire libre", O], fishing: ["Pesca", O],
  hunting: ["Caza", O], games: ["Juegos", O], video_games: ["Videojuegos", O], toys: ["Juguetes", O],
  music: ["Música", O], musical_instrument: ["Instrumentos musicales", O], scuba_diving: ["Buceo", O],
  water_sports: ["Deportes acuáticos", O], ski: ["Esquí", O], surf: ["Surf", O], skate: ["Skate", O], golf: ["Golf", O],
  equestrian: ["Hípica", O], model: ["Modelismo", O], hobby: ["Hobbies", O], anime: ["Anime", O],
  collector: ["Coleccionismo", O], bookmaker: ["Apuestas", O], lottery: ["Lotería", O], swimming_pool: ["Piscinas", O],
  weapons: ["Armería", O], military_surplus: ["Excedentes militares", O], community_centre: ["Centro comunitario", O],
  // Comercio
  clothes: ["Tienda de ropa", C], gift: ["Tienda de regalos", C], jewelry: ["Joyería", C], furniture: ["Muebles", C],
  florist: ["Floristería", C], mall: ["Centro comercial", C], cannabis: ["Cannabis", C], shoes: ["Zapatería", C],
  variety_store: ["Bazar", C], pet: ["Tienda de mascotas", C], hardware: ["Ferretería", C], "e-cigarette": ["Vapeo", C],
  books: ["Librería", C], second_hand: ["Segunda mano", C], art: ["Arte", C], garden_centre: ["Centro de jardinería", C],
  computer: ["Informática", C], electronics: ["Electrónica", C], mobile_phone: ["Telefonía móvil", C],
  interior_decoration: ["Decoración", C], kitchen: ["Cocinas", C], antiques: ["Antigüedades", C], tobacco: ["Estanco", C],
  general: ["Tienda general", C], flooring: ["Suelos", C], doityourself: ["Bricolaje", C], houseware: ["Menaje", C],
  trade: ["Suministros profesionales", C], appliance: ["Electrodomésticos", C], pawnbroker: ["Casa de empeño", C],
  bed: ["Colchones", C], carpet: ["Alfombras", C], stationery: ["Papelería", C], agrarian: ["Suministros agrícolas", C],
  frame: ["Enmarcado", C], money_lender: ["Prestamista", F], craft: ["Manualidades", C], department_store: ["Grandes almacenes", C],
  fabric: ["Telas", C], photo: ["Fotografía", C], wholesale: ["Mayorista", C], paint: ["Pinturas", C], rental: ["Alquiler", C],
  vacuum_cleaner: ["Aspiradoras", C], erotic: ["Tienda erótica", C], lighting: ["Iluminación", C], charity: ["Tienda solidaria", C],
  fashion_accessories: ["Accesorios de moda", C], video: ["Videoclub", C], shoe_repair: ["Reparación de calzado", C],
  locksmith: ["Cerrajería", OF], sewing: ["Costura", C], baby_goods: ["Artículos de bebé", C], boutique: ["Boutique", C],
  electrical: ["Material eléctrico", C], party: ["Artículos de fiesta", C], hifi: ["Alta fidelidad", C], doors: ["Puertas", C],
  watches: ["Relojería", C], kiosk: ["Quiosco", C], bag: ["Bolsos", C], bathroom_furnishing: ["Baños", C], fireplace: ["Chimeneas", C],
  window_blind: ["Persianas", C], tool_hire: ["Alquiler de herramientas", C], newsagent: ["Prensa", C], printing: ["Imprenta", C],
  tiles: ["Azulejos", C], religion: ["Artículos religiosos", C], trophy: ["Trofeos", C], psychic: ["Vidente", C],
  curtain: ["Cortinas", C], printer_ink: ["Tinta de impresora", C], camera: ["Cámaras", C], leather: ["Marroquinería", C],
  security: ["Seguridad", P], country_store: ["Tienda rural", C], candles: ["Velas", C], telecommunication: ["Telecomunicaciones", P],
  condo: ["Condominios", F], glaziery: ["Cristalería", OF], groundskeeping: ["Mantenimiento de jardines", OF],
  mobile_phone_accessories: ["Accesorios móviles", C], radiotechnics: ["Radiotecnia", C], household_linen: ["Ropa de hogar", C],
  signs: ["Rótulos", OF], sign: ["Rótulos", OF], gold_buyer: ["Compro oro", C], wool: ["Lanas", C], esoteric: ["Esoterismo", C],
  building_materials: ["Materiales de construcción", OF], plant_hire: ["Alquiler de maquinaria", OF], industrial: ["Industrial", C],
  safety_equipment: ["Equipos de seguridad", C], safety: ["Seguridad", C], mobile_home: ["Casas móviles", F], auction: ["Subastas", C],
  auction_house: ["Casa de subastas", C], pyrotechnics: ["Pirotecnia", C], windows: ["Ventanas", OF], rug: ["Alfombras", C],
  photo_studio: ["Estudio fotográfico", P], hvac: ["Climatización", OF], smartshop: ["Smartshop", C], homes: ["Viviendas", F],
  farm_equipment: ["Maquinaria agrícola", C], new_age: ["New Age", C], restaurant_supply: ["Suministros hostelería", C],
  glass: ["Vidrio", C], camp: ["Campamento", T], ship_chandler: ["Efectos navales", C], headshop: ["Headshop", C], wood: ["Madera", C],
  dry_cleaning: ["Tintorería", P], laundry: ["Lavandería", P], storage_rental: ["Trasteros", P], copyshop: ["Copistería", P],
  tailor: ["Sastrería", P], funeral_directors: ["Funeraria", P], pet_grooming: ["Peluquería canina", P], repair: ["Reparaciones", P],
  cleaning_supplies: ["Productos de limpieza", C], vacant: ["Local vacío", X], yes: ["Comercio sin clasificar", C],
  // Servicios profesionales
  company: ["Empresa", P], lawyer: ["Abogado", P], accountant: ["Contable", P], it: ["Servicios informáticos", P],
  employment_agency: ["Agencia de empleo", P], notary: ["Notaría", P], consulting: ["Consultoría", P], architect: ["Arquitecto", P],
  advertising_agency: ["Agencia de publicidad", P], transport: ["Transporte", P], newspaper: ["Periódico", P],
  tax_advisor: ["Asesor fiscal", P], research: ["Investigación", P], engineer: ["Ingeniería", P], logistics: ["Logística", P],
  coworking: ["Coworking", P], energy_supplier: ["Proveedor de energía", P], moving_company: ["Mudanzas", P],
  surveyor: ["Topógrafo", P], distributor: ["Distribuidor", P], graphic_design: ["Diseño gráfico", P],
  broadcaster: ["Medio de comunicación", P], water_utility: ["Servicio de agua", P], administrative: ["Administración", P],
  administration: ["Administración", P], forestry: ["Forestal", P], engineering: ["Ingeniería", P], politician: ["Oficina política", X],
  quango: ["Organismo público", X], geodesist: ["Geodesia", P], contractor: ["Contratista", OF], interior_design: ["Interiorismo", P],
  harbour_master: ["Capitanía de puerto", X], mining: ["Minería", P], immigration: ["Inmigración", P], publisher: ["Editorial", P],
  courier: ["Mensajería", P], private_investigator: ["Detective privado", P], pest_control: ["Control de plagas", P],
  civil_engineer: ["Ingeniería civil", P], waste_management: ["Gestión de residuos", P], airline: ["Aerolínea", P],
  // Finanzas e inmobiliaria
  insurance: ["Seguros", F], estate_agent: ["Inmobiliaria", F], financial: ["Servicios financieros", F],
  financial_advisor: ["Asesor financiero", F], property_management: ["Administración de fincas", F], mortgage: ["Hipotecas", F],
  bank: ["Banco", F], bureau_de_change: ["Casa de cambio", F],
  // Oficios y construcción
  electrician: ["Electricista", OF], plumber: ["Fontanero", OF], metal_construction: ["Construcción metálica", OF],
  electronics_repair: ["Reparación de electrónica", OF], construction: ["Construcción", OF], construction_company: ["Constructora", OF],
  signmaker: ["Rotulista", OF], carpenter: ["Carpintero", OF], window_construction: ["Carpintería de ventanas", OF],
  roofer: ["Techador", OF], cleaning: ["Limpieza", P], gardener: ["Jardinero", OF], shoemaker: ["Zapatero", OF],
  upholsterer: ["Tapicero", OF], sawmill: ["Aserradero", OF], pottery: ["Alfarería", OF], painter: ["Pintor", OF],
  floorer: ["Instalador de suelos", OF], printer: ["Impresor", OF], stonemason: ["Cantero", OF], builder: ["Constructor", OF],
  cabinet_maker: ["Ebanista", OF], handicraft: ["Artesanía", OF], dressmaker: ["Modista", OF], welder: ["Soldador", OF],
  boatbuilder: ["Astillero", OF], blacksmith: ["Herrero", OF], distribution: ["Distribución", P], excavation: ["Excavaciones", OF],
  agricultural_engines: ["Maquinaria agrícola", OF], watchmaker: ["Relojero", OF], concrete: ["Hormigón", OF],
  photographic_laboratory: ["Laboratorio fotográfico", OF], beekeeper: ["Apicultor", OF], woodworking: ["Carpintería", OF],
  hydraulics: ["Hidráulica", OF], industrial_equipment: ["Equipos industriales", OF], landscaper: ["Paisajista", OF],
  landscaping: ["Paisajismo", OF], print_shop: ["Imprenta", OF], clockmaker: ["Relojero", OF], insulation: ["Aislamientos", OF],
  jeweller: ["Joyero", OF], atelier: ["Taller artesanal", OF], tiler: ["Alicatador", OF], sculptor: ["Escultor", OF],
  metal_works: ["Metalistería", OF], embroiderer: ["Bordados", OF], snow_removal: ["Retirada de nieve", OF],
  key_cutter: ["Copia de llaves", OF], joiner: ["Carpintero", OF], scaffolder: ["Andamios", OF], chemicals: ["Química", OF],
  carpet_layer: ["Instalador de moquetas", OF], sharpening: ["Afilado", OF], automation: ["Automatización", OF],
  photographer: ["Fotógrafo", P],
  // Educación y cuidado
  childcare: ["Guardería", E], kindergarten: ["Jardín de infancia", E], school: ["Escuela", E], tutoring: ["Clases particulares", E],
  university: ["Universidad", E], educational_institution: ["Centro educativo", E], language_school: ["Escuela de idiomas", E],
  music_school: ["Escuela de música", E],
};

/** Colisiones donde la clave OSM cambia el significado. */
const BY_KEY_VALUE: Record<string, Entry> = {
  "craft=bakery": ["Obrador de panadería", A],
  "craft=confectionery": ["Obrador de confitería", A],
  "craft=tailor": ["Sastre", P],
  "craft=furniture": ["Fabricación de muebles", OF],
  "craft=security": ["Instalaciones de seguridad", OF],
  "craft=contractor": ["Contratista", OF],
  "craft=yes": ["Oficio sin clasificar", OF],
  "office=yes": ["Oficina sin clasificar", P],
  "office=vacant": ["Oficina vacía", X],
  "office=charity": ["Organización benéfica", X],
  "office=camping": ["Oficina de camping", T],
  "office=telecommunication": ["Telecomunicaciones", P],
  "office=healthcare": ["Centro de salud", S],
  "office=taxi": ["Taxi", AU],
  "office=school": ["Escuela", E],
  "craft=signmaker": ["Rotulista", OF],
  "craft=graphic_design": ["Diseño gráfico", P],
  "craft=cleaning": ["Limpieza", P],
  "shop=window_construction": ["Ventanas", OF],
  "shop=estate_agent": ["Inmobiliaria", F],
  "shop=ice_cream": ["Heladería", R],
  "shop=health": ["Salud", S],
  "shop=spa": ["Spa", B],
};

const MACRO_BY_KEY: Record<string, MacroCategory> = {
  shop: C,
  amenity: X,
  office: P,
  craft: OF,
  tourism: T,
  leisure: O,
  healthcare: S,
  club: O,
  sport: O,
};

export interface ParsedCategory {
  raw: string | null;
  key: string | null;
  value: string | null;
  label: string;
  macro: MacroCategory;
}

function humanize(value: string): string {
  const s = value.replace(/[_-]+/g, " ").trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function parseCategory(raw: unknown): ParsedCategory {
  const str = typeof raw === "string" ? raw.trim() : raw == null ? "" : String(raw).trim();
  if (!str) return { raw: null, key: null, value: null, label: "Sin categoría", macro: X };

  const eq = str.indexOf("=");
  const key = eq > 0 ? str.slice(0, eq).trim().toLowerCase() : null;
  const value = (eq > 0 ? str.slice(eq + 1) : str).trim().toLowerCase();

  const exact = key ? BY_KEY_VALUE[`${key}=${value}`] : undefined;
  const entry = exact ?? BY_VALUE[value];
  if (entry) return { raw: str, key, value, label: entry[0], macro: entry[1] };

  return {
    raw: str,
    key,
    value,
    label: humanize(value),
    macro: (key && MACRO_BY_KEY[key]) || X,
  };
}

/** Exportado para la UI (selector de categorías) y para los tests de cobertura. */
export const CATEGORY_DICTIONARY_SIZE = Object.keys(BY_VALUE).length + Object.keys(BY_KEY_VALUE).length;
