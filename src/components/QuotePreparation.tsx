import {useLocation} from "react-router";
import {useEffect,useRef,useState} from "react";
import {Clock3,Pause,Play} from "lucide-react";
import {Dialog,DialogContent,DialogDescription,DialogTitle} from "@/components/ui/dialog";
import {canPrintPreparation,hasPreparationHistory,PreparationClock,preparationDuration,storedTime,type Preparation} from "@/lib/quote-preparation";

type Answer="finish"|"later"|"cancel";
type PdfChoice={include:false}|{include:true;time:Preparation};
type PdfRequest={time:Preparation;running:boolean;resolve:(choice:PdfChoice|null)=>void};
type Request={purpose:"save"|"draft";resolve:(answer:Answer)=>void;running:boolean};
const secondary="rounded-lg border bg-white px-3 py-2 text-sm font-medium text-slate-800";
const primary="rounded-lg bg-emerald-800 px-3 py-2 text-sm font-semibold text-white";
function Timer({clock}:{clock:PreparationClock}) {
  const [,refresh]=useState(0);
  useEffect(()=>{
    const id=setInterval(()=>refresh(i=>i+1),1000);
    return ()=>clearInterval(id);
  },[]);
  const sec=Math.floor(clock.elapsed(Date.now())/1000);
  return <output aria-label="Tempo di preparazione" aria-live="off" className="font-semibold tabular-nums">
    {[Math.floor(sec/3600),Math.floor(sec/60)%60,sec%60].map(n=>String(n).padStart(2,"0")).join(":")}
  </output>;
}

/** Each editor instance owns a clock. Read-only views never open a work session. */
export function useQuotePreparation(editable:boolean,saved:Preparation|undefined,isNew:boolean) {
  const location=useLocation();
  const pausedOnSave=useRef(location.state?.pausePreparation===true);
  const ref=useRef(new PreparationClock());
  const [,refresh]=useState(0);
  const [unrecorded,setUnrecorded]=useState(false);
  const [request,setRequest]=useState<Request|null>(null);
  const [pdfRequest,setPdfRequest]=useState<PdfRequest|null>(null);
  const partial=!isNew && !hasPreparationHistory(saved);
  const [idle,setIdle]=useState(false);
  const savedRef=useRef(saved);
  const lastRecorded=useRef(0);
  useEffect(()=>{savedRef.current=saved;},[saved]);
  useEffect(()=>{
    if(!editable)return;
    const c=new PreparationClock(savedRef.current,!isNew);
    ref.current=c;
    lastRecorded.current=storedTime(savedRef.current);
    setUnrecorded(false);
    if(!pausedOnSave.current)c.resume(Date.now());
    pausedOnSave.current=false;
    refresh(i=>i+1);
    function check(activity=false){
      const now=Date.now();
      c.check(now,activity);
      if(c.idleSince!=null)setIdle(true);
      setUnrecorded(c.elapsed(now)-lastRecorded.current>=60000);
    }
    const activity=()=>check(true);
    const interval=setInterval(()=>check(),5000);
    const events=["pointerdown","keydown","input","wheel","touchstart"];
    events.forEach(event=>window.addEventListener(event,activity,{capture:true,passive:true}));
    return ()=>{
      clearInterval(interval);
      events.forEach(event=>window.removeEventListener(event,activity,true));
    };
  },[editable,isNew]);
  const clock=ref.current;
  function pause(){
    clock.pause(Date.now());
    refresh(i=>i+1);
  }
  function resume(){
    clock.resume(Date.now());
    refresh(i=>i+1);
  }
  function recorded(time:Preparation){
    lastRecorded.current=time.ms;
    setUnrecorded(false);
  }
  function ask(purpose:Request["purpose"]) {
    if(!editable)return Promise.resolve<Answer>("finish");
    clock.check(Date.now());
    if(clock.idleSince!==null){setIdle(true);return Promise.resolve<Answer>("cancel");}
    const running=clock.running;
    pause();
    return new Promise<Answer>(resolve=>setRequest({purpose,resolve,running}));
  }
  function answer(value:Answer) {
    if(!request)return;
    if(value==="cancel" && request.running)resume();
    setRequest(null);
    request.resolve(value);
  }
  function askPdf():Promise<PdfChoice|null>{
    if(editable){
      clock.check(Date.now());
      if(clock.idleSince!==null){setIdle(true);return Promise.resolve(null);}
    }
    const time=editable?clock.snapshot(Date.now(),true):saved;
    if(!canPrintPreparation(time) || partial){
      return Promise.resolve({include:false});
    }
    const running=editable && clock.running;
    if(running)pause();
    return new Promise(resolve=>setPdfRequest({time,running,resolve}));
  }
  function answerPdf(include:boolean|null){
    if(!pdfRequest)return;
    if(pdfRequest.running)resume();
    setPdfRequest(null);
    pdfRequest.resolve(include===null?null:include?{include:true,time:pdfRequest.time}:{include:false});
  }
  function resolveIdle(include:boolean){
    clock.resolveIdle(Date.now(),include);
    setIdle(false);
  }
  const panel=editable || storedTime(saved)>0 ? <div data-quote-help="timer" className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800">
    <span className="inline-flex items-center gap-2"><Clock3 size={15}/>Preparazione del preventivo</span>
    {editable?<Timer clock={clock}/>:<strong>{preparationDuration(storedTime(saved))}</strong>}
    {partial && <span className="text-amber-900">Tempo parziale per uso interno. Manca il tempo iniziale del preventivo, quindi il PDF non lo riporterà.</span>}
    {editable && <>
      <button type="button" className="inline-flex items-center gap-1 rounded border bg-white px-2 py-1 font-medium" onClick={clock.running?pause:resume}>
        {clock.running?<><Pause size={13}/>Pausa</>:<><Play size={13}/>Riprendi</>}
      </button>
      <span className={clock.running?"text-slate-600":"font-medium text-amber-800"}>{clock.running?"Tempo di preventivazione, senza effetti sul prezzo.":"Conteggio in pausa"}</span>
    </>}
    {pdfRequest && <Dialog open onOpenChange={open=>{if(!open)answerPdf(null);}}>
      <DialogContent data-help-scope="pdf-time">
        <DialogTitle className="pr-5">Vuoi anche aggiungere l’annotazione visibile al cliente relativa a quanto tempo abbiamo impiegato per l’elaborazione del preventivo?</DialogTitle>
        <DialogDescription>La scelta vale solo per questo PDF. {editable?"Salva il preventivo per conservare il tempo di questa sessione.":"Il tempo registrato rimane invariato."}</DialogDescription>
        <p className="flex items-center gap-3 rounded-lg bg-emerald-50 p-3 font-semibold text-emerald-900">
          <Clock3 size={22} aria-hidden="true"/> Tempo da mostrare al cliente · {preparationDuration(pdfRequest.time.ms)}
        </p>
        <div className="flex flex-col gap-2">
          <button type="button" className={primary} onClick={()=>answerPdf(true)}>Sì, aggiungi l’annotazione</button>
          <button type="button" className={secondary} onClick={()=>answerPdf(false)}>No, genera il PDF senza annotazione</button>
          <button type="button" className={secondary} onClick={()=>answerPdf(null)}>Annulla</button>
        </div>
      </DialogContent>
    </Dialog>}
    {request && <Dialog open onOpenChange={v=>{if(!v)answer("cancel");}}>
      <DialogContent data-help-scope="finish">
        <DialogTitle>Hai finito di preparare il preventivo?</DialogTitle>
        <DialogDescription>Tempo dedicato finora · {preparationDuration(clock.elapsed(Date.now()))}. Il conteggio è fermo.</DialogDescription>
        <p className="text-sm">{partial?"Il tempo parziale rimarrà solo per uso interno.":"Il tempo totale verrà salvato. Potrai scegliere a ogni esportazione se mostrarlo al cliente."} Se prevedi di riprendere il lavoro, salvalo come bozza.</p>
        <div className="flex flex-col gap-2">
          <button type="button" className={primary} onClick={()=>answer("finish")}>Ho finito</button>
          <button type="button" className={secondary} onClick={()=>answer("later")}>Riprenderò più tardi · Salva bozza</button>
          <button type="button" className={secondary} onClick={()=>answer("cancel")}>Continua a lavorare</button>
        </div>
      </DialogContent>
    </Dialog>}
    {idle && <Dialog open>
      <DialogContent showCloseButton={false} data-help-scope="idle">
        <DialogTitle>Sei fermo da 10 minuti. Devo interrompere il conteggio del tempo per la preparazione di questo preventivo?</DialogTitle>
        <DialogDescription>Se ti sei fermato, escluderò il tempo trascorso dall’ultima attività. Se stavi lavorando fuori da DDCost, per esempio su un disegno, puoi includerlo.</DialogDescription>
        <button type="button" className={primary} onClick={()=>resolveIdle(false)}>Sì, interrompi e togli il tempo inattivo</button>
        <button type="button" className={secondary} onClick={()=>resolveIdle(true)}>No, stavo lavorando · Continua a contare</button>
      </DialogContent>
    </Dialog>}
  </div>:null;
  return {panel,ask,askPdf,recorded,pause,resume,running:clock.running,unrecorded:editable&&unrecorded,
    snapshot:(completed:boolean)=>clock.snapshot(Date.now(),completed)};
}
