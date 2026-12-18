import {expect, it} from "vitest";
import {quoteSearchMatcher, quoteSearchProjection} from "./quote-search";
import {fieldGrams, queryGrams} from "./quote-search-grams";

const row = {id:42,client:"Alfa",reference:"INT-77",dataJson:JSON.stringify({
  cliente:"Beta", riferimento_preventivo:"RIF-2", riferimento_cliente:"OC 999", titolo_preventivo:"Cantiere Nord", numero_preventivo:"DDC90020/2026",
  note_cliente:"Nota Caffè %_",note_generali:"Nota generale",note_fornitori:"Nota fornitore",
  verniciatura_ral:{color:"9010",textured:false},
  prodotti:[null,{descrizione:"Prima riga"},{descrizione:"Angolare sinistro",codice:"FCA00504HBIN",gruppo_merceologico:"Bandelle",materiale_prodotto:"inox"}]
})};
const snapshot=(doc:unknown)=>({...row,dataJson:JSON.stringify(doc)});
const fixtures=[row, snapshot({ral_consolidato:true,ral_riepilogo:{color:"6021",textured:true},prodotti:[{codice:"FCA00504HBIN"}]}),
  snapshot({prodotti:[{codice:"TBC0000001IN"}]}),snapshot({prodotti:[{codice:"TBC0000001I0"}]}),
  snapshot({verniciatura_ral:{color:"invalid"},prodotti:[{codice:"FCA00504HBO7035"},{a_forfait:true,descrizione:"Montaggio"}]}),
  snapshot({prodotti:[{codice:"TBC0000001I",materiale_prodotto:"ferro",nero_standard_goffrato:true}]}),
  {...row,dataJson:"{"},snapshot(null),snapshot({note_generali:"Straße İ 😀 a\u0000b",prodotti:[]}),
  snapshot({verniciatura_ral:{color:"9999"},prodotti:[]})];
const terms=["ALFA","INT-77","Beta","RIF-2","OC 999","tiere nor","DDC90020","04HB","olare sini","9010","RAL 9010","Ral9010","ral-9010","ral: 9010","bianco puro","pure white","FCA00504HBIO9010","Bandelle","inox","nota generale","nota fornitore","caffè","%","_","%_","textured","RAL6021","RAL9005","naturale","liscio","goffrato","RAL7035","montaggio","42","A","04","😀","\ud83d","\u0000","straße","i\u0307","RAL 9999","ral 90","inesistente"];

it("retains every legacy match including RAL aliases, raw and printed codes, old documents and partial strings",()=>{
  for(const quote of fixtures){
    const indexed=fieldGrams(quoteSearchProjection(quote));
    for(const term of terms) if(quoteSearchMatcher(term)(quote))
      expect(queryGrams(term).every(g=>indexed.has(g)), `false negative ${term} / ${quote.dataJson}`).toBe(true);
    // Every substring of every projected field, including Unicode code units.
    for(const value of quoteSearchProjection(quote)) for(let i=0;i<value.length;i++) for(let n=1;n<=Math.min(8,value.length-i);n++){
      const term=value.slice(i,i+n);
      if(quoteSearchMatcher(term)(quote)) expect(queryGrams(term).every(g=>indexed.has(g))).toBe(true);
    }
  }
});
it("does not promote approximate matches or search JSON keys",()=>{
  expect(quoteSearchMatcher("textured")(row)).toBe(false);
  expect(quoteSearchMatcher("RAL9005")(fixtures[3])).toBe(false);
  expect(quoteSearchMatcher("RAL9005")(fixtures[2])).toBe(true);
  expect(quoteSearchMatcher("FCA00504HBIO9010")(row)).toBe(true);
  expect(quoteSearchMatcher("bianco puro")(row)).toBe(true);
  expect(quoteSearchMatcher("%_")(row)).toBe(true);
  expect(quoteSearchMatcher("INT-77")(fixtures[6])).toBe(true);
  expect(quoteSearchMatcher("42")(fixtures[6])).toBe(true);
});
it("bounds index and query size without silently truncating fields",()=>{
  expect(()=>fieldGrams(["abcdefgh"],2)).toThrow();
  expect(queryGrams("abcdefghijklmnopqrstuvwxyz").length).toBeLessThanOrEqual(8);
  expect(queryGrams("x%_")).toEqual(["00780025005f"]);
  expect(queryGrams("%_")).toEqual([]);
  expect(queryGrams("A")).toEqual([]);
});
it("keeps archive order, revisions, historical matches and limit with sparse candidates",()=>{
  const rows=Array.from({length:1100},(_,i)=>({...row,id:1100-i,dataJson:JSON.stringify({prodotti:[{codice:i===1099||i===600?"ZZRARE99":"STANDARD"}]})}));
  const needle="RARE99", grams=queryGrams(needle), matcher=quoteSearchMatcher(needle);
  const candidates=rows.filter(q=>{const set=fieldGrams(quoteSearchProjection(q));return grams.every(g=>set.has(g));});
  expect(candidates.filter(matcher).slice(0,500)).toEqual(rows.filter(matcher).slice(0,500));
  expect(candidates.filter(matcher).map(q=>q.id)).toEqual([500,1]);
  expect(candidates.filter(matcher).slice(0,1).map(q=>q.id)).toEqual([500]);
});
