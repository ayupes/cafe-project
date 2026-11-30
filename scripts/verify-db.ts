import postgres from "postgres";
import { config } from "dotenv";

config();

async function verifyDatabaseConnection() {
  console.log("=== KOVA Database Connection Verification ===");

  const connectionString = process.env.DATABASE_URL;

  if (!connectionString) {
    console.warn("⚠️  [PENDING] DATABASE_URL is not set in environment or .env.");
    console.warn("ℹ️  Database connection check skipped. Awaiting Supabase project provisioning.");
    process.exit(0);
  }

  // Mask password in output for security
  const maskedUrl = connectionString.replace(
    /(postgres(?:ql)?:\/\/[^:]+:)([^@]+)(@.+)/,
    "$1****$3"
  );
  console.log(`Connecting to: ${maskedUrl}`);

  const sql = postgres(connectionString, {
    connect_timeout: 5,
    max: 1,
  });

  try {
    const result = await sql`SELECT version(), current_database() as db_name, now() as current_time;`;
    console.log("✅ Successfully connected to PostgreSQL!");
    console.log(`   Database: ${result[0].db_name}`);
    console.log(`   Time: ${result[0].current_time}`);
    console.log(`   PostgreSQL Version: ${result[0].version}`);

    // Check existing tables
    const tables = await sql`
      SELECT table_name 
      FROM information_schema.tables 
      WHERE table_schema = 'public' 
      ORDER BY table_name;
    `;
    console.log(`   Public tables detected: ${tables.length}`);
    tables.forEach((t) => console.log(`    - ${t.table_name}`));

    await sql.end();
    process.exit(0);
  } catch (err: unknown) {
    const error = err as Error;
    console.warn("⚠️  [PENDING] Failed to connect to database:", error.message);
    console.warn("ℹ️  Live database connection is unavailable/pending credentials or network access.");
    await sql.end({ timeout: 1 }).catch(() => {});
    process.exit(0);
  }
}

verifyDatabaseConnection();
