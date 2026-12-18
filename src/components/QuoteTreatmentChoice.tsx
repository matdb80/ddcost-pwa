import type {QuoteDocument} from "@/lib/quote-calculation";
import {singleLaborRow,treatmentMode,type TreatmentMode} from "@/lib/quote-labor-editor";

export default function QuoteTreatmentChoice({doc,disabled,onChange,mobile=false,inputClass}:{
  doc:QuoteDocument;disabled:boolean;onChange:(value:TreatmentMode)=>void;mobile?:boolean;inputClass:string;
}){
  const current=treatmentMode(doc);
  const included=current==="ore_lavoro";
  const toggle=doc.lavoro_modalita==="complessivo" || !!singleLaborRow(doc);
  const separate=doc.trattamenti_modalita_separata==="globale"?"globale":"per_prodotto";
  const choices:[TreatmentMode,string][]=[
    ["per_prodotto","Separati per prodotto (€/pz)"],
    ["globale","Un costo complessivo per l'offerta (€)"],
  ];
  if(!toggle)choices.push(["ore_lavoro","Già inclusi nelle ore di lavorazione"]);
  return <div className={mobile?"space-y-3":"space-y-2 text-xs"}>
    {toggle && <label className={mobile?"flex min-h-12 items-center gap-3 rounded-xl border p-3 text-sm":"flex min-h-8 items-center gap-2 font-medium"}>
      <input type="checkbox" className="h-4 w-4 shrink-0 accent-emerald-600" disabled={disabled}
        checked={included} onChange={e=>onChange(e.target.checked?"ore_lavoro":separate)}/>
      Trattamenti già inclusi nelle ore di lavorazione
    </label>}
    {(!toggle || !included) && (mobile ?
      choices.map(([mode,label])=><label key={mode} className={`flex min-h-14 items-center gap-3 rounded-xl border p-3 text-sm ${current===mode?"border-emerald-600 bg-emerald-50":"border-slate-200"}`}>
        <input type="radio" name="quote-treatment-mode" value={mode} checked={mode===current}
          disabled={disabled} onChange={()=>onChange(mode)} className="h-5 w-5 accent-emerald-600"/>
        <span>{label}</span>
      </label>) :
      <label className="flex flex-col gap-1" htmlFor="trattamenti-modalita">
        <span className="font-medium">Come attribuire i trattamenti?</span>
        <select id="trattamenti-modalita" value={current} disabled={disabled} className={inputClass}
          onChange={e=>onChange(e.target.value as TreatmentMode)}>
          {choices.map(([mode,label])=><option key={mode} value={mode}>{label}</option>)}
        </select>
      </label>)}
  </div>;
}
