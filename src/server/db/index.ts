import "dotenv/config";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

// Cache database client in global scope across hot reloads in development
declare global {
  var __globalPostgresClient: postgres.Sql | undefined;
}

const connectionString = process.env.DATABASE_URL;

function createClient() {
  if (!connectionString) {
    // Return a dummy client if DATABASE_URL is not set at build time
    // Actual queries will fail cleanly if executed without a configured URL
    return null;
  }

  // Disable prefetch for compatibility with Supabase connection poolers (Transaction mode)
  return postgres(connectionString, {
    prepare: false,
    max: process.env.NODE_ENV === "production" ? 10 : 5,
    idle_timeout: 20,
    connect_timeout: 10,
  });
}

const client =
  globalThis.__globalPostgresClient ?? (createClient() as postgres.Sql);

if (process.env.NODE_ENV !== "production" && client) {
  globalThis.__globalPostgresClient = client;
}

export const db = client ? drizzle(client, { schema }) : (null as unknown as ReturnType<typeof drizzle<typeof schema>>);

export * from "./schema";
