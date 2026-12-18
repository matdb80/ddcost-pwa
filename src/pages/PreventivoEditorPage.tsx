import {naturalTreatmentMessage,sharedTreatmentPlan,treatmentRefreshNeeded} from "@/lib/quote-treatments";
import QuoteProductImage, {useProductImages} from "@/components/QuoteProductImage";
import {useQuotePreparation} from "@/components/QuotePreparation";
import QuoteBalance from "@/components/QuoteBalance";
import {groupFor, balanceGroups, commercialUnit} from "@/lib/quote-balance";
import QuoteTreatmentChoice from "@/components/QuoteTreatmentChoice";
import {alignSingleLabor,singleLaborHours,singleLaborRow,treatmentMode,selectTreatment,hasTreatmentCost} from "@/lib/quote-labor-editor";
import {parseIncompleteQuote} from "@/lib/quote-draft-state";
import {refreshQuoteSeriesRal} from "@/lib/quote-series-ral-refresh";
import ProductGroupRename,{type GroupRenameResult} from "@/components/ProductGroupRename";
import SearchableSelect from "@/components/SearchableSelect";
import QuoteInoxChoice from "@/components/QuoteInoxChoice";
import {quoteInoxError} from "@/lib/quote-inox";
import {quoteOttoneError} from "@/lib/quote-ottone";
import {listinoProductIndex,quoteRowListino,rowListinoInputError} from "@/lib/quote-row-listino";
import QuoteRowListinoFields from "@/components/QuoteRowListinoFields";
import {quoteCostCompleteness,withCostCompleteness} from "@/lib/quote-cost-completeness";
import QuoteSeriesFields from "@/components/QuoteSeriesFields";
import RalTypedCodeNotice from "@/components/RalTypedCodeNotice";
import RalRowSupplement from "@/components/RalRowSupplement";
import {quoteRalTypedCodeError} from "@/lib/quote-ral-typed-code";
import {isSeries,isFixedPrice,seriesProductError} from "@/lib/quote-series";
import SalesHandoffPanel from "@/components/SalesHandoffPanel";
import { quoteDocumentNumber } from "@/lib/commercial-offer-number";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useBlocker, useNavigate, useParams, useSearchParams } from "react-router";
import Layout from "@/components/Layout";
import FormulaTooltip from "@/components/FormulaTooltip";
import { trpc } from "@/providers/trpc";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Undo2, ArrowLeft, Plus, Save, Trash2, Calculator, Pencil, Copy, FileText, Mail, FilePlus2, FilePenLine, EyeOff } from "lucide-react";
import QuoteProductOrder from "@/components/QuoteProductOrder";
import { formatQuoteForCopy } from "@/lib/quote-copy";
import { CUSTOM_PRODUCTS_NOTE } from "@/lib/quote-print-language";
import { buildQuoteMailto, openMailClient, canShareFiles, shareQuotePdfFile, downloadQuotePdfFile, quoteEmailBody } from "@/lib/quote-email";
import { buildQuotePdfFile } from "@/lib/quote-pdf-file";
import { buildQuoteAttachmentPages } from "@/lib/quote-attachment-pages";
import { buildQuoteWizardSteps, quoteWizardStepError } from "@/lib/quote-wizard-steps";
import QuoteNumericInput, {formatQuoteHours,type QuoteNumericKind} from "@/components/QuoteNumericInput";
import LaborCostField from "@/components/LaborCostField";
import ArticleCodeInput from "@/components/ArticleCodeInput";
import StandardBlackFinish from "@/components/StandardBlackFinish";
import {manualTemporaryCodePrefix,validManualTemporaryCode,isNaturalTemporaryCode,validRal} from "@/lib/ral-pricing";
import QuoteMaterialCostFields from "@/components/QuoteMaterialCostFields";
import QuoteModificationObjectFields from "@/components/QuoteModificationObjectFields";
import QuoteMobileWizard from "@/components/QuoteMobileWizard";
import {predefinedObjectsSet} from "@/lib/quote-material-weight";
import {normalizeDocumentTemporaryCodes} from "@/lib/document-product-fields";
import StandardBlackFinishGroup, {allStandardBlackTextured,withStandardBlackFinish} from "@/components/StandardBlackFinishGroup";
import QuoteForfaitFields from "@/components/QuoteForfaitFields";
import {isForfait,forfaitProductError} from "@/lib/quote-forfait";
import TemporaryProductCode from "@/components/TemporaryProductCode";
import RalSettings from "@/components/RalSettings";
import QuoteAttachments from "@/components/QuoteAttachments";
import QuoteTotal from "@/components/QuoteTotal";
import {
  blankProduct, blankQuote, calculateQuote, changeQuoteLaborMode, duplicateProductForNewLot, moveQuoteProductToIndex, productIndexAfterMove, migrateQuoteToEngineeringHours,
  type Product, type QuoteDocument,
} from "@/lib/quote-calculation";
import { CALCULATION_FORMULAS } from "@/lib/calculation-formulas";
import { quoteModificationError } from "@/lib/quote-modification-validation";
import { QUOTE_PRODUCT_DESCRIPTION_MAX_LENGTH, quoteProductDescriptionError } from "@/lib/quote-product-description";
const val = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const euro = (v: unknown) => val(v).toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const euroDetailed = (v: unknown) => val(v).toLocaleString("it-IT", { minimumFractionDigits: 4, maximumFractionDigits: 4 });


const fields: Array<{key:string;label:string;shortLabel:string;kind:QuoteNumericKind;optional?:boolean}> = [
  {key:"quantita",label:"Quantità (pezzi)",shortLabel:"Quantità",kind:"quantity"},
  {key:"lavoro_h",label:"Lavorazione ore totali",shortLabel:"Ore lavorazione",kind:"hours"},
  {key:"attrezzaggi_h",label:"Attrezzaggio ore totali",shortLabel:"Ore attrezzaggio",kind:"hours"},
  {key:"trattamenti_cad",label:"Trattamenti €/pezzo",shortLabel:"Trattamenti €/pz",kind:"euro"},
  {key:"costo_lavoro",label:"Costo lavoro €/h",shortLabel:"Costo €/h",kind:"euro"},
  {key:"ricarico_spese",label:"Spese generali (%)",shortLabel:"Spese gen. %",kind:"percent"},
  {key:"margine",label:"Margine (%)",shortLabel:"Margine %",kind:"percent"},
];

// Only non-zero values prefilled by DDCost are marked as suggestions.
// It is a VISUAL indication, never used in the cost engine or as provenance.
const initialProductDefaults = blankProduct();
const suggestedProductKeys = new Set(["quantita","costo_lavoro","ricarico_spese","margine"]);
const suggestedProductValue = (product:Product,key:string):boolean =>
  suggestedProductKeys.has(key) && Number(product[key]) === Number(initialProductDefaults[key]);

const compactInputClass = "h-9 w-full min-w-0 rounded-md border px-2 py-1.5 text-sm tabular-nums text-slate-900 focus:outline-none focus:ring-2 disabled:bg-slate-100";
const normalInputClass = "border-slate-300 bg-white focus:border-emerald-500 focus:ring-emerald-200";
const suggestedInputClass = "border-sky-300 bg-sky-50 focus:border-sky-500 focus:bg-white focus:ring-sky-200";
const suggestedHint = "Valore iniziale proposto da DDCost, modificabile";

const MOBILE_VIEW_KEY = "ddcost.quote.mobile-view";
function readMobileViewChoice():boolean|null {
  if(typeof window==="undefined")return null;
  try{
    const stored=window.localStorage.getItem(MOBILE_VIEW_KEY);
    return stored==="1"?true:stored==="0"?false:null;
  }catch{return null;}
}
function isPhoneWidth():boolean {
  return typeof window!=="undefined" && typeof window.matchMedia==="function" &&
    window.matchMedia("(max-width: 767px)").matches;
}

export default function PreventivoEditorPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const source = params.get("duplica");
  if (!id && source !== null) return <QuoteCopyEditor key={source} sourceId={Number(source)} />;
  // A different document needs fresh editor state, including leave/save guards.
  return <PreventivoEditor key={id ?? "new"} />;
}

function newQuoteWithClientNote(): QuoteDocument {
  return { ...blankQuote(), trattamenti_modalita:"ore_lavoro", note_cliente: CUSTOM_PRODUCTS_NOTE.it };
}

function QuoteCopyEditor({sourceId}:{sourceId:number}) {
  const valid = Number.isSafeInteger(sourceId) && sourceId > 0;
  const query = trpc.quote.get.useQuery({id:sourceId},{enabled:valid,refetchOnWindowFocus:false});
  if (valid && query.isLoading) return <Layout><p>Caricamento del preventivo da duplicare…</p></Layout>;
  const source = query.data;
  let initial;
  try {
    if (!valid || !source) throw new Error(query.error?.message || "Preventivo da duplicare non trovato.");
    const doc = parseIncompleteQuote(source.dataJson ?? "");
    for (const field of ["id","root_id","rootId","rev","numero_preventivo","created_at","updated_at",
      "stato_preventivo","tempo_preparazione","esito_commerciale","costi_incompleti_conferma"]) delete doc[field];
    doc.attachments = [];
    doc.cliente = source.client ?? doc.cliente ?? "";
    doc.riferimento_preventivo = source.reference ?? doc.riferimento_preventivo ?? "";
    initial = normalizeDocumentTemporaryCodes(doc,"prodotti");
  } catch (err) {
    return <Layout><p role="alert">{err instanceof Error ? err.message : "Preventivo non leggibile."}</p>
      <Link to="/preventivi">Torna all’elenco</Link></Layout>;
  }
  return <PreventivoEditor initialCopy={initial} imageSourceId={sourceId}/>;
}

function PreventivoEditor({initialCopy,imageSourceId}:{initialCopy?:QuoteDocument;imageSourceId?:number}) {
  const { id } = useParams();
  const navigate = useNavigate();
  const isNew = !id;
  const numericId = Number(id ?? 0);
  // R2 (TKT-20261119-86210002): i nuovi preventivi unatantum nascono con la nota
  // fissa sui prodotti custom in "Note cliente"; resta editabile e sostituibile.
  const [doc, setDoc] = useState<QuoteDocument>(() => initialCopy ?? (isNew ? newQuoteWithClientNote() : blankQuote()));
  const [viewOverride,setViewOverride]=useState<boolean|null>(readMobileViewChoice);
  const [phoneWidth,setPhoneWidth]=useState(isPhoneWidth);
  const wizardMode=viewOverride ?? phoneWidth;
  useEffect(()=>{
    const mq=window.matchMedia("(max-width: 767px)");
    const changed=()=>setPhoneWidth(mq.matches);
    mq.addEventListener("change",changed);
    return()=>mq.removeEventListener("change",changed);
  },[]);
  const chooseMobileView=(active:boolean)=>{
    setViewOverride(active);
    try{window.localStorage.setItem(MOBILE_VIEW_KEY,active?"1":"0");}
    catch{/* Keep the current choice if storage is unavailable. */}
  };
  const [noticeArea, setNoticeArea] = useState<HTMLDivElement | null>(null);
  const [baseline, setBaseline] = useState("");
  const [originalJson, setOriginalJson] = useState("");
  const [ralUpgradeNotice,setRalUpgradeNotice]=useState(false);
  const [readOnly, setReadOnly] = useState(!isNew);
  const [dirtyCalculation, setDirtyCalculation] = useState(false);
  const hasStandardProducts=(doc.prodotti as Product[]).some(p=>!isFixedPrice(p));
  const [hideDocumentTotalInPdf, setHideDocumentTotalInPdf] = useState(false);
  const [error, setError] = useState("");
  const [saveAttempt,setSaveAttempt]=useState(0);
  const errorAlertRef = useRef<HTMLDivElement>(null);
  // R1 (TKT-20261119-86210001): il banner di errore principale sta in cima a una
  // pagina lunga; quando un'operazione (es. copia prodotto) fallisce mentre
  // l'utente è sceso sulle righe, l'errore deve essere portato nel viewport.
  useEffect(()=>{
    if(error)errorAlertRef.current?.scrollIntoView?.({behavior:"smooth",block:"center"});
  },[error,saveAttempt]);
  const [editToken,setEditToken]=useState<string>();
  const [copyMessage, setCopyMessage] = useState("");
  // v16: costruzione del PDF cliente con allegati (rasterizzazione asincrona)
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfWarnings, setPdfWarnings] = useState<string[]>([]);
  const [newGroupIndex, setNewGroupIndex] = useState<number | null>(null);
  const [newGroupName, setNewGroupName] = useState("");
  const [wizardLocalDirty,setWizardLocalDirty]=useState(false);
  const draftIdRef=useRef<number|null>(null);
  const allowLeaveRef=useRef(false);
  const [draftSaving,setDraftSaving]=useState(false);
  const [attachmentBusy,setAttachmentBusy]=useState(false);
  const [copyingProduct,setCopyingProduct]=useState(false);
  const copyingRef=useRef(false);
  const copyRequest=useRef<{sourceCode:string;currentCode:string;requestKey:string}|null>(null);
  const duplicateTemporary=trpc.temporaryProduct.duplicate.useMutation();
  const [draftMessage,setDraftMessage]=useState("");

  const groupsQuery = trpc.productGroup.list.useQuery();
  const createGroup = trpc.productGroup.create.useMutation();
  const utils = trpc.useUtils();
  const images = useProductImages(key=>utils.quoteAttachment.productImage.fetch({quoteId:imageSourceId??numericId,key},{staleTime:Infinity}),!!imageSourceId);
  const { data, isLoading } = trpc.quote.get.useQuery({ id:numericId }, { enabled: !isNew && numericId > 0, refetchOnWindowFocus: false });
  const create = trpc.quote.create.useMutation();
  const overwrite = trpc.quote.update.useMutation();
  const savingRef = useRef(false);
  const treatmentApprovals = useRef(new Map<number,string>());
  const revise = trpc.quote.saveRevision.useMutation();
  const saveDraftMutation=trpc.quote.saveDraft.useMutation();
  const finalizeDraftMutation=trpc.quote.finalizeDraft.useMutation();
  useEffect(() => {
    // A reconnect or a late query result must not replace the editable snapshot.
    // Keep its token, so the server can still reject a concurrent overwrite.
    if (!data || isNew || !readOnly) return;
    try {
      const parsed: QuoteDocument = normalizeDocumentTemporaryCodes(JSON.parse(data.dataJson || "{}"),"prodotti");
      if (!Array.isArray(parsed.prodotti)) throw new Error("Formato storico non riconosciuto");
      parsed.cliente = data.client ?? parsed.cliente ?? "";
      parsed.riferimento_preventivo = data.reference ?? parsed.riferimento_preventivo ?? "";
      // Compatibilità: inizializza catalogo personalizzato dalle selezioni dei documenti precedenti
      if(!Array.isArray(parsed.oggetti_modifica_personalizzati)){
        const catalogSet = new Set<string>();
        (parsed.prodotti as Product[]).forEach((p: any) => {
          const arr = p.oggetto_modifica;
          if (Array.isArray(arr)) {
            arr.forEach((item: string) => {
              if (typeof item === "string" && item.trim() && !predefinedObjectsSet.has(item)) {
                catalogSet.add(item);
              }
            });
          }
        });
        parsed.oggetti_modifica_personalizzati = Array.from(catalogSet);
      }
      treatmentApprovals.current.clear();
      setEditToken(data.editToken);
      let corrected=parsed,refreshError="";
      try{corrected=refreshQuoteSeriesRal(parsed);}catch(e){refreshError=(e as Error).message;}
      setRalUpgradeNotice(corrected!==parsed);
      setDoc(corrected);
      setOriginalJson(data.dataJson ?? "");
      setBaseline(JSON.stringify(parsed));
      setDirtyCalculation(false);
      const isDraft=parsed.stato_preventivo==="bozza";
      draftIdRef.current=isDraft?numericId:null;
      setReadOnly(!isDraft);
      setDirtyCalculation(isDraft);
      setError(refreshError);
    } catch {
      setError("Il preventivo storico contiene dati non riconosciuti. Nessun record è stato modificato.");
    }
  }, [data, isNew]);
  const work=useQuotePreparation(isNew||!readOnly,doc.tempo_preparazione,isNew);
  const oldAllocation = treatmentRefreshNeeded(doc);
  const beginEdit = () => {
    if (oldAllocation) setDirtyCalculation(true);
    setReadOnly(false);
  };
  const changed=isNew
    ? JSON.stringify(doc)!==JSON.stringify(newQuoteWithClientNote())
    : Boolean(data) && ((!readOnly && oldAllocation) || JSON.stringify(doc)!==baseline);
  const isSavedDraft=doc.stato_preventivo==="bozza";
  const hasSavableChanges=isNew || changed || work.unrecorded || isSavedDraft;
  const hasPendingLocalInput=Boolean(newGroupIndex!==null&&newGroupName.trim())||wizardLocalDirty;
  const unsavedChanges=work.unrecorded||(changed && (isNew || !readOnly))||hasPendingLocalInput;
  const blocker=useBlocker(({currentLocation,nextLocation})=>
    unsavedChanges && !allowLeaveRef.current &&
    (currentLocation.pathname!==nextLocation.pathname ||
     currentLocation.search!==nextLocation.search)
  );
  useEffect(()=>{
    if(!unsavedChanges || allowLeaveRef.current)return;
    const handler=(event:BeforeUnloadEvent)=>{
      event.preventDefault();
      event.returnValue="";
    };
    window.addEventListener("beforeunload",handler);
    return()=>window.removeEventListener("beforeunload",handler);
  },[unsavedChanges]);
  // Approve only the exact row, code and amount. Reverted edits keep the
  // previous approval. No background calculation should ever open a dialog.
  const confirmTreatment = (index:number, amount:number|null) => {
    const row=doc.prodotti[index] as Product;
    if (amount==null || amount<=0 || isFixedPrice(row) || !isNaturalTemporaryCode(row.codice)) return true;
    const token=JSON.stringify([row.codice,amount]);
    if (treatmentApprovals.current.get(index)===token) return true;
    if (!window.confirm(naturalTreatmentMessage(index))) return false;
    treatmentApprovals.current.set(index,token);
    return true;
  };
  // Also cover a cost entered before generating a raw code, a copied row,
  // or a previously hidden cost reactivated by switching treatment mode.
  function confirmActiveTreatments() {
    if (readOnly || (Number(doc.costi_comuni_versione)>=2 && treatmentMode(doc)!=="per_prodotto")) return true;
    return (doc.prodotti as Product[]).every((p,index)=>confirmTreatment(index,Number(p.trattamenti_cad??0)));
  }
  const confirmIncluded=()=>window.confirm(
    "Sono già presenti costi di trattamento. Includendo i trattamenti nelle ore, questi importi verranno esclusi dal calcolo ma resteranno memorizzati. Procedere?"
  );
  const update = (key: string, value: unknown, economic = false) => {
    if(key==="prodotti")treatmentApprovals.current.clear();
    if(key==="lavoro_modalita" && (value==="complessivo" || value==="per_prodotto" || value==="per_pezzo")){
      try {
        let next=changeQuoteLaborMode(doc,value);
        const previous=treatmentMode(doc);
        if(value==="complessivo" && doc.lavoro_modalita!=="complessivo" && previous!=="ore_lavoro"){
          if(!hasTreatmentCost(doc,previous) || confirmIncluded())next=selectTreatment(next,"ore_lavoro");
        }else if(value==="per_prodotto" && doc.lavoro_modalita==="complessivo" &&
          previous==="ore_lavoro" && !hasTreatmentCost(doc,"per_prodotto") && !hasTreatmentCost(doc,"globale")){
          next=selectTreatment(next,"per_prodotto");
        }
        setDoc(next); setDirtyCalculation(true); setError("");
      }
      catch(e){setError(e instanceof Error?e.message:"Impossibile cambiare imputazione delle ore");}
      return;
    }
    if(key==="trattamenti_modalita" && (value==="ore_lavoro" || value==="globale" || value==="per_prodotto")){
      const previous=treatmentMode(doc);
      if(previous===value)return;
      if(hasTreatmentCost(doc,previous) && !(value==="ore_lavoro"?confirmIncluded():window.confirm(
        "I costi di trattamento attuali verranno esclusi dal calcolo e resteranno memorizzati. Cambiare modalità?"
      )))return;
      setDoc(prev=>selectTreatment(prev,value));
    }else if(key==="lavoro_ore_totali" && typeof value==="number"){
      setDoc(prev=>alignSingleLabor({...prev,lavoro_ore_totali:value},value));
    }else{
      setDoc(prev => {
        const next={...prev,[key]:value};
        return key==="prodotti"?alignSingleLabor(next):next;
      });
    }
    if (economic) setDirtyCalculation(true);
  };
  const groupRenamed=(result:GroupRenameResult)=>{
    const apply=(d:QuoteDocument)=>({...d,prodotti:d.prodotti.map((p:Product)=>p.gruppo_merceologico_id===result.id||String(p.gruppo_merceologico??"").toLocaleLowerCase("it")===result.oldName.toLocaleLowerCase("it")?{...p,gruppo_merceologico:result.name,gruppo_merceologico_id:result.id}:p)});
    setDoc(apply);if(baseline)setBaseline(JSON.stringify(apply(JSON.parse(baseline))));
    if(result.editToken)setEditToken(result.editToken);
    setDraftMessage(`Gruppo rinominato in ${result.updatedQuotes} preventivi. Prezzi e costi invariati.`);
  };
  // A change of family, line type or removal invalidates the agreed distribution.
  // Never reassign its custom target to unrelated rows.
  function releaseGroup(index:number) {
    const group=groupFor(doc,doc.prodotti[index]);
    if(!group)return true;
    if(!window.confirm("Questa modifica disattiverà il riequilibrio del gruppo «"+group.name+"» e il suo eventuale totale personalizzato. Continuare?"))return false;
    setDoc(prev=>{
      const groups=balanceGroups(prev);
      const reset=(prev.riequilibrio_destinatario??groups[0]?.id)===group.id;
      return {...prev,riequilibrio_gruppi:groups.filter(g=>g.id!==group.id),
        ...(reset?{target_totale:null,riequilibrio_destinatario:undefined}:{})};
    });
    setDirtyCalculation(true);
    return true;
  }
  const updateProduct = (index: number, key: string, value: unknown) => {
    if ((key==="codice" && value!==doc.prodotti[index].codice) || (key==="trattamenti_cad" && !Number(value)))
      treatmentApprovals.current.delete(index);
    if(["gruppo_merceologico","a_forfait","prodotto_di_serie"].includes(key) && value!==doc.prodotti[index][key] && !releaseGroup(index))return;
    setDoc(prev => {
      const prodotti = [...(prev.prodotti as Product[])];
      const before=prodotti[index];
      prodotti[index] = { ...before, [key]: value };
      // Non cancellare lo sconto quando cambia il prezzo base; lo sconto è gestito separatamente.
      if(key==="prodotto_di_serie" && value===true)prodotti[index].a_forfait=false;
      // Il supplemento per sconfezionamento esiste solo sulle righe di serie:
      // disattivando «Di serie» (o passando a forfait) il flag viene azzerato.
      if(key==="prodotto_di_serie" && value!==true)prodotti[index].supplemento_sconfezionamento=false;
      if(key==="a_forfait" && value===true){prodotti[index].prodotto_di_serie=false;prodotti[index].supplemento_sconfezionamento=false;}
      if(key==="costo_materiale_noto" && value===false && before.costo_materiale_noto!==false && before.geometria_materiale===undefined)
        prodotti[index].geometria_materiale="";
      if(key==="gruppo_merceologico"){const selected=groupsQuery.data?.find(g=>g.name===value);prodotti[index].gruppo_merceologico_id=selected?.id;}
      if(key==="materiale_prodotto"&&value==="inox"&&before.materiale_prodotto!=="inox"&&before.inox_aisi===undefined)prodotti[index].inox_aisi="";
      if(key==="codice_temporaneo"&&value){const m=(value as {material?:string}).material;if(m==="X"||m==="6")prodotti[index].inox_aisi=m==="X"?"304":"316";}
      if(key==="codice"){
        const prefix=manualTemporaryCodePrefix(before.codice_temporaneo);
        if(!prefix||!validManualTemporaryCode(String(value),prefix,true))delete prodotti[index].codice_temporaneo;
      }
      let catalog=prev.oggetti_modifica_personalizzati;
      if(key==="oggetto_modifica"){
        const selected=Array.isArray(value)?value.filter((item):item is string=>typeof item==="string" && !!item.trim()):[];
        const newItems=selected.filter(item=>!predefinedObjectsSet.has(item));
        if(newItems.length>0){
          const current=Array.isArray(prev.oggetti_modifica_personalizzati)?prev.oggetti_modifica_personalizzati as string[]:[];
          catalog=Array.from(new Set([...current,...newItems]));
        }
      }
      const next={ ...prev, prodotti, oggetti_modifica_personalizzati: catalog };
      if(key==="lavoro_h" && typeof value==="number" && !isFixedPrice(prodotti[index]))return alignSingleLabor(next,value);
      return key==="a_forfait" || key==="prodotto_di_serie" ? alignSingleLabor(next) : next;
    });
    if (!["gruppo_merceologico","materiale_prodotto","codice","descrizione","immagine_prodotto","nero_standard_goffrato"].includes(key) ||
        (key==="materiale_prodotto" && doc.prodotti[index]?.costo_materiale_noto===false) ||
        // v23: con un RAL di documento attivo il codice determina l'aliquota del
        // supplemento (famiglia, materiale, finitura): cambiarlo — a mano o col
        // pulsante «Usa …» — deve ricalcolare, altrimenti il salvataggio
        // conserverebbe gli importi RAL del codice precedente.
        (key==="codice" && (validRal(doc.verniciatura_ral) ||
          (Number(doc.costi_comuni_versione)>=2 && treatmentMode(doc)==="globale" &&
            isNaturalTemporaryCode(doc.prodotti[index].codice)!==isNaturalTemporaryCode(value)))))
      setDirtyCalculation(true);
  };
  // Rinomina un oggetto della modifica nel catalogo e in tutti i prodotti del preventivo
  const handleRenameObject = (oldName: string, newName: string) => {
    setDoc(prev => {
      const currentCatalog=Array.isArray(prev.oggetti_modifica_personalizzati)?prev.oggetti_modifica_personalizzati as string[]:[];
      const catalog=currentCatalog.map(n => n === oldName ? newName : n);
      const prodotti = [...(prev.prodotti as Product[])].map((p: any) => {
        const arr = p.oggetto_modifica;
        if (!Array.isArray(arr)) return p;
        return { ...p, oggetto_modifica: arr.map((item: string) => item === oldName ? newName : item) };
      });
      return { ...prev, prodotti, oggetti_modifica_personalizzati: catalog };
    });
  };
  const withRowIds=(rows:Product[])=>rows.map(p=>p._rowId?p:{...p,_rowId:crypto.randomUUID()});
  function remapReferences(map:(index:number)=>number){
    setNewGroupIndex(i=>i===null?null:map(i));
    const selected=listinoProductIndex(doc);
    if(selected>=0)setDoc(prev=>({...prev,listino:map(selected)<0?undefined:{...prev.listino,product_index_riferimento:map(selected)}}));
  }
  async function copyProduct(index:number):Promise<boolean>{
    if(copyingRef.current || savingRef.current || draftSaving || (readOnly&&!isNew))return false;
    copyingRef.current=true;setCopyingProduct(true);setError("");
    try{
      const source=doc.prodotti[index] as Product;
      let generated;
      if(!isFixedPrice(source) && (source.codice_temporaneo || /^T[A-Z]{2}\d{7}[IX6BA]/i.test(String(source.codice??"")))){
        const sourceCode=String(source.codice_temporaneo?.code??source.codice),currentCode=String(source.codice??"");
        if(!copyRequest.current || copyRequest.current.sourceCode!==sourceCode || copyRequest.current.currentCode!==currentCode)
          copyRequest.current={sourceCode,currentCode,requestKey:crypto.randomUUID()};
        generated=await duplicateTemporary.mutateAsync(copyRequest.current);
      }
      const rows=duplicateProductForNewLot(doc.prodotti,index);
      if(generated)Object.assign(rows[index+1],{codice:generated.code,codice_temporaneo:generated});
      update("prodotti",withRowIds(rows),true);
      remapReferences(i=>i>index?i+1:i);
      copyRequest.current=null;
      return true;
    }catch(e){setError(e instanceof Error?e.message:"Impossibile copiare il prodotto");return false;}
    finally{copyingRef.current=false;setCopyingProduct(false);}
  }
  function moveProductTo(index:number,target:number):boolean{
    if(copyingRef.current || savingRef.current || draftSaving || (readOnly&&!isNew) || !Number.isInteger(target) || target<0 || target>=doc.prodotti.length)return false;
    if(index===target)return true;
    update("prodotti",moveQuoteProductToIndex(withRowIds(doc.prodotti),index,target),true);
    remapReferences(i=>productIndexAfterMove(i,index,target));
    return true;
  }
  function removeProduct(index:number){
    if(copyingRef.current || savingRef.current || (readOnly&&!isNew))return;
    if(!releaseGroup(index))return;
    update("prodotti",withRowIds(doc.prodotti).filter((_:Product,i:number)=>i!==index),true);
    remapReferences(i=>i>index?i-1:i===index?-1:i);
  }
  // A draft is stored in MySQL even with missing client, product group or
  // commercial values. Server-side validations still apply to final quotes.
  async function persistDraft():Promise<number>{
    if(copyingRef.current || savingRef.current || draftSaving || saveDraftMutation.isPending)
      throw new Error("Salvataggio già in corso");
    setDraftSaving(true);
    setError("");
    try{
      const descriptionError=quoteProductDescriptionError(doc.prodotti);
      if(descriptionError)throw new Error(descriptionError);
      const time=work.snapshot(false);
      const result=await saveDraftMutation.mutateAsync({
        sourceId:draftIdRef.current??(!isNew?numericId:undefined),
        client:String(doc.cliente??""),
        reference:String(doc.riferimento_preventivo??""),
        productImages:await images.uploads(doc),
        dataJson:JSON.stringify({...alignSingleLabor(doc),tempo_preparazione:time,stato_preventivo:"bozza"}),
      });
      work.recorded(time);
      draftIdRef.current=result.id;
      setDraftMessage("Bozza salvata nell'archivio preventivi, anche se incompleta.");
      // Persistence is already confirmed: a refresh error must not report a failed save.
      void utils.quote.list.invalidate().catch(()=>{});
      return result.id;
    }catch(err){
      setError(err instanceof Error?err.message:"Impossibile salvare la bozza");
      throw err;
    }finally{
      setDraftSaving(false);
    }
  }
  async function saveDraftAndLeave(){
    if(hasPendingLocalInput){
      setError("Completa o annulla il nuovo gruppo prima di uscire: il nome non è incluso nella bozza.");
      return;
    }
    try{
      await persistDraft();
      if(blocker.state==="blocked")blocker.proceed();
    }catch{/* Never leave on failed persistence. */}
  }
  async function askDraft(){
    if(hasPendingLocalInput)return setError("Completa o annulla il nuovo gruppo prima di salvare la bozza.");
    const answer=await work.ask("draft");
    if(answer==="later")await saveDraftOnly();
    if(answer==="finish")await save("revision",true);
  }
  async function saveDraftOnly(){
    if(hasPendingLocalInput){
      setError("Completa o annulla il nuovo gruppo prima di salvare la bozza.");
      return;
    }
    try{
      work.pause();
      const id=await persistDraft();
      if(!isNew && id===numericId){
        // Updating an existing draft does not change route: reset the dirty
        // baseline here rather than accidentally disabling future guards.
        const persisted={...alignSingleLabor(doc),tempo_preparazione:work.snapshot(false),stato_preventivo:"bozza"};
        setDoc(persisted);
        setBaseline(JSON.stringify(persisted));
        setDirtyCalculation(true);
        void utils.quote.get.invalidate({id}).catch(()=>{});
      }else{
        allowLeaveRef.current=true;
        navigate("/preventivi/"+id,{replace:isNew,state:{pausePreparation:true}});
      }
    }catch{work.resume();}
  }
  const addGroup = async (index: number) => {
    setError("");
    try {
      const result = await createGroup.mutateAsync({ name: newGroupName.trim() });
      await utils.productGroup.list.invalidate();
      updateProduct(index,"gruppo_merceologico",result.name);
      setNewGroupIndex(null);
      setNewGroupName("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossibile creare il gruppo");
    }
  };
  const copyQuote = async () => {
    if(isSavedDraft){
      setError("Prima completa il preventivo: una bozza non va inviata al cliente.");
      return;
    }
    // v23: anche la copia per email/documento è un output al cliente e
    // richiede che ogni codice RAL «cotto» sia corretto.
    const ralTypedCopyError=quoteRalTypedCodeError(doc);
    if(ralTypedCopyError){
      setError(ralTypedCopyError);
      return;
    }
    setError("");
    setCopyMessage("");
    try {
      const missingModification=quoteModificationError(doc.prodotti);
      if((isNew || changed) && missingModification)throw new Error(missingModification);
      const descriptionError=quoteProductDescriptionError(doc.prodotti);
      if((isNew || changed) && descriptionError)throw new Error(descriptionError);
      if(!confirmActiveTreatments())return;
      const computed = dirtyCalculation || isNew ? calculateQuote(doc) : structuredClone(doc);
      const text = formatQuoteForCopy(computed);
      await navigator.clipboard.writeText(text);
      setCopyMessage("Dati del preventivo copiati. Puoi incollarli in un'email o documento.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossibile copiare il preventivo");
    }
  };
  const preview = useMemo(() => {
    if (dirtyCalculation || isNew) {
      try { return calculateQuote(doc); } catch { return null; }
    }
    return doc;
  }, [doc, dirtyCalculation, isNew]);
  const canExportPdf = preview !== null && !isSavedDraft &&
    !buildQuoteWizardSteps(doc).some(step =>
      // Reading/exporting an unchanged historical document must not rewrite it.
      !(readOnly && oldAllocation && step.field==="trattamenti_totale_euro") &&
      (step.field!=="oggetto_modifica" || isNew || changed) && quoteWizardStepError(
        !isNew && !changed ? {...step,maxLength:undefined} : step,doc));
  // v13: UN SOLO PDF cliente. Entrambi i pulsanti usano il generatore interno
  // (buildQuotePdfFile, deterministico): «Esporta PDF cliente» scarica il file,
  // «Prepara email» allega esattamente gli stessi byte (condivisione Web Share
  // oppure download + mailto). Il modello grafico è quello approvato
  // (2026_DDC90005_REV.2_CORRETTO.pdf).
  // v16: gli allegati del preventivo entrano nel PDF (pagine rasterizzate UNA
  // volta, tra il preventivo e le condizioni): export ed email restano identici.
  const buildCustomerPdfFile = async (): Promise<File | null> => {
    if (isSavedDraft) {
      setError("Prima completa il preventivo: una bozza incompleta non va inviata al cliente.");
      return null;
    }
    if (!canExportPdf) {
      setError(sharedTreatmentPlan(doc).error ?? "Completa i campi obbligatori prima di esportare il PDF cliente.");
      return null;
    }
    // v23: export ed email richiedono che ogni codice RAL «cotto» sia corretto.
    const ralTypedError=quoteRalTypedCodeError(doc);
    if (ralTypedError) {
      setError(ralTypedError);
      return null;
    }
    setError("");
    setPdfWarnings([]);
    try {
      const computed = dirtyCalculation || isNew ? calculateQuote(doc) : structuredClone(doc);
      if(!confirmActiveTreatments())return null;
      const choice=await work.askPdf();
      if(!choice)return null;
      if(choice.include)computed.tempo_preparazione=choice.time;
      let attachmentPages;
      if (!isNew && numericId > 0) {
        // L'indisponibilità dell'archivio allegati (es. tabella non attivata su
        // un ambiente) non deve impedire l'export: si avvisa e si va avanti.
        try {
          const metas = await utils.quoteAttachment.list.fetch({ quoteId: numericId });
          // v19: nel PDF cliente entrano solo gli allegati selezionati. NULL significa
          // allegato precedente alla scelta esplicita: mantiene il comportamento storico
          // (incluso). Gli esclusi non vengono recuperati né segnalati come avviso:
          // l'esclusione è una scelta dell'utente, non un errore di lettura.
          const selected = metas.filter(m => m.includeInPdf ?? true);
          if (selected.length) {
            const files = [];
            // v18: il recupero è per singolo allegato. Se una lettura fallisce
            // (es. integrità non superata) si conservano i file già recuperati,
            // si segnala il nome dell'allegato escluso e si continua col
            // successivo: l'export non si interrompe e il PDF resta completo.
            const notRetrieved: string[] = [];
            // list restituisce i più recenti prima: invertire per l'ordine di caricamento.
            for (const meta of [...selected].reverse()) {
              try {
                files.push(await utils.quoteAttachment.get.fetch({ quoteId: numericId, id: meta.id }));
              } catch {
                notRetrieved.push(meta.fileName);
              }
            }
            const en = doc.pdf_in_inglese === true;
            const result = await buildQuoteAttachmentPages(files, { language: en ? "en" : "it" });
            if (result.pages.length) attachmentPages = result.pages;
            // Avvisi di recupero e di conversione nello stesso contenitore:
            // prima i file non recuperati, poi quelli della rasterizzazione.
            setPdfWarnings([
              ...(notRetrieved.length ? [en
                ? `Attachments not retrieved, excluded from the PDF: ${notRetrieved.join(", ")}.`
                : `Allegati non recuperati, esclusi dal PDF: ${notRetrieved.join(", ")}.`] : []),
              ...result.warnings,
            ]);
          }
        } catch (err) {
          setPdfWarnings([doc.pdf_in_inglese === true
            ? `Attachments not included in the PDF: ${err instanceof Error ? err.message : "archive unavailable"}.`
            : `Allegati non inclusi nel PDF: ${err instanceof Error ? err.message : "archivio non disponibile"}.`]);
        }
      }
      const pdf = buildQuotePdfFile(computed, numericId || undefined, {
        revision: data?.rev,
        hideDocumentTotal: hideDocumentTotalInPdf,
        includePreparation: choice.include,
        productImages:await images.pdf(computed),
        attachmentPages,
      });
      return new File([pdf.bytes.buffer as ArrayBuffer], pdf.fileName, { type: "application/pdf" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossibile generare il file PDF del preventivo");
      return null;
    }
  };
  const exportCustomerPdf = async () => {
    setCopyMessage("");
    if (pdfBusy) return;
    setPdfBusy(true);
    try {
      const file = await buildCustomerPdfFile();
      if (!file) return;
      try {
        downloadQuotePdfFile(file);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Impossibile scaricare il PDF del preventivo");
      }
    } finally {
      setPdfBusy(false);
    }
  };
  // R3: condivisione del VERO file PDF (stesso documento cliente dell'export,
  // pagina 417 in coda). Dove il browser non accetta file, il mailto resta con
  // allegato MANUALE esplicito: il PDF viene scaricato e va allegato a mano.
  // v13: «Prepara email» si può usare direttamente, senza prima esportare.
  const emailCustomerPdf = async () => {
    setCopyMessage("");
    if (pdfBusy) return;
    setPdfBusy(true);
    let file: File | null = null;
    try {
      file = await buildCustomerPdfFile();
    } finally {
      setPdfBusy(false);
    }
    if (!file) return;
    if (canShareFiles(file)) {
      try {
        await shareQuotePdfFile(file, quoteEmailBody(doc));
        setCopyMessage("PDF condiviso come file: completa l'invio dall'app di posta scelta (es. Outlook).");
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError")
          setCopyMessage("Condivisione annullata: il PDF non è stato inviato.");
        else
          setError(err instanceof Error ? err.message : "Condivisione del PDF non riuscita");
      }
      return;
    }
    try {
      downloadQuotePdfFile(file);
      openMailClient(buildQuoteMailto(doc, numericId || undefined));
      setCopyMessage("Download del PDF richiesto. Allega manualmente il file nel programma di posta.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossibile preparare l'email con il PDF");
    }
  };
  async function save(mode: "revision" | "overwrite" = "revision",confirmed=false) {
    // React batches equal errors. Bring the message back into view on every retry.
    setSaveAttempt(n=>n+1);
    setError("");
    if(hasPendingLocalInput)return setError("Completa o annulla il nuovo gruppo prima di salvare il preventivo.");
    if (!doc.cliente?.trim()) return setError("Indicare il cliente");
    if (!Array.isArray(doc.prodotti) || doc.prodotti.length === 0) return setError("Inserire almeno un prodotto");
    const descriptionError=quoteProductDescriptionError(doc.prodotti);
    if(descriptionError)return setError(descriptionError);
    // v23: con un codice RAL «cotto» da correggere il salvataggio definitivo è
    // bloccato (la bozza resta consentita); l'errore nomina la riga.
    const ralTypedError=quoteRalTypedCodeError(doc);
    if(ralTypedError)return setError(ralTypedError);
    for (let i = 0; i < doc.prodotti.length; i++) {
      const p = doc.prodotti[i];
      if(isSeries(p)){
        const error=seriesProductError(p);
        if(error)return setError(`Prodotto ${i+1}: ${error}`);
        continue;
      }
      if(isForfait(p)){
        const error=forfaitProductError(p);
        if(error)return setError(`Prodotto ${i+1}: ${error}`);
        continue;
      }
      const listinoError=rowListinoInputError(p);if(listinoError)return setError(`Prodotto ${i+1}: ${listinoError}`);
      const inoxError=quoteInoxError(p);if(inoxError)return setError(`Prodotto ${i+1}: ${inoxError}`);
      const hasDocumentRal=!!doc.verniciatura_ral;
      const ottoneError=quoteOttoneError(p,hasDocumentRal);if(ottoneError)return setError(`Prodotto ${i+1}: ${ottoneError}`);
      if (!String(p.gruppo_merceologico ?? "").trim())
        return setError("Indicare un gruppo merceologico per il prodotto " + (i+1));
      if (!["ferro","ottone","inox","alluminio"].includes(String(p.materiale_prodotto ?? "")))
        return setError("Indicare il materiale per il prodotto " + (i+1));
    }
    const missingModification=quoteModificationError(doc.prodotti);
    if(missingModification)return setError(missingModification);
    if (!hasSavableChanges) return setError("Nessuna modifica rilevata");
    if (copyingRef.current || savingRef.current || create.isPending || revise.isPending || overwrite.isPending || finalizeDraftMutation.isPending || draftSaving) return;
    savingRef.current = true;
    try {
      const computed = dirtyCalculation || isNew ? calculateQuote(doc) : alignSingleLabor(structuredClone(doc));
      if(!confirmActiveTreatments())return;
      const assessment=quoteCostCompleteness(computed);
      if(assessment.issues.length&&computed.costi_incompleti_conferma!==assessment.signature){
        if(!window.confirm("Attribuzione dei costi incompleta:\n"+assessment.issues.join("\n")+"\n\nProcedere comunque? Il preventivo resterà segnalato come incompleto nei costi."))return;
      }
      const decision=confirmed?"finish":await work.ask("save");
      if(decision==="later"){
        savingRef.current=false;
        await saveDraftOnly();
        return;
      }
      if(decision!=="finish")return;
      computed.tempo_preparazione=work.snapshot(true);
      Object.assign(computed,withCostCompleteness(computed,true));
      computed.stato_preventivo="completo";
      const json = JSON.stringify(computed);
      if (!isNew && originalJson === json) return setError("Nessuna modifica rilevata");
      const payload = {
        client: String(doc.cliente),
        reference: String(doc.riferimento_preventivo ?? ""),
        targetTotal: computed.target_totale === null ? null : String(computed.target_totale),
        totalBeforeRebalance: String(computed.totale_pre_quadratura ?? 0),
        totalFinal: String(computed.totale_finale ?? 0),
        numProducts: computed.prodotti.length,
        generalNotes: String(computed.note_generali ?? ""),
        clientNotes: String(computed.note_cliente ?? ""),
        supplierNotes: String(computed.note_fornitori ?? ""),
        summary: String(computed.summary ?? ""),
        productImages:await images.uploads(computed),
        dataJson: json,
      };
      if(draftIdRef.current!==null){
        const result=await finalizeDraftMutation.mutateAsync({
          draftId:draftIdRef.current,...payload,
        });
        // The draft row is finalized in place. Update local state because
        // navigation to the exact same pathname can reuse this component.
        setDoc(computed);
        setBaseline(JSON.stringify(computed));
        setOriginalJson(json);
        setDirtyCalculation(false);
        setReadOnly(true);
        draftIdRef.current=null;
        void utils.quote.list.invalidate().catch(()=>{});
        void utils.quote.get.invalidate({id:result.id}).catch(()=>{});
        if(isNew){
          allowLeaveRef.current=true;
          navigate("/preventivi/"+result.id,{replace:true});
        }
      }else if(isNew){
        const result=await create.mutateAsync({...payload,targetTotal:payload.targetTotal??undefined});
        allowLeaveRef.current=true;
        navigate("/preventivi/"+result.id);
      }else if(mode === "overwrite"){
        if(!editToken) throw new Error("Riapri il preventivo prima di sovrascriverlo");
        const result=await overwrite.mutateAsync({id:numericId,expectedToken:editToken,...payload});
        const persisted=JSON.parse(result.dataJson) as QuoteDocument;
        setDoc(persisted);
        setBaseline(JSON.stringify(persisted));
        setOriginalJson(result.dataJson);
        setDirtyCalculation(false);
        setReadOnly(true);
        setDraftMessage("Versione attuale sovrascritta. Numero e revisione restano invariati.");
        void utils.quote.get.invalidate({id:numericId}).catch(()=>{});
      }else{
        const result=await revise.mutateAsync({sourceId:numericId,...payload});
        allowLeaveRef.current=true;
        navigate("/preventivi/"+result.id);
      }
      void utils.quote.list.invalidate().catch(()=>{});
      void utils.quote.outcomeSummary.invalidate().catch(()=>{});
      void utils.offer.nextNumber.invalidate().catch(()=>{});
      setRalUpgradeNotice(false);
    } catch (err) {
      work.resume();
      setError(err instanceof Error ? err.message : "Salvataggio fallito");
    } finally {
      savingRef.current=false;
    }
  }
  if (!isNew && isLoading) return <Layout><p>Caricamento preventivo...</p></Layout>;
  if (!isNew && !data) return <Layout><p>Preventivo non trovato.</p><Link to="/preventivi">Torna all'elenco</Link></Layout>;
  const locked = (readOnly && !isNew) || copyingProduct;
  const busy = pdfBusy || copyingProduct || draftSaving || create.isPending || revise.isPending ||
    overwrite.isPending || finalizeDraftMutation.isPending || attachmentBusy;
  const discardControl = !locked && <AlertDialog>
    <AlertDialogTrigger asChild>
      <button type="button" disabled={busy} title="Annulla senza salvare" aria-label="Annulla senza salvare"
        className={"inline-flex items-center justify-center gap-1 border border-red-300 bg-white px-2 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-40 "+
          (wizardMode ? "min-h-11 min-w-0 flex-1 rounded-xl" : "quote-discard h-9 shrink-0 rounded")}>
        <Undo2 size={16} className="shrink-0"/><span>Annulla<span className="quote-discard-detail"> senza salvare</span></span>
      </button>
    </AlertDialogTrigger>
    <AlertDialogContent>
      <AlertDialogHeader>
        <AlertDialogTitle>Uscire senza salvare?</AlertDialogTitle>
        <AlertDialogDescription>
          Perderai le modifiche e il tempo di preparazione non ancora salvati.{" "}
          {draftIdRef.current!==null
            ? "La bozza già salvata resterà in archivio con i suoi allegati."
            : isNew
              ? (initialCopy ? "La copia verrà scartata. Il preventivo originale resterà invariato." : "Non verrà creato alcun preventivo.")
              : "La versione salvata e gli allegati già archiviati resteranno disponibili."}
        </AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel>Continua a modificare</AlertDialogCancel>
        <AlertDialogAction disabled={busy} className="bg-red-700 text-white hover:bg-red-800" onClick={()=>{
          if (busy || savingRef.current || copyingRef.current) return;
          // This explicit discard is already confirmed. Keep the usual
          // save/draft prompt for all other navigation, including Back.
          allowLeaveRef.current=true;
          navigate("/preventivi",{replace:true});
        }}>Esci senza salvare</AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>;
  const imageControl = (index:number) => <QuoteProductImage index={index} images={images} imageKey={doc.prodotti[index]?.immagine_prodotto}
    locked={locked || draftSaving || create.isPending || revise.isPending || overwrite.isPending || finalizeDraftMutation.isPending} onChange={key=>{
      if(!work.running)work.resume();
      updateProduct(index,"immagine_prodotto",key);
    }}/>;
  const legacyCostModel = !(Number(doc.costi_comuni_versione) >= 2);
  const sharedTreatmentMode=treatmentMode(doc);
  const singleRow=singleLaborRow(doc);
  const commonHours=singleRow?singleLaborHours(doc,singleRow):doc.lavoro_ore_totali??0;
  const legacyEngineeringModel = !(Number(doc.costi_comuni_versione) >= 3);
  const laborPerPiece = doc.lavoro_modalita === "per_pezzo";
  const laborOverall = doc.lavoro_modalita === "complessivo";
  const upgradeCosts = () => {
    if (locked) return;
    if (!window.confirm(
      "Convertire questo preventivo alla progettazione per ore × tariffa oraria? " +
      "Il costo storico totale rimarrà identico: inizialmente verrà indicata 1 ora " +
      "con tariffa pari all'importo storico. Sostituisci questi valori provvisori con le ore e la tariffa effettive. " +
      "Le modifiche saranno memorizzate soltanto quando scegli uno dei comandi di salvataggio."
    )) return;
    try {
      setDoc(migrateQuoteToEngineeringHours(doc));
      setDirtyCalculation(true);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Conversione non riuscita");
    }
  };
  const quantityField=(p:Product,index:number,top:boolean)=>{
    const empty=p.quantita===""||p.quantita==null;
    const suggested=suggestedProductValue(p,"quantita");
    return <label className="flex min-w-0 flex-col gap-1 text-xs">
      <span className={top?"flex min-h-7 items-center font-medium":"font-medium text-slate-600"}>Quantità</span>
      <QuoteNumericInput kind="quantity" optional syncEmpty disabled={locked}
        id={`quote-product-${index}-quantita${top?"-top":""}`}
        aria-label={top?"Quantità prima del codice":"Quantità"}
        className={compactInputClass+" "+(empty?"quote-quantity-attention":suggested?suggestedInputClass:normalInputClass)}
        title={empty?"Inserisci la quantità del nuovo lotto":suggested?suggestedHint:"Quantità (pezzi)"}
        placeholder={empty?(top?"Pezzi":"Inserisci la quantità"):undefined}
        value={p.quantita??null} onChange={value=>updateProduct(index,"quantita",value)}/>
    </label>;
  };
  const saveLabel=isSavedDraft?"Completa preventivo":isNew?"Salva preventivo":"Salva nuova versione";
  const pdfLanguageSettings=<label title="Elabora diciture preventivo in inglese" className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm">
    <input type="checkbox" aria-label="Elabora diciture preventivo in inglese" className="h-4 w-4 accent-emerald-600" checked={doc.pdf_in_inglese===true} disabled={locked}
      onChange={e=>update("pdf_in_inglese",e.target.checked)}/> <span aria-hidden="true" className="text-base leading-none">🇬🇧</span> <span className="quote-language-label">Elabora diciture preventivo in inglese</span>
  </label>;
  const balanceControl=<QuoteBalance doc={doc} disabled={locked||(!hasStandardProducts&&!balanceGroups(doc).length)}
    invalid={!preview} onApply={next=>{setDoc(next);setDirtyCalculation(true);setError("");}}/>;
  return <Layout mobileWizard={wizardMode}>
    <div onChangeCapture={()=>{if(!readOnly&&!work.running)work.resume();}} className={wizardMode?"w-full min-w-0":"w-full max-w-screen-2xl mx-auto space-y-5 pb-10"}>
      {blocker.state==="blocked" && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/60 p-4">
          <div role="dialog" aria-modal="true" aria-labelledby="quote-leave-title"
            className="w-full max-w-lg rounded-xl bg-white p-6 shadow-2xl space-y-4">
            <h2 id="quote-leave-title" className="text-lg font-semibold text-slate-900">
              Hai finito o riprenderai il preventivo più tardi?
            </h2>
            <p className="text-sm text-slate-700">
              Puoi salvare i dati e il tempo di preparazione come
              <strong> bozza anche se incompleto</strong> e riprenderlo dall'archivio.
            </p>
            {error && <p role="alert" className="rounded bg-red-50 p-2 text-sm text-red-800">{error}</p>}
            {hasPendingLocalInput && <p role="note" className="rounded bg-amber-50 p-2 text-sm text-amber-900">Completa o annulla il nome del nuovo gruppo prima di uscire: non viene salvato nella bozza.</p>}
            <div className="flex flex-col sm:flex-row sm:flex-wrap justify-end gap-2">
              <button type="button" disabled={draftSaving} onClick={()=>blocker.reset()}
                className="rounded-lg border px-4 py-2.5 text-sm font-medium">
                Continua a compilare
              </button>
              <button type="button" disabled={draftSaving} onClick={()=>blocker.proceed()}
                className="rounded-lg border border-red-200 px-4 py-2.5 text-sm font-medium text-red-700">
                Esci senza salvare
              </button>
              <button type="button" disabled={draftSaving||hasPendingLocalInput} onClick={()=>{blocker.reset();void save("revision",true);}}
                className="rounded-lg border border-emerald-700 px-4 py-2.5 text-sm font-medium text-emerald-800">
                Ho finito · Verifica e salva
              </button>
              <button type="button" disabled={draftSaving||hasPendingLocalInput} onClick={()=>void saveDraftAndLeave()}
                className="rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">
                {draftSaving?"Salvataggio...":"Salva bozza ed esci"}
              </button>
            </div>
          </div>
        </div>
      )}
      {copyingProduct&&<p role="status">Copia prodotto e assegnazione del nuovo codice in corso…</p>}
      {initialCopy && <p className="text-sm text-slate-700">Copia in modifica. Il primo salvataggio assegna un nuovo numero. Puoi caricare gli allegati necessari per questo preventivo.</p>}
      {work.panel}
      {wizardMode&&pdfLanguageSettings}
      {oldAllocation && readOnly && <p role="note" className="rounded-lg border border-amber-400 bg-amber-50 p-3 text-sm">Questo preventivo conserva il riparto storico dei trattamenti. In modifica il calcolo escluderà i prodotti grezzi. Verifica gli importi prima di salvare.</p>}
      {ralUpgradeNotice&&<div role="note" className="rounded-lg border border-amber-400 bg-amber-50 p-3 text-sm">Supplementi RAL aggiornati anche per i prodotti di serie. Controlla il nuovo totale e salva il preventivo per registrare la correzione.</div>}
      {!(readOnly && oldAllocation) && quoteCostCompleteness(doc).issues.length>0&&<div role="note" className="rounded-lg border border-amber-400 bg-amber-50 p-3 text-sm text-amber-950"><strong>Attribuzione dei costi incompleta</strong><ul>{quoteCostCompleteness(doc).issues.map(issue=><li key={issue}>{issue}</li>)}</ul></div>}
      {wizardMode ? (
        <QuoteMobileWizard discardControl={discardControl} imageControl={imageControl} balanceControl={balanceControl}
          doc={doc} preview={preview} locked={locked} isNew={isNew}
          numericId={numericId} isSavedDraft={isSavedDraft}
          groups={groupsQuery.data??[]} loadingGroups={groupsQuery.isLoading}
          error={error} draftMessage={draftMessage} copyMessage={copyMessage} pdfWarnings={pdfWarnings}
          busy={busy}
          unsavedChanges={unsavedChanges||ralUpgradeNotice}
          onUnsavedLocalChange={setWizardLocalDirty}
          hideDocumentTotalInPdf={hideDocumentTotalInPdf}
          onHideDocumentTotalInPdfChange={setHideDocumentTotalInPdf}
          customObjects={Array.isArray(doc.oggetti_modifica_personalizzati)?(doc.oggetti_modifica_personalizzati as string[]):[]}
          onRenameObject={handleRenameObject}
          onUpdate={update} onUpdateProduct={updateProduct} confirmTreatment={confirmTreatment}
          onAddProduct={()=>update("prodotti",[...doc.prodotti,{...blankProduct(),nero_standard_goffrato:allStandardBlackTextured(doc.prodotti)}],true)}
          onCopyProductAndScaleLot={copyProduct}
          onMoveProductTo={moveProductTo}
          onRemoveProduct={removeProduct}
          onGroupRenamed={groupRenamed} quoteEditToken={editToken}
          onCreateGroup={async(index,name)=>{
            try{
              const result=await createGroup.mutateAsync({name});
              await utils.productGroup.list.invalidate();
              updateProduct(index,"gruppo_merceologico",result.name);
            }catch(err){
              setError(err instanceof Error?err.message:"Impossibile creare il gruppo");
              throw err;
            }
          }}
          onTemporaryCode={(index, code, ral)=>{ updateProduct(index,"codice",code.code); updateProduct(index,"codice_temporaneo",code); updateProduct(index,"materiale_prodotto",({I:"ferro",X:"inox","6":"inox",B:"ottone",A:"alluminio"} as Record<string,string>)[code.material]); update("verniciatura_ral",ral,true); }}
          ralSettings={<RalSettings value={doc.verniciatura_ral??null} disabled={locked} onChange={value=>update("verniciatura_ral",value,true)} result={preview?.ral_riepilogo} standardFinish={<StandardBlackFinishGroup rows={doc.prodotti} disabled={locked} onChange={value=>update("prodotti",withStandardBlackFinish(doc.prodotti,value))}/>}/> }
          attachments={<QuoteAttachments onBusyChange={setAttachmentBusy} key={id??"new"} quoteId={isNew?null:numericId} ensureQuoteId={persistDraft} disabled={draftSaving}/> }
          onSave={()=>void save()} onSaveOverwrite={()=>void save("overwrite")} onSaveDraft={()=>void askDraft()}
          onCopy={()=>void copyQuote()} onExportPdf={exportCustomerPdf} onEmailPdf={emailCustomerPdf} onEdit={beginEdit}
          onUpgrade={upgradeCosts} onDesktop={()=>chooseMobileView(false)}
        />
      ) : (
        <>
      {/* Only the controls and total stay pinned as the product list scrolls. */}
      <div className="flex items-center justify-between">
        <div className="flex min-w-0 items-center justify-between gap-3">
          <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
            <div className="flex min-w-0 items-center gap-2">
              <Link to="/preventivi" className="shrink-0 p-2 border rounded" aria-label="Torna ai preventivi"><ArrowLeft size={16}/></Link>
              <h1 className="min-w-0 truncate text-base font-bold md:text-lg">{isNew ? "Nuovo preventivo una tantum" : "Preventivo " + (quoteDocumentNumber(doc) ?? "#" + numericId) + " — rev. " + (data?.rev ?? 1)}</h1>
            </div>
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-600">
              <input type="checkbox" className="h-4 w-4 accent-emerald-600"
                checked={wizardMode} onChange={e=>chooseMobileView(e.target.checked)}/>
              Visualizzazione cellulare (Wizard)
            </label>
          </div>
        </div>
      </div>
      <div className="quote-editor-header z-30 -mx-2 rounded-xl border border-slate-200 bg-white p-2 shadow-md md:sticky md:top-0">
        <div className="quote-header-toolbar flex min-w-0 flex-wrap items-center gap-1 md:flex-nowrap">
          <div className="quote-header-tools flex min-w-0 flex-wrap items-center gap-1 text-xs md:flex-nowrap">
            {!locked && <button type="button" onClick={()=>update("prodotti",[...doc.prodotti,{...blankProduct(),nero_standard_goffrato:allStandardBlackTextured(doc.prodotti)}],true)}
              className="border border-emerald-600 text-emerald-700 rounded flex gap-2"
              aria-label="Aggiungi prodotto" title="Aggiungi prodotto">
              <Plus size={16}/> <span className="action-caption primary-caption">Aggiungi prodotto</span>
            </button>}
            <QuoteAttachments onBusyChange={setAttachmentBusy} noticeArea={noticeArea} key={id??"new"} quoteId={isNew?null:numericId} ensureQuoteId={persistDraft} disabled={draftSaving}/>
            <button type="button" onClick={copyQuote} title="Copia per email / documento" aria-label="Copia per email / documento"
              className="border border-emerald-600 text-emerald-700 rounded flex gap-2">
              <Copy size={16}/> <span className="action-caption">Copia</span>
            </button>
            {pdfLanguageSettings}
            <button type="button" onClick={exportCustomerPdf} disabled={!canExportPdf || pdfBusy}
              className="flex h-9 w-full items-center justify-center gap-2 rounded border border-slate-300 px-2 text-xs text-slate-700 disabled:opacity-40"
              aria-label="Esporta PDF cliente" title="Esporta PDF cliente">
              <FileText size={16}/> <span className="action-caption primary-caption">Esporta PDF cliente</span>
            </button>
            <button type="button" onClick={emailCustomerPdf} disabled={!canExportPdf || pdfBusy}
              className="flex h-9 w-full items-center justify-center gap-2 rounded border border-emerald-600 px-2 text-xs text-emerald-700 disabled:opacity-40"
              aria-label="Prepara email (PDF da allegare)" title="Prepara email (PDF da allegare)">
              <Mail size={16}/> <span className="action-caption primary-caption">Prepara email</span>
            </button>
            <label className="flex h-9 w-full cursor-pointer items-center gap-2 rounded border border-slate-200 px-2 text-xs font-medium leading-4"
              title="Nascondi totale documento nel PDF cliente">
              <input type="checkbox" className="h-4 w-4 shrink-0 accent-emerald-600"
                aria-label="Nascondi totale documento nel PDF cliente"
                checked={hideDocumentTotalInPdf} onChange={e=>setHideDocumentTotalInPdf(e.target.checked)}/>
              <EyeOff size={15} aria-hidden="true"/><span className="action-caption">Nascondi totale PDF</span>
            </label>
          <div className="flex flex-wrap items-center gap-1 md:flex-nowrap" data-testid="quote-primary-actions">
            {locked ? <button type="button" disabled={copyingProduct} title="Modifica" className="col-span-2 flex h-9 items-center justify-center gap-2 rounded bg-emerald-600 px-3 text-white disabled:opacity-40" onClick={beginEdit}>{copyingProduct?"Copia in corso…":<><Pencil size={16}/> Modifica</>}</button>
            : <>
              <button type="button" aria-label="Ricalcola" title="Ricalcola" className="flex h-9 items-center justify-center gap-2 rounded border px-2" onClick={() => { try { if(!confirmActiveTreatments())return; setDoc(calculateQuote(doc)); setDirtyCalculation(false); setError(""); } catch(e) { setError(e instanceof Error ? e.message : "Errore ricalcolo"); } }}><Calculator size={16}/> <span className="action-caption">Ricalcola</span></button>
              <button type="button" disabled={draftSaving || overwrite.isPending || revise.isPending || !unsavedChanges} onClick={()=>void askDraft()}
                title="Salva bozza" aria-label={draftSaving?"Salvataggio...":"Salva bozza"}
                className="flex h-9 items-center gap-1 rounded border border-emerald-600 px-2 font-medium text-emerald-700 disabled:opacity-40">
                <FilePenLine size={16}/> <span className="save-caption">{draftSaving?"Salvataggio...":"Salva bozza"}</span>
              </button>
              <button type="button" disabled={create.isPending || revise.isPending || overwrite.isPending || finalizeDraftMutation.isPending || draftSaving || !hasSavableChanges}
                title={hasSavableChanges?saveLabel:"Nessuna modifica da salvare"} aria-label={saveLabel} className="col-span-2 flex h-9 w-full items-center justify-center gap-2 rounded bg-emerald-600 px-3 text-white disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-600" onClick={()=>void save()}>
                <FilePlus2 size={16}/> <span className="save-caption">{saveLabel}</span>
              </button>
              {!isNew && !isSavedDraft && <button type="button"
                disabled={overwrite.isPending || revise.isPending || draftSaving || !hasSavableChanges}
                title={hasSavableChanges?"Salva e sovrascrivi versione attuale":"Nessuna modifica da salvare"} aria-label="Salva e sovrascrivi versione attuale" className="col-span-2 flex min-h-9 items-center justify-center gap-2 rounded bg-sky-700 px-2 py-1 text-xs text-white disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-600"
                onClick={()=>void save("overwrite")}>
                <Save size={16} className="shrink-0"/> <span className="save-caption">Sovrascrivi</span>
              </button>}
            </>}
          </div>
          </div>
          {discardControl}
          <QuoteTotal value={preview?.totale_finale ?? preview?.totale}/>
        </div>
      </div>
      <div ref={setNoticeArea} className="empty:hidden [&>p]:max-w-none"/>
        <section className="quote-header-fields grid items-end gap-2 rounded-xl border border-slate-200 bg-white p-3">
          {(["cliente","riferimento_preventivo","titolo_preventivo"] as const).map(key=>
            <label key={key} className="flex min-w-0 flex-col gap-1 text-sm">
              <span className="font-medium">{key === "cliente" ? "Cliente *" : key === "riferimento_preventivo" ? "Riferimento Interno" : "Riferimento Cliente"}</span>
              <input className="w-full min-w-0 border rounded p-2 disabled:bg-slate-100" value={doc[key] ?? ""} disabled={locked}
                onChange={e=>update(key,e.target.value)}/>
            </label>)}
          <label className="flex min-w-0 flex-col gap-1 text-sm">
            <span className="font-medium">Consegna stimata (settimane, facoltativo)</span>
            <QuoteNumericInput kind="integer" optional className="w-full min-w-0 border rounded p-2 disabled:bg-slate-100"
              aria-label="Consegna stimata (settimane)"
              disabled={locked} value={doc.consegna_settimane ?? null}
              onChange={value=>update("consegna_settimane",value)}/>
          </label>
          {balanceControl}
        </section>
      {draftMessage && <div role="status" className="rounded border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">{draftMessage}</div>}
      {copyMessage && <div role="status" className="text-sm bg-emerald-50 border border-emerald-200 text-emerald-900 rounded p-3">{copyMessage}</div>}
      {pdfWarnings.length>0 && <div role="alert" className="text-sm bg-amber-50 border border-amber-300 text-amber-900 rounded p-3">
        {pdfWarnings.map((w,i)=><p key={i}>{w}</p>)}
      </div>}
      {error && <div role="alert" ref={errorAlertRef} className="border border-red-400 bg-red-50 p-3 rounded text-red-800">{error}</div>}
      {!isNew && <div className="text-sm text-amber-800 bg-amber-50 border border-amber-200 p-3 rounded">
        {isSavedDraft
          ? "BOZZA: puoi completare i campi mancanti oppure salvarla ancora. Solo «Completa preventivo» applica le verifiche obbligatorie e rende il documento definitivo."
          : "Puoi salvare una nuova versione oppure sovrascrivere quella visualizzata. La sovrascrittura mantiene numero e revisione. I calcoli storici sono preservati finché non modifichi i dati economici."}
      </div>}
      {hasStandardProducts && (legacyCostModel ? (
        <section className="rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-2">
          <h2 className="font-semibold text-amber-950">Preventivo con struttura costi storica</h2>
          <p className="text-sm text-amber-900">
            In questa versione storica progettazione e trattamenti sono ancora imputati ai singoli prodotti.
            I calcoli rimangono quelli originali finché non scegli di convertirli.
          </p>
          {locked
            ? <p className="text-sm text-amber-900">Se vuoi adottare i costi comuni, premi prima «Modifica», poi «Converti al nuovo modello».</p>
            : <button type="button" onClick={upgradeCosts}
                className="rounded-lg bg-amber-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-amber-900">
                Converti al nuovo modello costi
              </button>}
        </section>
      ) : (
        <section className="bg-white border rounded-xl p-3 md:p-4 space-y-3">
          <div>
            <h2 className="font-semibold text-lg">Attribuzione dei costi comuni</h2>
            <p className="text-xs text-slate-600 mt-1">
              La progettazione si inserisce una sola volta. La quota €/pezzo è il totale diviso
              per la somma delle quantità di tutti i prodotti.
              Le righe a forfait e di serie sono escluse dalla ripartizione. Nessun costo comune viene sommato due volte.
            </p>
          </div>
          <div className="flex flex-wrap items-start gap-x-6 gap-y-3">
            {legacyEngineeringModel ? (
              <div className="flex w-full max-w-[38rem] flex-col gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3">
                <label className="flex flex-col gap-1 text-sm">
                  <span className="font-medium">Progettazione totale € (modello precedente)</span>
                  <QuoteNumericInput kind="euro" value={doc.progettazione_totale_euro ?? 0}
                    disabled={locked} onChange={value=>update("progettazione_totale_euro",value,true)}
                    className="w-full min-w-0 rounded-lg border border-slate-300 p-2.5 disabled:bg-slate-100"/>
                </label>
                <p className="text-xs text-amber-950">
                  Questa revisione conserva il costo diretto in euro. Per usare ore × tariffa
                  converti esplicitamente al nuovo modello, senza sovrascrivere lo storico.
                </p>
                {!locked && <button type="button" onClick={upgradeCosts}
                  className="rounded-lg bg-amber-800 px-3 py-2 text-sm font-semibold text-white">
                  Converti progettazione in ore × tariffa
                </button>}
              </div>
            ) : (
              <div className="flex w-full max-w-[38rem] flex-col gap-2">
                <div className="flex flex-wrap items-end gap-2">
                  <label className="flex min-w-0 flex-col gap-1 text-xs">
                    <span className="font-medium" title="Ore complessive di progettazione">Ore<br/>progettazione</span>
                    <QuoteNumericInput kind="decimal" value={doc.progettazione_ore ?? 0}
                      aria-label="Ore progettazione"
                      disabled={locked} onChange={value=>update("progettazione_ore",value,true)}
                      style={{width:"calc(4ch + 1rem + 2px)"}} size={4}
                      className={compactInputClass+" "+normalInputClass}/>
                  </label>
                  <label className="flex min-w-0 flex-col gap-1 text-xs">
                    <span className="font-medium" title="Costo orario progettazione (€/h)">Progettazione<br/>€/h</span>
                    <QuoteNumericInput kind="euro" value={doc.costo_progettazione_ora ?? 50}
                      aria-label="Progettazione €/h"
                      disabled={locked} onChange={value=>update("costo_progettazione_ora",value,true)}
                      style={{width:"calc(6ch + 1rem + 2px)"}} size={6}
                      className={compactInputClass+" "+(Number(doc.costo_progettazione_ora??50)===50?suggestedInputClass:normalInputClass)}
                      title={Number(doc.costo_progettazione_ora??50)===50?suggestedHint:undefined}/>
                  </label>
                  <div className="flex min-w-0 max-w-full items-end gap-2">
                  {!singleRow && <label className="flex w-[23rem] min-w-0 flex-col gap-1 text-xs">
                    <span className="font-medium">Imputazione ore di lavorazione</span>
                    <select value={doc.lavoro_modalita ?? "per_prodotto"} disabled={locked}
                      onChange={e=>update("lavoro_modalita",e.target.value,true)}
                      className={compactInputClass+" "+normalInputClass}>
                      <option value="complessivo">Ore di lavoro imputate complessivamente</option>
                      <option value="per_prodotto">Ore di lavoro imputate per ciascun prodotto</option>
                      {laborPerPiece && <option value="per_pezzo">Ore per singolo pezzo (modalità precedente)</option>}
                    </select>
                  </label>}
                {(laborOverall || singleRow) && <label className="flex shrink-0 flex-col gap-1 text-xs">
                  <span className="font-medium">Ore totali<br/>lavorazione</span>
                  <QuoteNumericInput kind="hours" aria-label="Ore totali di lavorazione dell'offerta" style={{width:"calc(9ch + 1.25rem)"}} size={9} value={commonHours} disabled={locked}
                    onChange={value=>update("lavoro_ore_totali",value,true)}
                    className={compactInputClass+" "+normalInputClass}/>
                </label>}
                  </div>
                </div>
                <p className="text-xs text-slate-600">
                  {singleRow
                    ? "Un solo prodotto da lavorare. Puoi inserire le ore qui o sulla riga del prodotto. Il tempo viene conteggiato una sola volta."
                    : laborOverall
                    ? "Il monte ore viene ripartito automaticamente sulle righe in proporzione ai pezzi. Le quantità modificano la ripartizione, non le ore totali inserite."
                    : laborPerPiece
                    ? "Questo preventivo usa la modalità precedente: ore per singolo pezzo. Scegli 'per ciascun prodotto' per convertirle in ore totali della riga conservando il costo attuale; poi puoi modificarle."
                    : "Inserisci in ogni riga le ore necessarie per realizzare tutti i pezzi di quel prodotto. Le ore per pezzo si ottengono dividendo per la quantità della riga."}
                </p>
                <p className="text-xs text-slate-600">
                  Costo comune: <strong>€ {euro(preview?.costi_comuni_riepilogo?.progettazione_totale)}<FormulaTooltip label="Costo totale di progettazione" formula={CALCULATION_FORMULAS.quote.engineeringTotal}/></strong>
                  {" "}(ore × tariffa), diviso tra {preview?.costi_comuni_riepilogo?.quantita_totale ?? "—"} pezzi:
                  <strong> € {euroDetailed(preview?.costi_comuni_riepilogo?.progettazione_cad)}<FormulaTooltip label="Quota di progettazione per pezzo" formula={CALCULATION_FORMULAS.quote.engineeringPerPiece}/>/pz</strong>.
                </p>
              </div>
            )}
            <div className="w-full max-w-[23rem] space-y-2">
              <QuoteTreatmentChoice doc={doc} disabled={locked} inputClass={compactInputClass+" "+normalInputClass}
                onChange={value=>update("trattamenti_modalita",value,true)}/>
              {sharedTreatmentMode === "globale" ? (
                <label className="flex flex-col gap-1 text-sm">
                  <span className="font-medium">Costo totale trattamenti dell'offerta (€)</span>
                  <QuoteNumericInput kind="euro" aria-label="Costo totale trattamenti dell'offerta (€)" value={doc.trattamenti_totale_euro ?? 0}
                    disabled={locked} onChange={value=>update("trattamenti_totale_euro",value,true)}
                    className={compactInputClass+" "+normalInputClass}/>
                  <span className="text-xs text-slate-500">
                    {oldAllocation && readOnly ? "Quota storica" : "Quota sui pezzi non grezzi da lavorare"} {preview ? euroDetailed(preview.costi_comuni_riepilogo?.trattamenti_globali_cad)+" €/pz" : "—"}
                    {preview?.costi_comuni_riepilogo?.quantita_trattamenti!=null && <> su {preview.costi_comuni_riepilogo.quantita_trattamenti} pz</>}
                    <FormulaTooltip label="Trattamenti comuni per pezzo" formula={CALCULATION_FORMULAS.quote.globalTreatmentPerPiece}/>
                  </span>
                </label>
              ) : sharedTreatmentMode === "ore_lavoro" ? (
                <p role="note" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-950">
                  Includi il tempo dei trattamenti nelle ore di lavorazione. Il costo separato è pari a zero.
                </p>
              ) : (
                <p className="text-xs text-slate-600">
                  Inserisci il costo trattamento €/pezzo sotto ciascun prodotto.
                  Non viene applicata alcuna quota comune di trattamenti.
                </p>
              )}
            </div>
          </div>
          <p className="text-xs text-slate-500">
            Le modalità di trattamento sono alternative, mai cumulative. Cambiare modalità
            conserva i valori della modalità inattiva per poterli ripristinare, ma non li conteggia.
          </p>
        </section>
      ))}
      {doc.prodotti.some((p:Product)=>!isForfait(p)) && <RalSettings value={doc.verniciatura_ral??null} disabled={locked} onChange={value=>update("verniciatura_ral",value,true)} result={preview?.ral_riepilogo} standardFinish={<StandardBlackFinishGroup rows={doc.prodotti} disabled={locked} onChange={value=>update("prodotti",withStandardBlackFinish(doc.prodotti,value))}/>}/>}

      <div className="flex justify-between items-center">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <h2 className="font-semibold text-xl">Prodotti ({doc.prodotti?.length ?? 0})</h2>
          <span className="inline-flex items-center gap-1.5 text-xs text-slate-600">
            <span aria-hidden="true" className="inline-block h-3.5 w-3.5 rounded border border-sky-300 bg-sky-50"/>
            Azzurro = valore iniziale proposto, modificabile
          </span>
        </div>
      </div>
      {(doc.prodotti as Product[]).map((p,index)=>
        <section key={p._rowId??index} className="bg-white border rounded-xl p-3 md:p-4 space-y-2.5">
          <div className="-mx-3 -mt-3 md:-mx-4 md:-mt-4 flex flex-wrap justify-between items-center gap-3 rounded-t-xl bg-sky-500 px-3 py-3 md:px-4 text-slate-950">
            <div className="flex flex-wrap items-center gap-4">
              <h3 className="text-base font-bold">Prodotto {index+1}</h3>
              <label className="flex items-center gap-2 text-sm font-semibold">
                <input type="checkbox" className="h-4 w-4 accent-emerald-700" disabled={locked} checked={isForfait(p)}
                  onChange={e=>{if(newGroupIndex===index)setNewGroupIndex(null);updateProduct(index,"a_forfait",e.target.checked);}}/> Preventiva a forfait
              </label>
              <label className="flex items-center gap-2 text-sm font-semibold">
                <input type="checkbox" className="h-4 w-4 accent-emerald-700" disabled={locked} checked={isSeries(p)}
                  onChange={e=>{if(newGroupIndex===index)setNewGroupIndex(null);updateProduct(index,"prodotto_di_serie",e.target.checked);}}/> Prodotto di serie
              </label>
            </div>
            <div className="flex items-center gap-2">
            {isFixedPrice(p) && imageControl(index)}
            {!locked&&<QuoteProductOrder index={index} count={doc.prodotti.length} disabled={draftSaving} onMoveTo={target=>moveProductTo(index,target)}/>}
            {!locked&&<button type="button" aria-label={`Copia prodotto ${index+1}`} title="Copia subito sotto, con nuova quantità e nuovo codice temporaneo" className="rounded p-1 hover:bg-white/30" onClick={()=>void copyProduct(index)}><Copy size={17}/></button>}
            {!locked && doc.prodotti.length > 1 && <button title="Rimuovi prodotto" className="rounded p-1 text-red-950 hover:bg-white/30" onClick={()=>removeProduct(index)}><Trash2 size={17}/></button>}
            </div>
          </div>
          {isSeries(p) ? <QuoteSeriesFields product={p} calculated={preview?.prodotti?.[index]} ral={doc.verniciatura_ral??null} disabled={locked} onChange={(key,value)=>updateProduct(index,key,value)}/> : isForfait(p) ? <QuoteForfaitFields product={p} disabled={locked} onChange={(key,value)=>updateProduct(index,key,value)}/> : <>
          <div className="quote-product-info grid gap-2">
            <div className="grid min-w-0 grid-cols-[4.75rem_minmax(0,1fr)] gap-2">
            {quantityField(p,index,true)}
            <div className="flex min-w-0 flex-col gap-1 text-xs">
              <div className="quote-code-label flex min-h-7 flex-wrap items-center justify-between gap-1">
                <label htmlFor={"product-code-"+index} className="font-medium">Codice articolo</label>
                <div className="flex shrink-0 items-center gap-1">
                {imageControl(index)}
                <TemporaryProductCode disabled={locked} ral={doc.verniciatura_ral??null} onApply={(code,ral)=>{
                  updateProduct(index,"codice",code.code); updateProduct(index,"codice_temporaneo",code);
                  updateProduct(index,"materiale_prodotto",({I:"ferro",X:"inox","6":"inox",B:"ottone",A:"alluminio"} as Record<string,string>)[code.material]);
                  update("verniciatura_ral",ral,true);
                }}/>
                </div>
              </div>
              <ArticleCodeInput id={"product-code-"+index} className={compactInputClass+" "+normalInputClass} disabled={locked} value={p.codice??""}
                protectedPrefix={!doc.verniciatura_ral?manualTemporaryCodePrefix(p.codice_temporaneo):null}
                onChange={value=>updateProduct(index,"codice",value)}/>
              {/* v23: avviso per codice digitato con RAL «cotto» + anteprima codice PDF */}
              <RalTypedCodeNotice product={p} ral={doc.verniciatura_ral??null} disabled={locked} onUseStandard={code=>updateProduct(index,"codice",code)}/>
            </div>
            </div>
            <label className="flex min-w-0 flex-col gap-1 text-xs">
              <span className="flex min-h-7 items-center justify-between gap-2">
                <span className="font-medium">Descrizione *</span>
                <span id={"description-count-"+index} className={String(p.descrizione??"").length>QUOTE_PRODUCT_DESCRIPTION_MAX_LENGTH?"text-red-700":"text-slate-500"}>
                  {String(p.descrizione??"").length}/{QUOTE_PRODUCT_DESCRIPTION_MAX_LENGTH}
                </span>
              </span>
              <input className={compactInputClass+" "+normalInputClass} disabled={locked} value={p.descrizione??""}
                aria-label="Descrizione *" maxLength={QUOTE_PRODUCT_DESCRIPTION_MAX_LENGTH}
                aria-describedby={"description-count-"+index}
                aria-invalid={!locked && String(p.descrizione??"").length>QUOTE_PRODUCT_DESCRIPTION_MAX_LENGTH}
                title="Massimo 60 caratteri, spazi inclusi"
                onChange={e=>updateProduct(index,"descrizione",e.target.value)}/>
            </label>
            <div className="flex min-w-0 flex-col gap-1 text-xs">
              <div className="flex min-h-7 items-center justify-between gap-1"><label htmlFor={"group-"+index} className="font-medium">Gruppo merceologico *</label>
                <ProductGroupRename disabled={locked} group={groupsQuery.data?.find(g=>g.name===p.gruppo_merceologico)} onRenamed={groupRenamed} quoteId={isNew?undefined:numericId} quoteToken={editToken}/></div>
              <SearchableSelect id={"group-"+index} label="Gruppo merceologico *" disabled={locked} className={compactInputClass+" "+normalInputClass}
                value={p.gruppo_merceologico??""} onChange={value=>updateProduct(index,"gruppo_merceologico",value)}
                options={(groupsQuery.data??[]).map(g=>({value:g.name,label:g.name}))}/>

              {!locked && (newGroupIndex === index
                ? <div className="flex flex-wrap items-center gap-2 mt-1">
                    <input aria-label="Nome nuovo gruppo merceologico" autoFocus maxLength={120} className="border rounded p-2 flex-1 min-w-32"
                      value={newGroupName} placeholder="Es. Bandelle a T" onChange={e=>setNewGroupName(e.target.value)}
                      onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();void addGroup(index);}}}/>
                    <button type="button" disabled={createGroup.isPending || newGroupName.trim().length<2}
                      className="px-3 py-2 rounded bg-emerald-600 text-white disabled:opacity-50" onClick={()=>void addGroup(index)}>Crea e seleziona</button>
                    <button type="button" className="border rounded px-3 py-2" onClick={()=>setNewGroupIndex(null)}>Annulla</button>
                  </div>
                : <button type="button" className="text-left text-emerald-700 underline text-xs mt-1"
                    onClick={()=>{setNewGroupName("");setNewGroupIndex(index);}}>+ Crea un nuovo gruppo merceologico</button>)}
            </div>
            <div className="flex min-w-0 flex-col gap-1 text-xs">
              <label className="flex flex-col gap-1"><span className="flex min-h-7 items-center font-medium">Materiale *</span>
              <select className={compactInputClass+" "+normalInputClass} disabled={locked}
                value={p.materiale_prodotto ?? ""} onChange={e=>updateProduct(index,"materiale_prodotto",e.target.value)}>
                <option value="">Seleziona materiale</option>
                <option value="ferro">Ferro</option>
                <option value="ottone">Ottone</option>
                <option value="inox">Inox</option>
                <option value="alluminio">Alluminio</option>
              </select></label>
              <QuoteInoxChoice product={p} disabled={locked} onChange={value=>updateProduct(index,"inox_aisi",value)}/>
            </div>
          </div>
          {isNaturalTemporaryCode(p.codice) && <p className="text-xs text-slate-600">
            <span>Grezzo/naturale · senza verniciatura</span>
            {(legacyCostModel || sharedTreatmentMode==="per_prodotto") &&
              <span className="ml-2 font-medium text-emerald-800">Trattamenti facoltativi</span>}
            {!legacyCostModel && sharedTreatmentMode==="globale" && !(readOnly && oldAllocation) &&
              <span className="ml-2 font-medium text-emerald-800">Escluso dai trattamenti globali</span>}
          </p>}
          {!doc.verniciatura_ral && !isNaturalTemporaryCode(p.codice) && <StandardBlackFinish value={p.nero_standard_goffrato} disabled={locked}
            onChange={value=>updateProduct(index,"nero_standard_goffrato",value)}/>}
          <QuoteModificationObjectFields value={p.oggetto_modifica} disabled={locked}
            idPrefix={`quote-product-${index}-modification`}
            customObjects={Array.isArray(doc.oggetti_modifica_personalizzati)?(doc.oggetti_modifica_personalizzati as string[]):[]}
            onRename={handleRenameObject}
            onChange={value=>updateProduct(index,"oggetto_modifica",value)}/>
          <QuoteMaterialCostFields product={p} disabled={locked} placement="dimensions"
            onChange={(key,value)=>updateProduct(index,key,value)}/>
          <div className="quote-row-inputs grid items-end gap-2">
            {fields.map(f=>{
              if(f.key==="trattamenti_cad" && !legacyCostModel && sharedTreatmentMode!=="per_prodotto")return null;
              const highlighted=suggestedProductValue(p,f.key);
              if(f.key==="quantita")return <div key={f.key}>{quantityField(p,index,false)}</div>;
              const fieldLabel=f.key==="lavoro_h" ? (laborPerPiece ? "Ore di lavorazione per singolo pezzo" : "Ore complessive per realizzare la quantità indicata in questa riga") : f.label;
              const shortLabel=f.key==="lavoro_h" ? (laborPerPiece ? "Ore lavoro / pezzo" : "Ore lavoro prodotto") : f.shortLabel;
              if(f.key==="costo_lavoro")return <LaborCostField key={f.key} id={`quote-product-${index}-${f.key}`}
                value={p.costo_lavoro??0} disabled={locked}
                inputClassName={compactInputClass+" "+(highlighted?suggestedInputClass:normalInputClass)}
                inputTitle={highlighted?suggestedHint:fieldLabel}
                onChange={value=>updateProduct(index,"costo_lavoro",value)}/>;
              if(f.key==="lavoro_h" && laborOverall && !singleRow)return <div key={f.key} className="flex min-w-0 flex-col gap-1 text-xs">
                <span className="font-medium text-slate-600">Ore lavoro attribuite</span>
                <output aria-label={`Ore lavoro attribuite al prodotto ${index+1}`} className={compactInputClass+" border-slate-200 bg-slate-100"}>
                  {preview ? formatQuoteHours(preview.prodotti[index].lavoro_ore_totali) || "—" : "—"}
                </output>
              </div>;
              return <div key={f.key} className={f.key==="trattamenti_cad"?"col-span-2 grid grid-cols-2 gap-2":"contents"}>
              {f.key==="trattamenti_cad" && <QuoteMaterialCostFields product={p} disabled={locked} placement="cost" onChange={(key,value)=>updateProduct(index,key,value)}/>}
              <label className="flex min-w-0 flex-col gap-1 text-xs">
                <span className="truncate font-medium text-slate-600" title={fieldLabel}>{shortLabel}</span>
                <QuoteNumericInput kind={f.kind} optional={f.optional} disabled={locked}
                  fractionDigits={f.kind==="percent"?2:undefined}
                  confirmValue={f.key==="trattamenti_cad" && isNaturalTemporaryCode(p.codice) ? amount=>confirmTreatment(index,amount) : undefined}
                  onKeyDown={f.key==="trattamenti_cad"?e=>{if(e.key==="Enter")e.currentTarget.blur();}:undefined}
                  id={`quote-product-${index}-${f.key}`}
                  className={compactInputClass+" "+(highlighted?suggestedInputClass:normalInputClass)}
                  title={highlighted?suggestedHint:fieldLabel}
                  value={f.key==="lavoro_h" && singleRow?commonHours:p[f.key]??(f.optional?null:0)}
                  onChange={value=>updateProduct(index,f.key,value)}/>
              </label></div>;
            })}
            {!legacyCostModel && sharedTreatmentMode!=="per_prodotto" && <QuoteMaterialCostFields product={p} disabled={locked} placement="cost" onChange={(key,value)=>updateProduct(index,key,value)}/>}
            {legacyCostModel && (
              <>
                <label className="flex min-w-0 flex-col gap-1 text-xs">
                  <span className="truncate font-medium text-slate-600" title="Progettazione ore totali (storico)">Ore prog. (storico)</span>
                  <QuoteNumericInput kind="decimal" disabled={locked}
                    className={compactInputClass+" "+normalInputClass}
                    value={p.progettazione_h??0}
                    onChange={value=>updateProduct(index,"progettazione_h",value)}/>
                </label>
                <label className="flex min-w-0 flex-col gap-1 text-xs">
                  <span className="truncate font-medium text-slate-600" title="Costo progettazione €/h (storico)">Costo prog. €/h</span>
                  <QuoteNumericInput kind="euro" disabled={locked}
                    className={compactInputClass+" "+(Number(p.costo_progettazione??50)===50?suggestedInputClass:normalInputClass)}
                    title={Number(p.costo_progettazione??50)===50?suggestedHint:undefined}
                    value={p.costo_progettazione??50}
                    onChange={value=>updateProduct(index,"costo_progettazione",value)}/>
                </label>
              </>
            )}
            <label className="flex min-w-0 items-center gap-2 text-xs col-span-2 sm:col-span-2">
              {groupFor(doc,p) ? <b className="text-emerald-800">Riequilibrio attivo · {groupFor(doc,p)?.name}</b> : <>
                <input type="checkbox" disabled={locked} checked={p.quadrabile===false}
                  onChange={e=>updateProduct(index,"quadrabile",!e.target.checked)}/>
                Escludi dal riequilibrio dei prezzi
              </>}
            </label>
          </div>
          <div className="overflow-x-auto rounded bg-slate-50" aria-label={`Costi e prezzo prodotto ${index+1}`}>
          <div className="grid grid-flow-col auto-cols-[minmax(105px,1fr)] items-end gap-2 px-2 py-2 text-xs [&>span>b]:block">
            <span>Costo primo €/pz: <b>{euro(preview?.prodotti?.[index]?.costo_primo_cad)}<FormulaTooltip label="Costo primo per pezzo" formula={CALCULATION_FORMULAS.quote.productDirectCost}/></b></span>
            {!legacyCostModel && <span>Progettazione comune €/pz: <b>{euroDetailed(preview?.prodotti?.[index]?.progettazione_comune_cad)}<FormulaTooltip label="Progettazione comune per pezzo" formula={CALCULATION_FORMULAS.quote.engineeringPerPiece}/></b></span>}
            {!legacyCostModel && sharedTreatmentMode === "globale" && <span>Trattamenti comuni €/pz: <b>{euroDetailed(preview?.prodotti?.[index]?.trattamenti_globali_cad)}<FormulaTooltip label="Trattamenti comuni per pezzo" formula={CALCULATION_FORMULAS.quote.globalTreatmentPerPiece}/></b></span>}
            <span>Full cost €/pz: <b>{euro(preview?.prodotti?.[index]?.full_cost)}<FormulaTooltip label="Full cost del prodotto" formula={CALCULATION_FORMULAS.quote.productFullCost}/></b></span>
            <span>Prezzo finale €/pz: <b>{preview && groupFor(doc,p)?commercialUnit(preview,p,preview.prodotti[index].prezzo_netto_unitario_finale,"it-IT"):euro(preview?.prodotti?.[index]?.prezzo_netto_unitario_finale)}<FormulaTooltip label="Prezzo finale unitario" formula={CALCULATION_FORMULAS.quote.productFinalPrice}/></b></span>
            <label className="flex min-w-0 flex-col gap-1" title="Imposta un prezzo unitario manuale: sostituisce il prezzo calcolato della riga">
              <span className="font-medium text-slate-600">{doc.verniciatura_ral?"Prezzo manuale prima RAL €/pz":"Prezzo manuale €/pz"}</span>
              <QuoteNumericInput kind="euro" optional disabled={locked||!!groupFor(doc,p)}
                value={p.prezzo_manuale??null}
                className={compactInputClass+" "+normalInputClass+" max-w-36"}
                onChange={value=>updateProduct(index,"prezzo_manuale",value)}/>
            </label>
            <QuoteRowListinoFields product={p} net={preview?.prodotti?.[index]?.prezzo_netto_unitario_finale}
              disabled={locked} onChange={(key,value)=>updateProduct(index,key,value)}
              historical={p.genera_listino==null?quoteRowListino(doc,index):null}/>
            <span>Totale riga €: <b>{euro(preview?.prodotti?.[index]?.totale_finale)}<FormulaTooltip label="Totale riga prodotto" formula={CALCULATION_FORMULAS.quote.productTotal}/></b></span>
          </div></div>
          {/* v23: supplemento RAL sotto la riga anche per i prodotti speciali */}
          {doc.verniciatura_ral && <RalRowSupplement product={p} calculated={preview?.prodotti?.[index]} ral={doc.verniciatura_ral}/>}
          </>}
          {/* v24: motivo di esclusione sotto la riga a forfait (serie e speciali lo hanno nei propri blocchi) */}
          {doc.verniciatura_ral && isForfait(p) &&
            <RalRowSupplement product={p} calculated={preview?.prodotti?.[index]} ral={doc.verniciatura_ral}/>}
        </section>)}
      <section className="bg-white border rounded-xl p-3 md:p-4 space-y-3">
        <h2 className="font-semibold">Note e riepilogo</h2>
        {(["note_generali","note_cliente","note_fornitori"] as const).map(key=><label className="flex flex-col text-sm gap-1" key={key}>
          <span>{key==="note_generali"?"Note generali":key==="note_cliente"?"Note cliente":"Note fornitori"}</span>
          <textarea rows={2} disabled={locked} className="border rounded p-2 disabled:bg-slate-100" value={doc[key]??""} onChange={e=>update(key,e.target.value)}/>
        </label>)}
        {Array.isArray(doc.attachments)&&doc.attachments.length>0&&<p className="text-sm text-amber-700">{doc.attachments.length} allegati storici presenti: i riferimenti vengono mantenuti nelle revisioni, ma i file originali Windows non sono ospitati sul server.</p>}
        {(preview?.ha_righe_forfait || preview?.ha_righe_serie) && <p className="text-sm text-slate-600">Margine complessivo non disponibile: le righe a forfait o di serie non hanno un costo di produzione definito.</p>}
        <div className="border-t pt-3 text-right text-lg font-bold">Totale preventivo: € {euro(preview?.totale_finale)}<FormulaTooltip label="Totale preventivo" formula={CALCULATION_FORMULAS.quote.quoteTotal}/></div>
        {dirtyCalculation && <p className="text-amber-700 text-sm">Anteprima del ricalcolo; scegli se salvare una nuova versione o sovrascrivere quella attuale.</p>}
      </section>
        </>
      )}
    </div>
  {!wizardMode && !isNew && !isSavedDraft && <SalesHandoffPanel kind="quote" sourceId={numericId} disabled={unsavedChanges||ralUpgradeNotice}/>}
</Layout>;
}
