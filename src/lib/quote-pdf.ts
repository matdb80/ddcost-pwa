import {preparationNote} from "./quote-preparation";
import {commercialUnit} from "./quote-balance";
import { ralPrintSwatch } from "./ral-print-swatch";
import {
  quotePrintLabels,
  printLocale,
  commercialNotes,
  type PrintLanguage,
} from "./quote-print-language";
import { refreshQuoteSeriesRal } from "./quote-series-ral-refresh";
import { seriesDiscount } from "./series-discount";
import { ralPrintSummary } from "./ral-print-summary";
import { isSeries, isFixedPrice } from "./quote-series";
import {
  documentProductCode,
  documentProductDescription,
} from "./document-product-fields";
import { isForfait } from "./quote-forfait";
import type { Product, QuoteDocument } from "./quote-calculation";
import { italianOfferYear, quoteDocumentNumber } from "./commercial-offer-number";
import {
  documentPrintColor,
  documentPrintFinish,
} from "./document-print-color";
import { saleConditionsLabels, visibleContribution } from "./quote-sale-conditions";
import { SALE_CONDITIONS_TITLE, SALE_CONDITIONS_SECTIONS, SALE_CONDITIONS_CLOSING } from "./sale-conditions-text";
import { presentTemporaryCode } from "./ral-pricing";

const COMPANY = {
  name: "DIDIEFFE GROUP srl",
  address: "Zona Artigianale Pradenich 2/a · 32030 Cesiomaggiore (BL) · Italia",
  vat: "P. IVA / C.F. 00815760251",
  registry: "Registro Imprese BL 00815760251 · REA Belluno 73363",
  phone: "+39 0439 438244",
  email: "info@didieffe.com",
};

/** Customer copy for a one-time quote. Only client-facing fields are read. */
export function buildOneTimeQuotePrintHtml(
  quote: QuoteDocument,
  quoteId?: number,
  logoUrl = "/images/ddf-logo.png",
  options: {
    hideDocumentTotal?: boolean;
    includePreparation?: boolean;
    revision?: number | null;
    /** Visibilità del contributo a totale nascosto (separata dal totale);
     * default: SHOW_CONTRIBUTION_WHEN_TOTAL_HIDDEN, in attesa della decisione di Matteo. */
    showContributionWhenTotalHidden?: boolean;
  } = {}
): string {
  quote = refreshQuoteSeriesRal(quote);
  // The selected database row takes precedence over an older JSON snapshot.
  const rawRevision = options.revision ?? quote.rev;
  const revision =
    (typeof rawRevision === "number" || typeof rawRevision === "string") &&
    Number.isSafeInteger(Number(rawRevision)) && Number(rawRevision) > 0
      ? String(Number(rawRevision)) : "—";
  const documentNumber = quoteDocumentNumber(quote);
  const fileNumber = (documentNumber ?? (quoteId ? `PREVENTIVO${quoteId}` : "PREVENTIVO"))
    .trim().replace(/\/\d{4}$/, "").replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_");
  // The print job uses the HTML title as its proposed filename. Keep the .pdf
  // extension explicit so REV.1 is never mistaken for a file extension.
  const fileName = `${italianOfferYear()}_${fileNumber}_REV.${revision === "—" ? "ND" : revision}.pdf`;
  const language: PrintLanguage = quote.pdf_in_inglese === true ? "en" : "it",
    t = quotePrintLabels(language),
    locale = printLocale(language);
  const money = (value: unknown) =>
    number(value).toLocaleString(locale, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  const formatNumber = (value: unknown) =>
    number(value).toLocaleString(locale, { maximumFractionDigits: 2 });
  const colorLabel = documentPrintColor(quote, language);
  const specialMark = '<strong class="special-product">*</strong>';
  const products = Array.isArray(quote.prodotti)
    ? (quote.prodotti as Product[])
    : [];
  // Mixed natural/painted quotes have a generic header label. Keep the sample
  // for their painted rows in the header, without assigning a colour to natural rows.
  const paintedFinish = products.filter(p => !isForfait(p))
    .map(p => documentPrintFinish(quote, p, language))
    .find(finish => /RAL \d{4}/.test(finish));
  const swatch = ralPrintSwatch(/RAL (\d{4})/.exec(paintedFinish ?? colorLabel)?.[1] ?? "");
  const ral =
    products.some(p => !isForfait(p)) &&
    (quote.verniciatura_ral || quote.ral_consolidato)
      ? quote.ral_riepilogo
      : null;
  const rows = products
    .map((product, index) => {
      if (isForfait(product))
        return `<tr><td class="num">${index + 1}</td><td colspan="3">${specialMark} ${escapeHtml(product.descrizione)}<br><strong>${t.forfait}</strong></td><td class="num">€ ${money(product.valore_forfait)}</td></tr>`;
      // presentazione: i codici temporanei storici con finitura minuscola
      // (es. TCS0000009In) escono maiuscoli senza riscrivere il dato salvato
      const code = presentTemporaryCode(documentProductCode(product, quote));
      const description = documentProductDescription(product, language);
      const productName = isSeries(product)
        ? [
            code ? `<strong>${escapeHtml(code)}</strong>` : "",
            escapeHtml(description),
          ]
            .filter(Boolean)
            .join(" · ")
        : code
          ? `<strong class="special-product">* ${escapeHtml(code)}</strong> · ${escapeHtml(description)}`
          : `${specialMark} ${escapeHtml(description)}`;
      const quantity = number(product.quantita);
      const unitPrice = number(
        product.prezzo_netto_unitario_finale ?? product.prezzo_netto_unitario
      );
      const lineTotal = number(
        product.totale_finale ?? product.totale ?? unitPrice * quantity
      );
      const discount = isSeries(product)
        ? seriesDiscount(product.sconto_serie).label
        : "";
      const priceDetails = discount
        ? `<div>${t.unitPrice}: € ${money(product.prezzo_serie)}</div><div>${t.discount}: ${escapeHtml(discount)}</div><div>${t.netPrice}${ral ? t.withRal : ""}: <strong>€ ${unitPrice.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 4 })}</strong></div>`
        : null;
      const finish=documentPrintFinish(quote,product,language);
      return `<tr><td class="num">${index + 1}</td><td>${productName || t.product}${isSeries(product) && !ral ? "" : `<br><strong>${t.color}: ${escapeHtml(finish)}</strong>`}</td><td class="num">${formatNumber(quantity)} ${t.pieces}</td><td class="num">${priceDetails ?? "€ " + (commercialUnit(quote, product, unitPrice, locale))}</td><td class="num">€ ${money(lineTotal)}</td></tr>`;
    })
    .join("");
  const storedTotal = quote.totale_finale ?? quote.totale;
  const total =
    storedTotal == null
      ? products.reduce(
          (sum, product) =>
            sum + number(product.totale_finale ?? product.totale),
          0
        )
      : number(storedTotal);
  // Requisito prossima release: contributo "spese di evasione" di 15 € una
  // tantum sotto i 150 € di imponibile. La sua visibilità è SEPARATA dal
  // totale documento; SCELTA ANCORA APERTA in attesa della decisione di
  // Matteo (SHOW_CONTRIBUTION_WHEN_TOTAL_HIDDEN in quote-sale-conditions.ts).
  const sc = saleConditionsLabels(language);
  const contribution = visibleContribution(
    total, options.hideDocumentTotal, options.showContributionWhenTotalHidden
  );
  const totalBlock = (options.hideDocumentTotal && !contribution)
    ? ""
    : (options.hideDocumentTotal
        ? ""
        : `<div class="total">${t.total}: € ${money(total)}</div>`) +
      (contribution
        ? `<div class="contribution">${sc.contribution}: € ${money(contribution)}</div>` +
          // a totale nascosto il totale con spese di evasione non si mostra
          (options.hideDocumentTotal
            ? ""
            : `<div class="total contribution-total">${sc.totalWithContribution}: € ${money(total + contribution)}</div>`)
        : "");
  const client = escapeHtml(quote.cliente || "");
  const reference = escapeHtml(quote.riferimento_preventivo || "");
  const enteredTitle = String(quote.titolo_preventivo ?? "").trim();
  const title = escapeHtml(
    !enteredTitle ||
      (language === "en" && /^preventivo una\s*tantum$/i.test(enteredTitle))
      ? t.title
      : enteredTitle
  );
  // R2 (TKT-20261119-86210002): la nota fissa sui prodotti custom esce in inglese
  // quando è spuntata l'opzione "elabora diciture preventivo in inglese".
  const preparation=options.includePreparation===true ? preparationNote(quote,language) : "";
  const clientNotes = commercialNotes(quote, language);
  const companyDetails = [
    COMPANY.address.replace(/Italia$/, t.country),
    COMPANY.vat.replace("P. IVA / C.F.", t.vat),
    COMPANY.registry.replace("Registro Imprese BL", t.registry),
    COMPANY.phone,
    COMPANY.email,
  ]
    .map(line => `<div>${escapeHtml(line)}</div>`)
    .join("");
  const noteBlock = clientNotes
    ? `<section class="notes"><h2>${t.notes}</h2><p>${escapeHtml(clientNotes).replace(/\r?\n/g, "<br>")}</p></section>`
    : "";

  return `<!doctype html>
<html lang="${language}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(fileName)}</title>
<style>
  @page { size: A4 portrait; margin: 14mm; }
  * { box-sizing: border-box; }
  body { margin: 0; color: #202a30; font: 10pt/1.45 Arial, Helvetica, sans-serif; }
  header { display: flex; align-items: center; justify-content: space-between; gap: 16px; border-bottom: 2px solid #464f56; padding-bottom: 10px; margin-bottom: 20px; }
  header img { width: 46mm; max-height: 28mm; object-fit: contain; }
  .company { text-align: right; font-size: 8pt; line-height: 1.45; }
  .company strong { display: block; font-size: 12pt; color: #303a40; margin-bottom: 2px; }
  h1 { font-size: 19pt; margin: 0 0 8px; color: #303a40; }
  h2 { font-size: 11pt; margin: 18px 0 8px; color: #303a40; }
  .meta { display: grid; grid-template-columns: 1fr 1fr; gap: 7px 18px; padding: 10px 12px; border: 1px solid #cbd1d5; border-radius: 4px; margin: 12px 0 20px; }
  .meta b { color: #58636a; font-size: 8pt; display: block; }
  .quote-revision { white-space: nowrap; font-weight: 700; }
  table { width: 100%; border-collapse: collapse; margin: 10px 0 14px; }
  tr { break-inside: avoid; page-break-inside: avoid; }
  th, td { border: 1px solid #cbd1d5; padding: 8px; vertical-align: top; }
  th { background: #edf0f2; font-weight: 700; text-align: left; }
  td.num, th.num { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
  .special-product { color: #005eb8; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
  .special-legend { margin-top: 20px; padding-top: 8px; border-top: 1px solid #cbd1d5; font-size: 9pt; break-inside: avoid; }
  .total { text-align: right; font-size: 14pt; font-weight: 700; margin-top: 16px; }
  .contribution { text-align: right; font-size: 9.5pt; margin-top: 6px; }
  .contribution-total { font-size: 12pt; margin-top: 4px; }
  .sale-conditions { break-before: page; page-break-before: always; margin: 0; }
  .sale-conditions h1.sale-conditions-title { font-size: 12pt; text-align: center; letter-spacing: 0.03em; margin: 0 0 14px; color: #303a40; }
  .sale-conditions-cols { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; font-size: 8pt; line-height: 1.4; text-align: justify; }
  .sale-conditions-cols h3 { font-size: 8pt; text-transform: uppercase; margin: 7px 0 2px; color: #303a40; }
  .sale-conditions-cols p { margin: 0 0 6px; }
  .sale-conditions-cols .closing p { margin: 0 0 8px; }
  .sale-conditions-cols .closing p:first-child { font-weight: 700; }
  .notes { margin-top: 22px; border-top: 1px solid #cbd1d5; padding-top: 8px; }
  .notes h2 { margin-top: 6px; }
  @media screen { body { padding: 18px; max-width: 900px; margin: 0 auto; } }
</style></head><body>
<header><img src="${escapeAttribute(logoUrl)}" alt="DDF Didieffe Group"><div class="company"><strong>${COMPANY.name}</strong>${companyDetails}</div></header>
<h1>${title}</h1>
<section class="meta">
  <div><b>${t.number}</b>${escapeHtml(documentNumber ?? (quoteId ? String(quoteId) : "—"))} <span class="quote-revision">— ${t.revision} ${revision}</span></div>
  <div><b>${t.date}</b>${new Date().toLocaleDateString(locale)}</div>
  <div><b>${t.client}</b>${client || "—"}</div>
  <div><b>${t.reference}</b>${reference || "—"}</div>
  ${products.some(p => !isFixedPrice(p)) || ral ? `<div><b>${t.color}</b><strong>${escapeHtml(colorLabel)}</strong>${swatch}</div>` : ""}
</section>
<h2>${t.products}</h2>
<table><thead><tr><th class="num">#</th><th>${t.product}</th><th class="num">${t.quantity}</th><th class="num">${t.netUnitPrice}</th><th class="num">${t.netTotal}</th></tr></thead><tbody>${rows}</tbody></table>
${ralPrintSummary(ral, undefined, false, language)}
${totalBlock}
${noteBlock}
${products.some(p => !isSeries(p)) ? `<footer class="special-legend">${specialMark} ${t.special}</footer>` : ""}
${preparation ? `<p style="display:flex;align-items:flex-start;gap:8pt;break-inside:avoid;border-top:1px solid #bbc9c6;margin-top:16px;padding-top:10px;font-size:9pt"><svg aria-hidden="true" width="18pt" height="18pt" viewBox="0 0 20 20" style="flex:none" fill="none" stroke="#056356" stroke-width="1.5" stroke-linecap="round"><circle cx="10" cy="10" r="8"/><path d="M10 5v5l3.5 2"/></svg><span>${escapeHtml(preparation)}</span></p>` : ""}
<section class="sale-conditions"><h1 class="sale-conditions-title">${SALE_CONDITIONS_TITLE}</h1><div class="sale-conditions-cols">${(["it", "en"] as const).map(lang => `<div lang="${lang}">${SALE_CONDITIONS_SECTIONS.map(s => `<h3>${escapeHtml(s[lang].title)}</h3><p>${escapeHtml(s[lang].body)}</p>`).join("")}<div class="closing">${SALE_CONDITIONS_CLOSING[lang].map(line => `<p>${escapeHtml(line)}</p>`).join("")}</div></div>`).join("")}</div></section>
<script>window.addEventListener('load',function(){setTimeout(function(){window.print();},250);});</script>
</body></html>`;
}

function escapeHtml(value: unknown): string {
  return String(value ?? "").replace(
    /[&<>"']/g,
    character =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[character] ?? character
  );
}

function escapeAttribute(value: unknown): string {
  return escapeHtml(value);
}
function number(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}
