/**
 * Seed completo: migraciones + datos base (usuarios, etapas, ajustes) + importación del Excel.
 *   npm run db:seed
 * Es idempotente: puede ejecutarse varias veces.
 */
import "dotenv/config";
import { execSync } from "node:child_process";
import bcrypt from "bcryptjs";
import postgres from "postgres";
import { DEFAULT_SCORE_WEIGHTS } from "../src/lib/scoring";
import { importFile } from "./import";

// Las etapas abiertas avanzan de gris a azul tinta; verde/rojo solo para el resultado final
const DEFAULT_STAGES = [
  { name: "Contactado", color: "#8a93a6", kind: "open" },
  { name: "Respondió", color: "#6f83b8", kind: "open" },
  { name: "Reunión agendada", color: "#5671c2", kind: "open" },
  { name: "Propuesta enviada", color: "#3f5fc4", kind: "open" },
  { name: "Negociación", color: "#2b4fc4", kind: "open" },
  { name: "Ganado", color: "#16a34a", kind: "won" },
  { name: "Perdido", color: "#dc2626", kind: "lost" },
  { name: "No interesado", color: "#737373", kind: "lost" },
] as const;

async function main() {
  const url = process.env.DIRECT_URL || process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL no definida");

  console.log("1/4 Migraciones");
  execSync("npx tsx scripts/migrate.ts", { stdio: "inherit" });

  const sql = postgres(url, { max: 2, onnotice: () => {} });
  try {
    console.log("2/4 Usuarios");
    const email = process.env.SEED_ADMIN_EMAIL ?? "admin@automind.ca";
    const password = process.env.SEED_ADMIN_PASSWORD ?? "automind123";
    // SEED_DEMO_USERS=false omite los usuarios de demo (contraseña conocida): úsalo en producción
    const demoUsers = process.env.SEED_DEMO_USERS !== "false";
    const users = [
      { email, name: "Admin Automind", role: "admin", avatar_color: "#3f5fc4", password },
      ...(demoUsers
        ? [
            { email: "vendedor@automind.ca", name: "Vendedor Demo", role: "vendedor", avatar_color: "#3f6f6f", password: "automind123" },
            { email: "lectura@automind.ca", name: "Solo Lectura", role: "lectura", avatar_color: "#64748b", password: "automind123" },
          ]
        : []),
    ];
    for (const u of users) {
      const hash = await bcrypt.hash(u.password, 10);
      await sql`
        INSERT INTO users (email, name, role, avatar_color, password_hash)
        VALUES (${u.email}, ${u.name}, ${u.role}, ${u.avatar_color}, ${hash})
        ON CONFLICT (email) DO NOTHING`;
    }

    console.log("3/4 Etapas del pipeline y ajustes");
    const [{ n } = { n: 0 }] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM pipeline_stages`;
    if (n === 0) {
      for (const [i, s] of DEFAULT_STAGES.entries()) {
        await sql`INSERT INTO pipeline_stages (name, color, position, kind) VALUES (${s.name}, ${s.color}, ${i}, ${s.kind})`;
      }
    }
    await sql`
      INSERT INTO settings (key, value) VALUES ('score_weights', ${JSON.stringify(DEFAULT_SCORE_WEIGHTS)}::text::jsonb)
      ON CONFLICT (key) DO NOTHING`;
    await sql`
      INSERT INTO settings (key, value) VALUES ('lost_reasons', ${JSON.stringify(["Precio", "Ya tiene proveedor", "No responde", "No ve el riesgo", "Momento inadecuado", "Otro"])}::text::jsonb)
      ON CONFLICT (key) DO NOTHING`;
  } finally {
    await sql.end();
  }

  console.log("4/4 Importación de leads");
  const file = process.env.SEED_XLSX_PATH;
  if (!file) {
    console.warn("SEED_XLSX_PATH no definida: se omite la importación.");
    return;
  }
  await importFile(file);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
