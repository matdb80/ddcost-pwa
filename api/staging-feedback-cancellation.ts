import { readFileSync } from "node:fs";
import mysql, { type RowDataPacket } from "mysql2/promise";
import { assertNov09Staging } from "./staging-nov09-release";

export async function migrateFeedbackCancellation() {
  assertNov09Staging(process.env);
  const db = await mysql.createConnection({
    uri: process.env.DATABASE_URL, ssl: { rejectUnauthorized: true }, connectTimeout: 10000,
  });
  try {
    const [columns] = await db.query<RowDataPacket[]>(
      "SELECT COLUMN_NAME FROM information_schema.columns WHERE TABLE_SCHEMA=DATABASE() " +
      "AND TABLE_NAME='feedback_tickets' AND COLUMN_NAME='deletedAt'"
    );
    if (!columns.length) {
      const migration = new URL("../db/migrations/0010_feedback_deleted_at.sql", import.meta.url);
      await db.query(readFileSync(migration, "utf8"));
    }
    await db.query("SELECT deletedAt FROM feedback_tickets LIMIT 0");
    console.log("[Feedback] Cancellation schema ready");
  } finally { await db.end(); }
}
