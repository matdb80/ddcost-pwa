import type { Product, QuoteDocument } from "./quote-calculation";
import { isFixedPrice } from "./quote-series";

export type BalanceGroup = {
  id: string;
  name: string;
  ids: string[];
  mode: "setup" | "order" | "manual";
  increment: "euro" | "percent" | "custom";
  step: number;
  steps: number[];
  prices: Record<string, number>;
};

export const balanceGroups = (doc: QuoteDocument): BalanceGroup[] => doc.riequilibrio_gruppi ?? [];
export const groupFor = (doc: QuoteDocument, p: Product) =>
  balanceGroups(doc).find(group => group.ids.includes(p._rowId));
export const family = (p: Product) => String(p.gruppo_merceologico ?? "").trim().toLocaleLowerCase("it");
export function exclusion(p: Product) {
  if (isFixedPrice(p)) return "Serie o forfait";
  if (p.quadrabile === false) return "Prezzo bloccato";
  if (p.prezzo_manuale != null && p.prezzo_manuale !== "") return "Prezzo manuale di riga";
  return "";
}

const sum = (rows: Product[], value: (row: Product, i: number) => number) =>
  rows.reduce((total, row, i) => total + value(row, i), 0);
const quantity = (row: Product) => Number(row.quantita);
const amount = (row: Product) => Number(row.totale);
const tolerance = 1e-7;

function proposal(group: BalanceGroup, rows: Product[], target: number): number[] {
  const count = sum(rows, quantity);
  if (group.mode === "setup") {
    // Pool the selling value of setup, including each row's own expenses and margin.
    const setup = rows.map(p => p.attrezzaggi_tot * (1 + Number(p.ricarico_spese || 0)) / (1 - Number(p.margine || 0)));
    const share = (setup.reduce((a,b) => a+b, 0) + target - sum(rows, amount)) / count;
    return rows.map((p,i) => (amount(p) - setup[i]) / quantity(p) + share);
  }
  if (group.mode === "order") {
    // Price i = base * multiplier[i] + offset[i]. Solve for the weighted base.
    let multiplier = 1, offset = 0;
    const terms = rows.map((_, i) => {
      if (i) {
        const step = group.increment === "custom" ? group.steps[i-1] ?? group.step : group.step;
        if (!(step > 0) || !Number.isFinite(step)) throw new Error("Indica un incremento maggiore di zero.");
        if (group.increment === "percent") multiplier *= 1 + step / 100;
        else offset += step;
      }
      return {multiplier, offset};
    });
    const base = (target - sum(rows, (p,i) => quantity(p)*terms[i].offset)) /
      sum(rows, (p,i) => quantity(p)*terms[i].multiplier);
    return terms.map(t => base*t.multiplier + t.offset);
  }
  if (group.mode !== "manual") throw new Error("Modalità di riequilibrio non valida.");
  const fixed = (p: Product) => group.prices[p._rowId];
  const free = rows.filter(p => fixed(p) == null);
  const residual = target - sum(rows, p => quantity(p)*(fixed(p) ?? 0));
  if (residual < -tolerance) throw new Error("I prezzi impostati superano il totale del gruppo.");
  if (!free.length && residual > tolerance) throw new Error("Lascia almeno un prezzo libero per distribuire la differenza.");
  const weight = sum(free, amount), pieces = sum(free, quantity);
  return rows.map(p => fixed(p) ?? (weight > 0 ? p.prezzo_netto_unitario*residual/weight : residual/pieces));
}

/** Mutates only the calculated clone, before RAL and list prices. Never changes production costs. */
export function applyBalance(doc: QuoteDocument, difference: number) {
  const groups = balanceGroups(doc);
  const recipient = doc.riequilibrio_destinatario ?? groups[0]?.id;
  const byId = new Map<string, Product>();
  for (const p of doc.prodotti) {
    if (!p._rowId) continue;
    if (byId.has(p._rowId)) throw new Error("Identificativo di prodotto duplicato.");
    byId.set(p._rowId, p);
  }
  if (!groups.some(g => g.id === recipient) || new Set(groups.map(g => g.id)).size !== groups.length)
    throw new Error("Controlla il gruppo a cui attribuire la differenza.");
  const used = new Set<string>();
  for (const g of groups) {
    if (g.ids.length < 2) throw new Error("Seleziona almeno due prodotti per gruppo.");
    const rows = g.ids.map(id => {
      const row = byId.get(id);
      if (!row || exclusion(row)) throw new Error("Controlla i prodotti inclusi nel gruppo " + g.name + ".");
      if (used.has(id)) throw new Error("Una riga può appartenere a un solo gruppo.");
      used.add(id);
      return row;
    });
    if (new Set(rows.map(family).filter(Boolean)).size > 1)
      throw new Error("Seleziona prodotti della stessa famiglia per " + g.name + ".");
    const target = sum(rows, amount) + (g.id === recipient ? difference : 0);
    const prices = proposal(g, rows, target);
    rows.forEach((p,i) => {
      if (!Number.isFinite(prices[i]) || prices[i] < -tolerance)
        throw new Error("Prezzo negativo o non valido in " + g.name + ". Controlla incrementi e totale.");
      p.prezzo_netto_unitario_finale = Math.max(0, prices[i]);
      p.rettifica_unitaria = p.prezzo_netto_unitario_finale - p.prezzo_vendita_pre_quadratura;
      p.totale_finale = p.prezzo_netto_unitario_finale * quantity(p);
    });
    if (Math.abs(sum(rows,p => p.totale_finale) - target) > tolerance)
      throw new Error("Il totale del gruppo non coincide con quello richiesto.");
  }
}

// Preserve the quoted line value when a recurring unit price needs extra digits.
export function commercialUnit(doc: QuoteDocument, p: Product, net: number, locale: string) {
  const minimum = doc.ral_riepilogo ? 4 : 2;
  let digits = minimum;
  if (groupFor(doc, p)) {
    const cents = (unit: number) => Math.round(unit * Number(p.quantita) * 100);
    while (digits < 10 && cents(Number(net.toFixed(digits))) !== cents(net)) digits++;
  }
  return net.toLocaleString(locale, {minimumFractionDigits:minimum, maximumFractionDigits:digits});
}
