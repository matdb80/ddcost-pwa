import { MAX_IMAGE_BYTES, MAX_IMAGE_SIDE, PRODUCT_IMAGE_PREFIX, productJpeg } from "./quote-product-image";

export type Point = { x: number; y: number };
export function cropArea(a: Point, b: Point, width: number, height: number) {
  const x = (n: number) => Math.round(Math.max(0, Math.min(1,n))*width);
  const y = (n: number) => Math.round(Math.max(0, Math.min(1,n))*height);
  return { left: x(Math.min(a.x,b.x)), top: y(Math.min(a.y,b.y)),
    width: Math.abs(x(a.x)-x(b.x)), height: Math.abs(y(a.y)-y(b.y)) };
}

export async function pictureKey(base64: string) {
  const bytes = new TextEncoder().encode(PRODUCT_IMAGE_PREFIX+base64);
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256",bytes));
  return Array.from(hash,n=>n.toString(16).padStart(2,"0")).join("");
}

export function asPdfPicture(data: string) {
  return productJpeg(Uint8Array.from(atob(data), c=>c.charCodeAt(0)));
}

export async function readPicture(file: File) {
  if (!/^image\/(png|jpeg|webp)$/i.test(file.type) || file.size > 20*1024*1024)
    throw new Error("Scegli un file PNG, JPEG o WebP fino a 20 MB.");
  const source = await createImageBitmap(file);
  try { return encodePicture(source); }
  finally { source.close(); }
}

export function encodePicture(source: ImageBitmap | HTMLCanvasElement,
  area = { left:0, top:0, width:source.width, height:source.height }) {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx || !area.width || !area.height) throw new Error("Immagine vuota.");
  let scale = Math.min(1, MAX_IMAGE_SIDE/Math.max(area.width,area.height));
  for (const quality of [0.93,0.87,0.82,0.8,0.78]) {
    canvas.width = Math.max(1,Math.round(area.width*scale));
    canvas.height = Math.max(1,Math.round(area.height*scale));
    ctx.fillStyle = "white";
    ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(source,area.left,area.top,area.width,area.height,0,0,canvas.width,canvas.height);
    const data = canvas.toDataURL("image/jpeg",quality).split(",")[1];
    if (data && data.length <= 4*Math.ceil(MAX_IMAGE_BYTES/3)) {
      asPdfPicture(data);
      return data;
    }
    scale *= 0.76;
  }
  throw new Error("Immagine troppo grande. Prova con un ritaglio più piccolo.");
}

// Capture a single frame, release screen sharing before displaying it. The
// uncropped canvas never reaches the quote, the clipboard or the network.
export async function captureFrame(signal: AbortSignal) {
  const stream = await navigator.mediaDevices.getDisplayMedia({video:true,audio:false});
  const video = document.createElement("video");
  const stop = () => stream.getTracks().forEach(track=>track.stop());
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    signal.throwIfAborted();
    signal.addEventListener("abort",stop,{once:true});
    video.muted = true;
    video.playsInline = true;
    video.srcObject = stream;
    await Promise.race([video.play(),new Promise<never>((_,reject)=>{
      timeout = setTimeout(()=>reject(new Error("Nessuna immagine ricevuta. Riprova scegliendo una finestra aperta.")),8000);
    })]);
    signal.throwIfAborted();
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx || !canvas.width || !canvas.height) throw new Error("Schermo non disponibile.");
    ctx.drawImage(video,0,0);
    return canvas;
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener("abort",stop);
    stop();
    video.srcObject = null;
  }
}
