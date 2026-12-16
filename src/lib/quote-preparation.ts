import type {PrintLanguage} from "./quote-print-language";

export type Preparation = {ms:number; completed:boolean; partial?:boolean};
export const inactivityMs = 10 * 60_000;

export function storedTime(value?: Preparation):number {
  return value && Number.isSafeInteger(value.ms) && value.ms>0 ? value.ms : 0;
}

/** Existing documents without a reliable starting total can only track later edits. */
export function hasPreparationHistory(time?:Preparation):time is Preparation {
  return !!time && storedTime(time)>0 && typeof time.completed==="boolean" &&
    (time.partial===undefined || time.partial===false);
}

export function canPrintPreparation(time?:Preparation):time is Preparation {
  return hasPreparationHistory(time) && time.completed;
}

/** Store only cumulative elapsed time, never an open timestamp that keeps billing overnight. */
export class PreparationClock {
  private total: number;
  private since: number|null=null;
  private lastActivity=0;
  idleSince: number|null=null;
  private readonly partial:boolean;
  constructor(saved?: Preparation, existing=false) {
    this.total=storedTime(saved);
    this.partial=saved?.partial===true || (existing && !hasPreparationHistory(saved));
  }
  get running(){return this.since!==null;}
  resume(now:number) {
    if(this.running || this.idleSince!=null)return;
    this.since=now;
    this.lastActivity=now;
  }
  elapsed(now:number) {return this.total+(this.since===null?0:Math.max(0,now-this.since));}
  pause(now:number) {
    this.total=this.elapsed(now);
    this.since=null;
  }
  check(now:number,activity=false){
    if(!this.running)return;
    if(now-this.lastActivity>=inactivityMs){
      this.pause(this.lastActivity);
      this.idleSince=this.lastActivity;
    }else if(activity)this.lastActivity=now;
  }
  resolveIdle(now:number,include:boolean) {
    if(this.idleSince===null)return;
    if(include)this.total+=Math.max(0,now-this.idleSince);
    this.idleSince=null;
    if(include)this.resume(now);
  }
  snapshot(now:number,completed:boolean):Preparation {
    return {ms:Math.floor(this.elapsed(now)),completed,...(this.partial?{partial:true}:{})};
  }
}

export function preparationDuration(ms:number,language:PrintLanguage="it"){
  const en=language==="en";
  if(ms<60_000)return en?"less than a minute":"meno di un minuto";
  const total=Math.floor(ms/60000), hours=Math.floor(total/60),minutes=total%60;
  const h=en?(hours===1?"1 hour":hours+" hours"):(hours===1?"1 ora":hours+" ore");
  const m=en?(minutes===1?"1 minute":minutes+" minutes"):(minutes===1?"1 minuto":minutes+" minuti");
  return [hours?h:"",minutes?m:""].filter(Boolean).join(en?" and ":" e ");
}

export function preparationNote(doc:Record<string,any>,language:PrintLanguage){
  const time=doc.tempo_preparazione;
  if(doc.stato_preventivo==="bozza" || !canPrintPreparation(time))return "";
  const duration=preparationDuration(time.ms,language);
  return language==="en"
    ? "We spent "+duration+" preparing this quotation, carefully reviewing your requirements to provide a clear and transparent proposal. We would appreciate hearing about your decision, even if you choose not to proceed."
    : "Abbiamo dedicato "+duration+" alla preparazione di questo preventivo, valutando con cura ogni aspetto della vostra richiesta per offrirvi una proposta chiara e trasparente. Vi saremmo grati se ci comunicaste l’esito della proposta, anche qualora decideste di non procedere.";
}
