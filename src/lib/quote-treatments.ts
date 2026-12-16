import type { Product, QuoteDocument } from "./quote-calculation";
import { isNaturalTemporaryCode } from "./ral-pricing";
import { isFixedPrice } from "./quote-series";

export const NO_TREATABLE_PRODUCTS =
  "Tutti i prodotti da lavorare sono grezzi. Azzera il costo globale dei trattamenti oppure scegli i costi per prodotto.";

export function sharedTreatmentPlan(doc: QuoteDocument) {
  const active = Number(doc.costi_comuni_versione) >= 2 && doc.trattamenti_modalita === "globale";
  const rows: Product[] = active && Array.isArray(doc.prodotti)
    ? doc.prodotti.filter((p:Product) => p && !isFixedPrice(p)) : [];
  const eligible = rows.filter(p => !isNaturalTemporaryCode(p.codice));
  const pieces = eligible.reduce((n,p) => n + Number(p.quantita ?? 0), 0);
  const total = rows.length ? Number(doc.trattamenti_totale_euro ?? 0) : 0;
  const unit = pieces > 0 ? total / pieces : 0;
  return {
    active, total, pieces, unit,
    error: total > 0 && !eligible.length ? NO_TREATABLE_PRODUCTS : null,
    forProduct: (p: Product) => isFixedPrice(p) || isNaturalTemporaryCode(p.codice) ? 0 : unit,
  };
}

// Preserve the saved amounts in read-only mode. On editing, refresh documents
// calculated by clients that spread a global cost over raw articles too.
export function treatmentRefreshNeeded(doc: QuoteDocument) {
  const plan = sharedTreatmentPlan(doc);
  if (!plan.active || !plan.total) return false;
  return Boolean(plan.error || doc.prodotti.some((p:Product) =>
    !isFixedPrice(p) && isNaturalTemporaryCode(p.codice) &&
    (Number(p.trattamenti_globali_cad) !== 0 || Number(p.trattamenti_tot) !== 0)));
}

export function naturalTreatmentMessage(index:number) {
  return `Hai un codice grezzo e un costo per trattamenti imputato nel prodotto nr. ${index+1}. Confermi?`;
}
