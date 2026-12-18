import {beforeEach, afterEach, describe, expect, it, vi} from "vitest";
import {getTableName, type SQL} from "drizzle-orm";
import {MySqlDialect} from "drizzle-orm/mysql-core";
import type {TrpcContext} from "./context";
import {quoteWriteToken} from "./quote-write-guard";
import type {Quote} from "@db/schema";

const connection=vi.hoisted(()=>({db:undefined as any}));
vi.mock("./queries/connection",()=>({getDb:()=>connection.db}));
import {quoteAttachmentRouter} from "./quote-attachment-router";
import {decodeProductImage} from "./quote-product-images";
import {QUOTE_LOGO_JPEG_BASE64 as jpeg} from "../src/lib/ddf-logo-asset";
import {quoteRouter} from "./quote-router";
import {offerRouter} from "./offer-router";
import {productGroupRouter} from "./product-group-router";
import {withCostCompleteness} from "../src/lib/quote-cost-completeness";

// Transactional in-memory adapter: exercises the real routers and shared allocator.
// Row locking/rollback are simulated here, not a claim of a live TiDB test.
class Store {
  images:any[]=[];
  quotes:any[]=[];
  offers:any[]=[];
  groups:any[]=[{id:1,name:"Bandelle"}];
  failGroupUpdate=false;
  counter=0;
  missingCounter=false;
  failInsert="";
  locks=0;
  private tail=Promise.resolve();
  private dialect=new MySqlDialect();
  private table(table:any){return getTableName(table);}
  private filter(rows:any[],condition?:SQL){
    if(!condition)return rows;
    const {sql,params}=this.dialect.sqlToQuery(condition);
    const fields=[...sql.matchAll(/`(?:quotes|commercial_offers|product_groups|quote_attachments)`\.`(id|userId|rootId|mimeType|sha256)` = \?/g)].map(m=>m[1]);
    if(!fields.length)return rows;
    return rows.filter(row=>{
      const matches=fields.map((field,i)=>row[field]===params[i]);
      return /\sor\s/i.test(sql)?matches.some(Boolean):matches.every(Boolean);
    });
  }
  private adapter(inTransaction=false):any {
    const store=this;
    return {
      transaction:async(fn:(tx:any)=>Promise<unknown>)=>{
        let release!:()=>void;
        const prior=store.tail;store.tail=new Promise<void>(r=>release=r);await prior;
        const snapshot=structuredClone({images:store.images,quotes:store.quotes,offers:store.offers,counter:store.counter,groups:store.groups});
        try{return await fn(store.adapter(true));}
        catch(e){Object.assign(store,snapshot);throw e;}
        finally{release();}
      },
      execute:async(query:SQL)=>{
        const {sql,params}=store.dialect.sqlToQuery(query);
        if(sql.includes("FOR UPDATE")){expect(inTransaction).toBe(true);store.locks++;}
        if(sql.includes("FROM offer_number_sequence"))return [store.missingCounter?[]:[{lastNumber:store.counter}],[]];
        if(sql.includes("AS documents")){
          const values=[...store.offers.map(r=>r.name),...store.quotes.map(r=>{try{return JSON.parse(r.dataJson).numero_preventivo;}catch{return undefined;}})];
          const nums=values.map(v=>/^DDC([0-9]{1,5})(?:\/[0-9]{4})?$/.exec(v??"")).filter(Boolean).map(m=>Number(m![1]));
          return [[{lastNumber:Math.max(0,...nums)}],[]];
        }
        if(sql.startsWith("UPDATE offer_number_sequence")){expect(inTransaction).toBe(true);store.counter=Number(params[0]);return [{affectedRows:1},[]];}
        throw new Error("Unexpected SQL: "+sql);
      },
      select:()=>{
        let name="",condition:SQL|undefined,limit=Infinity;
        const q:any={from:(t:any)=>{name=store.table(t);return q;},where:(c:SQL)=>{condition=c;return q;},
          orderBy:()=>q,limit:(n:number)=>{limit=n;return q;},for:()=>{expect(inTransaction).toBe(true);return q;},
          then:(resolve:any,reject:any)=>{
            const rows=name==="product_groups"?store.groups:name==="quote_attachments"?store.images:name==="quotes"?store.quotes:store.offers;
            return Promise.resolve(structuredClone([...store.filter(rows,condition)].sort((a,b)=>(b.rev??1)-(a.rev??1)||b.id-a.id).slice(0,limit))).then(resolve,reject);
          }};return q;
      },
      insert:(t:any)=>({values:async(values:any)=>{
        const name=store.table(t);if(store.failInsert===name){store.failInsert="";throw new Error("Insert failed");}
        const rows=name==="quote_attachments"?store.images:name==="quotes"?store.quotes:store.offers;
        const id=Math.max(0,...rows.map(r=>r.id))+1;
        rows.push({id,createdAt:new Date(),updatedAt:new Date(),...values});return [{insertId:id}];
      }}),
      update:(t:any)=>({set:(values:any)=>({where:async(condition:SQL)=>{
        const table=store.table(t);
        if(table==="product_groups"&&store.failGroupUpdate)throw new Error("Group update failed");
        const rows=table==="quotes"?store.quotes:table==="product_groups"?store.groups:store.offers;
        const found=store.filter(rows,condition);found.forEach(row=>Object.assign(row,values,{updatedAt:new Date()}));return [{affectedRows:found.length}];
      }})}),
    };
  }
  connect(){return this.adapter();}
}
const context=(id=1,commercialOnly=false):TrpcContext=>({req:new Request("https://test.local"),resHeaders:new Headers(),user:{id,role:"admin",commercialOnly} as TrpcContext["user"]});
const doc=()=>({cliente:"Cliente",riferimento_preventivo:"Progetto alfa",stato_preventivo:"completo",prodotti:[{codice:"TMP-storico-17",descrizione:"Bandella",gruppo_merceologico:"Bandelle",materiale_prodotto:"ferro",materiale_cad:1,lavoro_h:1,costo_lavoro:24,trattamenti_cad:1,quantita:10,oggetto_modifica:["occhio"]}],note_cliente:"Prima"});
const payload=(document=doc())=>({client:"Cliente",reference:"Progetto alfa",numProducts:1,totalFinal:"100",targetTotal:null,dataJson:JSON.stringify(document)});
let store:Store;
beforeEach(()=>{vi.useFakeTimers();vi.setSystemTime(new Date("2026-11-05T12:00:00Z"));store=new Store();connection.db=store.connect();});
afterEach(()=>vi.useRealTimers());
const caller=()=>quoteRouter.createCaller(context());
const offer=()=>offerRouter.createCaller(context());
async function createQuote(){const p=payload();return caller().create({...p,targetTotal:undefined});}

it("allows an incomplete geometry draft but rejects invalid material geometry on completed writes",async()=>{
  const document=doc();Object.assign(document.prodotti[0],{costo_materiale_noto:false,geometria_materiale:"",lunghezza_mm:100,diametro_mm:10,diametro_interno_mm:6,costo_materiale_kg:4});
  const draft=await caller().saveDraft({dataJson:JSON.stringify(document)});
  await expect(caller().finalizeDraft({draftId:draft.id,...payload(document)})).rejects.toThrow("geometria");
  Object.assign(document.prodotti[0],{geometria_materiale:"tubo"});
  await caller().finalizeDraft({draftId:draft.id,...payload(document)});
  expect(JSON.parse((await caller().get({id:draft.id}))!.dataJson!).prodotti[0]).toMatchObject({geometria_materiale:"tubo",diametro_mm:10,diametro_interno_mm:6});
  Object.assign(document.prodotti[0],{diametro_interno_mm:12});
  const before=structuredClone(store.quotes);
  await expect(caller().create({...payload(document),targetTotal:undefined})).rejects.toThrow("diametro interno");
  await expect(caller().update({id:draft.id,expectedToken:quoteWriteToken(store.quotes[0]),...payload(document)})).rejects.toThrow("diametro interno");
  await expect(caller().saveRevision({sourceId:draft.id,...payload(document)})).rejects.toThrow("diametro interno");
  expect(store.quotes).toEqual(before);
});

describe("quote product description limit",()=>{
  it("persists exactly 60 characters including spaces unchanged through draft and completion",async()=>{
    const document=doc();document.prodotti[0].descrizione="A ".repeat(30);
    const draft=await caller().saveDraft({dataJson:JSON.stringify(document)});
    await caller().finalizeDraft({draftId:draft.id,...payload(document)});
    const loaded=await caller().get({id:draft.id});
    expect(JSON.parse(loaded!.dataJson!).prodotti[0].descrizione).toBe("A ".repeat(30));
  });
  it("rejects 61 characters on all writes without modifying or truncating saved history",async()=>{
    const source=await createQuote();
    const draft=await caller().saveDraft({dataJson:JSON.stringify(doc())});
    const invalid=doc();invalid.prodotti[0].descrizione="A ".repeat(30)+" ";
    const before=structuredClone(store.quotes);
    for(const write of [
      ()=>caller().create({...payload(invalid),targetTotal:undefined}),
      ()=>caller().saveDraft({dataJson:JSON.stringify(invalid)}),
      ()=>caller().saveDraft({sourceId:draft.id,dataJson:JSON.stringify(invalid)}),
      ()=>caller().finalizeDraft({draftId:draft.id,...payload(invalid)}),
      ()=>caller().update({id:source.id,expectedToken:quoteWriteToken(store.quotes[0]),...payload(invalid)}),
      ()=>caller().saveRevision({sourceId:source.id,...payload(invalid)}),
    ])await expect(write()).rejects.toMatchObject({code:"BAD_REQUEST",message:expect.stringContaining("60 caratteri, spazi inclusi")});
    expect(store.quotes).toEqual(before);
    for(const id of store.quotes.map(r=>r.id)){
      const row=store.quotes.find(r=>r.id===id)!;
      row.dataJson=JSON.stringify({...invalid,stato_preventivo:row.id===draft.id?"bozza":"completo"});
      expect(JSON.parse((await caller().get({id:row.id}))!.dataJson!).prodotti[0].descrizione).toBe(invalid.prodotti[0].descrizione);
      await expect(caller().createRevision({rootId:row.id})).rejects.toMatchObject({code:"BAD_REQUEST"});
    }
    expect(store.quotes).toHaveLength(2);
    expect(store.counter).toBe(2);
  });
});

describe("mandatory modification selection",()=>{
  it("rejects missing, empty and malformed selections before reserving a number",async()=>{
    for(const oggetto_modifica of [undefined,null,[],"occhio",["","  "],[1,null]]){
      const invalid={...doc(),prodotti:[{...doc().prodotti[0],oggetto_modifica}]} as any;
      await expect(caller().create({...payload(invalid),targetTotal:undefined})).rejects.toMatchObject({code:"BAD_REQUEST"});
    }
    expect(store.counter).toBe(0);
    expect(store.quotes).toHaveLength(0);
  });
  it("keeps an incomplete draft but requires a selection on every row before completion",async()=>{
    const incomplete={...doc(),prodotti:[doc().prodotti[0],{...doc().prodotti[0],oggetto_modifica:[]}]};
    const draft=await caller().saveDraft({dataJson:JSON.stringify(incomplete)});
    const before=structuredClone(store.quotes);
    await expect(caller().finalizeDraft({draftId:draft.id,...payload(incomplete),numProducts:2})).rejects.toThrow("Prodotto 2");
    expect(store.quotes).toEqual(before);
    incomplete.prodotti[1].oggetto_modifica=["Foratura aggiuntiva"];
    await caller().finalizeDraft({draftId:draft.id,...payload(incomplete),numProducts:2});
    expect(JSON.parse(store.quotes[0].dataJson)).toMatchObject({stato_preventivo:"completo",prodotti:[{oggetto_modifica:["occhio"]},{oggetto_modifica:["Foratura aggiuntiva"]}]});
    expect(store.counter).toBe(1);
  });
  it("rejects removing the last selection on overwrite and revision, while history remains readable",async()=>{
    const created=await createQuote();
    const incomplete={...doc(),prodotti:[{...doc().prodotti[0],oggetto_modifica:[]}]};
    const before=structuredClone(store.quotes);
    await expect(caller().update({id:created.id,expectedToken:quoteWriteToken(store.quotes[0]),...payload(incomplete)})).rejects.toThrow("almeno una voce");
    await expect(caller().saveRevision({sourceId:created.id,...payload(incomplete)})).rejects.toThrow("almeno una voce");
    expect(store.quotes).toEqual(before);
    store.quotes[0].dataJson=JSON.stringify(incomplete);
    const historical=store.quotes[0].dataJson;
    expect((await caller().get({id:created.id}))?.dataJson).toBe(historical);
    expect(store.quotes[0].dataJson).toBe(historical);
    await expect(caller().createRevision({rootId:created.id})).rejects.toThrow("almeno una voce");
    expect(store.quotes).toHaveLength(1);
  });
});

describe("shared commercial numbering",()=>{
  it("alternates standard offers and one-time quotes on one progressive",async()=>{
    expect((await offer().create({dataJson:'{"righe":[]}'})).name).toBe("DDC00001/2026");
    const q=await createQuote();expect(q.number).toBe("DDC00002/2026");
    expect(JSON.parse(store.quotes[0].dataJson)).toMatchObject({numero_preventivo:q.number,riferimento_preventivo:"Progetto alfa"});
    expect((await offer().create({name:"stale-preview",dataJson:'{"righe":[]}'})).name).toBe("DDC00003/2026");
    expect(store.counter).toBe(3);expect(store.locks).toBe(3);
  });
  it("honours existing references and deleted-document counter without renumbering",async()=>{
    store.offers=[{id:9,name:"DDC0042",dataJson:"{}"}];
    store.quotes=[{id:2,dataJson:'{"numero_preventivo":"DDC00050/2026"}'}];
    const old=structuredClone({offers:store.offers,quotes:store.quotes});
    expect((await offer().nextNumber()).number).toBe("DDC00051/2026");expect(store.counter).toBe(0);
    expect((await createQuote()).number).toBe("DDC00051/2026");
    expect(store.offers).toEqual(old.offers);expect(store.quotes[0]).toEqual(old.quotes[0]);
    store.counter=60;expect((await createQuote()).number).toBe("DDC00061/2026");
  });
  it("assigns distinct numbers to simultaneous creates of both kinds",async()=>{
    const results=await Promise.all([createQuote(),offer().create({}),createQuote(),offer().create({})]);
    expect(results.map(r=>"name" in r?r.name:r.number).sort()).toEqual([1,2,3,4].map(n=>`DDC0000${n}/2026`));
  });
  it("rolls counter back when document insertion fails",async()=>{
    store.failInsert="quotes";await expect(createQuote()).rejects.toThrow("Insert failed");
    expect(store.counter).toBe(0);expect(store.quotes).toHaveLength(0);
    expect((await offer().create({})).name).toBe("DDC00001/2026");
  });
  it("changes the year in Italian time while continuing the shared progressive",async()=>{
    vi.setSystemTime(new Date("2026-12-31T22:59:59Z"));expect((await createQuote()).number).toBe("DDC00001/2026");
    vi.setSystemTime(new Date("2026-12-31T23:00:00Z"));expect((await offer().create({})).name).toBe("DDC00002/2027");
  });
  it("fails without a configured sequence rather than duplicating a number",async()=>{
    store.missingCounter=true;await expect(createQuote()).rejects.toThrow("non configurata");expect(store.quotes).toHaveLength(0);
  });
  it("does not reserve a number for an invalid quote",async()=>{
    await expect(caller().create({dataJson:"{}"})).rejects.toThrow("prodott");expect(store.counter).toBe(0);
  });
  it("reserves once for a draft, then preserves it on draft updates and completion",async()=>{
    const d=await caller().saveDraft({dataJson:JSON.stringify(doc())});
    const modified={...doc(),numero_preventivo:"FORGED"};
    await caller().saveDraft({sourceId:d.id,dataJson:JSON.stringify(modified)});
    await caller().finalizeDraft({draftId:d.id,...payload(modified)});
    expect(store.counter).toBe(1);expect(store.quotes).toHaveLength(1);
    expect(JSON.parse(store.quotes[0].dataJson)).toMatchObject({numero_preventivo:"DDC00001/2026",stato_preventivo:"completo"});
  });
});

describe("overwrite selected quote revision",()=>{
  it("updates in place and preserves revision, number, outcome and TMP codes",async()=>{
    const created=await createQuote();
    const source=store.quotes[0];source.rev=3;source.dataJson=JSON.stringify({...JSON.parse(source.dataJson),rev:3,esito_commerciale:"vinto"});
    store.quotes.push({...structuredClone(source),id:30,rev:2});
    const other=structuredClone(store.quotes[1]);
    const loaded=await caller().get({id:created.id});
    const result=await caller().update({id:created.id,expectedToken:loaded!.editToken,...payload({...doc(),note_cliente:"Dopo",numero_preventivo:"FORGED",rev:99} as any)});
    expect(result).toMatchObject({id:created.id,rev:3,rootId:created.id});
    expect(JSON.parse(result.dataJson)).toMatchObject({numero_preventivo:created.number,rev:3,esito_commerciale:"vinto",note_cliente:"Dopo",prodotti:[{codice:"TMP-storico-17"}]});
    expect(store.quotes).toHaveLength(2);expect(store.quotes[1]).toEqual(other);expect(store.counter).toBe(1);
  });
  it("keeps historical records unnumbered when edited and when revised",async()=>{
    store.quotes=[{id:4630016,userId:1,rootId:4630016,rev:1,client:"Cliente",reference:"Progetto alfa",dataJson:JSON.stringify(doc())}];
    const source=store.quotes[0];
    await caller().update({id:source.id,expectedToken:quoteWriteToken(source as Quote),...payload({...doc(),numero_preventivo:"FORGED"} as any)});
    expect(JSON.parse(source.dataJson)).not.toHaveProperty("numero_preventivo");
    await caller().saveRevision({sourceId:source.id,...payload({...doc(),note_cliente:"Versione 2",numero_preventivo:"FORGED"} as any)});
    expect(store.quotes[1].rev).toBe(2);expect(JSON.parse(store.quotes[1].dataJson)).not.toHaveProperty("numero_preventivo");expect(store.counter).toBe(0);
  });
  it("a new revision and draft retain the existing number without consuming another",async()=>{
    const q=await createQuote();
    await caller().saveRevision({sourceId:q.id,...payload({...doc(),note_cliente:"Versione 2"})});
    await caller().saveDraft({sourceId:q.id,dataJson:JSON.stringify(doc())});
    expect(store.quotes.map(r=>JSON.parse(r.dataJson).numero_preventivo)).toEqual([q.number,q.number,q.number]);expect(store.counter).toBe(1);
  });
  it("rejects stale writes and repeated submits without losing the successful edit",async()=>{
    const q=await createQuote();const loaded=await caller().get({id:q.id});
    const args={id:q.id,expectedToken:loaded!.editToken,...payload({...doc(),note_cliente:"Confermato"})};
    const results=await Promise.allSettled([caller().update(args),caller().update(args)]);
    expect(results.filter(r=>r.status==="fulfilled")).toHaveLength(1);
    expect((results.find(r=>r.status==="rejected") as PromiseRejectedResult).reason.code).toBe("CONFLICT");
    expect(JSON.parse(store.quotes[0].dataJson).note_cliente).toBe("Confermato");expect(store.counter).toBe(1);
  });
  it("prevents overwriting another user's record",async()=>{
    const q=await createQuote();const row=structuredClone(store.quotes[0]);
    await expect(quoteRouter.createCaller(context(2)).update({id:q.id,expectedToken:quoteWriteToken(row),...payload()})).rejects.toMatchObject({code:"NOT_FOUND"});
    expect(store.quotes[0]).toEqual(row);
  });
  it("validates mandatory product classification before overwrite",async()=>{
    const q=await createQuote();const row=structuredClone(store.quotes[0]);
    await expect(caller().update({id:q.id,expectedToken:quoteWriteToken(row),...payload({...doc(),prodotti:[{...doc().prodotti[0],materiale_prodotto:""}]})})).rejects.toThrow("ferro, ottone, inox o alluminio");
    expect(store.quotes[0]).toEqual(row);
  });
  it("rejects a draft on the completed-revision overwrite endpoint",async()=>{
    const d=await caller().saveDraft({dataJson:JSON.stringify(doc())});const loaded=await caller().get({id:d.id});
    await expect(caller().update({id:d.id,expectedToken:loaded!.editToken,...payload()})).rejects.toThrow("Completa preventivo");
  });
  it("keeps commercial-only access read-only",async()=>{
    await expect(quoteRouter.createCaller(context(1,true)).create({...payload(),targetTotal:undefined})).rejects.toMatchObject({code:"FORBIDDEN"});
    expect(store.counter).toBe(0);
  });
});

describe("forfait completed writes",()=>{
  const forfaitDoc=()=>({...doc(),prodotti:[{a_forfait:true,descrizione:"Lavorazione da definire",valore_forfait:125.5,
    codice:"CODICE-INATTIVO",codice_temporaneo:{code:"CODICE-INATTIVO",color:"3000"},costo_materiale_noto:false,geometria_materiale:""}]});
  it("saves, completes, reopens and revises a forfait without standard classification, quantity or generated-code requirements",async()=>{
    const document=forfaitDoc();
    const draft=await caller().saveDraft({dataJson:JSON.stringify(document)});
    const p={client:"Cliente",numProducts:1,totalFinal:"125.5",targetTotal:null,dataJson:JSON.stringify(document)};
    await caller().finalizeDraft({draftId:draft.id,...p});
    const reopened=JSON.parse((await caller().get({id:draft.id}))!.dataJson!);
    expect(reopened.prodotti).toEqual(document.prodotti);
    document.prodotti[0].valore_forfait=250;
    const revision=await caller().saveRevision({sourceId:draft.id,...p,totalFinal:"250",dataJson:JSON.stringify(document)});
    expect(JSON.parse((await caller().get({id:revision.id}))!.dataJson!).prodotti[0].valore_forfait).toBe(250);
  });
  it("allows an incomplete draft but rejects missing descriptions or amounts on every completed write",async()=>{
    const document=forfaitDoc();
    const p={client:"Cliente",numProducts:1,totalFinal:"125.5",targetTotal:null,dataJson:JSON.stringify(document)};
    const source=await caller().create({...p,targetTotal:undefined});
    for(const invalid of [{...document.prodotti[0],descrizione:" "},{...document.prodotti[0],valore_forfait:null},{...document.prodotti[0],valore_forfait:-1}]){
      const dataJson=JSON.stringify({...document,prodotti:[invalid]});
      const draft=await caller().saveDraft({dataJson});
      const before=structuredClone(store.quotes);
      for(const write of [
        ()=>caller().create({...p,targetTotal:undefined,dataJson}),
        ()=>caller().finalizeDraft({draftId:draft.id,...p,dataJson}),
        ()=>caller().update({id:source.id,expectedToken:quoteWriteToken(store.quotes[0]),...p,dataJson}),
        ()=>caller().saveRevision({sourceId:source.id,...p,dataJson}),
      ])await expect(write()).rejects.toMatchObject({code:"BAD_REQUEST",message:expect.stringContaining("forfait")});
      expect(store.quotes).toEqual(before);
    }
  });
  it("keeps standard validation active on the other rows of a mixed quote",async()=>{
    const document={...doc(),prodotti:[...forfaitDoc().prodotti,{...doc().prodotti[0],oggetto_modifica:[]}]};
    await expect(caller().create({client:"Cliente",numProducts:2,dataJson:JSON.stringify(document)})).rejects.toThrow("Prodotto 2: Seleziona almeno una voce");
    expect(store.quotes).toHaveLength(0);
  });
});

describe("series product completed writes",()=>{
 const seriesDoc=()=>({...doc(),prodotti:[{prodotto_di_serie:true,codice:"STD-123",descrizione:"Serie",quantita:10,prezzo_serie:12.5,
  gruppo_merceologico:"",materiale_prodotto:"",oggetto_modifica:[],costo_materiale_noto:false,geometria_materiale:"",codice_temporaneo:{code:"inactive",color:"3000"}}]});
 it("saves, finalizes, reopens and revises without classification or cost fields",async()=>{
  const d=seriesDoc(),draft=await caller().saveDraft({dataJson:JSON.stringify(d)});
  const p={client:"Cliente",numProducts:1,totalFinal:"125",targetTotal:null,dataJson:JSON.stringify(d)};
  await caller().finalizeDraft({draftId:draft.id,...p});
  expect(JSON.parse((await caller().get({id:draft.id}))!.dataJson!).prodotti).toEqual(d.prodotti);
  d.prodotti[0].prezzo_serie=25;
  const r=await caller().saveRevision({sourceId:draft.id,...p,totalFinal:"250",dataJson:JSON.stringify(d)});
  expect(JSON.parse((await caller().get({id:r.id}))!.dataJson!).prodotti[0].prezzo_serie).toBe(25);
 });
 it("rejects each missing required field and conflicting modes on all completed write paths",async()=>{
  const d=seriesDoc();const p={client:"Cliente",numProducts:1,totalFinal:"125",targetTotal:null,dataJson:JSON.stringify(d)};
  const source=await caller().create({...p,targetTotal:undefined});
  for(const invalid of [{codice:" "},{descrizione:" "},{quantita:0},{prezzo_serie:null},{prezzo_serie:-1},{a_forfait:true}]){
   const dataJson=JSON.stringify({...d,prodotti:[{...d.prodotti[0],...invalid}]});
   const draft=await caller().saveDraft({dataJson});const before=structuredClone(store.quotes);
   for(const write of [
    ()=>caller().create({...p,targetTotal:undefined,dataJson}),
    ()=>caller().finalizeDraft({draftId:draft.id,...p,dataJson}),
    ()=>caller().update({id:source.id,expectedToken:quoteWriteToken(store.quotes[0]),...p,dataJson}),
    ()=>caller().saveRevision({sourceId:source.id,...p,dataJson})
   ])await expect(write()).rejects.toMatchObject({code:"BAD_REQUEST"});
   expect(store.quotes).toEqual(before);
  }
 });
 it("retains costed product requirements in mixed documents",async()=>{
  const d={...doc(),prodotti:[...seriesDoc().prodotti,{...doc().prodotti[0],oggetto_modifica:[]}]};
  await expect(caller().create({client:"Cliente",numProducts:2,dataJson:JSON.stringify(d)})).rejects.toThrow("Prodotto 2: Seleziona almeno una voce");
 });
});

describe('cost acknowledgement on real router handlers',()=>{
 it('allows incomplete drafts but requires acknowledgement on every completed write',async()=>{
  const original=await createQuote();const document=doc();document.prodotti[0].trattamenti_cad=0;
  const draft=await caller().saveDraft({dataJson:JSON.stringify(document)});
  const before=structuredClone(store.quotes);
  for(const write of [
    ()=>caller().create({...payload(document),targetTotal:undefined}),
    ()=>caller().finalizeDraft({draftId:draft.id,...payload(document)}),
    ()=>caller().update({id:original.id,expectedToken:quoteWriteToken(store.quotes[0]),...payload(document)}),
    ()=>caller().saveRevision({sourceId:original.id,...payload(document)}),
  ])await expect(write()).rejects.toMatchObject({code:'BAD_REQUEST',message:expect.stringContaining('Conferma esplicitamente')});
  expect(store.quotes).toEqual(before);
  const confirmed=withCostCompleteness(document,true) as ReturnType<typeof doc>;
  await caller().finalizeDraft({draftId:draft.id,...payload(confirmed)});
  expect(JSON.parse((await caller().get({id:draft.id}))!.dataJson!)).toMatchObject({costi_incompleti:['Prodotto 1: trattamenti'],stato_preventivo:'completo'});
  const changed=structuredClone(confirmed);changed.prodotti[0].materiale_cad=0;
  await expect(caller().saveRevision({sourceId:draft.id,...payload(changed)})).rejects.toThrow('Conferma esplicitamente');
 });
});
describe('global product group rename',()=>{
 const groups=()=>productGroupRouter.createCaller(context());
 it('updates all users and revisions atomically, preserves economic data and refreshes the matching editor token',async()=>{
  const first=await createQuote();await caller().saveRevision({sourceId:first.id,...payload()});
  await quoteRouter.createCaller(context(2)).saveDraft({dataJson:JSON.stringify(doc())});
  const before=structuredClone(store.quotes),token=quoteWriteToken(store.quotes[0]);
  const result=await groups().rename({id:1,expectedName:'Bandelle',name:'Bandelle speciali',confirmGlobal:true,quoteId:first.id,quoteToken:token});
  expect(result.updatedQuotes).toBe(3);expect(result.editToken).toBe(quoteWriteToken(store.quotes[0]));expect(result.editToken).not.toBe(token);
  for(let i=0;i<before.length;i++){
   const a=JSON.parse(before[i].dataJson),b=JSON.parse(store.quotes[i].dataJson);
   expect(b.prodotti[0]).toMatchObject({gruppo_merceologico:'Bandelle speciali',gruppo_merceologico_id:1});
   delete b.prodotti[0].gruppo_merceologico_id;b.prodotti[0].gruppo_merceologico='Bandelle';delete a.prodotti[0].gruppo_merceologico_id;expect(b).toEqual(a);
   expect(store.quotes[i].totalFinal).toBe(before[i].totalFinal);
  }
  await expect(caller().update({id:first.id,expectedToken:token,...payload({...doc(),prodotti:[{...doc().prodotti[0],gruppo_merceologico:'Bandelle speciali'}]})})).rejects.toMatchObject({code:'CONFLICT'});
 });
 it('rolls back every document if the final catalog update fails',async()=>{
  await createQuote();const before=structuredClone(store.quotes);store.failGroupUpdate=true;
  await expect(groups().rename({id:1,expectedName:'Bandelle',name:'Bandelle speciali',confirmGlobal:true})).rejects.toThrow('Group update failed');
  expect(store.quotes).toEqual(before);expect(store.groups[0].name).toBe('Bandelle');
 });
 it('rejects collisions, stale names and missing explicit global confirmation',async()=>{
  store.groups.push({id:2,name:'Cardini'});await createQuote();const before=structuredClone(store.quotes);
  await expect(groups().rename({id:1,expectedName:'Bandelle',name:'cardini',confirmGlobal:true})).rejects.toMatchObject({code:'CONFLICT'});
  await expect(groups().rename({id:1,expectedName:'Vecchio nome',name:'Nuovo',confirmGlobal:true})).rejects.toMatchObject({code:'CONFLICT'});
  await expect(groups().rename({id:1,expectedName:'Bandelle',name:'Nuovo',confirmGlobal:false as any})).rejects.toMatchObject({code:'BAD_REQUEST'});
  expect(store.quotes).toEqual(before);
 });
 it('does not refresh a stale quote token and canonicalizes an open draft by stable group id',async()=>{
  const quote=await createQuote();const stale=quoteWriteToken(store.quotes[0]);store.quotes[0].client='Concurrent edit';
  const result=await groups().rename({id:1,expectedName:'Bandelle',name:'Nuovo gruppo',confirmGlobal:true,quoteId:quote.id,quoteToken:stale});
  expect(result.editToken).toBeUndefined();
  const d={...doc(),prodotti:[{...doc().prodotti[0],gruppo_merceologico_id:1}]};
  const saved=await caller().saveDraft({dataJson:JSON.stringify(d)});
  expect(JSON.parse((await caller().get({id:saved.id}))!.dataJson!).prodotti[0].gruppo_merceologico).toBe('Nuovo gruppo');
 });
 it('aborts instead of partially renaming when a document is unreadable',async()=>{
  await createQuote();store.quotes.push({...store.quotes[0],id:99,dataJson:'{"prodotti":'});const before=structuredClone(store.quotes);
  await expect(groups().rename({id:1,expectedName:'Bandelle',name:'Nuovo',confirmGlobal:true})).rejects.toThrow('illeggibili');
  expect(store.quotes).toEqual(before);expect(store.groups[0].name).toBe('Bandelle');
 });
});

it('rejects obsolete series RAL amounts on completed writes and saves/reopens the corrected quote once',async()=>{
  const {refreshQuoteSeriesRal}=await import('../src/lib/quote-series-ral-refresh');
  const stale={...doc(),verniciatura_ral:{color:'6021',textured:false},totale_finale:20,prodotti:[{prodotto_di_serie:true,codice:'FSP001012NIN',descrizione:'Serie',quantita:2,prezzo_serie:10,prezzo_netto_unitario_finale:10,totale_finale:20}]};
  const dataJson=JSON.stringify(stale),p={client:'Cliente',numProducts:1,totalFinal:'20',targetTotal:null,dataJson};
  const draft=await caller().saveDraft({dataJson}),source=await createQuote(),before=structuredClone(store.quotes);
  for(const write of [
    ()=>caller().create({...p,targetTotal:undefined}),
    ()=>caller().finalizeDraft({draftId:draft.id,...p}),
    ()=>caller().update({id:source.id,expectedToken:quoteWriteToken(store.quotes[1]),...p}),
    ()=>caller().saveRevision({sourceId:source.id,...p}),
  ])await expect(write()).rejects.toMatchObject({code:'BAD_REQUEST',message:expect.stringContaining('supplementi RAL dei prodotti di serie')});
  expect(store.quotes).toEqual(before);
  const fixed=refreshQuoteSeriesRal(stale);
  await caller().finalizeDraft({draftId:draft.id,...p,totalFinal:String(fixed.totale_finale),dataJson:JSON.stringify(fixed)});
  const loaded=await caller().get({id:draft.id}),saved=JSON.parse(loaded!.dataJson!);
  expect(Number(loaded!.totalFinal)).toBe(90);expect(saved.totale_finale).toBe(90);
  expect(saved.prodotti[0]).toMatchObject({codice:'FSP001012NIN',prezzo_serie:10,netto_prima_ral:10,ral_percentuale:100,totale_finale:40});
  expect(refreshQuoteSeriesRal(saved)).toEqual(saved);
});

describe("consegna stimata in settimane (v20, validazione rafforzata v21)",()=>{
  it("persists a positive integer on create and returns it on read",async()=>{
    const created=await caller().create({...payload({...doc(),consegna_settimane:4} as any),targetTotal:undefined});
    const saved=JSON.parse((await caller().get({id:created.id}))!.dataJson!);
    expect(saved.consegna_settimane).toBe(4);
  });
  it("keeps historical documents without the key and stores null when cleared",async()=>{
    const created=await createQuote(); // doc() storico: nessuna chiave
    const historic=JSON.parse((await caller().get({id:created.id}))!.dataJson!);
    expect("consegna_settimane" in historic).toBe(false);
    const row=store.quotes.find(q=>q.id===created.id)!;
    const cleared={...doc(),consegna_settimane:null};
    await caller().update({id:created.id,expectedToken:quoteWriteToken(row as Quote),...payload(cleared)});
    const saved=JSON.parse((await caller().get({id:created.id}))!.dataJson!);
    expect(saved.consegna_settimane).toBeNull();
  });
  it("normalizes a numeric string to a number",async()=>{
    const created=await caller().create({...payload({...doc(),consegna_settimane:"4"} as any),targetTotal:undefined});
    const saved=JSON.parse((await caller().get({id:created.id}))!.dataJson!);
    expect(saved.consegna_settimane).toBe(4);
  });
  it("rejects zero, negative, fractional and non-numeric values on every completed write",async()=>{
    const source=await createQuote();
    const row=store.quotes.find(q=>q.id===source.id)!;
    // v21: oltre a zero/negativi/decimali/testo si rifiutano anche i valori
    // che Number() convertirebbe silenziosamente: true→1, [4]→4, "4e2"→400.
    for(const bad of [0,-3,2.5,"quattro",true,[4],"4e2"]){
      const before=structuredClone(store.quotes);
      const p=payload({...doc(),consegna_settimane:bad} as any);
      for(const write of [
        ()=>caller().create({...p,targetTotal:undefined}),
        ()=>caller().update({id:source.id,expectedToken:quoteWriteToken(row as Quote),...p}),
        ()=>caller().saveRevision({sourceId:source.id,...p}),
        ()=>caller().finalizeDraft({draftId:source.id,...p}),
      ])await expect(write(),String(bad)).rejects.toMatchObject({code:"BAD_REQUEST",message:expect.stringContaining("Consegna stimata non valida")});
      expect(store.quotes).toEqual(before);
    }
  });
});

// v23: un codice articolo con il RAL «cotto» (es. VBCD091Z03IO7035) e un RAL di
// documento attivo blocca le scritture definitive (la bozza resta consentita):
// la riga va prima corretta alla finitura standard.
it('blocks completed writes with a typed RAL-baked code, allows drafts, and counts the surcharge once after the fix',async()=>{
  const {refreshQuoteSeriesRal}=await import('../src/lib/quote-series-ral-refresh');
  // stato reale dello storico DDC90020/2026: supplemento a 0 già applicato (il
  // motore non ricarica i codici già verniciati), quindi il documento supera la
  // verifica sui supplementi di serie e arriva al blocco v23.
  const raw={...doc(),verniciatura_ral:{color:'9010',textured:false},totale_finale:140,prodotti:[{prodotto_di_serie:true,codice:'VBCD091Z03IO7035',descrizione:'Valvola a sfera',quantita:8,prezzo_serie:17.5,prezzo_netto_unitario_finale:17.5,totale_finale:140}]};
  const pending=refreshQuoteSeriesRal(raw);
  // v24: toHaveProperty — il tipo inferito di prodotti[0] non dichiara i campi RAL.
  expect(pending.prodotti[0]).toHaveProperty("ral_percentuale",0);
  const dataJson=JSON.stringify(pending),p={client:'Cliente',numProducts:1,totalFinal:'140',targetTotal:null,dataJson};
  // bozza consentita: creazione e aggiornamento bozza non passano dal blocco
  const draft=await caller().saveDraft({dataJson});
  await caller().saveDraft({sourceId:draft.id,dataJson});
  const source=await createQuote(),before=structuredClone(store.quotes);
  for(const write of [
    ()=>caller().create({...p,targetTotal:undefined}),
    ()=>caller().finalizeDraft({draftId:draft.id,...p}),
    ()=>caller().update({id:source.id,expectedToken:quoteWriteToken(store.quotes[1]),...p}),
    ()=>caller().saveRevision({sourceId:source.id,...p}),
  ])await expect(write()).rejects.toMatchObject({code:'BAD_REQUEST',message:expect.stringContaining('Supplemento RAL da calcolare: correggi il codice articolo della riga 1 (VBCD091Z03IO7035)')});
  expect(store.quotes).toEqual(before);
  // codice corretto alla finitura standard: la scrittura passa e la riapertura
  // non conteggia mai due volte il supplemento
  const fixed=refreshQuoteSeriesRal({...raw,prodotti:[{...raw.prodotti[0],codice:'VBCD091Z03IN'}]});
  await caller().finalizeDraft({draftId:draft.id,...p,totalFinal:String(fixed.totale_finale),dataJson:JSON.stringify(fixed)});
  const loaded=await caller().get({id:draft.id}),saved=JSON.parse(loaded!.dataJson!);
  expect(Number(loaded!.totalFinal)).toBe(260);
  expect(saved.totale_finale).toBe(260);
  expect(saved.prodotti[0]).toMatchObject({codice:'VBCD091Z03IN',netto_prima_ral:17.5,ral_percentuale:50,ral_ricarico_cad:8.75,prezzo_netto_unitario_finale:26.25,totale_finale:210});
  expect(saved.ral_riepilogo.fixed).toBe(50);
  expect(refreshQuoteSeriesRal(saved)).toEqual(saved);
});

// v24: il nylon digitato con il RAL «cotto» (LRNG211605NO7035) è escluso per
// materiale — il motore applica correttamente lo 0% e la riga NON blocca le
// scritture definitive né l'export: sotto la riga compare solo il motivo di
// esclusione (verificato nei test di pagina).
it('v24: allows completed writes with a typed nylon RAL-baked code (material exclusion wins)',async()=>{
  const {refreshQuoteSeriesRal}=await import('../src/lib/quote-series-ral-refresh');
  const raw={...doc(),verniciatura_ral:{color:'9010',textured:false},totale_finale:20,prodotti:[{prodotto_di_serie:true,codice:'LRNG211605NO7035',descrizione:'Larghetta nylon',quantita:2,prezzo_serie:10,prezzo_netto_unitario_finale:10,totale_finale:20}]};
  const refreshed=refreshQuoteSeriesRal(raw);
  expect(refreshed.prodotti[0]).toHaveProperty("ral_percentuale",0);
  const dataJson=JSON.stringify(refreshed),p={client:'Cliente',numProducts:1,totalFinal:String(refreshed.totale_finale),targetTotal:null,dataJson};
  // nessuna delle scritture definitive è rifiutata
  const created=await caller().create({...p,targetTotal:undefined});
  const row=store.quotes.find(q=>q.id===created.id)!;
  await caller().update({id:created.id,expectedToken:quoteWriteToken(row as Quote),...p});
  await caller().saveRevision({sourceId:created.id,...p});
  const draft=await caller().saveDraft({dataJson});
  await caller().finalizeDraft({draftId:draft.id,...p});
  // il documento salvato conserva codice ed esclusione (0%) dal motore
  const saved=JSON.parse((await caller().get({id:created.id}))!.dataJson!);
  expect(saved.prodotti[0]).toMatchObject({codice:'LRNG211605NO7035',ral_percentuale:0,ral_ricarico_cad:0});
});

// v24: codice con trattino (VBCD091-03IO7035): la proposta «Usa …» non è
// offerta perché il motore non convertirebbe il codice PDF — la riga resta da
// correggere a mano e le scritture definitive restano bloccate.
it('v24: keeps blocking completed writes when the standard proposal cannot be converted (dashed code)',async()=>{
  const {refreshQuoteSeriesRal}=await import('../src/lib/quote-series-ral-refresh');
  const raw={...doc(),verniciatura_ral:{color:'9010',textured:false},totale_finale:140,prodotti:[{prodotto_di_serie:true,codice:'VBCD091-03IO7035',descrizione:'Valvola a sfera',quantita:8,prezzo_serie:17.5,prezzo_netto_unitario_finale:17.5,totale_finale:140}]};
  // come nel caso v23: i supplementi di serie sono già aggiornati dal motore
  // (codice cotto → 0%), quindi la scrittura supera la verifica di ricalcolo e
  // arriva al blocco del codice digitato.
  const pending=refreshQuoteSeriesRal(raw);
  expect(pending.prodotti[0]).toHaveProperty("ral_percentuale",0);
  const dataJson=JSON.stringify(pending),p={client:'Cliente',numProducts:1,totalFinal:'140',targetTotal:null,dataJson};
  const source=await createQuote(),before=structuredClone(store.quotes);
  for(const write of [
    ()=>caller().create({...p,targetTotal:undefined}),
    ()=>caller().update({id:source.id,expectedToken:quoteWriteToken(store.quotes[0] as Quote),...p}),
    ()=>caller().saveRevision({sourceId:source.id,...p}),
  ])await expect(write()).rejects.toMatchObject({code:"BAD_REQUEST",message:expect.stringContaining('Supplemento RAL da calcolare: correggi il codice articolo della riga 1 (VBCD091-03IO7035)')});
  expect(store.quotes).toEqual(before);
});

it("preserves partial preparation history on overwrite, revision, draft and completion",async()=>{
  const root=await createQuote();
  const timed=(ms:number)=>({...doc(),tempo_preparazione:{ms,completed:true}});
  const updated=await caller().update({id:root.id,expectedToken:quoteWriteToken(store.quotes[0]),...payload(timed(120000))});
  expect(JSON.parse(updated.dataJson).tempo_preparazione.partial).toBe(true);
  const rev=await caller().saveRevision({sourceId:root.id,...payload(timed(180000))});
  const draft=await caller().saveDraft({sourceId:rev.id,dataJson:JSON.stringify(timed(240000))});
  expect(JSON.parse(store.quotes.find(q=>q.id===draft.id).dataJson).tempo_preparazione.partial).toBe(true);
  await caller().finalizeDraft({draftId:draft.id,...payload(timed(300000))});
  expect(store.quotes.map(q=>JSON.parse(q.dataJson).tempo_preparazione.partial)).toEqual([true,true,true]);
});

describe("immagini dei prodotti del preventivo",()=>{
  const key=decodeProductImage(jpeg).sha256;
  const withPicture=()=>{
    const d=doc();
    Object.assign(d.prodotti[0],{immagine_prodotto:key});
    return d;
  };
  it("salva e completa la bozza, conserva la foto nella revisione originale e la isola dagli allegati",async()=>{
    const d=withPicture();
    const draft=await caller().saveDraft({dataJson:JSON.stringify(d),productImages:[jpeg]});
    await caller().saveDraft({sourceId:draft.id,dataJson:JSON.stringify(d),productImages:[jpeg]});
    await caller().finalizeDraft({draftId:draft.id,...payload(d)});
    expect(store.images).toHaveLength(1);
    expect(store.quotes[0].dataJson).not.toContain(jpeg);
    expect(store.quotes[0]).not.toHaveProperty("productImages");
    const api=quoteAttachmentRouter.createCaller(context());
    const quoteId=draft.id,id=store.images[0].id;
    const next=await caller().saveRevision({sourceId:quoteId,...payload()});
    await expect(api.productImage({quoteId,key})).resolves.toEqual(jpeg);
    await expect(api.productImage({quoteId:next.id,key})).rejects.toMatchObject({code:"NOT_FOUND"});
    await expect(api.list({quoteId})).resolves.toEqual([]);
    await expect(api.remove({quoteId,id})).rejects.toMatchObject({code:"NOT_FOUND"});
    await expect(api.setIncludeInPdf({quoteId,id,include:true})).rejects.toMatchObject({code:"NOT_FOUND"});
    await expect(api.get({quoteId,id})).rejects.toMatchObject({code:"NOT_FOUND"});
  });
  it("annulla il salvataggio se manca un’immagine, è corrotta o non si può scrivere",async()=>{
    const create={...payload(withPicture()),targetTotal:undefined};
    await expect(caller().create(create)).rejects.toThrow(/mancante/);
    await expect(caller().create({...create,productImages:["AAAA"]})).rejects.toThrow(/non valida/);
    store.failInsert="quote_attachments";
    await expect(caller().create({...create,productImages:[jpeg]})).rejects.toThrow(/Preventivo non salvato/);
    expect(store.quotes).toHaveLength(0);
    expect(store.counter).toBe(0);
    expect(store.images).toHaveLength(0);
  });
  it("gestisce copia e sovrascrittura senza riutilizzare implicitamente l’archivio di un altro preventivo",async()=>{
    const create={...payload(withPicture()),targetTotal:undefined,productImages:[jpeg]};
    const one=await caller().create(create);
    const two=await createQuote();
    const expectedToken=quoteWriteToken(store.quotes[1]);
    const changes={id:two.id,expectedToken,...payload(withPicture())};
    await expect(caller().update(changes)).rejects.toThrow(/mancante/);
    await caller().update({...changes,productImages:[jpeg]});
    expect(store.images.map(row=>row.rootId)).toEqual([one.id,two.id]);
    expect(store.quotes.every(q=>!q.productImages)).toBe(true);
  });
});

it("accetta la bozza ma rifiuta il riparto globale precedente che addebita trattamenti ai grezzi",async()=>{
  const base=doc();
  const raw={...base.prodotti[0],codice:"TRN0000018I0",trattamenti_tot:15,trattamenti_globali_cad:1.5};
  const painted={...base.prodotti[0],codice:"TRN0000019IN",trattamenti_tot:15,trattamenti_globali_cad:1.5};
  const d={...base,costi_comuni_versione:3,trattamenti_modalita:"globale",trattamenti_totale_euro:30,prodotti:[raw,painted]};
  const draft=await caller().saveDraft({dataJson:JSON.stringify(d)});
  await expect(caller().finalizeDraft({...payload(d),draftId:draft.id})).rejects.toThrow(/Ricalcola/);
  raw.trattamenti_tot=raw.trattamenti_globali_cad=0;
  painted.trattamenti_tot=30;
  painted.trattamenti_globali_cad=3;
  await expect(caller().finalizeDraft({...payload(d),draftId:draft.id})).resolves.toMatchObject({id:draft.id});
});
