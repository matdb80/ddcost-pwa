import {sql} from "drizzle-orm";
import {quotes} from "@db/schema";
import {queryGrams, SEARCH_INDEX_VERSION} from "./quote-search-grams";

/** Sidecar only; no extra columns on quotes (edit tokens remain stable).
 * Missing/stale/version-mismatched projections are always candidates.
 * Fingerprint intentionally computed by TiDB in both reader and writer.
 * It costs a DB scan, but avoids shipping and parsing unrelated snapshots.
 */
export function quoteSearchCandidates(search: string, enabled = process.env.DDCOST_QUOTE_SEARCH_INDEX === "1") {
  if (!enabled) return undefined;
  const grams = queryGrams(search);
  if (!grams.length) return undefined;
  const keys = sql.join(grams.map(key => sql`${key}`), sql`, `);
  return sql`(
    NOT EXISTS (SELECT 1 FROM ddcost_quote_search_state s
      WHERE s.quote_id = ${quotes.id} AND s.version = ${SEARCH_INDEX_VERSION}
        AND s.fingerprint = SHA2(JSON_ARRAY(${quotes.client}, ${quotes.reference}, ${quotes.dataJson}), 256))
    OR ${quotes.id} IN (SELECT g.quote_id FROM ddcost_quote_search_gram g
      WHERE g.gram IN (${keys}) GROUP BY g.quote_id HAVING COUNT(*) = ${grams.length})
  )`;
}
