// The document holds only a content key. Keep the product namespace independent
// of regular attachments, even if a customer uploads exactly the same JPEG.
export const PRODUCT_IMAGE_PREFIX = "ddcost-product-jpeg:";
export const MAX_IMAGE_BYTES = 240 * 1024;
export const MAX_IMAGE_SIDE = 1440;
export const IMAGE_KEY = /^[a-f0-9]{64}$/;

export function productImageKeys(doc: Record<string, unknown>): string[] {
  const keys = new Set<string>();
  if (Array.isArray(doc.prodotti)) for (const product of doc.prodotti) {
    const key = product?.immagine_prodotto;
    if (key == null) continue;
    if (typeof key !== "string" || !IMAGE_KEY.test(key)) throw new Error("Riferimento immagine prodotto non valido.");
    keys.add(key);
  }
  return [...keys];
}

// Read the size of the canvas JPEG before using it as a DeviceRGB PDF object.
export function productJpeg(bytes: Uint8Array) {
  const word = (i: number) => bytes[i] * 256 + bytes[i + 1];
  if (bytes.length <= MAX_IMAGE_BYTES && word(0) === 0xffd8 && word(bytes.length-2) === 0xffd9) {
    let width = 0, height = 0;
    for (let i=2; i+4 < bytes.length && bytes[i] === 255;) {
      const marker = bytes[i+1], length = word(i+2);
      if (length < 2 || i+2+length > bytes.length-2) break;
      if (marker === 0xc0 || marker === 0xc2) {
        if (width || length !== 17 || bytes[i+4] !== 8 || bytes[i+9] !== 3) break;
        width = word(i+7);
        height = word(i+5);
      }
      if (marker === 0xda) {
        if (length >= 8 && i+length+4 < bytes.length && width && height && Math.max(width,height) <= MAX_IMAGE_SIDE)
          return { imageBytes: bytes, imageWidth: width, imageHeight: height };
        break;
      }
      i += 2+length;
    }
  }
  throw new Error("Immagine prodotto non valida. Seleziona un’altra immagine.");
}
