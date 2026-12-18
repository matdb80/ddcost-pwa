import mysql from "mysql2/promise";
import type {RowDataPacket} from "mysql2";
import {quoteSearchProjection} from "../api/quote-search";
import {fieldGrams, SEARCH_INDEX_VERSION} from "../api/quote-search-grams";

interface QuoteRow extends RowDataPacket {
  id: number; client: string | null; reference: string | null;
  dataJson: string | null; fingerprint: string;
}
interface IdRow extends RowDataPacket {id: number}

async function main() {
  const url = process.env.QUOTE_SEARCH_INDEX_DATABASE_URL;
  if (!url || !process.argv.includes("--apply")) throw new Error("Set QUOTE_SEARCH_INDEX_DATABASE_URL and pass --apply explicitly");
  const db = await mysql.createConnection({uri:url, ssl:{rejectUnauthorized:true}, supportBigNumbers:true, bigNumberStrings:false});
  let indexed = 0, skipped = 0, last = 0;
  try {
    while (true) {
      const [ids] = await db.execute<IdRow[]>(`SELECT q.id FROM quotes q
        LEFT JOIN ddcost_quote_search_state s ON s.quote_id=q.id
        WHERE q.id > ? AND (s.quote_id IS NULL OR s.version <> ? OR
          s.fingerprint <> SHA2(JSON_ARRAY(q.client,q.reference,q.dataJson),256))
        ORDER BY q.id LIMIT 100`, [last, SEARCH_INDEX_VERSION]);
      if (!ids.length) break;
      for (const {id} of ids) {
        if (!Number.isSafeInteger(id) || id <= last) throw new Error("Unsupported quote ID");
        last = id;
        await db.beginTransaction();
        try {
          const [rows] = await db.execute<QuoteRow[]>(`SELECT id,client,reference,dataJson,
            SHA2(JSON_ARRAY(client,reference,dataJson),256) fingerprint FROM quotes WHERE id=? FOR UPDATE`, [id]);
          const row = rows[0];
          if (!row) { await db.rollback(); continue; }
          let grams: string[];
          try { grams = [...fieldGrams(quoteSearchProjection(row))]; }
          catch { await db.rollback(); skipped++; continue; } // legacy matcher remains active
          await db.execute("DELETE FROM ddcost_quote_search_gram WHERE quote_id=?", [id]);
          for (let i = 0; i < grams.length; i += 250) {
            const batch = grams.slice(i, i + 250);
            await db.execute(`INSERT INTO ddcost_quote_search_gram (gram,quote_id) VALUES ${batch.map(()=>"(?,?)").join(",")}`, batch.flatMap(g=>[g,id]));
          }
          await db.execute(`INSERT INTO ddcost_quote_search_state (quote_id,version,fingerprint) VALUES (?,?,?)
            ON DUPLICATE KEY UPDATE version=VALUES(version),fingerprint=VALUES(fingerprint)`, [id,SEARCH_INDEX_VERSION,row.fingerprint]);
          await db.commit(); indexed++;
        } catch (error) { await db.rollback(); throw error; }
      }
    }
    console.log(JSON.stringify({indexed, skipped, last}));
  } finally { await db.end(); }
}
main().catch(error => { console.error(error instanceof Error ? error.message : "Index rebuild failed"); process.exitCode = 1; });
