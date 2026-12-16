import { CATEGORIE_RIGA, emptyCicloEditorModel, emptyRiga, type CicloEditorModel } from "../types/cycle";
import type { SheetEvidence, WorkbookEvidence } from "../types/excel-import";
import { ricalcolaCiclo, stimaPesoDaDimensioni } from "./cycle-calculator";
import { RAW_GEOMETRIES, RAW_MATERIALS, finalizeRawMaterialRow } from "./cycle-raw-material";

export const standardCycleTemplateUrl = `${import.meta.env.BASE_URL}templates/DDCost_Template_Cicli_Standard.xlsx`;
const ARTICOLI = ["ID ciclo","Codice articolo","Descrizione","Cliente","Lotto base","Lavoro €/min","Spese generali","Margine su prezzo","Regola setup","Lotto 1","Lotto 2","Lotto 3","Lotto 4","Lotto 5","Lotto 6","Note"];
const VOCI = ["ID ciclo","Categoria DDCost","Descrizione voce","N. componenti","Tariffa €/UM","Peso manuale kg","Materiale","Geometria","Lunghezza mm","Larghezza mm","Spessore mm","Ø esterno mm","Ø interno mm","Unità materiale","Pezzi/min","Pezzi/conf.","Min/conf.","Setup min","Lotto voce","Includi","Fornitore","Codice voce"];
const col = (index: number) => String.fromCharCode(66 + index);
function rows(sheet: SheetEvidence, headers: string[], lastRow: number): number[] {
  for (const [i, header] of headers.entries()) {
    if (sheet.cells[`${col(i)}7`]?.raw !== header)
      throw Error(`${sheet.name}!${col(i)}7: attesa intestazione «${header}» del modello DDCost.`);
  }
  const data = Object.values(sheet.cells).filter(c => c.row >= 8 && c.column >= 2 && c.column <= headers.length + 1);
  const extra = data.find(c => c.row > lastRow);
  if (extra) throw Error(`${sheet.name}!${extra.address}: riga fuori dall'area del modello (ultima riga ${lastRow}).`);
  return [...new Set(data.filter(c => c.formula || c.error || (c.raw != null && c.raw !== "")).map(c => c.row))].sort((a,b) => a-b);
}

function fields(sheet: SheetEvidence, row: number) {
  function fail(at: string, message: string): never { throw Error(`${sheet.name}!${at}${row}: ${message}`); }
  function raw(at: string) {
    const cell = sheet.cells[`${at}${row}`];
    if (cell?.formula || cell?.error) fail(at, "inserisci un valore, non una formula o un errore Excel.");
    return cell?.raw;
  }
  const has = (at: string) => raw(at) != null && raw(at) !== "";
  function str(at: string, required = false, identifier = false) {
    const v = raw(at);
    if (!has(at)) {
      if (required) fail(at, "valore mancante.");
      return "";
    }
    if (typeof v !== "string") {
      if (identifier) fail(at, "inserisci il codice come testo per non perdere eventuali zeri iniziali.");
      fail(at, "inserisci un testo.");
    }
    const s = v.trim();
    if (required && !s) fail(at, "valore mancante.");
    return s;
  }
  function num(at: string, required = false, positive = false, integer = false) {
    const v = raw(at);
    if (!has(at) && !required) return 0;
    if (typeof v !== "number" || !Number.isFinite(v) || (positive ? v <= 0 : v < 0) || (integer && !Number.isSafeInteger(v)))
      fail(at, `inserisci un numero ${integer ? "intero " : ""}${positive ? "maggiore di zero" : "non negativo"}.`);
    return v;
  }
  return { fail, has, str, num };
}

export function importStandardCycleModels(book: WorkbookEvidence): { id: string; model: CicloEditorModel }[] {
  const sheet = (name: string) => {
    const found = book.sheets.find(s => s.name === name && !s.hidden);
    if (!found) throw Error(`Manca il foglio visibile «${name}» del modello DDCost.`);
    return found;
  };
  const articles = sheet("Articoli"), entries = sheet("Voci del ciclo");
  const map = new Map<string, { id: string; model: CicloEditorModel; fixed: boolean }>();
  for (const row of rows(articles, ARTICOLI, 32)) {
    const f = fields(articles, row);
    const id = f.str("B", true, true);
    if (map.has(id.toUpperCase())) f.fail("B", "ID ciclo duplicato.");
    const code = f.str("C", true, true);
    if (id.toUpperCase() === "DEMO01" || code.toUpperCase() === "DEMO-001") f.fail("B", "sostituisci o elimina l'articolo dimostrativo e le sue voci.");
    const rule = f.str("J", true).toUpperCase();
    if (rule !== "MAX" && rule !== "VOCE") f.fail("J", "usa MAX o VOCE.");
    const margin = f.num("I", true);
    if (margin >= 1) f.fail("I", "inserisci una percentuale inferiore al 100%.");
    const model = Object.assign(emptyCicloEditorModel(), {
      codice: code, descrizione: f.str("D", true), cliente: f.str("E"),
      lotto: String(f.num("F", true, true, true)), costo_lavoro_min: f.num("G", true),
      ricarico_spese: f.num("H", true), margine_minimo: margin, note_generali: f.str("Q"),
      lotti_personalizzati: [..."KLMNOP"].filter(c => f.has(c)).map(c => f.num(c, true, true, true)),
      _extra: { origine_import_excel:true, foglio_importato:"Articoli, Voci del ciclo", template_importazione:"ddcost.standard.xlsx/1",
        provenienza_import_excel_standard:{schema:"ddcost.standard.xlsx/1", fileName:book.fileName, sha256:book.sha256, id, row, setupRule:rule} }
    });
    map.set(id.toUpperCase(), { id, model, fixed: rule === "VOCE" });
  }
  if (!map.size) throw Error("Articoli: aggiungi almeno un ciclo.");
  for (const row of rows(entries, VOCI, 187)) {
    const f = fields(entries, row);
    const id = f.str("B", true, true);
    const target = map.get(id.toUpperCase());
    if (!target) throw Error(`Voci del ciclo!B${row}: ID ciclo assente in Articoli.`);
    const category = CATEGORIE_RIGA.find(c => c === f.str("C", true).toUpperCase());
    if (!category) throw Error(`Voci del ciclo!C${row}: categoria non riconosciuta.`);
    const include = f.str("U").toUpperCase();
    if (include && include !== "SI" && include !== "NO") f.fail("U", "usa SI o NO.");
    const r = emptyRiga();
    r.categoria = category;
    r.considera = include !== "NO" && (category !== "SPESA ATTREZZATURA DEDICATA" || include === "SI");
    r.descrizione = f.str("D", true);
    const internal = category === "LAVORAZIONE INTERNA";
    const packaging = f.has("Q") || f.has("R");
    const dedicated = category === "SPESA ATTREZZATURA DEDICATA";
    const raw = category === "MATERIA PRIMA DA TRASFORMARE";
    const byWeight = category.endsWith(" A PESO");
    r.nr_componenti = f.has("E") ? f.num("E", true, true) : r.considera && !dedicated && !packaging ? f.num("E", true, true) : 1;
    r.costo_unitario = f.num("F", r.considera && !internal);
    r.peso_kg = f.num("G"); r.lunghezza = f.num("J"); r.larghezza = f.num("K"); r.spessore = f.num("L");
    r.diametro = f.num("M"); r.diametro_interno = f.num("N");
    r.colpi_min = f.num("P", r.considera && internal && !packaging, r.considera && internal && !packaging);
    r.quantita_per_conf = f.num("Q", r.considera && packaging, r.considera && packaging, true);
    r.tempo_confezionamento_min = f.num("R", r.considera && packaging, r.considera && packaging);
    if (packaging && (!internal || f.has("P"))) f.fail("Q", "indica il confezionamento solo per lavorazioni interne, senza pezzi/min.");
    r.confezionamento = packaging;
    r.attrezzaggio_min = f.num("S", r.considera && internal); r.lotto_voce = f.num("T", false, false, true);
    if (target.fixed && internal) r.setup_lot_rule = "row";
    r.fornitore = f.str("V"); r.codice_articolo = f.str("W",false,true);
    const material = f.str("H").toLowerCase(), geometry = f.str("I").toLowerCase(), unit = f.str("O").toLowerCase();
    if (material && !RAW_MATERIALS.some(m => m.id === material)) f.fail("H", "materiale non riconosciuto.");
    if (geometry && !RAW_GEOMETRIES.some(g => g.id === geometry)) f.fail("I", "geometria non riconosciuta.");
    if (unit && unit !== "kg" && unit !== "m") f.fail("O", "usa kg o m.");
    r.materiale_id = RAW_MATERIALS.find(m => m.id === material)?.id;
    r.tipo_materiale = RAW_MATERIALS.find(m => m.id === material)?.label ?? "";
    r.geometria_materia_prima = RAW_GEOMETRIES.find(g => g.id === geometry)?.id;
    r.tipo_materia_prima = RAW_GEOMETRIES.find(g => g.id === geometry)?.label ?? "";
    if (unit === "kg" || unit === "m") r.unita_costo_materiale = unit;
    if (raw) {
      r.materia_prima_versione = 2;
      r.peso_modalita = r.peso_kg > 0 ? "manuale" : "automatico";
    }
    if (r.considera && byWeight && r.peso_kg <= 0 && stimaPesoDaDimensioni(r) <= 0) f.fail("G", "inserisci peso o dimensioni valide per la lavorazione a peso.");
    if (r.considera && raw) {
      try { Object.assign(r, finalizeRawMaterialRow(r)); }
      catch (error) { f.fail("G", error instanceof Error ? error.message : "materia prima non valida."); }
    }
    target.model.righe.push(r);
  }
  return [...map.values()].map(({id,model}) => {
    if (!model.righe.length) throw Error(`Voci del ciclo: nessuna voce per ${id}.`);
    const calculated = ricalcolaCiclo(model);
    if (![calculated.costo_standard, calculated.full_cost, calculated.prezzo_minimo, ...calculated.simulazioni.flatMap(s=>[s.costo_standard,s.full_cost,s.prezzo_minimo])].every(Number.isFinite))
      throw Error(`Articoli: costo o prezzo non valido per ${id}.`);
    return {id,model:calculated};
  });
}
