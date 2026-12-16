import type { SheetEvidence, WorkbookEvidence } from "../types/excel-import";
import {
  calcolaCostoRiga,
  cycleSetupMode,
  calcolaAttrezzaggioPerPezzo,
} from "./cycle-calculator";
import {
  inputs,
  keyFor,
  mapSheet,
  placeholder,
  schema,
  version,
  slots,
  columns,
  labels,
  type SheetInput,
} from "./standard-cycle-input";
import { SSF } from "xlsx";

export const tolerance = 1e-8;
export function parseStandardWorkbook(book: WorkbookEvidence) {
  const sheets = book.sheets;
  if (
    !sheets.some(
      s =>
        s.cells.A1?.raw === schema ||
        (placeholder(s.name) && s.cells.C1?.raw === "CICLO") ||
        (s.cells.A12?.raw === "Categoria" &&
          s.cells.C1?.raw === "CICLO" &&
          s.cells.A10?.raw === "Ripartizione setup")
    )
  )
    return;
  const source = { fileName: book.fileName, sha256: book.sha256 };
  const errors: string[] = [];
  const products: SheetEvidence[] = [];
  for (const s of sheets) {
    const c = s.cells;
    const fail = (a: string, reason: string) =>
      errors.push(s.name + " · " + a + " · " + reason);
    if (c.A1?.raw !== schema || c.A1.formula)
      fail(
        "A1",
        "Schema non riconosciuto. Usa esclusivamente fogli del modello DDCost v2."
      );
    else if (c.B1?.raw !== version || c.B1.formula)
      fail("B1", "Versione non supportata. Scarica il modello v2.");
    else if (c.C1?.raw === "CICLO" && !c.C1.formula) products.push(s);
    else if (
      c.C1?.raw !== "GUIDA" ||
      c.C1.formula ||
      c.A12?.raw === "Categoria"
    )
      fail(
        "C1",
        "Marcatore della scheda non valido. Ripristina la scheda originale."
      );
  }
  const counts = new Map<string, number>();
  for (const s of products)
    counts.set(keyFor(s.name), (counts.get(keyFor(s.name)) ?? 0) + 1);
  const items = products.flatMap(s => {
    const c = s.cells;
    const input: SheetInput = { name: s.name, values: {} };
    const problems: string[] = [],
      warnings: string[] = [];
    const fail = (a: string, field: string, msg: string) =>
      problems.push(s.name + " · " + a + " · " + field + " — " + msg);
    for (const [a, field] of inputs) {
      const cell = c[a];
      if (!cell) continue;
      if (cell.formula !== undefined || cell.error || cell.mergedRange) {
        fail(
          a,
          field,
          "Inserisci un valore diretto in una cella singola, senza formule o errori."
        );
        continue;
      }
      if (cell.raw === null || cell.raw === "") continue;
      if (
        typeof cell.raw === "number" &&
        typeof cell.numberFormat === "string" &&
        (SSF.is_date(cell.numberFormat) ||
          (!["B8", "B9"].includes(a) && cell.numberFormat.includes("%")))
      ) {
        fail(
          a,
          field,
          "Usa il formato numerico previsto, senza date o percentuali."
        );
        continue;
      }
      if (
        a === "B8" &&
        typeof cell.raw === "number" &&
        cell.raw > 1 &&
        !String(cell.numberFormat).includes("%")
      ) {
        fail(
          a,
          field,
          "Usa il formato percentuale. Per il 75% inserisci 75% oppure 0,75."
        );
        continue;
      }
      if (typeof cell.raw === "number" || typeof cell.raw === "string")
        input.values[a] = cell.raw;
      else fail(a, field, "Inserisci il testo o numero richiesto.");
    }
    for (const [a, field] of Object.entries(labels)) {
      const addr = a.replace("B", "A");
      if (c[addr]?.raw !== field.replace(" €/min", "") || c[addr]?.formula)
        fail(
          addr,
          field,
          "Ripristina l’intestazione e la posizione dei parametri del modello."
        );
    }
    for (const [col, field] of Object.entries(columns)) {
      const header = c[col + "12"];
      if (String(header?.raw).replace(/\s+/g, " ") !== field || header?.formula)
        fail(
          col + "12",
          field,
          "Intestazione spostata o alterata. Ripristina le colonne del modello."
        );
    }
    for (const cell of Object.values(c)) {
      if (
        cell.row > 52 ||
        cell.column > 33 ||
        (cell.row >= 13 &&
          cell.column > 23 &&
          !cell.formula &&
          cell.raw !== null &&
          cell.raw !== "")
      ) {
        fail(
          cell.address,
          "Fuori area",
          "Sposta i dati nelle righe 13–52 e nelle colonne di input."
        );
        break;
      }
    }
    if ((counts.get(keyFor(s.name)) ?? 0) > 1)
      fail(
        "Scheda",
        "Codice duplicato",
        "Usa un codice univoco anche ignorando maiuscole e spazi."
      );
    if (
      placeholder(s.name) &&
      !problems.length &&
      !Object.keys(input.values).length
    )
      return [];
    const { model, rows, errors: issues } = mapSheet(input, source);
    problems.push(...issues);
    let compared = 0,
      missing = 0;
    if (model && !problems.length) {
      const compare = (a: string, label: string, value: number) => {
        const cell = c[a];
        if (cell?.error) {
          warnings.push(
            a + " · " + label + " — errore Excel. Controlla la formula."
          );
          return;
        }
        if (cell?.cellType !== "n" || typeof cell.cached !== "number") {
          missing++;
          return;
        }
        compared++;
        if (Math.abs(value - cell.cached) > tolerance)
          warnings.push(
            a +
              " · " +
              label +
              " — Excel " +
              cell.cached +
              " €, DDCost " +
              value +
              " €. Verifica gli input e ricalcola il file."
          );
      };
      const mode = cycleSetupMode(model);
      rows.forEach((r, i) =>
        compare(
          "H" + r,
          "Costo voce",
          calcolaCostoRiga(
            model.righe[i],
            model.costo_lavoro_min,
            model.lotto,
            mode
          )
        )
      );
      const lots = ["D4", ...slots.filter(a => input.values[a] !== undefined)];
      lots.forEach((slot, i) => {
        const calc = i === 0 ? model : model.simulazioni[i - 1],
          n = slot.slice(1);
        compare("E" + n, "Industriale", calc.costo_standard);
        compare("F" + n, "Full cost", calc.full_cost);
        compare("G" + n, "Prezzo minimo", calc.prezzo_minimo);
        compare(
          "H" + n,
          "Setup",
          calcolaAttrezzaggioPerPezzo(model, Number(calc.lotto), mode)
        );
      });
      if (missing)
        warnings.push(
          missing +
            " risultati senza valore Excel confrontabile. Ricalcola e salva in Excel per confrontarli."
        );
    }
    return [
      {
        input,
        model: problems.length ? undefined : model,
        errors: problems,
        warnings,
        compared,
      },
    ];
  });
  if (!items.length && !errors.length)
    errors.push(
      "Nessuna scheda compilata. Rinomina un foglio e inserisci i dati da B3 e le voci dalla riga 13."
    );
  return { kind: "standard-v2" as const, source, items, errors };
}
export type StandardWorkbook = NonNullable<
  ReturnType<typeof parseStandardWorkbook>
>;
