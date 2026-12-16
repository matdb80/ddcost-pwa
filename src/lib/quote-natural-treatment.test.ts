import { describe, expect, it } from "vitest";
import { blankProduct, blankQuote, calculateQuote } from "./quote-calculation";
import { quoteCostCompleteness, savedQuoteHasIncompleteCosts, withCostCompleteness } from "./quote-cost-completeness";
import { temporaryCode } from "./ral-pricing";
import { buildQuoteWizardSteps } from "./quote-wizard-steps";

const raw = temporaryCode(18,"RN","I",null,null,true);
const normal = temporaryCode(19,"RN","I");
const row = (codice=raw, cost:unknown=0) => ({
  ...blankProduct(), codice, materiale_cad:1, lavoro_h:2, costo_lavoro:20, quantita:5, trattamenti_cad:cost,
});
const quote = (...prodotti:ReturnType<typeof row>[]) => ({...blankQuote(),lavoro_modalita:"per_prodotto",prodotti});

describe("trattamenti facoltativi per il codice grezzo/naturale",()=>{
  it.each([null,"",0,"0.00"])("accetta %j anche dopo salvataggio, senza escludere gli altri costi",cost=>{
    const d=quote(row(raw,cost));
    const saved=withCostCompleteness(calculateQuote(d));
    expect(saved.prodotti[0].trattamenti_tot).toBe(0);
    expect(savedQuoteHasIncompleteCosts(JSON.stringify(saved))).toBe(false);
    expect(quoteCostCompleteness({prodotti:[{...row(raw,cost),materiale_cad:0,lavoro_h:0}]}).issues)
      .toEqual(["Prodotto 1: materiale, ore/costo di lavorazione"]);
  });
  it("non estende l’esenzione alle altre righe, ai codici generici o alle cifre errate",()=>{
    for(const code of [normal,"", "FCA0000001I0","TRN0000000I0","TRN0000018IO9010"]){
      const d=quote(row(),row(code));
      expect(quoteCostCompleteness(d).issues).toEqual(["Prodotto 2: trattamenti"]);
      expect(()=>withCostCompleteness(d)).toThrow(/Prodotto 2/);
    }
    for(const invalid of [-1,"abc",false])expect(quoteCostCompleteness(quote(row(raw,invalid))).issues).toHaveLength(1);
  });
  it("ripristina il controllo al cambio codice anche in presenza di conferme precedenti",()=>{
    const d=withCostCompleteness(quote({...row(),materiale_cad:0}),true);
    d.prodotti[0].codice=normal;
    expect(()=>withCostCompleteness(d)).toThrow(/materiale, trattamenti/);
  });
  it("mantiene i costi espliciti e le modalità comuni",()=>{
    const d=quote(row(raw,1.25),row(normal));
    expect(calculateQuote(d).prodotti[0].trattamenti_tot).toBe(6.25);
    const global={...d,trattamenti_modalita:"globale",trattamenti_totale_euro:0};
    expect(quoteCostCompleteness(global).issues).toEqual(["Prodotto 2: trattamenti"]);
    global.trattamenti_totale_euro=30;
    expect(calculateQuote(global).prodotti.map((p:Record<string,number>)=>p.trattamenti_tot)).toEqual([0,30]);
    expect(quoteCostCompleteness({...d,trattamenti_modalita:"ore_lavoro"}).issues).toEqual([]);
  });
  it("distingue le indicazioni nel wizard",()=>{
    const steps=buildQuoteWizardSteps(quote(row(),row(normal))).filter(s=>s.field==="trattamenti_cad");
    expect(steps[0].hint).toContain("lasciare il costo a zero");
    expect(steps[1].hint).toContain("segnalato");
  });
});

it("ripartisce 120 € sui soli 30 pezzi trattabili anche con lotti diversi, mantenendo ore e progettazione",()=>{
  const d={...quote({...row(raw,8),quantita:70},{...row(normal),quantita:10},{...row(normal),quantita:20}),
    progettazione_ore:2,costo_progettazione_ora:50,lavoro_modalita:"complessivo",lavoro_ore_totali:10,
    trattamenti_modalita:"globale",trattamenti_totale_euro:120};
  const calc=calculateQuote(d);
  expect(calc.costi_comuni_riepilogo).toMatchObject({quantita_totale:100,quantita_trattamenti:30,trattamenti_globali_cad:4,progettazione_cad:1});
  expect(calc.prodotti.map((p:Record<string,number>)=>p.trattamenti_tot)).toEqual([0,40,80]);
  expect(calc.prodotti.map((p:Record<string,number>)=>p.trattamenti_globali_cad)).toEqual([0,4,4]);
  expect(calc.prodotti.map((p:Record<string,number>)=>p.lavoro_ore_totali)).toEqual([7,1,2]);
  expect(calc.prodotti[0].trattamenti_cad).toBe(8);
  expect(calc.prodotti[0].costo_primo_cad).toBeCloseTo(4);
  d.prodotti[0].quantita=1000;
  expect(calculateQuote(d).costi_comuni_riepilogo.trattamenti_globali_cad).toBe(4);
});

it("blocca il costo globale senza destinatari, ammette zero e non usa righe di serie o a forfait",()=>{
  const d={...quote(row(),row()),trattamenti_modalita:"globale",trattamenti_totale_euro:30,
    prodotti:[row(),{...row(normal),a_forfait:true,descrizione:"A forfait",valore_forfait:20},
      {...row(normal),prodotto_di_serie:true,descrizione:"Di serie",prezzo_serie:3}]};
  expect(()=>calculateQuote(d)).toThrow(/Azzera il costo globale/);
  expect(quoteCostCompleteness(d).issues[0]).toContain("Azzera il costo globale");
  d.trattamenti_totale_euro=0;
  expect(calculateQuote(d).costi_comuni_riepilogo.trattamenti_globali_cad).toBe(0);
  expect(quoteCostCompleteness(d).issues).toEqual([]);
});
