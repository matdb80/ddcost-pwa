import {hasPreparationHistory} from "../src/lib/quote-preparation";
import { createHash } from "node:crypto";
import type { Quote } from "@db/schema";

/** Exact persisted snapshot: prevents silently overwriting a concurrent edit. */
export function quoteWriteToken(row: Quote): string {
  return createHash("sha256").update(JSON.stringify(row)).digest("hex");
}

/** Neither a revision nor an overwrite can reconstruct missing preparation history. */
export function preserveQuoteHistory(document: Record<string, unknown>, source: string | null): Record<string, unknown> {
  const prior = JSON.parse(source ?? "{}");
  const result = { ...document };
  if (Object.prototype.hasOwnProperty.call(prior, "numero_preventivo")) result.numero_preventivo = prior.numero_preventivo;
  else delete result.numero_preventivo;
  const time=result.tempo_preparazione;
  if(time && typeof time==="object" && !hasPreparationHistory(prior.tempo_preparazione)){
    result.tempo_preparazione={...time,partial:true};
  }
  return result;
}
