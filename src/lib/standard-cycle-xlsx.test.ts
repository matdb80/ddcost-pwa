import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { parseStandardWorkbook } from "./standard-cycle-xlsx";
import { readWorkbookEvidence } from "./excel-workbook-reader";
import { mapSheet } from "./standard-cycle-input";
import { legacyKgMinWorkbook } from "../test-fixtures/legacy-kg-min-workbook";
import { f3Workbook } from "../test-fixtures/f3-workbook";
import { extractCycleWorkbook } from "./excel-cycle-extractor";
import type { WorkbookEvidence } from "../types/excel-import";

let book: WorkbookEvidence;
beforeAll(async () => {
  const bytes = readFileSync("public/templates/DDCost_Cicli_Standard_v2.xlsx");
  book = await readWorkbookEvidence(new File([bytes], "gamma.xlsx"));
});
const values = {
  B3: "Bandella",
  B4: "Cliente prova",
  B5: "Nota",
  B6: 100,
  B7: 0.32,
  B8: 0.75,
  B9: 0.2,
  B10: "MAX",
  D5: 100,
  D6: 500,
  D7: 1000,
  A13: "LAVORAZIONE INTERNA",
  C13: "Setup",
  D13: "SI",
  E13: 1,
  F13: "pz/min",
  I13: 0,
  L13: 60,
  M13: 250,
  A14: "MATERIA PRIMA DA TRASFORMARE",
  C14: "Piatto",
  D14: "SI",
  E14: 2,
  F14: "€/kg",
  G14: 1.3,
  O14: "acciaio",
  P14: "piatto",
  Q14: 100,
  R14: 35,
  S14: 3,
  A15: "LAVORAZIONE INTERNA",
  C15: "Confezione",
  D15: "SI",
  E15: 1,
  F15: "min/conf",
  J15: 10,
  K15: 2,
  A16: "LAVORAZIONE A PESO",
  C16: "Zincatura",
  D16: "SI",
  E16: 1,
  F16: "€/kg",
  G16: 0.42,
  N16: 0.2,
  A17: "SPESA ATTREZZATURA DEDICATA",
  C17: "Stampo",
  D17: "SI",
  E17: 1,
  F17: "€/lotto",
  G17: 150,
  A18: "COMPONENTE",
  C18: "Vite",
  D18: "NO",
  E18: 1,
  F18: "€/pz",
  G18: 80,
  A19: "MATERIA PRIMA DA TRASFORMARE",
  C19: "Barra",
  D19: "SI",
  E19: 1,
  F19: "€/m",
  G19: 0.7,
  N19: 0.34,
  Q19: 123,
};
function filled(name: string, index = 1) {
  const s = structuredClone(book.sheets[index]);
  s.name = name;
  for (const [a, raw] of Object.entries(values))
    s.cells[a] = {
      ...s.cells.A1,
      address: a,
      raw,
      cellType: typeof raw === "number" ? "n" : "s",
    };
  return s;
}
describe("Modello multi-foglio", () => {
  it("riconosce il download e scarta solo i fogli intatti", () => {
    expect(book.sheets).toHaveLength(21);
    expect(parseStandardWorkbook(book)?.items).toHaveLength(0);
    expect(book.sheets[20].cells.AG52.formula).toContain("MAX");
    const p = parseStandardWorkbook({
      ...book,
      sheets: [
        ...book.sheets.slice(0, 1),
        filled("000123"),
        filled("BAND150", 2),
        filled("BAND200", 3),
        ...book.sheets.slice(4),
      ],
    })!;
    expect(p.items.map(i => i.model?.codice)).toEqual([
      "000123",
      "BAND150",
      "BAND200",
    ]);
  });
  it("gestisce venti schede e una copia spostata senza riferimenti incrociati", () => {
    const sheets = Array.from({ length: 20 }, (_, i) =>
      filled("BAND" + i, i + 1)
    );
    const copy = filled("COPIA");
    copy.cells.Q14.raw = 920;
    const p = parseStandardWorkbook({
      ...book,
      sheets: [copy, ...sheets.reverse()],
    })!;
    expect(p.items.filter(i => i.model)).toHaveLength(21);
    expect(p.items[0].model?.righe[1].lunghezza).toBe(920);
    expect(p.items[1].model?.righe[1].lunghezza).toBe(100);
  });
  it("calcola senza arrotondare, preserva zero e ignora risultati alterati", () => {
    for (const rule of ["MAX", "VOCE"]) {
      const s = filled("BAND");
      s.cells.B10.raw = rule;
      Object.assign(s.cells.E4, { cellType: "n", cached: 12345 });
      const i = parseStandardWorkbook({ ...book, sheets: [s] })!.items[0];
      const m = i.model!,
        cost =
          0.0768 +
          ((100 * 35 * 3 * 7850) / 1e9) * 2 * 1.3 +
          (0.32 * 2) / 10 +
          0.2 * 0.42 +
          150 / 100 +
          0.123 * 0.7;
      expect(m.costo_standard).toBeCloseTo(cost, 12);
      expect(m.prezzo_minimo).toBeCloseTo((cost * 1.75) / 0.8, 12);
      expect(m.simulazioni.map(l => l.attrezzaggio_pz)).toEqual(
        rule === "MAX" ? [0.0768, 0.0384, 0.0192] : [0.0768, 0.0768, 0.0768]
      );
      expect(i.warnings.join(" ")).toContain("12345");
    }
    expect(
      mapSheet(
        { name: "A", values: { ...values, B7: 0, B8: 0, B9: 0, M13: 0 } },
        book
      ).errors
    ).toEqual([]);
  });
  it("segnala codici, versione, celle obbligatorie, formule e unità", () => {
    const a = filled("BAND"),
      b = filled("band");
    const broken = filled("BAD");
    broken.cells.B1.raw = 777;
    const c = filled("ERR");
    delete c.cells.B7;
    c.cells.G14.formula = "1+1";
    c.cells.F16.raw = "€/m";
    const p = parseStandardWorkbook({
      ...book,
      sheets: [
        broken,
        a,
        b,
        c,
        filled("DA_RINOMINARE_04"),
        { ...book.sheets[5], name: "VUOTO" },
      ],
    })!;
    expect(p.errors.join()).toContain("BAD · B1");
    expect(p.items.every(i => !i.model)).toBe(true);
    for (const t of [
      "Codice duplicato",
      "ERR · B7",
      "ERR · G14",
      "ERR · F16",
      "Rinomina",
      "VUOTO · B3",
    ])
      expect(p.items.flatMap(i => i.errors).join()).toContain(t);
  });
  it("mantiene il percorso storico", () => {
    for (const sample of [legacyKgMinWorkbook(), f3Workbook()]) {
      expect(parseStandardWorkbook(sample)).toBeUndefined();
      expect(extractCycleWorkbook(sample).products.length).toBeGreaterThan(0);
    }
  });
});
