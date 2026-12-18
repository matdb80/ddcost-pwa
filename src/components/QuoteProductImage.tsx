import { useEffect, useRef, useState, type PointerEvent } from "react";
import { ChevronDown, Image as ImageIcon, Scan, Trash2, Upload } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { asPdfPicture, captureFrame, cropArea, encodePicture, pictureKey, readPicture, type Point } from "@/lib/quote-image-capture";
import { productImageKeys } from "@/lib/quote-product-image";

type Document = Record<string,unknown>;

// Keep binary content out of the editor's JSON, price calculations and history.
// Copies into a new quote need their own archive, unlike revisions of one root.
export function useProductImages(fetchImage: (key:string)=>Promise<string>, copy: boolean) {
  const pending = useRef(new Map<string,string>());
  async function get(key:string) {
    const data = pending.current.get(key) ?? await fetchImage(key);
    if (await pictureKey(data) !== key) throw new Error("Immagine prodotto danneggiata.");
    return data;
  }
  // Bound tRPC GET batches even for long offers with many distinct pictures.
  async function load(keys:string[]) {
    const entries: [string,string][] = [];
    for (let i=0; i<keys.length; i+=8) {
      const batch = keys.slice(i,i+8);
      const data = await Promise.all(batch.map(get));
      batch.forEach((key,j)=>entries.push([key,data[j]]));
    }
    return entries;
  }
  return {
    get,
    put(key:string, data:string) { pending.current.set(key,data); },
    async uploads(doc:Document) {
      const keys = productImageKeys(doc).filter(key=>copy || pending.current.has(key));
      return keys.length ? (await load(keys)).map(([,data])=>data) : undefined;
    },
    async pdf(doc:Document) {
      const entries = await load(productImageKeys(doc));
      return Object.fromEntries(entries.map(([key,data])=>[key,asPdfPicture(data)]));
    },
  };
}

interface Props {
  index:number;
  imageKey?:string;
  locked:boolean;
  images: ReturnType<typeof useProductImages>;
  onChange:(key?:string)=>void;
}

const action = "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border px-3 text-sm font-medium hover:bg-slate-50 disabled:opacity-50";
export default function QuoteProductImage({index,imageKey,locked,images,onChange}:Props) {
  const [open,setOpen] = useState(false);
  const [busy,setBusy] = useState(false);
  const [preview,setPreview] = useState("");
  const [frame,setFrame] = useState<HTMLCanvasElement>();
  const [error,setError] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const job = useRef<AbortController | null>(null);
  const canCapture = typeof navigator.mediaDevices?.getDisplayMedia === "function";
  const label = (imageKey ? "Vedi immagine prodotto " : "Aggiungi immagine prodotto ")+(index+1);
  useEffect(()=>()=>job.current?.abort(),[]);
  function close() {
    job.current?.abort();
    setOpen(false);
    setBusy(false);
    setFrame(undefined);
    setPreview("");
    setError("");
  }
  async function run(task:(signal:AbortSignal)=>Promise<void>) {
    job.current?.abort();
    const {signal} = job.current = new AbortController();
    setBusy(true);
    setError("");
    try { await task(signal); }
    catch (e) {
      if (signal.aborted) return;
      if (e instanceof DOMException) {
        setError(e.name==="NotAllowedError" ? "Cattura annullata o non autorizzata. Puoi caricare un file o incollare un’immagine."
          : "Non riesco ad acquisire l’immagine. Riprova o scegli un altro file.");
      } else setError(e instanceof Error ? e.message : "Immagine non disponibile. Riprova.");
    } finally { if (!signal.aborted) setBusy(false); }
  }
  function capture() {
    void run(async signal=>{
      const shot = await captureFrame(signal);
      if (!signal.aborted) setFrame(shot);
    });
  }
  function show(autoCapture:boolean) {
    setOpen(true);
    if (imageKey) void run(async signal=>{
      const data = await images.get(imageKey);
      if (!signal.aborted) setPreview(data);
    });
    else if (autoCapture && canCapture && !locked) capture();
  }
  function attach(source:()=>Promise<string>|string) {
    if (locked || busy) return;
    void run(async signal=>{
      const data = await source();
      const key = await pictureKey(data);
      if (signal.aborted) return;
      images.put(key,data);
      onChange(key);
      close();
    });
  }
  if (locked && !imageKey) return null;
  return <>
    <div className={`inline-flex shrink-0 overflow-hidden rounded-md border ${imageKey?"border-emerald-700 bg-emerald-700 text-white":"border-sky-600 bg-white text-sky-800"}`}>
      <button type="button" aria-label={label} title={imageKey || !canCapture ? label : "Cattura immagine prodotto"} onClick={()=>show(true)}
        className="flex h-9 w-9 items-center justify-center hover:bg-sky-100 hover:text-sky-900 md:h-6 md:w-8">
        <ImageIcon size={17}/>
      </button>
      {!locked && !imageKey && canCapture && <button type="button" title="Carica da file o incolla" aria-label={`File o appunti prodotto ${index+1}`}
        className="border-l border-sky-200 px-1 hover:bg-sky-100" onClick={()=>show(false)}><ChevronDown size={13}/></button>}
    </div>
    <Dialog open={open} onOpenChange={value=>{if (!value) close();}}>
      <DialogContent className={`max-h-[95dvh] overflow-auto p-4 sm:p-5 ${frame?"sm:max-w-[96vw]":"sm:max-w-3xl"}`}
        onPaste={event=>{
          const pasted = Array.from(event.clipboardData.files).find(f=>f.type.startsWith("image/"));
          if (pasted && !locked && !busy) { event.preventDefault(); attach(()=>readPicture(pasted)); }
        }}>
        <DialogTitle>Immagine prodotto {index+1}</DialogTitle>
        <DialogDescription>
          {frame ? "Trascina un riquadro sull’anteprima. Al rilascio, solo il ritaglio verrà aggiunto alla riga."
            : locked ? "Immagine riportata nel PDF cliente." : "L’immagine apparirà sotto la descrizione nel PDF cliente. Puoi anche incollarla qui con Ctrl + V."}
        </DialogDescription>
        {busy && <p role="status" className="text-sm">Acquisizione immagine…</p>}
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        {frame ? <Crop frame={frame} onSelect={attach} onError={setError}/> :
          preview && <img className="mx-auto max-h-[60dvh] max-w-full object-contain" src={"data:image/jpeg;base64,"+preview} alt={`Prodotto ${index+1}`}/>}
        <div className="flex flex-wrap items-center gap-2">
          {!locked && <>
            {canCapture && <button type="button" className={action+" bg-sky-700 text-white hover:bg-sky-800"} disabled={busy} onClick={capture}>
              <Scan size={17}/>{frame?"Nuova cattura":"Cattura schermo"}</button>}
            <input ref={file} type="file" className="hidden" accept="image/png,image/jpeg,image/webp" onChange={event=>{
              const selected = event.target.files?.[0];
              event.target.value = "";
              if (selected) attach(()=>readPicture(selected));
            }}/>
            <button type="button" className={action} disabled={busy} onClick={()=>file.current?.click()}><Upload size={16}/>Carica file</button>
            {imageKey && !frame && <button type="button" disabled={busy} className={action+" text-red-700"}
              onClick={()=>{onChange();close();}}><Trash2 size={16}/>Rimuovi</button>}
          </>}
          <button type="button" className={action+" ml-auto"} onClick={close}>{frame?"Annulla":"Chiudi"}</button>
        </div>
      </DialogContent>
    </Dialog>
  </>;
}

function Crop({frame,onSelect,onError}:{frame:HTMLCanvasElement;onSelect:(source:()=>string)=>void;onError:(text:string)=>void}) {
  const start = useRef<{id:number;point:Point} | null>(null);
  const [rect,setRect] = useState<ReturnType<typeof cropArea>>();
  function point(event:PointerEvent<HTMLDivElement>) {
    const bounds = event.currentTarget.getBoundingClientRect();
    return {x:(event.clientX-bounds.left)/bounds.width,y:(event.clientY-bounds.top)/bounds.height};
  }
  function reset() { start.current=null; setRect(undefined); }
  return <div className="relative mx-auto max-w-full touch-none select-none overflow-hidden cursor-crosshair"
    style={{width:`min(100%, ${65*frame.width/frame.height}dvh)`}}
    onPointerDown={e=>{
      if (e.button!==0 || start.current) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      start.current={id:e.pointerId,point:point(e)};
      onError("");
    }}
    onPointerMove={e=>{if (start.current?.id===e.pointerId) setRect(cropArea(start.current.point,point(e),frame.width,frame.height));}}
    onPointerCancel={reset} onLostPointerCapture={reset}
    onPointerUp={e=>{
      if (start.current?.id!==e.pointerId) return;
      const area=cropArea(start.current.point,point(e),frame.width,frame.height);
      reset();
      if (area.width<5 || area.height<5) return onError("Trascina il mouse per selezionare un riquadro più grande.");
      onSelect(()=>encodePicture(frame,area));
    }}>
    <div ref={node=>{ if(node && node.firstChild!==frame) node.replaceChildren(frame); }} className="[&>canvas]:block [&>canvas]:w-full"/>
    {rect && <div className="pointer-events-none absolute border-2 border-white outline outline-2 outline-sky-600"
      style={{left:rect.left/frame.width*100+"%",top:rect.top/frame.height*100+"%",width:rect.width/frame.width*100+"%",
        height:rect.height/frame.height*100+"%",boxShadow:"0 0 0 9999px rgb(0 0 0 / 48%)"}}/>}
  </div>;
}
