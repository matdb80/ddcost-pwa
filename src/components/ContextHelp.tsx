import {useEffect,useRef,useState} from "react";
import {Dialog,DialogContent,DialogDescription,DialogTitle} from "@/components/ui/dialog";
import {helpFor,type HelpTopic} from "@/lib/context-help";
import "./context-help.css";

const controls="button, a[href], input:not([type=hidden]), textarea, select, [role=button], [role=switch], [role=tab], summary";
const results="output,dd,dt,th,td,[data-help-value],strong,b,p,span,div.font-semibold,div.font-bold";
const skip=".dd-info,[data-no-help],.sr-only,[hidden],[role=option],[role=listbox],.recharts-wrapper";
const clean=(s?:string|null)=>s?.replace(/\s+/g," ").trim().slice(0,115)??"";
const text=(el?:Element|null)=>clean(el?.textContent);
function caption(el?:Element|null) {
  if(!el)return "";
  return clean(Array.from(el.childNodes).filter(node=>!(node instanceof Element) ||
    !node.matches("input,textarea,button,select,option,output,svg,small,[role=combobox],.dd-info"))
    .map(node=>node.textContent).join(" "));
}
function header(el:HTMLElement) {
  const cell=el.closest("td");
  return cell?text(cell.closest("table")?.tHead?.rows[0]?.cells[cell.cellIndex]):"";
}
function labelOf(el:HTMLElement,kind:string) {
  const aria=clean(el.getAttribute("aria-label") || el.getAttribute("data-help-value"));
  if(aria)return aria;
  const tip=clean(el.title);
  if(kind==="button"||kind==="link")return tip || text(el.querySelector("h2,h3")) || text(el) || clean(el.querySelector("img")?.alt) ||
    (el.querySelector(".lucide-arrow-left")?"Torna all’elenco":el.querySelector(".lucide-x")?"Chiudi":"Apri");
  if(el.matches("dd"))return text(el.previousElementSibling);
  if(el.matches("dt,th"))return text(el);
  const label=el.closest("label") || (el as HTMLInputElement).labels?.[0];
  const title=caption(label);
  if(title)return title;
  if(el.matches("input") && el.parentElement?.querySelector("label"))return caption(el.parentElement.querySelector("label"));
  const col=header(el);
  if(col)return col;
  if(kind==="value"){
    if(/^\d+$/.test(text(el)) && el.previousElementSibling)return text(el.previousElementSibling);
    const label=caption(el.parentElement).split(/[:€]/)[0];
    const direct=text(el).split(/[:€]/)[0];
    return clean(/[a-z]/i.test(direct)?direct:label) || text(el.previousElementSibling) || "Valore";
  }
  return clean(el.closest<HTMLElement>("[data-wizard-label]")?.dataset.wizardLabel) || clean(el.getAttribute("placeholder")) || tip || caption(el.previousElementSibling) || clean(el.getAttribute("name")) || "Campo";
}
function kindOf(el:HTMLElement) {
  if(el.matches("a"))return "link";
  if(el.matches("button,summary,[role=button],[role=tab]"))return "button";
  if(el.matches("select,[role=combobox]"))return "select";
  if(el.matches("[role=switch]"))return "checkbox";
  return el.matches("input,textarea")?(el as HTMLInputElement).type:"value";
}

function isResult(el:HTMLElement){
  if(el.matches("dt"))return !el.nextElementSibling?.matches("dd");
  if(el.matches("td") && (el.getAttribute("colspan") || !text(el)))return false;
  if(el.matches("dd,output,th,td,[data-help-value]"))return true;
  if(el.matches(".font-bold,.font-semibold") && /^\d+$/.test(text(el)))return true;
  if(el.closest("label,td,th,dt,dd,output,button,a,summary,[role=button]"))return false;
  const raw=text(el);
  if(!raw || raw.length>105 || el.querySelector("p,div,b,strong,output,span:not(.sr-only)"))return false;
  return /(?:\d|—)\s*(?:€|%|mm|kg|pz|h\b|min\b)|€\s*[\d—]|\d+[,\.]\d{2}\b/.test(raw);
}

type Marker={icon:HTMLButtonElement;anchor:HTMLElement;owner:HTMLElement;kind:string};
function target(el:HTMLElement,kind:string){
  const label=el.closest("label") || (el as HTMLInputElement).labels?.[0];
  if(label && kind!=="button" && kind!=="link" && label.querySelectorAll("input,select,textarea,output").length<=1){
    const caption=label.querySelector<HTMLElement>(":scope > span:first-child");
    if(caption && !caption.querySelector(controls) && text(caption))return caption;
    if(kind==="checkbox"||kind==="radio")return label;
  }
  return el;
}

/** Add independent, focusable controls next to native fields, including portal dialogs
 * and rows created by the Excel, list and quote editors. No user values leave the page. */
export function installHelp(show:(topic:HelpTopic,opener:HTMLElement)=>void) {
  const marks=new Map<HTMLElement,Marker>();
  let seq=0,frame=0;
  function remove(m:Marker) {
    m.icon.remove();
    m.anchor.removeAttribute("data-dd-anchor");
    m.anchor.style.removeProperty("anchor-name");
  }
  function update(){
    frame=0;
    const active=new Set<HTMLElement>();
    const anchors=new Set<HTMLElement>();
    const nodes=document.querySelectorAll<HTMLElement>(controls+","+results);
    for(const el of nodes){
      if(el.closest(skip) || el.matches("[data-slot=dialog-close],input[type=file].hidden"))continue;
      if(el.parentElement?.closest("button,a,[role=button],select,textarea"))continue;
      const kind=kindOf(el);
      if(kind==="value" && (!isResult(el) || Array.from(el.querySelectorAll(controls)).some(n=>!n.matches(".dd-peer"))))continue;
      if(el.matches("summary") && !el.closest("details"))continue;
      const anchor=target(el,kind);
      if(anchors.has(anchor))continue;
      const title=labelOf(el,kind);
      if(!title)continue;
      const owner=anchor.closest("label") ?? anchor;
      const table=owner.matches("th,td");
      const parent=table?owner:owner.parentElement;
      if(!parent)continue;
      active.add(el);anchors.add(anchor);
      let m=marks.get(el);
      if(m && (m.anchor!==anchor || m.owner!==owner || m.icon.parentElement!==parent)){
        remove(m);marks.delete(el);m=undefined;
      }
      if(!m){
        const icon=document.createElement("button");
        icon.type="button";
        icon.className="dd-info dd-peer";
        const id="--dd-info-"+(++seq);
        anchor.style.setProperty("anchor-name",id);
        icon.style.setProperty("position-anchor",id);
        icon.setAttribute("aria-haspopup","dialog");
        icon.addEventListener("click",event=>{
          event.preventDefault();event.stopPropagation();
          const name=labelOf(el,kind);
          const hint=el.dataset.helpHint||el.title||el.closest<HTMLElement>("[data-help-hint]")?.dataset.helpHint;
          show(helpFor(name,location.pathname,kind,undefined,hint,!!el.closest("[data-balance-help]")),icon);
        });
        icon.addEventListener("pointerdown",e=>e.stopPropagation());
        if(table)owner.appendChild(icon);
        else parent.insertBefore(icon,owner.nextSibling);
        m={icon,anchor,owner,kind};marks.set(el,m);
      }
      const placement=anchor.matches(".fixed")?"fixed":table?"cell":anchor.matches("input[type=checkbox],input[type=radio]")?"check":
        anchor.matches("select")?"select":anchor.matches("input,textarea")?"field":kind==="button"||kind==="link"?"action":"label";
      anchor.dataset.ddAnchor=placement;
      m.icon.dataset.place=placement;
      m.icon.title="Spiegazione · "+title;
      m.icon.setAttribute("aria-label","Spiegazione di "+title);
    }
    for(const [el,m] of marks)if(!active.has(el)){
      remove(m);marks.delete(el);
    }
    // Ignore our own markers, which never contain application controls.
    changes.takeRecords();
  }
  const changes=new MutationObserver(records=>{
    if(records.every(r=>r.type==="characterData" && r.target.parentElement?.matches("output[aria-live=off]")))return;
    if(frame || records.every(r=>r.target instanceof Element && r.target.closest("[data-no-help]")))return;
    frame=requestAnimationFrame(update);
  });
  changes.observe(document.body,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:["aria-label","title","placeholder","data-help-hint"]});
  update();
  return ()=>{changes.disconnect();cancelAnimationFrame(frame);marks.forEach(remove);};
}

function BandelleExample(){
  return <section className="space-y-2 text-sm">
    <h3 className="font-semibold text-emerald-900">Esempio · Quattro bandelle</h3>
    <p>Ogni misura richiede un attrezzaggio che vale 45 € nel prezzo di vendita. Sui 2 pezzi da 10 cm incide per 22,50 € ciascuno. Sui 30 da 25 cm incide per appena 1,50 €.</p>
    <div className="overflow-x-auto rounded-lg border">
      <table className="w-full text-right text-xs tabular-nums sm:text-sm">
        <thead className="bg-slate-100"><tr>{["Misura","Pezzi","Prima / pz","Dopo / pz"].map(t=><th className="p-2" key={t}>{t}</th>)}</tr></thead>
        <tbody>{[["10 cm",2,"27,50","9,00"],["15 cm",3,"21,00","10,00"],["20 cm",10,"11,50","11,00"],["25 cm",30,"9,50","12,00"]].map(([size,q,a,b])=>
          <tr key={size} className="border-t"><td className="p-2">{size}</td><td className="p-2">{q}</td><td className="p-2">{a} €</td><td className="p-2 font-semibold text-emerald-800">{b} €</td></tr>)}</tbody>
        <tfoot className="border-t bg-emerald-50 font-semibold"><tr><td className="p-2">Totale</td><td className="p-2">45</td><td className="p-2">518,00 €</td><td className="p-2">518,00 €</td></tr></tfoot>
      </table>
    </div>
    <p>Seleziona solo le bandelle e scegli «Ripartizione attrezzaggi». DDCost divide 180 € tra 45 pezzi. Ai prezzi di partenza di 5, 6, 7 e 8 € aggiunge 4 € per pezzo. Cardini e fermapersiana mantengono i loro prezzi.</p>
    <p>Con «Ordine di prezzo» decidi tu la sequenza e gli incrementi. Con «Manuale» fissi alcuni prezzi e lasci ripartire il residuo. Se il cliente ordina solo una parte, ricontrolla i margini.</p>
  </section>;
}
export default function ContextHelp(){
  const [topic,setTopic]=useState<HelpTopic|null>(null);
  const opener=useRef<HTMLElement|null>(null);
  useEffect(()=>{
    const show=(t:HelpTopic,el:HTMLElement)=>{opener.current=el;setTopic(t);};
    const dispose=installHelp(show);
    function formula(e:MouseEvent){
      const el=(e.target as Element)?.closest<HTMLElement>(".dd-formula");
      if(!el)return;
      e.stopPropagation();e.preventDefault();
      show(helpFor(el.dataset.label??"Calcolo",location.pathname,"value",el.dataset.formula),el);
    }
    document.addEventListener("click",formula,true);
    return ()=>{dispose();document.removeEventListener("click",formula,true);};
  },[]);
  return topic?<Dialog open onOpenChange={open=>{if(!open)setTopic(null);}}>
    <DialogContent data-no-help="" className="max-h-[90dvh] overflow-y-auto sm:max-w-xl" onCloseAutoFocus={e=>{e.preventDefault();opener.current?.focus({preventScroll:true});}}>
      <DialogTitle className="pr-7">{topic.title}</DialogTitle>
      <DialogDescription className="text-sm leading-relaxed text-slate-800">{topic.description}</DialogDescription>
      {topic.example && <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-950"><b>Esempio</b><br/>{topic.example}</p>}
      {topic.bandelle && <BandelleExample/>}
      {topic.formula && <div className="whitespace-pre-line rounded-lg bg-slate-100 p-3 text-sm"><b>Come si calcola</b><p>{topic.formula}</p></div>}
      <button type="button" className="justify-self-end rounded-lg bg-emerald-800 px-5 py-2 text-sm font-medium text-white" onClick={()=>setTopic(null)}>Chiudi</button>
    </DialogContent>
  </Dialog>:null;
}
