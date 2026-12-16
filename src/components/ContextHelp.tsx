import {useEffect,useRef,useState} from "react";
import {Dialog,DialogContent,DialogDescription,DialogTitle} from "@/components/ui/dialog";
import {FormulaHelpContext} from "./FormulaTooltip";
import {helpFor,hasFieldHelp,type HelpTopic} from "@/lib/context-help";
import "./context-help.css";

const fields="input:not([type=hidden],[type=file],[type=button],[type=submit],[type=reset],[type=image],[type=search]), textarea, select";
const skip=".dd-info,[data-no-help],.sr-only,.hidden,[hidden],nav,header,footer,.quote-header-toolbar,[role=toolbar],[role=search],[role=option],[role=listbox],button,a,[role=button],fieldset[disabled]";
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
function labelOf(el:HTMLElement) {
  const aria=clean(el.getAttribute("aria-label"));
  if(aria)return aria;
  const tip=clean(el.title);
  const label=el.closest("label") || (el as HTMLInputElement).labels?.[0];
  const title=caption(label);
  if(title)return title;
  if(el.matches("input") && el.parentElement?.querySelector("label"))return caption(el.parentElement.querySelector("label"));
  const col=header(el);
  if(col)return col;
  return clean(el.closest<HTMLElement>("[data-wizard-label]")?.dataset.wizardLabel) || clean(el.getAttribute("placeholder")) || tip || caption(el.previousElementSibling) || clean(el.getAttribute("name"));
}
type Marker={icon:HTMLButtonElement;anchor:HTMLElement;owner:HTMLElement;kind:string};
function target(el:HTMLElement,kind:string){
  const label=el.closest("label") || (el as HTMLInputElement).labels?.[0];
  if(label && label.querySelectorAll("input,select,textarea,output").length<=1){
    const caption=label.querySelector<HTMLElement>(":scope > span:first-child");
    if(caption && !caption.querySelector("button,a,input,select,textarea") && text(caption))return caption;
    if(kind==="checkbox"||kind==="radio")return label;
  }
  return el;
}

/** Only editors mount this observer. The price adjustment form is rendered in a portal. */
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
    const nodes=document.querySelectorAll<HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement>(
      `:is(main,[data-balance-help]) :is(${fields})`
    );
    for(const el of nodes){
      if(el.closest(skip) || el.matches(":disabled,[readonly]"))continue;
      if(el.closest("[role=dialog]:not([data-balance-help])"))continue;
      const title=labelOf(el);
      if(!title || /^(cerca|filtra|posizione prodotto|seleziona tutt|nascondi|esporta|genera)|\bpdf\b/i.test(title))continue;
      if(!hasFieldHelp(title))continue;
      const kind=el.matches("select")?"select":el.type;
      const anchor=target(el,kind);
      if(anchors.has(anchor))continue;
      const owner=anchor.closest("label") ?? anchor;
      const parent=owner.parentElement;
      if(!parent || owner.querySelector(".dd-formula"))continue;
      active.add(el);anchors.add(anchor);
      let m=marks.get(el);
      if(m && (m.kind!==kind || m.anchor!==anchor || m.owner!==owner || m.icon.parentElement!==parent)){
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
          const name=labelOf(el);
          const hint=el.dataset.helpHint||el.title||el.closest<HTMLElement>("[data-help-hint]")?.dataset.helpHint;
          show(helpFor(name,location.pathname,kind,undefined,hint,!!el.closest("[data-balance-help]")),icon);
        });
        icon.addEventListener("pointerdown",e=>e.stopPropagation());
        parent.insertBefore(icon,owner.nextSibling);
        m={icon,anchor,owner,kind};marks.set(el,m);
      }
      const placement=anchor.matches("input[type=checkbox],input[type=radio]")?"check":
        anchor.matches("select")?"select":anchor.matches("input,textarea")?"field":"label";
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
  changes.observe(document.body,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:["aria-label","title","placeholder","data-help-hint","type","disabled","readonly","hidden","data-no-help"]});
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
export default function ContextHelp({children}:{children:React.ReactNode}){
  const [topic,setTopic]=useState<HelpTopic|null>(null);
  const opener=useRef<HTMLElement|null>(null);
  function show(t:HelpTopic,el:HTMLElement){
    opener.current=el;
    setTopic(t);
  }
  useEffect(()=>installHelp(show),[]);
  return <FormulaHelpContext.Provider value={(label,formula,el)=>show(helpFor(label,location.pathname,"value",formula),el)}>
    {children}
    {topic && <Dialog open onOpenChange={open=>{if(!open)setTopic(null);}}>
    <DialogContent data-no-help="" className="max-h-[90dvh] overflow-y-auto sm:max-w-xl" onCloseAutoFocus={e=>{e.preventDefault();opener.current?.focus({preventScroll:true});}}>
      <DialogTitle className="pr-7">{topic.title}</DialogTitle>
      <DialogDescription className="text-sm leading-relaxed text-slate-800">{topic.description}</DialogDescription>
      {topic.example && <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-950"><b>Esempio</b><br/>{topic.example}</p>}
      {topic.bandelle && <BandelleExample/>}
      {topic.formula && <div className="whitespace-pre-line rounded-lg bg-slate-100 p-3 text-sm"><b>Come si calcola</b><p>{topic.formula}</p></div>}
      <button type="button" className="justify-self-end rounded-lg bg-emerald-800 px-5 py-2 text-sm font-medium text-white" onClick={()=>setTopic(null)}>Chiudi</button>
    </DialogContent>
    </Dialog>}
  </FormulaHelpContext.Provider>;
}
