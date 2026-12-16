import {describe,expect,it} from "vitest";
import {type Preparation,PreparationClock,inactivityMs,preparationDuration,preparationNote} from "./quote-preparation";
describe("Tempo di preparazione del preventivo",()=>{
  it("counts separate sessions and leaves out the night between drafts",()=>{
    const clock=new PreparationClock();
    clock.resume(0);
    clock.pause(10*60_000);
    const saved=clock.snapshot(3600_000,false);
    expect(saved).toEqual({ms:600000,completed:false});
    const next=new PreparationClock(saved);
    next.resume(86400_000);
    next.resume(86500_000);
    next.pause(86400_000+70*60000);
    expect(preparationDuration(next.elapsed(2*86400_000))).toBe("1 ora e 20 minuti");
  });
  it("asks after ten idle minutes, excluding the gap if paused",()=>{
    const clock=new PreparationClock();
    clock.resume(0);
    clock.check(60000,true);
    clock.check(659999);
    expect(clock.running).toBe(true);
    clock.check(660000);
    expect(inactivityMs).toBe(600000);
    expect(clock.idleSince).toBe(60000);
    clock.resolveIdle(900000,false);
    expect(clock.running).toBe(false);
    expect(clock.elapsed(990000)).toBe(60000);
    clock.resume(1000000);
    expect(clock.elapsed(1004000)).toBe(64000);
  });
  it("includes the full gap once when the user worked outside DDCost",()=>{
    const c=new PreparationClock();
    c.resume(0);c.check(900000,true);
    c.resolveIdle(910000,true);c.resolveIdle(920000,true);
    expect(c.snapshot(930000,true)).toEqual({ms:930000,completed:true});
  });
  it("omits unconfirmed or invalid times and formats durations in both languages",()=>{
    expect(preparationNote({},"it")).toBe("");
    for(const time of [{ms:1000,completed:false},{ms:0,completed:true},{ms:-1,completed:true}]){
      expect(preparationNote({tempo_preparazione:time},"it")).toBe("");
    }
    const doc={tempo_preparazione:{ms:3660000,completed:true}};
    expect(preparationNote({...doc,stato_preventivo:"bozza"},"it")).toBe("");
    expect(preparationNote(doc,"it")).toContain("1 ora e 1 minuto");
    expect(preparationNote(doc,"en")).toContain("1 hour and 1 minute");
    expect(preparationDuration(59000)).toBe("meno di un minuto");
    expect(preparationDuration(7200000)).toBe("2 ore");
  });
});

it("sums saved intervals at full precision including short sessions, never the gap",()=>{
  let t:Preparation|undefined;
  for(const [start,ms] of [[0,25000],[100000,35000],[900000,120000]]){
    const c=new PreparationClock(t,!!t);
    c.resume(start);
    c.pause(start+ms);
    t=c.snapshot(start+ms+70000,true);
  }
  expect(t).toEqual({ms:180000,completed:true});
});
it("never upgrades a historical partial time to a complete measurement",()=>{
  for(const prior of [undefined,{ms:0,completed:true},{ms:-1,completed:true},{ms:10,completed:true,partial:true}]){
    const c=new PreparationClock(prior,true);
    c.resume(0);
    const draft=c.snapshot(120000,false);
    const edit=new PreparationClock(draft,true);
    edit.resume(500000);
    const time=edit.snapshot(680000,true);
    expect(time.partial).toBe(true);
    expect(preparationNote({tempo_preparazione:time},"it")).toBe("");
  }
});
