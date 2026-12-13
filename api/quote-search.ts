import type {Quote} from "@db/schema";
import {documentProductCode} from "../src/lib/document-product-fields";
import {documentPrintFinish} from "../src/lib/document-print-color";
import {ralColors,validRal} from "../src/lib/ral-pricing";

import {normalizeQuoteSearch} from "./quote-search-grams";

const colors = new Map(ralColors.map(color => [color.code, color]));
const fold = (value: unknown) => String(value ?? "").trim().toLocaleLowerCase("it-IT");

export function quoteSearchMatcher(search: string) {
  const needle = normalizeQuoteSearch(search);
  const ralNumber = /^ral\s*[-:]?\s*(\d{4})$/.exec(needle)?.[1];
  const contains = (value: unknown) => fold(value).includes(needle);
  const matchesColor = (value: unknown) => {
    if (value == null) return false;
    const code = String(value);
    const color = colors.get(code);
    return code === ralNumber || contains(code) || contains(color?.name) || contains(color?.english);
  };
  return (quote: Pick<Quote, "id" | "client" | "reference" | "dataJson">) => {
    if ([quote.client, quote.reference].some(contains)) return true;
    let doc;
    try { doc = JSON.parse(quote.dataJson ?? "{}"); } catch { doc = null; }
    if (contains(doc?.numero_preventivo || quote.id)) return true;
    if (!doc) return false;
    if ([doc.cliente, doc.riferimento_preventivo, doc.titolo_preventivo, doc.riferimento_cliente,
      doc.note_cliente, doc.note_generali, doc.note_fornitori].some(contains)) return true;
    if (matchesColor(doc.verniciatura_ral?.color) || (doc.ral_consolidato && matchesColor(doc.ral_riepilogo?.color))) return true;
    if (!Array.isArray(doc.prodotti)) return false;
    return doc.prodotti.some((p: Record<string, unknown> | null) => {
      if (!p || typeof p !== "object") return false;
      if ([p.codice, p.descrizione, p.gruppo_merceologico, p.materiale_prodotto, documentProductCode(p, doc)].some(contains))
        return true;
      if (matchesColor(/O(\d{4})$/i.exec(String(p.codice ?? ""))?.[1])) return true;
      if (p.a_forfait || (doc.verniciatura_ral && !validRal(doc.verniciatura_ral))) return false;
      const finish = documentPrintFinish(doc, p);
      return contains(finish) || matchesColor(/RAL (\d{4})/.exec(finish)?.[1]);
    });
  };
}

/** Conservative projection: every successful legacy match contributes its
 * needle's grams. The legacy matcher remains the final authority, so aliases
 * and grams from distinct fields may produce harmless false candidates. */
export function* quoteSearchProjection(quote: Pick<Quote, "id" | "client" | "reference" | "dataJson">): Generator<string> {
  function* colorFields(value: unknown): Generator<string> {
    if (value == null) return;
    const code = String(value), color = colors.get(code);
    yield fold(code); yield fold(color?.name); yield fold(color?.english);
    if (/^\d{4}$/.test(code)) yield `ral ${code}`;
  }
  yield fold(quote.client); yield fold(quote.reference);
  let doc;
  try { doc = JSON.parse(quote.dataJson ?? "{}"); } catch { doc = null; }
  yield fold(doc?.numero_preventivo || quote.id);
  if (!doc) return;
  for (const value of [doc.cliente, doc.riferimento_preventivo, doc.titolo_preventivo, doc.riferimento_cliente,
    doc.note_cliente, doc.note_generali, doc.note_fornitori]) yield fold(value);
  yield* colorFields(doc.verniciatura_ral?.color);
  if (doc.ral_consolidato) yield* colorFields(doc.ral_riepilogo?.color);
  if (!Array.isArray(doc.prodotti)) return;
  for (const p of doc.prodotti) {
    if (!p || typeof p !== "object") continue;
    for (const value of [p.codice, p.descrizione, p.gruppo_merceologico, p.materiale_prodotto, documentProductCode(p, doc)]) yield fold(value);
    yield* colorFields(/O(\d{4})$/i.exec(String(p.codice ?? ""))?.[1]);
    if (p.a_forfait || (doc.verniciatura_ral && !validRal(doc.verniciatura_ral))) continue;
    const finish = documentPrintFinish(doc, p);
    yield fold(finish);
    yield* colorFields(/RAL (\d{4})/.exec(finish)?.[1]);
  }
}
