import {
  emptyCicloEditorModel,
  emptyRiga,
  CATEGORIE_RIGA,
} from "../types/cycle";
import {
  RAW_MATERIALS,
  RAW_GEOMETRIES,
  rawMaterialCalculation,
} from "./cycle-raw-material";
import { ricalcolaCiclo } from "./cycle-calculator";

export const schema = "ddcost.standard.xlsx";
export const version = 2;
export type Source = { fileName: string; sha256: string };
export type SheetInput = {
  name: string;
  values: Record<string, string | number>;
};
export const labels: Record<string, string> = {
  B3: "Descrizione articolo",
  B4: "Cliente",
  B5: "Note generali",
  B6: "Lotto base",
  B7: "Costo lavoro €/min",
  B8: "Spese generali",
  B9: "Margine sul prezzo",
  B10: "Ripartizione setup",
};
export const columns: Record<string, string> = {
  A: "Categoria",
  B: "Codice voce",
  C: "Descrizione voce",
  D: "Includi",
  E: "Quantità",
  F: "Unità",
  G: "Tariffa €",
  I: "Produttività pz/min",
  J: "Pezzi/conf",
  K: "Min/conf",
  L: "Setup min",
  M: "Lotto voce pz",
  N: "Peso manuale kg",
  O: "Materiale",
  P: "Forma",
  Q: "Lunghezza mm",
  R: "Larghezza mm",
  S: "Spessore mm",
  T: "Ø esterno mm",
  U: "Ø interno mm",
  V: "Fornitore",
  W: "Note voce",
};
export const slots = ["D5", "D6", "D7", "D8", "D9", "D10"];
export const inputs = new Map(Object.entries(labels));
for (const a of slots) inputs.set(a, "Lotto alternativo");
for (let n = 13; n <= 52; n++)
  for (const [c, l] of Object.entries(columns)) inputs.set(c + n, l);
export const keyFor = (code: string) => code.trim().toUpperCase();
export const placeholder = (s: string) => /^DA_RINOMINARE_\d+$/i.test(s);

export function mapSheet({ name, values: v }: SheetInput, source: Source) {
  const errors: string[] = [];
  const fail = (a: string, how: string) => {
    errors.push(
      name +
        " · " +
        a +
        " · " +
        (inputs.get(a) ?? "Codice articolo") +
        " — " +
        how
    );
  };
  if (placeholder(name))
    fail("Scheda", "Rinomina il foglio compilato con il codice articolo.");
  else if (
    !name.trim() ||
    name.trim() !== name ||
    name.length > 31 ||
    /[:\\/?*\[\]\x00-\x1f]|^'|'$|^history$/i.test(name)
  )
    fail(
      "Scheda",
      "Usa il codice esatto, massimo 31 caratteri, senza spazi esterni o caratteri vietati da Excel. Per codici non rappresentabili usa l’editor."
    );
  for (const a of Object.keys(v))
    if (!inputs.has(a))
      fail(a, "Cella fuori modello. Usa solo gli input previsti.");
  const filled = (a: string) => v[a] !== undefined && v[a] !== "";
  function str(a: string, required = false, max = 500) {
    if (!filled(a) && !required) return "";
    const x = v[a];
    if (typeof x !== "string" || !x.trim() || x.length > max) {
      fail(
        a,
        "Inserisci testo da 1 a " +
          max +
          " caratteri. Usa il formato Testo anche per i codici numerici."
      );
      return "";
    }
    return x;
  }
  function choice<T extends string>(a: string, choices: readonly T[]): T {
    if (!choices.includes(v[a] as T)) {
      fail(a, "Scegli " + choices.join(" / ") + ".");
      return choices[0];
    }
    return v[a] as T;
  }
  function num(
    a: string,
    kind: "positive" | "nonnegative" | "integer" | "lot" = "positive",
    optional = false
  ) {
    if (optional && !filled(a)) return 0;
    const x = v[a],
      integer = kind === "integer" || kind === "lot",
      zero = kind === "nonnegative" || kind === "lot";
    if (
      typeof x !== "number" ||
      !Number.isFinite(x) ||
      x < 0 ||
      (!zero && x === 0) ||
      (integer && !Number.isSafeInteger(x))
    ) {
      fail(
        a,
        "Inserisci un " +
          (integer ? "intero" : "numero") +
          (zero ? " maggiore o uguale a zero." : " maggiore di zero.")
      );
      return 0;
    }
    return x;
  }
  function forbid(a: string) {
    if (filled(a)) fail(a, "Lascia vuoto per questa categoria, unità o forma.");
  }
  const m = emptyCicloEditorModel();
  m.codice = name;
  m.descrizione = str("B3", true);
  m.cliente = str("B4", false, 255);
  m.note_generali = str("B5", false, 4000);
  m.lotto = String(num("B6", "integer"));
  m.costo_lavoro_min = num("B7", "nonnegative");
  m.ricarico_spese = num("B8", "nonnegative");
  m.margine_minimo = num("B9", "nonnegative");
  if (m.margine_minimo >= 1)
    fail("B9", "Inserisci una percentuale inferiore al 100%, ad esempio 20%.");
  const rule = choice("B10", ["MAX", "VOCE"] as const);
  m._extra = {
    setup_lot_mode: rule === "VOCE" ? "row" : "max",
    origine_import_excel: true,
    foglio_importato: name,
    template_importazione: schema + "/" + version,
    provenienza_import_excel_standard: {
      schema,
      version,
      ...source,
      foglio: name,
      setupRule: rule,
    },
  };
  m.lotti_personalizzati = [];
  for (const a of slots.filter(filled)) {
    const lot = num(a, "integer");
    if (m.lotti_personalizzati.includes(lot))
      fail(a, "Indica un lotto alternativo diverso dagli altri.");
    m.lotti_personalizzati.push(lot);
  }
  if (!m.lotti_personalizzati.length) m.lotti_personalizzati = undefined;
  const rows: number[] = [];
  for (let n = 13; n <= 52; n++) {
    if (!Object.keys(columns).some(c => filled(c + n))) continue;
    rows.push(n);
    const r = emptyRiga();
    r.categoria = choice("A" + n, CATEGORIE_RIGA);
    r.codice_articolo = str("B" + n);
    r.descrizione = str("C" + n, true);
    r.considera = choice("D" + n, ["SI", "NO"]) === "SI";
    r.nr_componenti = num("E" + n);
    r.fornitore = str("V" + n);
    r.note = str("W" + n, false, 4000);
    const internal = r.categoria === "LAVORAZIONE INTERNA",
      tool = r.categoria === "SPESA ATTREZZATURA DEDICATA",
      raw = r.categoria === "MATERIA PRIMA DA TRASFORMARE",
      weight = r.categoria.endsWith("A PESO");
    const unit = choice(
      "F" + n,
      internal
        ? ["pz/min", "min/conf"]
        : tool
          ? ["€/lotto"]
          : weight
            ? ["€/kg"]
            : raw
              ? ["€/kg", "€/m"]
              : ["€/pz"]
    );
    const allowed = new Set("ABCDEFVW");
    const allow = (keys: string) => {
      for (const k of keys) allowed.add(k);
    };
    if (!internal) {
      allow("G");
      r.costo_unitario = num("G" + n, "nonnegative");
    }
    if (internal) {
      allow("LM");
      r.attrezzaggio_min = num("L" + n, "nonnegative", true);
      r.lotto_voce = num("M" + n, "lot", true);
      if (unit === "min/conf") {
        allow("JK");
        r.confezionamento = true;
        r.quantita_per_conf = num("J" + n, "integer");
        r.tempo_confezionamento_min = num("K" + n);
      } else {
        allow("I");
        r.colpi_min = num("I" + n, "nonnegative");
        if (!r.colpi_min && !r.attrezzaggio_min)
          fail(
            "I" + n,
            "Indica pezzi/min positivi oppure 0 con minuti di setup in L."
          );
      }
    }
    if ((tool || r.confezionamento) && r.nr_componenti !== 1)
      fail("E" + n, "Inserisci 1 per confezionamento o costo fisso.");
    if (weight) {
      allow("N");
      r.peso_kg = num("N" + n);
    }
    if (raw) {
      allow("NOPQ");
      const manual = filled("N" + n);
      r.materia_prima_versione = 2;
      r.unita_costo_materiale = unit === "€/m" ? "m" : "kg";
      r.peso_modalita = manual ? "manuale" : "automatico";
      if (manual) r.peso_kg = num("N" + n);
      if (!manual || filled("O" + n)) {
        const id = choice(
            "O" + n,
            RAW_MATERIALS.map(x => x.id)
          ),
          mat = RAW_MATERIALS.find(x => x.id === id)!;
        r.materiale_id = id;
        r.tipo_materiale = mat.label;
        r.densita_kg_m3 = mat.density;
      }
      r.lunghezza = num("Q" + n, "positive", manual && unit !== "€/m");
      if (!manual || filled("P" + n)) {
        const shape = choice(
          "P" + n,
          RAW_GEOMETRIES.map(x => x.id)
        );
        r.geometria_materia_prima = shape;
        r.tipo_materia_prima = RAW_GEOMETRIES.find(x => x.id === shape)!.label;
        if (shape === "piatto" || shape === "nastro") {
          allow("RS");
          r.larghezza = num("R" + n, "positive", manual);
          r.spessore = num("S" + n, "positive", manual);
        } else {
          allow("T");
          r.diametro = num("T" + n, "positive", manual);
          if (shape === "tubo") {
            allow("U");
            r.diametro_interno = num("U" + n, "positive", manual);
            if (r.diametro_interno && r.diametro_interno >= r.diametro)
              fail(
                "U" + n,
                "Usa un diametro interno inferiore a quello esterno."
              );
          }
        }
      }
      const calc = rawMaterialCalculation(r);
      if (calc.errors.length) fail("N" + n, calc.errors.join(" "));
      if (!manual && calc.weightKg) r.peso_kg = calc.weightKg;
    }
    for (const c of Object.keys(columns)) if (!allowed.has(c)) forbid(c + n);
    m.righe.push(r);
  }
  if (!m.righe.length)
    fail("A13", "Compila almeno una voce nelle righe 13–52.");
  if (errors.length) return { errors, rows, model: undefined };
  const model = ricalcolaCiclo(m);
  for (const s of [model, ...model.simulazioni]) {
    if (
      [s.costo_standard, s.full_cost, s.prezzo_minimo].some(
        x => !Number.isFinite(x) || x >= 1e12
      )
    ) {
      fail(
        "B6",
        "Importo fuori scala al lotto " +
          s.lotto +
          ". Controlla quantità, unità e tariffe."
      );
      return { errors, rows, model: undefined };
    }
  }
  return { model, rows, errors };
}
