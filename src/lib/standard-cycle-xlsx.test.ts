import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readWorkbookEvidence } from "./excel-workbook-reader";
import { importStandardCycleModels } from "./standard-cycle-xlsx";
import { parseCycleRow, serializeCycleDataJson } from "../types/cycle";
import { ricalcolaCiclo } from "./cycle-calculator";

const name = "DDCost_Template_Cicli_Standard.xlsx";
async function workbook() {
  const b = readFileSync(new URL("../../public/templates/" + name, import.meta.url));
  return readWorkbookEvidence(new File([new Uint8Array(b)], name));
}
async function populated() {
  const w = await workbook();
  for (const sheet of w.sheets) for (const c of Object.values(sheet.cells)) {
    if (c.row >= 8 && c.raw === "DEMO01") c.raw = "DDF-01";
    if (sheet.name === "Articoli" && c.address === "C8") c.raw = "000123";
  }
  return w;
}
describe("modello DDCost per cicli standard", () => {
  it("riconosce il file scaricabile e non importa la demo", async () => {
    const w=await workbook();
    expect(() => importStandardCycleModels(w)).toThrow(/Articoli!B8:.*dimostrativo/);
  });
  it("legge tutte le voci e ricalcola senza formule Excel", async () => {
    const [item] = importStandardCycleModels(await populated());
    const m=item.model;
    expect(m.codice).toBe("000123");
    expect(m.lotti_personalizzati).toEqual([100,250,1000]);
    expect(m.costo_standard).toBeCloseTo(1.0164, 10);
    expect(m.simulazioni.map(s=>s.attrezzaggio_pz)).toEqual([0.0768,0.0768,0.0192]);
    expect(m.righe.find(r=>r.confezionamento)?.tempo_confezionamento_min).toBe(2);
    expect(m._extra.provenienza_import_excel_standard).toMatchObject({id:"DDF-01",row:8,fileName:name});
  });
  it("preserva VOCE anche dopo la serializzazione del ciclo", async () => {
    const w=await populated();
    w.sheets.find(s=>s.name==="Articoli")!.cells.J8.raw="VOCE";
    const m=importStandardCycleModels(w)[0].model;
    const saved=parseCycleRow({code:m.codice,description:m.descrizione,lot:m.lotto,dataJson:JSON.stringify(serializeCycleDataJson(m))});
    expect(ricalcolaCiclo(saved).simulazioni.map(s=>s.attrezzaggio_pz)).toEqual([0.0768,0.0768,0.0768]);
  });
  it("rifiuta formule negli input, ma ignora i risultati calcolati", async () => {
    const w=await populated(), s=w.sheets.find(s=>s.name==="Voci del ciclo")!;
    s.cells.F9.formula="1+2";
    expect(()=>importStandardCycleModels(w)).toThrow(/Voci del ciclo!F9/);
  });
  it("rifiuta voci orfane e non restituisce cicli parziali", async () => {
    const w=await populated();
    w.sheets.find(s=>s.name==="Voci del ciclo")!.cells.B9.raw="ALTRO";
    expect(()=>importStandardCycleModels(w)).toThrow(/Voci del ciclo!B9/);
  });
});
