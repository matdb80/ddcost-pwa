import {useEffect,useRef,useState} from "react";
import type {InputHTMLAttributes} from "react";

export type QuoteNumericKind = "euro" | "decimal" | "percent" | "integer" | "hours" | "quantity";
export const quoteNumericDecimals = (kind:QuoteNumericKind):number => kind==="euro" || kind==="hours"?2:kind==="integer"?0:1;

/** Round only the displayed duration. Never derive billable hours from this label. */
export function formatQuoteHours(value:number|null|undefined):string {
  if(value==null || !Number.isFinite(value))return "";
  const minutes=Math.round(value*60);
  return `${Math.floor(minutes/60)}h ${String(minutes%60).padStart(2,"0")}'`;
}

export function formatQuoteNumeric(value:number|null|undefined,kind:QuoteNumericKind,fractionDigits=quoteNumericDecimals(kind)):string {
  if(value===null || value===undefined || !Number.isFinite(value))return "";
  const n=kind==="percent"?value*100:value;
  return n.toLocaleString("it-IT",{
    useGrouping:false,minimumFractionDigits:kind==="euro"?2:0,
    maximumFractionDigits:fractionDigits,
  });
}

/** Accepts decimal comma and dot, preserving transitional typing like '1,'
 *  while refusing excess decimal digits and browser's spinner/exponent syntax.
 */
export function validQuoteNumericDraft(raw:string,kind:QuoteNumericKind,fractionDigits=quoteNumericDecimals(kind)):boolean {
  if(raw==="")return true;
  // Interi positivi (es. settimane di consegna): solo cifre, niente separatori.
  if(kind==="integer")return /^\d*$/.test(raw);
  if(kind==="quantity" && (raw.split(/[.,]/)[0].length>6 || Number(raw.replace(",","."))>999999))return false;
  const decimals=kind==="hours"?2:fractionDigits;
  return new RegExp("^\\d*(?:[.,]\\d{0,"+decimals+"})?$").test(raw);
}

export function parseQuoteNumericDraft(raw:string,kind:QuoteNumericKind,fractionDigits=quoteNumericDecimals(kind)):number|null {
  if(!validQuoteNumericDraft(raw,kind,fractionDigits) || !/\d/.test(raw))return null;
  const normalized=Number(raw.replace(",","."));
  if(!Number.isFinite(normalized)||normalized<0)return null;
  // Gli interi positivi rifiutano lo zero: la bozza resta visibile ma non
  // diventa un valore; al blur un campo facoltativo torna vuoto.
  if(kind==="integer"&&normalized===0)return null;
  return kind==="percent"?normalized/100:normalized;
}

export function roundQuoteNumeric(value:number,kind:QuoteNumericKind,fractionDigits=quoteNumericDecimals(kind)):number {
  const factor=Math.pow(10,fractionDigits);
  // Only user-entered values are rounded. Historic stored costs are unchanged.
  if(kind==="percent")return Math.round((value*100+Number.EPSILON)*factor)/factor/100;
  return Math.round((value+Number.EPSILON)*factor)/factor;
}

export default function QuoteNumericInput({
  value, onChange, onDraftChange, confirmValue, syncEmpty=false, kind, fractionDigits=quoteNumericDecimals(kind), optional=false, disabled=false, className="", "aria-label":ariaLabel,
  ...rest
}: {
  value:number|null|undefined;
  onChange:(next:number|null)=>void;
  /** Live display-only value, including an empty/incomplete draft. */
  onDraftChange?:(next:number|null)=>void;
  /** When set, keep partial edits local and ask only on committing the rounded value. */
  confirmValue?:(next:number|null)=>boolean;
  kind:QuoteNumericKind;
  /** Clear linked optional fields immediately, even before blur. */
  syncEmpty?:boolean;
  optional?:boolean;
  fractionDigits?:number;
} & Omit<InputHTMLAttributes<HTMLInputElement>,
  "value"|"onChange"|"type"|"inputMode"|"step"|"min"|"max">) {
  const [editingHours,setEditingHours]=useState(false);
  const focused=useRef(false);
  const edited=useRef(false);
  const [draft,setDraft]=useState(()=>formatQuoteNumeric(value,kind,fractionDigits));
  useEffect(()=>{
    if(!focused.current)setDraft(formatQuoteNumeric(value,kind,fractionDigits));
  },[value,kind,fractionDigits]);

  return <input
    {...rest}
    aria-label={ariaLabel}
    type="text" inputMode={kind==="integer"?"numeric":"decimal"} autoComplete="off"
    disabled={disabled}
    className={className}
    value={kind==="hours" && !editingHours ? formatQuoteHours(value) : draft}
    onFocus={()=>{
      focused.current=true;
      edited.current=false;
      if(kind==="hours")setEditingHours(true);
    }}
    onChange={event=>{
      const text=event.target.value;
      if(!validQuoteNumericDraft(text,kind,fractionDigits))return;
      edited.current=true;
      setDraft(text); // Don't replace an in-progress comma or erase the caret.
      const parsed=parseQuoteNumericDraft(text,kind,fractionDigits);
      onDraftChange?.(parsed);
      if(!confirmValue && (parsed!==null || (optional && syncEmpty)))onChange(parsed);
      // Other inputs keep the last valid value until blur.
    }}
    onBlur={()=>{
      focused.current=false;
      if(kind==="hours")setEditingHours(false);
      if(!edited.current){
        setDraft(formatQuoteNumeric(value,kind,fractionDigits));
        return; // Never round historic values merely from focus/blur.
      }
      const parsed=parseQuoteNumericDraft(draft,kind,fractionDigits);
      const committed=parsed===null?(optional?null:0):roundQuoteNumeric(parsed,kind,fractionDigits);
      if(confirmValue && committed!==value && !confirmValue(committed)){
        setDraft(formatQuoteNumeric(value,kind,fractionDigits));
        onDraftChange?.(value??null);
        return;
      }
      onDraftChange?.(committed);
      onChange(committed);
      setDraft(formatQuoteNumeric(committed,kind,fractionDigits));
    }}
  />;
}
