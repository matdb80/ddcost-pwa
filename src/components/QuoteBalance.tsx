import {useMemo, useState} from "react";
import {ArrowDown, ArrowUp, GripVertical, Scale} from "lucide-react";
import {Dialog, DialogContent, DialogDescription, DialogTitle} from "@/components/ui/dialog";
import QuoteNumericInput from "./QuoteNumericInput";
import {calculateQuote, type Product, type QuoteDocument} from "@/lib/quote-calculation";
import {balanceGroups, commercialUnit, exclusion, family, groupFor, type BalanceGroup} from "@/lib/quote-balance";
import {BALANCE_NOTE} from "@/lib/quote-print-language";

const button = "rounded-lg border bg-white px-3 py-2 font-medium hover:bg-slate-50 disabled:opacity-40";
const input = "min-w-0 rounded-lg border bg-white px-2 py-2";
const money = (n?:number) => n == null ? "—" : n.toLocaleString("it-IT",{minimumFractionDigits:2,maximumFractionDigits:2})+" €";
const percent = (n?:number) => n == null ? "—" : n.toLocaleString("it-IT",{maximumFractionDigits:1})+"%";
const label = (p:Product,i:number) => p.descrizione || p.codice || "Prodotto "+(i+1);
const newGroup = (name:string,ids:string[]):BalanceGroup => ({
  id:crypto.randomUUID(), name, ids, mode:"setup", increment:"euro", step:1, steps:[], prices:{}
});
function compute(doc:QuoteDocument):{quote?:QuoteDocument;error?:string} {
  try {return {quote:calculateQuote(doc)};}
  catch(e) {return {error:e instanceof Error?e.message:"Verifica prezzi e quantità."};}
}

type Props = {doc:QuoteDocument; disabled:boolean; invalid:boolean; onApply:(next:QuoteDocument)=>void};
export default function QuoteBalance(props:Props) {
  const {doc,disabled,invalid}=props;
  const [open,setOpen]=useState(false);
  const groups=balanceGroups(doc);
  return <div className="flex flex-col justify-end gap-1 text-sm">
    <button type="button" className="flex min-h-11 items-center justify-center gap-2 rounded-lg border border-emerald-700 bg-emerald-50 px-3 py-2 font-semibold text-emerald-900 disabled:opacity-60"
      disabled={disabled} onClick={()=>setOpen(true)}><Scale size={18}/>Riequilibrio commerciale dei prezzi</button>
    {!groups.length && doc.target_totale==null && <span className="text-xs text-slate-600">Facoltativo · Nessun riequilibrio applicato</span>}
    {groups.length>0 && <span className="text-xs font-medium text-emerald-800">Attivo · {groups.map(g=>g.name).join(" · ")}</span>}
    {doc.target_totale!=null && <span className="text-xs">Totale personalizzato {money(Number(doc.target_totale))}</span>}
    {invalid && (groups.length>0 || doc.target_totale!=null) && <span role="alert" className="text-red-700">Verifica i prodotti e il riequilibrio prima di salvare.</span>}
    {open && <BalanceDialog {...props} close={()=>setOpen(false)}/>}
  </div>;
}

function BalanceDialog({doc,onApply,close}:Props & {close:()=>void}) {
  const [products]=useState<Product[]>(()=>doc.prodotti.map((p:Product)=>p._rowId?p:{...p,_rowId:crypto.randomUUID()}));
  const [groups,setGroups]=useState(()=>balanceGroups(doc));
  const [index,setIndex]=useState(0);
  const [target,setTarget]=useState<number|null>(doc.target_totale??null);
  const [recipient,setRecipient]=useState(doc.riequilibrio_destinatario);
  const current=groups[index];
  const base=useMemo(()=>compute({...doc,prodotti:products,riequilibrio_gruppi:[],target_totale:null}),[doc,products]);
  const draft={...doc,prodotti:products,riequilibrio_gruppi:groups,target_totale:target,
    riequilibrio_destinatario:groups.length && target!=null ? recipient??groups[0].id : undefined};
  const {quote,error}=compute(draft);
  const before=base.quote?.totale_vendita_pre_quadratura;
  const desired=target??before;
  const after=quote && quote.totale_vendita_pre_quadratura+quote.rettifica_totale;
  const suggestions=new Map<string,Product[]>();
  for (const p of products) {
    if (exclusion(p) || groupFor(draft,p) || !family(p)) continue;
    const key=family(p);
    if (!suggestions.has(key)) suggestions.set(key,[]);
    suggestions.get(key)!.push(p);
  }
  function add(name:string,rows:Product[]) {
    setIndex(groups.length);
    setGroups([...groups,newGroup(name,rows.map(p=>p._rowId))]);
  }
  function drop() {
    if (current.id===draft.riequilibrio_destinatario || groups.length===1) {setTarget(null);setRecipient(undefined);}
    setGroups(groups.filter(g=>g!==current));
    setIndex(0);
  }
  const invalidName=groups.some(g=>!g.name.trim());
  const mixed=new Set(products.filter(p=>!exclusion(p)).map(family)).size>1;
  const needsGroup=mixed && !groups.length && target!=null && (target!==doc.target_totale || balanceGroups(doc).length>0);
  const warning=quote?.prodotti.some((p:Product)=>groupFor(draft,p) && p.prezzo_netto_unitario_finale < p.full_cost-1e-8);
  return <Dialog open onOpenChange={v=>{if(!v) close();}}>
    <DialogContent data-balance-help="" className="flex max-h-[94dvh] flex-col gap-3 overflow-hidden p-4 text-sm sm:max-w-4xl sm:p-6">
      <div>
        <DialogTitle className="pr-6">Riequilibrio commerciale dei prezzi</DialogTitle>
        <DialogDescription className="mt-1">Ridistribuisci i prezzi tra prodotti simili. I costi di produzione restano invariati.</DialogDescription>
      </div>
      <div className="min-h-0 space-y-4 overflow-y-auto overscroll-contain pr-1">
        <dl className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3 text-xs sm:grid-cols-5 [&_dd]:mt-1 [&_dd]:text-base [&_dd]:font-semibold">
          <div><dt>Totale analitico</dt><dd>{money(base.quote?.totale_pre_quadratura)}</dd></div>
          <div><dt>Da mantenere</dt><dd>{money(desired)}</dd></div>
          <div><dt>Dopo le modifiche</dt><dd className="text-emerald-800">{money(after)}</dd></div>
          <div><dt>Da distribuire</dt><dd>{money(before==null?undefined:desired-before)}</dd></div>
          <div><dt>Margine complessivo</dt><dd>{percent(quote?.margine_netto_complessivo_perc)}</dd></div>
        </dl>
        {base.quote && Math.abs(before-base.quote.totale_pre_quadratura)>1e-7 && <p>Il totale da mantenere tiene conto dei prezzi manuali già inseriti.</p>}
        {doc.verniciatura_ral && <p>Importi prima dei supplementi RAL. Totale con verniciatura da {money(base.quote?.totale_finale)} a {money(quote?.totale_finale)}.</p>}
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2"><input type="checkbox" checked={target!=null}
            onChange={e=>setTarget(e.target.checked?Number((before??0).toFixed(2)):null)}/>Imposta un totale diverso</label>
          {target!=null && <>
            <QuoteNumericInput kind="euro" aria-label="Totale personalizzato in euro" className={input+" w-32"} value={target} onChange={n=>setTarget(n??0)}/>
            {groups.length>1 && <label>Attribuisci la differenza a <select className={input+" max-w-full"} value={draft.riequilibrio_destinatario}
              onChange={e=>setRecipient(e.target.value)}>{groups.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</select></label>}
            {!groups.length && !needsGroup && <p className="text-amber-900">Senza gruppi la differenza si ripartisce su tutte le righe modificabili. Crea un gruppo per limitare la ripartizione.</p>}
          </>}
        </div>
        <div className="space-y-2 border-t pt-3">
          <h3 className="font-semibold">Prodotti da riequilibrare insieme</h3>
          <p className="text-xs text-slate-600">Scegli una famiglia suggerita o seleziona le righe. Ogni gruppo mantiene il proprio subtotale salvo variazioni esplicite.</p>
          <div className="flex flex-wrap gap-2">
            {Array.from(suggestions.values()).filter(rows=>rows.length>1).map(rows=>
              <button type="button" className={button} key={family(rows[0])} onClick={()=>add(rows[0].gruppo_merceologico,rows)}>+ {rows[0].gruppo_merceologico} ({rows.length})</button>)}
            <button type="button" className={button} onClick={()=>add("Gruppo "+(groups.length+1),[])}>+ Seleziona righe</button>
          </div>
        </div>
        {current && <>
          <div className="flex flex-wrap gap-2">{groups.map((g,i)=>
            <button type="button" key={g.id} aria-pressed={i===index} className={i===index?"rounded-lg bg-emerald-800 px-3 py-2 font-medium text-white":button}
              onClick={()=>setIndex(i)}>{g.name || "Senza nome"} · {g.ids.length}</button>)}</div>
          <GroupEditor key={current.id} group={current} products={products} draft={draft} base={base.quote} quote={quote}
            change={patch=>setGroups(groups.map(g=>g===current?{...g,...patch}:g))} drop={drop}/>
          <p className="rounded-lg bg-slate-50 p-3 text-xs"><b>Nota automatica per il cliente</b><br/>{doc.pdf_in_inglese?BALANCE_NOTE.en:BALANCE_NOTE.it}</p>
        </>}
      </div>
      <div className="space-y-2 border-t pt-3">
        {needsGroup && <p role="alert" className="text-red-800">Sono presenti famiglie diverse. Seleziona un gruppo a cui attribuire la differenza.</p>}
        {(error||invalidName) && <p role="alert" className="text-red-800">{error||"Assegna un nome a ogni gruppo."}</p>}
        {warning && <p className="text-amber-900">Attenzione, almeno una riga è sotto costo. Verifica le condizioni per ordini parziali.</p>}
        <div className="flex items-center justify-end gap-2">
          {(groups.length>0||target!=null) && <button type="button" className="mr-auto text-left text-xs font-medium text-emerald-800 underline" onClick={()=>{
            setGroups([]);setIndex(0);setTarget(null);setRecipient(undefined);
          }}>Ripristina prezzi originali</button>}
          <button type="button" className={button} onClick={close}>Annulla</button>
          <button type="button" disabled={!quote||invalidName||needsGroup||(!groups.length && target==null && !balanceGroups(doc).length && doc.target_totale==null)} className="rounded-lg bg-emerald-800 px-4 py-2 font-semibold text-white disabled:opacity-50"
            onClick={()=>{onApply(draft);close();}}>Applica</button>
        </div>
      </div>
    </DialogContent>
  </Dialog>;
}

function GroupEditor({group:g,products,draft,base,quote,change,drop}:{
  group:BalanceGroup;products:Product[];draft:QuoteDocument;base?:QuoteDocument;quote?:QuoteDocument;
  change:(patch:Partial<BalanceGroup>)=>void;drop:()=>void;
}) {
  const members=g.ids.map(id=>products.findIndex(p=>p._rowId===id)).filter(i=>i>=0);
  const knownFamily=members.map(i=>family(products[i])).find(Boolean);
  function toggle(id:string,include:boolean) {
    const prices={...g.prices};
    delete prices[id];
    change({ids:include?[...g.ids,id]:g.ids.filter(key=>key!==id),prices});
  }
  function move(from:number,to:number) {
    if(from<0 || to<0 || from>=g.ids.length || to>=g.ids.length || from===to)return;
    const ids=[...g.ids];
    ids.splice(to,0,ids.splice(from,1)[0]);
    change({ids});
  }
  const subtotal=(d?:QuoteDocument)=>d && members.reduce((sum,i)=>{
    const p=d.prodotti[i];
    return sum+Number(p.netto_prima_ral??p.prezzo_netto_unitario_finale)*Number(p.quantita);
  },0);
  const order=g.mode==="order";
  const fixedAmount=members.reduce((value,i)=>value+Number(products[i].quantita)*(g.prices[products[i]._rowId]??0),0);
  const extra=draft.riequilibrio_destinatario===g.id ? draft.target_totale-base?.totale_vendita_pre_quadratura : 0;
  return <section className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <input className={input+" flex-1"} aria-label="Nome gruppo" value={g.name} maxLength={70} onChange={e=>change({name:e.target.value})}/>
      <button type="button" className={button+" text-red-800"} onClick={drop}>Rimuovi gruppo</button>
    </div>
    <div className="grid gap-1 sm:grid-cols-2">
      {products.map((p,i)=>{
        const id=p._rowId, selected=g.ids.includes(id), other=groupFor(draft,p);
        const reason=exclusion(p) || (other && !selected ? "In "+other.name :
          knownFamily && family(p) && family(p)!==knownFamily ? "Altra famiglia" : "");
        return <label key={id} className={"flex items-center gap-2 rounded-md p-2 "+(selected?"bg-emerald-50":reason?"text-slate-500":"bg-slate-50")}>
          <input type="checkbox" className="h-4 w-4 shrink-0" checked={selected} disabled={!selected && !!reason} onChange={e=>toggle(id,e.target.checked)}/>
          <span className="min-w-0 break-words">{i+1}. {label(p,i)} · {p.quantita} pz
          <small className="block">{[p.gruppo_merceologico,reason].filter(Boolean).join(" · ")}</small></span>
        </label>;
      })}
    </div>
    <label className="block font-medium">Metodo di riequilibrio
      <select aria-label="Metodo di riequilibrio" className={input+" mt-1 w-full"} value={g.mode} onChange={e=>change({mode:e.target.value as BalanceGroup["mode"]})}>
        <option value="setup">Ripartizione attrezzaggi</option>
        <option value="order">Ordine di prezzo</option>
        <option value="manual">Manuale</option>
      </select>
    </label>
    {g.mode==="setup" && <p>La quota di prezzo dovuta agli attrezzaggi, comprensiva di spese e margini, viene divisa in parti uguali su tutti i pezzi selezionati.</p>}
    {g.mode==="manual" && <p>Inserisci i prezzi da fissare. Le righe lasciate libere assorbono il residuo in proporzione al loro valore analitico. {base && <b>Residuo da distribuire {money(subtotal(base)!+extra-fixedAmount)}</b>}</p>}
    {order && <>
      <p>Trascina le righe o usa le frecce dal prezzo più basso al più alto. L’ordine nel preventivo rimane invariato.</p>
      <div className="flex flex-wrap gap-2">
        <select className={input} aria-label="Tipo di incremento" value={g.increment} onChange={e=>change({increment:e.target.value as BalanceGroup["increment"]})}>
          <option value="euro">Incremento fisso in €</option><option value="percent">% sul prezzo precedente</option><option value="custom">Incrementi diversi in €</option>
        </select>
        {g.increment!=="custom" && <QuoteNumericInput aria-label="Incremento" className={input+" w-24"} kind="euro" value={g.step} onChange={n=>change({step:n??0})}/>}
      </div>
    </>}
    <div className="divide-y rounded-lg border">
      {members.map((i,position)=>{
        const p=products[i], id=p._rowId, original=base?.prodotti[i], next=quote?.prodotti[i];
        const price=next?.netto_prima_ral??next?.prezzo_netto_unitario_finale;
        const final=next?.prezzo_netto_unitario_finale;
        const loss=next && final<next.full_cost-1e-8;
        return <div key={id} className="flex flex-wrap items-center gap-2 p-2" draggable={order}
          onDragStart={e=>e.dataTransfer.setData("text/plain",id)} onDragOver={e=>{if(order)e.preventDefault();}}
          onDrop={e=>{if(order){e.preventDefault();move(g.ids.indexOf(e.dataTransfer.getData("text/plain")),position);}}}>
          {order && <div className="flex items-center"><GripVertical size={16} className="cursor-grab"/>
            {([-1,1] as const).map(dir=><button type="button" key={dir} aria-label={(dir<0?"Sposta su ":"Sposta giù ")+label(p,i)}
              className="rounded border p-2 disabled:opacity-30" disabled={!g.ids[position+dir]} onClick={()=>move(position,position+dir)}>
              {dir<0?<ArrowUp size={16}/>:<ArrowDown size={16}/>}</button>)}</div>}
          <span className="min-w-28 flex-1 break-words font-medium">{label(p,i)} · {p.quantita} pz</span>
          {order && g.increment==="custom" && position>0 && <QuoteNumericInput aria-label={"Incremento in euro "+label(p,i)} kind="euro"
            className={input+" w-24"} value={g.steps[position-1]??g.step} onChange={n=>{
              const steps=[...g.steps];steps[position-1]=n??0;change({steps});
            }}/>}
          {g.mode==="manual" && <QuoteNumericInput aria-label={"Prezzo fissato "+label(p,i)} kind="euro" optional syncEmpty placeholder="Libero"
            className={input+" w-24"} value={g.prices[id]??null} onChange={n=>{
              const prices={...g.prices};if(n==null)delete prices[id];else prices[id]=n;change({prices});
            }}/>}
          <div className="grid w-full grid-cols-3 gap-1 text-right text-xs sm:w-80 [&_b]:block [&_b]:text-sm">
            <span>Analitico/pz<b>{money(original?.prezzo_netto_unitario)}</b></span>
            <span>Proposto/pz<b className="break-all text-emerald-800">{quote && price!=null?commercialUnit(draft,p,price,"it-IT")+" €":"—"}</b></span>
            <span className={loss?"font-semibold text-red-700":""}>{loss?"Sotto costo":"Margine"}<b>{percent(final?(final-next.full_cost)/final*100:undefined)}</b></span>
          </div>
        </div>;
      })}
    </div>
    <p className="text-right font-semibold">Subtotale del gruppo {money(subtotal(base))} → {money(subtotal(quote))}</p>
  </section>;
}
