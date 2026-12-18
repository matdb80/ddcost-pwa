/** Opt-in staging-only sidecar preparation and smoke/performance gate.
 * Never writes quotes, never uses production credentials, never logs business text.
 * Derived sidecar is deliberately rebuildable and excluded from logical backups.
 */
import mysql, {type RowDataPacket} from "mysql2/promise";
import {MySqlDialect} from "drizzle-orm/mysql-core";
import {performance} from "node:perf_hooks";
import {assertNov09Staging} from "./staging-nov09-release";
import {quoteSearchCandidates} from "./quote-search-index";
import {quoteSearchMatcher,quoteSearchProjection} from "./quote-search";
import {fieldGrams,SEARCH_INDEX_VERSION} from "./quote-search-grams";

const DDL = [
  "CREATE TABLE IF NOT EXISTS ddcost_quote_search_state (\n  quote_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,\n  version INT NOT NULL,\n  fingerprint CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL\n)",
  "CREATE TABLE IF NOT EXISTS ddcost_quote_search_gram (\n  gram VARCHAR(12) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,\n  quote_id BIGINT UNSIGNED NOT NULL,\n  PRIMARY KEY (gram, quote_id),\n  KEY ddcost_quote_search_gram_quote (quote_id)\n)"
];
interface QuoteRow extends RowDataPacket {
  id:number; client:string|null; reference:string|null; dataJson:string|null; createdAt:Date; fingerprint:string;
}
interface IdRow extends RowDataPacket {id:number}
export async function prepareStagingQuoteSearch() {
  if(process.env.DDCOST_STAGING_QUOTE_SEARCH_ACTION!=="prepare-and-test")return;
  // Do not change global flag until the whole parity/performance gate passes.
  process.env.DDCOST_QUOTE_SEARCH_INDEX="0";
  let db:Awaited<ReturnType<typeof mysql.createConnection>>|undefined;
  try {
    assertNov09Staging(process.env);
    const target=new URL(process.env.DATABASE_URL!);
    if(process.env.RENDER_GIT_REPO_SLUG!=="matdb80/ddcost-pwa" ||
       process.env.DDCOST_EXPECTED_TIDB_BRANCH_USERNAME!==decodeURIComponent(target.username) ||
       new URL(process.env.MICROSOFT_REDIRECT_URI??"").origin!=="https://ddcost-collaudo.onrender.com")
      throw new Error("STAGING_IDENTITY");
    db=await mysql.createConnection({uri:process.env.DATABASE_URL,ssl:{rejectUnauthorized:true},connectTimeout:10000,supportBigNumbers:true,bigNumberStrings:false});
    const conn=db;
    const [stats]=await conn.query<RowDataPacket[]>("SELECT COUNT(*) AS n FROM quotes");
    const count=Number(stats[0].n);
    if(!Number.isSafeInteger(count)||count<1||count>1000)throw new Error("STAGING_ARCHIVE_BUDGET");
    for(const statement of DDL)await conn.query(statement);
    const [pending]=await conn.execute<IdRow[]>(`SELECT q.id FROM quotes q LEFT JOIN ddcost_quote_search_state s ON s.quote_id=q.id
      WHERE s.quote_id IS NULL OR s.version<>? OR s.fingerprint<>SHA2(JSON_ARRAY(q.client,q.reference,q.dataJson),256)
      ORDER BY q.id LIMIT 1001`,[SEARCH_INDEX_VERSION]);
    if(pending.length>1000)throw new Error("STAGING_REBUILD_BUDGET");
    let indexed=0,skipped=0,postings=0;
    for(const {id} of pending){
      await conn.beginTransaction();
      try{
        const [rows]=await conn.execute<QuoteRow[]>("SELECT id,client,reference,dataJson,SHA2(JSON_ARRAY(client,reference,dataJson),256) fingerprint FROM quotes WHERE id=? FOR UPDATE",[id]);
        const row=rows[0];
        if(!row){await conn.rollback();continue;}
        let grams:string[];
        try{grams=[...fieldGrams(quoteSearchProjection(row))];}catch{await conn.rollback();skipped++;continue;}
        if(postings+grams.length>300000){await conn.rollback();throw new Error("STAGING_POSTINGS_BUDGET");}
        await conn.execute("DELETE FROM ddcost_quote_search_gram WHERE quote_id=?",[id]);
        for(let i=0;i<grams.length;i+=250){
          const batch=grams.slice(i,i+250);
          await conn.execute("INSERT INTO ddcost_quote_search_gram (gram,quote_id) VALUES "+batch.map(()=>"(?,?)").join(","),batch.flatMap(g=>[g,id]));
        }
        await conn.execute("INSERT INTO ddcost_quote_search_state (quote_id,version,fingerprint) VALUES (?,?,?) ON DUPLICATE KEY UPDATE version=VALUES(version),fingerprint=VALUES(fingerprint)",[id,SEARCH_INDEX_VERSION,row.fingerprint]);
        await conn.commit();indexed++;postings+=grams.length;
      }catch(error){await conn.rollback();throw error;}
    }
    console.log("[Quote search staging] INDEX",JSON.stringify({count,indexed,skipped,postings}));
    const dialect=new MySqlDialect();
    const [sample]=await conn.query<QuoteRow[]>("SELECT id,client,reference,dataJson FROM quotes ORDER BY createdAt,id LIMIT 1");
    let rare=String(sample[0]?.reference??"").trim();
    try{const doc=JSON.parse(sample[0]?.dataJson??"{}");rare=String(doc.numero_preventivo||rare||sample[0]?.client||"").trim();}catch{/* use reference */}
    const cases=[{label:"negative",term:"__ddcost_probe_no_match_8c7d91__"},{label:"rare",term:rare.length>=3?rare:"__ddcost_probe_no_match_8c7d91__"},{label:"common",term:"RAL9005"},{label:"short",term:"a"},{label:"RAL alias",term:"RAL: 9010"},{label:"color name",term:"bianco puro"},{label:"literal",term:"%_"}];
    async function run(term:string,enabled:boolean){
      const predicate=quoteSearchCandidates(term,enabled);
      const query=predicate?dialect.sqlToQuery(predicate):undefined;
      const match=quoteSearchMatcher(term),ids:number[]=[];
      let cursor:QuoteRow|undefined,rows=0,pages=0;
      const started=performance.now();
      while(ids.length<500){
        const filters:string[]=[],params:any[]=[];
        if(query){filters.push(query.sql);params.push(...query.params);}
        if(cursor){filters.push("(createdAt < ? OR (createdAt = ? AND id < ?))");params.push(cursor.createdAt,cursor.createdAt,cursor.id);}
        const [page]=await conn.execute<QuoteRow[]>("SELECT * FROM quotes "+(filters.length?"WHERE "+filters.join(" AND "):"")+" ORDER BY createdAt DESC,id DESC LIMIT 100",params);
        rows+=page.length;pages++;
        for(const row of page){if(match(row))ids.push(row.id);if(ids.length===500)break;}
        if(page.length<100)break;
        cursor=page.at(-1);
      }
      return {ids,rows,pages,ms:performance.now()-started};
    }
    const p95=(xs:number[])=>[...xs].sort((a,b)=>a-b)[Math.ceil(xs.length*.95)-1];
    let performancePass=true;
    await conn.beginTransaction();
    try{
      for(const {label,term} of cases){
        const iterations=["negative","rare","common","short"].includes(label)?20:1;
        const oldMs:number[]=[],newMs:number[]=[];
        let legacyRows=0,indexRows=0,matches=0;
        // Warm both query plans before taking timings.
        await run(term,false);await run(term,true);
        for(let i=0;i<iterations;i++){
          const first=await run(term,i%2===1),second=await run(term,i%2===0);
          const old=i%2===0?first:second,next=i%2===0?second:first;
          if(JSON.stringify(old.ids)!==JSON.stringify(next.ids))throw new Error("RESULT_PARITY");
          oldMs.push(old.ms);newMs.push(next.ms);legacyRows=old.rows;indexRows=next.rows;matches=old.ids.length;
        }
        const baseline=p95(oldMs),candidate=p95(newMs);
        if(label==="negative"||label==="rare")performancePass&&=candidate<=baseline*.7;
        if(label==="common"||label==="short")performancePass&&=candidate<=baseline*1.1;
        console.log("[Quote search staging] CASE",JSON.stringify({label,iterations,legacyRows,indexRows,matches,legacyP95:+baseline.toFixed(2),indexP95:+candidate.toFixed(2),parity:true}));
      }
    }finally{await conn.rollback();}
    if(performancePass&&skipped===0){
      process.env.DDCOST_QUOTE_SEARCH_INDEX="1";
      console.log("[Quote search staging] PASS: parity and performance gate; indexed search active");
    }else console.log("[Quote search staging] PARITY PASS; performance/coverage gate not met; legacy search remains active");
  }catch(error){
    process.env.DDCOST_QUOTE_SEARCH_INDEX="0";
    // Only fixed codes; mysql error messages can contain business values.
    const msg=error instanceof Error?error.message:"";
    console.error("[Quote search staging] REFUSED/FAILED; legacy active",["STAGING_IDENTITY","STAGING_ARCHIVE_BUDGET","STAGING_REBUILD_BUDGET","STAGING_POSTINGS_BUDGET","RESULT_PARITY"].includes(msg)?msg:(error as {code?:string})?.code??"CHECK_FAILED");
  }finally{if(db)await db.end().catch(()=>{});}
}
