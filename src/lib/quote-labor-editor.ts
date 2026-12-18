import type {Product, QuoteDocument} from "./quote-calculation";
import {isFixedPrice} from "./quote-series";

// Historical per-piece durations have a different unit. Keep their explicit conversion.
export function singleLaborRow(doc:QuoteDocument):Product|undefined {
  if(!(Number(doc.costi_comuni_versione)>=3) || doc.lavoro_modalita==="per_pezzo")return;
  const rows=(doc.prodotti as Product[]).filter(p=>!isFixedPrice(p));
  return rows.length===1 ? rows[0] : undefined;
}

export function singleLaborHours(doc:QuoteDocument,row:Product):number {
  return Number((doc.lavoro_modalita==="complessivo" ? doc.lavoro_ore_totali : row.lavoro_h) ?? 0);
}

/** Reading an old quote never writes it. On edit/save, mirror the economically active
 * value, including zero, without rounding allocations or touching fixed-price rows. */
export function alignSingleLabor(doc:QuoteDocument,editedHours?:number):QuoteDocument {
  const row=singleLaborRow(doc);
  if(!row)return doc;
  const hours=editedHours??singleLaborHours(doc,row);
  if(!Number.isFinite(hours)||hours<0)return doc;
  if(editedHours===undefined && doc.lavoro_ore_totali===hours && row.lavoro_h===hours &&
    (doc.lavoro_ore_calcolate===undefined || doc.lavoro_ore_calcolate===hours) &&
    (row.lavoro_ore_totali===undefined || row.lavoro_ore_totali===hours))return doc;
  const next={...row,lavoro_h:hours,lavoro_ore_totali:hours};
  return {...doc,lavoro_ore_totali:hours,lavoro_ore_calcolate:hours,
    prodotti:(doc.prodotti as Product[]).map(p=>p===row?next:p)};
}

export type TreatmentMode="per_prodotto"|"globale"|"ore_lavoro";
export function treatmentMode(doc:QuoteDocument):TreatmentMode {
  return doc.trattamenti_modalita==="ore_lavoro" || doc.trattamenti_modalita==="globale"
    ?doc.trattamenti_modalita:"per_prodotto";
}
export function hasTreatmentCost(doc:QuoteDocument,mode:TreatmentMode):boolean {
  if(mode==="ore_lavoro")return false;
  return mode==="globale" ? Number(doc.trattamenti_totale_euro)>0 :
    (doc.prodotti as Product[]).some(p=>!isFixedPrice(p)&&Number(p.trattamenti_cad)>0);
}
export function selectTreatment(doc:QuoteDocument,mode:TreatmentMode):QuoteDocument {
  const previous=treatmentMode(doc);
  if(mode===previous)return doc;
  return {...doc,trattamenti_modalita:mode,
    trattamenti_modalita_separata:mode==="ore_lavoro"?previous:mode};
}
