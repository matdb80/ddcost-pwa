import {describe,expect,it} from "vitest";
import {blankProduct,blankQuote,calculateQuote} from "./quote-calculation";
import {buildQuoteWizardSteps,quoteWizardStepError} from "./quote-wizard-steps";

describe("Una Tantum mobile wizard step sequencing",()=>{
  it("counts spaces in the 60-character description limit",()=>{
    const quote={...blankQuote(),prodotti:[{...blankProduct(),descrizione:"A ".repeat(30)}]};
    const step=buildQuoteWizardSteps(quote).find(s=>s.id==="p:0:descrizione")!;
    expect(step.maxLength).toBe(60);
    expect(quoteWizardStepError(step,quote)).toBeNull();
    quote.prodotti[0].descrizione+=" ";
    expect(quoteWizardStepError(step,quote)).toBe("Massimo 60 caratteri, spazi inclusi.");
  });
  it("requires at least one nonempty modification on each product, including custom entries",()=>{
    const quote={...blankQuote(),prodotti:[{...blankProduct(),oggetto_modifica:["occhio"]},blankProduct()]};
    const steps=buildQuoteWizardSteps(quote);
    const first=steps.find(s=>s.id==="p:0:oggetto_modifica")!;
    const second=steps.find(s=>s.id==="p:1:oggetto_modifica")!;
    expect(first.required).toBe(true);
    expect(second.required).toBe(true);
    expect(quoteWizardStepError(first,quote)).toBeNull();
    for(const value of [undefined,null,[],"occhio",["","  "],[1,null]]){
      quote.prodotti[1].oggetto_modifica=value;
      expect(quoteWizardStepError(second,quote)).toMatch(/almeno una voce/);
    }
    quote.prodotti[1].oggetto_modifica=["Foratura aggiuntiva"];
    expect(quoteWizardStepError(second,quote)).toBeNull();
  });
  it("has a single final summary after every input in all supported paths",()=>{
    for(const advanced of [false,true])
      for(const version of [1,2,3])
        for(const mode of ["globale","per_prodotto","ore_lavoro"]){
          const q={...blankQuote(),costi_comuni_versione:version,trattamenti_modalita:mode,
            prodotti:[blankProduct(),{...blankProduct(),costo_materiale_noto:false}]};
          const steps=buildQuoteWizardSteps(q,advanced);
          expect(steps.filter(s=>!s.field && !s.kind).map(s=>s.id)).toEqual(["riepilogo"]);
          expect(steps.at(-1)?.id).toBe("riepilogo");
          expect(steps.some(s=>s.id.endsWith(":done"))).toBe(false);
        }
  });
  it("has one main field per step and short phone path by default",()=>{
    const steps=buildQuoteWizardSteps(blankQuote());
    expect(steps[0].id).toBe("cliente");
    expect(steps.at(-1)?.id).toBe("riepilogo");
    expect(steps.filter(x=>x.kind==="number").every(x=>typeof x.field==="string")).toBe(true);
    expect(steps.filter(x=>x.index===0).map(x=>x.field))
      .toContain("quantita");
    expect(steps.find(x=>x.id==="p:0:oggetto_modifica")?.kind).toBe("multiselect");
    expect(steps.some(x=>x.field==="target_totale")).toBe(false);
    expect(steps.some(x=>x.field==="ricarico_spese")).toBe(false);
    expect(steps.some(x=>x.field==="margine")).toBe(true);
    expect(steps.some(x=>x.field==="progettazione_ore")).toBe(true);
    expect(steps.some(x=>x.field==="costo_progettazione_ora")).toBe(true);
  });
  it("exposes an editable net margin step for every product in the default wizard",()=>{
    const quote={...blankQuote(),prodotti:[blankProduct(),blankProduct(),blankProduct()]};
    const steps=buildQuoteWizardSteps(quote);
    const margins=steps.filter(x=>x.field==="margine");
    expect(margins).toHaveLength(3);
    expect(margins.map(x=>x.index)).toEqual([0,1,2]);
    expect(margins.every(x=>x.kind==="number"&&x.numeric==="percent"&&!x.advanced)).toBe(true);
    expect(margins.map(x=>x.id)).toEqual(["p:0:margine","p:1:margine","p:2:margine"]);
  });
  it("lets the user access optional complete-editor values without losing basic fields",()=>{
    const basic=buildQuoteWizardSteps(blankQuote());
    const full=buildQuoteWizardSteps(blankQuote(),true);
    expect(full.length).toBeGreaterThan(basic.length);
    for(const s of basic)expect(full.some(x=>x.id===s.id)).toBe(true);
    expect(full.some(x=>x.field==="target_totale")).toBe(false);
    for(const id of ["note_cliente",
      "note_generali","note_fornitori","p:0:margine","p:0:prezzo_manuale",
      "p:0:quadrabile","p:0:attrezzaggi_h","p:0:costo_lavoro"])
      expect(full.some(s=>s.id===id)).toBe(true);
  });
  it("supports three products, each with its own group, material and amount",()=>{
    const quote={...blankQuote(),prodotti:[blankProduct(),blankProduct(),blankProduct()]};
    const steps=buildQuoteWizardSteps(quote);
    expect(steps.filter(x=>x.field==="quantita")).toHaveLength(3);
    expect(steps.filter(x=>x.field==="gruppo_merceologico")).toHaveLength(3);
    expect(steps.filter(x=>x.field==="materiale_prodotto")).toHaveLength(3);
    expect(steps.filter(x=>x.id.endsWith(":done"))).toHaveLength(0);
    expect(steps.some(x=>x.id==="p:2:descrizione")).toBe(true);
    expect(steps.filter(x=>x.field==="oggetto_modifica").map(x=>x.index)).toEqual([0,1,2]);
  });
  it("keeps a copied lot quantity required before advancing",()=>{
    const quote={...blankQuote(),prodotti:[
      {...blankProduct(),descrizione:"Prodotto esistente",quantita:25},
      {...blankProduct(),descrizione:"Prodotto copiato",quantita:""},
    ]};
    const steps=buildQuoteWizardSteps(quote);
    const copiedQuantity=steps.find(x=>x.id==="p:1:quantita")!;
    expect(quoteWizardStepError(copiedQuantity,quote)).toBe("Inserisci un numero maggiore di zero.");
    quote.prodotti[1].quantita=40;
    expect(quoteWizardStepError(copiedQuantity,quote)).toBe(null);
  });
  it("treatments branch changes and never requires duplicate global and line treatment inputs",()=>{
    const q=blankQuote();
    const per=buildQuoteWizardSteps(q);
    expect(per.some(x=>x.id==="p:0:trattamenti_cad")).toBe(true);
    expect(per.some(x=>x.id==="trattamenti_totale_euro")).toBe(false);
    q.trattamenti_modalita="globale";
    const all=buildQuoteWizardSteps(q);
    expect(all.some(x=>x.id==="p:0:trattamenti_cad")).toBe(false);
    expect(all.some(x=>x.id==="trattamenti_totale_euro")).toBe(true);
    q.prodotti[0].quantita=5;
    q.progettazione_ore=2;
    q.costo_progettazione_ora=50;
    q.trattamenti_totale_euro=40;
    const calc=calculateQuote(q);
    expect(calc.prodotti[0].progettazione_tot).toBe(100);
    expect(calc.prodotti[0].trattamenti_tot).toBe(40);
  });
  it("groups treatment allocation and all treatment costs after product details",()=>{
    const q={...blankQuote(),prodotti:[blankProduct(),blankProduct(),blankProduct()]};
    const steps=buildQuoteWizardSteps(q);
    const mode=steps.filter(x=>x.field==="trattamenti_modalita");
    expect(mode).toHaveLength(1);
    expect(mode[0].index).toBeUndefined();
    expect(steps.indexOf(mode[0])).toBeGreaterThan(steps.findIndex(x=>x.id==="p:2:materiale_cad"));
    const local=steps.filter(x=>x.field==="trattamenti_cad");
    expect(local).toHaveLength(3);
    expect(local.map(x=>x.index)).toEqual([0,1,2]);
    expect(local.every(x=>x.hint.includes("questo prodotto"))).toBe(true);
    expect(local.every(x=>steps.indexOf(x)>steps.findIndex(s=>s.id==="p:2:materiale_cad"))).toBe(true);
    expect(steps.filter(x=>x.field==="trattamenti_totale_euro")).toHaveLength(0);

    const globalSteps=buildQuoteWizardSteps({...q,trattamenti_modalita:"globale"});
    expect(globalSteps.filter(x=>x.field==="trattamenti_modalita")).toHaveLength(1);
    expect(globalSteps.filter(x=>x.field==="trattamenti_totale_euro")).toHaveLength(1);
    expect(globalSteps.filter(x=>x.field==="trattamenti_cad")).toHaveLength(0);
    expect(globalSteps.findIndex(x=>x.id==="trattamenti_modalita"))
      .toBeGreaterThan(globalSteps.findIndex(x=>x.id==="p:2:materiale_cad"));
    expect(globalSteps.findIndex(x=>x.id==="trattamenti_totale_euro"))
      .toBeGreaterThan(globalSteps.findIndex(x=>x.id==="p:2:materiale_cad"));
  });
  it("allocates exactly one global amount, including when hidden product costs were previously filled",()=>{
    const q={...blankQuote(),trattamenti_modalita:"globale",trattamenti_totale_euro:120,
      prodotti:[
        {...blankProduct(),quantita:10,trattamenti_cad:9},
        {...blankProduct(),quantita:20,trattamenti_cad:8},
        {...blankProduct(),quantita:30,trattamenti_cad:7},
      ],
    };
    const result=calculateQuote(q);
    expect(result.costi_comuni_riepilogo.trattamenti_globali_cad).toBeCloseTo(2);
    expect(result.prodotti.map((p:Record<string,number>)=>p.trattamenti_tot)).toEqual([20,40,60]);
    expect(result.prodotti.reduce((t:number,p:Record<string,number>)=>t+p.trattamenti_tot,0))
      .toBeCloseTo(120);
    const per=calculateQuote({...q,trattamenti_modalita:"per_prodotto"});
    expect(per.prodotti.reduce((t:number,p:Record<string,number>)=>t+p.trattamenti_tot,0))
      .toBeCloseTo(9*10+8*20+7*30);
    const back=calculateQuote(q);
    expect(back.full_cost_totale).toBeCloseTo(result.full_cost_totale);
  });
  it("asks the treatment policy ONCE after all product data",()=>{
    const q={...blankQuote(),prodotti:[blankProduct(),blankProduct(),blankProduct()]};
    const path=buildQuoteWizardSteps(q);
    const policy=path.filter(x=>x.field==="trattamenti_modalita");
    expect(policy).toHaveLength(1);
    expect(path.findIndex(x=>x.id==="trattamenti_modalita")).toBeGreaterThan(
      path.findIndex(x=>x.id==="p:2:materiale_cad"));
    expect(path.filter(x=>x.field==="trattamenti_cad").map(x=>x.index)).toEqual([0,1,2]);
    expect(path.some(x=>x.id==="trattamenti_totale_euro")).toBe(false);
    expect(path.filter(x=>x.field==="trattamenti_cad").map(x=>x.title)).toEqual([
      "Costo trattamento — prodotto 1 (€/pz)",
      "Costo trattamento — prodotto 2 (€/pz)",
      "Costo trattamento — prodotto 3 (€/pz)",
    ]);
    const pathAdvanced=buildQuoteWizardSteps(q,true);
    expect(pathAdvanced.filter(x=>x.id==="trattamenti_modalita")).toHaveLength(1);
    expect(pathAdvanced.findIndex(x=>x.id==="trattamenti_modalita")).toBeGreaterThan(
      pathAdvanced.findIndex(x=>x.id==="p:2:materiale_cad"));
  });
  it("global treatment for 3 products is entered exactly once after product details",()=>{
    const q={...blankQuote(),trattamenti_modalita:"globale",trattamenti_totale_euro:90,
      prodotti:[
        {...blankProduct(),quantita:10,trattamenti_cad:5},
        {...blankProduct(),quantita:20,trattamenti_cad:10},
        {...blankProduct(),quantita:30,trattamenti_cad:20},
      ]};
    const path=buildQuoteWizardSteps(q);
    expect(path.filter(x=>x.id==="trattamenti_modalita")).toHaveLength(1);
    expect(path.filter(x=>x.id==="trattamenti_totale_euro")).toHaveLength(1);
    expect(path.some(x=>x.field==="trattamenti_cad")).toBe(false);
    expect(path.findIndex(x=>x.id==="trattamenti_modalita")).toBeLessThan(path.findIndex(x=>x.id==="trattamenti_totale_euro"));
    expect(path.findIndex(x=>x.id==="trattamenti_modalita")).toBeGreaterThan(path.findIndex(x=>x.id==="p:2:materiale_cad"));
    expect(path.findIndex(x=>x.id==="trattamenti_totale_euro")).toBeGreaterThan(path.findIndex(x=>x.id==="p:2:materiale_cad"));
    const totals=calculateQuote(q).prodotti.map((p:Record<string,number>)=>p.trattamenti_tot);
    expect(totals).toEqual([15,30,45]);
    const alternative={...q,trattamenti_modalita:"per_prodotto"};
    const split=buildQuoteWizardSteps(alternative);
    expect(split.filter(x=>x.field==="trattamenti_cad")).toHaveLength(3);
    expect(split.some(x=>x.id==="trattamenti_totale_euro")).toBe(false);
    expect(calculateQuote(alternative).prodotti.map((p:Record<string,number>)=>p.trattamenti_tot)).toEqual([50,200,600]);
    // Back to global uses the saved global number only.
    expect(calculateQuote(q).prodotti.map((p:Record<string,number>)=>p.trattamenti_tot)).toEqual([15,30,45]);
  });
  it("asks the allocation mode exactly once after 3 different products",()=>{
    const q={...blankQuote(),prodotti:[
      {...blankProduct(),quantita:10,trattamenti_cad:1},
      {...blankProduct(),quantita:20,trattamenti_cad:2},
      {...blankProduct(),quantita:30,trattamenti_cad:3},
    ]};
    const steps=buildQuoteWizardSteps(q);
    expect(steps.filter(s=>s.id==="trattamenti_modalita")).toHaveLength(1);
    expect(steps.findIndex(s=>s.id==="trattamenti_modalita"))
      .toBeGreaterThan(steps.findIndex(s=>s.id==="p:2:materiale_cad"));
    expect(steps.filter(s=>s.field==="trattamenti_cad")).toHaveLength(3);
    expect(steps.filter(s=>s.field==="trattamenti_totale_euro")).toHaveLength(0);
    for(const [i,field] of steps.filter(s=>s.field==="trattamenti_cad").entries()){
      expect(field.id).toBe("p:"+i+":trattamenti_cad");
      expect(field.title).toContain("prodotto "+(i+1));
    }
    expect(calculateQuote(q).prodotti.reduce((sum:number,p:Record<string,number>)=>sum+p.trattamenti_tot,0))
      .toBeCloseTo(140);
  });
  it("in global mode asks only one amount AFTER products, never any per-product amount",()=>{
    const q={...blankQuote(),trattamenti_modalita:"globale",trattamenti_totale_euro:90,
      prodotti:[
        {...blankProduct(),quantita:10,trattamenti_cad:1},
        {...blankProduct(),quantita:20,trattamenti_cad:2},
        {...blankProduct(),quantita:30,trattamenti_cad:3},
      ]};
    for(const advanced of [false,true]){
      const steps=buildQuoteWizardSteps(q,advanced);
      expect(steps.filter(s=>s.field==="trattamenti_modalita")).toHaveLength(1);
      expect(steps.filter(s=>s.field==="trattamenti_totale_euro")).toHaveLength(1);
      expect(steps.filter(s=>s.field==="trattamenti_cad")).toHaveLength(0);
      expect(steps.findIndex(s=>s.id==="trattamenti_modalita"))
        .toBeLessThan(steps.findIndex(s=>s.id==="trattamenti_totale_euro"));
      expect(steps.findIndex(s=>s.id==="trattamenti_totale_euro"))
        .toBeGreaterThan(steps.findIndex(s=>s.id==="p:2:materiale_cad"));
    }
    const result=calculateQuote(q);
    expect(result.prodotti.map((p:Record<string,number>)=>p.trattamenti_tot))
      .toEqual([15,30,45]);
    expect(result.prodotti.reduce((sum:number,p:Record<string,number>)=>sum+p.trattamenti_tot,0))
      .toBeCloseTo(90);
    q.trattamenti_modalita="per_prodotto";
    const reverted=buildQuoteWizardSteps(q);
    expect(reverted.filter(s=>s.field==="trattamenti_totale_euro")).toHaveLength(0);
    expect(reverted.filter(s=>s.field==="trattamenti_cad")).toHaveLength(3);
    expect(calculateQuote(q).prodotti.reduce((sum:number,p:Record<string,number>)=>sum+p.trattamenti_tot,0))
      .toBeCloseTo(140);
  });
  it("does not ask for separate treatment costs when their time is included in product work hours",()=>{
    const q={...blankQuote(),lavoro_modalita:"per_prodotto",trattamenti_modalita:"ore_lavoro",
      prodotti:[blankProduct(),blankProduct()]};
    const steps=buildQuoteWizardSteps(q);
    expect(steps.filter(s=>s.field==="trattamenti_modalita")).toHaveLength(1);
    expect(steps.filter(s=>s.field==="trattamenti_totale_euro")).toHaveLength(0);
    expect(steps.filter(s=>s.field==="trattamenti_cad")).toHaveLength(0);
    expect(steps.filter(s=>s.field==="lavoro_h")).toHaveLength(2);
  });
  it("weight costing is a separate guided path; a hidden known €/piece value cannot mislead",()=>{
    const q=blankQuote();
    q.prodotti[0].costo_materiale_noto=false;
    q.prodotti[0].geometria_materiale="piatto";
    q.prodotti[0].materiale_prodotto="ferro";
    const steps=buildQuoteWizardSteps(q);
    expect(steps.some(s=>s.id==="p:0:materiale_cad")).toBe(false);
    const fields=steps.filter(s=>s.index===0).map(s=>s.field);
    for(const key of ["costo_materiale_noto","geometria_materiale","lunghezza_mm","larghezza_mm","spessore_mm","costo_materiale_kg"])
      expect(fields).toContain(key);
    const lengthStep=steps.find(s=>s.id==="p:0:lunghezza_mm")!;
    expect(quoteWizardStepError(lengthStep,q)).toMatch(/maggiore di zero/);
    q.prodotti[0].lunghezza_mm=100;
    q.prodotti[0].larghezza_mm=50;
    q.prodotti[0].spessore_mm=2;
    q.prodotti[0].costo_materiale_kg=2;
    expect(quoteWizardStepError(lengthStep,q)).toBe(null);
    const costStep=steps.find(s=>s.id==="p:0:costo_materiale_kg")!;
    expect(quoteWizardStepError(costStep,q)).toBe(null);
    const result=calculateQuote(q);
    expect(result.prodotti[0].materiale_calcolato_cad).toBeCloseTo(0.157);
    q.prodotti[0].costo_materiale_noto=true;
    const known=buildQuoteWizardSteps(q);
    expect(known.some(s=>s.id==="p:0:materiale_cad")).toBe(true);
    expect(known.some(s=>s.id==="p:0:lunghezza_mm")).toBe(false);
  });
  it("historical quotes keep their own editable costing fields until explicit upgrade",()=>{
    const q={...blankQuote(),costi_comuni_versione:undefined};
    const legacy=buildQuoteWizardSteps(q);
    expect(legacy.some(x=>x.id==="p:0:progettazione_h")).toBe(true);
    expect(legacy.some(x=>x.id==="p:0:costo_progettazione")).toBe(true);
    expect(legacy.some(x=>x.id==="progettazione_ore")).toBe(false);
    const v2=buildQuoteWizardSteps({...q,costi_comuni_versione:2});
    expect(v2.some(x=>x.id==="progettazione_totale_euro")).toBe(true);
    expect(v2.some(x=>x.id==="p:0:progettazione_h")).toBe(false);
  });
  it("prevents moving beyond required values but lets the user save incomplete drafts",()=>{
    const q=blankQuote();
    const required=buildQuoteWizardSteps(q).filter(x=>x.required);
    expect(required.map(x=>x.field)).toEqual(expect.arrayContaining(["cliente","descrizione","gruppo_merceologico","materiale_prodotto","quantita"]));
    expect(quoteWizardStepError(required[0],q)).toMatch(/obbligatorio/);
    q.cliente="Cliente Test";
    expect(quoteWizardStepError(required[0],q)).toBe(null);
    const qty=required.find(x=>x.field==="quantita")!;
    q.prodotti[0].quantita=0;
    expect(quoteWizardStepError(qty,q)).toMatch(/maggiore di zero/);
    q.prodotti[0].quantita=20;
    expect(quoteWizardStepError(qty,q)).toBe(null);
  });
});

it("asks for geometry first and only for dimensions of the chosen shape",()=>{
  const product:ReturnType<typeof blankProduct>={...blankProduct(),costo_materiale_noto:false,materiale_prodotto:"ferro",lunghezza_mm:100,costo_materiale_kg:4};
  const doc={...blankQuote(),prodotti:[product]};
  let steps=buildQuoteWizardSteps(doc);
  expect(quoteWizardStepError(steps.find(s=>s.field==="geometria_materiale")!,doc)).toContain("Seleziona");
  expect(steps.some(s=>s.field==="lunghezza_mm")).toBe(false);
  product.geometria_materiale="tubo";product.diametro_mm=20;product.diametro_interno_mm=16;
  steps=buildQuoteWizardSteps(doc);
  expect(steps.findIndex(s=>s.field==="geometria_materiale")).toBeLessThan(steps.findIndex(s=>s.field==="lunghezza_mm"));
  expect(steps.some(s=>s.field==="larghezza_mm"||s.field==="spessore_mm")).toBe(false);
  expect(quoteWizardStepError(steps.find(s=>s.field==="costo_materiale_kg")!,doc)).toBeNull();
  product.diametro_interno_mm=25;
  expect(quoteWizardStepError(steps.find(s=>s.field==="diametro_interno_mm")!,doc)).toContain("inferiore");
  product.geometria_materiale="tondino";
  expect(buildQuoteWizardSteps(doc).some(s=>s.field==="diametro_interno_mm")).toBe(false);
});

describe("series discount validation",()=>{
  const seriesFixture=()=>({...blankProduct(),prodotto_di_serie:true,codice:"ART",descrizione:"D",quantita:1,prezzo_serie:10,sconto_serie:undefined as string|undefined});
  it("accepts empty or missing discount",()=>{
    const d={...blankQuote(),prodotti:[seriesFixture()]},steps=buildQuoteWizardSteps(d);
    const discountStep=steps.find(s=>s.field==="sconto_serie")!;
    expect(quoteWizardStepError(discountStep,d)).toBeNull();
    d.prodotti[0].sconto_serie="";
    expect(quoteWizardStepError(discountStep,d)).toBeNull();
    d.prodotti[0].sconto_serie=undefined;
    expect(quoteWizardStepError(discountStep,d)).toBeNull();
  });
  it("accepts valid single, double and triple discounts",()=>{
    const d={...blankQuote(),prodotti:[seriesFixture()]},steps=buildQuoteWizardSteps(d);
    const discountStep=steps.find(s=>s.field==="sconto_serie")!;
    for(const discount of ["50","50%","0","100","50+15","50+12+15","40","30+5+2","40+15+5%"]){
      d.prodotti[0].sconto_serie=discount;
      expect(quoteWizardStepError(discountStep,d)).toBeNull();
    }
  });
  it("rejects invalid discount syntax",()=>{
    const d={...blankQuote(),prodotti:[seriesFixture()]},steps=buildQuoteWizardSteps(d);
    const discountStep=steps.find(s=>s.field==="sconto_serie")!;
    for(const discount of ["abc","50++15","50+","-10","101","50+15+10+5"]){
      d.prodotti[0].sconto_serie=discount;
      expect(quoteWizardStepError(discountStep,d)).toMatch(/percentuale|sconto|numero/i);
    }
  });
});

describe("custom modification objects catalog",()=>{
  it("initialises blank quote with empty catalog",()=>{
    const q=blankQuote();
    expect(Array.isArray(q.oggetti_modifica_personalizzati)).toBe(true);
    expect(q.oggetti_modifica_personalizzati).toEqual([]);
  });
  it("preserves custom objects in document JSON even when deselected",()=>{
    const q={...blankQuote(),oggetti_modifica_personalizzati:["Foratura aggiuntiva"],prodotti:[{...blankProduct(),oggetto_modifica:["occhio"]}]};
    const json=JSON.stringify(q);
    const restored=JSON.parse(json);
    expect(restored.oggetti_modifica_personalizzati).toEqual(["Foratura aggiuntiva"]);
  });
});

describe("v20: passo «Consegna stimata (settimane)» nel wizard mobile",()=>{
  it("è in Intestazione, numerico intero, facoltativo, prima dei passi prodotto, in entrambe le modalità",()=>{
    for(const advanced of [false,true]){
      const quote=blankQuote();
      const steps=buildQuoteWizardSteps(quote,advanced);
      const idx=steps.findIndex(s=>s.id==="consegna_settimane");
      expect(idx).toBeGreaterThanOrEqual(0);
      const s=steps[idx];
      expect(s.section).toBe("Intestazione");
      expect(s.kind).toBe("number");
      expect(s.numeric).toBe("integer");
      expect(s.required).not.toBe(true);
      expect(s.field).toBe("consegna_settimane");
      // prima di qualunque passo prodotto
      const firstProduct=steps.findIndex(x=>x.id.startsWith("p:"));
      expect(firstProduct===-1 || idx<firstProduct).toBe(true);
      // facoltativo: nessun errore né vuoto né con un valore valido
      expect(quoteWizardStepError(s,quote)).toBeNull();
      expect(quoteWizardStepError(s,{...quote,consegna_settimane:4})).toBeNull();
    }
  });
});

it("uses the same time input for common, per-row and setup hours",()=>{
  const steps=buildQuoteWizardSteps(blankQuote());
  expect(steps.find(s=>s.field==="lavoro_ore_totali")?.numeric).toBe("hours");
  const detailed=buildQuoteWizardSteps({...blankQuote(),lavoro_modalita:"per_prodotto"},true);
  const i=detailed.findIndex(s=>s.field==="lavoro_h");
  expect(detailed[i].numeric).toBe("hours");
  expect(detailed[i+1]).toMatchObject({field:"attrezzaggi_h",numeric:"hours"});
  expect(detailed.find(s=>s.field==="quantita")?.numeric).toBe("quantity");
});
