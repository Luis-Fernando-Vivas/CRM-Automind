/**
 * Esquema Drizzle (tipado para consultas). La fuente de verdad del DDL son las
 * migraciones SQL en /drizzle/migrations — este archivo debe mantenerse en espejo.
 */
import {
  boolean,
  char,
  doublePrecision,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  serial,
  smallint,
  text,
  timestamp,
  varchar,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import type { Pais } from "@/lib/country";

export const userRole = pgEnum("user_role", ["admin", "vendedor", "lectura"]);
export const leadType = pgEnum("lead_type", ["fallo_privacidad", "web_caida", "solo_red_social", "sin_web"]);
export const citySource = pgEnum("city_source", ["original", "postal", "geo"]);
export const stageKind = pgEnum("stage_kind", ["open", "won", "lost"]);
export const priorityLevel = pgEnum("priority_level", ["baja", "media", "alta", "urgente"]);
export const contactChannel = pgEnum("contact_channel", ["email", "llamada", "linkedin", "facebook", "instagram", "visita", "otro"]);
export const consentStatus = pgEnum("consent_status", ["desconocido", "implicito", "expreso", "retirado"]);
export const activityType = pgEnum("activity_type", [
  "llamada", "email", "nota", "reunion", "visita", "mensaje", "cambio_estado", "asignacion", "sistema",
]);
export const duplicateStatus = pgEnum("duplicate_status", ["pendiente", "confirmado", "descartado"]);
export const importStatus = pgEnum("import_status", ["running", "completed", "failed"]);

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  role: userRole("role").notNull().default("vendedor"),
  avatarColor: text("avatar_color").notNull().default("#6366f1"),
  active: boolean("active").notNull().default(true),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const pipelineStages = pgTable("pipeline_stages", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  color: text("color").notNull(),
  position: integer("position").notNull(),
  kind: stageKind("kind").notNull().default("open"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const leads = pgTable("leads", {
  id: serial("id").primaryKey(),
  fuente: text("fuente").notNull().unique(),
  pais: char("pais", { length: 2 }).$type<Pais>().notNull().default("CA"),
  provincia: varchar("provincia", { length: 80 }).notNull(),
  region: text("region").notNull(),
  ciudad: text("ciudad"),
  ciudadOrigen: citySource("ciudad_origen"),
  direccion: text("direccion"),
  postalRaw: text("postal_raw"),
  postal: text("postal"),
  fsa: char("fsa", { length: 3 }),
  lat: doublePrecision("lat"),
  lon: doublePrecision("lon"),
  nombre: text("nombre").notNull(),
  categoriaRaw: text("categoria_raw"),
  categoriaClave: text("categoria_clave"),
  categoriaValor: text("categoria_valor"),
  categoriaLabel: text("categoria_label").notNull().default("Sin categoría"),
  macroCategoria: text("macro_categoria").notNull().default("Otros"),
  tipoLead: leadType("tipo_lead").notNull(),
  web: text("web"),
  email: text("email"),
  otrosEmails: text("otros_emails").array().notNull().default([]),
  telefonoRaw: text("telefono_raw"),
  telefonoE164: text("telefono_e164"),
  telefonoExt: text("telefono_ext"),
  telefonosExtra: text("telefonos_extra").array().notNull().default([]),
  facebookRaw: text("facebook_raw"),
  facebookUrl: text("facebook_url"),
  instagramRaw: text("instagram_raw"),
  instagramUrl: text("instagram_url"),
  nLegales: smallint("n_legales"),
  problemasRaw: text("problemas_raw"),
  problemas: text("problemas").array().notNull().default([]),
  rastreadores: text("rastreadores").array().notNull().default([]),
  rastreadoresSinAviso: text("rastreadores_sin_aviso").array().notNull().default([]),
  tiempoCarga: doublePrecision("tiempo_carga"),
  idiomaWeb: text("idioma_web"),
  // Columnas generadas (solo lectura)
  hasEmail: boolean("has_email").generatedAlwaysAs(sql`email IS NOT NULL`),
  hasPhone: boolean("has_phone").generatedAlwaysAs(sql`telefono_e164 IS NOT NULL`),
  hasWeb: boolean("has_web").generatedAlwaysAs(sql`web IS NOT NULL`),
  hasFacebook: boolean("has_facebook").generatedAlwaysAs(sql`facebook_url IS NOT NULL`),
  hasInstagram: boolean("has_instagram").generatedAlwaysAs(sql`instagram_url IS NOT NULL`),
  searchText: text("search_text").generatedAlwaysAs(sql`see 0001_init.sql`),
  score: smallint("score").notNull().default(0),
  stageId: integer("stage_id").references(() => pipelineStages.id, { onDelete: "set null" }),
  assignedTo: integer("assigned_to").references(() => users.id, { onDelete: "set null" }),
  lastContactAt: ts("last_contact_at"),
  nextFollowUpAt: ts("next_follow_up_at"),
  priority: priorityLevel("priority"),
  dealValue: numeric("deal_value", { precision: 12, scale: 2 }),
  contactChannel: contactChannel("contact_channel"),
  lostReason: text("lost_reason"),
  consent: consentStatus("consent").notNull().default("desconocido"),
  doNotContact: boolean("do_not_contact").notNull().default(false),
  stageChangedAt: ts("stage_changed_at"),
  boardPosition: doublePrecision("board_position"),
  duplicateGroupId: integer("duplicate_group_id"),
  duplicateStatus: duplicateStatus("duplicate_status"),
  /** Columnas corregidas a mano: la importación no las sobrescribe. */
  manualFields: text("manual_fields").array().notNull().default([]),
  importRunId: integer("import_run_id"),
  importedAt: ts("imported_at").notNull().defaultNow(),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const duplicateGroups = pgTable("duplicate_groups", {
  id: serial("id").primaryKey(),
  reason: text("reason").notNull(),
  matchKey: text("match_key").notNull(),
  size: integer("size").notNull(),
  status: duplicateStatus("status").notNull().default("pendiente"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const leadDuplicates = pgTable(
  "lead_duplicates",
  {
    groupId: integer("group_id").notNull().references(() => duplicateGroups.id, { onDelete: "cascade" }),
    leadId: integer("lead_id").notNull().references(() => leads.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.groupId, t.leadId] })],
);

export const tags = pgTable("tags", {
  id: serial("id").primaryKey(),
  name: text("name").notNull().unique(),
  color: text("color").notNull().default("#64748b"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const leadTags = pgTable(
  "lead_tags",
  {
    leadId: integer("lead_id").notNull().references(() => leads.id, { onDelete: "cascade" }),
    tagId: integer("tag_id").notNull().references(() => tags.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.leadId, t.tagId] })],
);

export const activities = pgTable("activities", {
  id: serial("id").primaryKey(),
  leadId: integer("lead_id").notNull().references(() => leads.id, { onDelete: "cascade" }),
  userId: integer("user_id").references(() => users.id, { onDelete: "set null" }),
  type: activityType("type").notNull(),
  outcome: text("outcome"),
  body: text("body"),
  mentions: integer("mentions").array().notNull().default([]),
  meta: jsonb("meta").$type<Record<string, unknown>>().notNull().default({}),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const savedViews = pgTable("saved_views", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  module: text("module").notNull().default("leads"),
  ownerId: integer("owner_id").references(() => users.id, { onDelete: "cascade" }),
  shared: boolean("shared").notNull().default(false),
  state: jsonb("state").$type<Record<string, unknown>>().notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const importRuns = pgTable("import_runs", {
  id: serial("id").primaryKey(),
  fileName: text("file_name").notNull(),
  status: importStatus("status").notNull().default("running"),
  startedBy: integer("started_by").references(() => users.id, { onDelete: "set null" }),
  mapping: jsonb("mapping"),
  totalRows: integer("total_rows").notNull().default(0),
  inserted: integer("inserted").notNull().default(0),
  updated: integer("updated").notNull().default(0),
  failed: integer("failed").notNull().default(0),
  report: jsonb("report"),
  startedAt: ts("started_at").notNull().defaultNow(),
  finishedAt: ts("finished_at"),
});

export const importErrors = pgTable("import_errors", {
  id: serial("id").primaryKey(),
  runId: integer("run_id").notNull().references(() => importRuns.id, { onDelete: "cascade" }),
  level: text("level").$type<"error" | "warning">().notNull().default("error"),
  sheet: text("sheet"),
  rowNumber: integer("row_number"),
  field: text("field"),
  message: text("message").notNull(),
  raw: jsonb("raw"),
});

export const importMappings = pgTable("import_mappings", {
  id: serial("id").primaryKey(),
  name: text("name").notNull().unique(),
  mapping: jsonb("mapping").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export type Lead = typeof leads.$inferSelect;
export type User = typeof users.$inferSelect;
export type PipelineStage = typeof pipelineStages.$inferSelect;
export type Activity = typeof activities.$inferSelect;
