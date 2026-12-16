import {describe,expect,it} from "vitest";
import {blankProduct,blankQuote,calculateQuote,duplicateProductForNewLot,type Product} from "./quote-calculation";
import {type BalanceGroup,commercialUnit} from "./quote-balance";
import {formatQuoteForCopy} from "./quote-copy";
import {salesDocument} from "./commercial-handoff";
import {BALANCE_NOTE,CUSTOM_PRODUCTS_NOTE} from "./quote-print-language";
import {buildOneTimeQuotePrintHtml} from "./quote-pdf";
import {quoteEmailBody} from "./quote-email";

function example() {
  const prodotti=[2,3,10,30,45,20].map((quantita,i):Product=>({...blankProduct(),_rowId:String(i),quantita,
    descrizione:i<4?"Bandella "+(10+i*5)+" cm":i===4?"Cardine":"Fermapersiana",
    gruppo_merceologico:i<4?"Bandelle":i===4?"Cardini":"Fermapersiana",
    materiale_cad:[5,6,7,8,4.5,6][i],costo_lavoro:45,attrezzaggi_h:i<4?1:0,ricarico_spese:0,margine:0}));
  return {...blankQuote(),prodotti,note_cliente:CUSTOM_PRODUCTS_NOTE.it+"\nFinitura speciale"};
}
const group=(patch:Partial<BalanceGroup>={}):BalanceGroup=>({
  id:"a",ids:["0","1","2","3"],name:"Bandelle",mode:"setup",increment:"euro",step:1,steps:[],prices:{},...patch
});
const proposal=(patch:Partial<BalanceGroup>={})=>calculateQuote({...example(),riequilibrio_gruppi:[group(patch)]});
const unit=(p:Product)=>p.prezzo_netto_unitario_finale;
describe("Riequilibrio commerciale facoltativo",()=>{
  it("keeps analytical prices until explicitly applied and restores them on removal",()=>{
    const raw=example(),original=calculateQuote(raw);
    expect(original.prodotti.map(unit)).toEqual([27.5,21,11.5,9.5,4.5,6]);
    expect(original.quadratura_applicata).toBe(false);
    expect(formatQuoteForCopy(original)).not.toContain(BALANCE_NOTE.it);
    const balanced=proposal();
    expect(balanced.prodotti.map(unit)).toEqual([9,10,11,12,4.5,6]);
    expect(balanced.totale_finale).toBe(840.5);
    expect(balanced.prodotti.slice(4)).toEqual(original.prodotti.slice(4));
    expect(balanced.full_cost_totale).toBe(original.full_cost_totale);
    expect(balanced.margine_netto_complessivo_perc).toBe(original.margine_netto_complessivo_perc);
    expect(balanced.prodotti[0].full_cost).toBe(27.5);
    expect(balanced.quadratura_applicata).toBe(true);
    expect(calculateQuote({...balanced,riequilibrio_gruppi:[]}).prodotti).toEqual(original.prodotti);
    expect(raw.prodotti[0].totale_finale).toBeUndefined();
  });
  it("pools the selling value with the original expenses and margin of each row",()=>{
    const raw=example();
    Object.assign(raw.prodotti[0],{ricarico_spese:0.6,margine:0.2});
    const result=calculateQuote({...raw,riequilibrio_gruppi:[group()]});
    expect(result.prodotti[0].prezzo_netto_unitario_finale).toBeCloseTo(15);
    expect(result.prodotti[1].prezzo_netto_unitario_finale).toBeCloseTo(11);
    expect(result.totale_finale).toBeCloseTo(calculateQuote(raw).totale_finale);
  });
  it("keeps row IDs through JSON, reorder, edits and lot copies",()=>{
    const doc=JSON.parse(JSON.stringify(proposal()));
    doc.prodotti.reverse();
    doc.prodotti[5].quantita=4;
    doc.prodotti=duplicateProductForNewLot(doc.prodotti,5);
    doc.prodotti[6].quantita=2;
    const updated=calculateQuote(doc);
    expect(updated.prodotti[6].prezzo_netto_unitario_finale).toBe(27.5);
    expect(updated.prodotti[5].prezzo_netto_unitario_finale).toBeCloseTo(5+180/47);
    expect(updated.totale_finale).toBeCloseTo(updated.totale_pre_quadratura);
  });
  it("allows independent groups and directs a custom difference only to its recipient",()=>{
    const raw=example();
    raw.prodotti.push({...raw.prodotti[4],_rowId:"6",quantita:5,materiale_cad:3});
    const groups=[group(),group({id:"b",name:"Cardini",ids:["4","6"],mode:"order"})];
    const doc=calculateQuote({...raw,riequilibrio_gruppi:groups,riequilibrio_destinatario:"b",target_totale:900});
    expect(doc.totale_finale).toBeCloseTo(900);
    expect(doc.prodotti.slice(0,4).map(unit)).toEqual([9,10,11,12]);
    expect(doc.prodotti[5].totale_finale).toBe(120);
    expect(doc.prodotti[4].totale_finale+doc.prodotti[6].totale_finale).toBeCloseTo(262);
  });
  it.each(["euro","percent","custom"] as const)("respects the chosen order and weighted %s steps",increment=>{
    const d=proposal({mode:"order",increment,step:2,steps:[0.5,1.4,0.2],ids:["2","1","3","0"]});
    expect(d.totale_finale).toBeCloseTo(840.5);
    const prices=[2,1,3,0].map(i=>unit(d.prodotti[i]));
    for(let i=1;i<4;i++)expect(prices[i]).toBeCloseTo(increment==="percent"?prices[i-1]*1.02:prices[i-1]+(increment==="custom"?[0.5,1.4,0.2][i-1]:2));
    const display=Number(commercialUnit(d,d.prodotti[3],unit(d.prodotti[3]),"it-IT").replace(",","."));
    expect(Math.round(display*3000)).toBe(Math.round(d.prodotti[3].totale_finale*100));
  });
  it("allocates only the residual and rejects impossible or ambiguous prices",()=>{
    const d=proposal({mode:"manual",prices:{"0":9,"1":10}});
    expect(d.prodotti.slice(0,2).map(unit)).toEqual([9,10]);
    expect(d.totale_finale).toBeCloseTo(840.5);
    expect(()=>proposal({mode:"manual",prices:{"0":300}})).toThrow(/superano/);
    expect(()=>proposal({mode:"manual",prices:{"0":1,"1":2,"2":3,"3":4}})).toThrow(/libero/);
    expect(()=>proposal({mode:"order",step:100})).toThrow(/negativo/);
    expect(()=>proposal({ids:["0","4"]})).toThrow(/famiglia/);
    expect(()=>proposal({ids:["0","0"]})).toThrow(/solo gruppo/);
    expect(()=>proposal({ids:["0","missing"]})).toThrow(/Controlla/);
  });
  it("excludes locked prices, fixed rows and existing manual prices",()=>{
    for(const patch of [{quadrabile:false},{prezzo_manuale:3},{a_forfait:true,valore_forfait:15},{prodotto_di_serie:true,codice:"ABC",prezzo_serie:10}]){
      const raw=example();
      Object.assign(raw.prodotti[0],patch);
      expect(()=>calculateQuote({...raw,riequilibrio_gruppi:[group()]})).toThrow(/Controlla/);
      const updated=calculateQuote({...raw,riequilibrio_gruppi:[group({ids:["1","2","3"]})]});
      expect(updated.prodotti[0]).toEqual(calculateQuote(raw).prodotti[0]);
    }
  });
  it("composes customer notes exactly once in both languages and keeps internal costs private",()=>{
    const doc=proposal();
    for(const text of [formatQuoteForCopy(doc),salesDocument("quote",JSON.stringify(doc)).notes,buildOneTimeQuotePrintHtml(doc),quoteEmailBody(doc)]){
      expect(text.split(BALANCE_NOTE.it)).toHaveLength(2);
      expect(text).not.toContain("27,50");
    }
    expect(formatQuoteForCopy(doc)).toContain("Finitura speciale");
    expect(buildOneTimeQuotePrintHtml({...doc,pdf_in_inglese:true})).toContain(BALANCE_NOTE.en);
    expect(doc.note_cliente).toEqual(example().note_cliente);
  });
});

it("reports any remaining cent from rounding the individual printed lines",()=>{
  const doc=example();
  doc.prodotti=doc.prodotti.slice(0,3).map((p,i)=>({...p,quantita:1,materiale_cad:i===0?10:0,attrezzaggi_h:0}));
  const balanced=calculateQuote({...doc,riequilibrio_gruppi:[group({ids:["0","1","2"],mode:"order",step:1})]});
  expect(balanced.totale_finale).toBeCloseTo(10);
  expect(formatQuoteForCopy(balanced)).toContain("Arrotondamento +0,01 €");
});
