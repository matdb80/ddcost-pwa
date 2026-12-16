import { createHash } from "node:crypto";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { quoteAttachments } from "@db/schema";
import type { getDb } from "./queries/connection";
import { MAX_QUOTE_ATTACHMENT_TOTAL } from "../src/lib/quote-attachments";
import { MAX_IMAGE_BYTES, PRODUCT_IMAGE_PREFIX, productImageKeys, productJpeg } from "../src/lib/quote-product-image";

export const PRODUCT_MIME = "application/x-ddcost-product-jpeg";
export const productImagesInput = z.array(z.string().min(4).max(4*Math.ceil(MAX_IMAGE_BYTES/3))).max(100).optional();

export function decodeProductImage(dataBase64: string) {
  const bytes = Buffer.from(dataBase64, "base64");
  if (bytes.toString("base64") !== dataBase64) throw new Error("Codifica immagine non valida.");
  productJpeg(bytes);
  const sha256 = createHash("sha256").update(PRODUCT_IMAGE_PREFIX + dataBase64).digest("hex");
  return { sha256, dataBase64, sizeBytes: bytes.length, fileName: sha256+".jpg", mimeType: PRODUCT_MIME, includeInPdf: false };
}

// Always run in the same transaction as the quote. Revisions share immutable
// content. Replacing a picture changes only the reference in the edited row.
export async function saveProductImages(tx: Pick<ReturnType<typeof getDb>,"select"|"insert">,
  rootId: number, userId: number, document: Record<string,unknown>, uploads: string[] = []) {
  const keys = new Set(productImageKeys(document));
  if (uploads.length > keys.size) throw new Error("Immagini senza prodotto.");
  if (!keys.size) return;
  const existing = await tx.select({sha256:quoteAttachments.sha256,sizeBytes:quoteAttachments.sizeBytes,mimeType:quoteAttachments.mimeType})
    .from(quoteAttachments).where(eq(quoteAttachments.rootId,rootId)).for("update");
  const images = existing.filter(row => row.mimeType === PRODUCT_MIME);
  const stored = new Set(images.map(row => row.sha256));
  let total = images.reduce((sum,row) => sum + row.sizeBytes, 0);
  for (const upload of uploads) {
    const file = decodeProductImage(upload);
    if (!keys.has(file.sha256)) throw new Error("L’immagine non corrisponde al prodotto.");
    if (stored.has(file.sha256)) continue;
    total += file.sizeBytes;
    if (total > MAX_QUOTE_ATTACHMENT_TOTAL) throw new Error("Limite immagini prodotto di 50 MB per preventivo raggiunto.");
    try {
      await tx.insert(quoteAttachments).values({ ...file, rootId, userId });
    } catch {
      // Drizzle's error message embeds the full JPEG. Roll back without
      // returning the image, SQL or identifying values in the error response.
      throw new Error("Impossibile archiviare l’immagine prodotto. Preventivo non salvato. Mantieni aperta la pagina e riprova.");
    }
    stored.add(file.sha256);
  }
  for (const key of keys) if (!stored.has(key)) throw new Error("Immagine prodotto mancante. Ricarica l’immagine prima di salvare.");
}
