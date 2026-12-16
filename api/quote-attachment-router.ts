import { PRODUCT_MIME, decodeProductImage } from "./quote-product-images";
import { IMAGE_KEY, productImageKeys } from "../src/lib/quote-product-image";
import { createHash } from "node:crypto";
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { and, eq, desc } from "drizzle-orm";
import { quoteAttachments, quotes } from "@db/schema";
import { createRouter, authedQuery } from "./middleware";
import { getDb } from "./queries/connection";
import { MAX_QUOTE_FILE_BYTES, MAX_QUOTE_FILE_BASE64, MAX_QUOTE_ATTACHMENTS,
  MAX_QUOTE_ATTACHMENT_TOTAL, quoteFileName, quoteFileMime } from "../src/lib/quote-attachments";

const quoteIdInput = z.object({ quoteId: z.number().int().positive() });
const metadata = { id: quoteAttachments.id, rootId: quoteAttachments.rootId,
  fileName: quoteAttachments.fileName, mimeType: quoteAttachments.mimeType,
  sizeBytes: quoteAttachments.sizeBytes, sha256: quoteAttachments.sha256, createdAt: quoteAttachments.createdAt,
  includeInPdf: quoteAttachments.includeInPdf };
type Db = Pick<ReturnType<typeof getDb>, "select">;
async function quoteRoot(db: Db, quoteId: number) {
  const [quote] = await db.select().from(quotes).where(eq(quotes.id, quoteId)).limit(1);
  if (!quote) throw new TRPCError({ code: "NOT_FOUND", message: "Preventivo non trovato" });
  return { quote, rootId: quote.rootId ?? quote.id };
}
function tableError(error: unknown): never {
  const e = error as { code?: string; cause?: { code?: string } };
  if (e.code === "ER_NO_SUCH_TABLE" || e.cause?.code === "ER_NO_SUCH_TABLE")
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Archivio allegati non ancora attivato su questo ambiente." });
  // v19: la colonna include_in_pdf richiede una migrazione; senza di essa l'archivio
  // risponde con un errore esplicito invece di un generico errore SQL.
  if (e.code === "ER_BAD_FIELD_ERROR" || e.cause?.code === "ER_BAD_FIELD_ERROR")
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Archivio allegati non aggiornato: migrazione include_in_pdf non applicata." });
  throw error;
}
export function decodeQuoteFile(fileName: string, dataBase64: string) {
  const name = quoteFileName(fileName);
  if (!name || !dataBase64 || dataBase64.length > MAX_QUOTE_FILE_BASE64 ||
    dataBase64.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(dataBase64))
    throw new TRPCError({ code: "BAD_REQUEST", message: "Nome o contenuto del file non valido" });
  const bytes = Buffer.from(dataBase64, "base64");
  if (!bytes.length || bytes.length > MAX_QUOTE_FILE_BYTES || bytes.toString("base64") !== dataBase64)
    throw new TRPCError({ code: "BAD_REQUEST", message: "File vuoto, non valido o superiore a 10 MB" });
  return { fileName: name, dataBase64, sizeBytes: bytes.length,
    mimeType: quoteFileMime(bytes, name), sha256: createHash("sha256").update(bytes).digest("hex") };
}

export const quoteAttachmentRouter = createRouter({
  // Same read access as quote.get: authenticated editors, never sales-only users.
  list: authedQuery.input(quoteIdInput).query(async ({ input }) => {
    const db = getDb();
    const { rootId } = await quoteRoot(db, input.quoteId);
    try { return (await db.select(metadata).from(quoteAttachments).where(eq(quoteAttachments.rootId, rootId)).orderBy(desc(quoteAttachments.id))).filter(file => file.mimeType !== PRODUCT_MIME); }
    catch (error) { return tableError(error); }
  }),
  productImage: authedQuery.input(quoteIdInput.extend({ key: z.string().regex(IMAGE_KEY) })).query(async ({input}) => {
    const db = getDb();
    const {quote,rootId} = await quoteRoot(db,input.quoteId);
    const missing = new TRPCError({code:"NOT_FOUND",message:"Immagine non trovata in questa revisione."});
    if (!productImageKeys(JSON.parse(quote.dataJson ?? "{}")).includes(input.key)) throw missing;
    const [file] = await db.select().from(quoteAttachments).where(and(eq(quoteAttachments.rootId,rootId),
      eq(quoteAttachments.mimeType,PRODUCT_MIME),eq(quoteAttachments.sha256,input.key))).limit(1);
    if (!file || file.mimeType !== PRODUCT_MIME || file.rootId !== rootId) throw missing;
    const image = decodeProductImage(file.dataBase64);
    if (image.sha256 !== input.key || image.sizeBytes !== file.sizeBytes) throw new Error("Immagine prodotto danneggiata.");
    return image.dataBase64;
  }),
  get: authedQuery.input(quoteIdInput.extend({ id: z.number().int().positive() })).query(async ({ input }) => {
    const db = getDb();
    const { rootId } = await quoteRoot(db, input.quoteId);
    try {
      const [file] = await db.select().from(quoteAttachments).where(and(eq(quoteAttachments.id, input.id), eq(quoteAttachments.rootId, rootId))).limit(1);
      if (!file || file.mimeType === PRODUCT_MIME) throw new TRPCError({ code: "NOT_FOUND", message: "Allegato non trovato per questo preventivo" });
      const decoded = decodeQuoteFile(file.fileName, file.dataBase64);
      if (decoded.sha256 !== file.sha256 || decoded.sizeBytes !== file.sizeBytes)
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Verifica integrità dell’allegato fallita" });
      return { id: file.id, ...decoded };
    } catch (error) { return tableError(error); }
  }),
  upload: authedQuery.input(quoteIdInput.extend({
    fileName: z.string().min(1).max(255), dataBase64: z.string().min(4).max(MAX_QUOTE_FILE_BASE64),
  })).mutation(async ({ ctx, input }) => {
    const db = getDb();
    const { quote, rootId } = await quoteRoot(db, input.quoteId);
    if (quote.userId !== ctx.user.id && ctx.user.role !== "admin")
      throw new TRPCError({ code: "FORBIDDEN", message: "Solo l’autore o un amministratore può aggiungere allegati" });
    const file = decodeQuoteFile(input.fileName, input.dataBase64);
    try {
      return await db.transaction(async tx => {
        // Serialize uploads for all revisions of this quote: quotas and deduplication are atomic.
        const [root] = await tx.select({ id: quotes.id }).from(quotes).where(eq(quotes.id, rootId)).limit(1).for("update");
        if (!root) throw new TRPCError({ code: "CONFLICT", message: "Preventivo originale non disponibile" });
        const existing = (await tx.select(metadata).from(quoteAttachments).where(eq(quoteAttachments.rootId, rootId)).for("update")).filter(file => file.mimeType !== PRODUCT_MIME);
        const same = existing.find(f => f.sha256 === file.sha256);
        if (same) return { id: same.id, duplicate: true };
        if (existing.length >= MAX_QUOTE_ATTACHMENTS || existing.reduce((n, f) => n + f.sizeBytes, 0) + file.sizeBytes > MAX_QUOTE_ATTACHMENT_TOTAL)
          throw new TRPCError({ code: "BAD_REQUEST", message: "Limite allegati: 20 file e 50 MB complessivi per preventivo" });
        const inserted = await tx.insert(quoteAttachments).values({ ...file, rootId, userId: ctx.user.id, includeInPdf: false });
        return { id: Number(inserted[0].insertId), duplicate: false };
      });
    } catch (error) { return tableError(error); }
  }),
  // v19: eliminazione esplicita. Stessi permessi del caricamento (autore o admin)
  // e verifica che il file appartenga all'archivio condiviso (rootId) del preventivo.
  remove: authedQuery.input(quoteIdInput.extend({ id: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
    const db = getDb();
    const { quote, rootId } = await quoteRoot(db, input.quoteId);
    if (quote.userId !== ctx.user.id && ctx.user.role !== "admin")
      throw new TRPCError({ code: "FORBIDDEN", message: "Solo l’autore o un amministratore può eliminare allegati" });
    try {
      const [file] = await db.select({ id: quoteAttachments.id, mimeType: quoteAttachments.mimeType }).from(quoteAttachments)
        .where(and(eq(quoteAttachments.id, input.id), eq(quoteAttachments.rootId, rootId))).limit(1);
      if (!file || file.mimeType === PRODUCT_MIME) throw new TRPCError({ code: "NOT_FOUND", message: "Allegato non trovato per questo preventivo" });
      await db.delete(quoteAttachments).where(and(eq(quoteAttachments.id, input.id), eq(quoteAttachments.rootId, rootId)));
      return { id: input.id, deleted: true };
    } catch (error) { return tableError(error); }
  }),
  // v19: scelta «Includi nel PDF cliente», salvata e mantenuta alla riapertura.
  setIncludeInPdf: authedQuery.input(quoteIdInput.extend({
    id: z.number().int().positive(), include: z.boolean(),
  })).mutation(async ({ ctx, input }) => {
    const db = getDb();
    const { quote, rootId } = await quoteRoot(db, input.quoteId);
    if (quote.userId !== ctx.user.id && ctx.user.role !== "admin")
      throw new TRPCError({ code: "FORBIDDEN", message: "Solo l’autore o un amministratore può modificare gli allegati" });
    try {
      const [file] = await db.select({ id: quoteAttachments.id, mimeType: quoteAttachments.mimeType }).from(quoteAttachments)
        .where(and(eq(quoteAttachments.id, input.id), eq(quoteAttachments.rootId, rootId))).limit(1);
      if (!file || file.mimeType === PRODUCT_MIME) throw new TRPCError({ code: "NOT_FOUND", message: "Allegato non trovato per questo preventivo" });
      await db.update(quoteAttachments).set({ includeInPdf: input.include })
        .where(and(eq(quoteAttachments.id, input.id), eq(quoteAttachments.rootId, rootId)));
      return { id: input.id, includeInPdf: input.include };
    } catch (error) { return tableError(error); }
  }),
});
